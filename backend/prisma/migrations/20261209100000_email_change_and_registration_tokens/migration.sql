-- Keep the verification link's registration data until the owner confirms the email.
ALTER TABLE "EmailVerificationToken"
ADD COLUMN "password_hash" TEXT,
ADD COLUMN "full_name" TEXT;

CREATE TABLE "EmailChangeToken" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "new_email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailChangeToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailChangeToken_token_hash_key" ON "EmailChangeToken"("token_hash");
CREATE INDEX "EmailChangeToken_user_id_idx" ON "EmailChangeToken"("user_id");

ALTER TABLE "EmailChangeToken"
ADD CONSTRAINT "EmailChangeToken_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EmailRevertToken" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "old_email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "consumed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailRevertToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailRevertToken_token_hash_key" ON "EmailRevertToken"("token_hash");
CREATE INDEX "EmailRevertToken_user_id_idx" ON "EmailRevertToken"("user_id");
CREATE INDEX "EmailRevertToken_old_email_idx" ON "EmailRevertToken"("old_email");

ALTER TABLE "EmailRevertToken"
ADD CONSTRAINT "EmailRevertToken_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
