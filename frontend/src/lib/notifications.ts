import type { Href } from 'expo-router';

import { api } from '@/lib/api';

// Notificaciones de tareas (UT1019) y de gastos (UT1018)

export type NotificationType =
  | 'task_assigned'
  | 'task_due_soon'
  // Turno sin hacer cuyo día ya pasó (H32)
  | 'task_overdue'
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
  | 'payment_rejected'
  // Miembros de la casa (M10)
  | 'member_joined'
  | 'member_left'
  // Alguien te ha etiquetado con @ en una nota
  | 'note_mention';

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
  // Te han etiquetado en una nota: Inicio, que abre esa nota si sigue ahí
  if (item.type === 'note_mention') {
    return { pathname: '/', params: item.reference_id ? { noteId: item.reference_id } : undefined };
  }
  // Alguien ha entrado o salido de la casa: la lista de miembros (M10)
  if (item.type === 'member_joined' || item.type === 'member_left') {
    return { pathname: '/members' };
  }
  // Tarea atrasada (H32): abre Tareas en el día de ese turno, donde sale en «Atrasadas»
  if (item.type === 'task_overdue') {
    return { pathname: '/chores', params: { overdueTask: item.reference_id ?? undefined } };
  }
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

// El interruptor «Recordatorios de tareas» (UT1020) se guarda en el servidor (User.chore_reminders,
// PATCH /users/me) desde H47: es el servidor quien crea los recordatorios y manda la push, así que
// tiene que saber si los quieres. Antes vivía en el dispositivo y solo filtraba la lista
function query(apartmentId: string, category: NotificationCategory = 'all') {
  return (
    `apartment_id=${encodeURIComponent(apartmentId)}` +
    (category === 'all' ? '' : `&category=${category}`)
  );
}

export function fetchNotifications(
  apartmentId: string,
  { category = 'all' }: { category?: NotificationCategory } = {},
) {
  return api('GET', `/notifications?${query(apartmentId, category)}`) as Promise<AppNotification[]>;
}

export async function fetchUnreadCount(apartmentId: string) {
  const { count } = (await api('GET', `/notifications/unread-count?${query(apartmentId)}`)) as {
    count: number;
  };
  return count;
}

// El número de avisos sin leer de la barra (H48) se vuelve a pedir al cambiar de pantalla. Esto
// lo pide también sin cambiar: al marcar todos como leídos (M5) o al volver a la app (M1)
const unreadListeners = new Set<() => void>();
export function onUnreadChanged(listener: () => void) {
  unreadListeners.add(listener);
  return () => {
    unreadListeners.delete(listener);
  };
}
export function unreadChanged() {
  unreadListeners.forEach((listener) => listener());
}

// M5: todos los avisos sin leer de la casa pasan a leídos
export function markAllNotificationsRead(apartmentId: string) {
  return api(
    'PATCH',
    `/notifications/read-all?apartment_id=${encodeURIComponent(apartmentId)}`,
  ) as Promise<{ count: number }>;
}

export function markNotificationRead(id: string) {
  return api('PATCH', `/notifications/${encodeURIComponent(id)}/read`) as Promise<AppNotification>;
}
