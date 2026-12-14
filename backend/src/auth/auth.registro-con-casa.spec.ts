import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { crearPrismaEnMemoria } from '../../test/prisma-en-memoria';
import { configureApp } from '../app.setup';
import { INVALID_INVITE_CODE } from '../apartments/invite-code';
import { MailService } from '../mail/mail.service';
import { NotificationsListener } from '../notifications/notifications.listener';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordThrottlerGuard } from './password/password-throttler.guard';

// Registrarse con una casa: «Únete a una JOM» con el código de invitación o «Crea tu JOM».
// La casa no se toca al registrarse, solo al confirmar el correo (pulsar el botón del enlace).
// Auditoría del 11-12: quien entraba así en una casa no generaba el aviso «Nuevo miembro», que
// sí llega cuando alguien se une desde la app con el código. Por HTTP, con AuthService,
// NotificationsService y su listener de verdad y el Prisma en memoria.

const db = crearPrismaEnMemoria();

const PISO = 'a0a0a0a0-0000-4000-8000-000000000001';
const CODIGO = randomUUID();
const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';

const NUEVA = { full_name: 'Gema Ruiz', email: 'gema@ejemplo.com', password: 'Clave1234' };

const nuevoUsuario = (id: string, full_name: string) => ({
  id,
  email: `${full_name.toLowerCase()}@ejemplo.com`,
  full_name,
  is_landlord: false,
  password_hash: null,
  google_subject: null,
  email_verified_at: new Date(),
});

function sembrar() {
  db.cargar({
    User: [nuevoUsuario(ANA, 'Ana'), nuevoUsuario(BETO, 'Beto')],
    Apartment: [{ id: PISO, address: 'Calle Mayor, 1', name: 'Calle Mayor', invite_code: CODIGO, landlord_id: ANA }],
    UserApartment: [
      { user_id: ANA, apartment_id: PISO },
      { user_id: BETO, apartment_id: PISO },
    ],
  });
}

// El enlace del último correo de verificación
const enlaces: string[] = [];
const mail = {
  sendEmailVerification: jest.fn(async (_to: string, enlace: string) => {
    enlaces.push(enlace);
    return true;
  }),
};

const CONFIG: Record<string, string> = {
  JWT_SECRET: 'clave-jwt-de-pruebas',
  FRONTEND_URL: 'http://localhost:8081',
};
const config = {
  get: jest.fn((clave: string) => CONFIG[clave]),
  getOrThrow: jest.fn((clave: string) => {
    if (!(clave in CONFIG)) throw new Error(`Falta ${clave}`);
    return CONFIG[clave];
  }),
};

describe('Registro con casa · entrar o crear la casa al confirmar el correo', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot(),
        // El registro tiene límite de intentos; aquí no se prueba
        ThrottlerModule.forRoot({ throttlers: [{ name: 'account', ttl: 900000, limit: 5 }], skipIf: () => true }),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        PasswordThrottlerGuard,
        NotificationsService,
        NotificationsListener,
        { provide: PrismaService, useValue: db.prisma },
        { provide: ConfigService, useValue: config },
        { provide: MailService, useValue: mail },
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
    enlaces.length = 0;
    sembrar();
  });

  const servidor = () => request(app.getHttpServer());
  const registrar = (casa: object) => servidor().post('/auth/register').send({ ...NUEVA, ...casa });
  // Lo que hace la persona: abrir el enlace y pulsar «Confirmar mi correo» (un POST con el token)
  const confirmar = () => {
    const token = new URL(enlaces.at(-1)!).searchParams.get('token');
    return servidor().post('/auth/verify-email').type('form').send({ token });
  };

  const gema = () => db.filasDe('User').find((u) => u.email === NUEVA.email)!;
  const casaDeGema = () => db.filasDe('UserApartment').find((m) => m.user_id === gema().id)?.apartment_id;
  const avisosDeMiembroNuevo = (usuario: string) =>
    db.filasDe('Notification').filter((n) => n.user_id === usuario && n.type === 'member_joined');

  describe('«Únete a una JOM» con el código de invitación', () => {
    it('registrarse todavía no mete a nadie en la casa ni avisa', async () => {
      expect((await registrar({ household_mode: 'join', invite_code: CODIGO })).status).toBe(201);

      expect(casaDeGema()).toBeUndefined();
      expect(avisosDeMiembroNuevo(ANA)).toHaveLength(0);
    });

    it('al confirmar el correo entra en la casa', async () => {
      await registrar({ household_mode: 'join', invite_code: CODIGO }).expect(201);

      expect((await confirmar()).status).toBe(200);

      expect(casaDeGema()).toBe(PISO);
    });

    it('y el resto de la casa recibe «Gema Ruiz se ha unido a la casa»', async () => {
      await registrar({ household_mode: 'join', invite_code: CODIGO }).expect(201);

      await confirmar().expect(200);

      for (const companero of [ANA, BETO]) {
        expect(avisosDeMiembroNuevo(companero)).toEqual([
          expect.objectContaining({
            apartment_id: PISO,
            title: 'Nuevo miembro',
            body: 'Gema Ruiz se ha unido a la casa.',
            is_read: false,
          }),
        ]);
      }
      // Ella no recibe su propio aviso
      expect(avisosDeMiembroNuevo(gema().id as string)).toHaveLength(0);
    });

    it('pulsar el botón dos veces no repite el aviso', async () => {
      await registrar({ household_mode: 'join', invite_code: CODIGO }).expect(201);

      await confirmar().expect(200);
      await confirmar().expect(200);

      expect(avisosDeMiembroNuevo(ANA)).toHaveLength(1);
    });

    it('con un código que no es de ninguna casa no se registra: 404, sin cuenta, sin correo y sin avisos', async () => {
      const respuesta = await registrar({ household_mode: 'join', invite_code: randomUUID() });

      expect(respuesta.status).toBe(404);
      expect(respuesta.body.message).toBe(INVALID_INVITE_CODE);
      expect(db.filasDe('User').some((u) => u.email === NUEVA.email)).toBe(false);
      expect(mail.sendEmailVerification).not.toHaveBeenCalled();
      expect(db.filasDe('Notification')).toHaveLength(0);
    });
  });

  describe('«Crea tu JOM»', () => {
    it('al confirmar el correo se crea su casa, la administra ella y nadie más recibe avisos', async () => {
      await registrar({
        household_mode: 'create',
        household_name: 'Piso de Gema',
        household_address: 'Calle Sol, 3',
      }).expect(201);

      await confirmar().expect(200);

      const casa = db.filasDe('Apartment').find((a) => a.name === 'Piso de Gema');
      expect(casa).toMatchObject({ address: 'Calle Sol, 3', landlord_id: gema().id });
      expect(casaDeGema()).toBe(casa!.id);
      expect(avisosDeMiembroNuevo(ANA)).toHaveLength(0);
    });
  });
});
