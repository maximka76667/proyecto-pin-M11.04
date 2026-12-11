import { BadRequestException, type ValidationError } from '@nestjs/common';

// Los mensajes por defecto de class-validator están en inglés («name must be a string»,
// «property foo should not exist») y la app los enseña tal cual (H29). Los que el DTO trae
// escritos en español se respetan; solo se traducen los que siguen siendo los de la librería
const EN_INGLES = /\b(must|should|has failed|each value in)\b/;

const POR_REGLA: Record<string, (campo: string) => string> = {
  whitelistValidation: (campo) => `No se admite el campo «${campo}»`,
  isDefined: (campo) => `Falta el campo «${campo}»`,
  isNotEmpty: (campo) => `El campo «${campo}» es obligatorio`,
  arrayNotEmpty: (campo) => `El campo «${campo}» no puede estar vacío`,
  isString: (campo) => `El campo «${campo}» tiene que ser un texto`,
  isBoolean: (campo) => `El campo «${campo}» tiene que ser sí o no`,
  isInt: (campo) => `El campo «${campo}» tiene que ser un número entero`,
  isNumber: (campo) => `El campo «${campo}» tiene que ser un número`,
  isNumberString: (campo) => `El campo «${campo}» tiene que ser un número`,
  isArray: (campo) => `El campo «${campo}» tiene que ser una lista`,
  isUuid: (campo) => `El campo «${campo}» no es un identificador válido`,
  isEmail: () => 'El correo no es válido',
  isEnum: (campo) => `El campo «${campo}» no tiene un valor permitido`,
  isIn: (campo) => `El campo «${campo}» no tiene un valor permitido`,
  isDateString: (campo) => `El campo «${campo}» no es una fecha válida`,
  matches: (campo) => `El campo «${campo}» no tiene el formato correcto`,
  maxLength: (campo) => `El campo «${campo}» es demasiado largo`,
  minLength: (campo) => `El campo «${campo}» es demasiado corto`,
  max: (campo) => `El campo «${campo}» supera el máximo permitido`,
  min: (campo) => `El campo «${campo}» está por debajo del mínimo permitido`,
  arrayMaxSize: (campo) => `El campo «${campo}» tiene demasiados elementos`,
  arrayMinSize: (campo) => `El campo «${campo}» tiene muy pocos elementos`,
  nestedValidation: (campo) => `El campo «${campo}» no es válido`,
};

function mensajes(errores: ValidationError[], ruta = ''): string[] {
  return errores.flatMap((error) => {
    const campo = ruta ? `${ruta}.${error.property}` : error.property;
    const propios = Object.entries(error.constraints ?? {}).map(([regla, texto]) =>
      EN_INGLES.test(texto)
        ? (POR_REGLA[regla] ?? ((c: string) => `El campo «${c}» no es válido`))(campo)
        : texto,
    );
    return [...propios, ...mensajes(error.children ?? [], campo)];
  });
}

// Misma forma de respuesta que la de Nest por defecto ({ message: string[], error, statusCode })
export function validationExceptionFactory(errores: ValidationError[]) {
  return new BadRequestException(mensajes(errores));
}
