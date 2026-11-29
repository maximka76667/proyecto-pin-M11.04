import { router, useLocalSearchParams, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, getCurrentUser, hasAuthToken, type CurrentUser } from '@/lib/api';
import {
  destination,
  fetchNotifications,
  type AppNotification,
} from '@/lib/notifications';

// Colores oficiales extraídos directamente del diseño de Bellas Artes (3. Home.png)
const DesignColors = {
  background: '#FFFFFF',
  surfaceCard: '#FFFFFF',
  tablonBackground: '#EDEDED',
  textPrimary: '#000000',
  textSecondary: '#777777',
  border: '#E2E2E2',
  borderPill: '#CCCCCC',
  avatarBg: '#D9D9D9',
  ringTrack: '#EEEEEE',
  ringActive: '#000000',
  cornerFold: '#B5B5B5',
} as const;

type TaskApiItem = {
  id: string;
  status: string;
  assignments?: {
    id: string;
    user_id: string;
    status: string;
  }[];
};

type TablonNote = {
  id: string;
  initial: string;
  text: string;
  time: string;
};

export default function Welcome() {
  const { inviteCode, verified, householdSetupFailed } = useLocalSearchParams<{
    inviteCode?: string;
    verified?: string;
    householdSetupFailed?: string;
  }>();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [checked, setChecked] = useState(false);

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
          if (currentUser.user_apartments.length === 0) {
            router.replace({
              pathname: '/household',
              params: { verified, householdSetupFailed, inviteCode },
            });
            return;
          }
          setUser(currentUser);
        })
        .catch(() => {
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
          <ActivityIndicator size="large" color={DesignColors.textPrimary} />
        </View>
      </SafeAreaView>
    );
  }

  if (checked && user?.user_apartments.length) {
    return (
      <HomeView
        user={user}
        apartmentId={user.user_apartments[0].apartment_id}
        verified={verified === '1'}
      />
    );
  }

  return null;
}

