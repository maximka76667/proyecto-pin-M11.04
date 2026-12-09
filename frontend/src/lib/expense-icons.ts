import { expenseIcon } from '@/constants/expense-palette';
import { createIconStore, type StoredIconName } from '@/lib/icon-store';

export type ExpenseIconName = StoredIconName;

const store = createIconStore('jomis-expense-icons:v1', (category) => expenseIcon(category));

export const defaultExpenseIcon = store.defaultIcon;
export const saveExpenseIcon = store.save;
export const removeExpenseIcon = store.remove;
export const getExpenseIcon = store.get;
export const hasCustomExpenseIcon = store.has;
export const useExpenseIcons = store.useIcons;
