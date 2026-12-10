// Tipos de Node (fs, path, __dirname): vienen con Jest, el test corre en Node
/// <reference types="node" />
import fs from 'fs';
import path from 'path';

import { signedAmount } from './expenses';
import { isTabActive } from './navigation';

// UT1011 Vista de Gastos. Solo cambia la interfaz, así que el test lee el código de las pantallas
// y comprueba lo que piden PA-1011.01 (Gastos) y PA-1011.02 (Movimientos). Cómo se ve de verdad lo
// comprueba Playwright contra los mockups de Bellas Artes.

const SRC = path.resolve(__dirname, '..');
const read = (relative: string) => fs.readFileSync(path.join(SRC, relative), 'utf8');

const gastos = read('app/transactions/index.tsx');
const movimientos = read('app/transactions/movements.tsx');
const barra = read('components/bottom-nav.tsx');
// Las pestañas de la barra y sus destinos viven en lib/navigation.ts (NAV_TABS, UT1698): la barra
// las pinta desde ahí
const pestañas = read('lib/navigation.ts');
const iconos = read('components/navigation-icon.tsx');

// Texto que se pinta dentro de un <Text>: «>GASTOS<»
const pinta = (source: string, text: string) => source.includes(`>${text}<`);

// El JSX del importe de un gasto: el <Text> con styles.<estilo> (solo o en una lista de estilos,
// como en Gastos, que lo achica en móviles estrechos) y lo que pinta dentro
function importeDe(source: string, estilo: string): string {
  const start = source.indexOf(`styles.${estilo}`);
  expect(start).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf('</Text>', start));
}

// El formato que usan las dos pantallas para el importe de cada gasto (signedAmount ya pone la
// coma decimal: es-ES)
const formatoPantalla = (cents: number) => signedAmount(cents).replace(' €', '€');

describe('PA-1011.01: pantalla Gastos con el diseño definitivo', () => {
  it('se llega con el icono de la cartera de la barra inferior', () => {
    expect(pestañas).toMatch(/icon: 'gastos', href: '\/transactions'/);
    expect(barra).toMatch(/const tabs = NAV_TABS/);
    expect(iconos).toMatch(/gastos: \{/);
  });

  it('la pestaña de la cartera sale marcada cuando se está en Gastos', () => {
    // La regla de qué pestaña se ilumina está en lib/navigation.ts (isTabActive) y la barra la usa
    expect(barra).toMatch(/isTabActive\(tab\.href, pathname\)/);
    expect(isTabActive('/transactions', '/transactions')).toBe(true);
    expect(barra).toMatch(/active \? styles\.expenseActiveIcon/);
  });

  it('título «GASTOS» y subtítulo «Consulta los movimientos»', () => {
    expect(pinta(gastos, 'GASTOS')).toBe(true);
    expect(pinta(gastos, 'Consulta los movimientos')).toBe(true);
  });

  it('el saldo de la tarjeta es el personal del usuario en la casa activa', () => {
    expect(gastos).toMatch(/\/transactions\/\$\{encodeURIComponent\(APARTMENT_ID\)\}\/my-summary/);
    expect(gastos).toMatch(/summary\.miResumen\.monto/);
  });

  it('la tarjeta dice con quién tiene el saldo («En total, debes…»)', () => {
    // El texto lo escribe el backend en el `mensaje` de my-summary
    expect(gastos).toMatch(/\{summary\.mensaje\}/);
  });

  it('la tarjeta tiene el botón «Gestionar Pagos»', () => {
    // La PA lo escribe con mayúscula; se acepta igual sin distinguir mayúsculas
    // Es el texto del botón deslizable de la tarjeta (SlideButton, el mismo que el de Tareas)
    expect(gastos).toMatch(/label="Gestionar pagos"/i);
  });

  it('sección «MOVIMIENTOS» con el enlace «ver más» a Movimientos', () => {
    expect(pinta(gastos, 'MOVIMIENTOS')).toBe(true);
    expect(pinta(gastos, 'ver más')).toBe(true);
    expect(gastos).toMatch(/router\.push\('\/transactions\/movements'\)/);
  });

  it('enseña los dos últimos gastos de la casa activa, del más reciente al más antiguo (la lista ya llega así)', () => {
    // M9: solo la primera página (10); la lista entera está en Movimientos
    expect(gastos).toMatch(/expensesPageUrl\(APARTMENT_ID, 10\)/);
    expect(gastos).toMatch(/transactions\.slice\(0, 2\)/);
  });

  it('cada tarjeta lleva icono, fecha y concepto', () => {
    expect(gastos).toMatch(/name=\{[^}]*expenseIcon\(category\)[^}]*\}/);
    expect(gastos).toMatch(/\{shortDate\(entry\.date\)\}/);
    expect(gastos).toMatch(/\{entryTitle\(entry\)\}/);
  });

  it('el importe de cada tarjeta es la parte del usuario en ese gasto, con signo', () => {
    expect(gastos).toMatch(/const balance = entryBalance\(entry\)/);
    expect(importeDe(gastos, 'movementAmount')).toMatch(/signedAmount\(balance\)/);
  });

  it('sección «ESCANER» con el botón «Escanear ticket»', () => {
    // La PA escribe «ESCANER» sin tilde; se aceptan las dos
    expect(pinta(gastos, 'ESCANER') || pinta(gastos, 'ESCÁNER')).toBe(true);
    expect(pinta(gastos, 'Escanear ticket')).toBe(true);
    expect(gastos).toMatch(/router\.push\('\/escanearticket'\)/);
  });
});

