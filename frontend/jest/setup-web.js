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
