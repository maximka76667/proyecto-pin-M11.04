import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Modal, Pressable, Text } from '@/components/localized-ui';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { TimeField } from '@/components/time-field';
import { WeekPicker } from '@/components/week-picker';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { Overlay, Theme, ToastColors } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { normalizeTime, toMinutes } from '@/lib/availability';
import { translateText, useAppLanguage } from '@/lib/i18n';
import { addDays, dateKey, startOfWeek } from '@/lib/week';
import { initialOf } from '@/lib/members';

const FONT = 'Aspekta';
const DEFAULT_TIME = '09:30';

// La tarea que se asigna: con su duración se calcula la franja que ocupa
export type AssignableTask = { id: string; title: string; duration_minutes?: number };

// Lo que devuelve el modal en modo edición (antes de aplicar el reparto)
export type ManualAssignmentPick = {
  date: string;
  time: string;
  user: { id: string; full_name: string };
  ignoreCalendar: boolean;
};

function toDate(date: string) {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

type HouseMember = {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  isCurrentUser?: boolean;
};

// GET /tasks/:id/availability: quién tiene ocupada la franja de la tarea en ese día y hora
type SlotAvailability = {
  members: { id: string; available: boolean; busy: { start: string; end: string } | null }[];
};
// La respuesta se guarda con el día y la hora a los que corresponde ("2026-11-10|09:30")
type AvailabilityResult = { key: string; data: SlotAvailability | null; error: string };

// "9:30" → "09:30". Una tarea no puede empezar a las 24:00
function startTime(text: string) {
  const time = normalizeTime(text);
  return time && time !== '24:00' ? time : null;
}

function addMinutes(time: string, minutes: number) {
  const total = toMinutes(time) + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function unavailableMessage(name: string, busy: { start: string; end: string } | null) {
  return busy
    ? `${name} no está disponible en esa franja: tiene ocupado de ${busy.start} a ${busy.end}.`
    : `${name} no está disponible en esa franja.`;
}

// Asignar una tarea a mano (lo que antes estaba en «Detalles de la tarea»): el día con el selector
// de semana de Tareas, la hora y las personas. Quien tiene esa franja ocupada en su calendario sale
// atenuado y no se puede elegir. Se abre desde la hoja de la tarea en «Tareas de la casa» y en el
// tablón; el padre le da una `key` por tarea para que empiece de cero cada vez
export function AssignModal({
  task,
  onClose,
  onAssigned,
  initial,
  singleSelect = false,
  lockedWeek,
  title = 'Asignar tarea',
  confirmLabel = 'Confirmar asignación',
  onSelect,
}: {
  task: AssignableTask | null;
  onClose: () => void;
  // Cuántas asignaciones se han creado (modo normal, que guarda directamente en el servidor)
  onAssigned?: (count: number) => void;
  // Valores iniciales al editar una asignación propuesta en «Reparto de la semana»
  initial?: { date: string; time: string; userId: string; ignoreCalendar?: boolean };
  // Solo una persona elegida a la vez (para editar una asignación concreta)
  singleSelect?: boolean;
  // Bloquea la semana en el selector para no salirse de la semana que se está repartiendo
  lockedWeek?: Date;
  title?: string;
  confirmLabel?: string;
  // Modo edición: devuelve la nueva asignación al padre sin guardarla todavía en el servidor
  onSelect?: (pick: ManualAssignmentPick) => void;
}) {
  const language = useAppLanguage();
  const [weekStart, setWeekStart] = useState(() =>
    lockedWeek ? startOfWeek(lockedWeek) : startOfWeek(initial ? toDate(initial.date) : new Date()),
  );
  const [day, setDay] = useState(() => initial?.date ?? dateKey(new Date()));
  const [timeText, setTimeText] = useState(() => initial?.time ?? DEFAULT_TIME);
  const [members, setMembers] = useState<HouseMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => (initial ? [initial.userId] : []));
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [warning, setWarning] = useState('');
  const [saving, setSaving] = useState(false);
  // «Ignorar el calendario», como en el reparto: se puede elegir a quien tiene la franja ocupada
  const [ignoreCalendar, setIgnoreCalendar] = useState(() => initial?.ignoreCalendar ?? false);
  const [error, setError] = useState('');

  const taskId = task?.id;
  const duration = task?.duration_minutes;

  // Quién vive en la casa
  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    void (
      api('GET', `/apartments/${encodeURIComponent(APARTMENT_ID)}/members`) as Promise<
        HouseMember[]
      >
    )
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch((e) => {
        if (!cancelled) setMembersError(errorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setMembersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  const time = startTime(timeText);
  const endsAfterMidnight = Boolean(time && duration && toMinutes(time) + duration > 24 * 60);
  const availabilityKey =
    taskId && time && !endsAfterMidnight && !ignoreCalendar ? `${day}|${time}` : null;
  // La respuesta solo vale si es del día y la hora que hay ahora en el formulario
  const current = availability?.key === availabilityKey ? availability : null;
  const checking = Boolean(availabilityKey) && !current;
  const busyById = new Map(
    (ignoreCalendar ? [] : (current?.data?.members ?? []))
      .filter((member) => !member.available)
      .map((member) => [member.id, member.busy]),
  );
  const selectedBusy = members.filter(
    (member) => selectedIds.includes(member.id) && busyById.has(member.id),
  );

  // Con un día y una hora válidos, pregunta quién tiene esa franja ocupada (400 ms después de
  // dejar de escribir). El estado solo cambia dentro del temporizador y de la promesa
  useEffect(() => {
    if (!availabilityKey || !taskId) return;
    const [slotDay, slotTime] = availabilityKey.split('|');
    let cancelled = false;
    const timer = setTimeout(() => {
      void (
        api(
          'GET',
          `/tasks/${encodeURIComponent(taskId)}/availability?due_date=${slotDay}&due_time=${encodeURIComponent(slotTime)}`,
        ) as Promise<SlotAvailability>
      )
        .then((data) => {
          if (!cancelled) setAvailability({ key: availabilityKey, data, error: '' });
        })
        .catch((e) => {
          if (!cancelled)
            setAvailability({ key: availabilityKey, data: null, error: errorMessage(e) });
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [availabilityKey, taskId]);

  const changeWeek = (amount: number) => {
    const next = addDays(weekStart, amount * 7);
    setWeekStart(next);
    setDay(dateKey(next));
    setWarning('');
  };

  const toggle = (member: HouseMember) => {
    const selected = selectedIds.includes(member.id);
    // A quien tiene la franja ocupada no se le puede elegir; sí quitarlo si ya estaba
    if (!selected && busyById.has(member.id)) {
      setWarning(unavailableMessage(member.full_name, busyById.get(member.id) ?? null));
      return;
    }
    setWarning('');
    if (singleSelect) {
      setSelectedIds([member.id]);
      return;
    }
    setSelectedIds((ids) =>
      selected ? ids.filter((id) => id !== member.id) : [...ids, member.id],
    );
  };

  const assign = async () => {
    if (!taskId) return;
    if (selectedIds.length === 0) return setError('Elige al menos a una persona.');
    if (!time) return setError('Escribe una hora válida, por ejemplo 09:30.');
    if (endsAfterMidnight) return setError('La tarea no puede terminar después de medianoche.');
    if (selectedBusy.length > 0) {
      return setError(
        unavailableMessage(selectedBusy[0].full_name, busyById.get(selectedBusy[0].id) ?? null),
      );
    }
    if (onSelect) {
      const pickedMember = members.find((member) => member.id === selectedIds[0]);
      if (!pickedMember) return setError('Elige a una persona.');
      onSelect({
        date: day,
        time,
        user: { id: pickedMember.id, full_name: pickedMember.full_name },
        ignoreCalendar,
      });
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = (await api('POST', `/tasks/${encodeURIComponent(taskId)}/assignments`, {
        user_ids: selectedIds,
        due_date: day,
        due_time: time,
        ...(ignoreCalendar ? { ignore_calendar: true } : {}),
      })) as unknown[];
      onAssigned?.(Array.isArray(created) ? created.length : selectedIds.length);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const canAssign =
    !saving && !membersLoading && !membersError && !checking && selectedBusy.length === 0;
  const close = () => {
    if (!saving) onClose();
  };

  return (
    <Modal
      visible={task !== null}
      transparent
      animationType="fade"
      onRequestClose={close}
      aria-label={title}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.title} accessibilityRole="header">
                  {title}
                </Text>
                <Text style={styles.subtitle} numberOfLines={2}>
                  {task?.title ?? ''}
                </Text>
              </View>
              <BackButton glyph="close" label="Cerrar" onPress={close} disabled={saving} />
            </View>

            <WeekPicker
              weekStart={weekStart}
              selectedDay={day}
              onChangeWeek={changeWeek}
              canGoBack={!lockedWeek}
              canGoForward={!lockedWeek}
              onSelectDay={(key) => {
                setDay(key);
                setWarning('');
              }}
            />

            <View style={styles.timeRow}>
              <TimeField
                value={timeText}
                label="Hora de inicio"
                invalid={!time || endsAfterMidnight}
                onChangeText={(text) => {
                  setTimeText(text);
                  setWarning('');
                }}
                onBlur={() => {
                  if (time && time !== timeText) setTimeText(time);
                }}
              />
              <Text style={[styles.slot, endsAfterMidnight && styles.slotWarning]}>
                {!time
                  ? 'Escribe la hora de inicio'
                  : endsAfterMidnight
                    ? 'Terminaría después de medianoche'
                    : duration
                      ? `De ${time} a ${addMinutes(time, duration)} (${duration} min)`
                      : `A las ${time}`}
              </Text>
            </View>

            {/* El mismo interruptor que en «Reparto de la semana» */}
            <View style={styles.toggleRow}>
              <View style={styles.toggleText}>
                <Text style={styles.toggleTitle}>Ignorar el calendario</Text>
                <Text style={styles.hint}>
                  {ignoreCalendar
                    ? 'Puedes elegir aunque alguien tenga esa franja ocupada. Las tareas ya asignadas siguen sin poder solaparse.'
                    : 'Quien tenga esa franja ocupada no se puede elegir.'}
                </Text>
              </View>
              <Switch
                value={ignoreCalendar}
                onValueChange={(value) => {
                  setIgnoreCalendar(value);
                  setWarning('');
                  setError('');
                }}
                accessibilityLabel={translateText('Ignorar el calendario', language)}
                trackColor={{ false: C.segment, true: C.accent }}
                thumbColor={ignoreCalendar ? C.onPrimary : C.text}
                // En la web el círculo encendido usa activeThumbColor y no thumbColor
                {...({ activeThumbColor: C.onPrimary } as object)}
              />
            </View>

            <Text style={styles.label}>Personas</Text>
            {membersLoading ? (
              <Skeleton label="Cargando a las personas de la casa" style={styles.list}>
                {[0, 1, 2].map((i) => (
                  <View key={i} style={[styles.member, styles.memberSkeleton]}>
                    <SkeletonBlock style={styles.skeletonAvatar} />
                    <SkeletonBlock style={styles.skeletonName} />
                  </View>
                ))}
              </Skeleton>
            ) : membersError ? (
              <Text style={styles.error}>{membersError}</Text>
            ) : members.length === 0 ? (
              <Text style={styles.hint}>No hay nadie más en la casa.</Text>
            ) : (
              <View style={styles.list}>
                {checking ? (
                  <Text style={styles.hint}>Comprobando quién está libre en esa franja…</Text>
                ) : current?.error ? (
                  <Text style={styles.error}>{current.error}</Text>
                ) : null}
                {members.map((member) => {
                  const selected = selectedIds.includes(member.id);
                  const busy = busyById.get(member.id);
                  const unavailable = busyById.has(member.id);
                  return (
                    <Pressable
                      key={member.id}
                      onPress={() => toggle(member)}
                      accessibilityRole={singleSelect ? 'radio' : 'checkbox'}
                      accessibilityLabel={
                        unavailable
                          ? `${member.full_name}, no disponible en esa franja`
                          : member.full_name
                      }
                      aria-checked={selected}
                      accessibilityState={{ disabled: unavailable && !selected }}
                      style={({ pressed }) => [
                        styles.member,
                        selected && styles.memberSelected,
                        unavailable && !selected && styles.memberBusy,
                        pressed && styles.pressed,
                      ]}>
                      {member.avatar_url ? (
                        <Image source={{ uri: member.avatar_url }} style={styles.avatar} />
                      ) : (
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>
                            {initialOf(member.full_name)}
                          </Text>
                        </View>
                      )}
                      <View style={styles.memberText}>
                        <Text style={styles.memberName} numberOfLines={1}>
                          {member.isCurrentUser ? `${member.full_name} (tú)` : member.full_name}
                        </Text>
                        {unavailable ? (
                          <Text style={styles.memberBusyText}>
                            {busy ? `Ocupado de ${busy.start} a ${busy.end}` : 'No disponible'}
                          </Text>
                        ) : null}
                      </View>
                      <MaterialCommunityIcons
                        name={
                          selected
                            ? 'check-circle'
                            : unavailable
                              ? 'calendar-remove-outline'
                              : 'circle-outline'
                        }
                        size={22}
                        color={selected ? C.accent : unavailable ? ToastColors.error : C.secondary}
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}

            {warning ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {warning}
              </Text>
            ) : selectedBusy.length > 0 ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {unavailableMessage(
                  selectedBusy[0].full_name,
                  busyById.get(selectedBusy[0].id) ?? null,
                )}{' '}
                Quítalo de la selección o cambia la hora.
              </Text>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <HoverPressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              onPress={() => void assign()}
              disabled={!canAssign}
              style={({ pressed, hovered }) => [
                styles.primaryButton,
                canAssign && (hovered ? LIME_GLOW_HOVER : LIME_GLOW),
                !canAssign && !saving && styles.disabled,
                pressed && styles.pressed,
              ]}>
              {saving ? (
                <LoadingIndicator size="small" />
              ) : (
                <Text style={styles.primaryButtonText}>{confirmLabel}</Text>
              )}
            </HoverPressable>
          </ScrollView>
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
    padding: 20,
    backgroundColor: Overlay.backdrop,
  },
  // Como «Solicitar cambio» en Tareas
  card: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '90%',
    borderRadius: 22,
    backgroundColor: C.background,
    borderWidth: 1,
    borderColor: C.border,
  },
  content: { gap: 14, padding: 20 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headerText: { flex: 1, gap: 2 },
  title: { fontFamily: FONT, fontSize: 24, fontWeight: '500', color: C.text },
  subtitle: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.secondary },
  hint: { fontFamily: FONT, fontSize: 12, fontWeight: '300', lineHeight: 18, color: C.secondary },
  label: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: C.secondary,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  slot: { flex: 1, fontFamily: FONT, fontSize: 13, fontWeight: '400', color: C.text },
  slotWarning: { color: ToastColors.error },
  list: { gap: 8 },
  member: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: C.border,
  },
  memberSelected: { borderColor: C.accent },
  memberBusy: { opacity: 0.55 },
  memberSkeleton: { borderColor: 'transparent', backgroundColor: Theme.surfaceBehind },
  skeletonAvatar: { width: 32, height: 32, borderRadius: 16 },
  skeletonName: { width: '50%', height: 12 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  avatarText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  memberText: { flex: 1, gap: 2 },
  memberName: { fontFamily: FONT, fontSize: 15, fontWeight: '400', color: C.text },
  memberBusyText: { fontFamily: FONT, fontSize: 12, fontWeight: '400', color: ToastColors.error },
  error: { fontFamily: FONT, fontSize: 13, lineHeight: 18, color: ToastColors.error },
  primaryButton: {
    minHeight: 48,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.buttonBorder,
    backgroundColor: C.accent,
  },
  primaryButtonText: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.onPrimary },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.78 },
});
