import { useCallback, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { Portal, Snackbar } from 'react-native-paper';

import { BOTTOM_NAV_SPACE, DESKTOP_MIN_WIDTH } from '@/components/bottom-nav';
import { Text } from '@/components/localized-ui';
import { ExpensePalette as C, Theme, ToastColors } from '@/constants/theme';
import { showsBottomNav } from '@/lib/navigation';

const FONT = 'Aspekta';

// Qué tipo de aviso es: algo que ha salido bien, un error o una pista (lo que falta, qué hacer)
export type ToastTone = 'success' | 'error' | 'info';

const ICONS = {
  success: 'check-circle-outline',
  error: 'alert-circle-outline',
  info: 'information-outline',
} as const;

// El aviso corto de todas las pantallas («Gasto guardado», «Tarea confirmada», un error…): una
// píldora oscura centrada, siempre a la vista, con el borde y el icono del color de su tipo. Va
// por encima de la barra de abajo (que tapa el final de las pantallas). En el ordenador se centra
// en la ventana, como las pantallas: la columna del menú queda en el margen de la izquierda. Por debajo es el Snackbar de react-native-paper: se cierra solo,
// se puede descartar y el lector de pantalla lo anuncia
export function Toast({
  visible,
  onDismiss,
  tone = 'success',
  duration = 3000,
  children,
}: {
  visible: boolean;
  onDismiss: () => void;
  tone?: ToastTone;
  duration?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const withNav = showsBottomNav(pathname);
  const desktop = withNav && Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;

  // Con la barra abajo, encima de ella; sin barra, a 16 del borde. La zona segura de abajo la
  // suma el propio Snackbar
  const bottom = desktop ? 24 : withNav ? BOTTOM_NAV_SPACE : 16;
  // Los errores se quedan un poco más: hay que leerlos
  const shownFor = tone === 'error' ? Math.max(duration, 5000) : duration;

  return (
    // En un Portal: se coloca sobre la pantalla entera, no dentro de la caja de cada página
    <Portal>
      <Snackbar
        visible={visible}
        onDismiss={onDismiss}
        duration={shownFor}
        wrapperStyle={[styles.wrapper, { bottom }]}
        style={[styles.pill, { borderColor: ToastColors[tone] }]}>
        <View style={styles.row}>
          <MaterialCommunityIcons name={ICONS[tone]} size={18} color={ToastColors[tone]} />
          <Text style={styles.text}>{children}</Text>
        </View>
      </Snackbar>
    </Portal>
  );
}

// El estado de un aviso: show('Guardado'), show(errorMessage(e), 'error'), show('…', 'info').
// El texto se queda mientras el aviso se oculta, para que no se vacíe al desaparecer
export function useToast(initial?: { text: string; tone?: ToastTone }) {
  const [toast, setToast] = useState({
    text: initial?.text ?? '',
    tone: initial?.tone ?? ('success' as ToastTone),
    visible: Boolean(initial?.text),
  });
  const show = useCallback(
    (text: string, tone: ToastTone = 'success') => setToast({ text, tone, visible: true }),
    [],
  );
  const hide = useCallback(() => setToast((current) => ({ ...current, visible: false })), []);
  return { ...toast, show, hide };
}

const styles = StyleSheet.create({
  // Paper le pone width: '100%'; con left y right a 0 ocupa el ancho y la píldora va al centro
  wrapper: { width: 'auto', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 20 },
  pill: {
    alignSelf: 'center',
    width: 'auto',
    maxWidth: 460,
    margin: 0,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: Theme.surfaceBehind,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  text: { flexShrink: 1, fontFamily: FONT, fontSize: 13, lineHeight: 18, color: C.text },
});
