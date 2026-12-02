import type { ComponentType } from 'react';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isHiddenFromAccessibility, render, screen } from '@testing-library/react-native';
// Las reglas de React Native Testing Library para el rol y el nombre que lee el lector de
// pantalla (VoiceOver / TalkBack): las mismas que usan sus consultas *ByRole
import {
  computeAccessibleName,
  getRole,
} from '@testing-library/react-native/dist/helpers/accessibility';
import { isHostSwitch, isHostTextInput } from '@testing-library/react-native/dist/helpers/host-component-names';
import type { TestInstance } from 'test-renderer';

import ChoresScreen from '@/app/chores';
import { USER_ID } from '@/constants/dev-session';
import { api } from '@/lib/api';
import { dateKey } from '@/lib/week';

// RNF-02 · Método 3: en la versión nativa (iOS, la de jest-expo), cada elemento con el que se
// puede interactuar (botones, enlaces, campos de texto, interruptores) tiene un rol y un nombre
// que el lector de pantalla puede anunciar. No mira colores (eso es el Método 2).
//
// Qué cuenta como interactivo: lo que React Native hace pulsable (Pressable, Touchable…: llevan
// onClick), los campos de texto y los interruptores. Lo que está oculto al lector de pantalla
// (detrás de un diálogo abierto, por ejemplo) no se revisa: no se puede alcanzar.
//
// Qué se pide:
// - Rol: `accessibilityRole` o `role` en los pulsables. Los campos de texto y los interruptores ya
//   lo tienen por ser lo que son.
// - Nombre: una etiqueta (`accessibilityLabel`, `aria-label`…), el texto que lleva dentro, o el
//   texto de ejemplo de un campo.
// - Que sea alcanzable: un pulsable con `accessible={false}` no lo encuentra el lector de pantalla.
//
// Simulado: el servidor (api) y la navegación (expo-router). Las pantallas son las de verdad.

jest.mock('@/lib/api', () => ({
  api: jest.fn(),
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Error al conectar'),
}));

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false };
  return {
    router,
    useRouter: () => router,
    usePathname: () => '/chores',
    useLocalSearchParams: () => ({}),
    useFocusEffect: (efecto: () => void) => useEffect(efecto, [efecto]),
  };
});

// ─── Datos ──────────────────────────────────────────────────────────────────────────────

const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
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

// Una tarea mía por hacer y una de Beto que me toca verificar: así salen las dos clases de tarjeta
const TAREAS = [
  { id: 't1', title: 'Fregar los platos', points: 10, assignments: [asignacion('a1', USER_ID, 'pending')] },
  {
    id: 't2',
    title: 'Sacar la basura',
    points: 5,
    assignments: [asignacion('a2', BETO, 'waiting_verification', { verifier_id: USER_ID })],
  },
];

// ─── Pantallas ──────────────────────────────────────────────────────────────────────────

type Pantalla = {
  nombre: string;
  Componente: ComponentType;
  // Lo que contesta el servidor: por cada comienzo de ruta, los datos. Una ruta que no esté aquí
  // hace fallar la petición, para que se note
  respuestas: Record<string, unknown>;
  // Un texto que solo sale cuando la pantalla ya ha cargado sus datos
  esperar: string;
};

const PANTALLAS: Pantalla[] = [
  {
    nombre: 'Tareas',
    Componente: ChoresScreen,
    respuestas: { '/tasks/verifications': [], '/tasks': TAREAS },
    esperar: 'Fregar los platos',
  },
];

// ─── Ayudas ─────────────────────────────────────────────────────────────────────────────

function prepararServidor(respuestas: Record<string, unknown>) {
  const prefijos = Object.keys(respuestas).sort((a, b) => b.length - a.length);
  jest.mocked(api).mockImplementation(async (_metodo: string, ruta: string) => {
    const prefijo = prefijos.find((p) => ruta.startsWith(p));
    if (prefijo === undefined) throw new Error(`Ruta no prevista en la prueba: ${ruta}`);
    return respuestas[prefijo];
  });
}

const esPulsable = (elemento: TestInstance) => typeof elemento.props.onClick === 'function';

// Lo que no cumple, en una línea por elemento, para saber cuál es al leer el fallo
function problemasDe(elemento: TestInstance): string[] {
  const problemas: string[] = [];
  const pulsable = esPulsable(elemento);
  const rol = getRole(elemento);
  const nombre = computeAccessibleName(elemento)?.trim();
  if (pulsable && elemento.props.accessible === false) problemas.push('no lo alcanza el lector de pantalla (accessible={false})');
  if (pulsable && rol === 'none') problemas.push('sin rol');
  if (!nombre) problemas.push('sin nombre');
  return problemas;
}

// Una descripción del elemento para el mensaje: su nombre si tiene, si no su texto de prueba o
// lo que lleva dentro
function describir(elemento: TestInstance): string {
  const nombre = computeAccessibleName(elemento)?.trim();
  const rol = getRole(elemento);
  const tipo = isHostTextInput(elemento) ? 'campo de texto' : isHostSwitch(elemento) ? 'interruptor' : 'pulsable';
  return `${tipo} «${nombre || '(sin nombre)'}» rol=${rol}`;
}

// ─── Pruebas ────────────────────────────────────────────────────────────────────────────

describe.each(PANTALLAS)('RNF-02 · Método 3 · $nombre en la versión nativa', (pantalla) => {
  beforeEach(() => {
    jest.clearAllMocks();
    prepararServidor(pantalla.respuestas);
  });

  it('cada elemento interactivo tiene rol y nombre para el lector de pantalla', async () => {
    const { Componente } = pantalla;
    await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}>
        <PaperProvider theme={MD3DarkTheme}>
          <Componente />
        </PaperProvider>
      </SafeAreaProvider>,
    );
    await screen.findAllByText(pantalla.esperar);

    const interactivos = (screen.root?.queryAll(
      (elemento) => esPulsable(elemento) || isHostTextInput(elemento) || isHostSwitch(elemento),
    ) ?? []).filter((elemento) => !isHiddenFromAccessibility(elemento));

    // Que se haya encontrado algo: si no, la prueba pasaría sin revisar nada
    expect(interactivos.length).toBeGreaterThan(0);

    const fallos = interactivos
      .map((elemento) => ({ elemento, problemas: problemasDe(elemento) }))
      .filter(({ problemas }) => problemas.length > 0)
      .map(({ elemento, problemas }) => `${describir(elemento)}: ${problemas.join(', ')}`);
    expect(fallos).toEqual([]);
  });
});
