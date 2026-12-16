import {
  isTabActive,
  NAV_EXTRA_PAGES,
  NAV_TABS,
  pageTitle,
  routeForUser,
  routeWithoutSession,
  showsBottomNav,
  type RouteUserState,
} from './navigation';

// UT1698 Reorganización de la app. Las rutas de la app las comprueba routes.test.ts; aquí, las
// reglas de redirección del layout y de la barra inferior.

const CON_HOGAR: RouteUserState = {
  hasHousehold: true,
  showWelcome: false,
  tutorialPending: false,
};
const SIN_HOGAR: RouteUserState = {
  hasHousehold: false,
  showWelcome: false,
  tutorialPending: false,
};
const BIENVENIDA: RouteUserState = {
  hasHousehold: false,
  showWelcome: true,
  tutorialPending: true,
};
// Con hogar y sin terminar el tutorial: le toca el recorrido por la barra encima de Inicio
const RECORRIDO: RouteUserState = { hasHousehold: true, showWelcome: false, tutorialPending: true };

const RUTAS_INTERNAS = [
  '/',
  '/availability',
  '/transactions',
  '/transactions/summary',
  '/profile',
  '/notifications',
  '/documents',
  '/ranking',
  '/chores',
  '/chores/plan',
  '/chores/swaps',
  '/task-preferences',
  '/escanearticket',
  '/change-password',
  '/household',
  '/tutorial',
];

// Sigue las redirecciones como lo hace el layout: cada router.replace vuelve a pasar por él
function destinoFinal(ruta: string, siguiente: (ruta: string) => string | null) {
  const visitadas = [ruta];
  let actual = ruta;
  for (let salto = 0; salto < 5; salto += 1) {
    const destino = siguiente(actual);
    if (destino === null) return { final: actual, saltos: salto, visitadas };
    actual = destino;
    visitadas.push(actual);
  }
  throw new Error(`Bucle de redirecciones: ${visitadas.join(' → ')}`);
}

describe('PA-1698.01 Navegación principal', () => {
  it('la barra tiene Inicio, Calendario, Dinero y Tú, en ese orden y sin repetir destino', () => {
    expect(NAV_TABS.map((tab) => tab.label)).toEqual(['Inicio', 'Calendario', 'Dinero', 'Tú']);
    expect(NAV_TABS.map((tab) => tab.href)).toEqual(['/', '/chores', '/transactions', '/profile']);
    expect(new Set(NAV_TABS.map((tab) => tab.href)).size).toBe(NAV_TABS.length);
  });

  it('con sesión y hogar se puede estar en cada pestaña y en sus accesos internos sin redirigir', () => {
    for (const ruta of [...NAV_TABS.map((tab) => tab.href), ...NAV_EXTRA_PAGES]) {
      expect(routeForUser(ruta, CON_HOGAR)).toBeNull();
    }
  });

  it('la barra se ve en las cuatro pestañas y en las páginas de tareas y avisos', () => {
    for (const ruta of [...NAV_TABS.map((tab) => tab.href), ...NAV_EXTRA_PAGES]) {
      expect(showsBottomNav(ruta)).toBe(true);
    }
    expect(showsBottomNav('/chores/otra-subpantalla')).toBe(true);
  });

  it('la barra no se ve en el login, el tutorial, el hogar ni las pantallas de detalle con su propio «atrás»', () => {
    for (const ruta of [
      '/auth',
      '/forgot-password',
      '/tutorial',
      '/household',
      '/change-password',
      '/documents',
      '/ranking',
      '/escanearticket',
      '/transactions/summary',
      '/transactions/movements',
    ]) {
      expect(showsBottomNav(ruta)).toBe(false);
    }
  });

  it('cada pestaña se ilumina en su página y solo en ella', () => {
    for (const tab of NAV_TABS) {
      const activas = NAV_TABS.filter((otra) => isTabActive(otra.href, tab.href));
      expect(activas.map((otra) => otra.href)).toEqual([tab.href]);
    }
  });

  it('las tareas y sus preferencias iluminan Calendario, desde donde se abren', () => {
    for (const ruta of ['/chores', '/chores/tasks', '/chores/plan', '/task-preferences']) {
      expect(NAV_TABS.filter((tab) => isTabActive(tab.href, ruta)).map((tab) => tab.label)).toEqual(
        ['Calendario'],
      );
    }
    expect(NAV_TABS.filter((tab) => isTabActive(tab.href, '/availability'))).toEqual([]);
  });

  it('en Avisos la barra se ve pero no ilumina ninguna pestaña', () => {
    expect(NAV_TABS.some((tab) => isTabActive(tab.href, '/notifications'))).toBe(false);
  });
});

