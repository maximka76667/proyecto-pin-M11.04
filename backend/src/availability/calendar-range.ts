import { BadRequestException } from '@nestjs/common';
import { esFechaReal } from '../common/validators/real-date.validator';

const UN_DIA = 24 * 60 * 60 * 1000;
// La app pide una semana (Calendario de la casa) o un día (asignar una tarea). 62 días deja
// sitio para pedir un mes entero sin permitir rangos de años, que generan megas de
// respuesta (una fila «Ocupado» por persona y día) y muchas lecturas a Google
export const MAX_DIAS_CALENDARIO = 62;

function fechaReal(texto: unknown) {
  return esFechaReal(texto) ? new Date(`${texto}T00:00:00.000Z`) : null;
}

// from incluido, to excluido, ambos YYYY-MM-DD
export function asegurarRangoDeCalendario(from: string, to: string) {
  const inicio = fechaReal(from);
  const fin = fechaReal(to);
  if (!inicio || !fin || inicio >= fin) {
    throw new BadRequestException('Las fechas del calendario no son válidas');
  }
  if ((fin.getTime() - inicio.getTime()) / UN_DIA > MAX_DIAS_CALENDARIO) {
    throw new BadRequestException(`El calendario no puede abarcar más de ${MAX_DIAS_CALENDARIO} días`);
  }
}
