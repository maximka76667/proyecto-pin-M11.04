export const ExpensePalette = {
  background: '#191919',
  surface: '#303030',
  text: '#F7F7F7',
  secondary: '#C2C2C2',
  textSecondary: '#C2C2C2',
  muted: '#999999',
  accent: '#E5FF3B',
  primary: '#E5FF3B',
  onPrimary: '#202020',
  border: '#626262',
  segment: '#484848',
  peach: '#49342F',
  sun: '#B39A22',
  mint: '#35404A',
  error: '#FF8A80',
  tones: {
    supplies: { background: '#35404A', border: '#7797B3' },
    utilities: { background: '#403B26', border: '#B39A22' },
    maintenance: { background: '#443646', border: '#A278A4' },
    entertainment: { background: '#49342F', border: '#BD795F' },
    other: { background: '#35404A', border: '#7797B3' },
    payment: { background: '#354239', border: '#77957B' },
  },
} as const;

export function expenseTone(category: string) {
  return (
    ExpensePalette.tones[category as keyof typeof ExpensePalette.tones] ??
    ExpensePalette.tones.other
  );
}
