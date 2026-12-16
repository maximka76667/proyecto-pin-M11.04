import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { ReactNode, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInputProps, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text, TextInput } from '@/components/localized-ui';
import { ExpensePalette } from '@/constants/expense-palette';
import { api, errorMessage, hasAuthToken, setAuthToken } from '@/lib/api';
import { clearVerifier, exchangeCode, readVerifier, saveVerifier } from '@/lib/auth-exchange';
import { translateText } from '@/lib/i18n';
import { reiniciarPush } from '@/lib/push';
import {
  HOUSEHOLD_NAME_MESSAGE,
  isValidHouseholdName,
  normalizeHouseholdName,
} from '@/lib/household-name';
import { extractInviteCode } from '@/lib/invite-code';
import {
  PASSWORD_HINT,
  PASSWORD_MESSAGES,
  validateEmail,
  validateNewPassword,
} from '@/lib/password-policy';

// Mismos colores, fuente y tamaños que la vista de Gastos (diseño de JOMIS)
const C = ExpensePalette;
const FONT = 'Aspekta';

type Mode = 'login' | 'register';
type HouseMode = 'create' | 'join';
type AuthField = 'name' | 'email' | 'password' | 'householdName' | 'address' | 'inviteCode';
type AuthErrors = Partial<Record<AuthField, string>>;

// PA-1014.05: se valida antes de enviar para no llamar a la API con datos que va a rechazar.
// En el login la contraseña solo es obligatoria, para no dejar fuera contraseñas antiguas
function validateAuthForm(
  mode: Mode,
  houseMode: HouseMode,
  values: {
    name: string;
    email: string;
    password: string;
    householdName: string;
    address: string;
    inviteCode: string;
  },
) {
  const errors: AuthErrors = {};
  if (mode === 'register' && !values.name.trim()) errors.name = PASSWORD_MESSAGES.required;
  const emailError = validateEmail(values.email);
  if (emailError) errors.email = emailError;
  const passwordError =
    mode === 'register'
      ? validateNewPassword(values.password)
      : !values.password
        ? PASSWORD_MESSAGES.required
        : undefined;
  if (passwordError) errors.password = passwordError;
  if (mode === 'register' && houseMode === 'create') {
    if (!values.householdName.trim()) errors.householdName = PASSWORD_MESSAGES.required;
    else if (!isValidHouseholdName(values.householdName)) {
      errors.householdName = HOUSEHOLD_NAME_MESSAGE;
    }
    if (!values.address.trim()) errors.address = PASSWORD_MESSAGES.required;
  }
  if (mode === 'register' && houseMode === 'join' && !values.inviteCode.trim()) {
    errors.inviteCode = PASSWORD_MESSAGES.required;
  }
  return errors;
}

