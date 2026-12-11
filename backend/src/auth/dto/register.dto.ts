import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  NOMBRE_DE_CASA,
  NOMBRE_DE_CASA_MENSAJE,
  normalizarNombreDeCasa,
} from '../../apartments/dto/apartment-name';
import { MaxBytes } from '../../common/validators/max-bytes.validator';
import { NOMBRE_LARGO } from '../../users/dto/update-user.dto';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MESSAGES,
  PASSWORD_PATTERN,
  SAFE_EMAIL_PATTERN,
} from '../password/password-policy';
import { IsSingleLineText } from '../../common/validators/single-line-text.validator';

export class RegisterDto {
  @IsEmail({}, { message: PASSWORD_MESSAGES.invalidEmail })
  @Matches(SAFE_EMAIL_PATTERN, { message: PASSWORD_MESSAGES.invalidEmail })
  email!: string;

  @IsString()
  @IsNotEmpty()
  // El mismo límite que al editar el perfil (H31): antes se podía entrar con 100 y no guardar
  // después el nombre sin recortarlo
  @MaxLength(50, { message: NOMBRE_LARGO })
  @IsSingleLineText()
  full_name!: string;

  // La misma regla que la app y que el cambio de contraseña de la UT1015:
  // 8 caracteres o más, con una letra y un número (PA-1014.05)
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_MESSAGES.policy })
  // bcrypt ignora lo que pase de 72 bytes: con más, dos contraseñas distintas valdrían igual
  @MaxBytes(PASSWORD_MAX_BYTES, { message: PASSWORD_MESSAGES.tooLong })
  password!: string;

  @IsOptional()
  @IsIn(['create', 'join'])
  household_mode?: 'create' | 'join';

  @IsOptional()
  @Transform(normalizarNombreDeCasa)
  @IsString()
  @Matches(NOMBRE_DE_CASA, { message: NOMBRE_DE_CASA_MENSAJE })
  household_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @IsSingleLineText()
  household_address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  invite_code?: string;
}
