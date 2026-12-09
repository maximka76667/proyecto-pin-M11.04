// Nombre de la casa: al crearla, al renombrarla (UpdateApartmentDto hereda de CreateApartmentDto)
// y al registrarse con casa. Antes solo valían letras sin tilde y números, sin espacios: «Piso
// Núñez» se rechazaba y la app quitaba los espacios sin avisar (F13). Ahora valen letras de
// cualquier idioma, números y un espacio entre palabras, con 3 a 50 caracteres en total
export const NOMBRE_DE_CASA = /^(?=.{3,50}$)[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u;

// Un solo mensaje: con @Length y @Matches por separado salía dos veces seguidas
export const NOMBRE_DE_CASA_MENSAJE =
  'El nombre debe tener entre 3 y 50 caracteres y solo contener letras y números (con espacios entre palabras)';

// Antes de validar: sin espacios al principio ni al final, y uno solo entre palabras
export const normalizarNombreDeCasa = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
