import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

// En producción, sin estas variables los enlaces de los correos y las vueltas de Google irían a
// localhost, CORS no dejaría entrar a la web y las sesiones no se podrían firmar: mejor no arrancar.
// TRUST_PROXY_HOPS también: casi todo despliegue va detrás de un proxy, y si se olvida, el servidor
// ve la IP del proxy para todos y los límites por IP (login, balance público) se comparten entre
// todos los usuarios. Sin proxy delante, poner 0 a propósito
const REQUIRED_IN_PRODUCTION = ['BACKEND_URL', 'FRONTEND_URL', 'JWT_SECRET', 'TRUST_PROXY_HOPS'];

// Las sesiones, los códigos de canje y (sin PASSWORD_RESET_SECRET) los códigos de recuperación se
// firman con HMAC-SHA256 usando estas claves: una corta se puede sacar por fuerza bruta con un
// solo token y con ella firmar sesiones de cualquiera. 32 caracteres aleatorios, como mínimo.
// Para generar una: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
const MIN_SECRET_LENGTH = 32;
const SIGNING_SECRETS = ['JWT_SECRET', 'PASSWORD_RESET_SECRET'];

function weakSecrets() {
  return SIGNING_SECRETS.filter((name) => {
    const value = process.env[name]?.trim();
    return value && value.length < MIN_SECRET_LENGTH;
  });
}

// Número de proxies delante (entero, 0 o más). Un valor como `true` o `1a` haría que Express
// confiase en cualquier cabecera o en ninguna sin avisar: mejor no arrancar
function proxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`TRUST_PROXY_HOPS tiene que ser un número entero (0 sin proxy, normalmente 1): "${raw}"`);
  }
  return Number(raw);
}

async function bootstrap() {
  const weak = weakSecrets();
  const hops = proxyHops();
  if (process.env.NODE_ENV === 'production') {
    const missing = REQUIRED_IN_PRODUCTION.filter((name) => !process.env[name]?.trim());
    if (missing.length > 0) {
      throw new Error(`Faltan variables de entorno obligatorias en producción: ${missing.join(', ')}`);
    }
    if (weak.length > 0) {
      throw new Error(
        `Claves demasiado cortas (mínimo ${MIN_SECRET_LENGTH} caracteres): ${weak.join(', ')}`,
      );
    }
  } else if (weak.length > 0) {
    // En desarrollo solo se avisa, para no dejar sin arrancar a quien tenga un .env antiguo
    new Logger('Bootstrap').warn(
      `Aviso: ${weak.join(', ')} tiene menos de ${MIN_SECRET_LENGTH} caracteres; en producción no arrancaría`,
    );
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);

  // Cuántos proxies hay delante. Sin la variable no se confía en ninguna cabecera, así que
  // nadie puede falsear su IP con X-Forwarded-For y saltarse los límites de intentos.
  // Al desplegar detrás de un proxy hay que poner el número de saltos (normalmente 1):
  // nunca `true`, que acepta la cabecera venga de donde venga. Sin esto, el servidor ve la
  // IP del proxy para todos y los límites por IP se comparten entre todos los usuarios.
  app.set('trust proxy', hops);

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
