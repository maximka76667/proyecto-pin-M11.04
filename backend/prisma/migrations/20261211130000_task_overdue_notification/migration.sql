-- H32: aviso «Tarea atrasada» que crea el proceso programado al marcar un turno como atrasado
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'task_overdue';
