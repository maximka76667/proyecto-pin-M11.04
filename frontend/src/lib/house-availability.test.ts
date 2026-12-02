import { DAY_WINDOW, atLeast, formatRange, freeWithin, toIntervals } from './house-availability';

const span = (start: string, end: string) => ({ start, end });

describe('freeWithin', () => {
  it('sin nada ocupado, todo el día está libre', () => {
    expect(freeWithin([])).toEqual([DAY_WINDOW]);
  });

  it('deja los huecos antes, entre y después de lo ocupado', () => {
    const occupied = toIntervals([span('09:00', '10:00'), span('13:00', '14:30')]);
    expect(freeWithin(occupied).map(formatRange)).toEqual([
      '06:00–09:00',
      '10:00–13:00',
      '14:30–24:00',
    ]);
  });

  it('une lo ocupado que se solapa o se toca', () => {
    const occupied = toIntervals([
      span('09:00', '11:00'),
      span('10:30', '12:00'),
      span('12:00', '13:00'),
    ]);
    expect(freeWithin(occupied).map(formatRange)).toEqual(['06:00–09:00', '13:00–24:00']);
  });

  it('recorta lo que se sale de la ventana del día', () => {
    // Ocupado de madrugada hasta las 09:00: la ventana empieza a las 06:00
    const occupied = toIntervals([span('00:00', '09:00'), span('22:00', '24:00')]);
    expect(freeWithin(occupied).map(formatRange)).toEqual(['09:00–22:00']);
  });

  it('ignora lo que cae del todo fuera de la ventana', () => {
    const occupied = toIntervals([span('01:00', '05:00')]);
    expect(freeWithin(occupied)).toEqual([DAY_WINDOW]);
  });

  it('si está ocupado todo el día, no queda ningún hueco', () => {
    expect(freeWithin(toIntervals([span('00:00', '24:00')]))).toEqual([]);
  });

  it('para saber cuándo están libres todos, se juntan las franjas de todos', () => {
    const ana = [span('09:00', '12:00')];
    const luis = [span('11:00', '14:00'), span('20:00', '22:00')];
    const everyone = freeWithin(toIntervals([...ana, ...luis]));
    expect(everyone.map(formatRange)).toEqual(['06:00–09:00', '14:00–20:00', '22:00–24:00']);
  });
});

describe('atLeast', () => {
  it('quita los huecos demasiado cortos', () => {
    const free = [
      { start: 600, end: 610 },
      { start: 700, end: 760 },
    ];
    expect(atLeast(free, 30)).toEqual([{ start: 700, end: 760 }]);
  });
});

describe('formatRange', () => {
  it('escribe las horas con dos cifras, también el final del día', () => {
    expect(formatRange({ start: 9 * 60, end: 24 * 60 })).toBe('09:00–24:00');
  });
});
