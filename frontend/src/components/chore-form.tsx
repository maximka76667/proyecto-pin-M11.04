import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import {
  ChipGroup,
  ChoiceChip,
  FieldInput,
  FieldLabel,
  FormError,
  FormHeader,
  IconCategoryPicker,
  PrimaryButton,
} from '@/components/form-kit';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Text } from '@/components/localized-ui';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';
import {
  defaultIconForCategory,
  getChoreIcon,
  hasCustomChoreIcon,
  saveChoreIcon,
  type ChoreIconName,
} from '@/lib/chore-icons';

const FONT = 'Aspekta';

export type ChoreCategory = 'cleaning' | 'maintenance' | 'shopping' | 'other';
export type ChoreFrequency = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type ChoreFormValues = {
  title: string;
  description: string;
  duration_minutes: number;
  // null = sin indicar: el backend la calcula con la duración al crear y no la toca al editar
  points: number | null;
  category: ChoreCategory;
  frequency: ChoreFrequency;
  icon?: ChoreIconName;
};

// Los valores son los del backend: 'none' es una tarea que se hace una sola vez
const frequencies = [
  { value: 'none', label: 'Una vez' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'daily', label: 'Diaria' },
] as const;

export const choreCategories = [
  { value: 'cleaning', label: 'Limpieza', icon: 'broom' },
  { value: 'maintenance', label: 'Mantenimiento', icon: 'tools' },
  { value: 'shopping', label: 'Compras', icon: 'cart-outline' },
  { value: 'other', label: 'Otras', icon: 'dots-horizontal' },
] as const;

export const CHORE_ICON_OPTIONS: {
  icon: ChoreIconName;
  label: string;
}[] = [
  { icon: 'broom', label: 'Escoba' },
  { icon: 'tools', label: 'Herramientas' },
  { icon: 'cart-outline', label: 'Carrito de supermercado' },
  { icon: 'car-outline', label: 'Coche' },
  { icon: 'silverware-fork-knife', label: 'Cubiertos' },
  { icon: 'food', label: 'Comida rápida' },
  { icon: 'trash-can-outline', label: 'Basura' },
  { icon: 'fridge-outline', label: 'Cocina' },
  { icon: 'table-furniture', label: 'Mesa' },
  { icon: 'bathtub-outline', label: 'Bañera' },
  { icon: 'dots-horizontal', label: 'Otros' },
];

const emptyValues: ChoreFormValues = {
  title: '',
  description: '',
  duration_minutes: 30,
  points: null,
  category: 'other',
  frequency: 'weekly',
};

type TaskToEdit = {
  title: string;
  description: string | null;
  duration_minutes: number;
  points: number;
  category: ChoreCategory;
  frequency: ChoreFrequency;
  // GET /tasks/:id trae las asignaciones con su estado
  assignments?: { status: string }[];
};

// Qué hay abierto: crear una tarea nueva o editar una que ya existe
export type TaskFormTarget = { mode: 'create' } | { mode: 'edit'; taskId: string };

// Hoja para crear o editar una tarea (antes eran las páginas /chores/create y /chores/edit).
// onSaved dice qué se hizo, para que la página recargue y muestre el aviso
export function TaskFormSheet({
  target,
  onClose,
  onSaved,
}: {
  target: TaskFormTarget | null;
  onClose: () => void;
  onSaved: (result: 'created' | 'updated') => void;
}) {
  const editing = target?.mode === 'edit';
  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      label={editing ? 'Editar tarea' : 'Nueva tarea'}
      style={styles.sheet}
      keyboard
      animationType="slide">
      {/* key: al abrir otra tarea el formulario empieza de cero */}
      {target ? (
        <TaskFormBody
          key={target.mode === 'edit' ? target.taskId : 'new'}
          target={target}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </BottomSheet>
  );
}

function TaskFormBody({
  target,
  onClose,
  onSaved,
}: {
  target: TaskFormTarget;
  onClose: () => void;
  onSaved: (result: 'created' | 'updated') => void;
}) {
  const taskId = target.mode === 'edit' ? target.taskId : null;
  const [values, setValues] = useState<ChoreFormValues | null>(taskId ? null : emptyValues);
  // Mientras una asignación espera verificación, el servidor no deja cambiar los puntos
  const [pointsLocked, setPointsLocked] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!taskId) return;
    void (async () => {
      try {
        const task = (await api('GET', `/tasks/${encodeURIComponent(taskId)}`)) as TaskToEdit;
        setPointsLocked(
          (task.assignments ?? []).some((item) => item.status === 'waiting_verification'),
        );
        setValues({
          title: task.title,
          description: task.description ?? '',
          duration_minutes: task.duration_minutes,
          points: task.points,
          category: task.category,
          frequency: task.frequency,
          icon: hasCustomChoreIcon(taskId) ? getChoreIcon(taskId, task.category) : undefined,
        });
      } catch (e) {
        setLoadError(errorMessage(e));
      }
    })();
  }, [taskId]);

  const heading = taskId ? 'Editar tarea' : 'Nueva tarea';
  if (!values) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <FormHeader eyebrow="TAREA" title={heading} onClose={onClose} />
        {loadError ? (
          <FormError>{loadError}</FormError>
        ) : (
          <LoadingIndicator size="large" color={C.primary} />
        )}
      </ScrollView>
    );
  }

  return (
    <TaskFields
      heading={heading}
      initialValues={values}
      submitLabel={taskId ? 'Guardar cambios' : 'Crear tarea'}
      pointsLockedReason={
        pointsLocked
          ? 'Los puntos no se pueden cambiar mientras una asignación de esta tarea espera verificación.'
          : undefined
      }
      onClose={onClose}
      onSubmit={async (v) => {
        if (taskId) {
          // El PATCH rechaza cualquier campo que no sea uno de estos (p. ej. apartment_id).
          // Una descripción vacía borra la que hubiera
          await api('PATCH', `/tasks/${encodeURIComponent(taskId)}`, {
            title: v.title,
            description: v.description,
            duration_minutes: v.duration_minutes,
            points: v.points ?? undefined,
            category: v.category,
            frequency: v.frequency,
          });
          saveChoreIcon(taskId, v.icon ?? defaultIconForCategory(v.category));
          onSaved('updated');
        } else {
          const created = (await api('POST', '/tasks', {
            apartment_id: APARTMENT_ID,
            title: v.title,
            description: v.description || undefined,
            duration_minutes: v.duration_minutes,
            points: v.points ?? undefined,
            frequency: v.frequency,
            category: v.category,
          })) as { id?: string } | undefined;
          if (created?.id) {
            saveChoreIcon(created.id, v.icon ?? defaultIconForCategory(v.category));
          }
          onSaved('created');
        }
      }}
    />
  );
}

