import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import { HoverPressable } from '@/components/hover-pressable';
import { Text } from '@/components/localized-ui';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { Toast, useToast } from '@/components/toast';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { PersonColors, Theme } from '@/constants/theme';
import { ApiError, errorMessage } from '@/lib/api';
import {
  formatDayShortMonth,
  translateText,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';
import {
  destination,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unreadChanged,
  type AppNotification,
  type NotificationCategory,
  type NotificationType,
} from '@/lib/notifications';

const FONT = 'Aspekta';

// Notificaciones de tareas (UT1019) y de gastos (UT1018). Se llega desde Inicio tocando en
// Notificaciones
type Look = {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
};

const looks: Record<NotificationType, Look> = {
  task_assigned: { icon: 'clipboard-account-outline', color: PersonColors.pink },
  task_due_soon: { icon: 'clock-alert-outline', color: PersonColors.yellow },
  task_overdue: { icon: 'calendar-alert', color: C.error },
  swap_requested: { icon: 'swap-horizontal', color: PersonColors.orange },
  swap_accepted: { icon: 'check-circle-outline', color: C.accent },
  swap_rejected: { icon: 'close-circle-outline', color: C.error },
  verification_requested: { icon: 'clipboard-check-outline', color: PersonColors.yellow },
  verification_approved: { icon: 'check-decagram-outline', color: C.accent },
  verification_rejected: { icon: 'clipboard-remove-outline', color: C.error },
  expense_added: { icon: 'cash-plus', color: PersonColors.orange },
  expense_updated: { icon: 'pencil-outline', color: PersonColors.blue },
  expense_deleted: { icon: 'trash-can-outline', color: C.secondary },
  payment_marked: { icon: 'cash-clock', color: PersonColors.yellow },
  payment_confirmed: { icon: 'cash-check', color: C.accent },
  payment_rejected: { icon: 'cash-remove', color: C.error },
  member_joined: { icon: 'account-plus-outline', color: C.accent },
  member_left: { icon: 'account-minus-outline', color: C.secondary },
  note_mention: { icon: 'at', color: PersonColors.blue },
};

// Filtros del panel (UT1018)
const categories: { value: NotificationCategory; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'tasks', label: 'Tareas' },
  { value: 'finances', label: 'Gastos' },
];

// Estado vacío de cada filtro: un mensaje amable en vez de una pantalla en blanco
const emptyStates: Record<
  NotificationCategory,
  { icon: keyof typeof MaterialCommunityIcons.glyphMap; title: string; text: string }
> = {
  all: {
    icon: 'bell-check-outline',
    title: 'No tienes notificaciones nuevas',
    text: 'Aquí verás las tareas que te asignen, los intercambios que te pidan, las tareas a punto de vencer y los gastos y pagos de tu casa.',
  },
  tasks: {
    icon: 'clipboard-check-outline',
    title: 'No tienes avisos de tareas',
    text: 'Aquí verás las tareas que te asignen, los intercambios que te pidan y las que estén a punto de vencer.',
  },
  finances: {
    icon: 'wallet-outline',
    title: 'Todo al día con tus finanzas',
    text: 'Aquí verás los gastos que te carguen tus compañeros y los pagos que tengas que confirmar.',
  },
};

// Por si el backend añade un tipo que esta versión de la app todavía no conoce
const defaultLook: Look = { icon: 'bell-outline', color: C.secondary };

