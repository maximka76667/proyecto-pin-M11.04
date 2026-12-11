import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Image, Platform, StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Theme as Jomis } from '@/constants/theme';
import { translateText, useAppLanguage } from '@/lib/i18n';

const FONT = 'Aspekta';

// Which reader the app is waiting for. 'fallback' is shown after Gemini has failed
export type ScanStep = 'gemini' | 'fallback';

const MESSAGES: Record<ScanStep, string> = {
  gemini: 'Leyendo el ticket con Gemini…',
  fallback: 'Gemini no responde. Probando con un lector de respaldo…',
};

// After this long on the same step, tell the user it is slower than usual but still working
const SLOW_AFTER_MS = 10_000;

// Widths of the name bars, so the placeholder rows don't all look the same
const NAME_WIDTHS = ['62%', '78%', '50%', '70%', '58%'] as const;

// Placeholder product rows (same shape as the rows of the review screen) while the ticket is
// being read, with the real step on top. Use key={step} so the "slow" timer restarts per step
export function ScanProgress({ step, imageUri }: { step: ScanStep; imageUri?: string | null }) {
  const language = useAppLanguage();
  const [slow, setSlow] = useState(false);
  const opacity = usePulse();

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={translateText(MESSAGES[step], language)}
      accessibilityLiveRegion="polite"
      style={styles.container}>
      {imageUri ? (
        <View style={styles.previewFrame}>
          <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
          <View style={styles.previewScrim} />
          <View style={[styles.corner, styles.cornerTL]} />
          <View style={[styles.corner, styles.cornerTR]} />
          <View style={[styles.corner, styles.cornerBL]} />
          <View style={[styles.corner, styles.cornerBR]} />
          <Animated.View style={[styles.scanBar, { opacity }]} />
        </View>
      ) : null}

      <Text style={styles.message}>{MESSAGES[step]}</Text>
      {slow ? (
        <Text style={styles.slow}>Está tardando más de lo normal, pero sigue en marcha.</Text>
      ) : null}

      <Animated.View style={[styles.rows, { opacity }]}>
        {NAME_WIDTHS.map((width, index) => (
          <View key={index} style={styles.card}>
            <View style={[styles.block, styles.quantity]} />
            <View style={[styles.block, styles.name, { width }]} />
            <View style={[styles.block, styles.price]} />
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

// Soft fade in and out. Stays still when the system asks for reduced motion
function usePulse() {
  const opacity = useState(() => new Animated.Value(0.45))[0];

  useEffect(() => {
    let cancelled = false;
    let pulse: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (cancelled || reduceMotion) return;
      // The native driver does not exist on web
      const useNativeDriver = Platform.OS !== 'web';
      pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver }),
          Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver }),
        ]),
      );
      pulse.start();
    });
    return () => {
      cancelled = true;
      pulse?.stop();
    };
  }, [opacity]);

  return opacity;
}

const CORNER = 22;

const styles = StyleSheet.create({
  container: { gap: 14, marginTop: 8 },
  previewFrame: {
    height: 180,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: Jomis.surfaceBehind,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
  },
  previewImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  previewScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(26, 26, 26, 0.45)',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: Jomis.lime,
  },
  cornerTL: {
    top: 14,
    left: 14,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: 14,
    right: 14,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: 14,
    left: 14,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: 14,
    right: 14,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 8,
  },
  scanBar: {
    height: 2,
    marginHorizontal: 22,
    borderRadius: 2,
    backgroundColor: Jomis.lime,
  },
  message: {
    fontFamily: FONT,
    fontSize: 15,
    fontWeight: '500',
    color: C.text,
    textAlign: 'center',
  },
  slow: {
    fontFamily: FONT,
    fontSize: 12,
    color: C.secondary,
    textAlign: 'center',
  },
  rows: { gap: 10, marginTop: 2 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 24,
    backgroundColor: Jomis.surfaceBehind,
  },
  block: { backgroundColor: 'rgba(255, 255, 255, 0.12)' },
  quantity: { width: 32, height: 24, borderRadius: 12 },
  name: { height: 13, borderRadius: 6 },
  price: { width: 52, height: 13, borderRadius: 6, marginLeft: 'auto' },
});
