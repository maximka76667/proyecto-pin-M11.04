import { useState } from 'react';
import { Animated, Easing, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { GlassCircle } from '@/components/glass-circle';
import { HoverPressable } from '@/components/hover-pressable';
import { LIME_GLOW_HOVER } from '@/constants/glow';

// El botón de volver de todas las pantallas: el círculo de cristal de Inicio y Tareas con la
// flecha hacia la izquierda. Las pantallas que se abren como una hoja (Notificaciones, Ranking,
// Reparto…) llevan la «×» en el mismo círculo. Con el ratón encima o al pulsarlo pasa a lima
export function BackButton({
  onPress,
  label = 'Volver',
  glyph = 'back',
  disabled = false,
  style,
}: {
  onPress: () => void;
  label?: string;
  glyph?: 'back' | 'close';
  disabled?: boolean;
  // En una fila centrada, alignSelf: 'center'
  style?: StyleProp<ViewStyle>;
}) {
  const [active] = useState(() => new Animated.Value(0));
  const animate = (value: number) => {
    if (disabled) return;
    Animated.timing(active, {
      toValue: value,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };
  return (
    <HoverPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => animate(1)}
      onHoverOut={() => animate(0)}
      onPressIn={() => animate(1)}
      onPressOut={() => animate(0)}
      // Círculo de 32 y zona táctil de 44 alrededor
      hitSlop={6}
      style={[styles.button, disabled && styles.disabled, style]}>
      {({ hovered }) => (
        <GlassCircle
          glyph={glyph}
          size={SIZE}
          active={active}
          style={hovered && !disabled ? LIME_GLOW_HOVER : undefined}
        />
      )}
    </HoverPressable>
  );
}

const SIZE = 32;

// Para una fila de cabecera con los elementos centrados
export const BACK_IN_ROW: ViewStyle = { alignSelf: 'center' };

const styles = StyleSheet.create({
  button: { alignSelf: 'flex-start', borderRadius: SIZE / 2 },
  // En el primer paso del tutorial no hay adónde volver
  disabled: { opacity: 0.35 },
});
