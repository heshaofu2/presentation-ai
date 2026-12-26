#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
base=${1:-origin/main}
fixture=$(mktemp -d)
export COMPOSE_FILE="$fixture/compose.yaml"
export COMPOSE_PROJECT_NAME="slides-release-test-$(basename "$fixture" | tr '[:upper:].' '[:lower:]-')"
cat > "$COMPOSE_FILE" <<'YAML'
services:
  db:
    image: postgres:16-alpine
    tmpfs: /var/lib/postgresql/data
    ports: ["127.0.0.1::5432"]
    environment:
      POSTGRES_USER: test
      POSTGRES_DB: test
      POSTGRES_PASSWORD: test
YAML
cleanup() {
  docker compose down --volumes
  find "$fixture" -depth -delete
}
trap cleanup EXIT
docker compose up -d db
export DATABASE_URL="postgresql://test:test@$(docker compose port db 5432)/test"
sql() { docker compose exec -T db psql -U test -XAtq -v ON_ERROR_STOP=1 "$@"; }
for i in {1..30}; do
  if docker compose exec -T db pg_isready -h 127.0.0.1 -U test -q; then break; fi
  sleep 1
done

# Exercise the actual SSH receiver in a disposable container with mismatched scripts.
if printf '%040d\n%064d\nsha256:%064d\n' 0 0 0 | docker run --rm -i --network none \
  --tmpfs /opt/presentation-ai \
  -v "$root/scripts/deploy-aliyun.sh:/usr/local/sbin/presentation-ai-release:ro" \
  -v "$root/scripts/backup-database.sh:/usr/local/sbin/presentation-db-backup:ro" \
  --entrypoint bash postgres:16-alpine /usr/local/sbin/presentation-ai-release 2>"$fixture/guard.log"; then
  exit 1
fi
grep -q 'Release scripts differ' "$fixture/guard.log"
echo "PASS stale host scripts reject the release before loading the image"

# Previously published migrations must survive an upgrade byte-for-byte.
git diff --exit-code --no-renames --diff-filter=MD "$base" -- prisma/release
git show "$base:prisma/schema.prisma" > "$fixture/base.prisma"
node_modules/.bin/prisma db push --schema "$fixture/base.prisma"
node scripts/release-db.mjs migrate "$(node scripts/release-db.mjs plan)"
node scripts/release-db.mjs check
node_modules/.bin/prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
echo "PASS base schema upgrades to current schema"

# Exercise the production dump path and restore into an isolated database.
cd "$fixture"
mkdir -p backups/daily
touch -t 200001010000 backups/daily/presentation-20000101T000000Z-ABCDEF.dump
bash "$root/scripts/backup-database.sh" daily
test ! -e backups/daily/presentation-20000101T000000Z-ABCDEF.dump
sql -c "CREATE DATABASE restored"
docker compose exec -T db pg_restore --exit-on-error -U test -d restored < backups/daily/*.dump
test "$(sql -d restored -c 'SELECT count(*) FROM presentation_release.migrations')" = "$(sql -c 'SELECT count(*) FROM presentation_release.migrations')"
echo "PASS archive restore and seven-day cleanup"

# Simulate a missing remote mount, then a mounted target under the disposable fixture.
mkdir bin remote
printf '%s\n' "$fixture/remote" > backup-mount
printf '%s\n' '#!/bin/sh' 'test "$2" = "$TEST_MOUNT"' > bin/mountpoint
chmod +x bin/mountpoint
export PATH="$fixture/bin:$PATH"
if TEST_MOUNT=unmounted bash "$root/scripts/backup-database.sh" pre-migration; then exit 1; fi
test ! -e remote/presentation-ai
export TEST_MOUNT="$fixture/remote"


mkdir scripts prisma
cp "$root/scripts/release-db.mjs" scripts/
cp -R "$root/prisma/release" prisma/
ln -s "$root/node_modules" node_modules
next=$(printf '%04d' "$(( $(sql -c 'SELECT count(*) FROM presentation_release.migrations') + 1 ))")
file="prisma/release/$next-fixture.backup.sql"
echo 'CREATE TABLE transaction_probe(id integer); SELECT 1/0;' > "$file"
plan=$(node scripts/release-db.mjs plan)
[[ "$plan" =~ ^[0-9a-f]{64}$ ]]
if node scripts/release-db.mjs migrate; then exit 1; fi
bash "$root/scripts/backup-database.sh" pre-migration
for copy in remote/presentation-ai/pre-migration/*.dump; do
  cmp "backups/pre-migration/${copy##*/}" "$copy"
done
echo "PASS off-host copy and missing mount protection"
if node scripts/release-db.mjs migrate "$plan"; then exit 1; fi
test -z "$(sql -c "SELECT to_regclass('transaction_probe')")"
echo 'CREATE TABLE transaction_probe(id integer);' > "$file"
if node scripts/release-db.mjs migrate "$plan"; then exit 1; fi
node scripts/release-db.mjs migrate "$(node scripts/release-db.mjs plan)"
test "$(node scripts/release-db.mjs plan)" = safe
node scripts/release-db.mjs migrate
sql -c 'ALTER TABLE "BaseDocument" DROP COLUMN "presentationShareEnabled"'
if node scripts/release-db.mjs check; then exit 1; fi
echo "PASS missing column blocks a release even after a recorded migration"
echo '-- changed' >> "$file"
if node scripts/release-db.mjs migrate; then exit 1; fi
echo "PASS backup gate, failed migration rollback, retry and immutable history"
