import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AssignmentStatus, Prisma, TaskStatus } from '@prisma/client';
import { toHHmm } from '../../availability/availability.service';
import { GoogleCalendarService } from '../../availability/google-calendar.service';
import { PrismaService } from '../../prisma/prisma.service';
import { enSerializable } from '../../prisma/serializable';
import { TAREA_ASIGNADA, TareaAsignada } from '../task.events';
import { busyIntervals, gapsOutside } from '../../availability/busy-time';
import { minuteOfDay, todayKey, toMinutes, weekdayOf } from './calendar-time';
import { intervalsOf, overlaps, touches } from './intervals';
import { buildOccurrences, nextWeekDays, weekDaysOf } from './occurrences';
import { planAssignments } from './plan';
import {
  DateKey,
  IntervalsByUserAndDate,
  Occurrence,
  PlannedAssignment,
  PlannerMember,
  PlannerTask,
  Preference,
} from './types';

const PLANNABLE_STATUSES: TaskStatus[] = [
  TaskStatus.pending,
  TaskStatus.assigned,
  TaskStatus.in_progress,
];

// Lo único que ve la persona cuando el cálculo o el guardado fallan por un error inesperado
const PLAN_FAILED =
  'Hubo un problema al calcular el reparto automático. Inténtalo de nuevo más tarde o asigna las tareas manualmente.';
const VALIDATE_FAILED =
  'No se ha podido comprobar el reparto. Inténtalo de nuevo en unos segundos.';

const TIME_PATTERN =/^(?:[01]\d|2[0-3]):[0-5]\d$/;

// Una asignación tal como llega del cliente o del planificador
export interface PlanItem {
  task_id: string;
  user_id: string;
  date: DateKey;
  time: string;
}

export interface PlanItemCheck {
  index: number;
  issues: string[];
}

export interface WeekPlan {
  week: { from: DateKey; to: DateKey };
  assignments: {
    task_id: string;
    task_title: string;
    user_id: string;
    user_name: string;
    date: DateKey;
    time: string;
    duration_minutes: number;
    points: number;
  }[];
  unassigned: {
    task_id: string;
    task_title: string;
    days: DateKey[];
    reason: string;
  }[];
  // Puntos de cada persona antes y después del reparto. `available` es false si no le queda
  // ningún hueco libre en los días que se reparten: no recibirá tareas (H33)
  points: {
    user_id: string;
    user_name: string;
    before: number;
    after: number;
    available: boolean;
  }[];
}

// Lo que devuelve la base de cada turno creado por el reparto: con sus datos se sabe a qué
// asignación del reparto corresponde
interface TurnoCreado {
  id: string;
  task_id: string;
  user_id: string;
  due_date: Date;
  due_time: string | null;
}

interface PlanContext {
  // Los 7 días de la semana que se reparte
  days: DateKey[];
  // Los que aún no han pasado: solo en ellos se reparte (en la semana actual, de hoy en adelante)
  openDays: DateKey[];
  users: { id: string; full_name: string }[];
  members: PlannerMember[];
  tasks: PlannerTask[];
  occurrences: Occurrence[];
  busy: IntervalsByUserAndDate;
  taken: IntervalsByUserAndDate;
  preferences: Record<string, Preference>;
}

const YA_REPARTIDA = 'Esta tarea ya está repartida o no toca ese día';
export const SEMANA_YA_REPARTIDA =
  'Esta semana ya tiene reparto: lo ha aplicado otra persona mientras lo revisabas';

