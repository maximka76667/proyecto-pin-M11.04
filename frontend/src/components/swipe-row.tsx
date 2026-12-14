import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, View } from 'react-native';

import { Text } from '@/components/localized-ui';

import { TrailFill, type TrailColors } from '@/components/trail-fill';
import { ExpensePalette as C } from '@/constants/expense-palette';

const FONT = 'Aspekta';
// Mismo redondeo que las tareas de la lista, para que lo que aparece detrás encaje
const RADIUS = 22;
// Cuánto hay que arrastrar (de lo que mide la fila) para que, al soltar, se active la acción
const THRESHOLD_RATIO = 0.35;
// Lo más lejos que se deja arrastrar: la tarea se encoge hasta la mitad como mucho, para que el
// título y la etiqueta sigan cabiendo
const MAX_RATIO = 0.5;
// Lo que hay que moverse antes de que cuente como arrastre, para no quitarles los toques a las
// filas ni pelearse con el scroll
const START_DISTANCE = 10;
// Lo que se enseña de lo que hay detrás en el aviso inicial
const HINT_DISTANCE = 28;
// El degradado se mete esto por debajo de la tarea, para que no se vea su extremo redondeado
const OVERLAP = RADIUS;

export type SwipeAction = {
  // Lo que pone en la estela mientras se arrastra, y lo que pone al pasar el umbral (soltar ya
  // activa). Hay que ser breve: solo caben unos 150 píxeles
  label: string;
  armedLabel: string;
  // Lo que pone mientras la acción se está haciendo (si es lenta), con la fila sujeta abierta
  busyLabel?: string;
  // Colores de la estela
  trail: TrailColors;
};

type Props = {
  children: ReactNode;
  // Deslizar a la derecha (la estela sale por la izquierda) y a la izquierda
  right?: SwipeAction;
  left?: SwipeAction;
  // Si devuelven una promesa, la fila se queda abierta, en su estado de «hecho», hasta que termina
  onRight?: () => void | Promise<void>;
  onLeft?: () => void | Promise<void>;
  disabled?: boolean;
  // Da un tirón corto al aparecer, para que se vea que se puede deslizar
  hint?: boolean;
};

