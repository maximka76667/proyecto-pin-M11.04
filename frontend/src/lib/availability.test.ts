import {
  blocksToHours,
  fromMinutes,
  hoursToBlocks,
  mergeIntervals,
  normalizeTime,
  toMinutes,
} from './availability';

const block = (start: string, end: string) => ({ start, end });
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
// Todas las casillas que enseña la cuadrícula: 07:00 a 23:00 y la de las 00:00
const VISIBLE = new Set([...range(7, 23), 0]);
const asText = (blocks: { start: string; end: string }[]) =>
  blocks.map((b) => `${b.start}-${b.end}`);

describe('horas', () => {
  it('toMinutes y fromMinutes son inversas, también con 24:00', () => {
    expect(toMinutes('09:30')).toBe(570);
    expect(fromMinutes(570)).toBe('09:30');
    expect(fromMinutes(toMinutes('24:00'))).toBe('24:00');
  });

  it('normalizeTime acepta 9:00 y rechaza horas inválidas', () => {
    expect(normalizeTime('9:00')).toBe('09:00');
    expect(normalizeTime('25:00')).toBeNull();
  });
});

describe('mergeIntervals', () => {
  it('une las que se solapan o se tocan y ordena', () => {
    expect(
      mergeIntervals([
        { start: 600, end: 700 },
        { start: 60, end: 120 },
        { start: 120, end: 180 },
        { start: 650, end: 800 },
      ]),
    ).toEqual([
      { start: 60, end: 180 },
      { start: 600, end: 800 },
    ]);
  });

  it('descarta las vacías', () => {
    expect(mergeIntervals([{ start: 5, end: 5 }])).toEqual([]);
  });
});

describe('blocksToHours', () => {
  it('marca las casillas que una franja cubre entera', () => {
    expect([...blocksToHours([block('08:00', '10:00')])].sort((a, b) => a - b)).toEqual([8, 9]);
  });

  it('una franja a medias no marca ninguna casilla parcial', () => {
    expect([...blocksToHours([block('09:30', '10:30')])]).toEqual([]);
  });

  it('dos franjas pegadas cuentan como una', () => {
    const hours = blocksToHours([block('08:00', '09:30'), block('09:30', '11:00')]);
    expect([...hours].sort((a, b) => a - b)).toEqual([8, 9, 10]);
  });

  it('la semana libre por defecto marca todas las casillas', () => {
    expect(blocksToHours([block('00:00', '24:00')])).toEqual(VISIBLE);
  });

  it('las horas de 01:00 a 07:00 no tienen casilla', () => {
    expect([...blocksToHours([block('02:00', '06:00')])]).toEqual([]);
  });
});

describe('hoursToBlocks', () => {
  it('junta las horas seguidas en una sola franja', () => {
    expect(hoursToBlocks('monday', new Set([8, 9, 10]))).toEqual([
      { day_of_week: 'monday', start: '08:00', end: '11:00', label: null },
    ]);
  });

  it('deja una franja por cada grupo de horas separado', () => {
    expect(asText(hoursToBlocks('tuesday', new Set([8, 16, 0])))).toEqual([
      '00:00-01:00',
      '08:00-09:00',
      '16:00-17:00',
    ]);
  });

  it('sin horas marcadas no hay ninguna franja libre', () => {
    expect(hoursToBlocks('friday', new Set())).toEqual([]);
  });

  it('la semana libre por defecto sale igual que entró', () => {
    const previous = [block('00:00', '24:00')];
    expect(hoursToBlocks('sunday', blocksToHours(previous), previous)).toEqual([
      { day_of_week: 'sunday', start: '00:00', end: '24:00', label: null },
    ]);
  });

  it('conserva las horas de madrugada que la cuadrícula no enseña', () => {
    const previous = [block('02:00', '05:00'), block('08:00', '10:00')];
    expect(asText(hoursToBlocks('monday', blocksToHours(previous), previous))).toEqual([
      '02:00-05:00',
      '08:00-10:00',
    ]);
  });

  it('une la madrugada guardada con las horas marcadas si se tocan', () => {
    // Se marca de 07:00 a 09:00: lo que había de 05:00 a 07:00 no se ve, se conserva y se junta
    const previous = [block('05:00', '08:00')];
    expect(hoursToBlocks('monday', new Set([7, 8]), previous)).toEqual([
      { day_of_week: 'monday', start: '05:00', end: '09:00', label: null },
    ]);
  });

  it('desmarcar una casilla quita esa hora aunque la franja guardada fuera más larga', () => {
    const previous = [block('00:00', '24:00')];
    const hours = blocksToHours(previous);
    hours.delete(12);
    expect(asText(hoursToBlocks('monday', hours, previous))).toEqual(['00:00-12:00', '13:00-24:00']);
  });

  it('una franja a medias que no se ve marcada desaparece al guardar', () => {
    const previous = [block('09:30', '10:30')];
    expect(hoursToBlocks('monday', blocksToHours(previous), previous)).toEqual([]);
  });

  it('se puede marcar cualquier hora, sin comparar con la hora actual', () => {
    expect(hoursToBlocks('monday', new Set([7]))).toEqual([
      { day_of_week: 'monday', start: '07:00', end: '08:00', label: null },
    ]);
  });
});
