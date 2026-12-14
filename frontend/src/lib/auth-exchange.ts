import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api, CurrentUser } from './api';

// El backend ya no pone la sesión en la URL (un enlace o una redirección robados la entregarían).
// Al registrarse o al empezar el login con Google devuelve un `verifier`; al volver, la URL trae
// un `code` que solo se canjea por la sesión junto con ese verifier (POST /auth/exchange).
//
// Dónde se guarda el verifier:
// - Registro: hasta que se pulse el enlace del correo, que puede ser horas después y en otra
//   pestaña. Web: localStorage. Móvil: SecureStore (el enlace se abre en el navegador, así que en
//   el móvil normalmente no se usa y la app pide iniciar sesión).
// - Google: solo mientras dura el viaje a Google. Web: sessionStorage, porque la página se va a
//   Google y vuelve. Móvil: no hace falta guardarlo, sigue en memoria en la misma función.
// - Calendar: igual que Google, con el nonce de GET /availability/google/connect.
export type VerifierKind = 'register' | 'google' | 'calendar';

const KEYS: Record<VerifierKind, string> = {
  register: 'jomis_register_verifier',
  google: 'jomis_google_verifier',
  calendar: 'jomis_calendar_nonce',
};
const isWeb = Platform.OS === 'web';
const nativeOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function webStorage(kind: VerifierKind) {
  if (!isWeb || typeof window === 'undefined') return null;
  return kind === 'register' ? window.localStorage : window.sessionStorage;
}

export async function saveVerifier(kind: VerifierKind, verifier: string) {
  try {
    if (isWeb) webStorage(kind)?.setItem(KEYS[kind], verifier);
    else await SecureStore.setItemAsync(KEYS[kind], verifier, nativeOptions);
  } catch {
    // Sin poder guardarlo, al volver se pedirá iniciar sesión
  }
}

// Lee el verifier sin borrarlo. Al volver del correo o de Google se borra solo después de un canje
// correcto (clearVerifier): si el canje falla (sin conexión, código caducado), se puede reintentar
// abriendo otra vez el enlace (F2)
export async function readVerifier(kind: VerifierKind) {
  try {
    if (isWeb) return webStorage(kind)?.getItem(KEYS[kind]) ?? null;
    return await SecureStore.getItemAsync(KEYS[kind], nativeOptions);
  } catch {
    return null;
  }
}

export async function clearVerifier(kind: VerifierKind) {
  try {
    if (isWeb) webStorage(kind)?.removeItem(KEYS[kind]);
    else await SecureStore.deleteItemAsync(KEYS[kind], nativeOptions);
  } catch {
    // Si no se puede borrar, el siguiente registro o login lo sobrescribe
  }
}

// Lee el verifier y lo borra: cada uno sirve para un solo canje
export async function takeVerifier(kind: VerifierKind) {
  try {
    if (isWeb) {
      const storage = webStorage(kind);
      const verifier = storage?.getItem(KEYS[kind]) ?? null;
      storage?.removeItem(KEYS[kind]);
      return verifier;
    }
    const verifier = await SecureStore.getItemAsync(KEYS[kind], nativeOptions);
    await SecureStore.deleteItemAsync(KEYS[kind], nativeOptions);
    return verifier;
  } catch {
    return null;
  }
}

export type HouseholdResult =
  | { status: 'created'; apartment: { id: string; name: string; address: string; invite_code: string } }
  | { status: 'failed' }
  | null;

export type ExchangeResult = {
  token: string;
  user: Pick<CurrentUser, 'id' | 'email' | 'full_name'>;
  household: HouseholdResult;
};

export function exchangeCode(code: string, verifier: string): Promise<ExchangeResult> {
  return api('POST', '/auth/exchange', { code, verifier });
}
