import bcrypt from 'bcrypt';
import request from 'supertest';
import {
  ALEX,
  avisoEnviado,
  BEA,
  CONTRASENA,
  CORREO,
  confirmar,
  correoDe,
  correosDe,
  crearApp,
  db,
  deshacer,
  enlaceEnviado,
  fila,
  MENSAJES,
  mensajes,
  paginaDeshacer,
  pedirCambio,
  sembrar,
  sesionDe,
  sha256,
  type Contexto,
} from '../../../test/cambio-correo';
import { REGISTER_SENT } from '../auth.service';

// "No he sido yo". Eva sabe la contraseña de Alex: entra, le cambia el correo al suyo y lo
// confirma desde su bandeja. A Alex le llega al correo antiguo un aviso con un enlace que:
//  - al abrirlo (GET) solo enseña un botón, porque los escáneres de correo abren los enlaces solos;
//  - al pulsar el botón (POST) le devuelve el correo, cierra todas las sesiones (también la de
//    Eva) e invalida la contraseña, que Eva conoce. Alex entra luego con "¿Has olvidado tu
//    contraseña?", cuyo código ya llega a su correo.
// Mientras el enlace vale (7 días), nadie más puede quedarse con el correo de Alex.

const EVA = 'eva@malvada.com';
const SIETE_DIAS = 7 * 24 * 60 * 60 * 1000;

let contexto: Contexto;
let sesionDeEva: string;
let sesionDeAlex: string;

beforeEach(async () => {
  await sembrar({
    PasswordResetCode: [
      {
        id: 'c0d10000-0000-4000-8000-0000000000a2',
        user_id: ALEX,
        code_hash: 'hash-del-codigo',
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
        attempts: 0,
        created_at: new Date(),
      },
    ],
  });
  contexto = await crearApp();
  // Eva ha entrado con la contraseña de Alex desde su dispositivo; Alex sigue con la suya abierta
  sesionDeEva = await sesionDe(contexto, ALEX);
  sesionDeAlex = await sesionDe(contexto, ALEX);
});

afterEach(async () => {
  await contexto.app.close();
});

// Eva cambia el correo al suyo y lo confirma. Devuelve el token del enlace "No he sido yo"
async function evaCambiaElCorreo(destino = EVA) {
  await pedirCambio(contexto, sesionDeEva, { new_email: destino, current_password: CONTRASENA }).expect(200);
  await confirmar(contexto, enlaceEnviado().token).expect(200);
  return avisoEnviado().token;
}

