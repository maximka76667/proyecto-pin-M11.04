import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HoverPressable } from '@/components/hover-pressable';
import { Pressable, Text } from '@/components/localized-ui';
import { NavigationIcon } from '@/components/navigation-icon';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { APARTMENT_ID } from '@/constants/dev-session';
import { CURRENT_USER_KEY, type CurrentUser, getCurrentUser, hasAuthToken } from '@/lib/api';
import { fetchUnreadCount, onUnreadChanged } from '@/lib/notifications';
import { getCached } from '@/lib/query-cache';
import { translateText, useAppLanguage } from '@/lib/i18n';
import { isTabActive, NAV_TABS, showsBottomNav } from '@/lib/navigation';
import { setTabRect, useTutorial } from '@/lib/tutorial';

// Pestañas, destinos y páginas que enseñan la barra: lib/navigation.ts (UT1698). Una sola lista,
// la misma que prueba lib/navigation.test.ts
const tabs = NAV_TABS;

// Barra a todo el ancho, pegada abajo, como la de Instagram: opaca, con una línea fina arriba, y
// por debajo cubre también el área segura del móvil (la barra de gestos)
const BAR_HEIGHT = 56;

// La barra queda por encima del final de las pantallas, así que cada pantalla que la enseña deja
// este hueco al final de su contenido desplazable para que lo último no quede tapado (más 16 de
// aire). El área segura se suma aparte (BottomNavSpacer)
export const BOTTOM_NAV_SPACE = BAR_HEIGHT + 16;

// En el ordenador (web con la ventana ancha) la barra pasa a ser una columna a la izquierda, con
// el nombre de la app arriba e icono y nombre en cada pestaña. Las pantallas tienen como mucho
// 560 de ancho y van centradas, así que desde este ancho la columna cabe en el margen sin tapar nada
export const DESKTOP_MIN_WIDTH = 1000;
export const RAIL_WIDTH = 200;

// Hueco al final del contenido de las pantallas con barra (ver BOTTOM_NAV_SPACE). `overlap` es lo
// que la pantalla ya deja debajo de lo último (el gap de su contenedor más su paddingBottom): se
// descuenta para que siempre queden los mismos 16 de aire entre lo último y la barra
export function BottomNavSpacer({ overlap = 0 }: { overlap?: number }) {
  const insets = useSafeAreaInsets();
  return <View style={{ height: Math.max(0, BOTTOM_NAV_SPACE + insets.bottom - overlap) }} />;
}

