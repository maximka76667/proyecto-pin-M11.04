import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

export const CARACTERES_NO_VALIDOS = 'El texto tiene caracteres no válidos';

// Postgres no admite el carácter nulo (\u0000) en un texto: Prisma da el error 22021 y la
// respuesta era un 500 (notas, descripción de tarea, nombre de documento, tramo de
// disponibilidad, token push, producto de un ticket…). Se rechaza aquí, en un solo sitio, antes
// de validar: el cuerpo, la query y los parámetros de la ruta, con todo lo que llevan dentro.
// Los archivos subidos no pasan por aquí (son 'custom'), y es bueno: una foto lleva bytes 0
const TIPOS_REVISADOS = new Set<ArgumentMetadata['type']>(['body', 'query', 'param']);
const PROFUNDIDAD_MAXIMA = 20;

function tieneNulo(valor: unknown, profundidad = 0): boolean {
  if (typeof valor === 'string') return valor.includes('\u0000');
  if (profundidad > PROFUNDIDAD_MAXIMA || valor === null || typeof valor !== 'object') return false;
  if (Array.isArray(valor)) return valor.some((v) => tieneNulo(v, profundidad + 1));
  return Object.entries(valor).some(
    ([clave, v]) => clave.includes('\u0000') || tieneNulo(v, profundidad + 1),
  );
}

@Injectable()
export class SinCaracteresNulosPipe implements PipeTransform {
  transform(valor: unknown, metadata: ArgumentMetadata) {
    if (TIPOS_REVISADOS.has(metadata.type) && tieneNulo(valor)) {
      throw new BadRequestException(CARACTERES_NO_VALIDOS);
    }
    return valor;
  }
}
