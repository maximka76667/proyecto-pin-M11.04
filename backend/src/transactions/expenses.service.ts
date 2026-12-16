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
import { ExpenseType, Prisma, TransactionCategory } from '@prisma/client';
import { asegurarMiembro } from '../common/membership';
import { PrismaService } from '../prisma/prisma.service';
import { enSerializable } from '../prisma/serializable';
import {
  deudasDe,
  GASTO_BORRADO,
  GASTO_EDITADO,
  GastoBorrado,
  GastoEditado,
  TICKET_BORRADO,
  TicketBorrado,
} from './expense.events';
import { IMPORTE_SIN_DEUDAS, MAX_RECEIPT_TOTAL_CENTS } from './expense-rows';
import { centsToAmount, ExpenseSplit, splitExpense } from './expense-split';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { casaPedidaOActual } from './casa-actual';
import { fechaDeCursor } from './fecha-de-cursor';

const CAMBIADO =
  'Otra persona ha cambiado este gasto mientras lo editabas. Revisa los datos nuevos y vuelve a guardar';

// C1 (auditoría del 16-12, decidido por Unai): quien se fue de la casa salió con las cuentas a
// cero. Si después el pagador borraba el gasto o cambiaba su reparto, esa persona pasaba a deber o
// a cobrar sin poder saldarlo, y quien quedaba en la casa con ese saldo ya no podía irse ni borrar
// su cuenta. Cambiar solo el concepto, la categoría o la fecha sí se deja
export const GASTO_CON_EX_MIEMBRO =
  'En este gasto hay alguien que ya no vive en la casa: no se puede eliminar ni cambiar el importe o las personas';

interface Persona {
  id: string;
  full_name: string;
}

// Lo que debe una persona de un gasto (una Transaction)
export interface ParteDeGasto {
  transaction_id: string;
  user: Persona;
  amount: Prisma.Decimal;
}

// Un gasto: manual, liquidación o un producto de un ticket
export interface GastoItem {
  id: string;
  version: number;
  type: ExpenseType;
  concept: string | null;
  category: TransactionCategory;
  total_amount: Prisma.Decimal;
  date: Date;
  payer_participates: boolean;
  payer: Persona;
  paidByCurrentUser: boolean;
  canEdit: boolean;
  shares: ParteDeGasto[];
}

export type GastoDeLista = GastoItem & { kind: 'expense' };

// Un ticket escaneado con sus productos. total_amount es la suma de todos sus productos aunque
// quien lo mira solo vea los suyos
export interface TicketDeLista {
  kind: 'receipt';
  id: string;
  version: number;
  total_amount: Prisma.Decimal;
  date: Date;
  payer: Persona;
  paidByCurrentUser: boolean;
  canEdit: boolean;
  items: GastoItem[];
}

// M9: una página de la lista de gastos. `before` es el next_cursor de la página anterior
export interface Pagina {
  limit: number;
  before?: string;
}
export interface PaginaDeGastos {
  items: (GastoDeLista | TicketDeLista)[];
  next_cursor: string | null;
}
// Movimientos: páginas numeradas y filtro por días («AAAA-MM-DD», los dos incluidos)
export interface PaginaNumerada {
  pagina: number;
  limit: number;
  desde?: string;
  hasta?: string;
}
export interface PaginaNumeradaDeGastos {
  items: (GastoDeLista | TicketDeLista)[];
  page: number;
  total_pages: number;
  total: number;
}

const persona = { select: { id: true, full_name: true } } as const;
const GASTO_SELECT = {
  id: true,
  version: true,
  type: true,
  concept: true,
  category: true,
  total_amount: true,
  date: true,
  created_at: true,
  payer_participates: true,
  payer_id: true,
  payer: persona,
  receipt: {
    select: { id: true, version: true, total_amount: true, date: true },
  },
  transactions: {
    select: { id: true, amount: true, toUser: persona },
    orderBy: { created_at: 'asc' },
  },
} satisfies Prisma.ExpenseSelect;
type FilaDeGasto = Prisma.ExpenseGetPayload<{ select: typeof GASTO_SELECT }>;

