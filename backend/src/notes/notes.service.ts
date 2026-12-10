import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { asegurarMiembro } from '../common/membership';
import { CreateNoteDto } from './dto/create-note.dto';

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
  constructor(private readonly prisma: PrismaService) {}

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
    return this.prisma.apartmentNote.create({
      data: {
        apartment_id: dto.apartment_id,
        created_by: userId,
        content: dto.content,
        color: dto.color ?? null,
        icon: dto.icon ?? null,
      },
      select: NOTE_SELECT,
    });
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
