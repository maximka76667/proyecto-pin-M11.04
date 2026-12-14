// Menciones en una nota: «@Nombre» de un compañero de la casa. No hay nombre de usuario, así que
// vale el nombre completo («@Unai Soler») o solo el primero («@Unai») si nadie más de la casa se
// llama igual. Sin distinguir mayúsculas ni tildes, y el nombre tiene que acabar ahí: «@Unaiii»
// no menciona a Unai. Si dos nombres encajan, gana el más largo («@Mar Albiol» frente a «@Mar»)

export type Miembro = { user_id: string; full_name: string };

// Minúsculas y sin tildes, letra a letra, para que las posiciones sigan coincidiendo con el texto
const normalizar = (texto: string) =>
  Array.from(texto, (letra) => letra.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()).join('');

const LETRA_O_NUMERO = /[\p{L}\p{N}]/u;

export function mencionados(contenido: string, miembros: Miembro[], autorId: string): string[] {
  if (!contenido.includes('@')) return [];
  const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? '';
  const veces = new Map<string, number>();
  for (const m of miembros) {
    const primero = normalizar(primerNombre(m.full_name));
    veces.set(primero, (veces.get(primero) ?? 0) + 1);
  }

  // Cada forma de nombrar a alguien, de la más larga a la más corta
  const formas = miembros
    .flatMap((m) => {
      const completo = normalizar(m.full_name.trim().replace(/\s+/g, ' '));
      const primero = normalizar(primerNombre(m.full_name));
      const lista = [{ user_id: m.user_id, nombre: completo }];
      if (primero !== completo && veces.get(primero) === 1) {
        lista.push({ user_id: m.user_id, nombre: primero });
      }
      return lista;
    })
    .filter((f) => f.nombre.length > 0)
    .sort((a, b) => b.nombre.length - a.nombre.length);

  const texto = normalizar(contenido).replace(/\s+/g, ' ');
  const encontrados = new Set<string>();
  for (let i = texto.indexOf('@'); i !== -1; i = texto.indexOf('@', i + 1)) {
    const resto = texto.slice(i + 1);
    const forma = formas.find(
      (f) => resto.startsWith(f.nombre) && !LETRA_O_NUMERO.test(resto.charAt(f.nombre.length)),
    );
    if (forma && forma.user_id !== autorId) encontrados.add(forma.user_id);
  }
  return [...encontrados];
}
