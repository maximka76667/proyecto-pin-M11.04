import type { ComponentType } from 'react';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  fireEvent,
  isHiddenFromAccessibility,
  render,
  screen,
} from '@testing-library/react-native';
// Las reglas de React Native Testing Library para el rol y el nombre que lee el lector de
// pantalla (VoiceOver / TalkBack): las mismas que usan sus consultas *ByRole
import {
  computeAccessibleName,
  getRole,
} from '@testing-library/react-native/dist/helpers/accessibility';
import {
  isHostSwitch,
  isHostTextInput,
} from '@testing-library/react-native/dist/helpers/host-component-names';
import type { TestInstance } from 'test-renderer';

import AvailabilityScreen from '@/app/availability';
import HouseAvailabilityScreen from '@/app/availability/house';
import ChoresScreen from '@/app/chores';
import DocumentsScreen from '@/app/documents';
import NotificationsScreen from '@/app/notifications';
import ProfileScreen from '@/app/profile';
import PlanScreen from '@/app/chores/plan';
import HouseChoresScreen from '@/app/chores/tasks';
import Welcome from '@/app/index';
import RankingScreen from '@/app/ranking';
import TaskPreferencesScreen from '@/app/task-preferences';
import Transactions from '@/app/transactions';
import Movements from '@/app/transactions/movements';
import Tutorial from '@/app/tutorial';
import { BottomNav } from '@/components/bottom-nav';
import { SwapModal } from '@/components/swap-modal';
import { APARTMENT_ID } from '@/constants/dev-session';
import { api } from '@/lib/api';
import { setAppLanguage } from '@/lib/i18n';

import {
  AVISOS,
  CANDIDATOS_INTERCAMBIO,
  COMPAÑEROS,
  INICIO,
  NOTAS_DE_SOBRA,
  PERFIL_RESPUESTAS,
  PREFERENCIAS_TAREAS,
  RANKING,
  SALDAR,
  SOLICITUDES_INTERCAMBIO,
  TAREAS_RESPUESTAS,
  DEUDAS,
  DOCUMENTOS,
  EVENTOS,
  MI_BALANCE,
  MIEMBROS,
  MIS_HUECOS,
  GASTOS_RESPUESTAS,
  NOTAS,
  TAREAS,
  REPARTO,
  REPARTO_VALIDO,
  TAREAS_DEL_PLAN,
  USUARIO,
} from './datos';

// RNF-02 · Método 3: en la versión nativa (iOS, la de jest-expo), cada elemento con el que se
// puede interactuar (botones, enlaces, campos de texto, interruptores) tiene un rol y un nombre
// que el lector de pantalla puede anunciar. No mira colores.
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

// La ruta y los parámetros de la pantalla que se está probando (los lee el expo-router simulado)
const mockNavegacion = { ruta: '/', params: {} as Record<string, string> };

// Los mismos que el Método 1 (screens.web.test.tsx)
jest.mock('@/lib/api', () => {
  const api = jest.fn();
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
    errorMessage: (error: unknown) =>
      error instanceof Error ? error.message : 'Error al conectar',
    // Con sesión iniciada; el usuario sale del servidor simulado (GET /auth/me)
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
    useFocusEffect: (efecto: () => void) => useEffect(efecto, [efecto]),
  };
});

// Los datos (lo que contesta el servidor) son los del Método 1: ./datos.ts

// ─── Pantallas ──────────────────────────────────────────────────────────────────────────

type Pantalla = {
  nombre: string;
  Componente: ComponentType;
  // Ruta de la app (la que devuelve usePathname) y sus parámetros
  ruta: string;
  params?: Record<string, string>;
  // Lo que contesta el servidor: por cada comienzo de ruta, los datos. Una ruta que no esté aquí
  // hace fallar la petición, para que se note
  respuestas?: Record<string, unknown>;
  // Un texto que solo sale cuando la pantalla ya ha cargado sus datos, o una función que espera a
  // lo que haga falta (la barra no tiene texto, solo iconos con etiqueta)
  esperar: string | (() => Promise<unknown>);
  // Lo que se pulsa después de cargar para llegar al estado que se revisa (abrir un diálogo,
  // desplegar una tarea…): así se revisa también lo que solo sale al interactuar
  pasos?: () => Promise<void>;
};

