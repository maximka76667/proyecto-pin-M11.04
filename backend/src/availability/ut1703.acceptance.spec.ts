import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { crearPrismaEnMemoria, type Fila } from '../../test/prisma-en-memoria';
import { configureApp } from '../app.setup';
import { USER_ID } from '../common/dev-session';
import { PrismaService } from '../prisma/prisma.service';
import { AvailabilityController } from './availability.controller';
import { AvailabilityService } from './availability.service';
import { GoogleCalendarService } from './google-calendar.service';

// UT 1703 · Refactorización de disponibilidad (franjas LIBRES) y errores. Cada `describe` sigue
// un criterio de aceptación (PA-1703.01 a PA-1703.05). Se prueba por HTTP con el controlador y
// los servicios de verdad (disponibilidad y Google Calendar). La base de datos es el Prisma en
// memoria de test/prisma-en-memoria.ts y Google se simula con un `fetch` falso: la app solo
// LEE Google (permiso calendar.readonly), nunca escribe en él.
//
// Sin token, las peticiones son del usuario de desarrollo (USER_ID): Ana, que vive en el piso
// con Beto. Las horas de Google se leen en Europe/Madrid.

const db = crearPrismaEnMemoria();

const PISO = 'a0a0a0a0-0000-4000-8000-00000000000a';
const ANA = USER_ID;
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';

// El aviso que pide PA-1703.05 cuando Google falla
const AVISO_GOOGLE =
  'No se ha podido sincronizar con Google Calendar en este momento; revisa tu conexión o el permiso de calendario';

// Lo que no debe salir nunca en un registro
const REFRESH_TOKEN = 'refresh-token-secreto-de-ana';
const ACCESS_TOKEN = 'access-token-secreto-de-ana';
const CLAVE = 'clave-de-cifrado-de-prueba';

const CONFIG: Record<string, string> = {
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/availability/google/callback',
  GOOGLE_TOKEN_ENCRYPTION_KEY: CLAVE,
  CALENDAR_TIME_ZONE: 'Europe/Madrid',
};

// El token se guarda cifrado, como lo hace el servicio
function cifrar(valor: string) {
  const clave = createHash('sha256').update(CLAVE).digest();
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([cifrador.update(valor, 'utf8'), cifrador.final()]);
  return [iv, cifrador.getAuthTag(), cifrado].map((parte) => parte.toString('base64url')).join('.');
}

const minutos = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const franja = (user_id: string, day_of_week: string, inicio: string, fin: string): Fila => ({
  id: `franja-${user_id}-${day_of_week}-${inicio}`,
  user_id,
  day_of_week,
  start_minute: minutos(inicio),
  end_minute: minutos(fin),
  label: null,
});

// Lo que hay guardado de una persona, como "día inicio-fin", en orden
function franjasGuardadas(user_id: string) {
  return db
    .filasDe('AvailabilityFreeSlot')
    .filter((f) => f.user_id === user_id)
    .map((f) => `${String(f.day_of_week)} ${String(f.start_minute)}-${String(f.end_minute)}`)
    .sort();
}

function cargar({ franjas = [] as Fila[], conGoogle = false } = {}) {
  db.cargar({
    User: [
      { id: ANA, full_name: 'Ana López', email: 'ana@example.com' },
      { id: BETO, full_name: 'Beto García', email: 'beto@example.com' },
    ],
    Apartment: [{ id: PISO, name: 'Piso de Gràcia', address: 'Carrer Gran, 1', landlord_id: ANA }],
    UserApartment: [
      { user_id: ANA, apartment_id: PISO, joined_at: new Date() },
      { user_id: BETO, apartment_id: PISO, joined_at: new Date() },
    ],
    AvailabilityFreeSlot: franjas,
    GoogleCalendarConnection: conGoogle
      ? [{ user_id: ANA, refresh_token: cifrar(REFRESH_TOKEN), calendar_id: 'primary', connected_at: new Date() }]
      : [],
    GoogleBusyBlock: [],
    TaskAssignment: [],
    Task: [],
  });
}

type EventoGoogle = { id: string; summary?: string; start: object; end: object };

// Google de mentira. `eventos`: lo que devuelve el calendario. `fallo`: cómo falla
type Fallo =
  | { en: 'token' | 'calendarios' | 'eventos'; status: number; cuerpo?: object }
  | { en: 'red'; error: Error };

