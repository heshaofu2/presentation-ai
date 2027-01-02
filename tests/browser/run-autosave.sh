#!/usr/bin/env bash
# Requires installed project dependencies, Docker and a Playwright Chromium binary.
set -euo pipefail
cd "$(dirname "$0")/../.."
fixture=$(mktemp -d)
export AUTOSAVE_TEST_DB="presentation-save-test-${fixture##*.}"
store="$AUTOSAVE_TEST_DB-store"
server_pid=
model_pid=
worker_pid=
cleanup() {
  if [[ -n "$worker_pid" ]]; then kill "$worker_pid" 2>/dev/null || true; fi
  if [[ -n "$server_pid" ]]; then kill "$server_pid" 2>/dev/null || true; fi
  if [[ -n "$model_pid" ]]; then kill "$model_pid" 2>/dev/null || true; fi
  docker rm -f "$store" "$AUTOSAVE_TEST_DB" >/dev/null 2>&1 || true
  find "$fixture" -depth -delete
}
trap cleanup EXIT
docker run -d --name "$AUTOSAVE_TEST_DB" --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:16-alpine >/dev/null
docker run -d --name "$store" --tmpfs /data -p 127.0.0.1::9000 rclone/rclone:1.76.0 serve s3 /data --addr :9000 --auth-key testuser,test-pass-123 >/dev/null
export DATABASE_URL="postgresql://test:test@127.0.0.1:$(docker port "$AUTOSAVE_TEST_DB" 5432/tcp | cut -d: -f2)/test"
export S3_ENDPOINT="http://127.0.0.1:$(docker port "$store" 9000/tcp | cut -d: -f2)"
export S3_BUCKET=test-bucket S3_REGION=us-east-1 S3_ACCESS_KEY_ID=testuser S3_SECRET_ACCESS_KEY=test-pass-123 S3_FORCE_PATH_STYLE=true
port=$(node -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export AUTOSAVE_TEST_ORIGIN="http://localhost:$port" NEXTAUTH_URL="http://localhost:$port"
export PRESENTATION_PASSWORD_LOGIN=1 SKIP_ENV_VALIDATION=1 AUTH_SECRET=disposable-local-browser-test-secret NEXT_TELEMETRY_DISABLED=1
psql_test() { docker exec -i "$AUTOSAVE_TEST_DB" psql -X -v ON_ERROR_STOP=1 -U test "$@"; }
for i in $(seq 1 30); do docker exec "$AUTOSAVE_TEST_DB" pg_isready -U test >/dev/null && break; sleep 1; done
node_modules/.bin/prisma db push
docker exec "$store" mkdir -p /data/test-bucket
# Simulate the previous production schema, then replay the deployment migration.
psql_test -c 'ALTER TABLE "BaseDocument" DROP COLUMN "trashExpiresAt", DROP COLUMN "presentationShareId", DROP COLUMN "presentationShareEnabled"'
node scripts/release-db.mjs migrate "$(node scripts/release-db.mjs plan)"
node scripts/release-db.mjs migrate
psql_test <<'SQL'
INSERT INTO "User" (id,email,name,"hasAccess") VALUES ('test-owner','test@example.test','Test',true);
INSERT INTO "BaseDocument" (id,title,type,"userId","updatedAt","documentType")
SELECT 'test-'||n,'Test '||n,'PRESENTATION','test-owner',now(),'presentation' FROM generate_series(1,17) n;
INSERT INTO "Presentation" (id,content,outline) SELECT id, (CASE WHEN id='test-9'
  THEN '{"slides":[{"id":"source","bgColor":"#ebe9e1","content":[{"type":"h1","children":[{"text":"Source card"}]},{"type":"p","children":[{"text":"Formatted text","bold":true}]}]}]}'
  WHEN id='test-11' THEN '{"slides":[
    {"id":"a","content":[{"id":"h","type":"h1","children":[{"text":"Heading"}]},{"id":"p","type":"p","children":[{"text":"Move me","bold":true}]}]},
    {"id":"b","content":[{"id":"hb","type":"h1","children":[{"text":"Target"}]},{"id":"p","type":"p","children":[{"text":"Keep me"}]}]}
  ]}'
  WHEN id='test-12' THEN '{"slides":[{"id":"a","content":[{"type":"h1","children":[{"text":"Contents"}]},
    {"type":"table","colSizes":[280,340,260],"children":[
      {"type":"tr","children":[{"type":"th","children":[{"type":"p","children":[{"text":"Topic"}]}]},{"type":"th","children":[{"type":"p","children":[{"text":"Question"}]}]},{"type":"th","children":[{"type":"p","children":[{"text":"Page"}]}]}]},
      {"type":"tr","children":[{"type":"td","children":[{"type":"p","children":[{"text":"Alpha"}]}]},{"type":"td","children":[{"type":"p","children":[{"text":"What"}]}]},{"type":"td","background":"#edffef","children":[{"type":"p","children":[{"text":"03","bold":true}]}]}]},
      {"type":"tr","children":[{"type":"td","children":[{"type":"p","children":[{"text":"Beta"}]}]},{"type":"td","children":[{"type":"p","children":[{"text":"Why"}]}]},{"type":"td","children":[{"type":"p","children":[{"text":"07"}]}]}]}
    ]}]}]}'
  WHEN id='test-13' THEN '{"slides":[{"id":"a","content":[
    {"type":"p","children":[{"text":"Paragraph"}]},
    {"type":"callout","variant":"question","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"note","backgroundColor":"hsl(var(--card))","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"info","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"success","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"warning","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"caution","children":[{"type":"p","children":[{"text":""}]}]},
    {"type":"callout","variant":"question","backgroundColor":"#000000","children":[{"type":"p","children":[{"text":"Custom dark background"}]}]},
    {"type":"callout","backgroundColor":"#FFFFFF","children":[{"type":"p","indent":1,"listStyleType":"decimal","children":[{"text":""}]}]}
  ]},{"id":"blank","content":[{"type":"p","children":[{"text":""}]}]}]}'
  WHEN id='test-16' THEN '{"slides":[{"id":"a","content":[
    {"type":"boxes","boxType":"top-circle","columnSize":"lg","children":[
      {"type":"box-item","children":[{"type":"p","children":[{"text":"First"}]}]},
      {"type":"box-item","children":[{"type":"p","children":[{"text":"Second"}]}]}
    ]},
    {"type":"boxes","boxType":"top-circle","columnSize":"lg","children":[
      {"type":"box-item","children":[{"type":"p","children":[{"text":"Third"}]}]},
      {"type":"box-item","children":[{"type":"p","children":[{"text":"Fourth"}]}]}
    ]}
  ]}]}'
  WHEN id='test-17' THEN '{"slides":[{"id":"a","content":[
    {"type":"h1","children":[{"text":"Default heading"}]},
    {"type":"p","children":[{"text":"Default paragraph"}]},
    {"type":"p","align":"center","children":[{"text":"Centered paragraph"}]},
    {"type":"p","align":"right","children":[{"text":"Right-aligned paragraph"}]}
  ]}]}'
  WHEN id='test-15' THEN '{"slides":[{"id":"a","layoutType":"vertical",
    "rootImage":{"query":"","embedType":"website","url":"https://embed.example.test/site"},
    "content":[
      {"id":"before","type":"p","children":[{"text":"Before"}]},
      {"id":"video","type":"media_embed","provider":"vimeo","url":"","children":[{"text":""}]},
      {"id":"after","type":"p","children":[{"text":"After"}]},
      {"id":"generic","type":"media_embed","url":"https://embed.example.test/site","children":[{"text":""}]}
    ]}]}'
  WHEN id='test-14' THEN '{"slides":[{"id":"a","content":[
    {"type":"p","children":[{"text":"Paragraph"}]},
    {"type":"quote","variant":"sidequote","children":[{"text":"Second company?"}]},
    {"type":"quote","variant":"sidequote-icon","author":"Author name","children":[{"text":"With icon"}]},
    {"type":"quote","variant":"large","author":"Original","children":[{"text":"Large quote"}]}
  ]}]}'
  ELSE '{"slides":[{"id":"a","content":[{"id":"h","type":"h1","children":[{"text":"Heading"}]},{"id":"p","type":"p","children":[{"text":"Paragraph"}]}]}]}'