// "hace 5 min", "hace 2 h", "ayer"… y, a partir de una semana, la fecha
function timeAgo(createdAt: string, now: number, language: AppLanguage) {
  const created = new Date(createdAt);
  const minutes = Math.floor((now - created.getTime()) / 60_000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  return formatDayShortMonth(created, language);
}

function unreadSummary(unread: number) {
  if (unread === 0) return 'Estás al día';
  return unread === 1 ? '1 aviso sin leer' : `${unread} avisos sin leer`;
}

export default function NotificationsScreen() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  // Momento de la última carga: con él se calcula el «hace 5 min» de cada aviso
  const [loadedAt, setLoadedAt] = useState(0);
  const [category, setCategory] = useState<NotificationCategory>('all');
  // Solo cuenta la respuesta de la última petición: si se cambia de filtro antes de que llegue
  // la anterior, la vieja no pisa la lista nueva
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    setError('');
    try {
      const data = await fetchNotifications(APARTMENT_ID, { category });
      if (request !== lastRequest.current) return;
      setItems(data);
      setLoadedAt(Date.now());
    } catch (e) {
      if (request !== lastRequest.current) return;
      setError(errorMessage(e));
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [category]);

  // Se vuelve a cargar al volver de la tarea o del intercambio que abrió un aviso
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const retry = () => {
    setLoading(true);
    void load();
  };

  // Al cambiar de filtro la lista se vacía y se vuelve a pedir (useFocusEffect, porque `load`
  // cambia con el filtro)
  const changeCategory = (next: NotificationCategory) => {
    if (next === category) return;
    setItems([]);
    setError('');
    setLoading(true);
    setCategory(next);
  };

  const setRead = (id: string, isRead: boolean) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, is_read: isRead } : item)),
    );
  };

  // El aviso pasa a leído al momento, sin esperar la respuesta del servidor. Si al final no se
  // ha podido guardar, vuelve a salir como no leído
  const markAsRead = async (id: string) => {
    setRead(id, true);
    try {
      await markNotificationRead(id);
    } catch (e) {
      // El aviso ya no existe, p. ej. porque el compañero ha cancelado su solicitud
      if (e instanceof ApiError && e.status === 404) {
        setItems((current) => current.filter((item) => item.id !== id));
        return;
      }
      setRead(id, false);
      toast.show('No se ha podido marcar como leída. Inténtalo de nuevo', 'error');
    }
  };

  // M5: todos a leídos al momento; si el servidor falla, vuelven como estaban
  const [markingAll, setMarkingAll] = useState(false);
  const markAllAsRead = async () => {
    const before = items;
    setMarkingAll(true);
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    try {
      await markAllNotificationsRead(APARTMENT_ID);
      unreadChanged();
    } catch {
      setItems(before);
      toast.show('No se han podido marcar como leídas. Inténtalo de nuevo', 'error');
    } finally {
      setMarkingAll(false);
    }
  };

  // Tocar un aviso lo marca como leído y abre aquello de lo que habla
  const open = (item: AppNotification) => {
    if (!item.is_read) void markAsRead(item.id);
    const target = destination(item);
    if (target) router.push(target);
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/' as Href);
  };

  const unread = items.filter((item) => !item.is_read).length;
  const empty = emptyStates[category];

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
          <View style={styles.headerText}>
            <Text style={styles.title} accessibilityRole="header">
              NOTIFICACIONES
            </Text>
            <Text style={styles.subtitle}>Revisa los avisos de tareas y gastos</Text>
          </View>
        </View>

        <View style={styles.segmented} accessibilityRole="tablist">
          {categories.map(({ value, label }) => {
            const selected = value === category;
            return (
              <HoverPressable
                key={value}
                accessibilityRole="tab"
                aria-selected={selected}
                onPress={() => changeCategory(value)}
                style={({ pressed, hovered }) => [
                  styles.segment,
                  selected && styles.segmentSelected,
                  !selected && hovered && styles.segmentHover,
                  pressed && styles.pressed,
                ]}>
                <Text style={selected ? styles.segmentSelectedText : styles.segmentText}>
                  {label}
                </Text>
              </HoverPressable>
            );
          })}
        </View>

        {loading ? (
          <Skeleton label="Cargando notificaciones" style={styles.list}>
            {[0, 1, 2, 3].map((index) => (
              <View key={index} style={[styles.card, styles.skeletonCard]}>
                <View style={styles.cardMain}>
                  <SkeletonBlock style={styles.skeletonIcon} />
                  <View style={styles.skeletonText}>
                    <SkeletonBlock style={styles.skeletonTitle} />
                    <SkeletonBlock style={styles.skeletonBody} />
                    <SkeletonBlock style={styles.skeletonTime} />
                  </View>
                </View>
              </View>
            ))}
          </Skeleton>
        ) : error ? (
          <View style={styles.errorBox}>
            <Text style={styles.error}>{error}</Text>
            <HoverPressable
              onPress={retry}
              accessibilityRole="button"
              style={({ pressed, hovered }) => [
                styles.retryButton,
                hovered ? LIME_GLOW_HOVER : LIME_GLOW,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.retryText}>Reintentar</Text>
            </HoverPressable>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <MaterialCommunityIcons name={empty.icon} size={28} color={C.accent} />
            </View>
            <Text style={styles.emptyTitle}>{empty.title}</Text>
            <Text style={styles.emptyText}>{empty.text}</Text>
          </View>
        ) : (
          <View style={styles.list}>
            <View style={styles.summaryRow}>
              <Text
                style={[styles.summary, unread > 0 && styles.summaryUnread]}
                accessibilityLiveRegion="polite">
                {unreadSummary(unread)}
              </Text>
              {unread > 0 ? (
                <HoverPressable
                  accessibilityRole="button"
                  onPress={() => void markAllAsRead()}
                  disabled={markingAll}
                  aria-busy={markingAll}
                  hitSlop={8}
                  style={({ pressed, hovered }) => [
                    styles.markAll,
                    hovered && styles.segmentHover,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.markAllText}>Marcar todas como leídas</Text>
                </HoverPressable>
              ) : null}
            </View>
            {items.map((item) => (
              <NotificationCard
                key={item.id}
                item={item}
                now={loadedAt}
                onOpen={open}
                onMarkRead={(id) => void markAsRead(id)}
              />
            ))}
          </View>
        )}

        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 18 + 32) */}
        <BottomNavSpacer overlap={50} />
      </ScrollView>

      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={4000}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

