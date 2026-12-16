import request from 'supertest';
import {
  ALEX,
  BEA,
  CONTRASENA,
  CORREO,
  confirmar,
  correoDe,
  correosDe,
  crearApp,
  db,
  enlaceEnviado,
  fila,
  MENSAJES,
  mensajes,
  paginaConfirmar,
  pedirCambio,
  sembrar,
  sesionDe,
  type Contexto,
} from '../../../test/cambio-correo';

// Cambio de correo, segundo paso: GET /auth/confirm-email-change?token=… lo abre el enlace del
// correo, en el navegador, y solo enseña un botón; el POST de ese botón es lo que cambia el correo
// (los escáneres de correo abren los enlaces solos). Por HTTP, con la app de verdad y el Prisma en
// memoria; cada test pide antes el cambio por la ruta de verdad.

const NUEVO = 'nuevo@ejemplo.com';
const CODIGO_DE_ALEX = 'c0d10000-0000-4000-8000-0000000000a1';

let contexto: Contexto;
let tokenAlex: string;

beforeEach(async () => {
  await sembrar({
    // Un código de recuperación pendiente, que se mandó al correo antiguo
    PasswordResetCode: [
      {
        id: CODIGO_DE_ALEX,
        user_id: ALEX,
        code_hash: 'hash-del-codigo',
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        created_at: new Date(),
      },
    ],
  });
  contexto = await crearApp();
  tokenAlex = await sesionDe(contexto, ALEX);
});

afterEach(async () => {
  await contexto.app.close();
});

// Pide el cambio a NUEVO (o al correo que se diga) y devuelve el token del enlace mandado
async function pedir(correo = NUEVO) {
  await pedirCambio(contexto, tokenAlex, { new_email: correo, current_password: CONTRASENA }).expect(200);
  return enlaceEnviado().token;
}

const pendiente = () => db.filasDe('EmailChangeToken')[0];
// El aviso al correo antiguo lleva el enlace «No he sido yo»
const ENLACE_DESHACER = expect.stringMatching(
  /^http:\/\/api\.jomis\.test\/auth\/revert-email-change\?token=[0-9a-f]{64}$/,
);
const avisos = () => correosDe('sendEmailChangedNotice');
const login = (email: string) =>
  request(contexto.app.getHttpServer()).post('/auth/login').send({ email, password: CONTRASENA });

describe('abrir el enlace no cambia nada (por los escáneres de correo)', () => {
  it('enseña la pregunta y un formulario con el botón, que manda el token por POST', async () => {
    const token = await pedir();

    const pagina = await paginaConfirmar(contexto, token).expect(200);

    expect(pagina.headers['content-type']).toMatch(/text\/html/);
    expect(pagina.text).toContain(MENSAJES.confirmar.pregunta);
    expect(pagina.text).toMatch(/<form method="post" action="confirm-email-change"/);
    expect(pagina.text).toContain(`<input type="hidden" name="token" value="${token}">`);
    expect(pagina.text).toContain(MENSAJES.confirmar.boton);
  });

  it('abrirlo varias veces no cambia el correo, no gasta el enlace y no avisa a nadie', async () => {
    const token = await pedir();
    const antes = { ...fila('User', ALEX)! };

    for (let vez = 0; vez < 3; vez += 1) await paginaConfirmar(contexto, token).expect(200);

    expect(fila('User', ALEX)).toEqual(antes);
    expect(pendiente().consumed_at).toBeNull();
    expect(avisos()).toHaveLength(0);
  });

  it('después de abrirlo, el botón sigue funcionando', async () => {
    const token = await pedir();
    await paginaConfirmar(contexto, token).expect(200);

    await confirmar(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(NUEVO);
  });

  it('un enlace ya usado dice que ya se ha usado, sin botón', async () => {
    const token = await pedir();
    await confirmar(contexto, token).expect(200);

    const pagina = await paginaConfirmar(contexto, token).expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.usado);
    expect(pagina.text).not.toContain('<form');
  });

  it('un token con HTML no se pinta en la página', async () => {
    await pedir();

    const pagina = await paginaConfirmar(contexto, '"><script>alert(1)</script>').expect(200);

    expect(pagina.text).not.toContain('<script>');
    expect(pagina.text).not.toContain('<form');
    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
  });

  it.each([
    ['un token inventado', 'f'.repeat(64)],
    ['un token vacío', ''],
  ])('con %s: «no es válido» y sin botón', async (_caso, token) => {
    await pedir();

    const pagina = await paginaConfirmar(contexto, token).expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    expect(pagina.text).not.toContain('<form');
  });
});

