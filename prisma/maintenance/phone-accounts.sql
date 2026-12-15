BEGIN;
-- Adding the column with TRUE preserves legacy access exactly once. A repeat
-- deployment never grants AI access to users provisioned after the migration.
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'zh-CN',
  ADD COLUMN IF NOT EXISTS "dataRegion" TEXT NOT NULL DEFAULT 'CN',
  ADD COLUMN IF NOT EXISTS "aiEnabled" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "consentVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "consentAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closureRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
ALTER TABLE "User" ALTER COLUMN "aiEnabled" SET DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS "User_phone_key" ON "User"(phone);
CREATE TABLE IF NOT EXISTS "SmsChallenge" (
  id TEXT PRIMARY KEY,
  "phoneKey" TEXT NOT NULL,
  "ipKey" TEXT NOT NULL,
  scope TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS "SmsChallenge_createdAt_idx" ON "SmsChallenge"("createdAt");
CREATE TABLE IF NOT EXISTS "SmsCaptcha" (
  key TEXT PRIMARY KEY,
  "answerHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
COMMIT;
