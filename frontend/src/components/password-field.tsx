import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ReactNode, useState } from 'react';
import { StyleSheet, TextInputProps, View } from 'react-native';

import { Pressable, Text, TextInput } from '@/components/localized-ui';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { RESET_CODE_DIGITS } from '@/lib/password-policy';

const FONT = 'Aspekta';

type BaseProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  error?: string;
  // Texto de ayuda bajo el campo; si hay error se muestra el error en su lugar
  hint?: string;
  editable?: boolean;
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
};

// El borde se pone lima mientras se escribe en el campo, como en el login (AuthInput de auth.tsx)
function useFocus() {
  const [focused, setFocused] = useState(false);
  return {
    focused,
    focusProps: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
  };
}

// Campo de contraseña de la pantalla "Cambiar contraseña": oculto por defecto,
// con el ojo para ver lo escrito. "kind" indica al gestor de contraseñas del
// sistema si debe rellenar la guardada (current) o proponer una nueva (new)
export function PasswordField({ kind, ...props }: BaseProps & { kind: 'current' | 'new' }) {
  const [visible, setVisible] = useState(false);
  const { focused, focusProps } = useFocus();

  return (
    <FieldShell {...props} focused={focused}>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={C.border}
        editable={props.editable}
        returnKeyType={props.returnKeyType}
        onSubmitEditing={props.onSubmitEditing}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete={kind === 'current' ? 'current-password' : 'new-password'}
        textContentType={kind === 'current' ? 'password' : 'newPassword'}
        accessibilityLabel={props.label}
        {...focusProps}
        style={styles.input}
      />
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
    </FieldShell>
  );
}

// Código de 8 dígitos del email de recuperación. Visible: es de un solo uso y caduca. En lima y
// espaciado, como sale en el correo
export function CodeField(props: BaseProps) {
  const { focused, focusProps } = useFocus();

  return (
    <FieldShell {...props} focused={focused}>
      <TextInput
        value={props.value}
        onChangeText={(text) =>
          props.onChangeText(text.replace(/\D/g, '').slice(0, RESET_CODE_DIGITS))
        }
        placeholder={props.placeholder}
        placeholderTextColor={C.border}
        editable={props.editable}
        returnKeyType={props.returnKeyType}
        onSubmitEditing={props.onSubmitEditing}
        keyboardType="number-pad"
        maxLength={RESET_CODE_DIGITS}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        accessibilityLabel={props.label}
        {...focusProps}
        style={[styles.input, styles.code]}
      />
    </FieldShell>
  );
}

// Email del primer paso de la recuperación, con el mismo aspecto
export function EmailField(props: BaseProps) {
  const { focused, focusProps } = useFocus();

  return (
    <FieldShell {...props} focused={focused}>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        placeholderTextColor={C.border}
        editable={props.editable}
        returnKeyType={props.returnKeyType}
        onSubmitEditing={props.onSubmitEditing}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        accessibilityLabel={props.label}
        {...focusProps}
        style={styles.input}
      />
    </FieldShell>
  );
}

function FieldShell({
  label,
  error,
  hint,
  focused,
  children,
}: BaseProps & { focused: boolean; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, focused && styles.boxFocused, error ? styles.boxError : null]}>
        {children}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

// Los mismos valores que AuthInput en auth.tsx
const styles = StyleSheet.create({
  field: { gap: 10 },
  label: { fontFamily: FONT, fontSize: 16, fontWeight: '400', lineHeight: 20, color: C.text },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    // El <input> es rectangular: recortado a la píldora, no tapa las esquinas del borde (sobre todo
    // con el autorrelleno del navegador, lib/web-autofill.ts)
    overflow: 'hidden',
  },
  boxFocused: { borderColor: C.accent },
  boxError: { borderColor: C.error },
  input: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    fontFamily: FONT,
    fontSize: 16,
    color: C.text,
    // En web el navegador pinta su contorno rectangular al enfocar el <input>; el foco ya se ve en
    // el borde lima de box. Con solo outlineWidth: 0 Chromium lo sigue pintando (igual que auth.tsx)
    outlineStyle: 'solid',
    outlineWidth: 0,
  },
  code: { letterSpacing: 6, fontSize: 20, fontWeight: '600', color: C.accent },
  eye: { paddingHorizontal: 14, alignSelf: 'stretch', justifyContent: 'center' },
  hint: { fontFamily: FONT, fontSize: 12, lineHeight: 18, color: C.secondary },
  error: { fontFamily: FONT, fontSize: 13, lineHeight: 18, color: C.error },
});
