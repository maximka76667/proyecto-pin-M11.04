// Etiquetar a un compañero en una nota con «@Nombre». El backend (notes/menciones.ts) avisa a
// quien se nombre así; aquí solo se ayuda a escribirlo: mientras se escribe «@Un», salen los
// compañeros cuyo nombre empieza así, y al tocar uno se completa «@Unai Soler ».

export type MentionCandidate = { id: string; full_name: string };

// Lo escrito tras la última «@» al final del texto, o null si no se está escribiendo una mención
// (sin otra «@», sin salto de línea y como mucho 30 letras: un nombre, no una frase)
export function mentionQuery(text: string): string | null {
  const match = /(?:^|\s)@([^@\n]{0,30})$/.exec(text);
  return match ? match[1] : null;
}

const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trimStart();

// Los compañeros (sin uno mismo) cuyo nombre, o alguna de sus palabras, empieza por lo escrito
export function mentionSuggestions(
  members: MentionCandidate[],
  query: string,
  myId: string,
  max = 5,
): MentionCandidate[] {
  const q = normalize(query);
  return members
    .filter((member) => member.id !== myId)
    .filter((member) => {
      const name = normalize(member.full_name);
      if (q === '') return true;
      if (name === q.trimEnd()) return false; // ya está escrito entero
      return name.startsWith(q) || name.split(' ').some((word) => word.startsWith(q));
    })
    .slice(0, max);
}

// Cambia la «@…» que se está escribiendo por el nombre completo del compañero
export function insertMention(text: string, member: MentionCandidate): string {
  const query = mentionQuery(text);
  if (query === null) return text;
  return `${text.slice(0, text.length - query.length)}${member.full_name.trim()} `;
}
