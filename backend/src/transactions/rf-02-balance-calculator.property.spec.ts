import * as fc from 'fast-check';
import {
  BalanceUsuario,
  calcularMinimosPagos,
} from './balance-calculator.functional';

const NUM_RUNS = 500;
const SEED = 42;

const balancesArb: fc.Arbitrary<BalanceUsuario[]> = fc
  .array(fc.integer({ min: -100000, max: 100000 }), {
    minLength: 1,
    maxLength: 7,
  })
  .map((centimos) => {
    const suma = centimos.reduce((total, c) => total + c, 0);
    return [...centimos, -suma].map((c, i) => ({
      userId: `u${i}`,
      balanceNeto: c / 100,
    }));
  });

describe('RF-02: propiedades de balance-calculator', () => {
  let ejecuciones = 0;

  afterAll(() => {
    console.info(
      `[fast-check] RF-02 balance-calculator: numRuns=${NUM_RUNS}, seed=${SEED}, ejecuciones=${ejecuciones}`,
    );
  });

  it('liquida cada balance sin pagos inválidos y con un máximo de n-1', () => {
    fc.assert(
      fc.property(balancesArb, (balances) => {
        ejecuciones++;
        const pagos = calcularMinimosPagos(balances);

        return (
          pagos.length <= balances.length - 1 &&
          pagos.every((pago) => {
            const balanceDeudor = balances.find(
              (balance) => balance.userId === pago.deudorId,
            )?.balanceNeto;
            const balanceAcreedor = balances.find(
              (balance) => balance.userId === pago.acreedorId,
            )?.balanceNeto;
            return (
              pago.monto >= 0.01 &&
              pago.deudorId !== pago.acreedorId &&
              (balanceDeudor ?? 0) < 0 &&
              (balanceAcreedor ?? 0) > 0
            );
          }) &&
          balances.every((usuario) => {
            const pagado = pagos
              .filter((pago) => pago.deudorId === usuario.userId)
              .reduce((total, pago) => total + Math.round(pago.monto * 100), 0);
            const cobrado = pagos
              .filter((pago) => pago.acreedorId === usuario.userId)
              .reduce((total, pago) => total + Math.round(pago.monto * 100), 0);
            return (
              Math.round(usuario.balanceNeto * 100) + pagado - cobrado === 0
            );
          })
        );
      }),
      { numRuns: NUM_RUNS, seed: SEED },
    );
  });
});
