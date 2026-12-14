import * as SecureStore from 'expo-secure-store';
import { api } from './api';
import { clearVerifier, exchangeCode, readVerifier, saveVerifier, takeVerifier } from './auth-exchange';

// Auditoría (fb46b4a y Fase 7) · la sesión ya no viaja en la URL: la app guarda un `verifier` al
// registrarse o al empezar el login con Google y, al volver, canjea el `code` de la URL con él
// (POST /auth/exchange). En el móvil el verifier va en SecureStore (simulado aquí en memoria).

const mockAlmacen = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'solo-desbloqueado',
  getItemAsync: jest.fn(async (clave: string) => mockAlmacen.get(clave) ?? null),
  setItemAsync: jest.fn(async (clave: string, valor: string) => {
    mockAlmacen.set(clave, valor);
  }),
  deleteItemAsync: jest.fn(async (clave: string) => {
    mockAlmacen.delete(clave);
  }),
}));

jest.mock('./api', () => ({ api: jest.fn(async () => ({ token: 't', user: {}, household: null })) }));

describe('Verifier del canje de la sesión', () => {
  beforeEach(() => {
    mockAlmacen.clear();
    jest.clearAllMocks();
  });

  it('se guarda en SecureStore solo accesible con el móvil desbloqueado', async () => {
    await saveVerifier('google', 'v-google');

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('jomis_google_verifier', 'v-google', {
      keychainAccessible: 'solo-desbloqueado',
    });
  });

  it('leerlo no lo borra: si el canje falla se puede reintentar abriendo otra vez el enlace (F2)', async () => {
    await saveVerifier('register', 'v-registro');

    expect(await readVerifier('register')).toBe('v-registro');
    expect(await readVerifier('register')).toBe('v-registro');

    await clearVerifier('register');
    expect(await readVerifier('register')).toBeNull();
  });

  it('takeVerifier lo lee y lo borra: sirve para un solo canje', async () => {
    await saveVerifier('calendar', 'nonce-1');

    expect(await takeVerifier('calendar')).toBe('nonce-1');
    expect(await takeVerifier('calendar')).toBeNull();
  });

  it('cada tipo (registro, Google, Calendar) va por separado', async () => {
    await saveVerifier('register', 'v-registro');
    await saveVerifier('google', 'v-google');

    await clearVerifier('google');

    expect(await readVerifier('register')).toBe('v-registro');
    expect(await readVerifier('google')).toBeNull();
  });

  it('si el almacén falla, no rompe: al volver se pedirá iniciar sesión', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('Keychain bloqueado'));
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error('Keychain bloqueado'));

    await expect(saveVerifier('google', 'v')).resolves.toBeUndefined();
    await expect(readVerifier('google')).resolves.toBeNull();
  });

  it('el canje manda el código y el verifier en el cuerpo, nunca en la URL', async () => {
    await exchangeCode('codigo-de-la-url', 'v-google');

    expect(api).toHaveBeenCalledWith('POST', '/auth/exchange', {
      code: 'codigo-de-la-url',
      verifier: 'v-google',
    });
  });
});
