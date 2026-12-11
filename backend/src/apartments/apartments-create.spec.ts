import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../app.setup';
import { PrismaService } from '../prisma/prisma.service';
import { ApartmentsController } from './apartments.controller';
import { ApartmentsService } from './apartments.service';

describe('Creación de apartamentos', () => {
  let app: INestApplication<App>;

  const prisma = {
    apartment: {
      create: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      // Al crear la casa se borra el aviso «Te han sacado de…» de una anterior (M10)
      updateMany: jest.fn(),
    },
    userApartment: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const landlordId = '8b7c6d5e-4f3a-4210-9b8c-7d6e5f4a3210';
  // El usuario que devuelve @CurrentUser() mientras no hay login (NODE_ENV=test)
  const usuarioActual = '22222222-2222-2222-2222-222222222222';
  const apartment = {
    id: '6c5d4e3f-2a19-4876-9b0c-1d2e3f4a5b6c',
    name: 'PisoCentro',
    address: 'Calle Mayor 3',
    landlord_id: usuarioActual,
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ApartmentsController],
      providers: [
        ApartmentsService,
        { provide: PrismaService, useValue: prisma },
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
    // Todavía no vive en ningún piso (UT1017: cada persona vive en uno solo)
    prisma.userApartment.findFirst.mockResolvedValue(null);
  });

  it('rechaza un nombre vacío con 400 sin escribir en la base de datos', async () => {
    const response = await request(app.getHttpServer())
      .post('/apartments')
      .send({ name: '', address: 'Calle Mayor 3', landlord_id: landlordId })
      .expect(400);

    expect(response.body.message).toContain('Nombre obligatorio');
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza un nombre inválido con 400 sin escribir en la base de datos', async () => {
    const response = await request(app.getHttpServer())
      .post('/apartments')
      .send({
        name: 'Piso_Crazy_🔥_2026!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
        address: 'Calle Mayor 3',
        landlord_id: landlordId,
      })
      .expect(400);

    expect(response.body.message).toContain(
      "El nombre debe tener entre 3 y 50 caracteres, empezar por una letra o un número y usar solo letras, números, espacios y . , ' / ( ) & º -",
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // El organizador sale de la sesión: un landlord_id en el cuerpo no puede nombrar a otro
  it('crea el apartamento y vincula como organizador al usuario de la sesión, no al del cuerpo', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: landlordId,
      is_landlord: true,
    });
    prisma.apartment.create.mockResolvedValue(apartment);
    prisma.$transaction.mockImplementation((callback) =>
      callback({
        apartment: { create: prisma.apartment.create },
        userApartment: { create: prisma.userApartment.create },
        user: { updateMany: prisma.user.updateMany },
      }),
    );

    const response = await request(app.getHttpServer())
      .post('/apartments')
      .send({
        name: apartment.name,
        address: apartment.address,
        landlord_id: landlordId,
      })
      .expect(201);

    expect(prisma.apartment.create).toHaveBeenCalledWith({
      data: {
        name: apartment.name,
        address: apartment.address,
        landlord_id: usuarioActual,
      },
    });
    expect(prisma.userApartment.create).toHaveBeenCalledWith({
      data: { user_id: usuarioActual, apartment_id: apartment.id },
    });
    expect(response.body).toEqual(apartment);
  });

  // UT1017: cada persona vive en un solo piso
  it('no deja crear un piso a quien ya vive en otro: 409 sin escribir en la base de datos', async () => {
    prisma.userApartment.findFirst.mockResolvedValue({ apartment_id: apartment.id });

    const response = await request(app.getHttpServer())
      .post('/apartments')
      .send({ name: 'PisoNuevo', address: 'Calle Luna 1' })
      .expect(409);

    expect(response.body.message).toBe('Sal de tu piso antes de crear otro');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
