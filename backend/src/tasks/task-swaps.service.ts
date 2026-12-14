import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AssignmentStatus, Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  INTERCAMBIO_ACEPTADO,
  INTERCAMBIO_CANCELADO,
  INTERCAMBIO_RECHAZADO,
  INTERCAMBIO_SOLICITADO,
  IntercambioAceptado,
  IntercambioCancelado,
  IntercambioRechazado,
  IntercambioSolicitado,
} from './task.events';
import { PrismaService } from '../prisma/prisma.service';
import { enSerializable } from '../prisma/serializable';
import { fechaEnCasa } from '../common/app-time-zone';
import { asegurarMiembro } from '../common/membership';
import { AssignmentOverlapException, TasksService } from './tasks.service';

// Una tarea esperando verificación o ya completada no se puede intercambiar: cambiar su dueño
// haría que los puntos fueran a quien no la hizo (o que el verificador se confirmara a sí mismo)
const NOT_SWAPPABLE: AssignmentStatus[] = [
  AssignmentStatus.waiting_verification,
  AssignmentStatus.completed,
];
const NOT_SWAPPABLE_MESSAGE =
  'No se puede intercambiar una tarea que está completada o esperando verificación';

// Datos mínimos de una asignación necesarios para validar y ejecutar un intercambio.
const ASSIGNMENT_SELECT = {
  id: true,
  user_id: true,
  status: true,
  due_date: true,
  due_time: true,
  start_minute: true,
  user: { select: { id: true, full_name: true } },
  task: {
    select: {
      id: true,
      title: true,
      apartment_id: true,
      duration_minutes: true,
    },
  },
} satisfies Prisma.TaskAssignmentSelect;

type AssignmentForSwap = Prisma.TaskAssignmentGetPayload<{
  select: typeof ASSIGNMENT_SELECT;
}>;

// due_date se guarda a medianoche UTC del día del turno: hoy, en la zona horaria de la casa
const inicioDeHoy = () => new Date(`${fechaEnCasa()}T00:00:00.000Z`);

const TURNO_PASADO = 'No se puede cambiar un turno de un día que ya ha pasado';
const CAMBIO_DE_MANOS =
  'Una de las tareas ha cambiado mientras tanto: vuelve a mirarlo';
const YA_NO_PENDIENTE = 'La petición de intercambio ya no está pendiente';

function assertNoPasado(...asignaciones: { due_date: Date }[]) {
  const hoy = inicioDeHoy();
  if (asignaciones.some((a) => a.due_date < hoy)) throw new ConflictException(TURNO_PASADO);
}

