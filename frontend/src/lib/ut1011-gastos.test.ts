// Tipos de Node (fs, path, __dirname): vienen con Jest, el test corre en Node
/// <reference types="node" />
import fs from 'fs';
import path from 'path';

import { signedAmount } from './expenses';

// UT1011 Vista de Gastos. Solo cambia la interfaz, así que el test lee el código de las pantallas
// y comprueba lo que piden PA-1011.01 (Gastos) y PA-1011.02 (Movimientos). Cómo se ve de verdad lo
// comprueba Playwright contra los mockups de Bellas Artes.

const SRC = path.resolve(__dirname, '..');
const read = (relative: string) => fs.readFileSync(path.join(SRC, relative), 'utf8');

const gastos = read('app/transactions/index.tsx');
const movimientos = read('app/transactions/movements.tsx');
const barra = read('components/bottom-nav.tsx');
const iconos = read('components/navigation-icon.tsx');

// Texto que se pinta dentro de un <Text>: «>GASTOS<»
const pinta = (source: string, text: string) => source.includes(`>${text}<`);

// El JSX del importe de un gasto: el <Text style={styles.<estilo>}> y lo que pinta dentro
function importeDe(source: string, estilo: string): string {
  const start = source.indexOf(`style={styles.${estilo}}`);
  expect(start).toBeGreaterThan(-1);
  return source.slice(start, source.indexOf('</Text>', start));
}

// El formato que usan las dos pantallas para el importe de cada gasto
const formatoPantalla = (cents: number) =>
  signedAmount(cents).replace('.', ',').replace(' €', '€');

describe('PA-1011.01: pantalla Gastos con el diseño definitivo', () => {
  it('se llega con el icono de la cartera de la barra inferior', () => {
    expect(barra).toMatch(/icon: 'gastos', href: '\/transactions'/);
    expect(iconos).toMatch(/gastos: \{/);
  });

  it('la pestaña de la cartera sale marcada cuando se está en Gastos', () => {
    expect(barra).toMatch(/tab\.href === pathname/);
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

  it('la tarjeta dice con quién tiene el saldo («a cargo de …»)', () => {
    expect(gastos).toMatch(/a cargo de/);
  });

  it('la tarjeta tiene el botón «Solicitar reembolso»', () => {
    expect(pinta(gastos, 'Solicitar reembolso')).toBe(true);
  });

  it('sección «MOVIMIENTOS» con el enlace «ver más» a Movimientos', () => {
    expect(pinta(gastos, 'MOVIMIENTOS')).toBe(true);
    expect(pinta(gastos, 'ver más')).toBe(true);
    expect(gastos).toMatch(/router\.push\('\/transactions\/movements'\)/);
  });

  it('enseña los dos últimos gastos de la casa activa (la lista llega del más reciente)', () => {
    expect(gastos).toMatch(/\/expenses\?apartment_id=\$\{encodeURIComponent\(APARTMENT_ID\)\}/);
    expect(gastos).toMatch(/transactions\.slice\(0, 2\)/);
  });

  it('cada tarjeta lleva icono, fecha y concepto', () => {
    expect(gastos).toMatch(/name=\{expenseIcon\(category\)\}/);
    expect(gastos).toMatch(/\{shortDate\(entry\.date\)\}/);
    expect(gastos).toMatch(/\{entryTitle\(entry\)\}/);
  });

  it('el importe de cada tarjeta es el del propio gasto, no el balance del usuario', () => {
    const importe = importeDe(gastos, 'movementAmount');
    expect(importe).toMatch(/total_amount/);
    expect(importe).not.toMatch(/balance/);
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

  it('pide los gastos de la casa activa', () => {
    expect(movimientos).toMatch(
      /\/expenses\?apartment_id=\$\{encodeURIComponent\(APARTMENT_ID\)\}/,
    );
  });

  it('agrupa los gastos por día, en el orden de la lista, con la fecha encima del grupo', () => {
    expect(movimientos).toMatch(/const key = dateKey\(entry\.date\)/);
    expect(movimientos).toMatch(/\{dateLabel\(group\.date\)\}/);
  });

  it('cada gasto enseña su concepto y quién lo pagó', () => {
    expect(movimientos).toMatch(/\{titleFor\(entry\)\}/);
    expect(movimientos).toMatch(/`pagado por \$\{entry\.payer\.full_name/);
  });

  it('el importe de cada gasto es el del propio gasto, no el balance del usuario', () => {
    const importe = importeDe(movimientos, 'amount');
    expect(importe).toMatch(/total_amount/);
    expect(importe).not.toMatch(/balance/);
  });

  it('la flecha de volver regresa a Gastos', () => {
    expect(movimientos).toMatch(/router\.replace\('\/transactions'\)/);
    expect(movimientos).toMatch(/name="chevron-left"/);
  });
});

describe('Formato del importe (ejemplo de la PA-1011.02: «-27,9€»)', () => {
  it('un gasto de 27,90 € se escribe «-27,9€», como en la PA y el mockup', () => {
    expect(formatoPantalla(-2790)).toBe('-27,9€');
  });
});
