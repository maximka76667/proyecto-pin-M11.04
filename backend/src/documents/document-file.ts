import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { responderErrorDeSubida } from '../common/errores-de-subida';
import { enUnaLinea } from '../common/validators/single-line-text.validator';
import { tipoDeImagen } from '../users/avatar-image';

export const PESO_MAXIMO_DOCUMENTO = 10 * 1024 * 1024; // 10 MB
export const MAX_DOCUMENTOS_POR_PISO = 50;
export const DOCUMENTO_MUY_GRANDE = 'El archivo no puede superar los 10 MB';
export const DOCUMENTO_NO_VALIDO = 'El archivo debe ser un PDF, JPG, PNG o WebP';

// Solo estos formatos: los abre cualquier móvil o navegador sin instalar nada. Word y Excel
// no (hace falta otra app); los documentos de Google se añaden como enlace
export type TipoDeDocumento =
  | 'application/pdf'
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp';

export const EXTENSION_DE: Record<TipoDeDocumento, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// El nombre con el que se descarga el archivo. El que manda el cliente puede llevar cualquier
// extensión («factura.pdf» que se baja como «x.html») o caracteres de dirección que le dan la
// vuelta al nombre: se quitan los invisibles y los que no valen en un nombre de archivo, y la
// extensión pasa a ser siempre la del tipo real. null si no queda nada (la app usa el título)
export function nombreDeDescarga(original: string | undefined, mime: TipoDeDocumento): string | null {
  const base = enUnaLinea(original ?? '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.[^.\s]{1,10}$/, '')
    .replace(/^[.\s]+/, '')
    .slice(0, 100)
    .trim();
  return base ? `${base}.${EXTENSION_DE[mime]}` : null;
}

// El tipo real sale de los primeros bytes del archivo, no del nombre ni del mimetype que
// manda el cliente, que cualquiera puede escribir como «application/pdf». Un vídeo con
// extensión .pdf no pasa. Devuelve null si no es uno de los formatos admitidos
export function tipoDeDocumento(buffer: Buffer | undefined): TipoDeDocumento | null {
  if (!buffer || buffer.length < 12) return null;
  if (buffer.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return tipoDeImagen(buffer);
}

// Cuando el archivo pasa del límite, multer responde 413; se convierte en un 400 con el
// mensaje de «más de 10 MB», igual que cuando el tamaño se comprueba en el servicio. Los topes
// de campos de multer pasan a un mensaje en español; los demás 400 salen como siempre
@Catch(PayloadTooLargeException, BadRequestException)
export class DocumentoDemasiadoGrandeFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    responderErrorDeSubida(exception, host, DOCUMENTO_MUY_GRANDE);
  }
}
