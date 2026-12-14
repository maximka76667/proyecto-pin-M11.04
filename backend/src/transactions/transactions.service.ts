import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { ExpenseType, Prisma, Transaction, TransactionCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { enSerializable } from '../prisma/serializable';
import { asegurarMiembro } from '../common/membership';
import { UsersService } from '../users/users.service';
import {
  GASTO_CREADO,
  GastoCreado,
  PAGO_CONFIRMADO,
  PAGO_MARCADO,
  PAGO_RECHAZADO,
  PagoConfirmado,
  PagoMarcado,
  PagoRechazado,
  TICKET_CREADO,
  TicketCreado,
  type MoneyNotice,
} from './expense.events';
import { buildExpenseRows, MAX_RECEIPT_TOTAL_CENTS } from './expense-rows';
import { centsToAmount } from './expense-split';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { SettleDebtDto } from './dto/settle-debt.dto';
import {
  CreateReceiptTransactionDto,
  ReceiptItemDto,
} from './dto/create-receipt-transaction.dto';

import {
  BalanceUsuario,
  calcularMinimosPagos,
  Pago,
} from './balance-calculator';
import { casaPedidaOActual } from './casa-actual';
import { fechaDeCursor } from './fecha-de-cursor';

// Lo confirmado, sin los avisos de pago. Solo para la lista de movimientos: en las deudas un aviso
// cuenta ya como pagado (calcularAllBalances)
const SOLO_CONFIRMADAS = { not: TransactionCategory.pending };
// Importes como en la app: «21,25 €», con coma decimal (H14)
const FORMATO_EUROS = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const euros = (importe: number) => `${FORMATO_EUROS.format(importe)} €`;

export const PAYER_MUST_BE_YOU = 'Solo puedes apuntar gastos que hayas pagado tú';
export const SOLO_TU_EN_EL_GASTO = 'Elige al menos a otra persona: un gasto solo tuyo no genera deudas';

interface AvisoPago {
  id: string;
  from_user_id: string;
  to_user_id: string;
  amount: Prisma.Decimal;
}

interface FilaDeuda {
  deudorId: string;
  acreedorId: string;
  monto: number;
  pagoPendienteId: string | null;
}

export interface RespuestaMiBalancePersonal {
  miResumen: {
    esDeudor: boolean;
    monto: number;
    conceptos: string[];
  };
  mensaje: string;
}

export type RolEnDeuda = 'deudor' | 'acreedor' | 'ajeno';
export type AccionSettleUp =
  'marcar_pagado' | 'confirmar_pago' | 'rechazar_pago';

export interface DeudaSettleUp {
  deudorId: string;
  deudor: string;
  acreedorId: string;
  acreedor: string;
  // en un aviso de pago pendiente, el importe de ese aviso
  monto: number;
  estado: 'por_pagar' | 'pendiente_confirmacion';
  pagoPendienteId: string | null;
  rol: RolEnDeuda;
  acciones: AccionSettleUp[];
}

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se emiten eventos ni hay avisos
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // `currentUserId` es quien crea el gasto: no recibe aviso de su propio gasto aunque sea deudor
  async create(createTransactionDto: CreateTransactionDto, currentUserId: string) {
    const hasMultipleDebtors = Boolean(
      createTransactionDto.to_user_ids?.length,
    );
    const debtorIds = hasMultipleDebtors
      ? Array.from(new Set(createTransactionDto.to_user_ids))
      : createTransactionDto.to_user_id
        ? [createTransactionDto.to_user_id]
        : [];

    // RNF-01: antes de nada, quien llama tiene que vivir en el piso. Va primero para que a
    // alguien de fuera no le cambie la respuesta según lo que mande (ni siquiera un 400)
    await asegurarMiembro(this.prisma, createTransactionDto.apartment_id, currentUserId);

    if (debtorIds.length === 0) {
      throw new BadRequestException('Elige al menos a una persona que deba el gasto');
    }

    // El pagador es siempre quien apunta el gasto: la app solo deja repartir lo que has pagado tú.
    // Aceptar otro dejaba a cualquiera cargar deudas a nombre de un compañero, que no podía
    // borrarlas (solo las edita quien pagó) ni salir del piso con ellas pendientes
    if (createTransactionDto.from_user_id !== currentUserId) {
      throw new ForbiddenException(PAYER_MUST_BE_YOU);
    }
    const payerId = currentUserId;
    // Los deudores tienen que ser del mismo piso
    await this.asegurarParticipantes(createTransactionDto.apartment_id, [
      payerId,
      ...debtorIds,
    ]);
    // Un gasto solo contigo no genera ninguna deuda. Antes respondía 201 con [] sin guardar nada,
    // y la app lo daba por apuntado
    if (debtorIds.every((id) => id === payerId)) {
      throw new BadRequestException(SOLO_TU_EN_EL_GASTO);
    }

    // Un gasto manual es un Expense sin ticket (receipt_id vacío) con una deuda por persona.
    // Si el que paga está entre los elegidos, también reparte el gasto pero no se debe a sí mismo
    const { expense, transactions } = buildExpenseRows({
      apartmentId: createTransactionDto.apartment_id,
      payerId,
      totalCents: Math.round(Number(createTransactionDto.amount) * 100),
      concept: createTransactionDto.concept,
      category: createTransactionDto.category,
      date: createTransactionDto.date
        ? new Date(createTransactionDto.date)
        : undefined,
      participantIds: debtorIds,
    });

    try {
      // Se vuelve a mirar dentro que todos siguen en la casa: si alguien sale a la vez, o sale él
      // (400) o, si el gasto llega antes, su salida ve la deuda y da 409. Ver enSerializable
      await enSerializable(this.prisma, async (tx) => {
        await this.asegurarParticipantes(
          createTransactionDto.apartment_id,
          [payerId, ...debtorIds],
          tx,
        );
        await tx.expense.create({ data: expense });
        await tx.transaction.createMany({ data: transactions });
      });
    } catch (error) {
      this.handlePrismaError(error);
    }

    // Evento de dominio: NotificationsListener manda el «Aviso de cobro» a cada deudor (UT1018)
    await this.events?.emitAsync(
      GASTO_CREADO,
      new GastoCreado(transactions, currentUserId),
    );
    return hasMultipleDebtors ? transactions : transactions[0];
  }

  async createFromReceipt(dto: CreateReceiptTransactionDto, payerId: string) {
    const legacyIds = [...new Set(dto.participant_ids ?? [])];
    const receiptId = randomUUID();
    const date = dto.date ? new Date(dto.date) : undefined;

    // Cada producto es un gasto (Expense) con su propio reparto entre las personas que lo
    // comparten (assigned_to). Sin personas, el producto queda a cuenta del que paga: suma en
    // el total del ticket pero no genera deuda
    let totalCents = 0;
    let unassignedCents = 0;
    // Céntimos sobrantes repartidos hasta ahora: rotan entre las personas producto a producto,
    // igual que la vista previa de receipt-split.tsx (H17)
    let splitOffset = 0;
    const lines = dto.items.map((item) => {
      const cents = this.itemCents(item) * item.quantity;
      totalCents += cents;

      const ids = item.assigned_to
        ? [...new Set(item.assigned_to)]
        : legacyIds.length > 0
          ? [...new Set([payerId, ...legacyIds])]
          : [];
      if (ids.length === 0) {
        unassignedCents += cents;
      }
      const rows = buildExpenseRows({
        apartmentId: dto.apartment_id,
        payerId,
        receiptId,
        totalCents: cents,
        concept: item.name,
        category: dto.category,
        date,
        participantIds: ids,
        splitOffset,
      });
      if (ids.length > 0) splitOffset += cents % ids.length;
      return { ids, rows };
    });

    if (totalCents <= 0) {
      throw new BadRequestException('El total del ticket tiene que ser mayor que 0');
    }
    if (totalCents > MAX_RECEIPT_TOTAL_CENTS) {
      throw new BadRequestException('El total del ticket no puede pasar de 10.000,00 €');
    }

    const assignedIds = lines.flatMap(({ ids }) => ids);
    await this.asegurarMiembrosDelTicket(this.prisma, dto.apartment_id, payerId, assignedIds);

    const expenses = lines.map(({ rows }) => rows.expense);
    const transactions = lines.flatMap(({ rows }) => rows.transactions);
    const debtorIds = new Set(
      transactions.map((transaction) => transaction.to_user_id),
    );
    if (debtorIds.size === 0) {
      throw new BadRequestException(
        'Elige al menos a una persona para repartir el ticket',
      );
    }

    // El ticket, sus productos y las deudas se guardan juntos o no se guarda nada. Como en
    // create, la pertenencia se vuelve a mirar dentro por si alguien sale de la casa a la vez
    await enSerializable(this.prisma, async (tx) => {
      await this.asegurarMiembrosDelTicket(tx, dto.apartment_id, payerId, assignedIds);
      await tx.receipt.create({
        data: {
          id: receiptId,
          apartment_id: dto.apartment_id,
          payer_id: payerId,
          total_amount: centsToAmount(totalCents),
          date,
        },
      });
      await tx.expense.createMany({ data: expenses });
      await tx.transaction.createMany({ data: transactions });
    });

    // Evento de dominio: NotificationsListener manda un «Aviso de cobro» por persona con su
    // parte de todo el ticket, no uno por producto (UT1018)
    await this.events?.emitAsync(
      TICKET_CREADO,
      new TicketCreado(
        {
          id: receiptId,
          apartment_id: dto.apartment_id,
          payer_id: payerId,
          category: dto.category,
        },
        transactions,
        payerId,
      ),
    );

    return {
      receipt_id: receiptId,
      // Total completo del ticket, también lo que queda a cuenta del que paga
      total: centsToAmount(totalCents),
      unassigned_total: centsToAmount(unassignedCents),
      participant_count: debtorIds.size + 1,
      transactions,
    };
  }

  // Quien paga y todas las personas de los productos tienen que vivir en el piso
  private async asegurarMiembrosDelTicket(
    client: Pick<Prisma.TransactionClient, 'apartment'>,
    apartmentId: string,
    payerId: string,
    assignedIds: string[],
  ) {
    const apartment = await client.apartment.findUnique({
      where: { id: apartmentId },
      select: {
        user_apartments: { select: { user_id: true } },
      },
    });
    // RNF-01: un piso que no existe y un piso ajeno dan la misma respuesta (403), como en
    // asegurarMiembro: así quien no es del piso no puede saber si existe
    const memberIds = new Set(
      (apartment?.user_apartments ?? []).map(({ user_id }) => user_id),
    );
    if (!apartment || !memberIds.has(payerId)) {
      throw new ForbiddenException('No perteneces a este piso');
    }
    if (assignedIds.some((id) => !memberIds.has(id))) {
      throw new BadRequestException(
        'Todas las personas del gasto tienen que vivir en la casa',
      );
    }
  }

  private itemCents(item: ReceiptItemDto): number {
    const [whole, decimals = ''] = item.unit_price.split('.');
    return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
  }

  // M9: con `page` devuelve una página ({ items, next_cursor }); sin ella, todo como antes
  async findUsersTransactions(
    apartmentId: string | undefined,
    userId: string,
    page?: { limit: number; before?: string },
  ) {
    // UT1017 (PA-1017.01): las deudas de una casa solo las pide alguien de esa casa. Antes quien
    // no era del piso recibía 200 con una lista vacía
    if (apartmentId) await asegurarMiembro(this.prisma, apartmentId, userId);

    const filtro = this.userTransactionsFilter(
      await casaPedidaOActual(this.prisma, apartmentId, userId),
      userId,
    );
    const cursor = page ? leerCursorDeMovimientos(page.before) : null;
    const transactions = await this.prisma.transaction.findMany({
      where: cursor
        ? {
            AND: [
              filtro,
              {
                OR: [
                  { date: { lt: new Date(cursor.d) } },
                  { date: new Date(cursor.d), created_at: { lt: new Date(cursor.c) } },
                  {
                    date: new Date(cursor.d),
                    created_at: new Date(cursor.c),
                    id: { lt: cursor.i },
                  },
                ],
              },
            ],
          }
        : filtro,
      // Solo lo que se puede enseñar de cada persona y del piso. Con `fromUser: true` salían la
      // fila entera del usuario (password_hash, correo, google_subject) y el código de invitación
      include: {
        apartment: { select: { id: true, name: true } },
        fromUser: { select: { id: true, full_name: true } },
        toUser: { select: { id: true, full_name: true } },
      },
      // lo más reciente primero; created_at e id desempatan dos movimientos del mismo día
      orderBy: [{ date: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
      ...(page ? { take: page.limit + 1 } : {}),
    });

    const conPagador = (lista: typeof transactions) =>
      lista.map((transaction) => ({
        ...transaction,
        paidByCurrentUser: transaction.from_user_id === userId,
      }));
    if (!page) return conPagador(transactions);

    const items = transactions.slice(0, page.limit);
    const ultima = items.at(-1);
    return {
      items: conPagador(items),
      next_cursor:
        transactions.length > page.limit && ultima
          ? Buffer.from(
              JSON.stringify({
                d: ultima.date.toISOString(),
                c: ultima.created_at.toISOString(),
                i: ultima.id,
              }),
            ).toString('base64url')
          : null,
    };
  }

  private handlePrismaError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        throw new NotFoundException('No se ha encontrado el movimiento');
      }
      if (error.code === 'P2003') {
        throw new BadRequestException('No se ha encontrado la casa o la persona');
      }
    }
    throw error;
  }

  async getPagoMinimo(
    apartmentId: string,
    client: Pick<Prisma.TransactionClient, 'transaction'> = this.prisma,
  ): Promise<Pago[]> {
    const balances = await this.calcularAllBalances(apartmentId, client);
    return calcularMinimosPagos(balances);
  }

  // UT1017 (PA-1017.03): ¿tiene cuentas pendientes en el piso? Debe o le deben dinero, o tiene un
  // aviso de pago por confirmar, como quien paga o como quien cobra (el balance ya lo da por
  // pagado, pero si se rechaza la deuda vuelve). Quien sale de la casa ya no ve ni confirma sus
  // pagos, así que nadie podría saldar esa cuenta con él. Con `client` se lee dentro de una
  // transacción (la de salir de la casa, en ApartmentMembershipService)
  async tieneCuentasPendientes(
    apartmentId: string,
    userId: string,
    client: Pick<Prisma.TransactionClient, 'transaction'> = this.prisma,
  ): Promise<boolean> {
    const deudas = await this.getPagoMinimo(apartmentId, client);
    if (deudas.some((pago) => pago.deudorId === userId || pago.acreedorId === userId)) {
      return true;
    }

    const avisos = await client.transaction.count({
      where: {
        apartment_id: apartmentId,
        category: TransactionCategory.pending,
        OR: [{ from_user_id: userId }, { to_user_id: userId }],
      },
    });
    return avisos > 0;
  }

  async getPersonalSummary(
    apartmentId: string,
    userId: string,
  ): Promise<RespuestaMiBalancePersonal> {
    // RNF-01: solo los miembros del piso piden su resumen, como en getSettleUp
    await asegurarMiembro(this.prisma, apartmentId, userId);

    const payments = await this.getPagoMinimo(apartmentId);
    const userNames = await this.getPaymentUserNames(payments);
    return this.buildPersonalSummary(payments, userId, userNames);
  }

  async getPublicApartmentBalance(inviteCode: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        inviteCode,
      )
    ) {
      throw new NotFoundException(
        'El código introducido no es válido o ha caducado',
      );
    }

    const apartment = await this.prisma.apartment.findUnique({
      where: { invite_code: inviteCode },
      select: { id: true, name: true },
    });

    if (!apartment) {
      throw new NotFoundException(
        'El código introducido no es válido o ha caducado',
      );
    }

    const payments = await this.getPagoMinimo(apartment.id);
    const userNames = await this.getPaymentUserNames(payments);

    return {
      apartment: { name: apartment.name },
      globalPayments: payments.map((payment) => ({
        deudor: userNames[payment.deudorId] ?? payment.deudorId,
        acreedor: userNames[payment.acreedorId] ?? payment.acreedorId,
        monto: payment.monto,
      })),
    };
  }

  async getSettleUp(
    apartmentId: string,
    userId: string,
  ): Promise<DeudaSettleUp[]> {
    await asegurarMiembro(this.prisma, apartmentId, userId);

    const [deudas, avisos] = await Promise.all([
      this.getPagoMinimo(apartmentId),
      this.getPendingPaymentNotices(apartmentId),
    ]);

    const filas = this.combinarDeudasConAvisos(deudas, avisos);
    const userNames = await this.getPaymentUserNames(filas);
    return filas.map((fila) => this.toDeudaSettleUp(fila, userId, userNames));
  }

  private userTransactionsFilter(
    apartmentId: string | undefined,
    userId: string,
  ): Prisma.TransactionWhereInput {
    return {
      ...(apartmentId ? { apartment_id: apartmentId } : {}),
      category: SOLO_CONFIRMADAS,
      OR: [{ from_user_id: userId }, { to_user_id: userId }],
    };
  }

  private async getPaymentUserNames(
    payments: Array<Pick<Pago, 'deudorId' | 'acreedorId'>>,
  ): Promise<Record<string, string>> {
    return this.usersService.getUserNames(
      payments.flatMap((payment) => [payment.deudorId, payment.acreedorId]),
    );
  }

  private async getPendingPaymentNotices(
    apartmentId: string,
  ): Promise<AvisoPago[]> {
    return this.prisma.transaction.findMany({
      where: {
        apartment_id: apartmentId,
        category: TransactionCategory.pending,
      },
      select: {
        id: true,
        from_user_id: true,
        to_user_id: true,
        amount: true,
      },
    });
  }

  private buildPersonalSummary(
    payments: Pago[],
    userId: string,
    userNames: Record<string, string>,
  ): RespuestaMiBalancePersonal {
    const debtsAsDebtor = payments.filter(
      (payment) => payment.deudorId === userId,
    );
    const debtsAsCreditor = payments.filter(
      (payment) => payment.acreedorId === userId,
    );

    if (debtsAsDebtor.length > 0) {
      const monto = this.totalPayments(debtsAsDebtor);
      return {
        miResumen: {
          esDeudor: true,
          monto,
          conceptos: debtsAsDebtor.map(
            (payment) =>
              `Debes ${euros(payment.monto)} a ${userNames[payment.acreedorId] ?? payment.acreedorId
              }`,
          ),
        },
        mensaje: `En total, debes ${euros(monto)} para saldar cuentas.`,
      };
    }

    if (debtsAsCreditor.length > 0) {
      const monto = this.totalPayments(debtsAsCreditor);
      return {
        miResumen: {
          esDeudor: false,
          monto,
          conceptos: debtsAsCreditor.map(
            (payment) =>
              `${userNames[payment.deudorId] ?? payment.deudorId} te debe ${euros(payment.monto)}`,
          ),
        },
        mensaje: `En total, tienes ${euros(monto)} pendientes de cobro.`,
      };
    }

    return {
      miResumen: { esDeudor: false, monto: 0, conceptos: [] },
      // Quien ha pagado gastos y queda a 0 no veía por qué (H44)
      mensaje: 'Al día: lo que has pagado compensa tu parte.',
    };
  }

  private totalPayments(payments: Pago[]): number {
    const total = payments.reduce((sum, payment) => sum + payment.monto, 0);
    return parseFloat(total.toFixed(2));
  }

  // Las deudas ya descuentan los avisos de pago (cuentan como pagados), así que cada aviso va en
  // su propia fila, «pendiente de confirmar», y una deuda con la misma persona es dinero nuevo
  // (un gasto apuntado después del aviso). Antes el aviso tapaba esa deuda con su importe
  private combinarDeudasConAvisos(
    deudas: Pago[],
    avisos: AvisoPago[],
  ): FilaDeuda[] {
    const filas: FilaDeuda[] = deudas.map((deuda) => ({
      deudorId: deuda.deudorId,
      acreedorId: deuda.acreedorId,
      monto: deuda.monto,
      pagoPendienteId: null,
    }));

    return filas.concat(
      avisos.map((aviso) => ({
        deudorId: aviso.from_user_id,
        acreedorId: aviso.to_user_id,
        monto: Number(aviso.amount),
        pagoPendienteId: aviso.id,
      })),
    );
  }

  private toDeudaSettleUp(
    fila: FilaDeuda,
    userId: string,
    userNames: Record<string, string>,
  ): DeudaSettleUp {
    const rol: RolEnDeuda =
      fila.deudorId === userId
        ? 'deudor'
        : fila.acreedorId === userId
          ? 'acreedor'
          : 'ajeno';
    const pendiente = fila.pagoPendienteId !== null;

    return {
      ...fila,
      deudor: userNames[fila.deudorId] ?? fila.deudorId,
      acreedor: userNames[fila.acreedorId] ?? fila.acreedorId,
      estado: pendiente ? 'pendiente_confirmacion' : 'por_pagar',
      rol,
      acciones: this.accionesDisponibles(rol, pendiente),
    };
  }

  // El deudor avisa de que ha pagado: queda pendiente hasta que el acreedor lo confirme
  async markAsPaid(
    apartmentId: string,
    deudorId: string,
    settleDebtDto: SettleDebtDto,
  ) {
    await asegurarMiembro(this.prisma, apartmentId, deudorId);

    const deudas = await this.getPagoMinimo(apartmentId);
    const deuda = deudas.find(
      (pago) =>
        pago.deudorId === deudorId &&
        pago.acreedorId === settleDebtDto.acreedor_id,
    );

    if (!deuda) {
      // El aviso ya cuenta como pagado, así que tras avisar no queda deuda: un segundo toque
      // sobre la misma deuda tiene que decir que ya se avisó, no que no hay nada que pagar
      const avisoPrevio = await this.prisma.transaction.findFirst({
        where: {
          apartment_id: apartmentId,
          from_user_id: deudorId,
          to_user_id: settleDebtDto.acreedor_id,
          category: TransactionCategory.pending,
        },
        select: { id: true },
      });
      if (avisoPrevio) {
        throw new ConflictException(
          'Ya has avisado de este pago; falta que lo confirme',
        );
      }
      throw new NotFoundException(
        'No tienes ninguna deuda pendiente con este usuario',
      );
    }

    if (Math.abs(deuda.monto - Number(settleDebtDto.amount)) > 0.01) {
      throw new ConflictException(
        'El balance ha cambiado mientras tanto: revisa el importe y vuelve a confirmarlo',
      );
    }

    // Comprobar que no hay aviso y crearlo van en una transacción Serializable: si llegan
    // dos peticiones a la vez, Postgres aborta una (P2034) en lugar de crear dos avisos
    let pago: MoneyNotice;
    try {
      pago = await this.prisma.$transaction(
        async (tx) => {
          // Los avisos ya cuentan como pagados: si sigue debiendo al menos este importe, el aviso
          // es por dinero nuevo (p. ej. un gasto apuntado después del primer aviso). Si no, es el
          // mismo pago otra vez (dos toques seguidos)
          const saldo = await this.balanceNeto(tx, apartmentId, deudorId);
          if (saldo > -deuda.monto + 0.005) {
            throw new ConflictException(
              'Ya has avisado de este pago; falta que lo confirme',
            );
          }

          // La liquidación es un gasto (SETTLEMENT) que paga el deudor y debe entero el acreedor:
          // así entra en el balance como cualquier otro gasto y sale en la lista de gastos
          const { expense, transactions } = buildExpenseRows({
            apartmentId,
            payerId: deudorId,
            type: ExpenseType.SETTLEMENT,
            totalCents: Math.round(deuda.monto * 100),
            category: TransactionCategory.pending,
            participantIds: [deuda.acreedorId],
          });
          await tx.expense.create({ data: expense });
          await tx.transaction.createMany({ data: transactions });
          return transactions[0];
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Ya has avisado de este pago; falta que lo confirme',
        );
      }
      throw error;
    }

    // Evento de dominio, fuera de la transacción Serializable para no alargarla: aviso al
    // acreedor (UT1018)
    await this.events?.emitAsync(PAGO_MARCADO, new PagoMarcado(pago));
    return pago;
  }

  // El acreedor confirma que le ha llegado el dinero: el aviso pasa a ser un pago
  async confirmPayment(transactionId: string, userId: string) {
    await this.asegurarAvisoDelAcreedor(transactionId, userId);

    let confirmado: Transaction;
    try {
      confirmado = await this.prisma.$transaction(async (tx) => {
        const fila = await tx.transaction.update({
          // Las condiciones van también en la escritura para que sea atómica: si otra petición
          // lo ha confirmado o rechazado entretanto, Prisma no encuentra la fila (P2025) y no se
          // toca nada más. Esta escritura va siempre la primera
          where: {
            id: transactionId,
            category: TransactionCategory.pending,
            to_user_id: userId,
          },
          data: { category: TransactionCategory.payment },
        });
        // La liquidación (Expense) cambia a la vez que su deuda
        await tx.expense.update({
          where: { id: fila.expense_id },
          data: { category: TransactionCategory.payment },
        });
        return fila;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new ConflictException(
          'Este pago ya no está pendiente de confirmar',
        );
      }
      this.handlePrismaError(error);
    }

    // Evento de dominio: aviso al deudor de que su pago ha llegado (UT1018)
    await this.events?.emitAsync(PAGO_CONFIRMADO, new PagoConfirmado(confirmado));
    return confirmado;
  }

  // El acreedor dice que no le ha llegado: se descarta el aviso y la deuda sigue en pie
  async rejectPayment(transactionId: string, userId: string) {
    await this.asegurarAvisoDelAcreedor(transactionId, userId);

    let rechazado: Transaction;
    try {
      rechazado = await this.prisma.$transaction(async (tx) => {
        const descartado = await tx.transaction.delete({
          // Igual que al confirmar: nunca se borra una fila que ya no sea un aviso pendiente, y
          // esta escritura va la primera. Solo si se ha borrado el aviso se borra su liquidación
          where: {
            id: transactionId,
            category: TransactionCategory.pending,
            to_user_id: userId,
          },
        });
        await tx.expense.delete({ where: { id: descartado.expense_id } });
        return descartado;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new ConflictException(
          'Este pago ya no está pendiente de confirmar',
        );
      }
      this.handlePrismaError(error);
    }

    // Evento de dominio: aviso al deudor de que su pago no ha llegado (UT1018)
    await this.events?.emitAsync(PAGO_RECHAZADO, new PagoRechazado(rechazado));
    return rechazado;
  }

  private accionesDisponibles(
    rol: RolEnDeuda,
    pendiente: boolean,
  ): AccionSettleUp[] {
    if (rol === 'deudor' && !pendiente) return ['marcar_pagado'];
    if (rol === 'acreedor' && pendiente) {
      return ['confirmar_pago', 'rechazar_pago'];
    }
    return [];
  }


  // Todos los ids tienen que ser miembros del piso, si no es un 400 (como en createFromReceipt)
  private async asegurarParticipantes(
    apartmentId: string,
    userIds: string[],
    client: Pick<Prisma.TransactionClient, 'userApartment'> = this.prisma,
  ) {
    const esperados = new Set(userIds);
    const miembros = await client.userApartment.findMany({
      where: { apartment_id: apartmentId, user_id: { in: [...esperados] } },
      select: { user_id: true },
    });

    if (miembros.length !== esperados.size) {
      throw new BadRequestException(
        'Todas las personas del gasto tienen que vivir en la casa',
      );
    }
  }

  private async asegurarAvisoDelAcreedor(
    transactionId: string,
    userId: string,
  ) {
    const aviso = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { apartment_id: true, category: true, to_user_id: true },
    });

    if (!aviso) {
      throw new NotFoundException('No se ha encontrado el movimiento');
    }
    // UT1017 (PA-1017.01): también para quien fue de la casa y ya no lo es
    await asegurarMiembro(this.prisma, aviso.apartment_id, userId);
    if (aviso.category !== TransactionCategory.pending) {
      throw new ConflictException(
        'Este pago ya no está pendiente de confirmar',
      );
    }
    if (aviso.to_user_id !== userId) {
      throw new ForbiddenException(
        'Solo quien recibe el dinero puede confirmar el pago',
      );
    }
  }

  private async calcularAllBalances(
    apartmentId: string,
    client: Pick<Prisma.TransactionClient, 'transaction'> = this.prisma,
  ): Promise<BalanceUsuario[]> {
    const pagadores = await client.transaction.findMany({
      where: { apartment_id: apartmentId },
      select: { from_user_id: true },
      distinct: ['from_user_id'],
    });

    const deudores = await client.transaction.findMany({
      where: { apartment_id: apartmentId },
      select: { to_user_id: true },
      distinct: ['to_user_id'],
    });

    const userIdsSet = new Set<string>();
    pagadores.forEach((t) => userIdsSet.add(t.from_user_id));
    deudores.forEach((t) => userIdsSet.add(t.to_user_id));
    const userIds = Array.from(userIdsSet);

    const balancePromises = userIds.map(async (userId) => ({
      userId,
      balanceNeto: await this.balanceNeto(client, apartmentId, userId),
    }));

    return Promise.all(balancePromises);
  }

  // Lo que ha pagado menos lo que debe: positivo, le deben; negativo, debe. Un aviso de pago sin
  // confirmar cuenta ya como pagado (si se rechaza, se borra y la deuda vuelve): quien ha pagado
  // no ve que sigue debiendo, y un gasto apuntado después se suma o resta sobre lo que queda.
  // Recibe el cliente para poder leerlo también dentro de una transacción
  private async balanceNeto(
    client: Pick<Prisma.TransactionClient, 'transaction'>,
    apartmentId: string,
    userId: string,
  ): Promise<number> {
    const ingresoAgg = await client.transaction.aggregate({
      _sum: { amount: true },
      where: { apartment_id: apartmentId, from_user_id: userId },
    });

    const gastoAgg = await client.transaction.aggregate({
      _sum: { amount: true },
      where: { apartment_id: apartmentId, to_user_id: userId },
    });

    const totalPagado = Number(ingresoAgg._sum.amount ?? 0);
    const totalDebido = Number(gastoAgg._sum.amount ?? 0);
    return totalPagado - totalDebido;
  }
}

// M9: el cursor de GET /transactions?limit=…&before=…
function leerCursorDeMovimientos(valor: string | undefined) {
  if (!valor) return null;
  try {
    const cursor = JSON.parse(Buffer.from(valor, 'base64url').toString('utf8')) as {
      d: string;
      c: string;
      i: string;
    };
    if (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.i) &&
      fechaDeCursor(cursor.d) &&
      fechaDeCursor(cursor.c)
    ) {
      return cursor;
    }
  } catch {
    // cae abajo
  }
  throw new BadRequestException('El cursor de la página no es válido');
}
