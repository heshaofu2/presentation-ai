CREATE TABLE IF NOT EXISTS "CopilotRun" (
  id TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL REFERENCES "BaseDocument"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "slideId" TEXT NOT NULL,
  "parentId" TEXT,
  fingerprint TEXT NOT NULL,
  "baseVersion" TIMESTAMP(3) NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  snapshot JSONB NOT NULL,
  checkpoint JSONB,
  result JSONB,
  progress JSONB,
  attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  "leaseUntil" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "appliedAt" TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS "CopilotRun_ownerId_documentId_createdAt_idx"
  ON "CopilotRun" ("ownerId", "documentId", "createdAt");
CREATE INDEX IF NOT EXISTS "CopilotRun_status_leaseUntil_createdAt_idx"
  ON "CopilotRun" (status, "leaseUntil", "createdAt");
CREATE INDEX IF NOT EXISTS "CopilotRun_expiresAt_idx" ON "CopilotRun" ("expiresAt");