describe('pulsar el botón del enlace', () => {
  it('responde una página HTML que confirma el cambio', async () => {
    const token = await pedir();

    const respuesta = await confirmar(contexto, token).expect(200);

    expect(respuesta.headers['content-type']).toMatch(/text\/html/);
    expect(respuesta.text).toContain(MENSAJES.pagina.cambiado);
    expect(respuesta.text).not.toContain(token);
  });

  it('cambia el correo de Alex al nuevo y lo da por verificado', async () => {
    const token = await pedir();
    const verificadoAntes = fila('User', ALEX)!.email_verified_at as Date;

    await confirmar(contexto, token).expect(200);

    const alex = fila('User', ALEX)!;
    expect(alex.email).toBe(NUEVO);
    expect(alex.email_verified_at).toBeInstanceOf(Date);
    expect((alex.email_verified_at as Date).getTime()).toBeGreaterThan(verificadoAntes.getTime());
  });

  it('no toca nada más de la cuenta: nombre, contraseña y Google siguen igual', async () => {
    const antes = { ...fila('User', ALEX)! };
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    const despues = fila('User', ALEX)!;
    for (const campo of ['full_name', 'password_hash', 'google_subject', 'avatar_url', 'is_landlord']) {
      expect(despues[campo]).toEqual(antes[campo]);
    }
  });

  it('marca el enlace como usado', async () => {
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    expect(pendiente().consumed_at).toBeInstanceOf(Date);
  });

  it('avisa una sola vez al correo ANTIGUO de que ha cambiado, con el nuevo', async () => {
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    expect(avisos()).toHaveLength(1);
    expect(avisos()[0].args).toEqual([CORREO.alex, NUEVO, ENLACE_DESHACER]);
  });

  it('desde entonces se entra con el correo nuevo y no con el antiguo', async () => {
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    const conNuevo = await login(NUEVO).expect(201);
    expect(conNuevo.body.user).toMatchObject({ id: ALEX, email: NUEVO });
    const conAntiguo = await login(CORREO.alex).expect(401);
    expect(mensajes(conAntiguo.body)).toEqual([MENSAJES.credenciales]);
  });

  it('no cierra la sesión abierta: sigue valiendo y ya enseña el correo nuevo', async () => {
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    const yo = await request(contexto.app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenAlex}`)
      .expect(200);
    expect(yo.body.email).toBe(NUEVO);
  });

  it('borra los códigos de recuperación pendientes, que se mandaron al correo antiguo', async () => {
    const token = await pedir();
    expect(db.filasDe('PasswordResetCode')).toHaveLength(1);

    await confirmar(contexto, token).expect(200);

    expect(db.filasDe('PasswordResetCode')).toHaveLength(0);
  });

  it('a las demás cuentas no les pasa nada', async () => {
    const bea = { ...fila('User', BEA)! };
    const token = await pedir();

    await confirmar(contexto, token).expect(200);

    expect(fila('User', BEA)).toEqual(bea);
  });

  it('funciona sin sesión: el botón se pulsa en el navegador, sin token de la app', async () => {
    const token = await pedir();

    // confirmar() no manda cabecera Authorization
    await confirmar(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(NUEVO);
  });
});

describe('enlaces que no valen: el correo no cambia y no se avisa a nadie', () => {
  it('el mismo enlace dos veces: la segunda dice que ya se ha usado y no hace nada', async () => {
    const token = await pedir();
    await confirmar(contexto, token).expect(200);
    const tras = { ...fila('User', ALEX)! };

    const respuesta = await confirmar(contexto, token).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.usado);
    expect(respuesta.text).not.toContain(MENSAJES.pagina.cambiado);
    expect(fila('User', ALEX)).toEqual(tras);
    expect(avisos()).toHaveLength(1);
  });

  it.each([
    ['un token inventado', 'f'.repeat(64)],
    ['un token con forma rara', "'; DROP TABLE users; --"],
  ])('%s: «no es válido o ha caducado»', async (_caso, token) => {
    await pedir();

    const respuesta = await confirmar(contexto, token).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(pendiente().consumed_at).toBeNull();
    expect(avisos()).toHaveLength(0);
  });

  it('sin ?token en la dirección: «no es válido o ha caducado»', async () => {
    await pedir();

    const respuesta = await paginaConfirmar(contexto).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.invalido);
    expect(respuesta.text).not.toContain('<form');
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('el hash guardado no sirve como token: hay que tener el del enlace', async () => {
    await pedir();

    const respuesta = await confirmar(contexto, pendiente().token_hash as string).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('un enlace caducado no cambia nada', async () => {
    const token = await pedir();
    pendiente().expires_at = new Date(Date.now() - 1000);

    const respuesta = await confirmar(contexto, token).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(pendiente().consumed_at).toBeNull();
    expect(avisos()).toHaveLength(0);
  });

  it('un enlace al que le queda un minuto todavía vale', async () => {
    const token = await pedir();
    pendiente().expires_at = new Date(Date.now() + 60_000);

    await confirmar(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(NUEVO);
  });

  it('pedir otro cambio anula el primer enlace: el primero no vale y el segundo sí', async () => {
    const primero = await pedir('primero@ejemplo.com');
    const segundo = await pedir('segundo@ejemplo.com');

    const conPrimero = await confirmar(contexto, primero).expect(200);
    expect(conPrimero.text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(CORREO.alex);

    await confirmar(contexto, segundo).expect(200);
    expect(correoDe(ALEX)).toBe('segundo@ejemplo.com');
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0].args).toEqual([CORREO.alex, 'segundo@ejemplo.com', ENLACE_DESHACER]);
  });

  it('si otra cuenta se queda el correo mientras tanto, no se cambia y se dice en la página', async () => {
    const token = await pedir();
    // Alguien se registra con ese correo entre la petición y el clic
    db.filasDe('User').push({
      ...fila('User', BEA)!,
      id: 'e0e00000-0000-4000-8000-0000000000e0',
      email: NUEVO,
      full_name: 'Otra Persona',
    });

    const respuesta = await confirmar(contexto, token).expect(200);

    expect(respuesta.text).toContain(MENSAJES.pagina.ocupado);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(db.filasDe('User').filter((u) => u.email === NUEVO)).toHaveLength(1);
    expect(avisos()).toHaveLength(0);
  });

  it('con el enlace de otra persona no se toca la cuenta propia', async () => {
    const tokenBea = await sesionDe(contexto, BEA);
    await pedirCambio(contexto, tokenBea, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);
    const enlaceDeBea = enlaceEnviado().token;

    await confirmar(contexto, enlaceDeBea).expect(200);

    expect(correoDe(BEA)).toBe(NUEVO);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });
});

describe('una caída a mitad no deja nada a medias', () => {
  it('si falla el último paso, el correo sigue siendo el antiguo, el enlace sigue sin usar y no hay aviso', async () => {
    const token = await pedir();
    // Simula que la base de datos falla al borrar los códigos de recuperación, el último paso
    // de la transacción, cuando el correo ya se ha escrito
    db.alTocar((modelo) => {
      if (modelo === 'PasswordResetCode') throw new Error('se ha caído la base de datos');
    });

    await confirmar(contexto, token).expect(500);
    db.alTocar(undefined);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(pendiente().consumed_at).toBeNull();
    expect(db.filasDe('PasswordResetCode')).toHaveLength(1);
    expect(db.filasDe('EmailRevertToken')).toHaveLength(0);
    expect(avisos()).toHaveLength(0);
    // Y el enlace se puede volver a usar cuando la base de datos vuelve
    await confirmar(contexto, token).expect(200);
    expect(correoDe(ALEX)).toBe(NUEVO);
  });
});

describe('el recorrido completo', () => {
  it('pedir, confirmar y volver a cambiar desde el correo nuevo', async () => {
    await confirmar(contexto, await pedir()).expect(200);
    expect(correoDe(ALEX)).toBe(NUEVO);

    await confirmar(contexto, await pedir('otro@ejemplo.com')).expect(200);

    expect(correoDe(ALEX)).toBe('otro@ejemplo.com');
    expect(avisos().map((a) => a.args)).toEqual([
      [CORREO.alex, NUEVO, ENLACE_DESHACER],
      [NUEVO, 'otro@ejemplo.com', ENLACE_DESHACER],
    ]);
    // Los correos que ha dejado quedan reservados mientras se puedan recuperar con «No he sido yo»:
    // a Bea se le responde lo de siempre (H51), pero no se le guarda ningún enlace
    const tokenBea = await sesionDe(contexto, BEA);
    await pedirCambio(contexto, tokenBea, { new_email: CORREO.alex, current_password: CONTRASENA }).expect(200);
    await pedirCambio(contexto, tokenBea, { new_email: NUEVO, current_password: CONTRASENA }).expect(200);
    expect(db.filasDe('EmailChangeToken').filter((t) => t.user_id === BEA)).toHaveLength(0);
  });
});
