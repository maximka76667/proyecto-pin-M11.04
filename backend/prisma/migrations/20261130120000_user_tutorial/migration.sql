-- UT1148: tutorial de bienvenida. Null = el usuario todavía no lo ha visto
ALTER TABLE "User" ADD COLUMN "tutorial_completed_at" TIMESTAMP(3);

-- Los usuarios que ya usaban la app antes de esta UT no tienen que verlo
UPDATE "User" SET "tutorial_completed_at" = CURRENT_TIMESTAMP;
