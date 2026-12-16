import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Theme } from '@/constants/theme';

const FONT = 'Aspekta';

export default function WelcomeScreen() {
  const { height } = useWindowDimensions();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={[styles.screen, { paddingTop: Math.max(180, Math.min(height * 0.34, 310)) }]}>
        <View style={styles.intro}>
          <View accessible accessibilityRole="image" accessibilityLabel="Casa JOMIS">
            <Svg width={96} height={96} viewBox="0 0 96 96">
              <Path
                d="M10 43 48 10l38 33v43H10V43Z"
                fill="none"
                stroke={Theme.text}
                strokeWidth={8}
                strokeLinejoin="miter"
              />
            </Svg>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Bienvenido a JOMIS
          </Text>
          <Text style={styles.description}>
            Todo lo que tu piso compartido necesita para convivir sin líos, en una sola app.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="¡Empecemos!"
          onPress={() => router.replace('/auth' as Href)}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>¡Empecemos!</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Theme.background },
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    paddingBottom: 52,
  },
  intro: { width: '100%', maxWidth: 380, alignItems: 'center' },
  title: {
    marginTop: 84,
    fontFamily: FONT,
    fontSize: 38,
    lineHeight: 48,
    fontWeight: '500',
    color: Theme.text,
    textAlign: 'center',
  },
  description: {
    alignSelf: 'stretch',
    marginTop: 20,
    paddingHorizontal: 6,
    fontFamily: FONT,
    fontSize: 17,
    lineHeight: 22,
    color: Theme.textSecondary,
    textAlign: 'left',
  },
  button: {
    minWidth: 160,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    borderRadius: 24,
    backgroundColor: Theme.lime,
    borderWidth: 1,
    borderColor: Theme.limeBorder,
  },
  buttonPressed: { opacity: 0.78 },
  buttonText: {
    fontFamily: FONT,
    fontSize: 14,
    fontWeight: '500',
    color: Theme.onLime,
  },
});
