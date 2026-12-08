#!/usr/bin/env bash
# Run on the Compose deployment host, from the deployment directory.
set -euo pipefail
psql_in_container() {
  docker compose exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"' sh "$@"
}
sql_from_app() {
  docker compose exec -T app cat "/app/prisma/maintenance/$1"
}
case "${1:-}" in
  list)
    psql_in_container -v document_id="${2:?document ID required}" <<'SQL'
SELECT "requestId", "previousAt", "committedAt" FROM "PresentationRevision"
WHERE "documentId" = :'document_id' ORDER BY "committedAt" DESC;
SQL
    ;;
  restore)
    sql_from_app restore-revision.sql | psql_in_container -v document_id="${2:?document ID required}" -v request_id="${3:?request ID required}"
    ;;
  prune) sql_from_app prune-revisions.sql | psql_in_container ;;
  *) echo "Usage: $0 list DOCUMENT | restore DOCUMENT REQUEST | prune" >&2; exit 2 ;;
esac
