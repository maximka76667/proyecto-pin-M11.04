import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Modal, Pressable, Text } from '@/components/localized-ui';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Overlay, Theme } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import {
  formatAtTime,
  formatDayShortMonth,
  getAppLanguage,
  translateText,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';

const FONT = 'Aspekta';

export type SwapCandidate = {
  id: string;
  user_id: string;
  due_date: string;
  due_time: string | null;
  user: { id: string; full_name: string };
  task: { id: string; title: string };
  // Por qué chocaría con las tareas ya asignadas, o null (H8). Ignorar el calendario no lo salva:
  // las tareas asignadas nunca se pueden solapar
  conflict?: string | null;
};

export function formatSwapSlot(
  assignment: { due_date: string; due_time: string | null },
  language: AppLanguage = getAppLanguage(),
) {
  const day = formatDayShortMonth(new Date(`${assignment.due_date.slice(0, 10)}T00:00:00`), language);
  return assignment.due_time ? formatAtTime(day, assignment.due_time.slice(0, 5), language) : day;
}

type Props = {
  visible: boolean;
  taskTitle: string;
  assignment: { id: string; due_date: string; due_time: string | null } | null;
  onClose: () => void;
  onRequested: (recipientName: string) => void;
};

// Lista de tareas de compañeros con las que se puede intercambiar la tarea elegida. Si el servidor
// rechaza el cambio (por disponibilidad, otro intercambio pendiente, etc.), el aviso con el motivo
// se enseña aquí mismo sin cerrar la ventana
export function SwapModal({ visible, taskTitle, assignment, onClose, onRequested }: Props) {
  const language = useAppLanguage();
  const [candidates, setCandidates] = useState<SwapCandidate[]>([]);
  const [loading, setLoading] = useState(Boolean(visible && assignment));
  const [loadError, setLoadError] = useState('');
  const [swapError, setSwapError] = useState('');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // «Ignorar el calendario», como en el reparto: se guarda en la petición y al aceptarla
  // tampoco se mira. Las tareas ya asignadas siguen sin poder solaparse
  const [ignoreCalendar, setIgnoreCalendar] = useState(false);

  useEffect(() => {
    if (!visible || !assignment) return;
    let active = true;
    void (
      api(
        'GET',
        `/tasks/swap-requests/candidates?apartment_id=${encodeURIComponent(APARTMENT_ID)}` +
          `&from_assignment_id=${encodeURIComponent(assignment.id)}`,
      ) as Promise<SwapCandidate[]>
    )
      .then((data) => {
        if (active) setCandidates(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        if (active) setLoadError(errorMessage(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, assignment, reloadKey]);

  const retryLoad = () => {
    setLoading(true);
    setLoadError('');
    setSwapError('');
    setReloadKey((k) => k + 1);
  };

  const requestSwap = async (candidate: SwapCandidate) => {
    if (!assignment || sendingId !== null) return;
    setSendingId(candidate.id);
    setSwapError('');
    try {
      await api('POST', '/tasks/swap-requests', {
        from_assignment_id: assignment.id,
        to_assignment_id: candidate.id,
        ...(ignoreCalendar ? { ignore_calendar: true } : {}),
      });
      onRequested(candidate.user.full_name);
    } catch (e) {
      setSwapError(errorMessage(e));
    } finally {
      setSendingId(null);
    }
  };

  const handleClose = () => {
    if (sendingId !== null) return;
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      aria-label="Solicitar cambio">
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={handleClose}
        />
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text style={styles.title}>Solicitar cambio</Text>
            <HoverPressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              disabled={sendingId !== null}
              hitSlop={10}
              onPress={handleClose}
              style={({ pressed, hovered }) => [
                styles.closeButton,
                hovered && styles.closeHover,
                pressed && styles.pressed,
              ]}>
              <MaterialCommunityIcons name="close" size={20} color={C.text} />
            </HoverPressable>
          </View>

          {assignment ? (
            <Text style={styles.subtitle}>
              Elige la tarea de un compañero para cambiarla por «{taskTitle}» (
              {formatSwapSlot(assignment, language)}).
            </Text>
          ) : null}

          {/* El mismo interruptor que en «Reparto de la semana» */}
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.toggleTitle}>Ignorar el calendario</Text>
              <Text style={styles.toggleHint}>
                {ignoreCalendar
                  ? 'No se mira si estáis ocupados, tampoco al aceptarlo. Las tareas ya asignadas siguen sin poder solaparse.'
                  : 'Los dos tenéis que estar libres en la hora de la otra tarea.'}
              </Text>
            </View>
            <Switch
              value={ignoreCalendar}
              onValueChange={(value) => {
                setIgnoreCalendar(value);
                setSwapError('');
              }}
              disabled={sendingId !== null}
              accessibilityLabel={translateText('Ignorar el calendario', language)}
              trackColor={{ false: C.segment, true: C.accent }}
              thumbColor={ignoreCalendar ? C.onPrimary : C.text}
              // En la web el círculo encendido usa activeThumbColor y no thumbColor
              {...({ activeThumbColor: C.onPrimary } as object)}
            />
          </View>

          {swapError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>No se puede realizar el cambio</Text>
              <Text style={styles.errorText}>{swapError}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.center}>
              <LoadingIndicator color={C.accent} />
            </View>
          ) : loadError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>No se pudieron cargar las tareas</Text>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={retryLoad}
                style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            </View>
          ) : candidates.length === 0 ? (
            <Text style={styles.empty}>
              No hay tareas de compañeros disponibles para intercambiar ahora mismo.
            </Text>
          ) : (
            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.list}
              showsVerticalScrollIndicator={false}>
              {candidates.map((candidate) => {
                const isSending = sendingId === candidate.id;
                const blocked = Boolean(candidate.conflict);
                return (
                  <HoverPressable
                    key={candidate.id}
                    accessibilityRole="button"
                    accessibilityLabel={
                      blocked
                        ? `${candidate.task.title}, ${candidate.user.full_name}, ${formatSwapSlot(candidate)}. No disponible: ${candidate.conflict}`
                        : undefined
                    }
                    aria-disabled={blocked}
                    disabled={sendingId !== null || blocked}
                    onPress={() => void requestSwap(candidate)}
                    style={({ pressed, hovered }) => [
                      styles.candidate,
                      hovered && sendingId === null && !blocked && styles.candidateHover,
                      pressed && styles.pressed,
                      sendingId !== null && !isSending && styles.candidateDim,
                    ]}>
                    <View style={styles.candidateIcon}>
                      <MaterialCommunityIcons name="swap-horizontal" size={18} color={C.accent} />
                    </View>
                    <View style={styles.candidateCopy}>
                      <Text style={styles.candidateTitle} numberOfLines={1}>
                        {candidate.task.title}
                      </Text>
                      <Text style={styles.candidateMeta} numberOfLines={1}>
                        {`${candidate.user.full_name}, ${formatSwapSlot(candidate, language)}`}
                      </Text>
                      {blocked ? (
                        <Text style={styles.candidateConflict}>{candidate.conflict}</Text>
                      ) : null}
                    </View>
                    {isSending ? (
                      <ActivityIndicator size="small" color={C.accent} />
                    ) : blocked ? (
                      <MaterialCommunityIcons name="block-helper" size={18} color={C.secondary} />
                    ) : (
                      <MaterialCommunityIcons name="chevron-right" size={20} color={C.secondary} />
                    )}
                  </HoverPressable>
                );
              })}
            </ScrollView>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={sendingId !== null}
            onPress={handleClose}
            style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}>
            <Text style={styles.cancelText}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '500', color: C.text },
  toggleHint: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 17,
    color: C.secondary,
  },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: Overlay.backdrop,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '85%',
    gap: 14,
    padding: 20,
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontFamily: FONT, fontSize: 22, fontWeight: '600', color: C.text },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
  },
  closeHover: { backgroundColor: C.segment },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },
  errorBox: {
    gap: 4,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.error,
    backgroundColor: Theme.surfaceBehind,
  },
  errorTitle: { fontFamily: FONT, fontSize: 13, fontWeight: '600', color: C.error },
  errorText: { fontFamily: FONT, fontSize: 13, fontWeight: '400', lineHeight: 18, color: C.text },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: C.segment,
  },
  retryText: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: C.text },
  center: { alignItems: 'center', paddingVertical: 28 },
  empty: {
    paddingVertical: 20,
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    lineHeight: 18,
    textAlign: 'center',
    color: C.secondary,
  },
  listScroll: { maxHeight: 320 },
  list: { gap: 8 },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: Theme.surfaceBehind,
  },
  candidateHover: { borderColor: C.accent },
  candidateDim: { opacity: 0.6 },
  candidateIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.surface,
  },
  candidateCopy: { flex: 1, gap: 2 },
  candidateTitle: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.text },
  candidateMeta: { fontFamily: FONT, fontSize: 12, fontWeight: '300', color: C.secondary },
  candidateConflict: {
    marginTop: 2,
    fontFamily: FONT,
    fontSize: 12,
    lineHeight: 16,
    color: C.error,
  },
  cancelButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.segment,
  },
  cancelText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  pressed: { opacity: 0.75 },
});
