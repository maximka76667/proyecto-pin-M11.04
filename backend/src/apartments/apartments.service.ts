import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { asegurarMiembro } from '../common/membership';
import { DocumentsStorageService } from '../documents/documents-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { UpdateApartmentDto } from './dto/update-apartment.dto';
import { JoinApartmentDto } from './dto/join-apartment.dto';
import { INVALID_INVITE_CODE, isInviteCode } from './invite-code';
import { MIEMBRO_UNIDO, MiembroUnido } from './apartment.events';

export const SOLO_ADMIN = 'Solo el administrador de la casa puede hacerlo';
// Cada persona vive en un solo piso (UT1017): para cambiar de piso, antes tiene que salir del suyo
export const SAL_ANTES_DE_CREAR = 'Sal de tu piso antes de crear otro';
export const SAL_ANTES_DE_UNIRTE = 'Sal de tu piso antes de unirte a otro';
export const CASA_CON_MIEMBROS =
  'Solo puedes borrar la casa cuando eres la única persona que vive en ella';

// P2002 al guardar la pertenencia: el índice único de UserApartment.user_id (o su clave
// primaria) ya tiene esa persona. Pasa cuando dos peticiones a la vez pasan las dos la
// comprobación de pisoDe(); la base de datos deja entrar solo a una
function pertenenciaRepetida(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = error.meta?.target;
  return Array.isArray(target)
    ? target.includes('user_id')
    : typeof target === 'string' && target.startsWith('UserApartment_');
}

@Injectable()
export class ApartmentsService {
  private readonly logger = new Logger(ApartmentsService.name);
  // Sin estado ni dependencias (lee la configuración en cada llamada). Se crea aquí y no se
  // inyecta para que los módulos que ya usan ApartmentsService no tengan que darlo también
  private readonly documentsStorage = new DocumentsStorageService();

