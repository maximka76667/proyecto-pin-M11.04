import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderHandlers,
} from 'react-native';

import { useSheetDrag } from '@/components/sheet-drag';

import { ExpensePalette, expenseIcon, expenseTone } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';
import {
  balanceText,
  categoryLabel,
  describePayerShare,
  describeShare,
  ExpenseItem,
  ExpenseListEntry,
  expenseCategory,
  myBalanceCents,
  myReceiptBalanceCents,
} from '@/lib/expenses';

// What the delete confirmation needs to know about the expense or receipt being deleted
export type DeleteTarget = {
  kind: 'expense' | 'receipt';
  id: string;
  // the version the user loaded: the backend answers 409 if someone changed it since
  version: number;
  concept?: string | null;
  category: string;
  amount: number;
};

type Props = {
  // The expense or ticket to show; null keeps the sheet closed
  entry: ExpenseListEntry | null;
  userId: string;
  onClose: () => void;
  onEdit: (id: string) => void;
  onDelete: (target: DeleteTarget) => void;
};

const money = (amount: string | number) => `${Number(amount).toFixed(2)} €`;
const FONT = 'Aspekta';
const C = ExpensePalette;

const itemTarget = (item: ExpenseItem): DeleteTarget => ({
  kind: 'expense',
  id: item.id,
  version: item.version,
  concept: item.concept,
  category: item.category,
  amount: Number(item.total_amount) || 0,
});

// Who owes what in one expense, one line per person
function Shares({ item, userId }: { item: ExpenseItem; userId: string }) {
  const payerLine = describePayerShare(item, userId);

  if (item.shares.length === 0 && !payerLine) {
    return <Text style={styles.muted}>Nadie debe nada por este gasto.</Text>;
  }
  return (
    <View style={styles.shares}>
      {item.shares.map((share) => (
        <View key={share.transaction_id} style={styles.shareRow}>
          <MaterialCommunityIcons name="account-arrow-right-outline" size={19} color={C.accent} />
          <Text style={styles.shareText}>{describeShare(item, share, userId)}</Text>
        </View>
      ))}
      {payerLine ? (
        <View style={styles.shareRow}>
          <MaterialCommunityIcons name="account-outline" size={19} color={C.secondary} />
          <Text style={styles.sharePayerText}>{payerLine}</Text>
        </View>
      ) : null}
    </View>
  );
}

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
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.item}>
      <View style={[styles.itemIcon, destructive && styles.itemIconDelete]}>
        <MaterialCommunityIcons name={icon} size={20} color={destructive ? C.error : C.accent} />
      </View>
      <Text style={destructive ? styles.itemDeleteText : styles.itemText}>{label}</Text>
      <MaterialCommunityIcons name="chevron-right" size={21} color={C.secondary} />
    </Pressable>
  );
}

