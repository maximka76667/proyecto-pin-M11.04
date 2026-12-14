import { languageInfo, type AppLanguage } from './types';

// Iniciales de lunes a domingo para el selector semanal y el editor de disponibilidad
export const WEEKDAY_SHORT_BY_LANGUAGE: Record<AppLanguage, readonly string[]> = {
  es: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
  en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  eu: ['Al', 'As', 'Az', 'Og', 'Or', 'Lr', 'Ig'],
  va: ['Dl', 'Dm', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'],
  pl: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
};

// Meses cortos (0-11) consistentes en todos los entornos (web, iOS, Android, Jest)
const SHORT_MONTHS: Record<AppLanguage, readonly string[]> = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  eu: ['urt', 'ots', 'mar', 'api', 'mai', 'eka', 'uzt', 'abu', 'ira', 'urr', 'aza', 'abe'],
  va: ['gen', 'feb', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'des'],
  pl: ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'],
  ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
};

// Meses largos en nominativo (cabeceras de mes: «noviembre de 2026», «November 2026»…)
const LONG_MONTHS: Record<AppLanguage, readonly string[]> = {
  es: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  eu: [
    'urtarrila',
    'otsaila',
    'martxoa',
    'apirila',
    'maiatza',
    'ekaina',
    'uztaila',
    'abuztua',
    'iraila',
    'urria',
    'azaroa',
    'abendua',
  ],
  va: [
    'gener',
    'febrer',
    'març',
    'abril',
    'maig',
    'juny',
    'juliol',
    'agost',
    'setembre',
    'octubre',
    'novembre',
    'desembre',
  ],
  pl: [
    'styczeń',
    'luty',
    'marzec',
    'kwiecień',
    'maj',
    'czerwiec',
    'lipiec',
    'sierpień',
    'wrzesień',
    'październik',
    'listopad',
    'grudzień',
  ],
  ru: [
    'январь',
    'февраль',
    'март',
    'апрель',
    'май',
    'июнь',
    'июль',
    'август',
    'сентябрь',
    'октябрь',
    'ноябрь',
    'декабрь',
  ],
};

// Meses largos con día («4 de diciembre», «4 grudnia», «4 декабря», «4 d'abril»…)
const DAY_MONTHS: Record<AppLanguage, readonly string[]> = {
  es: LONG_MONTHS.es,
  en: LONG_MONTHS.en,
  eu: [
    'urtarrilak',
    'otsailak',
    'martxoak',
    'apirilak',
    'maiatzak',
    'ekainak',
    'uztailak',
    'abuztuak',
    'irailak',
    'urriak',
    'azaroak',
    'abenduak',
  ],
  va: LONG_MONTHS.va,
  pl: [
    'stycznia',
    'lutego',
    'marca',
    'kwietnia',
    'maja',
    'czerwca',
    'lipca',
    'sierpnia',
    'września',
    'października',
    'listopada',
    'grudnia',
  ],
  ru: [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
  ],
};

// Días de la semana (lunes = 0 ... domingo = 6)
const WEEKDAYS_LONG: Record<AppLanguage, readonly string[]> = {
  es: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  eu: ['astelehena', 'asteartea', 'asteazkena', 'osteguna', 'ostirala', 'larunbata', 'igandea'],
  va: ['dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte', 'diumenge'],
  pl: ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'],
  ru: ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'],
};

const WEEKDAYS_SHORT: Record<AppLanguage, readonly string[]> = {
  es: ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  eu: ['al.', 'as.', 'az.', 'og.', 'or.', 'lr.', 'ig.'],
  va: ['dl.', 'dm.', 'dc.', 'dj.', 'dv.', 'ds.', 'dg.'],
  pl: ['pon.', 'wt.', 'śr.', 'czw.', 'pt.', 'sob.', 'niedz.'],
  ru: ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'],
};

export function intlLocaleFor(language: AppLanguage): string {
  return languageInfo(language).locale;
}

export function shortMonthName(date: Date, language: AppLanguage): string {
  return SHORT_MONTHS[language][date.getMonth()];
}

// "noviembre de 2026", "November 2026", "2026ko azaroa", "novembre de 2026"…
export function formatMonthYear(year: number, monthIndex: number, language: AppLanguage): string {
  const month = LONG_MONTHS[language][monthIndex] ?? '';
  switch (language) {
    case 'es':
      return `${month} de ${year}`;
    case 'va':
      return `${month} de ${year}`;
    case 'eu':
      return `${year}ko ${month}`;
    default:
      return `${month} ${year}`;
  }
}

