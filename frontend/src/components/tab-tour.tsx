import { MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Pressable, Text } from '@/components/localized-ui';

import { Overlay, Theme } from '@/constants/theme';
import { finishTutorial, nextTourStep, TOUR_STEPS, useTutorial } from '@/lib/tutorial';

// Recorrido del tutorial de bienvenida por la barra inferior (UT1148). Oscurece la pantalla
// menos la pestaña del paso, la rodea con un anillo y explica para qué sirve en una tarjeta.
// No cambia de pantalla: el usuario se queda en Inicio todo el recorrido y al terminar
const DIM = Overlay.backdrop;
const HOLE_PADDING = 6;
const HOLE_RADIUS = 22;
const CARD_MAX_WIDTH = 360;
const ARROW_SIZE = 14;

export function TabTour() {
  const pathname = usePathname();
  const { tourStep, tabRects } = useTutorial();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  if (tourStep === null || pathname !== '/') return null;
  const rect = tabRects[tourStep];
  const step = TOUR_STEPS[tourStep];
  if (!rect || !step) return null;

  const isLast = tourStep === TOUR_STEPS.length - 1;

  // Hueco alrededor de la pestaña
  const hole = {
    x: Math.max(rect.x - HOLE_PADDING, 0),
    y: Math.max(rect.y - HOLE_PADDING, 0),
    width: rect.width + HOLE_PADDING * 2,
    height: rect.height + HOLE_PADDING * 2,
  };
  // Toda la pantalla menos un rectángulo redondeado: con evenodd el segundo trazo queda hueco
  const r = Math.min(HOLE_RADIUS, hole.width / 2, hole.height / 2);
  const { x, y, width: w, height: h } = hole;
  const dimPath =
    `M0 0 H${windowWidth} V${windowHeight} H0 Z ` +
    `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} ` +
    `V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} ` +
    `H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;

  // La tarjeta va encima de la barra, centrada, con la flecha apuntando a la pestaña
  const cardWidth = Math.min(windowWidth - 32, CARD_MAX_WIDTH);
  const cardLeft = (windowWidth - cardWidth) / 2;
  const arrowLeft = Math.min(
    Math.max(rect.x + rect.width / 2 - cardLeft - ARROW_SIZE / 2, 20),
    cardWidth - 20 - ARROW_SIZE,
  );
  const cardBottom = windowHeight - hole.y + ARROW_SIZE + 6;

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      {/* Pantalla oscurecida con un hueco sobre la pestaña. La vista de fuera recoge todos los
          toques, también los del hueco: durante el recorrido no se cambia de pestaña */}
      <Svg width={windowWidth} height={windowHeight} style={StyleSheet.absoluteFill}>
        <Path d={dimPath} fill={DIM} fillRule="evenodd" />
      </Svg>
      <View
        style={[styles.ring, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]}
      />

      <View
        style={[styles.card, { width: cardWidth, left: cardLeft, bottom: cardBottom }]}
        accessibilityLiveRegion="polite">
        <Text style={styles.counter}>
          {tourStep + 1} de {TOUR_STEPS.length}
        </Text>
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.text}>{step.text}</Text>

        <View style={styles.actions}>
          {isLast ? (
            <View />
          ) : (
            <Pressable
              onPress={finishTutorial}
              accessibilityRole="button"
              hitSlop={10}
              style={({ pressed }) => pressed && styles.pressed}>
              <Text style={styles.skip}>Saltar</Text>
            </Pressable>
          )}
          <Pressable
            onPress={nextTourStep}
            accessibilityRole="button"
            style={({ pressed }) => [styles.next, pressed && styles.pressed]}>
            <Text style={styles.nextText}>{isLast ? 'Terminar' : 'Siguiente'}</Text>
            <MaterialCommunityIcons
              name={isLast ? 'check' : 'arrow-right'}
              size={18}
              color={Theme.onLime}
            />
          </Pressable>
        </View>

        <View style={[styles.arrow, { left: arrowLeft }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    borderRadius: HOLE_RADIUS,
    borderWidth: 2,
    borderColor: Theme.lime,
  },
  card: {
    position: 'absolute',
    padding: 20,
    gap: 6,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Theme.border,
    backgroundColor: Theme.surface,
  },
  counter: {
    fontFamily: 'Aspekta',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: Theme.lime,
  },
  title: {
    fontFamily: 'Aspekta',
    fontSize: 22,
    fontWeight: '800',
    color: Theme.text,
  },
  text: {
    fontFamily: 'Aspekta',
    fontSize: 15,
    lineHeight: 21,
    color: Theme.textSecondary,
  },
  actions: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skip: {
    fontFamily: 'Aspekta',
    fontSize: 15,
    fontWeight: '600',
    color: Theme.textSecondary,
  },
  next: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: Theme.limeBorder,
    backgroundColor: Theme.lime,
  },
  nextText: {
    fontFamily: 'Aspekta',
    fontSize: 15,
    fontWeight: '700',
    color: Theme.onLime,
  },
  arrow: {
    position: 'absolute',
    bottom: -ARROW_SIZE / 2,
    width: ARROW_SIZE,
    height: ARROW_SIZE,
    backgroundColor: Theme.surface,
    // Pico de la tarjeta: solo los dos lados que quedan fuera llevan el borde
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: Theme.border,
    transform: [{ rotate: '45deg' }],
  },
  pressed: { opacity: 0.6 },
});
