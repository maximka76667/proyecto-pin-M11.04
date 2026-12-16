// Tipos de Node (fs, path, __dirname): vienen con Jest, el test corre en Node
/// <reference types="node" />
import fs from 'fs';
import path from 'path';

// PA-1698.01, observación: «no quedan rutas huérfanas, enlaces rotos ni accesos a flujos
// obsoletos». Lee el código de src/ y monta el grafo de navegación real: qué pantallas hay en
// src/app y a cuáles lleva cada una (con los componentes y módulos que importa).

const SRC = path.resolve(__dirname, '..');
const APP = path.join(SRC, 'app');

function listFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const sourceFiles = listFiles(SRC);
const read = (file: string) => fs.readFileSync(file, 'utf8');

// src/app/chores/plan.tsx → /chores/plan; index → la carpeta; .web.tsx es la misma ruta
function routeOf(file: string): string | null {
  const relative = path.relative(APP, file).replace(/\\/g, '/');
  if (relative.startsWith('..')) return null;
  const withoutExt = relative.replace(/(\.web)?\.tsx?$/, '');
  if (withoutExt.split('/').some((part) => part.startsWith('_') || part.startsWith('+'))) {
    return null;
  }
  const parts = withoutExt.split('/').filter((part) => !/^\(.*\)$/.test(part));
  if (parts[parts.length - 1] === 'index') parts.pop();
  return `/${parts.join('/')}`;
}

const routeFiles = new Map<string, string>();
for (const file of sourceFiles) {
  const route = routeOf(file);
  if (route) routeFiles.set(route, file);
}
const routes = new Set(routeFiles.keys());

// Destinos literales: router.push/replace/dismissTo/navigate('/x'), { pathname: '/x' },
// href="/x" o href: '/x' (barra, recorrido del tutorial, <Redirect>), y lo que devuelve
// destination() de lib/notifications.ts al tocar un aviso o una push
const LINK_PATTERNS = [
  /router\.(?:push|replace|dismissTo|navigate)\(\s*['"](\/[^'"?]*)/g,
  /pathname:\s*['"](\/[^'"?]*)/g,
  /href(?:=\{?|:\s*)['"](\/[^'"?]*)/g,
];

function linksIn(file: string): string[] {
  const code = read(file);
  const links = LINK_PATTERNS.flatMap((pattern) =>
    [...code.matchAll(pattern)].map((match) => match[1]),
  );
  if (file.endsWith(path.join('lib', 'notifications.ts'))) {
    links.push(...[...code.matchAll(/return\s+['"](\/[^'"?]*)/g)].map((match) => match[1]));
  }
  return links.map((link) => (link.length > 1 ? link.replace(/\/$/, '') : link));
}

// Importaciones de @/… y relativas, resueltas a archivo (también la variante .web)
function importsOf(file: string): string[] {
  const code = read(file);
  const specifiers = [...code.matchAll(/(?:from|import\()\s*['"]((?:@\/|\.{1,2}\/)[^'"]+)['"]/g)];
  return specifiers.flatMap(([, spec]) => {
    const base = spec.startsWith('@/')
      ? path.join(SRC, spec.slice(2))
      : path.resolve(path.dirname(file), spec);
    return ['.tsx', '.ts', '.web.tsx', '.web.ts', '/index.tsx', '/index.ts']
      .map((ext) => base + ext)
      .filter((candidate) => fs.existsSync(candidate));
  });
}

// Enlaces de un archivo y de todo lo que importa
function reachableLinks(entry: string): Set<string> {
  const seen = new Set<string>();
  const links = new Set<string>();
  const pending = [entry];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    linksIn(file).forEach((link) => links.add(link));
    pending.push(...importsOf(file));
  }
  return links;
}

// Pantallas que solo redirigen a otra (atajos antiguos que siguen funcionando)
function isRedirectAlias(file: string) {
  return /<Redirect\b/.test(read(file)) && !/<(View|ScrollView|SafeAreaView)\b/.test(read(file));
}

// Recorrido desde lo que se abre al arrancar: el layout (barra, recorrido del tutorial, toques de
// push), Inicio, el login y el enlace público de balance compartido (?inviteCode=...)
function reachableRoutes() {
  // /welcome es la entrada pública para quien no tiene sesión; el layout la elige desde
  // routeWithoutSession(), así que no hay un router.replace('/welcome') literal que descubrir.
  const reached = new Set<string>(['/', '/auth', '/welcome', '/shared-balance']);
  const pending = [
    path.join(APP, '_layout.tsx'),
    routeFiles.get('/')!,
    routeFiles.get('/auth')!,
    ...(routeFiles.has('/shared-balance') ? [routeFiles.get('/shared-balance')!] : []),
  ];
  const visited = new Set<string>();
  while (pending.length) {
    const file = pending.pop()!;
    if (visited.has(file)) continue;
    visited.add(file);
    for (const link of reachableLinks(file)) {
      if (!routes.has(link)) continue;
      reached.add(link);
      pending.push(routeFiles.get(link)!);
    }
  }
  return reached;
}

describe('PA-1698.01 Rutas: enlaces rotos y rutas huérfanas', () => {
  it('encuentra las pantallas principales en src/app', () => {
    for (const route of [
      '/',
      '/auth',
      '/welcome',
      '/availability',
      '/transactions',
      '/profile',
      '/chores',
    ]) {
      expect(routes).toContain(route);
    }
  });

  it('no hay enlaces rotos: todo destino del código es una pantalla que existe', () => {
    // Que el test no pase por no haber encontrado ningún enlace
    expect(sourceFiles.flatMap(linksIn).length).toBeGreaterThan(40);
    const broken = sourceFiles.flatMap((file) =>
      linksIn(file)
        .filter((link) => !routes.has(link))
        .map((link) => `${path.relative(SRC, file).replace(/\\/g, '/')} → ${link}`),
    );
    expect(broken).toEqual([]);
  });

  it('los atajos que solo redirigen llevan a una pantalla que existe', () => {
    const aliases = [...routeFiles].filter(([, file]) => isRedirectAlias(file));
    for (const [, file] of aliases) {
      for (const link of linksIn(file)) expect(routes).toContain(link);
    }
  });

  it('no hay rutas huérfanas: se llega a cada pantalla desde la app', () => {
    const reached = reachableRoutes();
    const orphans = [...routeFiles]
      .filter(([route, file]) => !reached.has(route) && !isRedirectAlias(file))
      .map(([route]) => route)
      .sort();
    expect(orphans).toEqual([]);
  });

  it('no quedan componentes de la plantilla de Expo sin usar', () => {
    const components = sourceFiles.filter((file) =>
      file.startsWith(path.join(SRC, 'components') + path.sep),
    );
    const imported = new Set(sourceFiles.flatMap(importsOf));
    const unused = components
      .filter((file) => !imported.has(file))
      // La variante .web la elige Metro en lugar de la normal, no se importa por su nombre
      .filter((file) => !(file.includes('.web.') && imported.has(file.replace('.web.', '.'))))
      .map((file) => path.relative(SRC, file).replace(/\\/g, '/'))
      .sort();
    expect(unused).toEqual([]);
  });
});
