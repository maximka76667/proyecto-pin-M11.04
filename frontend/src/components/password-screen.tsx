import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { Theme } from '@/constants/theme';

const FONT = 'Aspekta';

type PasswordScreenProps = {
  backLabel: string;
  onBack: () => void;
  title: string;
  subtitle: string;
  children: ReactNode;
  tip?: string;
  // Mensaje que no pertenece a ningún campo (sin conexión, demasiados intentos…)
  error?: string;
  submitLabel: string;
  onSubmit: () => void;
  loading: boolean;
  onCancel: () => void;
  // Enlaces extra bajo los campos (p. ej. "Reenviar código")
  extra?: ReactNode;
};

// Armazón común de "Cambiar contraseña" desde Mi cuenta y de la recuperación desde el login, con
// el diseño oscuro de JOMIS: la vuelta como en Miembros y los campos, el aviso y el botón lima
// como en el login (auth.tsx)
export function PasswordScreen({
  backLabel,
  onBack,
  title,
  subtitle,
  children,
  tip = 'Elige una contraseña que no uses en otras cuentas.',
  error,
  submitLabel,
  onSubmit,
  loading,
  onCancel,
  extra,
}: PasswordScreenProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.backRow}>
            <Pressable
              onPress={onBack}
              disabled={loading}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Volver a ${backLabel}`}
              style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
              <MaterialCommunityIcons name="chevron-left" size={22} color={C.text} />
            </Pressable>
            <Text style={styles.backLabel}>{backLabel}</Text>
          </View>

          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.form}>{children}</View>

          {tip ? (
            <View style={styles.tip}>
              <MaterialCommunityIcons name="shield-check-outline" size={20} color={C.accent} />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ) : null}

          {extra}

          <View style={styles.footer}>
            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}
            <Pressable
              onPress={onSubmit}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading }}
              aria-busy={loading}
              style={({ pressed }) => [styles.submit, (pressed || loading) && styles.pressed]}>
              {loading ? (
                <LoadingIndicator color={C.onPrimary} />
              ) : (
                <Text style={styles.submitText}>{submitLabel}</Text>
              )}
            </Pressable>
            <Pressable
              onPress={onCancel}
              disabled={loading}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 32,
    gap: 24,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.roundButton,
  },
  backLabel: { fontFamily: FONT, fontSize: 15, color: C.secondary },
  header: { gap: 10 },
  // Los mismos valores que los títulos de Miembros y Perfil
  title: {
    fontFamily: FONT,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: { fontFamily: FONT, fontSize: 16, lineHeight: 22, color: C.secondary },
  form: { gap: 22 },
  // Mismo aspecto que los avisos del login (Notice en auth.tsx)
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: C.accent,
    borderRadius: 20,
    backgroundColor: C.surface,
  },
  tipText: { flex: 1, fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text },
  footer: { marginTop: 'auto', gap: 8, paddingTop: 8 },
  error: {
    fontFamily: FONT,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: C.error,
    marginBottom: 6,
  },
  submit: {
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.limeBorder,
    backgroundColor: C.accent,
  },
  submitText: { fontFamily: FONT, fontSize: 16, fontWeight: '600', color: C.onPrimary },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontFamily: FONT, fontSize: 15, color: C.secondary },
  pressed: { opacity: 0.8 },
});
