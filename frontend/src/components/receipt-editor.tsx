import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Modal, Pressable, Text, TextInput } from '@/components/localized-ui';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Theme as Jomis } from '@/constants/theme';
import { formatEuros } from '@/lib/expenses';

const FONT = 'Aspekta';

// shared = false: the product is only for the user who pays, it is not split.
// unit_price = null: the scanner could not read it, the user has to fill it in
export type ReceiptItem = {
  id: string;
  name: string;
  quantity: number;
  unit_price: string | null;
  shared: boolean;
};

// Products from a route param or from the scanner
export type ReceiptItemInput = Partial<ReceiptItem>;

// Copy of the backend limits (CreateReceiptTransactionDto), keep them in sync.
// Checked here only to warn early: the backend is the one that enforces them
export const MAX_UNIT_PRICE = 99999.99;
export const MAX_QUANTITY = 999;
export const MAX_ITEMS = 100;
export const LIMIT_MESSAGE =
  'El importe o la cantidad introducida superan el límite máximo permitido.';

export function toReceiptItems(input: ReceiptItemInput[]): ReceiptItem[] {
  return input.map((item, index) => ({
    id: item.id ?? `${index}`,
    name: item.name?.trim() || `Producto ${index + 1}`,
    quantity: Number.isInteger(item.quantity) && (item.quantity ?? 0) > 0 ? item.quantity! : 1,
    // Not 0.00: an invented price would be split without anyone noticing
    unit_price:
      item.unit_price != null &&
      Number.isFinite(Number(item.unit_price)) &&
      Number(item.unit_price) > 0
        ? Number(item.unit_price).toFixed(2)
        : null,
    // Everything is shared by default; the user unticks what is only theirs
    shared: item.shared ?? true,
  }));
}

// Products without a price count as 0 until the user fills it in
const lineTotal = (item: ReceiptItem) =>
  item.unit_price === null ? 0 : item.quantity * Number(item.unit_price);

// total = only the shared products, which are the ones that get split.
// missingPrices = shared products without a price: the expense can't be created until they have one
export function receiptTotals(items: ReceiptItem[]) {
  const sharedItems = items.filter((item) => item.shared);
  return {
    sharedItems,
    total: sharedItems.reduce((sum, item) => sum + lineTotal(item), 0),
    ownTotal: items.filter((item) => !item.shared).reduce((sum, item) => sum + lineTotal(item), 0),
    missingPrices: sharedItems.filter((item) => item.unit_price === null).length,
  };
}

