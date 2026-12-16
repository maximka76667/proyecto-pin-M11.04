import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Modal, Pressable, Text, TextInput } from '@/components/localized-ui';
import { Toast, useToast } from '@/components/toast';
import { useSkeletonPulse } from '@/components/skeleton';
import { HoverPressable } from '@/components/hover-pressable';
import { GlassCircle } from '@/components/glass-circle';
import { LIME_GLOW, LIME_GLOW_HOVER, PINK_GLOW, PINK_GLOW_HOVER } from '@/constants/glow';
import { LoadingIndicator } from '@/components/loading-indicator';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { NoteColors, PersonColors } from '@/constants/theme';
import { BottomNavSpacer } from '@/components/bottom-nav';
import {
  ApiError,
  api,
  CURRENT_USER_KEY,
  errorMessage,
  getCurrentUser,
  hasAuthToken,
  type CurrentUser,
} from '@/lib/api';
import {
  createApartmentNote,
  deleteApartmentNote,
  fetchApartmentNotes,
  type ApartmentNote,
} from '@/lib/notes';
import {
  destination,
  fetchNotifications,
  markNotificationRead,
  type AppNotification,
  type NotificationType,
} from '@/lib/notifications';
import { getCached, prefetch, setCached } from '@/lib/query-cache';
import { intlLocaleFor, translateText, useAppLanguage } from '@/lib/i18n';
import { isTutorialPending, shouldShowWelcome, startTour } from '@/lib/tutorial';
import { initialOf } from '@/lib/members';
import {
  insertMention,
  mentionQuery,
  mentionSuggestions,
  type MentionCandidate,
} from '@/lib/note-mentions';

const FONT = 'Aspekta';
const MAX_NOTE_LENGTH = 280;
const MAX_VISIBLE_NOTIFICATIONS = 3;
const WALLET_HEADER_STEP = 54;

const NOTIF_CARD_RADIUS = 22;
// Todas las notificaciones de la pila miden lo mismo que la de delante (que mide lo que ocupa su
// texto) y ya tienen su contenido pintado: de las de detrás solo asoma la cabecera, y junto a las esquinas redondeadas de la de
// delante se ven sus lados rectos, como en el diseño. Al pasar una delante solo se mueve, sin
// cambiar de tamaño ni esperar a su contenido. Este es su alto hasta que se mide la de delante
const NOTIF_CARD_ESTIMATED_HEIGHT = 170;
// La «×» de las notificaciones, en el círculo de cristal de Tareas
const NOTIF_CLOSE_SIZE = 32;
const NOTE_STYLES_STORAGE_KEY = 'jomis_note_visual_prefs_v1';

type NoteIconName = keyof typeof MaterialCommunityIcons.glyphMap;

type NoteColorTheme = {
  key: string;
  label: string;
  background: string;
  border: string;
  icon: string;
  defaultIcon: NoteIconName;
};

// Colores sólidos (HEX opacos) del diseño JOMIS para evitar transparencias al solaparse
const NOTE_THEMES: NoteColorTheme[] = [
  {
    key: 'lavender',
    label: 'Lila',
    background: NoteColors[0].background,
    border: NoteColors[0].border,
    icon: NoteColors[0].icon,
    defaultIcon: 'egg-fried',
  },
  {
    key: 'blue',
    label: 'Azul',
    background: NoteColors[1].background,
    border: NoteColors[1].border,
    icon: NoteColors[1].icon,
    defaultIcon: 'bed-outline',
  },
  {
    key: 'terracotta',
    label: 'Coral',
    background: NoteColors[2].background,
    border: NoteColors[2].border,
    icon: NoteColors[2].icon,
    defaultIcon: 'heart-broken-outline',
  },
  {
    key: 'gold',
    label: 'Dorado',
    background: '#403818',
    border: '#D9AE11',
    icon: '#EBD063',
    defaultIcon: 'lightbulb-outline',
  },
];

const NOTE_ICON_OPTIONS: { name: NoteIconName | null; label: string }[] = [
  { name: 'heart-outline', label: 'Corazón' },
  { name: 'egg-fried', label: 'Comida' },
  { name: 'bed-outline', label: 'Visita' },
  { name: 'heart-broken-outline', label: 'Aviso' },
  { name: 'cart-outline', label: 'Compra' },
  { name: 'pizza', label: 'Cena' },
  { name: 'trash-can-outline', label: 'Basura' },
  { name: 'broom', label: 'Limpieza' },
  { name: 'lightbulb-outline', label: 'Idea' },
  { name: null, label: 'Sin dibujo' },
];

const VALID_NOTE_ICONS = new Set<string>(
  NOTE_ICON_OPTIONS.map((o) => o.name).filter((n): n is NoteIconName => n !== null),
);

function hashNoteIndex(id: string): number {
  let acc = 0;
  for (let i = 0; i < id.length; i++) {
    acc = (acc * 31 + id.charCodeAt(i)) >>> 0;
  }
  return acc % 3;
}

function resolveNoteVisual(note: ApartmentNote): {
  theme: NoteColorTheme;
  icon: NoteIconName | null;
} {
  const matchedTheme = note.color ? NOTE_THEMES.find((t) => t.key === note.color) : undefined;
  const theme = matchedTheme ?? NOTE_THEMES[hashNoteIndex(note.id)];

  if (note.icon === 'none') {
    return { theme, icon: null };
  }
  if (note.icon && VALID_NOTE_ICONS.has(note.icon)) {
    return { theme, icon: note.icon as NoteIconName };
  }
  return { theme, icon: 'heart-outline' };
}

const notificationIcons: Record<NotificationType, NoteIconName> = {
  task_assigned: 'clipboard-text-outline',
  task_due_soon: 'clock-alert-outline',
  task_overdue: 'calendar-alert',
  swap_requested: 'swap-horizontal',
  swap_accepted: 'check-circle-outline',
  swap_rejected: 'close-circle-outline',
  verification_requested: 'clipboard-check-outline',
  verification_approved: 'check-decagram-outline',
  verification_rejected: 'clipboard-remove-outline',
  expense_added: 'cash-plus',
  expense_updated: 'pencil-outline',
  expense_deleted: 'trash-can-outline',
  payment_marked: 'credit-card-clock-outline',
  payment_confirmed: 'cash-check',
  payment_rejected: 'cash-remove',
  member_joined: 'account-plus-outline',
  member_left: 'account-minus-outline',
  note_mention: 'at',
};

function primaryLinkLabel(type: NotificationType): string {
  switch (type) {
    case 'verification_requested':
      return 'Revisar tarea';
    case 'expense_added':
    case 'expense_updated':
    case 'expense_deleted':
      return 'Ver gastos';
    case 'payment_rejected':
      return 'Saldar deudas';
    case 'payment_confirmed':
      return 'Ver pagos';
    case 'note_mention':
      return 'Ver nota';
    case 'swap_accepted':
      return 'Ver intercambios';
    case 'task_assigned':
    case 'task_due_soon':
    case 'task_overdue':
    case 'swap_rejected':
    case 'verification_approved':
    case 'verification_rejected':
      return 'Ver tarea';
    default:
      return 'Ver detalle';
  }
}

function sortNotesByDateDesc(list: ApartmentNote[]): ApartmentNote[] {
  return [...list].sort((a, b) => {
    const timeA = Date.parse(a.created_at) || 0;
    const timeB = Date.parse(b.created_at) || 0;
    return timeB - timeA;
  });
}

function formatTimeAgo(dateString?: string): string {
  if (!dateString) return 'Reciente';
  try {
    const diff = Date.now() - new Date(dateString).getTime();
    if (isNaN(diff) || diff < 0) return 'Hace un momento';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Hace un momento';
    if (minutes < 60) return `Hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Hace ${hours} h`;
    const days = Math.floor(hours / 24);
    return `Hace ${days} d`;
  } catch {
    return 'Reciente';
  }
}

// Último usuario conocido, solo si con él se queda en Inicio (tiene casa y no le toca la bienvenida)
function knownHomeUser(): CurrentUser | null {
  if (!hasAuthToken()) return null;
  const known = getCached<CurrentUser>(CURRENT_USER_KEY);
  return known && known.user_apartments.length > 0 && !shouldShowWelcome(known) ? known : null;
}

// Cuando Inicio ya se ve, se adelantan el código y los datos de las otras pestañas para que al
// pulsarlas ya estén. import() mantiene cada pantalla en su propio trozo (asyncRoutes en la web)
function prefetchTabs() {
  void import('@/app/chores')
    .then((screen) => prefetch(screen.tasksKey(), screen.loadTasks))
    .catch(() => undefined);
  void import('@/app/transactions')
    .then((screen) => prefetch(screen.expensesKey(), screen.loadExpenses))
    .catch(() => undefined);
  void import('@/app/profile')
    .then((screen) => prefetch(screen.profileKey(), screen.loadProfileData))
    .catch(() => undefined);
}

// Avisos sin leer y notas de la casa, guardados en la caché (lib/query-cache.ts) para que Inicio
// los enseñe al momento la próxima vez, mientras se vuelven a pedir
const notificationsKey = (apartmentId: string) => `notifications:${apartmentId}`;
const notesKey = (apartmentId: string) => `notes:${apartmentId}`;

