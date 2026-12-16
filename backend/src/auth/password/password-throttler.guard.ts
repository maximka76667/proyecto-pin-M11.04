import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

// Clave con la que se cuentan los intentos del limitador "account" de auth.module.ts:
//  - si el cuerpo trae `email` (registro, recuperación, reset), por ese correo Y la IP, haya
//    sesión o no. Solo por correo (como era hasta el 16-12), un desconocido que supiera tu correo
//    agotaba el límite y te dejaba sin poder recuperar la contraseña ni registrarte mientras
//    repitiera. Con la IP en la clave, sus intentos no gastan los tuyos. Solo por IP tampoco:
//    detrás de un proxy todos comparten la misma y el abuso de una cuenta frenaría a las demás.
//    Lo que protege al correo atacado sigue estando en el servicio: un código de recuperación
//    nuevo como mucho cada 60 s (sin error) y 5 intentos por código (auditoría C2, decidido por
//    Unai);
//  - si no, con sesión (cambiar la contraseña o el correo, escáner), por usuario: quien robe una
//    sesión no se libra del límite cambiando de IP;
//  - si no hay ninguna de las dos cosas, por IP.
// El limitador "sweep" tiene su propio getTracker por IP y hace de red de seguridad.
@Injectable()
export class PasswordThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    // El correo del cuerpo manda aunque haya sesión: antes, mandar el token de cualquier cuenta
    // propia hacía que se contase por esa cuenta y se saltaba el límite del correo atacado
    // (registro, recuperación y reset de otra persona)
    const email = (req.body as { email?: unknown } | undefined)?.email;
    if (typeof email === 'string' && email.trim()) {
      return `email:${email.trim().toLowerCase()}|ip:${String(req.ip)}`;
    }
    if (req.userId) return `user:${String(req.userId)}`;
    return `ip:${String(req.ip)}`;
  }
}