export function BottomNav() {
  const pathname = usePathname();
  const language = useAppLanguage();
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
      // Un fallo de red o del servidor no dice nada sobre si tiene casa: la barra se queda como
      // estaba en vez de desaparecer (F4). Un 401 ya lo gestiona api(), que vuelve al login
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname, onTabPage]);

  // Avisos sin leer, sobre la pestaña Inicio (donde están los avisos): antes no se veían en
  // ninguna parte fuera de Inicio (H48). Se vuelve a pedir al cambiar de pantalla
  const [unread, setUnread] = useState(0);
  // Sube cuando hay que volver a pedir el número sin cambiar de pantalla (M1, M5)
  const [unreadTick, setUnreadTick] = useState(0);
  useEffect(() => onUnreadChanged(() => setUnreadTick((tick) => tick + 1)), []);
  useEffect(() => {
    let active = true;
    if (!hasHousehold || !onTabPage || !hasAuthToken()) return;
    void fetchUnreadCount(APARTMENT_ID)
      .then((count) => {
        if (active) setUnread(count);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname, hasHousehold, onTabPage, unreadTick]);

  // M4: en Android, «atrás» en una pestaña que no es Inicio vuelve a Inicio antes de salir de la
  // app. Cambiar de pestaña no apila historial, así que sin esto «atrás» cerraba la app desde
  // Tareas o Gastos. Solo si no hay ninguna pantalla debajo a la que volver
  useEffect(() => {
    if (Platform.OS !== 'android' || !hasHousehold || !onTabPage || pathname === '/') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false;
      router.replace('/');
      return true;
    });
    return () => subscription.remove();
  }, [pathname, hasHousehold, onTabPage]);

  const badgeFor = (href: string) => (href === '/' ? unread : 0);
  const labelFor = (tab: (typeof tabs)[number]) => {
    const count = badgeFor(tab.href);
    const label = translateText(tab.label, language);
    if (count === 0) return label;
    const unreadText = count === 1 ? '1 aviso sin leer' : `${count} avisos sin leer`;
    return `${label}, ${translateText(unreadText, language)}`;
  };

  if (!hasHousehold || !onTabPage) return null;

  if (Platform.OS === 'web' && windowWidth >= DESKTOP_MIN_WIDTH) {
    return (
      <View accessibilityRole="tablist" style={styles.rail}>
        <Text style={styles.railBrand}>JOMIS</Text>
        {tabs.map((tab, index) => {
          const active = isTabActive(tab.href, pathname);
          return (
            <HoverPressable
              key={tab.label}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onLayout={() => measureTab(index)}
              accessibilityRole="tab"
              accessibilityLabel={labelFor(tab)}
              aria-selected={active}
              onPress={() => {
                if (tab.href === pathname) return;
                router.replace(tab.href);
              }}
              style={({ pressed, hovered }) => [
                styles.railTab,
                hovered && !active && styles.railTabHovered,
                pressed && styles.pressed,
              ]}>
              {({ hovered }) => (
                <>
                  {/* Marca lima a la izquierda de la pestaña en la que estás */}
                  <View style={[styles.railMarker, active && styles.railMarkerActive]} />
                  <View
                    style={[
                      styles.railTabContent,
                      styles.tabIcon,
                      hovered && styles.railContentHovered,
                      active ? styles.expenseActiveIcon : null,
                    ]}>
                    <NavigationIcon name={tab.icon} color={C.text} size={1.1} />
                    <Text style={styles.railLabel}>{tab.label}</Text>
                  </View>
                  <UnreadBadge count={badgeFor(tab.href)} style={styles.railBadge} />
                </>
              )}
            </HoverPressable>
          );
        })}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { height: BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
      {tabs.map((tab, index) => {
        // La regla probada en lib/navigation.test.ts: las tareas iluminan Calendario
        const active = isTabActive(tab.href, pathname);
        return (
          <Pressable
            key={tab.label}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            onLayout={() => measureTab(index)}
            accessibilityRole="tab"
            // Solo lleva un icono: sin etiqueta, el lector de pantalla lee el glifo (PA-1698.03)
            accessibilityLabel={labelFor(tab)}
            aria-selected={active}
            // cambiar de pestaña no apila historial
            onPress={() => {
              if (tab.href === pathname) return;
              router.replace(tab.href);
            }}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
            {/* La pestaña en la que estás, en blanco del todo; las demás, muy apagadas, para que se
                vea de un vistazo dónde estás */}
            <View style={[styles.tabIcon, active ? styles.expenseActiveIcon : null]}>
              <NavigationIcon name={tab.icon} color={C.text} size={1.2} />
            </View>
            <UnreadBadge count={badgeFor(tab.href)} style={styles.barBadge} />
          </Pressable>
        );
      })}
    </View>
  );
}

// El número va en la etiqueta de la pestaña: la burbuja no se lee por separado
function UnreadBadge({ count, style }: { count: number; style: object }) {
  if (count <= 0) return null;
  return (
    <View
      style={[styles.badge, style]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden>
      <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.accent,
  },
  // Centrado: el texto ocupa todo el alto de la burbuja
  badgeText: {
    fontFamily: 'Aspekta',
    fontSize: 11,
    lineHeight: 18,
    fontWeight: '700',
    color: C.onPrimary,
    includeFontPadding: false,
  },
  barBadge: { position: 'absolute', top: 8, left: '50%', marginLeft: 6 },
  railBadge: { marginLeft: 'auto', marginRight: 12 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
    backgroundColor: C.background,
  },
  // Cada pestaña ocupa su parte del ancho y todo el alto de la barra (56): zona táctil de al
  // menos 48 px (Material; iOS pide 44) (PA-1698.03)
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Las pestañas que no son la actual, apagadas
  tabIcon: { opacity: 0.3 },
  // La pestaña activa, del todo visible
  expenseActiveIcon: { opacity: 1 },
  pressed: { opacity: 0.6 },
  // ─── Ordenador: columna a la izquierda ───
  rail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: RAIL_WIDTH,
    paddingTop: 32,
    paddingHorizontal: 14,
    gap: 6,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: C.border,
    backgroundColor: C.background,
  },
  railBrand: {
    marginBottom: 28,
    paddingHorizontal: 14,
    fontFamily: 'Aspekta',
    fontSize: 30,
    fontWeight: '600',
    color: C.text,
  },
  railTab: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: 14,
  },
  railTabHovered: { backgroundColor: C.surface },
  railMarker: { width: 3, height: 22, borderRadius: 2 },
  railMarkerActive: { backgroundColor: C.accent },
  railTabContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 11,
  },
  // Con el ratón encima, una pestaña apagada se aclara un poco
  railContentHovered: { opacity: 0.7 },
  railLabel: { fontFamily: 'Aspekta', fontSize: 16, color: C.text },
});
