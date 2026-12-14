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
import { aLaVez } from '../../test/a-la-vez';
import { crearPrismaEnMemoria, type Fila } from '../../test/prisma-en-memoria';
import { configureApp } from '../app.setup';
import { AuthMiddleware } from '../auth/auth.middleware';
import { AuthService } from '../auth/auth.service';
import { GoogleCalendarService } from '../availability/google-calendar.service';
import { fechaEnCasa } from '../common/app-time-zone';
import { PrismaService } from '../prisma/prisma.service';
import { nextWeekDays } from './planner/occurrences';
import { TaskPlannerController } from './planner/task-planner.controller';
import { TaskPlannerService } from './planner/task-planner.service';
import { TaskSwapsService } from './task-swaps.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

// Una persona no puede tener dos turnos que se pisen el mismo día.
// - Cambiar la duración de una tarea (auditoría, Fase 2, B15): cada turno que aún no se ha hecho
//   tiene que seguir cabiendo, sin pasar de medianoche ni pisar otro turno de la misma persona.
// - Auditoría del 11-12 · [BAJA] carreras: la comprobación de solape iba fuera de la escritura, y
//   dos peticiones a la vez se colaban por las cuatro vías (asignar a mano, aceptar un
//   intercambio, aplicar el reparto y alargar la tarea). Arreglado: cada vía vuelve a comprobar
//   el solape dentro de su transacción Serializable (ver enSerializable). Cada prueba lleva al
//   lado su control en secuencia. La carrera se reproduce siempre igual: la segunda petición se
//   hace entera justo cuando la primera ya ha pasado sus comprobaciones y va a escribir.
// Por HTTP, con los servicios de verdad y el Prisma en memoria.

const db = crearPrismaEnMemoria();
// El Prisma en memoria no tiene groupBy, que el reparto usa para sumar los puntos de cada
// persona. Aquí nadie tiene puntos: la suma es una lista vacía
(db.prisma.taskPoints as unknown as Record<string, unknown>).groupBy = jest.fn(async () => []);

const PISO = 'a0a0a0a0-0000-4000-8000-000000000001';
const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
const FREGAR = 'e0e0e0e0-0000-4000-8000-000000000001';
const BASURA = 'e0e0e0e0-0000-4000-8000-000000000002';
const PLANCHAR = 'e0e0e0e0-0000-4000-8000-000000000003';
const TURNO_FREGAR = 'f0f0f0f0-0000-4000-8000-000000000001';
const TURNO_BASURA = 'f0f0f0f0-0000-4000-8000-000000000002';
const TURNO_PLANCHAR = 'f0f0f0f0-0000-4000-8000-000000000003';
const INTERCAMBIO = 'c0c0c0c0-0000-4000-8000-000000000001';

// El lunes de la semana que viene: sirve para asignar a mano y para el reparto
const LUNES = nextWeekDays(fechaEnCasa())[0];
const AYER = new Date(Date.parse(`${fechaEnCasa()}T00:00:00.000Z`) - 24 * 3_600_000)
  .toISOString()
  .slice(0, 10);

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

const tarea = (id: string, title: string, duration_minutes: number) => ({
  id,
  apartment_id: PISO,
  title,
  description: null,
  duration_minutes,
  points: 10,
  status: 'assigned',
  category: 'cleaning',
  priority: 'medium',
  frequency: 'weekly',
});

const turno = (id: string, task_id: string, user_id: string, due_date: string, due_time: string, extra: Fila = {}) => ({
  id,
  task_id,
  user_id,
  status: 'pending',
  due_date: new Date(`${due_date}T00:00:00.000Z`),
  due_time,
  start_minute: null,
  verifier_id: null,
  verification_deadline: null,
  rejection_reason: null,
  ...extra,
});

