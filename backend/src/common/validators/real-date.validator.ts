import { registerDecorator, ValidationOptions } from 'class-validator';

// AAAA-MM-DD de un día que existe. La ida y vuelta por Date rechaza 2026-02-30 o 2026-99-99,
// que Date corrige a otro día o deja en NaN y acababan en un 500 al calcular con ellos
export function esFechaReal(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

// Como @Matches(/^\d{4}-\d{2}-\d{2}$/), pero además el día tiene que existir
export function IsRealDate(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isRealDate',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => esFechaReal(value),
        defaultMessage: () => `${propertyName} debe ser una fecha real con el formato AAAA-MM-DD`,
      },
    });
  };
}
