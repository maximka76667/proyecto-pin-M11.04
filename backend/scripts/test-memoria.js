const { spawnSync } = require('node:child_process');
const path = require('node:path');

const requirements = {
  'RF-01': [
    'src/transactions/rf-01-pa.spec.ts',
    'src/transactions/rf-01-expense-create.spec.ts',
    'src/transactions/rf-01-expenses.service.spec.ts',
    'src/transactions/rf-01-expenses.controller.spec.ts',
    'src/transactions/rf-01-expense-split.spec.ts',
    'src/transactions/rf-01-expense-split.property.spec.ts',
  ],
  'RF-02': [
    'src/transactions/rf-02-balance-calculator.spec.ts',
    'src/transactions/rf-02-balance-calculator.property.spec.ts',
    'src/transactions/rf-02-balances.service.spec.ts',
    'src/transactions/rf-02-settle-up.spec.ts',
  ],
  'RNF-01': ['src/transactions/transactions.aislamiento.spec.ts'],
};

const requested = process.argv.slice(2).map((value) => value.toUpperCase());
const selected = requested.length > 0 ? requested : Object.keys(requirements);
const unknown = selected.filter((requirement) => !requirements[requirement]);

if (unknown.length > 0) {
  console.error(`RF no reconocido: ${unknown.join(', ')}`);
  console.error(`Opciones: ${Object.keys(requirements).join(', ')}`);
  process.exit(2);
}

const testFiles = [
  ...new Set(selected.flatMap((requirement) => requirements[requirement])),
];
const jestPath = path.resolve(__dirname, '../node_modules/jest/bin/jest.js');
const absoluteTestFiles = testFiles.map((file) =>
  path.resolve(__dirname, '..', file),
);

console.log(`Requisitos seleccionados: ${selected.join(', ')}`);
console.log(`Suites seleccionadas: ${testFiles.length}`);
console.log(
  'Cobertura: código de backend/src/transactions (HTML en coverage/memoria)',
);

const result = spawnSync(
  process.execPath,
  [
    '--experimental-vm-modules',
    jestPath,
    '--ci',
    '--runInBand',
    '--coverage',
    '--coverageDirectory=./coverage/memoria',
    '--collectCoverageFrom=src/transactions/**/*.ts',
    '--runTestsByPath',
    ...absoluteTestFiles,
  ],
  { stdio: 'inherit' },
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
