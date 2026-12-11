import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AssignmentStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { asegurarMiembro } from '../common/membership';
import { DocumentsStorageService } from '../documents/documents-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { todayKey } from '../tasks/planner/calendar-time';
import { TransactionsService } from '../transactions/transactions.service';
import { MIEMBRO_SALIDO, MiembroSalido } from './apartment.events';

// UT1017 · Administrar / salir de una casa. El administrador de una casa es su landlord_id, que
// create() rellena con quien la crea. Cada casa tiene un único administrador
export const ANTES_DA_EL_ROL = 'Antes de salir, da el rol de administrador a otro miembro';
export const CON_DEUDAS = 'No puedes abandonar la casa con deudas pendientes';
export const SOLO_ADMIN_DA_EL_ROL =
  'Solo el administrador de la casa puede dar el rol de administrador';
export const SOLO_ADMIN_ELIMINA = 'Solo el administrador de la casa puede eliminar miembros';
export const PARA_SALIR_ABANDONA = 'Para salir de la casa, usa Abandonar la casa';
export const NO_ES_MIEMBRO = 'Esa persona no es miembro de esta casa';

// Turnos que se quitan al salir: los que aún no se han hecho, de hoy en adelante
const TURNOS_SIN_HACER: AssignmentStatus[] = [
  AssignmentStatus.pending,
  AssignmentStatus.accepted,
];

@Injectable()
export class ApartmentMembershipService {
  private readonly logger = new Logger(ApartmentMembershipService.name);
  // Como en ApartmentsService: sin estado, se crea aquí para no tener que darlo en cada módulo
  private readonly documentsStorage = new DocumentsStorageService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se emiten eventos ni hay avisos
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // PA-1017.02 a PA-1017.04: el usuario abandona la casa
  async leave(apartmentId: string, userId: string) {
    await asegurarMiembro(this.prisma, apartmentId, userId);

    // PA-1017.04: el administrador no sale sin dar antes su rol. Si es la única persona de la
    // casa no hay a quién dárselo: la casa se borra y sale. No se miran las deudas, porque ya no
    // queda nadie con quien saldarlas y se quedaría atrapado en la casa
    if (await this.esAdministrador(apartmentId, userId)) {
      const personas = await this.prisma.userApartment.count({
        where: { apartment_id: apartmentId },
      });
      if (personas > 1) {
        throw new ConflictException(ANTES_DA_EL_ROL);
      }
      await this.eliminarCasa(apartmentId);
      return { apartment_id: apartmentId, deleted: true };
    }

    // PA-1017.03: con dinero por pagar o por cobrar, o con un pago aún sin confirmar, no sale
    if (await this.transactions.tieneCuentasPendientes(apartmentId, userId)) {
      throw new ConflictException(CON_DEUDAS);
    }

    // Si mientras tanto le han dado el rol de administrador, no sale: tendría que darlo antes
    await this.sacarDeLaCasa(
      apartmentId,
      userId,
      { OR: [{ landlord_id: null }, { landlord_id: { not: userId } }] },
      ANTES_DA_EL_ROL,
    );
    await this.avisarSalida(apartmentId, userId, false);
    return { apartment_id: apartmentId };
  }

