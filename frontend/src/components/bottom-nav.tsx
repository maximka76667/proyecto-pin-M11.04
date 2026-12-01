import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavigationIcon, type NavigationIconName } from '@/components/navigation-icon';
import { ExpensePalette as C } from '@/constants/expense-palette';
import { getCurrentUser, hasAuthToken } from '@/lib/api';

type Tab = {
  label: string;
  icon: NavigationIconName;
  href: Extract<Href, string>;
};

// Página a la que lleva cada botón: para cambiar un destino basta con cambiar su href.
// La barra solo aparece en estas páginas, así que se mueve sola con el destino.
const tabs: Tab[] = [
  { label: 'Inicio', icon: 'inicio', href: '/' },
  { label: 'Calendario', icon: 'calendario', href: '/availability' },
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
        {tabs.map((tab) => {
          const active =
            tab.href === pathname ||
            (tab.href === '/availability' &&
              (pathname.startsWith('/chores') || pathname === '/task-preferences'));
          const color = active ? C.onPrimary : C.text;

          return (
            <Pressable
              key={tab.label}
              accessibilityRole="tab"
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
  tab: { flex: 1, height: 35, alignItems: 'center', justifyContent: 'center' },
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
