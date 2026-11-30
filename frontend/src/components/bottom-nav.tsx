import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, usePathname, type Href } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APARTMENT_ID } from '@/constants/dev-session';
import { Palette } from '@/constants/onboarding';
import { getCurrentUser, hasAuthToken } from '@/lib/api';
import { fetchUnreadCount } from '@/lib/notifications';
import { setTabRect, useTutorial } from '@/lib/tutorial';

type Tab = {
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  href: Extract<Href, string>;
};

// Página a la que lleva cada botón: para cambiar un destino basta con cambiar su href.
// La barra solo aparece en estas páginas, así que se mueve sola con el destino.
const tabs: Tab[] = [
  { label: 'Inicio', icon: 'home-outline', href: '/' },
  { label: 'Calendario', icon: 'calendar-month-outline', href: '/availability' },
  { label: 'Dinero', icon: 'credit-card-outline', href: '/transactions' },
  { label: 'Tú', icon: 'account-outline', href: '/profile' },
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
  '/chores/verify',
  '/task-preferences',
];

export function BottomNav() {
  const pathname = usePathname();
  const onTabPage =
    tabs.some(({ href }) => href === pathname) ||
    extraPages.includes(pathname) ||
    pathname.startsWith('/chores/');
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

        // Solo en las páginas que enseñan la barra. Va aparte de la cadena de arriba: si el
        // contador falla, la barra sale igual, sin el punto
        // Mismo piso que la lista de avisos: getCurrentUser acaba de fijar APARTMENT_ID
        if (user.user_apartments.length === 0 || !onTabPage) {
          return;
        }
        void fetchUnreadCount(APARTMENT_ID)
          .then((count) => {
            if (active) setUnread(count);
          })
          .catch(() => undefined);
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
            (tab.href === '/availability' &&
              (pathname.startsWith('/chores') || pathname === '/task-preferences'));
          const color = active ? '#202020' : '#F7F7F7';
          const hasUnread = tab.href === '/profile' && unread > 0;

          return (
            <Pressable
              key={tab.label}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              onLayout={() => measureTab(index)}
              accessibilityRole="tab"
              accessibilityLabel={hasUnread ? `${tab.label}, tienes avisos sin leer` : undefined}
              aria-selected={active}
              // cambiar de pestaña no apila historial
              onPress={() => {
                if (!active) router.replace(tab.href);
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}>
              <View style={active ? styles.expenseActiveIcon : undefined}>
                <MaterialCommunityIcons name={tab.icon} size={26} color={color} />
                {hasUnread ? <View style={styles.unreadDot} /> : null}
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
    backgroundColor: '#191919',
  },
  tabs: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 220,
    alignSelf: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 30,
    backgroundColor: '#555555',
  },
  tab: { flex: 1, alignItems: 'center', gap: 0, paddingVertical: 1 },
  expenseActiveIcon: {
    width: 42,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: '#F7F7F7',
  },
  // El borde del color de la barra separa el punto del icono
  unreadDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#555555',
    backgroundColor: Palette.error,
  },
  pressed: { opacity: 0.6 },
});
