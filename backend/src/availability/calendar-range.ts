import { BadRequestException } from '@nestjs/common';

const UN_DIA = 24 * 60 * 60 * 1000;
// La app pide una semana (Calendario de la casa) o un día (asignar una tarea). 62 días deja
// sitio para pedir un mes entero sin permitir rangos de años, que generan megas de
// respuesta (una fila «Ocupado» por persona y día) y muchas lecturas a Google
export const MAX_DIAS_CALENDARIO = 62;

function fechaReal(texto: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const fecha = new Date(`${texto}T00:00:00.000Z`);
  // Ida y vuelta: rechaza 2026-02-30 o 2026-99-99, que Date corrige o deja en NaN
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto ? fecha : null;
}

// from incluido, to excluido, ambos YYYY-MM-DD
export function asegurarRangoDeCalendario(from: string, to: string) {
  const inicio = typeof from === 'string' ? fechaReal(from) : null;
  const fin = typeof to === 'string' ? fechaReal(to) : null;
  if (!inicio || !fin || inicio >= fin) {
    throw new BadRequestException('Invalid calendar date range');
  }
  if ((fin.getTime() - inicio.getTime()) / UN_DIA > MAX_DIAS_CALENDARIO) {
    throw new BadRequestException(`Calendar date range cannot exceed ${MAX_DIAS_CALENDARIO} days`);
  }
}
