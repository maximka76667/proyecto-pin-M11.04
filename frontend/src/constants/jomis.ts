// Colores del diseño JOMIS (modo oscuro con acento lima), los mismos que usan las pantallas ya
// rediseñadas en main (Perfil, JOMIS, Gastos, Tareas). Va aparte de expense-palette.ts, que en
// esta rama es una versión anterior, para no chocar con ella al fusionar main
export const Jomis = {
  background: '#1A1A1A',
  surface: '#363636',
  surfaceBehind: '#2B2B2B',
  border: '#888888',
  text: '#FFFFFF',
  textSecondary: '#C5C5C5',
  lime: '#E7FE54',
  limeBorder: '#C1D636',
  onLime: '#000000',
  roundButton: '#535358',
  // El mismo rojo que expense-palette.ts, legible sobre el fondo oscuro
  error: '#FF8A80',
} as const;

// Colores de persona del diseño (avatares y etiquetas de nombre)
export const PersonColors = {
  pink: '#DF9EE6',
  yellow: '#D9AE11',
  orange: '#E99070',
  blue: '#A1CAF4',
} as const;

export type PersonColor = keyof typeof PersonColors;

// Tarjeta teñida de un color, como los tonos de categoría de Gastos: fondo al 20 %, círculo del
// icono al 60 % y borde del color
const rgb: Record<PersonColor, string> = {
  pink: '223, 158, 230',
  yellow: '217, 174, 17',
  orange: '233, 144, 112',
  blue: '161, 202, 244',
};

export function tone(color: PersonColor) {
  return {
    background: `rgba(${rgb[color]}, 0.2)`,
    iconBackground: `rgba(${rgb[color]}, 0.6)`,
    border: PersonColors[color],
  };
}
