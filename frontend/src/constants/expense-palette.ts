export const ExpensePalette = {
  background: '#1A1A1A',
  surface: '#363636',
  text: '#FFFFFF',
  secondary: '#C5C5C5',
  textSecondary: '#C5C5C5',
  muted: '#C5C5C5',
  accent: '#E7FE54',
  primary: '#E7FE54',
  onPrimary: '#000000',
  border: '#888888',
  buttonBorder: '#7C8F00',
  navBackground: 'rgba(181, 179, 179, 0.4)',
  backButtonBackground: 'rgba(207, 209, 232, 0.2)',
  segment: '#484848',
  peach: '#49342F',
  sun: '#B39A22',
  mint: '#35404A',
  error: '#FF8A80',
  tones: {
    supplies: {
      background: 'rgba(161, 202, 244, 0.2)',
      iconBackground: 'rgba(161, 202, 244, 0.6)',
      border: '#A1CAF4',
    },
    utilities: {
      background: 'rgba(217, 174, 17, 0.2)',
      iconBackground: 'rgba(217, 174, 17, 0.6)',
      border: '#D9AE11',
    },
    maintenance: {
      background: 'rgba(223, 158, 230, 0.2)',
      iconBackground: 'rgba(223, 158, 230, 0.6)',
      border: '#DF9EE6',
    },
    entertainment: {
      background: 'rgba(233, 144, 112, 0.2)',
      iconBackground: 'rgba(233, 144, 112, 0.6)',
      border: '#E99070',
    },
    other: {
      background: 'rgba(161, 202, 244, 0.2)',
      iconBackground: 'rgba(161, 202, 244, 0.6)',
      border: '#A1CAF4',
    },
    payment: {
      background: 'rgba(161, 202, 244, 0.2)',
      iconBackground: 'rgba(161, 202, 244, 0.6)',
      border: '#A1CAF4',
    },
  },
} as const;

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
