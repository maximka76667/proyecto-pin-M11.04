import { HOUSEHOLD_NAME_MESSAGE, isValidHouseholdName, normalizeHouseholdName } from './household-name';

// Auditoría (Fase 7, F13) y H36 · el nombre de la casa sigue la misma regla que el backend
// (backend/src/apartments/dto/apartment-name.ts): antes la app quitaba los espacios sin avisar,
// rechazaba las tildes y después «Casa de María-José» o «Calle Mayor, 5».

describe('Nombre de la casa', () => {
  it.each([
    'Piso Centro',
    'Casa de María-José',
    'Calle Mayor, 5',
    "L'Eixample 3º",
    'Ático (Gràcia) & Co.',
    'Calle 5/7',
    'Ñuñoa',
  ])('acepta «%s»', (nombre) => {
    expect(isValidHouseholdName(nombre)).toBe(true);
  });

  it.each([
    ['menos de 3 caracteres', 'Pi'],
    ['más de 50 caracteres', 'a'.repeat(51)],
    ['empezar por un signo', '-Piso'],
    ['< o >, que no se pintan como texto', 'Piso <b>'],
    ['un emoji', 'Piso 🏠'],
    ['solo espacios', '     '],
  ])('rechaza %s', (_caso, nombre) => {
    expect(isValidHouseholdName(nombre)).toBe(false);
  });

  it('quita los espacios de los extremos y deja uno solo entre palabras, sin rechazarlos', () => {
    expect(normalizeHouseholdName('  Piso   de   Gràcia ')).toBe('Piso de Gràcia');
    expect(isValidHouseholdName('  Piso   de   Gràcia ')).toBe(true);
  });

  it('el límite de 50 se cuenta después de normalizar', () => {
    expect(isValidHouseholdName(`  ${'a'.repeat(50)}  `)).toBe(true);
  });

  it('el mensaje es el mismo que el del backend', () => {
    expect(HOUSEHOLD_NAME_MESSAGE).toBe(
      "El nombre debe tener entre 3 y 50 caracteres, empezar por una letra o un número y usar solo letras, números, espacios y . , ' / ( ) & º -",
    );
  });
});
