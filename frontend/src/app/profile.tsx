import { MaterialCommunityIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Toast, type ToastTone } from '@/components/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { GlassCircle } from '@/components/glass-circle';
import { HoverPressable } from '@/components/hover-pressable';
import { useHouseholdActions, type HouseholdInfo } from '@/components/household-actions';
import { LoadingIndicator } from '@/components/loading-indicator';
import { NotchedCard } from '@/components/notched-card';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { SlideButton } from '@/components/slide-button';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { Overlay, ProfileColors, ProfileGlass, Theme } from '@/constants/theme';
import { ApiError, api, apiUpload, hasAuthToken, type Member } from '@/lib/api';
import { initialOf, memberColor, memberRole, sortMembers } from '@/lib/members';
import { CHORE_REMINDERS_KEY } from '@/lib/notifications';
import { PASSWORD_UPDATED } from '@/lib/password-policy';
import { useCachedQuery } from '@/lib/query-cache';
import { logout } from '@/lib/session';
import { BottomNavSpacer } from '@/components/bottom-nav';

const FONT = 'Aspekta';

// Tarjeta «TU JOM»: botón «Ver JOMIS» en la muesca de abajo a la derecha
const JOM_BUTTON_WIDTH = 175;
const JOM_BUTTON_HEIGHT = 35;
const JOM_CORNER = 20;
const JOM_INSET = 20;
const JOM_TOP = 14;
// Lo que pueden cubrir de la tarjeta el botón y su estela al deslizarlo, como en Tareas y Gastos
const JOM_BUTTON_COVER = 0.7;
// Lo que se reserva a la derecha para el nombre de la casa
const JOM_NAME_WIDTH = 150;

// Esquinas de la foto del perfil
const HERO_RADIUS = 28;

// Píldora del rol, medida sobre el mockup: monta ROLE_OVERLAP px sobre la del nombre
const ROLE_HEIGHT = 36;
const ROLE_OVERLAP = 9;

// Respuesta de GET /users/me
type Profile = {
  id: string;
  email: string | null;
  full_name: string;
  avatar_url?: string | null;
  has_password: boolean;
  apartments: {
    id: string;
    name: string;
    invite_code?: string;
    members_count: number;
    joined_at?: string;
  }[];
};

// Respuesta de GET /points/me
type MyPoints = { month: string; points: number; total_points: number; rank: number | null };

// Avisos que llegan al volver de otra pantalla
const notices: Record<string, string> = {
  'password-updated': PASSWORD_UPDATED,
  'preferences-saved': 'Preferencias de tareas guardadas correctamente',
};

function readReminders() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(CHORE_REMINDERS_KEY);
      if (saved !== null) return saved === 'true';
    } catch {
      // ignore storage errors
    }
  }
  return true;
}

// Datos del perfil en la caché (lib/query-cache.ts): Inicio los precarga para que al pulsar la
// pestaña ya estén
export type ProfileData = {
  profile: Profile;
  household: HouseholdInfo | null;
  members: Member[];
  myPoints: MyPoints | null;
};
export const profileKey = () => `profile:${APARTMENT_ID}`;

