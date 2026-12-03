import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// La app calcula la vista previa con una copia de la lógica funcional del servidor.
describe('expense-split.functional.ts: copia en la app', () => {
  const leer = (ruta: string) =>
    readFileSync(join(__dirname, ruta), 'utf8').replace(/\r\n/g, '\n');

  it('es idéntica a la del servidor', () => {
    expect(leer('../../../frontend/src/lib/expense-split.ts')).toBe(
      leer('./expense-split.functional.ts'),
    );
  });
});
