import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Snackbar } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteTarget, ExpenseSheet } from '@/components/expense-sheet';
import { EditExpenseCard, NewExpenseCard } from '@/components/expense-form-cards';
import { SettleUpCard } from '@/components/settle-up';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette, expenseIcon, expenseTone } from '@/constants/expense-palette';
import { api, errorMessage } from '@/lib/api';
import {
  ExpenseListEntry,
  expenseCategory,
  myBalanceCents,
  myReceiptBalanceCents,
  signedAmount,
} from '@/lib/expenses';

const C = ExpensePalette;
const FONT = 'Aspekta';

const notices: Record<string, string> = {
  receipt: 'Gasto del ticket guardado. Tu balance se ha actualizado.',
  updated: 'Gasto actualizado correctamente.',
};

type PersonalSummary = {
  miResumen: { esDeudor: boolean; monto: number; conceptos: string[] };
  mensaje: string;
};
type DisplayTransaction = DeleteTarget;

const categoryLabels: Record<string, string> = {
  supplies: 'Compra',
  utilities: 'Suministros',
  maintenance: 'Hogar',
  entertainment: 'Ocio',
  other: 'Otro',
  payment: 'Pago',
  pending: 'Pendiente',
};

function formatBalance(amount: number) {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return `${sign}${Math.abs(amount).toLocaleString('es-ES', { maximumFractionDigits: 1 })}`;
}

function shortDate(date: string) {
  return new Date(date)
    .toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
    .replace('.', '');
}

function entryTitle(entry: ExpenseListEntry) {
  if (entry.kind === 'receipt') return 'Ticket';
  return entry.concept || categoryLabels[entry.category] || entry.category;
}

function entryBalance(entry: ExpenseListEntry) {
  return entry.kind === 'receipt'
    ? myReceiptBalanceCents(entry, USER_ID)
    : myBalanceCents(entry, USER_ID);
}

