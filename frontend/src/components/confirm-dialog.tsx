import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, StyleSheet, View } from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';

import { Palette } from '@/constants/onboarding';
import { Pressable, Text } from '@/components/localized-ui';

type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  onCancel: () => void;
  onConfirm: () => void;
  // 'danger' (rojo, por defecto) para lo que no se deshace; 'primary' (verde) para el resto
  tone?: 'danger' | 'primary';
  // Mientras se envía: rueda en el botón y los dos botones desactivados
  loading?: boolean;
};

// Confirmación genérica con el mismo aspecto que DeleteChoreDialog (p. ej. cerrar sesión)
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
}: ConfirmDialogProps) {
  const primary = tone === 'primary';
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.dialog} accessibilityRole="alert">
          <View style={[styles.icon, primary && styles.iconPrimary]}>
            <MaterialCommunityIcons
              name={icon}
              size={24}
              color={primary ? Palette.primary : Palette.error}
            />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading }}
              style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading, busy: loading }}
              style={[styles.confirmButton, primary && styles.confirmPrimary]}>
              {loading ? (
                <LoadingIndicator color={Palette.onPrimary} />
              ) : (
                <Text style={styles.confirmText}>{confirmLabel}</Text>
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
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(31,42,36,0.45)',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    gap: 12,
    padding: 24,
    borderRadius: 22,
    backgroundColor: Palette.background,
  },
  icon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: '#FBE9E7',
  },
  iconPrimary: { backgroundColor: Palette.mint },
  title: { fontSize: 22, fontWeight: '800', color: Palette.text },
  message: { fontSize: 15, lineHeight: 22, color: Palette.textSecondary },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: Palette.segment,
  },
  cancelText: { fontSize: 15, fontWeight: '800', color: Palette.text },
  confirmButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: Palette.error,
  },
  confirmPrimary: { backgroundColor: Palette.primary },
  confirmText: { fontSize: 15, fontWeight: '800', color: Palette.onPrimary },
});
