import { randomUUID } from 'node:crypto';
import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { crearPrismaEnMemoria, type Fila } from '../../test/prisma-en-memoria';
import { configureApp } from '../app.setup';
import { AuthMiddleware } from '../auth/auth.middleware';
import { AuthService } from '../auth/auth.service';
import { GoogleCalendarService } from '../availability/google-calendar.service';
import { fechaEnCasa } from '../common/app-time-zone';
import { PrismaService } from '../prisma/prisma.service';
import { esDiaDeTurnoValido } from './dto/due-date-range.validator';
import { ENTREGA_ADELANTADA } from './late-points';
import { TaskSwapsService } from './task-swaps.service';
import { TaskVerificationsController } from './task-verifications.controller';
import { TaskVerificationsService } from './task-verifications.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

// Auditorías del 11 y 12 de diciembre · el trabajo entregado no se pierde y los turnos tienen
// un día con sentido:
// - un turno esperando verificación no se puede quitar (antes cualquier miembro, también el
//   verificador, lo borraba sin motivo ni aviso y quien lo hizo perdía los puntos);
// - una tarea con un turno esperando verificación no se puede borrar;
// - un turno de un día que aún no ha llegado no se puede entregar;
// - el día de un turno tiene que existir y estar a menos de un año de hoy.
// Por HTTP, con los servicios y el AuthMiddleware de verdad y el Prisma en memoria.

const db = crearPrismaEnMemoria();

const PISO = 'a0a0a0a0-0000-4000-8000-000000000001';
const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
const TAREA = 'e0e0e0e0-0000-4000-8000-00000000000a';
const TURNO = 'f0f0f0f0-0000-4000-8000-00000000000a';

const DIA = 24 * 3_600_000;
const HOY = new Date(`${fechaEnCasa()}T00:00:00.000Z`);
const MANANA = new Date(HOY.getTime() + DIA);
const diaComoTexto = (fecha: Date) => fecha.toISOString().slice(0, 10);

const TOKENS: Record<string, string> = { [ANA]: 'token-de-ana', [BETO]: 'token-de-beto' };
const USUARIO_DEL_TOKEN = Object.fromEntries(Object.entries(TOKENS).map(([id, token]) => [token, id]));

const nuevoUsuario = (id: string, full_name: string) => ({
  id,
  email: `${full_name.toLowerCase()}@ejemplo.com`,
  full_name,
  is_landlord: false,
  password_hash: null,
  google_subject: null,
});

// Beto tiene un turno de hoy de «Fregar los platos»; `turno` cambia su estado o su día
function sembrar(turno: Fila = {}) {
  db.cargar({
    User: [nuevoUsuario(ANA, 'Ana'), nuevoUsuario(BETO, 'Beto')],
    Apartment: [
      { id: PISO, address: 'Calle Mayor, 1', name: 'Calle Mayor', invite_code: randomUUID(), landlord_id: ANA },
    ],
    UserApartment: [
      { user_id: ANA, apartment_id: PISO },
      { user_id: BETO, apartment_id: PISO },
    ],
    Task: [
      {
        id: TAREA,
        apartment_id: PISO,
        title: 'Fregar los platos',
        description: null,
        duration_minutes: 30,
        points: 20,
        status: 'assigned',
        category: 'cleaning',
        priority: 'medium',
        frequency: 'none',
      },
    ],
    TaskAssignment: [
      {
        id: TURNO,
        task_id: TAREA,
        user_id: BETO,
        status: 'pending',
        due_date: HOY,
        start_minute: 540,
        due_time: '09:00',
        verifier_id: null,
        verification_deadline: null,
        rejection_reason: null,
        ...turno,
      },
    ],
  });
}

// Beto ya lo ha entregado y Ana tiene que verificarlo
const entregado: Fila = {
  status: 'waiting_verification',
  verifier_id: ANA,
  verification_deadline: new Date(Date.now() + DIA),
  submitted_at: new Date(),
};

const turnoGuardado = () => db.filasDe('TaskAssignment').find((a) => a.id === TURNO);
const tareaGuardada = () => db.filasDe('Task').find((t) => t.id === TAREA);

const auth = {
  userIdForToken: jest.fn((token: string) => Promise.resolve(USUARIO_DEL_TOKEN[token] ?? null)),
};
const google = { sync: jest.fn(() => Promise.resolve()) };

@Module({
  controllers: [TaskVerificationsController, TasksController],
  providers: [
    TasksService,
    TaskSwapsService,
    TaskVerificationsService,
    AuthMiddleware,
    { provide: PrismaService, useValue: db.prisma },
    { provide: AuthService, useValue: auth },
    { provide: GoogleCalendarService, useValue: google },
  ],
})
class ModuloDePrueba implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}

