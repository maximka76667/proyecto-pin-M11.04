import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  Controller,
  ExceptionFilter,
  HttpException,
  PayloadTooLargeException,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { PasswordThrottlerGuard } from '../auth/password/password-throttler.guard';
import { AuthenticatedGuard } from '../common/authenticated.guard';
import { CurrentUser } from '../common/current-user.decorator';
import { responderErrorDeSubida } from '../common/errores-de-subida';
import { tipoDeImagen } from '../users/avatar-image';
import {
  FORMATO_NO_ADMITIDO,
  FOTO_MUY_GRANDE,
  PESO_MAXIMO_IMAGEN,
  ScannerService,
} from './scanner.service';

const UNA_HORA = 60 * 60 * 1000;
// HEIC/HEIF (fotos del iPhone): «ftyp» en el byte 4 y una de estas marcas detrás
const MARCAS_HEIF = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'];

// El tipo real de la foto por sus primeros bytes, no por el mimetype que declara el cliente
function tipoDeTicket(buffer: Buffer | undefined) {
  const tipo = tipoDeImagen(buffer);
  if (tipo || !buffer || buffer.length < 12) return tipo;
  if (buffer.toString('latin1', 4, 8) !== 'ftyp') return null;
  const marca = buffer.toString('latin1', 8, 12);
  if (!MARCAS_HEIF.includes(marca)) return null;
  return marca.startsWith('he') ? 'image/heic' : 'image/heif';
}

// Cuando la foto pasa del límite, multer responde 413 «File too large», en inglés. Se convierte
// en un 400 en español, como hacen los documentos (DocumentoDemasiadoGrandeFilter) y el avatar.
// Los topes de campos de multer («Too many fields») también; los demás 400 salen como siempre
@Catch(PayloadTooLargeException, BadRequestException)
class FotoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    responderErrorDeSubida(exception, host, FOTO_MUY_GRANDE);
  }
}

@Controller('scanner')
@UseFilters(FotoDemasiadoGrandeFilter)
export class ScannerController {
  constructor(private readonly scannerService: ScannerService) {}

  // Lee una foto de un ticket (multipart, campo "image") y devuelve los datos para
  // rellenar el formulario. No crea la transacción: eso lo hace el usuario al confirmar.
  // ?provider=gemini|openrouter fuerza un solo lector, sin respaldo automático.
  // Cada lectura cuesta dinero (Gemini / OpenRouter): solo con sesión y 20 por hora por persona.
  // AuthenticatedGuard da el 401 antes de que FileInterceptor lea la foto en memoria, y los
  // límites de multer cortan los formularios con campos de sobra (la app solo manda "image")
  @Post('ticket')
  @UseGuards(PasswordThrottlerGuard, AuthenticatedGuard)
  @Throttle({ account: { limit: 20, ttl: UNA_HORA } })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: PESO_MAXIMO_IMAGEN, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
    }),
  )
  escanearTicket(
    @CurrentUser() _userId: string,
    @UploadedFile() imagen: Express.Multer.File | undefined,
    @Query('provider') proveedor?: string,
  ) {
    if (imagen) {
      const tipo = tipoDeTicket(imagen.buffer);
      if (!tipo) {
        throw new BadRequestException(FORMATO_NO_ADMITIDO);
      }
      imagen.mimetype = tipo;
    }
    return this.scannerService.escanearTicket(imagen, proveedor);
  }
}
