import { ValidateIf, ValidationOptions } from 'class-validator';

// Como @IsOptional, pero solo para un campo que no se envía. @IsOptional también se salta las
// reglas con null, y en un PATCH null llegaba a Prisma: 500 en una columna obligatoria, o un
// importe que pasaba a 0 (auditoría del 16-12). Con esto, null se valida y da 400
export function IsOptionalNotNull(validationOptions?: ValidationOptions) {
  return ValidateIf((_dto: unknown, value: unknown) => value !== undefined, validationOptions);
}