function simularGoogle({ eventos = [] as EventoGoogle[], fallo }: { eventos?: EventoGoogle[]; fallo?: Fallo } = {}) {
  return jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (fallo?.en === 'red') throw fallo.error;
    const responder = (lugar: 'token' | 'calendarios' | 'eventos', ok: object) =>
      fallo && fallo.en === lugar
        ? new Response(JSON.stringify(fallo.cuerpo ?? { error: { message: `Google error ${fallo.status}` } }), {
            status: fallo.status,
          })
        : new Response(JSON.stringify(ok), { status: 200 });
    if (url.includes('oauth2.googleapis.com/token')) return responder('token', { access_token: ACCESS_TOKEN });
    if (url.includes('/users/me/calendarList')) return responder('calendarios', { items: [{ id: 'primary' }] });
    return responder('eventos', { items: eventos });
  });
}

// Todo lo que el servidor escribe en sus registros durante la prueba
function registros() {
  const llamadas: string[] = [];
  for (const nivel of ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const) {
    jest.spyOn(Logger.prototype, nivel).mockImplementation((...args: unknown[]) => {
      llamadas.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack ?? ''}` : String(a))).join(' '));
    });
    jest.spyOn(Logger, nivel).mockImplementation((...args: unknown[]) => {
      llamadas.push(args.map((a) => (a instanceof Error ? `${a.message} ${a.stack ?? ''}` : String(a))).join(' '));
    });
  }
  return llamadas;
}

describe('UT 1703 · Disponibilidad basada en franjas libres', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AvailabilityController],
      providers: [
        AvailabilityService,
        GoogleCalendarService,
        { provide: PrismaService, useValue: db.prisma },
        {
          provide: ConfigService,
          useValue: {
            get: (clave: string) => CONFIG[clave],
            getOrThrow: (clave: string) => CONFIG[clave],
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const servidor = () => app.getHttpServer();
  const guardar = (blocks: { day_of_week: string; start: string; end: string; label?: string }[]) =>
    request(servidor()).put('/availability/me').send({ blocks });
  const calendario = (from: string, to: string) =>
    request(servidor()).get('/availability/calendar').query({ apartment_id: PISO, from, to });
  const sincronizar = (from: string, to: string) =>
    request(servidor()).post('/availability/google/sync').send({ from, to });

  // ─── PA-1703.01 ───────────────────────────────────────────────────────────────────────
  describe('PA-1703.01 · Registro y consulta de franjas libres (camino bueno)', () => {
    beforeEach(() => cargar());

    it('guarda varias franjas libres y al volver a consultarlas salen exactamente igual', async () => {
      await guardar([
        { day_of_week: 'thursday', start: '16:00', end: '18:00' },
        { day_of_week: 'monday', start: '09:00', end: '13:00', label: 'Mañana libre' },
      ]).expect(200);

      const { body } = await request(servidor()).get('/availability/me').expect(200);
      expect(body).toEqual({
        blocks: [
          { day_of_week: 'monday', start: '09:00', end: '13:00', label: 'Mañana libre' },
          { day_of_week: 'thursday', start: '16:00', end: '18:00', label: null },
        ],
      });
      expect(franjasGuardadas(ANA)).toEqual(['monday 540-780', 'thursday 960-1080']);
    });

    it('lo guardado son las horas LIBRES: el calendario de la casa marca ocupado solo lo de fuera', async () => {
      // 2026-11-02 es lunes
      await guardar([{ day_of_week: 'monday', start: '09:00', end: '13:00' }]).expect(200);

      const { body } = await calendario('2026-11-02', '2026-11-03').expect(200);
      const deAna = body.events.filter((e: { user_id: string }) => e.user_id === ANA);
      expect(deAna.map((e: { start: string; end: string; kind: string }) => `${e.kind} ${e.start}-${e.end}`)).toEqual([
        'busy 00:00-09:00',
        'busy 13:00-24:00',
      ]);
    });

    it('el resto del piso ve mis franjas, sin mi etiqueta', async () => {
      await guardar([{ day_of_week: 'monday', start: '09:00', end: '13:00', label: 'Privado' }]).expect(200);

      const { body } = await request(servidor()).get(`/availability/apartment/${PISO}`).expect(200);
      const ana = body.members.find((m: { id: string }) => m.id === ANA);
      expect(ana.blocks).toEqual([{ day_of_week: 'monday', start: '09:00', end: '13:00' }]);
      expect(JSON.stringify(body)).not.toContain('Privado');
    });
  });

  // ─── PA-1703.02 ───────────────────────────────────────────────────────────────────────
  describe('PA-1703.02 · Sincronización con Google Calendar (solo lectura)', () => {
    beforeEach(() => cargar({ conGoogle: true, franjas: [franja(ANA, 'monday', '09:00', '13:00')] }));

    const ocupadoDeGoogle = async (from: string, to: string) => {
      const { body } = await calendario(from, to).expect(200);
      return body.events
        .filter((e: { id: string }) => e.id.startsWith('google-'))
        .map((e: { date: string; start: string; end: string }) => `${e.date} ${e.start}-${e.end}`);
    };

    it('un evento de Google dentro de una franja libre la deja ocupada solo en ese rato', async () => {
      simularGoogle({
        eventos: [
          { id: 'e1', start: { dateTime: '2026-11-02T10:00:00+01:00' }, end: { dateTime: '2026-11-02T11:00:00+01:00' } },
        ],
      });
      await sincronizar('2026-11-02', '2026-11-03').expect(201);

      const { body } = await calendario('2026-11-02', '2026-11-03').expect(200);
      expect(
        body.events
          .filter((e: { user_id: string }) => e.user_id === ANA)
          .map((e: { start: string; end: string }) => `${e.start}-${e.end}`),
      ).toEqual(['00:00-09:00', '10:00-11:00', '13:00-24:00']);
    });

    it('sincronizar dos veces la misma semana no duplica nada', async () => {
      const eventos = [
        { id: 'e1', start: { dateTime: '2026-11-02T10:00:00+01:00' }, end: { dateTime: '2026-11-02T11:00:00+01:00' } },
        { id: 'e2', start: { dateTime: '2026-11-04T18:00:00+01:00' }, end: { dateTime: '2026-11-04T19:30:00+01:00' } },
      ];
      simularGoogle({ eventos });
      await sincronizar('2026-11-02', '2026-11-09').expect(201);
      await sincronizar('2026-11-02', '2026-11-09').expect(201);

      expect(db.filasDe('GoogleBusyBlock')).toHaveLength(2);
      expect(await ocupadoDeGoogle('2026-11-02', '2026-11-09')).toEqual([
        '2026-11-02 10:00-11:00',
        '2026-11-04 18:00-19:30',
      ]);
    });

    it('si Google devuelve el mismo evento dos veces, se guarda una sola vez', async () => {
      const evento = { id: 'e1', start: { dateTime: '2026-11-02T10:00:00+01:00' }, end: { dateTime: '2026-11-02T11:00:00+01:00' } };
      simularGoogle({ eventos: [evento, evento] });
      await sincronizar('2026-11-02', '2026-11-03').expect(201);

      expect(db.filasDe('GoogleBusyBlock')).toHaveLength(1);
    });

    it('un evento borrado en Google desaparece al volver a sincronizar', async () => {
      const evento = { id: 'e1', start: { dateTime: '2026-11-02T10:00:00+01:00' }, end: { dateTime: '2026-11-02T11:00:00+01:00' } };
      simularGoogle({ eventos: [evento] });
      await sincronizar('2026-11-02', '2026-11-03').expect(201);
      jest.restoreAllMocks();
      simularGoogle({ eventos: [] });
      await sincronizar('2026-11-02', '2026-11-03').expect(201);

      expect(await ocupadoDeGoogle('2026-11-02', '2026-11-03')).toEqual([]);
    });

    it('respeta la hora local en invierno (CET, +01:00) y en verano (CEST, +02:00)', async () => {
      simularGoogle({
        eventos: [
          // 28 de marzo de 2026: aún horario de invierno
          { id: 'inv', start: { dateTime: '2026-03-28T10:00:00+01:00' }, end: { dateTime: '2026-03-28T11:00:00+01:00' } },
          // 29 de marzo de 2026: cambio a horario de verano esa madrugada
          { id: 'ver', start: { dateTime: '2026-03-29T10:00:00+02:00' }, end: { dateTime: '2026-03-29T11:00:00+02:00' } },
          // Mismo instante escrito en UTC: tiene que salir a la misma hora local
          { id: 'utc', start: { dateTime: '2026-03-30T08:00:00Z' }, end: { dateTime: '2026-03-30T09:00:00Z' } },
        ],
      });
      await sincronizar('2026-03-28', '2026-03-31').expect(201);

      expect(await ocupadoDeGoogle('2026-03-28', '2026-03-31')).toEqual([
        '2026-03-28 10:00-11:00',
        '2026-03-29 10:00-11:00',
        '2026-03-30 10:00-11:00',
      ]);
    });

    it('un evento que cruza la medianoche se reparte entre los dos días sin desplazar horas', async () => {
      simularGoogle({
        eventos: [
          { id: 'noche', start: { dateTime: '2026-11-02T23:00:00+01:00' }, end: { dateTime: '2026-11-03T01:00:00+01:00' } },
        ],
      });
      await sincronizar('2026-11-02', '2026-11-04').expect(201);

      // El primer trozo acaba a medianoche: 24:00, no 00:00 (sería un tramo que acaba antes de empezar)
      expect(await ocupadoDeGoogle('2026-11-02', '2026-11-04')).toEqual([
        '2026-11-02 23:00-24:00',
        '2026-11-03 00:00-01:00',
      ]);
    });

    it('sincronizar no cambia las franjas libres guardadas ni escribe nada en Google', async () => {
      const fetchFalso = simularGoogle({
        eventos: [
          { id: 'e1', start: { dateTime: '2026-11-02T10:00:00+01:00' }, end: { dateTime: '2026-11-02T11:00:00+01:00' } },
        ],
      });
      await sincronizar('2026-11-02', '2026-11-03').expect(201);

      expect(franjasGuardadas(ANA)).toEqual(['monday 540-780']);
      // Solo se lee: ninguna petición a Google que no sea GET, salvo pedir el token
      for (const [entrada, opciones] of fetchFalso.mock.calls) {
        const url = String(entrada);
        if (url.includes('oauth2.googleapis.com/token')) continue;
        expect((opciones?.method ?? 'GET').toUpperCase()).toBe('GET');
      }
    });
  });

  // ─── PA-1703.03 ───────────────────────────────────────────────────────────────────────
  describe('PA-1703.03 · Días anteriores a hoy en la vista semanal', () => {
    // Regla: las franjas son semanales y se repiten todas las semanas, sin fecha. Un día de esta
    // semana que ya pasó se puede configurar igual que los demás (vale para las semanas
    // siguientes) y el calendario lo enseña con las mismas franjas
    beforeEach(() => {
      cargar();
      // Jueves 5 de noviembre de 2026 a las 12:00 en Madrid
      jest.useFakeTimers({
        now: new Date('2026-11-05T11:00:00.000Z'),
        doNotFake: [
          'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
          'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
          'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
        ],
      });
    });
    afterEach(() => jest.useRealTimers());

    it('un jueves se pueden guardar franjas del lunes y del martes de esa misma semana', async () => {
      await guardar([
        { day_of_week: 'monday', start: '08:00', end: '10:00' },
        { day_of_week: 'tuesday', start: '17:00', end: '20:00' },
      ]).expect(200);

      expect(franjasGuardadas(ANA)).toEqual(['monday 480-600', 'tuesday 1020-1200']);
    });

    it('también hoy a una hora que ya pasó, y días que aún no han llegado', async () => {
      await guardar([
        { day_of_week: 'thursday', start: '08:00', end: '10:00' },
        { day_of_week: 'saturday', start: '10:00', end: '14:00' },
      ]).expect(200);

      expect(franjasGuardadas(ANA)).toEqual(['saturday 600-840', 'thursday 480-600']);
    });

    it('el calendario de esta semana enseña el lunes ya pasado con sus franjas libres', async () => {
      await guardar([{ day_of_week: 'monday', start: '08:00', end: '10:00' }]).expect(200);

      const { body } = await calendario('2026-11-02', '2026-11-09').expect(200);
      const lunes = body.events.filter(
        (e: { user_id: string; date: string }) => e.user_id === ANA && e.date === '2026-11-02',
      );
      expect(lunes.map((e: { start: string; end: string }) => `${e.start}-${e.end}`)).toEqual([
        '00:00-08:00',
        '10:00-24:00',
      ]);
    });
  });

  // ─── PA-1703.04 ───────────────────────────────────────────────────────────────────────
  describe('PA-1703.04 · Tramos inválidos, solapes y límites', () => {
    // Ya hay una franja libre el miércoles de 10:00 a 12:00. Se guarda la semana entera de una
    // vez, así que cada intento envía la franja que ya había más la nueva
    const EXISTENTE = { day_of_week: 'wednesday', start: '10:00', end: '12:00' };
    beforeEach(() => cargar({ franjas: [franja(ANA, 'wednesday', '10:00', '12:00')] }));

    it.each([
      ['fin antes del inicio (16:00-14:00)', '16:00', '14:00'],
      ['inicio y fin iguales (15:00-15:00)', '15:00', '15:00'],
    ])('rechaza un tramo con %s: 400, mensaje claro y nada cambia', async (_caso, start, end) => {
      const { body } = await guardar([EXISTENTE, { day_of_week: 'wednesday', start, end }]).expect(400);

      expect(body.message).toBe('La hora de fin debe ser posterior a la de inicio');
      expect(franjasGuardadas(ANA)).toEqual(['wednesday 600-720']);
    });

    it.each([
      ['en parte (11:00-13:00)', '11:00', '13:00'],
      ['por completo (09:00-14:00)', '09:00', '14:00'],
    ])('rechaza un tramo que se solapa %s: 400, mensaje claro y nada cambia', async (_caso, start, end) => {
      const { body } = await guardar([EXISTENTE, { day_of_week: 'wednesday', start, end }]).expect(400);

      expect(body.message).toBe('El tramo se solapa con otra franja libre ya configurada');
      expect(franjasGuardadas(ANA)).toEqual(['wednesday 600-720']);
    });

    it('acepta un tramo contiguo (12:00-14:00, justo al acabar el anterior) sin verlo como solape', async () => {
      await guardar([EXISTENTE, { day_of_week: 'wednesday', start: '12:00', end: '14:00' }]).expect(200);

      expect(franjasGuardadas(ANA)).toEqual(['wednesday 600-720', 'wednesday 720-840']);
    });

    it.each([
      ['desde las 00:00', '00:00', '08:00'],
      ['hasta las 23:59', '20:00', '23:59'],
      ['hasta medianoche (24:00)', '20:00', '24:00'],
    ])('acepta los límites del día: %s', async (_caso, start, end) => {
      await guardar([EXISTENTE, { day_of_week: 'wednesday', start, end }]).expect(200);

      expect(franjasGuardadas(ANA)).toContain('wednesday 600-720');
      expect(franjasGuardadas(ANA)).toContain(`wednesday ${minutos(start)}-${minutos(end)}`);
    });

    it('acepta el día entero (00:00-24:00)', async () => {
      await guardar([{ day_of_week: 'wednesday', start: '00:00', end: '24:00' }]).expect(200);

      expect(franjasGuardadas(ANA)).toEqual(['wednesday 0-1440']);
    });

    it.each([
      ['una hora que no existe (25:00)', '20:00', '25:00'],
      ['minutos que no existen (10:60)', '10:00', '10:60'],
      ['un formato sin ceros (9:00)', '9:00', '10:00'],
    ])('rechaza valores corruptos: %s', async (_caso, start, end) => {
      await guardar([EXISTENTE, { day_of_week: 'wednesday', start, end }]).expect(400);

      expect(franjasGuardadas(ANA)).toEqual(['wednesday 600-720']);
    });
  });

  // ─── PA-1703.05 ───────────────────────────────────────────────────────────────────────
  describe('PA-1703.05 · Fallo de Google Calendar o de la red', () => {
    // Ana tiene Google vinculado y el jueves libre de 09:00 a 13:00
    beforeEach(() => cargar({ conGoogle: true, franjas: [franja(ANA, 'thursday', '09:00', '13:00')] }));

    const FALLOS: [string, Fallo][] = [
      ['token caducado o no válido (401)', { en: 'token', status: 401, cuerpo: { error: 'invalid_client' } }],
      ['permiso de calendario retirado (403)', { en: 'eventos', status: 403 }],
      ['Google caído (500)', { en: 'eventos', status: 500 }],
      ['Google no disponible (503)', { en: 'calendarios', status: 503 }],
      ['tiempo agotado', { en: 'red', error: new DOMException('The operation was aborted due to timeout', 'TimeoutError') }],
      ['sin red en el servidor', { en: 'red', error: new TypeError('fetch failed') }],
    ];

    it.each(FALLOS)(
      '%s: responde de forma controlada (503) con un aviso comprensible',
      async (_caso, fallo) => {
        registros();
        simularGoogle({ fallo });

        const { status, body } = await sincronizar('2026-11-02', '2026-11-09');

        expect(status).toBe(503);
        expect(body.message).toBe(AVISO_GOOGLE);
      },
    );

    it.each(FALLOS)('%s: el registro del servidor dice el motivo, sin tokens', async (_caso, fallo) => {
      const lineas = registros();
      simularGoogle({ fallo });

      await sincronizar('2026-11-02', '2026-11-09');

      const deGoogle = lineas.filter((l) => /google/i.test(l));
      expect(deGoogle.length).toBeGreaterThan(0);
      const motivo = fallo.en === 'red' ? fallo.error.message : String(fallo.status);
      expect(deGoogle.join('\n')).toContain(motivo);
      const todo = lineas.join('\n');
      expect(todo).not.toContain(REFRESH_TOKEN);
      expect(todo).not.toContain(ACCESS_TOKEN);
      expect(todo).not.toContain(String(db.filasDe('GoogleCalendarConnection')[0]?.refresh_token ?? 'nada'));
    });

    it.each(FALLOS)(
      '%s: se puede guardar una franja nueva y no se pierde ni se estropea la anterior',
      async (_caso, fallo) => {
        registros();
        const fetchFalso = simularGoogle({ fallo });
        await sincronizar('2026-11-02', '2026-11-09');

        await guardar([
          { day_of_week: 'thursday', start: '09:00', end: '13:00' },
          { day_of_week: 'thursday', start: '16:00', end: '18:00' },
        ]).expect(200);

        expect(franjasGuardadas(ANA)).toEqual(['thursday 540-780', 'thursday 960-1080']);
        // Guardar la disponibilidad no depende de Google: ni lo llama
        const llamadasAlGuardar = fetchFalso.mock.calls.length;
        await request(servidor()).get('/availability/me').expect(200);
        expect(fetchFalso.mock.calls.length).toBe(llamadasAlGuardar);
      },
    );

    it.each(FALLOS)('%s: no se borran los eventos de Google que ya había', async (_caso, fallo) => {
      registros();
      db.cargar({
        ...Object.fromEntries(
          ['User', 'Apartment', 'UserApartment', 'AvailabilityFreeSlot', 'GoogleCalendarConnection', 'Task', 'TaskAssignment'].map(
            (modelo) => [modelo, db.filasDe(modelo)],
          ),
        ),
        GoogleBusyBlock: [
          {
            id: 'ya-sincronizado',
            user_id: ANA,
            event_date: new Date('2026-11-05T00:00:00.000Z'),
            start_at: new Date('2026-11-05T15:00:00.000Z'),
            end_at: new Date('2026-11-05T16:00:00.000Z'),
            title: 'Dentista',
          },
        ],
      });
      simularGoogle({ fallo });

      await sincronizar('2026-11-02', '2026-11-09');

      expect(db.filasDe('GoogleBusyBlock').map((b) => b.id)).toEqual(['ya-sincronizado']);
    });

    it('con el permiso revocado del todo (invalid_grant), desconecta Google y lo dice en la respuesta', async () => {
      registros();
      simularGoogle({ fallo: { en: 'token', status: 400, cuerpo: { error: 'invalid_grant' } } });

      const { body } = await sincronizar('2026-11-02', '2026-11-09').expect(201);

      expect(body).toEqual({ blocks: [], connected: false });
      expect(db.filasDe('GoogleCalendarConnection')).toHaveLength(0);
      expect(franjasGuardadas(ANA)).toEqual(['thursday 540-780']);
    });
  });
});
