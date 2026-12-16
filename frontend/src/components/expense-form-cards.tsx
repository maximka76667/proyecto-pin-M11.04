import { StyleSheet, View } from 'react-native';
import { BottomSheet } from '@/components/bottom-sheet';
import { LoadingIndicator } from '@/components/loading-indicator';
import { Pressable, Text } from '@/components/localized-ui';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { APARTMENT_ID, USER_ID } from '@/constants/dev-session';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { api, ApiError, errorMessage, TransactionCategory } from '@/lib/api';
import { ExpenseItem, ExpenseListEntry, findExpense, sharingIds } from '@/lib/expenses';
import {
  defaultExpenseIcon,
  getExpenseIcon,
  hasCustomExpenseIcon,
  saveExpenseIcon,
} from '@/lib/expense-icons';

import { TransactionForm, TransactionFormValues } from './transaction-form';

type Props = { visible: boolean; onClose: () => void; onSaved: () => void };

// Hoja inferior para añadir o editar un gasto (BottomSheet). Se arrastra solo desde el asa: la
// cabecera es del formulario, que se desplaza. Sube con el teclado en iOS
function CardModal({
  visible,
  onClose,
  label,
  children,
}: Props & { label: string; children: ReactNode }) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      label={label}
      style={styles.sheet}
      keyboard
      animationType="slide">
      {children}
    </BottomSheet>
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
          onSubmit={async ({ amount, concept, category, date, debtorIds, icon }) => {
            const created = (await api('POST', '/transactions', {
              apartment_id: APARTMENT_ID,
              from_user_id: USER_ID,
              to_user_ids: debtorIds,
              amount,
              concept,
              category,
              date,
            })) as { expense_id?: string } | { expense_id?: string }[] | undefined;
            const expenseId = Array.isArray(created) ? created[0]?.expense_id : created?.expense_id;
            if (expenseId) {
              saveExpenseIcon(expenseId, icon ?? defaultExpenseIcon(category));
            }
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
  // Si otra persona cambia el gasto mientras se edita (409), se vuelve a pedir y se avisa (H16)
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const loadExpense = async () => {
      try {
        // M9: solo ese gasto (o el ticket que lo contiene), no toda la lista de la casa
        const entry = (await api('GET', `/expenses/${encodeURIComponent(id)}`)) as ExpenseListEntry;
        const found = findExpense([entry], id);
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
  }, [id, reloadKey]);

  const initialValues: Partial<TransactionFormValues> | undefined = expense
    ? {
        // Con dos decimales y coma, como se escribe al crearlo: «60,50», no «60.5»
        amount: Number(expense.total_amount).toFixed(2).replace('.', ','),
        concept: expense.concept ?? '',
        category: expense.category as TransactionCategory,
        date: expense.date.slice(0, 10),
        debtorIds: sharingIds(expense),
        icon: hasCustomExpenseIcon(expense.id)
          ? getExpenseIcon(expense.id, expense.category)
          : undefined,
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
        <>
          {notice ? (
            <Text accessibilityRole="alert" style={styles.notice}>
              {notice}
            </Text>
          ) : null}
          <TransactionForm
            // Con la versión nueva el formulario se vuelve a montar con los datos actuales
            key={expense.version}
            presentation="card"
            title="Editar gasto"
            submitLabel="Guardar cambios"
            initialValues={initialValues}
            onCancel={onClose}
            onSubmit={async ({ amount, concept, category, date, debtorIds, icon }) => {
              // El backend mantiene la comprobación por versión y bloquea los gastos ya pagados.
              try {
                await api('PATCH', `/expenses/${expense.id}`, {
                  version: expense.version,
                  amount,
                  concept,
                  category,
                  date,
                  participant_ids: debtorIds,
                });
              } catch (e) {
                if (e instanceof ApiError && e.status === 409) {
                  setNotice(e.message);
                  setReloadKey((key) => key + 1);
                  return;
                }
                throw e;
              }
              saveExpenseIcon(expense.id, icon ?? defaultExpenseIcon(category));
              onSaved();
            }}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Como ExpenseSheet: pegada abajo, con las esquinas de arriba redondeadas y el asa
  // El formulario es largo: algo más de alto que las otras hojas
  sheet: { maxHeight: '92%' },
  message: { gap: 18, alignItems: 'center', padding: 28 },
  messageText: { fontFamily: 'Aspekta', fontSize: 14, color: C.secondary },
  error: { fontFamily: 'Aspekta', fontSize: 14, textAlign: 'center', color: C.error },
  notice: {
    fontFamily: 'Aspekta',
    fontSize: 14,
    lineHeight: 20,
    color: C.error,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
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