// "4 de diciembre", "4 December", "abenduak 4", "4 d'abril", "4 grudnia", "4 декабря"
export function formatDayLongMonth(date: Date, language: AppLanguage): string {
  const day = date.getDate();
  const monthIndex = date.getMonth();
  const month = DAY_MONTHS[language][monthIndex];
  switch (language) {
    case 'es':
      return `${day} de ${month}`;
    case 'va': {
      const apostrophe = /^[aeiouàèéíòóú]/i.test(month);
      return apostrophe ? `${day} d'${month}` : `${day} de ${month}`;
    }
    case 'eu':
      return `${month} ${day}`;
    default:
      return `${day} ${month}`;
  }
}

// "Lunes 16" (cabeceras de día en Reparto de la semana)
export function formatWeekdayDay(date: Date, language: AppLanguage): string {
  const weekday = WEEKDAYS_LONG[language][(date.getDay() + 6) % 7];
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized} ${date.getDate()}`;
}

// "lunes, 30 de noviembre" (etiquetas accesibles del selector de días)
export function formatWeekdayDayMonth(date: Date, language: AppLanguage): string {
  const weekday = WEEKDAYS_LONG[language][(date.getDay() + 6) % 7];
  return `${weekday}, ${formatDayLongMonth(date, language)}`;
}

// "lun 30 nov" (cabeceras de día del reparto semanal)
export function formatShortWeekdayDayMonth(date: Date, language: AppLanguage): string {
  const weekday = WEEKDAYS_SHORT[language][(date.getDay() + 6) % 7];
  const day = date.getDate();
  const month = SHORT_MONTHS[language][date.getMonth()];
  if (language === 'eu') return `${weekday} ${month} ${day}`;
  return `${weekday} ${day} ${month}`;
}

// "lunes, 8 dic" (hoja de asignaciones de tareas)
export function formatWeekdayDayShortMonth(date: Date, language: AppLanguage): string {
  const weekday = WEEKDAYS_LONG[language][(date.getDay() + 6) % 7];
  return `${weekday}, ${formatDayShortMonth(date, language)}`;
}

// "23 nov" (tarjetas de gastos e intercambios)
export function formatDayShortMonth(date: Date, language: AppLanguage): string {
  const day = date.getDate();
  const month = SHORT_MONTHS[language][date.getMonth()];
  return language === 'eu' ? `${month} ${day}` : `${day} ${month}`;
}

// «8 dic a las 09:30»: una fecha ya traducida con su hora
export function formatAtTime(date: string, time: string, language: AppLanguage): string {
  switch (language) {
    case 'es':
      return `${date} a las ${time}`;
    case 'en':
      return `${date} at ${time}`;
    case 'va':
      return `${date} a les ${time}`;
    case 'eu':
      return `${date}, ${time}etan`;
    case 'pl':
      return `${date} o ${time}`;
    case 'ru':
      return `${date} в ${time}`;
  }
}

// "23 nov 2026" (documentos)
export function formatDayShortMonthYear(date: Date, language: AppLanguage): string {
  const day = date.getDate();
  const month = SHORT_MONTHS[language][date.getMonth()];
  const year = date.getFullYear();
  return language === 'eu' ? `${year} ${month} ${day}` : `${day} ${month} ${year}`;
}

// "06/12/2026" respetando el locale activo
export function formatNumericDate(date: Date, language: AppLanguage): string {
  return date.toLocaleDateString(intlLocaleFor(language));
}

// Traduce fechas cortas en español incrustadas en avisos del backend («12 nov», «3 dic»…)
const ES_SHORT_MONTH_INDEX: Record<string, number> = {
  ene: 0,
  feb: 1,
  mar: 2,
  abr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  ago: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dic: 11,
};

export function translateSpanishShortDate(raw: string, language: AppLanguage): string {
  if (language === 'es') return raw;
  const match = raw.trim().match(/^(\d{1,2})\s+([a-záéíóú]+)\.?$/i);
  if (!match) return raw;
  const day = Number(match[1]);
  const monthIndex = ES_SHORT_MONTH_INDEX[match[2].toLowerCase()];
  if (monthIndex === undefined) return raw;
  const month = SHORT_MONTHS[language][monthIndex];
  return language === 'eu' ? `${month} ${day}` : `${day} ${month}`;
}

// Traduce fechas largas en español de los avisos del backend («lunes 8 de diciembre»)
const ES_WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const ES_LONG_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function translateSpanishLongDate(raw: string, language: AppLanguage): string {
  if (language === 'es') return raw;
  const match = raw.trim().match(/^([a-záéíóú]+),? (\d{1,2}) de ([a-z]+)$/i);
  if (!match) return raw;
  const weekdayIndex = ES_WEEKDAYS.indexOf(match[1].toLowerCase());
  const monthIndex = ES_LONG_MONTHS.indexOf(match[3].toLowerCase());
  if (weekdayIndex < 0 || monthIndex < 0) return raw;
  // Solo cuentan el día y el mes: el año da igual para escribir la fecha
  const day = formatDayLongMonth(new Date(2000, monthIndex, Number(match[2])), language);
  return `${WEEKDAYS_LONG[language][weekdayIndex]}, ${day}`;
}
