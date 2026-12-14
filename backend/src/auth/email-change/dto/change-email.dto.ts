import { Transform } from 'class-transformer';
import { IsEmail, Matches, MaxLength } from 'class-validator';
import { MaxBytes } from '../../../common/validators/max-bytes.validator';
import { IsRequiredText } from '../../../common/validators/required-text.validator';
import {
  CURRENT_PASSWORD_MAX_BYTES,
  PASSWORD_MESSAGES,
  SAFE_EMAIL_PATTERN,
} from '../../password/password-policy';

export const EMAIL_INVALIDO = 'Introduce un correo electrónico válido';
export const EMAIL_LARGO = 'El correo electrónico no puede superar los 254 caracteres';

const normalizarEmail = ({ value }: { value: unknown }) => {
  if (typeof value === 'string') return value.trim().toLowerCase();
  if (value === null) return '';
  return value;
};

// POST /auth/change-email. El usuario sale del token, nunca del cuerpo. Que la contraseña sea la
// correcta y que el correo esté libre lo comprueba el servicio
export class ChangeEmailDto {
  @Transform(normalizarEmail)
  @IsRequiredText({ message: PASSWORD_MESSAGES.required })
  @IsEmail({}, { message: EMAIL_INVALIDO })
  @Matches(SAFE_EMAIL_PATTERN, { message: EMAIL_INVALIDO })
  @MaxLength(254, { message: EMAIL_LARGO })
  new_email!: string;

  @IsRequiredText({ message: PASSWORD_MESSAGES.required })
  @MaxBytes(CURRENT_PASSWORD_MAX_BYTES, { message: PASSWORD_MESSAGES.tooLong })
  current_password!: string;
}
