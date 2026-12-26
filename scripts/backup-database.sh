#!/usr/bin/env bash
# Run in the deployment directory while holding the release lock.
set -euo pipefail
umask 077

kind=${1:?daily or pre-migration}
case "$kind" in
  daily|pre-migration) ;;
  *) exit 2 ;;
esac

db() {
  docker compose exec -T db "$@"
}

prune() {
  find "$1" -maxdepth 1 -type f -name 'presentation-????????T??????Z-??????.dump' -mmin +10079 -delete
}

directory="$PWD/backups/$kind"
mkdir -p "$directory"
tmp=$(mktemp "$directory/.partial.XXXXXX")
trap 'rm -f "$tmp"' EXIT
db sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$tmp"
# Read the complete archive, including compressed data, before publishing it.
db pg_restore --file=/dev/null < "$tmp"
name="presentation-$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}.dump"
mv "$tmp" "$directory/$name"
echo "Local database backup ready: $kind/$name"

# Configure a dedicated off-host mount outside the application and its data volumes.
if [[ -f backup-mount ]]; then
  mount=$(cat backup-mount)
  [[ "$mount" == /* && "$mount" != / ]] && mountpoint -q "$mount" || {
    echo "Configured off-host backup mount unavailable" >&2
    exit 1
  }
  target="$mount/presentation-ai/$kind"
  mkdir -p "$target"
  tmp=$(mktemp "$target/.partial.XXXXXX")
  cp "$directory/$name" "$tmp"
  cmp "$directory/$name" "$tmp"
  mv "$tmp" "$target/$name"
  prune "$target"
  if [[ "$kind" == daily && -d "$mount/presentation-ai/pre-migration" ]]; then
    prune "$mount/presentation-ai/pre-migration"
  fi
  echo "Off-host database backup verified"
else
  echo "Only a local backup was made. Off-host storage is not configured." >&2
fi
prune "$directory"
if [[ "$kind" == daily && -d backups/pre-migration ]]; then
  prune backups/pre-migration
fi
