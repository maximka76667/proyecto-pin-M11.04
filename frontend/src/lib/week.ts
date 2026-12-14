import { getAppLanguage, shortMonthName, WEEKDAY_SHORT_BY_LANGUAGE, type AppLanguage } from '@/lib/i18n';

// Ayudas para trabajar por semanas (de lunes a domingo), compartidas por las pantallas que
// enseñan una semana con su selector de días

export const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export function dayLabels(language: AppLanguage = getAppLanguage()) {
  return WEEKDAY_SHORT_BY_LANGUAGE[language];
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

// "AAAA-MM-DD" de un día que existe: 2026-11-31 o 2026-02-30 no pasan (Date los movería a otro día)
export function isRealDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function shortMonth(date: Date, language: AppLanguage) {
  return shortMonthName(date, language);
}

// "16-22 oct 2026", o "28 sep-4 oct 2026" cuando la semana cambia de mes
export function formatWeek(start: Date, language: AppLanguage = getAppLanguage()) {
  const end = addDays(start, 6);
  const range =
    start.getMonth() === end.getMonth()
      ? `${start.getDate()}-${end.getDate()} ${shortMonth(end, language)}`
      : `${start.getDate()} ${shortMonth(start, language)}-${end.getDate()} ${shortMonth(end, language)}`;
  return `${range} ${end.getFullYear()}`;
}
