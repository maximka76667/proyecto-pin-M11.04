import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';

// Lo que hay que arrastrar hacia abajo para cerrar la hoja, o lo rápido que hay que soltarla
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.8;
// Hasta dónde baja la hoja al cerrarse arrastrando (lo justo para salir de la pantalla)
const OFF_SCREEN = 900;

// Cerrar una hoja inferior arrastrándola hacia abajo desde el asa (y la cabecera), como en las
// hojas del sistema. `panHandlers` va en la zona que se arrastra y `translateY` en la hoja.
// Siempre hay otra forma de cerrarla sin el gesto (el botón «Cerrar» y tocar fuera), así que
// el gesto no es la única manera (RNF-02, WCAG 2.5.1)
export function useSheetDrag(visible: boolean, onClose: () => void) {
  const [translateY] = useState(() => new Animated.Value(0));
  // El gesto se crea una sola vez: si se rehiciera al volver a pintarse el padre (que pasa un
  // onClose nuevo cada vez), en el móvil se perdería a mitad de arrastre. onClose va en una ref
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Cada vez que se abre, empieza en su sitio (se pudo cerrar arrastrándola fuera)
  useEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const panHandlers = useMemo(() => {
    const snapBack = () =>
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: false,
        speed: 18,
        bounciness: 4,
      }).start();
    // La ref solo se lee dentro de los callbacks del gesto (al soltar), nunca al pintar
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      // La zona se queda el toque desde el principio (en el móvil, si se espera a que el dedo se
      // mueva, otro puede quedárselo antes). Los botones de dentro (la X) siguen recibiendo sus
      // toques: el pulsable más profundo tiene preferencia
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > CLOSE_DISTANCE || g.vy > CLOSE_VELOCITY) {
          Animated.timing(translateY, {
            toValue: OFF_SCREEN,
            duration: 180,
            useNativeDriver: false,
          }).start(() => onCloseRef.current());
        } else {
          snapBack();
        }
      },
      onPanResponderTerminate: snapBack,
    }).panHandlers;
  }, [translateY]);

  return { panHandlers, translateY };
}
