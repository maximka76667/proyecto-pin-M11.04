import 'reflect-metadata';
import { defaultFreeWeek } from './default-availability';

describe('defaultFreeWeek', () => {
  it('deja libres los siete días, de 00:00 a 24:00, sin repetir ninguno', () => {
    const week = defaultFreeWeek();

    expect(week).toHaveLength(7);
    expect(new Set(week.map((slot) => slot.day_of_week)).size).toBe(7);
    expect(week.every((slot) => slot.start_minute === 0 && slot.end_minute === 1440)).toBe(true);
  });

  it('devuelve una copia nueva cada vez, para que nadie pueda modificar la de otro', () => {
    expect(defaultFreeWeek()).not.toBe(defaultFreeWeek());
  });
});
