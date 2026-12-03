// Los colores están en theme.ts (RNF-02: todos los colores de la app en un solo sitio). Se
// reexportan para que los imports de '@/constants/expense-palette' sigan funcionando
import { ExpensePalette } from './theme';

export { ExpensePalette };

const categoryIcons = {
  supplies: 'cart-outline',
  utilities: 'flash-outline',
  maintenance: 'home-outline',
  entertainment: 'movie-outline',
  other: 'dots-horizontal',
  payment: 'cash-multiple',
  pending: 'clock-outline',
} as const;

export function expenseIcon(category: string) {
  return categoryIcons[category as keyof typeof categoryIcons] ?? categoryIcons.other;
}

export function expenseTone(category: string) {
  return (
    ExpensePalette.tones[category as keyof typeof ExpensePalette.tones] ??
    ExpensePalette.tones.other
  );
}
