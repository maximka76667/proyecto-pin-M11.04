import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// Colores de una estela: degradado de más oscuro (lejos de lo que la tira) a más claro (junto a
// ello), y el de las rayas de velocidad. Siempre sólidos: lo que hay debajo no debe verse
export type TrailColors = {
  near: string;
  far: string;
  streak: string;
  // Color del texto que va encima, si no es el blanco de siempre
  label?: string;
};

// El verde del botón «Reasignar»
export const GREEN_TRAIL: TrailColors = { near: '#93A800', far: '#4C5700', streak: '#E7FE54' };

// Las estelas de las tareas deslizables: de neón, con el texto oscuro encima. Un verde menta vivo
// para confirmar o marcar como hecha (más azulado que el lima de las tareas, para que no se
// confundan) y un rojo rosado vivo para rechazar
export const CONFIRM_TRAIL: TrailColors = {
  near: '#5CFF9D',
  far: '#00E676',
  streak: '#E6FFF0',
  label: '#1A1A1A',
};
export const REJECT_TRAIL: TrailColors = {
  near: '#FF6B8B',
  far: '#FF1744',
  streak: '#FFE0E6',
  label: '#1A1A1A',
};

// Alto para el que están pensadas las alturas de las rayas
const BASE_HEIGHT = 35;

// Cada raya: a qué altura va, cuánto mide, a qué velocidad (píxeles por milisegundo), cuándo
// empieza (ms) y lo visible que es. Distintas entre sí para que no parezca un patrón
type Streak = { y: number; length: number; speed: number; delay: number; alpha: number };
const STREAKS: Streak[] = [
  { y: 5, length: 22, speed: 0.45, delay: 0, alpha: 0.55 },
  { y: 11, length: 14, speed: 0.62, delay: 140, alpha: 0.4 },
  { y: 17, length: 30, speed: 0.38, delay: 320, alpha: 0.6 },
  { y: 23, length: 16, speed: 0.5, delay: 60, alpha: 0.35 },
  { y: 29, length: 24, speed: 0.42, delay: 230, alpha: 0.5 },
];

// Una raya: sale por el borde de la estela más lejano a lo que la tira y la cruza hacia ello,
// una y otra vez. La estela la recorta y lo que la tira la tapa al llegar
function StreakLine({
  streak,
  distance,
  height,
  color,
  towards,
}: {
  streak: Streak;
  distance: number;
  height: number;
  color: string;
  towards: 'left' | 'right';
}) {
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const total = distance + streak.length;
    const run = Animated.sequence([
      Animated.delay(streak.delay),
      Animated.loop(
        Animated.timing(x, {
          toValue: towards === 'left' ? -total : total,
          duration: total / streak.speed,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ),
    ]);
    run.start();
    return () => run.stop();
  }, [x, streak, distance, towards]);

  return (
    <Animated.View
      style={[
        styles.streak,
        {
          top: streak.y * (height / BASE_HEIGHT),
          width: streak.length,
          backgroundColor: color,
          opacity: streak.alpha,
          // Anclada al borde de donde sale
          ...(towards === 'left' ? { right: -streak.length } : { left: -streak.length }),
          transform: [{ translateX: x }],
        },
      ]}
    />
  );
}

type Props = {
  colors: TrailColors;
  // Lo más larga que puede llegar a ser la estela
  length: number;
  height: number;
  // De qué lado está lo que la tira: ahí está el color claro y hacia ahí van las rayas
  towards: 'left' | 'right';
  // Con false solo se ve el degradado, sin rayas
  animate: boolean;
  // Cada degradado necesita un id propio
  id: string;
};

// Relleno de una estela: degradado y rayas de velocidad. Va dentro de un contenedor que le da el
// tamaño y la recorta (con overflow hidden); el degradado es de tamaño fijo y pegado al lado de
// lo que la tira, así que la sigue sin dibujarse de nuevo en cada paso
export function TrailFill({ colors, length, height, towards, animate, id }: Props) {
  const side = towards === 'left' ? styles.sideLeft : styles.sideRight;
  return (
    <>
      <Svg style={[styles.gradient, side]} width={length} height={height}>
        <Defs>
          <LinearGradient
            id={id}
            x1={towards === 'left' ? '0' : '1'}
            y1="0"
            x2={towards === 'left' ? '1' : '0'}
            y2="0">
            <Stop offset="0" stopColor={colors.near} />
            <Stop offset="1" stopColor={colors.far} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      {animate
        ? STREAKS.map((streak) => (
            <StreakLine
              key={streak.y}
              streak={streak}
              distance={length}
              height={height}
              color={colors.streak}
              towards={towards}
            />
          ))
        : null}
    </>
  );
}

const styles = StyleSheet.create({
  gradient: { position: 'absolute', top: 0 },
  sideLeft: { left: 0 },
  sideRight: { right: 0 },
  streak: { position: 'absolute', height: 2, borderRadius: 1 },
});
