import { calcularMinimosPagos } from './balance-calculator.functional';

describe('RF-02: simplificación funcional de balances', () => {
  it('PA-01: salda balances exactos con un máximo de n-1 pagos', () => {
    const pagos = calcularMinimosPagos([
      { userId: 'acreedor-grande', balanceNeto: 0.2 },
      { userId: 'acreedor-pequeno', balanceNeto: 0.1 },
      { userId: 'deudor-uno', balanceNeto: -0.15 },
      { userId: 'deudor-dos', balanceNeto: -0.15 },
    ]);

    expect(pagos).toEqual([
      { deudorId: 'deudor-uno', acreedorId: 'acreedor-grande', monto: 0.15 },
      { deudorId: 'deudor-dos', acreedorId: 'acreedor-grande', monto: 0.05 },
      { deudorId: 'deudor-dos', acreedorId: 'acreedor-pequeno', monto: 0.1 },
    ]);
    expect(pagos).toHaveLength(4 - 1);
  });

  it('PA-02: no genera pagos con cuentas vacías o sin contraparte', () => {
    expect(calcularMinimosPagos([])).toEqual([]);
    expect(
      calcularMinimosPagos([{ userId: 'acreedor', balanceNeto: 1 }]),
    ).toEqual([]);
    expect(
      calcularMinimosPagos([{ userId: 'deudor', balanceNeto: -1 }]),
    ).toEqual([]);
  });

  it('PA-03: no genera pagos para balances netos compensados', () => {
    expect(
      calcularMinimosPagos([
        { userId: 'ana', balanceNeto: 0 },
        { userId: 'bruno', balanceNeto: 0 },
        { userId: 'carla', balanceNeto: 0 },
      ]),
    ).toEqual([]);
  });
});
