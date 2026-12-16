import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { MIEMBRO_UNIDO, MiembroUnido } from '../apartments/apartment.events';
import { INVALID_INVITE_CODE, isInviteCode } from '../apartments/invite-code';
import { defaultFreeWeek } from '../availability/default-availability';
import { PrismaService } from '../prisma/prisma.service';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import * as bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MailService } from '../mail/mail.service';
import type { RegisterDto } from './dto/register.dto';
import type { LoginDto } from './dto/login.dto';
import { LoginAttempts } from './login-attempts';

const SESSION_DAYS = 30;
const EMAIL_IN_USE = 'Este correo electrónico ya está en uso';
const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos';
const EMAIL_NOT_VERIFIED = 'Tienes que confirmar tu email antes de entrar';
const EMAIL_VERIFICATION_HOURS = 24;
// La misma respuesta para un correo nuevo, uno ya registrado o uno reservado: el registro no
// revela qué correos tienen cuenta (decisión de 2026-12-09, aunque la PA-1014.02 pedía el 409)
export const REGISTER_SENT = 'Te hemos enviado un correo para confirmar tu cuenta';
// Hash bcrypt (coste 12) de una contraseña aleatoria que nadie conoce. El login lo compara cuando
// el correo no existe o no tiene contraseña, para tardar lo mismo que con un correo registrado
const NO_ACCOUNT_HASH = '$2b$12$1T5TMQ3eZd1TWVXeo58Gr.t0V6i5FHNYtqnUsJGsXKiIcbFmERKZ.';
// Vida del código que la app canjea por una sesión y del state del login con Google
const EXCHANGE_MINUTES = 2;
const GOOGLE_STATE_MINUTES = 10;
export const EXCHANGE_INVALID = 'El inicio de sesión ha caducado. Vuelve a intentarlo';
export const CALLBACK_NOT_ALLOWED = 'Dirección de vuelta no permitida';

// Código de un solo destino que la app canjea por una sesión (POST /auth/exchange). Viaja en la
// URL en lugar del token, y solo vale junto al `verifier` que la app guardó al empezar: `c` es su
// sha256. u = usuario, e = caducidad, h = el hogar creado al verificar el email, j = id único del
// código, que se apunta al canjearlo para que no valga una segunda vez
type ExchangePayload = {
  u: string;
  c: string;
  e: number;
  j: string;
  h?: { apartmentId?: string; failed?: boolean };
};
// State del login con Google: r = redirect_uri de Google, cb = adónde vuelve la app, c = sha256
// del verifier, n = nonce, e = caducidad
type GoogleState = { r: string; cb: string; c: string; n: string; e: number };

