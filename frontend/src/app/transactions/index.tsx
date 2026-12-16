import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Pressable, Text } from '@/components/localized-ui';
import { Toast, useToast } from '@/components/toast';
import { Skeleton, SkeletonBlock } from '@/components/skeleton';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { GlassCircle } from '@/components/glass-circle';
import { HoverPressable } from '@/components/hover-pressable';
import { NotchedCard } from '@/components/notched-card';
import { SlideButton } from '@/components/slide-button';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteTarget, ExpenseSheet } from '@/components/expense-sheet';
import { EditExpenseCard, NewExpenseCard } from '@/components/expense-form-cards';
import { SettleUpCard } from '@/components/settle-up';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette, expenseIcon, expenseTone } from '@/constants/expense-palette';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { api, errorMessage } from '@/lib/api';
import { removeExpenseIcon, useExpenseIcons } from '@/lib/expense-icons';
import {
  formatDayShortMonth,
  getAppLanguage,
  intlLocaleFor,
  useAppLanguage,
  type AppLanguage,
} from '@/lib/i18n';
import { useCachedQuery } from '@/lib/query-cache';
import {
  ExpenseListEntry,
  ExpensePage,
  expenseCategory,
  expensesPageUrl,
  myBalanceCents,
  myReceiptBalanceCents,
  signedAmount,
} from '@/lib/expenses';
import { BottomNavSpacer } from '@/components/bottom-nav';

const C = ExpensePalette;
const FONT = 'Aspekta';
// La tarjeta del balance es la misma que «ESTADO JOMIS» de Tareas (NotchedCard), con el botón
// deslizable en la muesca
const BALANCE_BUTTON_WIDTH = 175;
const BALANCE_BUTTON_HEIGHT = 35;
// Lo que pueden cubrir de la tarjeta el botón y su estela al deslizarlo, como en Tareas
const BALANCE_BUTTON_COVER = 0.7;
// Medidas de la tarjeta «ESTADO JOMIS» de Tareas, para que las dos se vean igual
const BALANCE_INSET = 20;
const BALANCE_CORNER = 20;
const BALANCE_TOP = 14;
// Lo que se reserva a la derecha para la cantidad
const BALANCE_AMOUNT_WIDTH = 150;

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

