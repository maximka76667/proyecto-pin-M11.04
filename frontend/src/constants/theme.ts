/**
 * Todos los colores de la app, los tamaños de letra por plataforma y los espaciados.
 *
 * Colores (RNF-02): cada color se escribe UNA sola vez, en BaseColors. Los grupos que usan las
 * pantallas solo nombran esos colores, y las versiones transparentes se calculan con withAlpha.
 * Las pantallas no escriben colores sueltos: si falta uno, se añade aquí. La prueba de contraste
 * de RNF-02 lee este archivo.
 *
 * El diseño por defecto es Theme: oscuro con acento lima (el diseño nuevo, JOMIS). Palette
 * (claro, UT996) y ExpensePalette (versión anterior del diseño oscuro) son de diseños anteriores
 * que aún usan algunas pantallas; lo que comparten con Theme sale de Theme.
 * Los archivos de constants/ que antes tenían paletas (expense-palette.ts, onboarding.ts,
 * glow.ts) solo las reexportan. jomis.ts ya no existe: el diseño JOMIS es Theme.
 */

import '@/global.css';

import { Platform, type ViewStyle } from 'react-native';

// ─── Colores base: cada uno una sola vez ────────────────────────────────────────────────

export const BaseColors = {
  white: '#FFFFFF',
  black: '#000000',

  // Grises del diseño oscuro (JOMIS y Gastos)
  ink: '#1A1A1A',
  charcoal: '#2B2B2B',
  graphite: '#363636',
  slate: '#484848',
  smoke: '#535358',
  gray: '#888888',
  ash: '#B5B3B3',
  silver: '#C5C5C5',
  iron: '#656565',
  // Perfil y Miembros (UT1701)
  jet: '#262626',
  steel: '#9A9A9A',
  pewter: '#9C9C9C',
  gunmetal: '#303238',
  denim: '#6F9CCB',

  // Acento lima
  lime: '#E7FE54',
  limeDark: '#C1D636',
  olive: '#7C8F00',

  // Colores de persona y de categoría
  pink: '#DF9EE6',
  yellow: '#D9AE11',
  orange: '#E99070',
  blue: '#A1CAF4',
  // Versiones claras y oscuras de los colores de persona (notas de Inicio, etiquetas de Tareas)
  pinkLight: '#E8B3ED',
  blueLight: '#C4E0FF',
  orangeLight: '#F3B198',
  plum: '#B25FBC',
  plumDark: '#403542',
  maroon: '#7A3333',

  // Estelas de deslizar (Tareas y el botón deslizable)
  chartreuse: '#93A800',
  moss: '#4C5700',
  mint: '#5CFF9D',
  emerald: '#00E676',
  mintPale: '#E6FFF0',
  rose: '#FF6B8B',
  crimson: '#FF1744',
  blush: '#FFE0E6',

  // Tonos oscuros de Gastos
  mustard: '#B39A22',
  cocoa: '#49342F',
  navy: '#35404A',
  coral: '#FF8A80',
  periwinkle: '#CFD1E8',

  // Diseño claro de room8 (UT996)
  cream: '#F6F3EC',
  ivory: '#FBF8F1',
  sand: '#E8E2D6',
  linen: '#ECE7DD',
  forest: '#1F2A24',
  stone: '#6B7280',
  green: '#2F6B55',
  peach: '#F2B48C',
  butter: '#F2D184',
  sage: '#E3EBE4',
  lavender: '#DDD8F5',
  red: '#B3261E',

  // Banderas del selector de idioma (UT1030)
  flagRed: '#C8102E',
  flagYellow: '#FCDD09',
  flagBlue: '#0F47AF',
  flagNavy: '#012169',
  flagGreen: '#009B48',
  flagCrimson: '#DC143C',
} as const;

// Un color base con transparencia: withAlpha(BaseColors.blue, 0.2) da 'rgba(161, 202, 244, 0.2)'
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const B = BaseColors;

// ─── Diseño por defecto: oscuro con acento lima ─────────────────────────────────────────

export const Theme = {
  background: B.ink,
  surface: B.graphite,
  surfaceBehind: B.charcoal,
  border: B.gray,
  text: B.white,
  textSecondary: B.silver,
  // Mensajes de error (p. ej. al crear o unirse a una casa)
  textError: B.coral,
  lime: B.lime,
  limeBorder: B.limeDark,
  onLime: B.black,
  roundButton: B.smoke,
} as const;

// Lo que devuelve useTheme(). La app solo tiene el diseño oscuro con lima, así que el modo claro
// y el oscuro del sistema dan lo mismo
const esquemaPorDefecto = {
  text: Theme.text,
  background: Theme.background,
  backgroundElement: Theme.surface,
  backgroundSelected: Theme.surfaceBehind,
  textSecondary: Theme.textSecondary,
} as const;

