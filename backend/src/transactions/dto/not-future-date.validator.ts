import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { fechaEnCasa } from '../../common/app-time-zone';
import { esFechaReal } from '../../common/validators/real-date.validator';

export const FECHA_NO_VALIDA =
  'Esa fecha no existe. Escríbela con el formato AAAA-MM-DD, por ejemplo 2026-11-30';

// «Hoy» es el de la zona horaria de la casa (common/app-time-zone.ts, España por defecto), el
// mismo día que usa la app para la fecha por defecto. Antes se comparaba con la fecha UTC y de
// madrugada se rechazaba la fecha de hoy (F11). Mañana se rechaza a cualquier hora
@ValidatorConstraint({ name: 'notFutureDate', async: false })
class NotFutureDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    // Una fecha que no existe ya la rechaza @IsRealDate con su propio mensaje: aquí no se
    // añade además «posterior a hoy» (H13)
    if (typeof value !== 'string' || !esFechaReal(value)) return true;

    return value.slice(0, 10) <= fechaEnCasa();
  }

  defaultMessage(args: ValidationArguments) {
    void args;
    return 'La fecha no puede ser posterior a hoy';
  }
}

export function IsNotFutureDate(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: NotFutureDateConstraint,
    });
  };
}
