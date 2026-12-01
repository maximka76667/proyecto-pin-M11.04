import { Redirect, useLocalSearchParams } from 'expo-router';

export default function EditExpenseRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? (
    <Redirect href={{ pathname: '/transactions', params: { editExpense: id } }} />
  ) : (
    <Redirect href="/transactions" />
  );
}
