// Nombre de la casa: al crearla, al renombrarla (UpdateApartmentDto hereda de CreateApartmentDto)
// y al registrarse con casa. Antes solo valían letras sin tilde y números, sin espacios: «Piso
// Núñez» se rechazaba y la app quitaba los espacios sin avisar (F13). Ahora valen letras de
// cualquier idioma, números y espacios, con 3 a 50 caracteres en total. Desde H36 también la
// puntuación normal de un nombre o una dirección («Casa de María-José», «L'Hospitalet 3», «Piso C/
// Colón 12», «Ático 4.º B», «Calle Mayor, 5», «Casa (estudiantes)»), pero nunca < ni >. Tiene
// que empezar por una letra o un número. La misma regla en frontend/src/lib/household-name.ts
export const NOMBRE_DE_CASA = /^(?=.{3,50}$)[\p{L}\p{N}][\p{L}\p{N} .,'/()&º-]*$/u;

// Un solo mensaje: con @Length y @Matches por separado salía dos veces seguidas
export const NOMBRE_DE_CASA_MENSAJE =
  "El nombre debe tener entre 3 y 50 caracteres, empezar por una letra o un número y usar solo letras, números, espacios y . , ' / ( ) & º -";

// Antes de validar: sin espacios al principio ni al final, y uno solo entre palabras
export const normalizarNombreDeCasa = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
