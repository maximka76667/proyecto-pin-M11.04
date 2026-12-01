import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { ExpensePalette as C } from '@/constants/expense-palette';

const FONT = 'Aspekta';
// Cuánto hay que arrastrar, del recorrido total, para que cuente como hecho
const CONFIRM_RATIO = 0.55;
// Al soltar pasado el umbral el botón termina el recorrido con una curva que arranca rápido y
// frena suave (no lineal)
const FINISH_MS = 280;
const FINISH_EASING = Easing.bezier(0.22, 1, 0.36, 1);
// Un toque (sin arrastrar) hace el mismo recorrido, pero rápido, antes de abrir la pantalla
const TAP_FINISH_MS = 200;
// Un toque casi sin moverse también lo activa, para quien no pueda arrastrar
const TAP_SLOP = 6;
// Aviso de que el botón se desliza: parado, cada cierto tiempo da un tirón hacia la izquierda y
// vuelve. Se detiene en cuanto se toca
const HINT_PAUSE_MS = 2600;
const HINT_DISTANCE = 18;
// Estela: degradado de más oscuro (lejos del botón) a más claro (junto al botón), siempre sólido,
// con rayas de velocidad que salen de la cola y entran en el botón
const TRAIL_NEAR = '#93A800';
const TRAIL_FAR = '#4C5700';
// Cada raya: a qué altura de la estela va, cuánto mide, a qué velocidad (píxeles por milisegundo),
// cuándo empieza (ms) y lo visible que es. Distintas entre sí para que no parezca un patrón
type Streak = { y: number; length: number; speed: number; delay: number; alpha: number };
const STREAKS: Streak[] = [
  { y: 5, length: 22, speed: 0.45, delay: 0, alpha: 0.55 },
  { y: 11, length: 14, speed: 0.62, delay: 140, alpha: 0.4 },
  { y: 17, length: 30, speed: 0.38, delay: 320, alpha: 0.6 },
  { y: 23, length: 16, speed: 0.5, delay: 60, alpha: 0.35 },
  { y: 29, length: 24, speed: 0.42, delay: 230, alpha: 0.5 },
];

type Props = {
  label: string;
  width: number;
  height: number;
  // Lo que puede recorrerse hacia la izquierda, en píxeles
  travel: number;
  // Posición del botón (0 en reposo, negativa al deslizarlo). La pone quien lo contiene, para
  // poder adaptar su forma al recorrido
  offset: Animated.Value;
  onConfirm: () => void;
};

// Una raya de la estela: sale por el borde derecho y cruza toda la estela hacia el botón, una y
// otra vez. La estela la recorta y el botón la tapa al llegar
function StreakLine({ streak, distance }: { streak: Streak; distance: number }) {
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const total = distance + streak.length;
    const run = Animated.sequence([
      Animated.delay(streak.delay),
      Animated.loop(
        Animated.timing(x, {
          toValue: -total,
          duration: total / streak.speed,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ),
    ]);
    run.start();
    return () => run.stop();
  }, [x, streak, distance]);

  return (
    <Animated.View
      style={[
        styles.streak,
        {
          top: streak.y,
          width: streak.length,
          right: -streak.length,
          opacity: streak.alpha,
          transform: [{ translateX: x }],
        },
      ]}
    />
  );
}

