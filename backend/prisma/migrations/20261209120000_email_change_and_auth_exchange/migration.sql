-- Idempotente (IF NOT EXISTS): no falla si alguna columna o tabla ya se creó con `prisma db push`

-- Registro: la contraseña y el nombre de cada intento viajan en su token y solo se aplican al
-- pulsar el enlace. exchange_challenge es el sha256 del verifier que recibió la app al
-- registrarse, para canjear el enlace por una sesión (POST /auth/exchange)
ALTER TABLE "EmailVerificationToken" ADD COLUMN IF NOT EXISTS "password_hash" TEXT;
ALTER TABLE "EmailVerificationToken" ADD COLUMN IF NOT EXISTS "full_name" TEXT;
ALTER TABLE "EmailVerificationToken" ADD COLUMN IF NOT EXISTS "exchange_challenge" TEXT;

-- Cambio de correo: el enlace que se manda al correo nuevo
CREATE TABLE IF NOT EXISTS "EmailChangeToken" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "new_email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailChangeToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmailChangeToken_token_hash_key" ON "EmailChangeToken"("token_hash");
CREATE INDEX IF NOT EXISTS "EmailChangeToken_user_id_idx" ON "EmailChangeToken"("user_id");
DO $$ BEGIN
  ALTER TABLE "EmailChangeToken" ADD CONSTRAINT "EmailChangeToken_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Cambio de correo: el enlace "No he sido yo" que se manda al correo antiguo
CREATE TABLE IF NOT EXISTS "EmailRevertToken" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "old_email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailRevertToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmailRevertToken_token_hash_key" ON "EmailRevertToken"("token_hash");
CREATE INDEX IF NOT EXISTS "EmailRevertToken_user_id_idx" ON "EmailRevertToken"("user_id");
CREATE INDEX IF NOT EXISTS "EmailRevertToken_old_email_idx" ON "EmailRevertToken"("old_email");
DO $$ BEGIN
  ALTER TABLE "EmailRevertToken" ADD CONSTRAINT "EmailRevertToken_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