  // UT1701: el administrador elimina a otro miembro. Mismas reglas que salir uno mismo
  // (PA-1017.03 y PA-1017.04) y la misma limpieza, para que la casa quede igual en los dos casos
  async removeMember(apartmentId: string, adminId: string, targetId: string) {
    await asegurarMiembro(this.prisma, apartmentId, adminId);
    if (!(await this.esAdministrador(apartmentId, adminId))) {
      throw new ForbiddenException(SOLO_ADMIN_ELIMINA);
    }
    // El administrador no se elimina a sí mismo: para irse tiene que dar antes su rol y salir.
    // Como cada casa tiene un único administrador, a quien se elimina nunca es admin
    if (targetId === adminId) {
      throw new BadRequestException(PARA_SALIR_ABANDONA);
    }

    const miembro = await this.prisma.userApartment.findUnique({
      where: {
        user_id_apartment_id: { user_id: targetId, apartment_id: apartmentId },
      },
      select: { user: { select: { id: true, full_name: true } } },
    });
    if (!miembro) {
      throw new BadRequestException(NO_ES_MIEMBRO);
    }

    // PA-1017.03 aplicada a quien se elimina: con cuentas pendientes no sale de la casa
    if (await this.transactions.tieneCuentasPendientes(apartmentId, targetId)) {
      throw new ConflictException(
        `No puedes eliminar a ${miembro.user.full_name}: tiene deudas pendientes`,
      );
    }

    // Solo si quien elimina sigue siendo el administrador (no ha dado el rol mientras tanto)
    await this.sacarDeLaCasa(
      apartmentId,
      targetId,
      { landlord_id: adminId },
      SOLO_ADMIN_ELIMINA,
    );
    // M10: quien ha sido expulsado lo ve al volver a entrar en la app («Te han sacado de…»). Sus
    // avisos ya no le llegan (son de una casa en la que no está), así que va en su usuario
    const casa = await this.prisma.apartment.findUnique({
      where: { id: apartmentId },
      select: { name: true },
    });
    await this.prisma.user.update({
      where: { id: targetId },
      data: { removed_from_house: casa?.name ?? 'tu casa' },
    });
    await this.avisarSalida(apartmentId, targetId, true);
    return { apartment_id: apartmentId, user_id: targetId };
  }

