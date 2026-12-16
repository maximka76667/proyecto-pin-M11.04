import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  IMAGEN_MUY_GRANDE,
  IMAGEN_NO_VALIDA,
  PESO_MAXIMO_AVATAR,
  tipoDeImagen,
  type TipoDeImagen,
} from './avatar-image';
import { UpdateUserDto } from './dto/update-user.dto';

// La extensión del archivo sale del tipo real de la imagen, nunca del nombre que manda el
// cliente: con «foto.html» el objeto del bucket público acababa en .html
const EXTENSION: Record<TipoDeImagen, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Datos de la pantalla "Mi cuenta". El hash se lee solo para saber si la cuenta tiene
  // contraseña (las de Google no) y nunca sale de aquí
  async getProfile(userId: string) {
    let user: any;
    try {
      user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          full_name: true,
          avatar_url: true,
          password_hash: true,
          chore_reminders: true,
          preferred_language: true,
          user_apartments: {
            select: {
              joined_at: true,
              apartment: {
                select: {
                  id: true,
                  name: true,
                  invite_code: true,
                  _count: { select: { user_apartments: true } },
                },
              },
            },
          },
        },
      });
    } catch {
      // Fallback en caso de que la columna avatar_url no exista todavía en la BD
      user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          full_name: true,
          password_hash: true,
          user_apartments: {
            select: {
              joined_at: true,
              apartment: {
                select: {
                  id: true,
                  name: true,
                  invite_code: true,
                  _count: { select: { user_apartments: true } },
                },
              },
            },
          },
        },
      });
    }

    if (!user) throw new UnauthorizedException('Sesión no válida');

    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      avatar_url: user.avatar_url ?? null,
      preferred_language: user.preferred_language ?? 'es',
      has_password: Boolean(user.password_hash),
      chore_reminders: user.chore_reminders ?? true,
      apartments: user.user_apartments.map(({ joined_at, apartment }: any) => ({
        id: apartment.id,
        name: apartment.name,
        invite_code: apartment.invite_code,
        members_count: apartment._count.user_apartments,
        ...(joined_at !== undefined && { joined_at }),
      })),
    };
  }

  async updateProfile(userId: string, updateUserDto: UpdateUserDto) {
    if (updateUserDto.full_name !== undefined) {
      const trimmed = updateUserDto.full_name.trim();
      if (!trimmed) {
        throw new BadRequestException('El nombre no puede estar vacío');
      }
      if (trimmed.length > 50) {
        throw new BadRequestException(
          'El nombre no puede superar los 50 caracteres',
        );
      }
      updateUserDto.full_name = trimmed;
    }

    const data: Prisma.UserUpdateInput = {
      ...(updateUserDto.full_name !== undefined && {
        full_name: updateUserDto.full_name,
      }),
      ...(updateUserDto.chore_reminders !== undefined && {
        chore_reminders: updateUserDto.chore_reminders,
      }),
      ...(updateUserDto.preferred_language !== undefined && {
        preferred_language: updateUserDto.preferred_language,
      }),
    };

    try {
      await this.prisma.user.update({
        where: { id: userId },
        data,
      });

      return this.getProfile(userId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Usuario no encontrado');
      }
      throw error;
    }
  }

  private async uploadToSupabaseStorage(
    userId: string,
    file: Express.Multer.File,
    tipo: TipoDeImagen,
  ): Promise<string> {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new InternalServerErrorException(
        'Falta la configuración de Supabase Storage',
      );
    }

    const extension = EXTENSION[tipo];
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const filename = `${userId}/avatar-${unique}.${extension}`;

    const uploadUrl = `${supabaseUrl}/storage/v1/object/avatars/${filename}`;
    let res: Response;
    try {
      res = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': tipo,
          'x-upsert': 'true',
        },
        body: new Uint8Array(file.buffer),
      });
    } catch {
      throw new BadGatewayException('No se ha podido conectar con Storage');
    }

    if (!res.ok) {
      throw new BadGatewayException('Error al subir la imagen a Storage');
    }

    return `${supabaseUrl}/storage/v1/object/public/avatars/${filename}`;
  }

  // Borra del bucket una foto que ya no se usa. Si falla, solo se registra: el perfil ya está
  // guardado y una foto de más en el bucket no rompe nada. Solo borra objetos de la carpeta del
  // propio usuario en el proyecto configurado, aunque el enlace guardado fuera otro
  private async deleteFromSupabaseStorage(
    userId: string,
    avatarUrl: string | null | undefined,
  ): Promise<void> {
    if (!avatarUrl) return;
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
    const prefix = `${supabaseUrl}/storage/v1/object/public/avatars/`;
    if (!supabaseUrl || !supabaseKey || !avatarUrl.startsWith(prefix)) return;

    const path = avatarUrl.slice(prefix.length);
    if (!path.startsWith(`${userId}/`) || path.includes('..')) return;

    try {
      const res = await fetch(`${supabaseUrl}/storage/v1/object/avatars/${path}`, {
        method: 'DELETE',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
      });
      if (!res.ok && res.status !== 404) {
        this.logger.warn(`No se ha podido borrar la foto anterior de Storage (${res.status})`);
      }
    } catch (err) {
      this.logger.warn(
        `No se ha podido borrar la foto anterior de Storage: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async updateAvatar(userId: string, file: Express.Multer.File | undefined) {
    if (!file) {
      throw new BadRequestException('No se ha proporcionado ninguna imagen');
    }
    if (file.size > PESO_MAXIMO_AVATAR) {
      throw new BadRequestException(IMAGEN_MUY_GRANDE);
    }
    // El tipo sale del contenido, no del mimetype que declara el cliente
    const tipo = tipoDeImagen(file.buffer);
    if (!tipo) {
      throw new BadRequestException(IMAGEN_NO_VALIDA);
    }

    const anterior = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatar_url: true },
    });
    if (!anterior) throw new NotFoundException('Usuario no encontrado');
    const avatarUrl = await this.uploadToSupabaseStorage(userId, file, tipo);

    // Cualquier fallo al guardar es un error de verdad. Antes se daba por «la columna aún no
    // existe» y se respondía 200 con la foto nueva sin haberla guardado (auditoría del 16-12)
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { avatar_url: avatarUrl },
      });
    } catch (error) {
      // La foto nueva no ha llegado al perfil: se borra para no dejarla suelta en Storage
      await this.deleteFromSupabaseStorage(userId, avatarUrl);
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Usuario no encontrado');
      }
      throw error;
    }
    // La foto vieja se borra solo cuando la nueva ya está guardada: si algo falla antes, el
    // perfil sigue apuntando a la anterior y tiene que existir
    if (anterior.avatar_url && anterior.avatar_url !== avatarUrl) {
      await this.deleteFromSupabaseStorage(userId, anterior.avatar_url);
    }
    return this.getProfile(userId);
  }

  // Primero se quita del perfil y después de Storage, como al cambiarla: antes se borraba el
  // archivo primero y, si fallaba el guardado, el perfil apuntaba a una foto que ya no existía
  async removeAvatar(userId: string) {
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatar_url: true },
    });
    if (!existingUser) throw new NotFoundException('Usuario no encontrado');

    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { avatar_url: null },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Usuario no encontrado');
      }
      throw error;
    }
    if (existingUser.avatar_url) {
      await this.deleteFromSupabaseStorage(userId, existingUser.avatar_url);
    }
    return this.getProfile(userId);
  }

  // Tutorial de bienvenida (UT1148). Solo escribe si todavía no estaba marcado, así que se
  // puede llamar varias veces (Omitir y Terminar, o dos dispositivos) y se queda la primera fecha
  async completeTutorial(userId: string) {
    await this.prisma.user.updateMany({
      where: { id: userId, tutorial_completed_at: null },
      data: { tutorial_completed_at: new Date() },
    });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tutorial_completed_at: true },
    });
    if (!user) throw new UnauthorizedException('Sesión no válida');
    return { tutorial_completed_at: user.tutorial_completed_at };
  }

  async getUserNames(userIds: string[]): Promise<Record<string, string>> {
    if (userIds.length === 0) {
      return {};
    }

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, full_name: true },
    });

    return Object.fromEntries(users.map((user) => [user.id, user.full_name]));
  }
}
