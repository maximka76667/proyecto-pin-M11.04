import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { File as ExpoFile } from 'expo-file-system';
import { router, type Href } from 'expo-router';
import { clearCurrentSessionIds, setCurrentSessionIds, USER_ID } from '@/constants/dev-session';
import {
  clearStoredToken,
  loadStoredToken,
  readStoredTokenSync,
  saveStoredToken,
} from '@/lib/auth-storage';
import { clearIconStores } from '@/lib/icon-store';
import { hydrateAppLanguage, translateText } from '@/lib/i18n';
import {
  clearCache,
  fetchQuery,
  markAllStale,
  setCached,
  setSessionCheck,
} from '@/lib/query-cache';

const configuredApiUrl = process.env.EXPO_PUBLIC_BACKEND_URL?.trim();

// En un móvil, `localhost` es el propio móvil y no el ordenador donde corre el backend. Pero Expo ya
// sabe desde qué ordenador se está sirviendo la aplicación (`hostUri`, p. ej. «192.168.1.133:8081»),
// y ese es el mismo donde está el backend: se usa su dirección con el puerto del backend. Así no
// hace falta configurar nada al probar en el móvil, aunque cambie la IP del ordenador. Solo vale
// con una IP o `localhost`: en modo túnel el servidor está en otra máquina. En la web y en las
// versiones publicadas no hay `hostUri`, y se sigue usando `localhost` o la variable
const BACKEND_PORT = 3000;
function developmentBackendUrl(): string | null {
  if (Platform.OS === 'web') return null;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!host || !/^(\d{1,3}(\.\d{1,3}){3}|localhost)$/.test(host)) return null;
  return `http://${host}:${BACKEND_PORT}`;
}

// El orden: la variable EXPO_PUBLIC_BACKEND_URL si existe, después la dirección del ordenador que
// sirve la aplicación (móvil en desarrollo) y por último localhost
export const API_URL = (
  configuredApiUrl ||
  developmentBackendUrl() ||
  `http://localhost:${BACKEND_PORT}`
).replace(/\/+$/, '');
//export const API_URL = (configuredApiUrl || 'http://192.168.137.1:3000').replace(/\/+$/, '');

export type Apartment = {
  id: string;
  name: string;
  address: string;
  landlord_id: string | null;
  invite_code: string;
};

export type TransactionCategory =
  'utilities' | 'maintenance' | 'supplies' | 'entertainment' | 'payment' | 'other' | 'pending';

export type Transaction = {
  id: string;
  apartment_id: string;
  from_user_id: string;
  to_user_id: string;
  amount: string;
  concept: string | null;
  category: TransactionCategory;
};

// What POST /scanner/ticket returns. unit_price is null when the price could not be read
export type ScannedItem = {
  name: string;
  quantity: number;
  unit_price: string | null;
  category: TransactionCategory;
};

export type ScannedTicket = {
  comercio: string | null;
  items: ScannedItem[];
  // Which reader read the ticket: 'openrouter' is the backup, a bit less accurate
  provider?: 'gemini' | 'openrouter';
};

// file is only set on web (the picker gives a real File); on native React Native uploads { uri, name, type }
export type UploadFile = {
  uri: string;
  name: string;
  type: string;
  file?: Blob;
};

export type Member = {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  isCurrentUser?: boolean;
};

export type CurrentUser = {
  id: string;
  email: string | null;
  full_name: string;
  avatar_url?: string | null;
  is_landlord: boolean;
  // Null hasta que termina u omite el tutorial de bienvenida (UT1148)
  tutorial_completed_at: string | null;
  preferred_language?: string;
  user_apartments: { apartment_id: string }[];
  // M10: nombre de la casa de la que le han sacado, hasta que pulsa «Entendido»
  removed_from_house?: string | null;
};

// En la web el token se lee al arrancar; en el móvil llega de SecureStore con loadAuthToken()
let authToken: string | null = readStoredTokenSync();
let tokenLoad: Promise<void> | null = null;
let sessionExpiring = false;

// El layout espera a esto antes de decidir si hay sesión
export function loadAuthToken() {
  tokenLoad ??= loadStoredToken().then((stored) => {
    if (authToken === null) authToken = stored;
  });
  return tokenLoad;
}

export function setAuthToken(token: string | null) {
  // Otra sesión (cerrar sesión, caducar o entrar con otra cuenta): fuera los datos guardados de la
  // anterior (lib/query-cache.ts)
  if (token !== authToken) clearCache();
  // Los iconos elegidos (lib/icon-store.ts) son de la cuenta que sale: al cerrar sesión, caducar o
  // entrar con otra. Al entrar desde cero no hay nada de otra cuenta que borrar
  if (authToken !== null && token !== authToken) clearIconStores();
  authToken = token;
  if (token) sessionExpiring = false;
  void (token ? saveStoredToken(token) : clearStoredToken());
}

