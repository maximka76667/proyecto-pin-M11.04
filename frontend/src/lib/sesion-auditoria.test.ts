import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { apiMultipart, setAuthToken } from './api';
import { clearIconStores, createIconStore } from './icon-store';
import { rememberLeftHousehold, takeLeftHousehold } from './left-household';

// Auditoría del 12-12 · lo que la app tiene que olvidar al cambiar de sesión, y la sesión caducada
// en las subidas. Simulados: el almacén seguro del móvil, la navegación y el servidor (fetch).

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), canDismiss: () => false, dismissAll: jest.fn() },
}));

const respuesta = (status: number, cuerpo: object = {}) =>
  Promise.resolve(
    new Response(JSON.stringify(cuerpo), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

describe('Iconos elegidos: son de la cuenta que sale (clearIconStores)', () => {
  const iconos = createIconStore('iconos-de-prueba', () => 'cart');

  beforeEach(() => {
    jest.clearAllMocks();
    setAuthToken(null);
  });

  it('al vaciar, cada elemento vuelve a su icono por defecto y se borra del móvil', () => {
    iconos.save('gasto-1', 'pizza');
    expect(iconos.get('gasto-1', 'supplies')).toBe('pizza');

    clearIconStores();

    expect(iconos.get('gasto-1', 'supplies')).toBe('cart');
    expect(iconos.has('gasto-1')).toBe(false);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('iconos-de-prueba');
  });

  it('entrar con otra cuenta o cerrar sesión los vacía', () => {
    setAuthToken('token-de-ana');
    iconos.save('gasto-1', 'pizza');

    setAuthToken('token-de-beto');
    expect(iconos.has('gasto-1')).toBe(false);

    iconos.save('gasto-2', 'beer');
    setAuthToken(null);
    expect(iconos.has('gasto-2')).toBe(false);
  });

  it('entrar desde cero no borra nada: no hay otra cuenta de la que borrar', () => {
    iconos.save('gasto-1', 'pizza');

    setAuthToken('token-de-ana');

    expect(iconos.get('gasto-1', 'supplies')).toBe('pizza');
  });
});

describe('Subidas con la sesión caducada (expireOn401)', () => {
  let servidor: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    setAuthToken(null);
    servidor = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    servidor.mockRestore();
  });

  it('un 401 con el token actual cierra la sesión y vuelve al login con el aviso', async () => {
    setAuthToken('token-caducado');
    servidor.mockImplementation(() => respuesta(401, { message: 'Unauthorized' }));

    await expect(apiMultipart('POST', '/documents', { name: 'Contrato' })).rejects.toThrow();

    expect(router.replace).toHaveBeenCalledWith({ pathname: '/auth', params: { expired: '1' } });
  });

  it('un 401 de una subida que salió con un token anterior no cierra la sesión nueva', async () => {
    setAuthToken('token-viejo');
    servidor.mockImplementation(() => {
      // Mientras la subida está en camino, se cambia la contraseña y llega un token nuevo
      setAuthToken('token-nuevo');
      return respuesta(401, { message: 'Unauthorized' });
    });

    await expect(apiMultipart('POST', '/documents', { name: 'Contrato' })).rejects.toThrow();

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('la subida lleva el token de la sesión', async () => {
    setAuthToken('token-de-ana');
    servidor.mockImplementation(() => respuesta(201, { id: 'doc-1' }));

    await apiMultipart('POST', '/documents', { name: 'Contrato' });

    const [, init] = servidor.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-de-ana');
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('Aviso «Has abandonado …» (left-household)', () => {
  it('se lee una sola vez: al volver a la pantalla ya no sale', () => {
    rememberLeftHousehold('Piso de Gràcia');

    expect(takeLeftHousehold()).toBe('Piso de Gràcia');
    expect(takeLeftHousehold()).toBeNull();
  });

  it('sin haber salido de ninguna casa no hay aviso', () => {
    expect(takeLeftHousehold()).toBeNull();
  });
});
