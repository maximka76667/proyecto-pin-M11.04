-- H32: cuándo se entregó cada turno, para dar la mitad de los puntos si fue después de su día
ALTER TABLE "TaskAssignment" ADD COLUMN "submitted_at" TIMESTAMP(3);

-- H47: la preferencia «Recordatorios de tareas» se guarda en el servidor (antes, en el dispositivo)
ALTER TABLE "User" ADD COLUMN "chore_reminders" BOOLEAN NOT NULL DEFAULT true;

-- M11: cuenta eliminada (anonimizada) por su dueño
ALTER TABLE "User" ADD COLUMN "deleted_at" TIMESTAMP(3);

-- M10: casa de la que le ha sacado el administrador, para avisarle al entrar
ALTER TABLE "User" ADD COLUMN "removed_from_house" TEXT;

-- M10: avisos de entrada y salida de la casa
ALTER TYPE "NotificationType" ADD VALUE 'member_joined';
ALTER TYPE "NotificationType" ADD VALUE 'member_left';
