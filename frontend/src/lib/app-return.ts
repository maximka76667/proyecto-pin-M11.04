import { AppState } from 'react-native';

// M1: avisa cuando la app vuelve a primer plano después de haber estado en segundo plano (otra
// app, la pantalla bloqueada…). En la web va lib/app-return.web.ts. Devuelve cómo dejar de oír
export function onAppReturn(callback: () => void): () => void {
  let previous: string | null | undefined = AppState.currentState;
  const subscription = AppState.addEventListener('change', (next) => {
    if (previous !== 'active' && next === 'active') callback();
    previous = next;
  });
  return () => subscription.remove();
}