// Botón que se desliza hacia la izquierda: al arrastrarlo lo bastante se activa y vuelve a su
// sitio; si se suelta antes, vuelve sin activarse. Detrás va dejando una estela sólida que
// llega hasta el botón y tapa lo que haya debajo, para que el recorrido quede limpio
export const SlideButton = memo(function SlideButton({
  label,
  width,
  height,
  travel,
  offset: x,
  onConfirm,
}: Props) {
  // Quien tiene activado «reducir movimiento» no ve el aviso animado
  const [animateHint, setAnimateHint] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (active) setAnimateHint(!reduce);
    });
    return () => {
      active = false;
    };
  }, []);

  // Todo se anima desde JS: el ancho de la estela no admite el driver nativo
  const hint = useMemo(
    () =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(HINT_PAUSE_MS),
          Animated.timing(x, {
            toValue: -HINT_DISTANCE,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.spring(x, { toValue: 0, speed: 12, bounciness: 14, useNativeDriver: false }),
        ]),
      ),
    [x],
  );

  useEffect(() => {
    if (!animateHint) return;
    hint.start();
    return () => hint.stop();
  }, [animateHint, hint]);

  const run = useMemo(() => {
    // Al volver a su sitio se reanuda el aviso (si se interrumpe con otro gesto, no)
    const snapBack = () =>
      Animated.spring(x, { toValue: 0, useNativeDriver: false, speed: 10, bounciness: 10 }).start(
        ({ finished }) => {
          if (finished && animateHint) {
            hint.reset();
            hint.start();
          }
        },
      );
    // Recorre lo que falta hasta el final y, solo cuando llega, activa y vuelve a su sitio. Si
    // algo la interrumpe (otro toque), no activa nada
    const finish = (duration: number) => {
      hint.stop();
      Animated.timing(x, {
        toValue: -travel,
        duration,
        easing: FINISH_EASING,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (!finished) return;
        onConfirm();
        snapBack();
      });
    };
    return { snapBack, finish };
  }, [x, hint, animateHint, travel, onConfirm]);

  const pan = useMemo(() => {
    // Donde estaba el botón al agarrarlo (el aviso puede haberlo movido un poco)
    let origin = 0;

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // Un gesto sobre todo horizontal es de este botón, no del scroll de la pantalla
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        hint.stop();
        x.stopAnimation((value) => {
          origin = value;
        });
      },
      onPanResponderMove: (_, g) => x.setValue(Math.max(-travel, Math.min(0, origin + g.dx))),
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
          run.finish(TAP_FINISH_MS);
        } else if (-(origin + g.dx) >= travel * CONFIRM_RATIO) {
          run.finish(FINISH_MS);
        } else {
          run.snapBack();
        }
      },
      onPanResponderTerminate: run.snapBack,
    });
  }, [x, hint, travel, run]);

  // Sin recorrido no hay nada que interpolar
  const range = Math.max(travel, 1);
  // Un poco más corta que el botón en reposo, para que no asome por los bordes
  const trailWidth = x.interpolate({
    inputRange: [-range, 0],
    outputRange: [width + range - 2, width - 2],
    extrapolate: 'clamp',
  });

  // El rebote del muelle no debe sacar al botón de su muesca por la derecha
  const buttonX = x.interpolate({
    inputRange: [-range, 0],
    outputRange: [-range, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={{ width, height }}>
      {/* Estela: parte del borde derecho y llega hasta donde esté el botón */}
      <Animated.View pointerEvents="none" style={[styles.trail, { height, width: trailWidth }]}>
        {/* De tamaño fijo y pegado al borde izquierdo de la estela: la sigue sin dibujarse de nuevo
            en cada paso (la estela la recorta) */}
        <Svg style={styles.gradient} width={width + travel} height={height}>
          <Defs>
            <LinearGradient id="slideTrail" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={TRAIL_NEAR} />
              <Stop offset="1" stopColor={TRAIL_FAR} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#slideTrail)" />
        </Svg>
        {animateHint
          ? STREAKS.map((streak) => (
              <StreakLine key={streak.y} streak={streak} distance={width + travel} />
            ))
          : null}
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${label}. Desliza hacia la izquierda`}
        accessibilityActions={[{ name: 'activate', label }]}
        onAccessibilityAction={() => run.finish(TAP_FINISH_MS)}
        style={[styles.button, { width, height, transform: [{ translateX: buttonX }] }]}>
        {/* Las flechas indican hacia dónde se desliza */}
        <MaterialCommunityIcons name="chevron-double-left" size={18} color={C.onPrimary} />
        <Text style={styles.text}>{label}</Text>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  trail: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderRadius: 18,
    overflow: 'hidden',
    // Sólida (no translúcida): el texto de la tarjeta no debe verse a través de ella
    backgroundColor: TRAIL_FAR,
  },
  gradient: { position: 'absolute', left: 0, top: 0 },
  streak: { position: 'absolute', height: 2, borderRadius: 1, backgroundColor: C.accent },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 18,
    backgroundColor: C.accent,
    // En web el cursor invita a arrastrar
    ...(Platform.OS === 'web' ? ({ cursor: 'grab', userSelect: 'none' } as object) : null),
  },
  text: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.onPrimary },
});