function formatBalance(amount: number, language: AppLanguage) {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return `${sign}${Math.abs(amount).toLocaleString(intlLocaleFor(language), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// La cifra va a la derecha en un hueco fijo (BALANCE_AMOUNT_WIDTH): desde 5 cifras («+10.070,84»)
// se montaba sobre el mensaje, así que encoge
function balanceAmountSize(amount: number) {
  const abs = Math.abs(amount);
  if (abs >= 100000) return { fontSize: 24, lineHeight: 44 };
  if (abs >= 10000) return { fontSize: 28, lineHeight: 44 };
  return null;
}

function containsTransaction(entry: ExpenseListEntry, transactionId: string) {
  if (entry.id === transactionId) return true;
  const items = entry.kind === 'receipt' ? entry.items : [entry];
  return items.some(
    (item) =>
      item.id === transactionId ||
      item.shares.some((share) => share.transaction_id === transactionId),
  );
}

function shortDate(date: string) {
  return formatDayShortMonth(new Date(date), getAppLanguage());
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

// Datos de la pantalla en la caché (lib/query-cache.ts): Inicio los precarga para que al pulsar la
// pestaña ya estén
export type ExpensesData = { transactions: ExpenseListEntry[]; summary: PersonalSummary };
export const expensesKey = () => `expenses:${APARTMENT_ID}`;

// La lista de gastos y el saldo personal en la casa activa, a la vez (antes iban uno detrás del otro)
export async function loadExpenses(): Promise<ExpensesData> {
  // M9: aquí solo se enseñan los dos últimos; la lista entera está en Movimientos, por páginas.
  // Antes se pedía todo el historial cada vez que se abría la pestaña
  const [page, summary] = await Promise.all([
    api('GET', expensesPageUrl(APARTMENT_ID, 10)) as Promise<ExpensePage>,
    api(
      'GET',
      `/transactions/${encodeURIComponent(APARTMENT_ID)}/my-summary`,
    ) as Promise<PersonalSummary>,
  ]);
  return { transactions: page.items, summary };
}

export default function Transactions() {
  const language = useAppLanguage();
  const { width: screenWidth } = useWindowDimensions();
  const { notice, settleUp, newExpense, editExpense, expenseId, paymentId } = useLocalSearchParams<{
    notice?: string;
    settleUp?: string;
    newExpense?: string;
    editExpense?: string;
    expenseId?: string;
    paymentId?: string;
  }>();
  const settlementCardVisible = settleUp === '1';
  const newExpenseVisible = newExpense === '1';
  const editingExpenseId = editExpense ?? null;
  // Al instante si ya se cargó antes; se vuelve a pedir por detrás cada vez que se abre
  const expenses = useCachedQuery(expensesKey(), loadExpenses);
  const summary = expenses.data?.summary ?? null;
  const transactions = expenses.data?.transactions ?? [];
  const loading = expenses.loading;
  const refreshing = expenses.refreshing;
  const error = expenses.error ? errorMessage(expenses.error) : '';
  const toast = useToast();
  // Lo usan también los pagos pendientes (SettleUpCard) para recargarse tras un cambio
  const [refreshKey, setRefreshKey] = useState(0);
  const customIcons = useExpenseIcons();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Al llegar desde un aviso de un gasto (expenseId) se abre ese gasto
  const linkedId = expenseId
    ? (transactions.find((candidate) => containsTransaction(candidate, expenseId))?.id ?? null)
    : null;
  // M9: el gasto del aviso puede ser más antiguo que los de la primera página: se pide aparte
  const [linkedEntry, setLinkedEntry] = useState<ExpenseListEntry | null>(null);
  const linkedMissing = Boolean(expenseId) && !loading && linkedId === null;
  useEffect(() => {
    if (!linkedMissing || !expenseId) return;
    let active = true;
    void (api('GET', `/expenses/${encodeURIComponent(expenseId)}`) as Promise<ExpenseListEntry>)
      .then((entry) => {
        if (active) setLinkedEntry(entry);
      })
      // Ya no existe o era un pago: no se abre nada
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [expenseId, linkedMissing]);
  const fallbackEntry =
    expenseId && linkedEntry && containsTransaction(linkedEntry, expenseId) ? linkedEntry : null;
  const selected =
    transactions.find(({ id }) => id === (selectedId ?? linkedId)) ??
    (selectedId === null ? fallbackEntry : null);
  // Tras guardar, editar, borrar o liquidar: se vuelve a pedir todo al servidor
  const reloadAfterChange = () => {
    setRefreshKey((key) => key + 1);
    void expenses.reload();
  };
  const [transactionToDelete, setTransactionToDelete] = useState<DisplayTransaction | null>(null);
  // Un doble toque en «Sí, eliminar» mandaba dos DELETE: el segundo fallaba y salía un error
  // después del aviso de éxito (F14). El ref corta el segundo toque antes de que se pinte el estado
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  // Por qué no se ha podido borrar, dentro del diálogo: el toast se pintaba debajo y no se veía
  // (auditoría del 16-12; p. ej. el 409 de un gasto con alguien que ya no vive en la casa)
  const [deleteError, setDeleteError] = useState('');
  // Solo claves propias: con `?notice=__proto__` salía Object.prototype y la app se quedaba en blanco
  const noticeText =
    notice && Object.prototype.hasOwnProperty.call(notices, notice) ? notices[notice] : undefined;
  // El «+» de añadir gasto, el mismo círculo de cristal que el de Inicio: con el ratón encima o al
  // pulsarlo pasa a lima
  const [addActive] = useState(() => new Animated.Value(0));
  const animateAdd = (value: number) =>
    Animated.timing(addActive, {
      toValue: value,
      duration: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  const [lastNoticeText, setLastNoticeText] = useState('');

  const clearActionParams = () => {
    router.setParams({
      settleUp: undefined,
      newExpense: undefined,
      editExpense: undefined,
      expenseId: undefined,
      paymentId: undefined,
    });
  };

  const dismissNotice = () => {
    setLastNoticeText(noticeText ?? '');
    router.setParams({ notice: undefined });
  };

  const deleteTransaction = async () => {
    if (!transactionToDelete || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError('');
    try {
      const { kind, id, version } = transactionToDelete;
      await api(
        'DELETE',
        `/${kind === 'receipt' ? 'receipts' : 'expenses'}/${id}?version=${version}`,
      );
      if (kind === 'expense') removeExpenseIcon(id);
      setTransactionToDelete(null);
      toast.show('Gasto eliminado correctamente.');
      reloadAfterChange();
    } catch (e) {
      setDeleteError(errorMessage(e));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const refreshTransactions = () => {
    setRefreshKey((key) => key + 1);
    void expenses.refresh();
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
            colors={[C.accent]}
            progressBackgroundColor={C.surface}
          />
        }>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>GASTOS</Text>
            <Text style={styles.subtitle}>Consulta los movimientos</Text>
          </View>
          <HoverPressable
            accessibilityRole="button"
            accessibilityLabel="Añadir gasto"
            onPress={() =>
              router.setParams({ settleUp: undefined, editExpense: undefined, newExpense: '1' })
            }
            onHoverIn={() => animateAdd(1)}
            onHoverOut={() => animateAdd(0)}
            onPressIn={() => animateAdd(1)}
            onPressOut={() => animateAdd(0)}
            style={styles.addButton}>
            {({ hovered }) => (
              <GlassCircle
                glyph="plus"
                size={42}
                active={addActive}
                style={hovered ? LIME_GLOW_HOVER : undefined}
              />
            )}
          </HoverPressable>
        </View>

        {summary ? (
          <NotchedCard
            cornerRadius={BALANCE_CORNER}
            buttonWidth={BALANCE_BUTTON_WIDTH}
            buttonHeight={BALANCE_BUTTON_HEIGHT}
            button={(cardWidth, offset) => (
              <SlideButton
                label="Gestionar pagos"
                // Interruptor: con «saldar cuentas» abierto se queda a la izquierda
                on={settlementCardVisible}
                width={BALANCE_BUTTON_WIDTH}
                height={BALANCE_BUTTON_HEIGHT}
                offset={offset}
                travel={Math.max(0, cardWidth * BALANCE_BUTTON_COVER - BALANCE_BUTTON_WIDTH)}
                onConfirm={() =>
                  router.setParams({
                    newExpense: undefined,
                    editExpense: undefined,
                    settleUp: settlementCardVisible ? undefined : '1',
                    paymentId: undefined,
                  })
                }
              />
            )}>
            {({ width }) => (
              <>
                <Text style={styles.balanceLabel}>BALANCE JOM</Text>
                {/* El mensaje, justo debajo del título, en la mitad izquierda (a la derecha va la
                    cantidad) */}
                <Text
                  numberOfLines={screenWidth < 360 ? 3 : 2}
                  style={[
                    styles.balanceMessage,
                    { maxWidth: Math.max(0, width - BALANCE_INSET - BALANCE_AMOUNT_WIDTH) },
                  ]}>
                  {summary.mensaje}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.balanceAmount, balanceAmountSize(summary.miResumen.monto)]}>
                  {formatBalance(
                    summary.miResumen.esDeudor ? -summary.miResumen.monto : summary.miResumen.monto,
                    language,
                  )}
                </Text>
              </>
            )}
          </NotchedCard>
        ) : loading ? (
          <BalanceSkeleton />
        ) : null}

        {settlementCardVisible ? (
          <SettleUpCard
            apartmentId={APARTMENT_ID}
            refreshKey={refreshKey}
            paymentId={paymentId}
            onSettled={reloadAfterChange}
          />
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>MOVIMIENTOS</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/transactions/movements')}
            style={styles.seeMore}>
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
                  accessibilityRole="button"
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
                        name={
                          entry.kind === 'receipt'
                            ? 'receipt-text-outline'
                            : (customIcons[entry.id] ?? expenseIcon(category))
                        }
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
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.movementAmount,
                        // Importes largos (9.999,99 €) o móviles estrechos: letra más pequeña (H28)
                        (screenWidth < 360 || Math.abs(balance) >= 100000) &&
                          styles.movementAmountSmall,
                      ]}>
                      {signedAmount(balance).replace(' €', '€')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : loading ? (
          <MovementsSkeleton />
        ) : (
          <Text style={styles.muted}>Todavía no hay movimientos.</Text>
        )}

        <View style={styles.scannerSection}>
          <View style={styles.scannerCopy}>
            <Text style={styles.sectionTitle}>ESCÁNER</Text>
            <Text style={styles.scannerCaption}>¡Añade gastos con un solo clic!</Text>
          </View>
          <HoverPressable
            accessibilityRole="button"
            onPress={() => router.push('/escanearticket')}
            style={({ pressed, hovered }) => [
              styles.pillButton,
              styles.scanButton,
              hovered ? LIME_GLOW_HOVER : LIME_GLOW,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.pillButtonText}>Escanear ticket</Text>
          </HoverPressable>
        </View>
        {/* La barra flota encima: hueco para que lo último no quede debajo. overlap es lo que el */}
        {/* contenedor ya deja debajo (gap + paddingBottom: 25 + 28) */}
        <BottomNavSpacer overlap={53} />
      </ScrollView>

      <ExpenseSheet
        entry={selected}
        userId={USER_ID}
        onClose={() => {
          setSelectedId(null);
          router.setParams({ expenseId: undefined });
        }}
        onEdit={(id) => {
          setSelectedId(null);
          router.setParams({
            settleUp: undefined,
            newExpense: undefined,
            editExpense: id,
            expenseId: undefined,
            paymentId: undefined,
          });
        }}
        onDelete={(target) => {
          setSelectedId(null);
          router.setParams({ expenseId: undefined });
          setDeleteError('');
          setTransactionToDelete(target);
        }}
      />
      <NewExpenseCard
        visible={newExpenseVisible}
        onClose={clearActionParams}
        onSaved={() => {
          clearActionParams();
          toast.show('Gasto guardado correctamente.');
          reloadAfterChange();
        }}
      />
      <EditExpenseCard
        id={editingExpenseId}
        visible={editingExpenseId !== null}
        onClose={clearActionParams}
        onSaved={() => {
          clearActionParams();
          toast.show('Gasto actualizado correctamente.');
          reloadAfterChange();
        }}
      />
      <ConfirmDialog
        visible={transactionToDelete !== null}
        // Borrar un ticket lo borra entero, con todos sus productos (H18)
        title={transactionToDelete?.kind === 'receipt' ? 'Eliminar ticket' : 'Eliminar gasto'}
        message={
          transactionToDelete?.kind === 'receipt'
            ? '¿Quieres eliminar el ticket entero, con todos sus productos?'
            : '¿Quieres eliminar este gasto?'
        }
        confirmLabel="Sí, eliminar"
        icon="trash-can-outline"
        onCancel={() => {
          if (!deletingRef.current) setTransactionToDelete(null);
        }}
        onConfirm={() => void deleteTransaction()}
        loading={deleting}
        error={deleteError}
      />
      <Toast
        visible={toast.visible || Boolean(noticeText)}
        tone={toast.visible ? toast.tone : 'success'}
        onDismiss={() => {
          toast.hide();
          if (noticeText) dismissNotice();
        }}
        duration={3000}>
        {toast.visible ? toast.text : (noticeText ?? lastNoticeText)}
      </Toast>
    </SafeAreaView>
  );
}

// ─── Esqueletos de carga ─────────────────────────────────────────────────────────────────

// La tarjeta del balance mientras carga: su misma forma, con el título, el mensaje, la cantidad
// y el botón en gris
function BalanceSkeleton() {
  return (
    <Skeleton label="Cargando balance">
      <NotchedCard
        cornerRadius={BALANCE_CORNER}
        buttonWidth={BALANCE_BUTTON_WIDTH}
        buttonHeight={BALANCE_BUTTON_HEIGHT}
        button={<SkeletonBlock style={styles.skeletonButton} />}>
        <SkeletonBlock style={styles.skeletonBalanceLabel} />
        <SkeletonBlock style={styles.skeletonBalanceMessage} />
        <SkeletonBlock style={styles.skeletonBalanceAmount} />
      </NotchedCard>
    </Skeleton>
  );
}

// Las dos tarjetas de movimientos mientras cargan: icono, fecha, concepto y cantidad
function MovementsSkeleton() {
  return (
    <Skeleton label="Cargando movimientos" style={styles.previewRow}>
      {[0, 1].map((i) => (
        <View key={i} style={[styles.movementCard, styles.skeletonMovementCard]}>
          <View style={styles.movementTop}>
            <SkeletonBlock style={styles.skeletonIcon} />
            <SkeletonBlock style={styles.skeletonDate} />
          </View>
          <View style={styles.movementBottom}>
            <SkeletonBlock style={styles.skeletonTitle} />
            <SkeletonBlock style={styles.skeletonAmount} />
          </View>
        </View>
      ))}
    </Skeleton>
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
    paddingBottom: 28,
    gap: 22,
  },
  header: {
    minHeight: 85,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: FONT,
    fontSize: 50,
    lineHeight: 56,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: C.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    letterSpacing: 0,
    color: C.text,
  },
  addButton: {
    // Zona táctil de 44 alrededor del círculo de 42
    padding: 1,
  },
  balanceLabel: {
    marginTop: BALANCE_TOP,
    marginLeft: BALANCE_INSET,
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '500',
    lineHeight: 34,
    letterSpacing: -0.3,
    color: C.text,
  },
  balanceAmount: {
    position: 'absolute',
    top: 36,
    right: BALANCE_INSET,
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 44,
    letterSpacing: -0.5,
    includeFontPadding: false,
    color: C.accent,
  },
  balanceMessage: {
    marginLeft: BALANCE_INSET,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 18,
    color: C.secondary,
  },
  // 44 de alto: zona táctil mínima (PA-1698.03)
  pillButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 17,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.buttonBorder,
    backgroundColor: C.accent,
  },
  // El mismo texto que el botón «Gestionar pagos» de la tarjeta
  pillButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 24,
    color: C.onPrimary,
  },
  pressed: { opacity: 0.78 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 24,
    fontWeight: '400',
    letterSpacing: -0.3,
    color: C.text,
  },
  // El relleno lleva la zona táctil a 44 de alto y el margen negativo lo compensa, para no mover
  // nada de sitio (PA-1698.03)
  seeMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 14,
    marginVertical: -14,
  },
  seeMoreText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  previewRow: { flexDirection: 'row', gap: 12 },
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
  movementDate: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '300',
    lineHeight: 20,
    color: C.secondary,
    textTransform: 'lowercase',
  },
  movementBottom: { gap: 3 },
  movementTitle: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 20,
    color: C.text,
  },
  movementAmount: {
    fontFamily: FONT,
    fontSize: 36,
    fontWeight: '300',
    lineHeight: 40,
    color: C.text,
  },
  movementAmountSmall: { fontSize: 26, lineHeight: 32 },
  scannerSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  // Cede sitio al botón: a 320 px el texto baja de línea en vez de sacar el botón de la pantalla
  scannerCopy: { gap: 5, flex: 1, minWidth: 0 },
  scannerCaption: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  scanButton: { minWidth: 142 },
  muted: { fontFamily: FONT, fontSize: 14, color: C.muted },
  error: { fontFamily: FONT, fontSize: 14, color: C.error },
  skeletonButton: { width: '100%', height: '100%', borderRadius: 18 },
  skeletonBalanceLabel: {
    width: 150,
    height: 20,
    borderRadius: 10,
    marginTop: BALANCE_TOP + 7,
    marginLeft: BALANCE_INSET,
  },
  skeletonBalanceMessage: { width: 120, marginTop: 12, marginLeft: BALANCE_INSET },
  skeletonBalanceAmount: {
    position: 'absolute',
    top: BALANCE_TOP + 30,
    right: BALANCE_INSET,
    width: 110,
    height: 30,
    borderRadius: 10,
  },
  skeletonMovementCard: { borderColor: C.segment },
  skeletonIcon: { width: 40, height: 40, borderRadius: 20 },
  skeletonDate: { width: 40, marginTop: 6 },
  skeletonTitle: { width: '70%', height: 12, borderRadius: 6 },
  skeletonAmount: { width: '55%', height: 28, borderRadius: 10, marginTop: 6 },
});