@Injectable()
export class AuthService {
  // Una sola instancia por backend, como AuthService: no hace falta inyectarla
  private readonly loginAttempts = new LoginAttempts();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async register(dto: RegisterDto) {
    if (
      dto.household_mode === 'create' &&
      (!dto.household_name?.trim() || !dto.household_address?.trim())
    ) {
      throw new ConflictException(
        'Indica el nombre y la dirección de tu hogar',
      );
    }
    if (dto.household_mode === 'join') {
      const inviteCode = dto.invite_code?.trim();
      if (!inviteCode) {
        throw new ConflictException('Introduce el código de invitación');
      }
      // Se comprueba ya, no al confirmar el correo: así el error sale en el formulario y no
      // después de abrir el enlace
      const apartment = isInviteCode(inviteCode)
        ? await this.prisma.apartment.findUnique({
            where: { invite_code: inviteCode },
            select: { id: true },
          })
        : null;
      if (!apartment) throw new NotFoundException(INVALID_INVITE_CODE);
    }
    const email = dto.email.trim().toLowerCase();
    const fullName = dto.full_name.trim();
    // El hash se calcula siempre, también cuando no se va a usar: así la respuesta tarda lo mismo
    // con un correo nuevo que con uno registrado
    const passwordHash = await this.hashPassword(dto.password);
    // La app guarda este valor y con él canjea el enlace del correo por una sesión (exchange): un
    // enlace robado no sirve sin él. Se devuelve siempre, también cuando no se crea nada
    const verifier = randomBytes(32).toString('hex');
    const sent = { message: REGISTER_SENT, verifier };

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, email_verified_at: true, google_subject: true },
    });
    // Correo de una cuenta que alguien ya ha demostrado que es suya (verificada o de Google): no
    // se crea nada y se responde igual que con un correo nuevo. Quien se entera es el dueño, por
    // correo. Una cuenta SIN verificar no cuenta como «en uso»: si no, cualquiera podría registrar
    // un correo ajeno y dejar a su dueño sin poder registrarse
    if (existing && (existing.email_verified_at || existing.google_subject)) {
      await this.mail.sendRegistrationAttemptNotice(email);
      return sent;
    }
    // Un correo que alguien acaba de dejar al cambiarlo y que todavía puede recuperar con el
    // enlace "No he sido yo": si otro lo ocupase, el dueño ya no podría volver a él
    if (!existing) {
      const reserved = await this.prisma.emailRevertToken?.findFirst({
        where: { old_email: email, consumed_at: null, expires_at: { gt: new Date() } },
        select: { id: true },
      });
      if (reserved) return sent;
    }

    let userId: string;
    if (existing) {
      // La fila no se toca: la contraseña y el nombre van en el token y solo se aplican al
      // pulsar su enlace (ver verifyEmail)
      userId = existing.id;
    } else {
      try {
        const created = await this.prisma.user.create({
          data: {
            email,
            full_name: fullName,
            is_landlord: false,
            password_hash: passwordHash,
            email_verified_at: null,
            availability_free_slots: { create: defaultFreeWeek() },
          },
          select: { id: true },
        });
        userId = created.id;
      } catch (error) {
        // Dos registros a la vez con el mismo email pasan los dos la comprobación de arriba; el
        // @unique de la base de datos para al segundo, que recibe la misma respuesta de siempre
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          return sent;
        }
        throw error;
      }
    }
    const tokenStore = this.prisma.emailVerificationToken;
    if (!tokenStore) return sent;

    if (existing) {
      // Los enlaces pendientes se quedan: cada uno lleva su contraseña y gana el que se pulse
      await tokenStore.deleteMany({
        where: {
          user_id: existing.id,
          OR: [{ consumed_at: { not: null } }, { expires_at: { lte: new Date() } }],
        },
      });
    }

    const rawToken = randomBytes(32).toString('hex');
    await tokenStore.create({
      data: {
        id: randomUUID(),
        user_id: userId,
        token_hash: this.tokenHash(rawToken),
        password_hash: passwordHash,
        full_name: fullName,
        exchange_challenge: this.tokenHash(verifier),
        expires_at: new Date(
          Date.now() + EMAIL_VERIFICATION_HOURS * 60 * 60 * 1000,
        ),
        household_setup:
          dto.household_mode === 'create'
            ? {
                mode: 'create',
                name: dto.household_name!.trim(),
                address: dto.household_address!.trim(),
              }
            : dto.household_mode === 'join'
              ? { mode: 'join', invite_code: dto.invite_code!.trim() }
              : Prisma.DbNull,
      },
    });
    const backendUrl =
      this.config.get<string>('BACKEND_URL') ?? 'http://localhost:3000';
    const appRedirect = this.emailVerificationRedirectUri();
    await this.mail.sendEmailVerification(
      email,
      `${backendUrl}/auth/verify-email?token=${encodeURIComponent(rawToken)}${
        appRedirect ? `&redirect_uri=${encodeURIComponent(appRedirect)}` : ''
      }`,
    );
    return sent;
  }

  async login(dto: LoginDto, ip = 'unknown') {
    const attempt = this.loginAttempts.reserveAttempt(dto.email, ip);
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    // El mismo mensaje si el email no existe, la contraseña es mala o la cuenta es de Google,
    // para no revelar qué emails están registrados (PA-1014.04). Sin contraseña guardada se
    // compara igualmente con un hash fijo: si no, la respuesta rápida delataría que no hay cuenta
    const passwordMatches = await this.verifyPassword(
      dto.password,
      user?.password_hash ?? NO_ACCOUNT_HASH,
    );
    // El fallo ya quedó apuntado en reserveAttempt
    if (!user?.password_hash || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    this.loginAttempts.recordSuccess(dto.email, ip, attempt);
    if (!user.email_verified_at && !user.google_subject) {
      throw new UnauthorizedException(EMAIL_NOT_VERIFIED);
    }
    return this.withToken({
      id: user.id,
      email: user.email,
      full_name: user.full_name,
    });
  }

  async verifyEmail(token: string) {
    const verification = await this.prisma.emailVerificationToken.findUnique({
      where: { token_hash: this.tokenHash(token) },
    });
    if (!verification) {
      return 'invalid';
    }
    if (verification.consumed_at) {
      return this.reopenedVerification(verification);
    }
    if (verification.expires_at <= new Date()) {
      return 'invalid';
    }

    const setup = verification.household_setup as
      | { mode: 'create'; name: string; address: string }
      | { mode: 'join'; invite_code: string }
      | null;
    let householdSetupFailed = false;
    // La casa en la que ha entrado con el código del registro, para avisar al resto después
    let casaUnida = null as string | null;
    const createdApartment = await this.prisma.$transaction(
      async (transaction) => {
        let apartmentResult: { id: string } | null = null;
        // Se marca como usado solo si nadie lo ha usado mientras tanto. Con dos pulsaciones a
        // la vez, la segunda espera a que acabe la primera y aquí ya no encuentra la fila
        const consumed = await transaction.emailVerificationToken.updateMany({
          where: { id: verification.id, consumed_at: null },
          data: { consumed_at: new Date() },
        });
        if (consumed.count === 0) return 'used' as const;
        // La contraseña y el nombre son los del registro de ESTE enlace, que solo ha podido
        // abrir el dueño del correo. Los demás enlaces pendientes (los de quien registró el
        // correo sin ser suyo) dejan de valer
        await transaction.user.update({
          where: { id: verification.user_id },
          data: {
            email_verified_at: new Date(),
            ...(verification.password_hash && {
              password_hash: verification.password_hash,
            }),
            ...(verification.full_name && { full_name: verification.full_name }),
          },
        });
        await transaction.emailVerificationToken.deleteMany({
          where: {
            user_id: verification.user_id,
            id: { not: verification.id },
            consumed_at: null,
          },
        });
        // Cada persona vive en una sola casa (índice único de UserApartment.user_id): si ya vive
        // en una (entró con Google y se unió antes de pulsar el enlace), se queda en la suya. Sin
        // esta comprobación, el P2002 desharía toda la verificación
        const casa =
          setup &&
          !(await transaction.userApartment.findFirst({
            where: { user_id: verification.user_id },
            select: { apartment_id: true },
          }))
            ? setup
            : null;
        if (casa?.mode === 'create') {
          apartmentResult = await transaction.apartment.create({
            data: {
              name: casa.name,
              address: casa.address,
              landlord_id: verification.user_id,
              user_apartments: { create: { user_id: verification.user_id } },
            },
            select: { id: true },
          });
        } else if (casa?.mode === 'join') {
          // Un código que no es UUID haría fallar la consulta y deshacer la verificación entera
          const apartment = isInviteCode(casa.invite_code)
            ? await transaction.apartment.findUnique({
                where: { invite_code: casa.invite_code },
                select: { id: true },
              })
            : null;
          if (apartment) {
            await transaction.userApartment.upsert({
              where: {
                user_id_apartment_id: {
                  user_id: verification.user_id,
                  apartment_id: apartment.id,
                },
              },
              create: {
                user_id: verification.user_id,
                apartment_id: apartment.id,
              },
              update: {},
            });
            casaUnida = apartment.id;
          } else {
            householdSetupFailed = true;
          }
        }
        return apartmentResult;
      },
    );
    if (createdApartment === 'used') return this.reopenedVerification(verification);
    if (casaUnida) {
      // M10: el resto de la casa recibe «X se ha unido a la casa», igual que al unirse desde la
      // app con el código (ApartmentsService.join). Se emite después del commit
      const nombre =
        verification.full_name ??
        (
          await this.prisma.user.findUnique({
            where: { id: verification.user_id },
            select: { full_name: true },
          })
        )?.full_name;
      await this.events?.emitAsync(
        MIEMBRO_UNIDO,
        new MiembroUnido({
          apartment_id: casaUnida,
          user_id: verification.user_id,
          user_name: nombre ?? '',
        }),
      );
    }
    // La sesión no se crea aquí ni viaja en la URL: la app la pide canjeando este código con el
    // verifier que guardó al registrarse. Los enlaces anteriores a este cambio no tienen verifier:
    // confirman el email y la app pide iniciar sesión
    const code = verification.exchange_challenge
      ? this.signExchange({
          u: verification.user_id,
          c: verification.exchange_challenge,
          e: Date.now() + EXCHANGE_MINUTES * 60 * 1000,
          ...(createdApartment
            ? { h: { apartmentId: createdApartment.id } }
            : householdSetupFailed
              ? { h: { failed: true } }
              : {}),
        })
      : null;
    return { status: 'confirmed' as const, code };
  }

  // El enlace ya se había usado. Los escáneres de correo (Outlook, antivirus) abren los enlaces
  // solos antes que la persona: antes, su clic daba «ya se ha usado» y la app no recibía el
  // código. Mientras no caduque, se firma otro código igual que el primero. Es seguro porque
  // sin el verifier que guardó la app al registrarse el código no sirve para nada, y no se
  // vuelve a escribir nada (la cuenta ya está verificada y la casa ya está creada o unida)
  private async reopenedVerification(verification: {
    user_id: string;
    expires_at: Date;
    exchange_challenge: string | null;
    household_setup: Prisma.JsonValue;
  }) {
    if (verification.expires_at <= new Date()) return 'used' as const;
    if (!verification.exchange_challenge) {
      return { status: 'used' as const, code: null };
    }
    const setup = verification.household_setup as { mode?: string } | null;
    let h: ExchangePayload['h'];
    if (setup) {
      // Lo mismo que habría dicho el primer código: la casa creada con el registro, o que no se
      // pudo entrar en la casa pedida si ahora no vive en ninguna
      const membership = await this.prisma.userApartment.findFirst({
        where: { user_id: verification.user_id },
        select: { apartment: { select: { id: true, landlord_id: true } } },
      });
      if (!membership) h = { failed: true };
      else if (setup.mode === 'create' && membership.apartment.landlord_id === verification.user_id) {
        h = { apartmentId: membership.apartment.id };
      }
    }
    const code = this.signExchange({
      u: verification.user_id,
      c: verification.exchange_challenge,
      e: Date.now() + EXCHANGE_MINUTES * 60 * 1000,
      ...(h ? { h } : {}),
    });
    return { status: 'used' as const, code };
  }

  // POST /auth/exchange: el código de la URL (verificación de email o login con Google) más el
  // verifier que la app guardó al empezar. Quien solo tiene el código (lo ha visto en un registro,
  // otra app con el mismo esquema, un enlace reenviado…) no puede entrar
  async exchange(code: string, verifier: string) {
    const payload = this.readExchange(code);
    if (!payload || !this.sameText(this.tokenHash(verifier), payload.c)) {
      throw new UnauthorizedException(EXCHANGE_INVALID);
    }
    await this.consumeExchange(payload);
    const found = await this.prisma.user.findUnique({
      where: { id: payload.u },
      select: { id: true, email: true, full_name: true, deleted_at: true },
    });
    // Un código de los últimos minutos no puede dar sesión a una cuenta que se ha eliminado
    if (!found || found.deleted_at) throw new UnauthorizedException(EXCHANGE_INVALID);
    const { deleted_at: _deleted, ...user } = found;
    const session = await this.withToken(user);

    let household:
      | { status: 'created'; apartment: { id: string; name: string; address: string; invite_code: string } }
      | { status: 'failed' }
      | null = null;
    if (payload.h?.apartmentId) {
      const apartment = await this.prisma.apartment.findFirst({
        where: {
          id: payload.h.apartmentId,
          user_apartments: { some: { user_id: user.id } },
        },
        select: { id: true, name: true, address: true, invite_code: true },
      });
      if (apartment) household = { status: 'created', apartment };
    } else if (payload.h?.failed) {
      household = { status: 'failed' };
    }
    return { ...session, household };
  }

  emailVerificationRedirectUri() {
    if (process.env.NODE_ENV === 'test') return '';
    const frontendUrl =
      this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:8081';
    const configuredPath = this.config.get<string>(
      'EMAIL_VERIFICATION_REDIRECT_URI',
    );
    if (configuredPath) return configuredPath;
    return `${frontendUrl.replace(/\/+$/, '')}/auth`;
  }

  async getUser(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        full_name: true,
        is_landlord: true,
        // La app decide con esto si enseña el tutorial de bienvenida (UT1148)
        tutorial_completed_at: true,
        // Casa de la que le ha sacado el administrador (M10): la app se lo enseña una vez
        removed_from_house: true,
        preferred_language: true,
        user_apartments: { select: { apartment_id: true } },
      },
    });
  }

  async userIdForToken(token: string) {
    let payload: jwt.JwtPayload;
    try {
      const verified = jwt.verify(
        token,
        this.config.getOrThrow<string>('JWT_SECRET'),
        {
          algorithms: ['HS256'],
        },
      );
      if (typeof verified === 'string') return null;
      payload = verified;
    } catch (error) {
      if (
        error instanceof Error &&
        ['JsonWebTokenError', 'TokenExpiredError'].includes(error.name)
      ) {
        return null;
      }
      throw error;
    }
    if (!payload.sub) return null;

    const session = await this.prisma.authSession.findUnique({
      where: { token_hash: this.tokenHash(token) },
      select: { user_id: true, expires_at: true, user: { select: { deleted_at: true } } },
    });
    // Eliminar la cuenta borra sus sesiones; esto es por si alguna se crea a la vez
    if (
      !session ||
      session.user_id !== payload.sub ||
      session.expires_at <= new Date() ||
      session.user?.deleted_at
    )
      return null;
    return session.user_id;
  }

  async logout(token: string) {
    await this.prisma.authSession.deleteMany({
      where: { token_hash: this.tokenHash(token) },
    });
    return { success: true };
  }

  // Devuelve la URL de Google y un `verifier` que la app guarda: al volver, canjea con él el código
  // de la URL (exchange). Así un flujo que no empezó esa app (un enlace que manda un atacante, un
  // código capturado por otra app) no le da a nadie una sesión
  googleAuthorizationUrl(callbackUri?: string) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const redirectUri = this.config.get<string>('GOOGLE_AUTH_REDIRECT_URI');
    if (!clientId || !redirectUri)
      throw new ConflictException('Google no está configurado');
    const verifier = randomBytes(32).toString('hex');
    const state = this.signState({
      r: redirectUri,
      cb: this.allowedCallbackUri(callbackUri),
      c: this.tokenHash(verifier),
      n: randomBytes(16).toString('hex'),
      e: Date.now() + GOOGLE_STATE_MINUTES * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'offline',
      prompt: 'select_account',
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
      verifier,
    };
  }

  async googleCallback(code: string, state: string) {
    const {
      r: redirectUri,
      cb: callbackUri,
      c: challenge,
    } = this.verifyState(state);
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!clientId || !clientSecret || !redirectUri)
      throw new ConflictException('Google no está configurado');
    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    // Con tiempo máximo, como en Google Calendar: sin él, si Google no respondía la vuelta del
    // login se quedaba colgada. Al agotarse, el controlador vuelve a la app con google_error=1
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenResponse.ok || !token.access_token)
      throw new UnauthorizedException('No se pudo conectar con Google');
    const profileResponse = await fetch(
      'https://openidconnect.googleapis.com/v1/userinfo',
      {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    const profile = (await profileResponse.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!profileResponse.ok || !profile.sub || !profile.email)
      throw new UnauthorizedException('Google no devolvió un perfil válido');
    // Sin esto, Google no garantiza que el correo sea de quien entra, y se buscaría la cuenta
    // por un correo que nadie ha demostrado tener
    if (profile.email_verified !== true)
      throw new UnauthorizedException('Tu correo de Google no está verificado');
    const user = await this.googleUser({
      sub: profile.sub,
      email: profile.email.toLowerCase(),
      // Recortado al límite del perfil (H31): Google admite nombres más largos
      name: Array.from(profile.name?.trim() || profile.email.split('@')[0])
        .slice(0, 50)
        .join('')
        .trim(),
    });
    // A la URL de vuelta va un código que solo vale con el verifier de la app, nunca el token
    return {
      callbackUri,
      code: this.signExchange({
        u: user.id,
        c: challenge,
        e: Date.now() + EXCHANGE_MINUTES * 60 * 1000,
      }),
    };
  }

  // Adónde volver si el login con Google falla: al destino del state solo si es nuestro y sigue
  // vigente (ya se comprobó que estaba permitido); si no, a la pantalla de entrada de la web
  googleErrorRedirect(state?: string) {
    if (state) {
      try {
        return this.verifyState(state).cb;
      } catch {
        // state falso o caducado: no se usa nada de lo que trae
      }
    }
    return `${this.frontendUrl()}/auth`;
  }

  // Los únicos sitios a los que vuelve el login con Google: la pantalla de entrada de la web
  // (FRONTEND_URL) y la de la app (su esquema). Fuera de producción, también la web en localhost y
  // Expo Go (exp://…) servido desde este ordenador o la red local (ver expoGoHostAllowed).
  // Cualquier otro destino podría ser de un atacante
  private allowedCallbackUri(callbackUri?: string) {
    const web = `${this.frontendUrl()}/auth`;
    if (!callbackUri) return web;
    const app = `${this.config.get<string>('APP_SCHEME') ?? 'frontend'}://auth/google/callback`;
    if (callbackUri === web || callbackUri === app) return callbackUri;

    if (process.env.NODE_ENV !== 'production') {
      let url: URL | null = null;
      try {
        url = new URL(callbackUri);
      } catch {
        url = null;
      }
      const localWeb =
        url?.protocol === 'http:' &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
        url.pathname === '/auth' &&
        !url.search &&
        !url.hash;
      const expoGo =
        url?.protocol === 'exp:' &&
        this.expoGoHostAllowed(url.hostname) &&
        !url.username &&
        !url.password &&
        url.pathname === '/--/auth/google/callback' &&
        !url.search &&
        !url.hash;
      if (localWeb || expoGo) return callbackUri;
    }
    throw new BadRequestException(CALLBACK_NOT_ALLOWED);
  }

  // Desde dónde puede servir Expo Go la app a la que vuelve el login. Expo Go abre el exp:// y
  // carga el JavaScript de ese host, que recibe el código: si valiera cualquier host, un atacante
  // con su propio servidor de Expo (o un túnel *.exp.direct) se llevaría el código de otro.
  // Valen localhost y las IP privadas (`npm start` usa --offline, en la red local) y los hosts
  // de EXPO_GO_HOSTS separados por comas, p. ej. un túnel concreto
  private expoGoHostAllowed(hostname: string) {
    const host = hostname.toLowerCase();
    const extra = (this.config.get<string>('EXPO_GO_HOSTS') ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (host === 'localhost' || extra.includes(host)) return true;
    const octets = host.split('.');
    if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255)) {
      return false;
    }
    const [a, b] = octets.map(Number);
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  private frontendUrl() {
    return (this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:8081').replace(
      /\/+$/,
      '',
    );
  }

  // Cuenta en la que entra quien inicia sesión con Google:
  //  1. la que ya tiene vinculada esa identidad de Google;
  //  2. la verificada con ese correo, a la que se vincula (los dos han demostrado el correo);
  //  3. la SIN verificar con ese correo: su contraseña la puso alguien que nunca demostró que
  //     el correo fuera suyo, así que se le quita y la cuenta pasa al dueño real. Sin esto, quien
  //     registrase un correo ajeno entraría luego con su contraseña en la cuenta de la víctima.
  //     Una cuenta sin verificar no tiene datos que perder: no puede entrar y la casa se crea al
  //     verificar;
  //  4. si no hay ninguna, una nueva.
  private async googleUser(google: {
    sub: string;
    email: string;
    name: string;
  }): Promise<{ id: string; email: string | null; full_name: string }> {
    const select = { id: true, email: true, full_name: true } as const;
    const linked = await this.prisma.user.findUnique({
      where: { google_subject: google.sub },
      select,
    });
    if (linked) return linked;

    const byEmail = await this.prisma.user.findUnique({
      where: { email: google.email },
      select: { id: true, email_verified_at: true },
    });
    if (byEmail?.email_verified_at) {
      return this.prisma.user.update({
        where: { id: byEmail.id },
        data: { google_subject: google.sub },
        select,
      });
    }
    if (byEmail) {
      const userId = byEmail.id;
      const [user] = await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: userId },
          data: {
            google_subject: google.sub,
            password_hash: null,
            email_verified_at: new Date(),
            full_name: google.name,
          },
          select,
        }),
        this.prisma.authSession.deleteMany({ where: { user_id: userId } }),
        this.prisma.emailVerificationToken.deleteMany({ where: { user_id: userId } }),
        this.prisma.passwordResetCode.deleteMany({ where: { user_id: userId } }),
        this.prisma.emailChangeToken.deleteMany({ where: { user_id: userId } }),
      ]);
      return user;
    }

    // Correo que otra cuenta acaba de dejar y aún puede recuperar ("No he sido yo"): una cuenta
    // nueva lo ocuparía y el dueño ya no podría volver a él
    const reserved = await this.prisma.emailRevertToken.findFirst({
      where: { old_email: google.email, consumed_at: null, expires_at: { gt: new Date() } },
      select: { id: true },
    });
    if (reserved) throw new ConflictException(EMAIL_IN_USE);

    try {
      return await this.prisma.user.create({
        data: {
          email: google.email,
          full_name: google.name,
          is_landlord: false,
          google_subject: google.sub,
          email_verified_at: new Date(),
          availability_free_slots: { create: defaultFreeWeek() },
        },
        select,
      });
    } catch (error) {
      // Dos entradas a la vez (o un registro justo entonces): la fila ya existe, se repite la
      // búsqueda y entra por el caso que toque
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.googleUser(google);
      }
      throw error;
    }
  }

  private signState(state: GoogleState) {
    const secret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!secret) throw new ConflictException('Google no está configurado');
    return this.signPayload(state, secret);
  }

  private verifyState(state: string): GoogleState {
    const secret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    const data = secret ? this.readPayload<GoogleState>(state, secret) : null;
    if (!data || !data.r || !data.cb || !data.c || !(data.e > Date.now())) {
      throw new UnauthorizedException('Estado OAuth no válido');
    }
    return data;
  }

  // El código de canje se firma con una clave derivada del JWT_SECRET, distinta de la del token
  private exchangeKey() {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update('jomis-auth-exchange')
      .digest();
  }

  private signExchange(payload: Omit<ExchangePayload, 'j'>) {
    return this.signPayload({ ...payload, j: randomUUID() }, this.exchangeKey());
  }

  private readExchange(code: string) {
    const data = this.readPayload<ExchangePayload>(code, this.exchangeKey());
    if (
      !data ||
      typeof data.u !== 'string' ||
      typeof data.c !== 'string' ||
      typeof data.j !== 'string' ||
      typeof data.e !== 'number'
    ) {
      return null;
    }
    return data.e > Date.now() ? data : null;
  }

  // Cada código vale una sola vez. Ya hacía falta el verifier para canjearlo, así que esto es
  // defensa en profundidad: si alguien consiguiera los dos (un registro, una app con el mismo
  // esquema que reenvía la URL), no podría abrir una segunda sesión con ellos. La clave primaria
  // decide entre dos canjes a la vez, también con varias instancias del backend.
  // Coste: si la respuesta del primer canje se pierde por la red, reintentar da 401 y hay que
  // volver a empezar el login (el código solo vive EXCHANGE_MINUTES)
  private async consumeExchange(payload: ExchangePayload) {
    await this.prisma.authExchangeUse.deleteMany({ where: { expires_at: { lt: new Date() } } });
    try {
      await this.prisma.authExchangeUse.create({
        data: { id: payload.j, expires_at: new Date(payload.e) },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new UnauthorizedException(EXCHANGE_INVALID);
      }
      throw error;
    }
  }

  // "<json en base64url>.<HMAC-SHA256 en base64url>"
  private signPayload(payload: object, key: string | Buffer) {
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', key).update(encoded).digest('base64url');
    return `${encoded}.${signature}`;
  }

  private readPayload<T>(value: string, key: string | Buffer): T | null {
    const [encoded, signature, ...rest] = String(value).split('.');
    if (!encoded || !signature || rest.length > 0) return null;
    const expected = createHmac('sha256', key).update(encoded).digest('base64url');
    if (!this.sameText(expected, signature)) return null;
    try {
      return JSON.parse(Buffer.from(encoded, 'base64url').toString()) as T;
    } catch {
      return null;
    }
  }

  // Compara dos textos sin que el tiempo delate cuántos caracteres coinciden
  private sameText(a: string, b: string) {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  // Públicos para la UT1015: el cambio y la recuperación de contraseña reutilizan
  // el mismo hash y la misma creación de sesiones que el login
  async withToken(user: {
    id: string;
    email: string | null;
    full_name: string;
  }) {
    const token = jwt.sign(
      { sub: user.id, jti: randomUUID() },
      this.config.getOrThrow<string>('JWT_SECRET'),
      { algorithm: 'HS256', expiresIn: SESSION_DAYS * 24 * 60 * 60 },
    );
    await this.prisma.authSession.create({
      data: {
        id: randomUUID(),
        token_hash: this.tokenHash(token),
        user_id: user.id,
        expires_at: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    return { token, user };
  }

  async hashPassword(password: string) {
    return bcrypt.hash(password, 12);
  }

  async verifyPassword(password: string, stored: string) {
    return bcrypt.compare(password, stored);
  }

  // Público para el cambio de correo, que guarda sus enlaces con el mismo hash
  tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
