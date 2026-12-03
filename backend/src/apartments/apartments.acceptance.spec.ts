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
import { AvailabilityController } from '../availability/availability.controller';
import { AvailabilityService } from '../availability/availability.service';
import { GoogleCalendarService } from '../availability/google-calendar.service';
import { NO_PERTENECES } from '../common/membership';
import { PointsController } from '../points/points.controller';
import { PointsService } from '../points/points.service';
import { PrismaService } from '../prisma/prisma.service';
import { todayKey } from '../tasks/planner/calendar-time';
import { TaskSwapsService } from '../tasks/task-swaps.service';
import { TasksController } from '../tasks/tasks.controller';
import { TasksService } from '../tasks/tasks.service';
import { ExpensesController } from '../transactions/expenses.controller';
import { ExpensesService } from '../transactions/expenses.service';
import { TransactionsController } from '../transactions/transactions.controller';
import { TransactionsService } from '../transactions/transactions.service';
import { UsersService } from '../users/users.service';
import { ApartmentMembershipController } from './apartment-membership.controller';
import {
  ANTES_DA_EL_ROL,
  ApartmentMembershipService,
  CON_DEUDAS,
  SOLO_ADMIN_DA_EL_ROL,
} from './apartment-membership.service';
import { ApartmentsController } from './apartments.controller';
import {
  ApartmentsService,
  SAL_ANTES_DE_CREAR,
  SAL_ANTES_DE_UNIRTE,
} from './apartments.service';

// UT 1017 · Administrar / salir apartamento. Cada `describe` sigue un criterio de aceptación
// (CONDICIONES / PASOS / RESULTADO). Se prueba por HTTP con los servicios de verdad y el
// AuthMiddleware real. La base de datos es el Prisma en memoria de test/prisma-en-memoria.ts.
//
// Cada persona vive en un solo piso. Piso de Gràcia: Ana (administradora), Beto y Carla. Piso
// de Ruzafa: Dani, con sus tareas y sus gastos. Casa de Malasaña: Eva, sola.

const db = crearPrismaEnMemoria();

const GRACIA = 'a0a0a0a0-0000-4000-8000-00000000000a';
const RUZAFA = 'b0b0b0b0-0000-4000-8000-00000000000b';
const MALASANA = 'c0c0c0c0-0000-4000-8000-00000000000c';

const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
const CARLA = 'c3c3c3c3-3333-4333-8333-333333333333';
const DANI = 'd4d4d4d4-4444-4444-8444-444444444444';
const EVA = 'e5e5e5e5-5555-4555-8555-555555555555';

const CODIGO_GRACIA = '11111111-1111-4111-8111-11111111111a';
const CODIGO_RUZAFA = '22222222-2222-4222-8222-22222222222b';

// Tareas
const FREGAR = '7a000000-0000-4000-8000-000000000001';
const BASURA = '7a000000-0000-4000-8000-000000000002';
const TAREA_RUZAFA = '7b000000-0000-4000-8000-000000000001';
const TURNO_FUTURO_CARLA = '7c000000-0000-4000-8000-000000000001';
const TURNO_HECHO_CARLA = '7c000000-0000-4000-8000-000000000002';
const TURNO_FUTURO_BETO = '7c000000-0000-4000-8000-000000000003';
const TURNO_POR_VERIFICAR = '7c000000-0000-4000-8000-000000000004';
const INTERCAMBIO = '7d000000-0000-4000-8000-000000000001';
const PREFERENCIA = '7e000000-0000-4000-8000-000000000001';

// Gastos
const GASTO = 'e0e0e0e0-0000-4000-8000-000000000001';
const DEUDA = 'f0f0f0f0-0000-4000-8000-000000000001';
const PAGO = 'e0e0e0e0-0000-4000-8000-000000000002';
const AVISO = 'f0f0f0f0-0000-4000-8000-000000000002';
const GASTO_RUZAFA = 'e0e0e0e0-0000-4000-8000-0000000000b1';

