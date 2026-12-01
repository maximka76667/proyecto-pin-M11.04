import { busyIntervals, gapsOutside } from './busy-time';

describe('gapsOutside', () => {
  it('sin franjas libres, todo el día está ocupado', () => {
    expect(gapsOutside([])).toEqual([{ start: 0, end: 1440 }]);
  });

  it('todo el día libre no deja ningún hueco ocupado', () => {
    expect(gapsOutside([{ start: 0, end: 1440 }])).toEqual([]);
  });

  it('devuelve lo que queda antes, entre y después de las franjas libres', () => {
    expect(
      gapsOutside([
        { start: 600, end: 720 },
        { start: 840, end: 1020 },
      ]),
    ).toEqual([
      { start: 0, end: 600 },
      { start: 720, end: 840 },
      { start: 1020, end: 1440 },
    ]);
  });

  it('acepta franjas desordenadas', () => {
    expect(
      gapsOutside([
        { start: 840, end: 1020 },
        { start: 600, end: 720 },
      ]),
    ).toEqual([
      { start: 0, end: 600 },
      { start: 720, end: 840 },
      { start: 1020, end: 1440 },
    ]);
  });

  it('une franjas libres contiguas o solapadas, sin inventar huecos de ancho cero', () => {
    expect(
      gapsOutside([
        { start: 540, end: 720 },
        { start: 720, end: 900 },
        { start: 800, end: 1000 },
      ]),
    ).toEqual([
      { start: 0, end: 540 },
      { start: 1000, end: 1440 },
    ]);
  });

  it('una franja que acaba a las 24:00 no deja hueco al final', () => {
    expect(gapsOutside([{ start: 600, end: 1440 }])).toEqual([{ start: 0, end: 600 }]);
  });

  it('ignora franjas vacías o fuera del día', () => {
    expect(
      gapsOutside([
        { start: 300, end: 300 },
        { start: -60, end: 120 },
        { start: 1400, end: 1600 },
      ]),
    ).toEqual([{ start: 120, end: 1400 }]);
  });
});

describe('busyIntervals', () => {
  it('suma los eventos de Google a lo que queda fuera de las franjas libres, ordenado', () => {
    expect(
      busyIntervals(
        [{ start: 540, end: 1020 }],
        [{ start: 600, end: 660 }],
      ),
    ).toEqual([
      { start: 0, end: 540 },
      { start: 600, end: 660 },
      { start: 1020, end: 1440 },
    ]);
  });

  it('un evento de Google dentro de una franja libre la deja ocupada solo en ese rato', () => {
    const busy = busyIntervals([{ start: 0, end: 1440 }], [{ start: 720, end: 780 }]);
    expect(busy).toEqual([{ start: 720, end: 780 }]);
  });

  it('sin franjas libres y con Google, está ocupado todo el día', () => {
    expect(busyIntervals([], [{ start: 720, end: 780 }])).toEqual([
      { start: 0, end: 1440 },
      { start: 720, end: 780 },
    ]);
  });
});
