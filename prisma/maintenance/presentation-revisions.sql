BEGIN;
ALTER TABLE "BaseDocument" ADD COLUMN IF NOT EXISTS "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "BaseDocument" ADD COLUMN IF NOT EXISTS "trashExpiresAt" TIMESTAMPTZ(3);
CREATE INDEX IF NOT EXISTS "BaseDocument_trashExpiresAt_idx" ON "BaseDocument" ("trashExpiresAt");
CREATE TABLE IF NOT EXISTS "PresentationRevision" (
  "documentId" TEXT NOT NULL REFERENCES "BaseDocument"(id) ON DELETE CASCADE,
  "requestId" TEXT NOT NULL,
  "previousAt" TIMESTAMP(3) NOT NULL,
  "committedAt" TIMESTAMP(3) NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "snapshot" JSONB NOT NULL,
  PRIMARY KEY ("documentId","requestId")
);
CREATE INDEX IF NOT EXISTS "PresentationRevision_committedAt_idx" ON "PresentationRevision" ("committedAt");
COMMIT;
