import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { USER_ID } from './dev-session';

export const SESSION_EXPIRED = 'Tu sesión ha caducado. Vuelve a iniciar sesión';

// Devuelve el usuario verificado por AuthMiddleware. Sin token, en los tests o con
// NODE_ENV=development y ALLOW_DEV_SESSION=true usa el usuario de desarrollo. Nunca en otro
// entorno (un despliegue sin NODE_ENV no lo activa aunque tenga la variable) y nunca
// si llegó un token inválido: ese caso es una sesión caducada o revocada (p. ej. tras
// cambiar la contraseña en otro dispositivo) y tiene que dar 401 (PA-1015.02).
export function usuarioDeLaPeticion(context: ExecutionContext): string {
  const request = context
    .switchToHttp()
    .getRequest<{ userId?: string; authError?: boolean }>();
  if (request.userId) return request.userId;
  if (request.authError) throw new UnauthorizedException(SESSION_EXPIRED);

  const devSessionAllowed =
    process.env.NODE_ENV === 'test' ||
    (process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_SESSION === 'true');
  if (devSessionAllowed) return USER_ID;
  throw new UnauthorizedException('Necesitas iniciar sesión');
}

export const CurrentUser = createParamDecorator((_data, context: ExecutionContext): string =>
  usuarioDeLaPeticion(context),
);
