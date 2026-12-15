import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text } from '@/components/localized-ui';
import { LIMIT_MESSAGE, ReceiptItem, receiptTotals } from '@/components/receipt-editor';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Theme as Jomis, PersonColors, tone, type PersonColor } from '@/constants/theme';
import { api, ApiError, errorMessage, Member } from '@/lib/api';
import { splitReceipt } from '@/lib/expense-split';
import { formatEuros } from '@/lib/expenses';
import { initialOf } from '@/lib/members';

const FONT = 'Aspekta';
const MEMBER_COLORS: PersonColor[] = ['pink', 'yellow', 'orange', 'blue'];

// What POST /transactions/from-receipt returns
export type ReceiptExpense = {
  total: string;
  unassigned_total?: string;
  participant_count: number;
  transactions: unknown[];
};

// Products shown in the JSON preview: only the shared ones, without who shares them
export function receiptRequestItems(items: ReceiptItem[]) {
  return receiptTotals(items).sharedItems.map(({ name, quantity, unit_price }) => ({
    name,
    quantity,
    unit_price,
  }));
}

// The items sent to POST /transactions/from-receipt: every product with a price and the people
// who share it. assigned_to = [] means the product stays with whoever pays (no debt)
export function receiptRequestItemsWithAssignees(
  items: ReceiptItem[],
  assignedOf: (item: ReceiptItem) => string[],
) {
  return items
    .filter((item) => item.unit_price !== null)
    .map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unit_price: item.unit_price,
      assigned_to: assignedOf(item),
    }));
}

// Same rule as the backend (createFromReceipt): every product is its own expense, split exactly
// between the people who share it (see splitReceipt). Whoever pays never owes anything to
// themselves. `debts` is what each roommate owes the payer; `shares` is each active participant's
// share across the shared products (including the payer when they participate).
export function receiptDebts(
  items: ReceiptItem[],
  assignedOf: (item: ReceiptItem) => string[],
  payerId: string,
) {
  const debts = new Map<string, number>();
  const shares = new Map<string, number>();
  let unassignedCents = 0;
  let totalCents = 0;
  const lines = items
    .filter((item) => item.unit_price !== null)
    .map((item) => ({
      cents: Math.round(Number(item.unit_price) * 100) * item.quantity,
      participantIds: [...new Set(assignedOf(item))],
    }));
  // The whole ticket is split at once, like the server: leftover cents go to whoever is furthest
  // below their fair share of the ticket
  const splits = splitReceipt(lines, payerId);
  for (const [index, { cents, participantIds }] of lines.entries()) {
    totalCents += cents;
    if (participantIds.length === 0) {
      unassignedCents += cents;
      continue;
    }

    const split = splits[index];
    for (const [id, owed] of split.debts) {
      debts.set(id, (debts.get(id) ?? 0) + owed);
      shares.set(id, (shares.get(id) ?? 0) + owed);
    }
    if (split.payerParticipates && split.payerCents > 0) {
      shares.set(payerId, (shares.get(payerId) ?? 0) + split.payerCents);
    }
  }
  return { debts, shares, totalCents, unassignedCents };
}

// Los importes van en céntimos; el formato es el común de la app («1.234,50 €»)
const formatEuro = (cents: number) => formatEuros(cents / 100);

// Friendly message for the user. The backend rejects prices/quantities/products over the
// limit with a 400 that names the field (e.g. "items.0.quantity must not be greater than 999")
export function receiptErrorMessage(e: unknown) {
  const isLimitError =
    e instanceof ApiError && e.status === 400 && /\b(unit_price|quantity|items)\b/.test(e.message);
  return isLimitError ? LIMIT_MESSAGE : errorMessage(e);
}

