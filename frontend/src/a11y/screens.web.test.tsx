import { fireEvent, render, screen } from '@testing-library/react';
import { configureAxe, toHaveNoViolations } from 'jest-axe';
import type { ComponentType } from 'react';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AvailabilityScreen from '@/app/availability';
import Welcome from '@/app/index';
import HouseAvailabilityScreen from '@/app/availability/house';
import ChoresScreen from '@/app/chores';
import { BottomNav } from '@/components/bottom-nav';
import { TabTour } from '@/components/tab-tour';
import ChoreListScreen from '@/app/chores/list';
import Transactions from '@/app/transactions';
import Movements from '@/app/transactions/movements';
import Tutorial from '@/app/tutorial';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { api } from '@/lib/api';
import { resetTutorial, setTabRect, startTour, TOUR_STEPS } from '@/lib/tutorial';
import { dateKey } from '@/lib/week';

// RNF-02 · Método 1 (axe-core mediante jest-axe) sobre la versión web de las pantallas
// rediseñadas. Criterio de RNF-02: cero violaciones de impacto crítico o grave.
//
// Cada pantalla es una entrada de PANTALLAS: el componente, lo que contesta el servidor y un texto
// que sale cuando ya ha cargado. Una pantalla rediseñada nueva es una entrada más. Las pruebas no
// dependen del diseño: cuando cambie, se revisa la pantalla tal como esté.
//
// Lo que este método NO comprueba: el contraste de colores. jest-axe lo desactiva porque «Color
// contrast checks do not work in JSDOM». El contraste lo cubren la prueba de la paleta
// (constants/theme.contrast.test.ts) y la de colores sueltos (constants/colors.guard.test.ts).
//
// Simulado: el servidor (api) y la navegación (expo-router). Las pantallas, sus componentes y
// react-native-web son los de verdad.

// La ruta y los parámetros de la pantalla que se está probando (los lee el expo-router simulado)
const mockNavegacion = { ruta: '/', params: {} as Record<string, string> };

