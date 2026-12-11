import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '../../common/current-user.decorator';
import { AccountService } from './account.service';
import { DeleteAccountDto } from './delete-account.dto';

// Rutas de la cuenta que necesitan los saldos (TransactionsModule). Van en su propio módulo
// porque TransactionsModule ya importa UsersModule y al revés sería circular
@Controller('users')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  // M11: eliminar mi cuenta. Pide la contraseña: 5 fallos cada 15 min por cuenta como mucho
  @Delete('me')
  deleteAccount(@CurrentUser() userId: string, @Body() dto: DeleteAccountDto) {
    return this.account.deleteAccount(userId, dto);
  }

  // M10: cierra el aviso «Te han sacado de…»
  @Post('me/removal-notice/dismiss')
  @HttpCode(200)
  dismissRemovalNotice(@CurrentUser() userId: string) {
    return this.account.dismissRemovalNotice(userId);
  }
}