describe('PA-1011.02: pantalla Movimientos con el diseño definitivo', () => {
  it('título «MOVIMIENTOS» y subtítulo «Comprueba las transacciones detalladas»', () => {
    expect(pinta(movimientos, 'MOVIMIENTOS')).toBe(true);
    expect(pinta(movimientos, 'Comprueba las transacciones detalladas')).toBe(true);
  });

  it('pide los gastos de la casa activa, por páginas con «Cargar más» (M9)', () => {
    expect(movimientos).toMatch(/expensesPageUrl\(APARTMENT_ID, PAGE_SIZE\)/);
    expect(movimientos).toMatch(/expensesPageUrl\(APARTMENT_ID, PAGE_SIZE, nextCursor\)/);
    expect(movimientos).toMatch(/Cargar más/);
  });

  it('agrupa los gastos por día, del más reciente al más antiguo (el orden de la lista), con la fecha encima del grupo', () => {
    expect(movimientos).toMatch(/const key = dateKey\(entry\.date\)/);
    expect(movimientos).toMatch(/\{dateLabel\(group\.date\)\}/);
  });

  it('cada gasto enseña su concepto y quién lo pagó', () => {
    expect(movimientos).toMatch(/\{titleFor\(entry\)\}/);
    expect(movimientos).toMatch(/`pagado por \$\{entry\.payer\.full_name/);
  });

  it('el importe de cada gasto es la parte del usuario en ese gasto, con signo', () => {
    expect(movimientos).toMatch(/const balance = balanceFor\(entry\)/);
    expect(importeDe(movimientos, 'amount')).toMatch(/signedAmount\(balance\)/);
  });

  it('la flecha de volver regresa a Gastos', () => {
    expect(movimientos).toMatch(/router\.replace\('\/transactions'\)/);
    // La flecha la pinta el botón de volver común (BackButton: el círculo de cristal con «‹»)
    expect(movimientos).toMatch(/<BackButton\s+label="Volver a Gastos"/);
  });
});

describe('Formato del importe: dos decimales (PA-1011.02)', () => {
  it('una parte de -27,90 € se escribe «-27,90€»', () => {
    expect(formatoPantalla(-2790)).toBe('-27,90€');
  });

  it('una parte de +12,50 € se escribe «+12,50€»', () => {
    expect(formatoPantalla(1250)).toBe('+12,50€');
  });
});
