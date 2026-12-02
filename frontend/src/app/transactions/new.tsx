import { Redirect } from 'expo-router';

export default function NewExpenseRedirect() {
  return <Redirect href={{ pathname: '/transactions', params: { newExpense: '1' } }} />;
}
