import { MaterialCommunityIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';

import { BottomSheet, SheetTitle } from '@/components/bottom-sheet';
import { Toast, type ToastTone } from '@/components/toast';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DeleteAccountSheet } from '@/components/delete-account-sheet';
import { GlassCircle } from '@/components/glass-circle';
import { HoverPressable } from '@/components/hover-pressable';
import { useHouseholdActions, type HouseholdInfo } from '@/components/household-actions';
import { LanguageFlag } from '@/components/language-flag';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Modal, Pressable, Text, TextInput } from '@/components/localized-ui';
import { NotchedCard } from '@/components/notched-card';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { SlideButton } from '@/components/slide-button';
import { APARTMENT_ID, hasSessionApartment } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { Overlay, ProfileColors, ProfileGlass, Theme } from '@/constants/theme';
import { ApiError, api, apiUpload, hasAuthToken, type Member } from '@/lib/api';
import {
  LANGUAGES,
  hydrateAppLanguage,
  languageInfo,
  setAppLanguage,
  translateText,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';
import { initialOf, memberColor, memberRole, sortMembers } from '@/lib/members';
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

// Foto del perfil: esquinas de abajo, proporción vertical y tope fijo para que no crezca de más en web
const HERO_RADIUS = 28;
const HERO_ASPECT = 1.12;
const HERO_MAX_HEIGHT = 450;

// Píldora del rol, medida sobre el mockup: monta ROLE_OVERLAP px sobre la del nombre
const ROLE_HEIGHT = 36;
const ROLE_OVERLAP = 9;

// Respuesta de GET /users/me
type Profile = {
  id: string;
  email: string | null;
  full_name: string;
  avatar_url?: string | null;
  preferred_language?: string;
  has_password: boolean;
  // «Recordatorios de tareas», guardado en el servidor (H47)
  chore_reminders?: boolean;
  apartments: {
    id: string;
    name: string;
    invite_code?: string;
    members_count: number;
    joined_at?: string;
  }[];
};

// Avisos que llegan al volver de otra pantalla
const notices: Record<string, string> = {
  'password-updated': PASSWORD_UPDATED,
  'email-change-sent':
    'Te hemos enviado un enlace al correo nuevo. Pulsa en él para confirmar el cambio',
  'preferences-saved': 'Preferencias de tareas guardadas correctamente',
};

// Datos del perfil en la caché (lib/query-cache.ts): Inicio los precarga para que al pulsar la
// pestaña ya estén
export type ProfileData = {
  profile: Profile;
  household: HouseholdInfo | null;
  members: Member[];
  // M8: el cambio de correo que espera a que se pulse el enlace, si lo hay
  pendingEmail?: PendingEmailChange | null;
};

// GET /auth/change-email (M8)
export type PendingEmailChange = { new_email: string; expires_at: string };
export const profileKey = () => `profile:${APARTMENT_ID}`;

// Todo a la vez: antes se esperaba a /users/me y /apartments para pedir después los miembros.
// Se piden ya los de la casa de la sesión (APARTMENT_ID). Los miembros (para su color) van
// aparte: si fallan, el perfil se muestra igual
export async function loadProfileData(): Promise<ProfileData> {
  const membersOf = (id: string) =>
    (api('GET', `/apartments/${encodeURIComponent(id)}/members`) as Promise<Member[]>).catch(
      () => [] as Member[],
    );
  const [profile, households, sessionMembers, pendingEmail] = await Promise.all([
    api('GET', '/users/me') as Promise<Profile>,
    (api('GET', '/apartments') as Promise<HouseholdInfo[]>).catch(() => [] as HouseholdInfo[]),
    // Sin casa no se piden: antes pedía los del id de ejemplo y daba 403 (H21)
    hasSessionApartment() ? membersOf(APARTMENT_ID) : Promise.resolve([] as Member[]),
    (api('GET', '/auth/change-email') as Promise<{ pending: PendingEmailChange | null }>)
      .then(({ pending }) => pending)
      .catch(() => null),
  ]);
  hydrateAppLanguage(profile.preferred_language);
  // Un usuario solo ve un hogar: el de la sesión (APARTMENT_ID), o el primero
  const household = households.find(({ id }) => id === APARTMENT_ID) ?? households[0] ?? null;
  if (!household) return { profile, household: null, members: [], pendingEmail };
  if (household.id === APARTMENT_ID) {
    return { profile, household, members: sessionMembers, pendingEmail };
  }
  // La sesión apuntaba a otra casa (poco habitual): se piden los de la suya
  return { profile, household, members: await membersOf(household.id), pendingEmail };
}

export default function ProfileScreen() {
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const { width: windowWidth } = useWindowDimensions();

  // Al instante si ya se cargó antes; se vuelve a pedir por detrás cada vez que se abre
  const profileQuery = useCachedQuery(profileKey(), loadProfileData);
  const profile = profileQuery.data?.profile ?? null;
  // Su casa con su rol y quién la administra, de GET /apartments (UT1017 y UT1701)
  const household = profileQuery.data?.household ?? null;
  const members = profileQuery.data?.members ?? [];
  const error = profileQuery.error ? 'No se ha podido conectar. Inténtalo de nuevo' : '';
  const loadProfile = profileQuery.reload;
  const language = useAppLanguage();
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmClearAssignments, setConfirmClearAssignments] = useState(false);
  const [clearingAssignments, setClearingAssignments] = useState(false);
  const [lastNotice, setLastNotice] = useState('');
  const [successNotice, setSuccessNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<ToastTone>('success');
  const showNotice = (text: string, tone: ToastTone = 'success') => {
    setNoticeTone(tone);
    setSuccessNotice(text);
  };

  // «Recordatorios de tareas» (UT1020), guardado en el servidor desde H47
  const choreReminders = profile?.chore_reminders ?? true;
  const pendingEmail = profileQuery.data?.pendingEmail ?? null;
  // M2: confirmar antes de cambiar el código de invitación
  const [confirmNewCode, setConfirmNewCode] = useState(false);
  const [renewingCode, setRenewingCode] = useState(false);
  // M11: eliminar la cuenta
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);

  // Modal para editar nombre y foto (UT1016). El correo va aparte, en "Cambiar correo"
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedPhoto, setSelectedPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Solo claves propias: con `?notice=__proto__` salía Object.prototype y la app se quedaba en blanco
  const noticeText =
    notice && Object.prototype.hasOwnProperty.call(notices, notice) ? notices[notice] : undefined;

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

  // Herramienta solo disponible dentro de la demo para preparar el piso para otra persona.
  const clearApartmentAssignments = async () => {
    if (!household) return;
    setClearingAssignments(true);
    try {
      const { deletedCount } = (await api(
        'DELETE',
        `/tasks/assignments?apartment_id=${encodeURIComponent(household.id)}`,
      )) as { deletedCount: number };
      setConfirmClearAssignments(false);
      showNotice(
        deletedCount === 0
          ? 'No había asignaciones que borrar.'
          : 'Asignaciones borradas. El piso ya se puede repartir de nuevo.',
      );
    } catch (e) {
      setConfirmClearAssignments(false);
      showNotice(
        e instanceof ApiError ? e.message : 'No se pudieron borrar las asignaciones.',
        'error',
      );
    } finally {
      setClearingAssignments(false);
    }
  };

  // Abandonar la casa (UT1017)
  const householdActions = useHouseholdActions({ onNotice: showNotice });

  const dismissNotice = () => {
    setLastNotice(noticeText ?? '');
    setSuccessNotice('');
    router.setParams({ notice: undefined });
  };

  // Se ve al momento y se guarda en el servidor; si falla, vuelve como estaba
  const handleToggleReminders = async (val: boolean) => {
    const setReminders = (value: boolean) =>
      profileQuery.setData((current) =>
        current
          ? { ...current, profile: { ...current.profile, chore_reminders: value } }
          : current!,
      );
    setReminders(val);
    try {
      await api('PATCH', '/users/me', { chore_reminders: val });
    } catch {
      setReminders(!val);
      showNotice('No se ha podido guardar la preferencia. Inténtalo de nuevo', 'error');
    }
  };

  // M2: un código nuevo. El anterior deja de servir (por ejemplo, si se ha compartido de más)
  const renewInviteCode = async (apartmentId: string) => {
    setRenewingCode(true);
    try {
      const { invite_code } = (await api(
        'POST',
        `/apartments/${encodeURIComponent(apartmentId)}/invitation`,
      )) as { id: string; invite_code: string };
      profileQuery.setData((current) =>
        current
          ? {
              ...current,
              profile: {
                ...current.profile,
                apartments: current.profile.apartments.map((apartment) =>
                  apartment.id === apartmentId ? { ...apartment, invite_code } : apartment,
                ),
              },
            }
          : current!,
      );
      setConfirmNewCode(false);
      showNotice('Código nuevo creado. El anterior ya no sirve');
    } catch (e) {
      setConfirmNewCode(false);
      showNotice(e instanceof ApiError ? e.message : 'No se ha podido crear el código', 'error');
    } finally {
      setRenewingCode(false);
    }
  };

  // M11: con casa, eliminar la cuenta también te saca de ella, con las reglas de abandonarla
  const openDeleteAccount = () => setDeleteAccountOpen(true);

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

      // 3. Guardar el nombre si cambió o si no tenemos perfil actualizado
      if (trimmed !== profile.full_name || !updatedProfile) {
        updatedProfile = (await api('PATCH', '/users/me', { full_name: trimmed })) as Profile;
      }

      if (updatedProfile) {
        const saved = updatedProfile;
        profileQuery.setData((current) => ({
          household: null,
          members: [],
          ...current,
          profile: saved,
        }));
      }
      closeEditor();
      showNotice('Perfil actualizado correctamente');
      // La foto y el nombre también salen en la lista de miembros
      void loadProfile();
    } catch (e) {
      // Un 400 o 409 es el backend rechazando lo enviado (nombre o imagen no válidos): se
      // muestra su mensaje. Cualquier otro fallo es «no se han podido
      // guardar», y lo escrito se mantiene para volver a intentarlo (PA-1016.04)
      if (e instanceof ApiError && (e.status === 400 || e.status === 409)) {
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

  const handleSelectLanguage = async (next: AppLanguage) => {
    setLanguageSheetOpen(false);
    if (next === language || savingLanguage) return;
    const previous = language;
    setAppLanguage(next);
    setSavingLanguage(true);
    try {
      const updated = (await api('PATCH', '/users/me', {
        preferred_language: next,
      })) as Profile;
      profileQuery.setData((current) => ({
        household: null,
        members: [],
        ...current,
        profile: updated,
      }));
      showNotice('Idioma actualizado');
    } catch {
      setAppLanguage(previous);
      showNotice('No se ha podido guardar el idioma. Inténtalo de nuevo.', 'error');
    } finally {
      setSavingLanguage(false);
    }
  };

  const handleInvite = async (apartmentName: string, inviteCode?: string) => {
    if (!inviteCode) {
      showNotice('No se ha encontrado el código de invitación.', 'error');
      return;
    }

    const message = translateText(
      `¡Únete a ${apartmentName} en JOMIS! Usa el código de invitación: ${inviteCode}`,
      language,
    );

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
        title: translateText(`Invitar a ${apartmentName}`, language),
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
  // Proporción vertical con tope fijo para que mantenga siempre la forma sin comerse la pantalla
  const heroHeight = Math.min(Math.min(windowWidth, 430) * HERO_ASPECT, HERO_MAX_HEIGHT);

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
                    <Text
                      style={[styles.jomLabel, { maxWidth: Math.max(0, width - JOM_INSET * 2) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}>
                      {household.name}
                    </Text>
                    {/* La dirección, debajo del nombre de la casa */}
                    {household.address ? (
                      <Text
                        style={[
                          styles.jomAddress,
                          { maxWidth: Math.max(0, width - JOM_INSET * 2) },
                        ]}
                        numberOfLines={2}>
                        {household.address}
                      </Text>
                    ) : null}
                  </>
                )}
              </NotchedCard>
            ) : (
              <PillRow
                label="Todavía no tienes casa"
                onPress={() => router.push('/household' as Href)}
              />
            )}

            <View style={styles.rows}>
              {household ? (
                <PillRow
                  icon="file-document-outline"
                  label="Documentos"
                  onPress={() => router.push('/documents' as Href)}
                />
              ) : null}
              <PillRow
                icon="pencil-outline"
                label="Editar perfil"
                onPress={() => {
                  setNewName(profile.full_name);
                  setSelectedPhoto(null);
                  setRemovePhoto(false);
                  setEditError('');
                  setEditModalVisible(true);
                }}
              />
              {profile.has_password ? (
                <>
                  {/* Solo con contraseña: en las cuentas de Google el correo es el de Google */}
                  <PillRow
                    icon="email-outline"
                    label="Cambiar correo"
                    onPress={() => router.push('/change-email' as Href)}
                  />
                  {pendingEmail ? (
                    <Text style={styles.pendingEmail}>
                      {`Cambio pendiente a ${pendingEmail.new_email}: pulsa el enlace que te hemos enviado`}
                    </Text>
                  ) : null}
                  <PillRow
                    icon="key-outline"
                    label="Cambiar contraseña"
                    onPress={() => router.push('/change-password' as Href)}
                  />
                </>
              ) : (
                <View style={styles.pillRow}>
                  <MaterialCommunityIcons name="google" size={20} color={C.textSecondary} />
                  <Text style={styles.pillText} numberOfLines={1}>
                    Inicias sesión con Google
                  </Text>
                </View>
              )}
              <View style={[styles.pillRow, styles.switchRow]}>
                <MaterialCommunityIcons name="bell-outline" size={20} color={C.accent} />
                <Text style={styles.pillText} numberOfLines={1}>
                  Recordatorios de tareas
                </Text>
                <Switch
                  value={choreReminders}
                  onValueChange={(val) => void handleToggleReminders(val)}
                  accessibilityLabel={translateText('Recordatorios de tareas', language)}
                  trackColor={{ false: C.segment, true: C.accent }}
                  thumbColor={choreReminders ? C.onPrimary : C.text}
                  // En la web el círculo encendido usa activeThumbColor y no thumbColor
                  {...({ activeThumbColor: C.onPrimary } as object)}
                />
              </View>
              {household ? (
                <PillRow
                  icon="delete-sweep-outline"
                  label="Borrar asignaciones de tareas (demo)"
                  danger
                  onPress={() => setConfirmClearAssignments(true)}
                />
              ) : null}
              <PillRow
                leading={<LanguageFlag code={language} size={24} />}
                label="Idioma"
                trailingText={languageInfo(language).nativeLabel}
                onPress={() => setLanguageSheetOpen(true)}
              />
              {household ? (
                <PillRow
                  icon="logout"
                  label="Abandonar la casa"
                  danger
                  onPress={() => householdActions.leave(household)}
                />
              ) : null}
              <PillRow
                icon="power"
                label="Cerrar sesión"
                danger
                onPress={() => setConfirmLogout(true)}
              />
              <PillRow
                icon="shield-account-outline"
                label="Política de privacidad"
                onPress={() => router.push('/privacy' as Href)}
              />
              <PillRow
                icon="account-remove-outline"
                label="Eliminar mi cuenta"
                danger
                onPress={openDeleteAccount}
              />
              {household && inviteCode ? (
                <HoverPressable
                  accessibilityRole="button"
                  onPress={() => void handleInvite(household.name, inviteCode)}
                  style={({ pressed, hovered }) => [
                    styles.inviteLink,
                    hovered && styles.inviteLinkHover,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons name="account-plus-outline" size={20} color={C.accent} />
                  <Text
                    style={styles.inviteLinkText}>{`Invitar a alguien a ${household.name}`}</Text>
                </HoverPressable>
              ) : null}
              {household ? (
                <HoverPressable
                  accessibilityRole="button"
                  onPress={() => setConfirmNewCode(true)}
                  style={({ pressed, hovered }) => [
                    styles.inviteLink,
                    hovered && styles.inviteLinkHover,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons name="refresh" size={20} color={C.textSecondary} />
                  <Text style={[styles.inviteLinkText, styles.newCodeText]}>
                    Generar código nuevo
                  </Text>
                </HoverPressable>
              ) : null}
            </View>
          </View>
        </View>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (paddingBottom 120) */}
        <BottomNavSpacer overlap={120} />
      </ScrollView>

      {/* Modal para editar perfil (UT1016: Foto y Nombre) */}
      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        aria-label="Editar perfil"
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
              accessibilityLabel="Nombre"
              maxLength={50}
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

      <BottomSheet
        visible={languageSheetOpen}
        onClose={() => setLanguageSheetOpen(false)}
        label="Seleccionar idioma"
        style={styles.languageSheet}
        header={<SheetTitle title="Idioma" subtitle="Elige el idioma de la aplicación" />}>
        <View style={styles.languageList}>
          {LANGUAGES.map((item) => {
            const active = item.code === language;
            return (
              <HoverPressable
                key={item.code}
                accessibilityRole="button"
                accessibilityLabel={item.nativeLabel}
                aria-pressed={active}
                disabled={savingLanguage}
                onPress={() => void handleSelectLanguage(item.code)}
                style={({ pressed, hovered }) => [
                  styles.languageRow,
                  active && styles.languageRowActive,
                  !active && hovered && styles.languageRowHover,
                  pressed && styles.pressed,
                ]}>
                <LanguageFlag code={item.code} size={27} />
                <Text style={styles.languageLabel}>{item.nativeLabel}</Text>
                {active ? <MaterialCommunityIcons name="check" size={20} color={C.accent} /> : null}
              </HoverPressable>
            );
          })}
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={confirmLogout}
        icon="power"
        title="¿Cerrar sesión?"
        message="Tendrás que volver a iniciar sesión para entrar."
        confirmLabel="Cerrar sesión"
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          logout();
        }}
      />

      {household ? (
        <ConfirmDialog
          visible={confirmClearAssignments}
          icon="delete-sweep-outline"
          title="¿Borrar todas las asignaciones?"
          message="Se borrarán todas las asignaciones del piso, incluidas las completadas y las que esperan verificación. También se eliminarán los intercambios y avisos asociados. Los puntos ya ganados se conservarán. Esta acción no se puede deshacer."
          confirmLabel="Borrar todo"
          loading={clearingAssignments}
          onCancel={() => setConfirmClearAssignments(false)}
          onConfirm={() => void clearApartmentAssignments()}
        />
      ) : null}

      {household ? (
        <ConfirmDialog
          visible={confirmNewCode}
          icon="refresh"
          tone="primary"
          title="¿Generar un código nuevo?"
          message="El código de invitación anterior dejará de funcionar. Quien ya está en la casa no se ve afectado."
          confirmLabel="Generar"
          loading={renewingCode}
          onCancel={() => setConfirmNewCode(false)}
          onConfirm={() => void renewInviteCode(household.id)}
        />
      ) : null}

      <DeleteAccountSheet
        visible={deleteAccountOpen}
        hasPassword={profile.has_password}
        householdName={household?.name ?? null}
        onClose={() => setDeleteAccountOpen(false)}
        onDeleted={() => {
          setDeleteAccountOpen(false);
          // La sesión ya no existe en el servidor: se limpia el dispositivo y vuelve al login
          logout({ accountDeleted: true });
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

// Fila en píldora del diseño, con icono a la izquierda y el círculo › a la derecha: el mismo
// círculo de cristal que las tarjetas de Tareas, que pasa a lima con el ratón encima o al pulsar
function PillRow({
  icon,
  leading,
  label,
  trailingText,
  onPress,
  danger,
}: {
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  leading?: ReactNode;
  label: string;
  trailingText?: string;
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
      accessibilityLabel={icon || leading ? label : undefined}
      onPress={onPress}
      onHoverIn={() => animate(1)}
      onHoverOut={() => animate(0)}
      onPressIn={() => animate(1)}
      onPressOut={() => animate(0)}
      style={({ pressed }) => [styles.pillRow, pressed && styles.pressed]}>
      {leading ? (
        leading
      ) : icon ? (
        <MaterialCommunityIcons name={icon} size={20} color={danger ? C.error : C.accent} />
      ) : null}
      <Text style={[styles.pillText, danger && { color: C.error }]} numberOfLines={1}>
        {label}
      </Text>
      {trailingText ? (
        <Text style={styles.pillValue} numberOfLines={1}>
          {trailingText}
        </Text>
      ) : null}
      <GlassCircle glyph="chevron" size={30} active={active} />
    </HoverPressable>
  );
}

// El perfil mientras carga: la foto, el título, la tarjeta de la casa y las dos filas de
// documentos, en gris
function ProfileSkeleton() {
  const { width } = useWindowDimensions();
  const heroHeight = Math.min(Math.min(width, 430) * HERO_ASPECT, HERO_MAX_HEIGHT);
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
          </NotchedCard>
          <SkeletonBlock style={styles.skeletonPill} />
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
    fontSize: 34,
    fontWeight: '600',
    lineHeight: 40,
    letterSpacing: -0.4,
    color: C.text,
  },
  jomAddress: {
    marginTop: 4,
    marginLeft: JOM_INSET,
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },

  rows: { gap: 10 },
  pillRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 23,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  switchRow: { paddingRight: 14 },
  pillText: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  pillValue: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: C.secondary },
  languageSheet: {
    maxWidth: 480,
    paddingHorizontal: 18,
    paddingBottom: 24,
    backgroundColor: ProfileColors.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.border,
  },
  languageList: { gap: 10, paddingTop: 4 },
  languageRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  languageRowActive: { borderColor: C.accent, backgroundColor: C.segment },
  languageRowHover: { borderColor: C.text },
  languageLabel: { flex: 1, fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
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
    width: 190,
    height: 28,
    borderRadius: 12,
    marginTop: JOM_TOP + 6,
    marginLeft: JOM_INSET,
  },
  skeletonJomAddress: { width: 210, marginTop: 12, marginLeft: JOM_INSET },
  skeletonPill: { height: 46, borderRadius: 23 },

  inviteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    marginTop: 4,
  },
  inviteLinkHover: { opacity: 0.85 },
  inviteLinkText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '600',
    color: C.accent,
  },
  newCodeText: { color: C.textSecondary },
  pendingEmail: {
    fontFamily: FONT,
    fontSize: 13,
    lineHeight: 18,
    color: C.textSecondary,
    paddingHorizontal: 16,
    marginTop: -4,
  },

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
