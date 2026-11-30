import { Matches } from 'class-validator';

// Sin @IsUUID: los ids de prueba (22222222-...) no son UUID RFC válidos
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class GiveAdminRoleDto {
  // Miembro de la casa que pasa a administrarla (UT1017, PA-1017.05)
  @Matches(UUID_REGEX, { message: 'user_id debe ser un UUID válido' })
  user_id: string;
}