END)::jsonb, '{}' FROM "BaseDocument";
INSERT INTO "BaseDocument" (id,title,type,"userId","updatedAt","documentType")
VALUES ('test-follow','Follow','PRESENTATION','test-owner',now(),'presentation');
INSERT INTO "Presentation" (id,content,outline)
SELECT 'test-follow', jsonb_build_object('slides', jsonb_agg(jsonb_build_object(
  'id','s'||n,'content',jsonb_build_array(jsonb_build_object(
    'type','p','children',jsonb_build_array(jsonb_build_object('text','Slide '||n))
  ))) ORDER BY n)), '{}' FROM generate_series(1,26) n;
SQL
echo local-only-test-password | node scripts/set-password.js test@example.test
# Exercise Pi tools, PostgreSQL recovery and selective application with a local model fixture.
node tests/browser/copilot-model.mjs > "$fixture/model-port" &
model_pid=$!
for i in $(seq 1 30); do [[ -s "$fixture/model-port" ]] && break; sleep 0.1; done
model_port=$(cat "$fixture/model-port")
[[ "$model_port" =~ ^[0-9]+$ ]]
export OPENAI_BASE_URL="http://127.0.0.1:$model_port/v1" OPENAI_API_KEY=local-only-test ARK_DEEPSEEK_MODEL=""
export COPILOT_PLUGIN_DIR="$fixture/copilot" COPILOT_SKILL_PATHS=""
node scripts/copilot/build.mjs
node --input-type=module -e 'import {publish} from "./tests/browser/plugin-fixture.mjs"; publish(1)'
psql_test -c "UPDATE \"User\" SET \"aiEnabled\"=true WHERE id='test-owner'"
node build/copilot.mjs --check
node tests/browser/copilot-recovery.mjs
psql_test -c "UPDATE \"User\" SET \"aiEnabled\"=false WHERE id='test-owner'"
node build/copilot.mjs > "$fixture/worker.log" 2>&1 &
worker_pid=$!
# Exercise the compiled app when a local production build is available.
if [[ -f .next/BUILD_ID ]]; then
  LOCAL_PRODUCTION=1 node_modules/.bin/next start --hostname 127.0.0.1 --port "$port" >"$fixture/server.log" 2>&1 &
