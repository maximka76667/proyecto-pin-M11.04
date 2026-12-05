import type { ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useSheetDrag } from '@/components/sheet-drag';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';

// La hoja inferior de toda la app (detalle de un gasto, de una tarea, añadir un gasto, el menú
// del perfil…). Pone lo que todas repiten:
// - el Modal con su nombre para el lector de pantalla (`label`; sin él solo anuncia «diálogo»)
// - el fondo, que es un botón «Cerrar» detrás de la hoja (no un pulsable que la envuelve: en iOS
//   VoiceOver leería toda la hoja de un tirón, RNF-02 hallazgos 27 y 31)
// - el asa, y cerrar arrastrando hacia abajo desde el asa y la cabecera (`header`)
// - con `keyboard`, la hoja sube con el teclado en iOS para no tapar los campos
// Lo de dentro (`children`) es cosa de cada hoja; `style` cambia el relleno o el fondo
export function BottomSheet({
  visible,
  onClose,
  label,
  header,
  children,
  style,
  keyboard = false,
  animationType = 'fade',
}: {
  visible: boolean;
  onClose: () => void;
  label: string;
  // Lo que va debajo del asa y también se arrastra (título, icono…)
  header?: ReactNode;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  animationType?: 'fade' | 'slide';
}) {
  const drag = useSheetDrag(visible, onClose);
  const content = (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      />
      <Animated.View
        style={[styles.sheet, style, { transform: [{ translateY: drag.translateY }] }]}
        accessibilityViewIsModal>
        <View {...drag.panHandlers}>
          {/* 44 de alto como mínimo, lo de un objetivo táctil (WCAG 2.5.8) */}
          <View style={styles.handleZone}>
            <View style={styles.handle} />
          </View>
          {header}
        </View>
        {children}
      </Animated.View>
    </>
  );
  return (
    <Modal
      visible={visible}
      transparent
      animationType={animationType}
      onRequestClose={onClose}
      aria-label={label}>
      {keyboard ? (
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.backdrop}>{content}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: Overlay.backdrop,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '90%',
    overflow: 'hidden',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: C.background,
  },
  handleZone: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  // Más grande que el asa típica, para verla y agarrarla mejor
  handle: { width: 56, height: 6, borderRadius: 999, backgroundColor: C.handle },
});
