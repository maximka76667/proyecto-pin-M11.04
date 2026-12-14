import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Modal, Pressable, Text } from '@/components/localized-ui';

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

// Una acción de la hoja: icono, texto y flecha. `destructive` la pinta en rojo (eliminar, salir…)
export type SheetAction = {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

export function SheetActionRow({ icon, label, destructive, disabled, onPress }: SheetAction) {
  return (
    <Pressable
      accessibilityRole="button"
      // Solo el texto: sin él, el nombre empezaría por el carácter del icono, que no se puede leer
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <View style={[styles.actionIcon, destructive && styles.actionIconDanger]}>
        <MaterialCommunityIcons name={icon} size={20} color={destructive ? C.error : C.accent} />
      </View>
      <Text style={[styles.actionText, destructive && styles.actionTextDanger]}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={21} color={C.secondary} />
    </Pressable>
  );
}

// Título de una hoja sencilla (menús): la etiqueta pequeña, el título y una línea debajo
export function SheetTitle({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.titleBox}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

// El botón «Cerrar» de abajo de las hojas de detalle
export function SheetCloseButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
      <Text style={styles.closeText}>Cerrar</Text>
    </Pressable>
  );
}

const FONT = 'Aspekta';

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
  titleBox: { gap: 2, marginBottom: 12 },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: C.secondary,
  },
  title: { fontFamily: FONT, fontSize: 24, fontWeight: '500', color: C.text },
  subtitle: { fontFamily: FONT, fontSize: 14, color: C.textSecondary },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: C.surface,
  },
  actionIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: C.segment,
  },
  actionIconDanger: { backgroundColor: C.peach },
  actionText: { flex: 1, fontFamily: FONT, fontSize: 16, fontWeight: '700', color: C.text },
  actionTextDanger: { color: C.error },
  close: {
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 6,
    borderRadius: 15,
    backgroundColor: C.segment,
  },
  closeText: { fontFamily: FONT, fontSize: 15, fontWeight: '800', color: C.text },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
});
