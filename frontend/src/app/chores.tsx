import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast, useToast } from '@/components/toast';
import { HoverPressable } from '@/components/hover-pressable';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { NotchedCard } from '@/components/notched-card';
import { RejectModal } from '@/components/reject-modal';
import { SlideButton } from '@/components/slide-button';
import { SwapModal, formatSwapSlot } from '@/components/swap-modal';
import { SwipeRow } from '@/components/swipe-row';
import { WeekPicker } from '@/components/week-picker';
import { CONFIRM_TRAIL, GREEN_TRAIL, REJECT_TRAIL } from '@/components/trail-fill';
import {
  TaskSheet,
  sheetAssignments,
  type SheetAction,
  type SheetAssignment,
  type SheetRow,
} from '@/components/chore-sheet';
import { DeleteChoreDialog } from '@/components/delete-chore-dialog';
import { TaskFormSheet, type ChoreCategory, type TaskFormTarget } from '@/components/chore-form';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { ChoreColors, TextOnColor } from '@/constants/theme';
import { GlassCircle } from '@/components/glass-circle';
import { api, errorMessage } from '@/lib/api';
import { useCachedQuery } from '@/lib/query-cache';
import { addDays, dateKey, startOfWeek } from '@/lib/week';
import { BottomNavSpacer } from '@/components/bottom-nav';

const FONT = 'Aspekta';
const REASSIGN_WIDTH = 145;
const REASSIGN_HEIGHT = 35;
// Hasta qué fracción del ancho de la tarjeta puede llegar el botón (con su estela) al deslizarse
const REASSIGN_COVER = 0.7;
// Lo que se desplaza hacia arriba y a la izquierda una tarjeta de configuración al pasar el ratón
// (o al pulsarla), y lo que tarda
const CARD_SHIFT = 6;
const CARD_HOVER_MS = 160;
// Efecto cristal del círculo de la flecha: un relleno blanco muy transparente y un borde fino y
// claro (más un brillo por arriba y una sombra suave, en el estilo del círculo)
// Grosor de la barra de progreso de la tarjeta de estado
const BAR_HEIGHT = 14;
// Margen de la barra por la izquierda y por la derecha, el mismo en los dos lados
const BAR_SIDE_INSET = 16;
// Color de las tareas de otras personas: el rosa lila de las casillas de disponibilidad. La
// etiqueta del caso «la verifica otra persona» es una versión más oscura
const OTHER_FILL = C.tones.maintenance.border;
const OTHER_DEEP = ChoreColors.otherDeep;
// Margen lateral de los textos de la tarjeta de estado (20, como en el diseño): el título y el
// mensaje a la izquierda, el porcentaje a la derecha. El mensaje va abajo, a la altura del botón
const STATUS_INSET = 20;
// Redondeo de las esquinas de fuera de la tarjeta de estado. Menor que el margen de los textos,
// para que ninguno quede dentro de una curva
const STATUS_CORNER = 20;
// Lo que se reserva a la derecha para el porcentaje (lo que ocupa «100%», su margen y un respiro)
const STATUS_PERCENT_WIDTH = 120;
// Margen de arriba del título. Su caja de texto ya deja unos 5 px vacíos sobre las letras, así
// que 14 se ve como 20, igual que los lados
const STATUS_TOP = 14;
// Margen lateral de la pantalla
const PAGE_PADDING = 20;
// Una tarea que su dueño ya ha hecho cuenta como hecha, aunque falte que la verifiquen
const DONE = ['completed', 'waiting_verification'];

type Assignment = {
  id: string;
  user_id: string;
  status: string;
  due_date: string;
  due_time: string | null;
  // Quién tiene que verificarla, si está esperando verificación
  verifier_id: string | null;
  // Por qué te la devolvieron al verificarla, si la rechazaron
  rejection_reason?: string | null;
  user: { full_name: string };
};
type Task = {
  id: string;
  title: string;
  description?: string | null;
  points?: number;
  frequency?: string;
  category?: ChoreCategory;
  duration_minutes?: number;
  assignments: Assignment[];
};
type Row = { task: Task; assignment: Assignment };

type SwapAssignment = {
  id: string;
  due_date: string;
  due_time: string | null;
  user: { id: string; full_name: string };
  task: { id: string; title: string };
};

type SwapRequest = {
  id: string;
  status: 'pending' | 'completed';
  from_user_id: string;
  to_user_id: string;
  from_user: { id: string; full_name: string };
  to_user: { id: string; full_name: string };
  from_assignment: SwapAssignment;
  to_assignment: SwapAssignment;
  // Pedido con «Ignorar el calendario»
  ignore_calendar?: boolean;
};

// El mensaje de estado en tres trozos: lo de antes, la palabra que se resalta (el número de tareas
// que faltan) y lo de después
type MessageParts = [before: string, highlight: string, after: string];

// Lo que queda por hacer, con el número en cifras para leerlo de un vistazo
function missingParts(total: number, missing: number): MessageParts {
  // Nada asignado: lo que toca es repartir
  if (total === 0) return ['Reparte las ', 'tareas', ' de la semana'];
  // Todo hecho
  if (missing === 0) return ['¡Semana ', 'completada', '!'];
  if (missing === 1) return ['Queda ', '1', ' tarea más'];
  return ['Quedan ', String(missing), ' tareas más'];
}

// Tareas en la caché (lib/query-cache.ts): Inicio las precarga para que al pulsar la pestaña ya
// estén. Pedir antes las verificaciones pendientes hace que el servidor pase a otra persona las que
// han caducado, así que se hace antes de leer las tareas (si falla, se sigue igual)
export const tasksKey = () => `tasks:${APARTMENT_ID}`;
const fetchTasks = (apartmentId = APARTMENT_ID) =>
  api('GET', `/tasks?apartment_id=${encodeURIComponent(apartmentId)}`) as Promise<Task[]>;
const swapsKey = () => `task-swaps:${APARTMENT_ID}`;
const fetchSwaps = (apartmentId = APARTMENT_ID) =>
  api('GET', `/tasks/swap-requests?apartment_id=${encodeURIComponent(apartmentId)}`)
    .then((data) => (Array.isArray(data) ? (data as SwapRequest[]) : []))
    .catch(() => [] as SwapRequest[]);
export async function loadTasks(): Promise<Task[]> {
  // La casa se toma al empezar: si la sesión cambia mientras tanto, no se piden las de otra
  const apartmentId = APARTMENT_ID;
  try {
    await api('GET', `/tasks/verifications?apartment_id=${encodeURIComponent(apartmentId)}`);
  } catch {
    // Es solo para poner al día los verificadores
  }
  return fetchTasks(apartmentId);
}

