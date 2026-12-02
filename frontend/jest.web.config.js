/** @type {import('jest').Config} */
// Pruebas sobre la versión web de la app (RNF-02, Método 1: axe-core mediante jest-axe). Las
// pantallas se pintan con react-native-web en un DOM simulado (jsdom), que es lo que axe sabe
// revisar. Solo ejecuta los archivos *.web.test.ts(x); el resto va con jest.config.js.
// Se lanza con: npm run test:web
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
};
