// Los colores del diseño de room8 (UT996) están en theme.ts (RNF-02: todos los colores de la
// app en un solo sitio). Se reexportan para que los imports de '@/constants/onboarding' sigan
// funcionando. Aquí quedan los tamaños
export { Palette } from './theme';

export const Radius = {
  input: 12,
  button: 16,
  pill: 999,
} as const;
