import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import {
  ANTES_DA_EL_ROL,
  ApartmentMembershipService,
  CON_DEUDAS,
} from '../../apartments/apartment-membership.service';
import { SESSION_EXPIRED } from '../../common/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { TransactionsService } from '../../transactions/transactions.service';
import { UsersService } from '../users.service';
import type { DeleteAccountDto } from './delete-account.dto';

export const DA_EL_ROL_ANTES =
  'Antes de eliminar tu cuenta, da el rol de administrador a otro miembro de la casa';
export const CON_CUENTAS_PENDIENTES =
  'Tienes cuentas pendientes con alguien; sáldalas antes de eliminar tu cuenta';
export const CONTRASENA_INCORRECTA = 'La contraseña no es correcta';
export const ESCRIBE_ELIMINAR = 'Escribe ELIMINAR para confirmar';
export const NOMBRE_ELIMINADO = 'Usuario eliminado';
export const DEMASIADOS_INTENTOS =
  'Has fallado la contraseña demasiadas veces. Inténtalo dentro de 15 minutos';

// Fallos de contraseña al eliminar la cuenta: 5 cada 15 minutos por cuenta, en memoria. Frena a
// quien pruebe contraseñas con una sesión robada
const MAX_FALLOS = 5;
const VENTANA_MS = 15 * 60 * 1000;

// M11 · Eliminar mi cuenta (RGPD, y lo exigen Google Play y la App Store).
//
// No se borra la fila del usuario: sus gastos, pagos y turnos antiguos son parte del historial y
// de los saldos de los demás. Se anonimiza: se borra todo lo personal (sesiones, enlaces, push,
// calendario, disponibilidad, preferencias, avisos, notas y foto) y quedan solo «Usuario
// eliminado» y un correo inventado que nadie puede usar para entrar.
//
// Si sigue en una casa, primero sale de ella con las mismas reglas que «Abandonar la casa»
// (ApartmentMembershipService.leave): sin deber ni que le deban nada ni pagos sin confirmar, y el
// administrador da antes su rol si hay más gente (si está solo, la casa se borra). Así una cuenta
// eliminada siempre está a 0 con todo el mundo. Por si acaso, aquí se vuelve a comprobar en cada
// casa de su historial
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    private readonly users: UsersService,
    private readonly membership: ApartmentMembershipService,
  ) {}

  private readonly fallos = new Map<string, { cuenta: number; hasta: number }>();

  async deleteAccount(userId: string, dto: DeleteAccountDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password_hash: true, deleted_at: true },
    });
    if (!user || user.deleted_at) throw new UnauthorizedException(SESSION_EXPIRED);

    // 400 y no 401: la app trata el 401 como sesión caducada y cerraría la sesión
    if (user.password_hash) {
      const ahora = Date.now();
      const previos = this.fallos.get(userId);
      const vigente = previos && previos.hasta > ahora ? previos : undefined;
      if (vigente && vigente.cuenta >= MAX_FALLOS) {
        throw new HttpException(DEMASIADOS_INTENTOS, HttpStatus.TOO_MANY_REQUESTS);
      }
      // El intento se apunta como fallo ANTES de comparar (bcrypt tarda): si se apuntase después,
      // muchas peticiones a la vez pasarían todas la comprobación y el tope de 5 no frenaría nada.
      // Si la contraseña es buena, se borra abajo
      this.fallos.set(userId, {
        cuenta: (vigente?.cuenta ?? 0) + 1,
        hasta: vigente?.hasta ?? ahora + VENTANA_MS,
      });
      if (!dto.password || !(await bcrypt.compare(dto.password, user.password_hash))) {
        throw new BadRequestException(CONTRASENA_INCORRECTA);
      }
      this.fallos.delete(userId);
    } else if (dto.confirm?.trim().toUpperCase() !== 'ELIMINAR') {
      throw new BadRequestException(ESCRIBE_ELIMINAR);
    }

    const casa = await this.prisma.userApartment.findFirst({
      where: { user_id: userId },
      select: { apartment_id: true },
    });

    // Casas en las que vivió antes: ahí no puede quedar nada pendiente. Se mira antes de sacarle
    // de la casa actual, para no dejarle fuera de ella con la cuenta sin eliminar
    const casasConHistorial = await this.prisma.transaction.findMany({
      where: {
        OR: [{ from_user_id: userId }, { to_user_id: userId }],
        ...(casa ? { apartment_id: { not: casa.apartment_id } } : {}),
      },
      select: { apartment_id: true },
      distinct: ['apartment_id'],
    });
    for (const { apartment_id } of casasConHistorial) {
      if (await this.transactions.tieneCuentasPendientes(apartment_id, userId)) {
        throw new ConflictException(CON_CUENTAS_PENDIENTES);
      }
    }

    // Sale de su casa como en «Abandonar la casa» (avisa a los demás de que ya no está). Los
    // motivos para no dejarle salir se cuentan en términos de eliminar la cuenta
    if (casa) {
      try {
        await this.membership.leave(casa.apartment_id, userId);
      } catch (error) {
        if (error instanceof ConflictException) {
          const motivo = error.message;
          if (motivo === CON_DEUDAS) throw new ConflictException(CON_CUENTAS_PENDIENTES);
          if (motivo === ANTES_DA_EL_ROL) throw new ConflictException(DA_EL_ROL_ANTES);
        }
        throw error;
      }
    }

    // La foto, del bucket y del perfil (si falla Storage, solo se registra)
    await this.users.removeAvatar(userId).catch(() => undefined);

    const porUsuario = { where: { user_id: userId } };
    await this.prisma.$transaction([
      this.prisma.authSession.deleteMany(porUsuario),
      this.prisma.passwordResetCode.deleteMany(porUsuario),
      this.prisma.emailVerificationToken.deleteMany(porUsuario),
      this.prisma.emailChangeToken.deleteMany(porUsuario),
      this.prisma.emailRevertToken.deleteMany(porUsuario),
      this.prisma.pushToken.deleteMany(porUsuario),
      this.prisma.googleBusyBlock.deleteMany(porUsuario),
      this.prisma.googleCalendarConnection.deleteMany(porUsuario),
      this.prisma.availabilityFreeSlot.deleteMany(porUsuario),
      this.prisma.taskPreference.deleteMany(porUsuario),
      this.prisma.notification.deleteMany(porUsuario),
      this.prisma.apartmentNote.deleteMany({ where: { created_by: userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          email: `eliminado-${userId}@jomis.invalid`,
          full_name: NOMBRE_ELIMINADO,
          avatar_url: null,
          password_hash: null,
          google_subject: null,
          email_verified_at: null,
          is_landlord: false,
          chore_reminders: false,
          removed_from_house: null,
          deleted_at: new Date(),
        },
      }),
    ]);
    return { deleted: true };
  }

  // M10: la persona ya ha visto «Te han sacado de…»
  async dismissRemovalNotice(userId: string) {
    await this.prisma.user.updateMany({
      where: { id: userId, removed_from_house: { not: null } },
      data: { removed_from_house: null },
    });
    return { removed_from_house: null };
  }
}
