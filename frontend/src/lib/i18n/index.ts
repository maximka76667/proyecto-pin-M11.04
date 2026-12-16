import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { EN } from './en';
import { EU } from './eu';
import { PL } from './pl';
import { RU } from './ru';
import { VA } from './va';
import { translateSpanishShortDate } from './dates';
import type { TranslationTable } from './es-keys';
import { localizedMissingParts, pluralCategory, translatePattern } from './patterns';
import {
  LANGUAGES,
  isAppLanguage,
  languageInfo,
  type AppLanguage,
  type NonSpanishLanguage,
} from './types';

export {
  LANGUAGES,
  isAppLanguage,
  languageInfo,
  localizedMissingParts,
  pluralCategory,
  type AppLanguage,
  type NonSpanishLanguage,
};
export {
  WEEKDAY_SHORT_BY_LANGUAGE,
  formatAtTime,
  formatDayLongMonth,
  formatDayShortMonth,
  formatDayShortMonthYear,
  formatMonthYear,
  formatNumericDate,
  formatShortWeekdayDayMonth,
  formatWeekdayDay,
  formatWeekdayDayMonth,
  formatWeekdayDayShortMonth,
  intlLocaleFor,
  shortMonthName,
  translateSpanishShortDate,
} from './dates';

const STORAGE_KEY = 'jomis_app_language_v1';

const DICTIONARIES: Record<NonSpanishLanguage, TranslationTable> = {
  en: EN,
  eu: EU,
  va: VA,
  pl: PL,
  ru: RU,
};

function readStoredLanguage(): AppLanguage {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isAppLanguage(saved)) return saved;
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }
  return 'es';
}

function persistLanguage(language: AppLanguage) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Ignorar errores de cuota o modo privado
    }
  }
}

const listeners = new Set<() => void>();
let currentLanguage: AppLanguage = readStoredLanguage();

export function getAppLanguage(): AppLanguage {
  return currentLanguage;
}

export function setAppLanguage(language: AppLanguage) {
  persistLanguage(language);
  if (currentLanguage === language) return;
  currentLanguage = language;
  listeners.forEach((listener) => listener());
}

// Sincroniza el idioma que llega en /auth/me o /users/me sin sobreescribir con basura
export function hydrateAppLanguage(preferredLanguage: unknown) {
  if (isAppLanguage(preferredLanguage)) setAppLanguage(preferredLanguage);
}

export function useAppLanguage(): AppLanguage {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getAppLanguage,
    getAppLanguage,
  );
}

// Solo las claves propias del diccionario. Con dict[text] a secas, una nota o un nombre como
// «__proto__» o «constructor» devolvía lo que hereda cualquier objeto en vez de un texto, y la
// pantalla de quien tiene la app en otro idioma se rompía al pintarlo
function lookup(dict: Record<string, string>, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined;
}

function translateSingle(text: string, lang: NonSpanishLanguage): string {
  const dict = DICTIONARIES[lang] as Record<string, string>;
  const exact = lookup(dict, text);
  if (exact !== undefined) return exact;

  // Coincidencia ignorando espacios de los extremos pero conservándolos en la salida
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (trimmed !== text) {
    const inner = translateSingle(trimmed, lang);
    if (inner !== trimmed) {
      const leading = text.slice(0, text.indexOf(trimmed));
      const trailing = text.slice(text.indexOf(trimmed) + trimmed.length);
      return `${leading}${inner}${trailing}`;
    }
  }

  // Patrones dinámicos (notificaciones del backend, balance, tiempos, plurales, etc.)
  const patternHit = translatePattern(trimmed, lang, (part) => lookup(dict, part) ?? part);
  if (patternHit !== null) return patternHit;

  // Fechas cortas sueltas («23 nov»)
  const shortDateHit = translateSpanishShortDate(trimmed, lang);
  if (shortDateHit !== trimmed) return shortDateHit;

  return text;
}

// Traduce cualquier texto de la interfaz: exacto, patrón dinámico, multilínea o separado por « · »
export function translateText(text: string, language: AppLanguage = currentLanguage): string {
  if (language === 'es' || !text) return text;

  const direct = translateSingle(text, language);
  if (direct !== text) return direct;

  // Mensajes con varias líneas (p. ej. varios errores de validación unidos por \n)
  if (text.includes('\n')) {
    const lines = text.split('\n');
    const translatedLines = lines.map((line) => translateText(line, language));
    if (translatedLines.some((line, index) => line !== lines[index])) {
      return translatedLines.join('\n');
    }
  }

  // Metadatos unidos con « · » (p. ej. «Subido por Daniela · 23 nov 2026 · 783 KB»,
  // «Miembro · Tú», «Solicitudes recibidas · 1», «09:00 · 10 pts»)
  if (text.includes(' · ')) {
    const parts = text.split(' · ');
    const translatedParts = parts.map((part) => translateSingle(part, language));
    if (translatedParts.some((part, index) => part !== parts[index])) {
      return translatedParts.join(' · ');
    }
  }

  return text;
}