export default function Auth() {
  const params = useLocalSearchParams<{
    code?: string;
    google_error?: string;
    expired?: string;
    reset?: string;
    verified?: string;
    // La cuenta se acaba de eliminar (profile.tsx y household.tsx): sin esto se volvía al login
    // sin ningún mensaje y no quedaba claro si se había borrado
    deleted?: string;
    // Enlace de invitación abierto sin sesión (_layout.tsx lo trae aquí con su código)
    inviteCode?: string;
  }>();
  const invitedCode = params.inviteCode ? extractInviteCode(params.inviteCode) : '';
  // Con un enlace de invitación lo normal es no tener cuenta: se abre el registro para unirse
  const [mode, setMode] = useState<Mode>(invitedCode ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [houseMode, setHouseMode] = useState<HouseMode>(invitedCode ? 'join' : 'create');
  const [householdName, setHouseholdName] = useState('');
  const [address, setAddress] = useState('');
  const [inviteCode, setInviteCode] = useState(invitedCode);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<AuthErrors>({});
  const [loading, setLoading] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);

  // Al escribir en un campo desaparece su error
  const edit = (field: AuthField, setter: (value: string) => void) => (value: string) => {
    setter(value);
    if (fieldErrors[field]) setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setFieldErrors({});
    setVerificationPending(false);
  };

  // Vuelta del enlace del correo (?code=…&verified=1) o de Google en la web (?code=…): la URL solo
  // trae un código, que se canjea por la sesión con el verifier guardado al empezar. Sin verifier
  // (enlace abierto en otro dispositivo) se queda en esta pantalla con el aviso de «verificado»
  const code = params.code;
  const fromEmail = Boolean(params.verified);
  useEffect(() => {
    if (params.google_error) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacciona a un parámetro de la URL
      setError('No se pudo conectar con Google.');
      return;
    }
    if (!code) return;
    let cancelled = false;
    void (async () => {
      const kind = fromEmail ? 'register' : 'google';
      const verifier = await readVerifier(kind);
      if (!verifier) {
        if (!fromEmail && !cancelled)
          setError('No se pudo conectar con Google. Vuelve a intentarlo.');
        router.setParams({ code: undefined });
        return;
      }
      setLoading(true);
      try {
        const result = await exchangeCode(code, verifier);
        if (cancelled) return;
        void clearVerifier(kind);
        // Ya había otra sesión en este dispositivo (el layout deja llegar aquí el código aunque la
        // haya, F1): el push se vuelve a registrar y pasa a la cuenta nueva
        if (hasAuthToken()) reiniciarPush();
        setAuthToken(result.token);
        if (result.household?.status === 'failed') {
          // Se registró para unirse, pero el código ya no lleva a ninguna casa: directo a unirse con
          // el aviso. Si fuera a Inicio, el tutorial se pondría delante y el aviso se perdería, y
          // acabaría en «Crear» sin saber por qué. El tutorial sale después, al entrar en la casa
          router.replace({
            pathname: '/household',
            params: { mode: 'join', householdSetupFailed: '1' },
          });
        } else if (fromEmail) {
          router.replace({ pathname: '/', params: { verified: '1' } });
        } else {
          router.replace('/');
        }
      } catch (e) {
        if (cancelled) return;
        // El email ya está confirmado aunque el canje falle (p. ej. caducado): basta con entrar
        if (!fromEmail) setError(errorMessage(e));
        router.setParams({ code: undefined });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, fromEmail, params.google_error]);

  const submit = async () => {
    const errors = validateAuthForm(mode, houseMode, {
      name,
      email,
      password,
      householdName,
      address,
      inviteCode,
    });
    setFieldErrors(errors);
    setError('');
    if (Object.values(errors).some(Boolean)) return;
    setLoading(true);
    try {
      const result = await api('POST', `/auth/${mode}`, {
        email: email.trim(),
        password,
        ...(mode === 'register' ? { full_name: name.trim() } : {}),
        ...(mode === 'register'
          ? {
              household_mode: houseMode,
              ...(houseMode === 'create'
                ? {
                    household_name: normalizeHouseholdName(householdName),
                    household_address: address.trim(),
                  }
                : // Vale pegar el enlace de invitación entero: se envía solo su código
                  { invite_code: extractInviteCode(inviteCode) }),
            }
          : {}),
      });
      if (mode === 'register') {
        // La respuesta es la misma tenga o no cuenta ese correo (no se revela cuáles existen).
        // El verifier sirve para entrar directamente al pulsar el enlace en este dispositivo
        if (typeof result?.verifier === 'string') await saveVerifier('register', result.verifier);
        setVerificationPending(true);
      } else {
        setAuthToken(result.token);
        // Llegó con un enlace de invitación pero ya tenía cuenta: a unirse con el código puesto.
        // Si ya vive en una casa, el layout le lleva a Inicio
        router.replace(
          invitedCode
            ? { pathname: '/household', params: { mode: 'join', inviteCode: invitedCode } }
            : '/',
        );
      }
    } catch (e) {
      const message = errorMessage(e);
      // Sin el enlace (caducado a las 24 h o perdido) no había forma de pedir otro (H50):
      // volver a registrarse con el mismo correo manda uno nuevo. Se mira el mensaje del
      // servidor, en español, antes de traducirlo
      const sinConfirmar =
        e instanceof Error && e.message.startsWith('Tienes que confirmar tu email');
      setError(
        sinConfirmar
          ? `${message}. ${translateText('Si no encuentras el enlace o ha caducado, vuelve a registrarte con el mismo correo y te mandaremos otro.')}`
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const callbackUri = Linking.createURL('auth/google/callback');
      const result = await api(
        'GET',
        `/auth/google/start?callback_uri=${encodeURIComponent(
          Platform.OS === 'web' ? `${window.location.origin}/auth` : callbackUri,
        )}`,
      );
      if (Platform.OS === 'web') {
        // La página se va a Google y vuelve a /auth?code=…: el efecto de arriba hace el canje
        await saveVerifier('google', result.verifier);
        window.location.assign(result.url);
      } else {
        const browserResult = await WebBrowser.openAuthSessionAsync(result.url, callbackUri);
        if (browserResult.type !== 'success') {
          setError('La conexión con Google se ha cancelado.');
          return;
        }
        const returnedCode = new URL(browserResult.url).searchParams.get('code');
        if (!returnedCode) {
          setError('Google no devolvió una sesión válida.');
          return;
        }
        const session = await exchangeCode(returnedCode, result.verifier);
        setAuthToken(session.token);
        router.replace('/');
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const isLogin = mode === 'login';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {isLogin ? (
          <>
            <View style={styles.brand}>
              <HouseLogo />
              <Text style={styles.brandText}>JOMIS</Text>
            </View>
            <Text style={styles.eyebrow}>Tu hogar, en buenas manos</Text>
            <Text style={styles.title} accessibilityRole="header">
              HOLA DE NUEVO
            </Text>
            <Text style={styles.subtitle}>Inicia sesión para volver a tu JOM</Text>
          </>
        ) : (
          <>
            <Text style={[styles.title, styles.registerTitle]} accessibilityRole="header">
              REGISTRO
            </Text>
            <Text style={styles.subtitle}>Empieza a compartir tu JOM</Text>
          </>
        )}

        {verificationPending ||
        params.expired ||
        params.reset ||
        params.verified ||
        params.deleted ? (
          <View style={styles.notices}>
            {verificationPending ? (
              <Notice tone="success" icon="email-check-outline">
                Confirma tu email. Te hemos enviado un enlace a {email}. Al verificarlo,{' '}
                {houseMode === 'create' ? 'se creará tu JOM' : 'te unirás a la JOM con ese código'}
                .
              </Notice>
            ) : null}
            {/* PA-1015.02: llega aquí cuando el backend rechaza el token (p. ej. contraseña cambiada en otro dispositivo) */}
            {params.expired ? (
              <Notice tone="error" icon="clock-alert-outline">
                Tu sesión ha caducado. Vuelve a iniciar sesión
              </Notice>
            ) : null}
            {params.reset ? (
              <Notice tone="success" icon="shield-check-outline">
                Contraseña restablecida. Inicia sesión con tu nueva contraseña.
              </Notice>
            ) : null}
            {params.deleted ? (
              <Notice tone="success" icon="account-remove-outline">
                Tu cuenta se ha eliminado. Tus datos ya no están en JOMIS.
              </Notice>
            ) : null}
            {params.verified ? (
              <Notice tone="success" icon="email-check-outline">
                Email verificado correctamente. Ya puedes entrar en tu JOM.
              </Notice>
            ) : null}
          </View>
        ) : null}

        {!verificationPending ? (
          <>
            {isLogin ? (
              <Toggle
                options={[
                  { value: 'login', label: 'Iniciar sesión' },
                  { value: 'register', label: 'Registrarme' },
                ]}
                value={mode}
                onChange={switchMode}
              />
            ) : (
              <Toggle
                options={[
                  { value: 'create', label: 'Crea una JOM' },
                  { value: 'join', label: 'Únete a una JOM' },
                ]}
                value={houseMode}
                onChange={(value) => {
                  setHouseMode(value);
                  setError('');
                  setFieldErrors({});
                }}
              />
            )}

            <View style={styles.form}>
              {!isLogin && houseMode === 'join' ? (
                <AuthInput
                  label="Código de invitación"
                  placeholder="Pega aquí el código"
                  value={inviteCode}
                  onChangeText={edit('inviteCode', setInviteCode)}
                  error={fieldErrors.inviteCode}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              ) : null}
              {!isLogin ? (
                <AuthInput
                  label="Nombre de Usuario"
                  placeholder="Tu nombre"
                  value={name}
                  onChangeText={edit('name', setName)}
                  error={fieldErrors.name}
                  maxLength={50}
                  autoComplete="name"
                  textContentType="name"
                />
              ) : null}
              <AuthInput
                label="Email"
                placeholder="tu@email.com"
                value={email}
                onChangeText={edit('email', setEmail)}
                error={fieldErrors.email}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
              />
              <AuthInput
                label="Contraseña"
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChangeText={edit('password', setPassword)}
                error={fieldErrors.password}
                hint={isLogin ? undefined : PASSWORD_HINT}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                textContentType={isLogin ? 'password' : 'newPassword'}
                returnKeyType={isLogin ? 'go' : 'next'}
                onSubmitEditing={isLogin ? () => void submit() : undefined}
              />
              {!isLogin && houseMode === 'create' ? (
                <>
                  <AuthInput
                    label="Nombre de tu JOM"
                    placeholder="p. ej. Piso Valencia"
                    value={householdName}
                    onChangeText={edit('householdName', setHouseholdName)}
                    error={fieldErrors.householdName}
                    autoCorrect={false}
                  />
                  <AuthInput
                    label="Dirección"
                    placeholder="Calle, número y ciudad"
                    value={address}
                    onChangeText={edit('address', setAddress)}
                    error={fieldErrors.address}
                    autoComplete="street-address"
                    textContentType="fullStreetAddress"
                  />
                </>
              ) : null}
              {isLogin ? (
                <Pressable
                  onPress={() => router.push('/forgot-password' as Href)}
                  disabled={loading}
                  hitSlop={8}
                  accessibilityRole="link"
                  style={styles.forgot}>
                  <Text style={styles.linkText}>¿Has olvidado tu contraseña?</Text>
                </Pressable>
              ) : null}
            </View>

            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <PillButton
                title={
                  isLogin ? 'Entrar' : houseMode === 'create' ? 'Crea tu JOM' : 'Únete a tu JOM'
                }
                onPress={submit}
                loading={loading}
              />
              {/* M11: lo que se guarda y cómo borrarlo, antes de crear la cuenta */}
              <Pressable
                onPress={() => router.push('/privacy' as Href)}
                disabled={loading}
                hitSlop={8}
                accessibilityRole="link"
                style={styles.privacy}>
                <Text style={styles.linkText}>
                  {isLogin
                    ? 'Política de privacidad'
                    : 'Al registrarte, confirmas que has leído la política de privacidad'}
                </Text>
              </Pressable>
              {isLogin ? (
                <>
                  <View style={styles.divider}>
                    <View style={styles.line} />
                    <Text style={styles.or}>o</Text>
                    <View style={styles.line} />
                  </View>
                  <PillButton
                    title="Continuar con Google"
                    icon="google"
                    variant="secondary"
                    onPress={googleLogin}
                    disabled={loading}
                  />
                </>
              ) : null}
            </View>
          </>
        ) : null}

        <Pressable
          onPress={() => switchMode(isLogin ? 'register' : 'login')}
          disabled={loading}
          hitSlop={8}
          accessibilityRole="link"
          style={styles.footer}>
          <Text style={styles.footerText}>
            {isLogin ? '¿No tienes cuenta? ' : '¿Ya tienes cuenta? '}
            <Text style={styles.footerLink}>{isLogin ? 'Regístrate aquí' : 'Inicia sesión'}</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

// Logo de la casa de la pantalla de bienvenida de JOMIS
function HouseLogo() {
  return (
    <Svg width={30} height={27} viewBox="-10 -10 175 158">
      <Path
        d="M0 73 L94 0 L155 48 V138 H0 Z"
        fill="none"
        stroke={C.text}
        strokeWidth={18}
        strokeLinejoin="miter"
      />
    </Svg>
  );
}

// Selector de dos opciones en píldora: la elegida en lima y la otra en gris
function Toggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.toggle} accessibilityRole="tablist">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            aria-selected={selected}
            style={[styles.toggleOption, selected && styles.toggleOptionSelected]}>
            <Text style={styles.toggleText}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// Campo con etiqueta encima y su error (o ayuda) debajo. Con "secure" lleva el ojo para ver la contraseña
function AuthInput({
  label,
  error,
  hint,
  secure = false,
  onFocus,
  onBlur,
  ...inputProps
}: { label: string; error?: string; hint?: string; secure?: boolean } & TextInputProps) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputBox,
          focused && styles.inputBoxFocused,
          error ? styles.inputBoxError : null,
        ]}>
        <TextInput
          placeholderTextColor={C.border}
          accessibilityLabel={label}
          {...inputProps}
          secureTextEntry={secure && !visible}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={styles.input}
        />
        {secure ? (
          <Pressable
            onPress={() => setVisible((current) => !current)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            style={styles.eye}>
            <MaterialCommunityIcons
              name={visible ? 'eye-outline' : 'eye-off-outline'}
              size={20}
              color={C.secondary}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

// Botón píldora de JOMIS: lima (principal) o gris oscuro (secundario)
function PillButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  icon,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={loading || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: loading || disabled }}
      aria-busy={loading}
      style={({ pressed }) => [
        styles.pill,
        primary ? styles.pillPrimary : styles.pillSecondary,
        pressed && styles.pressed,
      ]}>
      {loading ? (
        <LoadingIndicator size="small" color={primary ? C.onPrimary : C.text} />
      ) : (
        <>
          {icon ? (
            <MaterialCommunityIcons name={icon} size={16} color={primary ? C.onPrimary : C.text} />
          ) : null}
          <Text style={[styles.pillText, { color: primary ? C.onPrimary : C.text }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: 'success' | 'error';
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  children: ReactNode;
}) {
  const color = tone === 'success' ? C.accent : C.error;
  return (
    <View style={[styles.notice, { borderColor: color }]} accessibilityLiveRegion="polite">
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <Text style={styles.noticeText}>{children}</Text>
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
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 32,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 32 },
  brandText: {
    fontFamily: FONT,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: C.text,
  },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 20,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: C.secondary,
    marginBottom: 4,
  },
  // Título y subtítulo: los mismos valores que GASTOS en transactions/index.tsx
  title: {
    fontFamily: FONT,
    fontSize: 50,
    lineHeight: 56,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  registerTitle: { marginTop: 32 },
  subtitle: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  notices: { gap: 10, marginTop: 24 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderRadius: 20,
    backgroundColor: C.surface,
  },
  noticeText: { flex: 1, fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text },
  toggle: {
    flexDirection: 'row',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 290,
    height: 35,
    marginTop: 40,
    borderRadius: 18,
    backgroundColor: C.border,
  },
  toggleOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  toggleOptionSelected: { backgroundColor: C.accent },
  toggleText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.onPrimary,
  },
  form: { gap: 22, marginTop: 40 },
  field: { gap: 10 },
  label: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 20,
    color: C.text,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 22,
    backgroundColor: C.surface,
    // El <input> es rectangular: recortado a la píldora, no tapa las esquinas del borde (sobre todo
    // con el autorrelleno del navegador, lib/web-autofill.ts)
    overflow: 'hidden',
  },
  inputBoxFocused: { borderColor: C.accent },
  inputBoxError: { borderColor: C.error },
  input: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    fontFamily: FONT,
    fontSize: 16,
    color: C.text,
    // En web el navegador pinta su contorno rectangular al enfocar el <input>; el foco ya
    // se ve en el borde lima de inputBox. Con solo outlineWidth: 0 Chromium lo sigue pintando
    outlineStyle: 'solid',
    outlineWidth: 0,
  },
  eye: { paddingHorizontal: 14, alignSelf: 'stretch', justifyContent: 'center' },
  fieldError: { fontFamily: FONT, fontSize: 13, lineHeight: 18, color: C.error },
  fieldHint: { fontFamily: FONT, fontSize: 12, lineHeight: 18, color: C.secondary },
  forgot: { alignSelf: 'flex-end', marginTop: -8 },
  linkText: { fontFamily: FONT, fontSize: 12, fontWeight: '400', lineHeight: 22, color: C.text },
  privacy: { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
  error: {
    fontFamily: FONT,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: C.error,
    marginTop: 20,
  },
  actions: { alignItems: 'center', gap: 20, marginTop: 40 },
  // Botón píldora: los mismos valores que "Escanear ticket" en Gastos
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 34,
    minWidth: 142,
    paddingHorizontal: 17,
    borderRadius: 20,
    borderWidth: 1,
  },
  pillPrimary: { backgroundColor: C.accent, borderColor: C.buttonBorder },
  pillSecondary: { backgroundColor: C.surface, borderColor: C.border },
  pillText: { fontFamily: FONT, fontSize: 12, fontWeight: '300', lineHeight: 24 },
  pressed: { opacity: 0.78 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
  line: { flex: 1, height: 1, backgroundColor: C.segment },
  or: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  footer: { alignSelf: 'center', marginTop: 32 },
  footerText: { fontFamily: FONT, fontSize: 13, lineHeight: 20, color: C.secondary },
  footerLink: { fontFamily: FONT, fontWeight: '600', color: C.text },
});
