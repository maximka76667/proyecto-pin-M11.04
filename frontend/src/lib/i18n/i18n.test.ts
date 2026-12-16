import { BASE_TEXTS } from './es-keys';
import { EN } from './en';
import { EU } from './eu';
import { PL } from './pl';
import { RU } from './ru';
import { VA } from './va';
import {
  LANGUAGES,
  formatDayLongMonth,
  formatMonthYear,
  getAppLanguage,
  hydrateAppLanguage,
  localizedMissingParts,
  setAppLanguage,
  translateText,
  type NonSpanishLanguage,
} from './index';

const TABLES: Record<NonSpanishLanguage, Record<string, string>> = {
  en: EN,
  eu: EU,
  va: VA,
  pl: PL,
  ru: RU,
};

const NON_ES: NonSpanishLanguage[] = ['en', 'eu', 'va', 'pl', 'ru'];

describe('UT1030 · Internacionalización (6 idiomas)', () => {
  afterEach(() => {
    setAppLanguage('es');
  });

  it('soporta exactamente los 6 idiomas pedidos: es, en, eu, va, pl y ru', () => {
    expect(LANGUAGES.map((l) => l.code)).toEqual(['es', 'en', 'eu', 'va', 'pl', 'ru']);
  });

  it('todos los idiomas traducen exactamente el 100 % de las claves canónicas sin valores vacíos', () => {
    const expectedKeys = [...BASE_TEXTS].sort();
    for (const lang of NON_ES) {
      const table = TABLES[lang];
      expect(Object.keys(table).sort()).toEqual(expectedKeys);
      for (const key of expectedKeys) {
        expect(table[key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('cambia e hidrata el idioma activo y ignora códigos no válidos', () => {
    expect(getAppLanguage()).toBe('es');
    hydrateAppLanguage('pl');
    expect(getAppLanguage()).toBe('pl');
    hydrateAppLanguage('xx');
    expect(getAppLanguage()).toBe('pl');
    setAppLanguage('ru');
    expect(getAppLanguage()).toBe('ru');
  });

  it('traduce los 3 mensajes de balance del backend (my-summary) en los 6 idiomas', () => {
    const cases = [
      'En total, debes 15.00€ para saldar cuentas.',
      'En total, tienes 29.58€ pendientes de cobro.',
      'Estás al día en tus pagos.',
    ];
    for (const lang of NON_ES) {
      for (const msg of cases) {
        const out = translateText(msg, lang);
        expect(out).not.toBe(msg);
      }
    }
    expect(translateText(cases[0], 'en')).toBe('In total, you owe 15.00€ to settle up.');
    expect(translateText(cases[1], 'ru')).toBe('Итого вам должны 29.58€.');
  });

  it('traduce las 14 plantillas de notificaciones conservando nombres de personas y tareas/gastos', () => {
    const templates = [
      'Unai Soler te ha asignado «Sacar la basura» para el 12 nov a las 18:00.',
      '«Limpiar la cocina» vence mañana a las 08:00.',
      'Unai Soler te propone cambiar su «Fregar» (12 nov · 18:00) por tu «Barrer» (13 nov · 10:00).',
      'Unai Soler ha aceptado el intercambio: ahora te toca «Fregar» (12 nov · 18:00) en lugar de «Barrer».',
      'Unai Soler ha rechazado cambiar su «Sacar la basura» por tu «Barrer». Tu tarea sigue siendo tuya.',
      'Unai Soler ha marcado «Fregar» como hecha. Te toca confirmarla o rechazarla.',
      'Te toca verificar «Fregar» de Unai Soler: el verificador anterior no respondió a tiempo.',
      'Unai Soler ha confirmado «Fregar». Has ganado 10 puntos.',
      'Unai Soler ha rechazado «Fregar»: falta secar. Cuando esté lista, vuelve a marcarla como hecha.',
      'Unai Soler solicita 1,40 € por «compra super».',
      'Unai Soler ha cambiado «compra super»: ahora te toca pagar 2,50 €.',
      'Unai Soler ha eliminado «compra super» (1,40 €). Ya no le debes ese importe.',
      'Unai Soler dice que te ha pagado 15,00 €. Confírmalo en Saldar deudas.',
      'Unai Soler ha confirmado tu pago de 15,00 €.',
      'Unai Soler dice que no le ha llegado tu pago de 15,00 €. La deuda sigue pendiente.',
    ];

    for (const lang of NON_ES) {
      for (const body of templates) {
        const translated = translateText(body, lang);
        expect(translated).not.toBe(body);
        if (body.includes('Unai Soler')) expect(translated).toContain('Unai Soler');
        if (body.includes('compra super')) expect(translated).toContain('compra super');
        if (body.includes('Sacar la basura')) expect(translated).toContain('Sacar la basura');
      }
    }
  });

  it('aplica correctamente los plurales de 3 formas en polaco y ruso', () => {
    expect(localizedMissingParts(5, 1, 'pl').join('')).toBe('Zostało 1 zadanie');
    expect(localizedMissingParts(5, 3, 'pl').join('')).toBe('Zostały 3 zadania');
    expect(localizedMissingParts(5, 5, 'pl').join('')).toBe('Zostało 5 zadań');
    expect(localizedMissingParts(25, 22, 'pl').join('')).toBe('Zostały 22 zadania');

    expect(localizedMissingParts(5, 1, 'ru').join('')).toBe('Осталась 1 задача');
    expect(localizedMissingParts(5, 2, 'ru').join('')).toBe('Осталось 2 задачи');
    expect(localizedMissingParts(5, 5, 'ru').join('')).toBe('Осталось 5 задач');
    expect(localizedMissingParts(25, 21, 'ru').join('')).toBe('Осталась 21 задача');
  });

  it('traduce metadatos unidos por « · » y fechas en los 6 idiomas', () => {
    expect(translateText('Subido por Daniela · 23 nov 2026 · 783 KB', 'en')).toBe(
      'Uploaded by Daniela · 23 nov 2026 · 783 KB',
    );
    expect(translateText('Miembro · Tú', 'ru')).toBe('Участник · Вы');
    expect(formatMonthYear(2026, 11, 'eu')).toBe('2026ko abendua');
    expect(formatDayLongMonth(new Date(2026, 3, 4), 'va')).toBe("4 d'abril");
    expect(formatDayLongMonth(new Date(2026, 11, 4), 'pl')).toBe('4 grudnia');
    expect(formatDayLongMonth(new Date(2026, 11, 4), 'ru')).toBe('4 декабря');
  });

  it('traduce los patrones dinámicos de pantalla y cabeceras', () => {
    expect(translateText('HOLA DANIELA', 'en')).toBe('HELLO DANIELA');
    expect(translateText('HOLA DANIELA', 'eu')).toBe('KAIXO DANIELA');
    expect(translateText('HOLA DANIELA', 'pl')).toBe('CZEŚĆ DANIELA');
    expect(translateText('HOLA DANIELA', 'ru')).toBe('ПРИВЕТ, DANIELA');
    expect(translateText('TAREA · LIMPIEZA', 'en')).toBe('CHORE · CLEANING');
    expect(translateText('TAREA · LIMPIEZA', 'eu')).toBe('ZEREGINA · GARBIKETA');
    expect(translateText('09:30 a 10:00', 'en')).toBe('09:30 to 10:00');
    expect(translateText('Reparto igual: 12.50 € por persona', 'en')).toBe(
      'Equal split: 12.50 € per person',
    );
    expect(translateText('Productos (4)', 'ru')).toBe('Товары (4)');
    expect(translateText('+ 4,20€ solo tuyo', 'pl')).toBe('+ 4,20€ tylko Twoje');
    expect(translateText('Gestionar pagos. Desliza hacia la derecha', 'en')).toBe(
      'Manage payments. Swipe right',
    );
    expect(
      translateText(
        'Confirma tu email. Te hemos enviado un enlace a ana@test.com. Al verificarlo, se creará tu JOM.',
        'en',
      ),
    ).toBe(
      'Confirm your email. We sent a link to ana@test.com. Once verified, your JOM will be created.',
    );
  });
});