export default function Welcome() {
  const { inviteCode, verified, householdSetupFailed, inviteNotice, noteId } =
    useLocalSearchParams<{
      noteId?: string;
      inviteCode?: string;
      verified?: string;
      householdSetupFailed?: string;
      inviteNotice?: string;
    }>();
  // Si ya se sabe quién es (lib/query-cache.ts), Inicio se pinta al momento y se comprueba por
  // detrás; si no, se espera a /auth/me como siempre
  const [user, setUser] = useState<CurrentUser | null>(knownHomeUser);
  const [checked, setChecked] = useState(() => knownHomeUser() !== null);
  // Sin conexión o con el servidor caído, Inicio se quedaba en blanco (F3): ahora enseña el error
  // con «Reintentar», que sube retryKey para volver a pedir /auth/me
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!hasAuthToken()) {
        router.replace('/auth' as Href);
        return;
      }
      let active = true;
      // Tras pulsar «Reintentar» se pide siempre al servidor, sin la respuesta guardada
      void getCurrentUser({ fresh: retryKey > 0 })
        .then((currentUser) => {
          if (!active) return;
          // Tutorial de bienvenida (UT1148). Misma regla que el layout, antes que la del hogar
          if (shouldShowWelcome(currentUser)) {
            router.replace('/tutorial' as Href);
            return;
          }
          if (currentUser.user_apartments.length === 0) {
            router.replace({
              pathname: '/household',
              params: { verified, householdSetupFailed, inviteCode },
            });
            return;
          }
          setUser(currentUser);
          setLoadError('');
          // Con hogar y sin terminar el tutorial: toca el recorrido por la barra
          if (isTutorialPending(currentUser)) startTour();
        })
        .catch((error: unknown) => {
          if (active && error instanceof ApiError && error.status === 401) {
            router.replace('/auth' as Href);
            return;
          }
          // Si ya se veía Inicio con el usuario guardado, se sigue viendo; si no, sale el error
          if (active) setLoadError(errorMessage(error));
        })
        .finally(() => {
          if (active) setChecked(true);
        });
      return () => {
        active = false;
      };
    }, [householdSetupFailed, inviteCode, verified, retryKey]),
  );

  if (!checked) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" />
        <View style={styles.loading}>
          <LoadingIndicator size="large" color={C.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (user?.user_apartments.length) {
    return (
      <Home
        name={user.full_name}
        userId={user.id}
        apartmentId={user.user_apartments[0].apartment_id || APARTMENT_ID}
        inviteNotice={inviteNotice === '1'}
        focusNoteId={noteId}
      />
    );
  }
  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" />
        <View style={[styles.loading, styles.loadError]}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setLoadError('');
              setChecked(false);
              setRetryKey((key) => key + 1);
            }}
            style={styles.loadErrorRetry}>
            <Text style={styles.retryText}>Reintentar</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
  return null;
}

