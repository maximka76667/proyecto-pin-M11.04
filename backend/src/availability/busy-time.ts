export type MinuteInterval = { start: number; end: number };

export const DAY_MINUTES = 24 * 60;

// Huecos de un día (00:00-24:00) que quedan fuera de las franjas libres. Las franjas libres
// pueden venir desordenadas, solapadas o pegadas entre sí: se unen antes de calcular los
// huecos, para no inventar franjas ocupadas de ancho cero entre dos franjas libres contiguas
export function gapsOutside(free: MinuteInterval[]): MinuteInterval[] {
  const sorted = free
    .map(({ start, end }) => ({
      start: Math.max(0, start),
      end: Math.min(DAY_MINUTES, end),
    }))
    .filter(({ start, end }) => end > start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const merged: MinuteInterval[] = [];
  for (const slot of sorted) {
    const last = merged[merged.length - 1];
    if (last && slot.start <= last.end) last.end = Math.max(last.end, slot.end);
    else merged.push({ ...slot });
  }

  const gaps: MinuteInterval[] = [];
  let cursor = 0;
  for (const slot of merged) {
    if (slot.start > cursor) gaps.push({ start: cursor, end: slot.start });
    cursor = slot.end;
  }
  if (cursor < DAY_MINUTES) gaps.push({ start: cursor, end: DAY_MINUTES });
  return gaps;
}

// Tiempo ocupado de una persona en un día: todo lo que queda fuera de sus franjas libres
// semanales, más los eventos de Google Calendar de ese día. Sin ninguna franja libre ese día
// está ocupada las 24 horas. Es el único sitio donde se pasa de "libre" a "ocupado", para que
// el calendario, el planificador y la comprobación de tareas no se contradigan
export function busyIntervals(
  freeSlots: MinuteInterval[],
  googleBusy: MinuteInterval[] = [],
): MinuteInterval[] {
  return [...gapsOutside(freeSlots), ...googleBusy].sort(
    (a, b) => a.start - b.start || a.end - b.end,
  );
}
