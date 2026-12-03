import { useId } from 'react';
import { Animated, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { ExpensePalette as C } from '@/constants/expense-palette';
import { Glass } from '@/constants/theme';

// Círculo con efecto cristal y un símbolo dentro: la flecha de las tarjetas de Configuración de
// Tareas, y la «×» de las notificaciones y el «+» de las notas de Inicio. Como en el diseño: un disco gris liso, un borde
// biselado nítido (brillante arriba a la izquierda y abajo a la derecha, casi invisible en los
// otros dos lados) y una sombra suave por debajo

export type GlassGlyph = 'chevron' | 'back' | 'close' | 'plus';

// Los símbolos se dibujan en una caja de 26 × 26 con su centro en el del círculo: así no dependen
// de los espacios internos de una fuente de iconos, que según la plataforma la dejan descentrada
const GLYPHS: Record<GlassGlyph, string> = {
  chevron: 'M10.2 8.5 L15.8 13 L10.2 17.5',
  // La misma flecha, hacia la izquierda: el botón de volver (BackButton)
  back: 'M15.8 8.5 L10.2 13 L15.8 17.5',
  close: 'M10.3 10.3 L15.7 15.7 M15.7 10.3 L10.3 15.7',
  plus: 'M13 8.6 V17.4 M8.6 13 H17.4',
};

function Glyph({ glyph, color }: { glyph: GlassGlyph; color: string }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 26 26">
      <Path
        d={GLYPHS[glyph]}
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

// El borde biselado: un anillo con degradado en diagonal
function Rim({ size }: { size: number }) {
  // Cada círculo necesita su propio id de degradado (en la web todos comparten documento)
  const id = `glass-rim-${useId().replace(/:/g, '')}`;
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={Glass.rimColor} stopOpacity={Glass.rimBrightOpacity} />
          <Stop offset="0.3" stopColor={Glass.rimColor} stopOpacity={Glass.rimFaintOpacity} />
          <Stop offset="0.7" stopColor={Glass.rimColor} stopOpacity={Glass.rimFaintOpacity} />
          <Stop offset="1" stopColor={Glass.rimColor} stopOpacity={Glass.rimBrightOpacity} />
        </LinearGradient>
      </Defs>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={size / 2 - 0.6}
        stroke={`url(#${id})`}
        strokeWidth={1.2}
        fill="none"
      />
    </Svg>
  );
}

type Props = {
  glyph: GlassGlyph;
  size?: number;
  // De 0 a 1: con el ratón encima o pulsado, el círculo pasa a lima y el símbolo de blanco a
  // oscuro. Se funden dos símbolos, porque el color de un dibujo no se anima. Sin él, el círculo
  // se queda siempre en cristal
  active?: Animated.Value;
  // Estilo extra del círculo (p. ej. un brillo con el ratón encima, que así sigue su borde)
  style?: StyleProp<ViewStyle>;
};

export function GlassCircle({ glyph, size = 28, active, style }: Props) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  // El símbolo ocupa la caja de 26 × 26 centrada, como antes con el borde de 1 px
  const glyphBox = { position: 'absolute' as const, top: 1, left: 1, right: 1, bottom: 1 };

  if (!active) {
    return (
      <Animated.View style={[styles.circle, box, { backgroundColor: Glass.fill }, style]}>
        <Rim size={size} />
        <Animated.View style={glyphBox}>
          <Glyph glyph={glyph} color={C.text} />
        </Animated.View>
      </Animated.View>
    );
  }

  const idle = active.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  return (
    <Animated.View
      style={[
        styles.circle,
        box,
        {
          backgroundColor: active.interpolate({
            inputRange: [0, 1],
            outputRange: [Glass.fill, C.accent],
          }),
        },
        style,
      ]}>
      {/* En lima no hay bisel: el borde se apaga con el ratón encima */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: idle }]}>
        <Rim size={size} />
      </Animated.View>
      <Animated.View style={[glyphBox, { opacity: idle }]}>
        <Glyph glyph={glyph} color={C.text} />
      </Animated.View>
      <Animated.View style={[glyphBox, { opacity: active }]}>
        <Glyph glyph={glyph} color={C.onPrimary} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    // Solo la sombra de fuera: el volumen lo da el borde biselado
    boxShadow: [{ offsetX: 0, offsetY: 3, blurRadius: 8, color: Glass.shadow }],
  },
});
