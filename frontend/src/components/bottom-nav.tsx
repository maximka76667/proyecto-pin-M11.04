import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavigationIcon } from '@/components/navigation-icon';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Glass } from '@/constants/theme';
import { CURRENT_USER_KEY, type CurrentUser, getCurrentUser, hasAuthToken } from '@/lib/api';
import { getCached } from '@/lib/query-cache';
import { isTabActive, NAV_TABS, showsBottomNav } from '@/lib/navigation';
import { setTabRect, useTutorial } from '@/lib/tutorial';

// Pestañas, destinos y páginas que enseñan la barra: lib/navigation.ts (UT1698). Una sola lista,
// la misma que prueba lib/navigation.test.ts
const tabs = NAV_TABS;

// Medidas de la píldora: las usa el indicador que se desliza para saber dónde va cada pestaña
const BAR_HEIGHT = 64;
const BAR_PADDING = 5;
const BAR_BORDER = 1;
const TAB_GAP = 4;
// Separación entre la barra flotante y el borde de abajo (más el área segura del móvil)
const BAR_BOTTOM_GAP = 12;
const useNativeDriver = Platform.OS !== 'web';

// La barra flota por encima de las pantallas, así que cada pantalla que la enseña deja este hueco
// al final de su contenido desplazable para que lo último no quede tapado (más 16 de aire)
export const BOTTOM_NAV_SPACE = BAR_HEIGHT + BAR_BOTTOM_GAP + 16;

// Hueco al final del contenido de las pantallas con barra (ver BOTTOM_NAV_SPACE). `overlap` es lo
// que la pantalla ya deja debajo de lo último (el gap de su contenedor más su paddingBottom): se
// descuenta para que siempre queden los mismos 16 de aire entre lo último y la barra
export function BottomNavSpacer({ overlap = 0 }: { overlap?: number }) {
  const insets = useSafeAreaInsets();
  return <View style={{ height: Math.max(0, BOTTOM_NAV_SPACE + insets.bottom - overlap) }} />;
}