describe('PA-1698.02 Rutas protegidas sin sesión o sin contexto', () => {
  it('sin sesión, cualquier ruta interna lleva a la bienvenida', () => {
    for (const ruta of RUTAS_INTERNAS) {
      expect(routeWithoutSession(ruta)).toBe('/welcome');
    }
  });

  it('sin sesión, bienvenida, login y recuperar la contraseña no redirigen', () => {
    expect(routeWithoutSession('/welcome')).toBeNull();
    expect(routeWithoutSession('/auth')).toBeNull();
    expect(routeWithoutSession('/forgot-password')).toBeNull();
  });

  // M11: la política de privacidad se lee antes de registrarse y desde Perfil
  it('la política de privacidad se abre con sesión o sin ella, con casa o sin ella', () => {
    expect(routeWithoutSession('/privacy')).toBeNull();
    for (const estado of [CON_HOGAR, SIN_HOGAR, RECORRIDO]) {
      expect(routeForUser('/privacy', estado)).toBeNull();
    }
    expect(pageTitle('/privacy')).toBe('Política de privacidad | JOMIS');
  });

  it('con sesión, el login y recuperar la contraseña llevan a Inicio', () => {
    for (const estado of [CON_HOGAR, SIN_HOGAR, RECORRIDO]) {
      expect(routeForUser('/auth', estado)).toBe('/');
      expect(routeForUser('/forgot-password', estado)).toBe('/');
    }
  });

  it('sin hogar, las pantallas que necesitan uno llevan a Inicio (que abre la de crear o unirse)', () => {
    for (const ruta of [
      '/availability',
      '/transactions',
      '/chores',
      '/chores/plan',
      '/notifications',
      '/documents',
      '/ranking',
      '/escanearticket',
    ]) {
      expect(routeForUser(ruta, SIN_HOGAR)).toBe('/');
    }
  });

  it('sin hogar se puede estar en Inicio, el hogar, Mi cuenta y cambiar la contraseña, para poder cerrar sesión', () => {
    for (const ruta of ['/', '/household', '/profile', '/change-password']) {
      expect(routeForUser(ruta, SIN_HOGAR)).toBeNull();
    }
  });

  it('con hogar, crear o unirse a otro hogar lleva a Inicio', () => {
    expect(routeForUser('/household', CON_HOGAR)).toBe('/');
  });

  it('la primera vez, cualquier enlace lleva antes al tutorial de bienvenida', () => {
    for (const ruta of ['/', '/transactions', '/chores/plan', '/profile']) {
      expect(routeForUser(ruta, BIENVENIDA)).toBe('/tutorial');
    }
    // Crear o unirse al hogar forma parte del tutorial
    expect(routeForUser('/household', BIENVENIDA)).toBeNull();
  });

  it('con el tutorial terminado no se puede volver a él', () => {
    expect(routeForUser('/tutorial', CON_HOGAR)).toBe('/');
    expect(routeForUser('/tutorial', SIN_HOGAR)).toBe('/');
  });

  it('ninguna ruta acaba en un bucle de redirecciones, en ningún estado', () => {
    const estados: [string, (ruta: string) => string | null][] = [
      ['sin sesión', routeWithoutSession],
      ['con hogar', (ruta) => routeForUser(ruta, CON_HOGAR)],
      ['sin hogar', (ruta) => routeForUser(ruta, SIN_HOGAR)],
      ['bienvenida', (ruta) => routeForUser(ruta, BIENVENIDA)],
      ['recorrido', (ruta) => routeForUser(ruta, RECORRIDO)],
    ];
    for (const [, siguiente] of estados) {
      for (const ruta of [...RUTAS_INTERNAS, '/auth', '/forgot-password']) {
        const { saltos } = destinoFinal(ruta, siguiente);
        expect(saltos).toBeLessThanOrEqual(2);
      }
    }
  });

  it('cada estado acaba en la pantalla que le corresponde', () => {
    expect(destinoFinal('/chores/plan', routeWithoutSession).final).toBe('/welcome');
    expect(destinoFinal('/chores/plan', (r) => routeForUser(r, SIN_HOGAR)).final).toBe('/');
    expect(destinoFinal('/chores/plan', (r) => routeForUser(r, BIENVENIDA)).final).toBe(
      '/tutorial',
    );
    expect(destinoFinal('/chores/plan', (r) => routeForUser(r, CON_HOGAR)).final).toBe(
      '/chores/plan',
    );
  });
});
