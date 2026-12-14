import { NotificationType } from '@prisma/client';

// Evento que anuncia NotificationsService después de guardar avisos nuevos (patrón Observer, en
// cadena: tareas y gastos → avisos → push). El observador es PushListener, que los manda al
// móvil. NotificationsService no sabe que existe.
//
// Se emite con emit() y no con emitAsync(): la petición no espera a la API de push de Expo, y
// un envío lento o caído nunca retrasa la acción que creó el aviso.
//
// Los recordatorios de vencimiento (task_due_soon) también se anuncian: los crea cada 15 minutos
// RecordatoriosCron, 3 horas antes del turno, y así llegan al móvil (H47).
export const AVISOS_CREADOS = 'avisos.creados';

export type AvisoCreado = {
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  reference_id?: string | null;
};

export class AvisosCreados {
  constructor(readonly avisos: AvisoCreado[]) {}
}