export const Colors = {
  light: esquemaPorDefecto,
  dark: esquemaPorDefecto,
} as const;

// Los avisos cortos (Toast): el borde y el icono dicen qué tipo de aviso es
export const ToastColors = {
  success: B.lime,
  error: B.coral,
  info: B.blue,
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

// Colores de persona del diseño (avatares y etiquetas de nombre)
export const PersonColors = {
  pink: B.pink,
  yellow: B.yellow,
  orange: B.orange,
  blue: B.blue,
} as const;

export type PersonColor = keyof typeof PersonColors;

// Tarjeta teñida de un color, como los tonos de categoría de Gastos: fondo al 20 %, círculo del
// icono al 60 % y borde del color
export function tone(color: PersonColor) {
  return {
    background: withAlpha(PersonColors[color], 0.2),
    iconBackground: withAlpha(PersonColors[color], 0.6),
    border: PersonColors[color],
  };
}

// ─── Diseños anteriores, aún en uso ─────────────────────────────────────────────────────

// Versión anterior del diseño oscuro, la de Gastos (antes en expense-palette.ts). Lo que comparte
// con el diseño por defecto sale de Theme
export const ExpensePalette = {
  background: Theme.background,
  surface: Theme.surface,
  text: Theme.text,
  secondary: Theme.textSecondary,
  textSecondary: Theme.textSecondary,
  muted: Theme.textSecondary,
  accent: Theme.lime,
  primary: Theme.lime,
  onPrimary: Theme.onLime,
  border: Theme.border,
  buttonBorder: B.olive,
  navBackground: withAlpha(B.ash, 0.4),
  backButtonBackground: withAlpha(B.periwinkle, 0.2),
  segment: B.slate,
  // Fondo de los botones de borrar
  danger: B.red,
  // Asa de las hojas que se deslizan desde abajo
  handle: B.iron,
  // Fondo de borrar más apagado (Inicio)
  dangerMuted: B.maroon,
  peach: B.cocoa,
  sun: B.mustard,
  mint: B.navy,
  error: Theme.textError,
  tones: {
    supplies: tone('blue'),
    utilities: tone('yellow'),
    maintenance: tone('pink'),
    entertainment: tone('orange'),
    other: tone('blue'),
    payment: tone('blue'),
  },
} as const;

// Diseño claro de room8 (maquetas de UT996, antes en onboarding.ts)
export const Palette = {
  background: B.cream,
  surface: B.ivory,
  border: B.sand,
  segment: B.linen,
  text: B.forest,
  textSecondary: B.stone,
  primary: B.green,
  onPrimary: B.white,
  peach: B.peach,
  sun: B.butter,
  mint: B.sage,
  lavender: B.lavender,
  error: B.red,
} as const;

// ─── Capas y brillos ────────────────────────────────────────────────────────────────────
// Colores con transparencia. No entran en la prueba de contraste: el resultado depende de lo
// que haya debajo

// Capa oscura detrás de un diálogo, una hoja o el recorrido del tutorial
export const Overlay = {
  backdrop: withAlpha(B.black, 0.65),
  // Velo oscuro muy suave sobre un color (la flecha del aviso de Google en Disponibilidad)
  tint: withAlpha(B.black, 0.12),
} as const;

// Efecto cristal sobre el fondo oscuro: el círculo de la flecha de Tareas y las flechas de semana
export const Glass = {
  fill: withAlpha(B.white, 0.17),
  rim: withAlpha(B.white, 0.4),
  // Brillo por dentro arriba, borde oscuro por dentro abajo y sombra por fuera
  highlight: withAlpha(B.white, 0.45),
  shade: withAlpha(B.black, 0.2),
  shadow: withAlpha(B.black, 0.4),
  // Borde biselado de los círculos de cristal (GlassCircle): brillante arriba a la izquierda y
  // abajo a la derecha, casi invisible en los otros dos lados, como en el diseño de Inicio. Color
  // y opacidad van por separado: en el móvil, el degradado de SVG ignora la transparencia de un
  // color rgba y el borde salía blanco del todo
  rimColor: B.white,
  rimBrightOpacity: 0.62,
  rimFaintOpacity: 0.06,
  // Fondo de una flecha en reposo, con el ratón encima y pulsada
  idle: withAlpha(B.white, 0),
  hover: withAlpha(B.white, 0.14),
  pressed: withAlpha(B.white, 0.22),
} as const;

// Texto oscuro sobre una tarjeta de color (las tareas de Tareas)
export const TextOnColor = {
  strong: withAlpha(B.black, 0.75),
  // Tarea hecha que falta verificar
  muted: withAlpha(B.black, 0.65),
} as const;

// Brillos del acento lima
export const Glow = {
  lime: withAlpha(B.lime, 0.32),
  // Más fuerte, con el ratón encima del botón deslizable
  limeStrong: withAlpha(B.lime, 0.6),
  // El mismo brillo en rosa, para los botones rosas de Inicio
  pink: withAlpha(B.pink, 0.32),
  pinkStrong: withAlpha(B.pink, 0.6),
} as const;

// Brillo lima suave: el mismo para el botón deslizable y para el día seleccionado (antes en glow.ts)
export const LIME_GLOW: ViewStyle = {
  boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 24, color: Glow.lime }],
};

