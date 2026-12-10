import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/current-user.decorator';
import { AuthService } from './auth.service';
import { ExchangeDto } from './dto/exchange.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { PasswordThrottlerGuard } from './password/password-throttler.guard';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Registrar un correo sin verificar ya no da «en uso» y manda otro enlace: 5 por correo cada
  // 15 min, para que nadie pueda llenar la bandeja de otra persona
  @Post('register')
  @UseGuards(PasswordThrottlerGuard)
  @Throttle({ account: { limit: 5, ttl: FIFTEEN_MINUTES } })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Get('verify-email')
  async verifyEmail(
    @Query('token') token: string,
    @Query('redirect_uri') redirectUri: string | undefined,
    @Res() response: Response,
  ) {
    const result = token ? await this.auth.verifyEmail(token) : 'invalid';
    // Un enlace ya usado y sin caducar también vuelve a la app con un código nuevo (B9): así el
    // clic de la persona funciona aunque un escáner de correo lo haya abierto antes
    if (
      typeof result === 'object' &&
      redirectUri === this.auth.emailVerificationRedirectUri()
    ) {
      // Ni la sesión ni los datos del hogar van en la URL: la app canjea `code` con el verifier
      // que guardó al registrarse (POST /auth/exchange). Sin código, solo avisa de que inicie sesión
      return response.redirect(
        `${redirectUri}?${result.code ? `code=${encodeURIComponent(result.code)}&` : ''}verified=1`,
      );
    }
    response
      .status(200)
      .type('html')
      .send(
        typeof result === 'object' && result.status === 'confirmed'
          ? verificationPage('Email confirmado. Ya puedes volver a JOMIS')
          : result === 'used' || typeof result === 'object'
            ? verificationPage(
                'Este enlace ya se ha usado',
                'Tu correo ya está confirmado: entra en JOMIS con tu correo y tu contraseña.',
              )
            : verificationPage(
                'Este enlace no es válido o ha caducado',
                // H26 y H50: hasta ahora decía «Ya puedes volver a la aplicación», como si hubiera ido bien
                'Para recibir otro, vuelve a registrarte en JOMIS con el mismo correo.',
              ),
      );
  }

  // Los fallos se cuentan en AuthService.login (LoginAttempts): 10 por correo e IP y 50 por
  // correo cada 15 min, sin contar los aciertos. Aquí queda solo el límite general por IP
  @Post('login')
  @UseGuards(PasswordThrottlerGuard)
  @SkipThrottle({ account: true })
  login(@Body() dto: LoginDto, @Req() request: Request) {
    return this.auth.login(dto, String(request.ip));
  }

  // Canjea el código de la URL (email verificado o login con Google) por una sesión. Sin correo en
  // el cuerpo, el límite es por IP
  @Post('exchange')
  @HttpCode(200)
  @UseGuards(PasswordThrottlerGuard)
  @Throttle({ account: { limit: 20, ttl: FIFTEEN_MINUTES } })
  exchange(@Body() dto: ExchangeDto) {
    return this.auth.exchange(dto.code, dto.verifier);
  }

  @Get('me')
  async me(@CurrentUser() userId: string) {
    const user = await this.auth.getUser(userId);
    if (!user) throw new UnauthorizedException('Sesión no válida');
    return user;
  }

  @Post('logout')
  logout(@Headers('authorization') authorization?: string) {
    const token = authorization?.replace(/^Bearer\s+/i, '');
    return token ? this.auth.logout(token) : { success: true };
  }

  @Get('google/start')
  googleStart(@Query('callback_uri') callbackUri?: string) {
    return this.auth.googleAuthorizationUrl(callbackUri);
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() response: Response,
  ) {
    try {
      const result = await this.auth.googleCallback(code, state);
      // callbackUri ya se comprobó contra la lista de destinos permitidos al empezar
      const separator = result.callbackUri.includes('?') ? '&' : '?';
      response.redirect(
        `${result.callbackUri}${separator}code=${encodeURIComponent(result.code)}`,
      );
    } catch {
      const back = this.auth.googleErrorRedirect(state);
      response.redirect(`${back}${back.includes('?') ? '&' : '?'}google_error=1`);
    }
  }
}

// Página que se abre al pulsar el enlace del correo, con el diseño oscuro y lima de la app (los
// mismos colores que los correos de mail.service.ts). `detail` y `extra` (p. ej. un formulario)
// los escribe siempre el servidor: nunca llevan texto de la petición
export function verificationPage(
  message: string,
  detail = 'Ya puedes volver a la aplicación de JOMIS.',
  extra = '',
) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>JOMIS</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#1A1A1A;font-family:Aspekta,Arial,Helvetica,sans-serif;color:#FFFFFF">
<main style="width:100%;max-width:420px;padding:24px;box-sizing:border-box;text-align:center">
<p style="margin:0 0 24px;font-size:28px;font-weight:700;letter-spacing:4px;color:#E7FE54">JOMIS</p>
<div style="padding:32px 24px;background:#363636;border:1px solid #888888;border-radius:24px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:28px;font-weight:600">${message}</h1>
<p style="margin:0;font-size:15px;line-height:22px;color:#C5C5C5">${detail}</p>
${extra}
</div>
</main>
</body></html>`;
}
