import { type ComponentRef, type ReactNode, type Ref, useEffect, useState } from 'react';
import {
  Animated,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Pressable } from '@/components/localized-ui';

// `progress` es un valor animado: 0 en reposo, 1 con el ratón encima y 2 mientras se pulsa. Va
// pasando de uno a otro con un muelle, así que sirve para animar con `interpolate` lo que se
// quiera (tamaño, colores...) sin que los cambios den saltos
export type HoverState = { pressed: boolean; hovered: boolean; progress: Animated.Value };

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle> | ((state: HoverState) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: HoverState) => ReactNode);
  // Para medir dónde está (p. ej. las pestañas de la barra, que señala el tutorial)
  ref?: Ref<ComponentRef<typeof Pressable>>;
};

// Un Pressable que, además de `pressed`, avisa de si el ratón está encima (`hovered`) y da el
// valor animado `progress`, tanto a su estilo como a lo que lleva dentro. Los tipos de React
// Native solo dan `pressed`; en el móvil, donde no hay ratón, `hovered` es siempre false y el
// valor animado solo pasa por el pulsado
export function HoverPressable({
  style,
  children,
  onHoverIn,
  onHoverOut,
  onPressIn,
  onPressOut,
  ref,
  ...rest
}: Props) {
  const [hovered, setHovered] = useState(false);
  const [held, setHeld] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.spring(progress, {
      toValue: held ? 2 : hovered ? 1 : 0,
      useNativeDriver: false,
      speed: 22,
      bounciness: 8,
    }).start();
  }, [hovered, held, progress]);

  return (
    <Pressable
      {...rest}
      ref={ref}
      onHoverIn={(event) => {
        setHovered(true);
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        setHovered(false);
        onHoverOut?.(event);
      }}
      onPressIn={(event) => {
        setHeld(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setHeld(false);
        onPressOut?.(event);
      }}
      style={({ pressed }) =>
        typeof style === 'function' ? style({ pressed, hovered, progress }) : style
      }>
      {({ pressed }) =>
        typeof children === 'function' ? children({ pressed, hovered, progress }) : children
      }
    </Pressable>
  );
}
