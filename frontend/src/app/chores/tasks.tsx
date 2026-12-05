import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AssignModal } from '@/components/assign-modal';
import { DeleteChoreDialog } from '@/components/delete-chore-dialog';
import { Toast } from '@/components/toast';
import { BackButton } from '@/components/back-button';
import { BottomNavSpacer } from '@/components/bottom-nav';
import {
  ChoreSheet,
  FREQUENCY_LABELS,
  choreCategoryInfo,
  formatAssignmentWhen,
  type ChoreAssignment,
  type HouseChore,
} from '@/components/chore-sheet';
import { HoverPressable } from '@/components/hover-pressable';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { APARTMENT_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Overlay, Theme } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';

const FONT = 'Aspekta';

const notices: Record<string, string> = {
  created: 'Tarea creada correctamente.',
  updated: 'Tarea actualizada correctamente.',
};

export default function HouseChoresScreen() {
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  const [tasks, setTasks] = useState<HouseChore[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<HouseChore | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [message, setMessage] = useState('');
  // La tarea que se está asignando a mano (desde su hoja)
  const [assigning, setAssigning] = useState<HouseChore | null>(null);
  // Quitar una asignación (la tarea se conserva)
  const [assignmentToDelete, setAssignmentToDelete] = useState<{
    chore: HouseChore;
    assignment: ChoreAssignment;
  } | null>(null);
  const [assignmentDeleting, setAssignmentDeleting] = useState(false);
  const [assignmentDeleteError, setAssignmentDeleteError] = useState('');

  const confirmAssignmentDelete = async () => {
    if (!assignmentToDelete || assignmentDeleting) return;
    setAssignmentDeleting(true);
    setAssignmentDeleteError('');
    try {
      await api(
        'DELETE',
        `/tasks/assignments/${encodeURIComponent(assignmentToDelete.assignment.id)}`,
      );
      setAssignmentToDelete(null);
      setMessage('Asignación eliminada. La tarea se conserva.');
      await loadTasks(true);
    } catch (e) {
      setAssignmentDeleteError(errorMessage(e));
    } finally {
      setAssignmentDeleting(false);
    }
  };

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = (await api(
        'GET',
        `/tasks?apartment_id=${encodeURIComponent(APARTMENT_ID)}`,
      )) as HouseChore[];
      setTasks(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTasks();
    }, [loadTasks]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTasks(true);
    setRefreshing(false);
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chores' as Href);
  };

  const selectedTask = tasks.find((t) => t.id === selectedId) ?? null;
  const noticeText = notice ? notices[notice] : undefined;

  const confirmDelete = async () => {
    if (!taskToDelete || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await api('DELETE', `/tasks/${encodeURIComponent(taskToDelete.id)}`);
      setTaskToDelete(null);
      setMessage('Tarea eliminada correctamente.');
      await loadTasks(true);
    } catch (e) {
      setDeleteError(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={C.accent}
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <BackButton onPress={goBack} />
          <Text accessibilityRole="header" style={styles.title}>
            TAREAS
          </Text>
          <Text style={styles.subtitle}>Personaliza las tareas necesarias en el hogar</Text>
        </View>

        {loading ? (
          // La forma de la lista: filas con su icono, el nombre y la frecuencia, latiendo
          <Skeleton label="Cargando las tareas" style={styles.list}>
            {[0, 1, 2, 3, 4].map((index) => (
              <View key={index} style={[styles.row, styles.skeletonRow]}>
                <SkeletonBlock style={styles.skeletonIcon} />
                <View style={styles.skeletonTitleBox}>
                  <SkeletonBlock
                    style={[styles.skeletonTitle, index % 2 === 1 && styles.skeletonTitleShort]}
                  />
                </View>
                <SkeletonBlock style={styles.skeletonFrequency} />
              </View>
            ))}
          </Skeleton>
        ) : error ? (
          <View style={styles.retry}>
            <Text style={styles.error}>{error}</Text>
            <HoverPressable accessibilityRole="button" onPress={() => void loadTasks()}>
              {({ hovered }) => (
                <Text style={[styles.link, hovered && styles.linkHover]}>Reintentar</Text>
              )}
            </HoverPressable>
          </View>
        ) : tasks.length === 0 ? (
          <Text style={styles.empty}>Todavía no se ha creado ninguna tarea.</Text>
        ) : (
          <View style={styles.list}>
            {tasks.map((task) => {
              const category = choreCategoryInfo(task.category);
              const frequency = FREQUENCY_LABELS[task.frequency] ?? task.frequency;
              return (
                <HoverPressable
                  key={task.id}
                  accessibilityRole="button"
                  onPress={() => setSelectedId(task.id)}
                  style={({ pressed, hovered }) => [
                    styles.row,
                    hovered && styles.rowHover,
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.rowIcon}>
                    <MaterialCommunityIcons name={category.icon} size={18} color={C.accent} />
                  </View>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {task.title}
                  </Text>
                  <Text style={styles.rowFrequency}>{frequency}</Text>
                </HoverPressable>
              );
            })}
          </View>
        )}

        <HoverPressable
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/chores/create', params: { returnTo: '/chores/tasks' } })
          }
          style={({ pressed, hovered }) => [
            styles.addButton,
            hovered && styles.addButtonHover,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.addButtonText}>Añadir tarea</Text>
        </HoverPressable>

        <HoverPressable
          accessibilityRole="link"
          onPress={() => router.push('/task-preferences' as Href)}>
          {({ hovered }) => (
            <Text style={[styles.link, styles.preferencesLink, hovered && styles.linkHover]}>
              Preferencias
            </Text>
          )}
        </HoverPressable>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 22 + 32) */}
        <BottomNavSpacer overlap={54} />
      </ScrollView>

      <ChoreSheet
        chore={selectedTask}
        onClose={() => setSelectedId(null)}
        onEdit={(chore) => {
          setSelectedId(null);
          router.push({
            pathname: '/chores/edit',
            params: { taskId: chore.id, returnTo: '/chores/tasks' },
          });
        }}
        onDelete={(chore) => {
          setSelectedId(null);
          setDeleteError('');
          setTaskToDelete(chore);
        }}
        onAssign={(chore) => {
          setSelectedId(null);
          setAssigning(chore);
        }}
        onDeleteAssignment={(assignment) => {
          if (!selectedTask) return;
          setSelectedId(null);
          setAssignmentDeleteError('');
          setAssignmentToDelete({ chore: selectedTask, assignment });
        }}
      />
      <DeleteChoreDialog
        visible={assignmentToDelete !== null}
        chore={
          assignmentToDelete
            ? {
                title: assignmentToDelete.chore.title,
                assignments: assignmentToDelete.chore.assignments ?? [],
              }
            : null
        }
        assignmentDescription={
          assignmentToDelete
            ? `${assignmentToDelete.assignment.user?.full_name ?? 'Sin nombre'} · ${formatAssignmentWhen(
                assignmentToDelete.assignment.due_date,
                assignmentToDelete.assignment.due_time,
              )}`
            : undefined
        }
        deleting={assignmentDeleting}
        error={assignmentDeleteError}
        onCancel={() => {
          if (!assignmentDeleting) setAssignmentToDelete(null);
        }}
        onConfirm={() => void confirmAssignmentDelete()}
      />
      {assigning ? (
        <AssignModal
          key={assigning.id}
          task={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={(count) => {
            setAssigning(null);
            setMessage(`Tarea asignada a ${count} ${count === 1 ? 'persona' : 'personas'}.`);
            void loadTasks(true);
          }}
        />
      ) : null}

      <Modal
        visible={taskToDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setTaskToDelete(null);
        }}
        aria-label="Eliminar tarea">
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!deleting) setTaskToDelete(null);
            }}
          />
          <View style={styles.confirmCard} accessibilityViewIsModal>
            <Text style={styles.confirmTitle}>Eliminar tarea</Text>
            <Text style={styles.confirmMessage}>
              {`“${taskToDelete?.title ?? ''}” se eliminará para todas las personas del hogar.${taskToDelete?.assignments && taskToDelete.assignments.length > 0 ? ' También se eliminarán sus asignaciones.' : ''}`}
            </Text>
            {deleteError ? <Text style={styles.error}>{deleteError}</Text> : null}
            <View style={styles.confirmActions}>
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                onPress={() => setTaskToDelete(null)}
                style={({ pressed }) => [
                  styles.confirmButton,
                  styles.cancelBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                aria-busy={deleting}
                disabled={deleting}
                onPress={() => void confirmDelete()}
                style={({ pressed }) => [
                  styles.confirmButton,
                  styles.deleteBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.deleteBtnText}>{deleting ? 'Eliminando…' : 'Eliminar'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Toast
        visible={Boolean(message || noticeText)}
        onDismiss={() => {
          setMessage('');
          if (notice) router.setParams({ notice: undefined });
        }}
        duration={3500}>
        {message || noticeText || ''}
      </Toast>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 22,
  },
  header: { gap: 6 },
  title: {
    fontFamily: FONT,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '300',
    color: C.text,
  },
  center: { alignItems: 'center', paddingVertical: 40 },
  retry: { alignItems: 'center', gap: 10, paddingVertical: 32 },
  error: { fontFamily: FONT, fontSize: 14, color: C.error, textAlign: 'center' },
  empty: {
    paddingVertical: 24,
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '300',
    color: C.secondary,
    textAlign: 'center',
  },
  list: { gap: 12 },
  skeletonRow: { borderColor: 'transparent' },
  skeletonIcon: { width: 32, height: 32, borderRadius: 16 },
  skeletonTitleBox: { flex: 1 },
  skeletonTitle: { width: '60%', height: 12 },
  skeletonTitleShort: { width: '42%' },
  skeletonFrequency: { width: 52, height: 10 },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  rowHover: { borderColor: C.text, backgroundColor: C.segment },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.surfaceBehind,
  },
  rowTitle: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '400',
    color: C.text,
  },
  rowFrequency: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    color: C.secondary,
  },
  addButton: {
    alignSelf: 'center',
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: 20,
    backgroundColor: C.accent,
  },
  addButtonHover: { transform: [{ scale: 1.04 }], ...LIME_GLOW },
  addButtonText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.onPrimary },
  link: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.secondary,
    textDecorationLine: 'underline',
  },
  preferencesLink: { alignSelf: 'center' },
  linkHover: { color: C.text },
  pressed: { opacity: 0.75 },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Overlay.backdrop,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 380,
    gap: 12,
    padding: 22,
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  confirmTitle: { fontFamily: FONT, fontSize: 22, fontWeight: '600', color: C.text },
  confirmMessage: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '300',
    lineHeight: 20,
    color: C.secondary,
  },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  confirmButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  cancelBtn: { backgroundColor: C.segment },
  cancelBtnText: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  deleteBtn: { backgroundColor: C.error },
  deleteBtnText: { fontFamily: FONT, fontSize: 14, fontWeight: '600', color: C.onPrimary },
});
