import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, type TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { DeleteAccountSheet } from '@/components/delete-account-sheet';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text, TextInput } from '@/components/localized-ui';
import { Theme } from '@/constants/theme';
import { api, CURRENT_USER_KEY, errorMessage, getCurrentUser, type CurrentUser } from '@/lib/api';
import {
  HOUSEHOLD_NAME_MESSAGE,
  isValidHouseholdName,
  normalizeHouseholdName,
} from '@/lib/household-name';
import { extractInviteCode } from '@/lib/invite-code';
import { takeLeftHousehold } from '@/lib/left-household';
import { setCached } from '@/lib/query-cache';
import { logout } from '@/lib/session';

// Crear o unirse a un hogar con el diseño JOMIS (UT1708). Llega aquí quien no tiene casa: al
// abandonarla, al ser expulsado, desde el tutorial o al no encontrar la casa del código con el
// que se registró. Al terminar va a Inicio, que sigue con el tutorial si le queda. El código de
// invitación se comparte después desde Perfil

type Mode = 'create' | 'join';

const FONT = 'Aspekta';

export default function Household() {
  const params = useLocalSearchParams<{
    mode?: string;
    inviteCode?: string;
    householdSetupFailed?: string;
  }>();
  // Nombre de la casa que se acaba de abandonar (UT1017), para el aviso de arriba
  const [leftName] = useState(takeLeftHousehold);
  const [mode, setMode] = useState<Mode>(params.mode === 'join' ? 'join' : 'create');

  const [householdName, setHouseholdName] = useState('');
  const [address, setAddress] = useState('');
  const [inviteCode, setInviteCode] = useState(params.inviteCode ?? '');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  // M11: sin casa, Perfil no está a mano; eliminar la cuenta se abre desde aquí
  const [deleteAccount, setDeleteAccount] = useState<{ hasPassword: boolean } | null>(null);
  // M10: si el admin le ha sacado de una casa, se le dice al llegar aquí (antes no se enteraba)
  const [removedFrom, setRemovedFrom] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState(false);

  useEffect(() => {
    let active = true;
    void getCurrentUser({ fresh: true })
      .then((user) => {
        if (active) setRemovedFrom(user.removed_from_house ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // La hoja necesita saber si la cuenta tiene contraseña o solo entra con Google
  const openDeleteAccount = async () => {
    setError('');
    try {
      const me = (await api('GET', '/users/me')) as { has_password: boolean };
      setDeleteAccount({ hasPassword: me.has_password });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const dismissRemoval = async () => {
    setDismissing(true);
    try {
      await api('POST', '/users/me/removal-notice/dismiss');
      setCached<CurrentUser | undefined>(CURRENT_USER_KEY, (user) =>
        user ? { ...user, removed_from_house: null } : user,
      );
      setRemovedFrom(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDismissing(false);
    }
  };

  const changeMode = (newMode: Mode) => {
    setMode(newMode);
    setError('');
  };

  const createHousehold = async () => {
    if (!householdName.trim() || !address.trim()) {
      setError('Completa el nombre y la dirección de la casa.');
      return;
    }
    if (!isValidHouseholdName(householdName)) {
      setError(HOUSEHOLD_NAME_MESSAGE);
      return;
    }

    setLoading(true);
    setError('');
    try {
      await api('POST', '/apartments', {
        name: normalizeHouseholdName(householdName),
        address: address.trim(),
      });
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const joinHousehold = async () => {
    if (!inviteCode.trim()) {
      setError('Pega el enlace o introduce el código de invitación.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const code = extractInviteCode(inviteCode);
      if (!code) {
        setError('El enlace o código de invitación no es válido.');
        return;
      }
      await api('POST', '/apartments/join', { invite_code: code });
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {leftName ? (
          <View style={styles.notice} accessibilityLiveRegion="polite">
            <Text style={styles.noticeText}>Has abandonado {leftName}</Text>
          </View>
        ) : removedFrom ? (
          <View style={[styles.notice, styles.removedNotice]} accessibilityLiveRegion="polite">
            <Text style={styles.noticeText}>{`Te han sacado de «${removedFrom}»`}</Text>
            <Text style={styles.removedText}>
              El administrador de la casa te ha quitado. Puedes crear una casa nueva o unirte a otra
              con un código.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void dismissRemoval()}
              disabled={dismissing}
              aria-busy={dismissing}
              style={({ pressed }) => [styles.removedButton, pressed && { opacity: 0.75 }]}>
              {dismissing ? (
                <LoadingIndicator color={Theme.text} />
              ) : (
                <Text style={styles.removedButtonText}>Entendido</Text>
              )}
            </Pressable>
          </View>
        ) : null}

        <View style={styles.header}>
          <Text style={styles.eyebrow}>Configuremos tu casa</Text>
          <Text style={styles.title} accessibilityRole="header">
            ¿Con quién vives?
          </Text>
          <Text style={styles.subtitle}>
            Crea una casa nueva o únete a la que ya haya creado alguien con quien vives.
          </Text>
        </View>

        <View style={styles.segmented} accessibilityRole="tablist">
          {(
            [
              { value: 'create', label: 'Crear nuevo' },
              { value: 'join', label: 'Unirme a una casa' },
            ] as const
          ).map((option) => {
            const selected = option.value === mode;
            return (
              <Pressable
                key={option.value}
                onPress={() => changeMode(option.value)}
                accessibilityRole="tab"
                aria-selected={selected}
                style={[styles.segment, selected && styles.segmentSelected]}>
                <Text style={styles.segmentText}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.form}>
          {mode === 'create' ? (
            <>
              <DarkField
                label="Nombre de la casa"
                placeholder="p. ej. Piso Centro"
                value={householdName}
                onChangeText={setHouseholdName}
              />
              <DarkField
                label="Dirección"
                placeholder="p. ej. Calle Mayor 3, Valencia"
                value={address}
                onChangeText={setAddress}
              />
            </>
          ) : (
            <DarkField
              label="Enlace o código de invitación"
              placeholder="Pega aquí el enlace o código"
              value={inviteCode}
              onChangeText={setInviteCode}
              autoCapitalize="characters"
            />
          )}
        </View>

        {params.householdSetupFailed === '1' ? (
          <Text style={styles.error}>
            No hemos encontrado una casa con ese enlace o código. Comprueba los datos e inténtalo de
            nuevo.
          </Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* Empuja el botón al fondo de la pantalla, como en el diseño */}
        <View style={styles.spacer} />

        <Pressable
          onPress={mode === 'create' ? createHousehold : joinHousehold}
          disabled={loading}
          accessibilityRole="button"
          accessibilityState={{ disabled: loading }}
          aria-busy={loading}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          {loading ? (
            <LoadingIndicator size={32} />
          ) : (
            <Text style={styles.buttonText}>
              {mode === 'create' ? 'Crea tu JOM' : 'Únete a tu JOM'}
            </Text>
          )}
        </Pressable>

        {/* Sin casa no hay barra de abajo ni perfil: la única salida de la cuenta está aquí */}
        <Pressable
          onPress={() => setConfirmLogout(true)}
          disabled={loading}
          accessibilityRole="button"
          style={({ pressed }) => [styles.logout, pressed && styles.pressed]}>
          <Text style={styles.logoutText}>Cerrar sesión</Text>
        </Pressable>
        <Pressable
          onPress={() => void openDeleteAccount()}
          disabled={loading}
          accessibilityRole="button"
          style={({ pressed }) => [styles.logout, styles.deleteAccount, pressed && styles.pressed]}>
          <Text style={styles.deleteAccountText}>Eliminar mi cuenta</Text>
        </Pressable>
      </ScrollView>

      <DeleteAccountSheet
        visible={deleteAccount !== null}
        hasPassword={deleteAccount?.hasPassword ?? true}
        onClose={() => setDeleteAccount(null)}
        onDeleted={() => {
          setDeleteAccount(null);
          // La sesión ya no existe en el servidor: se limpia el dispositivo y vuelve al login
          logout({ accountDeleted: true });
        }}
      />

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
    </SafeAreaView>
  );
}

function DarkField({ label, ...inputProps }: { label: string } & TextInputProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={Theme.textSecondary}
        style={styles.input}
        {...inputProps}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.background,
  },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 48,
    gap: 28,
  },
  notice: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.lime,
    backgroundColor: Theme.surface,
  },
  removedNotice: { gap: 10, borderColor: Theme.textError },
  removedText: {
    fontFamily: FONT,
    color: Theme.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  removedButton: {
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.roundButton,
  },
  removedButtonText: { fontFamily: FONT, color: Theme.text, fontSize: 15, fontWeight: '600' },
  noticeText: {
    fontFamily: FONT,
    color: Theme.text,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  header: {
    gap: 8,
  },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: Theme.lime,
  },
  title: {
    fontFamily: FONT,
    fontSize: 42,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -1,
    textTransform: 'uppercase',
    color: Theme.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 16,
    lineHeight: 22,
    color: Theme.text,
  },
  segmented: {
    flexDirection: 'row',
    marginHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Theme.border,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentSelected: {
    backgroundColor: Theme.lime,
    borderColor: Theme.limeBorder,
  },
  segmentText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '500',
    color: Theme.onLime,
  },
  form: {
    gap: 24,
  },
  field: {
    gap: 12,
  },
  fieldLabel: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '700',
    color: Theme.text,
  },
  input: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Theme.border,
    backgroundColor: Theme.surface,
    fontFamily: FONT,
    fontSize: 15,
    color: Theme.text,
  },
  error: {
    fontFamily: FONT,
    fontSize: 14,
    color: Theme.textError,
  },
  spacer: {
    flex: 1,
  },
  button: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 140,
    height: 44,
    paddingHorizontal: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Theme.limeBorder,
    backgroundColor: Theme.lime,
  },
  buttonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '600',
    color: Theme.onLime,
  },
  logout: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: 44,
    marginTop: 12,
    paddingHorizontal: 16,
  },
  logoutText: {
    fontFamily: FONT,
    fontSize: 15,
    color: Theme.textSecondary,
  },
  deleteAccount: { marginTop: 0 },
  deleteAccountText: {
    fontFamily: FONT,
    fontSize: 15,
    color: Theme.textError,
  },
  pressed: {
    opacity: 0.85,
  },
});
