import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';

// El número de una sección («Completadas», «Solicitudes recibidas», «Asignaciones») en una
// pastilla gris al lado del título, en lugar de «Título · 3». Lo lee el lector de pantalla por la
// etiqueta de la cabecera que lo lleva (`${título}, ${número}`), así que aquí va oculto
export function CountPill({ count }: { count: number }) {
  return (
    <View style={styles.pill} aria-hidden>
      <Text style={styles.text}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.segment,
  },
  // Centrado: el texto ocupa todo el alto de la pastilla
  text: {
    fontFamily: 'Aspekta',
    fontSize: 11,
    lineHeight: 20,
    fontWeight: '500',
    color: C.text,
    includeFontPadding: false,
  },
});
