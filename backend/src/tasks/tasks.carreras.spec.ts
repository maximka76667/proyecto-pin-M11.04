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
import { TaskSwapsService } from './task-swaps.service';
import { TaskVerificationsController } from './task-verifications.controller';
import { TaskVerificationsService } from './task-verifications.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';

// Auditoría del 11-12 · carreras con intercambios y entregas. Cada operación vuelve a comprobar
// dentro de su transacción Serializable lo que miraba antes por su cuenta (ver enSerializable),
// y los cambios de estado de una petición de intercambio van condicionados a que siga pendiente.
// Cada carrera lleva al lado su control en secuencia. La carrera se reproduce siempre igual con
// aLaVez: la segunda petición se hace entera justo cuando la primera ya ha pasado sus
// comprobaciones y va a escribir. Contra Postgres de verdad se probaron 20 vueltas de cada una
// con peticiones simultáneas (antes se colaban casi todas; ahora ninguna).
// Por HTTP, con los servicios y el AuthMiddleware de verdad y el Prisma en memoria.

const db = crearPrismaEnMemoria();

const PISO = 'a0a0a0a0-0000-4000-8000-000000000001';
const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
const FREGAR = 'e0e0e0e0-0000-4000-8000-000000000001';
const BASURA = 'e0e0e0e0-0000-4000-8000-000000000002';
const PLANCHAR = 'e0e0e0e0-0000-4000-8000-000000000003';
const DE_ANA = 'f0f0f0f0-0000-4000-8000-000000000001';
const DE_BETO_1 = 'f0f0f0f0-0000-4000-8000-000000000002';
const DE_BETO_2 = 'f0f0f0f0-0000-4000-8000-000000000003';
const INTERCAMBIO = 'c0c0c0c0-0000-4000-8000-000000000001';

// Los intercambios son de turnos que aún no han llegado; las entregas, de turnos de hoy
const LUNES = nextWeekDays(fechaEnCasa())[0];
const HOY = fechaEnCasa();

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

const tarea = (id: string, title: string) => ({
  id,
  apartment_id: PISO,
  title,
  description: null,
  duration_minutes: 60,
  points: 10,
  status: 'assigned',
  category: 'cleaning',
  priority: 'medium',
  frequency: 'weekly',
});

const turno = (id: string, task_id: string, user_id: string, dia: string, due_time: string) => ({
  id,
  task_id,
  user_id,
  status: 'pending',
  due_date: new Date(`${dia}T00:00:00.000Z`),
  due_time,
  start_minute: null,
  verifier_id: null,
  verification_deadline: null,
  rejection_reason: null,
});

// Ana: Fregar a las 09:00. Beto: Sacar la basura a las 12:00 y Planchar a las 17:00
function sembrar(dia = LUNES, extra: { TaskSwapRequest?: Fila[] } = {}) {
  db.cargar({
    User: [nuevoUsuario(ANA, 'Ana'), nuevoUsuario(BETO, 'Beto')],
    Apartment: [
      { id: PISO, address: 'Calle Mayor, 1', name: 'Calle Mayor', invite_code: randomUUID(), landlord_id: ANA },
    ],
    UserApartment: [
      { user_id: ANA, apartment_id: PISO },
      { user_id: BETO, apartment_id: PISO },
    ],
    Task: [tarea(FREGAR, 'Fregar'), tarea(BASURA, 'Sacar la basura'), tarea(PLANCHAR, 'Planchar')],
    TaskAssignment: [
      turno(DE_ANA, FREGAR, ANA, dia, '09:00'),
      turno(DE_BETO_1, BASURA, BETO, dia, '12:00'),
      turno(DE_BETO_2, PLANCHAR, BETO, dia, '17:00'),
    ],
    TaskSwapRequest: extra.TaskSwapRequest ?? [],
    TaskPoints: [],
    Notification: [],
  });
}

