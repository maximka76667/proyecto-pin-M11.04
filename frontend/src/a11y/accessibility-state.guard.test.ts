import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// RNF-02 · El estado de los controles (marcado, elegido, desplegado, ocupado) llega al lector de
// pantalla también en la web.
//
// react-native-web 0.21 ya no lee accessibilityState: de él solo usa `disabled`. Con
// accessibilityState={{ checked | selected | expanded | busy }} la app se ve bien, pero en la web
// el lector de pantalla no sabe si la casilla está marcada, qué día está elegido o si una sección
// está abierta. Así salieron los hallazgos 1, 11, 13 y 14. Lo correcto son las props aria-*, que
// React Native también entiende en el móvil:
//   checked  → aria-checked   (rol checkbox, radio o switch)
//   selected → aria-selected  (rol tab u option) o aria-pressed (rol button)
//   expanded → aria-expanded
//   busy     → aria-busy
// Este test falla si vuelve a aparecer alguno de esos estados dentro de accessibilityState, con la
// lista de archivo:línea. `disabled` sí se puede dejar ahí.

const SRC = join(__dirname, '..');

// Solo como clave del objeto (justo después de «{{» o de una coma), no como variable dentro de
// otro valor: en {{ disabled: unavailable && !selected }}, `selected` es una variable, no un estado
const ESTADO_PERDIDO = /accessibilityState=\{\{(?:[^}]*,)?\s*(checked|selected|expanded|busy)\s*[:,}]/;

function archivosDeCodigo(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivosDeCodigo(ruta);
    if (!/\.tsx?$/.test(nombre) || /\.test\.tsx?$/.test(nombre)) return [];
    return [ruta];
  });
}

function estadosPerdidos(): string[] {
  return archivosDeCodigo(SRC).flatMap((ruta) =>
    readFileSync(ruta, 'utf8')
      .split('\n')
      .flatMap((linea, i) => {
        const encontrado = linea.match(ESTADO_PERDIDO);
        return encontrado
          ? [`${relative(SRC, ruta).split('\\').join('/')}:${i + 1}: ${encontrado[1]}`]
          : [];
      }),
  );
}

describe('RNF-02 · El estado de los controles llega al lector de pantalla en la web', () => {
  it('ningún accessibilityState lleva checked, selected, expanded ni busy (en la web se pierden)', () => {
    // Si falla: pasa ese estado a su prop aria-* (ver la tabla de arriba)
    expect(estadosPerdidos()).toEqual([]);
  });

  it('el detector reconoce esos estados y deja pasar `disabled`', () => {
    const detecta = (codigo: string) => ESTADO_PERDIDO.test(codigo);

    expect(detecta('accessibilityState={{ checked: on }}')).toBe(true);
    expect(detecta('accessibilityState={{ selected }}')).toBe(true);
    expect(detecta('accessibilityState={{ disabled: loading, busy: loading }}')).toBe(true);
    expect(detecta('accessibilityState={{ expanded: !collapsed }}')).toBe(true);
    expect(detecta('accessibilityState={{ disabled: loading }}')).toBe(false);
    // Una variable que se llama como un estado, dentro del valor de `disabled`, no cuenta
    expect(detecta('accessibilityState={{ disabled: unavailable && !selected }}')).toBe(false);
    expect(detecta('aria-checked={on}')).toBe(false);
  });
});
