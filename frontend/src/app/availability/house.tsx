import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { WeekPicker } from '@/components/week-picker';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';
import type { HouseMember } from '@/lib/availability';
import {
  DAY_WINDOW,
  atLeast,
  formatRange,
  freeWithin,
  toIntervals,
} from '@/lib/house-availability';
import { addDays, dateKey, startOfWeek } from '@/lib/week';

const FONT = 'Aspekta';
// Lo libre se pinta en verde (como lo mío en Tareas) y las tareas en rosa (como lo de otras
// personas); lo ocupado es el fondo gris de la barra
const FREE_COLOR = C.accent;
const TASK_COLOR = C.tones.maintenance.border;
const BAR_HEIGHT = 14;
// Las marcas de la escala bajo la barra: la ventana de 06 a 24 se reparte en tres tramos iguales
const SCALE_HOURS = [6, 12, 18, 24];
// Un hueco más corto que esto no se cuenta como tiempo libre en los textos
const MIN_FREE_MINUTES = 30;

type CalendarEntry = {
  id: string;
  user_id: string;
  person: string;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: 'busy' | 'task';
};

type Range = { start: number; end: number };

const SPAN = DAY_WINDOW.end - DAY_WINDOW.start;
const leftPercent = (minutes: number) => `${((minutes - DAY_WINDOW.start) / SPAN) * 100}%` as const;
const widthPercent = (start: number, end: number) => `${((end - start) / SPAN) * 100}%` as const;

// La barra de un día de una persona: de fondo gris lo ocupado, encima en verde lo libre y en rosa
// las tareas
function TimeBar({ free, tasks }: { free: Range[]; tasks: Range[] }) {
  return (
    <View style={styles.bar}>
      {free.map(({ start, end }) => (
        <View
          key={`free-${start}`}
          style={[
            styles.segment,
            styles.segmentFree,
            { left: leftPercent(start), width: widthPercent(start, end) },
          ]}
        />
      ))}
      {tasks.map(({ start, end }) => (
        <View
          key={`task-${start}`}
          style={[
            styles.segment,
            styles.segmentTask,
            { left: leftPercent(start), width: widthPercent(start, end) },
          ]}
        />
      ))}
    </View>
  );
}

