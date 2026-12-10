import { IsOptional, IsString, MaxLength } from 'class-validator';

// DELETE /users/me (M11). Con contraseña, la actual; las cuentas solo de Google no tienen, y
// confirman escribiendo ELIMINAR
export class DeleteAccountDto {
  @IsOptional()
  @IsString({ message: 'La contraseña tiene que ser texto' })
  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  password?: string;

  @IsOptional()
  @IsString({ message: 'La confirmación tiene que ser texto' })
  @MaxLength(20, { message: 'La confirmación es demasiado larga' })
  confirm?: string;
}
