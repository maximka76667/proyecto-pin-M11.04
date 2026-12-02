import { render, screen } from '@testing-library/react';
import { configureAxe, toHaveNoViolations } from 'jest-axe';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ChoresScreen from '@/app/chores';
import { USER_ID } from '@/constants/dev-session';
import { api } from '@/lib/api';
import { dateKey } from '@/lib/week';

// RNF-02 · Método 1 (axe-core mediante jest-axe) sobre la versión web de Tareas.
//
// Prueba de concepto con la pantalla más complicada: si Tareas se pinta en la web dentro de Jest
// y axe la puede revisar, las demás pantallas rediseñadas también. Criterio de RNF-02: cero
// violaciones de impacto crítico o grave.
//
// Lo que este método NO comprueba: el contraste de colores. jest-axe lo desactiva porque «Color
// contrast checks do not work in JSDOM». El contraste lo cubren la prueba de la paleta
// (constants/theme.contrast.test.ts) y la de colores sueltos (constants/colors.guard.test.ts).
//
// Simulado: el servidor (api) y la navegación (expo-router). La pantalla, sus componentes y
// react-native-web son los de verdad.

jest.mock('@/lib/api', () => ({
  api: jest.fn(),
  errorMessage: (error: unknown) => String(error),
}));

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
  return {
    router,
    useRouter: () => router,
    usePathname: () => '/chores',
    useLocalSearchParams: () => ({}),
    // En la app se lanza al entrar en la pantalla; aquí, al montarla
    useFocusEffect: (efecto: () => void) => useEffect(efecto, [efecto]),
  };
});

expect.extend(toHaveNoViolations);

const axe = configureAxe({
  impactLevels: ['critical', 'serious'],
  rules: {
    // Se revisa una pantalla suelta, sin la barra ni el resto del marco de la app
    region: { enabled: false },
  },
});

const OTRA = 'b2b2b2b2-2222-4222-8222-222222222222';
const hoy = dateKey(new Date());

const asignacion = (id: string, user_id: string, status: string, extra: object = {}) => ({
  id,
  user_id,
  status,
  due_date: hoy,
  due_time: null,
  verifier_id: null,
  user: { full_name: user_id === USER_ID ? 'Tú' : 'Beto' },
  ...extra,
});

// Hoy hay de todo: una tarea mía por hacer, una de Beto que me toca verificar, una de Beto por
// hacer y una mía ya hecha. Así salen las filas deslizables, el botón de verificar y las hechas
const TAREAS = [
  { id: 't1', title: 'Fregar los platos', points: 10, assignments: [asignacion('a1', USER_ID, 'pending')] },
  {
    id: 't2',
    title: 'Sacar la basura',
    points: 5,
    assignments: [asignacion('a2', OTRA, 'waiting_verification', { verifier_id: USER_ID })],
  },
  { id: 't3', title: 'Limpiar el baño', points: 20, assignments: [asignacion('a3', OTRA, 'pending')] },
  { id: 't4', title: 'Barrer la cocina', points: 10, assignments: [asignacion('a4', USER_ID, 'completed')] },
];

const METRICAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function pintarTareas() {
  return render(
    <SafeAreaProvider initialMetrics={METRICAS}>
      <PaperProvider theme={MD3DarkTheme}>
        <ChoresScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

describe('RNF-02 · Método 1 · Tareas en la versión web', () => {
  beforeEach(() => {
    jest.mocked(api).mockImplementation(async (_metodo: string, ruta: string) => {
      if (ruta.startsWith('/tasks/verifications')) return [];
      if (ruta.startsWith('/tasks')) return TAREAS;
      throw new Error(`Ruta no prevista en la prueba: ${ruta}`);
    });
  });

  it('la pantalla se pinta en el DOM con react-native-web y enseña las tareas de hoy', async () => {
    const { container } = pintarTareas();

    expect(await screen.findByText('Fregar los platos')).toBeTruthy();
    expect(screen.getByText('Sacar la basura')).toBeTruthy();
    // Elementos HTML de verdad: es lo que axe necesita para revisar la pantalla
    expect(container.querySelectorAll('div').length).toBeGreaterThan(0);
  });

  it('no tiene violaciones de accesibilidad críticas ni graves (axe)', async () => {
    const { container } = pintarTareas();
    await screen.findByText('Fregar los platos');

    const resultado = await axe(container);

    // Todo lo que axe ha encontrado, para el informe, también lo que no bloquea
    console.info(
      `[RNF-02 · axe · Tareas] violaciones: ${resultado.violations.length}\n` +
        resultado.violations
          .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} elemento(s) · ${v.help}`)
          .join('\n'),
    );
    expect(resultado).toHaveNoViolations();
  });
});