function Home({
  name,
  userId,
  apartmentId,
  inviteNotice,
  focusNoteId,
}: {
  name: string;
  userId: string;
  apartmentId: string;
  // Llega de un enlace de invitación teniendo ya casa (H37, ver _layout.tsx)
  inviteNotice: boolean;
  // Llega del aviso «Te han etiquetado en una nota»: se abre esa nota en cuanto esté cargada
  focusNoteId?: string;
}) {
  const language = useAppLanguage();
  const locale = intlLocaleFor(language);
  // Cola de notificaciones reales desde PostgreSQL (índice 0 = activa abajo del todo)
  // Lo guardado se ve al momento; la carga a pantalla solo sale si no hay nada (lib/query-cache.ts)
  const [cachedNotifications] = useState(() =>
    getCached<AppNotification[]>(notificationsKey(apartmentId)),
  );
  const [notifications, setNotifications] = useState<AppNotification[]>(cachedNotifications ?? []);
  const [notificationsLoading, setNotificationsLoading] = useState(!cachedNotifications);
  const [notificationsError, setNotificationsError] = useState('');
  const [actingNotifId, setActingNotifId] = useState<string | null>(null);

  // Notas reales desde PostgreSQL (siempre ordenadas de más reciente a más antigua)
  const [cachedNotes] = useState(() => getCached<ApartmentNote[]>(notesKey(apartmentId)));
  const [notes, setNotes] = useState<ApartmentNote[]>(cachedNotes ?? []);
  const [notesLoading, setNotesLoading] = useState(!cachedNotes);
  const [notesError, setNotesError] = useState('');
  const [notesDeckOffset, setNotesDeckOffset] = useState(0);
  const [isHorizontalSwiping, setIsHorizontalSwiping] = useState(false);

  // Modales y estado de acciones de notas
  const [composerVisible, setComposerVisible] = useState(false);
  const [noteContent, setNoteContent] = useState('');
  const [selectedThemeIndex, setSelectedThemeIndex] = useState(0);
  const [selectedIcon, setSelectedIcon] = useState<NoteIconName | null>('heart-outline');
  const [composerError, setComposerError] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  // Compañeros para etiquetar con @ en la nota: se piden al abrir la ventana de nota nueva
  const [mentionMembers, setMentionMembers] = useState<MentionCandidate[]>([]);
  // Al tocar un compañero el foco se va al botón: se devuelve al texto para seguir escribiendo
  const noteInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const mentionText = mentionQuery(noteContent);
  const mentionOptions = useMemo(
    () => (mentionText === null ? [] : mentionSuggestions(mentionMembers, mentionText, userId)),
    [mentionMembers, mentionText, userId],
  );

  const [previewNote, setPreviewNote] = useState<ApartmentNote | null>(null);
  const [previewAnim] = useState(() => new Animated.Value(0));
  const [showAllNotes, setShowAllNotes] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<ApartmentNote | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);

  // «+» de las notas: 0 en reposo, 1 con el ratón encima o pulsado
  const [addNoteActive] = useState(() => new Animated.Value(0));
  const animateAddNote = (value: number) =>
    Animated.timing(addNoteActive, {
      toValue: value,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();

  // Aviso corto para lo que acaba de pasar (el Toast común: siempre por encima de la barra). El
  // texto se guarda aparte para que no desaparezca mientras se oculta
  const toast = useToast();
  const showToast = toast.show;

  useEffect(() => {
    if (!inviteNotice) return;
    showToast(
      'Ya vives en una casa. Para unirte a otra, sal antes desde Perfil → Abandonar la casa. Si el enlace era de tu casa, ya estás dentro.',
      'info',
    );
    router.setParams({ inviteNotice: undefined });
  }, [inviteNotice, showToast]);

  // El indicador de carga solo sale la primera vez (el estado empieza en true) y al pulsar
  // «Reintentar». Al volver a Inicio desde otra sección se recarga sin quitar lo que ya se ve,
  // para que no parpadee (PA-1700.05 y PA-1700.07)
  //
  // Respuestas viejas (F3): solo cuenta la última carga, y una carga que empezó antes de un cambio
  // hecho aquí (quitar un aviso, publicar o borrar una nota) no lo pisa al llegar. Cada cambio
  // sube su contador de cambios
  const notificationsLoadSeq = useRef(0);
  const notificationsChanges = useRef(0);
  const notesLoadSeq = useRef(0);
  const notesChanges = useRef(0);

  const loadNotifications = useCallback(
    async (showSpinner = false) => {
      const seq = ++notificationsLoadSeq.current;
      const changes = notificationsChanges.current;
      setNotificationsError('');
      if (showSpinner) setNotificationsLoading(true);
      try {
        const items = await fetchNotifications(apartmentId);
        if (seq !== notificationsLoadSeq.current || changes !== notificationsChanges.current)
          return;
        setNotifications((items ?? []).filter((item) => !item.is_read));
      } catch (error) {
        if (seq === notificationsLoadSeq.current) setNotificationsError(errorMessage(error));
      } finally {
        if (seq === notificationsLoadSeq.current) setNotificationsLoading(false);
      }
    },
    [apartmentId],
  );

  const loadNotes = useCallback(
    async (showSpinner = false) => {
      const seq = ++notesLoadSeq.current;
      const changes = notesChanges.current;
      setNotesError('');
      if (showSpinner) setNotesLoading(true);
      try {
        const items = await fetchApartmentNotes(apartmentId);
        if (seq !== notesLoadSeq.current || changes !== notesChanges.current) return;
        setNotes(sortNotesByDateDesc(items ?? []));
      } catch (error) {
        if (seq === notesLoadSeq.current) setNotesError(errorMessage(error));
      } finally {
        if (seq === notesLoadSeq.current) setNotesLoading(false);
      }
    },
    [apartmentId],
  );

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      void loadNotes();
    }, [loadNotes, loadNotifications]),
  );

  // Lo que se ve (lo cargado y los cambios hechos aquí) queda guardado para la próxima vez. Con un
  // error no se guarda: la próxima vez se volvería a ver la lista vacía como si fuera buena
  useEffect(() => {
    if (!notificationsLoading && !notificationsError) {
      setCached(notificationsKey(apartmentId), () => notifications);
    }
  }, [apartmentId, notifications, notificationsError, notificationsLoading]);
  useEffect(() => {
    if (!notesLoading && !notesError) setCached(notesKey(apartmentId), () => notes);
  }, [apartmentId, notes, notesError, notesLoading]);

  // Con las notas ya en pantalla se precargan las otras pestañas (una vez por visita)
  useEffect(() => {
    if (!notesLoading) prefetchTabs();
  }, [notesLoading]);

  // Deslizar hacia abajo para recargar: notificaciones y notas a la vez. Lo que ya se ve se queda
  // mientras tanto; el indicador de arriba es el que dice que está cargando
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadNotifications(), loadNotes()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadNotes, loadNotifications]);

  // ─── Acciones de NOTIFICACIONES (pila Apple Wallet) ──────────────────────────────────

  const handleRotateNotificationToFront = useCallback((targetId: string) => {
    setNotifications((prev) => {
      const idx = prev.findIndex((n) => n.id === targetId);
      if (idx <= 0) return prev;
      const visibleCount = Math.min(prev.length, MAX_VISIBLE_NOTIFICATIONS);
      const visible = prev.slice(0, visibleCount);
      const queueRest = prev.slice(visibleCount);
      const clicked = visible[idx];
      const others = visible.filter((n) => n.id !== targetId);
      const oldActive = others[0];
      const remainingMiddle = others.slice(1);
      const rotatedVisible = oldActive
        ? [clicked, ...remainingMiddle, oldActive]
        : [clicked, ...remainingMiddle];
      return [...rotatedVisible, ...queueRest];
    });
  }, []);

  const handleRemoveNotification = useCallback(
    async (item: AppNotification) => {
      notificationsChanges.current += 1;
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));
      try {
        await markNotificationRead(item.id);
      } catch (error) {
        showToast(errorMessage(error), 'error');
        void loadNotifications();
      }
    },
    [loadNotifications, showToast],
  );

  const handleSwapDecision = useCallback(
    async (item: AppNotification, action: 'accept' | 'reject'): Promise<boolean> => {
      if (!item.reference_id) {
        router.push('/chores/swaps' as Href);
        return false;
      }
      setActingNotifId(item.id);
      try {
        await api(
          'POST',
          `/tasks/swap-requests/${encodeURIComponent(item.reference_id)}/${action}`,
        );
        await markNotificationRead(item.id).catch(() => undefined);
        showToast(action === 'accept' ? 'Intercambio aceptado' : 'Solicitud rechazada');
        return true;
      } catch (error) {
        showToast(errorMessage(error), 'error');
        return false;
      } finally {
        setActingNotifId(null);
      }
    },
    [showToast],
  );

  const handlePaymentDecision = useCallback(
    async (item: AppNotification, action: 'confirm' | 'reject'): Promise<boolean> => {
      if (!item.reference_id) {
        router.push({ pathname: '/transactions', params: { settleUp: '1' } });
        return false;
      }
      setActingNotifId(item.id);
      try {
        await api('POST', `/transactions/${encodeURIComponent(item.reference_id)}/${action}`);
        await markNotificationRead(item.id).catch(() => undefined);
        showToast(action === 'confirm' ? 'Pago confirmado' : 'Pago rechazado');
        return true;
      } catch (error) {
        showToast(errorMessage(error), 'error');
        return false;
      } finally {
        setActingNotifId(null);
      }
    },
    [showToast],
  );

  // ─── Lógica de NOTAS (base de datos real + orden por fecha + desplazamiento en Home) ──

  const handleNotesShiftForward = useCallback(
    (steps: number) => {
      if (notes.length <= 1) return;
      setNotesDeckOffset((prev) => (prev + steps) % notes.length);
    },
    [notes.length],
  );

  const handleNotesShiftPrev = useCallback(() => {
    if (notes.length <= 1) return;
    setNotesDeckOffset((prev) => (prev - 1 + notes.length) % notes.length);
  }, [notes.length]);

  const deckNotes = useMemo(() => {
    if (notes.length <= 1) return notes;
    const offset = ((notesDeckOffset % notes.length) + notes.length) % notes.length;
    if (offset === 0) return notes;
    return [...notes.slice(offset), ...notes.slice(0, offset)];
  }, [notes, notesDeckOffset]);

  const openNotePreview = useCallback(
    (note: ApartmentNote) => {
      setPreviewNote(note);
      previewAnim.setValue(0);
      Animated.spring(previewAnim, {
        toValue: 1,
        friction: 7,
        tension: 85,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    },
    [previewAnim],
  );

  useEffect(() => {
    if (!composerVisible) return;
    let active = true;
    api('GET', `/apartments/${encodeURIComponent(apartmentId)}/members`)
      .then((list) => {
        if (active) setMentionMembers(list as MentionCandidate[]);
      })
      // Sin la lista no salen sugerencias, pero se puede escribir @Nombre a mano
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [composerVisible, apartmentId]);

  // Desde el aviso «Te han etiquetado en una nota»: abre esa nota una sola vez, cuando ya está
  // en la lista. Si ya no existe (la han borrado), se queda en Inicio sin más
  const focusedNote = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNoteId || focusedNote.current === focusNoteId) return;
    const note = notes.find((item) => item.id === focusNoteId);
    if (!note) return;
    focusedNote.current = focusNoteId;
    // En el siguiente fotograma, con la lista ya pintada, para que se vea abrirse la nota. Sin
    // cancelarlo al volver a pasar por aquí: quitar el parámetro vuelve a ejecutar el efecto, y
    // `focusedNote` ya impide abrirla dos veces
    requestAnimationFrame(() => {
      openNotePreview(note);
      router.setParams({ noteId: undefined });
    });
  }, [focusNoteId, notes, openNotePreview]);

  const closeNotePreview = useCallback(
    (afterClose?: () => void) => {
      Animated.timing(previewAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: Platform.OS !== 'web',
      }).start(() => {
        setPreviewNote(null);
        afterClose?.();
      });
    },
    [previewAnim],
  );

  const openComposer = () => {
    const nextTheme = notes.length % NOTE_THEMES.length;
    setComposerError('');
    setNoteContent('');
    setSelectedThemeIndex(nextTheme);
    setSelectedIcon('heart-outline');
    setComposerVisible(true);
  };

  const saveNote = async () => {
    const trimmed = noteContent.trim();
    if (!trimmed) {
      setComposerError('La nota no puede estar vacía.');
      return;
    }
    if (trimmed.length > MAX_NOTE_LENGTH) {
      setComposerError(`La nota no puede superar los ${MAX_NOTE_LENGTH} caracteres.`);
      return;
    }
    if (savingNote) return;

    setSavingNote(true);
    setComposerError('');
    try {
      const created = await createApartmentNote(apartmentId, trimmed, {
        color: NOTE_THEMES[selectedThemeIndex].key,
        icon: selectedIcon ?? 'none',
      });
      notesChanges.current += 1;
      setNotes((current) => sortNotesByDateDesc([created, ...current]));
      setNotesDeckOffset(0);
      setNoteContent('');
      setComposerVisible(false);
      showToast('Nota publicada');
    } catch (error) {
      setComposerError(errorMessage(error));
    } finally {
      setSavingNote(false);
    }
  };

  const cancelRemoveNote = () => setNoteToDelete(null);

  const confirmDeleteNote = async () => {
    if (!noteToDelete || deletingNote) return;
    // Desaparece al momento; si el servidor falla, vuelve a su sitio con el aviso del error
    const target = noteToDelete;
    const before = notes;
    setDeletingNote(true);
    notesChanges.current += 1;
    setNotes((current) => current.filter((item) => item.id !== target.id));
    setNotesDeckOffset(0);
    setNoteToDelete(null);
    setPreviewNote(null);
    try {
      await deleteApartmentNote(target.id);
      showToast('Nota eliminada');
    } catch (error) {
      setNotes(before);
      showToast(errorMessage(error), 'error');
    } finally {
      setDeletingNote(false);
    }
  };

  const firstName = name.trim().split(/\s+/)[0]?.toLocaleUpperCase(locale) ?? '';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        scrollEnabled={!isHorizontalSwiping}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <Text style={styles.homeTitle} accessibilityRole="header">
            HOLA {firstName}
          </Text>
          <Text style={styles.homeSubtitle}>Te damos la bienvenida a tu JOM</Text>
        </View>

        {/* Sección 1: NOTIFICACIONES (Pila vertical estilo Apple Wallet + swipe + acciones) */}
        <View style={styles.section}>
          <SectionHeading title="NOTIFICACIONES" onMore={() => router.push('/notifications')} />

          {notificationsLoading ? (
            <NotificationsLoadingSkeleton />
          ) : notificationsError ? (
            <View style={styles.statusPanel}>
              <Text style={styles.errorText}>{notificationsError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void loadNotifications(true)}
                hitSlop={8}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : notifications.length === 0 ? (
            <View style={styles.statusPanel}>
              <Text style={styles.emptyText}>
                Estás al día, no tienes notificaciones pendientes.
              </Text>
            </View>
          ) : (
            <NotificationsWalletStack
              notifications={notifications}
              actingNotifId={actingNotifId}
              onRotateToFront={handleRotateNotificationToFront}
              onRemove={handleRemoveNotification}
              onSwapDecision={handleSwapDecision}
              onPaymentDecision={handlePaymentDecision}
              onSwipeLockChange={setIsHorizontalSwiping}
            />
          )}
        </View>

        {/* Sección 2: NOTAS (Pila horizontal 1:1 conectada a PostgreSQL + swipe + modal 2 cols) */}
        <View style={styles.section}>
          <SectionHeading
            title="NOTAS"
            onMore={notes.length > 0 ? () => setShowAllNotes(true) : undefined}
          />

          {notesLoading ? (
            <NotesLoadingSkeleton />
          ) : notesError ? (
            <View style={styles.statusPanel}>
              <Text style={styles.errorText}>{notesError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void loadNotes(true)}
                hitSlop={8}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : notes.length === 0 ? (
            <View style={styles.statusPanel}>
              <Text style={styles.emptyText}>
                Deja una nota para compartirla con tus compañeros.
              </Text>
            </View>
          ) : (
            <NotesHorizontalDeck
              notes={deckNotes}
              deckKey={`${notesDeckOffset}-${notes.length}-${deckNotes[0]?.id ?? ''}`}
              onShiftForward={handleNotesShiftForward}
              onShiftPrev={handleNotesShiftPrev}
              onPreviewFront={openNotePreview}
              onSwipeLockChange={setIsHorizontalSwiping}
            />
          )}

          {/* El «+» en el mismo círculo de cristal que la «×» de las notificaciones; con el ratón
              encima o al pulsarlo pasa a lima, como las flechas de Tareas */}
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Añadir nota"
            onPress={openComposer}
            onHoverIn={() => animateAddNote(1)}
            onHoverOut={() => animateAddNote(0)}
            onPressIn={() => animateAddNote(1)}
            onPressOut={() => animateAddNote(0)}
            style={styles.addNoteButton}>
            {({ hovered }) => (
              <GlassCircle
                glyph="plus"
                size={36}
                active={addNoteActive}
                style={hovered ? LIME_GLOW_HOVER : undefined}
              />
            )}
          </HoverPressable>
        </View>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 48 + 28) */}
        <BottomNavSpacer overlap={76} />
      </ScrollView>

      <Toast
        visible={toast.visible}
        tone={toast.tone}
        onDismiss={toast.hide}
        // Los avisos largos (el del enlace de invitación, H37) necesitan más tiempo para leerse
        duration={toast.text.length > 80 ? 7000 : 3000}>
        {toast.text}
      </Toast>

      {/* Modal para crear nueva nota (guardada en PostgreSQL) */}
      <Modal
        visible={composerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setComposerVisible(false)}
        // El nombre del diálogo para el lector de pantalla, el mismo que su título (RNF-02)
        aria-label="Nueva nota">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nueva nota</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={() => setComposerVisible(false)}
                hitSlop={10}
                style={styles.dismissButton}>
                <MaterialCommunityIcons name="close" size={15} color={C.text} />
              </Pressable>
            </View>
            <Text style={styles.modalHint}>
              La verá todo el mundo en tu casa. Para etiquetar a un compañero, escribe @ y su
              nombre: le llegará un aviso.
            </Text>

            <Text style={styles.modalFieldLabel}>Color</Text>
            <View style={styles.themePickerRow}>
              {NOTE_THEMES.map((theme, idx) => {
                const selected = idx === selectedThemeIndex;
                return (
                  <Pressable
                    key={theme.key}
                    onPress={() => setSelectedThemeIndex(idx)}
                    accessibilityRole="radio"
                    aria-checked={selected}
                    accessibilityLabel={`Color ${theme.label}`}
                    style={[
                      styles.colorSwatch,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        borderWidth: selected ? 2.5 : 1,
                      },
                    ]}>
                    <View style={[styles.colorSwatchInner, { backgroundColor: theme.icon }]} />
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.modalFieldLabel}>Dibujo (opcional)</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.iconPickerRow}>
              {NOTE_ICON_OPTIONS.map((option) => {
                const selected = selectedIcon === option.name;
                const currentTheme = NOTE_THEMES[selectedThemeIndex];
                return (
                  <Pressable
                    key={option.label}
                    onPress={() => setSelectedIcon(option.name)}
                    accessibilityRole="radio"
                    aria-checked={selected}
                    accessibilityLabel={option.label}
                    style={[
                      styles.iconOptionPill,
                      selected && {
                        borderColor: currentTheme.border,
                        backgroundColor: currentTheme.background,
                      },
                    ]}>
                    {option.name ? (
                      <MaterialCommunityIcons
                        name={option.name}
                        size={19}
                        color={selected ? currentTheme.icon : C.secondary}
                      />
                    ) : (
                      <MaterialCommunityIcons
                        name="cancel"
                        size={17}
                        color={selected ? C.text : C.secondary}
                      />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              ref={noteInputRef}
              autoFocus
              multiline
              maxLength={MAX_NOTE_LENGTH}
              accessibilityLabel="Texto de la nota"
              placeholder="Escribe algo para tus compañeros..."
              placeholderTextColor={C.secondary}
              value={noteContent}
              onChangeText={(text) => {
                setNoteContent(text);
                if (composerError) setComposerError('');
              }}
              style={styles.noteInput}
              textAlignVertical="top"
            />
            {mentionOptions.length > 0 ? (
              <View
                style={styles.mentionRow}
                accessibilityLabel={translateText('Compañeros para etiquetar')}>
                {mentionOptions.map((member) => (
                  <Pressable
                    key={member.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Etiquetar a ${member.full_name}`}
                    onPress={() => {
                      setNoteContent((text) => insertMention(text, member));
                      noteInputRef.current?.focus();
                    }}
                    style={({ pressed }) => [
                      styles.mentionChip,
                      pressed && styles.mentionChipPressed,
                    ]}>
                    <MaterialCommunityIcons name="at" size={14} color={C.accent} />
                    <Text style={styles.mentionChipText} numberOfLines={1}>
                      {member.full_name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.composerFooterRow}>
              {composerError ? <Text style={styles.errorText}>{composerError}</Text> : <View />}
              <Text style={styles.characterCount}>
                {noteContent.length}/{MAX_NOTE_LENGTH}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={!noteContent.trim() || savingNote}
              onPress={() => void saveNote()}
              style={[
                styles.saveButton,
                (!noteContent.trim() || savingNote) && styles.disabledButton,
              ]}>
              {savingNote ? (
                <LoadingIndicator color={C.onPrimary} size="small" />
              ) : (
                <Text style={styles.saveButtonText}>Compartir nota</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal animado para previsualizar una nota individual */}
      <Modal
        visible={previewNote !== null}
        transparent
        animationType="none"
        onRequestClose={() => closeNotePreview()}
        // El nombre del diálogo para el lector de pantalla (RNF-02)
        aria-label={`Nota de ${previewNote?.creator.full_name ?? ''}`}>
        {previewNote
          ? (() => {
              const { theme, icon } = resolveNoteVisual(previewNote);
              const isAuthor = previewNote.created_by === userId;
              const initial = initialOf(previewNote.creator.full_name, 'J');
              return (
                <Animated.View style={[styles.previewBackdrop, { opacity: previewAnim }]}>
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={() => closeNotePreview()}
                    accessibilityRole="button"
                    accessibilityLabel="Cerrar vista previa"
                  />
                  <Animated.View
                    style={[
                      styles.previewCard,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        opacity: previewAnim,
                        transform: [
                          {
                            scale: previewAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.88, 1],
                            }),
                          },
                          {
                            translateY: previewAnim.interpolate({
                              inputRange: [0, 1],
                              outputRange: [18, 0],
                            }),
                          },
                        ],
                      },
                    ]}>
                    <View style={styles.previewHeader}>
                      <View style={styles.noteFooter}>
                        <View style={[styles.previewAvatar, { backgroundColor: theme.icon }]}>
                          <Text style={styles.previewAvatarInitial}>{initial}</Text>
                        </View>
                        <View style={styles.previewAuthorMeta}>
                          <Text style={styles.previewAuthorName} numberOfLines={1}>
                            {previewNote.creator.full_name}
                          </Text>
                          <Text style={styles.noteTimeText}>
                            {formatTimeAgo(previewNote.created_at)}
                          </Text>
                        </View>
                      </View>
                      <Pressable
                        onPress={() => closeNotePreview()}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Cerrar"
                        style={styles.dismissButton}>
                        <MaterialCommunityIcons name="close" size={14} color={C.text} />
                      </Pressable>
                    </View>

                    <ScrollView
                      style={styles.previewBodyScroll}
                      showsVerticalScrollIndicator={false}>
                      <Text style={styles.previewBodyText}>{previewNote.content}</Text>
                    </ScrollView>

                    {icon ? (
                      <View style={styles.previewIconWrap}>
                        <MaterialCommunityIcons name={icon} size={52} color={theme.icon} />
                      </View>
                    ) : null}

                    <View style={styles.previewActionsRow}>
                      {isAuthor ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            const target = previewNote;
                            closeNotePreview(() => setNoteToDelete(target));
                          }}
                          style={({ pressed }) => [
                            styles.previewDeleteBtn,
                            pressed && styles.pressed,
                          ]}>
                          <MaterialCommunityIcons
                            name="trash-can-outline"
                            size={15}
                            color={C.text}
                          />
                          <Text style={styles.previewDeleteText}>Borrar</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => closeNotePreview()}
                        style={({ pressed }) => [
                          styles.previewClosePill,
                          pressed && styles.pressed,
                        ]}>
                        <Text style={styles.saveButtonText}>Cerrar</Text>
                      </Pressable>
                    </View>
                  </Animated.View>
                </Animated.View>
              );
            })()
          : null}
      </Modal>

      {/* Modal "ver más >" en cuadrícula de 2 columnas ordenadas por fecha */}
      <Modal
        visible={showAllNotes}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAllNotes(false)}
        // El nombre del diálogo para el lector de pantalla, el mismo que su título (RNF-02)
        aria-label="Todas las notas">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, styles.allNotesModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Todas las notas</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={() => setShowAllNotes(false)}
                hitSlop={10}
                style={styles.dismissButton}>
                <MaterialCommunityIcons name="close" size={15} color={C.text} />
              </Pressable>
            </View>

            {notes.length === 0 ? (
              <Text style={styles.emptyModalText}>Aún no hay notas en tu casa.</Text>
            ) : (
              <ScrollView style={styles.allNotesList} showsVerticalScrollIndicator={false}>
                <View style={styles.allNotesGrid}>
                  {notes.map((note) => {
                    const { theme, icon } = resolveNoteVisual(note);
                    const isAuthor = note.created_by === userId;
                    const initial = initialOf(note.creator.full_name, 'J');
                    return (
                      <Pressable
                        key={note.id}
                        onPress={() => {
                          setShowAllNotes(false);
                          setTimeout(() => openNotePreview(note), 160);
                        }}
                        style={({ pressed }) => [
                          styles.gridNoteCard,
                          { backgroundColor: theme.background, borderColor: theme.border },
                          pressed && styles.pressed,
                        ]}>
                        <View style={styles.gridNoteTopBar}>
                          <Text style={styles.gridNoteTime} numberOfLines={1}>
                            {formatTimeAgo(note.created_at)}
                          </Text>
                          {isAuthor ? (
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                setShowAllNotes(false);
                                setTimeout(() => setNoteToDelete(note), 140);
                              }}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel="Eliminar nota"
                              style={({ pressed }) => [
                                styles.gridCircleActionBtn,
                                pressed && styles.pressed,
                              ]}>
                              <MaterialCommunityIcons
                                name="trash-can-outline"
                                size={13}
                                color={C.text}
                              />
                            </Pressable>
                          ) : null}
                        </View>

                        <Text style={styles.gridNoteText} numberOfLines={4}>
                          {note.content}
                        </Text>

                        <View style={styles.gridNoteIconRow}>
                          {icon ? (
                            <MaterialCommunityIcons name={icon} size={28} color={theme.icon} />
                          ) : null}
                        </View>

                        <View style={styles.noteFooter}>
                          <View style={[styles.gridNoteAvatar, { backgroundColor: theme.icon }]}>
                            <Text style={styles.gridNoteAvatarInitial}>{initial}</Text>
                          </View>
                          <Text style={styles.gridNoteAuthor} numberOfLines={1}>
                            {note.creator.full_name}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            )}

            <Pressable
              style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}
              onPress={() => {
                setShowAllNotes(false);
                openComposer();
              }}>
              <Text style={styles.saveButtonText}>Añadir nueva nota</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Confirmación antes de borrar una nota de la base de datos */}
      <Modal
        visible={noteToDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={cancelRemoveNote}
        // El nombre del diálogo para el lector de pantalla (RNF-02)
        aria-label="Borrar nota">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>¿Borrar esta nota?</Text>
            <Text style={styles.modalHint}>Se eliminará para todas las personas de la casa.</Text>
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                disabled={deletingNote}
                onPress={cancelRemoveNote}
                style={styles.cancelButton}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={deletingNote}
                onPress={() => void confirmDeleteNote()}
                style={[styles.saveButton, styles.deleteConfirmButton]}>
                {deletingNote ? (
                  <LoadingIndicator color={C.text} size="small" />
                ) : (
                  <Text style={styles.deleteConfirmText}>Borrar</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Esqueletos de carga ─────────────────────────────────────────────────────────────────
// Mientras llegan los datos se ve la forma de lo que va a aparecer (la pila de notificaciones y
// las tres notas), con un pulso suave, en vez de un indicador girando en una caja vacía

// Dos cabeceras de detrás y la notificación de delante entera: icono, título, «×», tres líneas
// y los dos botones, con las mismas medidas que la pila de verdad
function NotificationsLoadingSkeleton() {
  const language = useAppLanguage();
  const pulse = useSkeletonPulse();
  const header = (
    <View style={styles.notificationHeader}>
      <View style={styles.notificationTitleButton}>
        <View style={styles.skeletonIcon} />
        <View style={[styles.skeletonBar, styles.skeletonTitle]} />
      </View>
      <View style={styles.skeletonClose} />
    </View>
  );
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={translateText('Cargando notificaciones', language)}
      aria-busy
      style={{ opacity: pulse }}>
      {[0, 1].map((i) => (
        <View
          key={i}
          style={[
            styles.notifCard,
            styles.notifCardBack,
            i > 0 && { marginTop: -(NOTIF_CARD_ESTIMATED_HEIGHT - WALLET_HEADER_STEP) },
            { height: NOTIF_CARD_ESTIMATED_HEIGHT },
          ]}>
          {header}
        </View>
      ))}
      <View
        style={[
          styles.notifCard,
          styles.notifCardBack,
          { marginTop: -(NOTIF_CARD_ESTIMATED_HEIGHT - WALLET_HEADER_STEP) },
        ]}>
        {header}
        <View style={styles.notifExpandedBody}>
          <View style={styles.skeletonLines}>
            <View style={styles.skeletonBar} />
            <View style={styles.skeletonBar} />
            <View style={[styles.skeletonBar, styles.skeletonBarShort]} />
          </View>
          <View style={styles.swapActions}>
            <View style={[styles.swapButton, styles.skeletonFill]} />
            <View style={[styles.swapButton, styles.skeletonFill]} />
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

// Tres notas solapadas como en la pila de verdad: texto, círculo del autor y su nombre
function NotesLoadingSkeleton() {
  const language = useAppLanguage();
  const pulse = useSkeletonPulse();
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={translateText('Cargando notas', language)}
      aria-busy
      style={[styles.notesFanStage, { opacity: pulse }]}>
      {[2, 1, 0].map((i) => (
        <View
          key={i}
          style={[
            styles.fanCardSlot,
            styles.skeletonNoteSlot,
            { left: `${i * 23}%`, zIndex: 3 - i },
          ]}>
          <View style={[styles.noteCard, styles.skeletonNoteCard]}>
            <View style={styles.skeletonLines}>
              <View style={styles.skeletonBar} />
              <View style={styles.skeletonBar} />
              <View style={[styles.skeletonBar, styles.skeletonBarShort]} />
            </View>
            <View style={styles.noteFooter}>
              <View style={[styles.authorAvatar, styles.skeletonFill]} />
              <View style={[styles.skeletonBar, styles.skeletonName]} />
            </View>
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

// ─── 1. Pila vertical de NOTIFICACIONES (Apple Wallet + Swipe + Diseño Aspekta) ──────────

// Textos de los dos botones de cada notificación (los mismos que pinta la de delante)
function notificationActionLabels(type: NotificationType): [string, string] {
  switch (type) {
    case 'swap_requested':
      return ['Aceptar cambio', 'Rechazar cambio'];
    case 'payment_marked':
      return ['Confirmar pago', 'Rechazar pago'];
    case 'expense_added':
    case 'expense_updated':
      return ['Ver gastos', 'Saldar deudas'];
    case 'verification_approved':
    case 'payment_confirmed':
    case 'swap_accepted':
    case 'expense_deleted':
      return [primaryLinkLabel(type), 'Entendido'];
    default:
      return [primaryLinkLabel(type), 'Marcar leída'];
  }
}

// El cuerpo de una notificación de detrás, ya pintado (precargado) aunque casi no se vea: así, al
// pasar delante, el contenido ya está. Es una copia sin botones de verdad: las acciones solo se
// pueden usar en la de delante, y el lector de pantalla no la lee
// `glow`: los botones brillan como los de delante. Solo mientras la tarjeta pasa delante: quieta
// detrás, el brillo asomaría por los lados de la pila
function NotificationBodyPreview({ item, glow }: { item: AppNotification; glow: boolean }) {
  const body = item.body && item.body !== item.title ? item.body : '';
  const [primary, secondary] = notificationActionLabels(item.type);
  return (
    <View pointerEvents="none" aria-hidden style={styles.notifExpandedBody}>
      <Text numberOfLines={3} style={styles.notificationBody}>
        {body || formatTimeAgo(item.created_at)}
      </Text>
      <View style={styles.swapActions}>
        <View style={[styles.swapButton, styles.acceptButton, glow && PINK_GLOW]}>
          <Text style={styles.acceptText}>{primary}</Text>
        </View>
        <View style={[styles.swapButton, styles.rejectButton, glow && LIME_GLOW]}>
          <Text style={styles.rejectText}>{secondary}</Text>
        </View>
      </View>
    </View>
  );
}

function NotificationsWalletStack({
  notifications,
  actingNotifId,
  onRotateToFront,
  onRemove,
  onSwapDecision,
  onPaymentDecision,
  onSwipeLockChange,
}: {
  notifications: AppNotification[];
  actingNotifId: string | null;
  onRotateToFront: (id: string) => void;
  onRemove: (item: AppNotification) => Promise<void> | void;
  onSwapDecision: (item: AppNotification, action: 'accept' | 'reject') => Promise<boolean>;
  onPaymentDecision: (item: AppNotification, action: 'confirm' | 'reject') => Promise<boolean>;
  onSwipeLockChange: (locked: boolean) => void;
}) {
  const [cardWidth, setCardWidth] = useState(330);
  const [swipeX] = useState(() => new Animated.Value(0));
  const [activeOpacity] = useState(() => new Animated.Value(1));
  const [activeSlideY] = useState(() => new Animated.Value(0));
  const [rotateAnim] = useState(() => new Animated.Value(0));
  const [rotatingBackIdx, setRotatingBackIdx] = useState<number | null>(null);
  const [dismissingBackId, setDismissingBackId] = useState<string | null>(null);
  const [backDismissX] = useState(() => new Animated.Value(0));
  const [backDismissOpacity] = useState(() => new Animated.Value(1));
  const [isDismissing, setIsDismissing] = useState(false);
  // Alto de la notificación de delante, que es el de todas (ver NOTIF_CARD_ESTIMATED_HEIGHT)
  const [cardHeight, setCardHeight] = useState(NOTIF_CARD_ESTIMATED_HEIGHT);
  // Cada tarjeta se mete bajo la anterior todo menos su cabecera
  const stackedStyle = { marginTop: -(cardHeight - WALLET_HEADER_STEP) };

  const isStackBusy = isDismissing || rotatingBackIdx !== null || dismissingBackId !== null;

  const visible = useMemo(() => notifications.slice(0, MAX_VISIBLE_NOTIFICATIONS), [notifications]);
  const backCards = useMemo(() => visible.slice(1).reverse(), [visible]);
  const activeCard = visible[0];

  // Al quitar una notificación, lo animado (desplazamiento y opacidad) vuelve a su sitio justo
  // después de que React pinte el nuevo orden, no antes: en el móvil esas animaciones van en el
  // hilo nativo y un cambio de valor llega a la pantalla un fotograma antes que el nuevo orden,
  // así que la tarjeta quitada reaparecía un instante. Igual que la pila de notas con deckKey
  const visibleKey = visible.map((item) => item.id).join(',');
  useLayoutEffect(() => {
    swipeX.setValue(0);
    activeOpacity.setValue(1);
    backDismissX.setValue(0);
    backDismissOpacity.setValue(1);
  }, [visibleKey, swipeX, activeOpacity, backDismissX, backDismissOpacity]);

  const triggerFrontSlideIn = useCallback(() => {
    activeSlideY.setValue(-26);
    Animated.timing(activeSlideY, {
      toValue: 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [activeSlideY]);

  const rotateBackCardToFront = useCallback(
    (item: AppNotification, backIdx: number) => {
      if (isStackBusy) return;
      setRotatingBackIdx(backIdx);
      rotateAnim.setValue(0);
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 230,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start(() => {
        // Sin volver rotateAnim a 0 aquí: en el móvil la animación va en el hilo nativo y el 0 se
        // aplicaba un fotograma antes que el nuevo orden, así que las tarjetas volvían un instante
        // a su sitio de antes (la de delante parpadeaba encima). Al acabar, nada lee ya este
        // valor, y la siguiente rotación lo pone a 0 al empezar
        onRotateToFront(item.id);
        setRotatingBackIdx(null);
      });
    },
    [isStackBusy, onRotateToFront, rotateAnim],
  );

  const dismissBackWithAnimation = useCallback(
    (item: AppNotification) => {
      if (isStackBusy) return;
      setDismissingBackId(item.id);
      backDismissX.setValue(0);
      backDismissOpacity.setValue(1);
      Animated.parallel([
        Animated.timing(backDismissX, {
          toValue: cardWidth + 30,
          duration: 185,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(backDismissOpacity, {
          toValue: 0,
          duration: 165,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start(() => {
        // Los valores se vuelven a poner en su sitio tras el nuevo orden (ver el efecto de abajo)
        void onRemove(item);
        setDismissingBackId(null);
      });
    },
    [backDismissOpacity, backDismissX, cardWidth, isStackBusy, onRemove],
  );

  const dismissActiveWithAnimation = useCallback(
    (item: AppNotification, direction: -1 | 1 = 1) => {
      if (isStackBusy) return;
      setIsDismissing(true);
      Animated.parallel([
        Animated.timing(swipeX, {
          toValue: direction * (cardWidth + 40),
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(activeOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start(() => {
        // Los valores se vuelven a poner en su sitio tras el nuevo orden (ver el efecto de abajo)
        void onRemove(item);
        setIsDismissing(false);
        triggerFrontSlideIn();
      });
    },
    [activeOpacity, cardWidth, isStackBusy, onRemove, swipeX, triggerFrontSlideIn],
  );

  const springActiveBack = useCallback(() => {
    Animated.parallel([
      Animated.spring(swipeX, {
        toValue: 0,
        friction: 6,
        tension: 95,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(activeOpacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  }, [activeOpacity, swipeX]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          !isStackBusy && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onPanResponderGrant: () => {
          onSwipeLockChange(true);
        },
        onPanResponderMove: (_, g) => {
          if (isStackBusy) return;
          swipeX.setValue(g.dx);
          const ratio = Math.min(1, Math.abs(g.dx) / Math.max(cardWidth * 0.85, 200));
          activeOpacity.setValue(1 - ratio * 0.45);
        },
        onPanResponderRelease: (_, g) => {
          onSwipeLockChange(false);
          if (isStackBusy || !activeCard) return;
          const threshold = cardWidth * 0.3;
          if (Math.abs(g.dx) >= threshold || Math.abs(g.vx) > 0.65) {
            dismissActiveWithAnimation(activeCard, g.dx < 0 ? -1 : 1);
            return;
          }
          springActiveBack();
        },
        onPanResponderTerminate: () => {
          onSwipeLockChange(false);
          if (!isStackBusy) {
            springActiveBack();
          }
        },
      }),
    [
      activeCard,
      activeOpacity,
      cardWidth,
      dismissActiveWithAnimation,
      isStackBusy,
      onSwipeLockChange,
      springActiveBack,
      swipeX,
    ],
  );

  if (!activeCard) return null;

  const isBusy = actingNotifId === activeCard.id || isStackBusy;
  const activeTitle = activeCard.title || 'Nuevo aviso';
  const activeBody = activeCard.body && activeCard.body !== activeCard.title ? activeCard.body : '';
  const targetRoute = destination(activeCard) ?? ('/notifications' as Href);

  const renderActions = () => {
    if (activeCard.type === 'swap_requested') {
      return (
        <View style={styles.swapActions}>
          <HoverPressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={async () => {
              const ok = await onSwapDecision(activeCard, 'accept');
              if (ok) dismissActiveWithAnimation(activeCard, 1);
            }}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.acceptButton,
              hovered ? PINK_GLOW_HOVER : PINK_GLOW,
              (pressed || isBusy) && styles.pressed,
            ]}>
            {actingNotifId === activeCard.id ? (
              <LoadingIndicator color={C.onPrimary} size="small" />
            ) : (
              <Text style={styles.acceptText}>Aceptar cambio</Text>
            )}
          </HoverPressable>
          <HoverPressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={async () => {
              const ok = await onSwapDecision(activeCard, 'reject');
              if (ok) dismissActiveWithAnimation(activeCard, -1);
            }}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.rejectButton,
              hovered ? LIME_GLOW_HOVER : LIME_GLOW,
              (pressed || isBusy) && styles.pressed,
            ]}>
            <Text style={styles.rejectText}>Rechazar cambio</Text>
          </HoverPressable>
        </View>
      );
    }

    if (activeCard.type === 'payment_marked') {
      return (
        <View style={styles.swapActions}>
          <HoverPressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={async () => {
              const ok = await onPaymentDecision(activeCard, 'confirm');
              if (ok) dismissActiveWithAnimation(activeCard, 1);
            }}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.acceptButton,
              hovered ? PINK_GLOW_HOVER : PINK_GLOW,
              (pressed || isBusy) && styles.pressed,
            ]}>
            {actingNotifId === activeCard.id ? (
              <LoadingIndicator color={C.onPrimary} size="small" />
            ) : (
              <Text style={styles.acceptText}>Confirmar pago</Text>
            )}
          </HoverPressable>
          <HoverPressable
            accessibilityRole="button"
            disabled={isBusy}
            onPress={async () => {
              const ok = await onPaymentDecision(activeCard, 'reject');
              if (ok) dismissActiveWithAnimation(activeCard, -1);
            }}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.rejectButton,
              hovered ? LIME_GLOW_HOVER : LIME_GLOW,
              (pressed || isBusy) && styles.pressed,
            ]}>
            <Text style={styles.rejectText}>Rechazar pago</Text>
          </HoverPressable>
        </View>
      );
    }

    if (activeCard.type === 'expense_added' || activeCard.type === 'expense_updated') {
      return (
        <View style={styles.swapActions}>
          <HoverPressable
            accessibilityRole="button"
            onPress={() => router.push(targetRoute)}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.acceptButton,
              hovered ? PINK_GLOW_HOVER : PINK_GLOW,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.acceptText}>Ver gastos</Text>
          </HoverPressable>
          <HoverPressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/transactions', params: { settleUp: '1' } })}
            style={({ pressed, hovered }) => [
              styles.swapButton,
              styles.rejectButton,
              hovered ? LIME_GLOW_HOVER : LIME_GLOW,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.rejectText}>Saldar deudas</Text>
          </HoverPressable>
        </View>
      );
    }

    const secondaryLabel =
      activeCard.type === 'verification_approved' ||
      activeCard.type === 'payment_confirmed' ||
      activeCard.type === 'swap_accepted' ||
      activeCard.type === 'expense_deleted'
        ? 'Entendido'
        : 'Marcar leída';

    return (
      <View style={styles.swapActions}>
        <HoverPressable
          accessibilityRole="button"
          onPress={() => router.push(targetRoute)}
          style={({ pressed, hovered }) => [
            styles.swapButton,
            styles.acceptButton,
            hovered ? PINK_GLOW_HOVER : PINK_GLOW,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.acceptText}>{primaryLinkLabel(activeCard.type)}</Text>
        </HoverPressable>
        <HoverPressable
          accessibilityRole="button"
          disabled={isBusy}
          onPress={() => dismissActiveWithAnimation(activeCard, 1)}
          style={({ pressed, hovered }) => [
            styles.swapButton,
            styles.rejectButton,
            hovered ? LIME_GLOW_HOVER : LIME_GLOW,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.rejectText}>{secondaryLabel}</Text>
        </HoverPressable>
      </View>
    );
  };

  // Lo mismo para la de delante: su entrada (activeSlideY) más la subida al girar la pila
  const activeTranslateY = Animated.add(
    activeSlideY,
    rotateAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, rotatingBackIdx !== null ? -(backCards.length * WALLET_HEADER_STEP) : 0],
    }),
  );

  return (
    <View
      style={styles.walletStackWrap}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - cardWidth) > 2) {
          setCardWidth(w);
        }
      }}>
      {backCards.map((item, idx) => {
        const isBeingPromoted = rotatingBackIdx === idx;
        const isShiftingDown = rotatingBackIdx !== null && idx < rotatingBackIdx;
        const isBeingRemoved = dismissingBackId === item.id;

        const targetShiftY = isBeingPromoted
          ? (backCards.length - idx) * WALLET_HEADER_STEP
          : isShiftingDown
            ? WALLET_HEADER_STEP
            : 0;

        // Siempre ligado a la animación (sin moverse, de 0 a 0): en el móvil, pasar de un valor
        // animado a un 0 fijo a veces no llega a la vista nativa y la tarjeta se quedaba desplazada,
        // encima de la de al lado
        const backTranslateY = rotateAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [0, rotatingBackIdx !== null ? targetShiftY : 0],
        });

        const cardZIndex = isBeingPromoted ? 30 : idx + 2;

        return (
          <Animated.View
            key={item.id}
            style={[
              styles.notifCard,
              styles.notifCardBack,
              idx > 0 && stackedStyle,
              // Del alto de la de delante, sea cual sea su texto: así de cada una asoma justo la
              // cabecera
              { height: cardHeight, overflow: 'hidden' },
              {
                zIndex: cardZIndex,
                elevation: cardZIndex,
                opacity: isBeingRemoved ? backDismissOpacity : 1,
                transform: [
                  { translateX: isBeingRemoved ? backDismissX : 0 },
                  { translateY: backTranslateY },
                ],
              },
            ]}>
            <Pressable
              disabled={isStackBusy}
              onPress={() => rotateBackCardToFront(item, idx)}
              style={styles.notifBackHitArea}>
              <View style={styles.notificationHeader}>
                <View style={styles.notificationTitleButton}>
                  <MaterialCommunityIcons
                    name={notificationIcons[item.type]}
                    size={20}
                    color={C.text}
                  />
                  <Text numberOfLines={1} style={styles.notificationTitle}>
                    {item.title || 'Nuevo aviso'}
                  </Text>
                </View>
                <Pressable
                  disabled={isStackBusy}
                  onPress={(e) => {
                    e.stopPropagation();
                    dismissBackWithAnimation(item);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Descartar notificación"
                  style={({ pressed }) => pressed && styles.pressed}>
                  <GlassCircle glyph="close" size={NOTIF_CLOSE_SIZE} />
                </Pressable>
              </View>
            </Pressable>
            {/* Brilla la que pasa delante: la pulsada, o la siguiente mientras se quita la de delante */}
            <NotificationBodyPreview
              item={item}
              glow={isBeingPromoted || (isDismissing && idx === backCards.length - 1)}
            />
          </Animated.View>
        );
      })}

      <Animated.View
        {...panResponder.panHandlers}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - cardHeight) > 1) setCardHeight(h);
        }}
        style={[
          styles.notifCard,
          styles.notifCardActive,
          backCards.length > 0 && stackedStyle,
          {
            zIndex: rotatingBackIdx !== null ? 1 : backCards.length + 5,
            elevation: rotatingBackIdx !== null ? 1 : backCards.length + 5,
            opacity: activeOpacity,
            transform: [{ translateX: swipeX }, { translateY: activeTranslateY }],
          },
        ]}>
        <View style={styles.notificationHeader}>
          <Pressable
            onPress={() => router.push(targetRoute)}
            style={styles.notificationTitleButton}>
            <MaterialCommunityIcons
              name={notificationIcons[activeCard.type]}
              size={20}
              color={C.text}
            />
            <Text numberOfLines={1} style={styles.notificationTitle}>
              {activeTitle}
            </Text>
          </Pressable>
          <Pressable
            disabled={isBusy}
            onPress={() => dismissActiveWithAnimation(activeCard, 1)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Descartar notificación"
            style={({ pressed }) => pressed && styles.pressed}>
            <GlassCircle glyph="close" size={NOTIF_CLOSE_SIZE} />
          </Pressable>
        </View>

        <View style={styles.notifExpandedBody}>
          <Text numberOfLines={3} style={styles.notificationBody}>
            {activeBody || formatTimeAgo(activeCard.created_at)}
          </Text>
          {renderActions()}
        </View>
      </Animated.View>
    </View>
  );
}

// ─── 2. Pila horizontal de NOTAS (1:1 PDF + base de datos real + animaciones fluidas) ────

function NotesHorizontalDeck({
  notes,
  deckKey,
  onShiftForward,
  onShiftPrev,
  onPreviewFront,
  onSwipeLockChange,
}: {
  notes: ApartmentNote[];
  deckKey: string;
  onShiftForward: (steps: number) => void;
  onShiftPrev: () => void;
  onPreviewFront: (note: ApartmentNote) => void;
  onSwipeLockChange: (locked: boolean) => void;
}) {
  const [stageWidth, setStageWidth] = useState(340);
  // Único valor animado unificado: -1 (swipe derecha), 0 (reposo), +1 (swipe izquierda / 2ª tarjeta), +2 (3ª tarjeta)
  const [shiftProgress] = useState(() => new Animated.Value(0));
  const [isAnimating, setIsAnimating] = useState(false);

  // Al cambiar de deckKey tras el commit de React, reseteamos shiftProgress en el mismo frame sin saltos ni desincronización nativa
  useLayoutEffect(() => {
    shiftProgress.setValue(0);
  }, [deckKey, shiftProgress]);

  const count = notes.length;
  const visibleCount = Math.min(count, 3);
  const cardWidth =
    visibleCount === 1
      ? Math.min(stageWidth, 240)
      : visibleCount === 2
        ? stageWidth * 0.56
        : stageWidth * 0.54;
  const stepX = visibleCount === 2 ? stageWidth * 0.44 : stageWidth * 0.23;
  const swipeDistance = Math.max(cardWidth * 1.12, 185);

  const animateShiftTo = useCallback(
    (target: -1 | 1 | 2, duration: number) => {
      if (isAnimating || count <= 1) return;
      if (target === 2 && count < 3) return;
      setIsAnimating(true);
      onSwipeLockChange(false);
      Animated.timing(shiftProgress, {
        toValue: target,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        setIsAnimating(false);
        if (!finished) {
          shiftProgress.setValue(0);
          return;
        }
        if (target === -1) {
          onShiftPrev();
        } else {
          onShiftForward(target);
        }
      });
    },
    [count, isAnimating, onShiftForward, onShiftPrev, onSwipeLockChange, shiftProgress],
  );

  const springCenter = useCallback(() => {
    onSwipeLockChange(false);
    Animated.spring(shiftProgress, {
      toValue: 0,
      friction: 7,
      tension: 110,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [onSwipeLockChange, shiftProgress]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          !isAnimating && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.15,
        onPanResponderGrant: () => {
          onSwipeLockChange(true);
        },
        onPanResponderMove: (_, g) => {
          if (isAnimating) return;
          const factor = count > 1 ? 1 : 0.2;
          const normalized = Math.max(-1, Math.min(1, (-g.dx * factor) / swipeDistance));
          shiftProgress.setValue(normalized);
        },
        onPanResponderRelease: (_, g) => {
          if (isAnimating) {
            onSwipeLockChange(false);
            return;
          }
          if (count > 1 && (g.dx < -48 || g.vx < -0.4)) {
            animateShiftTo(1, 195);
            return;
          }
          if (count > 1 && (g.dx > 48 || g.vx > 0.4)) {
            animateShiftTo(-1, 195);
            return;
          }
          springCenter();
        },
        onPanResponderTerminate: () => {
          if (!isAnimating) {
            springCenter();
          } else {
            onSwipeLockChange(false);
          }
        },
      }),
    [
      animateShiftTo,
      count,
      isAnimating,
      onSwipeLockChange,
      shiftProgress,
      springCenter,
      swipeDistance,
    ],
  );

  // Interpolaciones fijas por slot (nunca cambian de grafo en NativeAnimatedModule -> cero tarjetas perdidas)
  const slotAnims = useMemo(() => {
    const slot1RightX = visibleCount >= 3 ? stepX * 2 : stepX;
    const next1BaseX = visibleCount >= 3 ? stepX * 2 : stepX;
    const next1EndX = visibleCount >= 3 ? stepX : stepX;

    return {
      prevX: shiftProgress.interpolate({
        inputRange: [-1, 0],
        outputRange: [0, -cardWidth - 20],
        extrapolate: 'clamp',
      }),
      prevOpacity: shiftProgress.interpolate({
        inputRange: [-1, -0.04, 0],
        outputRange: [1, 1, 0],
        extrapolate: 'clamp',
      }),
      slot0X: shiftProgress.interpolate({
        inputRange: [-1, 0, 1, 2],
        outputRange: [stepX, 0, -swipeDistance, -swipeDistance],
        extrapolate: 'clamp',
      }),
      slot0Opacity: shiftProgress.interpolate({
        inputRange: [-1, 0, 0.55, 1, 2],
        outputRange: [1, 1, 0.96, 0, 0],
        extrapolate: 'clamp',
      }),
      slot1X: shiftProgress.interpolate({
        inputRange: [-1, 0, 1, 2],
        outputRange: [slot1RightX, stepX, 0, -swipeDistance],
        extrapolate: 'clamp',
      }),
      slot1Opacity: shiftProgress.interpolate({
        inputRange: [-1, 0, 1, 1.55, 2],
        outputRange: [1, 1, 1, 0.96, 0],
        extrapolate: 'clamp',
      }),
      slot2X: shiftProgress.interpolate({
        inputRange: [-1, 0, 1, 2],
        outputRange: [stepX * 2, stepX * 2, stepX, 0],
        extrapolate: 'clamp',
      }),
      next1X: shiftProgress.interpolate({
        inputRange: [0, 1, 2],
        outputRange: [next1BaseX, next1BaseX, next1EndX],
        extrapolate: 'clamp',
      }),
      next1Opacity: shiftProgress.interpolate({
        inputRange: [0, 0.04, 1, 2],
        outputRange: [0, 1, 1, 1],
        extrapolate: 'clamp',
      }),
      next2Opacity: shiftProgress.interpolate({
        inputRange: [0, 1, 1.04, 2],
        outputRange: [0, 0, 1, 1],
        extrapolate: 'clamp',
      }),
    };
  }, [cardWidth, shiftProgress, stepX, swipeDistance, visibleCount]);

  const handleCardTap = (note: ApartmentNote, slot: number) => {
    if (isAnimating) return;
    if (slot === 0) {
      onPreviewFront(note);
      return;
    }
    if (slot === 1) {
      animateShiftTo(1, 210);
      return;
    }
    animateShiftTo(2, 260);
  };

  const slot0Note = notes[0];
  const slot1Note = visibleCount >= 2 ? notes[1] : null;
  const slot2Note = visibleCount >= 3 ? notes[2] : null;
  const prevNote = count > 1 ? notes[count - 1] : null;
  const nextOneNote = count >= 2 ? notes[visibleCount % count] : null;
  const nextTwoNote = count >= 3 ? notes[4 % count] : null;

  const renderCardContent = (note: ApartmentNote) => {
    const { theme, icon } = resolveNoteVisual(note);
    const initial = initialOf(note.creator.full_name, 'J');
    return (
      <>
        <Text numberOfLines={4} style={styles.noteContent}>
          {note.content}
        </Text>
        {icon ? (
          <MaterialCommunityIcons
            name={icon}
            size={36}
            color={theme.icon}
            style={styles.noteIcon}
          />
        ) : null}
        <View style={styles.noteFooter}>
          <View style={[styles.authorAvatar, { backgroundColor: theme.icon }]}>
            <Text style={styles.authorInitial}>{initial}</Text>
          </View>
          <Text numberOfLines={1} style={styles.noteAuthor}>
            {note.creator.full_name}
          </Text>
        </View>
      </>
    );
  };

  const renderStaticCard = (note: ApartmentNote) => {
    const { theme } = resolveNoteVisual(note);
    return (
      <View
        style={[styles.noteCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
        {renderCardContent(note)}
      </View>
    );
  };

  const renderInteractiveCard = (note: ApartmentNote, slot: number) => {
    const { theme } = resolveNoteVisual(note);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Nota de ${note.creator.full_name}: ${note.content}`}
        onPress={() => handleCardTap(note, slot)}
        style={[styles.noteCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
        {renderCardContent(note)}
      </Pressable>
    );
  };

  return (
    <View
      {...panResponder.panHandlers}
      style={styles.notesFanStage}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - stageWidth) > 2) {
          setStageWidth(w);
        }
      }}>
      {/* Capa de fondo 2 (se descubre en 2*stepX al pulsar la 3ª tarjeta) */}
      {nextTwoNote ? (
        <Animated.View
          key="slot-next-2"
          pointerEvents="none"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 2,
              elevation: 2,
              opacity: slotAnims.next2Opacity,
              transform: [{ translateX: stepX * 2 }],
            },
          ]}>
          {renderStaticCard(nextTwoNote)}
        </Animated.View>
      ) : null}

      {/* Capa de fondo 1 (se descubre al deslizar a la izquierda o avanzar 2) */}
      {nextOneNote ? (
        <Animated.View
          key="slot-next-1"
          pointerEvents="none"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 4,
              elevation: 4,
              opacity: slotAnims.next1Opacity,
              transform: [{ translateX: slotAnims.next1X }],
            },
          ]}>
          {renderStaticCard(nextOneNote)}
        </Animated.View>
      ) : null}

      {/* Slot 2 (derecha, z-index 6) */}
      {slot2Note ? (
        <Animated.View
          key="slot-2"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 6,
              elevation: 6,
              transform: [{ translateX: slotAnims.slot2X }],
            },
          ]}>
          {renderInteractiveCard(slot2Note, 2)}
        </Animated.View>
      ) : null}

      {/* Slot 1 (centro, z-index 8) */}
      {slot1Note ? (
        <Animated.View
          key="slot-1"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 8,
              elevation: 8,
              opacity: slotAnims.slot1Opacity,
              transform: [{ translateX: slotAnims.slot1X }],
            },
          ]}>
          {renderInteractiveCard(slot1Note, 1)}
        </Animated.View>
      ) : null}

      {/* Slot 0 (izquierda, frontal, z-index 10) */}
      {slot0Note ? (
        <Animated.View
          key="slot-0"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 10,
              elevation: 10,
              opacity: slotAnims.slot0Opacity,
              transform: [{ translateX: slotAnims.slot0X }],
            },
          ]}>
          {renderInteractiveCard(slot0Note, 0)}
        </Animated.View>
      ) : null}

      {/* Tarjeta anterior que entra desde la izquierda al hacer swipe a la derecha */}
      {prevNote ? (
        <Animated.View
          key="slot-prev"
          pointerEvents="none"
          style={[
            styles.fanCardSlot,
            {
              width: cardWidth,
              zIndex: 20,
              elevation: 20,
              opacity: slotAnims.prevOpacity,
              transform: [{ translateX: slotAnims.prevX }],
            },
          ]}>
          {renderStaticCard(prevNote)}
        </Animated.View>
      ) : null}
    </View>
  );
}