// Ticket confirmation & split view matching the Bellas Artes TICKET design:
// - Summary card with receipt title, total amount, and payer
// - PARTICIPANTES list with color-coded rows that toggle equal sharing across the ticket
// - Optional expandable per-product assignment and link to edit individual products
export function ReceiptSplit({
  apartmentId,
  items,
  title,
  missingPrices = 0,
  onEditItems,
  onCreated,
  onError,
}: {
  apartmentId: string;
  items: ReceiptItem[];
  title?: string | null;
  missingPrices?: number;
  onEditItems?: () => void;
  onCreated: (expense: ReceiptExpense) => void;
  onError: (e: unknown) => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  // Explicit choices per product id; a product without an entry uses the default (see assignedOf)
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [showPerProduct, setShowPerProduct] = useState(false);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [saving, setSaving] = useState(false);

  const payer = members.find(({ isCurrentUser }) => isCurrentUser);
  const allIds = members.map(({ id }) => id);
  // Default: products ticked as shared go to everyone, the rest stay with the payer
  const assignedOf = (item: ReceiptItem) => assignments[item.id] ?? (item.shared ? allIds : []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = (await api(
          'GET',
          `/apartments/${encodeURIComponent(apartmentId)}/members`,
        )) as Member[];
        if (cancelled) return;
        setMembers(loaded);
      } catch (e) {
        if (!cancelled) onError(e);
      } finally {
        if (!cancelled) setLoadingMembers(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apartmentId, onError]);

  const pricedItems = items.filter((item) => item.unit_price !== null);
  const sharedPricedItems = pricedItems.filter((item) => item.shared);

  const toggleMemberForItem = (item: ReceiptItem, memberId: string) => {
    const current = assignedOf(item);
    setAssignments((previous) => ({
      ...previous,
      [item.id]: current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId],
    }));
  };

  // Tapping a row in PARTICIPANTES adds or removes that member across all shared items
  const toggleParticipantAcrossTicket = (memberId: string) => {
    const targetItems = sharedPricedItems.length > 0 ? sharedPricedItems : pricedItems;
    const isCurrentlyAssigned = targetItems.some((item) => assignedOf(item).includes(memberId));
    setAssignments((previous) => {
      const next = { ...previous };
      for (const item of targetItems) {
        const current = previous[item.id] ?? (item.shared ? allIds : []);
        next[item.id] = isCurrentlyAssigned
          ? current.filter((id) => id !== memberId)
          : current.includes(memberId)
            ? current
            : [...current, memberId];
      }
      return next;
    });
  };

  const { debts, shares, totalCents, unassignedCents } = payer
    ? receiptDebts(pricedItems, assignedOf, payer.id)
    : {
        debts: new Map<string, number>(),
        shares: new Map<string, number>(),
        totalCents: 0,
        unassignedCents: 0,
      };

  const sharedTotalCents = Math.max(0, totalCents - unassignedCents);
  const summaryTotalCents = sharedTotalCents > 0 ? sharedTotalCents : totalCents;
  const payerFirstName = payer ? payer.full_name.trim().split(' ')[0] : 'ti';
  const payerIndex = payer ? members.findIndex((m) => m.id === payer.id) : -1;
  const summaryTone = tone(
    payerIndex >= 0 ? MEMBER_COLORS[payerIndex % MEMBER_COLORS.length] : 'orange',
  );

  const createExpense = async () => {
    if (missingPrices > 0) {
      onError(new Error('Completa los precios que faltan antes de guardar el gasto.'));
      return;
    }
    if (debts.size === 0) {
      onError(new Error('Asigna al menos un producto a otra persona para repartir el gasto.'));
      return;
    }
    if (totalCents > 1_000_000) {
      onError(new Error('El gasto no puede superar los 10.000,00 €.'));
      return;
    }
    setSaving(true);
    try {
      const expense = (await api('POST', '/transactions/from-receipt', {
        apartment_id: apartmentId,
        items: receiptRequestItemsWithAssignees(items, assignedOf),
        category: 'supplies',
      })) as ReceiptExpense;
      onCreated(expense);
    } catch (e) {
      onError(e);
    } finally {
      setSaving(false);
    }
  };

  const memberFirstName = (member: Member) =>
    member.isCurrentUser ? 'Yo' : member.full_name.trim().split(' ')[0];

  return (
    <View style={styles.root}>
      {/* Summary card matching Bellas Artes TICKET design */}
      <View
        style={[
          styles.summaryCard,
          { backgroundColor: summaryTone.background, borderColor: summaryTone.border },
        ]}>
        <View style={styles.summaryLeft}>
          <Text numberOfLines={1} style={styles.summaryTitle}>
            {title?.trim() || 'Ticket compartido'}
          </Text>
          {unassignedCents > 0 ? (
            <Text style={styles.summaryOwnNote}>+ {formatEuro(unassignedCents)} solo tuyo</Text>
          ) : null}
        </View>
        <View style={styles.summaryRight}>
          <Text style={styles.summaryAmount}>-{formatEuro(summaryTotalCents)}</Text>
          <Text numberOfLines={1} style={styles.summaryPayer}>
            pagado por {payerFirstName}
          </Text>
        </View>
      </View>

      {missingPrices > 0 && onEditItems ? (
        <Pressable
          accessibilityRole="button"
          onPress={onEditItems}
          style={({ pressed }) => [styles.missingBanner, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={C.error} />
          <Text style={styles.missingBannerText}>
            {missingPrices === 1
              ? 'Falta el precio de 1 producto. Toca para completarlo.'
              : `Falta el precio de ${missingPrices} productos. Toca para completarlos.`}
          </Text>
        </Pressable>
      ) : null}

      <Text style={styles.sectionHeading}>PARTICIPANTES</Text>

      {loadingMembers ? (
        <View style={styles.loadingWrap}>
          <LoadingIndicator size="medium" color={Jomis.lime} />
        </View>
      ) : members.length < 2 ? (
        <Text style={styles.empty}>No hay más personas en esta casa para repartir el gasto.</Text>
      ) : (
        <View style={styles.participantsList}>
          {members.map((member, index) => {
            const colorKey = MEMBER_COLORS[index % MEMBER_COLORS.length];
            const memberTone = tone(colorKey);
            const shareCents = shares.get(member.id) ?? 0;
            const active =
              shareCents > 0 || pricedItems.some((item) => assignedOf(item).includes(member.id));
            const initial = initialOf(member.full_name);

            return (
              <Pressable
                key={member.id}
                accessibilityRole="checkbox"
                aria-checked={active}
                accessibilityLabel={`${member.full_name}${active ? `, -${formatEuro(shareCents)}` : ''}`}
                onPress={() => toggleParticipantAcrossTicket(member.id)}
                style={({ pressed }) => [
                  styles.participantRow,
                  active
                    ? {
                        backgroundColor: memberTone.background,
                        borderColor: memberTone.border,
                      }
                    : styles.participantRowInactive,
                  pressed && styles.pressed,
                ]}>
                {member.avatar_url ? (
                  <Image
                    source={{ uri: member.avatar_url }}
                    style={[styles.avatar, !active && styles.avatarInactive]}
                  />
                ) : (
                  <View
                    style={[
                      styles.avatarPlaceholder,
                      {
                        backgroundColor: active ? PersonColors[colorKey] : '#3F3F3F',
                      },
                    ]}>
                    <Text style={styles.avatarInitial}>{initial}</Text>
                  </View>
                )}

                <Text
                  numberOfLines={1}
                  style={[styles.participantName, !active && styles.participantNameInactive]}>
                  {member.full_name}
                </Text>

                {active && shareCents > 0 ? (
                  <Text style={styles.participantAmount}>-{formatEuro(shareCents)}</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Secondary actions preserving full product review & per-product split */}
      <View style={styles.toolsRow}>
        {onEditItems ? (
          <Pressable
            accessibilityRole="button"
            onPress={onEditItems}
            style={({ pressed }) => [styles.toolChip, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="format-list-bulleted" size={16} color={C.text} />
            <Text style={styles.toolChipText}>Productos ({items.length})</Text>
          </Pressable>
        ) : null}

        {members.length >= 2 && pricedItems.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            aria-expanded={showPerProduct}
            onPress={() => setShowPerProduct((prev) => !prev)}
            style={({ pressed }) => [
              styles.toolChip,
              showPerProduct && styles.toolChipActive,
              pressed && styles.pressed,
            ]}>
            <MaterialCommunityIcons
              name={showPerProduct ? 'chevron-up' : 'tune-variant'}
              size={16}
              color={showPerProduct ? Jomis.lime : C.text}
            />
            <Text style={[styles.toolChipText, showPerProduct && styles.toolChipTextActive]}>
              Repartir por producto
            </Text>
          </Pressable>
        ) : null}
      </View>

      {showPerProduct && members.length >= 2 ? (
        <View style={styles.perProductList}>
          {pricedItems.map((item) => {
            const assigned = assignedOf(item);
            const itemCents = Math.round(Number(item.unit_price) * 100) * item.quantity;
            return (
              <View key={item.id} style={styles.itemCard}>
                <View style={styles.itemHeader}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {item.quantity > 1 ? `${item.quantity} × ` : ''}
                    {item.name}
                  </Text>
                  <Text style={styles.itemPrice}>{formatEuro(itemCents)}</Text>
                </View>
                <View style={styles.chips}>
                  {members.map((member, index) => {
                    const selected = assigned.includes(member.id);
                    const colorKey = MEMBER_COLORS[index % MEMBER_COLORS.length];
                    const chipTone = tone(colorKey);
                    return (
                      <Pressable
                        key={member.id}
                        onPress={() => toggleMemberForItem(item, member.id)}
                        accessibilityLabel={`${memberFirstName(member)}: ${item.name}`}
                        accessibilityRole="checkbox"
                        aria-checked={selected}
                        style={[
                          styles.chip,
                          selected && {
                            borderColor: chipTone.border,
                            backgroundColor: chipTone.background,
                          },
                        ]}>
                        <View
                          style={[
                            styles.chipDot,
                            { backgroundColor: selected ? PersonColors[colorKey] : '#555555' },
                          ]}>
                          <Text style={styles.chipDotText}>
                            {initialOf(member.full_name)}
                          </Text>
                        </View>
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {memberFirstName(member)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {assigned.length === 0 ? (
                  <Text style={styles.itemHint}>Sin marcar: queda a cuenta de quien paga</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={createExpense}
        disabled={saving || loadingMembers}
        style={({ pressed }) => [
          styles.saveButton,
          (pressed || saving || loadingMembers) && styles.pressed,
        ]}>
        {saving ? (
          <LoadingIndicator color={Jomis.onLime} />
        ) : (
          <Text style={styles.saveButtonText}>Guardar gasto</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 16 },
  summaryCard: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 33,
    borderWidth: 1,
  },
  summaryLeft: { flex: 1, minWidth: 0, gap: 2 },
  summaryTitle: {
    fontFamily: FONT,
    fontSize: 16,
    fontWeight: '400',
    color: C.text,
  },
  summaryOwnNote: {
    fontFamily: FONT,
    fontSize: 11,
    color: C.secondary,
  },
  summaryRight: { flexShrink: 0, alignItems: 'flex-end' },
  summaryAmount: {
    fontFamily: FONT,
    fontSize: 18,
    fontWeight: '400',
    lineHeight: 22,
    color: C.text,
  },
  summaryPayer: {
    fontFamily: FONT,
    fontSize: 11,
    fontWeight: '300',
    color: C.secondary,
  },
  missingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.error,
    backgroundColor: 'rgba(255, 138, 128, 0.12)',
  },
  missingBannerText: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 13,
    color: C.error,
  },
  sectionHeading: {
    marginTop: 8,
    fontFamily: FONT,
    fontSize: 22,
    fontWeight: '500',
    color: C.text,
  },
  loadingWrap: { paddingVertical: 20, alignItems: 'center' },
  empty: { fontFamily: FONT, fontSize: 14, color: C.secondary },
  participantsList: { gap: 12 },
  participantRow: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 12,
    paddingRight: 20,
    borderWidth: 1,
    borderRadius: 27,
  },
  participantRowInactive: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  avatarInactive: { opacity: 0.35 },
  avatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '600',
    color: Jomis.background,
  },
  participantName: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '400',
    color: C.text,
  },
  participantNameInactive: { color: '#5F5F5F' },
  participantAmount: {
    fontFamily: FONT,
    fontSize: 17,
    fontWeight: '400',
    color: C.text,
  },
  toolsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 2,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    backgroundColor: Jomis.surfaceBehind,
  },
  toolChipActive: {
    borderColor: 'rgba(231, 254, 84, 0.55)',
    backgroundColor: 'rgba(231, 254, 84, 0.08)',
  },
  toolChipText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '400',
    color: C.text,
  },
  toolChipTextActive: { color: Jomis.lime },
  perProductList: { gap: 10 },
  itemCard: {
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 20,
    backgroundColor: Jomis.surfaceBehind,
  },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  itemName: { flex: 1, fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  itemPrice: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  itemHint: { fontFamily: FONT, fontSize: 12, color: C.secondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 999,
    backgroundColor: Jomis.background,
  },
  chipDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipDotText: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '700',
    color: Jomis.background,
  },
  chipText: { fontFamily: FONT, fontSize: 12, fontWeight: '400', color: C.secondary },
  chipTextSelected: { color: C.text, fontWeight: '500' },
  saveButton: {
    alignSelf: 'center',
    minWidth: 184,
    height: 44,
    paddingHorizontal: 28,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Jomis.limeBorder,
    backgroundColor: Jomis.lime,
    ...LIME_GLOW,
  },
  saveButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: Jomis.onLime,
  },
  pressed: { opacity: 0.78 },
});
