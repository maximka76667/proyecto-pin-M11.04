import { router, type Href } from 'expo-router';

import { clearCurrentSessionIds } from '@/constants/dev-session';
import { api, getAuthToken, setAuthToken } from '@/lib/api';
import { quitarPush } from '@/lib/push';
import { resetTutorial } from '@/lib/tutorial';

// Cierre de sesión (PA-1015.05 y PA-1015.06).
// 1. Este móvil deja de recibir las notificaciones push de la cuenta y, después, se avisa al
//    backend para que anule la sesión allí y el token deje de valer aunque alguien lo hubiera
//    copiado. Van en ese orden porque quitar el token push necesita la sesión viva; antes salían a
//    la vez y, si el logout llegaba primero, el DELETE daba 401 y el móvil seguía recibiendo los
//    avisos. No se espera a ninguna de las dos y se ignora cualquier error: con la sesión ya
//    caducada o sin conexión el cierre funciona igual y no muestra nada.
// 2. Borra el token del dispositivo (SecureStore en el móvil) y los ids de la sesión.
// 3. Vacía la pila de pantallas para que "atrás" no vuelva a ninguna pantalla de la sesión.
// accountDeleted: el login muestra «Tu cuenta se ha eliminado» (tras borrar la cuenta)
export function logout({ accountDeleted = false }: { accountDeleted?: boolean } = {}) {
  try {
    // Las dos peticiones salen con el token de la sesión que se cierra, aunque ya se haya borrado
    const sessionToken = getAuthToken();
    void quitarPush(sessionToken).then(() =>
      sessionToken
        ? api('POST', '/auth/logout', undefined, { token: sessionToken }).catch(() => undefined)
        : undefined,
    );
    setAuthToken(null);
    clearCurrentSessionIds();
    resetTutorial();
  } catch {
    // Nada debe impedir salir
  } finally {
    if (router.canDismiss()) router.dismissAll();
    router.replace(
      (accountDeleted ? { pathname: '/auth', params: { deleted: '1' } } : '/auth') as Href,
    );
  }
}
