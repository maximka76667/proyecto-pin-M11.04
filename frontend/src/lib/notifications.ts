import type { Href } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { api } from '@/lib/api';

// Notificaciones de tareas (UT1019) y de gastos (UT1018)

export type NotificationType =
  | 'task_assigned'
  | 'task_due_soon'
  | 'swap_requested'
  | 'swap_accepted'
  | 'swap_rejected'
  | 'verification_requested'
  | 'verification_approved'
  | 'verification_rejected'
  | 'expense_added'
  | 'expense_updated'
  | 'expense_deleted'
  | 'payment_marked'
  | 'payment_confirmed'
  | 'payment_rejected';

// Filtros del panel: todas, solo las de tareas o solo las de gastos
export type NotificationCategory = 'all' | 'tasks' | 'finances';

// Cada aviso de GET /notifications
export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  // Lo que se abre al tocar el aviso: la tarea, la petición de intercambio o el gasto, según
  // el tipo
  reference_id: string | null;
  is_read: boolean;
  created_at: string;
};

// A dónde lleva cada aviso al tocarlo, en el panel o en la notificación push. Los de
// intercambio abren la pantalla de intercambios, donde se acepta o se rechaza; el de rechazo
// abre la tarea que se ofrecía, porque la petición ya no existe. Los de tareas abren el detalle
// de la tarea. Los de gastos abren la lista de gastos, y los de pagos abren allí la tarjeta
// personal para pagar o confirmar pagos.
export function destination(item: Pick<AppNotification, 'type' | 'reference_id'>): Href | null {
  if (item.type === 'swap_requested' || item.type === 'swap_accepted') {
    return { pathname: '/chores/swaps', params: { swapId: item.reference_id ?? undefined } };
  }
  // Te toca verificar una tarea: abre Tareas, donde aparece en «Te toca a ti» y se confirma o se
  // rechaza deslizándola
  if (item.type === 'verification_requested') {
    return { pathname: '/chores' };
  }
  if (item.type.startsWith('expense_')) {
    return {
      pathname: '/transactions',
      params:
        item.type !== 'expense_deleted' && item.reference_id
          ? { expenseId: item.reference_id }
          : undefined,
    };
  }
  if (item.type.startsWith('payment_')) {
    return {
      pathname: '/transactions',
      params: {
        settleUp: '1',
        paymentId: item.type === 'payment_marked' ? (item.reference_id ?? undefined) : undefined,
      },
    };
  }
  if (!item.reference_id) return null;
  // Tareas abre la hoja de esa tarea
  return { pathname: '/chores', params: { taskId: item.reference_id } };
}

// Donde el perfil guarda el interruptor «Recordatorios de tareas» (UT1020)
export const CHORE_REMINDERS_KEY = 'room8_chore_reminders';

// El interruptor se guarda en el navegador (localStorage) o en el móvil (SecureStore, que es lo
// único que hay instalado y tiene lectura síncrona). Antes solo se guardaba en la web y en el
// móvil no tenía ningún efecto (H20). Sin nada guardado, encendidos
export function choreRemindersEnabled() {
  try {
    const saved =
      Platform.OS === 'web'
        ? typeof window !== 'undefined'
          ? window.localStorage.getItem(CHORE_REMINDERS_KEY)
          : null
        : SecureStore.getItem(CHORE_REMINDERS_KEY);
    if (saved !== null) return saved === 'true';
  } catch {
    // Almacenamiento bloqueado: se quedan encendidos
  }
  return true;
}

export function setChoreRemindersEnabled(enabled: boolean) {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(CHORE_REMINDERS_KEY, String(enabled));
      }
    } else {
      SecureStore.setItem(CHORE_REMINDERS_KEY, String(enabled));
    }
  } catch {
    // Almacenamiento bloqueado: el interruptor vale hasta cerrar la app
  }
}

// Con los recordatorios apagados, el backend ni crea ni devuelve los avisos de vencimiento
function query(apartmentId: string, reminders: boolean, category: NotificationCategory = 'all') {
  return (
    `apartment_id=${encodeURIComponent(apartmentId)}` +
    (reminders ? '' : '&reminders=false') +
    (category === 'all' ? '' : `&category=${category}`)
  );
}

export function fetchNotifications(
  apartmentId: string,
  {
    category = 'all',
    reminders = choreRemindersEnabled(),
  }: { category?: NotificationCategory; reminders?: boolean } = {},
) {
  return api('GET', `/notifications?${query(apartmentId, reminders, category)}`) as Promise<
    AppNotification[]
  >;
}

export async function fetchUnreadCount(apartmentId: string, reminders = choreRemindersEnabled()) {
  const { count } = (await api(
    'GET',
    `/notifications/unread-count?${query(apartmentId, reminders)}`,
  )) as { count: number };
  return count;
}

export function markNotificationRead(id: string) {
  return api('PATCH', `/notifications/${encodeURIComponent(id)}/read`) as Promise<AppNotification>;
}
