import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isTutorialPending, shouldShowWelcome, startTour } from '@/lib/tutorial';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { NoteColors, Overlay, PersonColors } from '@/constants/theme';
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
  choreRemindersEnabled,
  destination,
  fetchNotifications,
  markNotificationRead,
  type AppNotification,
  type NotificationType,
} from '@/lib/notifications';
import {
  createApartmentNote,
  deleteApartmentNote,
  fetchApartmentNotes,
  type ApartmentNote,
} from '@/lib/notes';
import { getCached, prefetch, useCachedQuery } from '@/lib/query-cache';
import { BOTTOM_NAV_SPACE, BottomNavSpacer } from '@/components/bottom-nav';

const FONT = 'Aspekta';
const NOTE_COLORS = NoteColors;
const notificationIcons: Record<NotificationType, keyof typeof MaterialCommunityIcons.glyphMap> = {
  task_assigned: 'clipboard-text-outline',
  task_due_soon: 'clock-alert-outline',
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
};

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

// Avisos sin leer y notas de la casa activa, en la caché
const notificationsKey = () => `notifications:${APARTMENT_ID}:${choreRemindersEnabled()}`;
const loadUnreadNotifications = async () =>
  (await fetchNotifications(APARTMENT_ID)).filter((item) => !item.is_read);
const notesKey = () => `notes:${APARTMENT_ID}`;
const loadNotes = () => fetchApartmentNotes(APARTMENT_ID);
// Las notas recién escritas llevan este id hasta que el servidor responde
const PENDING_NOTE = 'pendiente-';

export default function Welcome() {
  const { inviteCode, verified, householdSetupFailed } = useLocalSearchParams<{
    inviteCode?: string;
    verified?: string;
    householdSetupFailed?: string;
  }>();
  // Si ya se sabe quién es (lib/query-cache.ts), Inicio se pinta al momento y se comprueba por
  // detrás; si no, se espera a /auth/me como siempre
  const [user, setUser] = useState<CurrentUser | null>(knownHomeUser);
  const [checked, setChecked] = useState(() => knownHomeUser() !== null);

  useFocusEffect(
    useCallback(() => {
      if (!hasAuthToken()) {
        router.replace('/auth' as Href);
        return;
      }
      let active = true;
      void getCurrentUser()
        .then((currentUser) => {
          if (!active) return;
          // Tutorial de bienvenida (UT1148). Misma regla que el layout, antes que la del hogar,
          // para que los dos no compitan por la redirección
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
          // Con hogar y sin terminar el tutorial: toca el recorrido por la barra
          if (isTutorialPending(currentUser)) startTour();
        })
        .catch((error: unknown) => {
          if (active && error instanceof ApiError && error.status === 401) {
            router.replace('/auth' as Href);
            return;
          }
          if (active) setUser(null);
        })
        .finally(() => {
          if (active) setChecked(true);
        });
      return () => {
        active = false;
      };
    }, [householdSetupFailed, inviteCode, verified]),
  );

  if (!checked) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loading}>
          <LoadingIndicator size="large" color={C.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (user?.user_apartments.length) {
    return <Home name={user.full_name} userId={user.id} />;
  }
  return null;
}

