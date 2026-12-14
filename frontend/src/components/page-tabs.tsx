import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { HoverPressable } from '@/components/hover-pressable';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { translateText } from '@/lib/i18n';

const FONT = 'Aspekta';

// Como mucho cinco huecos entre las flechas, para que quepa en un móvil estrecho:
// 1 2 3 … 9 · 1 … 5 … 9 · 1 … 7 8 9. null es «…»
export function pageSlots(page: number, total: number): (number | null)[] {
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  if (page <= 2) return [1, 2, 3, null, total];
  if (page >= total - 1) return [1, null, total - 2, total - 1, total];
  return [1, null, page, null, total];
}

// Páginas numeradas con flechas (Movimientos). La página actual va en lima, como el botón principal
export function PageTabs({
  page,
  total,
  onChange,
  disabled,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  disabled?: boolean;
}) {
  if (total <= 1) return null;

  return (
    <View style={styles.bar} accessibilityLabel={translateText(`Página ${page} de ${total}`)}>
      <Arrow direction={-1} disabled={disabled || page <= 1} onPress={() => onChange(page - 1)} />
      {pageSlots(page, total).map((slot, index) =>
        slot === null ? (
          <Text key={`hueco-${index}`} style={styles.gap} aria-hidden>
            …
          </Text>
        ) : (
          <HoverPressable
            key={slot}
            accessibilityRole="button"
            accessibilityLabel={slot === page ? `Página ${slot}, la actual` : `Página ${slot}`}
            aria-pressed={slot === page}
            disabled={disabled || slot === page}
            onPress={() => onChange(slot)}
            style={({ hovered, pressed }) => [
              styles.tab,
              hovered && slot !== page && styles.tabHover,
              slot === page && styles.tabCurrent,
              slot === page && (hovered ? LIME_GLOW_HOVER : LIME_GLOW),
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.tabText, slot === page && styles.tabTextCurrent]}>{slot}</Text>
          </HoverPressable>
        ),
      )}
      <Arrow
        direction={1}
        disabled={disabled || page >= total}
        onPress={() => onChange(page + 1)}
      />
    </View>
  );
}

function Arrow({
  direction,
  disabled,
  onPress,
}: {
  direction: 1 | -1;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <HoverPressable
      accessibilityRole="button"
      accessibilityLabel={direction === 1 ? 'Página siguiente' : 'Página anterior'}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered, pressed }) => [
        styles.tab,
        hovered && !disabled && styles.tabHover,
        disabled && styles.arrowDisabled,
        pressed && styles.pressed,
      ]}>
      <MaterialCommunityIcons
        name={direction === 1 ? 'chevron-right' : 'chevron-left'}
        size={22}
        color={C.text}
      />
    </HoverPressable>
  );
}

const SIZE = 44;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  // 44 × 44: zona táctil mínima (PA-1698.03)
  tab: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  tabHover: { backgroundColor: C.border },
  tabCurrent: { backgroundColor: C.primary },
  arrowDisabled: { opacity: 0.35 },
  tabText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: SIZE,
    includeFontPadding: false,
    color: C.text,
  },
  tabTextCurrent: { fontWeight: '500', color: C.onPrimary },
  gap: {
    width: 18,
    textAlign: 'center',
    fontFamily: FONT,
    fontSize: 15,
    color: C.secondary,
  },
  pressed: { opacity: 0.78 },
});
