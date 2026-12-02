import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import { addDays, dateKey, startOfWeek } from '@/lib/week';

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
    // Igual que el de la app: el mensaje del error, o «Error al conectar»
    errorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Error al conectar'),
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

// Disponibilidad con acciones: al guardar, el servidor devuelve lo que ha recibido. Y otro día de
// la semana que no sea hoy, para cambiar de día
const DISPONIBILIDAD = {
  '/availability/google/status': { connected: false, configured: true },
  '/availability/me': (metodo: string) =>
    metodo === 'PUT'
      ? {
          blocks: [...MIS_HUECOS, { day_of_week: diaDeHoy, start: '15:00', end: '16:00', label: null }],
        }
      : { blocks: MIS_HUECOS },
};
const otroDia = diaDeHoy === 'sunday' ? 'Lunes' : 'Domingo';

// El estado de un control para el lector de pantalla: marcado, seleccionado, pulsado o desplegado
const estadoDe = (elemento: HTMLElement) =>
  elemento.getAttribute('aria-checked') ??
  elemento.getAttribute('aria-selected') ??
  elemento.getAttribute('aria-pressed') ??
  elemento.getAttribute('aria-expanded');

// Tareas: otro día de esta misma semana (el selector solo enseña la semana de hoy), con el nombre
// que le da el selector, y que no tiene tareas
const hoyDate = new Date();
const otroDiaDeLaSemana =
  dateKey(hoyDate) === dateKey(startOfWeek(hoyDate)) ? addDays(hoyDate, 1) : addDays(hoyDate, -1);
const nombreDelOtroDia = otroDiaDeLaSemana.toLocaleDateString('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const TAREAS_RESPUESTAS = { '/tasks/verifications': [], '/tasks': TAREAS };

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

// Inicio con acciones: la nota que devuelve el servidor al crearla y una lista con más de tres
// notas, para que salga «ver más»
const NUEVA_NOTA = {
  id: 'nota-nueva',
  apartment_id: APARTMENT_ID,
  created_by: USER_ID,
  content: 'Hay pizza en la nevera',
  created_at: `${hoy}T12:00:00.000Z`,
  creator: { full_name: 'Ana López' },
};
const NOTAS_DE_SOBRA = [
  ...NOTAS,
  { ...NOTAS[1], id: 'nota3', content: 'Pagad el agua antes del viernes' },
  { ...NOTAS[0], id: 'nota4', content: 'Se ha roto la persiana del salón' },
  { ...NOTAS[1], id: 'nota5', content: 'Reunión de piso el domingo' },
];
const INICIO = { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS };

// Dinero con la tarjeta de saldar cuentas: lo que contesta el servidor, también al avisar de un
// pago (POST …/settle) y al confirmarlo o rechazarlo (POST /transactions/<aviso>/confirm|reject)
const SALDAR = {
  '/expenses': MOVIMIENTOS,
  '/transactions/': MI_BALANCE,
  [`/transactions/${APARTMENT_ID}/settle-up`]: DEUDAS,
  [`/transactions/${APARTMENT_ID}/settle`]: {},
  '/transactions/aviso-de-pago-1/': {},
};

// Abre el diálogo de confirmación de una acción de la tarjeta y comprueba que se anuncia como
// diálogo (WCAG 4.1.2: su función tiene que llegar al lector de pantalla, no solo verse)
async function abrirConfirmacion(fila: string, boton: string, titulo: string) {
  await pulsar(fila);
  await pulsar(boton);
  await screen.findByText(titulo);
  await esperarDialogo();
}

// La navegación simulada, para comprobar a dónde lleva un botón
const navegacion = () =>
  jest.requireMock<{ router: { push: jest.Mock; replace: jest.Mock } }>('expo-router').router;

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
  // El servidor falla en todas las peticiones (las variantes «· error del servidor»)
  fallar?: boolean;
};

// Pulsa lo que tenga ese texto, como haría el usuario: el clic sube hasta el Pressable que lo
// contiene. Si hay varios, el primero
async function pulsar(texto: string) {
  const [elemento] = await screen.findAllByText(texto);
  fireEvent.click(elemento);
}

// Pulsa lo que tenga ese nombre accesible (aria-label): para botones que solo llevan un icono
async function pulsarEtiqueta(nombre: string) {
  const [elemento] = await screen.findAllByLabelText(nombre);
  fireEvent.click(elemento);
}

