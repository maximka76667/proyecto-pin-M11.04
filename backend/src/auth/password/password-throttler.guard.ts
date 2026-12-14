import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

// Clave con la que se cuentan los intentos del limitador "account" de auth.module.ts:
//  - si el cuerpo trae `email` (registro, recuperación, reset), por ese correo, haya sesión o
//    no. Es lo que evita que el abuso de una cuenta deje a las demás sin recuperación, que es lo
//    que pasaría contando por IP detrás de un proxy, donde todos los usuarios comparten la misma;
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
      return `email:${email.trim().toLowerCase()}`;
    }
    if (req.userId) return `user:${String(req.userId)}`;
    return `ip:${String(req.ip)}`;
  }
}
