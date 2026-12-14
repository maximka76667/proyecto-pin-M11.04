import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

export const OTRA_PETICION_A_LA_VEZ =
  'Ha cambiado algo en la casa mientras tanto: vuelve a intentarlo';

const INTENTOS = 5;

// Transacción Serializable que se repite si Postgres la aborta por chocar con otra.
// Sirve para las comprobaciones que leen una tabla y escriben en otra: salir de la casa mira los
// gastos y borra la pertenencia; apuntar un gasto mira la pertenencia y escribe el gasto. En
// READ COMMITTED las dos pasan su comprobación y se escriben las dos (write skew); en
// Serializable Postgres aborta una, y al repetirla ya ve lo que hizo la otra y da su 4xx.
// Las excepciones de la propia transacción (4xx) no se repiten: salen tal cual.
//
// Para que Postgres vea el choque, las dos operaciones que chocan tienen que pasar por aquí, y la
// comprobación tiene que leer con `tx`. Nada de llamadas de red dentro (Google Calendar): la
// transacción se alarga, choca más con otras y puede pasar del `timeout` de abajo
export async function enSerializable<T>(
  prisma: PrismaService,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let intento = 1; ; intento++) {
    try {
      // Prisma corta una transacción interactiva a los 5 s. Con la latencia del pooler de
      // Supabase, aplicar un reparto grande (relee el contexto y crea los turnos uno a uno)
      // podía pasar de ahí y dar 500
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 15_000,
        maxWait: 10_000,
      });
    } catch (error) {
      if (!esChoque(error)) throw error;
      if (intento >= INTENTOS) throw new ConflictException(OTRA_PETICION_A_LA_VEZ);
      // Un poco de espera, distinta en cada una, para que las dos no vuelvan a chocar igual
      await new Promise((resolver) => setTimeout(resolver, intento * (10 + Math.random() * 30)));
    }
  }
}

// P2034 es «write conflict or deadlock». Un deadlock (40P01) o un fallo de serialización (40001)
// a veces llega como error desconocido, con el código de Postgres solo en el mensaje
function esChoque(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
    return true;
  }
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError ||
      error instanceof Prisma.PrismaClientUnknownRequestError) &&
    /\b(40001|40P01)\b|deadlock detected|could not serialize access/.test(error.message)
  );
}
