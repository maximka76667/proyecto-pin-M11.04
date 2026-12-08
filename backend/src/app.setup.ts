import { INestApplication, ValidationPipe } from '@nestjs/common';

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
  app.enableCors({ origin: allowedOrigins() });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
