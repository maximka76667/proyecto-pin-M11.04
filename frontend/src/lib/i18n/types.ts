export const LANGUAGES = [
  { code: 'es', nativeLabel: 'Español', locale: 'es-ES' },
  { code: 'en', nativeLabel: 'English', locale: 'en-GB' },
  { code: 'eu', nativeLabel: 'Euskara', locale: 'eu-ES' },
  { code: 'va', nativeLabel: 'Valencià', locale: 'ca-ES' },
  { code: 'pl', nativeLabel: 'Polski', locale: 'pl-PL' },
  { code: 'ru', nativeLabel: 'Русский', locale: 'ru-RU' },
] as const;

export type AppLanguage = (typeof LANGUAGES)[number]['code'];
export type NonSpanishLanguage = Exclude<AppLanguage, 'es'>;

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && LANGUAGES.some((item) => item.code === value);
}

export function languageInfo(code: AppLanguage) {
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}
