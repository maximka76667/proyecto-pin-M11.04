import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { LayoutAnimation, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingIndicator } from '@/components/loading-indicator';
import { NotchedCard } from '@/components/notched-card';
import { RejectModal } from '@/components/reject-modal';
import { SlideButton } from '@/components/slide-button';
import { SwipeRow } from '@/components/swipe-row';
import { CONFIRM_TRAIL, REJECT_TRAIL } from '@/components/trail-fill';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { api, errorMessage } from '@/lib/api';

const FONT = 'Aspekta';
const REASSIGN_WIDTH = 145;
const REASSIGN_HEIGHT = 35;
// Hasta qué fracción del ancho de la tarjeta puede llegar el botón (con su estela) al deslizarse
const REASSIGN_COVER = 0.7;
// Grosor de la barra de progreso de la tarjeta de estado
const BAR_HEIGHT = 14;
// Margen de la barra por la izquierda y por la derecha, el mismo en los dos lados
const BAR_SIDE_INSET = 16;
// Color de las tareas de otras personas: el rosa lila de las casillas de disponibilidad. La
// etiqueta del caso «la verifica otra persona» es una versión más oscura
const OTHER_FILL = C.tones.maintenance.border;
const OTHER_DEEP = '#B25FBC';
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
// Margen lateral de la pantalla. La tarjeta de estado lo anula para ocupar todo el ancho
const PAGE_PADDING = 20;
const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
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
  user: { full_name: string };
};
type Task = {
  id: string;
  title: string;
  description?: string | null;
  points?: number;
  frequency?: string;
  assignments: Assignment[];
};
type Row = { task: Task; assignment: Assignment };