export default function ChoresScreen() {
  const today = new Date();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [selectedDay, setSelectedDay] = useState(() => dateKey(today));
  // Al instante si ya se cargaron antes; se vuelven a pedir por detrás cada vez que se abre
  const tasksQuery = useCachedQuery(tasksKey(), loadTasks);
  const swapsQuery = useCachedQuery(swapsKey(), fetchSwaps);
  const tasks = tasksQuery.data ?? [];
  const swapRequests = swapsQuery.data ?? [];
  const loading = tasksQuery.loading;
  const [reloadError, setReloadError] = useState('');
  const error = reloadError || (tasksQuery.error ? errorMessage(tasksQuery.error) : '');
  const toast = useToast();
  // Al volver de aplicar el reparto de la semana: cuántas tareas se han asignado
  // Desde un aviso de una tarea (taskId) se abre su hoja
  const { planned, taskId } = useLocalSearchParams<{ planned?: string; taskId?: string }>();
  const plannedText = planned
    ? `Reparto aplicado: ${planned} ${planned === '1' ? 'tarea asignada' : 'tareas asignadas'}.`
    : '';
  // Mientras se envía una acción, no se admite otra
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [rejectError, setRejectError] = useState('');
  const [swapTarget, setSwapTarget] = useState<Row | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  // Al recargar arrastrando hacia abajo
  const [refreshing, setRefreshing] = useState(false);
  // La hoja abierta: el id de la asignación, o «swap-<id>» para una solicitud de intercambio
  const [sheetId, setSheetId] = useState<string | null>(null);
  // Eliminar la tarea entera o solo una de sus asignaciones (desde la hoja)
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [assignmentToDelete, setAssignmentToDelete] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const confirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (assignmentToDelete) {
        await api(
          'DELETE',
          `/tasks/assignments/${encodeURIComponent(assignmentToDelete.assignment.id)}`,
        );
        setAssignmentToDelete(null);
        toast.show('Asignación eliminada. La tarea se conserva.');
      } else if (taskToDelete) {
        await api('DELETE', `/tasks/${encodeURIComponent(taskToDelete.id)}`);
        setTaskToDelete(null);
        toast.show('Tarea eliminada correctamente.');
      }
      await reloadTasks();
    } catch (e) {
      setDeleteError(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  };

  // Hoja de editar tarea (desde el detalle)
  const [formTarget, setFormTarget] = useState<TaskFormTarget | null>(null);

  // Tras una acción o al recargar arrastrando: solo las tareas, sin tapar la lista con la carga
  const reloadTasks = async () => {
    setReloadError('');
    try {
      const [freshTasks, freshSwaps] = await Promise.all([fetchTasks(), fetchSwaps()]);
      tasksQuery.setData(() => freshTasks);
      swapsQuery.setData(() => freshSwaps);
    } catch (e) {
      setReloadError(errorMessage(e));
    }
  };

  // Respuesta al instante: la tarjeta cambia de estado antes de que conteste el servidor. Devuelve
  // cómo estaba, para dejarla igual si falla. El estado final llega después con reloadTasks()
  const setStatusNow = (assignmentId: string, status: string) => {
    const before = tasksQuery.data;
    tasksQuery.setData((current = []) =>
      current.map((task) => ({
        ...task,
        assignments: task.assignments.map((item) =>
          item.id === assignmentId ? { ...item, status } : item,
        ),
      })),
    );
    return () => {
      if (before) tasksQuery.setData(() => before);
    };
  };

  function changeWeek(amount: number) {
    const next = addDays(weekStart, amount * 7);
    setWeekStart(next);
    setSelectedDay(dateKey(next));
  }

  // Las asignaciones rechazadas no cuentan: ya no son de nadie
  const rows = tasks
    .flatMap((task) => task.assignments.map((assignment) => ({ task, assignment })))
    .filter(({ assignment }) => assignment.status !== 'rejected');
  const names = new Map(
    rows.map(({ assignment }) => [assignment.user_id, assignment.user.full_name]),
  );
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => dateKey(addDays(weekStart, i))));
  const weekRows = rows.filter(({ assignment }) => weekKeys.has(dateKey(assignment.due_date)));
  const doneCount = weekRows.filter(({ assignment }) => DONE.includes(assignment.status)).length;
  const totalCount = weekRows.length;
  const missing = totalCount - doneCount;
  const percent = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  const dayRows = rows.filter(({ assignment }) => dateKey(assignment.due_date) === selectedDay);

  // Reasignar abre el reparto de la semana que se está viendo (si ya pasó, Reparto empieza en
  // la actual). Solo cambia al cambiar de semana: si cambiara en cada pintado, el botón
  // deslizable reharía su gesto mientras se arrastra
  const weekParam = dateKey(weekStart);
  const openPlan = useCallback(
    () => router.push({ pathname: '/chores/plan', params: { week: weekParam } }),
    [weekParam],
  );

  // Recargar arrastrando hacia abajo: vuelve a pedir las tareas sin tapar la lista con la carga
  const onRefresh = async () => {
    setRefreshing(true);
    await reloadTasks();
    setRefreshing(false);
  };

  // Marcar como hecha una tarea mía: si hay más gente en la casa, otra persona elegida al azar
  // tiene que verificarla antes de que cuente; si vives solo, se completa directamente
  const markDone = async ({ task, assignment }: Row) => {
    if (busy) return;
    setBusy(true);
    // Sale ya como hecha, a la espera de verificar; si vives solo, el servidor la da por completada
    const undo = setStatusNow(assignment.id, 'waiting_verification');
    try {
      const result = (await api(
        'POST',
        `/tasks/assignments/${encodeURIComponent(assignment.id)}/submit`,
      )) as { status: string; verifier: { full_name: string } | null };
      toast.show(
        result.status === 'completed'
          ? `¡Hecho! Has ganado ${task.points ?? 0} puntos.`
          : `Enviada a verificar a ${result.verifier?.full_name ?? 'un compañero'}. Ganarás los puntos cuando la confirme.`,
      );
      await reloadTasks();
    } catch (e) {
      undo();
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  // Confirmar la tarea de otra persona que me toca verificar
  const approve = async ({ task, assignment }: Row) => {
    if (busy) return;
    setBusy(true);
    const undo = setStatusNow(assignment.id, 'completed');
    try {
      await api('POST', `/tasks/assignments/${encodeURIComponent(assignment.id)}/verify`);
      toast.show(`Tarea confirmada: ${assignment.user.full_name} gana ${task.points ?? 0} puntos.`);
      await reloadTasks();
    } catch (e) {
      undo();
      toast.show(errorMessage(e), 'error');
      // Si ya no me toca a mí (caducó y pasó a otra persona), se actualiza la lista
      void reloadTasks();
    } finally {
      setBusy(false);
    }
  };

  // Rechazarla, con el motivo que se ha escrito en la ventana
  const reject = async (reason: string) => {
    if (!rejecting || busy) return;
    setBusy(true);
    setRejectError('');
    try {
      await api(
        'POST',
        `/tasks/assignments/${encodeURIComponent(rejecting.assignment.id)}/reject`,
        { reason },
      );
      setRejecting(null);
      toast.show('Tarea rechazada. Le hemos enviado tu motivo.');
      await reloadTasks();
    } catch (e) {
      setRejectError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Responder o cancelar una petición de intercambio pendiente
  const respondSwap = async (request: SwapRequest, action: 'accept' | 'reject' | 'cancel') => {
    if (busy) return;
    setBusy(true);
    try {
      if (action === 'cancel') {
        await api('DELETE', `/tasks/swap-requests/${encodeURIComponent(request.id)}`);
        toast.show('Solicitud de intercambio cancelada.');
      } else {
        await api('POST', `/tasks/swap-requests/${encodeURIComponent(request.id)}/${action}`);
        toast.show(
          action === 'accept'
            ? 'Intercambio aceptado. Tareas reasignadas.'
            : 'Solicitud de intercambio rechazada.',
        );
      }
      await reloadTasks();
    } catch (e) {
      toast.show(errorMessage(e), 'error');
      void reloadTasks();
    } finally {
      setBusy(false);
    }
  };

  // Las solicitudes pendientes: desaparecen en cuanto se aceptan, rechazan o cancelan
  const pendingSwaps = swapRequests.filter(
    (request) =>
      request.status === 'pending' &&
      Boolean(request.from_assignment) &&
      Boolean(request.to_assignment),
  );
  const receivedSwaps = pendingSwaps.filter((request) => request.to_user_id === USER_ID);
  const sentSwaps = pendingSwaps.filter((request) => request.from_user_id === USER_ID);
  // Mientras la solicitud enviada siga pendiente, la tarea se muestra en «Solicitudes de intercambio»
  // y no se repite en «Te toca a ti»
  const sentSwapAssignmentIds = new Set(sentSwaps.map((request) => request.from_assignment.id));
  // En la lista, cada solicitud sale solo el día de MI tarea: la que me piden si la he recibido,
  // la que ofrezco si la he enviado. El número del botón «Intercambios» sigue contándolas todas
  const onSelectedDay = (assignment: SwapAssignment) =>
    dateKey(assignment.due_date) === selectedDay;
  const dayReceivedSwaps = receivedSwaps.filter((request) => onSelectedDay(request.to_assignment));
  const daySentSwaps = sentSwaps.filter((request) => onSelectedDay(request.from_assignment));

  // Las tareas del día, agrupadas por quién tiene que hacer algo ahora
  const withKind = dayRows.map((row) => ({ row, kind: taskKind(row.assignment, USER_ID) }));
  const toDo = withKind
    .filter(
      ({ row, kind }) =>
        kind === 'toVerify' || (kind === 'mine' && !sentSwapAssignmentIds.has(row.assignment.id)),
    )
    // Lo que me piden verificar, primero
    .sort((a, b) => Number(b.kind === 'toVerify') - Number(a.kind === 'toVerify'))
    .map(({ row }) => row);
  const waiting = withKind
    .filter(({ kind }) => kind === 'mineVerifying' || kind === 'otherVerifying')
    .map(({ row }) => row);
  const house = withKind.filter(({ kind }) => kind === 'other').map(({ row }) => row);
  const completed = withKind
    .filter(({ kind }) => kind === 'mineDone' || kind === 'otherDone')
    .map(({ row }) => row);

  // Una fila de la lista. Las mías por hacer se marcan como hechas deslizando a la derecha y se
  // piden cambiar a la izquierda (si no hay ya una solicitud), y las que me toca verificar se
  // confirman a la derecha y se rechazan a la izquierda
  const renderRow = (row: Row, hint = false) => {
    const kind = taskKind(row.assignment, USER_ID);
    // Tocarla abre su hoja, con las mismas acciones que los gestos (RNF-02, hallazgo 18; WCAG
    // 2.5.1). Deslizar sigue funcionando igual
    const pill = (
      <TaskPill
        assignment={row.assignment}
        task={row.task}
        names={names}
        dueToday={dateKey(row.assignment.due_date) === dateKey(today)}
        swapPending={sentSwapAssignmentIds.has(row.assignment.id)}
        onOpen={() => setSheetId(row.assignment.id)}
      />
    );
    if (kind === 'mine') {
      const points = typeof row.task.points === 'number' ? ` · +${row.task.points} pts` : '';
      return (
        <SwipeRow
          key={row.assignment.id}
          hint={hint}
          disabled={busy}
          right={{
            label: `Hecha${points}`,
            armedLabel: 'Suelta para marcarla',
            busyLabel: 'Marcando…',
            trail: CONFIRM_TRAIL,
          }}
          left={
            sentSwapAssignmentIds.has(row.assignment.id)
              ? undefined
              : { label: 'Cambiar', armedLabel: 'Suelta para pedir cambio', trail: GREEN_TRAIL }
          }
          onRight={() => markDone(row)}
          onLeft={() => setSwapTarget(row)}>
          {pill}
        </SwipeRow>
      );
    }
    if (kind === 'toVerify') {
      return (
        <SwipeRow
          key={row.assignment.id}
          hint={hint}
          disabled={busy}
          right={{
            label: 'Confirmar',
            armedLabel: 'Suelta para confirmar',
            busyLabel: 'Confirmando…',
            trail: CONFIRM_TRAIL,
          }}
          left={{
            label: 'Rechazar',
            armedLabel: 'Suelta para rechazar',
            trail: REJECT_TRAIL,
          }}
          onRight={() => approve(row)}
          onLeft={() => {
            setRejectError('');
            setRejecting(row);
          }}>
          {pill}
        </SwipeRow>
      );
    }
    return <View key={row.assignment.id}>{pill}</View>;
  };

  // Lo que enseña la hoja abierta. Cada acción cierra la hoja y hace lo mismo que su gesto
  // Al llegar desde un aviso de una tarea, la asignación que más te importa de esa tarea: la que
  // te toca verificar, luego la tuya pendiente, luego cualquiera sin terminar
  const linkedId = (() => {
    if (!taskId || sheetId) return null;
    const ofTask = rows.filter(({ task }) => task.id === taskId);
    const kinds = ofTask.map((row) => ({ row, kind: taskKind(row.assignment, USER_ID) }));
    const pick =
      kinds.find(({ kind }) => kind === 'toVerify') ??
      kinds.find(({ kind }) => kind === 'mine') ??
      kinds.find(({ kind }) => kind !== 'mineDone' && kind !== 'otherDone') ??
      kinds[0];
    return pick?.row.assignment.id ?? null;
  })();
  const openId = sheetId ?? linkedId;
  const sheetRow = rows.find(({ assignment }) => assignment.id === openId) ?? null;
  // Si tengo una solicitud de intercambio pendiente para esta tarea, se puede cancelar desde aquí
  const sheetSentSwap = sheetRow
    ? sentSwaps.find((request) => request.from_assignment.id === sheetRow.assignment.id)
    : undefined;
  const sheetSwap = sheetId?.startsWith('swap-')
    ? (pendingSwaps.find((request) => `swap-${request.id}` === sheetId) ?? null)
    : null;
  const closeSheet = () => {
    setSheetId(null);
    if (taskId) router.setParams({ taskId: undefined });
  };
  const then = (action: () => void) => () => {
    closeSheet();
    action();
  };
  const sheet = sheetRow
    ? taskSheet(sheetRow, names, {
        markDone: then(() => void markDone(sheetRow)),
        requestSwap: then(() => setSwapTarget(sheetRow)),
        approve: then(() => void approve(sheetRow)),
        reject: then(() => {
          setRejectError('');
          setRejecting(sheetRow);
        }),
        edit: then(() => setFormTarget({ mode: 'edit', taskId: sheetRow.task.id })),
        deleteTask: then(() => {
          setDeleteError('');
          setTaskToDelete(sheetRow.task);
        }),
        deleteAssignment: (assignmentId) => {
          const assignment = sheetRow.task.assignments.find(({ id }) => id === assignmentId);
          if (!assignment) return;
          closeSheet();
          setDeleteError('');
          setAssignmentToDelete({ task: sheetRow.task, assignment });
        },
        cancelSwap: sheetSentSwap
          ? then(() => void respondSwap(sheetSentSwap, 'cancel'))
          : undefined,
        busy,
      })
    : sheetSwap
      ? swapSheet(sheetSwap, {
          accept: then(() => void respondSwap(sheetSwap, 'accept')),
          reject: then(() => void respondSwap(sheetSwap, 'reject')),
          cancel: then(() => void respondSwap(sheetSwap, 'cancel')),
          busy,
        })
      : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>TAREAS</Text>
            {/* Las solicitudes y el historial de intercambios; el número, las que esperan respuesta */}
            <HoverPressable
              accessibilityRole="button"
              accessibilityLabel={
                receivedSwaps.length > 0
                  ? `Intercambios, ${receivedSwaps.length} por responder`
                  : 'Intercambios'
              }
              onPress={() => router.push('/chores/swaps')}
              style={({ pressed, hovered }) => [
                styles.swapsButton,
                hovered && styles.swapsButtonHover,
                pressed && styles.pressed,
              ]}>
              <MaterialCommunityIcons name="swap-horizontal" size={18} color={C.text} />
              <Text style={styles.swapsButtonText}>Intercambios</Text>
              {receivedSwaps.length > 0 ? (
                <View style={styles.swapsBadge}>
                  <Text style={styles.swapsBadgeText}>{receivedSwaps.length}</Text>
                </View>
              ) : null}
            </HoverPressable>
          </View>
          <Text style={styles.subtitle}>Revisa las labores pendientes</Text>
        </View>

        <WeekPicker
          weekStart={weekStart}
          selectedDay={selectedDay}
          onChangeWeek={changeWeek}
          onSelectDay={setSelectedDay}
        />

        <View style={styles.list}>
          {loading ? <TasksSkeleton /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {toDo.length > 0 ? (
            <TaskSection title="Te toca a ti" count={toDo.length}>
              {toDo.map((row, index) => renderRow(row, index === 0))}
            </TaskSection>
          ) : null}
          {/* Las recibidas (por confirmar) y las enviadas (pendientes), en un solo bloque;
              primero las que esperan mi respuesta */}
          {dayReceivedSwaps.length + daySentSwaps.length > 0 ? (
            <TaskSection
              title="Solicitudes de intercambio"
              count={dayReceivedSwaps.length + daySentSwaps.length}>
              {/* Se deslizan como las tareas: la recibida se acepta a la derecha y se rechaza a
                  la izquierda; la enviada se cancela a la izquierda. Tocarla abre su hoja con
                  los mismos botones */}
              {dayReceivedSwaps.map((request) => (
                <SwipeRow
                  key={request.id}
                  disabled={busy}
                  right={{
                    label: 'Aceptar',
                    armedLabel: 'Suelta para aceptar',
                    busyLabel: 'Aceptando…',
                    trail: CONFIRM_TRAIL,
                  }}
                  left={{
                    label: 'Rechazar',
                    armedLabel: 'Suelta para rechazar',
                    trail: REJECT_TRAIL,
                  }}
                  onRight={() => respondSwap(request, 'accept')}
                  onLeft={() => respondSwap(request, 'reject')}>
                  <SwapPill
                    direction="received"
                    request={request}
                    onOpen={() => setSheetId(`swap-${request.id}`)}
                  />
                </SwipeRow>
              ))}
              {daySentSwaps.map((request) => (
                <SwipeRow
                  key={request.id}
                  disabled={busy}
                  left={{
                    label: 'Cancelar',
                    armedLabel: 'Suelta para cancelar',
                    trail: REJECT_TRAIL,
                  }}
                  onLeft={() => respondSwap(request, 'cancel')}>
                  <SwapPill
                    direction="sent"
                    request={request}
                    onOpen={() => setSheetId(`swap-${request.id}`)}
                  />
                </SwipeRow>
              ))}
            </TaskSection>
          ) : null}
          {waiting.length > 0 ? (
            <TaskSection title="Esperando a otros" count={waiting.length}>
              {waiting.map((row) => renderRow(row))}
            </TaskSection>
          ) : null}
          {house.length > 0 ? (
            <TaskSection title="De la casa" count={house.length}>
              {house.map((row) => renderRow(row))}
            </TaskSection>
          ) : null}
          {completed.length > 0 ? (
            <TaskSection
              title="Completadas"
              count={completed.length}
              collapsed={!showCompleted}
              onToggle={() => setShowCompleted((value) => !value)}>
              {completed.map((row) => renderRow(row))}
            </TaskSection>
          ) : null}
          {!loading && !error && dayRows.length === 0 ? <EmptyDay onPlan={openPlan} /> : null}
        </View>

        <StatusCard
          percent={percent}
          message={missingParts(totalCount, missing)}
          loading={loading}
          onReassign={openPlan}
        />

        <Text style={styles.sectionTitle}>CONFIGURACIÓN</Text>
        <View style={styles.cards}>
          <ConfigCard
            number="01"
            title="Tareas"
            description={'Consulta y edita\nlas tareas del hogar'}
            onPress={() => router.push('/chores/tasks' as Href)}
          />
          <ConfigCard
            number="02"
            title="Disponibilidad"
            description={'Elige los días y\nhoras para hacerlas'}
            onPress={() => router.push('/availability' as Href)}
          />
        </View>

        <HoverPressable accessibilityRole="link" onPress={() => router.push('/ranking' as Href)}>
          {({ hovered }) => (
            <Text style={[styles.rankingLink, hovered && styles.rankingLinkHover]}>
              Ver ranking de la casa
            </Text>
          )}
        </HoverPressable>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 22 + 28) */}
        <BottomNavSpacer overlap={50} />
      </ScrollView>
      <TaskSheet
        visible={sheet !== null}
        onClose={closeSheet}
        label={sheet?.label ?? 'Tarea'}
        eyebrow={sheet?.eyebrow ?? ''}
        title={sheet?.title ?? ''}
        meta={sheet?.meta}
        points={sheet?.points}
        category={sheet?.category}
        icon={sheet?.icon}
        rows={sheet?.rows ?? []}
        assignments={sheet?.assignments}
        actions={sheet?.actions ?? []}
      />
      <DeleteChoreDialog
        visible={taskToDelete !== null || assignmentToDelete !== null}
        chore={assignmentToDelete?.task ?? taskToDelete}
        assignmentDescription={
          assignmentToDelete
            ? `${assignmentToDelete.assignment.user.full_name} · ${formatDay(assignmentToDelete.assignment.due_date)}${
                assignmentToDelete.assignment.due_time
                  ? ` · ${assignmentToDelete.assignment.due_time.slice(0, 5)}`
                  : ''
              }`
            : undefined
        }
        deleting={deleting}
        error={deleteError}
        onCancel={() => {
          if (deleting) return;
          setTaskToDelete(null);
          setAssignmentToDelete(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
      <RejectModal
        // Una por tarea, para que el motivo empiece vacío cada vez (prefijo propio para no
        // compartir la clave 'closed' con SwapModal cuando ambos están cerrados)
        key={`reject-${rejecting?.assignment.id ?? 'closed'}`}
        visible={rejecting !== null}
        title={rejecting?.task.title ?? ''}
        owner={rejecting ? firstName(rejecting.assignment.user.full_name) : ''}
        loading={busy}
        error={rejectError}
        onCancel={() => {
          setRejecting(null);
          setRejectError('');
        }}
        onConfirm={(reason) => void reject(reason)}
      />
      <SwapModal
        key={`swap-${swapTarget?.assignment.id ?? 'closed'}`}
        visible={swapTarget !== null}
        taskTitle={swapTarget?.task.title ?? ''}
        assignment={swapTarget?.assignment ?? null}
        onClose={() => setSwapTarget(null)}
        onRequested={(recipientName) => {
          setSwapTarget(null);
          toast.show(`El cambio se ha solicitado correctamente a ${recipientName}.`);
          void reloadTasks();
        }}
      />
      <TaskFormSheet
        target={formTarget}
        onClose={() => setFormTarget(null)}
        onSaved={() => {
          setFormTarget(null);
          toast.show('Tarea actualizada correctamente.');
          void reloadTasks();
        }}
      />
      <Toast
        visible={toast.visible || Boolean(plannedText)}
        tone={toast.visible ? toast.tone : 'success'}
        onDismiss={() => {
          toast.hide();
          if (planned) router.setParams({ planned: undefined });
        }}
        duration={4000}>
        {toast.visible ? toast.text : plannedText}
      </Toast>
    </SafeAreaView>
  );
}

// Lo que se ve cuando el día elegido no tiene ninguna tarea: un recuadro con el mismo contorno que
// las tareas completadas, un título, una línea de apoyo y un enlace para repartirlas
function EmptyDay({ onPlan }: { onPlan: () => void }) {
  return (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>Día libre</Text>
      <Text style={styles.emptyText}>Nadie tiene tareas asignadas este día.</Text>
      <HoverPressable accessibilityRole="button" hitSlop={8} onPress={onPlan}>
        {({ hovered }) => (
          <Text style={[styles.emptyLink, hovered && styles.emptyLinkHover]}>Repartir tareas</Text>
        )}
      </HoverPressable>
    </View>
  );
}

// Un grupo de tareas de la lista, con su título y cuántas hay. Si se le da `onToggle`, se puede
// plegar tocando el título
function TaskSection({
  title,
  count,
  children,
  collapsed,
  onToggle,
}: {
  title: string;
  count: number;
  children: ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  const label = `${title} · ${count}`;
  return (
    <View style={styles.group}>
      {onToggle ? (
        <Pressable
          accessibilityRole="button"
          // aria-expanded y no accessibilityState: en la web react-native-web ya no lee
          // accessibilityState y el lector no sabría si la sección está abierta (RNF-02, hallazgo 14)
          aria-expanded={!collapsed}
          onPress={onToggle}
          style={styles.groupHeader}>
          <Text style={styles.groupLabel}>{label}</Text>
          <MaterialCommunityIcons
            name={collapsed ? 'chevron-down' : 'chevron-up'}
            size={18}
            color={C.secondary}
          />
        </Pressable>
      ) : (
        <View style={styles.groupHeader}>
          <Text style={styles.groupLabel}>{label}</Text>
        </View>
      )}
      {collapsed ? null : children}
    </View>
  );
}

function StatusCard({
  percent,
  message,
  loading,
  onReassign,
}: {
  percent: number;
  message: MessageParts;
  // Aún no han llegado las tareas: sin número ni mensaje inventados
  loading?: boolean;
  onReassign: () => void;
}) {
  return (
    <NotchedCard
      cornerRadius={STATUS_CORNER}
      buttonWidth={REASSIGN_WIDTH}
      buttonHeight={REASSIGN_HEIGHT}
      button={(cardWidth, offset) => (
        <SlideButton
          label="Reasignar"
          width={REASSIGN_WIDTH}
          height={REASSIGN_HEIGHT}
          offset={offset}
          // El botón y su estela cubren como mucho REASSIGN_COVER de la tarjeta
          travel={Math.max(0, cardWidth * REASSIGN_COVER - REASSIGN_WIDTH)}
          onConfirm={onReassign}
        />
      )}>
      {({ width, lowerWidth }) => (
        <>
          <Text style={[styles.statusLabel, { marginTop: STATUS_TOP, marginLeft: STATUS_INSET }]}>
            ESTADO JOM
          </Text>
          <Text style={[styles.statusPercent, { right: STATUS_INSET }]}>
            {loading ? '–' : `${percent}%`}
          </Text>
          <Text
            numberOfLines={2}
            style={[
              styles.statusMessage,
              {
                marginLeft: STATUS_INSET,
                maxWidth: Math.max(0, width - STATUS_INSET - STATUS_PERCENT_WIDTH),
              },
            ]}>
            {loading ? 'Cargando la semana…' : message[0]}
            {loading ? null : <Text style={styles.statusHighlight}>{message[1]}</Text>}
            {loading ? null : message[2]}
          </Text>
          {/* Barra de progreso en el hueco de abajo a la izquierda, a la altura del botón. Se
              acorta con la parte de abajo de la tarjeta cuando el botón se desliza */}
          <View
            style={[
              styles.bottomRow,
              { left: BAR_SIDE_INSET, width: Math.max(0, lowerWidth - BAR_SIDE_INSET * 2) },
            ]}>
            <View style={styles.bar}>
              {percent > 0 ? <View style={[styles.barDone, { flex: percent }]} /> : null}
              {percent < 100 ? <View style={[styles.barLeft, { flex: 100 - percent }]} /> : null}
            </View>
          </View>
        </>
      )}
    </NotchedCard>
  );
}

// Cómo se ve una tarea según de quién es y en qué punto está. El color de la tarea dice de quién
// es y, cuando espera verificación, una etiqueta por dentro dice quién tiene que actuar ahora:
//  - mine: verde, sin etiqueta
//  - other: rosa, sin etiqueta
//  - mineVerifying: verde con etiqueta rosa (la verifica otra persona)
//  - toVerify: rosa con etiqueta verde (me toca a mí verificarla)
//  - otherVerifying: rosa con etiqueta rosa oscuro (la verifica otra persona)
//  - mineDone / otherDone: ya completadas: gris apagado y tachada
// De «por hacer» a «terminada»: título normal y color pleno (por hacer) -> título tachado, con color
// y la etiqueta (hecha, falta que la verifiquen; si no me toca a mí, además más apagada) ->
// título tachado y gris (completada)
type TaskKind =
  'mine' | 'other' | 'mineVerifying' | 'mineDone' | 'toVerify' | 'otherVerifying' | 'otherDone';

function taskKind(assignment: Assignment, me: string): TaskKind {
  const mine = assignment.user_id === me;
  if (assignment.status === 'completed') return mine ? 'mineDone' : 'otherDone';
  if (assignment.status === 'waiting_verification') {
    if (mine) return 'mineVerifying';
    return assignment.verifier_id === me ? 'toVerify' : 'otherVerifying';
  }
  return mine ? 'mine' : 'other';
}

const firstName = (fullName: string) => fullName.split(' ')[0];

const FREQUENCY_LABELS: Record<string, string> = {
  none: 'Una vez',
  daily: 'Diaria',
  weekly: 'Semanal',
  biweekly: 'Cada 2 semanas',
  monthly: 'Mensual',
};

// Una tarea de la lista: tocarla abre su hoja con los detalles y las acciones
function TaskPill({
  assignment,
  task,
  names,
  dueToday,
  swapPending,
  onOpen,
}: {
  assignment: Assignment;
  task: Task;
  names: Map<string, string>;
  dueToday: boolean;
  // Ya pedí cambiarla y nadie ha respondido
  swapPending?: boolean;
  onOpen: () => void;
}) {
  const kind = taskKind(assignment, USER_ID);
  const owner = firstName(assignment.user.full_name);
  const verifierName = assignment.verifier_id ? names.get(assignment.verifier_id) : undefined;

  const looks: Record<
    TaskKind,
    { pill: object; text: object; label: object; labelText: string; chip?: object; dim?: boolean }
  > = {
    mine: {
      pill: styles.taskPillPending,
      text: styles.taskTextPending,
      label: styles.assignee,
      labelText: 'Tú',
    },
    other: {
      pill: styles.taskPillOther,
      text: styles.taskTextPending,
      label: styles.assignee,
      labelText: owner,
    },
    mineVerifying: {
      pill: styles.taskPillPending,
      text: styles.taskTextWaiting,
      label: styles.assignee,
      labelText: 'En verificación',
      chip: styles.chipOther,
      dim: true,
    },
    mineDone: {
      pill: styles.taskPillDone,
      text: styles.taskTextDone,
      label: styles.assigneeDone,
      labelText: 'Tú',
    },
    toVerify: {
      pill: styles.taskPillOther,
      text: styles.taskTextWaiting,
      label: styles.assignee,
      labelText: 'Verifícala',
      chip: styles.chipMine,
    },
    otherVerifying: {
      pill: styles.taskPillOther,
      text: styles.taskTextWaiting,
      label: styles.assignee,
      labelText: `Verifica ${verifierName ? firstName(verifierName) : 'otra persona'}`,
      chip: styles.chipOtherDeep,
      dim: true,
    },
    otherDone: {
      pill: styles.taskPillDone,
      text: styles.taskTextDone,
      label: styles.assigneeDone,
      labelText: owner,
    },
  };
  const look =
    kind === 'mine' && swapPending
      ? { ...looks.mine, labelText: 'Cambio pendiente', chip: styles.chipOther }
      : looks[kind];
  const done = kind === 'mineDone' || kind === 'otherDone';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.taskPill,
        look.pill,
        look.chip && styles.taskPillWithChip,
        look.dim && styles.taskPillDim,
        // Brillan mis tareas de hoy que aún no he hecho
        kind === 'mine' && dueToday && LIME_GLOW,
        pressed && styles.pressed,
      ]}>
      <View style={styles.taskTop}>
        <Text numberOfLines={1} style={[styles.taskText, look.text]}>
          {task.title}
        </Text>
        {/* La etiqueta y la flecha, juntas y centradas entre sí */}
        <View style={styles.taskTrailing}>
          {look.chip ? (
            <View style={[styles.chip, look.chip]}>
              <Text style={styles.chipText} numberOfLines={1}>
                {look.labelText}
              </Text>
            </View>
          ) : (
            <Text style={[styles.assignee, look.label]} numberOfLines={1}>
              {look.labelText}
            </Text>
          )}
          {/* Indica que al tocarla se abre su hoja */}
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={done ? C.secondary : C.onPrimary}
            style={styles.taskChevron}
          />
        </View>
      </View>
    </Pressable>
  );
}

// Mientras llegan las tareas: la forma de la lista (un grupo con su título y unas píldoras),
// latiendo, en vez de un indicador girando
function TasksSkeleton() {
  return (
    <Skeleton label="Cargando las tareas" style={styles.list}>
      {[3, 2].map((pills, group) => (
        <View key={group} style={styles.group}>
          <SkeletonBlock style={styles.skeletonLabel} />
          {Array.from({ length: pills }, (_, index) => (
            <View key={index} style={styles.skeletonPill}>
              <SkeletonBlock
                style={[styles.skeletonTitle, index % 2 === 1 && styles.skeletonTitleShort]}
              />
              <SkeletonBlock style={styles.skeletonChip} />
            </View>
          ))}
        </View>
      ))}
    </Skeleton>
  );
}

// Solicitud de intercambio pendiente (recibida o enviada), con el mismo aspecto de píldora
function SwapPill({
  direction,
  request,
  onOpen,
}: {
  direction: 'received' | 'sent';
  request: SwapRequest;
  onOpen: () => void;
}) {
  const received = direction === 'received';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.taskPill,
        received ? styles.taskPillOther : styles.taskPillPending,
        styles.taskPillWithChip,
        pressed && styles.pressed,
      ]}>
      <View style={styles.taskTop}>
        <Text numberOfLines={1} style={[styles.taskText, styles.taskTextPending]}>
          {`${request.from_assignment.task.title} ⇄ ${request.to_assignment.task.title}`}
        </Text>
        <View style={styles.taskTrailing}>
          <View style={[styles.chip, received ? styles.chipMine : styles.chipOther]}>
            <Text style={styles.chipText} numberOfLines={1}>
              {received ? 'Confirmar cambio' : 'Cambio pendiente'}
            </Text>
          </View>
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={C.onPrimary}
            style={styles.taskChevron}
          />
        </View>
      </View>
    </Pressable>
  );
}

