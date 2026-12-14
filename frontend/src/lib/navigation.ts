import type { Href } from 'expo-router';
import type { NavigationIconName } from '@/components/navigation-icon';
import { getAppLanguage, translateText, type AppLanguage } from '@/lib/i18n';

// Reglas de navegación de la app (UT1698): a dónde se redirige según la sesión, el hogar y el
// tutorial, y en qué páginas se ve la barra inferior. Funciones puras, sin React, para poder
// probarlas sin montar el router. Las usan _layout.tsx y components/bottom-nav.tsx.

// Sin sesión solo se puede estar en el login o recuperando la contraseña
export const SIGNED_OUT_PATHS = ['/auth', '/forgot-password'];

// Páginas que se abren con un enlace y valen para cualquiera, con sesión o sin ella, con casa o
// sin ella: el balance compartido no pide instalar ni entrar en la app (H19), y la política de
// privacidad se lee antes de registrarse (M11)
export const PUBLIC_PATHS = ['/shared-balance', '/privacy'];

// Con sesión pero sin hogar. Mi cuenta y cambiar la contraseña y el correo también, para poder
// cerrar sesión y cuidar la cuenta
export const NO_HOUSEHOLD_PATHS = [
  '/auth',
  '/',
  '/household',
  '/profile',
  '/change-password',
  '/change-email',
  '/tutorial',
];

// Pantallas del tutorial de bienvenida (UT1148): crear o unirse al hogar forma parte de él
export const TUTORIAL_PATHS = ['/tutorial', '/household'];

// Sin sesión: a dónde llevar al usuario, o null si puede quedarse
export function routeWithoutSession(pathname: string): string | null {
  return SIGNED_OUT_PATHS.includes(pathname) || PUBLIC_PATHS.includes(pathname) ? null : '/auth';
}

// Título de la pestaña del navegador en cada pantalla (H34): antes todas tenían el <title> vacío
const PAGE_TITLES: Record<string, string> = {
  '/': 'Inicio',
  '/auth': 'Entrar',
  '/forgot-password': 'Recuperar la contraseña',
  '/tutorial': 'Bienvenida',
  '/household': 'Tu casa',
  '/notifications': 'Avisos',
  '/chores': 'Tareas',
  '/chores/tasks': 'Tareas de la casa',
  '/chores/plan': 'Repartir la semana',
  '/chores/swaps': 'Intercambios',
  '/task-preferences': 'Preferencias de tareas',
  '/ranking': 'Ranking',
  '/availability': 'Disponibilidad',
  '/availability/house': 'Disponibilidad de la casa',
  '/transactions': 'Dinero',
  '/transactions/movements': 'Movimientos',
  '/transactions/new': 'Nuevo gasto',
  '/transactions/edit': 'Editar gasto',
  '/transactions/settle-up': 'Saldar deudas',
  '/escanearticket': 'Escanear ticket',
  '/shared-balance': 'Balance compartido',
  '/profile': 'Perfil',
  '/members': 'Miembros',
  '/documents': 'Documentos',
  '/change-password': 'Cambiar contraseña',
  '/change-email': 'Cambiar correo',
  '/privacy': 'Política de privacidad',
};

export function pageTitle(pathname: string, language: AppLanguage = getAppLanguage()): string {
  const title = PAGE_TITLES[pathname];
  return title ? `${translateText(title, language)} | JOMIS` : 'JOMIS';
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
  if (PUBLIC_PATHS.includes(pathname)) return null;
  // Primera vez que entra (UT1148): antes de nada, las pantallas de bienvenida
  if (user.showWelcome && !TUTORIAL_PATHS.includes(pathname)) return '/tutorial';
  // Ya lo ha terminado u omitido: no se puede volver a él
  if (pathname === '/tutorial' && !user.tutorialPending) return '/';
  if (user.hasHousehold && pathname === '/household') return '/';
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
  { label: 'Calendario', icon: 'calendario', href: '/chores' },
  { label: 'Dinero', icon: 'gastos', href: '/transactions' },
  { label: 'Tú', icon: 'usuario', href: '/profile' },
];

// Páginas que no son pestaña pero también enseñan la barra. La pinta la misma instancia de
// _layout.tsx, así que no se desmonta ni se vuelve a cargar al entrar
export const NAV_EXTRA_PAGES: string[] = [
  '/notifications',
  '/chores/plan',
  '/chores/swaps',
  '/task-preferences',
];

export function showsBottomNav(pathname: string): boolean {
  return (
    NAV_TABS.some(({ href }) => href === pathname) ||
    NAV_EXTRA_PAGES.includes(pathname) ||
    pathname.startsWith('/chores/')
  );
}

// Las preferencias de tareas también pertenecen a la pestaña Calendario
export function isTabActive(href: string, pathname: string): boolean {
  return (
    href === pathname ||
    (href === '/chores' && (pathname.startsWith('/chores') || pathname === '/task-preferences'))
  );
}
