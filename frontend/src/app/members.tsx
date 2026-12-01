import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Image,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/confirm-dialog';
import type { HouseholdInfo } from '@/components/household-actions';
import { LoadingIndicator } from '@/components/loading-indicator';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage, hasAuthToken, type Member } from '@/lib/api';
import { initialOf, memberColor, memberRole, sortMembers } from '@/lib/members';

const FONT = 'Aspekta';

// Colores del diseño JOMIS que no están en ExpensePalette
const ROUND_BUTTON = '#535358';
const CARD_BORDER = '#9A9A9A';
const LIME_BORDER = '#C1D636';
const ADMIN_BLUE = '#A1CAF4';
const ADMIN_BLUE_BORDER = '#6F9CCB';

// Mazo de tarjetas: cada una monta OVERLAP px sobre la anterior, así que de las cerradas solo
// se ve la cabecera
const HEADER_HEIGHT = 64;
const OVERLAP = 22;
const CARD_RADIUS = 26;
const PHOTO_SIZE = 200;

// UT1701 · JOMIS: con quién compartes casa. Al tocar una tarjeta se abre en su sitio, por encima
// de las demás, con la foto y, si administras la casa, los botones para darle el rol o eliminarla
export default function MembersScreen() {
  const [household, setHousehold] = useState<HouseholdInfo | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toAdmin, setToAdmin] = useState<Member | null>(null);
  const [toRemove, setToRemove] = useState<Member | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');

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
      } catch (e) {
        if (active) setError(errorMessage(e));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useFocusEffect(load);

  const animate = () => {
    // En la web LayoutAnimation no hace nada; en el móvil suaviza abrir y cerrar
    if (Platform.OS !== 'web') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
  };

  const select = (id: string | null) => {
    animate();
    setSelectedId(id);
  };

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
        setNotice(`${member.full_name} ahora administra la casa`);
        load();
      })
      .catch((e: unknown) => setNotice(errorMessage(e)))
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
        setNotice(`${member.full_name} ya no está en la casa`);
        select(null);
        load();
      })
      .catch((e: unknown) => setNotice(errorMessage(e)))
      .finally(() => {
        setSending(false);
        setToRemove(null);
      });
  };

  const ordered = members ? sortMembers(members, household?.admin_id) : [];
  const selectedIndex = ordered.findIndex(({ id }) => id === selectedId);
  const isAdmin = household?.is_admin ?? false;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          onPress={goBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="chevron-left" size={20} color={C.text} />
        </Pressable>

        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            JOMIS
          </Text>
          <Text style={styles.subtitle}>Anota con quién compartes casa</Text>
        </View>

        {error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.error}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={load}
              style={({ pressed }) => [styles.actionButton, styles.lime, pressed && styles.pressed]}>
              <Text style={styles.actionText}>Reintentar</Text>
            </Pressable>
          </View>
        ) : members === null ? (
          <LoadingIndicator color={C.accent} size="large" style={styles.loading} />
        ) : (
          <View style={styles.stack}>
            {ordered.map((member, index) => {
              const open = member.id === selectedId;
              const color = memberColor(index);
              const role = memberRole(member, household?.admin_id);
              // Solo el administrador ve los botones, y nunca en su propia tarjeta
              const showActions = open && isAdmin && !member.isCurrentUser;
              return (
                <View
                  key={member.id}
                  style={[
                    styles.card,
                    // Cuanto más abajo, más arriba se pinta; la abierta, por encima de todas
                    { zIndex: open ? 100 : index },
                    index > 0 &&
                      (index === selectedIndex + 1 && selectedIndex >= 0
                        ? styles.afterOpen
                        : styles.overlapped),
                    open ? styles.cardOpen : styles.cardClosed,
                  ]}>
                  {/* La cabecera y la × van juntas pero no anidadas: un botón dentro de otro no
                      es válido en la web */}
                  <View style={styles.cardHeader}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      accessibilityLabel={`${member.full_name}, ${role}`}
                      onPress={() => select(open ? null : member.id)}
                      style={styles.headerMain}>
                      <View style={[styles.avatar, { backgroundColor: color }]}>
                        <Text style={styles.avatarText}>{initialOf(member.full_name)}</Text>
                      </View>
                      <View style={styles.nameBlock}>
                        <Text style={styles.name} numberOfLines={1}>
                          {member.full_name}
                        </Text>
                        <Text style={styles.role} numberOfLines={1}>
                          {member.isCurrentUser ? `${role} · Tú` : role}
                        </Text>
                      </View>
                    </Pressable>
                    {/* La × cierra la tarjeta abierta; en una cerrada, tocarla la abre como el
                        resto de la cabecera (y el lector de pantalla no la anuncia) */}
                    <Pressable
                      accessibilityRole={open ? 'button' : undefined}
                      accessibilityLabel={open ? `Cerrar ${member.full_name}` : undefined}
                      accessibilityElementsHidden={!open}
                      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
                      focusable={open}
                      onPress={() => select(open ? null : member.id)}
                      hitSlop={8}
                      style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                      <MaterialCommunityIcons name="close" size={14} color={C.text} />
                    </Pressable>
                  </View>

                  {open ? (
                    <View style={styles.body}>
                      <View style={[styles.photo, { backgroundColor: color }]}>
                        {member.avatar_url ? (
                          <Image
                            source={{ uri: member.avatar_url }}
                            style={styles.photoImage}
                            resizeMode="cover"
                            accessibilityLabel={`Foto de ${member.full_name}`}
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
                    </View>
                  ) : null}
                </View>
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

      <Snackbar
        visible={Boolean(notice)}
        onDismiss={() => setNotice('')}
        duration={3000}
        style={styles.snackbar}>
        <Text style={styles.snackbarText}>{notice}</Text>
      </Snackbar>
    </SafeAreaView>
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
  back: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ROUND_BUTTON,
  },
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
  loading: { marginTop: 60 },
  errorContainer: { marginTop: 48, alignItems: 'center', gap: 14 },
  error: { fontFamily: FONT, fontSize: 15, color: C.error, textAlign: 'center' },

  stack: { marginTop: 48 },
  card: {
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: C.surface,
    overflow: 'hidden',
  },
  // Lo que queda debajo de la cabecera lo tapa la siguiente tarjeta
  cardClosed: { paddingBottom: OVERLAP },
  cardOpen: { paddingBottom: 22 },
  overlapped: { marginTop: -OVERLAP },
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
  role: { fontFamily: FONT, fontSize: 12, lineHeight: 15, fontWeight: '400', color: '#9C9C9C' },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ROUND_BUTTON,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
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
  photoInitial: { fontFamily: FONT, fontSize: 80, fontWeight: '700', color: 'rgba(0,0,0,0.35)' },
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
  blue: { backgroundColor: ADMIN_BLUE, borderColor: ADMIN_BLUE_BORDER },
  lime: { backgroundColor: C.accent, borderColor: LIME_BORDER },
  actionText: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: C.onPrimary },
  snackbar: { backgroundColor: C.accent },
  snackbarText: { fontFamily: FONT, color: C.onPrimary },
});
