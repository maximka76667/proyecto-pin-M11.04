import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { api, getAuthToken, onSessionExpired } from '@/lib/api';
import { destination, type NotificationType } from '@/lib/notifications';

// Notificaciones push: los mismos avisos del panel (UT1018 y UT1019) llegan al móvil aunque la
// app esté cerrada. El backend las envía por la API de push de Expo al token que registra aquí.
//
// Dónde funcionan:
//   - Expo Go en iPhone y una app instalada (build de EAS) en Android o iPhone: sí.
//   - Expo Go en Android: no (Expo lo quitó en el SDK 53); hace falta un build de desarrollo.
//   - Web: no; Metro usa push.web.ts, que no hace nada, y los avisos se quedan en el panel.
const EXPO_GO_ANDROID =
  Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Con la app abierta, la notificación también se enseña arriba, como con la app cerrada
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// El token que se ha registrado en esta sesión, para quitarlo al cerrarla
let tokenRegistrado: string | null = null;
// Se intenta una vez por sesión: si el usuario no da permiso, no se le vuelve a pedir en cada
// pantalla. Un fallo de red sí lo vuelve a dejar a false, para reintentarlo en el siguiente
// /auth/me (el layout llama a registrarPush cada vez que lo recibe)
let intentado = false;
// Cambia al cerrar o caducar la sesión. Un registro que empezó en una sesión anterior no se
// apunta como de la sesión nueva
let sesion = 0;
// El registro en marcha (pidiendo permiso, el token a Expo o en el POST): al cerrar sesión se
// espera a que acabe, para quitar el token si llegó a registrarse a nombre de la cuenta que sale
let registroEnCurso: Promise<string | null> | null = null;

// Pide permiso y el token a Expo y lo manda al backend con el token de la sesión en la que
// empezó. Devuelve el token push registrado, o null si no se ha registrado
async function registrar(miSesion: number, sessionToken: string | null): Promise<string | null> {
  // En Android 13 o superior no sale la petición de permiso hasta que existe un canal
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Avisos',
      importance: AndroidImportance.HIGH,
    });
  }

  let { granted } = await Notifications.getPermissionsAsync();
  if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) {
    console.warn('Notificaciones push desactivadas: el usuario no ha dado permiso');
    return null;
  }

  // Lo escribe `eas init` en app.json (extra.eas.projectId)
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('Notificaciones push desactivadas: falta el projectId de EAS en app.json');
    return null;
  }

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  // La sesión se ha cerrado mientras se pedía el permiso o el token: no se registra nada
  if (sesion !== miSesion || !sessionToken) return null;
  await api('POST', '/push/tokens', { token }, { token: sessionToken });
  return token;
}

// Se llama con la sesión ya comprobada, al abrir la app o justo después de iniciar sesión.
// Nunca falla: sin permiso, sin conexión o en un simulador, la app sigue igual con los avisos
// dentro de ella
export function registrarPush(): Promise<void> {
  if (EXPO_GO_ANDROID || !Device.isDevice || intentado) return Promise.resolve();
  intentado = true;
  const miSesion = sesion;
  const registro = registrar(miSesion, getAuthToken()).then(
    (token) => {
      if (sesion === miSesion) tokenRegistrado = token;
      return token;
    },
    (error: unknown) => {
      // Sin push por ahora: los avisos siguen llegando al panel de la app. Sin conexión al abrir
      // la app, el siguiente /auth/me lo vuelve a intentar
      if (sesion === miSesion) intentado = false;
      const motivo = error instanceof Error ? error.message : String(error);
      console.warn(`No se han podido activar las notificaciones push: ${motivo}`);
      return null;
    },
  );
  registroEnCurso = registro;
  void registro.then(() => {
    if (registroEnCurso === registro) registroEnCurso = null;
  });
  return registro.then(() => undefined);
}

// Olvida el registro de esta sesión sin llamar al backend. Devuelve el registro que estaba en
// marcha, si había uno
function olvidarSesion() {
  const pendiente = registroEnCurso;
  tokenRegistrado = null;
  intentado = false;
  registroEnCurso = null;
  sesion += 1;
  return pendiente;
}

// Al cerrar sesión: este móvil deja de recibir las notificaciones de la cuenta. sessionToken es el
// de la sesión que se cierra (lib/session.ts lo lee antes de borrarlo). La promesa acaba cuando
// el backend ha quitado el token, o ha fallado (nunca rechaza): POST /auth/logout se manda
// después, porque DELETE /push/tokens necesita la sesión viva
export async function quitarPush(sessionToken: string | null) {
  let token = tokenRegistrado;
  const pendiente = olvidarSesion();
  // Si el POST de registro estaba en vuelo, el token puede quedar a nombre de esta cuenta
  if (!token && pendiente) token = await pendiente;
  if (!token || !sessionToken) return;
  await api('DELETE', '/push/tokens', { token }, { token: sessionToken }).catch(() => undefined);
}

// Olvida el registro de esta sesión sin llamar al backend, para que el siguiente inicio de sesión
// vuelva a registrar el token. Sin esto, tras caducar la sesión (por ejemplo, porque se cambió la
// contraseña en otro dispositivo y el backend borró los tokens push), `intentado` seguiría a true
// y este móvil no recibiría avisos hasta cerrar la app del todo. Con la sesión ya muerta no se
// puede mandar el DELETE: si entra otra cuenta, el registro le pasa el token a ella
export function reiniciarPush() {
  olvidarSesion();
}
onSessionExpired(reiniciarPush);

// Tras cambiar la contraseña, el backend borra los tokens push de la cuenta (también el de este
// móvil, que sigue con la sesión nueva): se vuelve a registrar. El permiso ya estaba dado, así que
// no sale ninguna pregunta
export function volverARegistrarPush() {
  reiniciarPush();
  void registrarPush();
}

// Al tocar una notificación se abre la misma pantalla que al tocar el aviso en el panel. Cubre
// la app abierta o en segundo plano (listener) y la app cerrada, que arranca por el toque
// (última respuesta). Devuelve la función que deja de escuchar
export function escucharToques() {
  const abrir = (respuesta: Notifications.NotificationResponse) => {
    const data = respuesta.notification.request.content.data as
      { type?: unknown; reference_id?: unknown } | undefined;
    if (typeof data?.type !== 'string') return;
    const destino = destination({
      type: data.type as NotificationType,
      reference_id: typeof data.reference_id === 'string' ? data.reference_id : null,
    });
    if (destino) router.push(destino);
  };

  void Notifications.getLastNotificationResponseAsync()
    .then((respuesta) => {
      if (!respuesta) return;
      abrir(respuesta);
      // Para no volver a abrirla la próxima vez que se monte la app
      return Notifications.clearLastNotificationResponseAsync();
    })
    .catch(() => undefined);

  const suscripcion = Notifications.addNotificationResponseReceivedListener(abrir);
  return () => suscripcion.remove();
}
