#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
fixture=$(mktemp -d)
export ACCOUNT_TEST_DB="slides-account-test-${fixture##*.}"
cleanup() {
  if [[ -n "${server_pid:-}" ]]; then kill "$server_pid" 2>/dev/null || true; fi
  docker rm -f "$ACCOUNT_TEST_DB" >/dev/null
  rm -f "$fixture/app.log"
  rmdir "$fixture"
}
trap cleanup EXIT
docker run -d --name "$ACCOUNT_TEST_DB" --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test postgres:16-alpine >/dev/null
export DATABASE_URL="postgresql://test:test@127.0.0.1:$(docker port "$ACCOUNT_TEST_DB" 5432/tcp | cut -d: -f2)/test"
port=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export NEXTAUTH_URL="http://localhost:$port" AUTH_SECRET=local-account-test-only
export SKIP_ENV_VALIDATION=1 LOCAL_PRODUCTION=1 NEXT_TELEMETRY_DISABLED=1
export PRESENTATION_PASSWORD_LOGIN=1 PRESENTATION_SMS_LOGIN=1 PRESENTATION_TRUST_LOGIN_PROXY=1
export ALIYUN_SMS_ACCESS_KEY_ID=test-only ALIYUN_SMS_ACCESS_KEY_SECRET=test-only ALIYUN_SMS_SIGN=test ALIYUN_SMS_TEMPLATE=test
export PRESENTATION_SMS_DAILY_LIMIT=200 PRESENTATION_GOOGLE_LOGIN=0
psql_test() { docker exec -i "$ACCOUNT_TEST_DB" psql -Xq -v ON_ERROR_STOP=1 -U test -d test "$@"; }
for i in $(seq 1 30); do docker exec "$ACCOUNT_TEST_DB" pg_isready -U test >/dev/null 2>&1 && break; sleep 1; done
node_modules/.bin/prisma db push
psql_test <<'SQL'
ALTER TABLE "User" DROP COLUMN "aiEnabled";
INSERT INTO "User" (id,email,"hasAccess",role) VALUES
('legacy','test@example.test',true,'USER'),('admin','admin@example.test',true,'ADMIN');
INSERT INTO "BaseDocument" (id,title,type,"userId","documentType","updatedAt") VALUES ('original','Legacy','PRESENTATION','legacy','presentation',now());
INSERT INTO "Presentation" (id,content) VALUES ('original','{"slides":[]}');
SQL
node scripts/release-db.mjs migrate "$(node scripts/release-db.mjs plan)"
echo local-only-test-password | node scripts/set-password.js test@example.test
echo local-only-test-password | node scripts/set-password.js admin@example.test
unset PRESENTATION_ADMIN_SMS_USER_ID
start_app() {
  PRESENTATION_PUBLIC_SIGNUP="$1" node -r ./tests/browser/mock-sms.cjs node_modules/.bin/next start --hostname 127.0.0.1 --port "$port" >"$fixture/app.log" 2>&1 &
  server_pid=$!
  for i in $(seq 1 50); do curl -fsS "$NEXTAUTH_URL/auth/signin" >/dev/null 2>&1 && return; sleep 1; done
  tail -20 "$fixture/app.log"; exit 1
}
start_app 1
node tests/browser/accounts.mjs || { tail -35 "$fixture/app.log"; exit 1; }
if grep -qE '1390000[0-9]{4}|482617|local-only-test-password' "$fixture/app.log"; then
  echo "Credentials or phone numbers detected in logs"; exit 1
fi
kill "$server_pid"
wait "$server_pid" || true
server_pid=
export PRESENTATION_ADMIN_SMS_USER_ID=admin
start_app 0
node tests/browser/accounts.mjs closed
