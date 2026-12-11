import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { INVALID_INVITE_CODE, isInviteCode } from '../apartments/invite-code';
import { defaultFreeWeek } from '../availability/default-availability';
import { PrismaService } from '../prisma/prisma.service';
import { createHash, randomBytes, randomUUID, createHmac } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MailService } from '../mail/mail.service';
import type { RegisterDto } from './dto/register.dto';
import type { LoginDto } from './dto/login.dto';

const SESSION_DAYS = 30;
const EMAIL_IN_USE = 'Este correo electrónico ya está en uso';
const INVALID_CREDENTIALS = 'Correo o contraseña incorrectos';
const EMAIL_NOT_VERIFIED = 'Tienes que confirmar tu email antes de entrar';
const EMAIL_VERIFICATION_HOURS = 24;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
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
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, email_verified_at: true, google_subject: true },
    });
    // Solo está «en uso» una cuenta que alguien ha demostrado que es suya (verificada o de
    // Google). Una sin verificar no bloquea: si no, cualquiera podría registrar un correo
    // ajeno y dejar a su dueño sin poder registrarse
    if (existing && (existing.email_verified_at || existing.google_subject)) {
      throw new ConflictException(EMAIL_IN_USE);
    }
    // Un correo que alguien acaba de dejar al cambiarlo y que todavía puede recuperar con el
    // enlace "No he sido yo": si otro lo ocupase, el dueño ya no podría volver a él
    if (!existing) {
      const reserved = await this.prisma.emailRevertToken?.findFirst({
        where: { old_email: email, consumed_at: null, expires_at: { gt: new Date() } },
        select: { id: true },
      });
      if (reserved) throw new ConflictException(EMAIL_IN_USE);
    }

    const passwordHash = await this.hashPassword(dto.password);
    let user: { id: string; email: string | null; full_name: string };
    if (existing) {
      // La fila no se toca: la contraseña y el nombre van en el token y solo se aplican al
      // pulsar su enlace (ver verifyEmail)
      user = { id: existing.id, email: existing.email, full_name: fullName };
    } else {
      try {
        user = await this.prisma.user.create({
          data: {
            email,
            full_name: fullName,
            is_landlord: false,
            password_hash: passwordHash,
            email_verified_at: null,
            availability_free_slots: { create: defaultFreeWeek() },
          },
          select: { id: true, email: true, full_name: true },
        });
      } catch (error) {
        // Dos registros a la vez con el mismo email pasan los dos la comprobación de arriba;
        // el @unique de la base de datos para al segundo (PA-1014.02)
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(EMAIL_IN_USE);
        }
        throw error;
      }
    }
    const tokenStore = this.prisma.emailVerificationToken;
    if (!tokenStore) return { user };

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
        user_id: user.id,
        token_hash: this.tokenHash(rawToken),
        password_hash: passwordHash,
        full_name: fullName,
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
    return { user };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    // El mismo mensaje si el email no existe, la contraseña es mala o la cuenta es de Google,
    // para no revelar qué emails están registrados (PA-1014.04)
    if (
      !user?.password_hash ||
      !(await this.verifyPassword(dto.password, user.password_hash))
    ) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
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
      return 'used';
    }
    if (verification.expires_at <= new Date()) {
      return 'invalid';
    }

    const setup = verification.household_setup as
      | { mode: 'create'; name: string; address: string }
      | { mode: 'join'; invite_code: string }
      | null;
    let householdSetupFailed = false;
    await this.prisma.$transaction(
      async (transaction) => {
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
        await transaction.emailVerificationToken.update({
          where: { id: verification.id },
          data: { consumed_at: new Date() },
        });
        await transaction.emailVerificationToken.deleteMany({
          where: {
            user_id: verification.user_id,
            id: { not: verification.id },
            consumed_at: null,
          },
        });
        if (setup?.mode === 'create') {
          await transaction.apartment.create({
            data: {
              name: setup.name,
              address: setup.address,
              landlord_id: verification.user_id,
              user_apartments: { create: { user_id: verification.user_id } },
            },
          });
        } else if (setup?.mode === 'join') {
          // Un código que no es UUID haría fallar la consulta y deshacer la verificación entera
          const apartment = isInviteCode(setup.invite_code)
            ? await transaction.apartment.findUnique({
                where: { invite_code: setup.invite_code },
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
          } else {
            householdSetupFailed = true;
          }
        }
      },
    );
    const user = await this.prisma.user.findUnique({
      where: { id: verification.user_id },
      select: { id: true, email: true, full_name: true },
    });
    if (!user) return 'invalid';
    const session = await this.withToken(user);
    return {
      status: 'confirmed' as const,
      token: session.token,
      householdSetupFailed,
    };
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
      select: { user_id: true, expires_at: true },
    });
    if (
      !session ||
      session.user_id !== payload.sub ||
      session.expires_at <= new Date()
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

  googleAuthorizationUrl(callbackUri?: string) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    const redirectUri = this.config.get<string>('GOOGLE_AUTH_REDIRECT_URI');
    if (!clientId || !redirectUri)
      throw new ConflictException('Google no está configurado');
    const state = this.signState(
      `${redirectUri}|${callbackUri ?? ''}|${Date.now()}`,
    );
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'offline',
      prompt: 'select_account',
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` };
  }

  async googleCallback(code: string, state: string) {
    const [redirectUri, callbackUri] = this.verifyState(state).split('|');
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
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenResponse.ok || !token.access_token)
      throw new UnauthorizedException('No se pudo conectar con Google');
    const profileResponse = await fetch(
      'https://openidconnect.googleapis.com/v1/userinfo',
      { headers: { Authorization: `Bearer ${token.access_token}` } },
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
      name: profile.name?.trim() || profile.email.split('@')[0],
    });
    return { ...(await this.withToken(user)), callbackUri };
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

  private signState(value: string) {
    const secret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (!secret) throw new ConflictException('Google no está configurado');
    const encoded = Buffer.from(value).toString('base64url');
    return `${encoded}.${createHmac('sha256', secret).update(encoded).digest('base64url')}`;
  }

  private verifyState(state: string) {
    const [encoded, signature] = state.split('.');
    const secret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
    if (
      !encoded ||
      !signature ||
      !secret ||
      createHmac('sha256', secret).update(encoded).digest('base64url') !==
        signature
    )
      throw new UnauthorizedException('Estado OAuth no válido');
    return Buffer.from(encoded, 'base64url').toString();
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
