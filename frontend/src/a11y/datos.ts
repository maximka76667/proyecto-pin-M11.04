import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { addDays, dateKey, startOfWeek } from '@/lib/week';

// Datos de prueba de las pantallas rediseñadas: lo que contesta el servidor simulado en las
// pruebas de accesibilidad (RNF-02). Los comparten el Método 1 (screens.web.test.tsx, axe en la
// versión web) y el Método 3 (screens.native.test.tsx, rol y nombre en la versión nativa), para
// que las dos revisen las pantallas con los mismos datos.

export const BETO = 'b2b2b2b2-2222-4222-8222-222222222222';
export const hoy = dateKey(new Date());

export const asignacion = (id: string, user_id: string, status: string, extra: object = {}) => ({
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
export const TAREAS = [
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
export const CARLA = 'c3c3c3c3-3333-4333-8333-333333333333';
export const diaDeHoy = (
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
)[new Date().getDay()];
export const MIEMBROS = [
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
export const EVENTOS = [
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
export const MIS_HUECOS = [
  { day_of_week: diaDeHoy, start: '09:00', end: '12:00', label: null },
  { day_of_week: diaDeHoy, start: '18:00', end: '20:00', label: 'Gimnasio' },
];

// Disponibilidad con acciones: al guardar, el servidor devuelve lo que ha recibido. Y otro día de
// la semana que no sea hoy, para cambiar de día
export const DISPONIBILIDAD = {
  '/availability/google/status': { connected: false, configured: true },
  '/availability/me': (metodo: string) =>
    metodo === 'PUT'
      ? {
          blocks: [...MIS_HUECOS, { day_of_week: diaDeHoy, start: '15:00', end: '16:00', label: null }],
        }
      : { blocks: MIS_HUECOS },
};
export const otroDia = diaDeHoy === 'sunday' ? 'Lunes' : 'Domingo';

// Tareas: otro día de esta misma semana (el selector solo enseña la semana de hoy), con el nombre
// que le da el selector, y que no tiene tareas
export const hoyDate = new Date();
export const otroDiaDeLaSemana =
  dateKey(hoyDate) === dateKey(startOfWeek(hoyDate)) ? addDays(hoyDate, 1) : addDays(hoyDate, -1);
export const nombreDelOtroDia = otroDiaDeLaSemana.toLocaleDateString('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
export const TAREAS_RESPUESTAS = {
  '/tasks/verifications': [],
  '/tasks/swap-requests': [],
  '/tasks': TAREAS,
};

export const CANDIDATOS_INTERCAMBIO = [
  {
    id: 'a3',
    user_id: BETO,
    due_date: hoy,
    due_time: '18:00',
    user: { id: BETO, full_name: 'Beto García' },
    task: { id: 't3', title: 'Limpiar el baño' },
  },
];

export const SOLICITUDES_INTERCAMBIO = [
  {
    id: 'sw-rec',
    status: 'pending',
    from_user_id: BETO,
    to_user_id: USER_ID,
    from_user: { id: BETO, full_name: 'Beto García' },
    to_user: { id: USER_ID, full_name: 'Ana López' },
    from_assignment: {
      id: 'a3',
      due_date: hoy,
      due_time: '18:00',
      user: { id: BETO, full_name: 'Beto García' },
      task: { id: 't3', title: 'Limpiar el baño' },
    },
    to_assignment: {
      id: 'a1',
      due_date: hoy,
      due_time: null,
      user: { id: USER_ID, full_name: 'Ana López' },
      task: { id: 't1', title: 'Fregar los platos' },
    },
  },
  {
    id: 'sw-env',
    status: 'pending',
    from_user_id: USER_ID,
    to_user_id: CARLA,
    from_user: { id: USER_ID, full_name: 'Ana López' },
    to_user: { id: CARLA, full_name: 'Carla Ruiz' },
    from_assignment: {
      id: 'a1',
      due_date: hoy,
      due_time: null,
      user: { id: USER_ID, full_name: 'Ana López' },
      task: { id: 't1', title: 'Fregar los platos' },
    },
    to_assignment: {
      id: 'a5',
      due_date: hoy,
      due_time: '20:00',
      user: { id: CARLA, full_name: 'Carla Ruiz' },
      task: { id: 't5', title: 'Poner la lavadora' },
    },
  },
];

// Plan de tareas: con todos los casos de la lista. Una mía, una de Beto, una sin asignar y una ya
// hecha, de categorías y frecuencias distintas
export const tareaDelPlan = (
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
export const TAREAS_DEL_PLAN = [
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

// Reparto de la semana: una tarea para mí, otra para Beto y una que no cabe en los calendarios
const lunes = dateKey(addDays(startOfWeek(new Date()), 7));
const martes = dateKey(addDays(startOfWeek(new Date()), 8));
export const REPARTO = {
  week: { from: lunes, to: dateKey(addDays(startOfWeek(new Date()), 13)) },
  assignments: [
    {
      task_id: 'p1',
      task_title: 'Regar las plantas',
      user_id: USER_ID,
      user_name: 'Ana López',
      date: lunes,
      time: '09:00',
      duration_minutes: 30,
      points: 10,
    },
    {
      task_id: 'p2',
      task_title: 'Limpiar la nevera',
      user_id: BETO,
      user_name: 'Beto García',
      date: martes,
      time: '18:00',
      duration_minutes: 45,
      points: 15,
    },
  ],
  unassigned: [
    {
      task_id: 'p3',
      task_title: 'Cambiar la bombilla',
      days: [martes],
      reason: 'Nadie tiene una hora libre ese día',
    },
  ],
  points: [
    { user_id: USER_ID, user_name: 'Ana López', before: 20, after: 30 },
    { user_id: BETO, user_name: 'Beto García', before: 25, after: 40 },
  ],
};
export const REPARTO_VALIDO = { valid: true, items: [] };

// Movimientos: un gasto mío repartido con Beto, una factura de Beto de la que debo mi parte, un
// ticket mío con dos productos y un pago de Beto para saldar lo que me debía
export const YO = { id: USER_ID, full_name: 'Ana López' };
export const BETO_PERSONA = { id: BETO, full_name: 'Beto García' };
export const gasto = (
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
export const MOVIMIENTOS = [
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

// Lo que contesta el servidor a los gastos (M9): la lista va por páginas (?limit=…) y cada gasto
// se puede pedir suelto (GET /expenses/:id, al editarlo). Se busca por el prefijo más largo
export const GASTOS_RESPUESTAS = {
  // Sirve a Gastos (next_cursor) y a Movimientos (páginas numeradas: tres, para ver la barra)
  '/expenses?': { items: MOVIMIENTOS, next_cursor: null, page: 1, total_pages: 3, total: 45 },
  '/expenses/': MOVIMIENTOS[0],
};

// Dinero: los mismos movimientos y mi balance, que sale de ellos: Beto me debe su parte de la cena
export const MI_BALANCE = {
  miResumen: { esDeudor: false, monto: 15, conceptos: ['Cena del viernes'] },
  mensaje: 'Beto te debe 15,00 €',
};

// Dinero con sus dos tarjetas abiertas. Nuevo gasto lee los compañeros del piso; saldar cuentas
// lee las deudas: Carla me debe y yo debo a Beto. Carla solo sale aquí, así se sabe que la tarjeta
// ya ha cargado (los nombres de los movimientos se repiten en la lista)
export const COMPAÑEROS = [
  { id: USER_ID, full_name: 'Ana López', isCurrentUser: true },
  { id: BETO, full_name: 'Beto García' },
  { id: CARLA, full_name: 'Carla Ruiz' },
];
export const DEUDAS = [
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
export const USUARIO = {
  id: USER_ID,
  email: 'ana@ejemplo.com',
  full_name: 'Ana López',
  is_landlord: false,
  tutorial_completed_at: '2026-11-01T10:00:00.000Z',
  user_apartments: [{ apartment_id: APARTMENT_ID }],
};
export const aviso = (id: string, type: string, title: string, body: string, reference_id: string | null) => ({
  id,
  type,
  title,
  body,
  reference_id,
  is_read: false,
  created_at: `${hoy}T09:00:00.000Z`,
});
export const AVISOS = [
  aviso('n1', 'swap_requested', 'Beto quiere cambiar una tarea', 'Te ofrece Sacar la basura por Fregar los platos', 'sw1'),
  aviso('n2', 'expense_added', 'Nuevo gasto', 'Beto ha añadido Factura de la luz', 'g2'),
  aviso('n3', 'task_due_soon', 'Tarea para hoy', 'Fregar los platos vence hoy', 't1'),
  // Sin tarea a la que ir: al tocarlo se abre su detalle en un diálogo, no otra pantalla
  aviso('n4', 'task_assigned', 'Nueva tarea asignada', 'Te toca regar las plantas', null),
];
export const NOTAS = [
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
export const NUEVA_NOTA = {
  id: 'nota-nueva',
  apartment_id: APARTMENT_ID,
  created_by: USER_ID,
  content: 'Hay pizza en la nevera',
  created_at: `${hoy}T12:00:00.000Z`,
  creator: { full_name: 'Ana López' },
};
export const NOTAS_DE_SOBRA = [
  ...NOTAS,
  { ...NOTAS[1], id: 'nota3', content: 'Pagad el agua antes del viernes' },
  { ...NOTAS[0], id: 'nota4', content: 'Se ha roto la persiana del salón' },
  { ...NOTAS[1], id: 'nota5', content: 'Reunión de piso el domingo' },
];
export const INICIO = { '/auth/me': USUARIO, '/notifications': AVISOS, '/notes': NOTAS };

// Dinero con la tarjeta de saldar cuentas: lo que contesta el servidor, también al avisar de un
// pago (POST …/settle) y al confirmarlo o rechazarlo (POST /transactions/<aviso>/confirm|reject)
export const SALDAR = {
  ...GASTOS_RESPUESTAS,
  '/transactions/': MI_BALANCE,
  [`/transactions/${APARTMENT_ID}/settle-up`]: DEUDAS,
  [`/transactions/${APARTMENT_ID}/settle`]: {},
  '/transactions/aviso-de-pago-1/': {},
};

// Ranking de la casa: tres miembros con distintos puntos mensuales
export const RANKING = {
  month: '2026-12',
  ranking: [
    { user_id: USER_ID, full_name: 'Ana López', isCurrentUser: true, points: 45, total_points: 98, rank: 1 },
    { user_id: BETO, full_name: 'Beto García', isCurrentUser: false, points: 20, total_points: 68, rank: 2 },
    { user_id: CARLA, full_name: 'Carla Ruiz', isCurrentUser: false, points: 0, total_points: 10, rank: 3 },
  ],
};

// Preferencias de tareas: dos tareas con sus preferencias actuales
export const PREFERENCIAS_TAREAS = [
  {
    id: 'p1',
    apartment_id: APARTMENT_ID,
    title: 'Regar las plantas',
    description: 'Dos veces por semana',
    duration_minutes: 15,
    category: 'other',
    priority: 'medium',
    frequency: 'weekly',
    preference: 'prefer',
  },
  {
    id: 'p2',
    apartment_id: APARTMENT_ID,
    title: 'Limpiar el baño',
    description: null,
    duration_minutes: 30,
    category: 'cleaning',
    priority: 'high',
    frequency: 'weekly',
    preference: 'indifferent',
  },
];

// Documentos de la casa: un PDF, una imagen y un enlace de Google
export const DOCUMENTOS = [
  {
    id: 'doc-1',
    apartment_id: APARTMENT_ID,
    name: 'Factura de luz',
    kind: 'file',
    mime_type: 'application/pdf',
    size_bytes: 783 * 1024,
    original_filename: 'factura-luz.pdf',
    url: null,
    created_at: '2026-11-23T10:00:00.000Z',
    updated_at: '2026-11-23T10:00:00.000Z',
    creator: { id: BETO, full_name: 'Beto García' },
    editor: null,
  },
  {
    id: 'doc-2',
    apartment_id: APARTMENT_ID,
    name: 'Contrato de alquiler',
    kind: 'link',
    mime_type: null,
    size_bytes: null,
    original_filename: null,
    url: 'https://docs.google.com/document/d/abc123/edit',
    created_at: '2026-11-21T10:00:00.000Z',
    updated_at: '2026-11-21T10:00:00.000Z',
    creator: { id: USER_ID, full_name: 'Ana López' },
    editor: null,
  },
];

// Perfil de la usuaria con su casa y selector de idioma (UT1030)
export const PERFIL = {
  id: USER_ID,
  full_name: 'Ana López',
  email: 'ana@jomis.test',
  avatar_url: null,
  has_password: true,
  preferred_language: 'es',
  apartments: [
    {
      id: APARTMENT_ID,
      name: 'Piso Centro',
      address: 'Calle Mayor 3, Valencia',
      invite_code: 'ABC123',
    },
  ],
};

export const PERFIL_RESPUESTAS = {
  '/users/me': (metodo: string) =>
    metodo === 'PATCH' ? { ...PERFIL, preferred_language: 'en' } : PERFIL,
  [`/apartments/${APARTMENT_ID}/members`]: COMPAÑEROS,
  '/apartments': [
    {
      id: APARTMENT_ID,
      name: 'Piso Centro',
      address: 'Calle Mayor 3, Valencia',
      members_count: COMPAÑEROS.length,
      is_admin: true,
      admin_id: USER_ID,
    },
  ],
};

