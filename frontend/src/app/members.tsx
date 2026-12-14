import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Toast, useToast } from '@/components/toast';
import { BackButton } from '@/components/back-button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import type { HouseholdInfo } from '@/components/household-actions';
import { HoverPressable } from '@/components/hover-pressable';
import { RenameHouseSheet } from '@/components/rename-house-sheet';
import { Pressable, Text } from '@/components/localized-ui';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { ProfileColors, Theme } from '@/constants/theme';
import { api, errorMessage, hasAuthToken, type Member } from '@/lib/api';
import { translateText, useAppLanguage } from '@/lib/i18n';
import { initialOf, memberColor, memberRole, sortMembers } from '@/lib/members';
import { markAllStale } from '@/lib/query-cache';

const FONT = 'Aspekta';

// Mazo de tarjetas: cada una monta OVERLAP px sobre la anterior, así que de las cerradas solo
// se ve la cabecera
const HEADER_HEIGHT = 64;
const OVERLAP = 22;
const CARD_RADIUS = 26;
const CARD_BORDER = 1;
// Distancia entre la cabecera de una tarjeta y la de la siguiente. Las de arriba siempre están
// cerradas (la abierta siempre es la última), así que todas quedan a esta distancia
const STEP = HEADER_HEIGHT + 2 * CARD_BORDER;
const PHOTO_SIZE = 200;
// Lo que tarda la tarjeta tocada en bajar al fondo del mazo, como las notificaciones de Inicio
const SLIDE_MS = 280;
const useNativeDriver = Platform.OS !== 'web';

