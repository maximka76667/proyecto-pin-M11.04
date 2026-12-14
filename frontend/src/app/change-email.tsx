import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { EmailField, PasswordField } from '@/components/password-field';
import { PasswordScreen } from '@/components/password-screen';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage, hasAuthToken } from '@/lib/api';
import { formatDayLongMonth, useAppLanguage, type AppLanguage } from '@/lib/i18n';
import { describeApiError, PASSWORD_MESSAGES, validateEmail } from '@/lib/password-policy';

type Errors = { email?: string; current?: string };

// Mensajes de la API que van bajo el campo del correo (backend/src/auth/email-change)
const EMAIL_MESSAGES = new Set([
  'Introduce un correo electrónico válido',
  'El correo electrónico no puede superar los 254 caracteres',
  'Ese ya es tu correo',
]);

// GET /auth/change-email (M8)
type PendingChange = { new_email: string; expires_at: string };

// «3 de diciembre, 14:30» en el idioma elegido
function linkExpiry(iso: string, language: AppLanguage) {
  const date = new Date(iso);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${formatDayLongMonth(date, language)}, ${time}`;
}

// "Cambiar correo" desde Mi cuenta. El correo no cambia aquí: se manda un enlace a la dirección
// nueva y cambia al pulsarlo. Hasta entonces se sigue entrando con el actual
export default function ChangeEmailScreen() {
  const [currentEmail, setCurrentEmail] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);
  // M8: el cambio que espera a que se pulse el enlace, para verlo y poder anularlo
  const language = useAppLanguage();
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelNotice, setCancelNotice] = useState('');

  useFocusEffect(
    useCallback(() => {
      if (!hasAuthToken()) {
        router.replace('/auth' as Href);
        return;
      }
      // Una cuenta de Google no puede cambiar el correo (es el de Google): vuelve a Mi cuenta
      let active = true;
      void (api('GET', '/users/me') as Promise<{ has_password: boolean; email: string | null }>)
        .then((me) => {
          if (!active) return;
          if (!me.has_password) router.replace('/profile' as Href);
          else setCurrentEmail(me.email ?? '');
        })
        .catch(() => undefined);
      void (api('GET', '/auth/change-email') as Promise<{ pending: PendingChange | null }>)
        .then(({ pending: current }) => {
          if (active) setPending(current);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

  // M8: anula el cambio pendiente; el enlace que se mandó deja de valer
  const cancelPending = async () => {
    setCancelling(true);
    setGeneralError('');
    try {
      await api('DELETE', '/auth/change-email');
      setPending(null);
      setCancelNotice('Cambio cancelado. El enlace que te mandamos ya no sirve.');
    } catch (error) {
      setGeneralError(errorMessage(error));
    } finally {
      setCancelling(false);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/profile' as Href);
  };

  // Al escribir en un campo desaparece su error
  const edit = (field: keyof Errors, setter: (value: string) => void) => (value: string) => {
    setter(value);
    if (errors[field]) setErrors((previous) => ({ ...previous, [field]: undefined }));
    if (generalError) setGeneralError('');
  };

  const submit = async () => {
    if (loading) return;

    const newEmail = email.trim().toLowerCase();
    const localErrors: Errors = {
      email:
        validateEmail(newEmail) ??
        (newEmail === currentEmail.toLowerCase() ? 'Ese ya es tu correo' : undefined),
      current: password ? undefined : PASSWORD_MESSAGES.required,
    };
    setErrors(localErrors);
    setGeneralError('');
    if (localErrors.email || localErrors.current) return;

    setLoading(true);
    try {
      await api('POST', '/auth/change-email', { new_email: newEmail, current_password: password });
      setEmail('');
      setPassword('');
      router.dismissTo({ pathname: '/profile', params: { notice: 'email-change-sent' } } as Href);
    } catch (error) {
      // Ya no hay 409 si el correo es de otra cuenta (H51): el backend responde igual que si
      // hubiera mandado el enlace, para no revelar qué correos tienen cuenta
      const { fields, general } = describeApiError(
        error,
        'No se ha podido cambiar el correo. Inténtalo más tarde.',
      );
      const lines = (general ?? '').split('\n').filter(Boolean);
      const emailLine = lines.find((line) => EMAIL_MESSAGES.has(line));
      setErrors({ current: fields.current, email: emailLine });
      setGeneralError(lines.filter((line) => line !== emailLine).join('\n'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <PasswordScreen
      backLabel="Mi cuenta"
      onBack={goBack}
      title="Cambiar correo"
      subtitle={
        currentEmail
          ? `Ahora entras con ${currentEmail}. Te mandaremos un enlace al correo nuevo para confirmarlo.`
          : 'Te mandaremos un enlace al correo nuevo para confirmarlo.'
      }
      tip="Hasta que pulses el enlace, sigues entrando con tu correo actual."
      error={generalError}
      submitLabel="Enviar enlace"
      onSubmit={submit}
      loading={loading}
      onCancel={goBack}>
      {pending ? (
        <View style={styles.pending}>
          <Text style={styles.pendingText}>
            {`Tienes un cambio pendiente a ${pending.new_email}. El enlace vale hasta el ${linkExpiry(pending.expires_at, language)}. Si pides otro, el anterior deja de valer.`}
          </Text>
          <HoverPressable
            accessibilityRole="button"
            onPress={() => void cancelPending()}
            disabled={cancelling}
            aria-busy={cancelling}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
            {cancelling ? (
              <LoadingIndicator color={C.text} />
            ) : (
              <Text style={styles.cancelText}>Cancelar cambio</Text>
            )}
          </HoverPressable>
        </View>
      ) : cancelNotice ? (
        <Text style={styles.pendingText} accessibilityLiveRegion="polite">
          {cancelNotice}
        </Text>
      ) : null}
      <EmailField
        label="Correo nuevo"
        placeholder="Introduce tu correo nuevo"
        value={email}
        onChangeText={edit('email', setEmail)}
        error={errors.email}
        editable={!loading}
        returnKeyType="next"
      />
      <PasswordField
        kind="current"
        label="Contraseña actual"
        placeholder="Para confirmar que eres tú"
        value={password}
        onChangeText={edit('current', setPassword)}
        error={errors.current}
        editable={!loading}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
    </PasswordScreen>
  );
}

const styles = StyleSheet.create({
  pending: {
    gap: 12,
    padding: 16,
    borderRadius: 20,
    backgroundColor: C.surface,
  },
  pendingText: { fontFamily: 'Aspekta', fontSize: 14, lineHeight: 20, color: C.textSecondary },
  cancel: {
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  cancelText: { fontFamily: 'Aspekta', fontSize: 15, fontWeight: '600', color: C.text },
  pressed: { opacity: 0.75 },
});
