-- The foreign keys also remove the expired presentation, favorites and revisions.
DELETE FROM "BaseDocument"
WHERE type = 'PRESENTATION' AND "trashExpiresAt" <= now();

-- Keep every snapshot from the last 24 hours, then the latest per UTC day.
WITH ranked AS (
  SELECT "documentId", "requestId", "committedAt",
    row_number() OVER (PARTITION BY "documentId", "committedAt"::date ORDER BY "committedAt" DESC) AS position
  FROM "PresentationRevision"
  WHERE "committedAt" < (now() AT TIME ZONE 'UTC') - interval '24 hours'
)
DELETE FROM "PresentationRevision" r USING ranked p
WHERE r."documentId" = p."documentId" AND r."requestId" = p."requestId"
  AND (p.position > 1 OR p."committedAt" < (now() AT TIME ZONE 'UTC') - interval '7 days');
