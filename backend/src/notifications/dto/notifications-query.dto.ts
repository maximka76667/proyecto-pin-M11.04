import { IsIn, IsOptional, Matches } from 'class-validator';
import type { NotificationCategory } from '../notifications.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /notifications y GET /notifications/unread-count
export class NotificationsQueryDto {
  // Piso activo: los avisos son siempre de un usuario dentro de un piso
  @Matches(UUID_REGEX, { message: 'apartment_id must be a UUID' })
  apartment_id: string;

  // "false" para no devolver los recordatorios de vencimiento. Desde H47 la app ya no lo manda:
  // con «Recordatorios de tareas» apagado (User.chore_reminders) el proceso no los crea
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'reminders must be true or false' })
  reminders?: string;

  // Filtro del panel (UT1018): solo los avisos de tareas o solo los de gastos. Sin él, todos
  @IsOptional()
  @IsIn(['tasks', 'finances'], { message: 'category must be tasks or finances' })
  category?: NotificationCategory;
}
