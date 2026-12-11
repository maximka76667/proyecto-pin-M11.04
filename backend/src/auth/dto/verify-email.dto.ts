import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsRequiredText } from '../../common/validators/required-text.validator';
import { PASSWORD_MESSAGES } from '../password/password-policy';

// POST /auth/verify-email: lo manda el botón de la página que abre el enlace del correo
export class VerifyEmailDto {
  @IsRequiredText({ message: PASSWORD_MESSAGES.required })
  @MaxLength(256)
  token!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  redirect_uri?: string;
}
