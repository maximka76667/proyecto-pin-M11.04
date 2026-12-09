// Los códigos de invitación son UUID (columna @db.Uuid). Se comprueba antes de buscar: un texto que
// no lo es haría fallar la consulta en PostgreSQL en vez de dar «no encontrado»
const INVITE_CODE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const INVALID_INVITE_CODE =
  'El código introducido no es válido o ha caducado';

export function isInviteCode(code: string) {
  return INVITE_CODE.test(code);
}
