import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View, type TextInputProps } from 'react-native';

import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text, TextInput } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { Theme } from '@/constants/theme';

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

export type IconOption = {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
};

export type CategoryOption<T extends string> = {
  value: T;
  label: string;
};

// Selector separado de icono (cuadrícula desplegable) y categoría (solo nombres en lista desplegable),
// compartido por los formularios de tareas y gastos
export function IconCategoryPicker<T extends string>({
  icon,
  category,
  icons,
  categories,
  onSelectIcon,
  onSelectCategory,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  category: T;
  icons: readonly IconOption[];
  categories: readonly CategoryOption<T>[];
  onSelectIcon: (next: ComponentProps<typeof MaterialCommunityIcons>['name']) => void;
  onSelectCategory: (next: T) => void;
}) {
  const [iconMenuOpen, setIconMenuOpen] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const selectedCategory =
    categories.find((item) => item.value === category) ?? categories[categories.length - 1];

  return (
    <>
      <View style={styles.categoryRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Elegir icono"
          aria-expanded={iconMenuOpen}
          onPress={() => {
            setIconMenuOpen((open) => !open);
            setCategoryMenuOpen(false);
          }}
          style={({ pressed }) => [
            styles.iconDropdownButton,
            iconMenuOpen && styles.dropdownOpen,
            pressed && styles.pressed,
          ]}>
          <MaterialCommunityIcons name={icon} size={20} color={C.accent} />
          <MaterialCommunityIcons
            name={iconMenuOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={C.secondary}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Categoría: ${selectedCategory.label}`}
          aria-expanded={categoryMenuOpen}
          onPress={() => {
            setCategoryMenuOpen((open) => !open);
            setIconMenuOpen(false);
          }}
          style={({ pressed }) => [
            styles.categoryDropdownButton,
            categoryMenuOpen && styles.dropdownOpen,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.categoryDropdownText}>{selectedCategory.label}</Text>
          <MaterialCommunityIcons
            name={categoryMenuOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={C.secondary}
          />
        </Pressable>
      </View>

      {iconMenuOpen ? (
        <View style={styles.dropdownPanel}>
          <View style={styles.iconGrid}>
            {icons.map((opt) => {
              const active = icon === opt.icon;
              return (
                <Pressable
                  key={opt.icon}
                  accessibilityRole="button"
                  accessibilityLabel={opt.label}
                  aria-pressed={active}
                  onPress={() => {
                    onSelectIcon(opt.icon);
                    setIconMenuOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.iconOption,
                    active && styles.iconOptionActive,
                    pressed && styles.pressed,
                  ]}>
                  <MaterialCommunityIcons
                    name={opt.icon}
                    size={20}
                    color={active ? C.onPrimary : C.text}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {categoryMenuOpen ? (
        <View style={styles.dropdownPanel}>
          {categories.map((item) => {
            const active = category === item.value;
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                aria-pressed={active}
                onPress={() => {
                  onSelectCategory(item.value);
                  setCategoryMenuOpen(false);
                }}
                style={({ pressed }) => [
                  styles.categoryOption,
                  active && styles.categoryOptionActive,
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.categoryOptionText, active && styles.categoryOptionTextActive]}>
                  {item.label}
                </Text>
                {active ? (
                  <MaterialCommunityIcons name="check" size={16} color={C.onPrimary} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </>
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
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconDropdownButton: {
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  categoryDropdownButton: {
    flex: 1,
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownOpen: { borderColor: C.accent },
  categoryDropdownText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '600',
    color: C.text,
  },
  dropdownPanel: {
    gap: 6,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  iconOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
  },
  iconOptionActive: {
    backgroundColor: C.accent,
  },
  categoryOption: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Theme.surfaceBehind,
  },
  categoryOptionActive: {
    backgroundColor: C.accent,
  },
  categoryOptionText: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: C.text,
  },
  categoryOptionTextActive: {
    fontWeight: '700',
    color: C.onPrimary,
  },
});
