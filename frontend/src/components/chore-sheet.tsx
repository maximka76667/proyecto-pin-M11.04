import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { choreCategories, type ChoreCategory, type ChoreFrequency } from '@/components/chore-form';
import { ExpensePalette } from '@/constants/expense-palette';
import { Overlay, Theme } from '@/constants/theme';

const FONT = 'Aspekta';
const C = ExpensePalette;

export type HouseChore = {
  id: string;
  title: string;
  description: string | null;
  duration_minutes?: number;
  points: number;
  category: ChoreCategory;
  frequency: ChoreFrequency;
  assignments?: unknown[];
};

export const FREQUENCY_LABELS: Record<ChoreFrequency, string> = {
  none: 'Una vez',
  daily: 'Diaria',
  weekly: 'Semanal',
  biweekly: 'Cada 2 semanas',
  monthly: 'Mensual',
};

export function choreCategoryInfo(category: ChoreCategory) {
  return choreCategories.find((item) => item.value === category) ?? choreCategories[3];
}

function choreTone(category: ChoreCategory) {
  switch (category) {
    case 'cleaning':
      return C.tones.maintenance;
    case 'maintenance':
      return C.tones.utilities;
    case 'shopping':
      return C.tones.supplies;
    default:
      return C.tones.entertainment;
  }
}

type Props = {
  chore: HouseChore | null;
  onClose: () => void;
  onEdit: (chore: HouseChore) => void;
  onDelete: (chore: HouseChore) => void;
};

function Action({
  icon,
  label,
  destructive,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
      <View style={[styles.itemIcon, destructive && styles.itemIconDelete]}>
        <MaterialCommunityIcons name={icon} size={20} color={destructive ? C.error : C.accent} />
      </View>
      <Text style={destructive ? styles.itemDeleteText : styles.itemText}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={21} color={C.secondary} />
    </Pressable>
  );
}

// Hoja inferior con el resumen de la tarea y las acciones para editarla o eliminarla, con el mismo
// formato que ExpenseSheet en Gastos
export function ChoreSheet({ chore, onClose, onEdit, onDelete }: Props) {
  return (
    <Modal
      visible={chore !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      aria-label="Resumen de la tarea">
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          {chore ? (
            <SheetContent chore={chore} onClose={onClose} onEdit={onEdit} onDelete={onDelete} />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function SheetContent({
  chore,
  onClose,
  onEdit,
  onDelete,
}: Omit<Props, 'chore'> & { chore: HouseChore }) {
  const category = choreCategoryInfo(chore.category);
  const tone = choreTone(chore.category);
  const frequency = FREQUENCY_LABELS[chore.frequency] ?? chore.frequency;
  const metaParts = [
    frequency,
    chore.duration_minutes ? `${chore.duration_minutes} min` : null,
  ].filter(Boolean);

  return (
    <>
      <View style={styles.handle} />
      <View style={styles.header}>
        <View style={[styles.headerIcon, { backgroundColor: tone.iconBackground }]}>
          <MaterialCommunityIcons name={category.icon} size={23} color={tone.border} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>{`TAREA · ${category.label.toUpperCase()}`}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {chore.title}
          </Text>
          <Text style={styles.meta}>{metaParts.join(' · ')}</Text>
        </View>
        <Text style={styles.points}>{`${chore.points} pts`}</Text>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        <View style={[styles.summaryCard, { backgroundColor: tone.background, borderColor: tone.border }]}>
          <Text style={styles.summaryLabel}>RESUMEN</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Nombre</Text>
            <Text style={styles.summaryValue}>{chore.title}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Descripción</Text>
            <Text style={styles.summaryValue}>
              {chore.description?.trim() ? chore.description : 'Sin descripción'}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryKey}>Puntos</Text>
            <Text style={styles.summaryValue}>
              {`${chore.points} ${chore.points === 1 ? 'punto' : 'puntos'}`}
            </Text>
          </View>
        </View>
      </ScrollView>

      <Action icon="pencil-outline" label="Editar tarea" onPress={() => onEdit(chore)} />
      <Action
        icon="trash-can-outline"
        label="Eliminar tarea"
        destructive
        onPress={() => onDelete(chore)}
      />

      <Pressable
        accessibilityRole="button"
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
        <Text style={styles.closeText}>Cerrar</Text>
      </Pressable>
    </>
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
    gap: 6,
    padding: 24,
    paddingTop: 12,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: C.background,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    marginBottom: 20,
    borderRadius: 999,
    backgroundColor: C.handle,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  headerIcon: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: C.surface,
  },
  headerText: { flex: 1, gap: 3 },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: C.secondary,
  },
  title: { fontFamily: FONT, fontSize: 19, fontWeight: '800', color: C.text },
  meta: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  points: { fontFamily: FONT, fontSize: 18, fontWeight: '800', color: C.accent },
  body: { flexGrow: 0 },
  bodyContent: { gap: 10, paddingBottom: 8 },
  summaryCard: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: C.surface,
  },
  summaryLabel: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: C.text,
  },
  summaryRow: { gap: 2 },
  summaryKey: { fontFamily: FONT, fontSize: 12, fontWeight: '400', color: C.secondary },
  summaryValue: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.text },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: C.surface,
  },
  itemIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: Theme.surfaceBehind,
  },
  itemIconDelete: { backgroundColor: C.peach },
  itemText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: FONT,
    color: C.text,
  },
  itemDeleteText: {
    fontFamily: FONT,
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: C.error,
  },
  close: {
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 6,
    borderRadius: 15,
    backgroundColor: C.segment,
  },
  closeText: { fontFamily: FONT, fontSize: 15, fontWeight: '800', color: C.text },
  pressed: { opacity: 0.75 },
});