export default function Transactions() {
  const { notice, settleUp, newExpense, editExpense } = useLocalSearchParams<{
    notice?: string;
    settleUp?: string;
    newExpense?: string;
    editExpense?: string;
  }>();
  const settlementCardVisible = settleUp === '1';
  const newExpenseVisible = newExpense === '1';
  const editingExpenseId = editExpense ?? null;
  const [summary, setSummary] = useState<PersonalSummary | null>(null);
  const [transactions, setTransactions] = useState<ExpenseListEntry[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = transactions.find(({ id }) => id === selectedId) ?? null;
  const [transactionToDelete, setTransactionToDelete] = useState<DisplayTransaction | null>(null);
  const noticeText = notice ? notices[notice] : undefined;
  const [lastNoticeText, setLastNoticeText] = useState('');

  const clearActionParams = () => {
    router.setParams({ settleUp: undefined, newExpense: undefined, editExpense: undefined });
  };

  const dismissNotice = () => {
    setLastNoticeText(noticeText ?? '');
    router.setParams({ notice: undefined });
  };

  const deleteTransaction = async () => {
    if (!transactionToDelete) return;
    try {
      const { kind, id, version } = transactionToDelete;
      await api(
        'DELETE',
        `/${kind === 'receipt' ? 'receipts' : 'expenses'}/${id}?version=${version}`,
      );
      setTransactionToDelete(null);
      setSuccess('Gasto eliminado correctamente.');
      setRefreshKey((key) => key + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        setLoading(true);
        setError('');
        try {
          const loaded = (await api(
            'GET',
            `/expenses?apartment_id=${encodeURIComponent(APARTMENT_ID)}`,
          )) as ExpenseListEntry[];
          if (active) setTransactions(loaded);
          const balance = (await api(
            'GET',
            `/transactions/${encodeURIComponent(APARTMENT_ID)}/my-summary`,
          )) as PersonalSummary;
          if (active) setSummary(balance);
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

  const refreshTransactions = () => {
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    setTimeout(() => setRefreshing(false), 500);
  };

  const preview = transactions.slice(0, 2);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refreshTransactions}
            tintColor={C.accent}
          />
        }>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>GASTOS</Text>
            <Text style={styles.subtitle}>Consulta los movimientos</Text>
          </View>
          <Pressable
            accessibilityLabel="Añadir gasto"
            onPress={() =>
              router.setParams({ settleUp: undefined, editExpense: undefined, newExpense: '1' })
            }
            style={styles.addButton}>
            <MaterialCommunityIcons name="plus" size={24} color={C.onPrimary} />
          </Pressable>
        </View>

        {summary ? (
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>BALANCE JOM</Text>
            <View style={styles.balanceAmountRow}>
              <Text style={styles.balanceAmount}>
                {formatBalance(
                  summary.miResumen.esDeudor ? -summary.miResumen.monto : summary.miResumen.monto,
                )}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/transactions/summary')}
              style={styles.balanceMessageButton}>
              <Text numberOfLines={1} style={styles.balanceMessage}>
                {summary.mensaje}
              </Text>
            </Pressable>
            <View pointerEvents="none" style={styles.balanceCutout} />
            <Pressable
              onPress={() =>
                router.setParams({
                  newExpense: undefined,
                  editExpense: undefined,
                  settleUp: settlementCardVisible ? undefined : '1',
                })
              }
              style={({ pressed }) => [styles.refundButton, pressed && styles.pressed]}>
              <Text style={styles.refundButtonText}>Solicitar reembolso</Text>
            </Pressable>
          </View>
        ) : null}

        {settlementCardVisible ? (
          <SettleUpCard
            apartmentId={APARTMENT_ID}
            refreshKey={refreshKey}
            onSettled={() => setRefreshKey((key) => key + 1)}
          />
        ) : null}

        {loading ? <LoadingIndicator color={C.accent} size="large" /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>MOVIMIENTOS</Text>
          <Pressable onPress={() => router.push('/transactions/movements')} style={styles.seeMore}>
            <Text style={styles.seeMoreText}>ver más</Text>
            <MaterialCommunityIcons name="chevron-right" size={16} color={C.secondary} />
          </Pressable>
        </View>

        {preview.length ? (
          <View style={styles.previewRow}>
            {preview.map((entry) => {
              const balance = entryBalance(entry);
              const category = expenseCategory(entry);
              const tone = expenseTone(category);
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => setSelectedId(entry.id)}
                  style={({ pressed }) => [
                    styles.movementCard,
                    {
                      backgroundColor: tone.background,
                      borderColor: tone.border,
                    },
                    pressed && styles.pressed,
                  ]}>
                  <View style={styles.movementTop}>
                    <View style={[styles.movementIcon, { backgroundColor: tone.iconBackground }]}>
                      <MaterialCommunityIcons
                        name={expenseIcon(category)}
                        size={20}
                        color={tone.border}
                      />
                    </View>
                    <Text style={styles.movementDate}>{shortDate(entry.date)}</Text>
                  </View>
                  <View style={styles.movementBottom}>
                    <Text numberOfLines={1} style={styles.movementTitle}>
                      {entryTitle(entry)}
                    </Text>
                    <Text numberOfLines={1} style={styles.movementAmount}>
                      {signedAmount(balance).replace('.', ',').replace(' €', '€')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : !loading ? (
          <Text style={styles.muted}>Todavía no hay movimientos.</Text>
        ) : null}

        <View style={styles.scannerSection}>
          <View style={styles.scannerCopy}>
            <Text style={styles.sectionTitle}>ESCÁNER</Text>
            <Text style={styles.scannerCaption}>¡Añade gastos con un solo Click!</Text>
          </View>
          <Pressable
            onPress={() => router.push('/escanearticket')}
            style={({ pressed }) => [
              styles.pillButton,
              styles.scanButton,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.pillButtonText}>Escanear ticket</Text>
          </Pressable>
        </View>
      </ScrollView>

      <ExpenseSheet
        entry={selected}
        userId={USER_ID}
        onClose={() => setSelectedId(null)}
        onEdit={(id) => {
          setSelectedId(null);
          router.setParams({ settleUp: undefined, newExpense: undefined, editExpense: id });
        }}
        onDelete={(target) => {
          setSelectedId(null);
          setTransactionToDelete(target);
        }}
      />
      <NewExpenseCard
        visible={newExpenseVisible}
        onClose={clearActionParams}
        onSaved={() => {
          clearActionParams();
          setSuccess('Gasto guardado correctamente.');
          setRefreshKey((key) => key + 1);
        }}
      />
      <EditExpenseCard
        id={editingExpenseId}
        visible={editingExpenseId !== null}
        onClose={clearActionParams}
        onSaved={() => {
          clearActionParams();
          setSuccess('Gasto actualizado correctamente.');
          setRefreshKey((key) => key + 1);
        }}
      />
      <Modal
        visible={transactionToDelete !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setTransactionToDelete(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmation}>
            <MaterialCommunityIcons name="trash-can-outline" size={26} color={C.error} />
            <Text style={styles.confirmationTitle}>Cancelar gasto</Text>
            <Text style={styles.confirmationMessage}>¿Quieres eliminar este gasto?</Text>
            <View style={styles.confirmationActions}>
              <Pressable onPress={() => setTransactionToDelete(null)} style={styles.cancelButton}>
                <Text style={styles.cancelButtonText}>No</Text>
              </Pressable>
              <Pressable onPress={() => void deleteTransaction()} style={styles.deleteButton}>
                <Text style={styles.deleteButtonText}>Sí, eliminar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Snackbar
        visible={Boolean(noticeText)}
        onDismiss={dismissNotice}
        duration={3000}
        style={styles.snackbar}>
        {noticeText ?? lastNoticeText}
      </Snackbar>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: C.background },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 25,
  },
  header: {
    minHeight: 85,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FONT,
    fontSize: 43,
    lineHeight: 49,
    fontWeight: '700',
    letterSpacing: -1.5,
    color: C.text,
  },
  subtitle: { fontFamily: FONT, fontSize: 16, color: C.secondary, marginTop: -2 },
  addButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceCard: {
    height: 136,
    position: 'relative',
    padding: 16,
    paddingBottom: 10,
    marginTop: 23,
    borderWidth: 1.5,
    borderColor: C.border,
    borderRadius: 23,
    backgroundColor: C.surface,
  },
  balanceLabel: { fontFamily: FONT, fontSize: 23, fontWeight: '500', color: C.text },
  balanceAmountRow: {
    position: 'absolute',
    top: 48,
    right: 17,
  },
  balanceAmount: {
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 44,
    includeFontPadding: false,
    color: C.accent,
  },
  balanceMessageButton: { maxWidth: '58%' },
  balanceMessage: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  balanceCutout: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 154,
    height: 44,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: C.border,
    borderTopLeftRadius: 24,
    backgroundColor: C.background,
  },
  refundButton: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 145,
    height: 35,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.buttonBorder,
    borderRadius: 20,
    backgroundColor: C.accent,
  },
  refundButtonText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 24,
    color: C.onPrimary,
  },
  pillButton: {
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 17,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.buttonBorder,
    backgroundColor: C.accent,
  },
  pillButtonText: { fontFamily: FONT, fontSize: 12, fontWeight: '500', color: C.onPrimary },
  pressed: { opacity: 0.78 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 40,
  },
  sectionTitle: { fontFamily: FONT, fontSize: 23, fontWeight: '500', color: C.text },
  seeMore: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeMoreText: { fontFamily: FONT, fontSize: 12, color: C.text },
  previewRow: { flexDirection: 'row', gap: 18, marginTop: -14 },
  movementCard: {
    flex: 1,
    minHeight: 164,
    justifyContent: 'space-between',
    padding: 11,
    borderWidth: 1.2,
    borderRadius: 23,
  },
  movementTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  movementIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  movementDate: { fontFamily: FONT, fontSize: 12, color: C.secondary, textTransform: 'lowercase' },
  movementBottom: { gap: 3 },
  movementTitle: { fontFamily: FONT, fontSize: 16, color: C.text },
  movementAmount: { fontFamily: FONT, fontSize: 32, lineHeight: 38, color: C.text },
  scannerSection: {
    marginTop: 43,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  scannerCopy: { gap: 5 },
  scannerCaption: { fontFamily: FONT, fontSize: 11, color: C.secondary },
  scanButton: { minWidth: 142 },
  muted: { fontFamily: FONT, fontSize: 14, color: C.muted, marginTop: -12 },
  error: { fontFamily: FONT, fontSize: 14, color: C.error },
  success: { fontFamily: FONT, fontSize: 13, color: C.accent },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.65)',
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
  confirmationTitle: { fontFamily: FONT, fontSize: 22, fontWeight: '700', color: C.text },
  confirmationMessage: { fontFamily: FONT, fontSize: 15, color: C.secondary },
  confirmationActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#484848',
  },
  cancelButtonText: { fontFamily: FONT, fontSize: 15, color: C.text },
  deleteButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: '#B3261E',
  },
  deleteButtonText: { fontFamily: FONT, fontSize: 15, fontWeight: '700', color: C.text },
  snackbar: { backgroundColor: C.surface },
});
