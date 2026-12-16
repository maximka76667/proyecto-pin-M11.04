import { Body, Controller, Delete, Get, HttpCode, Post, Query, Res, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../../common/current-user.decorator';
import { verificationPage } from '../auth.controller';
import { PasswordThrottlerGuard } from '../password/password-throttler.guard';
import { ChangeEmailDto } from './dto/change-email.dto';
import { ConfirmEmailChangeDto } from './dto/confirm-email-change.dto';
import { RevertEmailChangeDto } from './dto/revert-email-change.dto';
import {
  EmailChangeService,
  type EmailChangeResult,
  type EmailRevertResult,
} from './email-change.service';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const PAGE_MESSAGE: Record<EmailChangeResult, string> = {
  confirmed: 'Correo cambiado. A partir de ahora entras con el nuevo',
  used: 'Este enlace ya se ha usado',
  invalid: 'Este enlace no es válido o ha caducado',
  taken: 'Ese correo ya lo usa otra cuenta. Tu correo no ha cambiado',
  notice_failed:
    'No hemos podido avisar a tu correo anterior, así que tu correo no ha cambiado. Vuelve a pulsar el enlace dentro de un rato',
};

export const CONFIRM_PAGE = {
  ask: 'Confirma tu correo nuevo',
  askDetail: 'Pulsa el botón para que tu cuenta de JOMIS pase a usar este correo.',
  button: 'Confirmar el cambio',
} as const;

export const REVERT_PAGE = {
  ask: '¿No has sido tú quien ha cambiado el correo?',
  askDetail:
    'Si lo deshaces, tu cuenta vuelve a tu correo de antes, se cierra la sesión en todos los dispositivos y tendrás que elegir una contraseña nueva.',
  button: 'Deshacer el cambio',
  reverted: 'Hemos devuelto tu correo y cerrado todas las sesiones',
  revertedDetail:
    'Para volver a entrar, pulsa «¿Has olvidado tu contraseña?» en JOMIS: el código te llegará a este correo. Elige una contraseña que no conozca nadie.',
  used: 'Este enlace ya se ha usado',
  invalid: 'Este enlace no es válido o ha caducado',
  taken: 'No hemos podido devolver tu correo porque ya lo usa otra cuenta',
} as const;

const PAGE_DETAIL: Record<EmailChangeResult, string | undefined> = {
  confirmed: undefined,
  used: 'Si ya cambiaste el correo, entra en JOMIS con el nuevo.',
  invalid: 'Pide un enlace nuevo desde «Cambiar correo» en la aplicación.',
  taken: 'Elige otro correo desde «Cambiar correo» en la aplicación.',
  notice_failed: ' ',
};

const REVERT_MESSAGE: Record<EmailRevertResult, [string, string?]> = {
  reverted: [REVERT_PAGE.reverted, REVERT_PAGE.revertedDetail],
  used: [REVERT_PAGE.used],
  invalid: [REVERT_PAGE.invalid],
  taken: [REVERT_PAGE.taken],
};

// Solo se llama con un token válido, que son 64 caracteres hexadecimales; se escapa igualmente
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function confirmForm(token: string) {
  // Relativa a la página (/auth/confirm-email-change): vale aunque el backend esté bajo un prefijo
  return `<form method="post" action="confirm-email-change" style="margin:24px 0 0">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<button type="submit" style="width:100%;min-height:48px;padding:12px 24px;border:1px solid #C1D636;border-radius:999px;background:#E7FE54;color:#000000;font-family:inherit;font-size:16px;font-weight:600;cursor:pointer">${CONFIRM_PAGE.button}</button>
</form>`;
}

function revertForm(token: string) {
  // Relativa a la página (/auth/revert-email-change): vale aunque el backend esté bajo un prefijo
  return `<form method="post" action="revert-email-change" style="margin:24px 0 0">
<input type="hidden" name="token" value="${escapeHtml(token)}">
<button type="submit" style="width:100%;min-height:48px;padding:12px 24px;border:1px solid #C1D636;border-radius:999px;background:#E7FE54;color:#000000;font-family:inherit;font-size:16px;font-weight:600;cursor:pointer">${REVERT_PAGE.button}</button>
</form>`;
}

@Controller('auth')
@UseGuards(PasswordThrottlerGuard)
export class EmailChangeController {
  constructor(private readonly emailChange: EmailChangeService) {}

  // 5 intentos cada 15 min por usuario: frena a quien pruebe contraseñas con una sesión robada
  @Post('change-email')
  @HttpCode(200)
  @Throttle({ account: { limit: 5, ttl: FIFTEEN_MINUTES } })
  changeEmail(@CurrentUser() userId: string, @Body() dto: ChangeEmailDto) {
    return this.emailChange.requestChange(userId, dto);
  }

  // M8: el cambio pendiente (a qué correo y hasta cuándo vale el enlace) y anularlo. Sin límite:
  // con sesión, no piden contraseña ni mandan correos. Heredaban el de la clase (5 cada 15 min
  // por usuario, el de change-email) y Perfil, que lo consulta al abrirse, dejaba de ver el aviso
  // del cambio pendiente a la sexta vez (auditoría del 16-12)
  @Get('change-email')
  @SkipThrottle({ account: true, sweep: true })
  pendingEmailChange(@CurrentUser() userId: string) {
    return this.emailChange.pendingChange(userId);
  }

  @Delete('change-email')
  @SkipThrottle({ account: true, sweep: true })
  cancelEmailChange(@CurrentUser() userId: string) {
    return this.emailChange.cancelChange(userId);
  }

  // Lo abre el enlace del correo nuevo, en el navegador. Abrirlo NO cambia nada: enseña un botón.
  // Los escáneres de correo abren los enlaces solos: si bastase con abrirlo, el correo de otra
  // persona podía quedar verificado en una cuenta ajena sin que nadie pulsase nada
  @Get('confirm-email-change')
  @Throttle({ account: { limit: 20, ttl: FIFTEEN_MINUTES } })
  async confirmEmailChangePage(@Query('token') token: unknown, @Res() response: Response) {
    const status =
      typeof token === 'string' && token ? await this.emailChange.confirmStatus(token) : 'invalid';
    const page =
      status === 'valid'
        ? verificationPage(CONFIRM_PAGE.ask, CONFIRM_PAGE.askDetail, confirmForm(token as string))
        : verificationPage(PAGE_MESSAGE[status], PAGE_DETAIL[status]);
    response.status(200).type('html').send(page);
  }

  // El botón de la página de arriba: aquí sí se cambia el correo. Responde una página, no JSON
  @Post('confirm-email-change')
  @Throttle({ account: { limit: 20, ttl: FIFTEEN_MINUTES } })
  async confirmEmailChange(@Body() dto: ConfirmEmailChangeDto, @Res() response: Response) {
    const result = await this.emailChange.confirmChange(dto.token);
    // Solo el cambio hecho manda «volver a la app»; si no ha salido, qué hacer ahora (H26)
    response
      .status(200)
      .type('html')
      .send(verificationPage(PAGE_MESSAGE[result], PAGE_DETAIL[result]));
  }

  // Enlace "No he sido yo" del aviso al correo antiguo. Abrirlo NO deshace nada: enseña un botón.
  // Los escáneres de correo (Outlook, antivirus) abren los enlaces solos, y si bastase con abrirlo
  // desharían cambios legítimos y dejarían la cuenta sin contraseña
  @Get('revert-email-change')
  @Throttle({ account: { limit: 20, ttl: FIFTEEN_MINUTES } })
  async revertEmailChangePage(@Query('token') token: unknown, @Res() response: Response) {
    const status =
      typeof token === 'string' && token ? await this.emailChange.revertStatus(token) : 'invalid';
    const page =
      status === 'valid'
        ? verificationPage(REVERT_PAGE.ask, REVERT_PAGE.askDetail, revertForm(token as string))
        : verificationPage(REVERT_MESSAGE[status][0], ' ');
    response.status(200).type('html').send(page);
  }

  // El botón de la página de arriba: aquí sí se deshace el cambio
  @Post('revert-email-change')
  @Throttle({ account: { limit: 20, ttl: FIFTEEN_MINUTES } })
  async revertEmailChange(@Body() dto: RevertEmailChangeDto, @Res() response: Response) {
    const result = await this.emailChange.revertChange(dto.token);
    const [message, detail] = REVERT_MESSAGE[result];
    response.status(200).type('html').send(verificationPage(message, detail ?? ' '));
  }
}
