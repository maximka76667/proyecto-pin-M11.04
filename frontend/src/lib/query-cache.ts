import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { USER_ID } from '@/constants/dev-session';

// Caché de las respuestas de la API para que las pantallas se pinten al instante.
//
// Cada pantalla pide sus datos con useCachedQuery(clave, carga). Si ya hay datos guardados de esa
// clave, se pintan enseguida y se vuelven a pedir por detrás cada vez que se abre la pantalla; si
// no hay nada, la pantalla espera como siempre. Lo que manda es siempre el servidor: la caché solo
// rellena el hueco mientras llega la respuesta, que sustituye a lo guardado.
//
// - En memoria para cambiar de pestaña al instante (web y móvil). En la web, además, en
//   localStorage, para que al recargar o abrir la demo se vea lo último al momento. En el móvil no
//   hay AsyncStorage instalado y SecureStore no sirve para datos grandes: solo memoria.
// - Si dos piden la misma clave a la vez, sale una sola petición.
// - Tras cualquier cambio (POST, PATCH, DELETE) todo pasa a «por actualizar» (markAllStale, lo
//   llama lib/api.ts): se sigue viendo, pero se vuelve a pedir al usarlo.
// - Al cerrar sesión, caducar o entrar con otra cuenta se borra todo (clearCache, lib/api.ts).

type Entry = { data: unknown; updatedAt: number; stale: boolean };
type Running = { promise: Promise<unknown>; startedAt: number };

// Subir la versión si cambia la forma de los datos guardados: lo antiguo se ignora
const VERSION = 'v1';
const PREFIX = `jomis-cache:${VERSION}:`;
// Lo guardado en el navegador no se enseña si es más antiguo que esto
const MAX_STORED_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const memory = new Map<string, Entry>();
const running = new Map<string, Running>();
const listeners = new Map<string, Set<() => void>>();
// Se incrementa al borrar la caché: una respuesta que llegue después ya no se guarda
let generation = 0;
// Momento del último cambio: lo pedido antes de él ya no vale como dato al día
let lastMutationAt = 0;

// Sin sesión no se pide nada: lib/api.ts dice aquí si hay token (no se importa para no hacer un
// ciclo entre los dos archivos)
let hasSession: () => boolean = () => true;
export function setSessionCheck(check: () => boolean) {
  hasSession = check;
}

function storage() {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage : null;
}

// La clave del navegador lleva el usuario: otra cuenta nunca lee datos ajenos
function storageKey(key: string) {
  return `${PREFIX}${USER_ID}:${key}`;
}

function emit(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

function read(key: string): Entry | undefined {
  const inMemory = memory.get(key);
  if (inMemory) return inMemory;
  try {
    const raw = storage()?.getItem(storageKey(key));
    if (!raw) return undefined;
    const saved = JSON.parse(raw) as { data: unknown; updatedAt: number };
    if (Date.now() - saved.updatedAt > MAX_STORED_AGE_MS) return undefined;
    // Lo que viene del navegador se enseña, pero siempre se vuelve a pedir
    const entry: Entry = { data: saved.data, updatedAt: saved.updatedAt, stale: true };
    memory.set(key, entry);
    return entry;
  } catch {
    return undefined;
  }
}

function write(key: string, data: unknown, stale = false) {
  const entry: Entry = { data, updatedAt: Date.now(), stale };
  memory.set(key, entry);
  try {
    storage()?.setItem(storageKey(key), JSON.stringify({ data, updatedAt: entry.updatedAt }));
  } catch {
    // Navegador sin espacio o bloqueado: sigue valiendo la memoria
  }
  emit(key);
}

export function getCached<T>(key: string): T | undefined {
  return read(key)?.data as T | undefined;
}

// Para cambiar lo que se ve al instante antes de que responda el servidor (y deshacerlo si falla)
export function setCached<T>(key: string, updater: (current: T | undefined) => T) {
  const current = read(key);
  write(key, updater(current?.data as T | undefined), current?.stale ?? false);
}

// Pide la clave al servidor, salvo que ya haya una respuesta al día de menos de maxAgeMs.
// Si ya se está pidiendo (y se empezó después del último cambio), devuelve esa misma petición
export function fetchQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  { maxAgeMs = 0 }: { maxAgeMs?: number } = {},
): Promise<T> {
  const entry = read(key);
  if (entry && !entry.stale && Date.now() - entry.updatedAt < maxAgeMs) {
    return Promise.resolve(entry.data as T);
  }
  const current = running.get(key);
  if (current && current.startedAt >= lastMutationAt) return current.promise as Promise<T>;
  // Recién cerrada o caducada la sesión: lo que siga montado no vuelve a pedir nada
  if (!hasSession())
    return entry ? Promise.resolve(entry.data as T) : new Promise<T>(() => undefined);

  const startedAt = Date.now();
  const startedGeneration = generation;
  const promise = fetcher()
    .then((data) => {
      // Si se cerró sesión mientras tanto, no se guarda nada. Tampoco si mientras iba la petición
      // se escribió algo más nuevo (una nota recién añadida, la respuesta de un guardado): la
      // respuesta vieja lo taparía. Queda por actualizar y se volverá a pedir
      const newer = memory.get(key);
      if (startedGeneration !== generation) return data;
      if (newer && newer.updatedAt > startedAt) {
        newer.stale = true;
        return data;
      }
      write(key, data, startedAt < lastMutationAt);
      return data;
    })
    .finally(() => {
      if (running.get(key)?.promise === promise) running.delete(key);
    });
  running.set(key, { promise, startedAt });
  return promise;
}

