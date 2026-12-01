import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { api, errorMessage } from '@/lib/api';
import {
  DAYS,
  HOUR_SECTIONS,
  blocksToHours,
  hourLabel,
  hoursToBlocks,
  type Day,
  type MyBlock,
} from '@/lib/availability';

const FONT = 'Aspekta';
const CHIP_SELECTED = C.tones.maintenance.border;

type Selection = Record<Day, Set<number>>;

// Cada día lleva sus casillas marcadas, sacadas de las franjas libres guardadas
function selectionFrom(blocks: MyBlock[]): Selection {
  const selection = {} as Selection;
  for (const { key } of DAYS) {
    selection[key] = blocksToHours(blocks.filter((b) => b.day_of_week === key));
  }
  return selection;
}

// De tres en tres, que es como las dibuja el diseño
function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

export default function AvailabilityScreen() {
  const { connected: googleCallback } = useLocalSearchParams<{ connected?: string }>();
  const [day, setDay] = useState<Day>(() => DAYS[(new Date().getDay() + 6) % 7].key);
  // Lo último guardado en el servidor: de ahí se conservan las horas que la cuadrícula no enseña
  const [saved, setSaved] = useState<MyBlock[]>([]);
  const [selection, setSelection] = useState<Selection>(() => selectionFrom([]));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(
    googleCallback === '1'
      ? 'Google Calendar conectado.'
      : googleCallback === '0'
        ? 'No se pudo conectar Google Calendar. Revisa el consentimiento e inténtalo de nuevo.'
        : '',
  );
  const [googleConnected, setGoogleConnected] = useState(googleCallback === '1');
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/chores');
  }

  const load = useCallback(async () => {
    try {
      const [mine, google] = await Promise.all([
        api('GET', '/availability/me'),
        api('GET', '/availability/google/status'),
      ]);
      setSaved(mine.blocks);
      setSelection(selectionFrom(mine.blocks));
      setGoogleConnected(google.connected);
      setGoogleConfigured(google.configured);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function toggle(hour: number) {
    setSelection((current) => {
      const hours = new Set(current[day]);
      if (hours.has(hour)) hours.delete(hour);
      else hours.add(hour);
      return { ...current, [day]: hours };
    });
  }

  async function save() {
    // Se guarda la semana entera: lo que se ve marcado, más lo de la madrugada que ya había
    const blocks = DAYS.flatMap(({ key }) =>
      hoursToBlocks(
        key,
        selection[key],
        saved.filter((b) => b.day_of_week === key),
      ),
    );
    setSaving(true);
    try {
      const result = await api('PUT', '/availability/me', {
        blocks: blocks.map(({ day_of_week, start, end }) => ({ day_of_week, start, end })),
      });
      setSaved(result.blocks);
      setSelection(selectionFrom(result.blocks));
      setMessage('Disponibilidad guardada');
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function connectGoogle() {
    setConnectingGoogle(true);
    try {
      const connectPath =
        Platform.OS === 'web'
          ? '/availability/google/connect?platform=web'
          : '/availability/google/connect';
      const { url } = await api('GET', connectPath);
      if (Platform.OS === 'web') {
        window.location.assign(url);
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(
        url,
        'frontend://calendar/google-callback',
      );
      if (result.type !== 'success') return;
      const status = await api('GET', '/availability/google/status');
      setGoogleConnected(status.connected);
      setMessage(
        status.connected ? 'Google Calendar conectado.' : 'No se pudo conectar Google Calendar',
      );
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setConnectingGoogle(false);
    }
  }

  async function disconnectGoogle() {
    try {
      await api('DELETE', '/availability/google');
      setGoogleConnected(false);
      setMessage('Google Calendar desconectado');
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }

  const selected = selection[day];
  const googleDisabled = !googleConfigured || connectingGoogle || googleConnected;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Volver"
            onPress={goBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={C.text} />
          </Pressable>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.title}>
            DISPONIBILIDAD
          </Text>
          <Text style={styles.subtitle}>
            Detalla qué momentos dispones para realizar las tareas
          </Text>
        </View>

        <View style={styles.daysRow}>
          {DAYS.map((d) => {
            const active = d.key === day;
            return (
              <Pressable
                key={d.key}
                accessibilityLabel={d.long}
                accessibilityState={{ selected: active }}
                onPress={() => setDay(d.key)}
                style={({ pressed }) => [
                  styles.day,
                  active && styles.dayActive,
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.dayText, active && styles.dayTextActive]}>{d.short}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={googleDisabled}
          onPress={() => void connectGoogle()}
          style={({ pressed }) => [
            styles.google,
            !googleConfigured && styles.googleOff,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.googleText}>
            {connectingGoogle
              ? 'Conectando…'
              : googleConnected
                ? 'Google Calendar conectado'
                : 'Conectar con Google Calendar'}
          </Text>
          <View style={styles.googleArrow}>
            <MaterialCommunityIcons
              name={googleConnected ? 'check' : 'chevron-right'}
              size={18}
              color={C.onPrimary}
            />
          </View>
        </Pressable>
        {googleConnected ? (
          <View style={styles.googleNote}>
            <Text style={styles.noteText}>
              Las horas con eventos de tu calendario cuentan como ocupadas.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void disconnectGoogle()}>
              <Text style={styles.link}>Desconectar</Text>
            </Pressable>
          </View>
        ) : !googleConfigured ? (
          <Text style={styles.noteText}>Falta configurar OAuth de Google en el servidor.</Text>
        ) : null}

        {HOUR_SECTIONS.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {chunk(section.hours, 3).map((row) => (
              <View key={row[0]} style={styles.chipRow}>
                {row.map((hour) => {
                  const on = selected.has(hour);
                  return (
                    <Pressable
                      key={hour}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`Libre a las ${hourLabel(hour)}`}
                      accessibilityState={{ checked: on }}
                      onPress={() => toggle(hour)}
                      style={({ pressed }) => [
                        styles.chip,
                        on && styles.chipOn,
                        pressed && styles.pressed,
                      ]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {hourLabel(hour)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ))}

        <Pressable
          accessibilityRole="button"
          disabled={saving}
          onPress={() => void save()}
          style={({ pressed }) => [styles.save, (pressed || saving) && styles.pressed]}>
          <Text style={styles.saveText}>{saving ? 'Guardando…' : 'Guardar disponibilidad'}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/availability/house' as Href)}>
          <Text style={[styles.link, styles.houseLink]}>Ver la disponibilidad de la casa</Text>
        </Pressable>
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
    fontStyle: 'italic',
    color: C.text,
  },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  day: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  dayActive: { backgroundColor: C.accent, ...LIME_GLOW },
  dayText: { fontFamily: FONT, fontSize: 17, fontWeight: '500', color: C.text },
  dayTextActive: { color: C.onPrimary },
  google: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 23,
    backgroundColor: C.accent,
  },
  googleOff: { opacity: 0.5 },
  googleText: { fontFamily: FONT, fontSize: 17, fontWeight: '500', color: C.onPrimary },
  googleArrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  googleNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  noteText: { flex: 1, fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  section: { gap: 12 },
  sectionTitle: { fontFamily: FONT, fontSize: 20, fontWeight: '400', color: C.text },
  chipRow: { flexDirection: 'row', gap: 12 },
  chip: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipOn: { backgroundColor: CHIP_SELECTED, borderColor: CHIP_SELECTED },
  chipText: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.border },
  chipTextOn: { fontWeight: '500', color: C.onPrimary },
  save: {
    alignSelf: 'center',
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 22,
    borderRadius: 19,
    backgroundColor: C.accent,
  },
  saveText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.onPrimary },
  link: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.secondary,
    textDecorationLine: 'underline',
  },
  houseLink: { alignSelf: 'center' },
  pressed: { opacity: 0.7 },
});