const TOKENS: Record<string, string> = {
  [ANA]: 'token-de-ana',
  [BETO]: 'token-de-beto',
  [CARLA]: 'token-de-carla',
  [DANI]: 'token-de-dani',
  [EVA]: 'token-de-eva',
};
const USUARIO_DEL_TOKEN = Object.fromEntries(
  Object.entries(TOKENS).map(([id, token]) => [token, id]),
);
const auth = {
  userIdForToken: jest.fn((token: string) =>
    Promise.resolve(USUARIO_DEL_TOKEN[token] ?? null),
  ),
};

@Module({
  controllers: [
    ApartmentsController,
    ApartmentMembershipController,
    TasksController,
    ExpensesController,
    TransactionsController,
    AvailabilityController,
    PointsController,
  ],
  providers: [
    ApartmentsService,
    ApartmentMembershipService,
    TasksService,
    TaskSwapsService,
    ExpensesService,
    TransactionsService,
    UsersService,
    AvailabilityService,
    PointsService,
    // Ninguna de estas pruebas usa Google Calendar; el controlador de disponibilidad lo pide
    { provide: GoogleCalendarService, useValue: {} },
    AuthMiddleware,
    { provide: PrismaService, useValue: db.prisma },
    { provide: AuthService, useValue: auth },
  ],
})
class ModuloDePrueba implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}

const DIA = 24 * 60 * 60 * 1000;
const hoy = new Date(`${todayKey()}T00:00:00.000Z`);
const dentroDe = (dias: number) => new Date(hoy.getTime() + dias * DIA);

const nuevoUsuario = (id: string, full_name: string) => ({
  id,
  email: `${full_name.toLowerCase()}@ejemplo.com`,
  full_name,
  avatar_url: null,
  is_landlord: false,
  password_hash: null,
  google_subject: null,
});
const miembro = (user_id: string, apartment_id: string, dia: number) => ({
  user_id,
  apartment_id,
  joined_at: new Date(Date.UTC(2026, 8, dia)),
});
const nuevaTarea = (id: string, apartment_id: string, title: string) => ({
  id,
  apartment_id,
  title,
  description: null,
  duration_minutes: 30,
  points: 10,
  status: 'assigned',
  category: 'cleaning',
  priority: 'medium',
  frequency: 'weekly',
});
const nuevoTurno = (
  id: string,
  task_id: string,
  user_id: string,
  status: string,
  due_date: Date,
  extra: Fila = {},
) => ({
  id,
  task_id,
  user_id,
  status,
  due_date,
  start_minute: 540,
  due_time: null,
  verifier_id: null,
  verification_deadline: null,
  rejection_reason: null,
  ...extra,
});
const nuevoGasto = (
  id: string,
  apartment_id: string,
  payer_id: string,
  total_amount: string,
  extra: Fila = {},
) => ({
  id,
  apartment_id,
  payer_id,
  receipt_id: null,
  type: 'EXPENSE',
  total_amount,
  concept: 'Compra',
  category: 'supplies',
  payer_participates: false,
  version: 1,
  date: hoy,
  ...extra,
});
const nuevaDeuda = (
  id: string,
  expense_id: string,
  apartment_id: string,
  from_user_id: string,
  to_user_id: string,
  amount: string,
  category = 'supplies',
) => ({
  id,
  expense_id,
  apartment_id,
  from_user_id,
  to_user_id,
  amount,
  concept: 'Compra',
  category,
  date: hoy,
});

// Lo que cada prueba añade a la casa de partida: dinero y turnos
type Extra = { Expense?: Fila[]; Transaction?: Fila[]; TaskAssignment?: Fila[] };