// Ana pide a Beto cambiar su Fregar de las 09:00 por la Basura de Beto de las 12:00. Una nueva
// cada vez: el Prisma en memoria guarda la fila tal cual y aceptarla la cambiaría para las demás
const peticionPendiente = () => ({
  id: INTERCAMBIO,
  apartment_id: PISO,
  from_user_id: ANA,
  to_user_id: BETO,
  from_assignment_id: DE_ANA,
  to_assignment_id: DE_BETO_1,
  status: 'pending',
  ignore_calendar: true,
  created_at: new Date(),
  resolved_at: null,
});

const peticion = () => db.filasDe('TaskSwapRequest').find((p) => p.id === INTERCAMBIO);
const pendientesSobre = (turnoId: string) =>
  db
    .filasDe('TaskSwapRequest')
    .filter(
      (p) => p.status === 'pending' && (p.from_assignment_id === turnoId || p.to_assignment_id === turnoId),
    );
const dueñoDe = (turnoId: string) => db.filasDe('TaskAssignment').find((a) => a.id === turnoId)?.user_id;
const turnoGuardado = (turnoId: string) => db.filasDe('TaskAssignment').find((a) => a.id === turnoId);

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

describe('Carreras con intercambios y entregas (auditoría del 11-12)', () => {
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

  const pedirCambio = (suyo: string, otro: string) =>
    como(ANA).post('/tasks/swap-requests', {
      from_assignment_id: suyo,
      to_assignment_id: otro,
      ignore_calendar: true,
    });
  const aceptar = () => como(BETO).post(`/tasks/swap-requests/${INTERCAMBIO}/accept`);
  const rechazar = () => como(BETO).post(`/tasks/swap-requests/${INTERCAMBIO}/reject`);
  const cancelar = () => como(ANA).delete(`/tasks/swap-requests/${INTERCAMBIO}`);
  const entregar = (turnoId: string, quien = BETO) => como(quien).post(`/tasks/assignments/${turnoId}/submit`);
  const borrarTarea = (tareaId: string) => como(ANA).delete(`/tasks/${tareaId}`);
  const codigos = (...respuestas: request.Response[]) => respuestas.map((r) => r.status);

  describe('dos peticiones de intercambio sobre el mismo turno', () => {
    it('control: en secuencia, la segunda da 409 «Ya hay un intercambio pendiente»', async () => {
      sembrar();

      await pedirCambio(DE_ANA, DE_BETO_1).expect(201);
      const segunda = await pedirCambio(DE_ANA, DE_BETO_2);

      expect(segunda.status).toBe(409);
      expect(segunda.body.message).toBe('Ya hay un intercambio pendiente para una de las tareas');
      expect(pendientesSobre(DE_ANA)).toHaveLength(1);
    });

    // Antes se creaban las dos: al aceptar una, la otra quedaba pendiente para siempre sobre un
    // turno que ya era de otra persona, y ese turno no se podía entregar
    it('a la vez, una da 409 y solo queda una pendiente', async () => {
      sembrar();

      const [primera, segunda] = await aLaVez(
        db.prisma,
        '$transaction',
        () => pedirCambio(DE_ANA, DE_BETO_1),
        () => pedirCambio(DE_ANA, DE_BETO_2),
      );

      expect(codigos(primera, segunda)).toEqual([409, 201]);
      expect(pendientesSobre(DE_ANA)).toHaveLength(1);
    });
  });

  describe('aceptar contra rechazar o cancelar', () => {
    it('control: rechazada, la petición ya no existe (404) y los turnos no cambian', async () => {
      sembrar(LUNES, { TaskSwapRequest: [peticionPendiente()] });

      await rechazar().expect(201);
      const respuesta = await aceptar();

      expect(respuesta.status).toBe(404);
      expect(dueñoDe(DE_ANA)).toBe(ANA);
      expect(dueñoDe(DE_BETO_1)).toBe(BETO);
    });

    it('rechazar a la vez que se acepta: el aceptar da 409 y los turnos no cambian', async () => {
      sembrar(LUNES, { TaskSwapRequest: [peticionPendiente()] });

      const [aceptada, rechazada] = await aLaVez(db.prisma, '$transaction', aceptar, rechazar);

      expect(codigos(aceptada, rechazada)).toEqual([409, 201]);
      expect(peticion()).toBeUndefined();
      expect(dueñoDe(DE_ANA)).toBe(ANA);
      expect(dueñoDe(DE_BETO_1)).toBe(BETO);
    });

    // Antes el rechazo borraba la petición aunque ya estuviera aceptada: el cambio quedaba hecho
    // y a Ana le llegaba «rechazada»
    it('rechazar justo cuando ya se ha aceptado: 409, el cambio se queda y la petición también', async () => {
      sembrar(LUNES, { TaskSwapRequest: [peticionPendiente()] });

      const [rechazada, aceptada] = await aLaVez(db.prisma.taskSwapRequest, 'deleteMany', rechazar, aceptar);

      expect(codigos(rechazada, aceptada)).toEqual([409, 201]);
      expect(peticion()?.status).toBe('completed');
      expect(dueñoDe(DE_ANA)).toBe(BETO);
      expect(dueñoDe(DE_BETO_1)).toBe(ANA);
    });

    it('cancelar a la vez que se acepta: el aceptar da 409 y los turnos no cambian', async () => {
      sembrar(LUNES, { TaskSwapRequest: [peticionPendiente()] });

      const [aceptada, cancelada] = await aLaVez(db.prisma, '$transaction', aceptar, cancelar);

      expect(codigos(aceptada, cancelada)).toEqual([409, 200]);
      expect(peticion()).toBeUndefined();
      expect(dueñoDe(DE_ANA)).toBe(ANA);
    });
  });

  describe('borrar la tarea mientras se entrega un turno', () => {
    it('control: con el turno ya entregado, borrar la tarea da 409', async () => {
      sembrar(HOY);
      await entregar(DE_BETO_1).expect(201);

      const respuesta = await borrarTarea(BASURA);

      expect(respuesta.status).toBe(409);
      expect(turnoGuardado(DE_BETO_1)?.status).toBe('waiting_verification');
    });

    // Antes se borraba la tarea con la entrega dentro: Beto perdía el trabajo y sus puntos
    it('a la vez: borrar da 409 y la entrega se queda', async () => {
      sembrar(HOY);

      const [borrado, entrega] = await aLaVez(db.prisma, '$transaction', () => borrarTarea(BASURA), () =>
        entregar(DE_BETO_1),
      );

      expect(codigos(borrado, entrega)).toEqual([409, 201]);
      expect(turnoGuardado(DE_BETO_1)?.status).toBe('waiting_verification');
    });
  });

  describe('entregar un turno mientras piden cambiarlo', () => {
    it('control: con un intercambio pendiente, entregar da 409', async () => {
      sembrar(HOY);
      await pedirCambio(DE_ANA, DE_BETO_1).expect(201);

      const respuesta = await entregar(DE_BETO_1);

      expect(respuesta.status).toBe(409);
      expect(turnoGuardado(DE_BETO_1)?.status).toBe('pending');
    });

    // Antes se hacían las dos: el turno quedaba entregado con un intercambio pendiente encima
    it('a la vez: entregar da 409 y queda solo el intercambio', async () => {
      sembrar(HOY);

      const [entrega, cambio] = await aLaVez(db.prisma, '$transaction', () => entregar(DE_BETO_1), () =>
        pedirCambio(DE_ANA, DE_BETO_1),
      );

      expect(codigos(entrega, cambio)).toEqual([409, 201]);
      expect(turnoGuardado(DE_BETO_1)?.status).toBe('pending');
      expect(pendientesSobre(DE_BETO_1)).toHaveLength(1);
    });
  });
});
