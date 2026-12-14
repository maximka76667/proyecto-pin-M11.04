import type request from 'supertest';

// Reproduce una carrera siempre igual: hace `segunda` entera justo cuando `primera` llama a
// `metodo` de `objeto` (normalmente `$transaction`, donde ya ha pasado sus comprobaciones y va a
// escribir) y después deja seguir a `primera`. Devuelve las dos respuestas, en ese orden.
//
// Se cambia el método a mano y no con jest.spyOn: los métodos del Prisma en memoria ya son
// jest.fn, y spyOn devolvería el mismo mock, cuyo mockRestore le quita la implementación para los
// demás tests. Solo se intercepta la primera llamada: las de `segunda` van al método de verdad
export async function aLaVez(
  objeto: object,
  metodo: string,
  primera: () => request.Test,
  segunda: () => request.Test,
) {
  const destino = objeto as Record<string, (...args: unknown[]) => unknown>;
  const original = destino[metodo];
  let respuestaSegunda: request.Response | undefined;
  let pendiente = true;
  destino[metodo] = (...args: unknown[]) => {
    if (!pendiente) return original.apply(objeto, args);
    pendiente = false;
    return (async () => {
      respuestaSegunda = await segunda();
      return original.apply(objeto, args);
    })();
  };
  try {
    const respuestaPrimera = await primera();
    if (!respuestaSegunda) {
      throw new Error(`aLaVez: la primera petición no llegó a llamar a ${metodo}`);
    }
    return [respuestaPrimera, respuestaSegunda] as const;
  } finally {
    destino[metodo] = original;
  }
}
