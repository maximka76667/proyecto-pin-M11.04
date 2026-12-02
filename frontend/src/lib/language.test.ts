import { dateLocale, setAppLanguage, translateText } from './language';

describe('application language', () => {
  afterEach(() => {
    setAppLanguage('es');
  });

  it('translates known interface strings to Basque', () => {
    expect(translateText('Guardar idioma', 'eu')).toBe('Gorde hizkuntza');
  });

  it.each(['va', 'pl', 'ru'] as const)('uses Spanish copy for %s', (language) => {
    expect(translateText('Guardar idioma', language)).toBe('Guardar idioma');
    expect(dateLocale(language)).toBe('es-ES');
  });

  it('uses the Basque locale for dates', () => {
    expect(dateLocale('eu')).toBe('eu-ES');
  });
});
