// Pruebas de gestos simulados de la versión web (RNF-02), aparte de la ejecución normal y de CI:
// en jsdom son inestables (pasan solas y a veces fallan junto a otras). Exploratorias; los gestos
// se comprueban a mano en un móvil. Mismo entorno que jest.web.config.js
const web = require('./jest.web.config');

module.exports = {
  ...web,
  testMatch: ['<rootDir>/src/a11y/gestos.web.test.tsx'],
  testPathIgnorePatterns: ['/node_modules/'],
};
