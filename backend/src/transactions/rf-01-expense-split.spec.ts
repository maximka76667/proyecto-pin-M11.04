import { centsToAmount, splitExpense } from './expense-split.functional';

describe('RF-01: reparto funcional de gastos', () => {
  it('PA-05: reparte exactamente los céntimos sobrantes por orden de id', () => {
    const split = splitExpense(1000, 'a', ['c', 'a', 'b', 'b']);

    expect(centsToAmount(1000)).toBe('10.00');
    expect([...split.debts]).toEqual([
      ['b', 333],
      ['c', 333],
    ]);
    expect(split.payerCents).toBe(334);
    expect(split.payerParticipates).toBe(true);
    expect(
      [...split.debts.values()].reduce((sum, cents) => sum + cents, 0) +
        split.payerCents,
    ).toBe(1000);
  });

  it('no asigna parte al pagador externo y maneja listas vacías o solo del pagador', () => {
    const split = splitExpense(1001, 'externo', ['b', 'a', 'b']);
    const emptySplit = splitExpense(500, 'externo', []);
    const payerOnlySplit = splitExpense(500, 'externo', ['externo', 'externo']);

    expect([...split.debts]).toEqual([
      ['a', 501],
      ['b', 500],
    ]);
    expect(split.payerCents).toBe(0);
    expect(split.payerParticipates).toBe(false);
    expect(emptySplit).toEqual({
      debts: new Map(),
      payerCents: 500,
      payerParticipates: true,
    });
    expect(payerOnlySplit.debts.size).toBe(0);
    expect(payerOnlySplit.payerCents).toBe(500);
  });
});
