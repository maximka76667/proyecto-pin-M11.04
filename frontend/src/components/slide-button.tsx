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

import { GREEN_TRAIL, TrailFill } from '@/components/trail-fill';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { LIME_GLOW } from '@/constants/glow';
import { Glow } from '@/constants/theme';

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
// Con el ratón encima: cuánto crece el botón y lo que tarda
const HOVER_SCALE = 1.02;
const HOVER_MS = 140;
const HINT_DISTANCE = 18;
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
  // Con el ratón encima, el botón crece un poco y brilla más
  const [hover] = useState(() => new Animated.Value(0));
  const [hovered, setHovered] = useState(false);
  const setHover = (on: boolean) => {
    setHovered(on);
    Animated.timing(hover, {
      toValue: on ? 1 : 0,
      duration: HOVER_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };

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
        {/* El mismo relleno que la estela de las tareas deslizables */}
        <TrailFill
          colors={GREEN_TRAIL}
          length={width + travel}
          height={height}
          towards="left"
          animate={animateHint}
          id="slideTrail"
        />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${label}. Desliza hacia la izquierda`}
        accessibilityActions={[{ name: 'activate', label }]}
        onAccessibilityAction={() => run.finish(TAP_FINISH_MS)}
        // Activarlo sin arrastrar (RNF-02, hallazgo 16; WCAG 2.5.1 y 2.1.1): Intro o Espacio sobre
        // el botón, y las ayudas técnicas, mandan un `click` que no pasa por el gesto. Hace lo mismo
        // que un toque. Con el ratón llegan los dos (el toque y el click): el segundo recorrido
        // sustituye al primero y solo el que termina confirma, así que se activa una sola vez
        onClick={() => run.finish(TAP_FINISH_MS)}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        style={[
          styles.button,
          hovered && styles.buttonHover,
          {
            width,
            height,
            transform: [
              { translateX: buttonX },
              { scale: hover.interpolate({ inputRange: [0, 1], outputRange: [1, HOVER_SCALE] }) },
            ],
          },
        ]}>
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
    backgroundColor: GREEN_TRAIL.far,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 18,
    backgroundColor: C.accent,
    ...LIME_GLOW,
    // En web el cursor invita a arrastrar
    ...(Platform.OS === 'web' ? ({ cursor: 'grab', userSelect: 'none' } as object) : null),
  },
  // Con el ratón encima, un brillo más fuerte
  buttonHover: {
    boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 30, color: Glow.limeStrong }],
  },
  text: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.onPrimary },
});
