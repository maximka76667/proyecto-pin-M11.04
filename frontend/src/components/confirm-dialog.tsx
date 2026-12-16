import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Modal, Pressable, Text } from '@/components/localized-ui';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';

const FONT = 'Aspekta';

type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onCancel: () => void;
  onConfirm: () => void;
  // 'danger' (granate, por defecto) para lo que no se deshace; 'primary' (lima) para el resto
  tone?: 'danger' | 'primary';
  // Mientras se envía: rueda en el botón y los dos botones desactivados
  loading?: boolean;
  // Por qué no se ha podido hacer, dentro del diálogo. Un toast de la pantalla se pinta debajo del
  // Modal y no se veía (auditoría del 16-12: borrar un gasto en Dinero fallaba sin aviso visible)
  error?: string;
};

// Confirmación genérica (cerrar sesión, abandonar la casa…) con el diseño oscuro de la app: la
// misma tarjeta de abajo que los diálogos de Inicio
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  icon,
  onCancel,
  onConfirm,
  tone = 'danger',
  loading = false,
  error,
}: ConfirmDialogProps) {
  const primary = tone === 'primary';
  const onConfirmColor = primary ? C.onPrimary : C.text;
  return (
    // aria-label: el nombre del diálogo para el lector de pantalla (RNF-02)
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      aria-label={title}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert" accessibilityViewIsModal>
          <View style={[styles.icon, primary && styles.iconPrimary]}>
            <MaterialCommunityIcons name={icon} size={24} color={onConfirmColor} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          {error ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading }}
              style={({ pressed }) => [styles.button, styles.cancel, pressed && styles.pressed]}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading }}
              aria-busy={loading}
              style={({ pressed }) => [
                styles.button,
                primary ? styles.confirmPrimary : styles.confirmDanger,
                pressed && styles.pressed,
              ]}>
              {loading ? (
                <LoadingIndicator color={onConfirmColor} />
              ) : (
                <Text style={[styles.confirmText, { color: onConfirmColor }]}>
                  {confirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
    backgroundColor: Overlay.backdrop,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    gap: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 24,
    backgroundColor: C.surface,
  },
  icon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: C.dangerMuted,
  },
  iconPrimary: { backgroundColor: C.accent },
  title: { fontFamily: FONT, fontSize: 20, fontWeight: '600', color: C.text },
  message: { fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.secondary },
  error: { fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.error },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  button: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 23,
  },
  cancel: { backgroundColor: C.segment },
  cancelText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  confirmDanger: { backgroundColor: C.dangerMuted },
  confirmPrimary: { backgroundColor: C.accent },
  confirmText: { fontFamily: FONT, fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.75 },
});
