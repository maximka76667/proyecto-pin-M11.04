import { Theme } from './theme';

// theme.ts importa la hoja de estilos global (solo fuentes). Jest no sabe leer CSS y aquí no
// hace falta: se sustituye por un módulo vacío (babel-jest sube esta línea antes del import)
jest.mock('@/global.css', () => ({}));

// RNF-02 · Contraste (WCAG 2.1) del diseño por defecto, el oscuro con acento lima.
//
// Las parejas salen de los NOMBRES de las claves de Theme, no de una lista escrita a mano: si el
// diseño nuevo cambia un color o añade una clave que siga la convención, se prueba sin tocar
// este archivo. Convención:
//   text*                → texto; va sobre todos los fondos                  → al menos 4,5:1
//   onX                  → texto que va sobre el color X (onLime sobre lime) → al menos 4,5:1
//   border, *Border      → borde; contra todos los fondos (WCAG 1.4.11)      → al menos 3:1
//   background*, surface* → fondos
// Una clave que no encaje en nada hace fallar el primer test: así no se queda sin probar.
// Las pantallas solo pueden usar colores de theme.ts, así que esto cubre todas las pantallas.

type Clave = keyof typeof Theme;
const claves = Object.keys(Theme) as Clave[];

const esTexto = (c: string) => c.startsWith('text');
const esSobre = (c: string) => /^on[A-Z]/.test(c);
const esBorde = (c: string) => c === 'border' || c.endsWith('Border');
const esFondo = (c: string) => c.startsWith('background') || c.startsWith('surface');
// onLime → lime
const fondoDe = (c: string) => c[2].toLowerCase() + c.slice(3);

// Claves que no son texto, fondo ni borde. Cada una con su motivo
const SIN_PAREJA: Record<string, string> = {
  roundButton:
    'fondo de un botón redondo con icono; lo que va encima se comprueba en las pantallas (Método 1)',
};

// Luminancia relativa y relación de contraste, con las fórmulas de WCAG 2.1
function luminancia(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string) {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

type Pareja = [primerPlano: string, fondo: string, minimo: number];

const fondos = claves.filter(esFondo);
const parejas: Pareja[] = [
  ...claves.filter(esTexto).flatMap((t) => fondos.map((f): Pareja => [t, f, 4.5])),
  ...claves
    .filter(esSobre)
    .filter((o) => fondoDe(o) in Theme)
    .map((o): Pareja => [o, fondoDe(o), 4.5]),
  ...claves.filter(esBorde).flatMap((b) => fondos.map((f): Pareja => [b, f, 3])),
];

const color = (clave: string) => Theme[clave as Clave];

describe('RNF-02 · Contraste del diseño por defecto (Theme)', () => {
  afterAll(() => {
    // La relación medida de cada pareja, para el informe (no solo si pasa o no)
    console.info(
      parejas
        .map(([a, b, min]) => `${a} sobre ${b}: ${contraste(color(a), color(b)).toFixed(2)}:1 (mínimo ${min}:1)`)
        .join('\n'),
    );
  });

  it('cada clave de Theme es texto, fondo, borde o tiene un motivo para no tener pareja', () => {
    const usadas = new Set(parejas.flatMap(([a, b]) => [a, b]));
    const sueltas = claves.filter((c) => !usadas.has(c) && !(c in SIN_PAREJA));
    // Si falla: nombra la clave según la convención de arriba o explica en SIN_PAREJA por qué no
    // lleva pareja
    expect(sueltas).toEqual([]);
  });

  it('cada color de texto onX tiene su fondo X en Theme', () => {
    const sinFondo = claves.filter(esSobre).filter((o) => !(fondoDe(o) in Theme));
    expect(sinFondo).toEqual([]);
  });

  it('todos los colores son opacos (#RRGGBB): con transparencia el contraste depende de lo de detrás', () => {
    for (const c of claves) {
      expect(Theme[c]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it.each(parejas)('%s sobre %s: al menos %s:1', (primerPlano, fondo, minimo) => {
    expect(contraste(color(primerPlano), color(fondo))).toBeGreaterThanOrEqual(minimo);
  });
});
