import { registerDecorator, ValidationOptions } from 'class-validator';

// Caracteres de control (saltos de línea incluidos), de ancho cero y de dirección (bidi). En un
// nombre, un título o un concepto no sirven para nada, y llegan tal cual a las push y a la app:
// con ellos se podía falsear un aviso («Ana: …\nTu cuenta se cerrará») o darle la vuelta al texto
// Todos están en el plano básico: basta con mirar cada unidad UTF-16
function esInvisible(codigo: number): boolean {
  return (
    codigo <= 0x1f ||
    (codigo >= 0x7f && codigo <= 0x9f) ||
    // 200C y 200D (unión de emojis compuestos como 👨‍👩‍👧 o 🏳️‍🌈) sí se dejan
    codigo === 0x200b ||
    codigo === 0x200e ||
    codigo === 0x200f ||
    (codigo >= 0x2028 && codigo <= 0x202e) ||
    (codigo >= 0x2060 && codigo <= 0x2069) ||
    codigo === 0xfeff
  );
}

export function esTextoDeUnaLinea(valor: unknown): boolean {
  if (typeof valor !== 'string') return true;
  for (let i = 0; i < valor.length; i++) {
    if (esInvisible(valor.charCodeAt(i))) return false;
  }
  return true;
}

// Para escribir en el log un texto que viene de fuera: cada carácter invisible pasa a ser un
// espacio, así nadie puede añadir líneas falsas al registro
export function enUnaLinea(texto: string): string {
  let limpio = '';
  for (let i = 0; i < texto.length; i++) {
    limpio += esInvisible(texto.charCodeAt(i)) ? ' ' : texto[i];
  }
  return limpio;
}

// Un texto de una sola línea y sin caracteres invisibles. Si no es un texto no dice nada: eso lo
// comprueban @IsString y compañía
export function IsSingleLineText(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSingleLineText',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => esTextoDeUnaLinea(value),
        defaultMessage: () =>
          `${propertyName} no puede llevar saltos de línea ni caracteres invisibles`,
      },
    });
  };
}
