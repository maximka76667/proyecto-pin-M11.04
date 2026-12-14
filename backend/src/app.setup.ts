import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { SinCaracteresNulosPipe } from './common/sin-caracteres-nulos.pipe';
import { validationExceptionFactory } from './common/validation-messages';

// Desde qué webs se puede llamar a la API con el navegador: la web de la app (FRONTEND_URL), las
// que se añadan en CORS_ORIGINS separadas por comas (p. ej. previews de Vercel) y, fuera de
// producción, localhost. La app del móvil no pasa por CORS. Antes valía cualquier web
export function allowedOrigins(): (string | RegExp)[] {
  const origins: (string | RegExp)[] = [process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS ?? '').split(',')]
    .map((origin) => origin?.trim().replace(/\/+$/, ''))
    .filter((origin): origin is string => Boolean(origin));
  if (process.env.NODE_ENV !== 'production') {
    origins.push(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/);
  }
  return origins;
}

// Shared by main.ts and the tests so both validate requests the same way
export function configureApp(app: INestApplication) {
  // Cabeceras de seguridad (nosniff, HSTS, frame-ancestors, sin X-Powered-By…). Endurecimiento:
  // la API responde JSON y las únicas páginas HTML (verificar email, cambio de correo) son texto
  // con estilos en línea y un formulario que se envía a sí mismo. Por eso la CSP no permite nada
  // más; si alguna vez llevan script, imagen o fuente externa, hay que añadirlo aquí.
  // Cross-Origin-Resource-Policy se queda en same-origin: la web llama con fetch (CORS, al que no
  // afecta) y las fotos y documentos se sirven desde Supabase, no desde aquí
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          styleSrc: ["'unsafe-inline'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
        },
      },
    }),
  );
  // Las respuestas llevan sesiones, correos, deudas y nombres: ningún navegador ni proxy
  // intermedio debe guardarlas (en un ordenador compartido se verían con «Atrás» o en la caché)
  app.use((_request: unknown, response: { setHeader(name: string, value: string): void }, next: () => void) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.enableCors({ origin: allowedOrigins() });
  // Primero el carácter nulo, que en Postgres daba 500; después la validación de cada DTO
  app.useGlobalPipes(
    new SinCaracteresNulosPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );
}
