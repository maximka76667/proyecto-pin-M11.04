import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavigationIcon } from '@/components/navigation-icon';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { Glass } from '@/constants/theme';
import { getCurrentUser, hasAuthToken } from '@/lib/api';
import { isTabActive, NAV_TABS, showsBottomNav } from '@/lib/navigation';
import { setTabRect, useTutorial } from '@/lib/tutorial';

// Pestañas, destinos y páginas que enseñan la barra: lib/navigation.ts (UT1698). Una sola lista,
// la misma que prueba lib/navigation.test.ts
const tabs = NAV_TABS;

export function BottomNav() {
  const pathname = usePathname();
  const onTabPage = showsBottomNav(pathname);
  const insets = useSafeAreaInsets();
  const [hasHousehold, setHasHousehold] = useState(false);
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

  if (!hasHousehold || !onTabPage) return null;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.tabs}>
        {tabs.map((tab, index) => {
          // La regla probada en lib/navigation.test.ts: las tareas iluminan Calendario
          const active = isTabActive(tab.href, pathname);
          const color = active ? C.onPrimary : C.text;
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
                if (tab.href !== pathname) router.replace(tab.href);
              }}
              // 34 de alto visible + 8 arriba y abajo = 50: zona táctil mínima de 48 (PA-1698.03)
              hitSlop={{ top: 8, bottom: 8 }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
              <View style={[styles.tabInner, active ? styles.expenseActiveIcon : null]}>
                <NavigationIcon name={tab.icon} color={color} size={0.95} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingTop: 0,
    borderTopWidth: 0,
    backgroundColor: C.background,
  },
  // Píldora de cristal del diseño: gris con un brillo claro en los bordes (los mismos colores que la
  // flecha de cristal de Tareas, Glass en theme.ts)
  tabs: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 210,
    height: 42,
    alignSelf: 'center',
    padding: 3,
    gap: 2,
    borderRadius: 21,
    borderWidth: 1,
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
  },
  // Llena el alto de la píldora sin salirse (42 − 2 × 3 de padding − 2 × 1 de borde = 34). La zona
  // táctil de al menos 48 px (Material; iOS pide 44) la da el hitSlop del Pressable (PA-1698.03)
  tab: { flex: 1 },
  tabInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
  },
  // La pestaña activa: píldora blanca que ocupa todo su hueco, con el icono en negro
  expenseActiveIcon: { backgroundColor: C.text },
  pressed: { opacity: 0.6 },
});