  // M10: el resto de la casa recibe «X ha salido de la casa» o «X ya no está en la casa»
  private async avisarSalida(apartmentId: string, userId: string, expulsado: boolean) {
    if (!this.events) return;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { full_name: true },
    });
    await this.events.emitAsync(
      MIEMBRO_SALIDO,
      new MiembroSalido({
        apartment_id: apartmentId,
        user_id: userId,
        user_name: user?.full_name ?? 'Un compañero',
        expulsado,
      }),
    );
  }

  // Lo que tenía pendiente en la casa se va con él; el historial (tareas hechas, puntos y
  // gastos) se queda. Lo usan salir de la casa y eliminar a un miembro.
  //
  // Lo primero es escribir en la fila de la casa (código de invitación nuevo) con la condición
  // `casaSigue`. giveAdminRole también escribe primero en esa fila, así que Postgres hace esperar
  // a la segunda y, cuando le toca, vuelve a evaluar la condición con el administrador que haya
  // entonces. Antes, salir y recibir el rol a la vez dejaba landlord_id en alguien que ya no era
  // miembro y la casa sin nadie que pudiera administrarla
  private async sacarDeLaCasa(
    apartmentId: string,
    userId: string,
    casaSigue: Prisma.ApartmentWhereInput,
    siHaCambiado: string,
  ) {
    const hoy = new Date(`${todayKey()}T00:00:00.000Z`);
    const ahora = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Código de invitación nuevo: quien sale (o a quien se expulsa) lo conoce y con el viejo
      // podría volver a entrar, o seguir viendo el balance público de la casa
      const { count } = await tx.apartment.updateMany({
        where: { AND: [{ id: apartmentId }, casaSigue] },
        data: { invite_code: randomUUID() },
      });
      if (count === 0) {
        throw new ConflictException(siHaCambiado);
      }

      const tareas = await tx.task.findMany({
        where: { apartment_id: apartmentId },
        select: { id: true },
      });
      const tareasDeLaCasa = { in: tareas.map(({ id }) => id) };

      await tx.taskSwapRequest.deleteMany({
        where: {
          apartment_id: apartmentId,
          status: 'pending',
          OR: [{ from_user_id: userId }, { to_user_id: userId }],
        },
      });
      // Sus turnos sin hacer de hoy en adelante: las tareas quedan libres para reasignarlas.
      // Los que esperan verificación se quedan: el trabajo ya está hecho y el verificador lo
      // puede confirmar aunque se haya ido (los puntos van a su historial)
      await tx.taskAssignment.deleteMany({
        where: {
          user_id: userId,
          task_id: tareasDeLaCasa,
          status: { in: TURNOS_SIN_HACER },
          due_date: { gte: hoy },
        },
      });
      await tx.taskPreference.deleteMany({
        where: { user_id: userId, task_id: tareasDeLaCasa },
      });
      // Las tareas que le tocaba verificar quedan con el plazo vencido: la próxima vez que se
      // consulten, TaskVerificationsService.reassignExpired se las pasa a otro miembro y le avisa
      await tx.taskAssignment.updateMany({
        where: {
          verifier_id: userId,
          task_id: tareasDeLaCasa,
          status: AssignmentStatus.waiting_verification,
        },
        data: { verification_deadline: ahora },
      });
      await tx.userApartment.deleteMany({
        where: { user_id: userId, apartment_id: apartmentId },
      });
    });
  }

  // La última persona sale de la casa: se borra entera. Lo que el esquema no borra en cascada
  // (gastos, tickets, tareas y sus turnos) va antes, en este orden; al borrar los turnos caen sus
  // avisos e intercambios, y al borrar la casa, los miembros, puntos, notas y documentos. Los
  // archivos de los documentos están en Storage y no caen con la fila: se apuntan antes y se
  // borran después, como en ApartmentsService.remove (antes se quedaban allí huérfanos)
  private async eliminarCasa(apartmentId: string) {
    const documentos = this.prisma.apartmentDocument
      ? await this.prisma.apartmentDocument.findMany({
          where: { apartment_id: apartmentId, storage_path: { not: null } },
          select: { storage_path: true },
        })
      : [];
    await this.prisma.$transaction(async (tx) => {
      await tx.transaction.deleteMany({ where: { apartment_id: apartmentId } });
      await tx.expense.deleteMany({ where: { apartment_id: apartmentId } });
      await tx.receipt.deleteMany({ where: { apartment_id: apartmentId } });
      await tx.taskAssignment.deleteMany({ where: { task: { apartment_id: apartmentId } } });
      await tx.task.deleteMany({ where: { apartment_id: apartmentId } });
      await tx.apartment.delete({ where: { id: apartmentId } });
    });

    const rutas = documentos.flatMap((d) => (d.storage_path ? [d.storage_path] : []));
    const resultados = await Promise.allSettled(
      rutas.map((ruta) => this.documentsStorage.remove(ruta)),
    );
    const fallidos = resultados.filter((r) => r.status === 'rejected').length;
    if (fallidos > 0) {
      this.logger.warn(
        `Casa borrada al salir: ${fallidos} de ${rutas.length} archivos no se han podido borrar de Storage`,
      );
    }
  }

  // PA-1017.05: el administrador da su rol a otro miembro y pasa a ser un miembro más
  async giveAdminRole(apartmentId: string, userId: string, newAdminId: string) {
    await asegurarMiembro(this.prisma, apartmentId, userId);
    if (!(await this.esAdministrador(apartmentId, userId))) {
      throw new ForbiddenException(SOLO_ADMIN_DA_EL_ROL);
    }
    if (newAdminId === userId) {
      throw new BadRequestException('Ya eres el administrador de esta casa');
    }

    const elegido = await this.prisma.userApartment.findUnique({
      where: {
        user_id_apartment_id: { user_id: newAdminId, apartment_id: apartmentId },
      },
      select: { user: { select: { id: true, full_name: true } } },
    });
    if (!elegido) {
      throw new BadRequestException(NO_ES_MIEMBRO);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        // La condición va en la escritura: si otra petición ya le quitó el rol, no cambia nada
        const { count } = await tx.apartment.updateMany({
          where: { id: apartmentId, landlord_id: userId },
          data: { landlord_id: newAdminId },
        });
        if (count === 0) {
          throw new ForbiddenException(SOLO_ADMIN_DA_EL_ROL);
        }
        // Con la fila de la casa ya bloqueada, se vuelve a mirar que el elegido siga dentro: si
        // ha salido mientras tanto (sacarDeLaCasa), la transacción se deshace
        const sigue = await tx.userApartment.findUnique({
          where: {
            user_id_apartment_id: { user_id: newAdminId, apartment_id: apartmentId },
          },
          select: { user_id: true },
        });
        if (!sigue) {
          throw new BadRequestException(NO_ES_MIEMBRO);
        }
      });
    } catch (error) {
      // Regla única (landlord_id, name): ya administra otra casa que se llama igual
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          `${elegido.user.full_name} ya administra otra casa con el mismo nombre`,
        );
      }
      throw error;
    }

    return { apartment_id: apartmentId, admin: elegido.user };
  }

  private async esAdministrador(apartmentId: string, userId: string) {
    const apartment = await this.prisma.apartment.findUnique({
      where: { id: apartmentId },
      select: { landlord_id: true },
    });
    return apartment?.landlord_id === userId;
  }
}