// Todo a la vez: antes se esperaba a /users/me y /apartments para pedir después miembros y puntos.
// Se piden ya los de la casa de la sesión (APARTMENT_ID). Miembros (para su color) y puntos van
// aparte: si fallan, el perfil se muestra igual
export async function loadProfileData(): Promise<ProfileData> {
  const membersOf = (id: string) =>
    (api('GET', `/apartments/${encodeURIComponent(id)}/members`) as Promise<Member[]>).catch(
      () => [] as Member[],
    );
  const pointsOf = (id: string) =>
    (api('GET', `/points/me?apartment_id=${encodeURIComponent(id)}`) as Promise<MyPoints>).catch(
      () => null,
    );
  const [profile, households, sessionMembers, sessionPoints] = await Promise.all([
    api('GET', '/users/me') as Promise<Profile>,
    (api('GET', '/apartments') as Promise<HouseholdInfo[]>).catch(() => [] as HouseholdInfo[]),
    membersOf(APARTMENT_ID),
    pointsOf(APARTMENT_ID),
  ]);
  // Un usuario solo ve un hogar: el de la sesión (APARTMENT_ID), o el primero
  const household = households.find(({ id }) => id === APARTMENT_ID) ?? households[0] ?? null;
  if (!household) return { profile, household: null, members: [], myPoints: null };
  if (household.id === APARTMENT_ID) {
    return { profile, household, members: sessionMembers, myPoints: sessionPoints };
  }
  // La sesión apuntaba a otra casa (poco habitual): se piden los de la suya
  const [members, myPoints] = await Promise.all([membersOf(household.id), pointsOf(household.id)]);
  return { profile, household, members, myPoints };
}

