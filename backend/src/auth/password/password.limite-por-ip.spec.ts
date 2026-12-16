import request from 'supertest';
import { CORREO, correosDe, crearApp, sembrar, type Contexto } from '../../../test/cambio-correo';

// Auditoría del 16-12 (C2, decidido por Unai): el límite de registro, «¿Has olvidado tu
// contraseña?» y reset contaba solo por correo. Un desconocido que supiera tu correo lo agotaba
// y te dejaba sin poder recuperar la contraseña ni registrarte mientras repitiera. Ahora cuenta
// por correo + IP: el intruso se bloquea a sí mismo y el dueño, desde su IP, sigue pudiendo.
// Por HTTP, con la app y los limitadores de verdad y el Prisma en memoria. La IP llega en
// X-Forwarded-For, como detrás del proxy del despliegue (TRUST_PROXY_HOPS=1)

const IP_INTRUSO = '203.0.113.66';
const IP_DUENO = '198.51.100.7';

let contexto: Contexto;

beforeEach(async () => {
  await sembrar();
  contexto = await crearApp();
  contexto.app.getHttpAdapter().getInstance().set('trust proxy', 1);
});

afterEach(async () => {
  await contexto.app.close();
});

const desde = (ip: string, ruta: string, cuerpo: object) =>
  request(contexto.app.getHttpServer()).post(ruta).set('X-Forwarded-For', ip).send(cuerpo);

// Deja que terminen los envíos que la recuperación lanza sin esperar (requestReset)
const sinPendientes = () => new Promise((resolver) => setImmediate(resolver));

describe('¿Has olvidado tu contraseña? (5 cada 15 minutos)', () => {
  it('el intruso agota su límite, pero el dueño, desde su IP, sigue pudiendo pedir el código', async () => {
    for (let intento = 0; intento < 5; intento++) {
      await desde(IP_INTRUSO, '/auth/forgot-password', { email: CORREO.alex }).expect(200);
    }
    await desde(IP_INTRUSO, '/auth/forgot-password', { email: CORREO.alex }).expect(429);

    await desde(IP_DUENO, '/auth/forgot-password', { email: CORREO.alex }).expect(200);
  });

  it('desde otra IP no se mandan más códigos: la espera de 60 s sigue siendo por cuenta', async () => {
    await desde(IP_INTRUSO, '/auth/forgot-password', { email: CORREO.alex }).expect(200);
    await sinPendientes();
    await desde(IP_DUENO, '/auth/forgot-password', { email: CORREO.alex }).expect(200);
    await sinPendientes();

    // Solo el primero llega al buzón: cambiar de IP no sirve para llenarlo
    expect(correosDe('sendPasswordResetCode')).toHaveLength(1);
  });

  it('desde la misma IP, el sexto intento da 429 aunque el correo vaya con otras mayúsculas', async () => {
    for (let intento = 0; intento < 5; intento++) {
      await desde(IP_INTRUSO, '/auth/forgot-password', { email: CORREO.alex }).expect(200);
    }
    await desde(IP_INTRUSO, '/auth/forgot-password', { email: ' ALEX@ejemplo.com ' }).expect(429);
  });
});

describe('restablecer con el código (10 cada 15 minutos)', () => {
  const codigoMalo = { email: CORREO.alex, code: '00000000', new_password: 'OtraClave1234' };

  it('los códigos malos del intruso no dejan al dueño sin poder probar el suyo', async () => {
    for (let intento = 0; intento < 10; intento++) {
      await desde(IP_INTRUSO, '/auth/reset-password', codigoMalo).expect(400);
    }
    await desde(IP_INTRUSO, '/auth/reset-password', codigoMalo).expect(429);

    // 400 y no 429: el dueño llega a probar el código (aquí no hay ninguno pedido)
    await desde(IP_DUENO, '/auth/reset-password', codigoMalo).expect(400);
  });
});

describe('registrarse (5 cada 15 minutos)', () => {
  const registro = {
    email: CORREO.hugo,
    password: 'Clave1234',
    full_name: 'Hugo Sanz',
  };

  it('quien registra un correo ajeno una y otra vez no impide que su dueño se registre', async () => {
    for (let intento = 0; intento < 5; intento++) {
      await desde(IP_INTRUSO, '/auth/register', registro).expect(201);
    }
    await desde(IP_INTRUSO, '/auth/register', registro).expect(429);

    await desde(IP_DUENO, '/auth/register', registro).expect(201);
  });
});
