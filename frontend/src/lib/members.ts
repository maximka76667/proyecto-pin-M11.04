// UT1701 · Miembros de la casa en Perfil y JOMIS. Las dos pantallas usan este mismo orden, así
// que cada persona tiene el mismo color en las dos

// Colores de persona del diseño JOMIS; con más de cuatro miembros se repiten
export const MEMBER_COLORS = ['#DF9EE6', '#D9AE11', '#E99070', '#A1CAF4'] as const;

type Named = { id: string; full_name: string };

// El administrador primero y después por nombre, como en el mockup
export function sortMembers<T extends Named>(members: T[], adminId?: string | null): T[] {
  return [...members].sort((a, b) => {
    if (a.id === adminId) return -1;
    if (b.id === adminId) return 1;
    return a.full_name.localeCompare(b.full_name, 'es');
  });
}

export function memberColor(index: number) {
  return MEMBER_COLORS[((index % MEMBER_COLORS.length) + MEMBER_COLORS.length) % MEMBER_COLORS.length];
}

export function memberRole(member: { id: string }, adminId?: string | null) {
  return member.id === adminId ? 'Administrador' : 'Miembro';
}

// La primera letra del nombre, entera: charAt(0) partía un emoji por la mitad y salía «�» (H43)
export function initialOf(name: string, fallback = '?') {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase('es-ES') : fallback;
}
