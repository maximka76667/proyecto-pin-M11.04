import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Modal, Pressable, Text, TextInput } from '@/components/localized-ui';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';

const FONT = 'Aspekta';
// Lo mismo que pide el servidor y la pantalla de verificación
const MIN_REASON = 3;
const MAX_REASON = 200;

type Props = {
  visible: boolean;
  // La tarea que se rechaza y de quién es
  title: string;
  owner: string;
  // Mientras se envía
  loading: boolean;
  // Lo que ha devuelto el servidor si ha fallado: se queda abierto para no perder lo escrito
  error: string;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

// Pide el motivo antes de rechazar una tarea. Quien lo usa le pone una `key` distinta por tarea,
// para que el texto empiece vacío cada vez
export function RejectModal({ visible, title, owner, loading, error, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const valid = reason.trim().length >= MIN_REASON;

  return (
    // aria-label: el nombre del diálogo para el lector de pantalla, el mismo que su título; sin él
    // solo anuncia «diálogo» (RNF-02, hallazgo 19)
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      aria-label="Rechazar tarea">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title}>Rechazar tarea</Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {`«${title}» de ${owner}`}
          </Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="¿Por qué la rechazas?"
            placeholderTextColor={C.secondary}
            accessibilityLabel="Motivo del rechazo"
            multiline
            maxLength={MAX_REASON}
            autoFocus
            editable={!loading}
            style={styles.input}
          />
          <Text style={styles.hint}>
            {owner
              ? `Mínimo ${MIN_REASON} caracteres. ${owner} recibirá tu motivo.`
              : `Mínimo ${MIN_REASON} caracteres.`}
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={loading}
              onPress={onCancel}
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !valid || loading }}
              aria-busy={loading}
              disabled={!valid || loading}
              onPress={() => onConfirm(reason.trim())}
              style={({ pressed }) => [
                styles.button,
                styles.confirm,
                (!valid || loading) && styles.disabled,
                pressed && styles.pressed,
              ]}>
              {loading ? (
                <View style={styles.loading}>
                  <ActivityIndicator size="small" color={C.onPrimary} />
                  <Text style={styles.confirmText}>Rechazando…</Text>
                </View>
              ) : (
                <Text style={styles.confirmText}>Rechazar</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Overlay.backdrop,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    gap: 12,
    padding: 22,
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  title: { fontFamily: FONT, fontSize: 22, fontWeight: '600', color: C.text },
  subtitle: { fontFamily: FONT, fontSize: 14, fontWeight: '300', color: C.secondary },
  input: {
    minHeight: 96,
    padding: 14,
    borderRadius: 16,
    fontFamily: FONT,
    fontSize: 15,
    color: C.text,
    textAlignVertical: 'top',
    backgroundColor: C.background,
  },
  hint: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  error: { fontFamily: FONT, fontSize: 13, color: C.error },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  button: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 23,
  },
  cancel: { backgroundColor: C.segment },
  cancelText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  confirm: { backgroundColor: C.error },
  confirmText: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.onPrimary },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
});
