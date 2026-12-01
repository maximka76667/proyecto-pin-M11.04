import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { CARD_RADIUS, NOTCH_GAP, STROKE, lowerWidthAt, notchedPath } from '@/lib/notched-path';

// Gelatina: la forma persigue al botón con un muelle poco amortiguado, así que se queda un poco
// atrás al arrastrar y rebota al soltar. Más rigidez = más rápida; más amortiguación = menos rebote
const JELLY_STIFFNESS = 600;
const JELLY_DAMPING = 21;
// Hasta dónde puede pasarse la forma por el lado contrario al recorrer el rebote
const JELLY_MIN = -3;

// Valor que persigue a un objetivo como un muelle, con rebote. Cambiar el objetivo no vuelve a
// pintar nada por sí solo: solo se pinta una vez por fotograma, con la posición del muelle
function useSpring(initial: number) {
  const [value, setValue] = useState(initial);
  const sim = useRef({ pos: initial, vel: 0, target: initial, frame: 0, last: 0 });

  const setTarget = useCallback((target: number) => {
    const s = sim.current;
    s.target = target;
    if (s.frame) return;
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - (s.last || now)) / 1000) || 0.016;
      s.last = now;
      s.vel += (-JELLY_STIFFNESS * (s.pos - s.target) - JELLY_DAMPING * s.vel) * dt;
      s.pos += s.vel * dt;
      if (Math.abs(s.pos - s.target) < 0.05 && Math.abs(s.vel) < 0.5) {
        s.pos = s.target;
        s.vel = 0;
        s.frame = 0;
        s.last = 0;
      } else {
        s.frame = requestAnimationFrame(step);
      }
      setValue(s.pos);
    };
    s.frame = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    const s = sim.current;
    return () => cancelAnimationFrame(s.frame);
  }, []);

  return [value, setTarget] as const;
}

export type NotchedCardInfo = {
  // Ancho de la tarjeta
  width: number;
  // Ancho que le queda a la parte de abajo, a la izquierda de la muesca
  lowerWidth: number;
};

type Props = {
  // Si es una función recibe las medidas de la tarjeta, por si algo debe adaptarse a su forma
  children: ReactNode | ((info: NotchedCardInfo) => ReactNode);
  // Lo que se pinta en la muesca, del tamaño indicado. Recibe el ancho de la tarjeta y un valor
  // animado con lo que se ha desplazado el botón hacia la izquierda (negativo). La tarjeta
  // cambia de forma con él
  button: ReactNode | ((cardWidth: number, offset: Animated.Value) => ReactNode);
  height?: number;
  buttonWidth?: number;
  buttonHeight?: number;
  // Redondeo de las esquinas de fuera de la tarjeta
  cornerRadius?: number;
  style?: StyleProp<ViewStyle>;
};

export function NotchedCard({
  children,
  button,
  height = 138,
  buttonWidth = 145,
  buttonHeight = 35,
  cornerRadius = CARD_RADIUS,
  style,
}: Props) {
  const [width, setWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const [springSlide, setSlideTarget] = useSpring(0);

  // El botón avisa de cuánto se ha movido; la forma lo sigue con el muelle
  useEffect(() => {
    const id = offset.addListener(({ value }) => setSlideTarget(Math.max(0, -value)));
    return () => offset.removeListener(id);
  }, [offset, setSlideTarget]);
  const shapeSlide = Math.max(JELLY_MIN, springSlide);

  const path = notchedPath(width, height, buttonWidth, buttonHeight, shapeSlide, cornerRadius);

  const info = {
    width,
    lowerWidth: Math.max(0, lowerWidthAt(width, buttonWidth, shapeSlide)),
  };

  return (
    <View
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={[{ height }, style]}>
      {width > 0 ? (
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none">
          <Path
            d={path}
            fill={C.surface}
            stroke={C.border}
            strokeWidth={STROKE}
            strokeLinejoin="round"
          />
        </Svg>
      ) : null}
      <View style={styles.content}>
        {typeof children === 'function' ? children(info) : children}
      </View>
      {/* Capa del botón: por encima del contenido y sin recortar, para que el botón se vea
          entero aunque se deslice hasta el borde izquierdo */}
      <View pointerEvents="box-none" style={styles.buttonLayer}>
        <View style={[styles.button, { width: buttonWidth, height: buttonHeight }]}>
          {typeof button === 'function' ? button(width, offset) : button}
        </View>
      </View>
    </View>
  );
}

export { NOTCH_GAP };

const styles = StyleSheet.create({
  // Sin relleno: cada texto se coloca él mismo, para que la tarjeta pueda ir de borde a borde
  content: { flex: 1 },
  buttonLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2 },
  // Al ras de la esquina de abajo a la derecha
  button: { position: 'absolute', right: 0, bottom: 0 },
});