const reversiones = () => db.filasDe('EmailRevertToken');
const yo = (token: string) =>
  request(contexto.app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${token}`);
const login = (email: string, password = CONTRASENA) =>
  request(contexto.app.getHttpServer()).post('/auth/login').send({ email, password });

describe('el aviso al correo antiguo trae el enlace para deshacer', () => {
  it('al confirmar el cambio, el aviso va al correo antiguo con un enlace de deshacer', async () => {
    await evaCambiaElCorreo();

    const aviso = avisoEnviado();
    expect(aviso.para).toBe(CORREO.alex);
    expect(aviso.nuevo).toBe(EVA);
    expect(aviso.enlace.startsWith('http://api.jomis.test/auth/revert-email-change?token=')).toBe(true);
    expect(aviso.token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('guarda un enlace de deshacer de Alex, con su correo antiguo, solo como hash y por 7 días', async () => {
    const antes = Date.now();
    const token = await evaCambiaElCorreo();

    expect(reversiones()).toHaveLength(1);
    const [reversion] = reversiones();
    expect(reversion).toMatchObject({ user_id: ALEX, old_email: CORREO.alex, consumed_at: null });
    expect(reversion.token_hash).toBe(sha256(token));
    const caduca = (reversion.expires_at as Date).getTime();
    expect(caduca).toBeGreaterThanOrEqual(antes + SIETE_DIAS - 60_000);
    expect(caduca).toBeLessThanOrEqual(Date.now() + SIETE_DIAS + 60_000);
    for (const modelo of ['EmailRevertToken', 'EmailChangeToken', 'User']) {
      expect(JSON.stringify(db.filasDe(modelo))).not.toContain(token);
    }
  });

  it('el enlace de deshacer y el de confirmar son distintos y no se intercambian', async () => {
    await pedirCambio(contexto, sesionDeEva, { new_email: EVA, current_password: CONTRASENA }).expect(200);
    const confirmacion = enlaceEnviado().token;
    await confirmar(contexto, confirmacion).expect(200);
    const reversion = avisoEnviado().token;

    expect(reversion).not.toBe(confirmacion);
    // El de confirmar no sirve para deshacer, ni el de deshacer para confirmar
    expect((await deshacer(contexto, confirmacion).expect(200)).text).toContain(MENSAJES.pagina.invalido);
    expect((await confirmar(contexto, reversion).expect(200)).text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(EVA);
  });
});

describe('abrir el enlace no deshace nada (por los escáneres de correo)', () => {
  it('enseña la pregunta y un formulario con el botón, que manda el token por POST', async () => {
    const token = await evaCambiaElCorreo();

    const pagina = await paginaDeshacer(contexto, token).expect(200);

    expect(pagina.headers['content-type']).toMatch(/text\/html/);
    expect(pagina.text).toContain(MENSAJES.deshacer.pregunta);
    expect(pagina.text).toMatch(/<form method="post" action="revert-email-change"/);
    expect(pagina.text).toContain(`<input type="hidden" name="token" value="${token}">`);
    expect(pagina.text).toContain(MENSAJES.deshacer.boton);
  });

  it('abrirlo varias veces no cambia el correo, ni la contraseña, ni cierra sesiones', async () => {
    const token = await evaCambiaElCorreo();
    const antes = { ...fila('User', ALEX)! };
    const sesiones = db.filasDe('AuthSession').length;

    for (let vez = 0; vez < 3; vez += 1) await paginaDeshacer(contexto, token).expect(200);

    expect(fila('User', ALEX)).toEqual(antes);
    expect(db.filasDe('AuthSession')).toHaveLength(sesiones);
    expect(reversiones()[0].consumed_at).toBeNull();
    await yo(sesionDeEva).expect(200);
  });

  it('después de abrirlo, el botón sigue funcionando', async () => {
    const token = await evaCambiaElCorreo();
    await paginaDeshacer(contexto, token).expect(200);

    await deshacer(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('un token con HTML no se pinta en la página', async () => {
    await evaCambiaElCorreo();

    const pagina = await paginaDeshacer(contexto, '"><script>alert(1)</script>').expect(200);

    expect(pagina.text).not.toContain('<script>');
    expect(pagina.text).not.toContain('<form');
    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
  });

  it.each([
    ['un token inventado', 'f'.repeat(64)],
    ['un token vacío', ''],
  ])('con %s: «no es válido» y sin botón', async (_caso, token) => {
    await evaCambiaElCorreo();

    const pagina = await paginaDeshacer(contexto, token).expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    expect(pagina.text).not.toContain('<form');
  });

  it('sin ?token: «no es válido» y sin botón', async () => {
    const pagina = await paginaDeshacer(contexto).expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    expect(pagina.text).not.toContain('<form');
  });
});

describe('pulsar el botón devuelve la cuenta a Alex', () => {
  it('responde la página de hecho, que explica cómo volver a entrar', async () => {
    const token = await evaCambiaElCorreo();

    const pagina = await deshacer(contexto, token).expect(200);

    expect(pagina.headers['content-type']).toMatch(/text\/html/);
    expect(pagina.text).toContain(MENSAJES.deshacer.hecho);
    expect(pagina.text).toContain(MENSAJES.deshacer.hechoDetalle);
  });

  it('le devuelve su correo, verificado', async () => {
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(fila('User', ALEX)!.email_verified_at).toBeInstanceOf(Date);
  });

  // Auditoría del 12-12: Eva pudo entrar con Google y vincular el suyo a la cuenta de Alex; sin
  // esto seguiría entrando con Google después de deshacer
  it('desvincula la cuenta de Google que hubiera vinculado Eva', async () => {
    const token = await evaCambiaElCorreo();
    db.filasDe('User').find((u) => u.id === ALEX)!.google_subject = 'google-de-eva';

    await deshacer(contexto, token).expect(200);

    expect(fila('User', ALEX)!.google_subject).toBeNull();
  });

  it('la contraseña que conoce Eva deja de valer, con ningún correo', async () => {
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    expect(mensajes((await login(CORREO.alex).expect(401)).body)).toEqual([MENSAJES.credenciales]);
    await login(EVA).expect(401);
  });

  it('la contraseña nueva es un hash bcrypt de verdad (no null), para que la recuperación mande el código', async () => {
    const hashAntes = fila('User', ALEX)!.password_hash as string;
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    const hashDespues = fila('User', ALEX)!.password_hash as string;
    expect(hashDespues).toMatch(/^\$2[aby]\$\d{2}\$/);
    expect(hashDespues).not.toBe(hashAntes);
    expect(await bcrypt.compare(CONTRASENA, hashDespues)).toBe(false);
  });

  it('cierra todas las sesiones de Alex: la de Eva y también la suya', async () => {
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    await yo(sesionDeEva).expect(401);
    await yo(sesionDeAlex).expect(401);
    expect(db.filasDe('AuthSession').filter((s) => s.user_id === ALEX)).toHaveLength(0);
  });

  it('Eva ya no puede hacer nada con su sesión: ni volver a cambiar el correo', async () => {
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    await pedirCambio(contexto, sesionDeEva, { new_email: EVA, current_password: CONTRASENA }).expect(401);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('borra el cambio de correo que Eva tuviera pendiente y los códigos de recuperación', async () => {
    const token = await evaCambiaElCorreo();
    // Eva pide otro cambio, que todavía no ha confirmado
    await pedirCambio(contexto, sesionDeEva, { new_email: 'otra@malvada.com', current_password: CONTRASENA }).expect(200);
    const confirmacionPendiente = enlaceEnviado().token;
    expect(db.filasDe('EmailChangeToken').filter((t) => !t.consumed_at)).toHaveLength(1);

    await deshacer(contexto, token).expect(200);

    expect(db.filasDe('EmailChangeToken').filter((t) => t.user_id === ALEX && !t.consumed_at)).toHaveLength(0);
    expect(db.filasDe('PasswordResetCode')).toHaveLength(0);
    // Y su enlace pendiente ya no vale
    await confirmar(contexto, confirmacionPendiente).expect(200);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('marca el enlace como usado', async () => {
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    expect(reversiones()[0].consumed_at).toBeInstanceOf(Date);
  });

  it('a Bea no le pasa nada: ni su cuenta ni su sesión', async () => {
    const sesionDeBea = await sesionDe(contexto, BEA);
    const bea = { ...fila('User', BEA)! };
    const token = await evaCambiaElCorreo();

    await deshacer(contexto, token).expect(200);

    expect(fila('User', BEA)).toEqual(bea);
    await yo(sesionDeBea).expect(200);
  });

  it('no manda ningún correo a la dirección de Eva', async () => {
    const token = await evaCambiaElCorreo();
    const enviados = correosDe('sendEmailChangeLink').length + correosDe('sendEmailChangedNotice').length;

    await deshacer(contexto, token).expect(200);

    expect(correosDe('sendEmailChangeLink').length + correosDe('sendEmailChangedNotice').length).toBe(enviados);
  });
});

describe('enlaces de deshacer que no valen: no cambia nada', () => {
  async function nadaCambia(accion: () => Promise<unknown>) {
    const antes = { ...fila('User', ALEX)! };
    const sesiones = db.filasDe('AuthSession').length;
    await accion();
    expect(fila('User', ALEX)).toEqual(antes);
    expect(db.filasDe('AuthSession')).toHaveLength(sesiones);
  }

  it('pulsar dos veces: la segunda dice que ya se ha usado y no toca nada', async () => {
    const token = await evaCambiaElCorreo();
    await deshacer(contexto, token).expect(200);

    await nadaCambia(async () => {
      const pagina = await deshacer(contexto, token).expect(200);
      expect(pagina.text).toContain(MENSAJES.pagina.usado);
    });
    // Y abrirlo después tampoco enseña el botón
    const pagina = await paginaDeshacer(contexto, token).expect(200);
    expect(pagina.text).toContain(MENSAJES.pagina.usado);
    expect(pagina.text).not.toContain('<form');
  });

  it('caducado: ni el botón aparece ni el POST lo deshace', async () => {
    const token = await evaCambiaElCorreo();
    reversiones()[0].expires_at = new Date(Date.now() - 1000);

    expect((await paginaDeshacer(contexto, token).expect(200)).text).not.toContain('<form');
    await nadaCambia(async () => {
      const pagina = await deshacer(contexto, token).expect(200);
      expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    });
    expect(correoDe(ALEX)).toBe(EVA);
  });

  it('al que le queda un minuto todavía vale', async () => {
    const token = await evaCambiaElCorreo();
    reversiones()[0].expires_at = new Date(Date.now() + 60_000);

    await deshacer(contexto, token).expect(200);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it.each([
    ['un token inventado', 'f'.repeat(64)],
    ['un token con forma rara', "'; DROP TABLE users; --"],
  ])('con %s: «no es válido»', async (_caso, token) => {
    await evaCambiaElCorreo();

    await nadaCambia(async () => {
      const pagina = await deshacer(contexto, token).expect(200);
      expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    });
  });

  it('el hash guardado no sirve como token', async () => {
    await evaCambiaElCorreo();

    await nadaCambia(async () => {
      const pagina = await deshacer(contexto, reversiones()[0].token_hash as string).expect(200);
      expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    });
  });

  it.each([
    ['sin token', {}],
    ['con el token vacío', { token: '' }],
    ['con un campo de más', { token: 'f'.repeat(64), email: CORREO.alex }],
  ])('un formulario %s: 400 y no cambia nada', async (_caso, cuerpo) => {
    await evaCambiaElCorreo();

    await nadaCambia(() => deshacer(contexto, cuerpo).expect(400));
  });

  it('si otra cuenta tiene ya ese correo, no lo roba: lo dice y no cambia nada', async () => {
    const token = await evaCambiaElCorreo();
    db.filasDe('User').push({
      ...fila('User', BEA)!,
      id: 'e0e00000-0000-4000-8000-0000000000e1',
      email: CORREO.alex,
      full_name: 'Otra Persona',
    });

    await nadaCambia(async () => {
      const pagina = await deshacer(contexto, token).expect(200);
      expect(pagina.text).toContain(MENSAJES.deshacer.ocupado);
    });
    expect(reversiones()[0].consumed_at).toBeNull();
  });
});

describe('si Eva encadena cambios, el enlace de Alex sigue ganando', () => {
  // El orden se decide por created_at: el primer enlace se adelanta un segundo para que dos
  // filas creadas en el mismo milisegundo no hagan el test inestable
  const unSegundoAntes = () => {
    reversiones()[0].created_at = new Date(Date.now() - 1000);
  };

  it('Eva cambia dos veces y usa su propio enlace: Alex sigue pudiendo recuperar su correo', async () => {
    const deAlex = await evaCambiaElCorreo(EVA);
    unSegundoAntes();
    // Segundo cambio: el aviso con su enlace de deshacer llega a la bandeja de Eva
    const deEva = await evaCambiaElCorreo('eva2@malvada.com');
    expect(avisoEnviado().para).toBe(EVA);

    // Eva usa su enlace, que le devuelve SU correo
    await deshacer(contexto, deEva).expect(200);
    expect(correoDe(ALEX)).toBe(EVA);

    // El de Alex sigue valiendo y gana
    await deshacer(contexto, deAlex).expect(200);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('si Alex deshace primero, el enlace posterior de Eva deja de valer', async () => {
    const deAlex = await evaCambiaElCorreo(EVA);
    unSegundoAntes();
    const deEva = await evaCambiaElCorreo('eva2@malvada.com');

    await deshacer(contexto, deAlex).expect(200);
    const pagina = await deshacer(contexto, deEva).expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.invalido);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    expect(reversiones()).toHaveLength(1);
  });
});

describe('mientras el enlace vale, el correo de Alex queda reservado para él', () => {
  // H51: la respuesta es la de siempre (no revela que está reservado), pero no se guarda enlace
  it('Bea no puede ponérselo: misma respuesta y ningún enlace', async () => {
    await evaCambiaElCorreo();
    const sesionDeBea = await sesionDe(contexto, BEA);

    const respuesta = await pedirCambio(contexto, sesionDeBea, {
      new_email: CORREO.alex,
      current_password: CONTRASENA,
    }).expect(200);

    expect(respuesta.body).toEqual({ message: MENSAJES.enviado });
    expect(db.filasDe('EmailChangeToken').filter((t) => t.user_id === BEA)).toHaveLength(0);
  });

  // El registro responde lo mismo que con cualquier correo (no revela cuáles tienen cuenta),
  // pero no crea la cuenta
  it('nadie puede registrarse con él: no se crea ninguna cuenta', async () => {
    await evaCambiaElCorreo();

    const respuesta = await request(contexto.app.getHttpServer())
      .post('/auth/register')
      .send({ full_name: 'Otra Persona', email: CORREO.alex, password: 'OtraClave99' })
      .expect(201);

    expect(respuesta.body.message).toBe(REGISTER_SENT);
    expect(db.filasDe('User').filter((u) => u.email === CORREO.alex)).toHaveLength(0);
  });

  it('si Bea pidió el cambio antes de que Alex lo dejara, no puede confirmarlo', async () => {
    const sesionDeBea = await sesionDe(contexto, BEA);
    // Bea pide ponerse alex@… cuando todavía es de Alex: no se guarda enlace (H51: con la
    // respuesta de siempre)…
    await pedirCambio(contexto, sesionDeBea, { new_email: CORREO.alex, current_password: CONTRASENA }).expect(200);
    expect(db.filasDe('EmailChangeToken').filter((t) => t.user_id === BEA)).toHaveLength(0);
    // …y si se cuela un enlace pendiente (p. ej. pedido justo antes), al confirmar tampoco vale
    await evaCambiaElCorreo();
    db.filasDe('EmailChangeToken').push({
      id: 'e0e00000-0000-4000-8000-0000000000e2',
      user_id: BEA,
      new_email: CORREO.alex,
      token_hash: sha256('enlace-de-bea'),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      consumed_at: null,
      created_at: new Date(),
    });

    const pagina = await confirmar(contexto, 'enlace-de-bea').expect(200);

    expect(pagina.text).toContain(MENSAJES.pagina.ocupado);
    expect(correoDe(BEA)).toBe(CORREO.bea);
  });

  it('Alex sí puede volver a él por la vía normal, si el cambio lo hizo él', async () => {
    await evaCambiaElCorreo();

    await pedirCambio(contexto, sesionDeAlex, { new_email: CORREO.alex, current_password: CONTRASENA }).expect(200);
    await confirmar(contexto, enlaceEnviado().token).expect(200);

    expect(correoDe(ALEX)).toBe(CORREO.alex);
  });

  it('cuando el enlace caduca, la reserva se acaba', async () => {
    await evaCambiaElCorreo();
    reversiones()[0].expires_at = new Date(Date.now() - 1000);
    const sesionDeBea = await sesionDe(contexto, BEA);

    await pedirCambio(contexto, sesionDeBea, { new_email: CORREO.alex, current_password: CONTRASENA }).expect(200);
  });
});

describe('una caída a mitad no deja nada a medias', () => {
  it('si falla cerrar las sesiones, el correo, la contraseña y el enlace siguen como estaban', async () => {
    const token = await evaCambiaElCorreo();
    const antes = { ...fila('User', ALEX)! };
    db.alTocar((modelo) => {
      if (modelo === 'AuthSession') throw new Error('se ha caído la base de datos');
    });

    await deshacer(contexto, token).expect(500);
    db.alTocar(undefined);

    expect(fila('User', ALEX)).toEqual(antes);
    expect(reversiones()[0].consumed_at).toBeNull();
    await yo(sesionDeEva).expect(200);
    // Cuando la base de datos vuelve, el mismo enlace funciona
    await deshacer(contexto, token).expect(200);
    expect(correoDe(ALEX)).toBe(CORREO.alex);
    await yo(sesionDeEva).expect(401);
  });
});
