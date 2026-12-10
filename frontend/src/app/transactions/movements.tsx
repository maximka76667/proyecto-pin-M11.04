import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteTarget, ExpenseSheet } from '@/components/expense-sheet';
import { EditExpenseCard } from '@/components/expense-form-cards';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette, expenseIcon, expenseTone } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { removeExpenseIcon, useExpenseIcons } from '@/lib/expense-icons';
import {
  ExpenseListEntry,
  ExpensePage,
  expenseCategory,
  expensesPageUrl,
  myBalanceCents,
  myReceiptBalanceCents,
  signedAmount,
} from '@/lib/expenses';

const C = ExpensePalette;
const FONT = 'Aspekta';
// M9: los movimientos llegan de 30 en 30 («Cargar más»); antes se pedía todo el historial
const PAGE_SIZE = 30;

// Une la página nueva a lo que ya había sin repetir ninguna entrada
function appendPage(current: ExpenseListEntry[], next: ExpenseListEntry[]) {
  const seen = new Set(current.map(({ id }) => id));
  return [...current, ...next.filter(({ id }) => !seen.has(id))];
}
const categoryLabels: Record<string, string> = {
  supplies: 'Compra',
  utilities: 'Suministros',
  maintenance: 'Hogar',
  entertainment: 'Ocio',
  other: 'Otro',
  payment: 'Pago',
  pending: 'Pendiente',
};

function titleFor(entry: ExpenseListEntry) {
  return entry.kind === 'receipt'
    ? 'Ticket'
    : entry.concept || categoryLabels[entry.category] || entry.category;
}

function balanceFor(entry: ExpenseListEntry) {
  return entry.kind === 'receipt'
    ? myReceiptBalanceCents(entry, USER_ID)
    : myBalanceCents(entry, USER_ID);
}

