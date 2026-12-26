BEGIN;
ALTER TABLE "BaseDocument" ADD COLUMN IF NOT EXISTS "presentationShareId" TEXT;
ALTER TABLE "BaseDocument" ADD COLUMN IF NOT EXISTS "presentationShareEnabled" BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS "BaseDocument_presentationShareId_key" ON "BaseDocument" ("presentationShareId");
COMMIT;
