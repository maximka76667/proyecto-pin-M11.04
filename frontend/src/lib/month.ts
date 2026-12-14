import { formatMonthYear, getAppLanguage, type AppLanguage } from '@/lib/i18n';

// Meses con el formato "AAAA-MM", el mismo que usa el backend en /points

export function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// Suma o resta meses a un "AAAA-MM"
export function shiftMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(year, monthNumber - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// Mayúscula solo en la primera letra: «Noviembre de 2026», «Jueves, 10 de diciembre».
// textTransform: 'capitalize' ponía mayúscula en cada palabra («10 De Diciembre», H11)
export function upperFirst(text: string) {
  return text.charAt(0).toLocaleUpperCase('es-ES') + text.slice(1);
}

// "noviembre de 2026"
export function monthLabel(month: string, language: AppLanguage = getAppLanguage()) {
  const [year, monthNumber] = month.split('-').map(Number);
  return formatMonthYear(year, monthNumber - 1, language);
}