function dateLabel(date: string) {
  return new Date(date).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

function dateKey(date: string) {
  const parsed = new Date(date);
  return `${parsed.getFullYear()}-${parsed.getMonth()}-${parsed.getDate()}`;
}

export default function Movements() {
  const customIcons = useExpenseIcons();
  const [entries, setEntries] = useState<ExpenseListEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = entries.find(({ id }) => id === selectedId) ?? null;
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteError, setDeleteError] = useState('');
  // Un doble toque en «Eliminar» mandaba dos DELETE y el error del segundo se quedaba guardado
  // para el siguiente diálogo (F14). El ref corta el segundo toque antes de que se pinte el estado
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const closeDelete = () => {
    if (deletingRef.current) return;
    setDeleteTarget(null);
    setDeleteError('');
  };

  const deleteMovement = async () => {
    if (!deleteTarget || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      await api(
        'DELETE',
        `/${deleteTarget.kind === 'receipt' ? 'receipts' : 'expenses'}/${deleteTarget.id}?version=${deleteTarget.version}`,
      );
      if (deleteTarget.kind === 'expense') removeExpenseIcon(deleteTarget.id);
      setRefreshKey((key) => key + 1);
      setDeleteTarget(null);
    } catch (e) {
      setDeleteError(errorMessage(e));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        setLoading(true);
        setError('');
        try {
          const page = (await api('GET', expensesPageUrl(APARTMENT_ID, PAGE_SIZE))) as ExpensePage;
          if (!active) return;
          setEntries(page.items);
          setNextCursor(page.next_cursor);
          setMoreError('');
        } catch (e) {
          if (active) setError(errorMessage(e));
        } finally {
          if (active) setLoading(false);
        }
      };
      void load();
      return () => {
        active = false;
      };
      // refreshKey intentionally triggers a reload after a mutation.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refreshKey]),
  );

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = (await api(
        'GET',
        expensesPageUrl(APARTMENT_ID, PAGE_SIZE, nextCursor),
      )) as ExpensePage;
      setEntries((current) => appendPage(current, page.items));
      setNextCursor(page.next_cursor);
    } catch (e) {
      setMoreError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const groups: { key: string; date: string; entries: ExpenseListEntry[] }[] = [];
  for (const entry of entries) {
    const key = dateKey(entry.date);
    const group = groups.find((candidate) => candidate.key === key);
    if (group) group.entries.push(entry);
    else groups.push({ key, date: entry.date, entries: [entry] });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <BackButton label="Volver a Gastos" onPress={() => router.replace('/transactions')} />
        <View style={styles.header}>
          <Text style={styles.title}>MOVIMIENTOS</Text>
          <Text style={styles.subtitle}>Comprueba las transacciones detalladas</Text>
        </View>
        {loading && entries.length === 0 ? (
          // Un día con tres filas, como la lista de verdad: concepto a la izquierda, cantidad y
          // quién pagó a la derecha
          <Skeleton label="Cargando movimientos" style={[styles.group, styles.firstGroup]}>
            <SkeletonBlock style={styles.skeletonDate} />
            <View style={styles.rows}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={[styles.row, styles.skeletonRow]}>
                  <SkeletonBlock style={styles.skeletonIcon} />
                  <SkeletonBlock style={styles.skeletonName} />
                  <View style={styles.rowMeta}>
                    <SkeletonBlock style={styles.skeletonAmount} />
                    <SkeletonBlock style={styles.skeletonPaidBy} />
                  </View>
                </View>
              ))}
            </View>
          </Skeleton>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!loading && entries.length === 0 && !error ? (
          <Text style={styles.empty}>Aún no hay movimientos.</Text>
        ) : null}
        {groups.map((group, index) => (
          <View key={group.key} style={[styles.group, index === 0 && styles.firstGroup]}>
            <Text style={styles.dateHeading}>{dateLabel(group.date)}</Text>
            <View style={styles.rows}>
              {group.entries.map((entry) => {
                const balance = balanceFor(entry);
                const category = expenseCategory(entry);
                const tone = expenseTone(category);
                const iconName =
                  entry.kind === 'receipt'
                    ? 'receipt-text-outline'
                    : (customIcons[entry.id] ?? expenseIcon(category));
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={entry.id}
                    onPress={() => setSelectedId(entry.id)}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        backgroundColor: tone.background,
                        borderColor: tone.border,
                      },
                      pressed && styles.pressed,
                    ]}>
                    <View style={[styles.rowIcon, { backgroundColor: tone.iconBackground }]}>
                      <MaterialCommunityIcons name={iconName} size={20} color={tone.border} />
                    </View>
                    <View style={styles.rowCopy}>
                      <Text numberOfLines={1} style={styles.name}>
                        {titleFor(entry)}
                      </Text>
                    </View>
                    <View style={styles.rowMeta}>
                      <Text style={styles.amount}>{signedAmount(balance).replace(' €', '€')}</Text>
                      <Text numberOfLines={1} style={styles.paidBy}>
                        {entry.paidByCurrentUser
                          ? 'pagado por ti'
                          : `pagado por ${entry.payer.full_name.split(' ')[0]}`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        {nextCursor && !loading ? (
          <View style={styles.more}>
            {moreError ? <Text style={styles.error}>{moreError}</Text> : null}
            <HoverPressable
              accessibilityRole="button"
              onPress={() => void loadMore()}
              disabled={loadingMore}
              aria-busy={loadingMore}
              style={({ pressed, hovered }) => [
                styles.moreButton,
                hovered && styles.moreButtonHover,
                pressed && styles.pressed,
              ]}>
              {loadingMore ? (
                <LoadingIndicator color={C.text} />
              ) : (
                <Text style={styles.moreText}>Cargar más</Text>
              )}
            </HoverPressable>
          </View>
        ) : null}
      </ScrollView>
      <ExpenseSheet
        entry={selected}
        userId={USER_ID}
        onClose={() => setSelectedId(null)}
        onEdit={(id) => {
          setSelectedId(null);
          setEditingExpenseId(id);
        }}
        onDelete={(target) => {
          setSelectedId(null);
          setDeleteError('');
          setDeleteTarget(target);
        }}
      />
      <EditExpenseCard
        id={editingExpenseId}
        visible={editingExpenseId !== null}
        onClose={() => setEditingExpenseId(null)}
        onSaved={() => {
          setEditingExpenseId(null);
          setRefreshKey((key) => key + 1);
        }}
      />
      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={closeDelete}
        // El nombre del diálogo para el lector de pantalla, el mismo que su título (RNF-02,
        // hallazgo 4)
        aria-label="Eliminar movimiento">
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmation}>
            <MaterialCommunityIcons name="trash-can-outline" size={26} color={C.error} />
            <Text style={styles.name}>Eliminar movimiento</Text>
            <Text style={styles.paidBy}>¿Quieres eliminar este gasto?</Text>
            {deleteError ? <Text style={styles.error}>{deleteError}</Text> : null}
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                onPress={closeDelete}
                disabled={deleting}
                aria-disabled={deleting}
                style={styles.cancelButton}>
                <Text style={styles.name}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void deleteMovement()}
                disabled={deleting}
                aria-disabled={deleting}
                aria-busy={deleting}
                style={styles.deleteButton}>
                <Text style={styles.deleteButtonText}>{deleting ? 'Eliminando…' : 'Eliminar'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 393,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 21,
    paddingBottom: 78,
  },
  header: { marginTop: 8 },
  title: {
    fontFamily: FONT,
    fontSize: 36,
    lineHeight: 43,
    fontWeight: '500',
    letterSpacing: 0,
    color: C.text,
  },
  subtitle: {
    marginTop: -7,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 22,
    letterSpacing: 0,
    color: C.text,
  },
  group: { marginTop: 36 },
  firstGroup: { marginTop: 59 },
  dateHeading: {
    marginLeft: 1,
    marginBottom: 9,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 22,
    letterSpacing: -0.5,
    color: C.text,
    textTransform: 'lowercase',
  },
  rows: { gap: 12 },
  row: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingLeft: 12,
    paddingRight: 20,
    borderWidth: 1,
    borderRadius: 30,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowCopy: { flex: 1, minWidth: 0 },
  // Con un nombre largo, «pagado por …» se corta y no saca de la fila el concepto (H30)
  rowMeta: { flexShrink: 1, minWidth: 0, maxWidth: '45%', alignItems: 'flex-end' },
  name: { fontFamily: FONT, fontSize: 16, lineHeight: 22, color: C.text },
  paidBy: {
    marginTop: -3,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 22,
    letterSpacing: 0,
    color: C.secondary,
  },
  amount: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  empty: { fontFamily: FONT, fontSize: 14, color: C.muted },
  skeletonDate: { width: 90, marginLeft: 1, marginTop: 7, marginBottom: 15 },
  skeletonRow: { borderColor: C.segment },
  skeletonIcon: { width: 38, height: 38, borderRadius: 19 },
  skeletonName: { flex: 1, maxWidth: 130, height: 12, borderRadius: 6 },
  skeletonAmount: { width: 60, height: 14, borderRadius: 7 },
  skeletonPaidBy: { width: 80, marginTop: 7 },
  pressed: { opacity: 0.78 },
  error: { fontFamily: FONT, fontSize: 13, color: C.error },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Overlay.backdrop,
  },
  confirmation: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    gap: 12,
    padding: 24,
    borderRadius: 22,
    backgroundColor: C.surface,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: ExpensePalette.segment,
  },
  deleteButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: ExpensePalette.danger,
  },
  deleteButtonText: { fontFamily: FONT, fontSize: 14, fontWeight: '700', color: C.text },
  more: { gap: 8, marginTop: 20, alignItems: 'center' },
  moreButton: {
    minHeight: 44,
    minWidth: 160,
    paddingHorizontal: 22,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  moreButtonHover: { backgroundColor: C.border },
  moreText: { fontFamily: FONT, fontSize: 15, fontWeight: '600', color: C.text },
});
