import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import { CountPill } from '@/components/count-pill';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Text } from '@/components/localized-ui';
import { Toast, useToast } from '@/components/toast';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';
import {
  formatAtTime,
  formatDayShortMonth,
  translateText,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';

const FONT = 'Aspekta';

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

// "8 dic a las 09:30"
function slot(assignment: SwapAssignment, language: AppLanguage) {
  const [year, month, day] = assignment.due_date.slice(0, 10).split('-').map(Number);
  const date = formatDayShortMonth(new Date(year, month - 1, day), language);
  return assignment.due_time
    ? formatAtTime(date, assignment.due_time.slice(0, 5), language)
    : date;
}

type CardAction = { label: string; onPress: () => void; destructive?: boolean };

// Una solicitud: las dos tareas que se cambian, quién da cuál y, si hay, sus botones
function SwapCard({
  request,
  done,
  busy,
  highlighted,
  actions = [],
}: {
  request: SwapRequest;
  done?: boolean;
  busy: boolean;
  highlighted: boolean;
  actions?: CardAction[];
}) {
  const language = useAppLanguage();
  const received = request.to_user_id === USER_ID;
  const other = received ? request.from_user.full_name : request.to_user.full_name;
  // Lo mío y lo del otro, sea quien sea el que la pidió
  const mine = received ? request.to_assignment : request.from_assignment;
  const theirs = received ? request.from_assignment : request.to_assignment;
  const heading = done
    ? received
      ? `Aceptaste el cambio con ${other}`
      : `${other} aceptó tu cambio`
    : received
      ? `${other} te pide un cambio`
      : `Esperando a ${other}`;
  return (
    <View style={[styles.card, highlighted && styles.cardHighlighted]}>
      <View style={styles.cardHeader}>
        <MaterialCommunityIcons
          name={done ? 'check-circle-outline' : 'swap-horizontal'}
          size={20}
          color={done ? C.secondary : C.accent}
        />
        <Text style={styles.cardTitle}>{heading}</Text>
      </View>
      <View style={styles.trade}>
        <View style={styles.side}>
          <Text style={styles.sideLabel}>{done ? 'DISTE' : 'DAS'}</Text>
          <Text style={styles.sideTask} numberOfLines={2}>
            {mine.task.title}
          </Text>
          <Text style={styles.sideSlot}>{slot(mine, language)}</Text>
        </View>
        <MaterialCommunityIcons name="arrow-left-right" size={18} color={C.secondary} />
        <View style={styles.side}>
          <Text style={styles.sideLabel}>{done ? 'RECIBISTE' : 'RECIBES'}</Text>
          <Text style={styles.sideTask} numberOfLines={2}>
            {theirs.task.title}
          </Text>
          <Text style={styles.sideSlot}>{slot(theirs, language)}</Text>
        </View>
      </View>
      {request.ignore_calendar && !done ? (
        <Text style={styles.ignored}>
          Pedido ignorando el calendario: no se mira si estáis ocupados.
        </Text>
      ) : null}
      {actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map((action) => (
            <HoverPressable
              key={action.label}
              accessibilityRole="button"
              disabled={busy}
              onPress={action.onPress}
              style={({ pressed, hovered }) => [
                styles.button,
                action.destructive ? styles.buttonSecondary : styles.buttonPrimary,
                hovered && styles.buttonHover,
                busy && styles.disabled,
                pressed && styles.pressed,
              ]}>
              <Text
                style={action.destructive ? styles.buttonSecondaryText : styles.buttonPrimaryText}>
                {action.label}
              </Text>
            </HoverPressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      {/* El número va en la pastilla; el lector de pantalla lee los dos juntos */}
      <View
        accessible
        accessibilityRole="header"
        aria-label={`${translateText(title)}, ${count}`}
        style={styles.sectionHeader}>
        <Text style={styles.sectionLabel}>{title}</Text>
        <CountPill count={count} />
      </View>
      {children}
    </View>
  );
}

// Intercambios: las solicitudes pendientes (también están en Tareas) y el historial de los
// cambios hechos. Se llega desde el botón de Tareas, Inicio y los avisos (swapId la resalta)
export default function SwapsInboxScreen() {
  // Sin texto de aviso por la URL: lo que viniera en ella se enseñaba tal cual dentro de la app
  // (un enlace podía poner cualquier mensaje). Ninguna pantalla lo usaba
  const { swapId } = useLocalSearchParams<{ swapId?: string }>();
  const [requests, setRequests] = useState<SwapRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [acting, setActing] = useState(false);
  const toast = useToast();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = (await api(
        'GET',
        `/tasks/swap-requests?apartment_id=${encodeURIComponent(APARTMENT_ID)}`,
      )) as SwapRequest[];
      setRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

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

  const act = async (id: string, method: 'POST' | 'DELETE', suffix: string, success: string) => {
    if (acting) return;
    setActing(true);
    try {
      await api(method, `/tasks/swap-requests/${encodeURIComponent(id)}${suffix}`);
      toast.show(success);
      await load(true);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setActing(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chores' as Href);
  };

  // La del aviso, primero
  const first = (items: SwapRequest[]) =>
    swapId ? [...items].sort((a, b) => Number(b.id === swapId) - Number(a.id === swapId)) : items;
  const mineOnly = requests.filter((r) => r.to_user_id === USER_ID || r.from_user_id === USER_ID);
  const received = first(
    mineOnly.filter((r) => r.status === 'pending' && r.to_user_id === USER_ID),
  );
  const sent = first(mineOnly.filter((r) => r.status === 'pending' && r.from_user_id === USER_ID));
  const history = first(mineOnly.filter((r) => r.status === 'completed'));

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
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" style={styles.title}>
            INTERCAMBIOS
          </Text>
          <Text style={styles.subtitle}>
            Para pedir uno, desliza a la izquierda una tarea tuya en Tareas
          </Text>
        </View>

        {loading ? (
          <View style={styles.center}>
            <LoadingIndicator color={C.accent} />
          </View>
        ) : error ? (
          <View style={styles.retry}>
            <Text style={styles.error}>{error}</Text>
            <HoverPressable accessibilityRole="button" onPress={() => void load()}>
              {({ hovered }) => (
                <Text style={[styles.link, hovered && styles.linkHover]}>Reintentar</Text>
              )}
            </HoverPressable>
          </View>
        ) : received.length + sent.length + history.length === 0 ? (
          <Text style={styles.empty}>Todavía no has hecho ningún intercambio.</Text>
        ) : (
          <>
            {received.length > 0 ? (
              <Section title="Recibidas" count={received.length}>
                {received.map((request) => (
                  <SwapCard
                    key={request.id}
                    request={request}
                    busy={acting}
                    highlighted={request.id === swapId}
                    actions={[
                      {
                        label: 'Aceptar',
                        onPress: () =>
                          void act(
                            request.id,
                            'POST',
                            '/accept',
                            'Intercambio aceptado. Tareas reasignadas.',
                          ),
                      },
                      {
                        label: 'Rechazar',
                        destructive: true,
                        onPress: () =>
                          void act(
                            request.id,
                            'POST',
                            '/reject',
                            'Solicitud de intercambio rechazada.',
                          ),
                      },
                    ]}
                  />
                ))}
              </Section>
            ) : null}
            {sent.length > 0 ? (
              <Section title="Enviadas" count={sent.length}>
                {sent.map((request) => (
                  <SwapCard
                    key={request.id}
                    request={request}
                    busy={acting}
                    highlighted={request.id === swapId}
                    actions={[
                      {
                        label: 'Cancelar solicitud',
                        destructive: true,
                        onPress: () =>
                          void act(request.id, 'DELETE', '', 'Solicitud de intercambio cancelada.'),
                      },
                    ]}
                  />
                ))}
              </Section>
            ) : null}
            {history.length > 0 ? (
              <Section title="Hechos" count={history.length}>
                {history.map((request) => (
                  <SwapCard
                    key={request.id}
                    request={request}
                    done
                    busy={acting}
                    highlighted={request.id === swapId}
                  />
                ))}
              </Section>
            ) : null}
          </>
        )}
        {/* La barra flota encima: hueco para que lo último no quede debajo */}
        <BottomNavSpacer overlap={54} />
      </ScrollView>
      <Toast
        visible={toast.visible}
        tone={toast.tone}
        onDismiss={toast.hide}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 22,
  },
  header: { gap: 6 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: { fontFamily: FONT, fontSize: 13, fontWeight: '300', color: C.text },
  center: { alignItems: 'center', paddingVertical: 40 },
  retry: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  error: { fontFamily: FONT, fontSize: 14, color: C.error, textAlign: 'center' },
  empty: {
    paddingVertical: 24,
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '300',
    color: C.secondary,
    textAlign: 'center',
  },
  link: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.secondary,
    textDecorationLine: 'underline',
  },
  linkHover: { color: C.text },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionLabel: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: C.secondary,
  },
  card: {
    gap: 12,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  cardHighlighted: { borderColor: C.accent },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  trade: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  side: { flex: 1, gap: 2 },
  sideLabel: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: C.secondary,
  },
  sideTask: { fontFamily: FONT, fontSize: 14, fontWeight: '600', color: C.text },
  sideSlot: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  ignored: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  actions: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 21,
    borderWidth: 1,
  },
  buttonPrimary: { borderColor: C.buttonBorder, backgroundColor: C.accent },
  buttonSecondary: { borderColor: C.border, backgroundColor: 'transparent' },
  buttonHover: { opacity: 0.88 },
  buttonPrimaryText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.onPrimary },
  buttonSecondaryText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.error },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
});