// Lo más reciente primero. El id desempata, para que la paginación no repita ni salte filas
const ORDEN_DE_GASTOS: Prisma.ExpenseOrderByWithRelationInput[] = [
  { date: 'desc' },
  { created_at: 'desc' },
  { id: 'desc' },
];

type Cursor = { d: string; c: string; i: string; r?: string };
const escribirCursor = (cursor: Cursor) =>
  Buffer.from(JSON.stringify(cursor)).toString('base64url');
function leerCursor(valor: string | undefined): Cursor | null {
  if (!valor) return null;
  try {
    const cursor = JSON.parse(Buffer.from(valor, 'base64url').toString('utf8')) as Cursor;
    // UUID de verdad (antes valían 36 guiones) y fechas que Postgres acepta: si no, daban 500
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (
      typeof cursor.d === 'string' &&
      typeof cursor.c === 'string' &&
      uuid.test(cursor.i) &&
      (cursor.r === undefined || uuid.test(cursor.r)) &&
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

// Si dos listas tienen las mismas personas, sin mirar el orden ni los repetidos
function mismasPersonas(a: string[], b: string[]): boolean {
  const unicas = new Set(a);
  const otras = new Set(b);
  return unicas.size === otras.size && [...unicas].every((id) => otras.has(id));
}

// El reparto que ya tiene un gasto, sacado de sus deudas, para guardarlo tal cual
function repartoActual(
  expense: { payer_participates: boolean; transactions: { to_user_id: string; amount: Prisma.Decimal }[] },
  totalCents: number,
): ExpenseSplit {
  const debts = new Map(
    expense.transactions.map((deuda) => [deuda.to_user_id, Math.round(Number(deuda.amount) * 100)]),
  );
  const deben = [...debts.values()].reduce((suma, cents) => suma + cents, 0);
  return {
    debts,
    payerCents: totalCents - deben,
    payerParticipates: expense.payer_participates,
  };
}

// Las filas de gasto en el orden de la lista, con los productos de cada ticket agrupados bajo él
function agrupar(gastos: FilaDeGasto[], userId: string): (GastoDeLista | TicketDeLista)[] {
  const lista: (GastoDeLista | TicketDeLista)[] = [];
  const tickets = new Map<string, TicketDeLista>();
  for (const gasto of gastos) {
    const paidByCurrentUser = gasto.payer_id === userId;
    const item: GastoItem = {
      id: gasto.id,
      version: gasto.version,
      type: gasto.type,
      concept: gasto.concept,
      category: gasto.category,
      total_amount: gasto.total_amount,
      date: gasto.date,
      payer_participates: gasto.payer_participates,
      payer: gasto.payer,
      paidByCurrentUser,
      // Las liquidaciones solo se gestionan desde el flujo de saldar deudas
      canEdit: paidByCurrentUser && gasto.type !== ExpenseType.SETTLEMENT,
      shares: gasto.transactions.map((deuda) => ({
        transaction_id: deuda.id,
        user: deuda.toUser,
        amount: deuda.amount,
      })),
    };

    if (!gasto.receipt) {
      lista.push({ ...item, kind: 'expense' });
      continue;
    }
    const existente = tickets.get(gasto.receipt.id);
    if (existente) {
      existente.items.push(item);
      continue;
    }
    const ticket: TicketDeLista = {
      kind: 'receipt',
      id: gasto.receipt.id,
      version: gasto.receipt.version,
      total_amount: gasto.receipt.total_amount,
      date: gasto.receipt.date,
      payer: gasto.payer,
      paidByCurrentUser,
      canEdit: paidByCurrentUser,
      items: [item],
    };
    tickets.set(gasto.receipt.id, ticket);
    lista.push(ticket);
  }
  return lista;
}

// Editar y borrar gastos y tickets. Toda escritura comprueba `version` en el propio where, así
// que si dos personas editan a la vez una de las dos recibe 409 en lugar de pisar a la otra.
// Los balances salen solo de las deudas (Transaction): aquí se reescriben en el sitio, sin
// borrar y volver a crear, para que sus ids no cambien.
@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se emiten eventos ni hay avisos
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // Los gastos que ve una persona: los que pagó y aquellos de los que debe algo. Los avisos de
  // pago pendientes no cuentan hasta que el acreedor los confirma. Los productos de un mismo
  // ticket se agrupan bajo el ticket; el que paga ve todos y cada deudor solo los suyos.
  //
  // M9: con `page` devuelve solo una página ({ items, next_cursor }); sin ella, todo el historial
  // como antes. Un ticket nunca queda partido entre dos páginas
  async list(
    apartmentId: string | undefined,
    userId: string,
  ): Promise<(GastoDeLista | TicketDeLista)[]>;
  async list(
    apartmentId: string | undefined,
    userId: string,
    page: Pagina,
  ): Promise<PaginaDeGastos>;
  async list(
    apartmentId: string | undefined,
    userId: string,
    page?: Pagina,
  ): Promise<(GastoDeLista | TicketDeLista)[] | PaginaDeGastos> {
    // UT1017 (PA-1017.01): los gastos de una casa solo los pide alguien de esa casa. Antes quien
    // no era del piso recibía 200 con una lista vacía
    if (apartmentId) await asegurarMiembro(this.prisma, apartmentId, userId);

    const casa = await casaPedidaOActual(this.prisma, apartmentId, userId);
    const visibles = this.visiblesPara(casa, userId);
    if (!page) {
      const gastos = await this.prisma.expense.findMany({
        where: visibles,
        select: GASTO_SELECT,
        orderBy: ORDEN_DE_GASTOS,
      });
      return agrupar(gastos, userId);
    }

    const cursor = leerCursor(page.before);
    const condiciones: Prisma.ExpenseWhereInput[] = [visibles];
    if (cursor) {
      const fecha = new Date(cursor.d);
      const creado = new Date(cursor.c);
      condiciones.push({
        OR: [
          { date: { lt: fecha } },
          { date: fecha, created_at: { lt: creado } },
          { date: fecha, created_at: creado, id: { lt: cursor.i } },
        ],
      });
      // Los productos del último ticket de la página anterior ya salieron enteros
      if (cursor.r) {
        condiciones.push({ OR: [{ receipt_id: null }, { receipt_id: { not: cursor.r } }] });
      }
    }
    const filas = await this.prisma.expense.findMany({
      where: { AND: condiciones },
      select: GASTO_SELECT,
      orderBy: ORDEN_DE_GASTOS,
      take: page.limit + 1,
    });
    const hayMas = filas.length > page.limit;
    const pagina = filas.slice(0, page.limit);
    const ultima = pagina.at(-1);
    // El ticket de la última fila se completa con el resto de sus productos, para no partirlo
    if (ultima?.receipt) {
      const yaEstan = new Set(pagina.map(({ id }) => id));
      const resto = await this.prisma.expense.findMany({
        where: { AND: [visibles, { receipt_id: ultima.receipt.id }] },
        select: GASTO_SELECT,
        orderBy: ORDEN_DE_GASTOS,
      });
      pagina.push(...resto.filter(({ id }) => !yaEstan.has(id)));
    }
    return {
      items: agrupar(pagina, userId),
      next_cursor:
        hayMas && ultima
          ? escribirCursor({
              d: ultima.date.toISOString(),
              c: ultima.created_at.toISOString(),
              i: ultima.id,
              ...(ultima.receipt ? { r: ultima.receipt.id } : {}),
            })
          : null,
    };
  }

  // Movimientos: la página `pagina` de la lista, contando cada gasto suelto o ticket como una
  // entrada (un ticket no se parte entre dos páginas), y solo los días entre `desde` y `hasta`.
  // Una página que ya no existe (p. ej. tras borrar) devuelve la última
  async listPorPaginas(
    apartmentId: string | undefined,
    userId: string,
    opciones: PaginaNumerada,
  ): Promise<PaginaNumeradaDeGastos> {
    if (apartmentId) await asegurarMiembro(this.prisma, apartmentId, userId);

    const casa = await casaPedidaOActual(this.prisma, apartmentId, userId);
    const visibles = this.visiblesPara(casa, userId);
    const dias: Prisma.DateTimeFilter = {};
    if (opciones.desde) dias.gte = new Date(`${opciones.desde}T00:00:00.000Z`);
    if (opciones.hasta) dias.lte = new Date(`${opciones.hasta}T00:00:00.000Z`);
    const conFechas: Prisma.ExpenseWhereInput = {
      AND: [visibles, ...(opciones.desde || opciones.hasta ? [{ date: dias }] : [])],
    };

    // Solo las claves, para contar las entradas y saber cuáles caen en esta página
    const claves = await this.prisma.expense.findMany({
      where: conFechas,
      select: { id: true, receipt_id: true },
      orderBy: ORDEN_DE_GASTOS,
    });
    const entradas: string[] = [];
    const vistas = new Set<string>();
    for (const { id, receipt_id } of claves) {
      const clave = receipt_id ?? id;
      if (!vistas.has(clave)) {
        vistas.add(clave);
        entradas.push(clave);
      }
    }

    const total = entradas.length;
    const totalPaginas = Math.max(1, Math.ceil(total / opciones.limit));
    const pagina = Math.min(opciones.pagina, totalPaginas);
    const deEstaPagina = entradas.slice((pagina - 1) * opciones.limit, pagina * opciones.limit);
    const filas = deEstaPagina.length
      ? await this.prisma.expense.findMany({
          where: {
            AND: [
              visibles,
              { OR: [{ id: { in: deEstaPagina } }, { receipt_id: { in: deEstaPagina } }] },
            ],
          },
          select: GASTO_SELECT,
          orderBy: ORDEN_DE_GASTOS,
        })
      : [];

    return { items: agrupar(filas, userId), page: pagina, total_pages: totalPaginas, total };
  }

  // M9: un gasto o un ticket suelto, con la misma forma que en la lista. Lo usan el editor y la
  // app al abrir un gasto antiguo desde un aviso, que con la lista paginada puede no estar cargado.
  // `id` es el de un gasto o el de un ticket
  async findOne(id: string, userId: string): Promise<GastoDeLista | TicketDeLista> {
    const visibles = this.visiblesPara(undefined, userId);
    const primera = await this.prisma.expense.findFirst({
      where: { AND: [visibles, { OR: [{ id }, { receipt_id: id }] }] },
      select: { ...GASTO_SELECT, apartment_id: true },
    });
    if (!primera) throw new NotFoundException('No se encontró el gasto');
    await asegurarMiembro(this.prisma, primera.apartment_id, userId);

    const filas = primera.receipt
      ? await this.prisma.expense.findMany({
          where: { AND: [visibles, { receipt_id: primera.receipt.id }] },
          select: GASTO_SELECT,
          orderBy: ORDEN_DE_GASTOS,
        })
      : [primera];
    return agrupar(filas, userId)[0];
  }

  private visiblesPara(apartmentId: string | undefined, userId: string): Prisma.ExpenseWhereInput {
    return {
      ...(apartmentId ? { apartment_id: apartmentId } : {}),
      category: { not: TransactionCategory.pending },
      OR: [{ payer_id: userId }, { transactions: { some: { to_user_id: userId } } }],
    };
  }

  async update(id: string, dto: UpdateExpenseDto, userId: string) {
    const expense = await this.cargarEditable(id, userId);
    if (expense.version !== dto.version) {
      throw new ConflictException(CAMBIADO);
    }

    const totalCents =
      dto.amount !== undefined
        ? Math.round(Number(dto.amount) * 100)
        : Math.round(Number(expense.total_amount) * 100);
    const actuales = expense.transactions;
    // Las personas de ahora: los deudores y, si repartía, el pagador
    const personasActuales = [
      ...actuales.map((deuda) => deuda.to_user_id),
      ...(expense.payer_participates ? [expense.payer_id] : []),
    ];
    // Sin lista nueva se mantienen las personas de ahora
    const participantIds = dto.participant_ids ?? personasActuales;
    // Con otro importe o con otras personas, todos los que deban tienen que vivir aún en la casa:
    // si no, el pagador podía subir un gasto viejo y cargarle una deuda a quien ya se fue, que no
    // puede verla ni saldarla. Cambiar solo el concepto, la categoría o la fecha sí se deja.
    // La app manda siempre la lista de personas: se compara el conjunto, no si viene o no
    const cambiaElReparto =
      totalCents !== Math.round(Number(expense.total_amount) * 100) ||
      !mismasPersonas(participantIds, personasActuales);
    // Sin cambios en el reparto se quedan las deudas de ahora. Un producto de un ticket se repartió
    // con splitReceipt, que mira el ticket entero: rehacerlo con splitExpense al cambiar solo el
    // concepto movía céntimos de una persona a otra (auditoría del 16-12)
    const split = cambiaElReparto
      ? splitExpense(totalCents, expense.payer_id, participantIds)
      : repartoActual(expense, totalCents);

    // Un gasto manual sin ningún deudor no tiene sentido; en un ticket un producto puede
    // quedarse a cuenta del que paga
    if (!expense.receipt_id && split.debts.size === 0) {
      // Con otras personas en el reparto, lo que falla es el importe (0,01 € entre dos)
      throw new BadRequestException(
        participantIds.some((id) => id !== expense.payer_id)
          ? IMPORTE_SIN_DEUDAS
          : 'Elige al menos a otra persona, además de quien paga, para repartir el gasto',
      );
    }
    const deudoresActuales = actuales.map((deuda) => deuda.to_user_id);
    if (cambiaElReparto) {
      await this.asegurarDeudoresEnLaCasa(expense.apartment_id, deudoresActuales);
      await this.asegurarMiembros(expense.apartment_id, [...split.debts.keys()]);
    }

    const date = dto.date ? new Date(dto.date) : undefined;

    // Las personas del reparto se vuelven a mirar dentro de la transacción (auditoría del 11-12):
    // si alguien salía de la casa a la vez que se le metía en el gasto, se quedaba fuera con la
    // deuda. Ver enSerializable
    const actualizado = await enSerializable(this.prisma, async (tx) => {
      if (cambiaElReparto) {
        await this.asegurarDeudoresEnLaCasa(expense.apartment_id, deudoresActuales, tx);
        await this.asegurarMiembros(expense.apartment_id, [...split.debts.keys()], tx);
      }
      // Esta escritura va la primera: si la versión ya no coincide no se toca nada más
      const { count } = await tx.expense.updateMany({
        where: { id, version: dto.version },
        data: {
          total_amount: centsToAmount(totalCents),
          concept: dto.concept,
          category: dto.category,
          date,
          payer_participates: split.payerParticipates,
          version: { increment: 1 },
        },
      });
      if (count === 0) {
        throw new ConflictException(CAMBIADO);
      }

      const porDeudor = new Map(
        actuales.map((deuda) => [deuda.to_user_id, deuda.id]),
      );
      const nuevas: Prisma.TransactionCreateManyInput[] = [];
      for (const [debtorId, cents] of split.debts) {
        const filaId = porDeudor.get(debtorId);
        if (filaId) {
          await tx.transaction.update({
            where: { id: filaId },
            data: {
              amount: centsToAmount(cents),
              concept: dto.concept,
              category: dto.category,
              date,
            },
          });
        } else {
          nuevas.push({
            id: randomUUID(),
            expense_id: id,
            apartment_id: expense.apartment_id,
            from_user_id: expense.payer_id,
            to_user_id: debtorId,
            amount: centsToAmount(cents),
            concept: dto.concept ?? expense.concept,
            category: dto.category ?? expense.category,
            date: date ?? expense.date,
          });
        }
      }

      const sobrantes = actuales
        .filter((deuda) => !split.debts.has(deuda.to_user_id))
        .map((deuda) => deuda.id);
      if (sobrantes.length > 0) {
        await tx.transaction.deleteMany({ where: { id: { in: sobrantes } } });
      }
      if (nuevas.length > 0) {
        await tx.transaction.createMany({ data: nuevas });
      }

      if (expense.receipt_id) {
        await this.recalcularTicket(tx, expense.receipt_id);
      }

      return tx.expense.findUnique({
        where: { id },
        include: { transactions: true },
      });
    });

    // Evento de dominio, ya con la edición guardada: las deudas de antes y las de después.
    // NotificationsListener decide a quién avisar y de qué (UT1018)
    if (actualizado) {
      await this.events?.emitAsync(
        GASTO_EDITADO,
        new GastoEditado(deudasDe(expense), actualizado.transactions, userId),
      );
    }
    return actualizado;
  }

  async remove(id: string, version: number, userId: string) {
    const expense = await this.cargarEditable(id, userId);
    if (expense.version !== version) {
      throw new ConflictException(CAMBIADO);
    }
    const deudores = expense.transactions.map((deuda) => deuda.to_user_id);
    await this.asegurarDeudoresEnLaCasa(expense.apartment_id, deudores);

    // Serializable, como salir de la casa: si un deudor se va a la vez, una de las dos se repite y
    // ve lo que hizo la otra
    await enSerializable(this.prisma, async (tx) => {
      await this.asegurarDeudoresEnLaCasa(expense.apartment_id, deudores, tx);
      // Las deudas se borran en cascada con el gasto
      const { count } = await tx.expense.deleteMany({ where: { id, version } });
      if (count === 0) {
        throw new ConflictException(CAMBIADO);
      }

      if (expense.receipt_id) {
        const quedan = await tx.expense.count({
          where: { receipt_id: expense.receipt_id },
        });
        if (quedan === 0) {
          // Era el último producto: un ticket sin productos no se queda
          await tx.receipt.deleteMany({ where: { id: expense.receipt_id } });
        } else {
          await this.recalcularTicket(tx, expense.receipt_id);
        }
      }
    });

    // Evento de dominio: las deudas que tenía (cada persona tiene una sola en un gasto o en un
    // producto). NotificationsListener manda un «Gasto eliminado» a cada deudor (UT1018)
    await this.events?.emitAsync(GASTO_BORRADO, new GastoBorrado(deudasDe(expense)));
    return { id };
  }

  // Borra el ticket entero: sus productos y las deudas de cada producto
  async removeReceipt(id: string, version: number, userId: string) {
    const receipt = await this.prisma.receipt.findUnique({
      where: { id },
      select: {
        apartment_id: true,
        payer_id: true,
        version: true,
        // Para el aviso: cuánto debía cada persona de todo el ticket
        expenses: {
          select: {
            category: true,
            transactions: {
              select: {
                id: true,
                to_user_id: true,
                amount: true,
                concept: true,
                category: true,
              },
            },
          },
        },
      },
    });
    if (!receipt) {
      throw new NotFoundException('No se ha encontrado el ticket');
    }
    // UT1017 (PA-1017.01): quien pagó el ticket y ya no es de la casa tampoco lo toca
    await asegurarMiembro(this.prisma, receipt.apartment_id, userId);
    if (receipt.payer_id !== userId) {
      throw new ForbiddenException(
        'Solo quien creó el gasto puede editarlo o eliminarlo',
      );
    }
    if (receipt.version !== version) {
      throw new ConflictException(CAMBIADO);
    }
    const deudores = receipt.expenses.flatMap((producto) =>
      producto.transactions.map((deuda) => deuda.to_user_id),
    );
    await this.asegurarDeudoresEnLaCasa(receipt.apartment_id, deudores);

    await enSerializable(this.prisma, async (tx) => {
      await this.asegurarDeudoresEnLaCasa(receipt.apartment_id, deudores, tx);
      const { count } = await tx.receipt.deleteMany({ where: { id, version } });
      if (count === 0) {
        throw new ConflictException(CAMBIADO);
      }
    });

    // Evento de dominio con las deudas de todos los productos: NotificationsListener manda un
    // solo «Gasto eliminado» por persona con lo que debía de todo el ticket (UT1018). Sin emisor
    // (p. ej. en los tests que no lo dan) ni se preparan
    if (this.events) {
      const deudas = receipt.expenses.flatMap((producto) =>
        deudasDe({
          apartment_id: receipt.apartment_id,
          payer_id: receipt.payer_id,
          transactions: producto.transactions,
        }),
      );
      await this.events.emitAsync(
        TICKET_BORRADO,
        new TicketBorrado(
          {
            id,
            apartment_id: receipt.apartment_id,
            payer_id: receipt.payer_id,
            category: receipt.expenses[0]?.category ?? TransactionCategory.supplies,
          },
          deudas,
        ),
      );
    }
    return { id };
  }

  // El total del ticket es la suma de sus productos. Primero se escribe en la fila del ticket
  // (eso la bloquea hasta que termine la transacción) y después se suma: dos ediciones a la vez
  // de productos del mismo ticket se turnan y la segunda ve ya la primera
  private async recalcularTicket(
    tx: Prisma.TransactionClient,
    receiptId: string,
  ) {
    await tx.receipt.update({
      where: { id: receiptId },
      data: { version: { increment: 1 } },
    });
    const { _sum } = await tx.expense.aggregate({
      _sum: { total_amount: true },
      where: { receipt_id: receiptId },
    });
    const totalCents = Math.round(Number(_sum.total_amount ?? 0) * 100);
    if (totalCents > MAX_RECEIPT_TOTAL_CENTS) {
      throw new BadRequestException('El total del ticket no puede pasar de 10.000,00 €');
    }
    await tx.receipt.update({
      where: { id: receiptId },
      data: { total_amount: centsToAmount(totalCents) },
    });
  }

  private async cargarEditable(id: string, userId: string) {
    const expense = await this.prisma.expense.findUnique({
      where: { id },
      select: {
        id: true,
        apartment_id: true,
        payer_id: true,
        receipt_id: true,
        type: true,
        version: true,
        total_amount: true,
        concept: true,
        category: true,
        date: true,
        payer_participates: true,
        // Importe, concepto y categoría: con ellos se redactan los avisos de editar y borrar
        transactions: {
          select: {
            id: true,
            to_user_id: true,
            amount: true,
            concept: true,
            category: true,
          },
        },
      },
    });

    if (!expense) {
      throw new NotFoundException('No se ha encontrado el gasto');
    }
    // UT1017 (PA-1017.01): quien pagó el gasto y ya no es de la casa tampoco lo toca
    await asegurarMiembro(this.prisma, expense.apartment_id, userId);
    if (expense.type === ExpenseType.SETTLEMENT) {
      throw new ConflictException(
        'Los pagos de deudas no se pueden editar ni borrar desde aquí',
      );
    }
    if (expense.payer_id !== userId) {
      throw new ForbiddenException(
        'Solo quien creó el gasto puede editarlo o eliminarlo',
      );
    }
    return expense;
  }

  // C1: 409 si alguno de los que deben en el gasto ya no vive en la casa. Ver GASTO_CON_EX_MIEMBRO
  private async asegurarDeudoresEnLaCasa(
    apartmentId: string,
    deudorIds: string[],
    client: Prisma.TransactionClient = this.prisma,
  ) {
    const distintos = [...new Set(deudorIds)];
    if (distintos.length === 0) return;
    const enLaCasa = await client.userApartment.count({
      where: { apartment_id: apartmentId, user_id: { in: distintos } },
    });
    if (enLaCasa !== distintos.length) {
      throw new ConflictException(GASTO_CON_EX_MIEMBRO);
    }
  }

  private async asegurarMiembros(
    apartmentId: string,
    userIds: string[],
    client: Prisma.TransactionClient = this.prisma,
  ) {
    if (userIds.length === 0) return;
    const miembros = await client.userApartment.findMany({
      where: { apartment_id: apartmentId, user_id: { in: userIds } },
      select: { user_id: true },
    });
    if (miembros.length !== new Set(userIds).size) {
      throw new BadRequestException(
        'Todas las personas del gasto tienen que vivir en la casa',
      );
    }
  }
}