function Home({ name, userId }: { name: string; userId: string }) {
  // Al instante si ya se cargaron antes; se vuelven a pedir por detrás cada vez que se abre
  const notificationsQuery = useCachedQuery(notificationsKey(), loadUnreadNotifications);
  const notesQuery = useCachedQuery(notesKey(), loadNotes);
  const notifications = notificationsQuery.data ?? [];
  const notes = notesQuery.data ?? [];
  const notificationsLoading = notificationsQuery.loading;
  const notesLoading = notesQuery.loading;
  const notificationsError = notificationsQuery.error ? errorMessage(notificationsQuery.error) : '';
  const [noteActionError, setNotesError] = useState('');
  const notesError = noteActionError || (notesQuery.error ? errorMessage(notesQuery.error) : '');
  const setNotifications = notificationsQuery.setData;
  const setNotes = notesQuery.setData;
  const loadNotifications = notificationsQuery.reload;
  const reloadNotes = notesQuery.reload;
  const [actingId, setActingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [composerVisible, setComposerVisible] = useState(false);
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [selectedNote, setSelectedNote] = useState<ApartmentNote | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<ApartmentNote | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const [showAllNotes, setShowAllNotes] = useState(false);

  // Con Inicio ya pintado, se precargan las otras pestañas (una vez por visita)
  const homeReady = notesQuery.data !== undefined;
  useEffect(() => {
    if (homeReady) prefetchTabs();
  }, [homeReady]);

  // El aviso desaparece al momento; si el servidor falla, vuelve a su sitio
  const dismissNotification = useCallback(
    async (id: string) => {
      const before = notificationsQuery.data;
      setNotifications((current = []) => current.filter((item) => item.id !== id));
      try {
        await markNotificationRead(id);
        return true;
      } catch (error) {
        if (before) setNotifications(() => before);
        setNotice(errorMessage(error));
        return false;
      }
    },
    [notificationsQuery.data, setNotifications],
  );

  const openNotification = (item: AppNotification) => {
    if (!item.is_read) void dismissNotification(item.id);
    const target = destination(item);
    if (target) router.push(target);
    else setSelectedNotification(item);
  };

  const respondToSwap = async (item: AppNotification, action: 'accept' | 'reject') => {
    if (!item.reference_id) return;
    setActingId(item.id);
    try {
      await api('POST', `/tasks/swap-requests/${encodeURIComponent(item.reference_id)}/${action}`);
      await dismissNotification(item.id);
      setSelectedNotification(null);
      setNotice(action === 'accept' ? 'Intercambio aceptado' : 'Solicitud rechazada');
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setActingId(null);
    }
  };

  const saveNote = async () => {
    const content = noteContent.trim();
    if (!content || savingNote) return;
    setSavingNote(true);
    setNotesError('');
    // La nota sale ya en la lista y el editor se cierra; cuando responde el servidor se cambia por
    // la suya. Si falla, se quita y se vuelve a abrir el editor con el texto escrito
    const pendingId = `${PENDING_NOTE}${Date.now()}`;
    const pending: ApartmentNote = {
      id: pendingId,
      apartment_id: APARTMENT_ID,
      created_by: userId,
      content,
      created_at: new Date().toISOString(),
      creator: { full_name: name },
    };
    setNotes((current = []) => [pending, ...current]);
    setNoteContent('');
    setComposerVisible(false);
    try {
      const note = await createApartmentNote(APARTMENT_ID, content);
      setNotes((current = []) => current.map((item) => (item.id === pendingId ? note : item)));
    } catch (error) {
      setNotes((current = []) => current.filter((item) => item.id !== pendingId));
      setNoteContent(content);
      setComposerVisible(true);
      setNotesError(errorMessage(error));
    } finally {
      setSavingNote(false);
    }
  };

  // Un solo diálogo a la vez (RNF-02, hallazgo 7): con dos Modal abiertos, el de debajo queda en
  // la web con aria-modal y sin papel de diálogo. Pedir el borrado cierra la nota y abre la
  // confirmación; cancelar vuelve a la misma nota, así que el usuario no nota la diferencia
  const askToRemoveNote = (note: ApartmentNote) => {
    setSelectedNote(null);
    setNoteToDelete(note);
  };
  const cancelRemoveNote = () => {
    setSelectedNote(noteToDelete);
    setNoteToDelete(null);
  };

  const removeNote = async () => {
    if (!noteToDelete || deletingNote) return;
    // Una nota que aún se está guardando no se puede borrar todavía
    if (noteToDelete.id.startsWith(PENDING_NOTE)) {
      setNoteToDelete(null);
      setNotice('La nota aún se está guardando. Inténtalo en un momento');
      return;
    }
    // Desaparece al momento; si el servidor falla, vuelve a su sitio
    const target = noteToDelete;
    const before = notesQuery.data;
    setDeletingNote(true);
    setNotes((current = []) => current.filter((item) => item.id !== target.id));
    setSelectedNote(null);
    setNoteToDelete(null);
    try {
      await deleteApartmentNote(target.id);
    } catch (error) {
      if (before) setNotes(() => before);
      setNotice(errorMessage(error));
    } finally {
      setDeletingNote(false);
    }
  };

  const firstName = name.trim().split(/\s+/)[0]?.toLocaleUpperCase('es-ES') ?? '';
  const visibleNotes = notes.slice(0, showAllNotes ? notes.length : 3);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.homeTitle} accessibilityRole="header">
            HOLA {firstName}
          </Text>
          <Text style={styles.homeSubtitle}>Bienvenido a tu JOM</Text>
        </View>

        <View style={styles.section}>
          <SectionHeading
            title="NOTIFICACIONES"
            onMore={() => router.push('/notifications')}
            moreLabel="ver todas >"
          />
          <View style={styles.notificationPanel}>
            {notificationsLoading ? <LoadingIndicator color={C.accent} size="small" /> : null}
            {notificationsError ? (
              <View style={styles.inlineError}>
                <Text style={styles.errorText}>{notificationsError}</Text>
                <Pressable onPress={() => void loadNotifications()}>
                  <Text style={styles.retryText}>Reintentar</Text>
                </Pressable>
              </View>
            ) : null}
            {!notificationsLoading && !notificationsError && notifications.length === 0 ? (
              <Text style={styles.emptyText}>
                Estás al día, no tienes notificaciones pendientes.
              </Text>
            ) : null}
            {notifications.length > 0 ? (
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={styles.notificationList}>
                {notifications.map((item, index) => (
                  <SwipeableNotification
                    key={item.id}
                    index={index}
                    item={item}
                    acting={actingId === item.id}
                    onDismiss={dismissNotification}
                    onOpen={openNotification}
                    onRespond={respondToSwap}
                  />
                ))}
              </ScrollView>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <SectionHeading
            title="NOTAS"
            onMore={notes.length > 3 ? () => setShowAllNotes((current) => !current) : undefined}
            moreLabel={showAllNotes ? 'ver menos >' : 'ver más >'}
          />
          {notesError ? (
            <View style={styles.inlineError}>
              <Text style={styles.errorText}>{notesError}</Text>
              <Pressable onPress={() => void reloadNotes()}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}
          {notesLoading ? <LoadingIndicator color={C.accent} size="small" /> : null}
          {!notesLoading && !notesError && notes.length === 0 ? (
            <Text style={styles.emptyText}>Deja una nota para compartirla con tus compañeros.</Text>
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.notesRow}>
            {visibleNotes.map((note, index) => {
              const colors = NOTE_COLORS[index % NOTE_COLORS.length];
              return (
                <Pressable
                  key={note.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Nota de ${note.creator.full_name}: ${note.content}`}
                  onPress={() => setSelectedNote(note)}
                  style={[
                    styles.noteCard,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}>
                  <Text numberOfLines={5} style={styles.noteContent}>
                    {note.content}
                  </Text>
                  <View style={styles.noteFooter}>
                    <View style={[styles.authorAvatar, { backgroundColor: colors.icon }]}>
                      <Text style={styles.authorInitial}>
                        {note.creator.full_name.trim().charAt(0).toLocaleUpperCase('es-ES')}
                      </Text>
                    </View>
                    <Text numberOfLines={1} style={styles.noteAuthor}>
                      {note.creator.full_name}
                    </Text>
                  </View>
                  <MaterialCommunityIcons
                    name="heart-outline"
                    size={34}
                    color={colors.icon}
                    style={styles.noteIcon}
                  />
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Añadir nota"
            onPress={() => setComposerVisible(true)}
            style={({ pressed }) => [styles.addNoteButton, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="plus" size={22} color={C.text} />
          </Pressable>
        </View>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 48 + 28) */}
        <BottomNavSpacer overlap={76} />
      </ScrollView>

      <Modal
        visible={composerVisible}
        transparent
        animationType="slide"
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
                hitSlop={10}>
                <MaterialCommunityIcons name="close" size={22} color={C.text} />
              </Pressable>
            </View>
            <Text style={styles.modalHint}>La verá todo el mundo en tu piso.</Text>
            <TextInput
              autoFocus
              multiline
              maxLength={280}
              placeholder="Escribe algo para tus compañeros..."
              placeholderTextColor={C.secondary}
              value={noteContent}
              onChangeText={setNoteContent}
              style={styles.noteInput}
              textAlignVertical="top"
            />
            <Text style={styles.characterCount}>{noteContent.length}/280</Text>
            {notesError ? <Text style={styles.errorText}>{notesError}</Text> : null}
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

      <Modal
        visible={selectedNote !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedNote(null)}
        // El nombre del diálogo para el lector de pantalla, el mismo que su título (RNF-02)
        aria-label={`Nota de ${selectedNote?.creator.full_name ?? ''}`}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nota de {selectedNote?.creator.full_name}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={() => setSelectedNote(null)}
                hitSlop={10}>
                <MaterialCommunityIcons name="close" size={22} color={C.text} />
              </Pressable>
            </View>
            <Text style={styles.selectedNoteContent}>{selectedNote?.content}</Text>
            {selectedNote?.created_by === userId ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => askToRemoveNote(selectedNote)}
                style={[styles.saveButton, styles.deleteButton]}>
                <Text style={styles.saveButtonText}>Borrar nota para todos</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={selectedNotification !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedNotification(null)}
        // El nombre del diálogo para el lector de pantalla: el título del aviso (RNF-02)
        aria-label={selectedNotification?.title ?? 'Aviso'}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.notificationDetailHeading}>
                {selectedNotification ? (
                  <MaterialCommunityIcons
                    name={notificationIcons[selectedNotification.type]}
                    size={21}
                    color={C.accent}
                  />
                ) : null}
                <Text style={styles.modalTitle}>{selectedNotification?.title}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar"
                onPress={() => setSelectedNotification(null)}
                hitSlop={10}>
                <MaterialCommunityIcons name="close" size={22} color={C.text} />
              </Pressable>
            </View>
            <Text style={styles.selectedNoteContent}>{selectedNotification?.body}</Text>
            {selectedNotification ? (
              <Text style={styles.notificationDate}>
                {new Date(selectedNotification.created_at).toLocaleDateString('es-ES', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </Text>
            ) : null}
            {selectedNotification?.type === 'swap_requested' ? (
              <View style={styles.swapActions}>
                <Pressable
                  disabled={!selectedNotification.reference_id || actingId !== null}
                  onPress={() => void respondToSwap(selectedNotification, 'accept')}
                  style={[styles.swapButton, styles.acceptButton]}>
                  <Text style={styles.acceptText}>Aceptar cambio</Text>
                </Pressable>
                <Pressable
                  disabled={!selectedNotification.reference_id || actingId !== null}
                  onPress={() => void respondToSwap(selectedNotification, 'reject')}
                  style={[styles.swapButton, styles.rejectButton]}>
                  <Text style={styles.rejectText}>Rechazar cambio</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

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
            <Text style={styles.modalHint}>Se eliminará para todos los miembros del piso.</Text>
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
                onPress={() => void removeNote()}
                style={[styles.saveButton, styles.deleteButton]}>
                {deletingNote ? (
                  <LoadingIndicator color={C.text} size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Borrar</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {notice ? (
        <Pressable style={styles.noticeBar} onPress={() => setNotice('')}>
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function SwipeableNotification({
  item,
  index,
  acting,
  onDismiss,
  onOpen,
  onRespond,
}: {
  item: AppNotification;
  index: number;
  acting: boolean;
  onDismiss: (id: string) => Promise<boolean>;
  onOpen: (item: AppNotification) => void;
  onRespond: (item: AppNotification, action: 'accept' | 'reject') => void;
}) {
  const [translateX] = useState(() => new Animated.Value(0));
  const { width } = useWindowDimensions();
  const reset = useCallback(() => {
    Animated.spring(translateX, { toValue: 0, useNativeDriver: true }).start();
  }, [translateX]);
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, { dx, dy }) =>
          Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy),
        onPanResponderMove: (_event, { dx }) => translateX.setValue(dx),
        onPanResponderRelease: (_event, { dx }) => {
          if (Math.abs(dx) < 80) {
            reset();
            return;
          }
          Animated.timing(translateX, {
            toValue: Math.sign(dx) * width,
            duration: 180,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (!finished) return;
            void onDismiss(item.id).then((dismissed) => {
              if (!dismissed) reset();
            });
          });
        },
        onPanResponderTerminate: reset,
      }),
    [item.id, onDismiss, reset, translateX, width],
  );
  const opacity = translateX.interpolate({
    inputRange: [-width, 0, width],
    outputRange: [0, 1, 0],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      {...panResponder.panHandlers}
      accessibilityHint="Desliza a izquierda o derecha para descartar"
      style={[
        styles.notification,
        index > 0 && styles.notificationDivider,
        item.type === 'swap_requested' && styles.expandedNotification,
        { opacity, transform: [{ translateX }] },
      ]}>
      <View style={styles.notificationHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Abrir ${item.title}`}
          onPress={() => onOpen(item)}
          style={styles.notificationTitleButton}>
          <MaterialCommunityIcons name={notificationIcons[item.type]} size={18} color={C.text} />
          <Text numberOfLines={1} style={styles.notificationTitle}>
            {item.title}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Descartar notificación"
          onPress={() => void onDismiss(item.id)}
          hitSlop={8}
          style={styles.dismissButton}>
          <MaterialCommunityIcons name="close" size={14} color={C.text} />
        </Pressable>
      </View>
      <>
        <Pressable accessibilityRole="button" onPress={() => onOpen(item)}>
          <Text numberOfLines={1} style={styles.notificationBody}>
            {item.body}
          </Text>
        </Pressable>
        {item.type === 'swap_requested' ? (
          <View style={styles.swapActions}>
            <Pressable
              accessibilityRole="button"
              disabled={!item.reference_id || acting}
              onPress={() => onRespond(item, 'accept')}
              style={[styles.swapButton, styles.acceptButton]}>
              {acting ? (
                <LoadingIndicator color={C.onPrimary} size="small" />
              ) : (
                <Text style={styles.acceptText}>Aceptar cambio</Text>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!item.reference_id || acting}
              onPress={() => onRespond(item, 'reject')}
              style={[styles.swapButton, styles.rejectButton]}>
              <Text style={styles.rejectText}>Rechazar cambio</Text>
            </Pressable>
          </View>
        ) : null}
      </>
    </Animated.View>
  );
}

function SectionHeading({
  title,
  onMore,
  moreLabel = 'ver más >',
}: {
  title: string;
  onMore?: () => void;
  moreLabel?: string;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onMore ? (
        <Pressable accessibilityRole="link" onPress={onMore} hitSlop={8}>
          <Text style={styles.moreText}>{moreLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 17,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 48,
  },
  header: { gap: 0 },
  homeTitle: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 47,
    fontWeight: '500',
    color: C.text,
  },
  homeSubtitle: { fontFamily: FONT, fontSize: 16, lineHeight: 20, color: C.text },
  section: { gap: 16 },
  sectionHeading: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  sectionTitle: { fontFamily: FONT, fontSize: 21, lineHeight: 27, color: C.text },
  moreText: { fontFamily: FONT, fontSize: 11, color: C.text },
  notificationPanel: {
    overflow: 'hidden',
    minHeight: 62,
    maxHeight: 370,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 22,
    backgroundColor: C.background,
  },
  notificationList: { flexGrow: 0, maxHeight: 368 },
  notification: { gap: 8, paddingHorizontal: 13, paddingVertical: 11 },
  notificationDivider: { borderTopWidth: 1, borderTopColor: C.border },
  expandedNotification: { gap: 12, paddingVertical: 13 },
  notificationHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  notificationTitleButton: {
    flex: 1,
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notificationTitle: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
  },
  dismissButton: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    backgroundColor: C.segment,
  },
  notificationBody: {
    fontFamily: FONT,
    fontSize: 11,
    lineHeight: 15,
    color: C.secondary,
  },
  notificationDetailHeading: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notificationDate: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  swapActions: { flexDirection: 'row', gap: 12 },
  swapButton: {
    flex: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    paddingHorizontal: 8,
  },
  acceptButton: { backgroundColor: PersonColors.pink },
  rejectButton: { backgroundColor: C.accent },
  acceptText: { fontFamily: FONT, fontSize: 11, color: C.background },
  rejectText: { fontFamily: FONT, fontSize: 11, color: C.background },
  emptyText: {
    paddingHorizontal: 14,
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 17,
    color: C.secondary,
  },
  inlineError: { paddingHorizontal: 14, gap: 6 },
  errorText: { fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.error },
  retryText: { fontFamily: FONT, fontSize: 12, color: C.accent },
  notesRow: { gap: 0, paddingVertical: 2, paddingRight: 20 },
  noteCard: {
    width: 150,
    height: 144,
    marginRight: -2,
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 22,
    padding: 10,
  },
  noteContent: {
    zIndex: 1,
    fontFamily: FONT,
    fontSize: 11,
    lineHeight: 14,
    color: C.text,
  },
  noteIcon: { position: 'absolute', right: 12, bottom: 42, opacity: 0.9 },
  noteFooter: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorAvatar: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
  },
  authorInitial: { fontFamily: FONT, fontSize: 13, color: C.background },
  noteAuthor: { flex: 1, fontFamily: FONT, fontSize: 11, color: C.text },
  addNoteButton: {
    width: 36,
    height: 36,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: C.segment,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
    backgroundColor: Overlay.backdrop,
  },
  modalCard: {
    gap: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 24,
    backgroundColor: C.surface,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { flex: 1, fontFamily: FONT, fontSize: 20, color: C.text },
  modalHint: { fontFamily: FONT, fontSize: 13, color: C.secondary },
  noteInput: {
    minHeight: 120,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    fontFamily: FONT,
    fontSize: 15,
    color: C.text,
  },
  characterCount: { alignSelf: 'flex-end', fontFamily: FONT, fontSize: 11, color: C.secondary },
  saveButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.accent,
  },
  saveButtonText: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.background },
  disabledButton: { opacity: 0.5 },
  deleteButton: { backgroundColor: C.dangerMuted },
  confirmActions: { flexDirection: 'row', gap: 10 },
  cancelButton: {
    flex: 1,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.segment,
  },
  cancelText: { fontFamily: FONT, fontSize: 13, color: C.text },
  selectedNoteContent: { fontFamily: FONT, fontSize: 16, lineHeight: 23, color: C.text },
  noticeBar: {
    position: 'absolute',
    // Por encima de la barra de navegación, que flota sobre la pantalla
    bottom: BOTTOM_NAV_SPACE,
    left: 20,
    right: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.segment,
  },
  noticeText: { fontFamily: FONT, fontSize: 13, textAlign: 'center', color: C.text },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
