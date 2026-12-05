import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BackButton } from '@/components/back-button';
import { HoverPressable } from '@/components/hover-pressable';
import { LoadingIndicator } from '@/components/loading-indicator';
import { LIME_GLOW, LIME_GLOW_HOVER } from '@/constants/glow';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExpensePalette as Palette, expenseIcon } from '@/constants/expense-palette';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { api, errorMessage, Member, TransactionCategory } from '@/lib/api';
import { limitTransactionAmountInput } from '@/lib/transaction-amount';

const MAX_TRANSACTION_AMOUNT = 10000;
const FONT = 'Aspekta';

export type TransactionFormValues = {
  amount: string;
  concept: string;
  category: TransactionCategory;
  date: string;
  debtorIds: string[];
};

type Props = {
  title: string;
  submitLabel: string;
  initialValues?: Partial<TransactionFormValues>;
  onCancel: () => void;
  onSubmit: (values: TransactionFormValues) => Promise<void>;
  allowMultipleDebtors?: boolean;
  excludeCurrentUser?: boolean;
  allowDebtorChange?: boolean;
  presentation?: 'screen' | 'card';
};

const categories: {
  value: TransactionCategory;
  label: string;
}[] = [
  { value: 'supplies', label: 'Compra' },
  { value: 'utilities', label: 'Suministros' },
  { value: 'maintenance', label: 'Hogar' },
  { value: 'entertainment', label: 'Ocio' },
  { value: 'other', label: 'Otro' },
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function TransactionForm({
  title,
  submitLabel,
  initialValues,
  onCancel,
  onSubmit,
  allowMultipleDebtors = true,
  excludeCurrentUser = false,
  allowDebtorChange = true,
  presentation = 'screen',
}: Props) {
  const [amount, setAmount] = useState(initialValues?.amount ?? '');
  const [concept, setConcept] = useState(initialValues?.concept ?? '');
  const [category, setCategory] = useState<TransactionCategory>(
    initialValues?.category ?? 'supplies',
  );
  const [date, setDate] = useState(initialValues?.date ?? today());
  const [selectedDebtorIds, setSelectedDebtorIds] = useState<string[]>(
    initialValues?.debtorIds ?? [],
  );
  const [roommates, setRoommates] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        setRoommates(
          (await api('GET', `/apartments/${encodeURIComponent(APARTMENT_ID)}/members`)) as Member[],
        );
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoadingMembers(false);
      }
    })();
  }, []);

  const normalizedAmount = amount.trim().replace(',', '.');
  const numericAmount = Number(normalizedAmount) || 0;
  const perPerson =
    selectedDebtorIds.length > 0 && numericAmount > 0
      ? (numericAmount / selectedDebtorIds.length).toFixed(2)
      : null;

  const toggleAll = () => {
    if (!allowMultipleDebtors) return;
    setSelectedDebtorIds(
      selectedDebtorIds.length === roommates.length ? [] : roommates.map((member) => member.id),
    );
  };

  const save = async () => {
    if (
      !/^\d{1,6}(\.\d{1,2})?$/.test(normalizedAmount) ||
      Number(normalizedAmount) <= 0 ||
      Number(normalizedAmount) > MAX_TRANSACTION_AMOUNT
    ) {
      setError('Introduce un importe positivo de hasta 10.000,00 €.');
      return;
    }
    if (!concept.trim()) {
      setError('Escribe en qué se ha gastado.');
      return;
    }
    if (selectedDebtorIds.length === 0) {
      setError('Elige al menos una persona con quien compartir el gasto.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Introduce una fecha válida con el formato AAAA-MM-DD.');
      return;
    }
    if (date > today()) {
      setError('La fecha no puede ser posterior a hoy.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmit({
        amount: normalizedAmount,
        concept: concept.trim(),
        category,
        date,
        debtorIds: selectedDebtorIds,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const form = (
    <ScrollView
      style={presentation === 'card' ? styles.cardScroll : undefined}
      contentContainerStyle={[styles.container, presentation === 'card' && styles.cardContainer]}
      keyboardShouldPersistTaps="handled">
      {/* Como la cabecera de las otras hojas: el título y la X. Se guarda con el botón de abajo */}
      <View style={styles.topBar}>
        <View style={styles.titleBox}>
          <Text style={styles.eyebrow}>GASTO</Text>
          <Text style={styles.screenTitle} accessibilityRole="header">
            {title}
          </Text>
        </View>
        <BackButton glyph="close" label="Cerrar" onPress={onCancel} disabled={saving} />
      </View>

      <Text style={styles.label}>Importe</Text>
      <View style={styles.amountField}>
        <Text style={styles.currency}>€</Text>
        <TextInput
          value={amount}
          onChangeText={(value) => setAmount(limitTransactionAmountInput(value))}
          keyboardType="decimal-pad"
          style={styles.amountInput}
          placeholder="0.00"
          placeholderTextColor={Palette.textSecondary}
        />
      </View>

      <Text style={styles.label}>Concepto</Text>
      <TextInput
        value={concept}
        onChangeText={setConcept}
        maxLength={100}
        style={styles.input}
        placeholder="Compra del súper"
        placeholderTextColor={Palette.textSecondary}
      />

      <Text style={styles.label}>Fecha</Text>
      <TextInput
        value={date}
        onChangeText={setDate}
        style={styles.input}
        placeholder="AAAA-MM-DD"
        placeholderTextColor={Palette.textSecondary}
      />

      <Text style={styles.label}>Categoría</Text>
      <View style={styles.chipGrid}>
        {categories.map((item) => {
          const selected = category === item.value;
          return (
            <Pressable
              accessibilityRole="radio"
              aria-checked={selected}
              key={item.value}
              onPress={() => setCategory(item.value)}
              style={[styles.chip, selected && styles.chipActive]}>
              <MaterialCommunityIcons
                name={expenseIcon(item.value)}
                size={18}
                color={selected ? Palette.onPrimary : Palette.primary}
              />
              <Text style={[styles.chipText, selected && styles.chipTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.debtorHeaderRow}>
        <Text style={styles.label}>¿Quién comparte el gasto?</Text>
        {allowDebtorChange && allowMultipleDebtors && roommates.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={toggleAll} hitSlop={8}>
            <Text style={styles.selectAllText}>
              {selectedDebtorIds.length === roommates.length
                ? 'Deseleccionar todo'
                : 'Seleccionar todo'}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {!allowDebtorChange ? (
        <Text style={styles.readOnlyHint}>
          La persona no se puede cambiar al editar un gasto. Para cambiarla, elimina el gasto y crea
          uno nuevo.
        </Text>
      ) : null}
      {allowDebtorChange && allowMultipleDebtors && selectedDebtorIds.length > 1 && perPerson ? (
        <View style={styles.splitBadge}>
          <MaterialCommunityIcons name="calculator" size={16} color={Palette.primary} />
          <Text style={styles.splitText}>Reparto igual: {perPerson} € por persona</Text>
        </View>
      ) : null}
      {loadingMembers ? <LoadingIndicator color={Palette.primary} /> : null}
      <View style={styles.chipGrid}>
        {roommates
          .filter((member) => !excludeCurrentUser || member.id !== USER_ID)
          .filter((member) => allowDebtorChange || selectedDebtorIds.includes(member.id))
          .map((member) => {
            const selected = selectedDebtorIds.includes(member.id);
            return (
              <Pressable
                accessibilityRole="checkbox"
                aria-checked={selected}
                key={member.id}
                onPress={() =>
                  !allowDebtorChange
                    ? undefined
                    : setSelectedDebtorIds((current) =>
                        allowMultipleDebtors
                          ? selected
                            ? current.filter((id) => id !== member.id)
                            : [...current, member.id]
                          : [member.id],
                      )
                }
                disabled={!allowDebtorChange}
                style={[styles.chip, selected && styles.chipActive]}>
                <MaterialCommunityIcons
                  name={
                    allowMultipleDebtors
                      ? selected
                        ? 'checkbox-marked'
                        : 'checkbox-blank-outline'
                      : selected
                        ? 'radiobox-marked'
                        : 'radiobox-blank'
                  }
                  size={18}
                  color={selected ? Palette.onPrimary : Palette.primary}
                />
                <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                  {member.id === USER_ID ? 'Yo' : member.full_name}
                  {selected && perPerson ? ` (${perPerson} €)` : ''}
                </Text>
              </Pressable>
            );
          })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <HoverPressable
        accessibilityRole="button"
        onPress={save}
        disabled={saving}
        style={({ pressed, hovered }) => [
          styles.primaryButton,
          !saving && (hovered ? LIME_GLOW_HOVER : LIME_GLOW),
          pressed && styles.pressed,
        ]}>
        {saving ? (
          <LoadingIndicator color={Palette.onPrimary} />
        ) : (
          <Text style={styles.primaryButtonText}>{submitLabel}</Text>
        )}
      </HoverPressable>
    </ScrollView>
  );

  return presentation === 'card' ? (
    form
  ) : (
    <SafeAreaView style={styles.safeArea}>{form}</SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  cardScroll: { flexGrow: 0, maxHeight: '100%' },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 24,
    gap: 16,
  },
  cardContainer: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28 },
  topBar: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 2 },
  titleBox: { flex: 1, gap: 2 },
  eyebrow: {
    fontFamily: FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: Palette.secondary,
  },
  screenTitle: { fontFamily: FONT, fontSize: 24, fontWeight: '500', color: Palette.text },
  label: {
    marginTop: 4,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: Palette.secondary,
  },
  amountField: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 16,
    backgroundColor: Palette.surface,
  },
  currency: { fontFamily: FONT, fontSize: 25, fontWeight: '700', color: Palette.textSecondary },
  amountInput: {
    flex: 1,
    paddingVertical: 17,
    paddingLeft: 10,
    fontSize: 25,
    fontFamily: FONT,
    fontWeight: '800',
    color: Palette.text,
  },
  input: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONT,
    color: Palette.text,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: 16,
    backgroundColor: Palette.surface,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  chipActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  chipText: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: Palette.text },
  chipTextActive: { fontWeight: '500', color: Palette.onPrimary },
  debtorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  selectAllText: {
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: Palette.secondary,
    textDecorationLine: 'underline',
  },
  splitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.surface,
  },
  splitText: { fontFamily: FONT, fontSize: 13, fontWeight: '400', color: Palette.text },
  readOnlyHint: { fontFamily: FONT, fontSize: 13, color: Palette.textSecondary },
  error: { fontFamily: FONT, fontSize: 14, color: Palette.error },
  pressed: { opacity: 0.85 },
  // El botón lima de las otras hojas y de Reparto
  primaryButton: {
    minHeight: 48,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Palette.buttonBorder,
    backgroundColor: Palette.primary,
  },
  primaryButtonText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: Palette.onPrimary,
  },
});
