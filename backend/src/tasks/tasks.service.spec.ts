import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: Prisma.prismaVersion.client,
  });
}

describe('TasksService', () => {
  let service: TasksService;

  const prisma = {
    task: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    taskAssignment: {
      create: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
    userApartment: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    taskPreference: {
      upsert: jest.fn(),
      delete: jest.fn(),
    },
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    notification: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.findUnique.mockResolvedValue(null);
    // Quien llama es de la casa salvo que la prueba diga lo contrario (UT1017, PA-1017.01)
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    // clearAllMocks no quita las implementaciones: sin esto, el mockRejectedValue de una prueba
    // seguiría en la siguiente. La transacción interactiva recibe el cliente, que es este mock
    prisma.$transaction.mockImplementation((arg) =>
      typeof arg === 'function' ? arg(prisma) : Promise.all(arg),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  it('crea una tarea pendiente con valores predeterminados seguros', async () => {
    const created = { id: 'task-1', title: 'Take out recycling' };
    prisma.task.findFirst.mockResolvedValue(null);
    prisma.task.create.mockResolvedValue(created);

    await expect(
      service.create({
        apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        title: '  Take out recycling  ',
        frequency: 'weekly',
        category: 'cleaning',
      }, 'user-1'),
    ).resolves.toBe(created);

    expect(prisma.task.create).toHaveBeenCalledWith({
      data: {
        apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        title: 'Take out recycling',
        description: null,
        duration_minutes: 30,
        points: 45,
        frequency: 'weekly',
        status: 'pending',
        category: 'cleaning',
        priority: 'medium',
      },
      include: { assignments: true },
    });
  });

  it('calcula los puntos por defecto con la duración y la prioridad media', async () => {
    prisma.task.findFirst.mockResolvedValue(null);
    prisma.task.create.mockResolvedValue({ id: 'task-1' });

    await service.create({
      apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      title: 'Limpiar el baño',
      duration_minutes: 60,
      frequency: 'weekly',
    }, 'user-1');

    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ duration_minutes: 60, points: 90 }),
      }),
    );
  });

  it('respeta los puntos enviados al crear la tarea', async () => {
    prisma.task.findFirst.mockResolvedValue(null);
    prisma.task.create.mockResolvedValue({ id: 'task-1' });

    await service.create({
      apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      title: 'Limpiar el baño',
      duration_minutes: 60,
      points: 200,
      frequency: 'weekly',
    }, 'user-1');

    expect(prisma.task.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ points: 200 }),
      }),
    );
  });

  it('rechaza un título compuesto solo por espacios antes de acceder a la base de datos', async () => {
    await expect(
      service.create({
        apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        title: '   ',
        frequency: 'daily',
        category: 'cleaning',
      }, 'user-1'),
    ).rejects.toThrow('El nombre de la tarea es obligatorio');

    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('rechaza un nombre de tarea existente antes de insertar un duplicado', async () => {
    prisma.task.findFirst.mockResolvedValue({ id: 'existing-task' });

    await expect(
      service.create({
        apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        title: 'Take out recycling',
        frequency: 'weekly',
        category: 'cleaning',
      }, 'user-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('convierte los nombres de tarea duplicados en un conflicto', async () => {
    prisma.task.create.mockRejectedValue(prismaError('P2002'));

    await expect(
      service.create({
        apartment_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        title: 'Take out recycling',
        frequency: 'weekly',
        category: 'cleaning',
      }, 'user-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('devuelve los detalles de la tarea con sus asignaciones', async () => {
    const task = {
      id: 'task-1',
      title: 'Clean bathroom',
      assignments: [],
    };
    prisma.task.findUnique.mockResolvedValue(task);

    await expect(service.findOne('task-1', 'user-1')).resolves.toBe(task);
    expect(prisma.task.findUnique).toHaveBeenCalledWith({
      where: { id: 'task-1' },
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
  });

  it('devuelve no encontrado cuando los detalles de la tarea no existen', async () => {
    prisma.task.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing', 'user-1')).rejects.toThrow(NotFoundException);
  });

  it('PA-1017.01 no enseña una tarea de otra casa ni deja crear tareas en ella', async () => {
    prisma.userApartment.findUnique.mockResolvedValue(null);
    prisma.task.findUnique.mockResolvedValue({
      id: 'task-1',
      apartment_id: 'otra-casa',
      assignments: [],
    });

    await expect(service.findOne('task-1', 'user-1')).rejects.toThrow(
      'No perteneces a este piso',
    );
    await expect(
      service.create(
        { apartment_id: 'otra-casa', title: 'Colada', frequency: 'weekly' },
        'user-1',
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.task.create).not.toHaveBeenCalled();
  });

  it('no consulta la tarea ni escribe si no se selecciona ningún responsable', async () => {
    await expect(
      service.createAssignment(
        'task-1',
        { user_ids: [], due_date: '2026-10-28', due_time: '09:00' },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.task.findUnique).not.toHaveBeenCalled();
    expect(prisma.taskAssignment.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('asigna una tarea a un miembro para el día y hora elegidos y actualiza su estado', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    const assignment = {
      id: 'assignment-1',
      task_id: 'task-1',
      user_id: 'user-2',
      due_date: new Date('2026-10-28T00:00:00.000Z'),
      due_time: '10:00',
      status: 'pending',
      user: { id: 'user-2', full_name: 'Alex' },
    };
    prisma.taskAssignment.create.mockResolvedValue(assignment);
    prisma.task.update.mockResolvedValue({ status: 'assigned' });
    // La transacción interactiva recibe el cliente; en el test es el propio mock
    prisma.$transaction.mockImplementation((fn) => fn(prisma));

    await expect(
      service.createAssignment(
        'task-1',
        { user_id: 'user-2', due_date: '2026-10-28', due_time: '10:00' },
        'user-1',
      ),
    ).resolves.toBe(assignment);

    expect(prisma.taskAssignment.create).toHaveBeenCalledWith({
      data: {
        task_id: 'task-1',
        user_id: 'user-2',
        due_date: new Date('2026-10-28T00:00:00.000Z'),
        due_time: '10:00',
        status: 'pending',
      },
      include: { user: { select: { id: true, full_name: true } } },
    });
    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task-1' },
      data: { status: 'assigned' },
    });
    expect(prisma.taskAssignment.findFirst).toHaveBeenCalledWith({
      where: {
        user_id: { in: ['user-2'] },
        due_date: new Date('2026-10-28T00:00:00.000Z'),
        due_time: '10:00',
      },
      include: { user: { select: { full_name: true } } },
    });
  });

  it('asigna la tarea a varios miembros en una sola transacción', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'member' });
    const assignments = [
      { id: 'assignment-1', user_id: 'user-2' },
      { id: 'assignment-2', user_id: 'user-3' },
    ];
    prisma.taskAssignment.create
      .mockResolvedValueOnce(assignments[0])
      .mockResolvedValueOnce(assignments[1]);
    prisma.task.update.mockResolvedValue({ status: 'assigned' });
    // La transacción interactiva recibe el cliente; en el test es el propio mock
    prisma.$transaction.mockImplementation((fn) => fn(prisma));

    await expect(
      service.createAssignment(
        'task-1',
        {
          user_ids: ['user-2', 'user-3'],
          due_date: '2026-10-28',
          due_time: '10:00',
        },
        'member',
      ),
    ).resolves.toEqual(assignments);

    // Quien asigna y las dos personas, y las dos otra vez dentro de la transacción
    expect(prisma.userApartment.findUnique).toHaveBeenCalledTimes(5);
    expect(prisma.taskAssignment.create).toHaveBeenCalledTimes(2);
    expect(prisma.taskAssignment.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          task_id: 'task-1',
          user_id: 'user-2',
          due_date: new Date('2026-10-28T00:00:00.000Z'),
          due_time: '10:00',
        }),
      }),
    );
    expect(prisma.taskAssignment.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          task_id: 'task-1',
          user_id: 'user-3',
          due_date: new Date('2026-10-28T00:00:00.000Z'),
          due_time: '10:00',
        }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.task.update).toHaveBeenCalledTimes(1);
  });

  it('no crea una asignación si la persona elegida no pertenece al hogar', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique
      .mockResolvedValueOnce({ user_id: 'user-1' })
      .mockResolvedValueOnce(null);

    await expect(
      service.createAssignment(
        'task-1',
        { user_id: 'outsider', due_date: '2026-10-28', due_time: '10:00' },
        'user-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.taskAssignment.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('no crea ninguna asignación si uno de los miembros elegidos no pertenece al hogar', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique
      .mockResolvedValueOnce({ user_id: 'member' })
      .mockResolvedValueOnce({ user_id: 'user-2' })
      .mockResolvedValueOnce(null);

    await expect(
      service.createAssignment(
        'task-1',
        {
          user_ids: ['user-2', 'outsider'],
          due_date: '2026-10-28',
          due_time: '10:00',
        },
        'member',
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.taskAssignment.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('permite que el miembro que solicita la asignación se la asigne a sí mismo', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    prisma.taskAssignment.create.mockResolvedValue({ id: 'assignment-1' });
    prisma.task.update.mockResolvedValue({ status: 'assigned' });
    // La transacción interactiva recibe el cliente; en el test es el propio mock
    prisma.$transaction.mockImplementation((fn) => fn(prisma));

    await expect(
      service.createAssignment(
        'task-1',
        { user_id: 'user-1', due_date: '2026-10-28', due_time: '10:00' },
        'user-1',
      ),
    ).resolves.toEqual({ id: 'assignment-1' });
    // Fuera como quien asigna y como persona asignada, y dentro de la transacción otra vez
    expect(prisma.userApartment.findUnique).toHaveBeenCalledTimes(3);
    expect(prisma.taskAssignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ user_id: 'user-1' }),
      }),
    );
  });

  it('rechaza una hora ocupada antes de insertar asignaciones', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'member' });
    prisma.taskAssignment.findFirst.mockResolvedValue({
      user: { full_name: 'Joan Martí' },
    });

    await expect(
      service.createAssignment(
        'task-2',
        {
          user_ids: ['user-2', 'user-3'],
          due_date: '2026-10-28',
          due_time: '10:00',
        },
        'member',
      ),
    ).rejects.toThrow(
      'Joan Martí ya tiene una tarea asignada en ese horario',
    );

    expect(prisma.taskAssignment.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('convierte un conflicto de unicidad concurrente en HTTP 409', async () => {
    prisma.task.findUnique.mockResolvedValue({
      apartment_id: 'apartment-1',
      status: 'pending',
    });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'member' });
    prisma.taskAssignment.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockRejectedValue(prismaError('P2002'));

    await expect(
      service.createAssignment(
        'task-2',
        {
          user_ids: ['user-2'],
          due_date: '2026-10-28',
          due_time: '10:00',
        },
        'member',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('PA edición: actualiza nombre, descripción y frecuencia para un miembro del hogar', async () => {
    prisma.task.findUnique
      .mockResolvedValueOnce({ apartment_id: 'apartment-1' })
      .mockResolvedValueOnce({ id: 'task-1', apartment_id: 'apartment-1' });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    const updated = {
      id: 'task-1',
      title: 'Clean kitchen',
      description: 'Every Monday',
      frequency: 'weekly',
      assignments: [{ id: 'assignment-1', status: 'completed' }],
    };
    prisma.task.update.mockResolvedValue(updated);

    await expect(
      service.update(
        'task-1',
        {
          title: '  Clean kitchen  ',
          description: '  Every Monday  ',
          frequency: 'weekly',
        },
        'user-1',
      ),
    ).resolves.toBe(updated);

    expect(prisma.task.update).toHaveBeenCalledWith({
      where: { id: 'task-1' },
      data: {
        title: 'Clean kitchen',
        description: 'Every Monday',
        frequency: 'weekly',
      },
      include: {
        assignments: {
          include: { user: { select: { id: true, full_name: true } } },
          orderBy: { due_date: 'asc' },
        },
      },
    });
  });

  it('PA permisos de edición: rechaza la modificación si el usuario no pertenece al hogar', async () => {
    prisma.task.findUnique.mockResolvedValue({ apartment_id: 'apartment-1' });
    prisma.userApartment.findUnique.mockResolvedValue(null);

    await expect(
      service.update('task-1', { title: 'Changed title' }, 'outsider'),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.task.update).not.toHaveBeenCalled();
  });

  it('PA eliminación: borra la tarea y todas sus asignaciones en una única transacción', async () => {
    prisma.task.findUnique.mockResolvedValue({ apartment_id: 'apartment-1' });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    prisma.taskAssignment.deleteMany.mockResolvedValue({ count: 2 });
    prisma.task.delete.mockResolvedValue({ id: 'task-1', title: 'Old task' });
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.remove('task-1', 'user-1')).resolves.toEqual({
      id: 'task-1',
      title: 'Old task',
    });

    // Una sola transacción, Serializable: las comprobaciones van dentro (auditoría del 11-12)
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'Serializable' }),
    );
    expect(prisma.taskAssignment.deleteMany).toHaveBeenCalledWith({
      where: { task_id: 'task-1' },
    });
    expect(prisma.task.delete).toHaveBeenCalledWith({
      where: { id: 'task-1' },
    });
    // En la misma transacción se cierran sus avisos «Tarea por verificar» (H7)
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: {
        type: 'verification_requested',
        reference_id: 'task-1',
        is_read: false,
      },
      data: { is_read: true },
    });
  });

  it('PA atomicidad de eliminación: no continúa con un borrado parcial si falla la transacción', async () => {
    prisma.task.findUnique.mockResolvedValue({ apartment_id: 'apartment-1' });
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: 'user-1' });
    prisma.$transaction.mockRejectedValue(new Error('database unavailable'));

    await expect(service.remove('task-1', 'user-1')).rejects.toThrow(
      'database unavailable',
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  describe('UT1020: Preferencias de tareas', () => {
    const apartmentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const userId = '11111111-1111-1111-1111-111111111111';

    it('PA 2: Guarda las preferencias de tareas (preferida o a evitar) para un miembro del hogar', async () => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: userId });
      prisma.task.findUnique
        .mockResolvedValueOnce({ id: 'task-1', apartment_id: apartmentId })
        .mockResolvedValueOnce({ id: 'task-2', apartment_id: apartmentId });

      prisma.taskPreference.upsert.mockResolvedValue({});
      prisma.$transaction.mockResolvedValue([
        { id: 'pref-1', user_id: userId, task_id: 'task-1', preference: 'prefer' },
        { id: 'pref-2', user_id: userId, task_id: 'task-2', preference: 'avoid' },
      ]);

      const res = await service.setUserPreferences(
        {
          apartment_id: apartmentId,
          preferences: [
            { task_id: 'task-1', preference: 'prefer' as any },
            { task_id: 'task-2', preference: 'avoid' as any },
          ],
        },
        userId,
      );

      expect(res.message).toBe('Preferencias guardadas correctamente');
      expect(res.count).toBe(2);
      expect(prisma.userApartment.findUnique).toHaveBeenCalledWith({
        where: {
          user_id_apartment_id: { user_id: userId, apartment_id: apartmentId },
        },
        select: { user_id: true },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('PA 3: Rechaza guardar preferencia para una tarea inexistente', async () => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: userId });
      prisma.task.findUnique.mockResolvedValue(null);

      await expect(
        service.setUserPreferences(
          {
            apartment_id: apartmentId,
            preferences: [{ task_id: 'task-inexistente', preference: 'prefer' as any }],
          },
          userId,
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('PA 3: Rechaza guardar preferencia para una tarea que pertenece a otro hogar', async () => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: userId });
      prisma.task.findUnique.mockResolvedValue({
        id: 'task-otro-hogar',
        apartment_id: 'otro-hogar-id',
      });

      await expect(
        service.setUserPreferences(
          {
            apartment_id: apartmentId,
            preferences: [{ task_id: 'task-otro-hogar', preference: 'avoid' as any }],
          },
          userId,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('PA 4: Consulta y modifica preferencias existentes persistidas en la base de datos', async () => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: userId });
      prisma.task.findMany.mockResolvedValue([
        {
          id: 'task-1',
          apartment_id: apartmentId,
          title: 'Cocinar',
          description: null,
          duration_minutes: 30,
          category: 'other',
          priority: 'medium',
          frequency: 'daily',
          preferences: [{ preference: 'prefer' }],
        },
        {
          id: 'task-2',
          apartment_id: apartmentId,
          title: 'Lavar los platos',
          description: null,
          duration_minutes: 15,
          category: 'cleaning',
          priority: 'medium',
          frequency: 'daily',
          preferences: [],
        },
      ]);

      const prefs = await service.getUserPreferences(apartmentId, userId);

      expect(prefs).toHaveLength(2);
      expect(prefs[0]).toEqual(
        expect.objectContaining({
          id: 'task-1',
          title: 'Cocinar',
          preference: 'prefer',
        }),
      );
      // Sin preferencia previa devuelve 'indifferent' por defecto
      expect(prefs[1]).toEqual(
        expect.objectContaining({
          id: 'task-2',
          title: 'Lavar los platos',
          preference: 'indifferent',
        }),
      );
    });

    it('Rechaza la consulta si el usuario no pertenece al hogar', async () => {
      prisma.userApartment.findUnique.mockResolvedValue(null);

      await expect(
        service.getUserPreferences(apartmentId, 'outsider'),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.task.findMany).not.toHaveBeenCalled();
    });
  });
});
