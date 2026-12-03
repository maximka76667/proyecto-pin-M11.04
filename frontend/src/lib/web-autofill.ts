import { Platform } from 'react-native';

import { Theme } from '@/constants/theme';

// Al elegir un email o una contraseña guardados, Chrome, Brave y Edge pintan el campo con su azul
// claro (:-webkit-autofill) y el texto en negro. Como el <input> es rectangular dentro de la
// píldora redondeada, además se ve un rectángulo que se sale de la forma. Esta hoja tapa ese color
// con el gris de la caja (Theme.surface, el fondo de los campos) y deja el texto en blanco.
// El color del navegador no se puede quitar, solo tapar: de ahí la sombra por dentro y la
// transición eterna. Los colores salen de theme.ts (RNF-02). Solo en la web; se instala una vez
let installed = false;

export function installAutofillStyle() {
  if (installed || Platform.OS !== 'web' || typeof document === 'undefined') return;
  installed = true;

  const rule = `
    -webkit-box-shadow: 0 0 0 1000px ${Theme.surface} inset !important;
    box-shadow: 0 0 0 1000px ${Theme.surface} inset !important;
    -webkit-text-fill-color: ${Theme.text} !important;
    caret-color: ${Theme.text};
    transition: background-color 600000s 0s, color 600000s 0s;
  `;
  const style = document.createElement('style');
  style.setAttribute('data-jomis', 'autofill');
  style.textContent = `
    input:-webkit-autofill,
    input:-webkit-autofill:hover,
    input:-webkit-autofill:focus,
    input:-webkit-autofill:active { ${rule} }
    input:autofill { ${rule} }
  `;
  document.head.appendChild(style);
}
