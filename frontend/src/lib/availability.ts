export type Day =
  'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const DAYS: { key: Day; short: string; long: string }[] = [
  { key: 'monday', short: 'L', long: 'Lunes' },
  { key: 'tuesday', short: 'M', long: 'Martes' },
  { key: 'wednesday', short: 'X', long: 'Miércoles' },
  { key: 'thursday', short: 'J', long: 'Jueves' },
  { key: 'friday', short: 'V', long: 'Viernes' },
  { key: 'saturday', short: 'S', long: 'Sábado' },
  { key: 'sunday', short: 'D', long: 'Domingo' },
];

// Las franjas que se guardan son las LIBRES de cada semana: fuera de ellas la persona está
// ocupada, y un día sin ninguna franja está ocupado todo el día
export type MyBlock = { day_of_week: Day; start: string; end: string; label: string | null };
export type HouseBlock = { day_of_week: Day; start: string; end: string };
export type HouseMember = {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  isCurrentUser: boolean;
  blocks: HouseBlock[];
};

const HORA = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// Acepta "9:00" y lo normaliza a "09:00"; devuelve null si no es una hora válida
export function normalizeTime(text: string): string | null {
  const t = text.trim();
  const padded = /^\d:\d\d$/.test(t) ? `0${t}` : t;
  return HORA.test(padded) ? padded : null;
}

// ---- Cuadrícula de horas del editor de disponibilidad -------------------------------------
// Cada casilla es una hora entera: la de las 08:00 cubre 08:00-09:00 y la de las 00:00 cubre
// 00:00-01:00 de ese mismo día. La cuadrícula no enseña de 01:00 a 07:00: esas horas no se
// tocan al guardar, así que la semana libre por defecto (00:00-24:00) sale igual que entró y
// nadie pierde sus horas de madrugada sin darse cuenta.
// No se comprueba nada contra la hora actual: las franjas son semanales y recurrentes, no una
// fecha concreta, así que una hora que ya pasó hoy sigue valiendo para los próximos días.

export type Interval = { start: number; end: number };

const DAY_END = 24 * 60;
const HIDDEN: Interval = { start: 60, end: 7 * 60 };

export type HourSection = { title: string; hours: number[] };
export const HOUR_SECTIONS: HourSection[] = [
  { title: 'Mañana', hours: [7, 8, 9, 10, 11, 12] },
  { title: 'Tarde', hours: [13, 14, 15, 16, 17, 18] },
  { title: 'Noche', hours: [19, 20, 21, 22, 23, 0] },
];

export function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function fromMinutes(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Ordena y une las franjas que se solapan o se tocan
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = intervals
    .filter(({ start, end }) => end > start)
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push(interval);
  }
  return merged;
}

function toIntervals(blocks: { start: string; end: string }[]): Interval[] {
  return mergeIntervals(blocks.map((b) => ({ start: toMinutes(b.start), end: toMinutes(b.end) })));
}

// Horas seleccionadas de un día: las casillas que una franja libre cubre entera. Una franja
// que empieza a y media no marca ninguna casilla a medias
export function blocksToHours(blocks: { start: string; end: string }[]): Set<number> {
  const free = toIntervals(blocks);
  const hours = new Set<number>();
  for (const { hours: sectionHours } of HOUR_SECTIONS) {
    for (const hour of sectionHours) {
      const start = hour * 60;
      if (free.some((f) => f.start <= start && start + 60 <= f.end)) hours.add(hour);
    }
  }
  return hours;
}

// Franjas libres de un día a partir de las casillas marcadas. `previous` son las que había
// guardadas: solo se conserva de ellas lo que cae en las horas que la cuadrícula no enseña
export function hoursToBlocks(
  day: Day,
  hours: Set<number>,
  previous: { start: string; end: string }[] = [],
): MyBlock[] {
  const hidden = toIntervals(previous)
    .map(({ start, end }) => ({
      start: Math.max(start, HIDDEN.start),
      end: Math.min(end, HIDDEN.end),
    }))
    .filter(({ start, end }) => end > start);
  const chosen = [...hours].map((hour) => ({ start: hour * 60, end: hour * 60 + 60 }));
  return mergeIntervals([...hidden, ...chosen])
    .filter(({ end }) => end <= DAY_END)
    .map(({ start, end }) => ({
      day_of_week: day,
      start: fromMinutes(start),
      end: fromMinutes(end),
      label: null,
    }));
}