// Precarga sin esperar ni avisar de errores: la pantalla lo volverá a intentar al abrirse
export function prefetch<T>(key: string, fetcher: () => Promise<T>, maxAgeMs = 30_000) {
  void fetchQuery(key, fetcher, { maxAgeMs }).catch(() => undefined);
}

// Tras un cambio: lo guardado se sigue viendo, pero se vuelve a pedir al usarlo
export function markAllStale() {
  lastMutationAt = Date.now();
  memory.forEach((entry) => {
    entry.stale = true;
  });
}

// Pantallas a la vista que vuelven a pedir sus datos con revalidateAll (una por useCachedQuery
// con el foco)
const revalidators = new Set<() => void>();

// M1: al volver a la app (desde otra app o desde otra pestaña del navegador) lo guardado puede
// ser viejo: todo pasa a «por actualizar» y lo que está a la vista se vuelve a pedir sin ruedita
export function revalidateAll() {
  markAllStale();
  revalidators.forEach((revalidate) => revalidate());
}

// Al cerrar sesión o cambiar de cuenta: no queda nada de la cuenta en el navegador
export function clearCache() {
  generation += 1;
  memory.clear();
  running.clear();
  try {
    const saved = storage();
    if (saved) {
      const keys: string[] = [];
      for (let index = 0; index < saved.length; index += 1) {
        const key = saved.key(index);
        if (key?.startsWith('jomis-cache:')) keys.push(key);
      }
      keys.forEach((key) => saved.removeItem(key));
    }
  } catch {
    // Almacenamiento bloqueado: la memoria ya está limpia
  }
  listeners.forEach((set) => set.forEach((listener) => listener()));
}

// Datos de una clave para una pantalla. `data` sale al instante si hay algo guardado; `loading` solo
// es true cuando no hay nada que enseñar todavía. Al abrir la pantalla se vuelve a pedir por
// detrás. `refresh` es para recargar arrastrando o tras un cambio; `setData`, para cambiar lo que
// se ve al momento. Con `key` null no pide nada (por ejemplo, sin casa todavía)
export function useCachedQuery<T>(key: string | null, fetcher: () => Promise<T>) {
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => undefined;
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => {
        set.delete(listener);
      };
    },
    [key],
  );
  const getSnapshot = useCallback(() => (key ? read(key) : undefined), [key]);
  const entry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const load = useCallback(
    async (showRefreshing: boolean) => {
      if (!key) return;
      if (showRefreshing) setRefreshing(true);
      try {
        await fetchQuery(key, () => fetcherRef.current());
        setError(null);
      } catch (e) {
        setError(e);
      } finally {
        if (showRefreshing) setRefreshing(false);
      }
    },
    [key],
  );

  // Cada vez que se abre la pantalla se piden los datos frescos, sin ruedita si ya hay algo.
  // Mientras tiene el foco, revalidateAll (M1) también los vuelve a pedir
  useFocusEffect(
    useCallback(() => {
      void load(false);
      const revalidate = () => void load(false);
      revalidators.add(revalidate);
      return () => {
        revalidators.delete(revalidate);
      };
    }, [load]),
  );

  const refresh = useCallback(() => load(true), [load]);
  const reload = useCallback(() => load(false), [load]);
  const setData = useCallback(
    (updater: (current: T | undefined) => T) => {
      if (key) setCached<T>(key, updater);
    },
    [key],
  );

  const data = entry?.data as T | undefined;
  return {
    data,
    loading: data === undefined && !error,
    error,
    refreshing,
    refresh,
    reload,
    setData,
  };
}
