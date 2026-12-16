import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureAxe, toHaveNoViolations } from 'jest-axe';
import type { ComponentType } from 'react';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AvailabilityScreen from '@/app/availability';
import Welcome from '@/app/index';
import HouseAvailabilityScreen, { GOOGLE_DESCONECTADO } from '@/app/availability/house';
import ChoresScreen from '@/app/chores';
import ChangeEmailScreen from '@/app/change-email';
import DocumentsScreen from '@/app/documents';
import Household from '@/app/household';
import MembersScreen from '@/app/members';
import PrivacyScreen from '@/app/privacy';
import ProfileScreen from '@/app/profile';
import NotificationsScreen from '@/app/notifications';
import RankingScreen from '@/app/ranking';
import NotFoundScreen from '@/app/+not-found';
import { BottomNav } from '@/components/bottom-nav';
import { DeleteAccountSheet } from '@/components/delete-account-sheet';
import { SwapModal } from '@/components/swap-modal';
import { TabTour } from '@/components/tab-tour';
import PlanScreen from '@/app/chores/plan';
import HouseChoresScreen from '@/app/chores/tasks';
import TaskPreferencesScreen from '@/app/task-preferences';
import Transactions from '@/app/transactions';
import Movements from '@/app/transactions/movements';
import Tutorial from '@/app/tutorial';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { api, ApiError } from '@/lib/api';
import { setAppLanguage } from '@/lib/i18n';
import { resetTutorial, setTabRect, startTour, TOUR_STEPS } from '@/lib/tutorial';
import { addDays, dateKey } from '@/lib/week';
import {
  asignacion,
  aviso,
  AVISOS,
  BETO,
  CANDIDATOS_INTERCAMBIO,
  COMPAÑEROS,
  DEUDAS,
  diaDeHoy,
  DISPONIBILIDAD,
  DOCUMENTOS,
  EVENTOS,
  gasto,
  hoy,
  INICIO,
  MI_BALANCE,
  MIEMBROS,
  MIS_HUECOS,
  GASTOS_RESPUESTAS,
  nombreDelOtroDia,
  NOTAS,
  NOTAS_DE_SOBRA,
  NUEVA_NOTA,
  otroDia,
  PERFIL_RESPUESTAS,
  PREFERENCIAS_TAREAS,
  RANKING,
  SALDAR,
  SOLICITUDES_INTERCAMBIO,
  TAREAS,
  REPARTO,
  REPARTO_VALIDO,
  TAREAS_DEL_PLAN,
  TAREAS_RESPUESTAS,
  USUARIO,
} from './datos';

// El aviso del servidor cuando Google falla (backend, google-calendar.service.ts · PA-1703.05)
const AVISO_GOOGLE =
  'No se ha podido sincronizar con Google Calendar en este momento; revisa tu conexión o el permiso de calendario';

// RNF-02 · Método 1 (axe-core mediante jest-axe) sobre la versión web de las pantallas
// rediseñadas. Criterio de RNF-02: cero violaciones de impacto crítico o grave.
//
// Cada pantalla es una entrada de PANTALLAS: el componente, lo que contesta el servidor y un texto
// que sale cuando ya ha cargado. Una pantalla rediseñada nueva es una entrada más. Las pruebas no
// dependen del diseño: cuando cambie, se revisa la pantalla tal como esté.
//
// Lo que este método NO comprueba: el contraste de colores. jest-axe lo desactiva porque «Color
// contrast checks do not work in JSDOM».
//
// Simulado: el servidor (api) y la navegación (expo-router). Las pantallas, sus componentes y
// react-native-web son los de verdad.

// El 409 del backend al borrar un gasto con alguien que ya no vive en la casa (C1, 16-12)
const GASTO_CON_EX_MIEMBRO =
  'En este gasto hay alguien que ya no vive en la casa: no se puede eliminar ni cambiar el importe o las personas';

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
    errorMessage: (error: unknown) =>
      error instanceof Error ? error.message : 'Error al conectar',
    // Con sesión iniciada; el usuario sale del servidor simulado, como en la app (GET /auth/me)
    hasAuthToken: () => true,
    getCurrentUser: () => api('GET', '/auth/me'),
  };
});

