import { fromMinutes, mergeIntervals, toMinutes, type Interval } from '@/lib/availability';

// Las horas que se enseñan de cada día: de las 06:00 a las 24:00, que se reparten en tres tramos
// iguales de seis horas (06, 12, 18, 24) para la escala. De madrugada nadie hace nada, y si se
// contara, siempre coincidirían
export const DAY_WINDOW: Interval = { start: 6 * 60, end: 24 * 60 };

type Span = { start: string; end: string };

// Franjas ("HH:mm") a minutos, unidas
export function toIntervals(spans: Span[]): Interval[] {
  return mergeIntervals(spans.map((s) => ({ start: toMinutes(s.start), end: toMinutes(s.end) })));
}

// Los huecos de la ventana del día que no ocupa ninguna de las franjas dadas (las que se salen de
// la ventana se recortan)
export function freeWithin(occupied: Interval[], window: Interval = DAY_WINDOW): Interval[] {
  const free: Interval[] = [];
  let cursor = window.start;
  for (const { start, end } of mergeIntervals(occupied)) {
    if (end <= window.start) continue;
    if (start >= window.end) break;
    if (start > cursor) free.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  }
  if (cursor < window.end) free.push({ start: cursor, end: window.end });
  return free;
}

// Solo los huecos de al menos `minutes` minutos: uno de cinco minutos no sirve para nada
export function atLeast(intervals: Interval[], minutes: number): Interval[] {
  return intervals.filter(({ start, end }) => end - start >= minutes);
}

// «09:00–13:00»
export function formatRange({ start, end }: Interval): string {
  return `${fromMinutes(start)}–${fromMinutes(end)}`;
}
