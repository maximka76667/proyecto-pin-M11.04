import * as fc from 'fast-check';
import { splitExpense } from './expense-split.functional';

const NUM_RUNS = 1000;
const SEED = 42;
const POOL = Array.from({ length: 10 }, (_, i) => `u${i}`);

const totalArb = fc.integer({ min: 0, max: 1000000 });
const participantesArb = fc.uniqueArray(fc.constantFrom(...POOL), {
  minLength: 0,
  maxLength: 10,
});
const pagadorArb = fc.constantFrom(...POOL, 'externo');

describe('RF-01: propiedades de expense-split', () => {
  let ejecuciones = 0;

  afterAll(() => {
    console.info(
      `[fast-check] RF-01 expense-split: numRuns=${NUM_RUNS}, seed=${SEED}, ejecuciones=${ejecuciones}`,
    );
  });

  it('conserva el total, reparte equitativamente y no depende del orden de entrada', () => {
    const emptySplit = splitExpense(1000, 'u0', []);
    expect(emptySplit.payerCents).toBe(1000);
    expect(emptySplit.payerParticipates).toBe(true);

    fc.assert(
      fc.property(
        totalArb,
        pagadorArb,
        participantesArb,
        (total, pagador, ids) => {
          ejecuciones++;
          const split = splitExpense(total, pagador, ids);
          const reverseSplit = splitExpense(total, pagador, [...ids].reverse());
          const partes = [...split.debts.values()];
          if (split.payerParticipates) partes.push(split.payerCents);

          return (
            [...split.debts.values()].reduce((sum, cents) => sum + cents, 0) +
              split.payerCents ===
              total &&
            split.payerParticipates ===
              (ids.length === 0 || ids.includes(pagador)) &&
            [...split.debts.values(), split.payerCents].every(
              (cents) => Number.isInteger(cents) && cents >= 0,
            ) &&
            Math.max(...partes) - Math.min(...partes) <= 1 &&
            [...reverseSplit.debts].every(
              ([id, cents]) => split.debts.get(id) === cents,
            ) &&
            reverseSplit.payerCents === split.payerCents
          );
        },
      ),
      { numRuns: NUM_RUNS, seed: SEED },
    );
  });
});
