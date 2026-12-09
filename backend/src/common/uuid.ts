// Cualquier id con forma de UUID (8-4-4-4-12 en hexadecimal), no solo los RFC 4122: los ids de la
// semilla no llevan versión ni variante válidas y @IsUUID() o el ParseUUIDPipe de Nest los rechazan
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Un valor de query puede llegar como array (?a=1&a=2) o no llegar: solo vale un texto con forma de UUID
export function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID_REGEX.test(valor);
}
