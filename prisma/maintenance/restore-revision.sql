-- psql -v document_id=... -v request_id=... -f restore-revision.sql
\set ON_ERROR_STOP on
BEGIN;
SELECT gen_random_uuid()::text AS copy_id \gset
SELECT r.snapshot::text AS snapshot, d."userId" AS owner, d.type AS kind,
       d."documentType" AS document_type
FROM "PresentationRevision" r JOIN "BaseDocument" d ON d.id = r."documentId"
WHERE d."trashExpiresAt" IS NULL AND r."documentId" = :'document_id' AND r."requestId" = :'request_id' \gset
INSERT INTO "BaseDocument" (id, title, type, "userId", "thumbnailUrl", "updatedAt", "documentType", "isPublic")
VALUES (:'copy_id', (:'snapshot'::jsonb->>'title') || '（恢复副本）', :'kind', :'owner',
        :'snapshot'::jsonb->>'thumbnailUrl', now(), :'document_type', false);
INSERT INTO "Presentation"
SELECT (jsonb_populate_record(NULL::"Presentation",
        (:'snapshot'::jsonb->'presentation') || jsonb_build_object('id', :'copy_id'))).*;
COMMIT;
\echo Restored private presentation :copy_id
