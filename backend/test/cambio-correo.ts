import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import { AuthController } from '../src/auth/auth.controller';
import { AuthMiddleware } from '../src/auth/auth.middleware';
import { AuthService } from '../src/auth/auth.service';
import { EmailChangeController } from '../src/auth/email-change/email-change.controller';
import { EmailChangeService } from '../src/auth/email-change/email-change.service';
import { PasswordController } from '../src/auth/password/password.controller';
import { PasswordService } from '../src/auth/password/password.service';
import { PasswordThrottlerGuard } from '../src/auth/password/password-throttler.guard';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { UsersController } from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';
import { crearPrismaEnMemoria, type Fila } from './prisma-en-memoria';

// Lo común de los tests del cambio de correo (src/auth/email-change/*.spec.ts) y de los límites
// de recuperar la contraseña (password.limite-por-ip.spec.ts): una app de Nest
// con los controladores, los servicios y el AuthMiddleware de verdad, sesiones y bcrypt de verdad,
// y el Prisma en memoria. Lo único falso es el envío de correos, que se apunta para revisarlo.

export const db = crearPrismaEnMemoria();

export const BACKEND_URL = 'http://api.jomis.test';
export const CONTRASENA = 'Clave1234';

export const ALEX = 'a1e10000-0000-4000-8000-000000000001';
export const BEA = 'b3a00000-0000-4000-8000-000000000002';
export const GAEL = '6ae10000-0000-4000-8000-000000000003';
export const HUGO = '40600000-0000-4000-8000-000000000004';

export const CORREO = {
  alex: 'alex@ejemplo.com',
  bea: 'bea@ejemplo.com',
  gael: 'gael@gmail.com',
  hugo: 'hugo@ejemplo.com',
};

export const MENSAJES = {
  enviado: 'Te hemos enviado un enlace al correo nuevo. Pulsa en él para confirmar el cambio',
  contrasenaMal: 'La contraseña actual es incorrecta',
  google: 'Tu cuenta inicia sesión con Google: tu correo es el de Google',
  mismo: 'Ese ya es tu correo',
  enUso: 'Este correo electrónico ya está en uso',
  invalido: 'Introduce un correo electrónico válido',
  largo: 'El correo electrónico no puede superar los 254 caracteres',
  obligatorio: 'Este campo es obligatorio',
  contrasenaLarga: 'La contraseña es demasiado larga',
  sesionCaducada: 'Tu sesión ha caducado. Vuelve a iniciar sesión',
  credenciales: 'Correo o contraseña incorrectos',
  pagina: {
    cambiado: 'Correo cambiado. A partir de ahora entras con el nuevo',
    usado: 'Este enlace ya se ha usado',
    invalido: 'Este enlace no es válido o ha caducado',
    ocupado: 'Ese correo ya lo usa otra cuenta. Tu correo no ha cambiado',
  },
  confirmar: {
    pregunta: 'Confirma tu correo nuevo',
    boton: 'Confirmar el cambio',
  },
  deshacer: {
    pregunta: '¿No has sido tú quien ha cambiado el correo?',
    boton: 'Deshacer el cambio',
    hecho: 'Hemos devuelto tu correo y cerrado todas las sesiones',
    hechoDetalle: 'pulsa «¿Has olvidado tu contraseña?» en JOMIS',
    ocupado: 'No hemos podido devolver tu correo porque ya lo usa otra cuenta',
  },
};

// MailService falso: cualquier método existe, apunta con qué se le llamó y responde
// `respuestaDelCorreo` (false simula que Gmail ha fallado)
export const correos: { metodo: string; args: unknown[] }[] = [];
export const estadoCorreo = { respuesta: true };
// Propiedades que Nest o Jest consultan en cualquier objeto: si devolviesen una función, Nest
// la llamaría al arrancar (onApplicationBootstrap…) y contaría como un correo enviado
const NO_SON_METODOS = new Set([
  'then',
  'constructor',
  'toJSON',
  'onModuleInit',
  'onModuleDestroy',
  'onApplicationBootstrap',
  'beforeApplicationShutdown',
  'onApplicationShutdown',
]);
const mail = new Proxy(
  {},
  {
    get(_objetivo, propiedad) {
      if (typeof propiedad !== 'string' || NO_SON_METODOS.has(propiedad)) return undefined;
      return (...args: unknown[]) => {
        correos.push({ metodo: propiedad, args });
        return Promise.resolve(estadoCorreo.respuesta);
      };
    },
  },
);

const config = {
  get: (clave: string) => ({ BACKEND_URL })[clave],
  getOrThrow: () => 'clave-jwt-de-pruebas',
};

const QUINCE_MINUTOS = 15 * 60 * 1000;

@Module({
  // Los mismos limitadores que auth.module.ts
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'account', ttl: QUINCE_MINUTOS, limit: 5 },
        {
          name: 'sweep',
          ttl: QUINCE_MINUTOS,
          limit: 60,
          getTracker: (req: Record<string, any>) => `ip:${String(req.ip)}`,
        },
      ],
      errorMessage: 'Demasiados intentos. Inténtalo más tarde.',
    }),
  ],
  controllers: [AuthController, EmailChangeController, PasswordController, UsersController],
  providers: [
    AuthService,
    EmailChangeService,
    PasswordService,
    UsersService,
    PasswordThrottlerGuard,
    AuthMiddleware,
    { provide: PrismaService, useValue: db.prisma },
    { provide: ConfigService, useValue: config },
    { provide: MailService, useValue: mail },
  ],
})
class ModuloDePrueba implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}