// Fregar dura 60 minutos, Sacar la basura 60 y Planchar 60; `turnos`, lo que ya está asignado
function sembrar(turnos: Fila[] = [], extra: { TaskSwapRequest?: Fila[] } = {}) {
  db.cargar({
    User: [nuevoUsuario(ANA, 'Ana'), nuevoUsuario(BETO, 'Beto')],
    Apartment: [
      { id: PISO, address: 'Calle Mayor, 1', name: 'Calle Mayor', invite_code: randomUUID(), landlord_id: ANA },
    ],
    UserApartment: [
      { user_id: ANA, apartment_id: PISO },
      { user_id: BETO, apartment_id: PISO },
    ],
    Task: [tarea(FREGAR, 'Fregar', 60), tarea(BASURA, 'Sacar la basura', 60), tarea(PLANCHAR, 'Planchar', 60)],
    TaskAssignment: turnos,
    TaskSwapRequest: extra.TaskSwapRequest ?? [],
    TaskPreference: [],
    TaskPoints: [],
  });
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

// Parejas de turnos de esa persona ese día que se pisan, con lo que dura cada tarea ahora
function solapesDe(usuario: string, dia: string) {
  const duracion = new Map(db.filasDe('Task').map((t) => [t.id, t.duration_minutes as number]));
  const suyos = db
    .filasDe('TaskAssignment')
    .filter((a) => a.user_id === usuario && (a.due_date as Date).toISOString().slice(0, 10) === dia)
    .map((a) => {
      const inicio = minutos(a.due_time as string);
      return { id: a.id, inicio, fin: inicio + duracion.get(a.task_id)! };
    });
  return suyos.flatMap((a, i) =>
    suyos.slice(i + 1).filter((b) => a.inicio < b.fin && b.inicio < a.fin).map((b) => [a.id, b.id]),
  );
}

const auth = {
  userIdForToken: jest.fn((token: string) => Promise.resolve(USUARIO_DEL_TOKEN[token] ?? null)),
};
const google = { sync: jest.fn(() => Promise.resolve()) };

@Module({
  controllers: [TaskPlannerController, TasksController],
  providers: [
    TasksService,
    TaskSwapsService,
    TaskPlannerService,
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

describe('Turnos que se solapan', () => {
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
      patch: (url: string, body: object) => servidor().patch(url).set('Authorization', autorizacion).send(body),
    };
  };

  const asignarABeto = (tareaId: string, hora: string, dia = LUNES) =>
    como(ANA).post(`/tasks/${tareaId}/assignments`, {
      user_id: BETO,
      due_date: dia,
      due_time: hora,
      ignore_calendar: true,
    });
  const cambiarDuracion = (tareaId: string, duration_minutes: number) =>
    como(ANA).patch(`/tasks/${tareaId}`, { duration_minutes });
  const duracionDe = (tareaId: string) => db.filasDe('Task').find((t) => t.id === tareaId)!.duration_minutes;

  describe('cambiar la duración de una tarea', () => {
    it('alargarla sin pisar nada se guarda: un turno puede empezar justo cuando acaba otro', async () => {
      sembrar([turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00'), turno(TURNO_BASURA, BASURA, BETO, LUNES, '11:30')]);

      await cambiarDuracion(FREGAR, 90).expect(200);

      expect(duracionDe(FREGAR)).toBe(90);
    });

    it('si pisa otro turno de la misma persona: 409 y la duración no cambia', async () => {
      sembrar([turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00'), turno(TURNO_BASURA, BASURA, BETO, LUNES, '11:00')]);

      const respuesta = await cambiarDuracion(FREGAR, 90);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe('Beto ya tiene otra tarea asignada que se solapa con ese horario');
      expect(duracionDe(FREGAR)).toBe(60);
      expect(solapesDe(BETO, LUNES)).toEqual([]);
    });

    it('si un turno pasaría de medianoche: 400 con el día, y la duración no cambia', async () => {
      sembrar([turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '23:00')]);

      const respuesta = await cambiarDuracion(FREGAR, 90);

      expect(respuesta.status).toBe(400);
      expect(respuesta.body.message).toBe(
        `Con esa duración, el turno del ${LUNES} terminaría después de medianoche`,
      );
      expect(duracionDe(FREGAR)).toBe(60);
    });

    it('los turnos de otra persona a esa hora no cuentan', async () => {
      sembrar([
        turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00'),
        turno(TURNO_BASURA, BASURA, ANA, LUNES, '10:30'),
      ]);

      await cambiarDuracion(FREGAR, 90).expect(200);
    });

    it('los turnos ya hechos o de días pasados no cuentan', async () => {
      sembrar([
        turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00', { status: 'completed' }),
        turno(TURNO_BASURA, BASURA, BETO, LUNES, '10:30'),
        turno(TURNO_PLANCHAR, FREGAR, BETO, AYER, '23:30'),
      ]);

      await cambiarDuracion(FREGAR, 90).expect(200);
    });
  });

  describe('dos peticiones a la vez (auditoría del 11-12)', () => {
    describe('asignar a mano', () => {
      it('control: en secuencia, el segundo turno que se pisa da 409', async () => {
        sembrar();

        await asignarABeto(FREGAR, '10:00').expect(201);
        const respuesta = await asignarABeto(BASURA, '10:30');

        expect(respuesta.status).toBe(409);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });

      it('a la vez, uno de los dos tiene que dar 409', async () => {
        sembrar();

        const respuestas = await aLaVez(
          db.prisma,
          '$transaction',
          () => asignarABeto(FREGAR, '10:00'),
          () => asignarABeto(BASURA, '10:30'),
        );

        expect(respuestas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });
    });

    describe('aceptar un intercambio', () => {
      // Ana pide a Beto cambiar su Fregar del lunes a las 10:00 por el Planchar de Beto de las 18:00
      const conIntercambio = (turnos: Fila[] = []) =>
        sembrar(
          [
            turno(TURNO_FREGAR, FREGAR, ANA, LUNES, '10:00'),
            turno(TURNO_PLANCHAR, PLANCHAR, BETO, LUNES, '18:00'),
            ...turnos,
          ],
          {
            TaskSwapRequest: [
              {
                id: INTERCAMBIO,
                apartment_id: PISO,
                from_user_id: ANA,
                to_user_id: BETO,
                from_assignment_id: TURNO_FREGAR,
                to_assignment_id: TURNO_PLANCHAR,
                status: 'pending',
                ignore_calendar: true,
              },
            ],
          },
        );
      const aceptar = () => como(BETO).post(`/tasks/swap-requests/${INTERCAMBIO}/accept`);

      it('control: si Beto ya tiene algo a las 10:30, aceptar da 409', async () => {
        conIntercambio();
        await asignarABeto(BASURA, '10:30').expect(201);

        const respuesta = await aceptar();

        expect(respuesta.status).toBe(409);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });

      it('aceptar a la vez que le asignan otro turno que se pisa: uno da 409', async () => {
        conIntercambio();

        const respuestas = await aLaVez(db.prisma, '$transaction', aceptar, () => asignarABeto(BASURA, '10:30'));

        expect(respuestas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });
    });

    describe('aplicar el reparto', () => {
      const aplicar = () =>
        como(ANA).post('/tasks/plan/apply', {
          apartment_id: PISO,
          week_start: LUNES,
          ignore_calendar: true,
          assignments: [{ task_id: FREGAR, user_id: BETO, date: LUNES, time: '10:00' }],
        });

      it('control: si Beto ya tiene algo a las 10:30, el reparto da 409', async () => {
        sembrar();
        await asignarABeto(BASURA, '10:30').expect(201);

        const respuesta = await aplicar();

        expect(respuesta.status).toBe(409);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });

      it('aplicar a la vez que se asigna a mano un turno que se pisa: uno da 409', async () => {
        sembrar();

        const respuestas = await aLaVez(db.prisma, '$transaction', aplicar, () => asignarABeto(BASURA, '10:30'));

        expect(respuestas.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });
    });

    describe('alargar la tarea', () => {
      it('control: si a Beto ya le han asignado algo a las 11:00, alargar Fregar da 409', async () => {
        sembrar([turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00')]);
        await asignarABeto(BASURA, '11:00').expect(201);

        const respuesta = await cambiarDuracion(FREGAR, 90);

        expect(respuesta.status).toBe(409);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });

      it('alargar a la vez que se asigna un turno que pisaría la nueva duración: uno da 409', async () => {
        sembrar([turno(TURNO_FREGAR, FREGAR, BETO, LUNES, '10:00')]);

        const [alargar, asignar] = await aLaVez(
          db.prisma.task,
          'update',
          () => cambiarDuracion(FREGAR, 90),
          () => asignarABeto(BASURA, '11:00'),
        );

        // Lo correcto: una de las dos da 409 (cualquiera) y la otra se guarda
        expect([alargar.status, asignar.status].filter((status) => status === 409)).toHaveLength(1);
        expect(solapesDe(BETO, LUNES)).toEqual([]);
      });
    });
  });
});