// The sliding sheet that opens when you tap an expense or a ticket: who owes what, and the
// actions to edit or delete it. Only the person who paid gets the actions.
export function ExpenseSheet({ entry, userId, onClose, onEdit, onDelete }: Props) {
  // Arrastrar el asa o la cabecera hacia abajo la cierra
  const drag = useSheetDrag(entry !== null, onClose);
  return (
    // aria-label: el nombre del diálogo para el lector de pantalla; sin él solo anuncia «diálogo»
    // (RNF-02, hallazgo 3)
    <Modal
      visible={entry !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      aria-label="Detalle del movimiento">
      {/* Tocar fuera la cierra. Eran dos Pressable, uno dentro del otro: en iOS un pulsable es un
          único elemento para VoiceOver, que leía todo de un tirón y no llegaba a sus botones.
          Ahora el fondo es un botón «Cerrar» detrás y la hoja, una vista normal (RNF-02, hallazgo 31) */}
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Animated.View style={[styles.sheet, { transform: [{ translateY: drag.translateY }] }]}>
          {entry ? (
            <SheetContent
              entry={entry}
              userId={userId}
              onClose={onClose}
              onEdit={onEdit}
              onDelete={onDelete}
              dragHandlers={drag.panHandlers}
            />
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

function SheetContent({
  entry,
  userId,
  onClose,
  onEdit,
  onDelete,
  dragHandlers,
}: Props & { entry: ExpenseListEntry; dragHandlers: GestureResponderHandlers }) {
  const isReceipt = entry.kind === 'receipt';
  const settlement = !isReceipt && entry.type === 'SETTLEMENT';
  const title = isReceipt ? 'Ticket' : entry.concept || categoryLabel(entry.category);
  const myCents = isReceipt ? myReceiptBalanceCents(entry, userId) : myBalanceCents(entry, userId);
  const tone = expenseTone(expenseCategory(entry));

  return (
    <>
      <View {...dragHandlers}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <View style={[styles.headerIcon, { backgroundColor: tone.iconBackground }]}>
            <MaterialCommunityIcons
              name={expenseIcon(expenseCategory(entry))}
              size={23}
              color={tone.border}
            />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>
              {isReceipt ? 'TICKET' : settlement ? 'PAGO' : 'GASTO'}
            </Text>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.meta}>
              {entry.paidByCurrentUser ? 'Pagaste tú' : `Pagó ${entry.payer.full_name}`} ·{' '}
              {new Date(entry.date).toLocaleDateString('es-ES')}
            </Text>
          </View>
          <Text style={styles.amount}>{money(entry.total_amount)}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.mine, { backgroundColor: tone.background, borderColor: tone.border }]}>
          <Text style={styles.mineLabel}>PARA TI</Text>
          <Text style={styles.mineText}>{balanceText(myCents)}</Text>
        </View>

        {entry.kind === 'receipt' ? (
          <>
            {entry.items.map((item) => (
              <View key={item.id} style={[styles.card, { borderColor: tone.border }]}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.concept || categoryLabel(item.category)}
                  </Text>
                  <Text style={styles.cardAmount}>{money(item.total_amount)}</Text>
                </View>
                <Shares item={item} userId={userId} />
                {item.canEdit ? (
                  <View style={styles.cardActions}>
                    <Pressable
                      onPress={() => onEdit(item.id)}
                      hitSlop={6}
                      style={styles.cardAction}>
                      <MaterialCommunityIcons name="pencil-outline" size={16} color={C.accent} />
                      <Text style={styles.cardActionText}>Editar</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => onDelete(itemTarget(item))}
                      hitSlop={6}
                      style={styles.cardAction}>
                      <MaterialCommunityIcons name="trash-can-outline" size={16} color={C.error} />
                      <Text style={styles.cardActionDeleteText}>Eliminar</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
            {!entry.paidByCurrentUser ? (
              <Text style={styles.muted}>Solo ves los productos en los que participas.</Text>
            ) : null}
          </>
        ) : (
          <View
            style={[styles.card, { borderColor: tone.border, backgroundColor: tone.background }]}>
            <Shares item={entry} userId={userId} />
          </View>
        )}
      </ScrollView>

      {entry.canEdit ? (
        entry.kind === 'receipt' ? (
          <Action
            icon="trash-can-outline"
            label="Eliminar ticket"
            destructive
            onPress={() =>
              onDelete({
                kind: 'receipt',
                id: entry.id,
                version: entry.version,
                concept: 'Ticket',
                category: 'other',
                amount: Number(entry.total_amount) || 0,
              })
            }
          />
        ) : (
          <>
            <Action icon="pencil-outline" label="Editar gasto" onPress={() => onEdit(entry.id)} />
            <Action
              icon="trash-can-outline"
              label="Eliminar gasto"
              destructive
              onPress={() => onDelete(itemTarget(entry))}
            />
          </>
        )
      ) : null}
      <Pressable accessibilityRole="button" onPress={onClose} style={styles.close}>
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
  // Más grande que el asa típica, para verla y agarrarla mejor
  handle: {
    alignSelf: 'center',
    width: 56,
    height: 6,
    marginBottom: 19,
    borderRadius: 999,
    backgroundColor: ExpensePalette.handle,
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
  amount: { fontFamily: FONT, fontSize: 18, fontWeight: '800', color: C.text },
  body: { flexGrow: 0 },
  bodyContent: { gap: 10, paddingBottom: 8 },
  mine: {
    gap: 2,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: C.surface,
  },
  mineLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    fontFamily: FONT,
    color: C.text,
  },
  mineText: { fontFamily: FONT, fontSize: 17, fontWeight: '800', color: C.text },
  card: {
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    backgroundColor: C.surface,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardTitle: { fontFamily: FONT, flex: 1, fontSize: 15, fontWeight: '700', color: C.text },
  cardAmount: { fontFamily: FONT, fontSize: 15, fontWeight: '700', color: C.text },
  cardActions: { flexDirection: 'row', gap: 18 },
  cardAction: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardActionText: { fontFamily: FONT, fontSize: 14, fontWeight: '700', color: C.accent },
  cardActionDeleteText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '700',
    color: C.error,
  },
  shares: { gap: 8 },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shareText: { fontFamily: FONT, flex: 1, fontSize: 14, color: C.text },
  sharePayerText: { fontFamily: FONT, flex: 1, fontSize: 14, color: C.secondary },
  muted: { fontFamily: FONT, fontSize: 13, color: C.secondary },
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
    backgroundColor: ExpensePalette.segment,
  },
  itemIconDelete: { backgroundColor: ExpensePalette.peach },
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
    backgroundColor: ExpensePalette.segment,
  },
  closeText: { fontFamily: FONT, fontSize: 15, fontWeight: '800', color: C.text },
});
