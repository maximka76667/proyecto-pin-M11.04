import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { BottomSheet } from '@/components/bottom-sheet';
import { FieldInput, FieldLabel, FormError, FormHeader } from '@/components/form-kit';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';

const FONT = 'Aspekta';

// M11 · Eliminar mi cuenta. Se pide la contraseña, o escribir ELIMINAR en las cuentas que solo
// entran con Google. El backend borra lo personal y deja «Usuario eliminado» en los gastos y
// turnos antiguos de la casa (DELETE /users/me). Quien sigue en una casa sale antes de ella con
// las reglas de «Abandonar la casa» (sin cuentas pendientes; el admin da antes su rol). Se abre
// desde Perfil y, sin casa, desde /household
export function DeleteAccountSheet({
  visible,
  hasPassword,
  householdName = null,
  onClose,
  onDeleted,
}: {
  visible: boolean;
  hasPassword: boolean;
  /** La casa en la que vive, si vive en una: al eliminar la cuenta sale de ella */
  householdName?: string | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const close = () => {
    if (deleting) return;
    setValue('');
    setError('');
    onClose();
  };

  const confirm = async () => {
    if (!value.trim()) {
      setError(hasPassword ? 'Escribe tu contraseña' : 'Escribe ELIMINAR para confirmar');
      return;
    }
    setDeleting(true);
    setError('');
    try {
      await api('DELETE', '/users/me', hasPassword ? { password: value } : { confirm: value });
      setValue('');
      onDeleted();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <BottomSheet visible={visible} onClose={close} label="Eliminar mi cuenta" keyboard>
      <View style={styles.body}>
        <FormHeader
          eyebrow="CUENTA"
          title="Eliminar mi cuenta"
          onClose={close}
          disabled={deleting}
        />
        {householdName ? (
          <Text style={styles.text}>
            {`Saldrás de «${householdName}», como al abandonarla: no puedes tener cuentas pendientes con nadie y, si eres el administrador y hay más gente, antes tienes que dar tu rol.`}
          </Text>
        ) : null}
        <Text style={styles.text}>
          Se borran tu correo, tu foto, tus sesiones, tus avisos, tu calendario y tus notas. En los
          gastos y turnos antiguos de la casa saldrás como «Usuario eliminado». No se puede
          deshacer.
        </Text>
        <View style={styles.field}>
          <FieldLabel>{hasPassword ? 'Contraseña' : 'Escribe ELIMINAR'}</FieldLabel>
          <FieldInput
            value={value}
            onChangeText={(text) => {
              setValue(text);
              if (error) setError('');
            }}
            secureTextEntry={hasPassword}
            autoCapitalize={hasPassword ? 'none' : 'characters'}
            autoComplete={hasPassword ? 'current-password' : 'off'}
            accessibilityLabel={hasPassword ? 'Contraseña' : 'Escribe ELIMINAR para confirmar'}
            placeholder={hasPassword ? 'Tu contraseña actual' : 'ELIMINAR'}
            onSubmitEditing={() => void confirm()}
          />
        </View>
        <FormError>{error}</FormError>
        <HoverPressable
          accessibilityRole="button"
          onPress={() => void confirm()}
          disabled={deleting}
          aria-busy={deleting}
          style={({ pressed }) => [styles.danger, pressed && styles.pressed]}>
          {deleting ? (
            <LoadingIndicator color={C.error} />
          ) : (
            <Text style={styles.dangerText}>Eliminar mi cuenta</Text>
          )}
        </HoverPressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // BottomSheet no pone relleno: el margen lo da cada hoja (igual que el formulario de tareas)
  body: { gap: 16, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28 },
  text: { fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.textSecondary },
  field: { gap: 8 },
  danger: {
    minHeight: 48,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.dangerMuted,
  },
  dangerText: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.error },
  pressed: { opacity: 0.75 },
});