@Injectable()
export class TaskPlannerService {
  private readonly logger = new Logger(TaskPlannerService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // Calcula el reparto de la semana siguiente sin guardar nada
  // `ignoreCalendar` deja de mirar la disponibilidad y Google Calendar (para cuando no hay
  // huecos para todo), pero sigue sin permitir solapar tareas ya asignadas
  async preview(
    apartmentId: string,
    userId: string,
    today?: DateKey,
    ignoreCalendar = false,
    // Cualquier día de la semana que se reparte; sin él, la semana siguiente
    weekStart?: DateKey,
  ) {
    await this.assertMember(apartmentId, userId);
    return this.guarded('preview', PLAN_FAILED, async () => {
      const context = await this.loadContext(
        apartmentId,
        today,
        true,
        ignoreCalendar,
        weekStart,
      );
      const result = this.plan(context);
      this.assertCoherent(context, result);
      return this.describe(context, result);
    });
  }

  // Un error esperado (HttpException: no eres del piso, el reparto cambió, no es válido...)
  // llega tal cual al cliente. Cualquier otro (base de datos caída, fallo del cálculo, datos
  // corruptos) se registra con todo el detalle en el servidor y el cliente solo recibe un
  // mensaje que puede enseñar. Como las escrituras van en una transacción, un fallo no deja
  // nada guardado a medias
  private async guarded<T>(
    operation: string,
    message: string,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `Ha fallado ${operation} del reparto: ${
          error instanceof Error ? (error.stack ?? error.message) : String(error)
        }`,
      );
      throw new InternalServerErrorException(message);
    }
  }

  // Comprueba las asignaciones tal como están en pantalla (ya editadas). No guarda nada.
  // No sincroniza Google Calendar para ser rápida mientras se edita: usa lo ya guardado;
  // `apply` sí lo sincroniza
  async validate(
    apartmentId: string,
    userId: string,
    items: PlanItem[],
    today?: DateKey,
    ignoreCalendar = false,
    weekStart?: DateKey,
  ) {
    await this.assertMember(apartmentId, userId);
    return this.guarded('validate', VALIDATE_FAILED, async () => {
      const context = await this.loadContext(
        apartmentId,
        today,
        false,
        ignoreCalendar,
        weekStart,
      );
      const checks = this.check(context, items);
      return {
        valid: checks.every((c) => c.issues.length === 0),
        items: checks,
      };
    });
  }

  // Crea las asignaciones. Sin `items` aplica el reparto automático. En los dos casos se
  // valida en el servidor con los datos de ahora: nada de lo que mande el cliente se da por
  // bueno, así no se puede crear una asignación que se solape, que esté fuera de la semana
  // o que ya esté repartida
  async apply(
    apartmentId: string,
    userId: string,
    items?: PlanItem[],
    today?: DateKey,
    ignoreCalendar = false,
    weekStart?: DateKey,
  ) {
    await this.assertMember(apartmentId, userId);
    return this.guarded('apply', PLAN_FAILED, () =>
      this.applyPlan(apartmentId, userId, items, today, ignoreCalendar, weekStart),
    );
  }

  private async applyPlan(
    apartmentId: string,
    userId: string,
    items: PlanItem[] | undefined,
    today: DateKey | undefined,
    ignoreCalendar: boolean,
    weekStart?: DateKey,
  ) {
    const context = await this.loadContext(
      apartmentId,
      today,
      true,
      ignoreCalendar,
      weekStart,
    );

    let toCreate: PlanItem[];
    if (items) {
      toCreate = items;
    } else {
      const automatic = this.plan(context);
      this.assertCoherent(context, automatic);
      toCreate = this.toItems(automatic.assignments);
    }

    if (items) this.asegurarRepartoValido(context, toCreate);

    if (toCreate.length > 0) {
      const taskIds = [...new Set(toCreate.map((item) => item.task_id))];
      let created: TurnoCreado[];
      try {
        // El reparto se vuelve a comprobar dentro, con lo que haya ahora (auditoría del 11-12):
        // a la vez que se asignaba a mano un turno que se pisaba, o que otra persona aplicaba otro
        // reparto de la misma semana, o que alguien salía de la casa, se guardaban los dos. El
        // calendario no se vuelve a mirar: sincroniza con Google y no cabe en la transacción.
        // Ver enSerializable
        created = await enSerializable(this.prisma, async (tx) => {
          const ahora = await this.loadContext(
            apartmentId,
            today,
            false,
            true,
            weekStart,
            tx,
          );
          this.asegurarRepartoValido(ahora, toCreate);
          // Todos los turnos en una sola consulta: de uno en uno, contra Supabase (unos 200 ms
          // por consulta) un reparto de 19 turnos tardaba varios segundos dentro de la transacción
          const creadas = await tx.taskAssignment.createManyAndReturn({
            data: toCreate.map((item) => ({
              task_id: item.task_id,
              user_id: item.user_id,
              due_date: new Date(`${item.date}T00:00:00.000Z`),
              due_time: item.time,
              status: AssignmentStatus.pending,
            })),
            select: { id: true, task_id: true, user_id: true, due_date: true, due_time: true },
          });
          await tx.task.updateMany({
            where: { id: { in: taskIds }, status: TaskStatus.pending },
            data: { status: TaskStatus.assigned },
          });
          return creadas;
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            'El reparto ha cambiado mientras se aplicaba. Vuelve a calcularlo',
          );
        }
        throw error;
      }
      await this.avisar(apartmentId, userId, toCreate, created);
    }

    return { created: toCreate.length };
  }

  // 409 si alguna asignación del reparto no cumple las reglas con el contexto dado
  private asegurarRepartoValido(context: PlanContext, toCreate: PlanItem[]) {
    const problems = this.check(context, toCreate).filter((c) => c.issues.length > 0);
    // Si todo choca porque la semana ya tiene reparto (otra persona lo aplicó mientras tanto),
    // una sola frase en lugar de repetir lo mismo por cada tarea (H38)
    if (
      problems.length > 0 &&
      problems.length === toCreate.length &&
      problems.every((p) => p.issues.every((issue) => issue === YA_REPARTIDA))
    ) {
      throw new ConflictException(SEMANA_YA_REPARTIDA);
    }
    if (problems.length > 0) {
      const titles = new Map(context.tasks.map((t) => [t.id, t.title]));
      const first = problems
        .slice(0, 3)
        .map(
          (p) =>
            `${titles.get(toCreate[p.index].task_id) ?? 'Tarea'}: ${p.issues[0]}`,
        );
      const more = problems.length > 3 ? ` (y ${problems.length - 3} más)` : '';
      throw new ConflictException(
        `El reparto no es válido. ${first.join('. ')}${more}`,
      );
    }
  }

  // Cada persona recibe su aviso de «Nueva tarea asignada», como al asignar a mano (H5).
  // NotificationsListener no avisa a quien aplica el reparto de sus propios turnos
  // Cada persona recibe su aviso de «Nueva tarea asignada», como al asignar a mano (H5). Todos
  // a la vez: uno detrás de otro, cada aviso son unas 3 consultas y con 19 turnos la respuesta
  // pasaba de los 15 s que espera la app, que enseñaba «No se ha podido conectar» aunque el
  // reparto ya estaba guardado. El turno de cada aviso se busca por sus datos y no por su
  // posición, que la base no garantiza
  private async avisar(
    apartmentId: string,
    userId: string,
    toCreate: PlanItem[],
    created: TurnoCreado[],
  ) {
    const clave = (taskId: string, usuario: string, dia: string, hora: string | null) =>
      `${taskId}|${usuario}|${dia}|${hora}`;
    const idDe = new Map(
      created.map((turno) => [
        clave(turno.task_id, turno.user_id, turno.due_date.toISOString().slice(0, 10), turno.due_time),
        turno.id,
      ]),
    );
    await Promise.all(
      toCreate.map((item) => {
        const id = idDe.get(clave(item.task_id, item.user_id, item.date, item.time));
        if (!id) return undefined;
        return this.events?.emitAsync(
          TAREA_ASIGNADA,
          new TareaAsignada({
            taskId: item.task_id,
            apartmentId,
            assignerId: userId,
            dueDate: new Date(`${item.date}T00:00:00.000Z`),
            dueTime: item.time,
            assignments: [{ id, user_id: item.user_id }],
          }),
        );
      }),
    );
  }

  private async assertMember(apartmentId: string, userId: string) {
    const membership = await this.prisma.userApartment.findUnique({
      where: {
        user_id_apartment_id: { user_id: userId, apartment_id: apartmentId },
      },
      select: { user_id: true },
    });
    if (!membership) throw new ForbiddenException('No perteneces a este piso');
  }

  private toItems(assignments: PlannedAssignment[]): PlanItem[] {
    return assignments.map((a) => ({
      task_id: a.taskId,
      user_id: a.userId,
      date: a.date,
      time: a.time,
    }));
  }

  // El reparto automático pasa por las mismas reglas que una edición manual. Si algo no
  // tiene sentido (un solape, una persona fuera del piso...) es un fallo del algoritmo:
  // se registra con detalle y se devuelve un error en lugar de enseñar o guardar un
  // reparto roto
  private assertCoherent(
    context: PlanContext,
    result: ReturnType<typeof planAssignments>,
  ) {
    const items = this.toItems(result.assignments);
    const problems = this.check(context, items).filter(
      (check) => check.issues.length > 0,
    );
    if (problems.length === 0) return;

    this.logger.error(
      `El reparto automático no es coherente: ${JSON.stringify(
        problems.map((p) => ({ item: items[p.index], issues: p.issues })),
      )}`,
    );
    throw new UnprocessableEntityException(
      'No se ha podido calcular un reparto coherente. Inténtalo de nuevo o asigna las tareas a mano',
    );
  }

  private plan(context: PlanContext) {
    // Sin nada que repartir no se ejecuta el algoritmo: el reparto es vacío y los puntos
    // se quedan como estaban
    if (context.occurrences.length === 0) {
      return {
        assignments: [],
        unassigned: [],
        projectedPoints: Object.fromEntries(
          context.members.map((member) => [member.id, member.points]),
        ),
      } satisfies ReturnType<typeof planAssignments>;
    }
    return planAssignments({
      members: context.members,
      occurrences: context.occurrences,
      busy: context.busy,
      taken: context.taken,
      preferences: context.preferences,
    });
  }

  // Revisa cada asignación contra las reglas del reparto. Una lista vacía de problemas
  // significa que esa asignación es válida
  private check(context: PlanContext, items: PlanItem[]): PlanItemCheck[] {
    const userIds = new Set(context.users.map((user) => user.id));
    const names = new Map(context.users.map((u) => [u.id, u.full_name]));
    const tasks = new Map(context.tasks.map((task) => [task.id, task]));
    // Cada ocurrencia que hay que repartir solo puede cubrirse una vez
    const free = [...context.occurrences];

    const checks: PlanItemCheck[] = items.map((_, index) => ({
      index,
      issues: [],
    }));
    const placed: {
      index: number;
      userId: string;
      date: DateKey;
      start: number;
      end: number;
      title: string;
    }[] = [];

    items.forEach((item, index) => {
      const issues = checks[index].issues;
      const task = tasks.get(item.task_id);

      if (!task) issues.push('La tarea ya no existe o no se puede repartir');
      if (!userIds.has(item.user_id)) {
        issues.push('La persona no pertenece al piso');
      }
      if (!context.days.includes(item.date)) {
        issues.push('El día no está en la semana que se reparte');
      } else if (!context.openDays.includes(item.date)) {
        issues.push('Ese día ya ha pasado');
      }
      if (!TIME_PATTERN.test(item.time)) {
        issues.push('La hora debe tener el formato HH:mm, por ejemplo 09:30');
      }

      if (task) {
        const match = free.findIndex(
          (occurrence) =>
            occurrence.taskId === task.id && occurrence.days.includes(item.date),
        );
        if (match === -1) {
          issues.push(YA_REPARTIDA);
        } else {
          free.splice(match, 1);
        }
      }

      if (issues.length === 0 && task) {
        const start = toMinutes(item.time);
        const end = start + task.durationMinutes;
        if (end > 24 * 60) {
          issues.push('La tarea no puede terminar después de medianoche');
        } else {
          placed.push({
            index,
            userId: item.user_id,
            date: item.date,
            start,
            end,
            title: task.title,
          });
        }
      }
    });

    for (const slot of placed) {
      const issues = checks[slot.index].issues;
      const name = names.get(slot.userId) ?? 'Esa persona';
      const interval = { start: slot.start, end: slot.end };

      const busy = intervalsOf(context.busy, slot.userId, slot.date).find(
        (block) => touches(interval, block),
      );
      if (busy) {
        issues.push(
          `${name} tiene ocupado de ${toHHmm(busy.start)} a ${toHHmm(busy.end)} ese día`,
        );
      }

      const alreadyAssigned = intervalsOf(
        context.taken,
        slot.userId,
        slot.date,
      ).find((other) => overlaps(interval, other));
      if (alreadyAssigned) {
        const what = alreadyAssigned.label
          ? `«${alreadyAssigned.label}»`
          : 'otra tarea';
        issues.push(
          `${name} ya tiene ${what} de ${toHHmm(alreadyAssigned.start)} a ${toHHmm(alreadyAssigned.end)}, que se solapa`,
        );
      }

      for (const other of placed) {
        if (
          other.index !== slot.index &&
          other.userId === slot.userId &&
          other.date === slot.date &&
          overlaps(interval, other)
        ) {
          issues.push(
            `Se solapa con «${other.title}» de ${toHHmm(other.start)} a ${toHHmm(other.end)} (${name})`,
          );
        }
      }
    }

    return checks;
  }

  private async loadContext(
    apartmentId: string,
    today: DateKey | undefined,
    syncGoogle: boolean,
    ignoreCalendar: boolean,
    weekStart?: DateKey,
    // Dentro de una transacción (aplicar el reparto) se lee con ella
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<PlanContext> {
    const now = today ?? todayKey();
    const days = weekStart ? weekDaysOf(weekStart) : nextWeekDays(now);
    const openDays = days.filter((day) => day >= now);
    if (openDays.length === 0) {
      throw new BadRequestException(
        'Esa semana ya ha pasado: elige esta semana o una siguiente',
      );
    }
    const from = new Date(`${days[0]}T00:00:00.000Z`);
    const after = new Date(`${days[6]}T00:00:00.000Z`);
    after.setUTCDate(after.getUTCDate() + 1);
    const dayAfterLast = after.toISOString().slice(0, 10);

    const memberships = await client.userApartment.findMany({
      where: { apartment_id: apartmentId },
      select: { user: { select: { id: true, full_name: true } } },
    });
    const users = memberships.map((membership) => membership.user);
    const userIds = users.map((user) => user.id);

    const [pointRows, tasks, weekAssignments, everAssigned] = await Promise.all([
      client.taskPoints.groupBy({
        by: ['user_id'],
        where: { apartment_id: apartmentId },
        _sum: { points: true },
      }),
      client.task.findMany({
        where: { apartment_id: apartmentId, status: { in: PLANNABLE_STATUSES } },
        select: {
          id: true,
          title: true,
          points: true,
          duration_minutes: true,
          frequency: true,
        },
        orderBy: { title: 'asc' },
      }),
      // Todo lo que esas personas ya tienen esa semana, también en otros pisos
      client.taskAssignment.findMany({
        where: {
          user_id: { in: userIds },
          due_date: { gte: from, lt: after },
        },
        select: {
          task_id: true,
          user_id: true,
          status: true,
          due_date: true,
          due_time: true,
          start_minute: true,
          task: {
            select: {
              apartment_id: true,
              title: true,
              duration_minutes: true,
              points: true,
            },
          },
        },
      }),
      client.taskAssignment.findMany({
        where: { task: { apartment_id: apartmentId } },
        select: { task_id: true },
        distinct: ['task_id'],
      }),
    ]);

    const pointsByUser = new Map(
      pointRows.map((row) => [row.user_id, row._sum.points ?? 0]),
    );
    // Lo que ya tienen asignado esa semana en este piso (a mano o con un reparto anterior)
    // también es carga: sus puntos todavía no están en el ledger, así que se suman. Lo
    // completado ya está en el ledger y lo rechazado no se va a hacer
    const committedByUser = new Map<string, number>();
    for (const assignment of weekAssignments) {
      if (
        assignment.task.apartment_id !== apartmentId ||
        assignment.status === AssignmentStatus.rejected ||
        assignment.status === AssignmentStatus.completed
      ) {
        continue;
      }
      committedByUser.set(
        assignment.user_id,
        (committedByUser.get(assignment.user_id) ?? 0) +
          (assignment.task.points ?? 0),
      );
    }

    const members = users.map((user) => ({
      id: user.id,
      points:
        (pointsByUser.get(user.id) ?? 0) + (committedByUser.get(user.id) ?? 0),
    }));

    const plannerTasks: PlannerTask[] = tasks.map((task) => ({
      id: task.id,
      title: task.title,
      points: task.points,
      durationMinutes: task.duration_minutes,
      frequency: task.frequency,
    }));

    // Lo ya asignado en este piso esa semana (una asignación rechazada no cuenta: esa
    // tarea se puede volver a repartir)
    const existingThisWeek = weekAssignments
      .filter(
        (assignment) =>
          assignment.task.apartment_id === apartmentId &&
          assignment.status !== AssignmentStatus.rejected,
      )
      .map((assignment) => ({
        taskId: assignment.task_id,
        date: assignment.due_date.toISOString().slice(0, 10),
      }));

    const occurrences = buildOccurrences(
      plannerTasks,
      openDays,
      existingThisWeek,
      new Set(everAssigned.map((row) => row.task_id)),
    );

    const taken: IntervalsByUserAndDate = {};
    for (const assignment of weekAssignments) {
      const date = assignment.due_date.toISOString().slice(0, 10);
      const start = assignment.due_time
        ? toMinutes(assignment.due_time)
        : assignment.start_minute;
      ((taken[assignment.user_id] ??= {})[date] ??= []).push({
        start,
        end: start + (assignment.task.duration_minutes ?? 30),
        // El título solo si la tarea es de esta casa: el de otra casa en la que también vive esa
        // persona no es asunto de quien reparte, y saldría tal cual en el mensaje del choque
        label:
          assignment.task.apartment_id === apartmentId ? assignment.task.title : undefined,
      });
    }

    return {
      days,
      openDays,
      users,
      members,
      tasks: plannerTasks,
      occurrences,
      // Ignorar el calendario no consulta ni sincroniza nada: solo cuentan las tareas ya
      // asignadas (`taken`), que nunca se pueden solapar
      busy: ignoreCalendar
        ? {}
        : await this.loadBusy(userIds, days, from, after, dayAfterLast, syncGoogle),
      taken,
      preferences: await this.loadPreferences(apartmentId, userIds),
    };
  }

  // Franjas ocupadas de la semana: bloques semanales de "Tu disponibilidad" y eventos de
  // Google Calendar. Las mismas fuentes que usa la asignación manual
  private async loadBusy(
    userIds: string[],
    days: DateKey[],
    from: Date,
    after: Date,
    dayAfterLast: DateKey,
    syncGoogle: boolean,
  ): Promise<IntervalsByUserAndDate> {
    // Los eventos de Google solo se guardan cuando cada persona abre la app: se trae su
    // calendario de la semana antes de comprobar. Si falla, se sigue con lo guardado
    const googleCalendar = this.googleCalendar;
    if (googleCalendar && syncGoogle) {
      await Promise.all(
        userIds.map(async (id) => {
          try {
            await googleCalendar.sync(id, days[0], dayAfterLast);
          } catch (error) {
            const reason =
              error instanceof Error ? error.message : 'error desconocido';
            this.logger.warn(
              `No se ha podido sincronizar Google Calendar del usuario ${id}: ${reason}`,
            );
          }
        }),
      );
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        availability_free_slots: {
          select: { day_of_week: true, start_minute: true, end_minute: true },
        },
        google_busy_blocks: {
          where: { event_date: { gte: from, lt: after } },
          select: { event_date: true, start_at: true, end_at: true },
        },
      },
    });

    const busy: IntervalsByUserAndDate = {};
    for (const user of users) {
      const byDate: IntervalsByUserAndDate[string] = {};
      busy[user.id] = byDate;
      for (const date of days) {
        const weekday = weekdayOf(date);
        byDate[date] = busyIntervals(
          user.availability_free_slots
            .filter((block) => block.day_of_week === weekday)
            .map((block) => ({
              start: block.start_minute,
              end: block.end_minute,
            })),
          user.google_busy_blocks
            .filter(
              (block) => block.event_date.toISOString().slice(0, 10) === date,
            )
            .map((block) => ({
              start: minuteOfDay(block.start_at, date),
              end: minuteOfDay(block.end_at, date),
            })),
        );
      }
    }
    return busy;
  }

  // Preferencias de tareas (UT1020): «prefiero», «evito» o sin marcar (indiferente).
  // La clave es «usuario|tarea», la misma que lee el planificador
  private async loadPreferences(
    apartmentId: string,
    userIds: string[],
  ): Promise<Record<string, Preference>> {
    const rows = await this.prisma.taskPreference.findMany({
      where: { user_id: { in: userIds }, task: { apartment_id: apartmentId } },
      select: { user_id: true, task_id: true, preference: true },
    });
    const preferences: Record<string, Preference> = {};
    for (const row of rows) preferences[`${row.user_id}|${row.task_id}`] = row.preference;
    return preferences;
  }

  private describe(
    context: PlanContext,
    result: ReturnType<typeof planAssignments>,
  ): WeekPlan {
    const names = new Map(context.users.map((user) => [user.id, user.full_name]));
    const tasks = new Map(context.tasks.map((task) => [task.id, task]));
    const before = new Map(context.members.map((m) => [m.id, m.points]));
    const describeItem = (assignment: PlannedAssignment) => {
      const task = tasks.get(assignment.taskId);
      return {
        task_id: assignment.taskId,
        task_title: task?.title ?? '',
        user_id: assignment.userId,
        user_name: names.get(assignment.userId) ?? '',
        date: assignment.date,
        time: assignment.time,
        duration_minutes: task?.durationMinutes ?? 30,
        points: assignment.points,
      };
    };

    return {
      week: { from: context.days[0], to: context.days[6] },
      assignments: result.assignments.map(describeItem),
      unassigned: result.unassigned.map((item) => ({
        task_id: item.taskId,
        task_title: item.title,
        days: item.days,
        reason: item.reason,
      })),
      points: context.users.map((user) => ({
        user_id: user.id,
        user_name: user.full_name,
        before: before.get(user.id) ?? 0,
        after: result.projectedPoints[user.id] ?? 0,
        available:
          context.openDays.length === 0 ||
          context.openDays.some(
            (date) =>
              gapsOutside(context.busy[user.id]?.[date] ?? []).length > 0,
          ),
      })),
    };
  }
}
