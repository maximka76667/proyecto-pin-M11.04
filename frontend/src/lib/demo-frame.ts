import { Platform } from 'react-native';

// Demo de la exposición (public/demo.html): la app va dentro de un iframe con forma de iPhone que
// llega hasta arriba, detrás de la isla. En la web la app cree que no hay notch (área segura 0), así
// que la demo indica en el iframe cuánto mide (data-safe-top) y _layout.tsx lo usa como área segura
// de arriba. Así cada pantalla deja su hueco sola y el Perfil pone la foto detrás de la isla, como
// en un móvil real. Fuera de la demo (o si el iframe es de otro origen) frameElement es null: 0
export function demoSafeAreaTop(): number {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 0;
  try {
    const value = Number(window.frameElement?.getAttribute('data-safe-top'));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}
