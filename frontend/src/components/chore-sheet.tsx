import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { choreCategories, type ChoreCategory, type ChoreFrequency } from '@/components/chore-form';
import { useSheetDrag } from '@/components/sheet-drag';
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
  assignments?: ChoreAssignment[];
};

// Una asignación de la tarea, tal como la da GET /tasks
export type ChoreAssignment = {
  id: string;
  status: string;
  due_date: string;
  due_time: string | null;
  user?: { full_name: string };
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'pendiente',
  waiting_verification: 'esperando verificación',
  completed: 'completada',
};

// "lunes 8 dic · 09:30 a 10:00", o solo la hora si no se sabe cuánto dura
export function formatAssignmentWhen(dueDate: string, dueTime: string | null, minutes?: number) {
  const [year, month, day] = dueDate.slice(0, 10).split('-').map(Number);
  const date = new Date(year, month - 1, day).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  if (!dueTime) return date;
  const start = dueTime.slice(0, 5);
  if (!minutes) return `${date} · ${start}`;
  const [hours, mins] = start.split(':').map(Number);
  const end = hours * 60 + mins + minutes;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date} · ${start} a ${pad(Math.floor(end / 60) % 24)}:${pad(end % 60)}`;
}

// Una línea del recuadro «ASIGNACIONES» de la hoja; con onDelete lleva una papelera
export type SheetAssignment = {
  id: string;
  who: string;
  when: string;
  status: string;
  onDelete?: () => void;
};

// Las asignaciones de una tarea para la hoja, por fecha (las rechazadas no cuentan)
export function sheetAssignments(
  assignments: ChoreAssignment[],
  minutes?: number,
  onDelete?: (assignment: ChoreAssignment) => void,
): SheetAssignment[] {
  return assignments
    .filter(({ status }) => status !== 'rejected')
    .sort((a, b) =>
      `${a.due_date.slice(0, 10)}${a.due_time ?? ''}`.localeCompare(
        `${b.due_date.slice(0, 10)}${b.due_time ?? ''}`,
      ),
    )
    .map((item) => ({
      id: item.id,
      who: item.user?.full_name ?? 'Sin nombre',
      when: formatAssignmentWhen(item.due_date, item.due_time, minutes),
      status: STATUS_LABELS[item.status] ?? item.status,
      onDelete: onDelete ? () => onDelete(item) : undefined,
    }));
}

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
  // Asignarla a mano (día, hora y personas: AssignModal)
  onAssign?: (chore: HouseChore) => void;
  // Quitar una de sus asignaciones (la tarea se conserva)
  onDeleteAssignment?: (assignment: ChoreAssignment) => void;
};

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

// Una línea del recuadro «RESUMEN»
// `error`: en rojo (p. ej. el motivo por el que te devolvieron la tarea)
export type SheetRow = { label: string; value: string; error?: boolean };
// Una acción de la hoja: icono, texto y flecha, como en Gastos. Las destructivas van en rojo
export type SheetAction = {
  icon: IconName;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

function Action({ icon, label, destructive, disabled, onPress }: SheetAction) {
  return (
    <Pressable
      accessibilityRole="button"
      // Solo el texto: sin él, el nombre empezaría por el carácter del icono, que no se puede leer
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <View style={[styles.itemIcon, destructive && styles.itemIconDelete]}>
        <MaterialCommunityIcons name={icon} size={20} color={destructive ? C.error : C.accent} />
      </View>
      <Text style={destructive ? styles.itemDeleteText : styles.itemText}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={21} color={C.secondary} />
    </Pressable>
  );
}

// El recuadro «ASIGNACIONES», plegado al abrir la hoja: la cabecera dice cuántas hay
function AssignmentsCard({ assignments }: { assignments: SheetAssignment[] }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.assignmentsCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Asignaciones, ${assignments.length}`}
        aria-expanded={open}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.assignmentsHeader, pressed && styles.pressed]}>
        <Text style={[styles.summaryLabel, styles.assignmentsTitle]}>
          {`ASIGNACIONES · ${assignments.length}`}
        </Text>
        <MaterialCommunityIcons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={21}
          color={C.secondary}
        />
      </Pressable>
      {!open ? null : assignments.length === 0 ? (
        <Text style={styles.summaryKey}>Esta tarea todavía no tiene asignaciones.</Text>
      ) : (
        assignments.map((item) => (
          <View key={item.id} style={styles.assignmentRow}>
            <View style={styles.assignmentText}>
              <Text style={styles.assignmentWho}>{item.who}</Text>
              <Text style={styles.summaryKey}>{`${item.when} · ${item.status}`}</Text>
            </View>
            {item.onDelete ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Eliminar asignación de ${item.who}, ${item.when}`}
                hitSlop={8}
                onPress={item.onDelete}
                style={({ pressed }) => [styles.assignmentDelete, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="trash-can-outline" size={20} color={C.error} />
              </Pressable>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

// Hoja inferior de una tarea, con el mismo formato que ExpenseSheet en Gastos: cabecera con el
// icono de la categoría, el recuadro «RESUMEN» y las acciones. La usan «Tareas de la casa»
// (ChoreSheet) y la lista de Tareas, cada una con sus filas y sus acciones
export function TaskSheet({
  visible,
  label,
  onClose,
  category = 'other',
  icon,
  eyebrow,
  title,
  meta,
  points,
  rows,
  assignments,
  actions,
}: {
  visible: boolean;
  // Nombre del diálogo para el lector de pantalla
  label: string;
  onClose: () => void;
  category?: ChoreCategory;
  // Si no se da, el de la categoría
  icon?: IconName;
  eyebrow: string;
  title: string;
  meta?: string;
  points?: number;
  rows: SheetRow[];
  // El recuadro «ASIGNACIONES»: quién la tiene, cuándo y cómo va. Sin él, no se enseña
  assignments?: SheetAssignment[];
  actions: SheetAction[];
}) {
  const tone = choreTone(category);
  // Arrastrar el asa o la cabecera hacia abajo la cierra
  const drag = useSheetDrag(visible, onClose);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      aria-label={label}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Animated.View
          style={[styles.sheet, { transform: [{ translateY: drag.translateY }] }]}
          accessibilityViewIsModal>
          <View {...drag.panHandlers}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <View style={[styles.headerIcon, { backgroundColor: tone.iconBackground }]}>
                <MaterialCommunityIcons
                  name={icon ?? choreCategoryInfo(category).icon}
                  size={23}
                  color={tone.border}
                />
              </View>
              <View style={styles.headerText}>
                <Text style={styles.eyebrow}>{eyebrow}</Text>
                <Text style={styles.title} numberOfLines={2}>
                  {title}
                </Text>
                {meta ? <Text style={styles.meta}>{meta}</Text> : null}
              </View>
              {typeof points === 'number' ? (
                <Text style={styles.points}>{`${points} pts`}</Text>
              ) : null}
            </View>
          </View>

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.summaryCard,
                { backgroundColor: tone.background, borderColor: tone.border },
              ]}>
              <Text style={styles.summaryLabel}>RESUMEN</Text>
              {rows.map((row) => (
                <View key={row.label} style={styles.summaryRow}>
                  <Text style={styles.summaryKey}>{row.label}</Text>
                  <Text style={[styles.summaryValue, row.error && styles.summaryError]}>
                    {row.value}
                  </Text>
                </View>
              ))}
            </View>
            {assignments ? <AssignmentsCard assignments={assignments} /> : null}
          </ScrollView>

          {actions.map((action) => (
            <Action key={action.label} {...action} />
          ))}

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Text style={styles.closeText}>Cerrar</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

// La hoja de «Tareas de la casa» y del tablón: el resumen de la tarea y asignarla, editarla o
// eliminarla
export function ChoreSheet({
  chore,
  onClose,
  onEdit,
  onDelete,
  onAssign,
  onDeleteAssignment,
}: Props) {
  const category = chore ? choreCategoryInfo(chore.category) : null;
  const metaParts = chore
    ? [
        FREQUENCY_LABELS[chore.frequency] ?? chore.frequency,
        chore.duration_minutes ? `${chore.duration_minutes} min` : null,
      ].filter(Boolean)
    : [];
  return (
    <TaskSheet
      visible={chore !== null}
      label="Resumen de la tarea"
      onClose={onClose}
      category={chore?.category}
      eyebrow={`TAREA · ${category?.label.toUpperCase() ?? ''}`}
      title={chore?.title ?? ''}
      meta={metaParts.join(' · ')}
      points={chore?.points}
      rows={
        chore
          ? [
              { label: 'Nombre', value: chore.title },
              {
                label: 'Descripción',
                value: chore.description?.trim() ? chore.description : 'Sin descripción',
              },
              {
                label: 'Puntos',
                value: `${chore.points} ${chore.points === 1 ? 'punto' : 'puntos'}`,
              },
            ]
          : []
      }
      assignments={
        chore?.assignments
          ? sheetAssignments(chore.assignments, chore.duration_minutes, onDeleteAssignment)
          : undefined
      }
      actions={
        chore
          ? [
              ...(onAssign
                ? [
                    {
                      icon: 'account-plus-outline' as const,
                      label: 'Asignar tarea',
                      onPress: () => onAssign(chore),
                    },
                  ]
                : []),
              { icon: 'pencil-outline', label: 'Editar tarea', onPress: () => onEdit(chore) },
              {
                icon: 'trash-can-outline',
                label: 'Eliminar tarea',
                destructive: true,
                onPress: () => onDelete(chore),
              },
            ]
          : []
      }
    />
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
  // Más grande que el asa típica, para verla y agarrarla mejor
  handle: {
    alignSelf: 'center',
    width: 56,
    height: 6,
    marginBottom: 19,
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
  summaryError: { color: C.error },
  assignmentsCard: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  assignmentsHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  assignmentsTitle: { flex: 1 },
  assignmentRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  assignmentText: { flex: 1, gap: 2 },
  assignmentWho: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.text },
  assignmentDelete: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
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
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
});
