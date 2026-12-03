import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../app.setup';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { ExpensesService } from './expenses.service';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

describe('RF-01: pruebas de aceptación', () => {
  let app: INestApplication<App>;
  let expensesService: ExpensesService;

  const prisma = {
    expense: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    transaction: { createMany: jest.fn() },
    userApartment: { findUnique: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  const payer = '3f0c9a4e-8b1d-4c2a-9e7f-5a6b7c8d9e0f';
  const debtor = '8b7c6d5e-4f3a-4210-9b8c-7d6e5f4a3210';
  const debtor2 = '9c6c7f97-5938-4d4f-8920-9921a9f873fc';
  const apartment = '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d';

  const validBody = {
    apartment_id: apartment,
    from_user_id: payer,
    to_user_id: debtor,
    amount: '18.40',
    concept: 'Compra del súper',
    category: 'supplies',
  };

  const gastoGuardado = () => prisma.expense.create.mock.calls[0][0].data;
  const deudasGuardadas = () =>
    prisma.transaction.createMany.mock.calls.flatMap(([{ data }]) => data);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        TransactionsService,
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsersService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    expensesService = module.get(ExpensesService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userApartment.findUnique.mockResolvedValue({ user_id: payer });
    prisma.userApartment.findMany.mockImplementation(
      ({ where }: { where: { user_id: { in: string[] } } }) =>
        Promise.resolve(where.user_id.in.map((user_id) => ({ user_id }))),
    );
    prisma.expense.create.mockResolvedValue({});
    prisma.expense.findMany.mockResolvedValue([]);
    prisma.transaction.createMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
  });

  it('PA-01: crea el gasto vinculado y lo muestra en el historial', async () => {
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send(validBody)
      .expect(201);

    expect(gastoGuardado()).toEqual(
      expect.objectContaining({
        apartment_id: apartment,
        payer_id: payer,
        total_amount: '18.40',
        concept: 'Compra del súper',
        category: 'supplies',
      }),
    );
    expect(deudasGuardadas()).toEqual([
      expect.objectContaining({
        expense_id: gastoGuardado().id,
        apartment_id: apartment,
        from_user_id: payer,
        to_user_id: debtor,
        amount: '18.40',
        concept: 'Compra del súper',
        category: 'supplies',
      }),
    ]);
    expect(response.body.concept).toBe('Compra del súper');

    prisma.expense.findMany.mockResolvedValue([
      {
        ...gastoGuardado(),
        version: 1,
        type: 'EXPENSE',
        date: new Date('2026-11-01'),
        payer: { id: payer, full_name: 'Pagador' },
        receipt: null,
        transactions: deudasGuardadas().map((deuda) => ({
          id: deuda.id,
          amount: deuda.amount,
          toUser: { id: deuda.to_user_id, full_name: 'Deudor' },
        })),
      },
    ]);

    const [gastoEnHistorial] = await expensesService.list(apartment, payer);
    expect(gastoEnHistorial).toEqual(
      expect.objectContaining({
        kind: 'expense',
        id: gastoGuardado().id,
        concept: 'Compra del súper',
        payer: { id: payer, full_name: 'Pagador' },
        shares: [
          {
            transaction_id: deudasGuardadas()[0].id,
            user: { id: debtor, full_name: 'Deudor' },
            amount: '18.40',
          },
        ],
      }),
    );
  });

  it('PA-02: rechaza concepto vacío e importes cero o negativos', async () => {
    const invalidCases = [
      [{ concept: '   ' }, 'concept'],
      [{ amount: '0' }, 'amount'],
      [{ amount: '-5' }, 'amount'],
    ] as const;

    for (const [change, field] of invalidCases) {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .send({ ...validBody, ...change })
        .expect(400);

      expect(response.body.message.join(' ')).toContain(field);
    }

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  it('PA-03: acepta 10000,00 € y rechaza 10000,01 €', async () => {
    await request(app.getHttpServer())
      .post('/transactions')
      .send({ ...validBody, amount: '10000.00' })
      .expect(201);

    expect(gastoGuardado().total_amount).toBe('10000.00');
    expect(deudasGuardadas()[0].amount).toBe('10000.00');

    jest.clearAllMocks();
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send({ ...validBody, amount: '10000.01' })
      .expect(400);

    expect(response.body.message.join(' ')).toContain('amount');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  it('PA-04: rechaza un gasto sin pagador', async () => {
    const { from_user_id: _payer, ...bodyWithoutPayer } = validBody;
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send(bodyWithoutPayer)
      .expect(400);

    expect(response.body.message).toContain('from_user_id must be a UUID');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });

  it('PA-05: reparte el importe exacto entre tres personas', async () => {
    const { to_user_id: _debtor, ...bodyWithoutSingleDebtor } = validBody;
    await request(app.getHttpServer())
      .post('/transactions')
      .send({
        ...bodyWithoutSingleDebtor,
        amount: '10.00',
        to_user_ids: [payer, debtor, debtor2],
      })
      .expect(201);

    expect(gastoGuardado().total_amount).toBe('10.00');
    expect(deudasGuardadas()).toEqual([
      expect.objectContaining({ to_user_id: debtor, amount: '3.33' }),
      expect.objectContaining({ to_user_id: debtor2, amount: '3.33' }),
    ]);
  });
});
