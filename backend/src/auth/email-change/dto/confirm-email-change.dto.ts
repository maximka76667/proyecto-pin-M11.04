import { MaxLength } from 'class-validator';
import { IsRequiredText } from '../../../common/validators/required-text.validator';
import { PASSWORD_MESSAGES } from '../../password/password-policy';

// POST /auth/confirm-email-change: lo manda el botón de la página que abre el enlace del correo nuevo
export class ConfirmEmailChangeDto {
  @IsRequiredText({ message: PASSWORD_MESSAGES.required })
  @MaxLength(256)
  token!: string;
}
