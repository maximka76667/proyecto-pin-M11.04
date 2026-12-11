import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import { ExpensePalette } from '@/constants/expense-palette';
import { translateText, useAppLanguage } from '@/lib/i18n';

type Props = {
  size?: 'small' | 'medium' | 'large' | number;
  color?: ColorValue;
  style?: StyleProp<ViewStyle>;
};

// small: dentro de un botón; medium: dentro de una tarjeta o un diálogo; large: lo que carga
// una pantalla entera
const dimensions = { small: 36, medium: 88, large: 140 } as const;

export function LoadingIndicator({ size = 'small', style }: Props) {
  const language = useAppLanguage();
  const dimension = typeof size === 'number' ? size : dimensions[size];

  return (
    <View
      accessibilityLabel={translateText('Cargando', language)}
      style={[
        styles.container,
        { width: dimension, height: dimension, borderRadius: dimension / 2 },
        style,
      ]}>
      <Image
        source={require('../../assets/images/loading-home.gif')}
        autoplay
        contentFit="contain"
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ExpensePalette.background,
  },
});
