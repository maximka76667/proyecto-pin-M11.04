import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingIndicator } from '@/components/loading-indicator';
import { NotchedCard } from '@/components/notched-card';
import { SlideButton } from '@/components/slide-button';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';

const FONT = 'Aspekta';
const REASSIGN_WIDTH = 145;
const REASSIGN_HEIGHT = 35;
// Hasta qué fracción del ancho de la tarjeta puede llegar el botón (con su estela) al deslizarse
const REASSIGN_COVER = 0.6;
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
  user: { full_name: string };
};
type Task = { id: string; title: string; assignments: Assignment[] };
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

const NUMBER_WORDS = ['ninguna', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

function missingText(total: number, missing: number) {
  if (total === 0) return 'Sin tareas esta semana';
  if (missing === 0) return 'No falta ninguna tarea esta semana';
  const word = NUMBER_WORDS[missing] ?? String(missing);
  return missing === 1 ? 'Falta una tarea esta semana' : `Faltan ${word} tareas esta semana`;
}

export default function ChoresScreen() {
  const today = new Date();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [selectedDay, setSelectedDay] = useState(() => dateKey(today));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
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
  const weekKeys = new Set(Array.from({ length: 7 }, (_, i) => dateKey(addDays(weekStart, i))));
  const weekRows = rows.filter(({ assignment }) => weekKeys.has(dateKey(assignment.due_date)));
  const doneCount = weekRows.filter(({ assignment }) => DONE.includes(assignment.status)).length;
  const missing = weekRows.length - doneCount;
  const percent = weekRows.length ? Math.round((doneCount / weekRows.length) * 100) : 0;
  const dayRows = rows.filter(({ assignment }) => dateKey(assignment.due_date) === selectedDay);

  // Siempre la misma función: si cambiara en cada pintado, el botón deslizable reharía su gesto
  // mientras se arrastra
  const openPlan = useCallback(() => router.push('/chores/plan'), []);

  function openTask({ task }: Row) {
    router.push({ pathname: '/chores/details', params: { taskId: task.id } });
  }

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
          {dayRows.map((row) => {
            const done = DONE.includes(row.assignment.status);
            const mine = row.assignment.user_id === USER_ID;
            return (
              <Pressable
                key={row.assignment.id}
                accessibilityRole="button"
                onPress={() => openTask(row)}
                style={({ pressed }) => [
                  styles.taskPill,
                  done ? styles.taskPillDone : styles.taskPillPending,
                  pressed && styles.pressed,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[styles.taskText, done ? styles.taskTextDone : styles.taskTextPending]}>
                  {row.task.title}
                </Text>
                {!mine ? (
                  <Text style={[styles.assignee, done && styles.assigneeDone]} numberOfLines={1}>
                    {row.assignment.user.full_name.split(' ')[0]}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
          {!loading && !error && dayRows.length === 0 ? (
            <Text style={styles.empty}>No hay tareas asignadas para este día.</Text>
          ) : null}
        </View>

        <NotchedCard
          style={styles.fullBleed}
          buttonWidth={REASSIGN_WIDTH}
          buttonHeight={REASSIGN_HEIGHT}
          button={(cardWidth, offset) => (
            <SlideButton
              label="Reasignar"
              width={REASSIGN_WIDTH}
              height={REASSIGN_HEIGHT}
              offset={offset}
              // El botón y su estela cubren como mucho REASSIGN_COVER de la tarjeta: el resto, a la
              // izquierda, queda siempre a la vista con el mensaje
              travel={Math.max(0, cardWidth * REASSIGN_COVER - REASSIGN_WIDTH)}
              onConfirm={openPlan}
            />
          )}>
          {({ width, lowerWidth }) => (
            <>
              <Text style={styles.statusLabel}>ESTADO JOM</Text>
              <Text style={styles.statusPercent}>{percent}%</Text>
              <Text
                numberOfLines={2}
                // Se acorta con la parte de abajo de la tarjeta, para no salirse de su forma
                style={[
                  styles.statusMessage,
                  { maxWidth: Math.max(0, Math.min(width * 0.52, lowerWidth - 24)) },
                ]}>
                {missingText(weekRows.length, missing)}
              </Text>
            </>
          )}
        </NotchedCard>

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
    </SafeAreaView>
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
    maxWidth: 560,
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
  subtitle: { fontFamily: FONT, fontSize: 18, fontWeight: '400', lineHeight: 22, color: C.text },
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
  dayCircleActive: { backgroundColor: C.accent },
  dayNumber: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  dayNumberActive: { color: C.onPrimary },
  list: { gap: 8, minHeight: 56 },
  taskPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
  },
  taskPillPending: { backgroundColor: C.accent, borderColor: C.accent },
  taskPillDone: { borderColor: C.border },
  taskText: { flex: 1, fontFamily: FONT, fontSize: 16, fontWeight: '400' },
  taskTextPending: { color: C.onPrimary },
  taskTextDone: { color: C.secondary, textDecorationLine: 'line-through' },
  assignee: { fontFamily: FONT, fontSize: 12, fontWeight: '400', color: C.onPrimary, opacity: 0.6 },
  assigneeDone: { color: C.secondary },
  empty: { fontFamily: FONT, fontSize: 13, color: C.secondary, textAlign: 'center' },
  error: { fontFamily: FONT, fontSize: 14, color: C.error, textAlign: 'center' },
  statusLabel: {
    marginTop: 16,
    marginLeft: 16,
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.3,
    color: C.text,
  },
  statusPercent: {
    position: 'absolute',
    top: 48,
    right: 17,
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 44,
    color: C.text,
  },
  statusMessage: {
    position: 'absolute',
    left: 16,
    bottom: 8,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 20,
    color: C.text,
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
    fontSize: 11,
    fontWeight: '300',
    lineHeight: 15,
    color: C.text,
  },
  pressed: { opacity: 0.7 },
});
