import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { api, type CurrentUser } from '@/lib/api';

// Tutorial de bienvenida (UT1148). Tres fases:
// 1. Pantallas de bienvenida (/tutorial).
// 2. Crear o unirse a un hogar, solo si el usuario no tiene ninguno (/household, la de siempre).
// 3. Recorrido por la barra inferior, encima de Inicio (TabTour).
// Que el usuario lo ha terminado u omitido se guarda en el backend (tutorial_completed_at), para
// que no vuelva a salir en otro dispositivo. Aquí solo vive lo que dura la sesión.

export type TabRect = { x: number; y: number; width: number; height: number };

// Un paso del recorrido por cada pestaña de la barra, en el mismo orden. Las tareas no tienen
// pestaña propia: se abren desde Calendario, así que se explican ahí
export const TOUR_STEPS: { href: string; title: string; text: string }[] = [
  {
    href: '/',
    title: 'Inicio',
    text: 'Tu casa de un vistazo: aquí empiezas cada vez que abres la app.',
  },
  {
    href: '/availability',
    title: 'Calendario y tareas',
    text: 'Marca cuándo estás disponible y reparte las tareas de casa: quién hace qué y cuándo.',
  },
  {
    href: '/transactions',
    title: 'Dinero',
    text: 'Apunta los gastos compartidos, escanea tickets y salda las deudas con tus compañeros.',
  },
  {
    href: '/profile',
    title: 'Tú',
    text: 'Tu perfil, tus avisos, los documentos y la gestión de la casa.',
  },
];

type TutorialState = {
  // Usuario al que pertenece este estado: si entra otra cuenta en el mismo móvil, se reinicia
  userId: string | null;
  // Ya ha pasado por las pantallas de bienvenida en esta sesión
  slidesSeen: boolean;
  // Lo ha terminado u omitido en esta sesión, aunque /auth/me todavía no lo sepa
  completedLocally: boolean;
  // Paso del recorrido por la barra, o null si no se está enseñando
  tourStep: number | null;
  // Posición en pantalla de cada pestaña de la barra, la mide BottomNav
  tabRects: (TabRect | null)[];
};

const initialState: TutorialState = {
  userId: null,
  slidesSeen: false,
  completedLocally: false,
  tourStep: null,
  tabRects: [],
};

let state: TutorialState = initialState;
const listeners = new Set<() => void>();

function setState(patch: Partial<TutorialState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTutorial() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

// Las pantallas de bienvenida ya vistas se guardan por usuario: solo en memoria, al recargar
// antes de crear o unirse a la casa el tutorial volvía a empezar (H2)
const slidesKey = (userId: string) => `jomis_tutorial_slides_${userId}`;

function readSlidesSeen(userId: string) {
  try {
    const saved =
      Platform.OS === 'web'
        ? typeof window !== 'undefined'
          ? window.localStorage.getItem(slidesKey(userId))
          : null
        : SecureStore.getItem(slidesKey(userId));
    return saved === 'true';
  } catch {
    return false;
  }
}

function saveSlidesSeen(userId: string) {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.localStorage.setItem(slidesKey(userId), 'true');
    } else {
      SecureStore.setItem(slidesKey(userId), 'true');
    }
  } catch {
    // Sin almacenamiento: se recuerda solo hasta cerrar la app
  }
}

function syncUser(user: CurrentUser) {
  if (state.userId !== user.id) {
    // Las posiciones de las pestañas no dependen de la cuenta: se conservan
    setState({
      ...initialState,
      userId: user.id,
      slidesSeen: readSlidesSeen(user.id),
      tabRects: state.tabRects,
    });
  }
}

// El usuario todavía no lo ha terminado ni omitido
export function isTutorialPending(user: CurrentUser) {
  syncUser(user);
  return !user.tutorial_completed_at && !state.completedLocally;
}

// Hay que llevarle a las pantallas de bienvenida
export function shouldShowWelcome(user: CurrentUser) {
  return isTutorialPending(user) && !state.slidesSeen;
}

export function markSlidesSeen() {
  if (state.userId) saveSlidesSeen(state.userId);
  setState({ slidesSeen: true });
}

export function startTour() {
  if (state.tourStep === null && !state.completedLocally) setState({ tourStep: 0 });
}

export function nextTourStep() {
  if (state.tourStep === null) return;
  if (state.tourStep >= TOUR_STEPS.length - 1) {
    finishTutorial();
    return;
  }
  setState({ tourStep: state.tourStep + 1 });
}

export function setTabRect(index: number, rect: TabRect) {
  const current = state.tabRects[index];
  if (
    current &&
    current.x === rect.x &&
    current.y === rect.y &&
    current.width === rect.width &&
    current.height === rect.height
  ) {
    return;
  }
  const tabRects = [...state.tabRects];
  tabRects[index] = rect;
  setState({ tabRects });
}

// Terminar u omitir. Se cierra al momento y se guarda en el backend sin esperar la respuesta;
// si esa petición falla, el tutorial volvería a salir la próxima vez que inicie sesión
export function finishTutorial() {
  setState({ completedLocally: true, slidesSeen: true, tourStep: null });
  void api('POST', '/users/me/tutorial').catch(() => undefined);
}

// Al cerrar sesión: que el recorrido no se quede pintado encima del login
export function resetTutorial() {
  setState({ ...initialState, tabRects: state.tabRects });
}
