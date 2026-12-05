import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, BACK_IN_ROW } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { TimeField } from '@/components/time-field';
import { Toast, useToast } from '@/components/toast';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { Theme, ToastColors } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { normalizeTime, toMinutes } from '@/lib/availability';
import { addDays, dateKey, startOfWeek } from '@/lib/week';

const FONT = 'Aspekta';
// Las tareas de otra persona, del mismo rosa que en Tareas
const OTHER_FILL = C.tones.maintenance.border;

// GET /tasks/plan/preview: propuesta de reparto de la semana siguiente
type PlannedItem = {
  task_id: string;
  task_title: string;
  user_id: string;
  user_name: string;
  date: string;
  time: string;
  duration_minutes: number;
  points: number;
};

type WeekPlan = {
  week: { from: string; to: string };
  assignments: PlannedItem[];
  unassigned: { task_id: string; task_title: string; days: string[]; reason: string }[];
  points: { user_id: string; user_name: string; before: number; after: number }[];
};

// Una fila de la propuesta con la hora tal como se está escribiendo
type EditableItem = PlannedItem & { timeText: string };

// POST /tasks/plan/validate: los problemas de cada asignación, en el mismo orden que se envían
type ValidationResponse = { valid: boolean; items: { index: number; issues: string[] }[] };

const TIME_FORMAT_ERROR = 'Usa el formato HH:mm (por ejemplo 09:30)';

function toDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// "Lunes 16"
function dayTitle(date: string) {
  const text = toDate(date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "Del lunes 16 al domingo 22 de noviembre"
function weekLabel(from: string, to: string) {
  const start = toDate(from).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' });
  const end = toDate(to).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return `Del ${start} al ${end}`;
}

function endTime(item: EditableItem, time: string) {
  const end = toMinutes(time) + item.duration_minutes;
  const hours = String(Math.floor(end / 60)).padStart(2, '0');
  const minutes = String(end % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

// La hora normalizada, o null si no es una hora válida para una tarea ("24:00" no lo es)
function validTime(text: string) {
  const time = normalizeTime(text);
  return time && time !== '24:00' ? time : null;
}

function initialOf(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?';
}

// Mientras se calcula el reparto: el título de un día y sus tareas, dos veces
function PlanSkeleton() {
  return (
    <Skeleton label="Calculando el reparto" style={styles.content}>
      {[0, 1].map((day) => (
        <View key={day} style={styles.section}>
          <SkeletonBlock style={styles.skeletonTitle} />
          <View style={[styles.row, styles.skeletonRow]} />
          <View style={[styles.row, styles.skeletonRow]} />
        </View>
      ))}
    </Skeleton>
  );
}

// El lunes de la semana de `key` ("AAAA-MM-DD"), sin que la zona horaria cambie el día
function mondayOf(key: string) {
  const [year, month, day] = key.slice(0, 10).split('-').map(Number);
  return startOfWeek(new Date(year, month - 1, day));
}

// Encima del reparto: la semana que se reparte, con flechas para cambiarla. No se puede ir a
// una semana que ya ha pasado
function WeekStepper({
  weekStart,
  onChange,
  disabled,
}: {
  weekStart: Date;
  onChange: (amount: number) => void;
  disabled: boolean;
}) {
  const thisWeek = startOfWeek(new Date());
  const canGoBack = weekStart.getTime() > thisWeek.getTime();
  const weeksAhead = Math.round((weekStart.getTime() - thisWeek.getTime()) / (7 * 86400000));
  const caption =
    weeksAhead === 0
      ? 'Esta semana · desde hoy'
      : weeksAhead === 1
        ? 'Semana que viene'
        : `Dentro de ${weeksAhead} semanas`;
  const arrow = (amount: -1 | 1) => {
    const enabled = !disabled && (amount === 1 || canGoBack);
    return (
      <HoverPressable
        accessibilityRole="button"
        accessibilityLabel={amount === 1 ? 'Semana siguiente' : 'Semana anterior'}
        disabled={!enabled}
        hitSlop={6}
        onPress={() => onChange(amount)}
        style={({ pressed, hovered }) => [
          styles.weekArrow,
          hovered && enabled && styles.weekArrowHover,
          !enabled && styles.weekArrowDisabled,
          pressed && styles.pressed,
        ]}>
        <MaterialCommunityIcons
          name={amount === 1 ? 'chevron-right' : 'chevron-left'}
          size={22}
          color={C.text}
        />
      </HoverPressable>
    );
  };
  return (
    <View style={styles.weekStepper}>
      {arrow(-1)}
      <View style={styles.weekText}>
        <Text style={[styles.subtitle, styles.centered]} numberOfLines={2}>
          {weekLabel(dateKey(weekStart), dateKey(addDays(weekStart, 6)))}
        </Text>
        <Text style={[styles.hint, styles.centered]}>{caption}</Text>
      </View>
      {arrow(1)}
    </View>
  );
}

export default function PlanScreen() {
  // La semana que se reparte: la que se veía en Tareas, o la siguiente. Nunca una que ya pasó
  const { week } = useLocalSearchParams<{ week?: string }>();
  const [weekStart, setWeekStart] = useState(() => {
    const thisWeek = startOfWeek(new Date());
    const asked = week ? mondayOf(week) : addDays(thisWeek, 7);
    return asked.getTime() < thisWeek.getTime() ? thisWeek : asked;
  });
  const weekKey = dateKey(weekStart);
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [items, setItems] = useState<EditableItem[]>([]);
  const [validated, setValidated] = useState<{
    signature: string;
    result: ValidationResponse;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  // Recalculando la propuesta (al cambiar el interruptor) sin esconder lo que ya se ve
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  // Para volver a pedir la propuesta con «Reintentar»
  const [reloadKey, setReloadKey] = useState(0);
  // «Repartir ignorando el calendario»: no mira la disponibilidad ni Google Calendar, pero
  // el servidor sigue sin dejar solapar tareas ya asignadas
  const [ignoreCalendar, setIgnoreCalendar] = useState(false);
  const toast = useToast();

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // La primera vez se ve el esqueleto; al cambiar el interruptor se sigue viendo la
      // propuesta y solo se recalcula por detrás, sin recargarla entera
      setRefreshing(true);
      setError('');
      setValidated(null);
      const query = `apartment_id=${encodeURIComponent(APARTMENT_ID)}&week_start=${weekKey}${ignoreCalendar ? '&ignore_calendar=true' : ''}`;
      void (api('GET', `/tasks/plan/preview?${query}`) as Promise<WeekPlan>)
        .then((result) => {
          if (!active) return;
          setPlan(result);
          setItems(result.assignments.map((item) => ({ ...item, timeText: item.time })));
        })
        .catch((e) => {
          if (active) setError(errorMessage(e));
        })
        .finally(() => {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        });
      return () => {
        active = false;
      };
      // reloadKey: «Reintentar» vuelve a pedirla
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ignoreCalendar, reloadKey, weekKey]),
  );

  // Errores de formato que se ven sin preguntar al servidor
  const localErrors = items.map((item) => (validTime(item.timeText) ? null : TIME_FORMAT_ERROR));
  const allFormatsValid = localErrors.every((message) => message === null);

  // Lo que se envía al servidor; cambia cada vez que se edita algo
  const signature = allFormatsValid
    ? JSON.stringify(
        items.map((item) => ({
          task_id: item.task_id,
          user_id: item.user_id,
          date: item.date,
          time: validTime(item.timeText),
        })),
      )
    : null;

  // Valida lo editado en el servidor (solapes con otras tareas, calendarios...) un momento
  // después de dejar de escribir
  useEffect(() => {
    if (!signature) return;
    // Si se edita otra vez, esta comprobación queda obsoleta: se cancela el temporizador y
    // se ignora la respuesta si ya había salido, para que una respuesta lenta no pise la nueva
    let stale = false;
    const timer = setTimeout(() => {
      const assignments = JSON.parse(signature) as unknown[];
      if (assignments.length === 0) return;
      void (
        api('POST', '/tasks/plan/validate', {
          apartment_id: APARTMENT_ID,
          assignments,
          week_start: weekKey,
          ...(ignoreCalendar ? { ignore_calendar: true } : {}),
        }) as Promise<ValidationResponse>
      )
        .then((result) => {
          if (!stale) setValidated({ signature, result });
        })
        .catch((e) => {
          if (!stale) setError(errorMessage(e));
        });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [signature, ignoreCalendar, weekKey]);

  const serverChecked = signature !== null && validated?.signature === signature;
  const serverIssues = (index: number) =>
    serverChecked ? (validated?.result.items[index]?.issues ?? []) : [];
  const hasProblems = !allFormatsValid || (serverChecked && validated?.result.valid === false);
  const checking = allFormatsValid && !serverChecked && items.length > 0;
  const canApply = !applying && !refreshing && !hasProblems && serverChecked && items.length > 0;

  const setTime = (index: number, timeText: string) => {
    setError('');
    setItems((current) =>
      current.map((item, position) => (position === index ? { ...item, timeText } : item)),
    );
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/chores'));

  const apply = async () => {
    if (!signature) return;
    setApplying(true);
    try {
      const assignments = JSON.parse(signature) as unknown[];
      await api('POST', '/tasks/plan/apply', {
        apartment_id: APARTMENT_ID,
        assignments,
        week_start: weekKey,
        ...(ignoreCalendar ? { ignore_calendar: true } : {}),
      });
      // Tareas lo confirma con un aviso
      router.dismissTo({ pathname: '/chores', params: { planned: String(assignments.length) } });
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setApplying(false);
    }
  };

  const byDate = new Map<string, number[]>();
  items.forEach((item, index) => {
    byDate.set(item.date, [...(byDate.get(item.date) ?? []), index]);
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.topBar}>
            <Text style={styles.title} accessibilityRole="header">
              Reparto de la semana
            </Text>
            <BackButton glyph="close" label="Cerrar" onPress={close} style={BACK_IN_ROW} />
          </View>
          <WeekStepper
            weekStart={weekStart}
            disabled={applying}
            onChange={(amount) => {
              // Al cambiar de semana se recalcula entera, con el esqueleto
              setLoading(true);
              setPlan(null);
              setItems([]);
              setWeekStart((current) => addDays(current, amount * 7));
            }}
          />
          {plan ? (
            <>
              <Text style={styles.hint}>
                Se reparte según los puntos de cada persona y su disponibilidad. Toca una hora para
                cambiarla antes de aplicar.
              </Text>
            </>
          ) : null}
        </View>

        {/* Primera carga: esqueleto con la forma de la pantalla */}
        {loading && !plan ? <PlanSkeleton /> : null}

        {/* No se ha podido calcular: el motivo y la forma de volver a intentarlo */}
        {error && !plan ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>No se ha podido calcular el reparto</Text>
            <Text style={styles.errorText}>{error}</Text>
            <HoverPressable
              accessibilityRole="button"
              onPress={() => {
                setLoading(true);
                setReloadKey((key) => key + 1);
              }}
              style={({ pressed, hovered }) => [
                styles.primaryButton,
                styles.retryButton,
                hovered ? LIME_GLOW_HOVER : LIME_GLOW,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.primaryButtonText}>Reintentar</Text>
            </HoverPressable>
          </View>
        ) : null}

        {/* Al recalcular (interruptor) se sigue viendo la propuesta, atenuada y sin tocar */}
        {!loading && plan ? (
          <View
            style={[styles.content, refreshing && styles.refreshing]}
            pointerEvents={refreshing ? 'none' : 'auto'}>
            {items.length === 0 && plan.unassigned.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>Nada que repartir</Text>
                <Text style={styles.emptyText}>
                  No hay tareas pendientes de repartir esta semana.
                </Text>
              </View>
            ) : null}

            {/* Lo que no se ha podido repartir va primero y llama la atención. El interruptor
                está aquí al lado: aparece cuando alguna tarea no cabe y se queda mientras esté
                activado, para poder volver a tener en cuenta el calendario */}
            {plan.unassigned.length > 0 || ignoreCalendar ? (
              <View style={[styles.alertBox, ignoreCalendar && styles.alertBoxOn]}>
                {plan.unassigned.length > 0 ? (
                  <>
                    <View style={styles.alertHeader}>
                      <MaterialCommunityIcons
                        name="alert-circle-outline"
                        size={22}
                        color={ToastColors.error}
                      />
                      <Text style={styles.alertTitle}>
                        {plan.unassigned.length === 1
                          ? '1 tarea sin asignar'
                          : `${plan.unassigned.length} tareas sin asignar`}
                      </Text>
                    </View>
                    {plan.unassigned.map((item) => (
                      <View key={`${item.task_id}-${item.days[0]}`} style={styles.alertRow}>
                        <Text style={styles.alertRowTitle}>{item.task_title}</Text>
                        <Text style={styles.alertRowText}>{item.reason}</Text>
                      </View>
                    ))}
                    {!ignoreCalendar ? (
                      <Text style={styles.alertText}>
                        No hay suficientes horas libres en los calendarios para todas las tareas.
                      </Text>
                    ) : null}
                  </>
                ) : null}

                {/* El mismo interruptor que «Recordatorios de tareas» en el perfil */}
                <View style={styles.toggleRow}>
                  <View style={styles.toggleText}>
                    <Text style={styles.toggleTitle}>Ignorar el calendario</Text>
                    <Text style={styles.alertRowText}>
                      {ignoreCalendar
                        ? 'No se mira la disponibilidad ni Google Calendar. Las tareas ya asignadas siguen sin poder solaparse.'
                        : 'Se respeta la disponibilidad y Google Calendar.'}
                    </Text>
                  </View>
                  <Switch
                    value={ignoreCalendar}
                    onValueChange={setIgnoreCalendar}
                    accessibilityLabel="Ignorar el calendario"
                    trackColor={{ false: C.segment, true: C.accent }}
                    thumbColor={ignoreCalendar ? C.onPrimary : C.text}
                    // En la web el círculo encendido usa activeThumbColor y no thumbColor
                    {...({ activeThumbColor: C.onPrimary } as object)}
                  />
                </View>
              </View>
            ) : null}

            {/* Cada tarea como en Tareas: verde si es mía, rosa si es de otra persona */}
            {[...byDate.entries()].map(([date, indexes]) => (
              <View key={date} style={styles.section}>
                <Text style={styles.sectionTitle}>{dayTitle(date)}</Text>
                {indexes.map((index) => {
                  const item = items[index];
                  const issues = [
                    ...(localErrors[index] ? [localErrors[index] as string] : []),
                    ...serverIssues(index),
                  ];
                  const time = validTime(item.timeText);
                  const mine = item.user_id === USER_ID;
                  return (
                    <View key={`${item.task_id}-${date}-${index}`} style={styles.rowWrap}>
                      <View
                        style={[
                          styles.row,
                          mine ? styles.rowMine : styles.rowOther,
                          issues.length > 0 && styles.rowInvalid,
                        ]}>
                        <TimeField
                          value={item.timeText}
                          label={`Hora de ${item.task_title}`}
                          invalid={issues.length > 0}
                          onChangeText={(text) => setTime(index, text)}
                          onBlur={() => {
                            const normalized = validTime(item.timeText);
                            if (normalized) setTime(index, normalized);
                          }}
                        />
                        <View style={styles.rowText}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {item.task_title}
                          </Text>
                          <Text style={styles.rowMeta} numberOfLines={1}>
                            {mine ? 'Tú' : item.user_name}
                            {time ? ` · hasta las ${endTime(item, time)}` : ''}
                          </Text>
                        </View>
                        <Text style={styles.rowPoints}>+{item.points} pts</Text>
                      </View>
                      {issues.map((issue) => (
                        <Text key={issue} style={styles.issue}>
                          {issue}
                        </Text>
                      ))}
                    </View>
                  );
                })}
              </View>
            ))}

            {items.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Puntos tras el reparto</Text>
                {plan.points.map((person) => (
                  <View key={person.user_id} style={styles.pointsRow}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{initialOf(person.user_name)}</Text>
                    </View>
                    <Text style={styles.pointsName} numberOfLines={1}>
                      {person.user_id === USER_ID ? 'Tú' : person.user_name}
                    </Text>
                    <Text style={styles.pointsBefore}>{person.before} →</Text>
                    <Text style={styles.pointsAfter}>{person.after} pts</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}
            {hasProblems ? (
              <Text style={styles.error}>
                Corrige las horas marcadas en rojo para poder aplicar el reparto.
              </Text>
            ) : null}

            <View style={styles.actions}>
              {items.length > 0 ? (
                <HoverPressable
                  accessibilityRole="button"
                  accessibilityLabel={`Aplicar reparto (${items.length} tareas)`}
                  onPress={() => void apply()}
                  disabled={!canApply}
                  style={({ pressed, hovered }) => [
                    styles.primaryButton,
                    canApply && (hovered ? LIME_GLOW_HOVER : LIME_GLOW),
                    !canApply && !applying && styles.disabled,
                    pressed && styles.pressed,
                  ]}>
                  {applying ? (
                    <LoadingIndicator size="small" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      {checking ? 'Comprobando…' : `Aplicar reparto (${items.length} tareas)`}
                    </Text>
                  )}
                </HoverPressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={close}
                disabled={applying}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 22 + 28) */}
        <BottomNavSpacer overlap={50} />
      </ScrollView>
      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  // Como Tareas: columna de 430, 20 a los lados y 22 entre bloques
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 22,
  },
  header: { gap: 6 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 36,
    lineHeight: 42,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: C.text,
  },
  subtitle: { fontFamily: FONT, fontSize: 18, fontWeight: '400', lineHeight: 22, color: C.text },
  weekStepper: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  weekText: { flex: 1, alignItems: 'center', gap: 2 },
  weekArrow: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  weekArrowHover: { borderColor: C.text },
  weekArrowDisabled: { opacity: 0.35 },
  centered: { textAlign: 'center' },
  hint: { fontFamily: FONT, fontSize: 12, fontWeight: '300', lineHeight: 18, color: C.secondary },
  content: { gap: 22 },
  refreshing: { opacity: 0.45 },
  section: { gap: 8 },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '400',
    letterSpacing: -0.3,
    color: C.text,
  },
  skeletonTitle: { width: '40%', height: 22, borderRadius: 8 },
  skeletonRow: { height: 58, borderColor: 'transparent', backgroundColor: C.segment },
  rowWrap: { gap: 6 },
  // La píldora de Tareas, con la hora a la izquierda
  row: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 18,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rowMine: { backgroundColor: C.accent },
  rowOther: { backgroundColor: OTHER_FILL },
  rowInvalid: { borderColor: ToastColors.error },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FONT, fontSize: 16, fontWeight: '400', color: C.onPrimary },
  rowMeta: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: C.onPrimary,
    opacity: 0.65,
  },
  rowPoints: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.onPrimary },
  issue: {
    paddingHorizontal: 12,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: ToastColors.error,
  },
  // Lo que no se ha podido repartir: tarjeta oscura con el borde rojo; con el calendario
  // ignorado, en lima
  alertBox: {
    gap: 12,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: ToastColors.error,
    backgroundColor: Theme.surfaceBehind,
  },
  alertBoxOn: { borderColor: C.accent },
  alertHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  alertTitle: { fontFamily: FONT, fontSize: 18, fontWeight: '500', color: ToastColors.error },
  alertRow: { gap: 2, padding: 12, borderRadius: 16, backgroundColor: C.background },
  alertRowTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  alertRowText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 17,
    color: C.secondary,
  },
  alertText: { fontFamily: FONT, fontSize: 13, fontWeight: '400', lineHeight: 18, color: C.text },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: C.background,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  pointsRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.border,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  avatarText: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.text },
  pointsName: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  pointsBefore: { fontFamily: FONT, fontSize: 13, fontWeight: '300', color: C.secondary },
  pointsAfter: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.accent },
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
  errorBox: {
    gap: 6,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: ToastColors.error,
    backgroundColor: Theme.surfaceBehind,
  },
  errorTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: ToastColors.error },
  errorText: { fontFamily: FONT, fontSize: 13, fontWeight: '300', lineHeight: 18, color: C.text },
  error: { fontFamily: FONT, fontSize: 13, textAlign: 'center', color: ToastColors.error },
  actions: { gap: 10 },
  // La píldora lima de «Escanear ticket» en Gastos
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.buttonBorder,
    backgroundColor: C.accent,
  },
  primaryButtonText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.onPrimary },
  retryButton: { alignSelf: 'flex-start', minHeight: 40, marginTop: 6 },
  secondaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: C.segment,
  },
  secondaryButtonText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.78 },
});
