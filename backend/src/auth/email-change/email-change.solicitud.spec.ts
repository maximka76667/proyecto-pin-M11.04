import request from 'supertest';
import {
  ALEX,
  BACKEND_URL,
  BEA,
  CONTRASENA,
  CORREO,
  correoDe,
  correos,
  correosDe,
  crearApp,
  db,
  enlaceEnviado,
  estadoCorreo,
  GAEL,
  MENSAJES,
  mensajes,
  pedirCambio,
  sembrar,
  sesionDe,
  sha256,
  type Contexto,
} from '../../../test/cambio-correo';

// Cambio de correo desde "Mi cuenta", primer paso: POST /auth/change-email. Pide la contraseña y
// manda un enlace a la dirección nueva, pero el correo NO cambia hasta pulsarlo (eso se prueba en
// email-change.confirmacion.spec.ts). Por HTTP, con la app de verdad y el Prisma en memoria.

const NUEVO = 'nuevo@ejemplo.com';
const VEINTICUATRO_HORAS = 24 * 60 * 60 * 1000;

let contexto: Contexto;
let tokenAlex: string;

beforeEach(async () => {
  await sembrar();
  contexto = await crearApp();
  tokenAlex = await sesionDe(contexto, ALEX);
});

afterEach(async () => {
  await contexto.app.close();
});

const tokensDeCambio = () => db.filasDe('EmailChangeToken');

// Lo que tiene que seguir igual cuando se rechaza una petición
function nadaHaCambiado() {
  expect(tokensDeCambio()).toHaveLength(0);
  expect(correos).toHaveLength(0);
  expect(correoDe(ALEX)).toBe(CORREO.alex);
}

describe('pedir el cambio con la contraseña correcta', () => {
  it('responde 200 con el aviso de que se ha mandado el enlace', async () => {
    const respuesta = await pedirCambio(contexto, tokenAlex, {
      new_email: NUEVO,
      current_password: CONTRASENA,
    }).expect(200);

    expect(respuesta.body).toEqual({ message: MENSAJES.enviado });
  });

  it('no cambia el correo todavía: se sigue entrando con el de antes', async () => {
    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
    await request(contexto.app.getHttpServer())
      .post('/auth/login')
      .send({ email: CORREO.alex, password: CONTRASENA })
      .expect(201);
    await request(contexto.app.getHttpServer())
      .post('/auth/login')
      .send({ email: NUEVO, password: CONTRASENA })
      .expect(401);
  });

  it('guarda un solo enlace pendiente, de Alex, con el correo nuevo y caducidad de 24 horas', async () => {
    const antes = Date.now();
    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);
    const despues = Date.now();

    expect(tokensDeCambio()).toHaveLength(1);
    const [pendiente] = tokensDeCambio();
    expect(pendiente).toMatchObject({ user_id: ALEX, new_email: NUEVO, consumed_at: null });
    const caduca = (pendiente.expires_at as Date).getTime();
    expect(caduca).toBeGreaterThanOrEqual(antes + VEINTICUATRO_HORAS - 60_000);
    expect(caduca).toBeLessThanOrEqual(despues + VEINTICUATRO_HORAS + 60_000);
  });

  it('manda un único correo, a la dirección NUEVA, con el enlace al backend', async () => {
    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);

    expect(correos).toHaveLength(1);
    const { para, enlace, token } = enlaceEnviado();
    expect(para).toBe(NUEVO);
    expect(enlace.startsWith(`${BACKEND_URL}/auth/confirm-email-change?token=`)).toBe(true);
    // 32 bytes aleatorios en hexadecimal
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(correos.some((c) => c.args.includes(CORREO.alex))).toBe(false);
  });

  it('en la base de datos solo queda el hash del token, nunca el token del enlace', async () => {
    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);

    const { token } = enlaceEnviado();
    const [pendiente] = tokensDeCambio();
    expect(pendiente.token_hash).toBe(sha256(token));
    // En ninguna tabla aparece el token en claro
    for (const modelo of ['EmailChangeToken', 'User', 'AuthSession', 'EmailVerificationToken']) {
      expect(JSON.stringify(db.filasDe(modelo))).not.toContain(token);
    }
  });

  it('normaliza el correo nuevo: sin espacios y en minúsculas', async () => {
    await pedirCambio(contexto, tokenAlex, {
      new_email: '  Nuevo@Ejemplo.COM  ',
      current_password: CONTRASENA,
    }).expect(200);

    expect(tokensDeCambio()[0].new_email).toBe(NUEVO);
    expect(enlaceEnviado().para).toBe(NUEVO);
  });

  it('pedir otro cambio anula el anterior: queda solo el último correo pedido', async () => {
    await pedirCambio(contexto, tokenAlex, { new_email: 'primero@ejemplo.com', current_password: CONTRASENA }).expect(200);
    await pedirCambio(contexto, tokenAlex, { new_email: 'segundo@ejemplo.com', current_password: CONTRASENA }).expect(200);

    expect(tokensDeCambio()).toHaveLength(1);
    expect(tokensDeCambio()[0].new_email).toBe('segundo@ejemplo.com');
    expect(tokensDeCambio()[0].token_hash).toBe(sha256(enlaceEnviado().token));
  });

  it('si Gmail falla, la petición no falla: el enlace queda guardado igualmente', async () => {
    estadoCorreo.respuesta = false;

    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);

    expect(tokensDeCambio()).toHaveLength(1);
  });

  it('el enlace es de quien tiene la sesión, no de nadie más', async () => {
    const tokenBea = await sesionDe(contexto, BEA);

    await pedirCambio(contexto, tokenBea, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);

    expect(tokensDeCambio()).toHaveLength(1);
    expect(tokensDeCambio()[0].user_id).toBe(BEA);
  });
});

