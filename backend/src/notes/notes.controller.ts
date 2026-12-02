import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Param,
} from '@nestjs/common';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateNoteDto } from './dto/create-note.dto';
import { NotesService } from './notes.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  list(
    @Query('apartment_id') apartmentId: string,
    @CurrentUser() userId: string,
  ) {
    if (!apartmentId || !UUID_PATTERN.test(apartmentId)) {
      throw new BadRequestException('El id del piso no es válido');
    }
    return this.notes.list(apartmentId, userId);
  }

  @Post()
  create(@Body() dto: CreateNoteDto, @CurrentUser() userId: string) {
    return this.notes.create(dto, userId);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() userId: string) {
    if (!UUID_PATTERN.test(id)) {
      throw new BadRequestException('El id de la nota no es válido');
    }
    return this.notes.remove(id, userId);
  }
}
