import { Redirect } from 'expo-router';

// Keep older links working, but open the personal payment card inside the Expenses screen.
export default function SettleUpRedirect() {
  return <Redirect href={{ pathname: '/transactions', params: { settleUp: '1' } }} />;
}