// El mismo brillo que LIME_GLOW, en rosa (los botones rosas de las notificaciones de Inicio)
export const PINK_GLOW: ViewStyle = {
  boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 24, color: Glow.pink }],
};

// Los mismos brillos, más fuertes, con el ratón encima del botón (Inicio)
export const LIME_GLOW_HOVER: ViewStyle = {
  boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 30, color: Glow.limeStrong }],
};
export const PINK_GLOW_HOVER: ViewStyle = {
  boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 30, color: Glow.pinkStrong }],
};

// ─── Colores de piezas concretas del diseño ─────────────────────────────────────────────

// Notas de Inicio: cada nota toma uno de estos, por turno
export const NoteColors = [
  { background: B.plumDark, border: PersonColors.pink, icon: B.pinkLight },
  { background: B.navy, border: PersonColors.blue, icon: B.blueLight },
  { background: B.cocoa, border: PersonColors.orange, icon: B.orangeLight },
] as const;

// Tareas: la etiqueta «la verifica otra persona» (un rosa lila más oscuro que las tareas de otras
// personas) y los colores de las solicitudes de intercambio (azul para enviadas y coral para
// recibidas; la etiqueta del nombre va en el color contrario)
export const ChoreColors = {
  otherDeep: B.plum,
  swapSent: PersonColors.blue,
  swapReceived: PersonColors.orange,
} as const;

// Ranking de la casa: colores de las tarjetas escalonadas, sobre los que va texto oscuro (onLime)
export const RankingColors = [
  Theme.lime,
  PersonColors.pink,
  PersonColors.orange,
  Theme.textSecondary,
  PersonColors.blue,
] as const;

// Perfil y Miembros (UT1701)
export const ProfileColors = {
  // Hoja del menú ⋮ y diálogo de editar el perfil
  sheet: B.jet,
  // Borde de las tarjetas de Miembros y texto del rol debajo del nombre
  memberCardBorder: B.steel,
  // Más claro que pewter: sobre la tarjeta de Miembros daba 4,4:1 y AA pide 4,5:1 (H35)
  memberRole: '#A8A8A8',
  // Botón «Hacer admin» de Miembros
  adminButton: PersonColors.blue,
  adminButtonBorder: B.denim,
  // Inicial grande cuando un miembro no tiene foto
  photoInitial: withAlpha(B.black, 0.35),
} as const;

// Cristal sobre la foto del Perfil: la flecha de volver y la píldora del rol (Liquid Glass en
// iOS y un desenfoque en el resto)
export const ProfileGlass = {
  backFill: withAlpha(B.white, 0.28),
  backRim: withAlpha(B.white, 0.35),
  pillRim: withAlpha(B.white, 0.28),
  pillRimNative: withAlpha(B.white, 0.22),
  // El canto de abajo a la derecha brilla
  pillShineRight: withAlpha(B.white, 0.8),
  pillShineBottom: withAlpha(B.white, 0.9),
  pillTint: withAlpha(B.gunmetal, 0.6),
  pillFallback: withAlpha(B.gunmetal, 0.64),
  pillText: withAlpha(B.white, 0.92),
} as const;

// Estelas de deslizar: degradado de lejos (far) a cerca (near), rayas de velocidad (streak) y,
// si no es blanco, el texto de encima (label)
export const Trails = {
  // Botón «Reasignar»
  reassign: { near: B.chartreuse, far: B.moss, streak: B.lime },
  // Confirmar o marcar como hecha
  confirm: { near: B.mint, far: B.emerald, streak: B.mintPale, label: B.ink },
  // Rechazar
  reject: { near: B.rose, far: B.crimson, streak: B.blush, label: B.ink },
} as const;

// Colores de las 6 banderas SVG del selector de idioma (UT1030)
export const FlagColors = {
  red: B.flagRed,
  yellow: B.flagYellow,
  blue: B.flagBlue,
  navy: B.flagNavy,
  green: B.flagGreen,
  crimson: B.flagCrimson,
  white: B.white,
  ring: withAlpha(B.white, 0.22),
} as const;

// ─── Letra y espaciado ──────────────────────────────────────────────────────────────────

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
