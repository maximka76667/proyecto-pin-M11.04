import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast, useToast } from '@/components/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Overlay } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { saveVerifier, takeVerifier } from '@/lib/auth-exchange';
import {
  DAYS,
  HOUR_SECTIONS,
  blocksToHours,
  hourLabel,
  hoursToBlocks,
  type Day,
  type MyBlock,
} from '@/lib/availability';
import { useAppLanguage, WEEKDAY_SHORT_BY_LANGUAGE } from '@/lib/i18n';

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
  const language = useAppLanguage();
  const weekdays = WEEKDAY_SHORT_BY_LANGUAGE[language];
  // En móviles estrechos (320 px) el título y la fila de días no cabían (H28); adjustsFontSizeToFit
  // no hace nada en la web
  const narrow = useWindowDimensions().width < 360;
  const { connected: googleCallback, calendar_code: returnedCalendarCode } = useLocalSearchParams<{
    connected?: string;
    calendar_code?: string;
  }>();
  const [day, setDay] = useState<Day>(() => DAYS[(new Date().getDay() + 6) % 7].key);
  // Lo último guardado en el servidor: de ahí se conservan las horas que la cuadrícula no enseña
  const [saved, setSaved] = useState<MyBlock[]>([]);
  const [selection, setSelection] = useState<Selection>(() => selectionFrom([]));
  const [saving, setSaving] = useState(false);
  // Guardar sin ninguna hora deja a esa persona fuera del reparto: se pregunta antes (H33)
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  // Al recargar arrastrando hacia abajo
  const [refreshing, setRefreshing] = useState(false);
  // Hasta que no se han leído de verdad las horas guardadas no se puede editar ni guardar: si no,
  // una carga fallida dejaría todo vacío y «Guardar» borraría la semana entera
  const [loaded, setLoaded] = useState(false);
  // Mientras se leen las horas guardadas (para enseñar una carga y no una cuadrícula vacía)
  const [loadingHours, setLoadingHours] = useState(true);
  const toast = useToast(
    googleCallback === '1'
      ? { text: 'Google Calendar conectado.' }
      : googleCallback === '0'
        ? {
            text: 'No se pudo conectar Google Calendar. Revisa el consentimiento e inténtalo de nuevo.',
            tone: 'error',
          }
        : undefined,
  );
  const showToast = toast.show;
  const [googleConnected, setGoogleConnected] = useState(googleCallback === '1');
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/chores');
  }

  const loadMine = useCallback(async () => {
    setLoadingHours(true);
    try {
      const mine = await api('GET', '/availability/me');
      setSaved(mine.blocks);
      setSelection(selectionFrom(mine.blocks));
      setLoaded(true);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setLoadingHours(false);
    }
  }, [showToast]);

  // Que falle lo de Google no debe impedir editar las horas
  const loadGoogle = useCallback(async () => {
    try {
      const google = await api('GET', '/availability/google/status');
      setGoogleConnected(google.connected);
      setGoogleConfigured(google.configured);
    } catch {
      // Es secundario: se queda como estaba
    }
  }, []);

  // Las horas se leen una vez (o hasta que se consigan leer): volver a la pantalla, por ejemplo
  // desde la vista de la casa, no debe tirar lo que se haya marcado sin guardar
  useFocusEffect(
    useCallback(() => {
      if (!loaded) void loadMine();
      void loadGoogle();
    }, [loaded, loadMine, loadGoogle]),
  );

  // Recargar arrastrando hacia abajo: vuelve a leer las horas guardadas y lo de Google. Lo que se
  // haya marcado sin guardar se pierde, porque es justo lo que se pide al recargar
  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadMine(), loadGoogle()]);
    setRefreshing(false);
  };

  function toggle(hour: number) {
    if (!loaded) return;
    setSelection((current) => {
      const hours = new Set(current[day]);
      if (hours.has(hour)) hours.delete(hour);
      else hours.add(hour);
      return { ...current, [day]: hours };
    });
  }

  async function save(force = false) {
    if (!loaded) {
      showToast('Todavía no se han cargado tus horas. Inténtalo de nuevo en un momento.', 'info');
      return;
    }
    // Se guarda la semana entera: lo que se ve marcado, más lo de la madrugada que ya había
    const blocks = DAYS.flatMap(({ key }) =>
      hoursToBlocks(
        key,
        selection[key],
        saved.filter((b) => b.day_of_week === key),
      ),
    );
    if (blocks.length === 0 && !force) {
      setConfirmEmpty(true);
      return;
    }
    setConfirmEmpty(false);
    setSaving(true);
    try {
      const result = await api('PUT', '/availability/me', {
        blocks: blocks.map(({ day_of_week, start, end }) => ({ day_of_week, start, end })),
      });
      setSaved(result.blocks);
      setSelection(selectionFrom(result.blocks));
      showToast('Disponibilidad guardada');
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  // Guarda la conexión con la sesión de esta cuenta
  const finishGoogle = useCallback(
    async (calendarCode: string, nonce: string) => {
      await api('POST', '/availability/google/complete', { calendar_code: calendarCode, nonce });
      setGoogleConnected(true);
      showToast('Google Calendar conectado.');
    },
    [showToast],
  );

  // Vuelta de Google en la web: termina la conexión con el nonce guardado al empezar
  useEffect(() => {
    if (!returnedCalendarCode) return;
    void (async () => {
      const nonce = await takeVerifier('calendar');
      router.setParams({ calendar_code: undefined });
      try {
        if (!nonce) throw new Error('No se pudo conectar Google Calendar. Vuelve a intentarlo.');
        await finishGoogle(returnedCalendarCode, nonce);
      } catch (e) {
        showToast(errorMessage(e), 'error');
      }
    })();
  }, [returnedCalendarCode, finishGoogle, showToast]);

  async function connectGoogle() {
    setConnectingGoogle(true);
    try {
      const connectPath =
        Platform.OS === 'web'
          ? '/availability/google/connect?platform=web'
          : '/availability/google/connect';
      // El nonce demuestra al volver que esta app empezó la conexión: el backend solo la guarda en
      // la cuenta con la sesión abierta y con este nonce (POST /availability/google/complete)
      const { url, nonce } = await api('GET', connectPath);
      if (Platform.OS === 'web') {
        // La página vuelve a /availability?calendar_code=…: el efecto de arriba la termina
        await saveVerifier('calendar', nonce);
        window.location.assign(url);
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(
        url,
        'frontend://calendar/google-callback',
      );
      if (result.type !== 'success') return;
      const calendarCode = new URL(result.url).searchParams.get('calendar_code');
      if (!calendarCode) {
        showToast('No se pudo conectar Google Calendar', 'error');
        return;
      }
      await finishGoogle(calendarCode, nonce);
    } catch (e) {
      showToast(errorMessage(e), 'error');
    } finally {
      setConnectingGoogle(false);
    }
  }

  async function disconnectGoogle() {
    try {
      await api('DELETE', '/availability/google');
      setGoogleConnected(false);
      showToast('Google Calendar desconectado', 'info');
    } catch (e) {
      showToast(errorMessage(e), 'error');
    }
  }

  const selected = selection[day];
  const googleDisabled = !googleConfigured || connectingGoogle || googleConnected;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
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
          <BackButton onPress={goBack} />
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.title, narrow && styles.titleNarrow]}>
            DISPONIBILIDAD
          </Text>
          <Text style={styles.subtitle}>
            Detalla qué momentos dispones para realizar las tareas
          </Text>
        </View>

        <View style={styles.daysRow}>
          {DAYS.map((d, index) => {
            const active = d.key === day;
            return (
              <HoverPressable
                key={d.key}
                accessibilityLabel={d.long}
                // Botón con estado «pulsado» y no accessibilityState: en la web react-native-web
                // ya no lee accessibilityState y el lector no sabría qué día se está editando
                // (RNF-02, hallazgo 11). No se usa radio ni tab: piden moverse con las flechas
                accessibilityRole="button"
                aria-pressed={active}
                onPress={() => setDay(d.key)}>
                {({ progress }) => (
                  <Animated.View
                    style={[
                      styles.day,
                      narrow && styles.dayNarrow,
                      active && styles.dayActive,
                      {
                        transform: [
                          {
                            scale: progress.interpolate({
                              inputRange: [0, 1, 2],
                              outputRange: [1, 1.1, 0.94],
                            }),
                          },
                        ],
                      },
                      !active && {
                        backgroundColor: progress.interpolate({
                          inputRange: [0, 1, 2],
                          outputRange: [C.surface, C.segment, C.segment],
                          extrapolate: 'clamp',
                        }),
                      },
                    ]}>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[styles.dayText, active && styles.dayTextActive]}>
                      {weekdays[index]}
                    </Text>
                  </Animated.View>
                )}
              </HoverPressable>
            );
          })}
        </View>

        <HoverPressable
          accessibilityRole="button"
          disabled={googleDisabled}
          onPress={() => void connectGoogle()}
          style={({ pressed, hovered }) => [
            styles.google,
            !googleConfigured && styles.googleOff,
            hovered && !googleDisabled && styles.googleHover,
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
        </HoverPressable>
        {googleConnected ? (
          <View style={styles.googleNote}>
            <Text style={styles.noteText}>
              Las horas con eventos de tu calendario cuentan como ocupadas.
            </Text>
            <HoverPressable accessibilityRole="button" onPress={() => void disconnectGoogle()}>
              {({ hovered }) => (
                <Text style={[styles.link, hovered && styles.linkHover]}>Desconectar</Text>
              )}
            </HoverPressable>
          </View>
        ) : !googleConfigured ? (
          <Text style={styles.noteText}>Falta configurar OAuth de Google en el servidor.</Text>
        ) : null}

        {loaded ? (
          HOUR_SECTIONS.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {chunk(section.hours, 3).map((row) => (
                <View key={row[0]} style={styles.chipRow}>
                  {row.map((hour) => {
                    const on = selected.has(hour);
                    return (
                      <HoverPressable
                        key={hour}
                        accessibilityRole="checkbox"
                        accessibilityLabel={`Libre a las ${hourLabel(hour)}`}
                        // aria-checked y no accessibilityState: en la web, react-native-web 0.21 ya
                        // no lee accessibilityState y el lector de pantalla no sabría si está
                        // marcada (RNF-02). En el móvil funciona igual
                        aria-checked={on}
                        disabled={!loaded}
                        onPress={() => toggle(hour)}
                        style={({ pressed, hovered }) => [
                          styles.chip,
                          on && styles.chipOn,
                          hovered && !on && styles.chipHover,
                          hovered && styles.hoverScaleSmall,
                          pressed && styles.pressed,
                        ]}>
                        {({ hovered }) => (
                          <Text
                            style={[
                              styles.chipText,
                              on && styles.chipTextOn,
                              hovered && !on && styles.chipTextHover,
                            ]}>
                            {hourLabel(hour)}
                          </Text>
                        )}
                      </HoverPressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ))
        ) : loadingHours ? (
          <View style={styles.loading}>
            <LoadingIndicator size="large" color={C.accent} />
          </View>
        ) : (
          <View style={styles.retry}>
            <Text style={styles.retryText}>No se han podido cargar tus horas.</Text>
            <HoverPressable accessibilityRole="button" onPress={() => void loadMine()}>
              {({ hovered }) => (
                <Text style={[styles.link, hovered && styles.linkHover]}>Reintentar</Text>
              )}
            </HoverPressable>
          </View>
        )}

        <HoverPressable
          accessibilityRole="button"
          disabled={saving || !loaded}
          onPress={() => void save()}
          style={({ pressed, hovered }) => [
            styles.save,
            hovered && !saving && loaded && styles.saveHover,
            (pressed || saving || !loaded) && styles.pressed,
          ]}>
          <Text style={styles.saveText}>{saving ? 'Guardando…' : 'Guardar disponibilidad'}</Text>
        </HoverPressable>

        <HoverPressable
          accessibilityRole="link"
          onPress={() => router.push('/availability/house' as Href)}>
          {({ hovered }) => (
            <Text style={[styles.link, styles.houseLink, hovered && styles.linkHover]}>
              Ver la disponibilidad de la casa
            </Text>
          )}
        </HoverPressable>
      </ScrollView>
      <ConfirmDialog
        visible={confirmEmpty}
        title="Guardar sin horas"
        message="Sin ninguna hora disponible no se te asignarán tareas en el reparto. ¿Guardar igualmente?"
        confirmLabel="Guardar sin horas"
        icon="calendar-remove-outline"
        tone="primary"
        onCancel={() => setConfirmEmpty(false)}
        onConfirm={() => void save(true)}
      />
      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={3500}>
        {toast.text}
      </Toast>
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
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // 44×44: zona táctil mínima (PA-1698.03)

  header: { gap: 6 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  titleNarrow: { fontSize: 32, lineHeight: 40 },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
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
  // 7 × 40 = 280 px: lo que queda a 320 px con los márgenes
  dayNarrow: { width: 40, height: 40, borderRadius: 20 },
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
    backgroundColor: Overlay.tint,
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
  loading: { alignItems: 'center', paddingVertical: 48 },
  retry: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  retryText: { fontFamily: FONT, fontSize: 14, fontWeight: '300', color: C.secondary },
  hoverScaleSmall: { transform: [{ scale: 1.05 }] },
  googleHover: { transform: [{ scale: 1.02 }], ...LIME_GLOW },
  chipHover: { borderColor: C.secondary },
  chipTextHover: { color: C.secondary },
  saveHover: { transform: [{ scale: 1.04 }], ...LIME_GLOW },
  linkHover: { color: C.text },
});
