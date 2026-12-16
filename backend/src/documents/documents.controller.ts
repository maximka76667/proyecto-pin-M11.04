import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticatedGuard } from '../common/authenticated.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { CreateDocumentDto, UpdateDocumentDto, UUID_PATTERN } from './dto/document.dto';
import { DocumentoDemasiadoGrandeFilter, PESO_MAXIMO_DOCUMENTO } from './document-file';
import { DocumentsService } from './documents.service';

function assertUuid(value: string | undefined) {
  if (!value || !UUID_PATTERN.test(value)) {
    throw new BadRequestException('El identificador no es válido');
  }
}

// Con el límite, multer corta la subida en 10 MB en vez de cargar el archivo entero en
// memoria; el filtro convierte su 413 en un 400 con el mensaje de «más de 10 MB». Los topes de
// campos cortan los formularios con campos de sobra, como en el escáner: la app solo manda
// apartment_id, name y file o url (la url admite 2048 caracteres, de ahí fieldSize).
// defParamCharset: multer lee el nombre del archivo en latin1 si la petición no dice otra cosa, y
// los navegadores lo mandan en UTF-8: «Recibo_año.pdf» se guardaba como «Recibo_aÃ±o.pdf»
const SUBIDA = FileInterceptor('file', {
  limits: { fileSize: PESO_MAXIMO_DOCUMENTO, files: 1, fields: 6, fieldSize: 8192, parts: 8 },
  defParamCharset: 'utf8',
});

@Controller('documents')
@UseFilters(DocumentoDemasiadoGrandeFilter)
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(@Query('apartment_id') apartmentId: string, @CurrentUser() userId: string) {
    assertUuid(apartmentId);
    return this.documents.list(apartmentId, userId);
  }

  // multipart/form-data: campos apartment_id, name y, o bien "file", o bien "url"
  // El guard da el 401 antes de que SUBIDA lea hasta 10 MB en memoria (va antes que los interceptores)
  @Post()
  @UseGuards(AuthenticatedGuard)
  @UseInterceptors(SUBIDA)
  create(
    @CurrentUser() userId: string,
    @Body() dto: CreateDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.documents.create(userId, dto, file);
  }

  @Patch(':id')
  @UseGuards(AuthenticatedGuard)
  @UseInterceptors(SUBIDA)
  update(
    @Param('id') id: string,
    @CurrentUser() userId: string,
    @Body() dto: UpdateDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    assertUuid(id);
    return this.documents.update(id, userId, dto, file);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() userId: string) {
    assertUuid(id);
    return this.documents.remove(id, userId);
  }

  @Get(':id/access')
  access(@Param('id') id: string, @CurrentUser() userId: string) {
    assertUuid(id);
    return this.documents.access(id, userId);
  }
}
