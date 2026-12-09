// Preparación de las pruebas de la versión web (jest.web.config.js).
//
// Los iconos (@expo/vector-icons) cargan su fuente con expo-font. En Jest el archivo .ttf no es un
// recurso real y la carga falla («Module "1" is missing from the asset registry»). Para axe la
// fuente da igual: se da por cargada y el icono se pinta como en la app ya arrancada.
jest.mock('expo-font', () => ({
  ...jest.requireActual('expo-font'),
  loadAsync: jest.fn(() => Promise.resolve()),
  isLoaded: jest.fn(() => true),
}));

// Tamaño de los elementos. jsdom no calcula ninguno (todo mide 0) y react-native-web mide con
// ResizeObserver, que jsdom no tiene. Sin tamaño, lo que depende de él no se puede probar: el umbral
// de una fila deslizable es el 35 % de su ancho, y con ancho 0 cualquier arrastre la activaría. Se
// da a todos los elementos el tamaño de una fila del móvil y se avisa con un ResizeObserver mínimo
const ANCHO = 360;
const ALTO = 48;
Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => ANCHO });
Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => ALTO });
HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
  return { x: 0, y: 0, top: 0, left: 0, right: ANCHO, bottom: ALTO, width: ANCHO, height: ALTO, toJSON() {} };
};
global.ResizeObserver = class ResizeObserver {
  constructor(callback) {
    this.callback = callback;
  }
  observe(target) {
    // Después del pintado, como en el navegador
    queueMicrotask(() => this.callback([{ target, contentRect: target.getBoundingClientRect() }], this));
  }
  unobserve() {}
  disconnect() {}
};
