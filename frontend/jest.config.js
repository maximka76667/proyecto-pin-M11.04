/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // El mismo alias que tsconfig.json
  moduleNameMapper: {
    // theme.ts importa global.css (solo sirve en la web): en las pruebas, un módulo vacío, como en
    // jest.web.config.js
    '\\.css$': '<rootDir>/jest/style-stub.js',
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['<rootDir>/src/**/*.test.ts?(x)'],
  // Las pruebas de la versión web (*.web.test.tsx) van con jest.web.config.js: npm run test:web
  testPathIgnorePatterns: ['/node_modules/', '\\.web\\.test\\.tsx?$'],
};
