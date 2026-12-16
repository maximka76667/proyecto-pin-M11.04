import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { ExpensesService, GASTO_CON_EX_MIEMBRO } from './expenses.service';

// Editar y borrar gastos: solo quien pagó, con la versión que cargó, reescribiendo las deudas
// en el sitio y recalculando el total del ticket cuando el gasto es un producto de un ticket.
describe('ExpensesService', () => {
  let service: ExpensesService;

  const PISO = 'piso-1';
  // Por orden de id: ANA < BRUNO < CARLA < PAGADOR
  const PAGADOR = 'user-pagador';
  const ANA = 'user-ana';
  const BRUNO = 'user-bruno';
  const CARLA = 'user-carla';
  const AJENO = 'user-ajeno';

  const prisma = {
    expense: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      aggregate: jest.fn(),
      count: jest.fn(),
    },
    transaction: {
      update: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    receipt: {
      findUnique: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    userApartment: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  // 9,00 € entre el pagador, Ana y Bruno: 3,00 cada uno
  const gasto = (cambios: object = {}) => ({
    id: 'gasto-1',
    apartment_id: PISO,
    payer_id: PAGADOR,
    receipt_id: null,
    type: 'EXPENSE',
    version: 3,
    total_amount: '9.00',
    concept: 'Pizza',
    category: 'supplies',
    date: new Date('2026-11-01'),
    payer_participates: true,
    // 9,00 entre el pagador, Ana y Bruno: 3,00 cada uno. Sin el importe, editar solo el concepto
    // conserva las deudas de ahora y no tendría qué conservar
    transactions: [
      { id: 'deuda-ana', to_user_id: ANA, amount: '3.00' },
      { id: 'deuda-bruno', to_user_id: BRUNO, amount: '3.00' },
    ],
    ...cambios,
  });

  const cambios = (dto: Partial<UpdateExpenseDto> = {}): UpdateExpenseDto => ({
    version: 3,
    ...dto,
  });

  // El orden en que se llamaron dos mocks
  const antes = (primero: jest.Mock, segundo: jest.Mock) =>
    expect(Math.min(...primero.mock.invocationCallOrder)).toBeLessThan(
      Math.min(...segundo.mock.invocationCallOrder),
    );

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.expense.findUnique.mockResolvedValue(gasto());
    prisma.expense.updateMany.mockResolvedValue({ count: 1 });
    prisma.expense.deleteMany.mockResolvedValue({ count: 1 });
    prisma.expense.aggregate.mockResolvedValue({ _sum: { total_amount: '9.00' } });
    prisma.expense.count.mockResolvedValue(1);
    prisma.transaction.update.mockResolvedValue({});
    prisma.transaction.deleteMany.mockResolvedValue({ count: 1 });
    prisma.transaction.createMany.mockResolvedValue({ count: 1 });
    prisma.receipt.update.mockResolvedValue({});
    prisma.receipt.deleteMany.mockResolvedValue({ count: 1 });
    prisma.userApartment.findMany.mockImplementation(
      ({ where }: { where: { user_id: { in: string[] } } }) =>
        Promise.resolve(
          where.user_id.in.filter((id) => id !== AJENO).map((user_id) => ({ user_id })),
        ),
    );
    // Cuántos de los pedidos viven en la casa: todos menos AJENO (C1, auditoría del 16-12)
    prisma.userApartment.count.mockImplementation(
      ({ where }: { where: { user_id: { in: string[] } } }) =>
        Promise.resolve(where.user_id.in.filter((id) => id !== AJENO).length),
    );
    // Todos son de la casa menos AJENO (UT1017, PA-1017.01)
    prisma.userApartment.findUnique.mockImplementation(
      ({ where }: { where: { user_id_apartment_id: { user_id: string } } }) => {
        const { user_id } = where.user_id_apartment_id;
        return Promise.resolve(user_id === AJENO ? null : { user_id });
      },
    );
    // La transacción interactiva recibe el cliente; en el test es el propio mock
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma));

    const module = await Test.createTestingModule({
      providers: [ExpensesService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(ExpensesService);
  });

  describe('update', () => {
    it('devuelve 404 cuando el gasto no existe', async () => {
      prisma.expense.findUnique.mockResolvedValue(null);

      await expect(service.update('x', cambios(), PAGADOR)).rejects.toThrow(NotFoundException);
    });

    it('solo deja editar a quien pagó', async () => {
      await expect(service.update('gasto-1', cambios(), ANA)).rejects.toThrow(ForbiddenException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('no deja editar una liquidación', async () => {
      prisma.expense.findUnique.mockResolvedValue(gasto({ type: 'SETTLEMENT' }));

      await expect(service.update('gasto-1', cambios(), PAGADOR)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('da 409 sin escribir nada si la versión que envía ya no es la actual', async () => {
      await expect(
        service.update('gasto-1', cambios({ version: 2, amount: '12.00' }), PAGADOR),
      ).rejects.toThrow(ConflictException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('da 409 y no toca las deudas si otra edición se adelanta entre la lectura y la escritura', async () => {
      // La versión coincidía al leer, pero otra petición la cambió antes de escribir
      prisma.expense.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR),
      ).rejects.toThrow(ConflictException);

      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    });

    it('escribe con la versión en el where y la incrementa', async () => {
      await service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR);

      expect(prisma.expense.updateMany).toHaveBeenCalledWith({
        where: { id: 'gasto-1', version: 3 },
        data: expect.objectContaining({
          total_amount: '12.00',
          version: { increment: 1 },
        }),
      });
    });

    it('al cambiar el importe recalcula las deudas en el sitio, sin borrar ni crear filas', async () => {
      await service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR);

      // 12,00 entre 3 = 4,00 cada uno; las deudas conservan su id
      expect(prisma.transaction.update).toHaveBeenCalledTimes(2);
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-ana' },
        data: expect.objectContaining({ amount: '4.00' }),
      });
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-bruno' },
        data: expect.objectContaining({ amount: '4.00' }),
      });
      expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
      expect(prisma.transaction.createMany).not.toHaveBeenCalled();
    });

    it('reparte los céntimos sobrantes por orden de id, igual que al crear', async () => {
      await service.update('gasto-1', cambios({ amount: '10.00' }), PAGADOR);

      // 10,00 entre 3 = 3,33 y sobra 1 céntimo: se lo lleva Ana, la primera por id
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-ana' },
        data: expect.objectContaining({ amount: '3.34' }),
      });
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-bruno' },
        data: expect.objectContaining({ amount: '3.33' }),
      });
    });

    it('al cambiar las personas actualiza las que siguen, borra las que salen y crea las nuevas', async () => {
      await service.update(
        'gasto-1',
        cambios({ participant_ids: [ANA, CARLA, PAGADOR] }),
        PAGADOR,
      );

      expect(prisma.transaction.update).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-ana' },
        data: expect.objectContaining({ amount: '3.00' }),
      });
      expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({
        where: { id: { in: ['deuda-bruno'] } },
      });
      expect(prisma.transaction.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            expense_id: 'gasto-1',
            apartment_id: PISO,
            from_user_id: PAGADOR,
            to_user_id: CARLA,
            amount: '3.00',
            concept: 'Pizza',
            category: 'supplies',
          }),
        ],
      });
    });

    it('si el pagador deja de repartir, los demás se reparten todo el importe', async () => {
      await service.update('gasto-1', cambios({ participant_ids: [ANA, BRUNO] }), PAGADOR);

      expect(prisma.expense.updateMany).toHaveBeenCalledWith({
        where: expect.anything(),
        data: expect.objectContaining({ payer_participates: false }),
      });
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-ana' },
        data: expect.objectContaining({ amount: '4.50' }),
      });
    });

    it('aplica concepto, categoría y fecha a las deudas que se mantienen', async () => {
      await service.update(
        'gasto-1',
        cambios({ concept: 'Cena', category: 'entertainment', date: '2026-11-10' }),
        PAGADOR,
      );

      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'deuda-ana' },
        data: expect.objectContaining({
          amount: '3.00',
          concept: 'Cena',
          category: 'entertainment',
          date: new Date('2026-11-10'),
        }),
      });
    });

    it('rechaza participantes que no son del piso sin escribir nada', async () => {
      await expect(
        service.update('gasto-1', cambios({ participant_ids: [ANA, AJENO] }), PAGADOR),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    // Auditoría del 12-12 (M4): sin tocar las personas, subir el importe le cargaba más deuda a
    // quien ya se fue de la casa, que no puede verla ni saldarla. C1 (auditoría del 16-12): tampoco
    // se le puede quitar ni bajar la deuda: salió con las cuentas a cero y pasaría a cobrar de
    // alguien que ya no puede pagarle. Es un 409 con el motivo
    describe('con alguien que ya no vive en la casa entre los deudores', () => {
      const conExMiembro = () =>
        gasto({
          transactions: [
            { id: 'deuda-ana', to_user_id: ANA, amount: '4.50' },
            { id: 'deuda-ajeno', to_user_id: AJENO, amount: '4.50' },
          ],
        });

      it('cambiar el importe se rechaza con 409 sin escribir nada', async () => {
        prisma.expense.findUnique.mockResolvedValue(conExMiembro());

        await expect(service.update('gasto-1', cambios({ amount: '30.00' }), PAGADOR)).rejects.toThrow(
          new ConflictException(GASTO_CON_EX_MIEMBRO),
        );
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });

      it('bajar el importe también se rechaza: le dejaría a deber al pagador', async () => {
        prisma.expense.findUnique.mockResolvedValue(conExMiembro());

        await expect(service.update('gasto-1', cambios({ amount: '1.00' }), PAGADOR)).rejects.toThrow(
          new ConflictException(GASTO_CON_EX_MIEMBRO),
        );
        expect(prisma.expense.updateMany).not.toHaveBeenCalled();
      });

      it('quitarle del reparto se rechaza sin escribir nada', async () => {
        prisma.expense.findUnique.mockResolvedValue(conExMiembro());

        await expect(
          service.update('gasto-1', cambios({ participant_ids: [ANA, PAGADOR] }), PAGADOR),
        ).rejects.toThrow(new ConflictException(GASTO_CON_EX_MIEMBRO));
        expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });

      it('se vuelve a mirar dentro de la transacción: si se va a la vez, no se escribe nada', async () => {
        // Al leer aún vivía en la casa; cuando la transacción vuelve a mirar, ya no
        prisma.userApartment.count
          .mockImplementationOnce(({ where }: { where: { user_id: { in: string[] } } }) =>
            Promise.resolve(where.user_id.in.length),
          )
          .mockResolvedValueOnce(0);

        await expect(service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR)).rejects.toThrow(
          new ConflictException(GASTO_CON_EX_MIEMBRO),
        );
        expect(prisma.$transaction).toHaveBeenCalled();
        expect(prisma.expense.updateMany).not.toHaveBeenCalled();
      });

      it('cambiar solo el concepto sí se deja', async () => {
        prisma.expense.findUnique.mockResolvedValue(conExMiembro());

        await expect(
          service.update('gasto-1', cambios({ concept: 'Pizza del viernes' }), PAGADOR),
        ).resolves.toBeDefined();
        expect(prisma.$transaction).toHaveBeenCalled();
      });
    });

    it('un gasto manual no puede quedarse sin ningún deudor', async () => {
      await expect(
        service.update('gasto-1', cambios({ participant_ids: [PAGADOR] }), PAGADOR),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('devuelve el gasto actualizado con sus deudas', async () => {
      const actualizado = { id: 'gasto-1', version: 4, transactions: [] };
      prisma.expense.findUnique
        .mockResolvedValueOnce(gasto())
        .mockResolvedValueOnce(actualizado);

      await expect(
        service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR),
      ).resolves.toBe(actualizado);
    });

    describe('producto de un ticket', () => {
      beforeEach(() => {
        prisma.expense.findUnique.mockResolvedValue(gasto({ receipt_id: 'ticket-1' }));
      });

      it('recalcula el total del ticket sumando sus productos', async () => {
        prisma.expense.aggregate.mockResolvedValue({ _sum: { total_amount: '24.50' } });

        await service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR);

        expect(prisma.expense.aggregate).toHaveBeenCalledWith({
          _sum: { total_amount: true },
          where: { receipt_id: 'ticket-1' },
        });
        expect(prisma.receipt.update).toHaveBeenLastCalledWith({
          where: { id: 'ticket-1' },
          data: { total_amount: '24.50' },
        });
      });

      it('bloquea la fila del ticket antes de sumar, para que dos ediciones simultáneas se turnen', async () => {
        await service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR);

        // La primera escritura sobre el ticket sube su versión (y toma el bloqueo);
        // solo después se suman los productos
        expect(prisma.receipt.update).toHaveBeenNthCalledWith(1, {
          where: { id: 'ticket-1' },
          data: { version: { increment: 1 } },
        });
        antes(prisma.receipt.update, prisma.expense.aggregate);
      });

      it('rechaza una edición que haga pasar el ticket de 10.000,00 €', async () => {
        prisma.expense.aggregate.mockResolvedValue({ _sum: { total_amount: '10000.01' } });

        await expect(
          service.update('gasto-1', cambios({ amount: '9000.00' }), PAGADOR),
        ).rejects.toThrow(BadRequestException);
      });

      it('permite dejar un producto a cuenta del que paga, sin ninguna deuda', async () => {
        await service.update('gasto-1', cambios({ participant_ids: [] }), PAGADOR);

        expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({
          where: { id: { in: ['deuda-ana', 'deuda-bruno'] } },
        });
        expect(prisma.expense.updateMany).toHaveBeenCalledWith({
          where: expect.anything(),
          data: expect.objectContaining({ payer_participates: true }),
        });
      });

      it('un gasto manual no toca ningún ticket', async () => {
        prisma.expense.findUnique.mockResolvedValue(gasto());

        await service.update('gasto-1', cambios({ amount: '12.00' }), PAGADOR);

        expect(prisma.receipt.update).not.toHaveBeenCalled();
        expect(prisma.expense.aggregate).not.toHaveBeenCalled();
      });
    });
  });

  describe('remove', () => {
    it('devuelve 404 cuando el gasto no existe', async () => {
      prisma.expense.findUnique.mockResolvedValue(null);

      await expect(service.remove('x', 3, PAGADOR)).rejects.toThrow(NotFoundException);
    });

    it('solo deja borrar a quien pagó', async () => {
      await expect(service.remove('gasto-1', 3, ANA)).rejects.toThrow(ForbiddenException);
    });

    it('no deja borrar una liquidación', async () => {
      prisma.expense.findUnique.mockResolvedValue(gasto({ type: 'SETTLEMENT' }));

      await expect(service.remove('gasto-1', 3, PAGADOR)).rejects.toThrow(ConflictException);
      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });

    it('da 409 sin borrar nada si la versión ya no es la actual', async () => {
      await expect(service.remove('gasto-1', 2, PAGADOR)).rejects.toThrow(ConflictException);

      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });

    it('da 409 si otra edición se adelanta entre la lectura y el borrado', async () => {
      prisma.expense.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.remove('gasto-1', 3, PAGADOR)).rejects.toThrow(ConflictException);
    });

    // C1 (auditoría del 16-12): quien se fue salió con las cuentas a cero. Borrar el gasto le
    // dejaría cobrando de quien sigue en la casa, que ya no podría irse ni borrar su cuenta
    it('da 409 sin borrar nada si alguno de los que deben ya no vive en la casa', async () => {
      prisma.expense.findUnique.mockResolvedValue(
        gasto({
          transactions: [
            { id: 'deuda-ana', to_user_id: ANA, amount: '4.50' },
            { id: 'deuda-ajeno', to_user_id: AJENO, amount: '4.50' },
          ],
        }),
      );

      await expect(service.remove('gasto-1', 3, PAGADOR)).rejects.toThrow(
        new ConflictException(GASTO_CON_EX_MIEMBRO),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });

    it('si el deudor se va mientras se borra, la transacción lo ve y no borra nada', async () => {
      prisma.userApartment.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);

      await expect(service.remove('gasto-1', 3, PAGADOR)).rejects.toThrow(
        new ConflictException(GASTO_CON_EX_MIEMBRO),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });

    it('pregunta por los que deben en la casa del gasto, dentro de una transacción Serializable', async () => {
      await service.remove('gasto-1', 3, PAGADOR);

      expect(prisma.userApartment.count).toHaveBeenCalledWith({
        where: { apartment_id: PISO, user_id: { in: [ANA, BRUNO] } },
      });
      expect(prisma.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({ isolationLevel: 'Serializable' }),
      );
    });

    it('borra el gasto con la versión en el where; las deudas caen en cascada', async () => {
      await expect(service.remove('gasto-1', 3, PAGADOR)).resolves.toEqual({ id: 'gasto-1' });

      expect(prisma.expense.deleteMany).toHaveBeenCalledWith({
        where: { id: 'gasto-1', version: 3 },
      });
      expect(prisma.transaction.deleteMany).not.toHaveBeenCalled();
      expect(prisma.receipt.update).not.toHaveBeenCalled();
    });

    it('al borrar un producto recalcula el total del ticket', async () => {
      prisma.expense.findUnique.mockResolvedValue(gasto({ receipt_id: 'ticket-1' }));
      prisma.expense.count.mockResolvedValue(2);
      prisma.expense.aggregate.mockResolvedValue({ _sum: { total_amount: '15.00' } });

      await service.remove('gasto-1', 3, PAGADOR);

      expect(prisma.receipt.deleteMany).not.toHaveBeenCalled();
      expect(prisma.receipt.update).toHaveBeenLastCalledWith({
        where: { id: 'ticket-1' },
        data: { total_amount: '15.00' },
      });
    });

    it('al borrar el último producto el ticket también desaparece', async () => {
      prisma.expense.findUnique.mockResolvedValue(gasto({ receipt_id: 'ticket-1' }));
      prisma.expense.count.mockResolvedValue(0);

      await service.remove('gasto-1', 3, PAGADOR);

      expect(prisma.receipt.deleteMany).toHaveBeenCalledWith({ where: { id: 'ticket-1' } });
      expect(prisma.receipt.update).not.toHaveBeenCalled();
    });
  });

  describe('removeReceipt', () => {
    beforeEach(() => {
      // Dos productos: Ana debe en los dos y Bruno en uno
      prisma.receipt.findUnique.mockResolvedValue({
        apartment_id: PISO,
        payer_id: PAGADOR,
        version: 5,
        expenses: [
          {
            category: 'supplies',
            transactions: [
              { id: 'deuda-1-ana', to_user_id: ANA, amount: '2.00' },
              { id: 'deuda-1-bruno', to_user_id: BRUNO, amount: '2.00' },
            ],
          },
          { category: 'supplies', transactions: [{ id: 'deuda-2-ana', to_user_id: ANA, amount: '1.00' }] },
        ],
      });
    });

    it('da 409 sin borrar nada si alguno de los que deben ya no vive en la casa (C1)', async () => {
      prisma.receipt.findUnique.mockResolvedValue({
        apartment_id: PISO,
        payer_id: PAGADOR,
        version: 5,
        expenses: [
          { category: 'supplies', transactions: [{ id: 'deuda-1-ana', to_user_id: ANA, amount: '2.00' }] },
          { category: 'supplies', transactions: [{ id: 'deuda-2-ajeno', to_user_id: AJENO, amount: '1.00' }] },
        ],
      });

      await expect(service.removeReceipt('ticket-1', 5, PAGADOR)).rejects.toThrow(
        new ConflictException(GASTO_CON_EX_MIEMBRO),
      );
      expect(prisma.receipt.deleteMany).not.toHaveBeenCalled();
    });

    it('mira a cada persona una vez aunque deba en varios productos, y otra vez dentro de la transacción', async () => {
      await service.removeReceipt('ticket-1', 5, PAGADOR);

      expect(prisma.userApartment.count).toHaveBeenCalledTimes(2);
      expect(prisma.userApartment.count).toHaveBeenLastCalledWith({
        where: { apartment_id: PISO, user_id: { in: [ANA, BRUNO] } },
      });
    });

    it('devuelve 404 cuando el ticket no existe', async () => {
      prisma.receipt.findUnique.mockResolvedValue(null);

      await expect(service.removeReceipt('x', 5, PAGADOR)).rejects.toThrow(NotFoundException);
    });

    it('solo deja borrar a quien pagó', async () => {
      await expect(service.removeReceipt('ticket-1', 5, ANA)).rejects.toThrow(ForbiddenException);
    });

    it('da 409 sin borrar nada si el ticket ha cambiado desde que se cargó', async () => {
      await expect(service.removeReceipt('ticket-1', 4, PAGADOR)).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.receipt.deleteMany).not.toHaveBeenCalled();
    });

    it('da 409 si otra edición se adelanta entre la lectura y el borrado', async () => {
      prisma.receipt.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.removeReceipt('ticket-1', 5, PAGADOR)).rejects.toThrow(
        ConflictException,
      );
    });

    it('borra el ticket con la versión en el where; productos y deudas caen en cascada', async () => {
      await expect(service.removeReceipt('ticket-1', 5, PAGADOR)).resolves.toEqual({
        id: 'ticket-1',
      });

      expect(prisma.receipt.deleteMany).toHaveBeenCalledWith({
        where: { id: 'ticket-1', version: 5 },
      });
      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    const persona = (id: string) => ({ id, full_name: id.replace('user-', '') });

    // Lo que devuelve la consulta de un gasto, con sus deudas
    const fila = (id: string, cambios: object = {}) => ({
      id,
      version: 1,
      type: 'EXPENSE',
      concept: 'Pizza',
      category: 'supplies',
      total_amount: '9.00',
      date: new Date('2026-11-01'),
      payer_participates: true,
      payer_id: PAGADOR,
      payer: persona(PAGADOR),
      receipt: null,
      transactions: [
        { id: `deuda-${id}-ana`, amount: '3.00', toUser: persona(ANA) },
        { id: `deuda-${id}-bruno`, amount: '3.00', toUser: persona(BRUNO) },
      ],
      ...cambios,
    });
    const ticket = { id: 'ticket-1', version: 4, total_amount: '24.00', date: new Date('2026-11-01') };

    beforeEach(() => {
      prisma.expense.findMany.mockResolvedValue([]);
    });

    it('pide los gastos que pagó la persona o de los que debe algo, sin avisos de pago pendientes', async () => {
      await service.list(PISO, ANA);

      expect(prisma.expense.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            apartment_id: PISO,
            category: { not: 'pending' },
            OR: [{ payer_id: ANA }, { transactions: { some: { to_user_id: ANA } } }],
          },
          // El id desempata: con él el cursor de las páginas (M9) no se salta ni repite gastos
          orderBy: [{ date: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
        }),
      );
    });

    // Antes, sin piso salían los gastos de todas las casas de la persona, también los de una de la
    // que ya se fue. Ahora se usa la casa en la que vive
    it('sin piso pide solo los gastos de la casa en la que vive ahora', async () => {
      prisma.userApartment.findFirst.mockResolvedValue({ apartment_id: PISO });

      await service.list(undefined, ANA);

      expect(prisma.userApartment.findFirst).toHaveBeenCalledWith({
        where: { user_id: ANA },
        select: { apartment_id: true },
      });
      const { where } = prisma.expense.findMany.mock.calls[0][0];
      expect(where).toMatchObject({ apartment_id: PISO });
    });

    it('sin piso y sin casa no sale ningún gasto: el filtro no coincide con ninguna casa', async () => {
      prisma.userApartment.findFirst.mockResolvedValue(null);

      await service.list(undefined, ANA);

      const { where } = prisma.expense.findMany.mock.calls[0][0];
      expect(where).toMatchObject({ apartment_id: '00000000-0000-0000-0000-000000000000' });
    });

    it('un gasto manual sale como gasto con sus partes y su versión', async () => {
      prisma.expense.findMany.mockResolvedValue([fila('gasto-1', { version: 3 })]);

      const [gasto] = await service.list(PISO, PAGADOR);

      expect(gasto).toEqual(
        expect.objectContaining({
          kind: 'expense',
          id: 'gasto-1',
          version: 3,
          concept: 'Pizza',
          total_amount: '9.00',
          payer: persona(PAGADOR),
          paidByCurrentUser: true,
          canEdit: true,
          shares: [
            { transaction_id: 'deuda-gasto-1-ana', user: persona(ANA), amount: '3.00' },
            { transaction_id: 'deuda-gasto-1-bruno', user: persona(BRUNO), amount: '3.00' },
          ],
        }),
      );
    });

    it('un deudor ve el gasto pero no puede editarlo', async () => {
      prisma.expense.findMany.mockResolvedValue([fila('gasto-1')]);

      const [gasto] = await service.list(PISO, ANA);

      expect(gasto).toEqual(expect.objectContaining({ paidByCurrentUser: false, canEdit: false }));
    });

    it('una liquidación no se puede editar ni siquiera por quien la pagó', async () => {
      prisma.expense.findMany.mockResolvedValue([fila('pago-1', { type: 'SETTLEMENT' })]);

      const [pago] = await service.list(PISO, PAGADOR);

      expect(pago).toEqual(
        expect.objectContaining({ type: 'SETTLEMENT', paidByCurrentUser: true, canEdit: false }),
      );
    });

    it('agrupa los productos de un ticket bajo el ticket, en la posición del primero', async () => {
      prisma.expense.findMany.mockResolvedValue([
        fila('producto-1', { receipt: ticket }),
        fila('gasto-2', { date: new Date('2026-10-30') }),
        fila('producto-2', { receipt: ticket }),
      ]);

      const lista = await service.list(PISO, PAGADOR);

      expect(lista.map((entrada) => [entrada.kind, entrada.id])).toEqual([
        ['receipt', 'ticket-1'],
        ['expense', 'gasto-2'],
      ]);
      const [primero] = lista;
      expect(primero).toEqual(
        expect.objectContaining({
          version: 4,
          total_amount: '24.00',
          paidByCurrentUser: true,
          canEdit: true,
        }),
      );
      expect((primero as { items: { id: string }[] }).items.map((item) => item.id)).toEqual([
        'producto-1',
        'producto-2',
      ]);
    });

    it('un deudor ve el ticket solo con los productos que le tocan, pero con el total completo', async () => {
      // La consulta ya solo trae los productos en los que la persona debe algo
      prisma.expense.findMany.mockResolvedValue([fila('producto-2', { receipt: ticket })]);

      const [entrada] = await service.list(PISO, BRUNO);

      expect(entrada).toEqual(
        expect.objectContaining({ kind: 'receipt', total_amount: '24.00', canEdit: false }),
      );
      expect((entrada as { items: unknown[] }).items).toHaveLength(1);
    });

    it('sin gastos devuelve una lista vacía', async () => {
      await expect(service.list(PISO, ANA)).resolves.toEqual([]);
    });
  });

  // UT1017 · PA-1017.01: quien no es de la casa (o ya no lo es) no ve ni toca sus gastos
  describe('PA-1017.01 · alguien que no es de la casa', () => {
    it('no ve la lista de gastos de la casa', async () => {
      await expect(service.list(PISO, AJENO)).rejects.toThrow('No perteneces a este piso');
      expect(prisma.expense.findMany).not.toHaveBeenCalled();
    });

    it('no edita ni borra un gasto que pagó cuando vivía allí', async () => {
      prisma.expense.findUnique.mockResolvedValue(gasto({ payer_id: AJENO }));

      await expect(service.update('gasto-1', cambios(), AJENO)).rejects.toThrow(
        'No perteneces a este piso',
      );
      await expect(service.remove('gasto-1', 3, AJENO)).rejects.toThrow(ForbiddenException);
      expect(prisma.expense.updateMany).not.toHaveBeenCalled();
      expect(prisma.expense.deleteMany).not.toHaveBeenCalled();
    });
  });
});
