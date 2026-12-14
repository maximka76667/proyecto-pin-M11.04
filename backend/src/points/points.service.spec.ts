import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { fechaEnCasa } from '../common/app-time-zone';
import { ENTREGA_ADELANTADA } from '../tasks/late-points';
import { monthKey, PointsService } from './points.service';

const APARTMENT = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ANA = '11111111-1111-1111-1111-111111111111';
const LUIS = '22222222-2222-2222-2222-222222222222';
const ASSIGNMENT = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

describe('PointsService', () => {
  let service: PointsService;
  const prisma = {
    taskAssignment: { findUnique: jest.fn(), update: jest.fn() },
    taskSwapRequest: { findFirst: jest.fn() },
    taskPoints: { create: jest.fn(), groupBy: jest.fn() },
    userApartment: { findUnique: jest.fn(), count: jest.fn() },
    user: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  // El turno es de hoy (hora de la casa): entregado a tiempo, puntos completos (H32). Uno de un
  // día que aún no ha llegado ya no se puede completar (ENTREGA_ADELANTADA)
  const HOY = new Date(`${fechaEnCasa()}T00:00:00.000Z`);

  const asignacion = (overrides: Record<string, unknown> = {}) => ({
    id: ASSIGNMENT,
    user_id: ANA,
    status: 'pending',
    due_date: HOY,
    task: { apartment_id: APARTMENT, points: 45 },
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.taskSwapRequest.findFirst.mockResolvedValue(null);
    // Por defecto el piso es de una sola persona (la verificación solo aplica con más miembros)
    prisma.userApartment.count.mockResolvedValue(0);
    // y quien llama vive en él (UT1017, PA-1017.01)
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: ANA });
    prisma.$transaction.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops));
    prisma.taskAssignment.update.mockResolvedValue({});
    prisma.taskPoints.create.mockResolvedValue({});
    service = new PointsService(prisma as never);
  });

  describe('completeAssignment', () => {
    it('marca la tarea como completada y registra los puntos de la tarea', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());

      const result = await service.completeAssignment(ASSIGNMENT, ANA);

      expect(result).toEqual({ assignment_id: ASSIGNMENT, status: 'completed', points: 45 });
      expect(prisma.taskAssignment.update).toHaveBeenCalledWith({
        where: { id: ASSIGNMENT },
        data: { status: 'completed', submitted_at: expect.any(Date) },
      });
      expect(prisma.taskPoints.create).toHaveBeenCalledWith({
        data: {
          user_id: ANA,
          apartment_id: APARTMENT,
          assignment_id: ASSIGNMENT,
          points: 45,
          month: monthKey(new Date()),
        },
      });
    });

    it('un turno de un día que aún no ha llegado no se puede completar: 409 y sin puntos', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(
        asignacion({ due_date: new Date(HOY.getTime() + 24 * 3_600_000) }),
      );

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(ENTREGA_ADELANTADA);
      expect(prisma.taskAssignment.update).not.toHaveBeenCalled();
      expect(prisma.taskPoints.create).not.toHaveBeenCalled();
    });

    // Auditoría (Fase 2, B14): la misma regla que al entregarla para verificar
    it('el turno de una tarea anulada no se puede completar: 409 y sin puntos', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(
        asignacion({ task: { apartment_id: APARTMENT, points: 45, status: 'cancelled' } }),
      );

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        new ConflictException('Esta tarea ha sido anulada y ya no se puede marcar como hecha'),
      );
      expect(prisma.taskAssignment.update).not.toHaveBeenCalled();
      expect(prisma.taskPoints.create).not.toHaveBeenCalled();
    });

    it('entregada después de su día da la mitad de los puntos, redondeando hacia abajo (H32)', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(
        asignacion({ due_date: new Date('2020-01-01T00:00:00.000Z') }),
      );

      const result = await service.completeAssignment(ASSIGNMENT, ANA);

      expect(result.points).toBe(22);
    });

    it('no suma puntos otra vez si la tarea ya estaba completada', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion({ status: 'completed' }));

      const result = await service.completeAssignment(ASSIGNMENT, ANA);

      expect(result.points).toBe(0);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('no suma dos veces si dos peticiones llegan a la vez (índice único)', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());
      prisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicado', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      const result = await service.completeAssignment(ASSIGNMENT, ANA);

      expect(result.points).toBe(0);
    });

    it('propaga los errores de base de datos que no son un duplicado', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());
      prisma.$transaction.mockRejectedValue(new Error('caída de la base de datos'));

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        'caída de la base de datos',
      );
    });

    it('rechaza una asignación que no existe', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(null);

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('solo deja completarla a la persona asignada', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());

      await expect(service.completeAssignment(ASSIGNMENT, LUIS)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('PA-1017.01 la persona asignada que ya no vive en la casa no puede completarla', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());
      prisma.userApartment.findUnique.mockResolvedValue(null);

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        'No perteneces a este piso',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rechaza una tarea rechazada', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion({ status: 'rejected' }));

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        ConflictException,
      );
    });

    it('no deja saltarse la verificación: con más miembros en el piso se rechaza', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());
      prisma.userApartment.count.mockResolvedValue(2);

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.userApartment.count).toHaveBeenCalledWith({
        where: { apartment_id: APARTMENT, user_id: { not: ANA } },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.taskPoints.create).not.toHaveBeenCalled();
    });

    it('rechaza una tarea que está esperando verificación', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(
        asignacion({ status: 'waiting_verification' }),
      );

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        'verifique',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rechaza una tarea con un intercambio pendiente', async () => {
      prisma.taskAssignment.findUnique.mockResolvedValue(asignacion());
      prisma.taskSwapRequest.findFirst.mockResolvedValue({ id: 'swap-1' });

      await expect(service.completeAssignment(ASSIGNMENT, ANA)).rejects.toThrow(
        'intercambio pendiente',
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('getRanking', () => {
    beforeEach(() => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: ANA });
      prisma.user.findMany.mockResolvedValue([
        { id: ANA, full_name: 'Ana' },
        { id: LUIS, full_name: 'Luis' },
        { id: 'u3', full_name: 'Marta' },
      ]);
    });

    it('ordena por puntos del mes e incluye a quien tiene 0', async () => {
      prisma.taskPoints.groupBy
        .mockResolvedValueOnce([
          { user_id: ANA, _sum: { points: 45 } },
          { user_id: LUIS, _sum: { points: 90 } },
        ])
        .mockResolvedValueOnce([
          { user_id: ANA, _sum: { points: 145 } },
          { user_id: LUIS, _sum: { points: 90 } },
        ]);

      const result = await service.getRanking(APARTMENT, ANA, '2026-11');

      expect(result.month).toBe('2026-11');
      expect(result.ranking.map((row) => [row.full_name, row.points, row.total_points, row.rank]))
        .toEqual([
          ['Luis', 90, 90, 1],
          ['Ana', 45, 145, 2],
          ['Marta', 0, 0, 3],
        ]);
      expect(result.ranking.find((row) => row.user_id === ANA)?.isCurrentUser).toBe(true);
    });

    it('filtra por casa y por mes, y los totales solo por casa', async () => {
      prisma.taskPoints.groupBy.mockResolvedValue([]);

      await service.getRanking(APARTMENT, ANA, '2026-11');

      expect(prisma.taskPoints.groupBy).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: { apartment_id: APARTMENT, month: '2026-11' } }),
      );
      expect(prisma.taskPoints.groupBy).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ where: { apartment_id: APARTMENT } }),
      );
    });

    it('los empates comparten posición', async () => {
      prisma.taskPoints.groupBy
        .mockResolvedValueOnce([
          { user_id: ANA, _sum: { points: 60 } },
          { user_id: LUIS, _sum: { points: 60 } },
        ])
        .mockResolvedValueOnce([]);

      const result = await service.getRanking(APARTMENT, ANA, '2026-11');

      expect(result.ranking.map((row) => row.rank)).toEqual([1, 1, 3]);
    });

    it('usa el mes actual si no se indica', async () => {
      prisma.taskPoints.groupBy.mockResolvedValue([]);

      const result = await service.getRanking(APARTMENT, ANA);

      expect(result.month).toBe(monthKey(new Date()));
    });

    it('rechaza un mes con formato incorrecto', async () => {
      await expect(service.getRanking(APARTMENT, ANA, '2026-13')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.getRanking(APARTMENT, ANA, 'noviembre')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rechaza a quien no pertenece al piso', async () => {
      prisma.userApartment.findUnique.mockResolvedValue(null);

      await expect(service.getRanking(APARTMENT, LUIS, '2026-11')).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.taskPoints.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('getMyPoints', () => {
    beforeEach(() => {
      prisma.userApartment.findUnique.mockResolvedValue({ user_id: ANA });
      prisma.user.findMany.mockResolvedValue([
        { id: ANA, full_name: 'Ana' },
        { id: LUIS, full_name: 'Luis' },
      ]);
    });

    it('devuelve mis puntos del mes, los totales y mi posición, igual que el ranking', async () => {
      prisma.taskPoints.groupBy
        .mockResolvedValueOnce([
          { user_id: ANA, _sum: { points: 30 } },
          { user_id: LUIS, _sum: { points: 60 } },
        ])
        .mockResolvedValueOnce([
          { user_id: ANA, _sum: { points: 130 } },
          { user_id: LUIS, _sum: { points: 60 } },
        ]);

      const result = await service.getMyPoints(APARTMENT, ANA, '2026-11');

      expect(result).toEqual({ month: '2026-11', points: 30, total_points: 130, rank: 2 });
    });

    it('con 0 puntos devuelve 0 y no falla', async () => {
      prisma.taskPoints.groupBy.mockResolvedValue([]);

      const result = await service.getMyPoints(APARTMENT, ANA, '2026-11');

      expect(result).toMatchObject({ points: 0, total_points: 0 });
    });

    it('rechaza a quien no pertenece al piso', async () => {
      prisma.userApartment.findUnique.mockResolvedValue(null);

      await expect(service.getMyPoints(APARTMENT, LUIS, '2026-11')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
