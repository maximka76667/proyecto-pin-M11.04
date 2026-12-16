import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { SESSION_EXPIRED } from '../../common/current-user.decorator';
import { MailService } from '../../mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth.service';
import { PASSWORD_MESSAGES } from '../password/password-policy';
import type { ChangeEmailDto } from './dto/change-email.dto';

const EMAIL_CHANGE_HOURS = 24;
// Lo que dura el enlace "No he sido yo" del aviso al correo antiguo
export const EMAIL_REVERT_DAYS = 7;
const SAME_EMAIL = 'Ese ya es tu correo';
const GOOGLE_ACCOUNT = 'Tu cuenta inicia sesión con Google: tu correo es el de Google';
export const EMAIL_CHANGE_SENT =
  'Te hemos enviado un enlace al correo nuevo. Pulsa en él para confirmar el cambio';

export type EmailChangeResult = 'confirmed' | 'invalid' | 'used' | 'taken' | 'notice_failed';
export type EmailRevertResult = 'reverted' | 'invalid' | 'used' | 'taken';

// Cambio de correo desde "Mi cuenta". El correo no cambia al pedirlo, sino al pulsar el enlace
// que llega a la dirección nueva. Así nadie puede poner un correo que no es suyo (que luego le
// abriría la cuenta de otra persona al entrar con Google) y una errata no deja a nadie fuera
@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  async requestChange(userId: string, dto: ChangeEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, password_hash: true },
    });
    if (!user) throw new UnauthorizedException(SESSION_EXPIRED);
    // El login con Google busca la cuenta por el correo: si se cambiase, al volver a entrar
    // con Google se crearía otra cuenta vacía
    if (!user.password_hash) throw new BadRequestException(GOOGLE_ACCOUNT);

    // 400 y no 401: la app trata el 401 como sesión caducada y cerraría la sesión
    if (!(await this.auth.verifyPassword(dto.current_password, user.password_hash))) {
      throw new BadRequestException(PASSWORD_MESSAGES.currentIncorrect);
    }

    const newEmail = dto.new_email;
    if (newEmail === user.email) throw new BadRequestException(SAME_EMAIL);
    // H51: la respuesta es la misma esté libre u ocupado el correo, como en el registro. Con un 409
    // cualquiera con sesión podía comprobar qué correos tienen cuenta en JOMIS.
    // Solo cuenta como ocupado el de una cuenta que alguien ha demostrado que es suya (verificada
    // o de Google). Una sin verificar no: si no, quien registrase un correo ajeno impediría a su
    // dueño ponérselo. Al confirmar, esa cuenta sin verificar se borra
    const taken = await this.prisma.user.findUnique({
      where: { email: newEmail },
      select: { id: true, email_verified_at: true, google_subject: true },
    });
    if (taken && (taken.email_verified_at || taken.google_subject)) {
      // No se crea ningún enlace: a esa dirección le llega un aviso, sin enlaces ni datos de
      // quien lo ha intentado, y quien lo pidió ve lo mismo que si hubiera salido bien
      void this.mail.sendEmailChangeTakenNotice(newEmail);
      return { message: EMAIL_CHANGE_SENT };
    }
    // Un correo que otra cuenta acaba de dejar y todavía puede recuperar con "No he sido yo".
    // El propio usuario sí puede volver a su correo de antes. Tampoco se dice nada
    const reserved = await this.reservedBy(newEmail);
    if (reserved && reserved !== user.id) return { message: EMAIL_CHANGE_SENT };

    // Un solo enlace pendiente: pedir otro cambio anula el anterior
    const rawToken = randomBytes(32).toString('hex');
    await this.prisma.$transaction([
      this.prisma.emailChangeToken.deleteMany({ where: { user_id: user.id } }),
      this.prisma.emailChangeToken.create({
        data: {
          id: randomUUID(),
          user_id: user.id,
          new_email: newEmail,
          token_hash: this.auth.tokenHash(rawToken),
          expires_at: new Date(Date.now() + EMAIL_CHANGE_HOURS * 60 * 60 * 1000),
        },
      }),
    ]);

    // Sin esperar: que Gmail tarde o falle no bloquea la respuesta
    void this.mail.sendEmailChangeLink(
      newEmail,
      `${this.backendUrl()}/auth/confirm-email-change?token=${encodeURIComponent(rawToken)}`,
    );
    return { message: EMAIL_CHANGE_SENT };
  }

  // M8: el cambio de correo que está esperando a que se pulse el enlace, si lo hay
  async pendingChange(userId: string) {
    const pending = await this.prisma.emailChangeToken.findFirst({
      where: { user_id: userId, consumed_at: null, expires_at: { gt: new Date() } },
      select: { new_email: true, expires_at: true },
      orderBy: { created_at: 'desc' },
    });
    return { pending: pending ?? null };
  }

  // M8: anula el cambio pendiente. El enlace que ya se mandó deja de valer
  async cancelChange(userId: string) {
    const { count } = await this.prisma.emailChangeToken.deleteMany({
      where: { user_id: userId, consumed_at: null },
    });
    return { cancelled: count > 0 };
  }

  // Lo que enseña la página del enlace del correo nuevo antes de pulsar el botón. No cambia nada:
  // los escáneres de los correos abren los enlaces solos
  async confirmStatus(token: string): Promise<'valid' | 'invalid' | 'used'> {
    const change = await this.prisma.emailChangeToken.findUnique({
      where: { token_hash: this.auth.tokenHash(token) },
      select: { consumed_at: true, expires_at: true },
    });
    if (!change) return 'invalid';
    if (change.consumed_at) return 'used';
    if (change.expires_at <= new Date()) return 'invalid';
    return 'valid';
  }

  async confirmChange(token: string): Promise<EmailChangeResult> {
    const change = await this.prisma.emailChangeToken.findUnique({
      where: { token_hash: this.auth.tokenHash(token) },
      include: { user: { select: { email: true, email_verified_at: true } } },
    });
    if (!change) return 'invalid';
    if (change.consumed_at) return 'used';
    if (change.expires_at <= new Date()) return 'invalid';

    // Alguien ha podido registrar, verificar o confirmar ese correo mientras tanto. Una cuenta sin
    // verificar no cuenta: no puede haber entrado nunca, así que no tiene datos, y se borra
    const taken = await this.prisma.user.findUnique({
      where: { email: change.new_email },
      select: { id: true, email_verified_at: true, google_subject: true },
    });
    const takenByOther = taken && taken.id !== change.user_id ? taken : null;
    if (takenByOther && (takenByOther.email_verified_at || takenByOther.google_subject)) {
      return 'taken';
    }
    const reserved = await this.reservedBy(change.new_email);
    if (reserved && reserved !== change.user_id) return 'taken';

    const oldEmail = change.user.email;
    const revertToken = randomBytes(32).toString('hex');
    let result: 'confirmed' | 'used';
    try {
      result = await this.prisma.$transaction(async (transaction) => {
        // Se marca como usado solo si nadie lo ha usado mientras tanto: con dos pulsaciones a la
        // vez, la segunda espera a la primera y aquí ya no encuentra la fila
        const consumed = await transaction.emailChangeToken.updateMany({
          where: { id: change.id, consumed_at: null },
          data: { consumed_at: new Date() },
        });
        if (consumed.count === 0) return 'used' as const;
        // Si entre medias se ha verificado, no se borra (count 0) y el update de abajo da P2002
        if (takenByOther) {
          await transaction.user.deleteMany({
            where: { id: takenByOther.id, email_verified_at: null, google_subject: null },
          });
        }
        // Pulsar el enlace demuestra que el correo nuevo es suyo
        await transaction.user.update({
          where: { id: change.user_id },
          data: { email: change.new_email, email_verified_at: new Date() },
        });
        await transaction.emailChangeToken.deleteMany({
          where: { user_id: change.user_id, id: { not: change.id } },
        });
        // El enlace "No he sido yo" para el correo antiguo
        if (oldEmail) {
          await transaction.emailRevertToken.create({
            data: {
              id: randomUUID(),
              user_id: change.user_id,
              old_email: oldEmail,
              token_hash: this.auth.tokenHash(revertToken),
              expires_at: new Date(Date.now() + EMAIL_REVERT_DAYS * 24 * 60 * 60 * 1000),
            },
          });
        }
        // Los códigos de recuperación se mandaron al correo antiguo
        await transaction.passwordResetCode.deleteMany({ where: { user_id: change.user_id } });
        return 'confirmed' as const;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'taken';
      }
      throw error;
    }
    if (result === 'used') return 'used';

    // Si no lo ha pedido la persona (sesión robada o contraseña conocida), este aviso es como se
    // entera, y su enlace es la única forma de deshacerlo. Por eso se espera: si no ha salido, el
    // cambio se anula, porque el dueño no tendría cómo recuperar la cuenta
    if (oldEmail) {
      const sent = await this.mail.sendEmailChangedNotice(
        oldEmail,
        change.new_email,
        `${this.backendUrl()}/auth/revert-email-change?token=${encodeURIComponent(revertToken)}`,
      );
      if (
        !sent &&
        (await this.undoUnnotifiedChange(change, oldEmail, change.user.email_verified_at, revertToken))
      ) {
        return 'notice_failed';
      }
    }
    return 'confirmed';
  }

  // Deja la cuenta como antes de confirmar y el enlace vuelve a valer, para probar otra vez cuando
  // Gmail responda. Solo si nadie ha tocado el correo mientras tanto. Lo que no se recupera no hace
  // falta: la cuenta sin verificar que se borró no tenía datos. Los códigos de recuperación se
  // borran: uno pedido mientras se esperaba a Gmail habrá llegado al correo nuevo y abriría la
  // cuenta. Devuelve false si no se ha podido anular (el correo se queda cambiado)
  private async undoUnnotifiedChange(
    change: { id: string; user_id: string; new_email: string },
    oldEmail: string,
    oldVerifiedAt: Date | null,
    revertToken: string,
  ) {
    this.logger.error(
      'No se ha podido avisar al correo antiguo de un cambio de correo: se anula el cambio',
    );
    try {
      await this.prisma.$transaction([
        this.prisma.user.updateMany({
          where: { id: change.user_id, email: change.new_email },
          data: { email: oldEmail, email_verified_at: oldVerifiedAt },
        }),
        this.prisma.emailRevertToken.deleteMany({
          where: { token_hash: this.auth.tokenHash(revertToken) },
        }),
        this.prisma.emailChangeToken.updateMany({
          where: { id: change.id },
          data: { consumed_at: null },
        }),
        this.prisma.passwordResetCode.deleteMany({ where: { user_id: change.user_id } }),
      ]);
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'error desconocido';
      this.logger.error(`No se ha podido anular el cambio de correo sin aviso: ${reason}`);
      return false;
    }
  }

  // Lo que enseña la página del enlace "No he sido yo" antes de pulsar el botón. No cambia nada:
  // los escáneres de los correos abren los enlaces solos y desharían cambios legítimos
  async revertStatus(token: string): Promise<'valid' | 'invalid' | 'used'> {
    const revert = await this.prisma.emailRevertToken.findUnique({
      where: { token_hash: this.auth.tokenHash(token) },
      select: { consumed_at: true, expires_at: true },
    });
    if (!revert) return 'invalid';
    if (revert.consumed_at) return 'used';
    if (revert.expires_at <= new Date()) return 'invalid';
    return 'valid';
  }

  // "No he sido yo". Quien cambió el correo sabía la contraseña, así que no basta con devolver el
  // correo: se cierran todas las sesiones y la contraseña deja de valer. Para volver a entrar, la
  // persona pide un código con "¿Has olvidado tu contraseña?", que ya le llega a su correo
  async revertChange(token: string): Promise<EmailRevertResult> {
    const revert = await this.prisma.emailRevertToken.findUnique({
      where: { token_hash: this.auth.tokenHash(token) },
    });
    if (!revert) return 'invalid';
    if (revert.consumed_at) return 'used';
    if (revert.expires_at <= new Date()) return 'invalid';

    const taken = await this.prisma.user.findUnique({
      where: { email: revert.old_email },
      select: { id: true },
    });
    if (taken && taken.id !== revert.user_id) return 'taken';

    // Una contraseña aleatoria que nadie conoce. No null: con null la recuperación no manda código
    const unusablePassword = await this.auth.hashPassword(randomBytes(32).toString('hex'));
    const userId = revert.user_id;
    try {
      return await this.prisma.$transaction(async (transaction) => {
        // Solo si nadie lo ha usado mientras tanto (dos pulsaciones a la vez)
        const consumed = await transaction.emailRevertToken.updateMany({
          where: { id: revert.id, consumed_at: null },
          data: { consumed_at: new Date() },
        });
        if (consumed.count === 0) return 'used' as const;
        await transaction.user.update({
          where: { id: userId },
          data: {
            email: revert.old_email,
            email_verified_at: new Date(),
            password_hash: unusablePassword,
            // Quien cambió el correo pudo entrar con Google y vincular el suyo: sin esto seguiría
            // entrando. El dueño lo vuelve a vincular al entrar con un Google de su correo
            google_subject: null,
          },
        });
        // Los enlaces de cambios POSTERIORES a este (los que haya encadenado quien entró) dejan de
        // valer. Los anteriores se quedan: así el enlace más antiguo, el del dueño, siempre gana
        await transaction.emailRevertToken.deleteMany({
          where: { user_id: userId, created_at: { gt: revert.created_at } },
        });
        await transaction.emailChangeToken.deleteMany({ where: { user_id: userId } });
        await transaction.passwordResetCode.deleteMany({ where: { user_id: userId } });
        await transaction.authSession.deleteMany({ where: { user_id: userId } });
        // Quien cambió el correo pudo registrar su móvil: deja de recibir los avisos de la cuenta
        await transaction.pushToken.deleteMany({ where: { user_id: userId } });
        return 'reverted' as const;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return 'taken';
      }
      throw error;
    }
  }

  // De quién es la reserva de un correo, si la hay: el usuario que lo dejó hace menos de
  // EMAIL_REVERT_DAYS días y todavía puede recuperarlo
  private async reservedBy(email: string) {
    const reservation = await this.prisma.emailRevertToken.findFirst({
      where: { old_email: email, consumed_at: null, expires_at: { gt: new Date() } },
      select: { user_id: true },
    });
    return reservation?.user_id ?? null;
  }

  private backendUrl() {
    return this.config.get<string>('BACKEND_URL') ?? 'http://localhost:3000';
  }
}
