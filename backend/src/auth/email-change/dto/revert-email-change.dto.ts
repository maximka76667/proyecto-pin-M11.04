import { MaxLength } from 'class-validator';
import { IsRequiredText } from '../../../common/validators/required-text.validator';
import { PASSWORD_MESSAGES } from '../../password/password-policy';

// POST /auth/revert-email-change: lo manda el formulario de la página del enlace "No he sido yo"
export class RevertEmailChangeDto {
  @IsRequiredText({ message: PASSWORD_MESSAGES.required })
  @MaxLength(256)
  token!: string;
}