describe('Turnos · el trabajo entregado no se pierde y el día del turno tiene sentido', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [ModuloDePrueba] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  const como = (usuario: string) => {
    const autorizacion = `Bearer ${TOKENS[usuario]}`;
    const servidor = () => request(app.getHttpServer());
    return {
      post: (url: string, body: object = {}) => servidor().post(url).set('Authorization', autorizacion).send(body),
      delete: (url: string) => servidor().delete(url).set('Authorization', autorizacion),
    };
  };

  describe('quitar un turno (DELETE /tasks/assignments/:id)', () => {
    it('un turno esperando verificación no lo puede quitar el verificador: 409 y el turno sigue', async () => {
      sembrar(entregado);

      const respuesta = await como(ANA).delete(`/tasks/assignments/${TURNO}`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(
        'Este turno está esperando verificación: verifícalo o recházalo antes de quitarlo',
      );
      expect(turnoGuardado()).toMatchObject({ status: 'waiting_verification', verifier_id: ANA });
    });

    it('tampoco quien lo entregó: el turno sigue esperando verificación', async () => {
      sembrar(entregado);

      const respuesta = await como(BETO).delete(`/tasks/assignments/${TURNO}`);

      expect(respuesta.status).toBe(409);
      expect(turnoGuardado()?.status).toBe('waiting_verification');
    });

    // Auditoría (Fase 2, S3): quitar un turno hecho borraba también lo que lo justifica
    it('un turno ya hecho no se puede quitar: 409 y sigue completado', async () => {
      sembrar({ status: 'completed', completed_at: new Date() });

      const respuesta = await como(ANA).delete(`/tasks/assignments/${TURNO}`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe('No se puede quitar un turno que ya está hecho');
      expect(turnoGuardado()?.status).toBe('completed');
    });

    it('un turno pendiente sí se puede quitar', async () => {
      sembrar();

      const respuesta = await como(ANA).delete(`/tasks/assignments/${TURNO}`);

      expect(respuesta.status).toBe(200);
      expect(turnoGuardado()).toBeUndefined();
    });
  });

  describe('borrar la tarea (DELETE /tasks/:id)', () => {
    it('con un turno esperando verificación: 409, y la tarea y el turno siguen', async () => {
      sembrar(entregado);

      const respuesta = await como(ANA).delete(`/tasks/${TAREA}`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(
        'Esta tarea tiene un turno esperando verificación: verifícalo o recházalo antes de borrarla',
      );
      expect(tareaGuardada()).toBeDefined();
      expect(turnoGuardado()?.status).toBe('waiting_verification');
    });

    it('sin turnos entregados se borra', async () => {
      sembrar();

      const respuesta = await como(ANA).delete(`/tasks/${TAREA}`);

      expect(respuesta.status).toBe(200);
      expect(tareaGuardada()).toBeUndefined();
    });
  });

  describe('entregar antes de tiempo (POST /tasks/assignments/:id/submit)', () => {
    it('un turno de mañana no se puede entregar hoy: 409 y sigue pendiente', async () => {
      sembrar({ due_date: MANANA });

      const respuesta = await como(BETO).post(`/tasks/assignments/${TURNO}/submit`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(ENTREGA_ADELANTADA);
      expect(turnoGuardado()).toMatchObject({ status: 'pending', verifier_id: null });
    });

    it('el turno de hoy sí: pasa a esperar verificación', async () => {
      sembrar();

      const respuesta = await como(BETO).post(`/tasks/assignments/${TURNO}/submit`);

      expect(respuesta.status).toBe(201);
      expect(turnoGuardado()?.status).toBe('waiting_verification');
    });
  });

  describe('el día de un turno (POST /tasks/:id/assignments)', () => {
    const asignar = (due_date: string) =>
      como(ANA).post(`/tasks/${TAREA}/assignments`, {
        user_id: ANA,
        due_date,
        due_time: '20:00',
        ignore_calendar: true,
      });

    it.each([
      ['un día que no existe', '2027-02-30'],
      ['a más de un año de hoy', diaComoTexto(new Date(HOY.getTime() + 400 * DIA))],
      ['hace más de un año', diaComoTexto(new Date(HOY.getTime() - 400 * DIA))],
    ])('%s: 400 y no se crea', async (_caso, dia) => {
      sembrar();

      const respuesta = await asignar(dia);

      expect(respuesta.status).toBe(400);
      expect(respuesta.body.message).toEqual(
        expect.arrayContaining(['El día del turno tiene que existir y estar a menos de un año de hoy']),
      );
      expect(db.filasDe('TaskAssignment')).toHaveLength(1);
    });

    it('mañana sí se puede asignar', async () => {
      sembrar();

      const respuesta = await asignar(diaComoTexto(MANANA));

      expect(respuesta.status).toBe(201);
      expect(db.filasDe('TaskAssignment')).toHaveLength(2);
    });

    it('el límite es un año exacto hacia delante y hacia atrás', () => {
      const hoy = fechaEnCasa();
      const [año, resto] = [Number(hoy.slice(0, 4)), hoy.slice(4)];

      expect(esDiaDeTurnoValido(`${año + 1}${resto}`)).toBe(true);
      expect(esDiaDeTurnoValido(`${año - 1}${resto}`)).toBe(true);
      expect(esDiaDeTurnoValido('no es una fecha')).toBe(false);
      expect(esDiaDeTurnoValido(20261214)).toBe(false);
    });
  });
});