jest.mock('@/lib/api', () => {
  const api = jest.fn();
  // Sin el atajo `readonly status` en el constructor: babel-jest no lo admite dentro de jest.mock
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    api,
    ApiError,
    errorMessage: (error: unknown) => String(error),
    // Con sesión iniciada; el usuario sale del servidor simulado, como en la app (GET /auth/me)
    hasAuthToken: () => true,
    getCurrentUser: () => api('GET', '/auth/me'),
  };
});

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  const router = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    setParams: jest.fn(),
    canGoBack: () => false,
  };
  return {
    router,
    useRouter: () => router,
    usePathname: () => mockNavegacion.ruta,
    useLocalSearchParams: () => mockNavegacion.params,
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

// ─── Datos de prueba ────────────────────────────────────────────────────────────────────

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

// Hoy hay de todo: una tarea mía por hacer, una de Beto que me toca verificar, una de Beto por
// hacer y una mía ya hecha. Así salen las filas deslizables, el botón de verificar y las hechas
const TAREAS = [
  { id: 't1', title: 'Fregar los platos', points: 10, assignments: [asignacion('a1', USER_ID, 'pending')] },
  {
    id: 't2',
    title: 'Sacar la basura',
    points: 5,
    assignments: [asignacion('a2', BETO, 'waiting_verification', { verifier_id: USER_ID })],
  },
  { id: 't3', title: 'Limpiar el baño', points: 20, assignments: [asignacion('a3', BETO, 'pending')] },
  { id: 't4', title: 'Barrer la cocina', points: 10, assignments: [asignacion('a4', USER_ID, 'completed')] },
];

// Disponibilidad de la casa: tres compañeros. Ana (yo) y Beto tienen huecos libres hoy, Beto
// además un compromiso, y Carla no ha puesto nada
const CARLA = 'c3c3c3c3-3333-4333-8333-333333333333';
const diaDeHoy = (
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
)[new Date().getDay()];
const MIEMBROS = [
  {
    id: USER_ID,
    full_name: 'Ana López',
    isCurrentUser: true,
    blocks: [{ day_of_week: diaDeHoy, start: '09:00', end: '14:00' }],
  },
  {
    id: BETO,
    full_name: 'Beto García',
    isCurrentUser: false,
    blocks: [{ day_of_week: diaDeHoy, start: '16:00', end: '21:00' }],
  },
  { id: CARLA, full_name: 'Carla Ruiz', isCurrentUser: false, blocks: [] },
];
const EVENTOS = [
  {
    id: 'e1',
    user_id: BETO,
    person: 'Beto García',
    title: 'Clase de inglés',
    date: hoy,
    start: '18:00',
    end: '19:00',
    kind: 'busy',
  },
  {
    id: 'e2',
    user_id: USER_ID,
    person: 'Ana López',
    title: 'Fregar los platos',
    date: hoy,
    start: '10:00',
    end: '10:30',
    kind: 'task',
  },
];

// Mi disponibilidad: dos huecos libres hoy, uno con nombre. Google configurado pero sin conectar,
// así que sale también el botón de conectarlo
const MIS_HUECOS = [
  { day_of_week: diaDeHoy, start: '09:00', end: '12:00', label: null },
  { day_of_week: diaDeHoy, start: '18:00', end: '20:00', label: 'Gimnasio' },
];

// Plan de tareas: con todos los casos de la lista. Una mía, una de Beto, una sin asignar y una ya
// hecha, de categorías y frecuencias distintas
const tareaDelPlan = (
  id: string,
  title: string,
  category: string,
  frequency: string,
  status: string,
  asignaciones: { id: string; user_id: string; status: string }[],
) => ({
  id,
  title,
  description: `Descripción de ${title.toLowerCase()}`,
  points: 10,
  category,
  frequency,
  status,
  assignments: asignaciones.map((a) => ({
    ...a,
    due_date: hoy,
    due_time: '10:00',
    user: { full_name: a.user_id === USER_ID ? 'Ana López' : 'Beto García' },
  })),
});
const TAREAS_DEL_PLAN = [
  tareaDelPlan('p1', 'Regar las plantas', 'other', 'weekly', 'assigned', [
    { id: 'pa1', user_id: USER_ID, status: 'pending' },
  ]),
  tareaDelPlan('p2', 'Limpiar la nevera', 'cleaning', 'monthly', 'assigned', [
    { id: 'pa2', user_id: BETO, status: 'pending' },
  ]),
  tareaDelPlan('p3', 'Cambiar la bombilla', 'maintenance', 'none', 'pending', []),
  tareaDelPlan('p4', 'Comprar detergente', 'shopping', 'biweekly', 'completed', [
    { id: 'pa4', user_id: USER_ID, status: 'completed' },
  ]),
];

// Movimientos: un gasto mío repartido con Beto, una factura de Beto de la que debo mi parte, un
// ticket mío con dos productos y un pago de Beto para saldar lo que me debía
const YO = { id: USER_ID, full_name: 'Ana López' };
const BETO_PERSONA = { id: BETO, full_name: 'Beto García' };
const gasto = (
  id: string,
  concept: string | null,
  category: string,
  total: string,
  payer: typeof YO,
  shares: { user: typeof YO; amount: string }[],
  type: 'EXPENSE' | 'SETTLEMENT' = 'EXPENSE',
) => ({
  id,
  version: 1,
  type,
  concept,
  category,
  total_amount: total,
  date: hoy,
  payer_participates: type === 'EXPENSE',
  payer,
  paidByCurrentUser: payer.id === USER_ID,
  canEdit: payer.id === USER_ID && type === 'EXPENSE',
  shares: shares.map((share, i) => ({ transaction_id: `${id}-d${i}`, ...share })),
});
const MOVIMIENTOS = [
  { kind: 'expense', ...gasto('g1', 'Cena del viernes', 'entertainment', '30.00', YO, [{ user: BETO_PERSONA, amount: '15.00' }]) },
  { kind: 'expense', ...gasto('g2', 'Factura de la luz', 'utilities', '60.00', BETO_PERSONA, [{ user: YO, amount: '30.00' }]) },
  {
    kind: 'receipt',
    id: 'r1',
    version: 1,
    total_amount: '5.40',
    date: hoy,
    payer: YO,
    paidByCurrentUser: true,
    canEdit: true,
    items: [
      gasto('i1', 'Leche', 'supplies', '2.40', YO, [{ user: BETO_PERSONA, amount: '1.20' }]),
      gasto('i2', 'Pan', 'supplies', '3.00', YO, [{ user: BETO_PERSONA, amount: '1.50' }]),
    ],
  },
  { kind: 'expense', ...gasto('g3', null, 'payment', '20.00', BETO_PERSONA, [{ user: YO, amount: '20.00' }], 'SETTLEMENT') },
];

// Dinero: los mismos movimientos y mi balance, que sale de ellos: Beto me debe su parte de la cena
const MI_BALANCE = {
  miResumen: { esDeudor: false, monto: 15, conceptos: ['Cena del viernes'] },
  mensaje: 'Beto te debe 15,00 €',
};

// Dinero con sus dos tarjetas abiertas. Nuevo gasto lee los compañeros del piso; saldar cuentas
// lee las deudas: Carla me debe y yo debo a Beto. Carla solo sale aquí, así se sabe que la tarjeta
// ya ha cargado (los nombres de los movimientos se repiten en la lista)
const COMPAÑEROS = [
  { id: USER_ID, full_name: 'Ana López', isCurrentUser: true },
  { id: BETO, full_name: 'Beto García' },
  { id: CARLA, full_name: 'Carla Ruiz' },
];
const DEUDAS = [
  {
    deudorId: CARLA,
    deudor: 'Carla Ruiz',
    acreedorId: USER_ID,
    acreedor: 'Ana López',
    monto: 7.5,
    estado: 'por_pagar',
    pagoPendienteId: null,
    rol: 'acreedor',
    acciones: [],
  },
  {
    deudorId: USER_ID,
    deudor: 'Ana López',
    acreedorId: BETO,
    acreedor: 'Beto García',
    monto: 10,
    estado: 'por_pagar',
    pagoPendienteId: null,
    rol: 'deudor',
    acciones: ['marcar_pagado'],
  },
  // Beto dice que me ha pagado 5,00 € y me toca confirmarlo o rechazarlo
  {
    deudorId: BETO,
    deudor: 'Beto García',
    acreedorId: USER_ID,
    acreedor: 'Ana López',
    monto: 5,
    estado: 'pendiente_confirmacion',
    pagoPendienteId: 'aviso-de-pago-1',
    rol: 'acreedor',
    acciones: ['confirmar_pago', 'rechazar_pago'],
  },
];

// Inicio: con hogar y el tutorial ya hecho (si no, la pantalla llevaría al tutorial o a crear el
// hogar). Tres avisos, uno de ellos una petición de intercambio con sus botones, y dos notas
const USUARIO = {
  id: USER_ID,
  email: 'ana@ejemplo.com',
  full_name: 'Ana López',
  is_landlord: false,
  tutorial_completed_at: '2026-11-01T10:00:00.000Z',
  user_apartments: [{ apartment_id: APARTMENT_ID }],
};
const aviso = (id: string, type: string, title: string, body: string, reference_id: string | null) => ({
  id,
  type,
  title,
  body,
  reference_id,
  is_read: false,
  created_at: `${hoy}T09:00:00.000Z`,
});
const AVISOS = [
  aviso('n1', 'swap_requested', 'Beto quiere cambiar una tarea', 'Te ofrece Sacar la basura por Fregar los platos', 'sw1'),
  aviso('n2', 'expense_added', 'Nuevo gasto', 'Beto ha añadido Factura de la luz', 'g2'),
  aviso('n3', 'task_due_soon', 'Tarea para hoy', 'Fregar los platos vence hoy', 't1'),
  // Sin tarea a la que ir: al tocarlo se abre su detalle en un diálogo, no otra pantalla
  aviso('n4', 'task_assigned', 'Nueva tarea asignada', 'Te toca regar las plantas', null),
];
const NOTAS = [
  {
    id: 'nota1',
    apartment_id: APARTMENT_ID,
    created_by: BETO,
    content: 'Mañana viene el fontanero a las 10',
    created_at: `${hoy}T08:00:00.000Z`,
    creator: { full_name: 'Beto García' },
  },
  {
    id: 'nota2',
    apartment_id: APARTMENT_ID,
    created_by: USER_ID,
    content: 'Queda poco detergente',
    created_at: `${hoy}T07:00:00.000Z`,
    creator: { full_name: 'Ana López' },
  },
];

// ─── Pantallas ──────────────────────────────────────────────────────────────────────────

type Pantalla = {
  nombre: string;
  Componente: ComponentType;
  // Ruta de la app (la que devuelve usePathname)
  ruta: string;
  params?: Record<string, string>;
  // Lo que contesta el servidor: por cada comienzo de ruta, los datos. Una ruta que no esté aquí
  // hace fallar la petición, para que se note
  respuestas?: Record<string, unknown>;
  // Un texto que solo sale cuando la pantalla ya ha cargado sus datos, o una función que espera
  // a lo que haga falta (por ejemplo, un papel ARIA cuando no hay texto)
  esperar: string | (() => Promise<unknown>);
  // Antes de pintar y después de cada prueba: para preparar y deshacer estado que no es de la
  // pantalla (el recorrido del tutorial, por ejemplo)
  antes?: () => void;
  despues?: () => void;
  // Lo que se pulsa después de cargar para llegar al estado que se revisa (abrir un diálogo,
  // desplegar una tarea…). Así axe revisa también lo que solo sale al interactuar
  pasos?: () => Promise<void>;
};

// Pulsa lo que tenga ese texto, como haría el usuario: el clic sube hasta el Pressable que lo
// contiene. Si hay varios, el primero
async function pulsar(texto: string) {
  const [elemento] = await screen.findAllByText(texto);
  fireEvent.click(elemento);
}

// Pulsa lo que tenga ese nombre accesible (aria-label): para botones que solo llevan un icono
async function pulsarEtiqueta(nombre: string) {
  fireEvent.click(await screen.findByLabelText(nombre));
}

// Espera a que haya un diálogo abierto. Antes termina las animaciones de los Modal, que es cuando
// react-native-web les da el papel de diálogo
async function esperarDialogo() {
  terminarAnimacionesDeModales();
  await screen.findByRole('dialog');
}

// La barra inferior y el recorrido del tutorial los pinta el marco de la app (_layout.tsx), no
// una pantalla: aquí se pintan juntos, como en Inicio durante el recorrido
function MarcoDeLaApp() {
  return (
    <>
      <BottomNav />
      <TabTour />
    </>
  );
}

const PANTALLAS: Pantalla[] = [
  {
    nombre: 'Barra inferior y recorrido del tutorial',
    Componente: MarcoDeLaApp,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO },
    antes: () => {
      startTour();
      // En jsdom nada tiene tamaño y la barra no puede medir sus pestañas: se les da un sitio
      TOUR_STEPS.forEach((_, i) => setTabRect(i, { x: 40 + i * 80, y: 780, width: 60, height: 40 }));
    },
    despues: () => resetTutorial(),
    esperar: TOUR_STEPS[0].text,
  },
  {
    nombre: 'Inicio',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
  },
  {
    nombre: 'Tareas',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: { '/tasks/verifications': [], '/tasks': TAREAS },
    esperar: 'Fregar los platos',
  },
  {
    nombre: 'Inicio · nueva nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      await pulsarEtiqueta('Añadir nota');
      await screen.findByText('Nueva nota');
    },
  },
  {
    nombre: 'Inicio · nota abierta',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // Una nota mía: así sale también el botón de borrarla
      await pulsar('Queda poco detergente');
      await screen.findByText('Borrar nota para todos');
    },
  },
  {
    nombre: 'Inicio · borrar nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      await pulsar('Queda poco detergente');
      await pulsar('Borrar nota para todos');
      await screen.findByText('¿Borrar esta nota?');
    },
  },
  {
    nombre: 'Inicio · aviso abierto',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // Su título sale en la lista y en el diálogo: se espera al diálogo
      await pulsar('Nueva tarea asignada');
      await esperarDialogo();
    },
  },
  {
    nombre: 'Disponibilidad',
    Componente: AvailabilityScreen,
    ruta: '/availability',
    respuestas: {
      '/availability/google/status': { connected: false, configured: true },
      '/availability/me': { blocks: MIS_HUECOS },
    },
    // Las franjas del día solo salen cuando ya se han leído las horas guardadas
    esperar: 'Mañana',
  },
  {
    nombre: 'Disponibilidad de la casa',
    Componente: HouseAvailabilityScreen,
    ruta: '/availability/house',
    respuestas: {
      '/availability/google/sync': {},
      '/availability/apartment/': { members: MIEMBROS },
      '/availability/calendar': { events: EVENTOS },
    },
    esperar: 'Carla Ruiz',
  },
  {
    nombre: 'Plan de tareas',
    Componente: ChoreListScreen,
    ruta: '/chores/list',
    respuestas: {
      '/tasks/swap-requests': [],
      '/tasks': TAREAS_DEL_PLAN,
      '/availability/google/sync': {},
      '/availability/calendar': { events: EVENTOS },
    },
    esperar: 'Regar las plantas',
  },
  {
    nombre: 'Dinero',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { '/expenses': MOVIMIENTOS, '/transactions/': MI_BALANCE },
    // El mensaje del balance solo sale cuando ya se ha leído
    esperar: 'Beto te debe 15,00 €',
  },
  {
    nombre: 'Dinero · nuevo gasto',
    Componente: Transactions,
    ruta: '/transactions',
    params: { newExpense: '1' },
    respuestas: { '/expenses': MOVIMIENTOS, '/transactions/': MI_BALANCE, '/apartments/': COMPAÑEROS },
    esperar: 'Carla Ruiz',
  },
  {
    nombre: 'Dinero · saldar cuentas',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: {
      '/expenses': MOVIMIENTOS,
      '/transactions/': MI_BALANCE,
      [`/transactions/${APARTMENT_ID}/settle-up`]: DEUDAS,
    },
    esperar: 'Carla Ruiz',
  },
  {
    nombre: 'Dinero · detalle de un gasto',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { '/expenses': MOVIMIENTOS, '/transactions/': MI_BALANCE },
    esperar: 'Beto te debe 15,00 €',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await screen.findByText('Editar gasto');
    },
  },
  {
    nombre: 'Dinero · confirmar borrado',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { '/expenses': MOVIMIENTOS, '/transactions/': MI_BALANCE },
    esperar: 'Beto te debe 15,00 €',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await pulsar('Eliminar gasto');
      await screen.findByText('¿Quieres eliminar este gasto?');
    },
  },
  {
    nombre: 'Movimientos',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { '/expenses': MOVIMIENTOS },
    esperar: 'Cena del viernes',
  },
  {
    nombre: 'Movimientos · detalle de un gasto',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { '/expenses': MOVIMIENTOS },
    esperar: 'Cena del viernes',
    pasos: async () => {
      await pulsar('Cena del viernes');
      // En un gasto suelto los botones son «Editar gasto» y «Eliminar gasto»
      await screen.findByText('Editar gasto');
    },
  },
  {
    nombre: 'Movimientos · editar gasto',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { '/expenses': MOVIMIENTOS, '/apartments/': COMPAÑEROS },
    esperar: 'Cena del viernes',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await pulsar('Editar gasto');
      await screen.findByText('Guardar cambios');
    },
  },
  {
    nombre: 'Movimientos · confirmar borrado',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { '/expenses': MOVIMIENTOS },
    esperar: 'Cena del viernes',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await pulsar('Eliminar gasto');
      await screen.findByText('Eliminar movimiento');
    },
  },
  {
    nombre: 'Tutorial',
    Componente: Tutorial,
    ruta: '/tutorial',
    esperar: 'Organiza tu casa.',
  },
];

