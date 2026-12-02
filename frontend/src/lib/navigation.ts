import type { Href } from 'expo-router';
import type { NavigationIconName } from '@/components/navigation-icon';

// Reglas de navegación de la app (UT1698): a dónde se redirige según la sesión, el hogar y el
// tutorial, y en qué páginas se ve la barra inferior. Funciones puras, sin React, para poder
// probarlas sin montar el router. Las usan _layout.tsx y components/bottom-nav.tsx.

// Sin sesión solo se puede estar en el login o recuperando la contraseña
export const SIGNED_OUT_PATHS = ['/auth', '/forgot-password'];

// Con sesión pero sin hogar. Mi cuenta y cambiar la contraseña también, para poder cerrar sesión
export const NO_HOUSEHOLD_PATHS = [
  '/auth',
  '/',
  '/household',
  '/household-created',
  '/profile',
  '/change-password',
  '/tutorial',
];

// Pantallas del tutorial de bienvenida (UT1148): crear o unirse al hogar forma parte de él, y
// quien creó la casa al registrarse ve antes su código de invitación
export const TUTORIAL_PATHS = ['/tutorial', '/household', '/household-created'];

// Sin sesión: a dónde llevar al usuario, o null si puede quedarse
export function routeWithoutSession(pathname: string): string | null {
  return SIGNED_OUT_PATHS.includes(pathname) ? null : '/auth';
}

export type RouteUserState = {
  hasHousehold: boolean;
  // shouldShowWelcome(user) de lib/tutorial.ts
  showWelcome: boolean;
  // isTutorialPending(user) de lib/tutorial.ts
  tutorialPending: boolean;
};

// Con sesión válida: a dónde llevar al usuario, o null si puede quedarse
export function routeForUser(pathname: string, user: RouteUserState): string | null {
  // Las rutas de autenticación solo están disponibles sin sesión. Si se abren
  // mediante un enlace o navegación directa con sesión activa, volver a Inicio.
  if (pathname === '/auth' || pathname === '/forgot-password') return '/';
  // Primera vez que entra (UT1148): antes de nada, las pantallas de bienvenida
  if (user.showWelcome && !TUTORIAL_PATHS.includes(pathname)) return '/tutorial';
  // Ya lo ha terminado u omitido: no se puede volver a él
  if (pathname === '/tutorial' && !user.tutorialPending) return '/';
  if (user.hasHousehold && (pathname === '/household' || pathname === '/household-created')) {
    return '/';
  }
  if (!user.hasHousehold && !NO_HOUSEHOLD_PATHS.includes(pathname)) return '/';
  return null;
}

export type NavTab = {
  label: string;
  // Los iconos del diseño (components/navigation-icon.tsx). Un nombre que no existe allí
  // rompía la barra en tiempo de ejecución; con este tipo, TypeScript lo rechaza
  icon: NavigationIconName;
  href: Extract<Href, string>;
};

// Página a la que lleva cada botón: para cambiar un destino basta con cambiar su href.
// La barra solo aparece en estas páginas, así que se mueve sola con el destino.
export const NAV_TABS: NavTab[] = [
  { label: 'Inicio', icon: 'inicio', href: '/' },
  { label: 'Calendario', icon: 'calendario', href: '/availability' },
  { label: 'Dinero', icon: 'gastos', href: '/transactions' },
  { label: 'Tú', icon: 'usuario', href: '/profile' },
];

// Páginas que no son pestaña pero también enseñan la barra. La pinta la misma instancia de
// _layout.tsx, así que no se desmonta ni se vuelve a cargar al entrar
export const NAV_EXTRA_PAGES: string[] = [
  '/notifications',
  '/chores',
  '/chores/create',
  '/chores/edit',
  '/chores/details',
  '/chores/plan',
  '/chores/swaps',
  '/chores/swap',
  '/chores/verify',
  '/task-preferences',
];

export function showsBottomNav(pathname: string): boolean {
  return (
    NAV_TABS.some(({ href }) => href === pathname) ||
    NAV_EXTRA_PAGES.includes(pathname) ||
    pathname.startsWith('/chores/')
  );
}

// Las tareas no tienen pestaña propia: se abren desde Calendario, que queda iluminada
export function isTabActive(href: string, pathname: string): boolean {
  return (
    href === pathname ||
    (href === '/availability' &&
      (pathname.startsWith('/chores') || pathname === '/task-preferences'))
  );
}
