import { ArgumentsHost, HttpException, PayloadTooLargeException } from '@nestjs/common';
import type { Response } from 'express';

export const FORMULARIO_CON_DE_MAS = 'El formulario tiene datos de más';

// Errores de los topes de multer (campos, partes, archivos de más). Nest los convierte en un 400
// con el mensaje de multer en inglés («Too many fields») y deja el error original en `cause`. El
// del tamaño del archivo (LIMIT_FILE_SIZE) no está: llega como 413 y tiene su propio mensaje
const TOPES_DEL_FORMULARIO = new Set([
  'LIMIT_PART_COUNT',
  'LIMIT_FILE_COUNT',
  'LIMIT_FIELD_KEY',
  'LIMIT_FIELD_VALUE',
  'LIMIT_FIELD_COUNT',
  'LIMIT_UNEXPECTED_FILE',
  'LIMIT_FIELD_NESTING',
  'LIMIT_FIELD_ARRAY_INDEX',
]);

function esTopeDelFormulario(exception: HttpException) {
  const code = (exception.cause as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' && TOPES_DEL_FORMULARIO.has(code);
}

// Lo que responden los filtros de las subidas (documentos, avatar y escáner), que atrapan el 413
// y todos los 400 de su ruta:
//  - archivo demasiado grande: 400 con el mensaje en español de cada subida;
//  - topes de multer: 400 con un mensaje en español, que la app sabe traducir;
//  - cualquier otro 400 (la validación de los DTO, por ejemplo): tal cual lo respondería Nest
export function responderErrorDeSubida(
  exception: HttpException,
  host: ArgumentsHost,
  archivoMuyGrande: string,
) {
  const response = host.switchToHttp().getResponse<Response>();
  if (exception instanceof PayloadTooLargeException || esTopeDelFormulario(exception)) {
    response.status(400).json({
      statusCode: 400,
      error: 'Bad Request',
      message: exception instanceof PayloadTooLargeException ? archivoMuyGrande : FORMULARIO_CON_DE_MAS,
    });
    return;
  }
  const status = exception.getStatus();
  const body = exception.getResponse();
  response
    .status(status)
    .json(typeof body === 'object' && body !== null ? body : { statusCode: status, message: body });
}