else
  node_modules/.bin/next dev --turbo --hostname 127.0.0.1 --port "$port" >"$fixture/server.log" 2>&1 &
fi
server_pid=$!
for i in $(seq 1 45); do curl -fsS "$AUTOSAVE_TEST_ORIGIN/auth/signin" >/dev/null 2>&1 && break; sleep 1; done
PORT="$port" node scripts/release-smoke.mjs || { tail -30 "$fixture/server.log"; exit 1; }
node tests/browser/presentation-share.mjs || { tail -60 "$fixture/server.log"; exit 1; }
node tests/browser/playback.mjs || { tail -60 "$fixture/server.log"; exit 1; }
node tests/browser/reading.mjs || { tail -60 "$fixture/server.log"; exit 1; }
psql_test -c "UPDATE \"User\" SET \"aiEnabled\"=true WHERE id='test-owner'"
node tests/browser/copilot-deck.mjs || { tail -60 "$fixture/server.log"; exit 1; }
node tests/browser/copilot-isolation.mjs || { tail -30 "$fixture/worker.log"; tail -40 "$fixture/server.log"; exit 1; }
node tests/browser/card-copilot.mjs || { tail -30 "$fixture/worker.log"; tail -60 "$fixture/server.log"; exit 1; }
psql_test -c "UPDATE \"User\" SET \"aiEnabled\"=false WHERE id='test-owner'"
node tests/browser/autosave.mjs || { tail -60 "$fixture/server.log"; exit 1; }
revision=$(psql_test -Atc "SELECT \"requestId\" FROM \"PresentationRevision\" WHERE \"documentId\"='test-2' ORDER BY \"committedAt\" LIMIT 1")
psql_test -v document_id=test-2 -v request_id="$revision" < prisma/maintenance/restore-revision.sql
psql_test <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "BaseDocument" b JOIN "Presentation" p USING(id)
    WHERE NOT b."isPublic" AND b."userId"='test-owner' AND b.title='Test 2（恢复副本）'
      AND p.content->'slides'->0->'content'->1->'children'->0->>'text'='Paragraph') THEN
    RAISE EXCEPTION 'Private revision restore did not match original content';
  END IF;
  BEGIN
    UPDATE "Presentation" SET content='{}' WHERE id='test-2';
    RAISE EXCEPTION 'Unversioned write accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
END $$;
SQL
psql_test < prisma/maintenance/prune-revisions.sql
psql_test <<'SQL'
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "BaseDocument" WHERE id='expired')
    OR EXISTS (SELECT 1 FROM "Presentation" WHERE id='expired')
    OR (SELECT count(*) FROM "BaseDocument" WHERE id IN ('test-2','other-doc')) <> 2 THEN
    RAISE EXCEPTION 'Trash retention deleted the wrong presentations';
  END IF;
END $$;
SQL
