import type { MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export type StoredIconName = keyof typeof MaterialCommunityIcons.glyphMap;

function webStorage() {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage : null;
}

// Cómo vaciar cada almacén creado, para clearIconStores
const clearers = new Set<() => void>();

// Al cerrar sesión o cambiar de cuenta: los iconos van por id de gasto o de tarea de la cuenta que
// sale, y antes se quedaban en el navegador para quien entrara después en él
export function clearIconStores() {
  clearers.forEach((clear) => clear());
}

// Almacén compartido para iconos personalizados por elemento (localStorage en web, SecureStore en móvil)
export function createIconStore(
  storageKey: string,
  defaultIcon: (category: string) => StoredIconName,
) {
  function readSync(): Record<string, StoredIconName> {
    try {
      const raw = webStorage()?.getItem(storageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, StoredIconName>) : {};
    } catch {
      return {};
    }
  }

  let cache: Record<string, StoredIconName> = readSync();
  let nativeHydrated = Platform.OS === 'web';
  const listeners = new Set<() => void>();

  const emit = () => {
    listeners.forEach((listener) => listener());
  };

  const persist = (next: Record<string, StoredIconName>) => {
    cache = next;
    try {
      const serialized = JSON.stringify(next);
      if (Platform.OS === 'web') {
        webStorage()?.setItem(storageKey, serialized);
      } else {
        void SecureStore.setItemAsync(storageKey, serialized).catch(() => undefined);
      }
    } catch {
      // Sin almacenamiento disponible, se conserva en memoria durante la sesión
    }
    emit();
  };

  async function hydrateNative() {
    if (nativeHydrated) return;
    nativeHydrated = true;
    try {
      const raw = await SecureStore.getItemAsync(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        cache = { ...(parsed as Record<string, StoredIconName>), ...cache };
        emit();
      }
    } catch {
      // Nada que hidratar
    }
  }

  clearers.add(() => {
    cache = {};
    // Lo que quedara en SecureStore ya no se hidrata: se borra
    nativeHydrated = true;
    try {
      if (Platform.OS === 'web') {
        webStorage()?.removeItem(storageKey);
      } else {
        void SecureStore.deleteItemAsync(storageKey).catch(() => undefined);
      }
    } catch {
      // Almacenamiento bloqueado: la memoria ya está vacía
    }
    emit();
  });

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getSnapshot = () => cache;

  return {
    defaultIcon,
    save(id: string, icon: StoredIconName) {
      if (!id) return;
      persist({ ...cache, [id]: icon });
    },
    remove(id: string) {
      if (!(id in cache)) return;
      const next = { ...cache };
      delete next[id];
      persist(next);
    },
    get(id: string | undefined, category: string): StoredIconName {
      if (id && cache[id]) return cache[id];
      return defaultIcon(category);
    },
    has(id: string | undefined): boolean {
      return Boolean(id && cache[id]);
    },
    useIcons() {
      useEffect(() => {
        void hydrateNative();
      }, []);
      return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    },
  };
}