export default function ProfileScreen() {
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  // Al instante si ya se cargó antes; se vuelve a pedir por detrás cada vez que se abre
  const profileQuery = useCachedQuery(profileKey(), loadProfileData);
  const profile = profileQuery.data?.profile ?? null;
  // Su casa con su rol y quién la administra, de GET /apartments (UT1017 y UT1701)
  const household = profileQuery.data?.household ?? null;
  const members = profileQuery.data?.members ?? [];
  const myPoints = profileQuery.data?.myPoints ?? null;
  const error = profileQuery.error ? 'No se ha podido conectar. Inténtalo de nuevo' : '';
  const loadProfile = profileQuery.reload;
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [lastNotice, setLastNotice] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<ToastTone>('success');
  const showNotice = (text: string, tone: ToastTone = 'success') => {
    setNoticeTone(tone);
    setSuccessNotice(text);
  };

  // Preferencia local de recordatorios (UT1020, persistencia local)
  const [choreReminders, setChoreReminders] = useState(readReminders);

  // Modal para editar nombre y foto (UT1016)
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const noticeText = notice ? notices[notice] : undefined;

  // Sin sesión no se pide nada a la API: directo al login
  useFocusEffect(
    useCallback(() => {
      if (!hasAuthToken()) router.replace('/auth' as Href);
    }, []),
  );

  // Deslizar hacia abajo vuelve a cargar el perfil, la casa, los miembros y los puntos, como en
  // Gastos: el círculo gira hasta que llegan
  const refreshing = profileQuery.refreshing;
  const onRefresh = () => void profileQuery.refresh();

  // Abandonar la casa (UT1017), lanzado desde el menú ⋮
  const householdActions = useHouseholdActions({
    onChanged: () => {
      void loadProfile();
    },
    onNotice: showNotice,
  });

  const dismissNotice = () => {
    setLastNotice(noticeText ?? '');
    setSuccessNotice('');
    router.setParams({ notice: undefined });
  };

  const handleToggleReminders = (val: boolean) => {
    setChoreReminders(val);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(CHORE_REMINDERS_KEY, String(val));
      } catch {
        // ignore storage errors
      }
    }
  };

  const handlePickPhoto = async () => {
    try {
      setEditError('');
      // PA 1: Deniega el acceso a la galería -> "Necesitamos acceso a tu galería para cambiar la foto"
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setEditError('Necesitamos acceso a tu galería para cambiar la foto');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];

      // PA 1: Imagen demasiado grande -> "La imagen no puede superar los 5 MB"
      let size = asset.fileSize ?? asset.file?.size;
      if (!size && asset.uri) {
        try {
          const res = await fetch(asset.uri);
          const blob = await res.blob();
          size = blob.size;
        } catch {
          // ignore
        }
      }

      if (size && size > 5 * 1024 * 1024) {
        setEditError('La imagen no puede superar los 5 MB');
        return;
      }

      setSelectedPhoto(asset);
      setRemovePhoto(false);
    } catch {
      setEditError('No se ha podido acceder a la galería');
    }
  };

  const handleRemovePhoto = () => {
    setSelectedPhoto(null);
    setRemovePhoto(true);
    setEditError('');
  };

  const closeEditor = () => {
    setSelectedPhoto(null);
    setRemovePhoto(false);
    setEditModalVisible(false);
  };

  const handleSaveProfile = async () => {
    if (!profile) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setEditError('El nombre no puede estar vacío');
      return;
    }
    if (trimmed.length > 50) {
      setEditError('El nombre no puede superar los 50 caracteres');
      return;
    }

    setSaving(true);
    setEditError('');
    try {
      let updatedProfile: Profile | null = null;

      // 1. Si el usuario decidió quitar la foto
      if (removePhoto && !selectedPhoto) {
        updatedProfile = (await api('DELETE', '/users/me/avatar')) as Profile;
      } else if (selectedPhoto) {
        // 2. Si se eligió una foto nueva, subirla
        updatedProfile = (await apiUpload(
          '/users/me/avatar',
          'image',
          {
            uri: selectedPhoto.uri,
            name: selectedPhoto.fileName ?? 'avatar.jpg',
            type: selectedPhoto.mimeType ?? 'image/jpeg',
            file: selectedPhoto.file,
          },
          // Máximo 5 MB: si en 20 s no ha terminado, se avisa y se puede volver a intentar
          20_000,
        )) as Profile;
      }

      // 3. Guardar el nombre actualizado si cambió o si no tenemos perfil actualizado
      if (trimmed !== profile.full_name || !updatedProfile) {
        updatedProfile = (await api('PATCH', '/users/me', {
          full_name: trimmed,
        })) as Profile;
      }

      if (updatedProfile) {
        const saved = updatedProfile;
        profileQuery.setData((current) => ({
          household: null,
          members: [],
          myPoints: null,
          ...current,
          profile: saved,
        }));
      }
      closeEditor();
      showNotice('Perfil actualizado correctamente');
      // La foto y el nombre también salen en la lista de miembros
      void loadProfile();
    } catch (e) {
      // Un 400 es el backend rechazando lo enviado (nombre o imagen no válidos): se muestra
      // su mensaje. Cualquier otro fallo (sin conexión, servidor caído) es «no se han podido
      // guardar», y el nombre escrito se mantiene para volver a intentarlo (PA-1016.04)
      if (e instanceof ApiError && e.status === 400) {
        setEditError(e.message);
      } else {
        // Con lo que ha fallado de verdad, para poder saber qué pasa
        console.error('No se ha podido guardar el perfil', e);
        setEditError(
          `No se han podido guardar los cambios${e instanceof Error && e.message ? ` (${e.message})` : ''}`,
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (apartmentName: string, inviteCode?: string) => {
    if (!inviteCode) {
      showNotice('No se ha encontrado el código de invitación.', 'error');
      return;
    }

    const message = `¡Únete a ${apartmentName} en Room8! Usa el código de invitación: ${inviteCode}`;

    if (Platform.OS === 'web') {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(inviteCode);
        }
      } catch {
        // Fallback en caso de que clipboard falle
      }
      showNotice(`¡Código copiado al portapapeles! (${inviteCode})`);
      return;
    }

    try {
      await Share.share({
        message,
        title: `Invitar a ${apartmentName}`,
      });
      showNotice('Invitación compartida');
    } catch {
      showNotice(`Código de invitación: ${inviteCode}`, 'info');
    }
  };

  if (!profile && !error) return <ProfileSkeleton />;

  if (!profile) {
    return (
      <View style={[styles.screen, styles.center]}>
        {error ? (
          <View style={styles.errorContainer}>
            <Text style={styles.error}>{error}</Text>
            <HoverPressable
              accessibilityRole="button"
              onPress={() => void loadProfile()}
              style={({ pressed, hovered }) => [
                styles.limeButton,
                styles.retry,
                hovered ? LIME_GLOW_HOVER : LIME_GLOW,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.limeButtonText}>Reintentar</Text>
            </HoverPressable>
          </View>
        ) : null}
      </View>
    );
  }

  const initial = initialOf(profile.full_name);
  const ordered = sortMembers(members, household?.admin_id);
  const myIndex = ordered.findIndex(({ id }) => id === profile.id);
  const myColor = memberColor(Math.max(0, myIndex));
  const role = household ? memberRole(profile, household.admin_id) : null;
  const inviteCode = profile.apartments.find(({ id }) => id === household?.id)?.invite_code;
  // Proporción del mockup (1,23 de alto por ancho), sin pasar de media pantalla: en un móvil
  // bajo (iPhone SE) la foto no se come la pantalla
  const heroHeight = Math.min(Math.min(windowWidth, 430) * 1.23, windowHeight * 0.52);

  const goTo = (href: string) => {
    setMenuOpen(false);
    router.push(href as Href);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            // iOS usa tintColor; Android, colors y el fondo del círculo
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.column}>
          {/* Foto a sangre con el rol y el nombre al pie */}
          <View style={[styles.hero, { height: heroHeight }]}>
            {profile.avatar_url ? (
              <Image
                source={{ uri: profile.avatar_url }}
                style={styles.heroImage}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
            ) : (
              <View style={[styles.heroImage, styles.heroFallback]}>
                <Text style={[styles.heroInitial, { color: myColor }]}>{initial}</Text>
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Más opciones"
              onPress={() => setMenuOpen(true)}
              hitSlop={8}
              style={({ pressed }) => [
                styles.menuButton,
                { top: insets.top + 14 },
                pressed && styles.pressed,
              ]}>
              <MaterialCommunityIcons name="dots-vertical" size={20} color={C.text} />
            </Pressable>

            <View style={styles.pills}>
              <View
                style={[
                  styles.namePill,
                  { backgroundColor: myColor },
                  role ? { marginTop: ROLE_HEIGHT - ROLE_OVERLAP } : null,
                ]}>
                <Text style={styles.namePillText} numberOfLines={1}>
                  {profile.full_name.toUpperCase()}
                </Text>
              </View>
              {/* Va después de la del nombre para pintarse siempre por encima, también en el
                  móvil, montando ROLE_OVERLAP px sobre su borde de arriba */}
              {role ? (
                <View pointerEvents="none" style={styles.roleLayer}>
                  <GlassPill>
                    <Text style={styles.rolePillText}>{role}</Text>
                  </GlassPill>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.content}>
            <View>
              <Text style={styles.title} accessibilityRole="header">
                PERFIL
              </Text>
              <Text style={styles.subtitle}>Incluye información relevante</Text>
            </View>

            {household ? (
              <NotchedCard
                buttonWidth={JOM_BUTTON_WIDTH}
                buttonHeight={JOM_BUTTON_HEIGHT}
                cornerRadius={JOM_CORNER}
                button={(cardWidth, offset) => (
                  // El mismo botón deslizable que «Reasignar» (Tareas) y «Gestionar pagos»
                  <SlideButton
                    label="Ver JOMIS"
                    width={JOM_BUTTON_WIDTH}
                    height={JOM_BUTTON_HEIGHT}
                    offset={offset}
                    travel={Math.max(0, cardWidth * JOM_BUTTON_COVER - JOM_BUTTON_WIDTH)}
                    onConfirm={() => router.push('/members' as Href)}
                  />
                )}>
                {({ width }) => (
                  <>
                    <Text style={styles.jomLabel}>TU JOM</Text>
                    {/* La dirección, debajo del título, como el mensaje del balance en Gastos */}
                    {household.address ? (
                      <Text
                        style={[
                          styles.jomAddress,
                          { maxWidth: Math.max(0, width - JOM_INSET - JOM_NAME_WIDTH) },
                        ]}
                        numberOfLines={2}>
                        {household.address}
                      </Text>
                    ) : null}
                    <Text
                      style={[styles.jomName, { maxWidth: JOM_NAME_WIDTH }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}>
                      {household.name}
                    </Text>
                  </>
                )}
              </NotchedCard>
            ) : (
              <PillRow
                label="Todavía no tienes hogar"
                onPress={() => router.push('/household' as Href)}
              />
            )}

            {household ? (
              <View style={styles.documents}>
                <Text style={styles.sectionTitle}>DOCUMENTOS</Text>
                <PillRow
                  label="Contrato de alquiler"
                  onPress={() => router.push('/documents' as Href)}
                />
                <PillRow
                  label="Documentos legales"
                  onPress={() => router.push('/documents' as Href)}
                />
              </View>
            ) : null}
          </View>
        </View>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (paddingBottom 120) */}
        <BottomNavSpacer overlap={120} />
      </ScrollView>

      {/* Menú ⋮: todo lo del perfil que no sale en el diseño */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
            onPress={() => undefined}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {profile.full_name}
            </Text>
            {profile.email ? (
              <Text style={styles.sheetSubtitle} numberOfLines={1}>
                {profile.email}
              </Text>
            ) : null}
            <ScrollView contentContainerStyle={styles.sheetList}>
              <PillRow
                label="Editar perfil"
                onPress={() => {
                  setMenuOpen(false);
                  setNewName(profile.full_name);
                  setSelectedPhoto(null);
                  setRemovePhoto(false);
                  setEditError('');
                  setEditModalVisible(true);
                }}
              />
              {household && inviteCode ? (
                <PillRow
                  label={`Invitar a alguien a ${household.name}`}
                  onPress={() => {
                    setMenuOpen(false);
                    void handleInvite(household.name, inviteCode);
                  }}
                />
              ) : null}
              {myPoints ? (
                <PillRow
                  label={`${myPoints.points} ${myPoints.points === 1 ? 'punto' : 'puntos'} este mes${
                    myPoints.rank ? ` · puesto ${myPoints.rank}` : ''
                  }`}
                  onPress={() => goTo('/ranking')}
                />
              ) : null}
              {household && inviteCode ? (
                <PillRow
                  label="Balance del piso"
                  onPress={() =>
                    router.push({
                      pathname: '/shared-balance',
                      params: { inviteCode },
                    })
                  }
                />
              ) : null}
              <View style={styles.pillRow}>
                <Text style={styles.pillText} numberOfLines={1}>
                  Recordatorios de tareas
                </Text>
                <Switch
                  value={choreReminders}
                  onValueChange={handleToggleReminders}
                  accessibilityLabel="Recordatorios de tareas"
                  trackColor={{ false: C.segment, true: C.accent }}
                  thumbColor={choreReminders ? C.onPrimary : C.text}
                  // En la web el círculo encendido usa activeThumbColor y no thumbColor
                  {...({ activeThumbColor: C.onPrimary } as object)}
                />
              </View>
              {profile.has_password ? (
                <PillRow
                  label="Cambiar contraseña"
                  onPress={() => {
                    setMenuOpen(false);
                    router.push('/change-password' as Href);
                  }}
                />
              ) : (
                <View style={styles.pillRow}>
                  <Text style={styles.pillText} numberOfLines={1}>
                    Inicias sesión con Google
                  </Text>
                  <MaterialCommunityIcons name="google" size={18} color={C.textSecondary} />
                </View>
              )}
              {household ? (
                <PillRow
                  label="Abandonar la casa"
                  danger
                  onPress={() => {
                    setMenuOpen(false);
                    householdActions.leave(household);
                  }}
                />
              ) : null}
              <PillRow
                label="Cerrar sesión"
                danger
                onPress={() => {
                  setMenuOpen(false);
                  setConfirmLogout(true);
                }}
              />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal para editar perfil (UT1016: Foto y Nombre) */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeEditor}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Editar perfil</Text>

            {/* Vista previa de foto / inicial */}
            <View style={styles.modalAvatarContainer}>
              <View style={[styles.modalAvatar, { backgroundColor: myColor }]}>
                {selectedPhoto ? (
                  <Image source={{ uri: selectedPhoto.uri }} style={styles.modalAvatarImage} />
                ) : !removePhoto && profile.avatar_url ? (
                  <Image source={{ uri: profile.avatar_url }} style={styles.modalAvatarImage} />
                ) : (
                  <Text style={styles.modalAvatarText}>{initial}</Text>
                )}
              </View>

              <View style={styles.photoActionsRow}>
                {/* Botón "Añadir una foto" / "Cambiar foto" (PA 1 & PA 2) */}
                <Pressable
                  accessibilityRole="button"
                  onPress={handlePickPhoto}
                  style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
                  <MaterialCommunityIcons name="camera-outline" size={16} color={C.text} />
                  <Text style={styles.outlineButtonText}>
                    {selectedPhoto || (!removePhoto && profile.avatar_url)
                      ? 'Cambiar foto'
                      : 'Añadir una foto'}
                  </Text>
                </Pressable>

                {/* Botón "Eliminar foto" */}
                {selectedPhoto || (!removePhoto && profile.avatar_url) ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleRemovePhoto}
                    style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}>
                    <MaterialCommunityIcons name="trash-can-outline" size={16} color={C.error} />
                    <Text style={[styles.outlineButtonText, { color: C.error }]}>Eliminar</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Campo de nombre */}
            <Text style={styles.inputLabel}>Nombre</Text>
            <TextInput
              style={styles.modalInput}
              value={newName}
              onChangeText={setNewName}
              placeholder="Introduce tu nombre"
              placeholderTextColor={C.border}
              maxLength={60}
              autoFocus
            />

            {editError ? <Text style={styles.modalError}>{editError}</Text> : null}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={closeEditor}
                style={({ pressed }) => [styles.modalCancel, pressed && styles.pressed]}>
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleSaveProfile}
                disabled={saving}
                style={({ pressed }) => [styles.limeButton, pressed && styles.pressed]}>
                {saving ? (
                  <LoadingIndicator size="small" color={C.onPrimary} />
                ) : (
                  <Text style={styles.limeButtonText}>Guardar</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <ConfirmDialog
        visible={confirmLogout}
        icon="logout"
        title="¿Cerrar sesión?"
        message="Tendrás que volver a iniciar sesión para entrar."
        confirmLabel="Cerrar sesión"
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          logout();
        }}
      />

      {householdActions.element}

      <Toast
        visible={Boolean(noticeText || successNotice)}
        tone={successNotice ? noticeTone : 'success'}
        onDismiss={dismissNotice}
        duration={3000}>
        {successNotice || noticeText || lastNotice}
      </Toast>
    </View>
  );
}

