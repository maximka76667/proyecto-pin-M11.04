-- Idempotente (IF NOT EXISTS): no falla si la tabla ya se creó con `prisma db push`

-- Códigos de canje ya usados (POST /auth/exchange). id es el `j` que lleva cada código firmado:
-- un segundo canje del mismo código choca con la clave primaria y se rechaza
CREATE TABLE IF NOT EXISTS "AuthExchangeUse" (
    "id" UUID NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthExchangeUse_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AuthExchangeUse_expires_at_idx" ON "AuthExchangeUse"("expires_at");
