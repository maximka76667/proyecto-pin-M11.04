import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { crearPrismaEnMemoria } from '../../test/prisma-en-memoria';
import { AuthService, CALLBACK_NOT_ALLOWED, EXCHANGE_INVALID } from './auth.service';

// Auditoría (Fase 8) · el login con Google no pone la sesión en la URL: vuelve a la app con un
// código que solo se canjea con el verifier que la app guardó al empezar (POST /auth/exchange).
// Además, cada código vale UNA sola vez (tabla AuthExchangeUse): quien consiguiera el código y el
// verifier (un registro, otra app con el mismo esquema) no podría abrir una segunda sesión.
// Y en Expo Go solo se vuelve a hosts de este ordenador o de la red local: si valiera cualquiera,
// un servidor de Expo ajeno recibiría el código de otra persona.
// Con el Prisma en memoria (la clave primaria de AuthExchangeUse decide el segundo canje).

const db = crearPrismaEnMemoria();

const CONFIG: Record<string, string> = {
  JWT_SECRET: 'clave-jwt-de-pruebas',
  GOOGLE_CLIENT_ID: 'cliente-google',
  GOOGLE_CLIENT_SECRET: 'secreto-google',
  GOOGLE_AUTH_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
  FRONTEND_URL: 'http://localhost:8081',
};

const SOLO_DATE = {
  doNotFake: [
    'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
    'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
    'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
  ],
} as const;

describe('Login con Google · canje del código (POST /auth/exchange)', () => {
  let auth: AuthService;
  let config: Record<string, string>;
  const fetchOriginal = global.fetch;

  beforeEach(() => {
    db.cargar({ User: [], AuthSession: [], AuthExchangeUse: [] });
    config = { ...CONFIG };
    auth = new AuthService(
      db.prisma as never,
      { get: (clave: string) => config[clave], getOrThrow: (clave: string) => config[clave] } as never,
      {} as never,
    );
    // Google confirma a esta persona
    global.fetch = jest.fn(async (url: string) =>
      String(url).includes('oauth2.googleapis.com/token')
        ? new Response(JSON.stringify({ access_token: 'acceso-google' }), { status: 200 })
        : new Response(
            JSON.stringify({ sub: 'google-ana', email: 'ana@gmail.com', name: 'Ana', email_verified: true }),
            { status: 200 },
          ),
    ) as typeof fetch;
  });

  afterEach(() => {
    global.fetch = fetchOriginal;
    jest.useRealTimers();
  });

  // Hasta el callback: devuelve el código de la URL y el verifier que guardó la app
  async function volverDeGoogle(callbackUri = 'http://localhost:8081/auth') {
    const { url, verifier } = auth.googleAuthorizationUrl(callbackUri);
    const state = new URL(url).searchParams.get('state')!;
    const { code } = await auth.googleCallback('codigo-de-google', state);
    return { code, verifier };
  }

  it('el código con su verifier da una sesión', async () => {
    const { code, verifier } = await volverDeGoogle();

    const { token } = await auth.exchange(code, verifier);

    expect(await auth.userIdForToken(token)).toBe(db.filasDe('User')[0].id);
  });

  it('el mismo código no vale una segunda vez, aunque se tenga el verifier', async () => {
    const { code, verifier } = await volverDeGoogle();
    await auth.exchange(code, verifier);

    await expect(auth.exchange(code, verifier)).rejects.toThrow(
      new UnauthorizedException(EXCHANGE_INVALID),
    );
    expect(db.filasDe('AuthSession')).toHaveLength(1);
  });

  it('sin el verifier de la app el código no sirve, y no se gasta', async () => {
    const { code, verifier } = await volverDeGoogle();

    await expect(auth.exchange(code, 'f'.repeat(64))).rejects.toThrow(UnauthorizedException);

    // Quien empezó el login todavía puede entrar con él
    await expect(auth.exchange(code, verifier)).resolves.toHaveProperty('token');
  });

  it('pasados los 2 minutos el código caduca', async () => {
    jest.useFakeTimers({ doNotFake: [...SOLO_DATE.doNotFake], now: new Date('2026-12-14T10:00:00.000Z') });
    const { code, verifier } = await volverDeGoogle();

    jest.setSystemTime(new Date('2026-12-14T10:02:01.000Z'));

    await expect(auth.exchange(code, verifier)).rejects.toThrow(UnauthorizedException);
  });

  it('al canjear se borran los códigos usados que ya caducaron', async () => {
    db.cargar({
      User: [],
      AuthSession: [],
      AuthExchangeUse: [
        { id: 'e0e0e0e0-0000-4000-8000-000000000001', expires_at: new Date('2020-01-01T00:00:00.000Z') },
      ],
    });
    const { code, verifier } = await volverDeGoogle();

    await auth.exchange(code, verifier);

    const usados = db.filasDe('AuthExchangeUse');
    expect(usados).toHaveLength(1);
    expect(usados[0].id).not.toBe('e0e0e0e0-0000-4000-8000-000000000001');
  });

  describe('vuelta a Expo Go (exp://…/--/auth/google/callback)', () => {
    const expoGo = (host: string) => `exp://${host}/--/auth/google/callback`;
    const NO_PERMITIDA = new BadRequestException(CALLBACK_NOT_ALLOWED);

    it.each(['localhost:8081', '127.0.0.1:8081', '192.168.1.133:8081', '10.0.0.7:8081', '172.20.4.2:8081'])(
      'acepta %s (este ordenador o la red local)',
      (host) => {
        expect(() => auth.googleAuthorizationUrl(expoGo(host))).not.toThrow();
      },
    );

    it.each([
      ['un túnel de otra persona', 'abc-anonimo.exp.direct'],
      ['una IP pública', '8.8.8.8:8081'],
      ['una IP fuera del rango privado 172.16-31', '172.32.0.1:8081'],
      ['una IP con un octeto imposible', '192.168.1.300:8081'],
      ['un usuario en la URL', 'atacante@192.168.1.5:8081'],
    ])('rechaza %s', (_caso, host) => {
      expect(() => auth.googleAuthorizationUrl(expoGo(host))).toThrow(NO_PERMITIDA);
    });

    it('rechaza otra ruta o parámetros añadidos', () => {
      expect(() => auth.googleAuthorizationUrl('exp://192.168.1.5:8081/otra/--/auth/google/callback')).toThrow(
        NO_PERMITIDA,
      );
      expect(() => auth.googleAuthorizationUrl(`${expoGo('192.168.1.5:8081')}?x=1`)).toThrow(NO_PERMITIDA);
    });

    it('un túnel concreto vale si está en EXPO_GO_HOSTS', () => {
      config.EXPO_GO_HOSTS = 'mi-tunel.exp.direct, otro.exp.direct';

      expect(() => auth.googleAuthorizationUrl(expoGo('mi-tunel.exp.direct'))).not.toThrow();
      expect(() => auth.googleAuthorizationUrl(expoGo('abc-anonimo.exp.direct'))).toThrow(NO_PERMITIDA);
    });
  });
});
