import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import { ExpensePalette } from '@/constants/expense-palette';

type Props = {
  size?: 'small' | 'large' | number;
  color?: ColorValue;
  style?: StyleProp<ViewStyle>;
};

const dimensions = { small: 36, large: 64 } as const;

export function LoadingIndicator({ size = 'small', style }: Props) {
  const dimension = typeof size === 'number' ? size : dimensions[size];

  return (
    <View
      accessibilityLabel="Cargando"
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