function sembrar(extra: Extra = {}) {
  db.cargar({
    User: [
      nuevoUsuario(ANA, 'Ana'),
      nuevoUsuario(BETO, 'Beto'),
      nuevoUsuario(CARLA, 'Carla'),
      nuevoUsuario(DANI, 'Dani'),
      nuevoUsuario(EVA, 'Eva'),
    ],
    Apartment: [
      { id: GRACIA, name: 'Piso de Gràcia', address: 'Carrer Gran, 1', invite_code: CODIGO_GRACIA, landlord_id: ANA },
      { id: RUZAFA, name: 'Piso de Ruzafa', address: 'Calle Sueca, 2', invite_code: CODIGO_RUZAFA, landlord_id: DANI },
      { id: MALASANA, name: 'Casa de Malasaña', address: 'Calle Pez, 3', invite_code: randomCode(), landlord_id: EVA },
    ],
    UserApartment: [
      miembro(ANA, GRACIA, 1),
      miembro(BETO, GRACIA, 2),
      miembro(CARLA, GRACIA, 3),
      miembro(DANI, RUZAFA, 1),
      miembro(EVA, MALASANA, 4),
    ],
    Task: [
      nuevaTarea(FREGAR, GRACIA, 'Fregar los platos'),
      nuevaTarea(BASURA, GRACIA, 'Sacar la basura'),
      nuevaTarea(TAREA_RUZAFA, RUZAFA, 'Tarea secreta de Ruzafa'),
    ],
    TaskAssignment: extra.TaskAssignment ?? [],
    TaskSwapRequest: [],
    TaskPreference: [],
    Expense: [
      nuevoGasto(GASTO_RUZAFA, RUZAFA, DANI, '15.00', { concept: 'Compra secreta de Ruzafa' }),
      ...(extra.Expense ?? []),
    ],
    Transaction: extra.Transaction ?? [],
  });
}

function randomCode() {
  return '33333333-3333-4333-8333-33333333333c';
}

// Beto debe 20,00 a Ana por una compra
const betoDebeAAna: Extra = {
  Expense: [nuevoGasto(GASTO, GRACIA, ANA, '20.00')],
  Transaction: [nuevaDeuda(DEUDA, GASTO, GRACIA, ANA, BETO, '20.00')],
};
// Beto avisa de que ha pagado esos 20,00: 'pending' hasta que Ana lo confirma ('payment')
const pagoDeBeto = (category: 'pending' | 'payment'): Extra => ({
  Expense: [
    ...betoDebeAAna.Expense!,
    nuevoGasto(PAGO, GRACIA, BETO, '20.00', { type: 'SETTLEMENT', category, concept: null }),
  ],
  Transaction: [
    ...betoDebeAAna.Transaction!,
    nuevaDeuda(AVISO, PAGO, GRACIA, BETO, ANA, '20.00', category),
  ],
});

const esMiembro = (usuario: string, piso = GRACIA) =>
  db.filasDe('UserApartment').some((f) => f.user_id === usuario && f.apartment_id === piso);
const administrador = (piso = GRACIA) =>
  db.filasDe('Apartment').find((f) => f.id === piso)?.landlord_id;

