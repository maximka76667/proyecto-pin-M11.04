import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { translateText, useAppLanguage } from '@/lib/i18n';

// Esqueletos de carga: mientras llegan los datos se ve la forma de lo que va a aparecer, con un
// pulso suave, en vez de un indicador girando en un hueco vacío. Los usan Inicio y Gastos

// Pulso de los esqueletos: la opacidad sube y baja sin parar mientras se ven
export function useSkeletonPulse() {
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return pulse;
}

// Lo que late: el lector de pantalla lo anuncia como «cargando» con su nombre
export function Skeleton({
  label,
  style,
  children,
}: {
  label: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const pulse = useSkeletonPulse();
  const language = useAppLanguage();
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={translateText(label, language)}
      aria-busy
      style={[style, { opacity: pulse }]}>
      {children}
    </Animated.View>
  );
}

// Una pieza gris del esqueleto: una línea de texto, un círculo, un botón…
export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.block, style]} />;
}

const styles = StyleSheet.create({
  block: { height: 9, borderRadius: 5, backgroundColor: C.segment },
});
