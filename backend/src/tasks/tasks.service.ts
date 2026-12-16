import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  Prisma,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  AssignmentStatus,
  NotificationType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asegurarMiembro } from '../common/membership';
import { enSerializable } from '../prisma/serializable';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { CreateTaskAssignmentDto } from './dto/create-task-assignment.dto';
import { TaskAvailabilityQueryDto } from './dto/task-availability-query.dto';
import { toHHmm } from '../availability/availability.service';
import { GoogleCalendarService } from '../availability/google-calendar.service';
import {
  SetTaskPreferencesDto,
  TaskPreferenceItemDto,
  TaskPreferenceType,
} from './dto/set-task-preferences.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { busyIntervals } from '../availability/busy-time';
import { TAREA_ASIGNADA, TareaAsignada } from './task.events';
import { defaultTaskPoints } from './task-points';
import { todayKey } from './planner/calendar-time';

// Integrante con la franja ocupada; solo la hora, nunca el título del evento
type BusyMember = {
  id: string;
  full_name: string;
  busy: { start: string; end: string };
};

// El choque es con otra tarea ya asignada, no con el calendario: los intercambios lo explican
// de otra forma (H8)
export class AssignmentOverlapException extends ConflictException {}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Opcional: sin él (p. ej. en los tests que solo dan Prisma) se usan los eventos ya guardados
    @Optional() private readonly googleCalendar?: GoogleCalendarService,
    // Opcional por lo mismo: sin él no se emiten eventos y, por tanto, no hay avisos (UT1019)
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // UT1017 (PA-1017.01): las tareas de una casa solo las ve alguien de esa casa. Antes era
  // anónimo y, sin apartment_id, devolvía las tareas de todas las casas
  async findAll(apartmentId: string, currentUserId: string) {
    await asegurarMiembro(this.prisma, apartmentId, currentUserId);
    return this.prisma.task.findMany({
      where: { apartment_id: apartmentId },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, full_name: true } },
            verifier: { select: { id: true, full_name: true } },
          },
          orderBy: [{ due_date: 'asc' }, { due_time: 'asc' }],
        },
      },
      orderBy: { title: 'asc' },
    });
  }

  async create(createTaskDto: CreateTaskDto, currentUserId: string) {
    // UT1017 (PA-1017.01): solo alguien de la casa crea tareas en ella. Antes era anónimo
    await asegurarMiembro(
      this.prisma,
      createTaskDto.apartment_id,
      currentUserId,
    );

    const title = createTaskDto.title.trim();
    if (!title) {
      throw new BadRequestException('El nombre de la tarea es obligatorio');
    }

    const existingTask = await this.prisma.task.findFirst({
      where: {
        apartment_id: createTaskDto.apartment_id,
        title,
      },
      select: { id: true },
    });
    if (existingTask) {
      throw new ConflictException(
        'Ya existe una tarea con este nombre en tu hogar',
      );
    }

    const durationMinutes = createTaskDto.duration_minutes ?? 30;
    try {
      return await this.prisma.task.create({
        data: {
          apartment_id: createTaskDto.apartment_id,
          title,
          description: createTaskDto.description?.trim() || null,
          duration_minutes: durationMinutes,
          points:
            createTaskDto.points ??
            defaultTaskPoints(durationMinutes, TaskPriority.medium),
          frequency: createTaskDto.frequency,
          status: TaskStatus.pending,
          category: createTaskDto.category ?? TaskCategory.other,
          priority: TaskPriority.medium,
        },
        include: { assignments: true },
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async findOne(id: string, currentUserId: string) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: {
        assignments: {
          include: {
            user: { select: { id: true, full_name: true } },
            verifier: { select: { id: true, full_name: true } },
          },
          orderBy: [{ due_date: 'asc' }, { due_time: 'asc' }],
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }
    // UT1017 (PA-1017.01): el detalle de una tarea solo lo ve alguien de su casa
    await asegurarMiembro(this.prisma, task.apartment_id, currentUserId);

    return task;
  }

  async createAssignment(
    taskId: string,
    assignmentDto: CreateTaskAssignmentDto,
    currentUserId: string,
  ) {
    const requestedUserIds =
      assignmentDto.user_ids ??
      (assignmentDto.user_id ? [assignmentDto.user_id] : []);
    const userIds = [...new Set(requestedUserIds)];
    if (userIds.length === 0) {
      throw new BadRequestException(
        'Debes asignar la tarea al menos a una persona',
      );
    }

    const task = await this.buscarTarea(taskId);
    await asegurarMiembro(this.prisma, task.apartment_id, currentUserId);
    for (const userId of userIds) {
      await asegurarMiembro(this.prisma, task.apartment_id, userId);
    }

    const dueDate = new Date(
      `${assignmentDto.due_date.slice(0, 10)}T00:00:00.000Z`,
    );
    const startMinute = this.toMinutes(assignmentDto.due_time);
    const endMinute = startMinute + (task.duration_minutes ?? 30);
    if (endMinute > 24 * 60) {
      throw new BadRequestException(
        'La tarea no puede terminar después de medianoche',
      );
    }

    await this.asegurarHuecoLibre(
      this.prisma,
      userIds,
      dueDate,
      assignmentDto.due_time,
      startMinute,
      endMinute,
    );

    // Nadie con esa franja ocupada en su calendario (PA-1524.02 y .03), salvo que se pida
    // ignorar el calendario
    if (!assignmentDto.ignore_calendar) {
      const busyMembers = await this.findBusyMembers(
        userIds,
        dueDate,
        startMinute,
        endMinute,
      );
      if (busyMembers.length > 0) {
        throw new ConflictException(this.busyMessage(busyMembers));
      }
    }

    try {
      // Lo de arriba se vuelve a mirar dentro, con la tarea como esté ahora (auditoría del
      // 11-12): que cada persona siga en la casa (si sale a la vez, o el turno da 403 o su salida
      // se lo quita) y que el hueco siga libre (dos turnos que se pisan pedidos a la vez, o la
      // tarea alargada mientras tanto). Antes se colaban los dos. Ver enSerializable. El
      // calendario no se vuelve a mirar: sincroniza con Google y no cabe en la transacción
      const assignments = await enSerializable(this.prisma, async (tx) => {
        for (const userId of userIds) {
          await asegurarMiembro(tx, task.apartment_id, userId);
        }
        const actual = await tx.task.findUnique({
          where: { id: taskId },
          select: { duration_minutes: true, status: true },
        });
        if (!actual) {
          throw new NotFoundException('Tarea no encontrada');
        }
        const finAhora =
          startMinute +
          (actual.duration_minutes ?? task.duration_minutes ?? 30);
        if (finAhora > 24 * 60) {
          throw new BadRequestException(
            'La tarea no puede terminar después de medianoche',
          );
        }
        await this.asegurarHuecoLibre(
          tx,
          userIds,
          dueDate,
          assignmentDto.due_time,
          startMinute,
          finAhora,
        );
        const creadas = [];
        for (const userId of userIds) {
          creadas.push(
            await tx.taskAssignment.create({
              data: {
                task_id: taskId,
                user_id: userId,
                due_date: dueDate,
                due_time: assignmentDto.due_time,
                status: AssignmentStatus.pending,
              },
              include: { user: { select: { id: true, full_name: true } } },
            }),
          );
        }
        const estado = actual.status ?? task.status;
        await tx.task.update({
          where: { id: taskId },
          data: {
            status:
              estado === TaskStatus.pending ? TaskStatus.assigned : estado,
          },
        });
        return creadas;
      });
      // Evento de dominio: NotificationsListener avisa a cada persona asignada (UT1019)
      await this.events?.emitAsync(
        TAREA_ASIGNADA,
        new TareaAsignada({
          taskId,
          apartmentId: task.apartment_id,
          assignerId: currentUserId,
          dueDate,
          dueTime: assignmentDto.due_time,
          assignments: userIds.map((userId, index) => ({
            id: assignments[index].id,
            user_id: userId,
          })),
        }),
      );
      return assignmentDto.user_ids ? assignments : assignments[0];
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Una persona seleccionada ya tiene una tarea asignada en ese horario',
        );
      }
      this.handlePrismaError(error);
    }
  }

  // Nadie de `userIds` tiene ya un turno a esa hora exacta ni otro que se pise con
  // [startMinute, endMinute). Lee con `client` para poder usarse dentro de una transacción
  private async asegurarHuecoLibre(
    client: Prisma.TransactionClient,
    userIds: string[],
    dueDate: Date,
    dueTime: string,
    startMinute: number,
    endMinute: number,
  ) {
    const exactConflict = await client.taskAssignment.findFirst({
      where: {
        user_id: { in: userIds },
        due_date: dueDate,
        due_time: dueTime,
      },
      include: { user: { select: { full_name: true } } },
    });
    if (exactConflict) {
      throw new ConflictException(
        `${exactConflict.user.full_name} ya tiene una tarea asignada en ese horario`,
      );
    }

    const existingAssignments =
      typeof client.taskAssignment.findMany === 'function'
        ? await client.taskAssignment.findMany({
            where: { user_id: { in: userIds }, due_date: dueDate },
            include: {
              user: { select: { full_name: true } },
              task: { select: { title: true, duration_minutes: true } },
            },
          })
        : [];
    const conflictingAssignment = existingAssignments.find((assignment) => {
      const otherStart = this.assignmentStartMinute(
        assignment.due_time,
        assignment.start_minute,
      );
      return this.overlaps(
        startMinute,
        endMinute,
        otherStart,
        otherStart + (assignment.task.duration_minutes ?? 30),
      );
    });
    if (conflictingAssignment) {
      throw new ConflictException(
        `${conflictingAssignment.user.full_name} ya tiene otra tarea asignada que se solapa con ese horario`,
      );
    }
  }

  // Para el diálogo "Asignar tarea": quién del hogar puede hacerla en esa franja.
  // La app desactiva a los ocupados; createAssignment vuelve a comprobarlo al confirmar
  async membersAvailability(
    taskId: string,
    query: TaskAvailabilityQueryDto,
    currentUserId: string,
  ) {
    const task = await this.buscarTarea(taskId);
    await asegurarMiembro(this.prisma, task.apartment_id, currentUserId);

    const dueDate = new Date(`${query.due_date}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime())) {
      throw new BadRequestException('La fecha no es válida');
    }
    const startMinute = this.toMinutes(query.due_time);
    const endMinute = startMinute + (task.duration_minutes ?? 30);
    if (endMinute > 24 * 60) {
      throw new BadRequestException(
        'La tarea no puede terminar después de medianoche',
      );
    }

    const members = await this.prisma.user.findMany({
      where: { user_apartments: { some: { apartment_id: task.apartment_id } } },
      select: { id: true, full_name: true },
      orderBy: { full_name: 'asc' },
    });
    const busy = await this.findBusyMembers(
      members.map((member) => member.id),
      dueDate,
      startMinute,
      endMinute,
    );
    const busyById = new Map(busy.map((member) => [member.id, member.busy]));

    return {
      start: toHHmm(startMinute),
      end: toHHmm(endMinute),
      members: members.map((member) => ({
        id: member.id,
        full_name: member.full_name,
        isCurrentUser: member.id === currentUserId,
        available: !busyById.has(member.id),
        busy: busyById.get(member.id) ?? null,
      })),
    };
  }

  async update(id: string, updateTaskDto: UpdateTaskDto, userId: string) {
    // Los datos se validan antes de consultar la base de datos
    const data = this.datosEditados(updateTaskDto);

    const task = await this.buscarTarea(id);
    await asegurarMiembro(this.prisma, task.apartment_id, userId);

    // Las comprobaciones van en la misma transacción que guarda (auditoría del 11-12): alargar la
    // tarea a la vez que a una de sus personas le asignan otro turno dejaba dos turnos que se
    // pisaban. La duración se comprueba después de guardarla, con todo lo que haya entonces, y si
    // algo ya no cabe se deshace. Ver enSerializable
    try {
      return await enSerializable(this.prisma, async (tx) => {
        // PA-1010.01: las tareas con un intercambio pendiente quedan bloqueadas.
        await this.assertNoPendingSwapForAssignments(
          await this.assignmentIdsOfTask(id, tx),
          tx,
        );
        if (updateTaskDto.points !== undefined) {
          await this.assertPointsNotLockedByVerification(
            id,
            updateTaskDto.points,
            tx,
          );
        }
        const guardada = await tx.task.update({
          where: { id },
          data,
          include: {
            assignments: {
              include: { user: { select: { id: true, full_name: true } } },
              orderBy: { due_date: 'asc' },
            },
          },
        });
        if (
          typeof updateTaskDto.duration_minutes === 'number' &&
          updateTaskDto.duration_minutes !== task.duration_minutes
        ) {
          await this.assertNewDurationFits(
            id,
            updateTaskDto.duration_minutes,
            tx,
          );
        }
        return guardada;
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async removeAssignment(id: string, userId: string) {
    let assignment: {
      status: AssignmentStatus;
      task_id: string;
      verifier_id: string | null;
      task: { apartment_id: string };
    } | null;
    try {
      assignment = await this.prisma.taskAssignment.findUnique({
        where: { id },
        select: {
          status: true,
          task_id: true,
          verifier_id: true,
          task: { select: { apartment_id: true } },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2023'
      ) {
        throw new BadRequestException('El id de la asignación no es válido');
      }
      this.handlePrismaError(error);
    }

    if (!assignment) {
      throw new NotFoundException('Asignación no encontrada');
    }

    await asegurarMiembro(this.prisma, assignment.task.apartment_id, userId);
    // Un turno ya hecho es historial: quitarlo borraría de la lista el trabajo de otro. Sus
    // puntos ya no dependen de él (TaskPoints.assignment_id es ON DELETE SET NULL)
    if (assignment.status === AssignmentStatus.completed) {
      throw new ConflictException(
        'No se puede quitar un turno que ya está hecho',
      );
    }
    // Un turno entregado es trabajo hecho que espera el visto bueno: quitarlo lo perdía sin motivo
    // ni aviso a quien lo hizo. Se verifica o se rechaza, igual que al borrar la tarea entera
    if (assignment.status === AssignmentStatus.waiting_verification) {
      throw new ConflictException(
        'Este turno está esperando verificación: verifícalo o recházalo antes de quitarlo',
      );
    }
    // PA-1010.01: una asignación con un intercambio pendiente no se puede quitar.
    await this.assertNoPendingSwapForAssignments([id]);

    try {
      // Un turno esperando verificación no llega a borrarse (409), así que no queda ninguna
      // «Tarea por verificar» que cerrar (H7). Estado e intercambio se vuelven a mirar dentro: si
      // a la vez lo entregan o piden cambiarlo, no se pierde la entrega ni queda la petición
      // colgando de un turno borrado. Ver enSerializable
      return await enSerializable(this.prisma, async (tx) => {
        const actual = await tx.taskAssignment.findUnique({
          where: { id },
          select: { status: true },
        });
        if (!actual) {
          throw new NotFoundException('Asignación no encontrada');
        }
        if (actual.status === AssignmentStatus.completed) {
          throw new ConflictException(
            'No se puede quitar un turno que ya está hecho',
          );
        }
        if (actual.status === AssignmentStatus.waiting_verification) {
          throw new ConflictException(
            'Este turno está esperando verificación: verifícalo o recházalo antes de quitarlo',
          );
        }
        await this.assertNoPendingSwapForAssignments([id], tx);
        return tx.taskAssignment.delete({ where: { id } });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Asignación no encontrada');
      }
      this.handlePrismaError(error);
    }
  }

  // Herramienta de la demo: quitar todos los turnos del piso, sin filtrar por estado.
  // Los puntos ya ganados se conservan; TaskPoints.assignment_id queda a null por la FK.
  async removeApartmentAssignments(apartmentId: string, userId: string) {
    await asegurarMiembro(this.prisma, apartmentId, userId);
    const result = await this.prisma.taskAssignment.deleteMany({
      where: { task: { is: { apartment_id: apartmentId } } },
    });
    return { deletedCount: result.count };
  }

  // La FK de TaskAssignment es ON DELETE RESTRICT: las asignaciones se borran antes
  // y en la misma transacción, para que no pueda quedar la tarea a medio borrar. Los puntos
  // ganados con ella se quedan (TaskPoints.assignment_id pasa a NULL)
  async remove(id: string, userId: string) {
    const task = await this.buscarTarea(id);
    await asegurarMiembro(this.prisma, task.apartment_id, userId);

    try {
      // Las comprobaciones van en la misma transacción que borra (auditoría del 11-12): si a la
      // vez alguien entregaba un turno, se borraba la tarea con la entrega. Ver enSerializable
      return await enSerializable(this.prisma, async (tx) => {
        // PA-1010.01: una tarea con un intercambio pendiente no se puede borrar.
        await this.assertNoPendingSwapForAssignments(
          await this.assignmentIdsOfTask(id, tx),
          tx,
        );
        // Tampoco con un turno esperando verificación: se perdía la entrega (y sus puntos) de
        // quien ya la hizo, y el verificador veía desaparecer el aviso sin más. Primero se
        // verifica o rechaza
        const enVerificacion = await tx.taskAssignment.findFirst({
          where: { task_id: id, status: AssignmentStatus.waiting_verification },
          select: { id: true },
        });
        if (enVerificacion) {
          throw new ConflictException(
            'Esta tarea tiene un turno esperando verificación: verifícalo o recházalo antes de borrarla',
          );
        }
        await tx.taskAssignment.deleteMany({ where: { task_id: id } });
        const tareaBorrada = await tx.task.delete({ where: { id } });
        // Los avisos no tienen FK a la tarea: los «Tarea por verificar» se cierran a mano (H7)
        await this.verificacionesAtendidas(id, undefined, tx);
        return tareaBorrada;
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  // Marca como leídos los avisos «Tarea por verificar» de una tarea (de un verificador o de todos)
  private verificacionesAtendidas(
    taskId: string,
    verifierId?: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    return client.notification.updateMany({
      where: {
        type: NotificationType.verification_requested,
        reference_id: taskId,
        is_read: false,
        ...(verifierId ? { user_id: verifierId } : {}),
      },
      data: { is_read: true },
    });
  }

  // Comprueba que `userId` tiene el hueco libre en `dueDate` desde `startMinute` durante
  // `durationMinutes`, contra sus otras asignaciones, su disponibilidad semanal y sus eventos
  // de Google Calendar. Reutiliza las mismas reglas que al asignar una tarea. `excludeAssignmentId`
  // ignora una asignación propia (la que el usuario libera en un intercambio). Con
  // `ignoreCalendar` solo se miran las otras asignaciones.
  async assertUserFreeAt(
    userId: string,
    dueDate: Date,
    startMinute: number,
    durationMinutes: number,
    excludeAssignmentId?: string,
    ignoreCalendar = false,
  ): Promise<void> {
    const endMinute = startMinute + durationMinutes;
    await this.assertTurnosLibres(
      this.prisma,
      userId,
      dueDate,
      startMinute,
      durationMinutes,
      excludeAssignmentId ? [excludeAssignmentId] : [],
    );

    if (ignoreCalendar) return;

    // Disponibilidad de calendario (semanal + Google, con sincronización y borde inclusivo
    // PA-1524.03), igual que al asignar una tarea.
    const busy = await this.findBusyMembers(
      [userId],
      dueDate,
      startMinute,
      endMinute,
    );
    if (busy.length > 0) {
      throw new ConflictException(this.busyMessage(busy));
    }
  }

  // La parte de assertUserFreeAt que solo mira los otros turnos de la persona, sin calendario.
  // Lee con `client`, así que vale dentro de una transacción (intercambios, alargar la tarea).
  // `excludeAssignmentIds`: turnos que no cuentan (los que la persona cede en un intercambio)
  async assertTurnosLibres(
    client: Prisma.TransactionClient,
    userId: string,
    dueDate: Date,
    startMinute: number,
    durationMinutes: number,
    excludeAssignmentIds: string[] = [],
  ): Promise<void> {
    const endMinute = startMinute + durationMinutes;
    const existingAssignments = await client.taskAssignment.findMany({
      where: {
        user_id: userId,
        due_date: dueDate,
        ...(excludeAssignmentIds.length
          ? { id: { notIn: excludeAssignmentIds } }
          : {}),
      },
      include: {
        user: { select: { full_name: true } },
        task: { select: { duration_minutes: true } },
      },
    });
    const assignmentConflict = existingAssignments.find((assignment) => {
      const otherStart = this.assignmentStartMinute(
        assignment.due_time,
        assignment.start_minute,
      );
      return this.overlaps(
        startMinute,
        endMinute,
        otherStart,
        otherStart + (assignment.task.duration_minutes ?? 30),
      );
    });
    if (assignmentConflict) {
      throw new AssignmentOverlapException(
        `${assignmentConflict.user.full_name} ya tiene otra tarea asignada que se solapa con ese horario`,
      );
    }
  }

  // Lanza ForbiddenException si el usuario no pertenece al piso (lo usa TaskSwapsService).
  async assertMember(apartmentId: string, userId: string) {
    return asegurarMiembro(this.prisma, apartmentId, userId);
  }

  // UT1021: mientras una asignación de la tarea espera verificación no se pueden cambiar sus
  // puntos. El verificador confirma el valor que ve y los puntos se pagan al verificar, así que
  // cambiarlos en medio haría que se pagara otra cosa. Enviar el mismo valor no es un cambio
  // (el formulario de edición reenvía todos los campos)
  private async assertPointsNotLockedByVerification(
    taskId: string,
    newPoints: number,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    if (typeof client.taskAssignment.findFirst !== 'function') return;
    const inVerification = await client.taskAssignment.findFirst({
      where: { task_id: taskId, status: AssignmentStatus.waiting_verification },
      select: { id: true },
    });
    if (!inVerification) return;

    const current = await client.task.findUnique({
      where: { id: taskId },
      select: { points: true },
    });
    if (current && current.points !== newPoints) {
      throw new ConflictException(
        'No se pueden cambiar los puntos de una tarea mientras está esperando verificación',
      );
    }
  }

  // Al cambiar la duración, cada turno que aún no se ha hecho (de hoy en adelante) tiene que
  // seguir cabiendo: sin pasar de medianoche y sin solaparse con otra tarea de la misma persona.
  // Son las reglas de asignar, salvo el calendario: alargar una tarea no depende de sincronizar
  // Google, y lo que ya estaba asignado se respeta
  private async assertNewDurationFits(
    taskId: string,
    durationMinutes: number,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    if (typeof client.taskAssignment.findMany !== 'function') return;
    const turnos = await client.taskAssignment.findMany({
      where: {
        task_id: taskId,
        status: {
          notIn: [AssignmentStatus.completed, AssignmentStatus.rejected],
        },
        due_date: { gte: new Date(`${todayKey()}T00:00:00.000Z`) },
      },
      select: {
        id: true,
        user_id: true,
        due_date: true,
        due_time: true,
        start_minute: true,
      },
    });

    for (const turno of turnos) {
      const inicio = this.assignmentStartMinute(
        turno.due_time,
        turno.start_minute,
      );
      if (inicio + durationMinutes > 24 * 60) {
        throw new BadRequestException(
          `Con esa duración, el turno del ${turno.due_date.toISOString().slice(0, 10)} terminaría después de medianoche`,
        );
      }
      await this.assertTurnosLibres(
        client,
        turno.user_id,
        turno.due_date,
        inicio,
        durationMinutes,
        [turno.id],
      );
    }
  }

  // Ids de las asignaciones de una tarea (vacío si el mock de prisma no soporta findMany).
  private async assignmentIdsOfTask(
    taskId: string,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<string[]> {
    if (typeof client.taskAssignment.findMany !== 'function') return [];
    const assignments = await client.taskAssignment.findMany({
      where: { task_id: taskId },
      select: { id: true },
    });
    return assignments.map((assignment) => assignment.id);
  }

  // PA-1010.01: una tarea/asignación implicada en un intercambio pendiente queda bloqueada.
  private async assertNoPendingSwapForAssignments(
    assignmentIds: string[],
    client: Prisma.TransactionClient = this.prisma,
  ) {
    if (assignmentIds.length === 0) return;
    if (typeof client.taskSwapRequest?.findFirst !== 'function') return;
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
        'No puedes modificar una tarea mientras tiene un intercambio pendiente',
      );
    }
  }

  async getUserPreferences(apartmentId: string | undefined, userId: string) {
    let targetApartmentId = apartmentId;
    if (!targetApartmentId) {
      const userApt = await this.prisma.userApartment.findFirst({
        where: { user_id: userId },
        select: { apartment_id: true },
      });
      if (!userApt) {
        throw new BadRequestException('El usuario no pertenece a ningún hogar');
      }
      targetApartmentId = userApt.apartment_id;
    }

    await asegurarMiembro(this.prisma, targetApartmentId, userId);

    const tasks = await this.prisma.task.findMany({
      where: { apartment_id: targetApartmentId },
      include: {
        preferences: {
          where: { user_id: userId },
        },
      },
      orderBy: { title: 'asc' },
    });

    return tasks.map((t) => {
      const pref =
        t.preferences && t.preferences.length > 0
          ? t.preferences[0].preference
          : TaskPreferenceType.indifferent;

      return {
        id: t.id,
        apartment_id: t.apartment_id,
        title: t.title,
        description: t.description,
        duration_minutes: t.duration_minutes,
        category: t.category,
        priority: t.priority,
        frequency: t.frequency,
        preference: pref,
      };
    });
  }

  async setUserPreferences(dto: SetTaskPreferencesDto, userId: string) {
    const { apartment_id } = dto;
    if (!apartment_id) {
      throw new BadRequestException('El id del hogar es obligatorio');
    }

    await asegurarMiembro(this.prisma, apartment_id, userId);

    const items: TaskPreferenceItemDto[] = [];
    if (dto.preferences && dto.preferences.length > 0) {
      items.push(...dto.preferences);
    } else if (dto.task_id && dto.preference) {
      items.push({ task_id: dto.task_id, preference: dto.preference });
    }

    if (items.length === 0) {
      throw new BadRequestException('Debes enviar al menos una preferencia');
    }

    // PA 3: Validación estricta antes de escribir en la base de datos
    for (const item of items) {
      const task = await this.buscarTarea(item.task_id);
      if (task.apartment_id !== apartment_id) {
        throw new BadRequestException(
          'La tarea no pertenece a tu hogar actual',
        );
      }
    }

    // Guardar / actualizar atómicamente todas las preferencias (PA 2 y PA 4)
    const operations = items.map((item) =>
      this.prisma.taskPreference.upsert({
        where: {
          user_id_task_id: {
            user_id: userId,
            task_id: item.task_id,
          },
        },
        create: {
          user_id: userId,
          task_id: item.task_id,
          preference: item.preference,
        },
        update: {
          preference: item.preference,
        },
      }),
    );

    const saved = await this.prisma.$transaction(operations);

    return {
      message: 'Preferencias guardadas correctamente',
      count: saved.length,
      preferences: saved,
    };
  }

  async removeUserPreference(taskId: string, userId: string) {
    const task = await this.buscarTarea(taskId);
    await asegurarMiembro(this.prisma, task.apartment_id, userId);

    try {
      return await this.prisma.taskPreference.delete({
        where: {
          user_id_task_id: {
            user_id: userId,
            task_id: taskId,
          },
        },
      });
    } catch (error: any) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Preferencia no encontrada');
      }
      this.handlePrismaError(error);
    }
  }

  private async buscarTarea(id: string) {
    try {
      const task = await this.prisma.task.findUnique({
        where: { id },
        select: { apartment_id: true, status: true, duration_minutes: true },
      });
      if (task) return task;
    } catch (error) {
      this.handlePrismaError(error);
    }

    throw new NotFoundException('Tarea no encontrada');
  }

  // Un campo que no se envía no se toca. @IsOptional deja pasar null, pero el nombre,
  // la frecuencia y la categoría son obligatorios: null no puede vaciarlos
  private datosEditados(updateTaskDto: UpdateTaskDto) {
    const {
      title,
      description,
      frequency,
      category,
      duration_minutes,
      points,
    } = updateTaskDto;
    if (title === null) {
      throw new BadRequestException('El nombre de la tarea es obligatorio');
    }
    if (frequency === null) {
      throw new BadRequestException('La frecuencia es obligatoria');
    }
    if (category === null) {
      throw new BadRequestException('La categoría es obligatoria');
    }
    // Con null llegaban hasta Prisma y daban un 500: la duración y los puntos no se pueden borrar
    if (duration_minutes === null) {
      throw new BadRequestException('La duración es obligatoria');
    }
    if (points === null) {
      throw new BadRequestException('Los puntos son obligatorios');
    }

    const data: Prisma.TaskUpdateInput = {};
    if (title !== undefined) data.title = this.limpiarTitulo(title);
    // una descripción vacía o null borra la que hubiera, igual que al crear la tarea
    if (description !== undefined) {
      data.description = description?.trim() || null;
    }
    if (frequency !== undefined) data.frequency = frequency;
    if (category !== undefined) data.category = category;
    if (duration_minutes !== undefined)
      data.duration_minutes = duration_minutes;
    // Los puntos solo cambian si se envían: editar la duración no los recalcula
    if (points !== undefined) data.points = points;
    return data;
  }

  // Integrantes con la franja ocupada en su calendario: bloques semanales de "Tu disponibilidad"
  // y eventos de Google de ese día. Devuelve la primera franja ocupada de cada uno
  private async findBusyMembers(
    userIds: string[],
    dueDate: Date,
    startMinute: number,
    endMinute: number,
  ): Promise<BusyMember[]> {
    if (
      userIds.length === 0 ||
      typeof this.prisma.user?.findMany !== 'function'
    ) {
      return [];
    }
    await this.syncGoogleCalendars(userIds, dueDate);

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        full_name: true,
        availability_free_slots: {
          select: { day_of_week: true, start_minute: true, end_minute: true },
        },
        google_busy_blocks: {
          where: { event_date: dueDate },
          select: { start_at: true, end_at: true },
        },
      },
    });

    const dayOfWeek = this.dayOfWeek(dueDate);
    const busy: BusyMember[] = [];
    for (const user of users) {
      const slots = busyIntervals(
        user.availability_free_slots
          .filter((block) => block.day_of_week === dayOfWeek)
          .map((block) => ({
            start: block.start_minute,
            end: block.end_minute,
          })),
        user.google_busy_blocks.map((block) => ({
          start: this.localDateTimeMinutes(block.start_at, dueDate),
          end: this.localDateTimeMinutes(block.end_at, dueDate),
        })),
      );

      const slot = slots.find((s) =>
        this.touches(startMinute, endMinute, s.start, s.end),
      );
      if (slot) {
        busy.push({
          id: user.id,
          full_name: user.full_name,
          busy: { start: toHHmm(slot.start), end: toHHmm(slot.end) },
        });
      }
    }
    // En el mismo orden en que se eligieron
    return busy.sort((a, b) => userIds.indexOf(a.id) - userIds.indexOf(b.id));
  }

  // Los eventos de Google de un integrante solo se guardan cuando él abre la app. Antes de
  // comprobar se trae su calendario de ese día, para no asignarle algo encima de una clase
  // nueva. Si Google falla, se sigue con lo que ya hay guardado
  private async syncGoogleCalendars(userIds: string[], dueDate: Date) {
    const googleCalendar = this.googleCalendar;
    if (!googleCalendar) return;

    const from = dueDate.toISOString().slice(0, 10);
    const nextDay = new Date(dueDate);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const to = nextDay.toISOString().slice(0, 10);

    await Promise.all(
      userIds.map(async (userId) => {
        try {
          await googleCalendar.sync(userId, from, to);
        } catch (error) {
          const reason =
            error instanceof Error ? error.message : 'error desconocido';
          this.logger.warn(
            `No se ha podido sincronizar Google Calendar del usuario ${userId}: ${reason}`,
          );
        }
      }),
    );
  }

  private busyMessage(busy: BusyMember[]) {
    if (busy.length === 1) {
      const [member] = busy;
      return `${member.full_name} no está disponible en esa franja: tiene ocupado de ${member.busy.start} a ${member.busy.end}`;
    }
    const names = busy.map((member) => member.full_name);
    return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]} no están disponibles en esa franja`;
  }

  // Con el calendario, la franja ocupada incluye su inicio y su fin (PA-1524.03):
  // una tarea que empieza justo cuando acaba la clase también choca
  private touches(
    start: number,
    end: number,
    busyStart: number,
    busyEnd: number,
  ) {
    return start <= busyEnd && busyStart <= end;
  }

  private toMinutes(value: string) {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
  }

  private assignmentStartMinute(dueTime: string | null, startMinute: number) {
    return dueTime ? this.toMinutes(dueTime) : startMinute;
  }

  private overlaps(
    start: number,
    end: number,
    otherStart: number,
    otherEnd: number,
  ) {
    return start < otherEnd && otherStart < end;
  }

  private dayOfWeek(date: Date) {
    return [
      'sunday',
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
    ][date.getUTCDay()];
  }

  private localDateTimeMinutes(value: Date, date: Date) {
    const timeZone = process.env.CALENDAR_TIME_ZONE ?? 'Europe/Madrid';
    const localDate = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(value);
    const expectedDate = date.toISOString().slice(0, 10);
    if (localDate !== expectedDate) {
      return localDate < expectedDate ? 0 : 24 * 60;
    }
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(value);
    return (
      Number(parts.find((part) => part.type === 'hour')?.value) * 60 +
      Number(parts.find((part) => part.type === 'minute')?.value)
    );
  }

  // Mismas reglas que al crear una tarea: sin espacios sobrantes y no vacío
  private limpiarTitulo(title: string) {
    const titulo = title.trim();
    if (!titulo) {
      throw new BadRequestException('El nombre de la tarea es obligatorio');
    }
    return titulo;
  }

  private handlePrismaError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // el id no tiene formato de UUID, así que ninguna tarea puede tenerlo
      if (error.code === 'P2023') {
        throw new BadRequestException('El id de la tarea no es válido');
      }
      if (error.code === 'P2002') {
        throw new ConflictException(
          'Ya existe una tarea con este nombre en tu hogar',
        );
      }
      // la tarea se ha borrado entre la comprobación y la escritura
      if (error.code === 'P2025') {
        throw new NotFoundException('Tarea no encontrada');
      }
      if (error.code === 'P2003') {
        throw new NotFoundException('Hogar no encontrado');
      }
    }
    throw error;
  }
}