// Product list of a ticket: choose what is shared, edit, add and delete products.
// Controlled: the page keeps the items.
export function ReceiptEditor({
  items,
  onChange,
}: {
  items: ReceiptItem[];
  onChange: (items: ReceiptItem[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');

  const { total, ownTotal, missingPrices } = receiptTotals(items);

  const openItem = (item: ReceiptItem | null) => {
    setEditing(item);
    setName(item?.name ?? '');
    setQuantity(item ? String(item.quantity) : '1');
    setPrice(item?.unit_price ?? '');
    setError('');
    setModalVisible(true);
  };

  const closeModal = () => {
    setEditing(null);
    setModalVisible(false);
  };

  const saveItem = () => {
    const normalizedPrice = price.trim().replace(',', '.');
    const parsedQuantity = Number(quantity);
    if (
      !name.trim() ||
      !/^\d+(\.\d{1,2})?$/.test(normalizedPrice) ||
      Number(normalizedPrice) <= 0
    ) {
      setError('Introduce un nombre y un precio válido.');
      return;
    }
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      setError('La cantidad debe ser un número entero mayor que cero.');
      return;
    }
    if (Number(normalizedPrice) > MAX_UNIT_PRICE || parsedQuantity > MAX_QUANTITY) {
      setError(LIMIT_MESSAGE);
      return;
    }
    if (!editing && items.length >= MAX_ITEMS) {
      setError(`Un ticket puede tener como máximo ${MAX_ITEMS} productos.`);
      return;
    }

    const item: ReceiptItem = {
      id: editing?.id ?? `${Date.now()}`,
      name: name.trim(),
      quantity: parsedQuantity,
      unit_price: Number(normalizedPrice).toFixed(2),
      shared: editing?.shared ?? true,
    };
    onChange(
      editing
        ? items.map((existing) => (existing.id === editing.id ? item : existing))
        : [...items, item],
    );
    closeModal();
  };

  const toggleShared = (id: string) =>
    onChange(items.map((item) => (item.id === id ? { ...item, shared: !item.shared } : item)));

  const removeItem = (id: string) => onChange(items.filter((item) => item.id !== id));

  return (
    <>
      <View style={styles.totalCard}>
        <View style={styles.totalCopy}>
          <Text style={styles.totalLabel}>TOTAL A COMPARTIR</Text>
          <Text style={styles.total}>{formatEuros(total)}</Text>
          {ownTotal > 0 ? (
            <Text style={styles.ownTotal}>+ {formatEuros(ownTotal)} solo tuyo</Text>
          ) : null}
          {missingPrices > 0 ? (
            <Text style={styles.missingPriceSummary}>
              {missingPrices === 1
                ? 'Falta el precio de 1 producto'
                : `Falta el precio de ${missingPrices} productos`}
            </Text>
          ) : null}
        </View>
        <View style={styles.totalIconWrap}>
          <MaterialCommunityIcons
            name="receipt-text-check-outline"
            size={24}
            color={C.tones.entertainment.border}
          />
        </View>
      </View>

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>PRODUCTOS</Text>
        <Text style={styles.hint}>Toca para editar</Text>
      </View>

      {items.length === 0 ? (
        <Text style={styles.empty}>Añade al menos un producto para empezar a repartir.</Text>
      ) : null}

      {items.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => openItem(item)}
          style={({ pressed }) => [
            styles.itemCard,
            !item.shared && styles.itemNotShared,
            item.shared && item.unit_price === null && styles.itemMissingPrice,
            pressed && styles.pressed,
          ]}>
          <Pressable
            onPress={() => toggleShared(item.id)}
            hitSlop={8}
            accessibilityRole="checkbox"
            aria-checked={item.shared}
            accessibilityLabel={`Compartir ${item.name}`}>
            <MaterialCommunityIcons
              name={item.shared ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={22}
              color={item.shared ? Jomis.lime : C.secondary}
            />
          </Pressable>
          <View style={styles.quantity}>
            <Text style={styles.quantityText}>{item.quantity}x</Text>
          </View>
          <Text style={[styles.itemName, !item.shared && styles.textNotShared]} numberOfLines={2}>
            {item.name}
          </Text>
          {item.unit_price === null ? (
            <Text style={[styles.missingPrice, !item.shared && styles.textNotShared]}>
              Sin precio
            </Text>
          ) : (
            <Text style={[styles.itemPrice, !item.shared && styles.textNotShared]}>
              {formatEuros(lineTotal(item))}
            </Text>
          )}
          <Pressable
            onPress={() => removeItem(item.id)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Eliminar ${item.name}`}>
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={C.error} />
          </Pressable>
        </Pressable>
      ))}

      <Pressable
        accessibilityRole="button"
        onPress={() => openItem(null)}
        style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}>
        <MaterialCommunityIcons name="plus" size={20} color={Jomis.lime} />
        <Text style={styles.addButtonText}>Añadir producto</Text>
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
        aria-label={editing ? 'Editar producto' : 'Nuevo producto'}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}>
          <Pressable
            style={styles.modalDismissArea}
            onPress={closeModal}
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
          />
          <View style={[styles.modal, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}>
              <Text style={styles.modalTitle}>
                {editing ? 'Editar producto' : 'Nuevo producto'}
              </Text>
              <Text style={styles.label}>Nombre</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                accessibilityLabel="Nombre del producto"
                placeholder="Ej. Leche"
                placeholderTextColor={C.border}
                style={styles.input}
              />
              <View style={styles.formRow}>
                <View style={styles.formHalf}>
                  <Text style={styles.label}>Cantidad</Text>
                  <TextInput
                    value={quantity}
                    onChangeText={setQuantity}
                    keyboardType="number-pad"
                    accessibilityLabel="Cantidad"
                    placeholder="1"
                    placeholderTextColor={C.border}
                    style={styles.input}
                  />
                </View>
                <View style={styles.formHalf}>
                  <Text style={styles.label}>Precio unidad</Text>
                  <TextInput
                    value={price}
                    onChangeText={setPrice}
                    keyboardType="decimal-pad"
                    accessibilityLabel="Precio por unidad en euros"
                    placeholder="0,00"
                    placeholderTextColor={C.border}
                    style={styles.input}
                  />
                </View>
              </View>
              {/* Inside the modal: an error on the page behind it would be hidden */}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={saveItem}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
                <Text style={styles.primaryButtonText}>Guardar producto</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={closeModal}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
                <Text style={styles.secondaryButtonText}>Cancelar</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  totalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingVertical: 16,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: C.tones.entertainment.border,
    backgroundColor: C.tones.entertainment.background,
  },
  totalCopy: { flex: 1, gap: 2 },
  totalLabel: {
    fontFamily: FONT,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.8,
    color: C.secondary,
  },
  total: {
    fontFamily: FONT,
    fontSize: 28,
    fontWeight: '500',
    color: C.text,
  },
  ownTotal: {
    fontFamily: FONT,
    fontSize: 12,
    color: C.secondary,
  },
  totalIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.tones.entertainment.iconBackground,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 8,
  },
  sectionTitle: {
    fontFamily: FONT,
    fontSize: 20,
    fontWeight: '500',
    color: C.text,
  },
  hint: {
    fontFamily: FONT,
    fontSize: 12,
    color: C.secondary,
  },
  empty: {
    fontFamily: FONT,
    fontSize: 13,
    color: C.secondary,
    paddingVertical: 6,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 24,
    backgroundColor: Jomis.surfaceBehind,
  },
  itemNotShared: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  quantity: {
    minWidth: 32,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: Jomis.surface,
    alignItems: 'center',
  },
  quantityText: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: Jomis.lime,
  },
  itemName: {
    flex: 1,
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '400',
    color: C.text,
  },
  itemPrice: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
  },
  textNotShared: { color: '#6E6E6E', textDecorationLine: 'line-through' },
  itemMissingPrice: { borderColor: C.error },
  missingPrice: {
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: C.error,
  },
  missingPriceSummary: {
    marginTop: 2,
    fontFamily: FONT,
    fontSize: 12,
    fontWeight: '500',
    color: C.error,
  },
  addButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(231, 254, 84, 0.55)',
    borderRadius: 25,
    backgroundColor: 'rgba(231, 254, 84, 0.06)',
  },
  addButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: Jomis.lime,
  },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.72)' },
  modalDismissArea: { flex: 1 },
  modal: {
    maxHeight: '88%',
    paddingHorizontal: 24,
    paddingTop: 24,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: Jomis.background,
  },
  modalContent: {
    gap: 10,
  },
  modalTitle: {
    marginBottom: 4,
    fontFamily: FONT,
    fontSize: 22,
    fontWeight: '500',
    color: C.text,
  },
  label: {
    marginTop: 4,
    fontFamily: FONT,
    fontSize: 13,
    fontWeight: '400',
    color: C.secondary,
  },
  input: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 24,
    backgroundColor: Jomis.surfaceBehind,
    fontFamily: FONT,
    fontSize: 15,
    color: C.text,
  },
  formRow: { flexDirection: 'row', gap: 10 },
  formHalf: { flex: 1, gap: 4 },
  error: { fontFamily: FONT, fontSize: 13, color: C.error },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Jomis.limeBorder,
    backgroundColor: Jomis.lime,
    ...LIME_GLOW,
  },
  primaryButtonText: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: Jomis.onLime,
  },
  secondaryButton: { alignItems: 'center', paddingVertical: 12 },
  secondaryButtonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '400',
    color: C.secondary,
  },
  pressed: { opacity: 0.78 },
});