// Píldora del rol con efecto cristal: deja ver la foto de detrás, como en el mockup. En iOS 26 o
// superior es el Liquid Glass del sistema; en el resto, un fondo translúcido (en la web, además,
// desenfocado con backdropFilter)
const LIQUID_GLASS = isLiquidGlassAvailable();

function GlassPill({ children }: { children: ReactNode }) {
  if (LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle="clear"
        colorScheme="dark"
        tintColor={ProfileGlass.pillTint}
        style={[styles.rolePill, styles.rolePillNative]}>
        {children}
      </GlassView>
    );
  }
  return <View style={[styles.rolePill, styles.rolePillFallback]}>{children}</View>;
}

// Fila en píldora del diseño (Documentos y menú ⋮), con el círculo › a la derecha: el mismo
// círculo de cristal que las tarjetas de Tareas, que pasa a lima con el ratón encima o al pulsar
function PillRow({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const [active] = useState(() => new Animated.Value(0));
  const animate = (value: number) =>
    Animated.timing(active, {
      toValue: value,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  return (
    <HoverPressable
      accessibilityRole="button"
      onPress={onPress}
      onHoverIn={() => animate(1)}
      onHoverOut={() => animate(0)}
      onPressIn={() => animate(1)}
      onPressOut={() => animate(0)}
      style={({ pressed }) => [styles.pillRow, pressed && styles.pressed]}>
      <Text style={[styles.pillText, danger && { color: C.error }]} numberOfLines={1}>
        {label}
      </Text>
      <GlassCircle glyph="chevron" size={30} active={active} />
    </HoverPressable>
  );
}

// El perfil mientras carga: la foto, el título, la tarjeta de la casa y las dos filas de
// documentos, en gris
function ProfileSkeleton() {
  const { width, height } = useWindowDimensions();
  const heroHeight = Math.min(Math.min(width, 430) * 1.23, height * 0.52);
  return (
    <View style={styles.screen}>
      <Skeleton label="Cargando perfil" style={styles.column}>
        <SkeletonBlock style={[styles.skeletonHero, { height: heroHeight }]} />
        <View style={styles.content}>
          <View>
            <SkeletonBlock style={styles.skeletonTitle} />
            <SkeletonBlock style={styles.skeletonSubtitle} />
          </View>
          <NotchedCard
            buttonWidth={JOM_BUTTON_WIDTH}
            buttonHeight={JOM_BUTTON_HEIGHT}
            cornerRadius={JOM_CORNER}
            button={<SkeletonBlock style={styles.skeletonButton} />}>
            <SkeletonBlock style={styles.skeletonJomLabel} />
            <SkeletonBlock style={styles.skeletonJomAddress} />
            <SkeletonBlock style={styles.skeletonJomName} />
          </NotchedCard>
          <View style={styles.documents}>
            <SkeletonBlock style={styles.skeletonSection} />
            <SkeletonBlock style={styles.skeletonPill} />
            <SkeletonBlock style={styles.skeletonPill} />
          </View>
        </View>
      </Skeleton>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: { flexGrow: 1, paddingBottom: 120 },
  column: { width: '100%', maxWidth: 430, alignSelf: 'center' },
  pressed: { opacity: 0.7 },

  hero: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: C.surface,
    // Solo las esquinas de abajo: arriba la foto llega al borde de la pantalla
    borderBottomLeftRadius: HERO_RADIUS,
    borderBottomRightRadius: HERO_RADIUS,
  },
  heroImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface },
  heroInitial: { fontFamily: FONT, fontSize: 160, lineHeight: 180, fontWeight: '700' },
  menuButton: {
    position: 'absolute',
    left: 18,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ProfileGlass.backFill,
    borderWidth: 1,
    borderColor: ProfileGlass.backRim,
  },
  pills: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 24,
    alignItems: 'center',
  },
  roleLayer: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  // Medidas del mockup llevadas a 375 px de ancho: rol de 146×36 que monta 9 px sobre un
  // nombre de 214×79. El cristal deja pasar un poco lo de detrás (la foto y el rosa) y brilla
  // en el canto de abajo a la derecha
  rolePill: {
    paddingHorizontal: 23,
    height: ROLE_HEIGHT,
    borderRadius: ROLE_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ProfileGlass.pillRim,
    borderRightColor: ProfileGlass.pillShineRight,
    borderBottomColor: ProfileGlass.pillShineBottom,
  },
  rolePillNative: { borderColor: ProfileGlass.pillRimNative },
  rolePillFallback: {
    backgroundColor: ProfileGlass.pillFallback,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(10px) saturate(140%)',
          WebkitBackdropFilter: 'blur(10px) saturate(140%)',
        } as object)
      : null),
  },
  rolePillText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '400',
    color: ProfileGlass.pillText,
  },
  namePill: {
    maxWidth: '100%',
    minHeight: 79,
    paddingHorizontal: 16,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  namePillText: {
    fontFamily: FONT,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '500',
    color: C.onPrimary,
  },

  content: { paddingHorizontal: 20, paddingTop: 20, gap: 22 },
  title: {
    fontFamily: FONT,
    fontSize: 50,
    lineHeight: 56,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '400',
    color: C.text,
  },

  jomLabel: {
    marginTop: JOM_TOP,
    marginLeft: JOM_INSET,
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.3,
    color: C.text,
  },
  jomAddress: {
    marginLeft: JOM_INSET,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },
  jomName: {
    position: 'absolute',
    top: 36,
    right: JOM_INSET,
    textAlign: 'right',
    fontFamily: FONT,
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '300',
    color: C.text,
  },

  documents: { gap: 14 },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '400',
    letterSpacing: -0.3,
    color: C.text,
  },
  pillRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 8,
    borderRadius: 23,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  pillText: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  skeletonHero: {
    width: '100%',
    borderRadius: 0,
    borderBottomLeftRadius: HERO_RADIUS,
    borderBottomRightRadius: HERO_RADIUS,
  },
  skeletonTitle: { width: 180, height: 40, borderRadius: 12, marginTop: 8 },
  skeletonSubtitle: { width: 220, height: 12, borderRadius: 6, marginTop: 12 },
  skeletonButton: { width: '100%', height: '100%', borderRadius: 18 },
  skeletonJomLabel: {
    width: 110,
    height: 20,
    borderRadius: 10,
    marginTop: JOM_TOP + 7,
    marginLeft: JOM_INSET,
  },
  skeletonJomAddress: { width: 130, marginTop: 12, marginLeft: JOM_INSET },
  skeletonJomName: {
    position: 'absolute',
    top: JOM_TOP + 30,
    right: JOM_INSET,
    width: 110,
    height: 30,
    borderRadius: 10,
  },
  skeletonSection: { width: 150, height: 20, borderRadius: 10 },
  skeletonPill: { height: 46, borderRadius: 23 },

  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: Overlay.backdrop },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: ProfileColors.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.border,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
    backgroundColor: C.border,
  },
  sheetTitle: { fontFamily: FONT, fontSize: 22, fontWeight: '700', color: C.text },
  sheetSubtitle: { fontFamily: FONT, fontSize: 13, color: C.textSecondary, marginTop: 2 },
  sheetList: { gap: 10, paddingTop: 16 },

  modalOverlay: {
    flex: 1,
    backgroundColor: Overlay.backdrop,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    padding: 20,
    borderRadius: 24,
    backgroundColor: ProfileColors.sheet,
    borderWidth: 1,
    borderColor: C.border,
  },
  modalTitle: {
    fontFamily: FONT,
    fontSize: 22,
    fontWeight: '700',
    color: C.text,
    marginBottom: 14,
  },
  modalAvatarContainer: { alignItems: 'center', marginBottom: 16, gap: 10 },
  modalAvatar: {
    width: 84,
    height: 84,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modalAvatarImage: { width: '100%', height: '100%' },
  modalAvatarText: { fontFamily: FONT, fontSize: 32, fontWeight: '700', color: C.onPrimary },
  photoActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  outlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  outlineButtonText: { fontFamily: FONT, fontSize: 13, fontWeight: '500', color: C.text },
  inputLabel: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: C.text,
    marginBottom: 6,
  },
  modalInput: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    fontFamily: FONT,
    fontSize: 15,
    color: C.text,
  },
  modalError: { fontFamily: FONT, color: C.error, fontSize: 13, marginTop: 8 },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  modalCancel: { paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  modalCancelText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.textSecondary },
  limeButton: {
    minWidth: 110,
    height: 36,
    paddingHorizontal: 18,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
    borderWidth: 1,
    borderColor: Theme.limeBorder,
  },
  limeButtonText: { fontFamily: FONT, fontSize: 14, fontWeight: '600', color: C.onPrimary },

  errorContainer: { alignItems: 'center', gap: 14 },
  error: { fontFamily: FONT, fontSize: 15, color: C.error, textAlign: 'center' },
  retry: { alignSelf: 'center' },
});