function startOfWeek(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function dateKey(date: Date | string) {
  if (typeof date === 'string') return date.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shortMonth(date: Date) {
  return date.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
}

// "16-22 oct 2026", o "28 sep-4 oct 2026" cuando la semana cambia de mes
function formatWeek(start: Date) {
  const end = addDays(start, 6);
  const range =
    start.getMonth() === end.getMonth()
      ? `${start.getDate()}-${end.getDate()} ${shortMonth(end)}`
      : `${start.getDate()} ${shortMonth(start)}-${end.getDate()} ${shortMonth(end)}`;
  return `${range} ${end.getFullYear()}`;
}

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

export default function ChoresScreen() {
  const today = new Date();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [selectedDay, setSelectedDay] = useState(() => dateKey(today));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  // Mientras se envía una acción, no se admite otra
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [rejectError, setRejectError] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  // La tarea abierta, de una en una
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      // Pedir las verificaciones pendientes hace que el servidor pase a otra persona las que han
      // caducado, así que se hace antes de leer las tareas (si falla, se sigue igual)
      if (!silent) {
        try {
          await api('GET', `/tasks/verifications?apartment_id=${encodeURIComponent(APARTMENT_ID)}`);
        } catch {
          // Es solo para poner al día los verificadores
        }
      }
      setTasks(
        (await api('GET', `/tasks?apartment_id=${encodeURIComponent(APARTMENT_ID)}`)) as Task[],
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTasks();
    }, [loadTasks]),
  );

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

  // Siempre la misma función: si cambiara en cada pintado, el botón deslizable reharía su gesto
  // mientras se arrastra
  const openPlan = useCallback(() => router.push('/chores/plan'), []);

  // Abre o cierra una tarea en su sitio, con una transición suave
  const toggleExpanded = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId((current) => (current === id ? null : id));
  };

  // Marcar como hecha una tarea mía: si hay más gente en la casa, otra persona elegida al azar
  // tiene que verificarla antes de que cuente; si vives solo, se completa directamente
  const markDone = async ({ task, assignment }: Row) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = (await api(
        'POST',
        `/tasks/assignments/${encodeURIComponent(assignment.id)}/submit`,
      )) as { status: string; verifier: { full_name: string } | null };
      setMessage(
        result.status === 'completed'
          ? `¡Hecho! Has ganado ${task.points ?? 0} puntos.`
          : `Enviada a verificar a ${result.verifier?.full_name ?? 'un compañero'}. Ganarás los puntos cuando la confirme.`,
      );
      await loadTasks(true);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Confirmar la tarea de otra persona que me toca verificar
  const approve = async ({ task, assignment }: Row) => {
    if (busy) return;
    setBusy(true);
    try {
      await api('POST', `/tasks/assignments/${encodeURIComponent(assignment.id)}/verify`);
      setMessage(`Tarea confirmada: ${assignment.user.full_name} gana ${task.points ?? 0} puntos.`);
      await loadTasks(true);
    } catch (e) {
      setMessage(errorMessage(e));
      // Si ya no me toca a mí (caducó y pasó a otra persona), se actualiza la lista
      void loadTasks(true);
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
      setMessage('Tarea rechazada. Le hemos enviado tu motivo.');
      await loadTasks(true);
    } catch (e) {
      setRejectError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // Las tareas del día, agrupadas por quién tiene que hacer algo ahora
  const withKind = dayRows.map((row) => ({ row, kind: taskKind(row.assignment, USER_ID) }));
  const toDo = withKind
    .filter(({ kind }) => kind === 'toVerify' || kind === 'mine')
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

  // Una fila de la lista. Las mías por hacer se marcan como hechas deslizando a la derecha, y las
  // que me toca verificar se confirman a la derecha y se rechazan a la izquierda
  const renderRow = (row: Row, hint = false) => {
    const kind = taskKind(row.assignment, USER_ID);
    const pill = (
      <TaskPill
        assignment={row.assignment}
        task={row.task}
        names={names}
        dueToday={dateKey(row.assignment.due_date) === dateKey(today)}
        expanded={expandedId === row.assignment.id}
        onToggle={() => toggleExpanded(row.assignment.id)}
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
          onRight={() => markDone(row)}>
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

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>TAREAS</Text>
          <Text style={styles.subtitle}>Revisa las labores pendientes</Text>
        </View>

        <View style={styles.weekNav}>
          <Pressable
            accessibilityLabel="Semana anterior"
            hitSlop={10}
            onPress={() => changeWeek(-1)}>
            <MaterialCommunityIcons name="chevron-left" size={20} color={C.text} />
          </Pressable>
          <Text style={styles.weekTitle}>{formatWeek(weekStart)}</Text>
          <Pressable
            accessibilityLabel="Semana siguiente"
            hitSlop={10}
            onPress={() => changeWeek(1)}>
            <MaterialCommunityIcons name="chevron-right" size={20} color={C.text} />
          </Pressable>
        </View>

        <View style={styles.daysRow}>
          {DAY_LABELS.map((label, index) => {
            const day = addDays(weekStart, index);
            const key = dateKey(day);
            const active = key === selectedDay;
            return (
              <Pressable
                key={key}
                accessibilityLabel={day.toLocaleDateString('es-ES', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedDay(key)}
                style={styles.dayColumn}>
                <Text style={styles.dayLabel}>{label}</Text>
                <View style={[styles.dayCircle, active && styles.dayCircleActive]}>
                  <Text style={[styles.dayNumber, active && styles.dayNumberActive]}>
                    {day.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.list}>
          {loading ? <LoadingIndicator color={C.accent} /> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {toDo.length > 0 ? (
            <TaskSection title="Te toca a ti" count={toDo.length}>
              {toDo.map((row, index) => renderRow(row, index === 0))}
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
          {!loading && !error && dayRows.length === 0 ? (
            <Text style={styles.empty}>No hay tareas asignadas para este día.</Text>
          ) : null}
        </View>

        <StatusCard
          percent={percent}
          message={missingParts(totalCount, missing)}
          onReassign={openPlan}
        />

        <Text style={styles.sectionTitle}>CONFIGURACIÓN</Text>
        <View style={styles.cards}>
          <ConfigCard
            number="01"
            title="Tareas"
            description={'Consulta y edita\nlas tareas del hogar'}
            onPress={() => router.push('/chores/list' as Href)}
          />
          <ConfigCard
            number="02"
            title="Disponibilidad"
            description={'Elige los días y\nhoras para hacerlas'}
            onPress={() => router.push('/availability' as Href)}
          />
        </View>
      </ScrollView>
      <RejectModal
        // Una por tarea, para que el motivo empiece vacío cada vez
        key={rejecting?.assignment.id ?? 'closed'}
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
      <Snackbar visible={Boolean(message)} onDismiss={() => setMessage('')} duration={4000}>
        {message}
      </Snackbar>
    </SafeAreaView>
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
          accessibilityState={{ expanded: !collapsed }}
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
  onReassign,
}: {
  percent: number;
  message: MessageParts;
  onReassign: () => void;
}) {
  return (
    <NotchedCard
      style={styles.fullBleed}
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
          <Text style={[styles.statusPercent, { right: STATUS_INSET }]}>{percent}%</Text>
          <Text
            numberOfLines={2}
            style={[
              styles.statusMessage,
              {
                marginLeft: STATUS_INSET,
                maxWidth: Math.max(0, width - STATUS_INSET - STATUS_PERCENT_WIDTH),
              },
            ]}>
            {message[0]}
            <Text style={styles.statusHighlight}>{message[1]}</Text>
            {message[2]}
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

function TaskPill({
  assignment,
  task,
  names,
  dueToday,
  expanded,
  onToggle,
}: {
  assignment: Assignment;
  task: Task;
  names: Map<string, string>;
  dueToday: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const kind = taskKind(assignment, USER_ID);
  const owner = firstName(assignment.user.full_name);
  const verifierName = assignment.verifier_id ? names.get(assignment.verifier_id) : undefined;
  const verifier = verifierName ? firstName(verifierName) : 'otra persona';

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
  const look = looks[kind];
  const done = kind === 'mineDone' || kind === 'otherDone';

  // Lo que se enseña al abrir la tarea: lo que lleva y qué se puede hacer con ella
  const facts = [
    assignment.due_time,
    task.frequency ? FREQUENCY_LABELS[task.frequency] : null,
    typeof task.points === 'number' ? `${task.points} pts` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const hints: Record<TaskKind, string> = {
    mine: 'Desliza a la derecha para marcarla como hecha.',
    other: `Es de ${owner}.`,
    mineVerifying: `La verifica ${verifier}.`,
    toVerify: 'Desliza a la derecha para confirmarla, o a la izquierda para rechazarla.',
    otherVerifying: `${owner} la ha hecho y la verifica ${verifier}.`,
    mineDone: 'Completada.',
    otherDone: `La completó ${owner}.`,
  };
  const detailColor = done ? styles.detailOnDone : styles.detailOnColor;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.taskPill,
        look.pill,
        look.chip && styles.taskPillWithChip,
        look.dim && styles.taskPillDim,
        expanded && styles.taskPillExpanded,
        // Brillan mis tareas de hoy que aún no he hecho
        kind === 'mine' && dueToday && LIME_GLOW,
        pressed && styles.pressed,
      ]}>
      <View style={styles.taskTop}>
        <Text numberOfLines={expanded ? 2 : 1} style={[styles.taskText, look.text]}>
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
          {/* Indica que la tarea se puede abrir (y cerrar) tocándola */}
          <MaterialCommunityIcons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={20}
            color={done ? C.secondary : C.onPrimary}
            style={styles.taskChevron}
          />
        </View>
      </View>
      {expanded ? (
        <View style={styles.taskDetails}>
          {task.description ? (
            <Text style={[styles.detailText, detailColor]}>{task.description}</Text>
          ) : null}
          {facts ? <Text style={[styles.detailText, detailColor]}>{facts}</Text> : null}
          <Text style={[styles.detailText, detailColor]}>{hints[kind]}</Text>
          {/* Para lo demás (editar, intercambiar...) sigue estando la pantalla completa */}
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() =>
              router.push({ pathname: '/chores/details', params: { taskId: task.id } })
            }>
            <Text style={[styles.detailLink, detailColor]}>Ver todos los detalles</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cardTop}>
        <Text style={styles.cardNumber}>{number}</Text>
        <View style={styles.cardArrow}>
          <MaterialCommunityIcons name="chevron-right" size={18} color={C.text} />
        </View>
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardDescription}>{description}</Text>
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
  // Sin el margen lateral de la pantalla: la tarjeta de estado llega de borde a borde
  fullBleed: { marginHorizontal: -PAGE_PADDING },
  header: { minHeight: 85, justifyContent: 'center' },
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
    fontStyle: 'italic',
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  weekNav: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: C.text,
  },
  weekTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayColumn: { alignItems: 'center', gap: 10 },
  dayLabel: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: C.text },
  dayCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  dayCircleActive: { backgroundColor: C.accent, ...LIME_GLOW },
  dayNumber: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  dayNumberActive: { color: C.onPrimary },
  list: { gap: 20, minHeight: 56 },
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
  taskPillExpanded: { paddingBottom: 14 },
  // La etiqueta y la flecha: una fila con las dos centradas
  taskTrailing: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  taskChevron: { opacity: 0.7 },
  // Lo que se ve al abrir la tarea
  taskDetails: { gap: 6 },
  detailText: { fontFamily: FONT, fontSize: 13, fontWeight: '300', lineHeight: 18 },
  detailOnColor: { color: 'rgba(0, 0, 0, 0.75)' },
  detailOnDone: { color: C.secondary },
  detailLink: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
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
  taskTextWaiting: { color: 'rgba(0, 0, 0, 0.65)', textDecorationLine: 'line-through' },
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
  empty: { fontFamily: FONT, fontSize: 13, color: C.secondary, textAlign: 'center' },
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
    // Inclinado y en lima, para que destaque
    color: C.accent,
    transform: [{ skewX: '-10deg' }],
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
    fontStyle: 'italic',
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
  card: {
    flex: 1,
    minHeight: 178,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardNumber: { fontFamily: FONT, fontSize: 40, fontWeight: '300', color: C.text },
  cardArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  cardTitle: { marginTop: 6, fontFamily: FONT, fontSize: 22, fontWeight: '600', color: C.text },
  cardDescription: {
    marginTop: 'auto',
    fontFamily: FONT,
    fontStyle: 'italic',
    fontSize: 11,
    fontWeight: '300',
    lineHeight: 15,
    color: C.text,
  },
  pressed: { opacity: 0.7 },
});
