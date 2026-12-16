import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  ChipGroup,
  ChoiceChip,
  FieldInput,
  FieldLabel,
  FormError,
  FormHeader,
  IconCategoryPicker,
  PrimaryButton,
  type IconOption,
} from '@/components/form-kit';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text, TextInput } from '@/components/localized-ui';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExpensePalette as Palette } from '@/constants/expense-palette';
import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { api, errorMessage, Member, TransactionCategory } from '@/lib/api';
import { defaultExpenseIcon, type ExpenseIconName } from '@/lib/expense-icons';
import { translateText, useAppLanguage } from '@/lib/i18n';
import { limitTransactionAmountInput } from '@/lib/transaction-amount';
import { formatEuros } from '@/lib/expenses';
import { dateKey, isRealDay } from '@/lib/week';

const MAX_TRANSACTION_AMOUNT = 10000;
const FONT = 'Aspekta';

export type TransactionFormValues = {
  amount: string;
  concept: string;
  category: TransactionCategory;
  date: string;
  debtorIds: string[];
  icon?: ExpenseIconName;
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

export const EXPENSE_ICON_OPTIONS: readonly IconOption[] = [
  { icon: 'cart-outline', label: 'Compra' },
  { icon: 'flash-outline', label: 'Suministros' },
  { icon: 'home-outline', label: 'Hogar' },
  { icon: 'movie-outline', label: 'Ocio' },
  { icon: 'silverware-fork-knife', label: 'Comida' },
  { icon: 'food', label: 'Comida rápida' },
  { icon: 'car-outline', label: 'Transporte' },
  { icon: 'wifi', label: 'Internet' },
  { icon: 'water-outline', label: 'Agua' },
  { icon: 'shopping-outline', label: 'Tiendas' },
  { icon: 'medical-bag', label: 'Farmacia' },
  { icon: 'dots-horizontal', label: 'Otro' },
];

// La fecha local del móvil: con toISOString (UTC), entre las 00:00 y las 02:00 en España «hoy»
// era ayer y la fecha de hoy se rechazaba como futura (F11)
function today() {
  return dateKey(new Date());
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
  const language = useAppLanguage();
  const [amount, setAmount] = useState(initialValues?.amount ?? '');
  const [concept, setConcept] = useState(initialValues?.concept ?? '');
  const initialCategory: TransactionCategory = initialValues?.category ?? 'supplies';
  const [category, setCategory] = useState<TransactionCategory>(initialCategory);
  const [selectedIcon, setSelectedIcon] = useState<ExpenseIconName>(
    () => initialValues?.icon ?? defaultExpenseIcon(initialCategory),
  );
  const [customIconPicked, setCustomIconPicked] = useState(Boolean(initialValues?.icon));
  const [date, setDate] = useState(initialValues?.date ?? today());
  const [selectedDebtorIds, setSelectedDebtorIds] = useState<string[]>(
    initialValues?.debtorIds ?? [],
  );
  const [roommates, setRoommates] = useState<Member[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // El fallo de un campo («Elige al menos una persona…») va aparte del error del servidor: se
  // borra en cuanto se cambia algo del formulario, en vez de quedarse hasta volver a guardar
  const [fieldError, setFieldError] = useState('');
  const clearFieldError = () => setFieldError('');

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
  // Lo que toca a cada uno, con los mismos céntimos que guarda el servidor: si no sale exacto,
  // unos pagan un céntimo más («2,49 o 2,50 €»), no un redondeo que no cuadra (H17)
  const totalCents = Math.round(numericAmount * 100);
  const baseCents =
    selectedDebtorIds.length > 0 ? Math.floor(totalCents / selectedDebtorIds.length) : 0;
  const perPerson =
    selectedDebtorIds.length > 0 && numericAmount > 0
      ? totalCents % selectedDebtorIds.length === 0
        ? formatEuros(baseCents / 100)
        : `${formatEuros(baseCents / 100).replace(' €', '')} o ${formatEuros((baseCents + 1) / 100)}`
      : null;

  const toggleAll = () => {
    if (!allowMultipleDebtors) return;
    clearFieldError();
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
      setFieldError('Introduce un importe positivo de hasta 10.000,00 €.');
      return;
    }
    if (!concept.trim()) {
      setFieldError('Escribe en qué se ha gastado.');
      return;
    }
    if (selectedDebtorIds.length === 0) {
      setFieldError('Elige al menos una persona con quien compartir el gasto.');
      return;
    }
    if (!isRealDay(date)) {
      setFieldError(
        'Esa fecha no existe. Escríbela con el formato AAAA-MM-DD, por ejemplo 2026-11-30.',
      );
      return;
    }
    if (date > today()) {
      setFieldError('La fecha no puede ser posterior a hoy.');
      return;
    }

    setSaving(true);
    setFieldError('');
    setError('');
    try {
      await onSubmit({
        amount: normalizedAmount,
        concept: concept.trim(),
        category,
        date,
        debtorIds: selectedDebtorIds,
        icon: selectedIcon,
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
      <FormHeader eyebrow="GASTO" title={title} onClose={onCancel} disabled={saving} />

      <FieldLabel>Importe</FieldLabel>
      <View style={styles.amountField}>
        <Text style={styles.currency}>€</Text>
        <TextInput
          value={amount}
          onChangeText={(value) => {
            setAmount(limitTransactionAmountInput(value));
            clearFieldError();
          }}
          keyboardType="decimal-pad"
          accessibilityLabel="Importe en euros"
          style={styles.amountInput}
          placeholder="0.00"
          placeholderTextColor={Palette.textSecondary}
        />
      </View>

      <FieldLabel>Concepto</FieldLabel>
      <FieldInput
        value={concept}
        onChangeText={(value) => {
          setConcept(value);
          clearFieldError();
        }}
        maxLength={100}
        accessibilityLabel="Concepto"
        placeholder="Compra del súper"
      />

      <FieldLabel>Fecha</FieldLabel>
      <FieldInput
        value={date}
        onChangeText={(value) => {
          setDate(value);
          clearFieldError();
        }}
        accessibilityLabel="Fecha, con el formato año, mes y día"
        placeholder="AAAA-MM-DD"
      />

      <FieldLabel>Categoría</FieldLabel>
      <IconCategoryPicker
        icon={selectedIcon}
        category={category}
        icons={EXPENSE_ICON_OPTIONS}
        categories={categories}
        onSelectIcon={(nextIcon) => {
          setSelectedIcon(nextIcon);
          setCustomIconPicked(true);
        }}
        onSelectCategory={(nextCategory) => {
          setCategory(nextCategory);
          if (!customIconPicked) {
            setSelectedIcon(defaultExpenseIcon(nextCategory));
          }
        }}
      />

      <View style={styles.debtorHeaderRow}>
        <FieldLabel>¿Quién comparte el gasto?</FieldLabel>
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
          <Text style={styles.splitText}>Reparto igual: {perPerson} por persona</Text>
        </View>
      ) : null}
      {loadingMembers ? <LoadingIndicator color={Palette.primary} /> : null}
      <ChipGroup>
        {roommates
          .filter((member) => !excludeCurrentUser || member.id !== USER_ID)
          .filter((member) => allowDebtorChange || selectedDebtorIds.includes(member.id))
          .map((member) => {
            const selected = selectedDebtorIds.includes(member.id);
            return (
              <ChoiceChip
                key={member.id}
                role="checkbox"
                label={`${member.id === USER_ID ? translateText('Yo', language) : member.full_name}${
                  selected && perPerson ? ` (${perPerson})` : ''
                }`}
                icon={
                  allowMultipleDebtors
                    ? selected
                      ? 'checkbox-marked'
                      : 'checkbox-blank-outline'
                    : selected
                      ? 'radiobox-marked'
                      : 'radiobox-blank'
                }
                selected={selected}
                disabled={!allowDebtorChange}
                onPress={() => {
                  clearFieldError();
                  setSelectedDebtorIds((current) =>
                    allowMultipleDebtors
                      ? selected
                        ? current.filter((id) => id !== member.id)
                        : [...current, member.id]
                      : [member.id],
                  );
                }}
              />
            );
          })}
      </ChipGroup>

      <FormError>{fieldError || error}</FormError>
      <PrimaryButton label={submitLabel} onPress={() => void save()} loading={saving} />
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
});
