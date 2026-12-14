// M1 en la web: la pestaña del navegador vuelve a estar a la vista. Mismo contrato que
// lib/app-return.ts
export function onAppReturn(callback: () => void): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const onChange = () => {
    if (document.visibilityState === 'visible') callback();
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