// Los campos: valida el nombre, la duración y los puntos, y muestra el error que lance onSubmit
function TaskFields({
  heading,
  initialValues,
  submitLabel,
  pointsLockedReason,
  onClose,
  onSubmit,
}: {
  heading: string;
  initialValues: ChoreFormValues;
  submitLabel: string;
  pointsLockedReason?: string;
  onClose: () => void;
  onSubmit: (values: ChoreFormValues) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialValues.title);
  const [description, setDescription] = useState(initialValues.description);
  const [durationMinutes, setDurationMinutes] = useState(String(initialValues.duration_minutes));
  const [points, setPoints] = useState(
    initialValues.points === null ? '' : String(initialValues.points),
  );
  const [category, setCategory] = useState(initialValues.category);
  const [selectedIcon, setSelectedIcon] = useState<ChoreIconName>(
    () => initialValues.icon ?? defaultIconForCategory(initialValues.category),
  );
  const [customIconPicked, setCustomIconPicked] = useState(Boolean(initialValues.icon));
  const [frequency, setFrequency] = useState(initialValues.frequency);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      setError('Añade un nombre para la tarea.');
      return;
    }
    const parsedDuration = Number(durationMinutes);
    if (!Number.isInteger(parsedDuration) || parsedDuration < 1 || parsedDuration > 1440) {
      setError('La duración debe estar entre 1 y 1440 minutos.');
      return;
    }
    const parsedPoints = points.trim() === '' ? null : Number(points);
    if (
      parsedPoints !== null &&
      (!Number.isInteger(parsedPoints) || parsedPoints < 1 || parsedPoints > 1000)
    ) {
      setError('Los puntos deben ser un número entero entre 1 y 1000.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        duration_minutes: parsedDuration,
        points: parsedPoints,
        category,
        frequency,
        icon: selectedIcon,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <FormHeader eyebrow="TAREA" title={heading} onClose={onClose} disabled={saving} />

      <FieldLabel>¿Qué hay que hacer?</FieldLabel>
      <FieldInput
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          if (error) setError('');
        }}
        placeholder="p. ej. Regar las plantas"
        accessibilityLabel="Nombre de la tarea"
        returnKeyType="done"
      />

      <FieldLabel>Categoría</FieldLabel>
      <IconCategoryPicker
        icon={selectedIcon}
        category={category}
        icons={CHORE_ICON_OPTIONS}
        categories={choreCategories}
        onSelectIcon={(nextIcon) => {
          setSelectedIcon(nextIcon);
          setCustomIconPicked(true);
        }}
        onSelectCategory={(nextCategory) => {
          setCategory(nextCategory);
          if (!customIconPicked) {
            setSelectedIcon(defaultIconForCategory(nextCategory));
          }
        }}
      />

      <FieldLabel>¿Con qué frecuencia?</FieldLabel>
      <ChipGroup>
        {frequencies.map((item) => (
          <ChoiceChip
            key={item.value}
            label={item.label}
            selected={frequency === item.value}
            onPress={() => setFrequency(item.value)}
          />
        ))}
      </ChipGroup>

      <FieldLabel>Duración (minutos)</FieldLabel>
      <FieldInput
        value={durationMinutes}
        onChangeText={setDurationMinutes}
        placeholder="30"
        accessibilityLabel="Duración de la tarea en minutos"
        keyboardType="number-pad"
      />

      <FieldLabel>Puntos (opcional)</FieldLabel>
      <FieldInput
        value={points}
        onChangeText={setPoints}
        placeholder="Automático según la duración"
        accessibilityLabel="Puntos que da la tarea"
        keyboardType="number-pad"
        editable={!pointsLockedReason}
        style={pointsLockedReason ? styles.locked : undefined}
      />
      {pointsLockedReason ? <Text style={styles.hint}>{pointsLockedReason}</Text> : null}

      <FieldLabel>Detalles (opcional)</FieldLabel>
      <FieldInput
        value={description}
        onChangeText={setDescription}
        placeholder="p. ej. Usar los productos de limpieza azules"
        accessibilityLabel="Detalles de la tarea"
        multiline
      />

      <FormError>{error}</FormError>
      <PrimaryButton label={submitLabel} onPress={() => void save()} loading={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // El formulario es largo: algo más de alto que las otras hojas
  sheet: { maxHeight: '92%' },
  content: { gap: 16, paddingHorizontal: 22, paddingTop: 4, paddingBottom: 28 },
  locked: { opacity: 0.55 },
  hint: { fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.textSecondary },
});