function MemberCard({ member, events }: { member: HouseMember; events: CalendarEntry[] }) {
  const free = freeWithin(toIntervals(events));
  const tasks = toIntervals(events.filter((event) => event.kind === 'task'));
  const freeRanges = atLeast(free, MIN_FREE_MINUTES);
  const initial = member.full_name.trim().charAt(0).toUpperCase() || '?';

  return (
    <View style={styles.card}>
      <View style={styles.memberHeader}>
        {member.avatar_url ? (
          <Image source={{ uri: member.avatar_url }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
        )}
        <Text style={styles.memberName} numberOfLines={1}>
          {member.full_name}
        </Text>
        {member.isCurrentUser ? <Text style={styles.you}>Tú</Text> : null}
      </View>
      <TimeBar free={free} tasks={tasks} />
      <View style={styles.scale}>
        {SCALE_HOURS.map((hour) => (
          <Text key={hour} style={styles.scaleText}>
            {String(hour).padStart(2, '0')}
          </Text>
        ))}
      </View>
      {freeRanges.length > 0 ? (
        // Cada hueco libre en su propia etiqueta, sin separadores ni rótulo: el verde ya dice «libre»
        <View style={styles.freeRanges}>
          {freeRanges.map((range) => (
            <View key={range.start} style={styles.freeChip}>
              <Text style={styles.freeChipText}>{formatRange(range)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.freeText}>Ocupado todo el día</Text>
      )}
    </View>
  );
}

// El servidor desconecta Google cuando el permiso ha caducado o se ha retirado (invalid_grant):
// se dice, para que no parezca que Google ya no tiene eventos (PA-1703.05)
export const GOOGLE_DESCONECTADO =
  'Google Calendar se ha desconectado porque el permiso ha caducado o se ha retirado. Vuelve a conectarlo en Disponibilidad.';

export default function HouseAvailabilityScreen() {
  const [members, setMembers] = useState<HouseMember[]>([]);
  const [events, setEvents] = useState<CalendarEntry[]>([]);
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  // Mientras se carga no se enseña «no hay compañeros»: aún no se sabe
  const [loading, setLoading] = useState(true);
  // Al recargar arrastrando hacia abajo
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState('');

  // Con `silent` (al recargar arrastrando) no se tapa lo que ya se ve con el indicador de carga
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const from = dateKey(week);
      const to = dateKey(addDays(week, 7));
      // Que Google falle no debe esconder el calendario: se sigue con lo que ya hay guardado
      try {
        const sync = await api('POST', '/availability/google/sync', { from, to });
        if (sync?.connected === false) setMessage(GOOGLE_DESCONECTADO);
      } catch (e) {
        setMessage(errorMessage(e));
      }
      try {
        const [house, calendar] = await Promise.all([
          api('GET', `/availability/apartment/${APARTMENT_ID}`),
          api(
            'GET',
            `/availability/calendar?apartment_id=${encodeURIComponent(APARTMENT_ID)}&from=${from}&to=${to}`,
          ),
        ]);
        setMembers(house.members);
        setEvents(calendar.events);
      } catch (e) {
        setMessage(errorMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [week],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  function changeWeek(amount: number) {
    const next = addDays(week, amount * 7);
    setWeek(next);
    setSelectedDate(dateKey(next));
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/availability');
  }

  // Lo del día elegido
  const dayEvents = events.filter((event) => event.date === selectedDate);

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
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Volver"
            onPress={goBack}
            style={({ pressed, hovered }) => [
              styles.back,
              hovered && styles.backHover,
              pressed && styles.pressed,
            ]}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={C.text} />
          </HoverPressable>
          <Text style={styles.title}>LA CASA</Text>
          <Text style={styles.subtitle}>Cuándo está libre cada persona</Text>
        </View>

        <WeekPicker
          weekStart={week}
          selectedDay={selectedDate}
          onChangeWeek={changeWeek}
          onSelectDay={setSelectedDate}
        />

        {loading ? (
          <View style={styles.loading}>
            <LoadingIndicator color={C.accent} />
          </View>
        ) : members.length === 0 ? (
          <Text style={styles.empty}>Aún no hay nadie más en esta casa.</Text>
        ) : (
          <>
            <Text style={styles.date}>
              {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('es-ES', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </Text>

            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: FREE_COLOR }]} />
                <Text style={styles.legendText}>Libre</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: C.segment }]} />
                <Text style={styles.legendText}>Ocupado</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: TASK_COLOR }]} />
                <Text style={styles.legendText}>Tarea</Text>
              </View>
            </View>

            {members.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                events={dayEvents.filter((event) => event.user_id === member.id)}
              />
            ))}
          </>
        )}
      </ScrollView>
      <Snackbar visible={!!message} onDismiss={() => setMessage('')} duration={3500}>
        {message}
      </Snackbar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 22,
  },
  header: { gap: 6 },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  backHover: { backgroundColor: C.segment, transform: [{ scale: 1.08 }] },
  pressed: { opacity: 0.7 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    color: C.text,
  },
  loading: { alignItems: 'center', paddingVertical: 32 },
  empty: { fontFamily: FONT, fontSize: 13, color: C.secondary, textAlign: 'center' },
  date: {
    fontFamily: FONT,
    fontSize: 20,
    fontWeight: '500',
    color: C.text,
    textTransform: 'capitalize',
  },
  legend: { flexDirection: 'row', gap: 18 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  card: { gap: 10, padding: 16, borderRadius: 22, backgroundColor: C.surface },
  memberHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  avatarPlaceholder: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  avatarText: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.text },
  memberName: { flexShrink: 1, fontFamily: FONT, fontSize: 16, fontWeight: '500', color: C.text },
  you: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: C.accent },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    backgroundColor: C.segment,
    overflow: 'hidden',
  },
  segment: { position: 'absolute', top: 0, bottom: 0, borderRadius: BAR_HEIGHT / 2 },
  segmentFree: { backgroundColor: FREE_COLOR },
  segmentTask: { backgroundColor: TASK_COLOR },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleText: { fontFamily: FONT, fontSize: 11, fontWeight: '300', color: C.secondary },
  freeRanges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  freeChip: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: FREE_COLOR,
  },
  freeChipText: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: FREE_COLOR },
  freeText: { fontFamily: FONT, fontSize: 13, fontWeight: '300', color: C.secondary },
});
