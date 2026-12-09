import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { fechaEnCasa } from '../../common/app-time-zone';

// «Hoy» es el de la zona horaria de la casa (common/app-time-zone.ts, España por defecto), el
// mismo día que usa la app para la fecha por defecto. Antes se comparaba con la fecha UTC y de
// madrugada se rechazaba la fecha de hoy (F11). Mañana se rechaza a cualquier hora
@ValidatorConstraint({ name: 'notFutureDate', async: false })
class NotFutureDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (typeof value !== 'string') return true;

    return value.slice(0, 10) <= fechaEnCasa();
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} must not be a future date`;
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
