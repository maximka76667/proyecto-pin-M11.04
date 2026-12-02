// Ayudas para trabajar por semanas (de lunes a domingo), compartidas por las pantallas que
// enseñan una semana con su selector de días
import { dateLocale, type AppLanguage } from '@/lib/language';

export const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const BASQUE_DAY_LABELS = ['Al', 'Ar', 'Az', 'Og', 'Or', 'Lr', 'Ig'];

export function weekdayLabels(language: AppLanguage) {
  return language === 'eu' ? BASQUE_DAY_LABELS : DAY_LABELS;
}

export function startOfWeek(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

export function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

// "AAAA-MM-DD". Con un texto, se queda con la parte de la fecha
export function dateKey(date: Date | string) {
  if (typeof date === 'string') return date.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shortMonth(date: Date) {
  return date.toLocaleDateString(dateLocale(), { month: 'short' }).replace('.', '');
}

// "16-22 oct 2026", o "28 sep-4 oct 2026" cuando la semana cambia de mes
export function formatWeek(start: Date) {
  const end = addDays(start, 6);
  const range =
    start.getMonth() === end.getMonth()
      ? `${start.getDate()}-${end.getDate()} ${shortMonth(end)}`
      : `${start.getDate()} ${shortMonth(start)}-${end.getDate()} ${shortMonth(end)}`;
  return `${range} ${end.getFullYear()}`;
}
