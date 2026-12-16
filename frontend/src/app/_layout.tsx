import { DarkTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { type ReactNode, useEffect, useState } from 'react';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { BottomNav } from '@/components/bottom-nav';
import { TabTour } from '@/components/tab-tour';
import { ExpensePalette } from '@/constants/expense-palette';
import {
  ApiError,
  CURRENT_USER_KEY,
  type CurrentUser,
  getCurrentUser,
  hasAuthToken,
  loadAuthToken,
} from '@/lib/api';
import { demoSafeAreaTop } from '@/lib/demo-frame';
import { useAppLanguage } from '@/lib/i18n';
import { pageTitle, routeForUser, routeWithoutSession } from '@/lib/navigation';
import { escucharToques, registrarPush } from '@/lib/push';
import { onAppReturn } from '@/lib/app-return';
import { unreadChanged } from '@/lib/notifications';
import { getCached, revalidateAll } from '@/lib/query-cache';
import { isTutorialPending, shouldShowWelcome } from '@/lib/tutorial';
import { installAutofillStyle } from '@/lib/web-autofill';

SplashScreen.preventAutoHideAsync();

// Todas las pantallas son oscuras: el tema de navegación también, con el fondo de la app. Si
// siguiera al móvil (tema claro), al cambiar de página se vería un fondo blanco detrás
const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: ExpensePalette.background,
    card: ExpensePalette.background,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Aspekta: require('../../assets/fonts/AspektaVF.ttf'),
  });
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const language = useAppLanguage();

  // En la web, el título de la pestaña cambia con la pantalla (H34)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = pageTitle(pathname, language);
    }
  }, [pathname, language]);
  // Código que trae la URL al volver del enlace de verificación o de Google, o el error de Google
  // (los gestiona auth.tsx). Antes se leía `token`, que el backend ya no manda: con una sesión
  // iniciada se saltaba a Inicio y el código se perdía (F1)
  const {
    code: urlCode,
    google_error: urlGoogleError,
    inviteCode: urlInviteCode,
  } = useGlobalSearchParams<{
    code?: string;
    google_error?: string;
    inviteCode?: string;
  }>();
  const urlAuthReturn = urlCode || urlGoogleError;
  const [routeChecked, setRouteChecked] = useState(false);
  const [tokenLoaded, setTokenLoaded] = useState(false);

  // En el móvil el token se lee de SecureStore, que es asíncrono: hasta entonces no se sabe si hay sesión
  useEffect(() => {
    void loadAuthToken().then(() => setTokenLoaded(true));
  }, []);

  // En la web, que el autorrelleno del navegador no pinte los campos de azul (lib/web-autofill.ts)
  useEffect(() => {
    installAutofillStyle();
  }, []);

  useEffect(() => {
    if (!tokenLoaded) return;
    let active = true;
    // Las reglas de a dónde redirigir están en lib/navigation.ts (UT1698)

    // Llega una sesión nueva por la URL: auth.tsx canjea el código y decide a dónde ir. Si aquí se
    // comprobara la sesión que ya había en el navegador (otra cuenta), se saltaría a Inicio con
    // esa cuenta antes de canjearlo, y la nueva no vería ni su hogar ni el tutorial (UT1148)
    if (pathname === '/auth' && urlAuthReturn) {
      void Promise.resolve().then(() => {
        if (active) setRouteChecked(true);
      });
      return () => {
        active = false;
      };
    }

    if (!hasAuthToken()) {
      const target = routeWithoutSession(pathname);
      if (target && pathname === '/household' && urlInviteCode) {
        // Enlace de invitación sin sesión: el login se lleva el código para registrarse (o entrar)
        // y unirse a esa casa
        router.replace({ pathname: '/auth', params: { inviteCode: urlInviteCode } });
      } else if (target) {
        router.replace(target as Href);
      } else {
        // Diferido para no actualizar el estado dentro del propio efecto
        void Promise.resolve().then(() => {
          if (active) setRouteChecked(true);
        });
      }
      return () => {
        active = false;
      };
    }

    const decide = (user: CurrentUser, fresh: boolean) => {
      if (!active) return;
      // Las rutas de autenticación solo están disponibles sin sesión: con sesión activa se
      // vuelve a Inicio sin registrar el push, como antes
      const signedInOnAuth = pathname === '/auth' || pathname === '/forgot-password';
      // Sesión válida (al abrir la app o recién iniciada): este móvil registra su token para
      // las notificaciones push. Solo lo intenta una vez por sesión
      if (fresh && !signedInOnAuth) void registrarPush();
      const target = routeForUser(pathname, {
        hasHousehold: user.user_apartments.length > 0,
        showWelcome: shouldShowWelcome(user),
        tutorialPending: isTutorialPending(user),
      });
      if (target) {
        // Un enlace de invitación con la sesión de alguien que ya tiene casa: Inicio lo explica
        // en vez de llevarle allí sin decir nada (H37)
        if (pathname === '/household' && urlInviteCode && user.user_apartments.length > 0) {
          router.replace({ pathname: '/', params: { inviteNotice: '1' } });
          return;
        }
        router.replace(target as Href);
        return;
      }
      setRouteChecked(true);
    };

    // Al abrir la app con la sesión guardada no se espera al servidor: se decide con el último
    // usuario conocido (lib/query-cache.ts) y se vuelve a decidir cuando responde /auth/me
    const known = getCached<CurrentUser>(CURRENT_USER_KEY);
    if (known && !routeChecked) {
      void Promise.resolve().then(() => decide(known, false));
    }

    void getCurrentUser()
      .then((user) => decide(user, true))
      .catch((error: unknown) => {
        if (!active) return;
        // Un 401 ya lo gestiona api(): borra la sesión y lleva al login con el aviso de caducada.
        // Otro error (sin conexión, servidor caído) no cierra la sesión: la pantalla mostrará el suyo
        if (error instanceof ApiError && error.status === 401) return;
        setRouteChecked(true);
      });

    return () => {
      active = false;
    };
    // routeChecked solo sirve para no decidir dos veces con el usuario guardado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, tokenLoaded, urlAuthReturn, urlInviteCode]);

  // M1: al volver a la app, lo que está a la vista se vuelve a pedir, y el número de avisos
  useEffect(
    () =>
      onAppReturn(() => {
        if (!hasAuthToken()) return;
        revalidateAll();
        unreadChanged();
      }),
    [],
  );

  // Tocar una notificación push abre su pantalla. Espera a que el Stack esté montado, porque
  // antes no se puede navegar
  useEffect(() => {
    if (!routeChecked) return;
    return escucharToques();
  }, [routeChecked]);

  // routeChecked solo pasa a true una vez. Después, al navegar sin sesión a una pantalla protegida
  // (p. ej. Atrás en el navegador tras cerrar sesión), la pantalla se montaba un instante antes de
  // que el efecto de arriba redirigiera al login. Esta comprobación es síncrona y se hace en cada
  // render: con ella no se monta (auditoría del 16-12)
  const blockedWithoutSession =
    tokenLoaded &&
    !hasAuthToken() &&
    !(pathname === '/auth' && urlAuthReturn) &&
    routeWithoutSession(pathname) !== null;
  const showApp = routeChecked && Boolean(fontsLoaded || fontError) && !blockedWithoutSession;

  return (
    <PaperProvider theme={colorScheme === 'dark' ? MD3DarkTheme : MD3LightTheme}>
      <ThemeProvider value={NAV_THEME}>
        <StatusBar style="light" />
        <AnimatedSplashOverlay />
        {/* La barra va debajo del Stack y solo se pinta en las páginas a las que lleva */}
        <DemoSafeArea>
          <View style={styles.app}>
            {showApp ? (
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: ExpensePalette.background },
                }}
              />
            ) : (
              <RouteLoading />
            )}
            {showApp ? <BottomNav /> : null}
            {/* Recorrido del tutorial por la barra (UT1148), por encima de todo */}
            {showApp ? <TabTour /> : null}
          </View>
        </DemoSafeArea>
      </ThemeProvider>
    </PaperProvider>
  );
}

// Dentro de la demo de la exposición (public/demo.html) la app llega hasta arriba del móvil, detrás
// de la isla: el área segura de arriba pasa a medir lo que dice la demo, y cada pantalla deja su
// hueco sola (lib/demo-frame.ts). Fuera de la demo demoSafeAreaTop() es 0 y no cambia nada
function DemoSafeArea({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const demoTop = demoSafeAreaTop();
  if (demoTop <= insets.top) return children;
  return (
    <SafeAreaInsetsContext.Provider value={{ ...insets, top: demoTop }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
}

function RouteLoading() {
  return (
    <View style={styles.loading}>
      <LoadingIndicator size="large" color={ExpensePalette.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: ExpensePalette.background },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ExpensePalette.background,
  },
});
