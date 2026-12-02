import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState, type ComponentType } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ChoresIllustration,
  ExpensesIllustration,
  HomeIllustration,
  type IllustrationProps,
} from '@/components/tutorial-illustration';
import { Jomis } from '@/constants/jomis';
import { finishTutorial, markSlidesSeen } from '@/lib/tutorial';
import { Pressable, Text } from '@/components/localized-ui';

// Pantallas de bienvenida del tutorial (UT1148). Solo salen la primera vez que entra el usuario
// (_layout.tsx e index.tsx le traen aquí). Después vienen crear o unirse al hogar, si no tiene,
// y el recorrido por la barra (TabTour)
// Cada pantalla tiene su propia ilustración, con la misma estética
const SLIDES: {
  title: string;
  subtitle: string;
  Illustration: ComponentType<IllustrationProps>;
}[] = [
  {
    title: 'Organiza tu casa.',
    subtitle: 'Lleva el control de gastos, tareas, compras y calendarios en un mismo lugar.',
    Illustration: HomeIllustration,
  },
  {
    title: 'Cuentas claras.',
    subtitle: 'Apunta cada gasto, escanea el ticket y sabe al momento quién debe a quién.',
    Illustration: ExpensesIllustration,
  },
  {
    title: 'Tareas sin discusiones.',
    subtitle: 'Reparte las tareas de casa según la disponibilidad de cada uno.',
    Illustration: ChoresIllustration,
  },
];

export default function Tutorial() {
  const [index, setIndex] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const slide = SLIDES[index];
  const isFirst = index === 0;
  const isLast = index === SLIDES.length - 1;
  const contentWidth = Math.min(windowWidth, 480) - 32;

  // «Omitir» cierra el tutorial al momento. Quien no tiene hogar acaba en /household por la
  // redirección de siempre
  const skip = () => {
    finishTutorial();
    router.replace('/' as Href);
  };

  const next = () => {
    if (!isLast) {
      setIndex(index + 1);
      return;
    }
    // Inicio decide el siguiente paso: crear o unirse al hogar, o el recorrido por la barra
    markSlidesSeen();
    router.replace('/' as Href);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (!isFirst) setIndex(index - 1);
            }}
            accessibilityRole="button"
            accessibilityLabel="Atrás"
            accessibilityState={{ disabled: isFirst }}
            hitSlop={8}
            style={({ pressed }) => [styles.back, pressed && !isFirst && styles.pressed]}>
            <MaterialCommunityIcons name="chevron-left" size={30} color={Jomis.text} />
          </Pressable>
          <Pressable
            onPress={skip}
            accessibilityRole="button"
            hitSlop={12}
            style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.skip}>Omitir</Text>
          </Pressable>
        </View>

        <View style={styles.illustration}>
          <slide.Illustration width={contentWidth} />
        </View>

        <View style={styles.texts} accessibilityLiveRegion="polite">
          <Text style={styles.title} accessibilityRole="header">
            {slide.title}
          </Text>
          <Text style={styles.subtitle}>{slide.subtitle}</Text>
        </View>

        {/* Cada punto lleva a su pantalla, hacia delante o hacia atrás */}
        <View style={styles.dots} accessibilityRole="tablist">
          {SLIDES.map((item, dot) => (
            <Pressable
              key={item.title}
              onPress={() => setIndex(dot)}
              accessibilityRole="tab"
              accessibilityLabel={`Ir al paso ${dot + 1} de ${SLIDES.length}`}
              aria-selected={dot === index}
              hitSlop={6}
              style={({ pressed }) => [styles.dotTarget, pressed && styles.pressed]}>
              <View style={[styles.dot, dot === index && styles.dotActive]} />
            </Pressable>
          ))}
        </View>

        <Pressable
          onPress={next}
          accessibilityRole="button"
          style={({ pressed }) => [styles.nextButton, pressed && styles.pressed]}>
          <Text style={styles.nextText}>{isLast ? 'Empezar' : 'Siguiente'}</Text>
          <MaterialCommunityIcons name="arrow-right" size={24} color={Jomis.onLime} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const FONT = 'Aspekta';

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Jomis.background },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Jomis.roundButton,
  },
  skip: { fontFamily: FONT, fontSize: 20, color: Jomis.textSecondary },
  illustration: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  texts: { gap: 12, paddingHorizontal: 8 },
  title: {
    fontFamily: FONT,
    fontSize: 38,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
    color: Jomis.text,
  },
  subtitle: {
    fontFamily: FONT,
    fontSize: 17,
    lineHeight: 25,
    textAlign: 'center',
    color: Jomis.textSecondary,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 2,
    marginTop: 33,
    marginBottom: 25,
  },
  // Zona que se puede pulsar alrededor de cada punto, más grande que el punto
  dotTarget: { minWidth: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Jomis.roundButton },
  // El de la pantalla actual, en lima y alargado
  dotActive: { width: 22, backgroundColor: Jomis.lime },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: Jomis.limeBorder,
    backgroundColor: Jomis.lime,
  },
  nextText: { fontFamily: FONT, fontSize: 20, fontWeight: '500', color: Jomis.onLime },
  pressed: { opacity: 0.6 },
});