jest.mock('@/lib/session', () => ({ logout: jest.fn() }));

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

// Hallazgos conocidos de Inicio que se aceptan por ahora (decisión del equipo): las muestras de
// color de «Nueva nota» llevan aria-label en un div sin rol (aria-prohibited-attr)
const PENDIENTES_INICIO_AXE = { 'aria-prohibited-attr': { enabled: false } };

const axe = configureAxe({
  impactLevels: ['critical', 'serious'],
  rules: {
    // Se revisa una pantalla suelta, sin la barra ni el resto del marco de la app
    region: { enabled: false },
  },
});

// El estado de un control para el lector de pantalla: marcado, seleccionado, pulsado o desplegado
const estadoDe = (elemento: HTMLElement) =>
  elemento.getAttribute('aria-checked') ??
  elemento.getAttribute('aria-selected') ??
  elemento.getAttribute('aria-pressed') ??
  elemento.getAttribute('aria-expanded');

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

// «ver más» de las notas: Inicio tiene dos (avisos y notas) sin número, y el de las notas va el
// segundo
async function pulsarVerMasDeNotas() {
  const elementos = await screen.findAllByText('ver más >');
  const elemento = elementos[elementos.length - 1];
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

// El intercambio de tareas se abre deslizando la fila hacia la izquierda: se monta el diálogo
// directamente para seguir revisando su accesibilidad con los candidatos cargados
function SolicitarCambioModal() {
  return (
    <SwapModal
      visible
      taskTitle={TAREAS[0].title}
      assignment={TAREAS[0].assignments[0]}
      onClose={() => {}}
      onRequested={() => {}}
    />
  );
}

// H32: un turno mío de ayer sin hacer, para la sección ATRASADAS (se abre desde su aviso)
const AYER = dateKey(addDays(new Date(), -1));
const TAREAS_CON_ATRASADA = [
  ...TAREAS,
  {
    id: 't9',
    title: 'Limpiar la nevera',
    points: 10,
    assignments: [asignacion('a9', USER_ID, 'overdue', { due_date: AYER })],
  },
];

// M6: la casa, administrada por quien mira
const CASA = { id: APARTMENT_ID, name: 'Piso Centro', members_count: 3, is_admin: true };

// M11: la hoja de eliminar la cuenta se abre desde Perfil; aquí se pinta sola, abierta
// Con casa: dice también que saldrá de ella, como al abandonarla
function HojaEliminarCuenta() {
  return (
    <DeleteAccountSheet
      visible
      hasPassword
      householdName="Piso Centro"
      onClose={() => undefined}
      onDeleted={() => undefined}
    />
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
      TOUR_STEPS.forEach((_, i) =>
        setTabRect(i, { x: 40 + i * 80, y: 780, width: 60, height: 40 }),
      );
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
      // La nota de delante de la pila (la más reciente) se abre en una vista previa
      await pulsarEtiqueta('Nota de Beto García: Mañana viene el fontanero a las 10');
      await esperarDialogo();
    },
  },
  {
    nombre: 'Inicio · borrar nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // Desde «ver más», en la cuadrícula de todas las notas: la papelera de una nota mía
      await pulsarVerMasDeNotas();
      await screen.findByText('Todas las notas');
      await pulsarEtiqueta('Eliminar nota');
      await screen.findByText('¿Borrar esta nota?');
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
        color: 'terracotta',
        icon: 'heart-outline',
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
      // La «×» de la notificación de delante (la petición de intercambio de Beto): es la última,
      // porque la pila pinta antes las de detrás
      const cerrar = await screen.findAllByLabelText('Descartar notificación');
      fireEvent.click(cerrar[cerrar.length - 1]);
      await waitFor(() => expect(screen.queryByText('Beto quiere cambiar una tarea')).toBeNull());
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
      // Con más de tres notas, «ver más» abre la cuadrícula con todas
      await pulsarVerMasDeNotas();
      await screen.findByText('Todas las notas');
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
  // PA-1703.05: si Google falla al sincronizar, se avisa y el calendario sigue con lo guardado
  {
    nombre: 'Disponibilidad de la casa · Google falla al sincronizar',
    Componente: HouseAvailabilityScreen,
    ruta: '/availability/house',
    respuestas: {
      '/availability/google/sync': () => {
        throw new Error(AVISO_GOOGLE);
      },
      '/availability/apartment/': { members: MIEMBROS },
      '/availability/calendar': { events: EVENTOS },
    },
    esperar: 'Carla Ruiz',
    pasos: async () => {
      await screen.findByText(AVISO_GOOGLE);
    },
  },
  // PA-1703.05: el permiso de Google ha caducado y el servidor lo ha desconectado: se dice
  {
    nombre: 'Disponibilidad de la casa · Google desconectado',
    Componente: HouseAvailabilityScreen,
    ruta: '/availability/house',
    respuestas: {
      '/availability/google/sync': { blocks: [], connected: false },
      '/availability/apartment/': { members: MIEMBROS },
      '/availability/calendar': { events: EVENTOS },
    },
    esperar: 'Carla Ruiz',
    pasos: async () => {
      await screen.findByText(GOOGLE_DESCONECTADO);
    },
  },
  {
    nombre: 'Reparto de la semana',
    Componente: PlanScreen,
    ruta: '/chores/plan',
    respuestas: { '/tasks/plan/preview': REPARTO, '/tasks/plan/validate': REPARTO_VALIDO },
    esperar: 'Puntos tras el reparto',
  },
  {
    nombre: 'Dinero',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { ...GASTOS_RESPUESTAS, '/transactions/': MI_BALANCE },
    // El mensaje del balance solo sale cuando ya se ha leído
    esperar: 'Beto te debe 15,00 €',
  },
  // Auditoría del 12-12: ?notice=__proto__ en el enlace sacaba Object.prototype de la tabla de
  // avisos y la pantalla se quedaba en blanco («Objects are not valid as a React child»)
  {
    nombre: 'Dinero · aviso desconocido en el enlace (?notice=__proto__)',
    Componente: Transactions,
    ruta: '/transactions',
    params: { notice: '__proto__' },
    respuestas: { ...GASTOS_RESPUESTAS, '/transactions/': MI_BALANCE },
    esperar: 'Beto te debe 15,00 €',
  },
  {
    nombre: 'Perfil · aviso desconocido en el enlace (?notice=__proto__)',
    Componente: ProfileScreen,
    ruta: '/profile',
    params: { notice: '__proto__' },
    respuestas: {
      '/users/me': { ...USUARIO, has_password: true, apartments: [] },
      '/apartments': [],
      '/auth/change-email': { pending: null },
    },
    esperar: 'Cerrar sesión',
  },
  {
    nombre: 'Dinero · nuevo gasto',
    Componente: Transactions,
    ruta: '/transactions',
    params: { newExpense: '1' },
    respuestas: {
      ...GASTOS_RESPUESTAS,
      '/transactions/': MI_BALANCE,
      '/apartments/': COMPAÑEROS,
    },
    esperar: 'Carla Ruiz',
  },
  {
    nombre: 'Dinero · saldar cuentas',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: {
      ...GASTOS_RESPUESTAS,
      '/transactions/': MI_BALANCE,
      [`/transactions/${APARTMENT_ID}/settle-up`]: DEUDAS,
    },
    esperar: 'Carla Ruiz',
  },
  {
    nombre: 'Dinero · detalle de un gasto',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { ...GASTOS_RESPUESTAS, '/transactions/': MI_BALANCE },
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
    respuestas: { ...GASTOS_RESPUESTAS, '/transactions/': MI_BALANCE },
    esperar: 'Beto te debe 15,00 €',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await pulsar('Eliminar gasto');
      await screen.findByText('¿Quieres eliminar este gasto?');
    },
  },
  // Auditoría del 16-12: si el borrado fallaba, el motivo salía en un toast pintado debajo del
  // diálogo y no se veía. Ahora sale dentro, y el diálogo sigue abierto para poder cancelar
  {
    nombre: 'Dinero · borrar un gasto que el servidor rechaza',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: {
      ...GASTOS_RESPUESTAS,
      '/expenses/': (metodo: string) => {
        if (metodo !== 'DELETE') return GASTOS_RESPUESTAS['/expenses/'];
        throw new ApiError(GASTO_CON_EX_MIEMBRO, 409);
      },
      '/transactions/': MI_BALANCE,
    },
    esperar: 'Beto te debe 15,00 €',
    pasos: async () => {
      await pulsar('Cena del viernes');
      await pulsar('Eliminar gasto');
      await pulsar('Sí, eliminar');
      const aviso = await screen.findByText(GASTO_CON_EX_MIEMBRO);
      // Dentro del diálogo, no en un toast de la pantalla que queda debajo
      expect(aviso.closest('[aria-label="Eliminar gasto"]')).not.toBeNull();
      expect(screen.getByText('¿Quieres eliminar este gasto?')).toBeTruthy();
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
      expect(jest.mocked(api)).toHaveBeenCalledWith(
        'POST',
        '/transactions/aviso-de-pago-1/confirm',
      );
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
    respuestas: { ...GASTOS_RESPUESTAS },
    esperar: 'Cena del viernes',
  },
  {
    // El filtro por días: la hoja con el calendario
    nombre: 'Movimientos · elegir fechas',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { ...GASTOS_RESPUESTAS },
    esperar: 'Cena del viernes',
    pasos: async () => {
      await pulsar('Fechas');
      await screen.findByText('Ver movimientos');
    },
  },
  {
    nombre: 'Movimientos · detalle de un gasto',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { ...GASTOS_RESPUESTAS },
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
    respuestas: { ...GASTOS_RESPUESTAS, '/apartments/': COMPAÑEROS },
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
    respuestas: { ...GASTOS_RESPUESTAS },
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
      // El número va en una pastilla; el botón lo anuncia en su etiqueta
      await pulsarEtiqueta('Completadas, 1');
      await screen.findByText('Barrer la cocina');
      // WCAG 4.1.2: el botón tiene que anunciar que la sección está desplegada
      expect(estadoDe(screen.getByRole('button', { name: 'Completadas, 1' }))).toBe('true');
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
      // Al tocarla se abre su hoja y se busca otra forma de hacerlo; tampoco enseña «Solicitar
      // cambio» (solo sale en mis tareas)
      await pulsar('Sacar la basura');
      await screen.findByRole('button', { name: /^confirmar/i });
      expect(screen.queryByText('Solicitar cambio')).toBeNull();
      // Un control propio cuyo nombre empiece por la acción (la tarea de la lista también es un
      // botón, y su nombre no cuenta)
      expect(screen.queryAllByRole('button', { name: /^(confirmar|verificar)/i })).not.toHaveLength(
        0,
      );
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
      // WCAG 2.5.1: una pulsación hace lo mismo que deslizarlo (abre el reparto de la semana
      // que se está viendo)
      fireEvent.click(boton);
      await waitFor(() =>
        expect(navegacion().push).toHaveBeenCalledWith(
          expect.objectContaining({ pathname: '/chores/plan' }),
        ),
      );
    },
  },
  {
    nombre: 'Tareas · solicitar cambio',
    Componente: SolicitarCambioModal,
    ruta: '/chores',
    respuestas: {
      ...TAREAS_RESPUESTAS,
      '/tasks/swap-requests/candidates': CANDIDATOS_INTERCAMBIO,
    },
    esperar: () => screen.findByText(/Beto García.*18:00/),
    pasos: esperarDialogo,
  },
  {
    nombre: 'Tareas · solicitudes pendientes',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: {
      ...TAREAS_RESPUESTAS,
      '/tasks/swap-requests': SOLICITUDES_INTERCAMBIO,
    },
    esperar: 'Solicitudes recibidas',
    pasos: async () => {
      // La cabecera anuncia el número de la pastilla
      await screen.findByLabelText('Solicitudes enviadas, 1');
      await pulsar('Limpiar el baño ⇄ Fregar los platos');
      await screen.findByText('Aceptar cambio');
    },
  },
  {
    nombre: 'Tareas · ver ranking',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsar('Ver ranking de la casa');
      expect(navegacion().push).toHaveBeenCalledWith('/ranking');
    },
  },
  {
    nombre: 'Página que no existe',
    Componente: NotFoundScreen,
    ruta: '/no-existe',
    esperar: 'Esta página no existe',
  },
  {
    nombre: 'Ranking',
    Componente: RankingScreen,
    ruta: '/ranking',
    respuestas: { '/points/ranking': RANKING },
    esperar: '45 puntos este mes',
  },
  {
    nombre: 'Ranking · mes anterior',
    Componente: RankingScreen,
    ruta: '/ranking',
    respuestas: { '/points/ranking': RANKING },
    esperar: '45 puntos este mes',
    pasos: async () => {
      // No se muestran puntos acumulados de otros meses, solo los del mes elegido
      expect(screen.queryByText(/98/)).toBeNull();
      await pulsarEtiqueta('Mes anterior');
      await waitFor(() => expect(jest.mocked(api)).toHaveBeenCalledTimes(2));
    },
  },
  {
    nombre: 'Tareas de la casa',
    Componente: HouseChoresScreen,
    ruta: '/chores/tasks',
    respuestas: { '/tasks': TAREAS_DEL_PLAN },
    esperar: 'Regar las plantas',
  },
  {
    nombre: 'Tareas de la casa · detalle',
    Componente: HouseChoresScreen,
    ruta: '/chores/tasks',
    respuestas: { '/tasks': TAREAS_DEL_PLAN },
    esperar: 'Regar las plantas',
    pasos: async () => {
      await pulsar('Regar las plantas');
      await esperarDialogo();
      await screen.findByText('Editar tarea');
    },
  },
  {
    // Crear y editar tarea son una hoja (antes, las páginas /chores/create y /chores/edit)
    nombre: 'Tareas de la casa · nueva tarea',
    Componente: HouseChoresScreen,
    ruta: '/chores/tasks',
    respuestas: { '/tasks': TAREAS_DEL_PLAN },
    esperar: 'Regar las plantas',
    pasos: async () => {
      await pulsarEtiqueta('Añadir tarea');
      await esperarDialogo();
      await screen.findByText('Crear tarea');
      await pulsarEtiqueta('Elegir icono');
      await screen.findByLabelText('Bañera');
      await pulsarEtiqueta('Bañera');
      await pulsarEtiqueta('Categoría: Otras');
      await screen.findByText('Limpieza');
    },
  },
  {
    nombre: 'Tareas de la casa · confirmar borrado',
    Componente: HouseChoresScreen,
    ruta: '/chores/tasks',
    respuestas: { '/tasks': TAREAS_DEL_PLAN },
    esperar: 'Regar las plantas',
    pasos: async () => {
      await pulsar('Regar las plantas');
      await pulsar('Eliminar tarea');
      await esperarDialogo();
      await screen.findByText('Cancelar');
    },
  },
  {
    nombre: 'Preferencias',
    Componente: TaskPreferencesScreen,
    ruta: '/task-preferences',
    respuestas: {
      '/auth/me': USUARIO,
      '/tasks/preferences': PREFERENCIAS_TAREAS,
    },
    esperar: 'Regar las plantas',
  },
  {
    nombre: 'Documentos',
    Componente: DocumentsScreen,
    ruta: '/documents',
    respuestas: { '/documents': DOCUMENTOS },
    esperar: 'Factura de luz',
  },
  {
    nombre: 'Documentos · opciones',
    Componente: DocumentsScreen,
    ruta: '/documents',
    respuestas: { '/documents': DOCUMENTOS },
    esperar: 'Factura de luz',
    pasos: async () => {
      await pulsarEtiqueta('Opciones de Factura de luz');
      await esperarDialogo();
      await screen.findByText('Descargar');
      await screen.findByText('Modificar');
      await screen.findByText('Eliminar');
    },
  },
  {
    nombre: 'Documentos · nuevo documento',
    Componente: DocumentsScreen,
    ruta: '/documents',
    respuestas: { '/documents': DOCUMENTOS },
    esperar: 'Factura de luz',
    pasos: async () => {
      await pulsarEtiqueta('Añadir documento');
      await esperarDialogo();
      await screen.findByText('Nuevo documento');
    },
  },
  {
    nombre: 'Documentos · opciones de uno que subió otro (H39)',
    Componente: DocumentsScreen,
    ruta: '/documents',
    respuestas: {
      '/documents': DOCUMENTOS.map((documento) => ({ ...documento, can_manage: false })),
    },
    esperar: 'Factura de luz',
    pasos: async () => {
      await pulsarEtiqueta('Opciones de Factura de luz');
      await esperarDialogo();
      await screen.findByText('Renombrar');
      expect(screen.queryByText('Eliminar')).toBeNull();
    },
  },
  {
    nombre: 'Política de privacidad',
    Componente: PrivacyScreen,
    ruta: '/privacy',
    // E (auditoría del 16-12): política formal con responsable, contacto y derechos (RGPD art. 13)
    esperar: 'Responsable del tratamiento',
    pasos: async () => {
      await screen.findByText(/escribir a jomis\.hogar@gmail\.com\./);
      await screen.findByText(/Agencia Española de Protección de Datos \(www\.aepd\.es\)/);
      // El botón «Volver» del final hace lo mismo que la flecha de arriba: sin pantalla anterior
      // y con sesión, a Perfil
      await pulsar('Volver');
      expect(navegacion().replace).toHaveBeenCalledWith('/profile');
    },
  },
  {
    nombre: 'Tareas · atrasadas (H32)',
    Componente: ChoresScreen,
    ruta: '/chores',
    // Las atrasadas salen en su día: el aviso «Tarea atrasada» abre el de ayer
    params: { overdueTask: 't9' },
    respuestas: { '/tasks/verifications': [], '/tasks': TAREAS_CON_ATRASADA },
    esperar: 'Entregarla ahora da la mitad de puntos',
  },
  {
    nombre: 'Inicio · aviso de tarea atrasada (H32)',
    Componente: Welcome,
    ruta: '/',
    respuestas: {
      '/auth/me': USUARIO,
      '/notifications': [
        aviso(
          'n9',
          'task_overdue',
          'Tarea atrasada',
          '«Limpiar la nevera» era para el miércoles 9 de diciembre. Si la entregas ahora ganas la mitad de los puntos (5 de 10).',
          't9',
        ),
        ...AVISOS,
      ],
      '/notes': NOTAS,
    },
    esperar: 'Tarea atrasada',
  },
  {
    nombre: 'Miembros',
    Componente: MembersScreen,
    ruta: '/members',
    respuestas: { '/apartments': [CASA], '/apartments/': COMPAÑEROS },
    esperar: 'Piso Centro',
  },
  {
    nombre: 'Miembros · cambiar el nombre de la casa (M6)',
    Componente: MembersScreen,
    ruta: '/members',
    respuestas: { '/apartments': [CASA], '/apartments/': COMPAÑEROS },
    esperar: 'Piso Centro',
    pasos: async () => {
      await pulsar('Cambiar nombre');
      await esperarDialogo();
      await screen.findByText('Guardar nombre');
    },
  },
  {
    nombre: 'Cambiar correo · cambio pendiente (M8)',
    Componente: ChangeEmailScreen,
    ruta: '/change-email',
    respuestas: {
      '/users/me': { has_password: true, email: 'ana@ejemplo.com' },
      '/auth/change-email': {
        pending: { new_email: 'ana.nueva@ejemplo.com', expires_at: '2026-12-11T10:00:00.000Z' },
      },
    },
    esperar: 'Cancelar cambio',
  },
  {
    nombre: 'Tu casa · te han sacado (M10)',
    Componente: Household,
    ruta: '/household',
    respuestas: { '/auth/me': { ...USUARIO, user_apartments: [], removed_from_house: 'Piso Centro' } },
    esperar: 'Entendido',
  },
  {
    nombre: 'Perfil · eliminar mi cuenta (M11)',
    Componente: HojaEliminarCuenta,
    ruta: '/profile',
    esperar: async () => {
      await esperarDialogo();
      await screen.findAllByText('Eliminar mi cuenta');
    },
  },
  {
    nombre: 'Notificaciones · marcar todas como leídas (M5)',
    Componente: NotificationsScreen,
    ruta: '/notifications',
    respuestas: { '/notifications': AVISOS },
    esperar: 'Beto quiere cambiar una tarea',
    pasos: async () => {
      await pulsar('Marcar todas como leídas');
      await screen.findByText('Estás al día');
    },
  },
  {
    nombre: 'Notificaciones',
    Componente: NotificationsScreen,
    ruta: '/notifications',
    respuestas: { '/notifications': AVISOS },
    esperar: 'Beto quiere cambiar una tarea',
  },
  {
    nombre: 'Perfil',
    Componente: ProfileScreen,
    ruta: '/profile',
    respuestas: PERFIL_RESPUESTAS,
    esperar: 'Piso Centro',
    despues: () => setAppLanguage('es'),
  },
  {
    nombre: 'Perfil · selector de idioma',
    Componente: ProfileScreen,
    ruta: '/profile',
    respuestas: PERFIL_RESPUESTAS,
    esperar: 'Piso Centro',
    despues: () => setAppLanguage('es'),
    pasos: async () => {
      await pulsar('Idioma');
      await esperarDialogo();
      await screen.findByText('English');
      await screen.findByText('Euskara');
      await screen.findByText('Valencià');
      await screen.findByText('Polski');
      await screen.findByText('Русский');
      // WCAG 4.1.2: el idioma activo se anuncia como pulsado (aria-pressed)
      expect(estadoDe(screen.getByRole('button', { name: 'Español' }))).toBe('true');
      expect(estadoDe(screen.getByRole('button', { name: 'English' }))).toBe('false');
    },
  },
  {
    nombre: 'Perfil · cambiar idioma a inglés',
    Componente: ProfileScreen,
    ruta: '/profile',
    respuestas: PERFIL_RESPUESTAS,
    esperar: 'Piso Centro',
    despues: () => setAppLanguage('es'),
    pasos: async () => {
      await pulsar('Idioma');
      await esperarDialogo();
      await pulsar('English');
      await screen.findByText('PROFILE');
      expect(jest.mocked(api)).toHaveBeenCalledWith('PATCH', '/users/me', {
        preferred_language: 'en',
      });
    },
  },
  {
    nombre: 'Preferencias · guardar',
    Componente: TaskPreferencesScreen,
    ruta: '/task-preferences',
    respuestas: {
      '/auth/me': USUARIO,
      '/tasks/preferences': PREFERENCIAS_TAREAS,
    },
    esperar: 'Regar las plantas',
    pasos: async () => {
      await pulsar('Prefiero evitar');
      await pulsarEtiqueta('Guardar preferencias');
      await screen.findByText('Preferencias guardadas correctamente');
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
    for (
      let nodo = modal.parentElement;
      nodo && nodo !== document.body;
      nodo = nodo.parentElement
    ) {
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

describe.each([...PANTALLAS, ...CON_ERROR_DEL_SERVIDOR])(
  'RNF-02 · Método 1 · $nombre en la versión web',
  (pantalla) => {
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
      // Puede salir más de una vez (la pila de notas pinta copias a los lados para animar el paso)
      if (typeof esperar === 'string') await screen.findAllByText(esperar);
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
      // En Inicio se aceptan por ahora los hallazgos ya conocidos (ver PENDIENTES_INICIO_AXE)
      const resultado = await axe(
        document.body,
        pantalla.nombre.startsWith('Inicio') ? { rules: PENDIENTES_INICIO_AXE } : undefined,
      );

      // Todo lo que axe ha encontrado, para el informe, también lo que no bloquea
      console.info(
        `[RNF-02 · axe · ${pantalla.nombre}] violaciones: ${resultado.violations.length}\n` +
          resultado.violations
            .map((v) => `${v.id} (${v.impact}): ${v.nodes.length} elemento(s) · ${v.help}`)
            .join('\n'),
      );
      expect(resultado).toHaveNoViolations();
    });
  },
);


// Auditoría del 11-12: con un balance de cinco cifras («+10.070,84») la cifra grande se montaba
// sobre el mensaje de al lado. Ahora encoge (36 px hasta 9.999,99; 28 desde 10.000; 24 desde
// 100.000) y no salta de línea. Que no se monte del todo depende de lo que mida el texto, y jsdom
// no mide: aquí se comprueba el tamaño y la línea; a ojo, que encaje en el móvil
// jsdom no resuelve bien la cascada de react-native-web (el `font: 14px` de su clase base gana al
// tamaño de la clase atómica): se hace aquí, con las reglas que casan con el elemento, en orden, y
// encima el estilo en línea
// Selectores que jsdom no sabe leer (los de Firefox, «::-moz-focus-inner»): no son de este texto
function casa(elemento: HTMLElement, selector: string) {
  try {
    return elemento.matches(selector);
  } catch {
    return false;
  }
}

function estiloFinal(elemento: HTMLElement, propiedad: 'font-size' | 'white-space') {
  const reglas = [...document.styleSheets]
    .flatMap((hoja) => [...hoja.cssRules])
    .filter((regla): regla is CSSStyleRule => 'selectorText' in regla && casa(elemento, (regla as CSSStyleRule).selectorText));
  const valores = [...reglas, elemento].map((origen) => origen.style.getPropertyValue(propiedad));
  return valores.filter(Boolean).at(-1);
}

describe('Dinero · la cifra grande del balance', () => {
  beforeEach(() => {
    mockNavegacion.ruta = '/transactions';
    mockNavegacion.params = {};
    jest.clearAllMocks();
  });

  it.each([
    { monto: 15, esDeudor: false, cifra: '+15,00', tamaño: '36px' },
    { monto: 9999.99, esDeudor: false, cifra: '+9999,99', tamaño: '36px' },
    { monto: 10000, esDeudor: false, cifra: '+10.000,00', tamaño: '28px' },
    { monto: 10070.84, esDeudor: true, cifra: '−10.070,84', tamaño: '28px' },
    { monto: 99999.99, esDeudor: false, cifra: '+99.999,99', tamaño: '28px' },
    { monto: 100000, esDeudor: true, cifra: '−100.000,00', tamaño: '24px' },
    { monto: 1234567.89, esDeudor: false, cifra: '+1.234.567,89', tamaño: '24px' },
  ])('$cifra se pinta a $tamaño y en una sola línea', async ({ monto, esDeudor, cifra, tamaño }) => {
    prepararServidor({
      ...GASTOS_RESPUESTAS,
      '/transactions/': { ...MI_BALANCE, miResumen: { ...MI_BALANCE.miResumen, monto, esDeudor } },
    });
    pintar({ nombre: 'Dinero', Componente: Transactions, ruta: '/transactions', esperar: cifra });

    const texto = await screen.findByText(cifra);

    expect(estiloFinal(texto, 'font-size')).toBe(tamaño);
    expect(estiloFinal(texto, 'white-space')).toBe('nowrap');
  });
});
