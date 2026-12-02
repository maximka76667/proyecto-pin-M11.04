import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavigationIcon, type NavigationIconName } from '@/components/navigation-icon';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { getCurrentUser, hasAuthToken } from '@/lib/api';
import { isTabActive, NAV_TABS, showsBottomNav } from '@/lib/navigation';
import { fetchUnreadCount } from '@/lib/notifications';
import { setTabRect, useTutorial } from '@/lib/tutorial';

// Pestañas, destinos y páginas que enseñan la barra: lib/navigation.ts (UT1698)
const tabs = NAV_TABS;

type Tab = {
  label: string;
  icon: NavigationIconName;
  href: Extract<Href, string>;
};

// Página a la que lleva cada botón: para cambiar un destino basta con cambiar su href.
// La barra solo aparece en estas páginas, así que se mueve sola con el destino.
const tabs: Tab[] = [
  { label: 'Inicio', icon: 'inicio', href: '/' },
  { label: 'Calendario', icon: 'calendario', href: '/chores' },
  { label: 'Dinero', icon: 'gastos', href: '/transactions' },
  { label: 'Tú', icon: 'usuario', href: '/profile' },
];

// Páginas que no son pestaña pero también enseñan la barra. La pinta la misma instancia de
// _layout.tsx, así que no se desmonta ni se vuelve a cargar al entrar
const extraPages: string[] = [
  '/notifications',
  '/chores',
  '/chores/create',
  '/chores/edit',
  '/chores/details',
  '/chores/plan',
  '/chores/swaps',
  '/chores/swap',
  '/task-preferences',
];

export function BottomNav() {
  const pathname = usePathname();
  const onTabPage = showsBottomNav(pathname);
  const insets = useSafeAreaInsets();
  const [hasHousehold, setHasHousehold] = useState(false);
  // Avisos sin leer (tareas, UT1019, y gastos, UT1018): pintan un punto en la pestaña «Tú»,
  // desde donde se abren
  const [unread, setUnread] = useState(0);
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
          const active =
            tab.href === pathname ||
            (tab.href === '/chores' &&
              (pathname.startsWith('/chores/') || pathname === '/task-preferences'));
          const color = active ? C.onPrimary : C.text;
          const hasUnread = tab.href === '/profile' && unread > 0;

          return (
            <Pressable
              key={tab.label}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onLayout={() => measureTab(index)}
              accessibilityRole="tab"
              // Solo lleva un icono: sin etiqueta, el lector de pantalla lee el glifo (PA-1698.03)
              accessibilityLabel={hasUnread ? `${tab.label}, tienes avisos sin leer` : tab.label}
              aria-selected={active}
              // cambiar de pestaña no apila historial
              onPress={() => {
                if (!active) router.replace(tab.href);
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
              <View style={active ? styles.expenseActiveIcon : undefined}>
                <NavigationIcon name={tab.icon} color={color} />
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
  tabs: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 210,
    height: 39,
    alignSelf: 'center',
    paddingHorizontal: 2,
    paddingVertical: 2,
    gap: 2,
    borderRadius: 30,
    backgroundColor: C.navBackground,
  },
  // Zona táctil mínima de 48×48 (Material; iOS pide 44×44) (PA-1698.03)
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 0 },
  expenseActiveIcon: {
    width: 50,
    height: 35,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: C.text,
  },
  pressed: { opacity: 0.6 },
});
