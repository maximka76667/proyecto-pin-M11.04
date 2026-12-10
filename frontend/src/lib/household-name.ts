// Nombre de la casa, con la misma regla que el backend (backend/src/apartments/dto/apartment-name.ts):
// letras de cualquier idioma, números, espacios y la puntuación normal de un nombre o una dirección
// (- ' . , / ( ) & º, H36), de 3 a 50 caracteres, empezando por letra o número. Nunca < ni >.
// Antes la app quitaba los espacios sin avisar y rechazaba las tildes (F13), y después rechazaba
// «Casa de María-José» o «Calle Mayor, 5» (H36)
const NOMBRE_DE_CASA = /^(?=.{3,50}$)[\p{L}\p{N}][\p{L}\p{N} .,'/()&º-]*$/u;

// El mismo texto que NOMBRE_DE_CASA_MENSAJE del backend
export const HOUSEHOLD_NAME_MESSAGE =
  "El nombre debe tener entre 3 y 50 caracteres, empezar por una letra o un número y usar solo letras, números, espacios y . , ' / ( ) & º -";

// Lo que se manda al backend: sin espacios al principio ni al final y uno solo entre palabras
export function normalizeHouseholdName(name: string) {
  return name.trim().replace(/\s+/g, ' ');
}

export function isValidHouseholdName(name: string) {
  return NOMBRE_DE_CASA.test(normalizeHouseholdName(name));
}