// Escribe en el campo de texto que tenga ese texto de ejemplo
async function escribir(ejemplo: string, texto: string) {
  fireEvent.change(await screen.findByPlaceholderText(ejemplo), { target: { value: texto } });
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
    nombre: 'Inicio · compartir nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: {
      ...INICIO,
      '/notes': (metodo: string) => (metodo === 'POST' ? NUEVA_NOTA : NOTAS),
    },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      await pulsarEtiqueta('Añadir nota');
      await escribir('Escribe algo para tus compañeros...', 'Hay pizza en la nevera');
      await pulsar('Compartir nota');
      // La nota nueva sale en la lista y el servidor la ha recibido
      await screen.findByText('Hay pizza en la nevera');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/notes', {
        apartment_id: APARTMENT_ID,
        content: 'Hay pizza en la nevera',
      });
    },
  },
  {
    nombre: 'Inicio · aceptar intercambio',
    Componente: Welcome,
    ruta: '/',
    respuestas: { ...INICIO, '/tasks/swap-requests/': {} },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      await pulsar('Aceptar cambio');
      await screen.findByText('Intercambio aceptado');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/tasks/swap-requests/sw1/accept');
    },
  },
  {
    nombre: 'Inicio · rechazar intercambio',
    Componente: Welcome,
    ruta: '/',
    respuestas: { ...INICIO, '/tasks/swap-requests/': {} },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      await pulsar('Rechazar cambio');
      await screen.findByText('Solicitud rechazada');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/tasks/swap-requests/sw1/reject');
    },
  },
  {
    nombre: 'Inicio · descartar aviso',
    Componente: Welcome,
    ruta: '/',
    respuestas: INICIO,
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // El primero de la lista: la petición de intercambio de Beto
      await pulsarEtiqueta('Descartar notificación');
      await waitFor(() =>
        expect(screen.queryByText('Beto quiere cambiar una tarea')).toBeNull(),
      );
      expect(jest.mocked(api)).toHaveBeenCalledWith('PATCH', '/notifications/n1/read');
    },
  },
  {
    nombre: 'Inicio · todas las notas',
    Componente: Welcome,
    ruta: '/',
    respuestas: { ...INICIO, '/notes': NOTAS_DE_SOBRA },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // Sin «ver más» solo salen tres
      expect(screen.queryByText('Reunión de piso el domingo')).toBeNull();
      await pulsar('ver más >');
      await screen.findByText('Reunión de piso el domingo');
      await screen.findByText('ver menos >');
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
    nombre: 'Disponibilidad · marcar y guardar',
    Componente: AvailabilityScreen,
    ruta: '/availability',
    respuestas: DISPONIBILIDAD,
    esperar: 'Mañana',
    pasos: async () => {
      await pulsarEtiqueta('Libre a las 15:00');
      // La hora queda marcada también para el lector de pantalla (hallazgo 1, en vivo)
      expect(estadoDe(await screen.findByLabelText('Libre a las 15:00'))).toBe('true');
      await pulsar('Guardar disponibilidad');
      await screen.findByText('Disponibilidad guardada');
      expect(jest.mocked(api)).toHaveBeenCalledWith(
        'PUT',
        '/availability/me',
        expect.objectContaining({
          blocks: expect.arrayContaining([{ day_of_week: diaDeHoy, start: '15:00', end: '16:00' }]),
        }),
      );
    },
  },
  {
    nombre: 'Disponibilidad · otro día',
    Componente: AvailabilityScreen,
    ruta: '/availability',
    respuestas: DISPONIBILIDAD,
    esperar: 'Mañana',
    pasos: async () => {
      await pulsarEtiqueta(otroDia);
      // Ese día no tiene huecos guardados: ninguna hora sale marcada
      await waitFor(async () =>
        expect(estadoDe(await screen.findByLabelText('Libre a las 09:00'))).toBe('false'),
      );
      // WCAG 4.1.2 (nombre, función, valor): el día elegido tiene que anunciarse como elegido,
      // no solo verse distinto
      expect(estadoDe(await screen.findByLabelText(otroDia))).toBe('true');
    },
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
    nombre: 'Dinero · avisar de un pago',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: SALDAR,
    esperar: 'Carla Ruiz',
    pasos: async () => {
      // Lo que yo debo a Beto
      await abrirConfirmacion('10,00 €', 'He realizado el pago', '¿Has realizado el pago?');
      await pulsar('Sí, lo he pagado');
      await screen.findByText('Aviso enviado');
      expect(jest.mocked(api)).toHaveBeenCalledWith(
        'POST',
        `/transactions/${APARTMENT_ID}/settle`,
        { acreedor_id: BETO, amount: '10.00' },
      );
    },
  },
  {
    nombre: 'Dinero · confirmar un pago recibido',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: SALDAR,
    esperar: 'Carla Ruiz',
    pasos: async () => {
      // El aviso de Beto de que me ha pagado
      await abrirConfirmacion(
        '5,00 €',
        'Confirmar pago recibido',
        '¿Confirmas que has recibido el pago?',
      );
      await pulsar('Confirmar');
      await screen.findByText('Pago confirmado ✓');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/transactions/aviso-de-pago-1/confirm');
    },
  },
  {
    nombre: 'Dinero · rechazar un pago',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: SALDAR,
    esperar: 'Carla Ruiz',
    pasos: async () => {
      await abrirConfirmacion('5,00 €', 'No lo he recibido', '¿No te ha llegado el pago?');
      await pulsar('Rechazar');
      await screen.findByText('Pago rechazado');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/transactions/aviso-de-pago-1/reject');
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
    nombre: 'Tareas · completadas',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      // La hecha («Barrer la cocina») está plegada hasta que se despliega «Completadas»
      expect(screen.queryByText('Barrer la cocina')).toBeNull();
      await pulsar('Completadas · 1');
      await screen.findByText('Barrer la cocina');
      // WCAG 4.1.2: el botón tiene que anunciar que la sección está desplegada
      // (el nombre lleva detrás el carácter del icono de la flecha: se busca por el principio)
      expect(estadoDe(screen.getByRole('button', { name: /^Completadas · 1/ }))).toBe('true');
    },
  },
  {
    nombre: 'Tareas · otro día',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsarEtiqueta(nombreDelOtroDia);
      // Las tareas de prueba son todas de hoy: ese día está libre
      await screen.findByText('Día libre');
      // WCAG 4.1.2: el día elegido tiene que anunciarse como elegido, no solo verse distinto
      expect(estadoDe(await screen.findByLabelText(nombreDelOtroDia))).toBe('true');
    },
  },
  {
    nombre: 'Tareas · semana siguiente',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsarEtiqueta('Semana siguiente');
      await screen.findByText('Día libre');
      expect(screen.queryByText('Fregar los platos')).toBeNull();
    },
  },
  // WCAG 2.5.1 (gestos de puntero, nivel A): lo que se hace deslizando tiene que poder hacerse
  // también con una pulsación, sin arrastrar. Si no, quien usa lector de pantalla, un pulsador o
  // tiene poca movilidad no puede hacerlo
  {
    nombre: 'Tareas · verificar sin deslizar (WCAG 2.5.1)',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      // La tarea de Beto que me toca verificar: en la lista se confirma o se rechaza deslizándola.
      // Se despliega y se busca otra forma de hacerlo
      await pulsar('Sacar la basura');
      await screen.findByText('Ver todos los detalles');
      // Un control propio que empiece por la acción: la tarjeta desplegada también es un botón y su
      // nombre incluye la pista «Desliza … para confirmarla, o … para rechazarla», que no cuenta
      expect(screen.queryAllByRole('button', { name: /^(confirmar|verificar)/i })).not.toHaveLength(0);
      expect(screen.queryAllByRole('button', { name: /^rechazar/i })).not.toHaveLength(0);
    },
  },
  {
    nombre: 'Tareas · reasignar sin deslizar (WCAG 2.5.1 y 2.1.1)',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      const boton = await screen.findByLabelText('Reasignar. Desliza hacia la izquierda');
      // WCAG 2.1.1: se puede llegar con el teclado
      expect(boton.tabIndex).toBeGreaterThanOrEqual(0);
      // WCAG 2.5.1: una pulsación hace lo mismo que deslizarlo (abre el plan de tareas)
      fireEvent.click(boton);
      await waitFor(() => expect(navegacion().push).toHaveBeenCalledWith('/chores/plan'));
    },
  },
  {
    nombre: 'Tareas · marcar hecha sin deslizar (WCAG 2.5.1)',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      // Mi tarea: en la lista se marca deslizándola. Desplegada, lleva a la pantalla de la tarea,
      // que tiene el botón «Marcar como hecha» (eso se ve leyendo el código: esa pantalla aún no
      // está rediseñada y no entra en estas pruebas)
      await pulsar('Fregar los platos');
      await pulsar('Ver todos los detalles');
      expect(navegacion().push).toHaveBeenCalledWith({
        pathname: '/chores/details',
        params: { taskId: 't1' },
      });
    },
  },
  {
    nombre: 'Tutorial',
    Componente: Tutorial,
    ruta: '/tutorial',
    esperar: 'Organiza tu casa.',
  },
  // El tutorial guarda su estado en un módulo (lib/tutorial): cada entrada lo deja como estaba
  {
    nombre: 'Tutorial · siguiente paso',
    Componente: Tutorial,
    ruta: '/tutorial',
    respuestas: { '/users/me/tutorial': {} },
    despues: () => resetTutorial(),
    esperar: 'Organiza tu casa.',
    pasos: async () => {
      await pulsar('Siguiente');
      await screen.findByText('Cuentas claras.');
      // WCAG 4.1.2: el punto del paso en el que se está se anuncia como elegido
      expect(estadoDe(await screen.findByLabelText('Ir al paso 2 de 3'))).toBe('true');
      expect(estadoDe(await screen.findByLabelText('Ir al paso 1 de 3'))).toBe('false');
    },
  },
  {
    nombre: 'Tutorial · ir a un paso con los puntos y volver atrás',
    Componente: Tutorial,
    ruta: '/tutorial',
    respuestas: { '/users/me/tutorial': {} },
    despues: () => resetTutorial(),
    esperar: 'Organiza tu casa.',
    pasos: async () => {
      await pulsarEtiqueta('Ir al paso 3 de 3');
      await screen.findByText('Tareas sin discusiones.');
      await pulsarEtiqueta('Atrás');
      await screen.findByText('Cuentas claras.');
    },
  },
  {
    nombre: 'Tutorial · empezar',
    Componente: Tutorial,
    ruta: '/tutorial',
    respuestas: { '/users/me/tutorial': {} },
    despues: () => resetTutorial(),
    esperar: 'Organiza tu casa.',
    pasos: async () => {
      await pulsar('Siguiente');
      await pulsar('Siguiente');
      await pulsar('Empezar');
      // Vuelve a Inicio, que decide el siguiente paso
      expect(navegacion().replace).toHaveBeenCalledWith('/');
    },
  },
  {
    nombre: 'Tutorial · omitir',
    Componente: Tutorial,
    ruta: '/tutorial',
    respuestas: { '/users/me/tutorial': {} },
    despues: () => resetTutorial(),
    esperar: 'Organiza tu casa.',
    pasos: async () => {
      await pulsar('Omitir');
      expect(navegacion().replace).toHaveBeenCalledWith('/');
      expect(jest.mocked(api)).toHaveBeenCalledWith('POST', '/users/me/tutorial');
    },
  },
];