describe('peticiones rechazadas: no se guarda nada ni se manda ningún correo', () => {
  it('contraseña incorrecta: 400 (no 401) y la sesión sigue abierta', async () => {
    const respuesta = await pedirCambio(contexto, tokenAlex, {
      new_email: NUEVO,
      current_password: 'Clave9999',
    }).expect(400);

    expect(mensajes(respuesta.body)).toEqual([MENSAJES.contrasenaMal]);
    nadaHaCambiado();
    // Un 401 haría que la app cerrase la sesión: el mismo token tiene que seguir valiendo
    await request(contexto.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenAlex}`)
      .expect(200);
  });

  it('cuenta de Google: 400, porque su correo es el de Google', async () => {
    const tokenGael = await sesionDe(contexto, GAEL);

    const respuesta = await pedirCambio(contexto, tokenGael, {
      new_email: NUEVO,
      current_password: CONTRASENA,
    }).expect(400);

    expect(mensajes(respuesta.body)).toEqual([MENSAJES.google]);
    expect(correoDe(GAEL)).toBe(CORREO.gael);
    nadaHaCambiado();
  });

  it.each([CORREO.alex, 'ALEX@Ejemplo.com', '  alex@ejemplo.com '])(
    'el mismo correo que ya tiene (%p): 400',
    async (mismo) => {
      const respuesta = await pedirCambio(contexto, tokenAlex, {
        new_email: mismo,
        current_password: CONTRASENA,
      }).expect(400);

      expect(mensajes(respuesta.body)).toEqual([MENSAJES.mismo]);
      nadaHaCambiado();
    },
  );

  // H51: si el correo ya es de otra cuenta, la respuesta es la misma que si se hubiera mandado
  // el enlace, para no revelar qué correos tienen cuenta. No se guarda ningún enlace y a esa
  // dirección le llega un aviso (sin enlaces). Una cuenta registrada SIN verificar no cuenta como
  // ocupada (igual que en el registro): si no, quien registrase un correo ajeno impediría a su
  // dueño ponérselo
  it.each([
    ['de una cuenta verificada', CORREO.bea, CORREO.bea],
    ['de una cuenta de Google', CORREO.gael, CORREO.gael],
    ['de otra cuenta, escrito en mayúsculas', 'BEA@EJEMPLO.COM', CORREO.bea],
  ])('un correo %s: la misma respuesta, sin enlace, y un aviso a esa dirección', async (_caso, ocupado, aviso) => {
    const respuesta = await pedirCambio(contexto, tokenAlex, {
      new_email: ocupado,
      current_password: CONTRASENA,
    }).expect(200);

    expect(respuesta.body).toEqual({ message: MENSAJES.enviado });
    expect(tokensDeCambio()).toHaveLength(0);
    expect(correos).toEqual([{ metodo: 'sendEmailChangeTakenNotice', args: [aviso] }]);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('un correo de una cuenta registrada sin verificar sí se puede pedir: 200', async () => {
    await pedirCambio(contexto, tokenAlex, {
      new_email: CORREO.hugo,
      current_password: CONTRASENA,
    }).expect(200);

    expect(tokensDeCambio()).toEqual([expect.objectContaining({ user_id: ALEX, new_email: CORREO.hugo })]);
  });

  it('con contraseña incorrecta no se dice si el correo está ocupado', async () => {
    const respuesta = await pedirCambio(contexto, tokenAlex, {
      new_email: CORREO.bea,
      current_password: 'Clave9999',
    }).expect(400);

    expect(mensajes(respuesta.body)).toEqual([MENSAJES.contrasenaMal]);
    nadaHaCambiado();
  });

  // 64 caracteres antes de la @ (el máximo de un correo) y un dominio que llega a 255 en total
  const correoDe255 = `${'a'.repeat(64)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.eeeeeee`;

  it.each([
    ['sin correo nuevo', { current_password: CONTRASENA }, MENSAJES.obligatorio],
    ['con el correo vacío', { new_email: '', current_password: CONTRASENA }, MENSAJES.obligatorio],
    ['con el correo a null', { new_email: null, current_password: CONTRASENA }, MENSAJES.obligatorio],
    ['con un correo sin @', { new_email: 'no-es-un-correo', current_password: CONTRASENA }, MENSAJES.invalido],
    ['con un correo sin dominio', { new_email: 'alex@', current_password: CONTRASENA }, MENSAJES.invalido],
    ['con un correo con espacios dentro', { new_email: 'al ex@ejemplo.com', current_password: CONTRASENA }, MENSAJES.invalido],
    ['con un correo de 255 caracteres', { new_email: correoDe255, current_password: CONTRASENA }, MENSAJES.largo],
    ['con el correo como número', { new_email: 12345, current_password: CONTRASENA }, MENSAJES.obligatorio],
    ['sin contraseña', { new_email: NUEVO }, MENSAJES.obligatorio],
    ['con la contraseña vacía', { new_email: NUEVO, current_password: '' }, MENSAJES.obligatorio],
    ['con una contraseña de 257 bytes', { new_email: NUEVO, current_password: 'a'.repeat(257) }, MENSAJES.contrasenaLarga],
    ['con el campo «email» de la ruta antigua', { email: NUEVO, new_email: NUEVO, current_password: CONTRASENA }, 'No se admite el campo «email»'],
    ['con un user_id en el cuerpo', { user_id: BEA, new_email: NUEVO, current_password: CONTRASENA }, 'No se admite el campo «user_id»'],
  ])('%s: 400 con el mensaje del campo', async (_caso, cuerpo, mensaje) => {
    const respuesta = await pedirCambio(contexto, tokenAlex, cuerpo).expect(400);

    expect(mensajes(respuesta.body)).toContain(mensaje);
    nadaHaCambiado();
  });

  it('un correo de 254 caracteres sí pasa la validación de largo', async () => {
    const correoDe254 = `${'a'.repeat(64)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.eeeeee`;
    expect(correoDe254).toHaveLength(254);

    const respuesta = await pedirCambio(contexto, tokenAlex, {
      new_email: correoDe254,
      current_password: CONTRASENA,
    });

    expect(mensajes(respuesta.body)).not.toContain(MENSAJES.largo);
  });

  it('con un token inventado: 401 de sesión caducada', async () => {
    const respuesta = await pedirCambio(contexto, 'token-inventado', {
      new_email: NUEVO,
      current_password: CONTRASENA,
    }).expect(401);

    expect(mensajes(respuesta.body)).toEqual([MENSAJES.sesionCaducada]);
    nadaHaCambiado();
  });

  it('con la sesión cerrada: 401, aunque el token fuera bueno', async () => {
    await request(contexto.app.getHttpServer())
      .post('/auth/logout')
      .set('Authorization', `Bearer ${tokenAlex}`)
      .expect(201);

    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(401);

    nadaHaCambiado();
  });
});

describe('límite de intentos', () => {
  it('tras 5 intentos en 15 minutos, el sexto da 429 aunque la contraseña sea la buena', async () => {
    for (let intento = 0; intento < 5; intento += 1) {
      await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: 'Clave9999' }).expect(400);
    }

    await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: CONTRASENA }).expect(429);

    nadaHaCambiado();
  });

  it('el límite es por usuario: lo que gasta Alex no frena a Bea', async () => {
    for (let intento = 0; intento < 5; intento += 1) {
      await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: 'Clave9999' }).expect(400);
    }
    const tokenBea = await sesionDe(contexto, BEA);

    await pedirCambio(contexto, tokenBea, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);
  });

  it('una segunda sesión de Alex no se salta el límite', async () => {
    for (let intento = 0; intento < 5; intento += 1) {
      await pedirCambio(contexto, tokenAlex, { new_email: NUEVO, current_password: 'Clave9999' }).expect(400);
    }
    const otroDispositivo = await sesionDe(contexto, ALEX);

    await pedirCambio(contexto, otroDispositivo, { new_email: NUEVO, current_password: CONTRASENA }).expect(429);
  });
});

describe('la ruta antigua de Editar perfil ya no cambia el correo', () => {
  it('PATCH /users/me con email: 400 y el correo sigue igual', async () => {
    const respuesta = await request(contexto.app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${tokenAlex}`)
      .send({ email: NUEVO })
      .expect(400);

    expect(mensajes(respuesta.body)).toContain('No se admite el campo «email»');
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(correosDe('sendEmailChangeLink')).toHaveLength(0);
  });

  it('PATCH /users/me con nombre y email: 400 y no cambia ni el nombre', async () => {
    await request(contexto.app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${tokenAlex}`)
      .send({ full_name: 'Alex Nuevo', email: NUEVO })
      .expect(400);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(db.filasDe('User').find((u) => u.id === ALEX)?.full_name).toBe('Alex Morgan');
  });
});
