import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';

import { EmailField, PasswordField } from '@/components/password-field';
import { PasswordScreen } from '@/components/password-screen';
import { api, ApiError, hasAuthToken } from '@/lib/api';
import { describeApiError, PASSWORD_MESSAGES, validateEmail } from '@/lib/password-policy';

type Errors = { email?: string; current?: string };

// Mensajes de la API que van bajo el campo del correo (backend/src/auth/email-change)
const EMAIL_MESSAGES = new Set([
  'Introduce un correo electrónico válido',
  'El correo electrónico no puede superar los 254 caracteres',
  'Ese ya es tu correo',
  'Este correo electrónico ya está en uso',
]);

// "Cambiar correo" desde Mi cuenta. El correo no cambia aquí: se manda un enlace a la dirección
// nueva y cambia al pulsarlo. Hasta entonces se sigue entrando con el actual
export default function ChangeEmailScreen() {
  const [currentEmail, setCurrentEmail] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);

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
      return () => {
        active = false;
      };
    }, []),
  );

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
      // 409: el correo ya es de otra cuenta. Va bajo su campo, como los demás errores del correo
      if (error instanceof ApiError && error.status === 409) {
        setErrors({ email: error.message });
        return;
      }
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