// Pulsa lo que tenga ese texto, como haría el usuario: la pulsación llega al pulsable que lo
// contiene. Si hay varios, el primero
async function pulsar(texto: string) {
  const [elemento] = await screen.findAllByText(texto);
  await fireEvent.press(elemento);
}

// «ver más» de las notas: Inicio tiene dos (avisos y notas) sin número, y el de las notas va el
// segundo
async function pulsarVerMasDeNotas() {
  const elementos = await screen.findAllByText('ver más >');
  const elemento = elementos[elementos.length - 1];
  await fireEvent.press(elemento);
}

// Pulsa lo que tenga esa etiqueta (botones que solo llevan un icono)
async function pulsarEtiqueta(etiqueta: string) {
  const [elemento] = await screen.findAllByLabelText(etiqueta);
  await fireEvent.press(elemento);
}

// Abre el diálogo de confirmación de una acción de la tarjeta de saldar cuentas
async function abrirConfirmacion(fila: string, boton: string, titulo: string) {
  await pulsar(fila);
  await pulsar(boton);
  await screen.findByText(titulo);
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

// Cada pantalla rediseñada, cargada, con los mismos datos que en el Método 1. Una pantalla nueva
// es una entrada más
const PANTALLAS: Pantalla[] = [
  {
    nombre: 'Barra inferior',
    Componente: BottomNav,
    ruta: '/',
    respuestas: { '/auth/me': USUARIO },
    esperar: () => screen.findByLabelText('Inicio'),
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
    nombre: 'Disponibilidad',
    Componente: AvailabilityScreen,
    ruta: '/availability',
    respuestas: {
      '/availability/google/status': { connected: false, configured: true },
      '/availability/me': { blocks: MIS_HUECOS },
    },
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
    nombre: 'Reparto de la semana',
    Componente: PlanScreen,
    ruta: '/chores/plan',
    respuestas: { '/tasks/plan/preview': REPARTO, '/tasks/plan/validate': REPARTO_VALIDO },
    esperar: 'Puntos tras el reparto',
  },
  {
    nombre: 'Ranking',
    Componente: RankingScreen,
    ruta: '/ranking',
    respuestas: { '/points/ranking': RANKING },
    esperar: '45 puntos este mes',
  },
  {
    nombre: 'Tareas de la casa',
    Componente: HouseChoresScreen,
    ruta: '/chores/tasks',
    respuestas: { '/tasks': TAREAS_DEL_PLAN },
    esperar: 'Regar las plantas',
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
  },
  {
    nombre: 'Perfil · selector de idioma',
    Componente: ProfileScreen,
    ruta: '/profile',
    respuestas: PERFIL_RESPUESTAS,
    esperar: 'Piso Centro',
    pasos: async () => {
      await pulsar('Idioma');
      await screen.findByText('English');
      await screen.findByText('Euskara');
      await screen.findByText('Valencià');
      await screen.findByText('Polski');
      await screen.findByText('Русский');
    },
  },
  {
    nombre: 'Dinero',
    Componente: Transactions,
    ruta: '/transactions',
    respuestas: { ...GASTOS_RESPUESTAS, '/transactions/': MI_BALANCE },
    esperar: 'Beto te debe 15,00 €',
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
    nombre: 'Movimientos',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { ...GASTOS_RESPUESTAS },
    esperar: 'Cena del viernes',
  },
  {
    nombre: 'Tutorial',
    Componente: Tutorial,
    ruta: '/tutorial',
    esperar: 'Organiza tu casa.',
  },

  // ── Lo que sale al interactuar: diálogos, tarjetas desplegadas, formularios ──
  {
    nombre: 'Inicio · nueva nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: INICIO,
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
    respuestas: INICIO,
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // La nota de delante de la pila (la más reciente) se abre en una vista previa
      await pulsarEtiqueta('Nota de Beto García: Mañana viene el fontanero a las 10');
      await screen.findByLabelText('Cerrar vista previa');
    },
  },
  {
    nombre: 'Inicio · borrar nota',
    Componente: Welcome,
    ruta: '/',
    respuestas: INICIO,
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
    nombre: 'Inicio · todas las notas',
    Componente: Welcome,
    ruta: '/',
    respuestas: { ...INICIO, '/notes': NOTAS_DE_SOBRA },
    esperar: 'Mañana viene el fontanero a las 10',
    pasos: async () => {
      // Con más de tres notas, «ver más» abre la cuadrícula con todas
      await pulsarVerMasDeNotas();
      await screen.findByText('Todas las notas');
    },
  },
  {
    nombre: 'Tareas · completadas',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsarEtiqueta('Completadas, 1');
      await screen.findByText('Barrer la cocina');
    },
  },
  {
    nombre: 'Tareas · tarea por verificar desplegada',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsar('Sacar la basura');
      await screen.findByRole('button', { name: 'Confirmar' });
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
      await pulsar('Limpiar el baño ⇄ Fregar los platos');
      await screen.findByText('Aceptar cambio');
    },
  },
  {
    nombre: 'Tareas · rechazar tarea',
    Componente: ChoresScreen,
    ruta: '/chores',
    respuestas: TAREAS_RESPUESTAS,
    esperar: 'Fregar los platos',
    pasos: async () => {
      await pulsar('Sacar la basura');
      // El botón: detrás de la fila hay también un texto «Rechazar» (el que se ve al deslizar)
      await fireEvent.press(await screen.findByRole('button', { name: 'Rechazar' }));
      await screen.findByText('Rechazar tarea');
    },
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
  {
    nombre: 'Dinero · avisar de un pago',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: SALDAR,
    esperar: 'Carla Ruiz',
    pasos: () => abrirConfirmacion('10,00 €', 'He realizado el pago', '¿Has realizado el pago?'),
  },
  {
    nombre: 'Dinero · confirmar un pago recibido',
    Componente: Transactions,
    ruta: '/transactions',
    params: { settleUp: '1' },
    respuestas: SALDAR,
    esperar: 'Carla Ruiz',
    pasos: () =>
      abrirConfirmacion(
        '5,00 €',
        'Confirmar pago recibido',
        '¿Confirmas que has recibido el pago?',
      ),
  },
  {
    nombre: 'Movimientos · detalle de un gasto',
    Componente: Movements,
    ruta: '/transactions/movements',
    respuestas: { ...GASTOS_RESPUESTAS },
    esperar: 'Cena del viernes',
    pasos: async () => {
      await pulsar('Cena del viernes');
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
];

// ─── Ayudas ─────────────────────────────────────────────────────────────────────────────

function prepararServidor(respuestas: Record<string, unknown> = {}) {
  const prefijos = Object.keys(respuestas).sort((a, b) => b.length - a.length);
  jest.mocked(api).mockImplementation(async (metodo: string, ruta: string) => {
    const prefijo = prefijos.find((p) => ruta.startsWith(p));
    if (prefijo === undefined) throw new Error(`Ruta no prevista en la prueba: ${ruta}`);
    const respuesta = respuestas[prefijo];
    return typeof respuesta === 'function' ? respuesta(metodo, ruta) : respuesta;
  });
}

const esPulsable = (elemento: TestInstance) => typeof elemento.props.onClick === 'function';

// El nombre que leerá el lector de pantalla, sin los caracteres de las fuentes de iconos
// (@expo/vector-icons pinta cada icono como un carácter de uso privado de Unicode): no son
// palabras y el lector no sabe leerlos, así que un botón que solo lleva un icono no tiene nombre
const USO_PRIVADO = /[-\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu;
const nombreDe = (elemento: TestInstance) =>
  (computeAccessibleName(elemento) ?? '').replace(USO_PRIVADO, '').replace(/\s+/g, ' ').trim();

// Lo que no cumple, en una línea por elemento, para saber cuál es al leer el fallo
function problemasDe(elemento: TestInstance): string[] {
  const problemas: string[] = [];
  const pulsable = esPulsable(elemento);
  const rol = getRole(elemento);
  const nombre = nombreDe(elemento);
  if (pulsable && elemento.props.accessible === false)
    problemas.push('no lo alcanza el lector de pantalla (accessible={false})');
  if (pulsable && rol === 'none') problemas.push('sin rol');
  if (!nombre) problemas.push('sin nombre');
  return problemas;
}

// Una descripción del elemento para el mensaje: su tipo, su nombre (sin iconos) y su rol
function describir(elemento: TestInstance): string {
  const nombre = nombreDe(elemento);
  const rol = getRole(elemento);
  const tipo = isHostTextInput(elemento)
    ? 'campo de texto'
    : isHostSwitch(elemento)
      ? 'interruptor'
      : 'pulsable';
  return `${tipo} «${nombre || '(sin nombre)'}» rol=${rol}`;
}

// Hallazgos conocidos de Inicio que se aceptan por ahora (decisión del equipo): las tarjetas de
// notificación pulsables sin rol, con la «×» dentro; las muestras de color y dibujo de «Nueva
// nota»; los botones de cerrar de la vista previa de una nota; y la cuadrícula de «ver más», con la papelera dentro de cada nota
const PENDIENTES_INICIO = [
  /Descartar notificación/,
  /«(Beto quiere cambiar una tarea|Aceptar cambio|Rechazar cambio)» rol=none/,
  /«Color (Lila|Azul|Coral|Dorado)» rol=none/,
  /«(Corazón|Comida|Visita|Aviso|Compra|Cena|Basura|Limpieza|Idea|Sin dibujo)» rol=none/,
  /«Hace [^»]*» rol=none/,
  /«(Eliminar nota|Añadir nueva nota)» rol=none/,
  /«(Cerrar vista previa|Cerrar)» rol=none/,
];

// Quita de los fallos los hallazgos ya conocidos de la pantalla
function sinPendientes(nombre: string, fallos: string[]) {
  if (!nombre.startsWith('Inicio')) return fallos;
  return fallos.filter((fallo) => !PENDIENTES_INICIO.some((patron) => patron.test(fallo)));
}

// ─── Pruebas ────────────────────────────────────────────────────────────────────────────

describe.each(PANTALLAS)('RNF-02 · Método 3 · $nombre en la versión nativa', (pantalla) => {
  beforeEach(() => {
    setAppLanguage('es');
    mockNavegacion.ruta = pantalla.ruta;
    mockNavegacion.params = pantalla.params ?? {};
    jest.clearAllMocks();
    prepararServidor(pantalla.respuestas);
  });

  // Pinta la pantalla, espera a que cargue, da los pasos y devuelve lo interactivo que el lector
  // de pantalla puede alcanzar
  async function abrir() {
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
    if (typeof pantalla.esperar === 'string') await screen.findAllByText(pantalla.esperar);
    else await pantalla.esperar();
    await pantalla.pasos?.();

    const interactivos = (
      screen.root?.queryAll(
        (elemento) => esPulsable(elemento) || isHostTextInput(elemento) || isHostSwitch(elemento),
      ) ?? []
    ).filter((elemento) => !isHiddenFromAccessibility(elemento));

    // Que se haya encontrado algo: si no, la prueba pasaría sin revisar nada
    expect(interactivos.length).toBeGreaterThan(0);
    return interactivos;
  }

  it('cada elemento interactivo tiene rol y nombre para el lector de pantalla', async () => {
    const interactivos = await abrir();

    const fallos = interactivos
      .map((elemento) => ({ elemento, problemas: problemasDe(elemento) }))
      .filter(({ problemas }) => problemas.length > 0)
      .map(({ elemento, problemas }) => `${describir(elemento)}: ${problemas.join(', ')}`);
    expect(sinPendientes(pantalla.nombre, fallos)).toEqual([]);
  });

  // Un pulsable dentro de otro (un fondo de diálogo pulsable que envuelve la tarjeta, una fila
  // pulsable con botones dentro): en iOS el de fuera se vuelve un solo elemento para VoiceOver y
  // los de dentro no se pueden alcanzar uno a uno. El fondo que cierra va AL LADO de la tarjeta,
  // no alrededor (ver SKILL.md, «pulsables anidados»)
  it('ningún pulsable está dentro de otro pulsable', async () => {
    const interactivos = await abrir();

    const fallos = interactivos.filter(esPulsable).flatMap((elemento) => {
      for (let padre = elemento.parent; padre; padre = padre.parent) {
        if (esPulsable(padre) && !isHiddenFromAccessibility(padre)) {
          return [`${describir(elemento)} está dentro de ${describir(padre)}`];
        }
      }
      return [];
    });
    expect(sinPendientes(pantalla.nombre, fallos)).toEqual([]);
  });
});
