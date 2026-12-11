-- Idempotente: se puede volver a lanzar sin fallar si ya se aplicó a mano

-- Cada persona vive en una sola casa (B1). Antes de aplicarla, comprobar que nadie está en dos:
--   SELECT user_id FROM "UserApartment" GROUP BY user_id HAVING count(*) > 1;
-- Si sale alguna fila, el índice no se puede crear y la migración falla: hay que sacar antes a
-- esa persona de una de las casas
CREATE UNIQUE INDEX IF NOT EXISTS "UserApartment_user_id_key" ON "UserApartment"("user_id");

-- Borrar un turno o una tarea ya no borra los puntos que se ganaron con ella (S3): la fila del
-- ledger se queda sin turno y sigue contando en el ranking
ALTER TABLE "TaskPoints" DROP CONSTRAINT IF EXISTS "TaskPoints_assignment_id_fkey";
ALTER TABLE "TaskPoints" ALTER COLUMN "assignment_id" DROP NOT NULL;
ALTER TABLE "TaskPoints" ADD CONSTRAINT "TaskPoints_assignment_id_fkey"
  FOREIGN KEY ("assignment_id") REFERENCES "TaskAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