  constructor(
    private readonly prisma: PrismaService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se emiten eventos ni hay avisos
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async create(createApartmentDto: CreateApartmentDto, currentUserId: string) {
    const { name, address } = createApartmentDto;
    if (await this.pisoDe(currentUserId)) {
      throw new ConflictException(SAL_ANTES_DE_CREAR);
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const apartment = await transaction.apartment.create({
          data: {
            name,
            address,
            landlord_id: currentUserId,
          },
        });

        await transaction.userApartment.create({
          data: { user_id: currentUserId, apartment_id: apartment.id },
        });
        // Ya tiene casa: el aviso «Te han sacado de…» de una anterior deja de tener sentido (M10)
        await transaction.user.updateMany({
          where: { id: currentUserId, removed_from_house: { not: null } },
          data: { removed_from_house: null },
        });

        return apartment;
      });
    } catch (error) {
      if (pertenenciaRepetida(error)) {
        throw new ConflictException(SAL_ANTES_DE_CREAR);
      }
      this.handlePrismaError(error);
    }
  }

  async generateInvitation(id: string, currentUserId: string) {
    // UT1017 (PA-1017.01): solo alguien de la casa genera su código. Antes cualquiera, sin sesión
    await asegurarMiembro(this.prisma, id, currentUserId);
    try {
      return await this.prisma.apartment.update({
        where: { id },
        data: { invite_code: randomUUID() } as unknown as Prisma.ApartmentUpdateInput,
        select: { id: true, invite_code: true },
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async join({ invite_code }: JoinApartmentDto, currentUserId: string) {
    if (typeof invite_code !== 'string') {
      throw new NotFoundException(
        'El código introducido no es válido o ha caducado',
      );
    }

    const normalizedCode = invite_code.trim();
    if (!isInviteCode(normalizedCode)) {
      throw new NotFoundException(INVALID_INVITE_CODE);
    }

    const apartment = await this.prisma.apartment.findUnique({
      where: { invite_code: normalizedCode },
      select: { id: true, name: true, address: true },
    });

    if (!apartment) {
      throw new NotFoundException(
        'El código introducido no es válido o ha caducado',
      );
    }

    // Volver a unirse a su propio piso no hace nada; a otro, solo después de salir del suyo
    const pisoActual = await this.pisoDe(currentUserId);
    if (pisoActual && pisoActual !== apartment.id) {
      throw new ConflictException(SAL_ANTES_DE_UNIRTE);
    }

    const yaEraMiembro = pisoActual === apartment.id;
    let user: { id: string; full_name: string };
    try {
      ({ user } = await this.prisma.userApartment.upsert({
        where: { user_id_apartment_id: { user_id: currentUserId, apartment_id: apartment.id } },
        create: { user_id: currentUserId, apartment_id: apartment.id },
        update: {},
        include: { user: { select: { id: true, full_name: true } } },
      }));
    } catch (error) {
      if (!pertenenciaRepetida(error)) throw error;
      // Otra petición le ha metido en una casa mientras tanto: si es esta, ya está dentro
      if ((await this.pisoDe(currentUserId)) !== apartment.id) {
        throw new ConflictException(SAL_ANTES_DE_UNIRTE);
      }
      user = await this.prisma.user.findUniqueOrThrow({
        where: { id: currentUserId },
        select: { id: true, full_name: true },
      });
    }

    if (!yaEraMiembro) {
      // Ya tiene casa: el aviso «Te han sacado de…» de una anterior deja de tener sentido
      await this.prisma.user.updateMany({
        where: { id: currentUserId, removed_from_house: { not: null } },
        data: { removed_from_house: null },
      });
      // M10: el resto de la casa recibe «X se ha unido a la casa»
      await this.events?.emitAsync(
        MIEMBRO_UNIDO,
        new MiembroUnido({
          apartment_id: apartment.id,
          user_id: user.id,
          user_name: user.full_name,
        }),
      );
    }

    return { apartment, user };
  }

  // UT1017: la casa del usuario, con cuántas personas viven en ella y si la administra. El
  // administrador es landlord_id, que create() rellena con quien crea la casa. Antes devolvía
  // todas las casas con sus códigos de invitación, y con ellos cualquiera podía unirse a
  // cualquier casa (PA-1017.01)
  async findMine(userId: string) {
    const memberships = await this.prisma.userApartment.findMany({
      where: { user_id: userId },
      select: {
        joined_at: true,
        apartment: {
          select: { id: true, name: true, address: true, landlord_id: true },
        },
      },
    });

    // Las personas se cuentan aquí y no con _count, que el Prisma en memoria de los tests no tiene
    const ids = memberships.map(({ apartment }) => apartment.id);
    const residents =
      ids.length > 0
        ? await this.prisma.userApartment.findMany({
            where: { apartment_id: { in: ids } },
            select: { apartment_id: true },
          })
        : [];
    const counts = new Map<string, number>();
    for (const { apartment_id } of residents) {
      counts.set(apartment_id, (counts.get(apartment_id) ?? 0) + 1);
    }

    return memberships.map(({ joined_at, apartment }) => ({
      id: apartment.id,
      name: apartment.name,
      address: apartment.address,
      members_count: counts.get(apartment.id) ?? 0,
      is_admin: apartment.landlord_id === userId,
      // Quién administra la casa, para que todos los miembros vean su rol (UT1701)
      admin_id: apartment.landlord_id,
      joined_at,
    }));
  }

  async findMembers(id: string, currentUserId: string) {
    // UT1017 (PA-1017.01): los nombres de una casa solo los ven sus miembros. Un piso que no
    // existe da el mismo 403 que uno ajeno
    await asegurarMiembro(this.prisma, id, currentUserId);

    // Solo user_apartments: es la misma regla que usa createFromReceipt para aceptar
    // participantes. El casero aparece si es miembro (create() lo añade al crear el piso).
    const members = await this.prisma.user.findMany({
      where: { user_apartments: { some: { apartment_id: id } } },
      select: { id: true, full_name: true, avatar_url: true },
      orderBy: { full_name: 'asc' },
    });

    return members.map((member) => ({
      ...member,
      isCurrentUser: member.id === currentUserId,
    }));
  }

  async update(id: string, updateApartmentDto: UpdateApartmentDto, currentUserId: string) {
    await this.asegurarAdministrador(id, currentUserId);

    try {
      return await this.prisma.apartment.update({
        where: { id },
        data: updateApartmentDto,
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async remove(id: string, currentUserId: string) {
    await this.asegurarAdministrador(id, currentUserId);

    // Las filas de los documentos se borran en cascada con la casa, pero los archivos del bucket
    // no: se apuntan antes y se borran después, solo si la casa se ha borrado de verdad
    const documentos = await this.prisma.apartmentDocument.findMany({
      where: { apartment_id: id, storage_path: { not: null } },
      select: { storage_path: true },
    });

    // Solo con el admin a solas (H49): antes borraba en cascada a todos los miembros, con sus
    // gastos y deudas sin saldar, sin avisar. La condición va en el propio borrado para que
    // nadie pueda unirse entre la comprobación y el delete
    let deleted;
    try {
      const { count } = await this.prisma.apartment.deleteMany({
        where: {
          id,
          user_apartments: { every: { user_id: currentUserId } },
        },
      });
      if (count === 0) throw new ConflictException(CASA_CON_MIEMBROS);
      deleted = { id };
    } catch (error) {
      this.handlePrismaError(error);
    }

    await this.removeStoredDocuments(
      documentos.flatMap((d) => (d.storage_path ? [d.storage_path] : [])),
    );
    return deleted;
  }

  // Un archivo que no se puede borrar solo se registra: la casa ya no existe y nadie puede
  // abrirlo (el bucket es privado y el enlace firmado lo da el servidor)
  private async removeStoredDocuments(paths: string[]) {
    const results = await Promise.allSettled(
      paths.map((path) => this.documentsStorage.remove(path)),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed > 0) {
      this.logger.warn(
        `Casa borrada: ${failed} de ${paths.length} archivos no se han podido borrar de Storage`,
      );
    }
  }

  // El piso en el que vive el usuario, o null si no vive en ninguno
  private async pisoDe(userId: string) {
    const membership = await this.prisma.userApartment.findFirst({
      where: { user_id: userId },
      select: { apartment_id: true },
    });
    return membership?.apartment_id ?? null;
  }

  // Editar o borrar la casa es cosa de su administrador (UT1017). Primero la pertenencia, para
  // que alguien de fuera reciba el mismo 403 que con el resto de datos de la casa
  private async asegurarAdministrador(apartmentId: string, userId: string) {
    await asegurarMiembro(this.prisma, apartmentId, userId);
    const apartment = await this.prisma.apartment.findUnique({
      where: { id: apartmentId },
      select: { landlord_id: true },
    });
    if (apartment?.landlord_id !== userId) {
      throw new ForbiddenException(SOLO_ADMIN);
    }
  }

  private handlePrismaError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictException('Ya tienes una casa con ese nombre');
      }
      if (error.code === 'P2025') {
        throw new NotFoundException('No se ha encontrado la casa');
      }
      if (error.code === 'P2003') {
        throw new ConflictException(
          'La casa tiene gastos o tareas y no se puede borrar',
        );
      }
    }
    throw error;
  }
}