// «ver más» sin el número de avisos o notas: con él quedaba recargado
function SectionHeading({ title, onMore }: { title: string; onMore?: () => void }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onMore ? (
        <Pressable accessibilityRole="link" onPress={onMore} hitSlop={8}>
          <Text style={styles.moreText}>{'ver más >'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.background,
  },
  loadError: { gap: 8, paddingHorizontal: 24 },
  loadErrorRetry: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12 },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 17,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 40,
  },
  header: { gap: 0 },
  homeTitle: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 47,
    fontWeight: '500',
    color: C.text,
  },
  homeSubtitle: {
    fontFamily: FONT,
    fontSize: 16,
    lineHeight: 20,
    color: C.text,
  },
  section: { gap: 16 },
  sectionHeading: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 21,
    lineHeight: 27,
    color: C.text,
  },
  moreText: {
    fontFamily: FONT,
    fontSize: 11,
    color: C.text,
  },
  // Esqueletos de carga: barras redondeadas del color de los controles apagados
  skeletonBar: { height: 9, borderRadius: 5, backgroundColor: C.segment },
  skeletonBarShort: { width: '55%' },
  skeletonTitle: { flex: 0, width: '45%', height: 12, borderRadius: 6 },
  skeletonName: { flex: 1, maxWidth: 80 },
  skeletonFill: { backgroundColor: C.segment },
  skeletonIcon: { width: 20, height: 20, borderRadius: 6, backgroundColor: C.segment },
  skeletonClose: {
    width: NOTIF_CLOSE_SIZE,
    height: NOTIF_CLOSE_SIZE,
    borderRadius: NOTIF_CLOSE_SIZE / 2,
    backgroundColor: C.segment,
  },
  // Las tres líneas ocupan lo mismo que las tres de texto (17 cada una)
  skeletonLines: { height: 17 * 3, justifyContent: 'space-around', gap: 0 },
  skeletonNoteSlot: { width: '54%' },
  skeletonNoteCard: { borderColor: C.border, backgroundColor: C.background },
  statusPanel: {
    minHeight: 68,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 22,
    backgroundColor: C.background,
    paddingHorizontal: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyText: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 17,
    color: C.secondary,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 17,
    color: C.error,
    textAlign: 'center',
  },
  retryText: {
    fontFamily: FONT,
    fontSize: 12,
    color: C.accent,
  },
  walletStackWrap: { width: '100%' },
  notifCard: {
    width: '100%',
    borderRadius: NOTIF_CARD_RADIUS,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
  },
  // Las de detrás, igual que la de delante (fondo y rellenos): al pasar delante no cambia nada
  notifCardBack: {
    backgroundColor: C.background,
    paddingTop: 14,
    paddingBottom: 15,
  },
  notifBackHitArea: {
    width: '100%',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  notifCardActive: {
    backgroundColor: C.background,
    paddingTop: 14,
    paddingBottom: 15,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  notificationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  notificationTitleButton: {
    flex: 1,
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  notificationTitle: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
  },
  dismissButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: C.segment,
  },
  notifExpandedBody: {
    marginTop: 10,
    gap: 12,
  },
  // Entre dos y tres líneas: con poco texto no queda un hueco grande antes de los botones
  notificationBody: {
    minHeight: 17 * 2,
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 17,
    color: C.secondary,
  },
  swapActions: {
    flexDirection: 'row',
    gap: 12,
  },
  swapButton: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    paddingHorizontal: 10,
  },
  acceptButton: { backgroundColor: PersonColors.pink },
  rejectButton: { backgroundColor: C.accent },
  acceptText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: C.onPrimary,
  },
  rejectText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: C.onPrimary,
  },
  notesFanStage: {
    height: 168,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  fanCardSlot: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: 168,
  },
  noteCard: {
    flex: 1,
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 22,
    padding: 12,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  noteContent: {
    zIndex: 1,
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 16,
    color: C.text,
  },
  noteIcon: {
    position: 'absolute',
    right: 12,
    bottom: 42,
    opacity: 0.92,
  },
  noteFooter: {
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  authorAvatar: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
  },
  authorInitial: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '500',
    color: C.onPrimary,
  },
  noteAuthor: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 12,
    color: C.text,
  },
  noteTimeText: {
    fontFamily: FONT,
    fontSize: 11,
    color: C.secondary,
  },
  addNoteButton: {
    alignSelf: 'center',
    // Zona táctil de 44 alrededor del círculo de 36
    padding: 4,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: '#222222',
    padding: 18,
    gap: 10,
  },
  allNotesModalCard: {
    maxHeight: '82%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalTitle: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '500',
    color: C.text,
  },
  modalHint: {
    fontFamily: FONT,
    fontSize: 12,
    color: C.secondary,
  },
  modalFieldLabel: {
    fontFamily: FONT,
    fontSize: 11.5,
    color: C.secondary,
    marginTop: 2,
  },
  themePickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  colorSwatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  iconPickerRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 4,
  },
  iconOptionPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#404040',
    backgroundColor: C.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mentionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  mentionChip: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.background,
  },
  mentionChipPressed: {
    borderColor: C.accent,
  },
  mentionChipText: {
    fontFamily: FONT,
    fontSize: 13,
    color: C.text,
    flexShrink: 1,
  },
  noteInput: {
    minHeight: 100,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    backgroundColor: C.background,
    padding: 12,
    fontFamily: FONT,
    fontSize: 14,
    color: C.text,
  },
  composerFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  characterCount: {
    fontFamily: FONT,
    fontSize: 11,
    color: C.secondary,
  },
  saveButton: {
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  disabledButton: { opacity: 0.45 },
  saveButtonText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '600',
    color: C.onPrimary,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.segment,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontFamily: FONT,
    fontSize: 13,
    color: C.text,
  },
  deleteConfirmButton: {
    flex: 1,
    backgroundColor: '#B3261E',
  },
  deleteConfirmText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '600',
    color: C.text,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  previewCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 26,
    borderWidth: 1.4,
    padding: 20,
    maxHeight: '72%',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  previewAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewAvatarInitial: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '600',
    color: C.onPrimary,
  },
  previewAuthorMeta: { flexShrink: 1 },
  previewAuthorName: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
  },
  previewBodyScroll: { maxHeight: 220 },
  previewBodyText: {
    fontFamily: FONT,
    fontSize: 15,
    lineHeight: 22,
    color: C.text,
  },
  previewIconWrap: {
    alignItems: 'flex-end',
    marginTop: 12,
    marginBottom: 16,
  },
  previewActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  previewDeleteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.segment,
  },
  previewDeleteText: {
    fontFamily: FONT,
    fontSize: 13,
    color: C.text,
  },
  previewClosePill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allNotesList: { maxHeight: 420 },
  emptyModalText: {
    fontFamily: FONT,
    fontSize: 13,
    color: C.secondary,
    textAlign: 'center',
    paddingVertical: 20,
  },
  allNotesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
  gridNoteCard: {
    width: '48%',
    minHeight: 166,
    borderRadius: 20,
    borderWidth: 1,
    padding: 11,
    justifyContent: 'space-between',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  gridNoteTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 6,
  },
  gridNoteTime: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 10,
    color: C.secondary,
  },
  gridCircleActionBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.segment,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridNoteText: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 16,
    color: C.text,
  },
  gridNoteIconRow: {
    alignItems: 'flex-end',
    marginVertical: 4,
    minHeight: 28,
  },
  gridNoteAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridNoteAvatarInitial: {
    fontFamily: FONT,
    fontSize: 11,
    fontWeight: '600',
    color: C.onPrimary,
  },
  gridNoteAuthor: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 11.5,
    color: C.text,
  },
  pressed: { opacity: 0.72 },
});