@Injectable()
export class TaskSwapsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasksService: TasksService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se emiten eventos ni hay avisos
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // Tareas de OTROS miembros del piso que el usuario podría pedir a cambio: deben estar
  // asignadas y no implicadas ya en otro intercambio pendiente. Con `fromAssignmentId` (el turno
  // propio que se ofrece), cada candidato lleva en `conflict` por qué chocaría con las tareas ya
  // asignadas, o null (H8: antes solo se sabía al pedirlo)
  async listSwappableTasks(
    apartmentId: string,
    currentUserId: string,
    fromAssignmentId?: string,
  ) {
    await this.tasksService.assertMember(apartmentId, currentUserId);

    const lockedIds = await this.pendingAssignmentIds(apartmentId);

    const candidates = await this.prisma.taskAssignment.findMany({
      where: {
        user_id: { not: currentUserId },
        id: { notIn: lockedIds },
        status: { notIn: NOT_SWAPPABLE },
        task: { apartment_id: apartmentId },
        // Un turno de un día que ya ha pasado no se puede cambiar (H42)
        due_date: { gte: inicioDeHoy() },
      },
      select: ASSIGNMENT_SELECT,
      orderBy: [{ due_date: 'asc' }, { due_time: 'asc' }],
    });
    if (!fromAssignmentId) return candidates;

    const from = await this.prisma.taskAssignment.findFirst({
      where: {
        id: fromAssignmentId,
        user_id: currentUserId,
        task: { apartment_id: apartmentId },
      },
      select: ASSIGNMENT_SELECT,
    });
    if (!from) return candidates;
    return Promise.all(
      candidates.map(async (candidate) => ({
        ...candidate,
        conflict: await this.swapConflict(from, candidate),
      })),
    );
  }

  // Solo mira las tareas ya asignadas (no el calendario, que se puede ignorar al pedir el
  // cambio): devuelve el motivo sin el «No se puede solicitar el cambio.» del principio
  private async swapConflict(
    from: AssignmentForSwap,
    to: AssignmentForSwap,
  ): Promise<string | null> {
    try {
      await this.assertCrossAvailability(from, to, true);
      return null;
    } catch (error) {
      if (error instanceof ConflictException) {
        return error.message.replace(/^No se puede solicitar el cambio\.\s*/, '');
      }
      throw error;
    }
  }

  // Peticiones relevantes para el usuario en ese piso: las pendientes y las ya completadas en
  // las que participa, como emisor o como receptor (H9: antes el receptor no veía las suyas).
  async listMySwaps(apartmentId: string, currentUserId: string) {
    await this.tasksService.assertMember(apartmentId, currentUserId);

    return this.prisma.taskSwapRequest.findMany({
      where: {
        apartment_id: apartmentId,
        OR: [
          {
            status: 'pending',
            OR: [
              { from_user_id: currentUserId },
              { to_user_id: currentUserId },
            ],
          },
          {
            status: 'completed',
            OR: [
              { from_user_id: currentUserId },
              { to_user_id: currentUserId },
            ],
          },
        ],
      },
      include: {
        from_user: { select: { id: true, full_name: true } },
        to_user: { select: { id: true, full_name: true } },
        from_assignment: { select: ASSIGNMENT_SELECT },
        to_assignment: { select: ASSIGNMENT_SELECT },
      },
      orderBy: { created_at: 'desc' },
    });
  }

  // PA-1010.01 / PA-1010.04: el emisor crea una petición dirigida ofreciendo su tarea a cambio
  // de otra concreta de un compañero. Valida pertenencia al piso y disponibilidad cruzada.
  async createSwapRequest(
    fromAssignmentId: string,
    toAssignmentId: string,
    currentUserId: string,
    // «Ignorar el calendario»: se guarda en la petición para que al aceptarla tampoco se mire
    ignoreCalendar = false,
  ) {
    if (fromAssignmentId === toAssignmentId) {
      throw new BadRequestException(
        'No puedes intercambiar una tarea consigo misma',
      );
    }

    const from = await this.buscarAsignacion(fromAssignmentId);
    const to = await this.buscarAsignacion(toAssignmentId);

    if (from.user_id !== currentUserId) {
      throw new ForbiddenException(
        'Solo puedes ofrecer una tarea que sea tuya',
      );
    }
    if (to.user_id === currentUserId) {
      throw new BadRequestException('No puedes intercambiar contigo mismo');
    }
    if (from.task.apartment_id !== to.task.apartment_id) {
      throw new ForbiddenException('Las tareas no pertenecen al mismo piso');
    }
    if (
      NOT_SWAPPABLE.includes(from.status) ||
      NOT_SWAPPABLE.includes(to.status)
    ) {
      throw new ConflictException(NOT_SWAPPABLE_MESSAGE);
    }
    assertNoPasado(from, to);

    // Ambos tienen que ser miembros del piso de las tareas.
    await this.tasksService.assertMember(from.task.apartment_id, currentUserId);
    await this.tasksService.assertMember(to.task.apartment_id, to.user_id);

    await this.ensureNotAlreadyPending([fromAssignmentId, toAssignmentId]);

    await this.assertCrossAvailability(from, to, ignoreCalendar);

    try {
      // Lo de arriba se vuelve a mirar dentro, con lo que haya ahora (auditoría del 11-12): dos
      // peticiones a la vez sobre el mismo turno se creaban las dos (el índice único de
      // from_assignment_id se quitó al guardar las resueltas), y pedir el cambio a la vez que el
      // turno se entregaba lo dejaba bloqueado. Ver enSerializable. El calendario no se vuelve a
      // mirar: sincroniza con Google y no cabe en la transacción
      const request = await enSerializable(this.prisma, async (tx) => {
        const fromAhora = await this.buscarAsignacion(fromAssignmentId, tx);
        const toAhora = await this.buscarAsignacion(toAssignmentId, tx);
        if (
          fromAhora.user_id !== from.user_id ||
          toAhora.user_id !== to.user_id
        ) {
          throw new ConflictException(CAMBIO_DE_MANOS);
        }
        if (
          NOT_SWAPPABLE.includes(fromAhora.status) ||
          NOT_SWAPPABLE.includes(toAhora.status)
        ) {
          throw new ConflictException(NOT_SWAPPABLE_MESSAGE);
        }
        await asegurarMiembro(tx, from.task.apartment_id, currentUserId);
        await asegurarMiembro(tx, to.task.apartment_id, to.user_id);
        await this.ensureNotAlreadyPending(
          [fromAssignmentId, toAssignmentId],
          tx,
        );
        await this.assertCrossAvailability(fromAhora, toAhora, true, tx);
        return tx.taskSwapRequest.create({
          data: {
            apartment_id: from.task.apartment_id,
            from_user_id: from.user_id,
            to_user_id: to.user_id,
            from_assignment_id: from.id,
            to_assignment_id: to.id,
            // Solo si se pidió: así una petición normal se guarda igual que antes
            ...(ignoreCalendar ? { ignore_calendar: true } : {}),
          },
          include: {
            from_assignment: { select: ASSIGNMENT_SELECT },
            to_assignment: { select: ASSIGNMENT_SELECT },
            to_user: { select: { id: true, full_name: true } },
          },
        });
      });
      // Evento de dominio: NotificationsListener avisa al compañero que tiene que responder
      await this.events?.emitAsync(
        INTERCAMBIO_SOLICITADO,
        new IntercambioSolicitado({
          id: request.id,
          from_assignment: from,
          to_assignment: to,
        }),
      );
      return request;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya hay un intercambio pendiente para una de las tareas',
        );
      }
      throw error;
    }
  }

  // PA-1010.02: el receptor acepta. Se intercambian los dueños de ambas asignaciones y la petición
  // queda guardada como `completed` (no se borra), todo en una transacción. Se revalida la
  // disponibilidad por si cambió el estado.
  async acceptSwapRequest(id: string, currentUserId: string) {
    const request = await this.buscarPeticion(id);
    // UT1017 (PA-1017.01): también para quien fue de la casa y ya no lo es
    await this.tasksService.assertMember(request.apartment_id, currentUserId);

    if (request.to_user_id !== currentUserId) {
      throw new ForbiddenException(
        'Solo el compañero que recibe la petición puede aceptarla',
      );
    }
    if (request.status !== 'pending') {
      throw new ConflictException(
        'Esta petición de intercambio ya se resolvió',
      );
    }
    // Por si alguna de las dos tareas cambió de estado desde que se pidió el cambio
    if (
      NOT_SWAPPABLE.includes(request.from_assignment.status) ||
      NOT_SWAPPABLE.includes(request.to_assignment.status)
    ) {
      throw new ConflictException(NOT_SWAPPABLE_MESSAGE);
    }
    assertNoPasado(request.from_assignment, request.to_assignment);

    await this.assertCrossAvailability(
      request.from_assignment,
      request.to_assignment,
      request.ignore_calendar === true,
    );

    // La restricción única (user_id, due_date, due_time) se comprueba fila a fila, incluso dentro
    // de un mismo UPDATE. Si ambas tareas comparten hueco, intercambiar los dueños dejaría, un
    // instante, a una persona con dos tareas a la misma hora. Para que nunca exista ese duplicado
    // intermedio se aparca la hora de `from` (null nunca choca) y se restaura al final, todo
    // dentro de la transacción (atómico: o se aplica todo o nada).
    //
    // Todo lo de arriba se vuelve a mirar dentro, con lo que haya ahora (auditoría del 11-12):
    // aceptar a la vez que a uno de los dos le asignaban otro turno dejaba dos que se pisaban;
    // a la vez que quien pidió el cambio salía de la casa, le dejaba un turno; y a la vez que se
    // rechazaba o cancelaba, se hacían las dos cosas. Ver enSerializable
    try {
      await enSerializable(this.prisma, async (tx) => {
        // Lo primero, cerrar la petición solo si sigue pendiente: si otra petición la ha
        // aceptado, rechazado o cancelado a la vez, aquí no se toca nada
        const { count } = await tx.taskSwapRequest.updateMany({
          where: { id, status: 'pending' },
          data: { status: 'completed', resolved_at: new Date() },
        });
        if (count === 0) {
          throw new ConflictException(YA_NO_PENDIENTE);
        }
        const from = await this.buscarAsignacion(
          request.from_assignment_id,
          tx,
        );
        const to = await this.buscarAsignacion(request.to_assignment_id, tx);
        if (
          from.user_id !== request.from_user_id ||
          to.user_id !== request.to_user_id
        ) {
          throw new ConflictException(CAMBIO_DE_MANOS);
        }
        if (
          NOT_SWAPPABLE.includes(from.status) ||
          NOT_SWAPPABLE.includes(to.status)
        ) {
          throw new ConflictException(NOT_SWAPPABLE_MESSAGE);
        }
        assertNoPasado(from, to);
        if (
          !(await this.sigueEnLaCasa(
            tx,
            request.apartment_id,
            request.from_user_id,
          ))
        ) {
          throw new ConflictException(
            `${from.user.full_name} ya no está en la casa: el intercambio no se puede hacer`,
          );
        }
        await asegurarMiembro(tx, request.apartment_id, currentUserId);
        await this.assertCrossAvailability(from, to, true, tx);

        const fromDueTime = from.due_time;
        await tx.taskAssignment.update({
          where: { id: request.from_assignment_id },
          data: { due_time: null },
        });
        await tx.taskAssignment.update({
          where: { id: request.to_assignment_id },
          data: { user_id: request.from_user_id },
        });
        await tx.taskAssignment.update({
          where: { id: request.from_assignment_id },
          data: { user_id: request.to_user_id, due_time: fromDueTime },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'Una de las tareas ya ocupa ese horario para el nuevo responsable',
          );
        }
        // Un turno de la petición se borró a la vez (carrera): 4xx, no 500.
        if (error.code === 'P2025') {
          throw new ConflictException(YA_NO_PENDIENTE);
        }
      }
      throw error;
    }

    // Evento de dominio: NotificationsListener avisa al emisor de que su petición se aceptó
    await this.events?.emitAsync(
      INTERCAMBIO_ACEPTADO,
      new IntercambioAceptado(request),
    );
    return { status: 'accepted' as const };
  }

  // PA-1010.03: el receptor rechaza. Se borra la petición; las tareas siguen con sus dueños.
  async rejectSwapRequest(id: string, currentUserId: string) {
    const request = await this.buscarPeticion(id);
    await this.tasksService.assertMember(request.apartment_id, currentUserId);

    if (request.to_user_id !== currentUserId) {
      throw new ForbiddenException(
        'Solo el compañero que recibe la petición puede rechazarla',
      );
    }
    if (request.status !== 'pending') {
      throw new ConflictException(
        'Esta petición de intercambio ya se resolvió',
      );
    }

    await this.borrarPeticion(id);
    // Evento de dominio: NotificationsListener avisa al emisor de que su petición se rechazó
    await this.events?.emitAsync(
      INTERCAMBIO_RECHAZADO,
      new IntercambioRechazado(request),
    );
    return { status: 'rejected' as const };
  }

  // PA-1010.05: el emisor cancela su propia petición mientras siga pendiente.
  async cancelSwapRequest(id: string, currentUserId: string) {
    const request = await this.buscarPeticion(id);
    await this.tasksService.assertMember(request.apartment_id, currentUserId);

    if (request.from_user_id !== currentUserId) {
      throw new ForbiddenException(
        'Solo quien creó la petición puede cancelarla',
      );
    }
    if (request.status !== 'pending') {
      throw new ConflictException(
        'Esta petición de intercambio ya se resolvió',
      );
    }

    await this.borrarPeticion(id);
    // Evento de dominio: el aviso que recibió el compañero ya no tiene nada que responder
    await this.events?.emitAsync(
      INTERCAMBIO_CANCELADO,
      new IntercambioCancelado(id),
    );
    return { status: 'cancelled' as const };
  }

  // --- helpers ---

  // Borra una petición solo si sigue pendiente. Si se resolvió a la vez desde otro sitio
  // (carrera) responde 409, no 500. Antes borraba también una petición que se acababa de
  // aceptar: el cambio quedaba hecho y a quien la pidió le llegaba «rechazada»
  private async borrarPeticion(id: string) {
    const { count } = await this.prisma.taskSwapRequest.deleteMany({
      where: { id, status: 'pending' },
    });
    if (count === 0) {
      throw new ConflictException(YA_NO_PENDIENTE);
    }
  }

  private async sigueEnLaCasa(
    client: Prisma.TransactionClient,
    apartmentId: string,
    userId: string,
  ) {
    const fila = await client.userApartment.findUnique({
      where: {
        user_id_apartment_id: { user_id: userId, apartment_id: apartmentId },
      },
      select: { user_id: true },
    });
    return fila !== null;
  }

  // Con `ignoreCalendar` solo se miran las tareas ya asignadas, y el aviso es el del choque
  // (no dice «calendario», que no se ha mirado)
  // Con `client` (dentro de una transacción) solo se miran los otros turnos, sin calendario
  private async assertCrossAvailability(
    from: AssignmentForSwap,
    to: AssignmentForSwap,
    ignoreCalendar = false,
    client?: Prisma.TransactionClient,
  ) {
    const companionName = to.user.full_name;
    const libre = (
      userId: string,
      dueDate: Date,
      startMinute: number,
      durationMinutes: number,
      cede: string,
    ) =>
      client
        ? this.tasksService.assertTurnosLibres(
            client,
            userId,
            dueDate,
            startMinute,
            durationMinutes,
            [cede],
          )
        : this.tasksService.assertUserFreeAt(
            userId,
            dueDate,
            startMinute,
            durationMinutes,
            cede,
            ignoreCalendar,
          );

    // El emisor (dueño de `from`) pasaría a hacer `to`: debe tener su hueco libre, ignorando
    // su propia tarea `from`, que cede en el intercambio (si no, chocaría consigo misma).
    try {
      await libre(
        from.user_id,
        to.due_date,
        this.startMinute(to),
        to.task.duration_minutes ?? 30,
        from.id,
      );
    } catch (error) {
      if (error instanceof AssignmentOverlapException) {
        throw new ConflictException(
          `No se puede solicitar el cambio. A esa hora ya tienes otra tarea asignada que se solapa con la de ${companionName}`,
        );
      }
      if (error instanceof ConflictException && !ignoreCalendar) {
        throw new ConflictException(
          `No se puede solicitar el cambio. No tienes disponibilidad en tu calendario para realizar la tarea de ${companionName}`,
        );
      }
      throw error;
    }

    // El receptor (dueño de `to`) pasaría a hacer `from`: debe tener su hueco libre, ignorando
    // su propia tarea `to`, que cede en el intercambio.
    try {
      await libre(
        to.user_id,
        from.due_date,
        this.startMinute(from),
        from.task.duration_minutes ?? 30,
        to.id,
      );
    } catch (error) {
      if (error instanceof AssignmentOverlapException) {
        throw new ConflictException(
          `No se puede solicitar el cambio. ${companionName} ya tiene otra tarea asignada a la hora de la tuya`,
        );
      }
      if (error instanceof ConflictException && !ignoreCalendar) {
        throw new ConflictException(
          `No se puede solicitar el cambio. ${companionName} no tiene disponibilidad en su calendario para realizar tu tarea`,
        );
      }
      throw error;
    }
  }

  private async ensureNotAlreadyPending(
    assignmentIds: string[],
    client: Prisma.TransactionClient = this.prisma,
  ) {
    const pending = await client.taskSwapRequest.findFirst({
      where: {
        status: 'pending',
        OR: [
          { from_assignment_id: { in: assignmentIds } },
          { to_assignment_id: { in: assignmentIds } },
        ],
      },
      select: { id: true },
    });
    if (pending) {
      throw new ConflictException(
        'Ya hay un intercambio pendiente para una de las tareas',
      );
    }
  }

  private async pendingAssignmentIds(apartmentId: string): Promise<string[]> {
    const pending = await this.prisma.taskSwapRequest.findMany({
      where: { apartment_id: apartmentId, status: 'pending' },
      select: { from_assignment_id: true, to_assignment_id: true },
    });
    return pending.flatMap((p) => [p.from_assignment_id, p.to_assignment_id]);
  }

  private async buscarAsignacion(
    id: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<AssignmentForSwap> {
    let assignment: AssignmentForSwap | null;
    try {
      assignment = await client.taskAssignment.findUnique({
        where: { id },
        select: ASSIGNMENT_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2023'
      ) {
        throw new BadRequestException('El id de la asignación no es válido');
      }
      throw error;
    }
    if (!assignment) {
      throw new NotFoundException('Asignación no encontrada');
    }
    return assignment;
  }

  private async buscarPeticion(id: string) {
    let request: Prisma.TaskSwapRequestGetPayload<{
      include: {
        from_assignment: { select: typeof ASSIGNMENT_SELECT };
        to_assignment: { select: typeof ASSIGNMENT_SELECT };
      };
    }> | null;
    try {
      request = await this.prisma.taskSwapRequest.findUnique({
        where: { id },
        include: {
          from_assignment: { select: ASSIGNMENT_SELECT },
          to_assignment: { select: ASSIGNMENT_SELECT },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2023'
      ) {
        throw new BadRequestException('El id de la petición no es válido');
      }
      throw error;
    }
    if (!request) {
      throw new NotFoundException('Petición de intercambio no encontrada');
    }
    return request;
  }

  // Minuto de inicio de una asignación: su hora si está definida, si no el minuto heredado.
  private startMinute(assignment: AssignmentForSwap): number {
    if (assignment.due_time) {
      const [hours, minutes] = assignment.due_time.split(':').map(Number);
      return hours * 60 + minutes;
    }
    return assignment.start_minute;
  }
}
