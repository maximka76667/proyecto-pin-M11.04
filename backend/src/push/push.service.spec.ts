import { crearPrismaEnMemoria } from '../../test/prisma-en-memoria';
import { PushService } from './push.service';

// Auditoría del 12-12 · tope de móviles por cuenta. Sin tope, una cuenta podía registrar miles de
// tokens inventados y cada aviso suyo se convertía en miles de envíos a Expo. Se quedan los 10
// últimos registrados, y volver a iniciar sesión en un móvil lo pone el primero. Con el Prisma en
// memoria; el reloj se mueve un segundo en cada registro para que el orden no dependa del azar.

const db = crearPrismaEnMemoria();

const ANA = 'a1a1a1a1-1111-4111-8111-111111111111';
const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';

const usuario = (id: string, full_name: string) => ({
  id,
  email: `${full_name.toLowerCase()}@ejemplo.com`,
  full_name,
  is_landlord: false,
  password_hash: null,
  google_subject: null,
});

// Solo se falsea Date: las promesas del Prisma en memoria siguen funcionando
const SOLO_DATE = {
  doNotFake: [
    'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
    'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
    'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
  ],
} as const;

const token = (n: number) => `ExponentPushToken[movil-${n}]`;
const tokensDe = (id: string) =>
  db
    .filasDe('PushToken')
    .filter((fila) => fila.user_id === id)
    .map((fila) => fila.token as string)
    .sort();

describe('Push · tope de 10 móviles por cuenta', () => {
  let push: PushService;
  let ahora: number;

  beforeEach(() => {
    db.cargar({ User: [usuario(ANA, 'Ana'), usuario(BETO, 'Beto')], PushToken: [] });
    push = new PushService(db.prisma as never);
    ahora = new Date('2026-12-14T10:00:00.000Z').getTime();
    jest.useFakeTimers({ doNotFake: [...SOLO_DATE.doNotFake], now: ahora });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function registrar(id: string, n: number) {
    ahora += 1000;
    jest.setSystemTime(ahora);
    await push.registrar(id, token(n));
  }

  it('con 10 móviles o menos se guardan todos', async () => {
    for (let n = 1; n <= 10; n++) await registrar(ANA, n);

    expect(tokensDe(ANA)).toHaveLength(10);
  });

  it('al registrar el 11.º y el 12.º se quedan los 10 últimos', async () => {
    for (let n = 1; n <= 12; n++) await registrar(ANA, n);

    const esperados = Array.from({ length: 10 }, (_, i) => token(i + 3)).sort();
    expect(tokensDe(ANA)).toEqual(esperados);
  });

  it('volver a iniciar sesión en un móvil antiguo lo pone el primero y no se borra', async () => {
    for (let n = 1; n <= 10; n++) await registrar(ANA, n);

    await registrar(ANA, 1);
    await registrar(ANA, 11);

    expect(tokensDe(ANA)).toContain(token(1));
    expect(tokensDe(ANA)).not.toContain(token(2));
    expect(tokensDe(ANA)).toHaveLength(10);
  });

  it('el tope es por cuenta: los móviles de Beto no cuentan ni se borran', async () => {
    await registrar(BETO, 100);
    for (let n = 1; n <= 12; n++) await registrar(ANA, n);

    expect(tokensDe(BETO)).toEqual([token(100)]);
    expect(tokensDe(ANA)).toHaveLength(10);
  });

  it('un móvil que inicia sesión con otra cuenta pasa a ella y deja de ser de la anterior', async () => {
    await registrar(ANA, 1);

    await registrar(BETO, 1);

    expect(tokensDe(ANA)).toEqual([]);
    expect(tokensDe(BETO)).toEqual([token(1)]);
  });
});
