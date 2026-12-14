import { registerDecorator, ValidationOptions } from 'class-validator';
import { fechaEnCasa } from '../../common/app-time-zone';
import { esFechaReal } from '../../common/validators/real-date.validator';

// El día de un turno: uno que existe y como mucho a un año de hoy (en la hora de la casa), hacia
// delante o hacia atrás. Antes valía 9999-12-31 o 0001-01-01: turnos que nadie va a hacer y que
// ensuciaban el calendario y el ranking
function desplazado(dia: string, años: number) {
  const fecha = new Date(`${dia}T00:00:00.000Z`);
  fecha.setUTCFullYear(fecha.getUTCFullYear() + años);
  return fecha.toISOString().slice(0, 10);
}

export function esDiaDeTurnoValido(valor: unknown): boolean {
  if (typeof valor !== 'string') return false;
  const dia = valor.slice(0, 10);
  if (!esFechaReal(dia)) return false;
  const hoy = fechaEnCasa();
  return dia >= desplazado(hoy, -1) && dia <= desplazado(hoy, 1);
}

export function IsDueDateInRange(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isDueDateInRange',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => esDiaDeTurnoValido(value),
        defaultMessage: () => 'El día del turno tiene que existir y estar a menos de un año de hoy',
      },
    });
  };
}