export type Contexto = { app: INestApplication<App>; auth: AuthService };

// Una app nueva en cada test: así el contador de intentos empieza de cero
export async function crearApp(): Promise<Contexto> {
  const modulo = await Test.createTestingModule({ imports: [ModuloDePrueba] }).compile();
  const app = modulo.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return { app, auth: modulo.get(AuthService) };
}

// El hash se calcula una vez: bcrypt de coste 4 tarda poco, pero en cada test se nota
let hash: string | undefined;

const usuario = (id: string, email: string, full_name: string, extra: Fila = {}): Fila => ({
  id,
  email,
  full_name,
  avatar_url: null,
  is_landlord: false,
  password_hash: hash,
  google_subject: null,
  email_verified_at: new Date('2026-11-01T10:00:00.000Z'),
  tutorial_completed_at: null,
  ...extra,
});

// Alex: con contraseña y verificado (quien cambia el correo). Bea: otra cuenta verificada.
// Gael: cuenta de Google, sin contraseña. Hugo: registrado sin verificar
export async function sembrar(extra: Record<string, Fila[]> = {}) {
  hash ??= await bcrypt.hash(CONTRASENA, 4);
  db.cargar({
    User: [
      usuario(ALEX, CORREO.alex, 'Alex Morgan'),
      usuario(BEA, CORREO.bea, 'Bea Ruiz'),
      usuario(GAEL, CORREO.gael, 'Gael Pons', { password_hash: null, google_subject: 'google-gael' }),
      usuario(HUGO, CORREO.hugo, 'Hugo Sanz', { email_verified_at: null }),
    ],
    ...extra,
  });
  db.alTocar(undefined);
  correos.length = 0;
  estadoCorreo.respuesta = true;
}

export const sha256 = (texto: string) => createHash('sha256').update(texto).digest('hex');

export const fila = (modelo: string, id: string) => db.filasDe(modelo).find((f) => f.id === id);
export const correoDe = (id: string) => fila('User', id)?.email;

export async function sesionDe(contexto: Contexto, id: string) {
  const user = fila('User', id)!;
  const { token } = await contexto.auth.withToken({
    id,
    email: user.email as string,
    full_name: user.full_name as string,
  });
  return token;
}

export const pedirCambio = (contexto: Contexto, token: string, cuerpo: object) =>
  request(contexto.app.getHttpServer())
    .post('/auth/change-email')
    .set('Authorization', `Bearer ${token}`)
    .send(cuerpo);

// El enlace del correo nuevo: abrirlo (GET, solo enseña el botón) y pulsar el botón (POST de un
// formulario, como lo manda el navegador). Solo el POST cambia el correo
export const paginaConfirmar = (contexto: Contexto, tokenDelEnlace?: string) =>
  request(contexto.app.getHttpServer()).get(
    tokenDelEnlace === undefined
      ? '/auth/confirm-email-change'
      : `/auth/confirm-email-change?token=${encodeURIComponent(tokenDelEnlace)}`,
  );

export const confirmar = (contexto: Contexto, tokenDelEnlace: string) =>
  request(contexto.app.getHttpServer())
    .post('/auth/confirm-email-change')
    .type('form')
    .send({ token: tokenDelEnlace });

// El enlace "No he sido yo": abrirlo (GET, solo enseña el botón) y pulsar el botón (POST de un
// formulario, como lo manda el navegador)
export const paginaDeshacer = (contexto: Contexto, tokenDelEnlace?: string) =>
  request(contexto.app.getHttpServer()).get(
    tokenDelEnlace === undefined
      ? '/auth/revert-email-change'
      : `/auth/revert-email-change?token=${encodeURIComponent(tokenDelEnlace)}`,
  );

export const deshacer = (contexto: Contexto, cuerpo: Record<string, string> | string) =>
  request(contexto.app.getHttpServer())
    .post('/auth/revert-email-change')
    .type('form')
    .send(typeof cuerpo === 'string' ? { token: cuerpo } : cuerpo);

export const correosDe = (metodo: string) => correos.filter((c) => c.metodo === metodo);

// El último aviso al correo antiguo: a quién, con qué correo nuevo y el token de "No he sido yo"
export function avisoEnviado() {
  const envio = correosDe('sendEmailChangedNotice').at(-1);
  if (!envio) throw new Error('No se ha mandado ningún aviso de cambio de correo');
  const [para, nuevo, enlace] = envio.args as [string, string, string];
  return { para, nuevo, enlace, token: new URL(enlace).searchParams.get('token')! };
}

// El último enlace de cambio de correo mandado: a quién y con qué token
export function enlaceEnviado() {
  const envio = correosDe('sendEmailChangeLink').at(-1);
  if (!envio) throw new Error('No se ha mandado ningún enlace de cambio de correo');
  const [para, enlace] = envio.args as [string, string];
  return { para, enlace, token: new URL(enlace).searchParams.get('token')! };
}

// Mensajes de error de una respuesta de Nest, sea uno o una lista
export const mensajes = (cuerpo: { message?: string | string[] }) =>
  ([] as string[]).concat(cuerpo.message ?? []);
