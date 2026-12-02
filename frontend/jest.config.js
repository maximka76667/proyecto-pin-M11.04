/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // El mismo alias que tsconfig.json
  moduleNameMapper: {
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['<rootDir>/src/**/*.test.ts?(x)'],
  // Las pruebas de la versión web (*.web.test.tsx) van con jest.web.config.js: npm run test:web
  testPathIgnorePatterns: ['/node_modules/', '\\.web\\.test\\.tsx?$'],
};