// ─── Pruebas ────────────────────────────────────────────────────────────────────────────

const METRICAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function prepararServidor(respuestas: Record<string, unknown> = {}) {
  // La ruta más larga primero: '/tasks/verifications' antes que '/tasks'
  const prefijos = Object.keys(respuestas).sort((a, b) => b.length - a.length);
  jest.mocked(api).mockImplementation(async (_metodo: string, ruta: string) => {
    const prefijo = prefijos.find((p) => ruta.startsWith(p));
    if (prefijo === undefined) throw new Error(`Ruta no prevista en la prueba: ${ruta}`);
    return respuestas[prefijo];
  });
}

function pintar({ Componente }: Pantalla) {
  return render(
    <SafeAreaProvider initialMetrics={METRICAS}>
      <PaperProvider theme={MD3DarkTheme}>
        <Componente />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

// En el navegador, un Modal con animación (react-native-web) pasa a ser role="dialog" cuando
// termina la animación de entrada, con el evento animationend. jsdom no anima y ese evento nunca
// llega: el Modal se quedaría sin su papel de diálogo solo en la prueba. Se lanza a mano, como lo
// haría el navegador, en cada antepasado del Modal (solo el de la animación lo escucha)
function terminarAnimacionesDeModales() {
  document.querySelectorAll('[aria-modal]').forEach((modal) => {
    for (let nodo = modal.parentElement; nodo && nodo !== document.body; nodo = nodo.parentElement) {
      fireEvent.animationEnd(nodo);
    }
  });
}

describe.each(PANTALLAS)('RNF-02 · Método 1 · $nombre en la versión web', (pantalla) => {
  beforeEach(() => {
    mockNavegacion.ruta = pantalla.ruta;
    mockNavegacion.params = pantalla.params ?? {};
    prepararServidor(pantalla.respuestas);
    pantalla.antes?.();
  });

  afterEach(() => {
    pantalla.despues?.();
  });

  // Espera a que la pantalla haya cargado y hace los pasos que lleven al estado que se revisa
  async function llegarAlEstado() {
    const { esperar } = pantalla;
    if (typeof esperar === 'string') await screen.findByText(esperar);
    else await esperar();
    await pantalla.pasos?.();
  }

  it('se pinta en el DOM con react-native-web y enseña sus datos', async () => {
    const { container } = pintar(pantalla);

    await llegarAlEstado();
    // Elementos HTML de verdad: es lo que axe necesita para revisar la pantalla
    expect(container.querySelectorAll('div').length).toBeGreaterThan(0);
  });

  it('no tiene violaciones de accesibilidad críticas ni graves (axe)', async () => {
    pintar(pantalla);
    await llegarAlEstado();
    terminarAnimacionesDeModales();

    // Todo el documento, no solo el contenedor: en la web los Modal se pintan fuera de él, colgando
    // de <body>, y las tarjetas y diálogos también hay que revisarlos
    const resultado = await axe(document.body);

    // Todo lo que axe ha encontrado, para el informe, también lo que no bloquea
    console.info(
      `[RNF-02 · axe · ${pantalla.nombre}] violaciones: ${resultado.violations.length}\n` +
        resultado.violations
          .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} elemento(s) · ${v.help}`)
          .join('\n'),
    );
    expect(resultado).toHaveNoViolations();
  });
});
