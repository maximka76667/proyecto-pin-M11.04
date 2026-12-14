import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { asegurarMiembro } from '../common/membership';
import { CreateNoteDto } from './dto/create-note.dto';
import { mencionados } from './menciones';
import { NOTA_CON_MENCIONES, NotaConMenciones } from './note.events';

const NOTE_SELECT = {
  id: true,
  apartment_id: true,
  created_by: true,
  content: true,
  color: true,
  icon: true,
  created_at: true,
  creator: { select: { full_name: true } },
} as const;

@Injectable()
export class NotesService {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Opcional: sin él (p. ej. en los tests que no lo dan) no se avisa a los etiquetados
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async list(apartmentId: string, userId: string) {
    await asegurarMiembro(this.prisma, apartmentId, userId);
    return this.prisma.apartmentNote.findMany({
      where: { apartment_id: apartmentId },
      select: NOTE_SELECT,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 50,
    });
  }

  async create(dto: CreateNoteDto, userId: string) {
    await asegurarMiembro(this.prisma, dto.apartment_id, userId);
    const nota = await this.prisma.apartmentNote.create({
      data: {
        apartment_id: dto.apartment_id,
        created_by: userId,
        content: dto.content,
        color: dto.color ?? null,
        icon: dto.icon ?? null,
      },
      select: NOTE_SELECT,
    });
    await this.avisarEtiquetados(nota);
    return nota;
  }

  // «@Nombre» en la nota: aviso a cada compañero etiquetado (menos a quien la escribe). Un fallo
  // aquí solo se registra: la nota ya está guardada y no se puede quedar sin respuesta
  private async avisarEtiquetados(nota: {
    id: string;
    apartment_id: string;
    created_by: string;
    content: string;
    creator: { full_name: string };
  }) {
    if (!this.events || !nota.content.includes('@')) return;
    try {
      const miembros = await this.prisma.userApartment.findMany({
        where: { apartment_id: nota.apartment_id },
        select: { user_id: true, user: { select: { full_name: true } } },
      });
      const ids = mencionados(
        nota.content,
        miembros.map((m) => ({ user_id: m.user_id, full_name: m.user.full_name })),
        nota.created_by,
      );
      if (ids.length === 0) return;
      await this.events.emitAsync(
        NOTA_CON_MENCIONES,
        new NotaConMenciones({
          id: nota.id,
          apartment_id: nota.apartment_id,
          autor_id: nota.created_by,
          autor_nombre: nota.creator.full_name,
          contenido: nota.content,
          mencionados: ids,
        }),
      );
    } catch (error) {
      const motivo = error instanceof Error ? error.message : 'error desconocido';
      this.logger.warn(`No se ha podido avisar a los etiquetados en la nota: ${motivo}`);
    }
  }

  async remove(id: string, userId: string) {
    const note = await this.prisma.apartmentNote.findUnique({
      where: { id },
      select: { id: true, apartment_id: true, created_by: true },
    });
    if (!note) throw new NotFoundException('Nota no encontrada');

    await asegurarMiembro(this.prisma, note.apartment_id, userId);
    if (note.created_by !== userId) {
      throw new ForbiddenException('Solo quien creó la nota puede borrarla');
    }

    await this.prisma.apartmentNote.delete({ where: { id } });
    return { deleted: true };
  }
}
