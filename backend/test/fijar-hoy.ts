// Falsea solo Date: los temporizadores (los de supertest, por ejemplo) siguen siendo reales
export const SOLO_DATE = {
  doNotFake: [
    'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
    'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
    'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
  ],
} as const;

// Fija «hoy» en cada prueba del describe donde se llame, y lo deshace al acabar
export function fijarHoy(ahora: Date) {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: [...SOLO_DATE.doNotFake], now: ahora });
  });
  afterEach(() => {
    jest.useRealTimers();
  });
}