export function hasAuthToken() {
  return Boolean(authToken);
}

// El token de la sesión actual, para las peticiones que tienen que salir con él después de
// borrarlo (cerrar sesión: lib/session.ts y lib/push.ts)
export function getAuthToken() {
  return authToken;
}
setSessionCheck(hasAuthToken);

// Clave de /auth/me en la caché (lib/query-cache.ts)
export const CURRENT_USER_KEY = 'auth/me';

// El layout, la barra y las pantallas piden a la vez quién es el usuario al navegar: comparten una
// sola petición y reutilizan la respuesta durante 30 s, salvo que un cambio (crear o dejar una casa,
// acabar el tutorial…) la haya dejado por actualizar. Con fresh se pide siempre
export async function getCurrentUser({
  fresh = false,
}: { fresh?: boolean } = {}): Promise<CurrentUser> {
  const tokenAtStart = authToken;
  const user = await fetchQuery(
    CURRENT_USER_KEY,
    () => api('GET', '/auth/me') as Promise<CurrentUser>,
    { maxAgeMs: fresh ? 0 : 30_000 },
  );
  // Si mientras iba la petición se cerró sesión (o se entró con otra cuenta), la respuesta es de
  // la sesión que ya no está: guardarla volvía a dejar su id, su correo y su nombre en el
  // localStorage después de cerrar sesión. No se guarda ni se devuelve, como hace fetchQuery sin
  // sesión: lo que siga montado no recibe datos de la cuenta anterior (auditoría del 16-12)
  if (!authToken || authToken !== tokenAtStart) return new Promise<CurrentUser>(() => undefined);
  const previousUserId = USER_ID;
  setCurrentSessionIds(user.id, user.user_apartments[0]?.apartment_id);
  hydrateAppLanguage(user.preferred_language);
  // Recién iniciada la sesión se guardó con el id anterior: se vuelve a guardar con el suyo para
  // encontrarlo al recargar la página
  if (previousUserId !== user.id) setCached(CURRENT_USER_KEY, () => user);
  return user;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// No hubo respuesta: sin conexión, servidor caído o tiempo de espera agotado (PA-1016.04)
export const CONNECTION_ERROR = 'No se ha podido conectar. Inténtalo de nuevo';

export class ConnectionError extends Error {
  constructor() {
    super(CONNECTION_ERROR);
    this.name = 'ConnectionError';
  }
}

// Tiempo máximo de cada petición: pasado ese tiempo se corta y se muestra el error en vez de
// dejar la pantalla cargando para siempre. Las subidas tienen más margen: llevan una imagen
// y el escáner de tickets espera además a que Gemini la lea
const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

// Envía la petición y lee la respuesta con un único límite de tiempo, que cubre también el
// cuerpo: un servidor que contesta las cabeceras y se queda callado tampoco cuelga la app.
// onResponse se llama en cuanto llega la respuesta, antes de leer el cuerpo
async function sendWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  onResponse?: (response: Response) => void,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    onResponse?.(response);
    return await readResponse(response);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // fetch falla con TypeError cuando no hay red; con el tiempo agotado, con un abort
    if (controller.signal.aborted || e instanceof TypeError) throw new ConnectionError();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// En estas rutas un 401 significa "credenciales incorrectas", no "sesión caducada"
const CREDENTIAL_PATHS = ['/auth/login', '/auth/register'];

// Lo que otros módulos tienen que olvidar cuando la sesión caduca. Se registra desde fuera porque
// esos módulos (lib/push.ts) importan este, y al revés sería una importación circular
const sessionExpiredListeners = new Set<() => void>();
export function onSessionExpired(listener: () => void) {
  sessionExpiredListeners.add(listener);
}

// Sesión caducada o revocada (p. ej. se cambió la contraseña en otro dispositivo, PA-1015.02):
// se borra la sesión local y se vuelve al login con el aviso. Solo una vez aunque fallen
// varias peticiones a la vez
function handleSessionExpired() {
  if (sessionExpiring) return;
  sessionExpiring = true;
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // Nada debe impedir volver al login
    }
  }
  setAuthToken(null);
  clearCurrentSessionIds();
  if (router.canDismiss()) router.dismissAll();
  router.replace({ pathname: '/auth', params: { expired: '1' } } as Href);
}

