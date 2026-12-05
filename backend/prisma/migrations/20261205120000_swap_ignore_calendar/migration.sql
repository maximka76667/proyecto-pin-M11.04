-- Intercambio pedido con «Ignorar el calendario»: al aceptarlo tampoco se mira el calendario
ALTER TABLE "TaskSwapRequest" ADD COLUMN "ignore_calendar" BOOLEAN NOT NULL DEFAULT false;
