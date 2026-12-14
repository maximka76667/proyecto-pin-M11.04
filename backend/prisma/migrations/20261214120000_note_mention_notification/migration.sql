-- Aviso «Te han etiquetado en una nota»: alguien escribe @Nombre de un compañero en una nota
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'note_mention';
