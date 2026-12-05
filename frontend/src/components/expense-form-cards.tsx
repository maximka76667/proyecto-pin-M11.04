import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { useSheetDrag } from '@/components/sheet-drag';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Overlay } from '@/constants/theme';
import { api, errorMessage, TransactionCategory } from '@/lib/api';
import { ExpenseItem, ExpenseListEntry, findExpense, sharingIds } from '@/lib/expenses';

import { TransactionForm, TransactionFormValues } from './transaction-form';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

// Hoja inferior para añadir o editar un gasto, como la del detalle (ExpenseSheet): sube desde
// abajo con su asa y se cierra tocando fuera. `label` es el nombre del diálogo para el lector
// de pantalla: sin él solo anuncia «diálogo», sin decir para qué es (RNF-02)
function CardModal({
  visible,
  onClose,
  label,
  children,
}: Props & { label: string; children: ReactNode }) {
  // Arrastrar el asa hacia abajo la cierra (la cabecera es del formulario, que se desplaza)
  const drag = useSheetDrag(visible, onClose);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      aria-label={label}>
      {/* Tocar fuera de la tarjeta la cierra. El fondo y la tarjeta eran dos Pressable, uno dentro
          del otro: en iOS un pulsable es un único elemento para VoiceOver, que leía todo el
          formulario de un tirón y no llegaba a sus campos. Ahora el fondo es un botón «Cerrar»
          detrás de la tarjeta y la tarjeta, una vista normal (RNF-02, hallazgo 27) */}
      {/* En iOS el teclado taparía los campos de abajo: la hoja sube con él */}
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Animated.View
          style={[styles.sheet, { transform: [{ translateY: drag.translateY }] }]}
          accessibilityViewIsModal>
          {/* Zona más alta que el asa, para que sea fácil agarrarla */}
          <View style={styles.handleZone} {...drag.panHandlers}>
            <View style={styles.handle} />
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function NewExpenseCard({ visible, onClose, onSaved }: Props) {
  return (
    <CardModal visible={visible} onClose={onClose} onSaved={onSaved} label="Nuevo gasto">
      {visible ? (
        <TransactionForm
          presentation="card"
          title="Nuevo gasto"
          submitLabel="Guardar gasto"
          onCancel={onClose}
          onSubmit={async ({ amount, concept, category, date, debtorIds }) => {
            await api('POST', '/transactions', {
              apartment_id: APARTMENT_ID,
              from_user_id: USER_ID,
              to_user_ids: debtorIds,
              amount,
              concept,
              category,
              date,
            });
            onSaved();
          }}
        />
      ) : null}
    </CardModal>
  );
}

export function EditExpenseCard({ id, ...props }: Props & { id: string | null }) {
  return (
    <CardModal
      visible={props.visible}
      onClose={props.onClose}
      onSaved={props.onSaved}
      label="Editar gasto">
      {props.visible && id ? (
        <EditExpenseCardContent key={id} id={id} onClose={props.onClose} onSaved={props.onSaved} />
      ) : null}
    </CardModal>
  );
}

function EditExpenseCardContent({
  id,
  onClose,
  onSaved,
}: Pick<Props, 'onClose' | 'onSaved'> & { id: string }) {
  const [expense, setExpense] = useState<ExpenseItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadExpense = async () => {
      try {
        const list = (await api(
          'GET',
          `/expenses?apartment_id=${encodeURIComponent(APARTMENT_ID)}`,
        )) as ExpenseListEntry[];
        const found = findExpense(list, id);
        if (!active) return;
        if (!found) {
          setError('No se encontró el gasto.');
        } else if (!found.canEdit) {
          setError('Este gasto no se puede editar.');
        } else {
          setExpense(found);
        }
      } catch (e) {
        if (active) setError(errorMessage(e));
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadExpense();
    return () => {
      active = false;
    };
  }, [id]);

  const initialValues: Partial<TransactionFormValues> | undefined = expense
    ? {
        amount: String(expense.total_amount),
        concept: expense.concept ?? '',
        category: expense.category as TransactionCategory,
        date: expense.date.slice(0, 10),
        debtorIds: sharingIds(expense),
      }
    : undefined;

  return (
    <>
      {loading ? (
        <View style={styles.message}>
          <LoadingIndicator size="medium" color={C.accent} />
          <Text style={styles.messageText}>Cargando gasto…</Text>
        </View>
      ) : error ? (
        <View style={styles.message}>
          <Text style={styles.error}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>Cerrar</Text>
          </Pressable>
        </View>
      ) : expense && initialValues ? (
        <TransactionForm
          presentation="card"
          title="Editar gasto"
          submitLabel="Guardar cambios"
          initialValues={initialValues}
          onCancel={onClose}
          onSubmit={async ({ amount, concept, category, date, debtorIds }) => {
            // El backend mantiene la comprobación por versión y bloquea los gastos ya pagados.
            await api('PATCH', `/expenses/${expense.id}`, {
              version: expense.version,
              amount,
              concept,
              category,
              date,
              participant_ids: debtorIds,
            });
            onSaved();
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Como ExpenseSheet: pegada abajo, con las esquinas de arriba redondeadas y el asa
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: Overlay.backdrop,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '92%',
    overflow: 'hidden',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: C.background,
  },
  // 44 de alto, el mínimo de un objetivo táctil (WCAG 2.5.8 / pautas de iOS y Android)
  handleZone: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  handle: {
    width: 56,
    height: 6,
    borderRadius: 999,
    backgroundColor: C.handle,
  },
  message: { gap: 18, alignItems: 'center', padding: 28 },
  messageText: { fontFamily: 'Aspekta', fontSize: 14, color: C.secondary },
  error: { fontFamily: 'Aspekta', fontSize: 14, textAlign: 'center', color: C.error },
  closeButton: {
    minWidth: 120,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: C.accent,
  },
  closeText: { fontFamily: 'Aspekta', fontSize: 14, fontWeight: '700', color: C.onPrimary },
});
