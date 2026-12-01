import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';
import { DAYS, toMinutes, type HouseMember } from '@/lib/availability';

const FONT = 'Aspekta';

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

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function startOfWeek(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

// La barra de cada persona va de las 06:00 a las 24:00
const BAR_FROM = 6 * 60;
const BAR_SPAN = 18 * 60;

export default function HouseAvailabilityScreen() {
  const [members, setMembers] = useState<HouseMember[]>([]);
  const [events, setEvents] = useState<CalendarEntry[]>([]);
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const from = dateKey(week);
    const to = dateKey(addDays(week, 7));
    // Que Google falle no debe esconder el calendario: se sigue con lo que ya hay guardado
    try {
      await api('POST', '/availability/google/sync', { from, to });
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
    }
  }, [week]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function changeWeek(amount: number) {
    const next = addDays(week, amount * 7);
    setWeek(next);
    setSelectedDate(dateKey(next));
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/availability');
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Volver"
            onPress={goBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={C.text} />
          </Pressable>
          <Text style={styles.title}>LA CASA</Text>
          <Text style={styles.subtitle}>Cuándo está ocupada cada persona</Text>
        </View>

        <View style={styles.weekNav}>
          <Pressable accessibilityLabel="Semana anterior" onPress={() => changeWeek(-1)}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={C.accent} />
          </Pressable>
          <Text style={styles.weekTitle}>
            {week.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} –{' '}
            {addDays(week, 6).toLocaleDateString('es-ES', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </Text>
          <Pressable accessibilityLabel="Semana siguiente" onPress={() => changeWeek(1)}>
            <MaterialCommunityIcons name="chevron-right" size={24} color={C.accent} />
          </Pressable>
        </View>

        <View style={styles.dateRow}>
          {DAYS.map((d, index) => {
            const date = addDays(week, index);
            const key = dateKey(date);
            const active = key === selectedDate;
            return (
              <Pressable
                key={key}
                accessibilityLabel={date.toLocaleDateString('es-ES', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                onPress={() => setSelectedDate(key)}
                style={[styles.dateCell, active && styles.dateCellActive]}>
                <Text style={[styles.dateWeekday, active && styles.dateTextActive]}>{d.short}</Text>
                <Text style={[styles.dateNumber, active && styles.dateTextActive]}>
                  {date.getDate()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.selectedDate}>
          {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('es-ES', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </Text>
        <View style={styles.scale}>
          {[6, 12, 18, 24].map((hour) => (
            <Text key={hour} style={styles.scaleText}>
              {String(hour).padStart(2, '0')}h
            </Text>
          ))}
        </View>

        {members.length === 0 ? (
          <Text style={styles.empty}>No hay compañeros en esta casa.</Text>
        ) : null}
        {members.map((member) => {
          const memberEvents = events.filter(
            (event) => event.date === selectedDate && event.user_id === member.id,
          );
          const initial = member.full_name.trim().charAt(0).toUpperCase() || '?';
          return (
            <View key={member.id} style={styles.card}>
              <View style={styles.memberHeader}>
                <View style={styles.memberInfo}>
                  {member.avatar_url ? (
                    <Image source={{ uri: member.avatar_url }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <Text style={styles.avatarText}>{initial}</Text>
                    </View>
                  )}
                  <Text style={styles.memberName}>
                    {member.full_name}
                    {member.isCurrentUser ? ' (tú)' : ''}
                  </Text>
                </View>
                <Text style={styles.memberState}>
                  {memberEvents.length === 0
                    ? 'Libre todo el día'
                    : `${memberEvents.length} franja(s) ocupada(s)`}
                </Text>
              </View>
              <View style={styles.bar}>
                {memberEvents.map((event) => {
                  const from = Math.max(toMinutes(event.start), BAR_FROM);
                  const to = Math.min(toMinutes(event.end), BAR_FROM + BAR_SPAN);
                  if (to <= from) return null;
                  return (
                    <View
                      key={event.id}
                      accessibilityLabel={`${event.title} de ${event.start} a ${event.end}`}
                      style={[
                        styles.busy,
                        event.kind === 'task' && styles.task,
                        {
                          left: `${((from - BAR_FROM) / BAR_SPAN) * 100}%`,
                          width: `${((to - from) / BAR_SPAN) * 100}%`,
                        },
                      ]}
                    />
                  );
                })}
              </View>
              {memberEvents.map((event) => (
                <Text
                  key={`${event.id}-label`}
                  style={event.kind === 'task' ? styles.taskText : styles.busyText}>
                  {event.start}–{event.end} · {event.title}
                </Text>
              ))}
            </View>
          );
        })}
        {members.length > 0 && !events.some((event) => event.date === selectedDate) ? (
          <Text style={styles.empty}>Sin franjas ocupadas ni tareas asignadas este día.</Text>
        ) : null}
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
    gap: 16,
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
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: { fontFamily: FONT, fontSize: 13, fontWeight: '300', fontStyle: 'italic', color: C.text },
  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dateCell: {
    width: 42,
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    gap: 2,
    backgroundColor: C.surface,
  },
  dateCellActive: { backgroundColor: C.accent },
  dateWeekday: { fontFamily: FONT, fontSize: 11, fontWeight: '500', color: C.secondary },
  dateNumber: { fontFamily: FONT, fontSize: 16, fontWeight: '600', color: C.text },
  dateTextActive: { color: C.onPrimary },
  selectedDate: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '600',
    color: C.text,
    textTransform: 'capitalize',
  },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleText: { fontFamily: FONT, fontSize: 11, color: C.secondary },
  empty: { fontFamily: FONT, fontSize: 13, color: C.secondary, textAlign: 'center' },
  card: {
    padding: 12,
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  memberHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  memberInfo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 24, height: 24, borderRadius: 12 },
  avatarPlaceholder: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.peach,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: FONT, fontSize: 12, fontWeight: '600', color: C.text },
  memberName: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.text },
  memberState: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  bar: { height: 18, borderRadius: 9, backgroundColor: C.segment, overflow: 'hidden' },
  busy: { position: 'absolute', top: 0, bottom: 0, backgroundColor: C.tones.entertainment.border },
  task: { backgroundColor: C.accent },
  busyText: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  taskText: { fontFamily: FONT, fontSize: 12, fontWeight: '600', color: C.accent },
  pressed: { opacity: 0.7 },
});
