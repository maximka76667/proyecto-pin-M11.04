const { readdirSync, readFileSync, statSync } = require('node:fs');
const { join, relative } = require('node:path');

// Pantallas y componentes con el diseño nuevo: los que importan su paleta. Es la misma regla que
// el resto de pruebas de RNF-02, así que una pantalla que se rediseñe entra sola en la cobertura.
// _layout.tsx no: es el marco de la app y las pruebas pintan las pantallas sin él
const PALETA_NUEVA = /from '@\/constants\/(theme|expense-palette|jomis|glow)'/;

function rediseñados(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return rediseñados(ruta);
    if (!/\.tsx$/.test(nombre) || /\.test\.tsx$/.test(nombre) || nombre === '_layout.tsx') return [];
    return PALETA_NUEVA.test(readFileSync(ruta, 'utf8')) ? [ruta] : [];
  });
}

/** @type {import('jest').Config} */
// Pruebas sobre la versión web de la app (RNF-02, Método 1: axe-core mediante jest-axe). Las
// pantallas se pintan con react-native-web en un DOM simulado (jsdom), que es lo que axe sabe
// revisar. Solo ejecuta los archivos *.web.test.ts(x); el resto va con jest.config.js.
// Se lanza con: npm run test:web (y con cobertura: npm run test:web:cov)
module.exports = {
  preset: 'jest-expo/web',
  moduleNameMapper: {
    '\\.css$': '<rootDir>/jest/style-stub.js',
    // react-native-svg (versión web) aún pide el registro de recursos con su ruta antigua, un
    // paquete que React Native 0.88 ya no instala: ahora está en react-native/asset-registry,
    // con las mismas funciones (registerAsset, getAssetByID)
    '^@react-native/assets-registry/registry$':
      '<rootDir>/node_modules/react-native/src/asset-registry.js',
    // El mismo alias que tsconfig.json
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  // Se suma a la preparación del preset: los iconos dan su fuente por cargada
  setupFiles: ['<rootDir>/jest/setup-web.js'],
  testMatch: ['<rootDir>/src/**/*.web.test.ts?(x)'],
  // Los gestos simulados (src/a11y/gestos.web.test.tsx) fallan unas veces sí y otras no en jsdom:
  // no van en la ejecución normal ni en CI. Se lanzan aparte con `npm run test:web:gestos`
  // (jest.gestos.config.js)
  testPathIgnorePatterns: ['/node_modules/', 'gestos\\.web\\.test\\.tsx$'],
  // Cobertura: cuánto del código de las pantallas rediseñadas se ha pintado mientras axe miraba.
  // Lo que no se pinta (algo que solo sale al pulsar, por ejemplo) axe no lo ha revisado
  collectCoverageFrom: [
    ...rediseñados(join(__dirname, 'src', 'app')),
    ...rediseñados(join(__dirname, 'src', 'components')),
  ].map((ruta) => relative(__dirname, ruta).split('\\').join('/')),
  coverageDirectory: '<rootDir>/coverage-web',
};