// UT1701 · JOMIS: con quién compartes casa. Al tocar una tarjeta baja hasta el fondo del mazo,
// mientras las de debajo suben un hueco, y allí se abre con la foto y, si administras la casa, los
// botones para darle el rol o eliminarla. Volver a tocar la abierta la cierra sin moverla
export default function MembersScreen() {
  const language = useAppLanguage();
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Tarjetas que se han ido tocando, en orden: cada una pasa al fondo del mazo
  const [moved, setMoved] = useState<string[]>([]);
  // Al entrar por primera vez, se coloca abajo y desplegada la tarjeta del usuario actual
  const initialized = useRef(false);
  // Lo que se desplaza cada tarjeta mientras la tocada baja (en px, al final de la animación)
  const [slide, setSlide] = useState<{ id: string; shifts: Record<string, number> } | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  // Quien tiene activado «reducir movimiento» ve el cambio de golpe (RNF-02)
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      // En la web, sin matchMedia (navegadores antiguos), react-native-web no devuelve suscripción
      subscription?.remove();
    };
  }, []);
  const [toAdmin, setToAdmin] = useState<Member | null>(null);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  const [sending, setSending] = useState(false);
  // M6: el administrador cambia el nombre de la casa
  const [renaming, setRenaming] = useState(false);
  const toast = useToast();

  const load = useCallback(() => {
    if (!hasAuthToken()) {
      router.replace('/auth' as Href);
      return;
    }
    let active = true;
    setError('');
    void (async () => {
      try {
        const households = (await api('GET', '/apartments')) as HouseholdInfo[];
        const home = households.find(({ id }) => id === APARTMENT_ID) ?? households[0] ?? null;
        if (!home) {
          if (active) router.replace('/household' as Href);
          return;
        }
        const list = (await api(
          'GET',
          `/apartments/${encodeURIComponent(home.id)}/members`,
        )) as Member[];
        if (!active) return;
        setHousehold(home);
        setMembers(list);
        if (!initialized.current) {
          initialized.current = true;
          const me = list.find((member) => member.isCurrentUser);
          if (me) {
            setMoved([me.id]);
            setSelectedId(me.id);
          }
        }
      } catch (e) {
        if (active) setError(errorMessage(e));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(load);

  const select = (id: string | null) => setSelectedId(id);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/profile' as Href));

  // PA-1017.05: el administrador da su rol a otro miembro y pasa a ser un miembro más
  const giveRole = () => {
    if (!household || !toAdmin) return;
    const member = toAdmin;
    setSending(true);
    void api('POST', `/apartments/${encodeURIComponent(household.id)}/admin`, {
      user_id: member.id,
    })
      .then(() => {
        toast.show(`${member.full_name} ahora administra la casa`);
        load();
      })
      .catch((e: unknown) => toast.show(errorMessage(e), 'error'))
      .finally(() => {
        setSending(false);
        setToAdmin(null);
      });
  };

  // UT1701: el administrador elimina a otro miembro. Con deudas pendientes el backend responde
  // 409 con el motivo, igual que al abandonar la casa
  const removeMember = () => {
    if (!household || !toRemove) return;
    const member = toRemove;
    setSending(true);
    void api(
      'DELETE',
      `/apartments/${encodeURIComponent(household.id)}/members/${encodeURIComponent(member.id)}`,
    )
      .then(() => {
        toast.show(`${member.full_name} ya no está en la casa`);
        select(null);
        load();
      })
      .catch((e: unknown) => toast.show(errorMessage(e), 'error'))
      .finally(() => {
        setSending(false);
        setToRemove(null);
      });
  };

  // Orden de la casa (admin primero) con las tarjetas tocadas al fondo, la última tocada abajo
  const sorted = members ? sortMembers(members, household?.admin_id) : [];
  const ordered = [
    ...sorted.filter(({ id }) => !moved.includes(id)),
    ...moved.flatMap((id) => sorted.filter((member) => member.id === id)),
  ];
  const selectedIndex = ordered.findIndex(({ id }) => id === selectedId);

  // Deja la tarjeta abajo del todo y abierta, ya sin desplazamientos
  const settle = (id: string) => {
    setMoved((current) => [...current.filter((item) => item !== id), id]);
    setSlide(null);
    select(id);
  };

  // Tocar una tarjeta: si es la abierta, se cierra; si no, baja al fondo (las de debajo suben un
  // hueco) y allí se abre. La tocada baja un STEP por cada tarjeta que tenía debajo, y cada una de
  // esas sube un STEP. No se usa onLayout: en la web solo avisa cuando cambia el tamaño, no el
  // sitio, y las tarjetas que suben se quedaban con su posición vieja (la siguiente bajaba a
  // medias y saltaba al final)
  const tap = (id: string) => {
    if (slide) return;
    if (id === selectedId) {
      select(null);
      return;
    }
    const index = ordered.findIndex((member) => member.id === id);
    const last = ordered.length - 1;
    if (index < 0 || index === last || reduceMotion) {
      settle(id);
      return;
    }
    const shifts: Record<string, number> = { [id]: (last - index) * STEP };
    for (let next = index + 1; next <= last; next += 1) {
      shifts[ordered[next].id] = -STEP;
    }
    setSlide({ id, shifts });
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: SLIDE_MS,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver,
    }).start(() => settle(id));
  };
  const isAdmin = household?.is_admin ?? false;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <BackButton onPress={goBack} />

        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            JOMIS
          </Text>
          <Text style={styles.subtitle}>Anota con quién compartes casa</Text>
          {household ? (
            <View style={styles.houseRow}>
              <Text style={styles.houseName} numberOfLines={2}>
                {household.name}
              </Text>
              {isAdmin ? (
                <HoverPressable
                  accessibilityRole="button"
                  onPress={() => setRenaming(true)}
                  style={({ pressed, hovered }) => [
                    styles.renameButton,
                    hovered && styles.renameHover,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.renameText}>Cambiar nombre</Text>
                </HoverPressable>
              ) : null}
            </View>
          ) : null}
        </View>

        {error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={load}
              style={({ pressed }) => [
                styles.actionButton,
                styles.lime,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.actionText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : members === null ? (
          // El mazo mientras carga: cuatro cabeceras con el círculo, el nombre y el rol
          <Skeleton label="Cargando JOMIS" style={styles.stack}>
            {[0, 1, 2, 3].map((index) => (
              <View
                key={index}
                style={[
                  styles.card,
                  { zIndex: index },
                  index > 0 && styles.overlapped,
                  index < 3 && [styles.cardClosed, styles.cardCovered],
                ]}>
                <View style={styles.cardHeader}>
                  <SkeletonBlock style={styles.skeletonAvatar} />
                  <View style={styles.nameBlock}>
                    <SkeletonBlock style={styles.skeletonName} />
                    <SkeletonBlock style={styles.skeletonRole} />
                  </View>
                </View>
              </View>
            ))}
          </Skeleton>
        ) : (
          <View style={styles.stack}>
            {ordered.map((member, index) => {
              const open = member.id === selectedId;
              // El color va con la persona (su puesto en la casa, como en el Perfil), no con su sitio en el mazo
              const color = memberColor(sorted.indexOf(member));
              const role = memberRole(member, household?.admin_id);
              // Solo el administrador ve los botones, y nunca en su propia tarjeta
              const showActions = open && isAdmin && !member.isCurrentUser;
              // La siguiente monta sobre esta (solo la que va después de la abierta no lo hace):
              // sus esquinas de abajo quedan debajo y no se redondean, para que no asomen por los
              // lados de la de encima
              const covered = !open && index < ordered.length - 1;
              return (
                <Animated.View
                  key={member.id}
                  style={[
                    styles.card,
                    // Cuanto más abajo, más arriba se pinta; la abierta, por encima de todas, y la
                    // que está bajando, por encima incluso de la abierta
                    { zIndex: slide?.id === member.id ? 200 : open ? 100 : index },
                    slide?.shifts[member.id]
                      ? {
                          transform: [
                            {
                              translateY: progress.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, slide.shifts[member.id]],
                              }),
                            },
                          ],
                        }
                      : null,
                    index > 0 &&
                      (index === selectedIndex + 1 && selectedIndex >= 0
                        ? styles.afterOpen
                        : styles.overlapped),
                    // Cerrada, deja debajo el hueco que tapa la siguiente; la de delante, que no
                    // tiene ninguna encima, no
                    open ? styles.cardOpen : covered ? styles.cardClosed : null,
                    covered && styles.cardCovered,
                  ]}>
                  {/* Tocar la cabecera abre la tarjeta y volver a tocarla la cierra */}
                  <View style={styles.cardHeader}>
                    <Pressable
                      accessibilityRole="button"
                      aria-expanded={open}
                      accessibilityLabel={`${member.full_name}, ${translateText(role, language)}`}
                      onPress={() => tap(member.id)}
                      style={styles.headerMain}>
                      <View style={[styles.avatar, { backgroundColor: color }]}>
                        <Text style={styles.avatarText}>{initialOf(member.full_name)}</Text>
                      </View>
                      <View style={styles.nameBlock}>
                        <Text style={styles.name} numberOfLines={1}>
                          {member.full_name}
                        </Text>
                        <Text style={styles.role} numberOfLines={1}>
                          {member.isCurrentUser ? `${role} (tú)` : role}
                        </Text>
                      </View>
                    </Pressable>
                  </View>

                  {open ? (
                    <FadeIn still={reduceMotion} style={styles.body}>
                      <View style={[styles.photo, { backgroundColor: color }]}>
                        {member.avatar_url ? (
                          <Image
                            source={{ uri: member.avatar_url }}
                            style={styles.photoImage}
                            resizeMode="cover"
                            accessibilityLabel={translateText(
                              `Foto de ${member.full_name}`,
                              language,
                            )}
                          />
                        ) : (
                          <Text style={styles.photoInitial}>{initialOf(member.full_name)}</Text>
                        )}
                      </View>
                      {showActions ? (
                        <View style={styles.actions}>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setToAdmin(member)}
                            style={({ pressed }) => [
                              styles.actionButton,
                              styles.blue,
                              pressed && styles.pressed,
                            ]}>
                            <Text style={styles.actionText}>Hacer admin</Text>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setToRemove(member)}
                            style={({ pressed }) => [
                              styles.actionButton,
                              styles.lime,
                              pressed && styles.pressed,
                            ]}>
                            <Text style={styles.actionText}>Eliminar miembro</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </FadeIn>
                  ) : null}
                </Animated.View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <ConfirmDialog
        visible={toAdmin !== null}
        tone="primary"
        icon="account-key-outline"
        title={`¿Hacer admin a ${toAdmin?.full_name ?? ''}?`}
        message="Le das tu rol: dejarás de ser administrador de la casa."
        confirmLabel="Hacer admin"
        loading={sending}
        onCancel={() => setToAdmin(null)}
        onConfirm={giveRole}
      />

      <ConfirmDialog
        visible={toRemove !== null}
        icon="account-remove-outline"
        title={`¿Eliminar a ${toRemove?.full_name ?? ''} de la casa?`}
        message="Perderá sus turnos pendientes; su historial de tareas, puntos y gastos se queda."
        confirmLabel="Eliminar"
        loading={sending}
        onCancel={() => setToRemove(null)}
        onConfirm={removeMember}
      />

      {household ? (
        <RenameHouseSheet
          visible={renaming}
          apartmentId={household.id}
          currentName={household.name}
          onClose={() => setRenaming(false)}
          onRenamed={(name) => {
            setRenaming(false);
            setHousehold((current) => (current ? { ...current, name } : current));
            // Perfil e Inicio enseñan el nombre: lo vuelven a pedir al abrirse
            markAllStale();
            toast.show('Nombre de la casa cambiado');
          }}
        />
      ) : null}
      <Toast visible={toast.visible} tone={toast.tone} onDismiss={toast.hide} duration={3000}>
        {toast.text}
      </Toast>
    </SafeAreaView>
  );
}

// La foto y los botones de la tarjeta que se abre aparecen con un fundido corto. Cada tarjeta
// abierta lleva su propio valor animado: si lo compartieran, al cerrarse la anterior React Native
// pararía la animación de la nueva y se quedaría invisible
function FadeIn({
  still,
  style,
  children,
}: {
  still: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [shown] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    }).start();
  }, [shown]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: shown,
          transform: [
            { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) },
          ],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  pressed: { opacity: 0.7 },
  header: { marginTop: 14 },
  title: {
    fontFamily: FONT,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: C.text,
  },
  houseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  houseName: { flexShrink: 1, fontFamily: FONT, fontSize: 18, fontWeight: '600', color: C.text },
  renameButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  renameHover: { backgroundColor: C.border },
  renameText: { fontFamily: FONT, fontSize: 13, fontWeight: '600', color: C.text },
  errorContainer: { marginTop: 48, alignItems: 'center', gap: 14 },
  error: { fontFamily: FONT, fontSize: 15, color: C.error, textAlign: 'center' },

  stack: { marginTop: 48 },
  card: {
    borderRadius: CARD_RADIUS,
    borderWidth: CARD_BORDER,
    borderColor: ProfileColors.memberCardBorder,
    backgroundColor: C.surface,
    overflow: 'hidden',
  },
  // Lo que queda debajo de la cabecera lo tapa la siguiente tarjeta
  cardClosed: { paddingBottom: OVERLAP },
  cardOpen: { paddingBottom: 22 },
  overlapped: { marginTop: -OVERLAP },
  // Con otra tarjeta encima: las esquinas de abajo, rectas
  cardCovered: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  // La tarjeta de después de la abierta no monta sobre ella, para que no tape su nombre
  afterOpen: { marginTop: 10 },
  cardHeader: {
    height: HEADER_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  headerMain: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.onPrimary },
  nameBlock: { flex: 1, gap: 1 },
  name: { fontFamily: FONT, fontSize: 18, lineHeight: 22, fontWeight: '500', color: C.text },
  role: {
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '400',
    color: ProfileColors.memberRole,
  },
  body: { alignItems: 'center', gap: 28, paddingTop: 4 },
  photo: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoImage: { width: '100%', height: '100%' },
  photoInitial: {
    fontFamily: FONT,
    fontSize: 80,
    fontWeight: '700',
    color: ProfileColors.photoInitial,
  },
  actions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
  },
  actionButton: {
    minWidth: 120,
    height: 34,
    paddingHorizontal: 16,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  blue: {
    backgroundColor: ProfileColors.adminButton,
    borderColor: ProfileColors.adminButtonBorder,
  },
  lime: { backgroundColor: C.accent, borderColor: Theme.limeBorder },
  actionText: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: C.onPrimary },
  skeletonAvatar: { width: 30, height: 30, borderRadius: 15 },
  skeletonName: { width: '45%', height: 14, borderRadius: 7 },
  skeletonRole: { width: '25%', marginTop: 6 },
});