// Fila que se encoge al arrastrarla hacia un lado, y en el hueco que deja se ve una estela con la
// acción (el mismo estilo que la del botón «Reasignar»). La tarea no se mueve: se queda pegada al
// lado contrario y solo se estrecha. La estela ocupa siempre todo el ancho de la fila, detrás de
// la tarea, y es la tarea la que la va destapando. Si se suelta pasado el umbral se ejecuta; si no,
// no pasa nada. Vuelve a su ancho, salvo si la acción tarda (devuelve una promesa): entonces se
// queda abierta, en su estado de «hecho», hasta que termina. Los toques siguen llegando a lo que
// haya dentro: solo se queda con los gestos claramente horizontales
export function SwipeRow({ children, right, left, onRight, onLeft, disabled, hint }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [x] = useState(() => new Animated.Value(0));
  const [armed, setArmed] = useState<'right' | 'left' | null>(null);
  // Las rayas solo se mueven mientras se arrastra
  const [moving, setMoving] = useState(false);
  // Por qué lado se está haciendo una acción lenta (la fila se queda abierta mientras tanto)
  const [holding, setHolding] = useState<'right' | 'left' | null>(null);

  const canRight = !disabled && !holding && Boolean(right && onRight);
  const canLeft = !disabled && !holding && Boolean(left && onLeft);
  const threshold = size.width * THRESHOLD_RATIO;
  const max = size.width * MAX_RATIO;

  // Avisa de cuándo ya se ha pasado el umbral (para cambiar el texto) y de cuándo hay movimiento
  useEffect(() => {
    const id = x.addListener(({ value }) => {
      setMoving(Math.abs(value) > 0.5);
      if (threshold <= 0) return;
      setArmed(value >= threshold ? 'right' : value <= -threshold ? 'left' : null);
    });
    return () => x.removeListener(id);
  }, [x, threshold]);

  const pan = useMemo(() => {
    const snapBack = () =>
      Animated.spring(x, { toValue: 0, useNativeDriver: false, speed: 14, bounciness: 6 }).start();

    // Ejecuta la acción. Si tarda, la fila se queda abierta del todo hasta que termina y entonces
    // vuelve; si no, vuelve ya
    const run = (action: (() => void | Promise<void>) | undefined, side: 'right' | 'left') => {
      const result = action?.();
      if (result && typeof (result as Promise<void>).then === 'function') {
        setHolding(side);
        Animated.spring(x, {
          toValue: side === 'right' ? max : -max,
          useNativeDriver: false,
          speed: 14,
          bounciness: 4,
        }).start();
        void (result as Promise<void>).finally(() => {
          setHolding(null);
          snapBack();
        });
      } else {
        snapBack();
      }
    };

    return PanResponder.create({
      // Los toques son de lo que hay dentro; solo se reclama el gesto al arrastrar
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > START_DISTANCE &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.5 &&
        ((g.dx > 0 && canRight) || (g.dx < 0 && canLeft)),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) =>
        x.setValue(Math.max(canLeft ? -max : 0, Math.min(canRight ? max : 0, g.dx))),
      onPanResponderRelease: (_, g) => {
        if (canRight && g.dx >= threshold) run(onRight, 'right');
        else if (canLeft && g.dx <= -threshold) run(onLeft, 'left');
        else snapBack();
      },
      onPanResponderTerminate: snapBack,
    });
  }, [x, canRight, canLeft, threshold, max, onRight, onLeft]);

  // Un tirón corto hacia cada lado en el que se puede deslizar (derecha primero), una sola vez
  useEffect(() => {
    if (!hint || (!canRight && !canLeft)) return;
    const directions = [...(canRight ? [1] : []), ...(canLeft ? [-1] : [])];
    const timer = setTimeout(() => {
      Animated.sequence(
        directions.flatMap((direction) => [
          Animated.timing(x, {
            toValue: direction * HINT_DISTANCE,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.spring(x, { toValue: 0, useNativeDriver: false, speed: 12, bounciness: 14 }),
        ]),
      ).start();
    }, 900);
    return () => clearTimeout(timer);
  }, [hint, canRight, canLeft, x]);

  // Cuánto se encoge por cada lado
  const range = Math.max(max, 1);
  const shrinkLeft = x.interpolate({
    inputRange: [0, range],
    outputRange: [0, range],
    extrapolate: 'clamp',
  });
  const shrinkRight = x.interpolate({
    inputRange: [-range, 0],
    outputRange: [range, 0],
    extrapolate: 'clamp',
  });
  // Quieta, la estela está justo debajo de la tarea: se oculta hasta que se empieza a arrastrar
  const showStart = x.interpolate({
    inputRange: [0, 24],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const showEnd = x.interpolate({
    inputRange: [-24, 0],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  return (
    <View
      onLayout={({ nativeEvent }) =>
        setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
      }>
      {right ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.trail, { opacity: showStart, backgroundColor: right.trail.far }]}>
          {/* El degradado sigue al borde de la tarea: su extremo claro queda siempre pegado a ella */}
          <Animated.View
            style={[
              styles.follower,
              { width: size.width, left: OVERLAP - size.width, transform: [{ translateX: x }] },
            ]}>
            <TrailFill
              colors={right.trail}
              length={size.width}
              height={size.height}
              towards="right"
              animate={moving}
              id="swipeTrailRight"
            />
          </Animated.View>
          <View style={[styles.labelBox, styles.labelStart]}>
            <Text
              style={[styles.label, right.trail.label ? { color: right.trail.label } : null]}
              numberOfLines={1}
              ellipsizeMode="clip">
              {holding === 'right'
                ? (right.busyLabel ?? right.armedLabel)
                : armed === 'right'
                  ? right.armedLabel
                  : right.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
      {left ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.trail, { opacity: showEnd, backgroundColor: left.trail.far }]}>
          <Animated.View
            style={[
              styles.follower,
              { width: size.width, left: size.width - OVERLAP, transform: [{ translateX: x }] },
            ]}>
            <TrailFill
              colors={left.trail}
              length={size.width}
              height={size.height}
              towards="left"
              animate={moving}
              id="swipeTrailLeft"
            />
          </Animated.View>
          <View style={[styles.labelBox, styles.labelEnd]}>
            <Text
              style={[
                styles.label,
                styles.labelRight,
                left.trail.label ? { color: left.trail.label } : null,
              ]}
              numberOfLines={1}
              ellipsizeMode="clip">
              {holding === 'left'
                ? (left.busyLabel ?? left.armedLabel)
                : armed === 'left'
                  ? left.armedLabel
                  : left.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
      {/* Al encogerse, la tarea no recoloca su texto (crecería de alto): lo de dentro mantiene el
          ancho de la fila y lo que no cabe se recorta. Solo mientras se mueve, para no cortar el
          brillo de las tareas de hoy cuando está quieta */}
      <Animated.View
        {...pan.panHandlers}
        style={[{ marginLeft: shrinkLeft, marginRight: shrinkRight }, moving && styles.clip]}>
        {/* Mientras se arrastra, y hasta que la fila vuelve a su sitio, lo de dentro no recibe toques:
            un arrastre que vuelve al punto de partida no cuenta como un clic */}
        <View
          pointerEvents={moving ? 'none' : 'auto'}
          style={moving && size.width > 0 ? { width: size.width } : null}>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Recorta lo que se sale de la tarea encogida, con su mismo redondeo
  clip: { overflow: 'hidden', borderRadius: RADIUS },
  // La estela: ocupa toda la fila, detrás de la tarea, con su mismo redondeo
  trail: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  // Lleva el degradado y las rayas, y se mueve con el borde de la tarea
  follower: { position: 'absolute', top: 0, bottom: 0 },
  // El texto, junto al borde de la fila por el que sale la estela
  labelBox: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center' },
  labelStart: { left: 20 },
  labelEnd: { right: 20 },
  label: { fontFamily: FONT, fontSize: 14, fontWeight: '500', color: C.text },
  labelRight: { textAlign: 'right' },
});
