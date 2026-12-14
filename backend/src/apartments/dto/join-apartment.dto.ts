import { IsString } from 'class-validator';

// Se une quien tiene la sesión. Ya no se acepta full_name: creaba un usuario sin correo ni
// contraseña dentro del piso con cualquier código de invitación
export class JoinApartmentDto {
  @IsString()
  invite_code!: string;
}
