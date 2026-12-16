import { HttpException, HttpStatus } from '@nestjs/common';
import { TOO_MANY_ATTEMPTS } from './password/password-policy';

const WINDOW_MS = 15 * 60 * 1000;
// Fallos por correo desde una misma IP: frena a quien adivina contraseñas sin que un
// desconocido pueda dejarte fuera desde su máquina
const MAX_PER_EMAIL_AND_IP = 10;
// Fallos por correo en total, vengan de donde vengan: el tope contra un ataque repartido entre
// muchas IP. Alto a propósito, para que bloquear a alguien cueste mucho más que antes
const MAX_PER_EMAIL = 50;

// Límite de login que solo cuenta los intentos fallidos (H41). El limitador de @nestjs/throttler
// cuenta cada petición antes de saber si la contraseña era buena, así que diez inicios de sesión
// correctos bloqueaban la cuenta; y al contar solo por correo, cualquiera que supiera tu correo
// te dejaba sin entrar 15 minutos. En memoria, como el limitador: con varias instancias del
// backend cada una lleva su cuenta
export class LoginAttempts {
  private readonly failures = new Map<string, number[]>();

  // Comprueba el límite y apunta el intento como fallo ANTES de comparar la contraseña, que
  // tarda (bcrypt). Si se apuntase después, muchas peticiones a la vez pasarían todas la
  // comprobación con el contador a cero. Si la contraseña era buena, recordSuccess lo quita.
  // Devuelve la marca de tiempo del intento, que es lo que recordSuccess necesita para quitarlo
  reserveAttempt(email: string, ip: string) {
    if (
      this.recent(this.pairKey(email, ip)) >= MAX_PER_EMAIL_AND_IP ||
      this.recent(this.emailKey(email)) >= MAX_PER_EMAIL
    ) {
      throw new HttpException(TOO_MANY_ATTEMPTS, HttpStatus.TOO_MANY_REQUESTS);
    }
    const now = Date.now();
    for (const key of [this.pairKey(email, ip), this.emailKey(email)]) {
      const list = this.prune(key, now);
      list.push(now);
      this.failures.set(key, list);
    }
    // Las claves que nadie vuelve a consultar se quedarían para siempre: de vez en cuando se
    // barren las que ya no tienen fallos dentro de la ventana
    if (this.failures.size > 10_000) {
      for (const key of this.failures.keys()) this.recent(key);
    }
    return now;
  }

  // Entrar bien borra los fallos de esa IP: quien se equivoca unas veces y acierta no arrastra
  // el contador. Del correo en total solo se quita este intento, que no ha sido un fallo: los
  // demás se quedan, para que acertar desde una IP no limpie el rastro de un ataque desde otras
  recordSuccess(email: string, ip: string, attempt: number) {
    this.failures.delete(this.pairKey(email, ip));
    const key = this.emailKey(email);
    const list = this.failures.get(key);
    const index = list?.indexOf(attempt) ?? -1;
    if (list && index !== -1) {
      list.splice(index, 1);
      if (list.length === 0) this.failures.delete(key);
    }
  }

  private recent(key: string) {
    const list = this.prune(key, Date.now());
    if (list.length === 0) this.failures.delete(key);
    return list.length;
  }

  private prune(key: string, now: number) {
    return (this.failures.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  }

  private emailKey(email: string) {
    return `email:${email.trim().toLowerCase()}`;
  }

  private pairKey(email: string, ip: string) {
    return `${this.emailKey(email)}|ip:${ip}`;
  }
}
