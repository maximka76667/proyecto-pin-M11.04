import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';

const FONT = 'Aspekta';

// Piezas de los formularios de las hojas (añadir gasto, crear/editar tarea…), para que todos
// tengan la misma cabecera, etiquetas, campos, chips y botón

// Cabecera: la etiqueta pequeña (GASTO, TAREA…), el título y la X. Se guarda con el botón de abajo
export function FormHeader({
  eyebrow,
  title,
  onClose,
  disabled,
}: {
  eyebrow: string;
  title: string;
  onClose: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <BackButton glyph="close" label="Cerrar" onPress={onClose} disabled={disabled} />
    </View>
  );
}

export function FieldLabel({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function FieldInput({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={C.textSecondary}
      {...props}
      style={[styles.input, props.multiline && styles.multiline, style]}
    />
  );
}

export function ChipGroup({ children }: { children: ReactNode }) {
  return <View style={styles.chipGroup}>{children}</View>;
}

// Una opción que se elige (categoría, frecuencia, persona…). aria-checked dice si está elegida
export function ChoiceChip({
  label,
  selected,
  onPress,
  icon,
  role = 'radio',
  disabled,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  role?: 'radio' | 'checkbox';
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.pressed,
      ]}>
      {icon ? (
        <MaterialCommunityIcons name={icon} size={18} color={selected ? C.onPrimary : C.primary} />
      ) : null}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function FormError({ children }: { children: string }) {
  return children ? <Text style={styles.error}>{children}</Text> : null;
}

// El botón lima de las hojas y de Reparto
export function PrimaryButton({
  label,
  onPress,
  loading,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
}) {
  return (
    <HoverPressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={loading}
      aria-busy={loading}
      style={({ pressed, hovered }) => [
        styles.primary,
        !loading && (hovered ? LIME_GLOW_HOVER : LIME_GLOW),
        pressed && styles.pressed,
      ]}>
      {loading ? (
        <LoadingIndicator color={C.onPrimary} />
      ) : (
        <Text style={styles.primaryText}>{label}</Text>
      )}
    </HoverPressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 2 },
  headerText: { flex: 1, gap: 2 },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: C.secondary,
  },
  title: { fontFamily: FONT, fontSize: 24, fontWeight: '500', color: C.text },
  label: {
    marginTop: 4,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: C.secondary,
  },
  input: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONT,
    color: C.text,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    backgroundColor: C.surface,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  chipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
  },
  chipSelected: { backgroundColor: C.primary, borderColor: C.primary },
  chipText: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: C.text },
  chipTextSelected: { fontWeight: '500', color: C.onPrimary },
  error: { fontFamily: FONT, fontSize: 14, color: C.error },
  pressed: { opacity: 0.85 },
  primary: {
    minHeight: 48,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.buttonBorder,
    backgroundColor: C.primary,
  },
  primaryText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.onPrimary },
});
