import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../app.setup';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

describe('RF-01 · rutas adicionales de creación de gastos', () => {
  let app: INestApplication<App>;

  const prisma = {
    expense: { create: jest.fn() },
    transaction: { createMany: jest.fn() },
    userApartment: { findUnique: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  const payer = '3f0c9a4e-8b1d-4c2a-9e7f-5a6b7c8d9e0f';
  const debtor = '8b7c6d5e-4f3a-4210-9b8c-7d6e5f4a3210';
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
  const deudaGuardada = () =>
    prisma.transaction.createMany.mock.calls[0][0].data[0];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsersService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    configureApp(app);
    await app.init();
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
    prisma.transaction.createMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
  });

  it('rechaza la creación si no se especifica ningún deudor', async () => {
    const { to_user_id: _debtor, ...withoutDebtor } = validBody;
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send(withoutDebtor)
      .expect(400);

    expect(response.body.message).toBe('At least one debtor must be specified');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza participantes que no pertenecen al apartamento', async () => {
    prisma.userApartment.findMany.mockResolvedValue([{ user_id: payer }]);

    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send(validBody)
      .expect(400);

    expect(response.body.message).toBe(
      'All participants must belong to the apartment',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('no crea un gasto cuando el pagador es el único participante', async () => {
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .send({ ...validBody, to_user_id: payer })
      .expect(201);

    expect(response.body).toEqual([]);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('guarda la fecha proporcionada en el gasto y su deuda', async () => {
    const date = '2026-10-25';

    await request(app.getHttpServer())
      .post('/transactions')
      .send({ ...validBody, date })
      .expect(201);

    expect(gastoGuardado().date).toEqual(new Date(date));
    expect(deudaGuardada().date).toEqual(new Date(date));
  });
});
