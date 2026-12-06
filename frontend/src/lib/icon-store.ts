import type { MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

export type StoredIconName = keyof typeof MaterialCommunityIcons.glyphMap;

function webStorage() {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? window.localStorage : null;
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