// Un aviso sin leer destaca por el borde lima, el punto y el título más marcado; uno leído va en
// tono apagado. El botón de marcar como leída va fuera del área que abre el aviso
function NotificationCard({
  item,
  now,
  onOpen,
  onMarkRead,
}: {
  item: AppNotification;
  now: number;
  onOpen: (item: AppNotification) => void;
  onMarkRead: (id: string) => void;
}) {
  const language = useAppLanguage();
  const look = looks[item.type] ?? defaultLook;

  return (
    <View style={[styles.card, item.is_read ? styles.cardRead : styles.cardUnread]}>
      <HoverPressable
        onPress={() => onOpen(item)}
        accessibilityRole="button"
        accessibilityLabel={`${translateText(item.is_read ? 'Leída' : 'Sin leer', language)}. ${translateText(item.title, language)}. ${translateText(item.body, language)}`}
        style={({ pressed, hovered }) => [
          styles.cardMain,
          hovered && styles.cardHover,
          pressed && styles.pressed,
        ]}>
        <View style={styles.iconTile}>
          <MaterialCommunityIcons name={look.icon} size={20} color={look.color} />
        </View>
        <View style={styles.cardText}>
          <View style={styles.cardHeader}>
            <Text
              style={[styles.cardTitle, !item.is_read && styles.cardTitleUnread]}
              numberOfLines={1}>
              {item.title}
            </Text>
            {!item.is_read ? <View style={styles.dot} /> : null}
          </View>
          <Text style={[styles.cardBody, item.is_read && styles.cardBodyRead]}>{item.body}</Text>
          <Text style={styles.cardTime}>{timeAgo(item.created_at, now, language)}</Text>
        </View>
      </HoverPressable>

      {!item.is_read ? (
        <HoverPressable
          onPress={() => onMarkRead(item.id)}
          accessibilityRole="button"
          style={({ pressed, hovered }) => [
            styles.markButton,
            hovered && styles.cardHover,
            pressed && styles.pressed,
          ]}>
          <MaterialCommunityIcons name="check" size={16} color={C.accent} />
          <Text style={styles.markText}>Marcar como leída</Text>
        </HoverPressable>
      ) : null}
    </View>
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
    gap: 18,
  },
  header: { gap: 6 },
  headerText: { gap: 4 },
  title: {
    fontFamily: FONT,
    fontSize: 34,
    lineHeight: 40,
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
  segmented: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  segment: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  segmentHover: { backgroundColor: C.segment },
  segmentSelected: { backgroundColor: C.accent },
  segmentText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '500',
    color: C.secondary,
  },
  segmentSelectedText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '600',
    color: C.onPrimary,
  },
  list: { gap: 12 },
  summary: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: C.secondary,
  },
  summaryUnread: { color: C.accent },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  markAll: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    justifyContent: 'center',
  },
  markAllText: { fontFamily: FONT, fontSize: 13, fontWeight: '600', color: C.accent },
  errorBox: { alignItems: 'center', gap: 14, paddingVertical: 32 },
  error: { fontFamily: FONT, fontSize: 14, textAlign: 'center', color: C.error },
  retryButton: {
    minWidth: 130,
    height: 40,
    paddingHorizontal: 22,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
    borderWidth: 1,
    borderColor: Theme.limeBorder,
  },
  retryText: { fontFamily: FONT, fontSize: 14, fontWeight: '600', color: C.onPrimary },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 48, paddingHorizontal: 16 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
    borderWidth: 1,
    borderColor: C.border,
  },
  emptyTitle: {
    fontFamily: FONT,
    fontSize: 17,
    fontWeight: '600',
    color: C.text,
    textAlign: 'center',
  },
  emptyText: {
    fontFamily: FONT,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '300',
    textAlign: 'center',
    color: C.secondary,
  },
  card: { borderWidth: 1, borderRadius: 22, overflow: 'hidden' },
  cardUnread: { borderColor: C.accent, backgroundColor: C.surface },
  cardRead: { borderColor: C.border, backgroundColor: Theme.surfaceBehind },
  cardMain: { flexDirection: 'row', gap: 12, padding: 15 },
  cardHover: { backgroundColor: C.segment },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
    borderWidth: 1,
    borderColor: C.border,
  },
  cardText: { flex: 1, gap: 4 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  cardTitleUnread: { fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent },
  cardBody: { fontFamily: FONT, fontSize: 14, lineHeight: 20, fontWeight: '300', color: C.text },
  cardBodyRead: { color: C.secondary },
  cardTime: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary, marginTop: 2 },
  markButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  markText: { fontFamily: FONT, fontSize: 13, fontWeight: '600', color: C.accent },
  skeletonCard: { borderColor: 'transparent', backgroundColor: C.surface },
  skeletonIcon: { width: 40, height: 40, borderRadius: 20 },
  skeletonText: { flex: 1, gap: 8, paddingTop: 2 },
  skeletonTitle: { width: '58%', height: 14 },
  skeletonBody: { width: '90%', height: 12 },
  skeletonTime: { width: 64, height: 10 },
  pressed: { opacity: 0.72 },
});