// ─── Pruebas ────────────────────────────────────────────────────────────────────────────

const METRICAS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function prepararServidor(respuestas: Record<string, unknown> = {}, fallar = false) {
  // La ruta más larga primero: '/tasks/verifications' antes que '/tasks'
  const prefijos = Object.keys(respuestas).sort((a, b) => b.length - a.length);
  jest.mocked(api).mockImplementation(async (_metodo: string, ruta: string) => {
    if (fallar) throw new Error('No se ha podido conectar con el servidor.');
    const prefijo = prefijos.find((p) => ruta.startsWith(p));
    if (prefijo === undefined) throw new Error(`Ruta no prevista en la prueba: ${ruta}`);
    const respuesta = respuestas[prefijo];
    // Una función contesta según el método: GET /notes da la lista y POST /notes la nota creada
    return typeof respuesta === 'function' ? respuesta(_metodo, ruta) : respuesta;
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

// Espera a que la pantalla haya pedido sus datos y a que las peticiones fallidas se resuelvan
async function esperarFallos() {
  await waitFor(() => expect(jest.mocked(api)).toHaveBeenCalled());
  // Unas vueltas para que se resuelvan también las peticiones que van una detrás de otra
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0));
    });
  }
}

// Cada pantalla que pide datos tiene también su versión con el servidor caído: lo que se ve
// entonces (el mensaje de error, el botón de reintentar o nada) también lo revisa axe. Se generan
// solas a partir de PANTALLAS: una pantalla nueva tiene también su versión con error
const CON_ERROR_DEL_SERVIDOR: Pantalla[] = PANTALLAS.filter(
  (p) => p.respuestas && !p.pasos && !p.params,
).map((p) => ({
  ...p,
  nombre: `${p.nombre} · error del servidor`,
  fallar: true,
  esperar: esperarFallos,
}));

describe.each([...PANTALLAS, ...CON_ERROR_DEL_SERVIDOR])('RNF-02 · Método 1 · $nombre en la versión web', (pantalla) => {
  beforeEach(() => {
    mockNavegacion.ruta = pantalla.ruta;
    mockNavegacion.params = pantalla.params ?? {};
    // Sin las llamadas de la prueba anterior (servidor, navegación…): si no, «ya ha pedido sus
    // datos» o «ha navegado» se cumplirían solos. Las implementaciones se quedan
    jest.clearAllMocks();
    prepararServidor(pantalla.respuestas, pantalla.fallar);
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