describe('UT 1017 · Administrar / salir apartamento (pruebas de aceptación)', () => {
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
    sembrar();
  });

  const como = (usuario: string) => {
    const autorizacion = `Bearer ${TOKENS[usuario]}`;
    const servidor = () => request(app.getHttpServer());
    return {
      get: (url: string) => servidor().get(url).set('Authorization', autorizacion),
      post: (url: string, body: object = {}) =>
        servidor().post(url).set('Authorization', autorizacion).send(body),
      patch: (url: string, body: object) =>
        servidor().patch(url).set('Authorization', autorizacion).send(body),
      delete: (url: string) => servidor().delete(url).set('Authorization', autorizacion),
    };
  };
  // GET /apartments: la casa de quien llama, en una lista (vacía si no vive en ninguna)
  const suCasa = async (usuario: string) => (await como(usuario).get('/apartments').expect(200)).body;

  describe('PA-1017.01 · Bloqueo de acceso a una casa a la que no pertenece', () => {
    // CONDICIONES: Beto tiene una sesión activa y no pertenece al "Piso de Ruzafa"
    // PASOS: consulta o cambia los datos de Ruzafa sin pasar por la app
    // RESULTADO: 403 "No perteneces a este piso" y no obtiene ni cambia ningún dato de Ruzafa
    const datosDeRuzafa = () =>
      structuredClone({
        Apartment: db.filasDe('Apartment').filter((f) => f.id === RUZAFA),
        Task: db.filasDe('Task').filter((f) => f.apartment_id === RUZAFA),
        Expense: db.filasDe('Expense').filter((f) => f.apartment_id === RUZAFA),
      });

    const peticiones: [string, () => request.Test][] = [
      ['GET /expenses', () => como(BETO).get(`/expenses?apartment_id=${RUZAFA}`)],
      ['GET /transactions', () => como(BETO).get(`/transactions?apartment_id=${RUZAFA}`)],
      ['GET /tasks', () => como(BETO).get(`/tasks?apartment_id=${RUZAFA}`)],
      ['GET /tasks/:id', () => como(BETO).get(`/tasks/${TAREA_RUZAFA}`)],
      [
        'POST /tasks',
        () =>
          como(BETO).post('/tasks', { apartment_id: RUZAFA, title: 'Colada', frequency: 'weekly' }),
      ],
      ['GET /apartments/:id/members', () => como(BETO).get(`/apartments/${RUZAFA}/members`)],
      ['POST /apartments/:id/invitation', () => como(BETO).post(`/apartments/${RUZAFA}/invitation`)],
      ['PATCH /apartments/:id', () => como(BETO).patch(`/apartments/${RUZAFA}`, { name: 'Robado' })],
      ['DELETE /apartments/:id', () => como(BETO).delete(`/apartments/${RUZAFA}`)],
      ['GET /availability/apartment/:id', () => como(BETO).get(`/availability/apartment/${RUZAFA}`)],
      [
        'GET /availability/calendar',
        () =>
          como(BETO).get(
            `/availability/calendar?apartment_id=${RUZAFA}&from=2026-11-23&to=2026-11-30`,
          ),
      ],
      ['POST /apartments/:id/leave', () => como(BETO).post(`/apartments/${RUZAFA}/leave`)],
      ['POST /apartments/:id/admin', () => como(BETO).post(`/apartments/${RUZAFA}/admin`, { user_id: BETO })],
    ];

    it.each(peticiones)('%s responde 403 "No perteneces a este piso" y no cambia nada', async (_, enviar) => {
      const antes = datosDeRuzafa();

      const respuesta = await enviar();

      expect(respuesta.status).toBe(403);
      expect(respuesta.body.message).toBe(NO_PERTENECES);
      const cuerpo = JSON.stringify(respuesta.body);
      for (const secreto of ['Dani', 'secreta', CODIGO_RUZAFA]) {
        expect(cuerpo).not.toContain(secreto);
      }
      expect(datosDeRuzafa()).toEqual(antes);
    });

    it('GET /apartments solo devuelve su casa, sin códigos de invitación', async () => {
      const casas = await suCasa(BETO);

      expect(casas.map((casa: { id: string }) => casa.id)).toEqual([GRACIA]);
      expect(JSON.stringify(casas)).not.toContain(CODIGO_RUZAFA);
      expect(JSON.stringify(casas)).not.toContain(CODIGO_GRACIA);
    });

    it('un miembro sí ve los datos de su casa', async () => {
      const respuesta = await como(BETO).get(`/tasks?apartment_id=${GRACIA}`).expect(200);
      expect(respuesta.body.map((t: { title: string }) => t.title)).toEqual([
        'Fregar los platos',
        'Sacar la basura',
      ]);
    });
  });

  describe('PA-1017.02 · Abandono exitoso de una casa', () => {
    // CONDICIONES: Carla es miembro del "Piso de Gràcia" (3 personas), no es su administradora
    // y no tiene deudas pendientes en ella
    beforeEach(() => {
      sembrar({
        TaskAssignment: [
          nuevoTurno(TURNO_FUTURO_CARLA, FREGAR, CARLA, 'pending', dentroDe(3)),
          nuevoTurno(TURNO_HECHO_CARLA, FREGAR, CARLA, 'completed', dentroDe(-3)),
          nuevoTurno(TURNO_FUTURO_BETO, BASURA, BETO, 'pending', dentroDe(4)),
          // Beto la hizo y le toca a Carla verificarla
          nuevoTurno(TURNO_POR_VERIFICAR, BASURA, BETO, 'waiting_verification', dentroDe(-1), {
            verifier_id: CARLA,
            verification_deadline: new Date(Date.now() + DIA),
          }),
        ],
      });
      db.cargar({
        ...Object.fromEntries(
          ['User', 'Apartment', 'UserApartment', 'Task', 'TaskAssignment', 'Expense', 'Transaction'].map(
            (modelo) => [modelo, db.filasDe(modelo)],
          ),
        ),
        TaskSwapRequest: [
          {
            id: INTERCAMBIO,
            apartment_id: GRACIA,
            from_user_id: CARLA,
            to_user_id: BETO,
            from_assignment_id: TURNO_FUTURO_CARLA,
            to_assignment_id: TURNO_FUTURO_BETO,
            status: 'pending',
            created_at: new Date(),
            resolved_at: null,
          },
        ],
        TaskPreference: [
          { id: PREFERENCIA, user_id: CARLA, task_id: FREGAR, preference: 'avoid', created_at: new Date(), updated_at: new Date() },
        ],
      });
    });

    it('sale de la casa: se queda sin casa y los demás ven "2 personas"', async () => {
      // PASOS: selecciona "Abandonar" en "Piso de Gràcia" y confirma
      const respuesta = await como(CARLA).post(`/apartments/${GRACIA}/leave`);

      // RESULTADO
      expect(respuesta.status).toBe(200);
      expect(esMiembro(CARLA)).toBe(false);
      expect(await suCasa(CARLA)).toEqual([]);
      expect(await suCasa(ANA)).toEqual([
        expect.objectContaining({ id: GRACIA, name: 'Piso de Gràcia', members_count: 2, is_admin: true }),
      ]);
    });

    it('se quitan sus turnos sin hacer, su intercambio y sus preferencias; lo hecho se queda', async () => {
      await como(CARLA).post(`/apartments/${GRACIA}/leave`).expect(200);

      const turnos = db.filasDe('TaskAssignment').map((f) => f.id);
      expect(turnos).not.toContain(TURNO_FUTURO_CARLA);
      expect(turnos).toEqual(
        expect.arrayContaining([TURNO_HECHO_CARLA, TURNO_FUTURO_BETO, TURNO_POR_VERIFICAR]),
      );
      expect(db.filasDe('TaskSwapRequest')).toEqual([]);
      expect(db.filasDe('TaskPreference')).toEqual([]);
    });

    it('la tarea que tenía que verificar queda lista para pasar a otro miembro', async () => {
      await como(CARLA).post(`/apartments/${GRACIA}/leave`).expect(200);

      const porVerificar = db.filasDe('TaskAssignment').find((f) => f.id === TURNO_POR_VERIFICAR)!;
      expect(porVerificar.status).toBe('waiting_verification');
      expect((porVerificar.verification_deadline as Date).getTime()).toBeLessThanOrEqual(Date.now());
    });

    it('después de salir ya no puede ver los datos de la casa', async () => {
      await como(CARLA).post(`/apartments/${GRACIA}/leave`).expect(200);

      const respuesta = await como(CARLA).get(`/tasks?apartment_id=${GRACIA}`);
      expect(respuesta.status).toBe(403);
      expect(respuesta.body.message).toBe(NO_PERTENECES);
    });
  });

  describe('PA-1017.03 · Bloqueo de abandono de una casa por deudas pendientes', () => {
    // CONDICIONES: Beto es miembro del "Piso de Gràcia" y debe 20 € a una compañera (Ana)
    // PASOS: selecciona "Abandonar" en "Piso de Gràcia" y confirma
    // RESULTADO: "No puedes abandonar la casa con deudas pendientes" (409) y sigue siendo miembro
    it('con una deuda: 409 y sigue en la casa', async () => {
      sembrar(betoDebeAAna);

      const respuesta = await como(BETO).post(`/apartments/${GRACIA}/leave`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(CON_DEUDAS);
      expect(esMiembro(BETO)).toBe(true);
    });

    it('un pago aún no confirmado por el acreedor sigue contando como deuda', async () => {
      sembrar(pagoDeBeto('pending'));

      const respuesta = await como(BETO).post(`/apartments/${GRACIA}/leave`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(CON_DEUDAS);
      expect(esMiembro(BETO)).toBe(true);
    });

    it('con el pago ya confirmado sí puede salir', async () => {
      sembrar(pagoDeBeto('payment'));

      await como(BETO).post(`/apartments/${GRACIA}/leave`).expect(200);

      expect(esMiembro(BETO)).toBe(false);
    });

    it('quien tiene dinero por cobrar tampoco puede salir', async () => {
      // Carla pagó la compra y Beto le debe 20,00
      sembrar({
        Expense: [nuevoGasto(GASTO, GRACIA, CARLA, '20.00')],
        Transaction: [nuevaDeuda(DEUDA, GASTO, GRACIA, CARLA, BETO, '20.00')],
      });

      const respuesta = await como(CARLA).post(`/apartments/${GRACIA}/leave`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(CON_DEUDAS);
      expect(esMiembro(CARLA)).toBe(true);
    });

    it('quien tiene un aviso de pago por confirmar tampoco puede salir', async () => {
      // Beto avisa a Carla de un pago, sin deuda detrás: el saldo de los dos es 0
      sembrar({
        Expense: [nuevoGasto(PAGO, GRACIA, BETO, '5.00', { type: 'SETTLEMENT', category: 'pending', concept: null })],
        Transaction: [nuevaDeuda(AVISO, PAGO, GRACIA, BETO, CARLA, '5.00', 'pending')],
      });

      const respuesta = await como(CARLA).post(`/apartments/${GRACIA}/leave`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(CON_DEUDAS);
      expect(esMiembro(CARLA)).toBe(true);
    });
  });

  describe('PA-1017.04 · Bloqueo de abandono de una casa por ser el administrador', () => {
    // CONDICIONES: Ana administra el "Piso de Gràcia", que tiene más miembros
    // PASOS: selecciona "Abandonar" en "Piso de Gràcia"
    // RESULTADO: "Antes de salir, da el rol de administrador a otro miembro" y sigue siendo la
    // administradora
    it('el administrador de una casa con más miembros: 409 y sigue administrándola', async () => {
      const respuesta = await como(ANA).post(`/apartments/${GRACIA}/leave`);

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(ANTES_DA_EL_ROL);
      expect(esMiembro(ANA)).toBe(true);
      expect(administrador()).toBe(ANA);
    });

    it('si es la única persona de la casa, la casa se elimina y sale', async () => {
      const respuesta = await como(EVA).post(`/apartments/${MALASANA}/leave`);

      expect(respuesta.status).toBe(200);
      expect(esMiembro(EVA, MALASANA)).toBe(false);
      expect(db.filasDe('Apartment').some((f) => f.id === MALASANA)).toBe(false);
    });

    it('su casa muestra si la administra o no', async () => {
      expect(await suCasa(ANA)).toEqual([
        expect.objectContaining({ id: GRACIA, members_count: 3, is_admin: true }),
      ]);
      expect(await suCasa(BETO)).toEqual([
        expect.objectContaining({ id: GRACIA, members_count: 3, is_admin: false }),
      ]);
      expect(await suCasa(EVA)).toEqual([
        expect.objectContaining({ id: MALASANA, members_count: 1, is_admin: true }),
      ]);
    });
  });

  describe('PA-1017.05 · Asignación exitosa del rol de administrador a otro miembro', () => {
    // CONDICIONES: Ana administra el "Piso de Gràcia" y Beto es miembro de esa casa
    // PASOS: menú de tres puntos → "Dar rol de administrador" → elige a Beto y confirma
    // RESULTADO: Beto administra la casa, Ana pasa a ser miembro y ya puede salir
    it('Ana da el rol a Beto: él la administra y ella pasa a ser miembro', async () => {
      const respuesta = await como(ANA).post(`/apartments/${GRACIA}/admin`, { user_id: BETO });

      expect(respuesta.status).toBe(200);
      expect(respuesta.body).toEqual({
        apartment_id: GRACIA,
        admin: { id: BETO, full_name: 'Beto' },
      });
      expect(administrador()).toBe(BETO);
      expect((await suCasa(ANA))[0].is_admin).toBe(false);
      expect((await suCasa(BETO))[0].is_admin).toBe(true);
    });

    it('después ya puede abandonar la casa si no tiene deudas pendientes', async () => {
      await como(ANA).post(`/apartments/${GRACIA}/admin`, { user_id: BETO }).expect(200);

      await como(ANA).post(`/apartments/${GRACIA}/leave`).expect(200);

      expect(esMiembro(ANA)).toBe(false);
    });

    it('un miembro que no es el administrador recibe 403', async () => {
      const respuesta = await como(CARLA).post(`/apartments/${GRACIA}/admin`, { user_id: CARLA });

      expect(respuesta.status).toBe(403);
      expect(respuesta.body.message).toBe(SOLO_ADMIN_DA_EL_ROL);
      expect(administrador()).toBe(ANA);
    });

    it('no se puede dar el rol a alguien que no es de la casa ni a uno mismo', async () => {
      await como(ANA).post(`/apartments/${GRACIA}/admin`, { user_id: DANI }).expect(400);
      await como(ANA).post(`/apartments/${GRACIA}/admin`, { user_id: ANA }).expect(400);

      expect(administrador()).toBe(ANA);
    });

    it('editar la casa no sirve para cambiar de administrador', async () => {
      await como(ANA).patch(`/apartments/${GRACIA}`, { landlord_id: BETO }).expect(400);

      expect(administrador()).toBe(ANA);
    });

    it('solo el administrador edita o borra la casa', async () => {
      const editar = await como(BETO).patch(`/apartments/${GRACIA}`, { name: 'PisoNuevo' });
      const borrar = await como(BETO).delete(`/apartments/${GRACIA}`);

      expect(editar.status).toBe(403);
      expect(borrar.status).toBe(403);
      expect(db.filasDe('Apartment').find((f) => f.id === GRACIA)?.name).toBe('Piso de Gràcia');

      await como(ANA).patch(`/apartments/${GRACIA}`, { name: 'PisoNuevo' }).expect(200);
      expect(db.filasDe('Apartment').find((f) => f.id === GRACIA)?.name).toBe('PisoNuevo');
    });
  });

  describe('Cada persona vive en un solo piso', () => {
    const pisosDe = (usuario: string) =>
      db.filasDe('UserApartment').filter((f) => f.user_id === usuario).map((f) => f.apartment_id);

    it('quien vive en un piso no se une a otro: 409 "Sal de tu piso antes de unirte a otro"', async () => {
      const respuesta = await como(BETO).post('/apartments/join', { invite_code: CODIGO_RUZAFA });

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(SAL_ANTES_DE_UNIRTE);
      expect(pisosDe(BETO)).toEqual([GRACIA]);
    });

    it('volver a usar el código de su propio piso no cambia nada', async () => {
      await como(BETO).post('/apartments/join', { invite_code: CODIGO_GRACIA }).expect(201);

      expect(pisosDe(BETO)).toEqual([GRACIA]);
    });

    it('quien vive en un piso no crea otro: 409 "Sal de tu piso antes de crear otro"', async () => {
      const pisos = db.filasDe('Apartment').length;

      const respuesta = await como(BETO).post('/apartments', { name: 'PisoNuevo', address: 'Calle Luna, 4' });

      expect(respuesta.status).toBe(409);
      expect(respuesta.body.message).toBe(SAL_ANTES_DE_CREAR);
      expect(db.filasDe('Apartment')).toHaveLength(pisos);
      expect(pisosDe(BETO)).toEqual([GRACIA]);
    });

    it('después de salir de su piso ya puede unirse a otro', async () => {
      await como(CARLA).post(`/apartments/${GRACIA}/leave`).expect(200);

      await como(CARLA).post('/apartments/join', { invite_code: CODIGO_RUZAFA }).expect(201);

      expect(pisosDe(CARLA)).toEqual([RUZAFA]);
    });
  });
});
