import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Type,
  mixin,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export const DEMASIADAS_PETICIONES = 'Demasiadas peticiones. Inténtalo más tarde.';

// Por encima de este número de IPs apuntadas, se borran las que ya han cumplido su ventana
const MAX_IPS_ANTES_DE_LIMPIAR = 10_000;

// Límite de peticiones por IP, en memoria, para rutas públicas (sin sesión). Cada llamada crea su
// propio guard con su propio contador, así que cada ruta cuenta por separado.
// No usa ThrottlerModule a propósito: no inyecta nada, y los specs que montan solo el controlador
// siguen funcionando sin importar el módulo. Detrás de un proxy, `req.ip` solo es la IP real si
// TRUST_PROXY_HOPS está definido (ver main.ts)
export function LimitePorIp(limite: number, ventanaMs: number): Type<CanActivate> {
  class LimitePorIpGuard implements CanActivate {
    private readonly contadores = new Map<string, { cuenta: number; hasta: number }>();

    canActivate(context: ExecutionContext): boolean {
      const http = context.switchToHttp();
      const ip = http.getRequest<Request>().ip ?? 'desconocida';
      const ahora = Date.now();
      if (this.contadores.size > MAX_IPS_ANTES_DE_LIMPIAR) this.limpiar(ahora);

      const actual = this.contadores.get(ip);
      if (!actual || actual.hasta <= ahora) {
        this.contadores.set(ip, { cuenta: 1, hasta: ahora + ventanaMs });
        return true;
      }

      actual.cuenta += 1;
      if (actual.cuenta > limite) {
        const segundos = Math.ceil((actual.hasta - ahora) / 1000);
        http.getResponse<Response>().setHeader('Retry-After', String(segundos));
        throw new HttpException(DEMASIADAS_PETICIONES, HttpStatus.TOO_MANY_REQUESTS);
      }
      return true;
    }

    private limpiar(ahora: number) {
      for (const [ip, { hasta }] of this.contadores) {
        if (hasta <= ahora) this.contadores.delete(ip);
      }
    }
  }
  return mixin(LimitePorIpGuard);
}
