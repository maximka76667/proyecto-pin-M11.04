-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "preferred_language" TEXT NOT NULL DEFAULT 'es';
