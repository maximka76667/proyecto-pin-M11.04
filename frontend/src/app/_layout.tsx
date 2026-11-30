import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { LoadingIndicator } from '@/components/loading-indicator';
import { useEffect, useState } from 'react';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { MD3DarkTheme, MD3LightTheme, PaperProvider } from 'react-native-paper';
import { useFonts } from 'expo-font';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { BottomNav } from '@/components/bottom-nav';
import { TabTour } from '@/components/tab-tour';
import { ApiError, getCurrentUser, hasAuthToken, loadAuthToken } from '@/lib/api';
import { escucharToques, registrarPush } from '@/lib/push';
import { isTutorialPending, shouldShowWelcome } from '@/lib/tutorial';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Aspekta: require('../../assets/fonts/AspektaVF.ttf'),
  });
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  // Token que trae la URL al volver del enlace de verificación o de Google (lo guarda auth.tsx)
  const { token: urlToken } = useGlobalSearchParams<{ token?: string }>();
  const [routeChecked, setRouteChecked] = useState(false);
  const [tokenLoaded, setTokenLoaded] = useState(false);

  // En el móvil el token se lee de SecureStore, que es asíncrono: hasta entonces no se sabe si hay sesión
  useEffect(() => {
    void loadAuthToken().then(() => setTokenLoaded(true));
  }, []);

  useEffect(() => {
    if (!tokenLoaded) return;
    let active = true;
    // Sin sesión solo se puede estar en el login o recuperando la contraseña
    const signedOutPaths = ['/auth', '/forgot-password'];
    // Con sesión pero sin hogar. Mi cuenta y cambiar la contraseña también, para poder cerrar sesión
    const publicPaths = [
      '/auth',
      '/',
      '/household',
      '/household-created',
      '/profile',
      '/change-password',
      '/tutorial',
    ];
    // Pantallas del tutorial de bienvenida (UT1148): crear o unirse al hogar forma parte de él, y
    // quien creó la casa al registrarse ve antes su código de invitación
    const tutorialPaths = ['/tutorial', '/household', '/household-created'];

    // Llega una sesión nueva por la URL: auth.tsx la guarda y decide a dónde ir. Si aquí se
    // comprobara la sesión que ya había en el navegador (otra cuenta), se saltaría a Inicio con
    // esa cuenta antes de leer el token, y la nueva no vería ni su hogar ni el tutorial (UT1148)
    if (pathname === '/auth' && urlToken) {
      void Promise.resolve().then(() => {
        if (active) setRouteChecked(true);
      });
      return () => {
        active = false;
      };
    }

    if (!hasAuthToken()) {
      if (!signedOutPaths.includes(pathname)) {
        router.replace('/auth' as Href);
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

    void getCurrentUser()
      .then((user) => {
        if (!active) return;
        // Las rutas de autenticación solo están disponibles sin sesión. Si se abren
        // mediante un enlace o navegación directa con sesión activa, volver a Inicio.
        if (pathname === '/auth' || pathname === '/forgot-password') {
          router.replace('/' as Href);
          return;
        }
        // Sesión válida (al abrir la app o recién iniciada): este móvil registra su token para
        // las notificaciones push. Solo lo intenta una vez por sesión
        void registrarPush();
        // Primera vez que entra (UT1148): antes de nada, las pantallas de bienvenida
        if (shouldShowWelcome(user) && !tutorialPaths.includes(pathname)) {
          router.replace('/tutorial' as Href);
          return;
        }
        // Ya lo ha terminado u omitido: no se puede volver a él
        if (pathname === '/tutorial' && !isTutorialPending(user)) {
          router.replace('/' as Href);
          return;
        }
        const hasHousehold = user.user_apartments.length > 0;
        if (hasHousehold && (pathname === '/household' || pathname === '/household-created')) {
          router.replace('/' as Href);
          return;
        }
        if (!hasHousehold && !publicPaths.includes(pathname)) {
          router.replace('/' as Href);
          return;
        }
        setRouteChecked(true);
      })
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
  }, [pathname, tokenLoaded, urlToken]);

  // Tocar una notificación push abre su pantalla. Espera a que el Stack esté montado, porque
  // antes no se puede navegar
  useEffect(() => {
    if (!routeChecked) return;
    return escucharToques();
  }, [routeChecked]);

  return (
    <PaperProvider theme={colorScheme === 'dark' ? MD3DarkTheme : MD3LightTheme}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AnimatedSplashOverlay />
        {/* La barra va debajo del Stack y solo se pinta en las páginas a las que lleva */}
        <View style={styles.app}>
          {routeChecked && (fontsLoaded || fontError) ? (
            <Stack screenOptions={{ headerShown: false }} />
          ) : (
            <RouteLoading />
          )}
          {routeChecked && (fontsLoaded || fontError) ? <BottomNav /> : null}
          {/* Recorrido del tutorial por la barra (UT1148), por encima de todo */}
          {routeChecked && (fontsLoaded || fontError) ? <TabTour /> : null}
        </View>
      </ThemeProvider>
    </PaperProvider>
  );
}

function RouteLoading() {
  return (
    <View style={styles.loading}>
      <LoadingIndicator size="large" color="#E5FF3B" />
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#191919',
  },
});
