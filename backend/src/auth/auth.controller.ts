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
import { VerifyEmailDto } from './dto/verify-email.dto';
import { PasswordThrottlerGuard } from './password/password-throttler.guard';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Origen de una URL para la CSP: «https://web» o, para la app nativa, su esquema («jomis:»)
function cspSource(url: string): string | null {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed.origin : parsed.protocol;
  } catch {
    return null;
  }
}

// El formulario lleva el token y la vuelta a la app tal cual llegaron en el enlace (escapados);
// el POST vuelve a comprobar que la vuelta es la permitida antes de redirigir
function verifyForm(token: string, redirectUri: string | undefined) {
  // Relativa a la página (/auth/verify-email): vale aunque el backend esté bajo un prefijo
  return `<form method="post" action="verify-email" style="margin:24px 0 0">
<input type="hidden" name="token" value="${escapeHtml(token)}">
${redirectUri ? `<input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}">` : ''}
<button type="submit" style="width:100%;min-height:48px;padding:12px 24px;border:1px solid #C1D636;border-radius:999px;background:#E7FE54;color:#000000;font-family:inherit;font-size:16px;font-weight:600;cursor:pointer">Confirmar mi correo</button>
</form>`;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Registrar un correo sin verificar ya no da «en uso» y manda otro enlace: 5 por correo e IP
  // cada 15 min (C2: solo por correo, un desconocido dejaba a su dueño sin poder registrarse), y
  // el límite "sweep" por IP
  @Post('register')
  @UseGuards(PasswordThrottlerGuard)
  @Throttle({ account: { limit: 5, ttl: FIFTEEN_MINUTES } })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  // Abrir el enlace del correo NO verifica nada: enseña un botón. Los escáneres de correo abren
  // los enlaces solos, y como cada enlace lleva la contraseña de quien se registró (decisión del
  // 2026-12-08), un escáner podía dejar la cuenta de otra persona con la contraseña de un intruso
  // que registró su correo. Igual que «No he sido yo» (email-change.controller.ts)
  @Get('verify-email')
  verifyEmailPage(
    @Query('token') token: unknown,
    @Query('redirect_uri') redirectUri: unknown,
    @Res() response: Response,
  ) {
    const page =
      typeof token === 'string' && token
        ? verificationPage(
            'Confirma tu correo',
            'Pulsa el botón para terminar de crear tu cuenta de JOMIS.',
            verifyForm(token, typeof redirectUri === 'string' ? redirectUri : undefined),
          )
        : verificationPage(
            'Este enlace no es válido o ha caducado',
            'Para recibir otro, vuelve a registrarte en JOMIS con el mismo correo.',
          );
    // La CSP general solo deja enviar formularios a esta misma web, y Chrome aplica form-action
    // también a la redirección que sigue al POST: aquí se añade la vuelta permitida a la app
    const appTarget = cspSource(this.auth.emailVerificationRedirectUri());
    if (appTarget) {
      response.setHeader(
        'Content-Security-Policy',
        `default-src 'none';style-src 'unsafe-inline';form-action 'self' ${appTarget};frame-ancestors 'none';base-uri 'none'`,
      );
    }
    response.status(200).type('html').send(page);
  }

  // El botón de la página de arriba: aquí sí se verifica
  @Post('verify-email')
  @HttpCode(200)
  async verifyEmail(@Body() dto: VerifyEmailDto, @Res() response: Response) {
    const token = dto.token;
    const redirectUri = dto.redirect_uri;
    const result = token ? await this.auth.verifyEmail(token) : 'invalid';
    // Un enlace ya usado y sin caducar también vuelve a la app con un código nuevo (B9): así el
    // clic de la persona funciona aunque un escáner de correo lo haya abierto antes
    if (
      typeof result === 'object' &&
      redirectUri === this.auth.emailVerificationRedirectUri()
    ) {
      // Ni la sesión ni los datos del hogar van en la URL: la app canjea `code` con el verifier
      // que guardó al registrarse (POST /auth/exchange). Sin código, solo avisa de que inicie sesión
      // 303: tras el POST del botón, el navegador abre la app con un GET
      return response.redirect(
        303,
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