function HomeView({
  user,
  apartmentId,
  verified,
}: {
  user: CurrentUser;
  apartmentId: string;
  verified: boolean;
}) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState(true);
  const [errorNotifications, setErrorNotifications] = useState(false);

  // Estadísticas reales calculadas de las tareas de la base de datos
  const [taskStats, setTaskStats] = useState<{
    total: number;
    completed: number;
    percentage: number;
  }>({ total: 0, completed: 0, percentage: 0 });

  // Notas del Tablón (avisos rápidos del piso persistidos localmente)
  const [notes, setNotes] = useState<TablonNote[]>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('room8_tablon_notes');
        if (saved) return JSON.parse(saved);
      } catch {}
    }
    return [];
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newNoteText, setNewNoteText] = useState('');

  const loadDashboardData = useCallback(() => {
    setLoadingNotifications(true);
    setErrorNotifications(false);

    // Consulta en paralelo de notificaciones (alertas del hogar) y tareas
    Promise.allSettled([
      fetchNotifications(apartmentId),
      api('GET', `/tasks?apartment_id=${encodeURIComponent(apartmentId)}`),
    ]).then(([notifsResult, tasksResult]) => {
      // 1. Avisos reales de la base de datos
      if (notifsResult.status === 'fulfilled') {
        setNotifications(notifsResult.value ?? []);
        setErrorNotifications(false);
      } else {
        // Manejo controlado de fallos de red/servidor (PA1)
        setErrorNotifications(true);
      }
      setLoadingNotifications(false);

      // 2. Progreso real calculado únicamente desde las tareas asignadas a este usuario
      if (tasksResult.status === 'fulfilled') {
        const taskList = (tasksResult.value ?? []) as TaskApiItem[];
        const myAssignments: { id: string; status: string }[] = [];

        for (const task of taskList) {
          if (Array.isArray(task.assignments)) {
            for (const a of task.assignments) {
              if (a.user_id && a.user_id.toLowerCase() === user.id.toLowerCase()) {
                myAssignments.push(a);
              }
            }
          }
        }

        const total = myAssignments.length;
        const completed = myAssignments.filter(
          (a) => a.status === 'completed' || a.status === 'waiting_verification',
        ).length;

        // Si el usuario no tiene tareas asignadas: 100% (todo al día)
        const percentage = total === 0 ? 100 : Math.round((completed / total) * 100);
        setTaskStats({ total, completed, percentage });
      }
    });
  }, [apartmentId, user.id]);

  useFocusEffect(
    useCallback(() => {
      loadDashboardData();
    }, [loadDashboardData]),
  );

  const handleAddNote = () => {
    if (!newNoteText.trim()) return;
    const initial = (user.full_name || 'U').charAt(0).toUpperCase();
    const newEntry: TablonNote = {
      id: Date.now().toString(),
      initial,
      text: newNoteText.trim(),
      time: 'Hace un momento',
    };
    setNotes((prev) => {
      const updated = [newEntry, ...prev];
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('room8_tablon_notes', JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
    setNewNoteText('');
    setIsModalOpen(false);
  };

  const firstName = (user.full_name || 'USUARIO').split(' ')[0].toUpperCase();

  const estadoTitle =
    taskStats.percentage >= 50 ? '¡Todo en orden!' : 'Tareas pendientes';
  const estadoSubtitle =
    taskStats.total === 0
      ? 'No tienes tareas pendientes asignadas.'
      : taskStats.completed === taskStats.total
        ? 'Has completado todas tus tareas asignadas.'
        : taskStats.percentage >= 50
          ? `Has realizado ${taskStats.completed} de ${taskStats.total} de tus tareas.`
          : `Tienes ${taskStats.total - taskStats.completed} tareas pendientes por realizar.`;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {verified ? <VerificationNotice /> : null}

        {/* Cabecera / Saludo en tipografía sin serifa (Aspekta / Grotesque) */}
        <View style={styles.header}>
          <Text style={styles.greetingTitle}>HOLA, {firstName}</Text>
          <Text style={styles.greetingSubtitle}>Bienvenido a tu hogar</Text>
        </View>

        {/* Tarjeta de Estado con Círculo de Progreso Dinámico (Móvil y Web) */}
        <Pressable
          style={styles.cardEstado}
          onPress={() => router.push('/chores' as Href)}
        >
          <View style={styles.estadoInfo}>
            <Text style={styles.sectionHeading}>ESTADO</Text>
            <Text style={styles.estadoTitle}>{estadoTitle}</Text>
            <Text style={styles.estadoSubtitle}>{estadoSubtitle}</Text>
          </View>
          <ProgressCircle percentage={taskStats.percentage} />
        </Pressable>

        {/* Sección 1: NOTIFICACIONES (Alertas de gastos, deudas y tareas - PA3) */}
        <View style={styles.section}>
          <Text style={styles.sectionHeading}>NOTIFICACIONES</Text>

          {loadingNotifications ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={DesignColors.textPrimary} />
            </View>
          ) : errorNotifications ? (
            // Manejo controlado de fallo de red (PA1)
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>
                No se pudieron cargar las alertas en este momento.
              </Text>
              <Pressable style={styles.retryButton} onPress={loadDashboardData}>
                <Text style={styles.retryButtonText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : notifications.length === 0 ? (
            // Estado vacío limpio cuando no hay avisos (PA2 - Escenario A)
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No tienes avisos pendientes por ahora</Text>
            </View>
          ) : (
            // Contenedor con altura acotada y scroll interno (PA2 - Escenario B)
            // Evita que múltiples avisos empujen o desborden el resto de la vista
            <ScrollView
              style={styles.notificationsScrollContainer}
              contentContainerStyle={styles.notificationsScrollContent}
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
            >
              {notifications.map((item) => {
                const itemTitle = item.title || item.body || 'Nuevo aviso';
                const initialLetter = itemTitle.charAt(0).toUpperCase();
                const targetRoute = destination(item) ?? ('/notifications' as Href);

                return (
                  <Pressable
                    key={item.id}
                    style={styles.notificationCard}
                    onPress={() => router.push(targetRoute)}
                  >
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarLetter}>{initialLetter}</Text>
                    </View>
                    <View style={styles.notificationContent}>
                      <Text style={styles.notificationTitle} numberOfLines={2}>
                        {itemTitle}
                      </Text>
                      {item.body && item.body !== item.title ? (
                        <Text style={styles.notificationBody} numberOfLines={1}>
                          {item.body}
                        </Text>
                      ) : null}
                      <Text style={styles.timeText}>{formatTimeAgo(item.created_at)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <Pressable
            style={styles.pillButton}
            onPress={() => router.push('/notifications' as Href)}
          >
            <Text style={styles.pillButtonText}>Ver todas</Text>
          </Pressable>
        </View>

        {/* Sección 2: TABLÓN DE AVISOS (Diseño con fondo gris y esquina doblada de Bellas Artes) */}
        <View style={styles.tablonCard}>
          <Text style={styles.sectionHeading}>TABLÓN DE AVISOS</Text>

          {notes.length === 0 ? (
            <View style={styles.emptyTablonBox}>
              <Text style={styles.emptyTablonText}>
                Tablón al día. Pulsa &quot;Añadir aviso&quot; para dejar una nota al piso.
              </Text>
            </View>
          ) : (
            notes.map((note) => (
              <View key={note.id} style={styles.avisoItem}>
                <View style={styles.avatarCircleTablon}>
                  <Text style={styles.avatarLetterTablon}>{note.initial}</Text>
                </View>
                <View style={styles.avisoContent}>
                  <Text style={styles.avisoText}>{note.text}</Text>
                  <Text style={styles.timeText}>{note.time}</Text>
                </View>
              </View>
            ))
          )}

          {/* Esquina doblada de la nota de papel */}
          <View style={styles.cornerFoldContainer}>
            <View style={styles.cornerFoldTriangle} />
          </View>
        </View>

        <Pressable style={styles.pillButton} onPress={() => setIsModalOpen(true)}>
          <Text style={styles.pillButtonText}>Añadir aviso</Text>
        </Pressable>
      </ScrollView>

      {/* Modal interactivo para añadir notas al tablón */}
      <Modal visible={isModalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Nuevo aviso para el hogar</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Escribe tu aviso aquí (ej. compras, avisos de visitas)..."
              placeholderTextColor="#888888"
              value={newNoteText}
              onChangeText={setNewNoteText}
              multiline
              autoFocus
            />
            <View style={styles.modalButtonsRow}>
              <Pressable
                style={[styles.modalButton, styles.modalCancelButton]}
                onPress={() => setIsModalOpen(false)}
              >
                <Text style={styles.modalButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, styles.modalSubmitButton]}
                onPress={handleAddNote}
              >
                <Text style={[styles.modalButtonText, styles.modalSubmitText]}>Publicar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Círculo de progreso dinámico compatible al 100% con móvil nativo (iOS / Android) y Web
function ProgressCircle({ percentage }: { percentage: number }) {
  const pct = Math.max(0, Math.min(100, percentage));

  if (Platform.OS === 'web') {
    const deg = Math.round((pct / 100) * 360);
    return (
      <View style={styles.progressContainer}>
        <View
          style={[
            styles.progressRingWeb,
            {
              backgroundImage: `conic-gradient(${DesignColors.ringActive} 0deg ${deg}deg, ${DesignColors.ringTrack} ${deg}deg 360deg)` as any,
            },
          ]}
        >
          <View style={styles.progressHole}>
            <Text style={styles.progressText}>{pct}%</Text>
          </View>
        </View>
      </View>
    );
  }

  // En móvil nativo (iOS / Android): rotación matemática precisa de semicírculos con recorte
  const firstAngle = Math.min(180, (pct / 100) * 360);
  const secondAngle = pct <= 50 ? 0 : Math.min(180, ((pct - 50) / 100) * 360);

  const firstRotate = -135 + firstAngle;
  const secondRotate = 45 + secondAngle;

  return (
    <View style={styles.progressContainer}>
      {/* Pista completa de fondo en gris suave */}
      <View style={styles.nativeTrackRing} />

      {/* Primer semicírculo (0% - 50%: de 12 a 6 en el sentido de las agujas del reloj) */}
      {pct > 0 ? (
        <View style={styles.halfWrapRight}>
          <View
            style={[
              styles.nativeHalfCircle,
              styles.nativeCircleRightPos,
              { transform: [{ rotate: `${firstRotate}deg` }] },
            ]}
          />
        </View>
      ) : null}

      {/* Segundo semicírculo (50% - 100%: de 6 a 12) */}
      {pct > 50 ? (
        <View style={styles.halfWrapLeft}>
          <View
            style={[
              styles.nativeHalfCircle,
              styles.nativeCircleLeftPos,
              { transform: [{ rotate: `${secondRotate}deg` }] },
            ]}
          />
        </View>
      ) : null}

      {/* Agujero interior con el texto del porcentaje */}
      <View style={styles.progressHoleNative}>
        <Text style={styles.progressText}>{pct}%</Text>
      </View>
    </View>
  );
}

function VerificationNotice() {
  return (
    <View style={styles.verificationNotice}>
      <Text style={styles.verificationNoticeText}>
        Email verificado correctamente. Bienvenido a Room8.
      </Text>
    </View>
  );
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

// Tipografía estándar del sistema sin serifa (SF Pro en iOS, Roboto en Android, system-ui en Web)
const fontSans = Platform.select({
  web: 'system-ui',
  default: undefined,
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: DesignColors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  greetingTitle: {
    fontFamily: fontSans,
    fontSize: 32,
    fontWeight: '900',
    color: DesignColors.textPrimary,
    letterSpacing: -0.5,
  },
  greetingSubtitle: {
    fontFamily: fontSans,
    fontSize: 15,
    color: DesignColors.textPrimary,
    marginTop: 4,
    fontWeight: '400',
  },
  cardEstado: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: DesignColors.border,
    padding: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
    backgroundColor: DesignColors.surfaceCard,
  },
  estadoInfo: {
    flex: 1,
    paddingRight: 10,
  },
  sectionHeading: {
    fontFamily: fontSans,
    fontSize: 20,
    fontWeight: '900',
    color: DesignColors.textPrimary,
    letterSpacing: -0.3,
    marginBottom: 10,
  },
  estadoTitle: {
    fontFamily: fontSans,
    fontSize: 15,
    fontWeight: '700',
    color: DesignColors.textPrimary,
    marginTop: 2,
  },
  estadoSubtitle: {
    fontFamily: fontSans,
    fontSize: 13,
    color: DesignColors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  progressContainer: {
    width: 86,
    height: 86,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  progressRingWeb: {
    width: 86,
    height: 86,
    borderRadius: 43,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DesignColors.ringTrack,
  },
  progressHole: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: DesignColors.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeTrackRing: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 8,
    borderColor: DesignColors.ringTrack,
    position: 'absolute',
    top: 0,
    left: 0,
  },
  halfWrapRight: {
    position: 'absolute',
    top: 0,
    left: 43,
    width: 43,
    height: 86,
    overflow: 'hidden',
  },
  halfWrapLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 43,
    height: 86,
    overflow: 'hidden',
  },
  nativeHalfCircle: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 8,
    borderColor: DesignColors.ringActive,
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
    position: 'absolute',
    top: 0,
  },
  nativeCircleRightPos: {
    left: -43,
  },
  nativeCircleLeftPos: {
    left: 0,
  },
  progressHoleNative: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: DesignColors.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    zIndex: 10,
  },
  progressText: {
    fontFamily: fontSans,
    fontSize: 18,
    fontWeight: '800',
    color: DesignColors.textPrimary,
  },
  section: {
    marginBottom: 20,
  },
  notificationsScrollContainer: {
    maxHeight: 270,
    marginBottom: 6,
  },
  notificationsScrollContent: {
    paddingBottom: 4,
  },
  notificationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: DesignColors.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 10,
    backgroundColor: DesignColors.surfaceCard,
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: DesignColors.avatarBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarLetter: {
    fontFamily: fontSans,
    fontSize: 15,
    fontWeight: '800',
    color: DesignColors.textPrimary,
  },
  notificationContent: {
    flex: 1,
  },
  notificationTitle: {
    fontFamily: fontSans,
    fontSize: 14,
    fontWeight: '600',
    color: DesignColors.textPrimary,
    lineHeight: 18,
  },
  notificationBody: {
    fontFamily: fontSans,
    fontSize: 13,
    color: DesignColors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  timeText: {
    fontFamily: fontSans,
    fontSize: 12,
    color: DesignColors.textSecondary,
    marginTop: 3,
  },
  pillButton: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: DesignColors.borderPill,
    paddingVertical: 8,
    paddingHorizontal: 18,
    backgroundColor: DesignColors.surfaceCard,
    marginTop: 4,
    marginBottom: 16,
  },
  pillButtonText: {
    fontFamily: fontSans,
    fontSize: 13,
    fontWeight: '600',
    color: DesignColors.textPrimary,
  },
  tablonCard: {
    backgroundColor: DesignColors.tablonBackground,
    borderRadius: 24,
    padding: 20,
    paddingBottom: 24,
    position: 'relative',
    overflow: 'hidden',
    marginBottom: 8,
  },
  emptyTablonBox: {
    paddingVertical: 10,
  },
  emptyTablonText: {
    fontFamily: fontSans,
    fontSize: 13,
    color: DesignColors.textSecondary,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  avisoItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 14,
    paddingVertical: 4,
  },
  avatarCircleTablon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: DesignColors.avatarBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    marginTop: 2,
  },
  avatarLetterTablon: {
    fontFamily: fontSans,
    fontSize: 15,
    fontWeight: '800',
    color: DesignColors.textPrimary,
  },
  avisoContent: {
    flex: 1,
  },
  avisoText: {
    fontFamily: fontSans,
    fontSize: 14,
    fontWeight: '600',
    color: DesignColors.textPrimary,
    lineHeight: 19,
  },
  cornerFoldContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 28,
    height: 28,
    overflow: 'hidden',
    borderBottomRightRadius: 24,
  },
  cornerFoldTriangle: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    borderStyle: 'solid',
    borderTopWidth: 28,
    borderLeftWidth: 28,
    borderTopColor: DesignColors.cornerFold,
    borderLeftColor: 'transparent',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  errorBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FDECEC',
    marginTop: 10,
  },
  errorText: {
    color: '#C53030',
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: DesignColors.surfaceCard,
    borderWidth: 1,
    borderColor: DesignColors.border,
  },
  retryButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: DesignColors.textPrimary,
  },
  emptyBox: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: DesignColors.border,
    alignItems: 'center',
    marginBottom: 10,
    backgroundColor: DesignColors.surfaceCard,
  },
  emptyText: {
    fontFamily: fontSans,
    fontSize: 14,
    color: DesignColors.textSecondary,
    fontStyle: 'italic',
  },
  verificationNotice: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#E3EBE4',
  },
  verificationNoticeText: {
    color: '#2F6B55',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: DesignColors.surfaceCard,
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontFamily: fontSans,
    fontSize: 18,
    fontWeight: '800',
    color: DesignColors.textPrimary,
    marginBottom: 14,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: DesignColors.border,
    borderRadius: 12,
    padding: 12,
    minHeight: 90,
    textAlignVertical: 'top',
    fontSize: 14,
    color: DesignColors.textPrimary,
    marginBottom: 16,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalButton: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  modalCancelButton: {
    borderWidth: 1,
    borderColor: DesignColors.borderPill,
  },
  modalSubmitButton: {
    backgroundColor: DesignColors.textPrimary,
  },
  modalButtonText: {
    fontFamily: fontSans,
    fontSize: 13,
    fontWeight: '600',
    color: DesignColors.textPrimary,
  },
  modalSubmitText: {
    color: '#FFFFFF',
  },
});
