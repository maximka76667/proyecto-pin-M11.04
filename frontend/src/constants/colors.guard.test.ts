import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// RNF-02 · Todos los colores de la app están en constants/theme.ts.
//
// La prueba de contraste (theme.contrast.test.ts) solo ve los colores de theme.ts. Para que
// cubra todas las pantallas, ninguna otra puede escribir un color suelto. Este test recorre
// src/ y falla si encuentra uno, con la lista de archivo:línea para moverlo a theme.ts. Sigue
// valiendo cuando llegue el diseño nuevo: una pantalla nueva con un color escrito a mano lo
// hace fallar.
//
// Mientras queden pantallas sin rediseñar (las del diseño claro anterior), este test falla a
// propósito: su lista es lo que falta por pasar a theme.ts al rediseñarlas.
//
// Qué cuenta como color suelto: un texto entre comillas que sea solo #RGB, #RRGGBB, #RRGGBBAA,
// rgb(…), rgba(…), hsl(…) o hsla(…). No detecta nombres de color ('white', 'red'…), porque
// esas palabras también aparecen como texto normal; usarlos para pintar también va contra la
// regla.

const SRC = join(__dirname, '..');
const PERMITIDO = join(SRC, 'constants', 'theme.ts');

const COLOR_SUELTO = /(['"`])(#[0-9A-Fa-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([^)'"`]*\))\1/g;

function archivosDeCodigo(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivosDeCodigo(ruta);
    if (!/\.tsx?$/.test(nombre)) return [];
    if (/\.test\.tsx?$/.test(nombre)) return [];
    return [ruta];
  });
}

function coloresSueltos(): string[] {
  return archivosDeCodigo(SRC)
    .filter((ruta) => ruta !== PERMITIDO)
    .flatMap((ruta) =>
      readFileSync(ruta, 'utf8')
        .split('\n')
        .flatMap((linea, i) =>
          [...linea.matchAll(COLOR_SUELTO)].map(
            ([, , color]) => `${relative(SRC, ruta).replaceAll('\\', '/')}:${i + 1}: ${color}`,
          ),
        ),
    );
}

describe('RNF-02 · Todos los colores están en theme.ts', () => {
  it('ningún archivo de src/ fuera de constants/theme.ts escribe un color suelto', () => {
    // Si falla: mueve cada color de la lista a theme.ts (BaseColors y un grupo con un nombre por
    // su función, no por su aspecto) y usa ese nombre en la pantalla
    expect(coloresSueltos()).toEqual([]);
  });

  it('el detector reconoce los formatos de color y no confunde otros textos', () => {
    const encontrados = (texto: string) => [...texto.matchAll(COLOR_SUELTO)].map(([, , c]) => c);

    expect(encontrados(`color: '#FFF', b: "#1A1A1A", c: 'rgba(0, 0, 0, 0.4)', d: \`hsl(0, 0%, 50%)\``)).toEqual([
      '#FFF',
      '#1A1A1A',
      'rgba(0, 0, 0, 0.4)',
      'hsl(0, 0%, 50%)',
    ]);
    // Un id con # o un texto que solo contiene un color no son colores sueltos
    expect(encontrados(`'#comprar' 'Pinta #FFF' 'rgba' theme.lime`)).toEqual([]);
  });
});