// Sends the request and throws an Error with the backend message if it fails.
// options.token manda la petición con ese token en vez del actual (null: sin token). Lo usa el
// cierre de sesión, que borra el token local antes de que salgan sus últimas peticiones
export async function api(
  method: string,
  path: string,
  body?: object,
  options?: { token: string | null },
) {
  const sentToken = options ? options.token : authToken;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;
  const result = await sendWithTimeout(
    `${API_URL}${path}`,
    { method, headers, body: body ? JSON.stringify(body) : undefined },
    REQUEST_TIMEOUT_MS,
    (response) => {
      // Solo si el token rechazado sigue siendo el actual: tras cambiar la contraseña llega
      // uno nuevo, y una petición antigua que vuelva con 401 no debe cerrar la sesión buena
      if (
        response.status === 401 &&
        sentToken &&
        sentToken === authToken &&
        !CREDENTIAL_PATHS.includes(path)
      ) {
        handleSessionExpired();
      }
    },
  );
  // Tras un cambio, los datos guardados se vuelven a pedir al usarlos (lib/query-cache.ts)
  if (method !== 'GET') markAllStale();
  return result;
}

// Las subidas también cierran la sesión si el token que llevaban la sigue siendo y el backend lo
// rechaza: antes solo lo hacía api() y una subida con la sesión caducada se quedaba en un error suelto
function expireOn401(sentToken: string | null) {
  return (response: Response) => {
    if (response.status === 401 && sentToken && sentToken === authToken) handleSessionExpired();
  };
}

// Uploads a file as multipart/form-data in the given field.
// No Content-Type header: fetch sets it with the multipart boundary
export async function apiUpload(
  path: string,
  field: string,
  upload: UploadFile,
  timeoutMs = UPLOAD_TIMEOUT_MS,
) {
  const form = new FormData();
  const part = await getUploadBlob(upload);
  form.append(field, part, upload.name);
  const sentToken = authToken;
  const headers: Record<string, string> = {};
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;
  const result = await sendWithTimeout(
    `${API_URL}${path}`,
    { method: 'POST', headers, body: form },
    timeoutMs,
    expireOn401(sentToken),
  );
  markAllStale();
  return result;
}

// Formulario multipart con campos de texto y, si hay, un archivo (documentos de la casa).
// Los campos undefined no se envían. Sin cabecera Content-Type: fetch pone el boundary
export async function apiMultipart(
  method: 'POST' | 'PATCH',
  path: string,
  fields: Record<string, string | undefined>,
  upload?: { field: string; file: UploadFile },
  timeoutMs = UPLOAD_TIMEOUT_MS,
) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) form.append(key, value);
  }
  if (upload) {
    const part = await getUploadBlob(upload.file);
    form.append(upload.field, part, upload.file.name);
  }
  const sentToken = authToken;
  const headers: Record<string, string> = {};
  if (sentToken) headers.Authorization = `Bearer ${sentToken}`;
  const result = await sendWithTimeout(
    `${API_URL}${path}`,
    { method, headers, body: form },
    timeoutMs,
    expireOn401(sentToken),
  );
  markAllStale();
  return result;
}

async function getUploadBlob(upload: UploadFile): Promise<Blob> {
  if (Platform.OS === 'web' && upload.file) {
    return upload.file;
  }
  if (Platform.OS === 'web' || upload.uri.startsWith('blob:') || upload.uri.startsWith('data:')) {
    const res = await fetch(upload.uri);
    return await res.blob();
  }

  // On native, image-picker returns a local file:// URI. Expo's File is a
  // native Blob implementation and can be passed directly to FormData.
  return new ExpoFile(upload.uri);
}

// Lo que se enseña cuando la respuesta no es de la API (p. ej. la página HTML de error de un proxy
// o de Vercel con un 502): antes response.json() fallaba con un SyntaxError incomprensible (F6)
export const UNEXPECTED_RESPONSE_ERROR = 'El servidor no ha respondido bien. Inténtalo de nuevo';

// Devuelve el JSON tal cual (any, como response.json()): cada llamada lo tipa con lo que espera
async function readResponse(response: Response): Promise<any> {
  // 204 No Content (p. ej. POST /push/tokens): no hay cuerpo que leer
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') ?? '';
  let data: { message?: unknown } | null = null;
  let emptyBody = false;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    // Un handler que no devuelve nada responde sin cuerpo: eso sí es una respuesta correcta
    emptyBody = (await response.text().catch(() => '')).trim() === '';
  }
  if (response.ok && emptyBody) return null;
  if (!response.ok) {
    const raw = data?.message;
    const message = Array.isArray(raw)
      ? raw.join('\n')
      : typeof raw === 'string' && raw
        ? raw
        : UNEXPECTED_RESPONSE_ERROR;
    throw new ApiError(message, response.status);
  }
  if (data === null) throw new ApiError(UNEXPECTED_RESPONSE_ERROR, response.status);
  return data;
}

export function errorMessage(e: unknown) {
  const raw = e instanceof Error ? e.message : 'Error al conectar';
  return translateText(raw);
}
