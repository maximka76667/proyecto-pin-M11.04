import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { ComponentRef, useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BackButton } from '@/components/back-button';
import { DateRangeSheet, DayRange, rangeLabel } from '@/components/date-range-sheet';
import { ChoiceChip } from '@/components/form-kit';
import { Modal, Pressable, Text } from '@/components/localized-ui';
import { PageTabs } from '@/components/page-tabs';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteTarget, ExpenseSheet } from '@/components/expense-sheet';
import { EditExpenseCard } from '@/components/expense-form-cards';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette, expenseIcon, expenseTone } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { removeExpenseIcon, useExpenseIcons } from '@/lib/expense-icons';
import { formatDayLongMonth, getAppLanguage, translateText, useAppLanguage } from '@/lib/i18n';
import {
  ExpenseListEntry,
  ExpenseNumberedPage,
  expenseCategory,
  expensesNumberedPageUrl,
  myBalanceCents,
  myReceiptBalanceCents,
  signedAmount,
} from '@/lib/expenses';
import { dateKey as dayKey } from '@/lib/week';

const C = ExpensePalette;
const FONT = 'Aspekta';
// Páginas numeradas de 20 movimientos (un ticket cuenta como uno), en lugar de una lista que
// crecía con «Cargar más» y obligaba a bajar mucho para llegar a lo de hace meses
const PAGE_SIZE = 20;

type Filter = 'all' | 'month' | 'lastMonth' | 'custom';

// Del primer al último día del mes actual (0) o del anterior (-1)
function monthRange(offset: number): DayRange {
  const now = new Date();
  return {
    from: dayKey(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    to: dayKey(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  };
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

// «3 de noviembre», con el año si no es este (al filtrar se llega a gastos antiguos)
function dateLabel(date: string) {
  const parsed = new Date(date);
  const language = getAppLanguage();
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  if (language !== 'es') {
    const label = formatDayLongMonth(parsed, language);
    return sameYear ? label : `${label} ${parsed.getFullYear()}`;
  }
  return parsed.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function dateKey(date: string) {
  const parsed = new Date(date);
  return `${parsed.getFullYear()}-${parsed.getMonth()}-${parsed.getDate()}`;
}

export default function Movements() {
  useAppLanguage();
  const customIcons = useExpenseIcons();
  const [entries, setEntries] = useState<ExpenseListEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  // Filtro por días y página: la que se pide y la que devuelve el servidor (si ya no existe,
  // por ejemplo tras borrar, devuelve la última)
  const [filter, setFilter] = useState<Filter>('all');
  const [customRange, setCustomRange] = useState<DayRange | null>(null);
  const [rangeSheetOpen, setRangeSheetOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [shownPage, setShownPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const filtersRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const range =
    filter === 'month'
      ? monthRange(0)
      : filter === 'lastMonth'
        ? monthRange(-1)
        : filter === 'custom'
          ? customRange
          : null;
  const rangeFrom = range?.from ?? null;
  const rangeTo = range?.to ?? null;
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
          const result = (await api(
            'GET',
            expensesNumberedPageUrl(
              APARTMENT_ID,
              page,
              PAGE_SIZE,
              rangeFrom && rangeTo ? { from: rangeFrom, to: rangeTo } : null,
            ),
          )) as ExpenseNumberedPage;
          if (!active) return;
          setEntries(result.items);
          setShownPage(result.page ?? page);
          setTotalPages(result.total_pages ?? 1);
          setTotal(result.total ?? result.items.length);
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
    }, [refreshKey, page, rangeFrom, rangeTo]),
  );

  // Otra página u otro filtro: la lista se vacía (sale el esqueleto) y se vuelve arriba
  const goToPage = (next: number) => {
    setEntries([]);
    setPage(next);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const chooseFilter = (next: Filter, nextRange: DayRange | null = customRange) => {
    setCustomRange(nextRange);
    setFilter(next);
    setEntries([]);
    setPage(1);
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
      <ScrollView ref={scrollRef} contentContainerStyle={styles.container}>
        <BackButton label="Volver a Gastos" onPress={() => router.replace('/transactions')} />
        <View style={styles.header}>
          <Text style={styles.title}>MOVIMIENTOS</Text>
          <Text style={styles.subtitle}>Comprueba las transacciones detalladas</Text>
        </View>
        {/* Filtro por días: los atajos más usados y un calendario para cualquier día o rango */}
        <ScrollView
          ref={filtersRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filters}
          contentContainerStyle={styles.filtersContent}
          accessibilityLabel={translateText('Filtrar por fechas')}>
          <ChoiceChip
            label="Todo"
            selected={filter === 'all'}
            onPress={() => chooseFilter('all')}
          />
          <ChoiceChip
            label="Este mes"
            selected={filter === 'month'}
            onPress={() => chooseFilter('month')}
          />
          <ChoiceChip
            label="Mes pasado"
            selected={filter === 'lastMonth'}
            onPress={() => chooseFilter('lastMonth')}
          />
          <ChoiceChip
            label={filter === 'custom' && customRange ? rangeLabel(customRange) : 'Fechas'}
            icon="calendar-range"
            selected={filter === 'custom'}
            onPress={() => setRangeSheetOpen(true)}
          />
        </ScrollView>
        {!loading && !error && total > 0 ? (
          <Text style={styles.count}>
            {`${total} ${total === 1 ? 'movimiento' : 'movimientos'}`}
            {totalPages > 1 ? `, página ${shownPage} de ${totalPages}` : ''}
          </Text>
        ) : null}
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
          <Text style={[styles.empty, styles.emptySpace]}>
            {range ? 'No hay movimientos en estas fechas.' : 'Aún no hay movimientos.'}
          </Text>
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
        {!loading && totalPages > 1 ? (
          <View style={styles.pages}>
            <PageTabs page={shownPage} total={totalPages} onChange={goToPage} />
          </View>
        ) : null}
      </ScrollView>
      <DateRangeSheet
        visible={rangeSheetOpen}
        initial={filter === 'custom' ? customRange : null}
        onClose={() => setRangeSheetOpen(false)}
        onApply={(picked) => {
          setRangeSheetOpen(false);
          chooseFilter('custom', picked);
          // El chip de las fechas es el último: que se vea entero
          setTimeout(() => filtersRef.current?.scrollToEnd({ animated: true }), 50);
        }}
      />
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
  filters: { marginTop: 24, marginHorizontal: -20, flexGrow: 0 },
  filtersContent: { gap: 8, paddingHorizontal: 20 },
  count: {
    marginTop: 14,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },
  group: { marginTop: 36 },
  firstGroup: { marginTop: 24 },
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
  emptySpace: { marginTop: 24 },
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
  pages: { marginTop: 32 },
});
