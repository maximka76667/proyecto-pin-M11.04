import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { usuarioDeLaPeticion } from './current-user.decorator';

// El 401 de @CurrentUser llega tarde en las rutas con interceptores: Nest ejecuta los
// interceptores (p. ej. FileInterceptor, que lee toda la subida en memoria) antes de
// resolver los parámetros. Los guards van antes que los interceptores, así que este corta
// la petición sin sesión antes de leer el cuerpo. Usa la misma regla que @CurrentUser
@Injectable()
export class AuthenticatedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    usuarioDeLaPeticion(context);
    return true;
  }
}