// Lo que enseña la hoja abierta (ver TaskSheet)
type SheetContent = {
  label: string;
  eyebrow: string;
  title: string;
  meta?: string;
  points?: number;
  category?: ChoreCategory;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  rows: SheetRow[];
  assignments?: SheetAssignment[];
  actions: SheetAction[];
};

// "lunes 8 de diciembre", sin que la zona horaria cambie el día
function formatDay(dueDate: string) {
  const [year, month, day] = dueDate.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

// "09:30 a 10:00", o solo la hora si no se sabe cuánto dura
function formatSlot(dueTime: string | null, minutes?: number) {
  if (!dueTime) return null;
  const start = dueTime.slice(0, 5);
  if (!minutes) return start;
  const [hours, mins] = start.split(':').map(Number);
  const end = hours * 60 + mins + minutes;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${start} a ${pad(Math.floor(end / 60) % 24)}:${pad(end % 60)}`;
}

function taskSheet(
  { task, assignment }: Row,
  names: Map<string, string>,
  on: {
    markDone: () => void;
    requestSwap: () => void;
    approve: () => void;
    reject: () => void;
    edit: () => void;
    deleteTask: () => void;
    deleteAssignment: (assignmentId: string) => void;
    // Solo si hay una solicitud de intercambio pendiente para esta tarea
    cancelSwap?: () => void;
    busy: boolean;
  },
): SheetContent {
  const kind = taskKind(assignment, USER_ID);
  const owner = assignment.user.full_name;
  const verifierName = assignment.verifier_id ? names.get(assignment.verifier_id) : undefined;
  const verifier = verifierName ?? 'otra persona';
  const states: Record<TaskKind, string> = {
    mine: 'Te toca hacerla. También puedes deslizarla a la derecha en la lista.',
    other: `Le toca a ${firstName(owner)}.`,
    mineVerifying: `Hecha. Esperando a que la verifique ${verifier}.`,
    toVerify: `${firstName(owner)} la ha hecho y te toca verificarla.`,
    otherVerifying: `${firstName(owner)} la ha hecho y la verifica ${verifier}.`,
    mineDone: 'Completada.',
    otherDone: `La completó ${firstName(owner)}.`,
  };
  const slot = formatSlot(assignment.due_time, task.duration_minutes);
  const points = typeof task.points === 'number' ? task.points : undefined;

  // Lo que tienen todas las tareas, sea de quien sea
  const common: SheetAction[] = [
    { icon: 'pencil-outline', label: 'Editar tarea', onPress: on.edit },
    {
      icon: 'trash-can-outline',
      label: 'Eliminar tarea',
      destructive: true,
      onPress: on.deleteTask,
    },
  ];
  const own: SheetAction[] =
    kind === 'mine'
      ? [
          {
            icon: 'check-circle-outline',
            label:
              points !== undefined ? `Marcar como hecha (+${points} pts)` : 'Marcar como hecha',
            onPress: on.markDone,
            disabled: on.busy,
          },
          on.cancelSwap
            ? {
                icon: 'close-circle-outline',
                label: 'Cancelar solicitud de intercambio',
                destructive: true,
                onPress: on.cancelSwap,
                disabled: on.busy,
              }
            : { icon: 'swap-horizontal', label: 'Solicitar cambio', onPress: on.requestSwap },
        ]
      : kind === 'toVerify'
        ? [
            {
              icon: 'check-circle-outline',
              label: 'Confirmar',
              onPress: on.approve,
              disabled: on.busy,
            },
            {
              icon: 'close-circle-outline',
              label: 'Rechazar',
              destructive: true,
              onPress: on.reject,
              disabled: on.busy,
            },
          ]
        : [];
  const actions = [...own, ...common];

  return {
    label: 'Resumen de la tarea',
    eyebrow: kind === 'toVerify' ? 'TAREA · POR VERIFICAR' : 'TAREA',
    title: task.title,
    meta: [
      task.frequency ? FREQUENCY_LABELS[task.frequency] : null,
      task.duration_minutes ? `${task.duration_minutes} min` : null,
    ]
      .filter(Boolean)
      .join(' · '),
    points,
    category: task.category,
    rows: [
      { label: 'Quién', value: assignment.user_id === USER_ID ? 'Tú' : owner },
      {
        label: 'Cuándo',
        value: slot ? `${formatDay(assignment.due_date)}, ${slot}` : formatDay(assignment.due_date),
      },
      { label: 'Estado', value: states[kind] },
      // Te la devolvieron al verificarla: el motivo, para saber qué rehacer
      ...(kind === 'mine' && assignment.rejection_reason
        ? [{ label: 'Motivo del rechazo', value: assignment.rejection_reason, error: true }]
        : []),
      {
        label: 'Descripción',
        value: task.description?.trim() ? task.description : 'Sin descripción',
      },
    ],
    // Todas las asignaciones de la tarea (no solo esta), cada una con su papelera
    assignments: sheetAssignments(task.assignments, task.duration_minutes, (item) =>
      on.deleteAssignment(item.id),
    ),
    actions,
  };
}

function swapSheet(
  request: SwapRequest,
  on: { accept: () => void; reject: () => void; cancel: () => void; busy: boolean },
): SheetContent {
  const received = request.to_user_id === USER_ID;
  const offered = `${request.from_assignment.task.title} (${formatSwapSlot(request.from_assignment)})`;
  const wanted = `${request.to_assignment.task.title} (${formatSwapSlot(request.to_assignment)})`;
  return {
    label: 'Solicitud de intercambio',
    eyebrow: received ? 'INTERCAMBIO · RECIBIDO' : 'INTERCAMBIO · ENVIADO',
    title: `${request.from_assignment.task.title} ⇄ ${request.to_assignment.task.title}`,
    meta: received
      ? `Te lo pide ${request.from_user.full_name}`
      : `Se lo has pedido a ${request.to_user.full_name}`,
    icon: 'swap-horizontal',
    rows: [
      ...(received
        ? [
            { label: `${firstName(request.from_user.full_name)} te ofrece`, value: offered },
            { label: 'A cambio de tu', value: wanted },
          ]
        : [
            { label: 'Ofreces', value: offered },
            { label: `A cambio de la de ${firstName(request.to_user.full_name)}`, value: wanted },
          ]),
      ...(request.ignore_calendar
        ? [{ label: 'Calendario', value: 'Ignorado: no se mira si estáis ocupados' }]
        : []),
    ],
    actions: received
      ? [
          {
            icon: 'check-circle-outline',
            label: 'Aceptar cambio',
            onPress: on.accept,
            disabled: on.busy,
          },
          {
            icon: 'close-circle-outline',
            label: 'Rechazar cambio',
            destructive: true,
            onPress: on.reject,
            disabled: on.busy,
          },
        ]
      : [
          {
            icon: 'close-circle-outline',
            label: 'Cancelar solicitud',
            destructive: true,
            onPress: on.cancel,
            disabled: on.busy,
          },
        ],
  };
}

// Enlace a otra pantalla. Al pasar el ratón por encima (o al pulsarlo, en el móvil) la tarjeta se
// desplaza un poco hacia arriba y a la izquierda y deja ver detrás un bloque verde, como una sombra
// dura. Lo que detecta el ratón es el contenedor, que no se mueve: si fuera la tarjeta, se
// apartaría del puntero y el efecto parpadearía
function ConfigCard({
  number,
  title,
  description,
  onPress,
}: {
  number: string;
  title: string;
  description: string;
  onPress: () => void;
}) {
  // 0 en reposo y 1 con el ratón encima o pulsada
  const [active] = useState(() => new Animated.Value(0));
  const to = (value: number) =>
    Animated.timing(active, {
      toValue: value,
      duration: CARD_HOVER_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  const shift = active.interpolate({ inputRange: [0, 1], outputRange: [0, -CARD_SHIFT] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      onHoverIn={() => to(1)}
      onHoverOut={() => to(0)}
      onPressIn={() => to(1)}
      onPressOut={() => to(0)}
      style={styles.cardWrap}>
      {/* El bloque verde de detrás: oculto bajo la tarjeta hasta que ella se aparta */}
      <Animated.View pointerEvents="none" style={[styles.cardBack, { opacity: active }]} />
      <Animated.View
        pointerEvents="none"
        style={[styles.cardFrame, { transform: [{ translateX: shift }, { translateY: shift }] }]}>
        <View style={styles.cardTop}>
          <Text style={styles.cardNumber}>{number}</Text>
          {/* El botón de la flecha, con efecto cristal. También cambia con el ratón: el círculo pasa a
              lima y la flecha de blanca a oscura */}
          <GlassCircle glyph="chevron" active={active} />
        </View>
        {/* «Disponibilidad» (14 letras) tiene que caber en una línea en la mitad de la pantalla */}
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          numberOfLines={1}
          style={styles.cardTitle}>
          {title}
        </Text>
        <Text style={styles.cardDescription}>{description}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 22,
  },
  header: { minHeight: 85, justifyContent: 'center' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  swapsButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  swapsButtonHover: { borderColor: C.text },
  swapsButtonText: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.text },
  swapsBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: C.accent,
  },
  // El número ocupa toda la altura del círculo (línea de 20 = alto del círculo) y se centra en
  // ella: con Aspekta, una línea más baja que el círculo dejaba el número desplazado
  swapsBadgeText: {
    height: 20,
    fontFamily: FONT,
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 20,
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: C.onPrimary,
  },
  title: {
    fontFamily: FONT,
    fontSize: 50,
    lineHeight: 56,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  list: { gap: 20 },
  // El esqueleto: mide lo mismo que una píldora de verdad (44 + el borde)
  skeletonPill: {
    minHeight: 47,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 22,
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  skeletonLabel: { width: 110, height: 10 },
  skeletonTitle: { width: '55%', height: 12 },
  skeletonTitleShort: { width: '38%' },
  skeletonChip: { width: 44, height: 12 },
  group: { gap: 8 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  groupLabel: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: C.secondary,
  },
  taskPill: {
    justifyContent: 'center',
    // Unos 20 por la izquierda, como en el diseño, y un poco más por la derecha, donde está la flecha
    paddingLeft: 20,
    paddingRight: 22,
    borderRadius: 22,
    // El borde (transparente en casi todas) ocupa siempre su sitio, para que la tarea completada,
    // que sí lo enseña, mida lo mismo que las demás
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  // La fila de arriba: el título y la etiqueta
  taskTop: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  // La etiqueta y la flecha: una fila con las dos centradas
  taskTrailing: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  taskChevron: { opacity: 0.7 },
  // Mía: verde
  taskPillPending: { backgroundColor: C.accent },
  // Ya completada: solo el contorno gris, sin relleno, como en el diseño
  taskPillDone: { backgroundColor: 'transparent', borderColor: C.border },
  // De otra persona: rosa
  taskPillOther: { backgroundColor: OTHER_FILL },
  // Con una etiqueta de estado dentro: menos relleno a la derecha, para que quede equilibrada
  // Esperando verificación de otra persona y sin que me toque a mí: más apagada
  taskPillDim: { opacity: 0.7 },
  taskPillWithChip: { paddingRight: 16 },
  // Etiqueta de estado dentro de la tarea: su color dice quién tiene que actuar ahora
  chip: { flexShrink: 0, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    includeFontPadding: false,
    color: C.onPrimary,
  },
  chipOther: { backgroundColor: OTHER_FILL },
  chipMine: { backgroundColor: C.accent },
  chipOtherDeep: { backgroundColor: OTHER_DEEP },
  taskText: { flex: 1, fontFamily: FONT, fontSize: 16, fontWeight: '400' },
  taskTextPending: { color: C.onPrimary },
  // Hecha pero sin verificar todavía: tachada, pero con el texto oscuro (no gris) y con su color
  taskTextWaiting: { color: TextOnColor.muted, textDecorationLine: 'line-through' },
  taskTextDone: { color: C.secondary, textDecorationLine: 'line-through' },
  assignee: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: C.onPrimary,
    opacity: 0.6,
    lineHeight: 16,
    includeFontPadding: false,
  },
  assigneeDone: { color: C.secondary },
  emptyBox: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.border,
  },
  emptyTitle: { fontFamily: FONT, fontSize: 24, fontWeight: '500', color: C.text },
  emptyText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    color: C.secondary,
    textAlign: 'center',
  },
  emptyLink: {
    marginTop: 6,
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: C.accent,
  },
  emptyLinkHover: { textDecorationLine: 'underline' },
  error: { fontFamily: FONT, fontSize: 14, color: C.error, textAlign: 'center' },
  statusLabel: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.3,
    color: C.text,
  },
  statusPercent: {
    position: 'absolute',
    // Centrado en el hueco que queda encima de la muesca del botón: no pegado a su borde
    top: 36,
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 44,
    // En lima, para que destaque
    color: C.accent,
  },
  // Texto secundario bajo el título: pequeño, fino y de un blanco apagado, para que no compita con él
  // Una fila de la altura del botón, al pie de la tarjeta, con lo que lleve centrado
  bottomRow: {
    position: 'absolute',
    bottom: 0,
    height: REASSIGN_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Dos píldoras separadas por un hueco: lo hecho en verde y lo que falta en rosa lila (el mismo
  // que la palabra resaltada del mensaje). Cada una ocupa su parte del ancho, y como mínimo lo
  // que mide de alto: una parte muy pequeña se ve como un círculo, no como una raya
  bar: { flexDirection: 'row', gap: 3, height: BAR_HEIGHT },
  barDone: { minWidth: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: C.accent },
  barLeft: {
    minWidth: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    backgroundColor: C.tones.maintenance.border,
  },
  // La palabra del mensaje que se resalta: el rosa lila de las casillas de disponibilidad, para que
  // no se confunda con el lima del porcentaje y del botón
  statusHighlight: { color: C.tones.maintenance.border, fontWeight: '500' },
  statusMessage: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '400',
    letterSpacing: -0.3,
    color: C.text,
  },
  cards: { flexDirection: 'row', gap: 12 },
  // El contenedor fijo (lo que se pulsa), el bloque verde de detrás y la tarjeta, que es opaca
  // para tapar el verde mientras está quieta
  cardWrap: { flex: 1, minHeight: 178 },
  cardBack: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 24,
    backgroundColor: C.accent,
  },
  cardFrame: {
    flex: 1,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardNumber: { fontFamily: FONT, fontSize: 40, fontWeight: '300', color: C.text },
  cardTitle: { marginTop: 6, fontFamily: FONT, fontSize: 18, fontWeight: '600', color: C.text },
  cardDescription: {
    marginTop: 'auto',
    fontFamily: FONT,
    fontSize: 11,
    fontWeight: '300',
    lineHeight: 15,
    color: C.text,
  },
  rankingLink: {
    alignSelf: 'center',
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.secondary,
    textDecorationLine: 'underline',
  },
  rankingLinkHover: { color: C.text },
  pressed: { opacity: 0.7 },
});