export function BottomNav() {
  const pathname = usePathname();
  const onTabPage = showsBottomNav(pathname);
  const insets = useSafeAreaInsets();
  // Con el último usuario conocido (lib/query-cache.ts) la barra sale a la vez que la pantalla, sin
  // esperar a /auth/me; luego se confirma con la respuesta
  const [hasHousehold, setHasHousehold] = useState(
    () =>
      hasAuthToken() && (getCached<CurrentUser>(CURRENT_USER_KEY)?.user_apartments.length ?? 0) > 0,
  );
  // El recorrido del tutorial (UT1148) necesita saber dónde está cada pestaña para señalarla
  const tabRefs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const measureTab = (index: number) => {
    tabRefs.current[index]?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) setTabRect(index, { x, y, width, height });
    });
  };
  // onLayout no salta si la barra solo se desplaza (al girar el móvil o cambiar el tamaño de la
  // ventana), así que se vuelve a medir con cada cambio de tamaño y al empezar cada paso
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { tourStep } = useTutorial();
  useEffect(() => {
    if (tourStep === null) return;
    const frame = requestAnimationFrame(() => {
      tabRefs.current.forEach((node, index) => {
        node?.measureInWindow((x, y, width, height) => {
          if (width > 0 && height > 0) setTabRect(index, { x, y, width, height });
        });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [windowWidth, windowHeight, tourStep, hasHousehold]);

  useEffect(() => {
    let active = true;
    if (!hasAuthToken()) {
      Promise.resolve().then(() => {
        if (active) setHasHousehold(false);
      });
      return () => {
        active = false;
      };
    }
    void getCurrentUser()
      .then((user) => {
        if (!active) return;
        setHasHousehold(user.user_apartments.length > 0);
      })
      .catch(() => {
        if (active) setHasHousehold(false);
      });
    return () => {
      active = false;
    };
  }, [pathname, onTabPage]);

  // Indicador blanco que se desliza de la pestaña en la que estás a la que pulsas. `position` va en
  // unidades de pestaña (0 = Inicio, 3 = Perfil); con él también cambia el color de los iconos
  const activeIndex = tabs.findIndex((tab) => isTabActive(tab.href, pathname));
  const [position] = useState(() => new Animated.Value(Math.max(activeIndex, 0)));
  const [barWidth, setBarWidth] = useState(0);
  // Quien tiene activado «reducir movimiento» ve el cambio de golpe, sin deslizamiento (RNF-02)
  const reduceMotion = useRef(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (active) reduceMotion.current = reduce;
    });
    return () => {
      active = false;
    };
  }, []);
  const slideTo = (index: number) => {
    if (index < 0) return;
    position.stopAnimation();
    if (reduceMotion.current) {
      position.setValue(index);
      return;
    }
    Animated.spring(position, {
      toValue: index,
      speed: 16,
      bounciness: 5,
      useNativeDriver,
    }).start();
  };
  // También al cambiar de página sin tocar la barra (volver atrás, una notificación…)
  useEffect(() => {
    slideTo(activeIndex);
    // slideTo solo usa refs y el valor animado, que no cambian
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  if (!hasHousehold || !onTabPage) return null;

  // Hasta medir la barra (el primer fotograma) la pestaña activa lleva su píldora fija
  const measured = barWidth > 0;
  const inner = barWidth - 2 * (BAR_PADDING + BAR_BORDER);
  const tabWidth = (inner - TAB_GAP * (tabs.length - 1)) / tabs.length;

  return (
    <View
      accessibilityRole="tablist"
      // Flota sobre la pantalla: fuera de la píldora se ve y se toca lo de debajo
      pointerEvents="box-none"
      style={[styles.bar, { bottom: insets.bottom + BAR_BOTTOM_GAP }]}>
      <View style={styles.tabs} onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}>
        {measured ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.indicator,
              styles.expenseActiveIcon,
              {
                width: tabWidth,
                opacity: activeIndex < 0 ? 0 : 1,
                transform: [{ translateX: Animated.multiply(position, tabWidth + TAB_GAP) }],
              },
            ]}
          />
        ) : null}
        {tabs.map((tab, index) => {
          // La regla probada en lib/navigation.test.ts: las tareas iluminan Calendario
          const active = isTabActive(tab.href, pathname);
          // El icono negro aparece cuando el indicador pasa por debajo y el blanco queda tapado
          const darkOpacity = position.interpolate({
            inputRange: [index - 1, index, index + 1],
            outputRange: [0, 1, 0],
            extrapolate: 'clamp',
          });
          return (
            <Pressable
              key={tab.label}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onLayout={() => measureTab(index)}
              accessibilityRole="tab"
              // Solo lleva un icono: sin etiqueta, el lector de pantalla lee el glifo (PA-1698.03)
              accessibilityLabel={tab.label}
              aria-selected={active}
              // cambiar de pestaña no apila historial
              onPress={() => {
                if (tab.href === pathname) return;
                slideTo(index);
                router.replace(tab.href);
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
              <View
                style={[styles.tabInner, !measured && (active ? styles.expenseActiveIcon : null)]}>
                <NavigationIcon name={tab.icon} color={C.text} size={1.3} />
                <Animated.View
                  pointerEvents="none"
                  style={[styles.iconLayer, { opacity: measured ? darkOpacity : active ? 1 : 0 }]}>
                  <NavigationIcon name={tab.icon} color={C.onPrimary} size={1.3} />
                </Animated.View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Sin fondo propio: solo flota la píldora, y el contenido pasa por debajo
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  // Píldora de cristal del diseño: gris translúcido con un brillo claro en los bordes (los mismos
  // colores que la flecha de cristal de Tareas, Glass en theme.ts). En la web, además, desenfoca
  // lo que pasa por debajo; en el móvil se queda translúcida
  tabs: {
    flexDirection: 'row',
    width: '90%',
    maxWidth: 360,
    height: BAR_HEIGHT,
    padding: BAR_PADDING,
    gap: TAB_GAP,
    borderRadius: BAR_HEIGHT / 2,
    borderWidth: BAR_BORDER,
    borderColor: Glass.rim,
    backgroundColor: C.navBackground,
    boxShadow: [
      // Brillo por dentro, arriba
      { offsetX: 0, offsetY: 1, blurRadius: 2, color: Glass.highlight, inset: true },
      // Borde más oscuro por dentro, abajo, para dar volumen
      { offsetX: 0, offsetY: -1, blurRadius: 2, color: Glass.shade, inset: true },
      // Sombra suave por fuera
      { offsetX: 0, offsetY: 4, blurRadius: 12, color: Glass.shadow },
    ],
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(16px)' } as object) : null),
  },
  // Llena el alto de la píldora sin salirse (64 − 2 × 5 de padding − 2 × 1 de borde = 52): zona
  // táctil de al menos 48 px (Material; iOS pide 44) (PA-1698.03)
  tab: { flex: 1 },
  tabInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
  },
  // La pestaña activa: píldora blanca que ocupa todo su hueco, con el icono en negro
  expenseActiveIcon: { backgroundColor: C.text },
  // La misma píldora, suelta, para deslizarla por debajo de los iconos
  indicator: {
    position: 'absolute',
    top: BAR_PADDING,
    bottom: BAR_PADDING,
    left: BAR_PADDING,
    borderRadius: 26,
  },
  iconLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
