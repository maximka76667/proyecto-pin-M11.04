import { fechaEnCasa } from '../common/app-time-zone';

// H32: un turno entregado después de que acabe su día (en la hora de la casa) da la mitad de los
// puntos, redondeando hacia abajo. Cuenta el momento de la entrega, no el de la verificación: si
// el verificador tarda, no lo paga quien la hizo a tiempo
export function entregaTardia(dueDate: Date, entregadaEn: Date): boolean {
  return fechaEnCasa(entregadaEn) > dueDate.toISOString().slice(0, 10);
}

export function puntosPorEntrega(
  puntos: number,
  dueDate: Date,
  entregadaEn: Date,
): number {
  return entregaTardia(dueDate, entregadaEn) ? Math.floor(puntos / 2) : puntos;
}
