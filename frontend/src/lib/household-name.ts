// Nombre de la casa, con la misma regla que el backend (backend/src/apartments/dto/apartment-name.ts):
// letras de cualquier idioma, números y un espacio entre palabras, de 3 a 50 caracteres. Antes la
// app quitaba los espacios sin avisar y rechazaba las tildes: «Piso Núñez» no se podía crear (F13)
const NOMBRE_DE_CASA = /^(?=.{3,50}$)[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u;

export const HOUSEHOLD_NAME_MESSAGE =
  'Usa entre 3 y 50 letras o números, con espacios entre palabras.';

// Lo que se manda al backend: sin espacios al principio ni al final y uno solo entre palabras
export function normalizeHouseholdName(name: string) {
  return name.trim().replace(/\s+/g, ' ');
}

export function isValidHouseholdName(name: string) {
  return NOMBRE_DE_CASA.test(normalizeHouseholdName(name));
}
