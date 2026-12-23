#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/open-science}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
DB_SERVICE="${DB_SERVICE:-db}"

if [ ! -f "$ENV_FILE" ]; then
  echo "backup failed: environment file not found: $ENV_FILE" >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_DIR"

if [ -z "${POSTGRES_USER:-}" ] || [ -z "${POSTGRES_DB:-}" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
fi

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump_name="open-science-${timestamp}.dump"
secrets_name="open-science-secrets-${timestamp}.env"
tmp_dump="$(mktemp)"
cleanup() { rm -f "$tmp_dump"; }
trap cleanup EXIT

if ! docker compose -f "$ROOT_DIR/compose.yaml" exec -T "$DB_SERVICE" \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc > "$tmp_dump"; then
  echo "backup failed: pg_dump against service $DB_SERVICE did not complete" >&2
  exit 1
fi

mv "$tmp_dump" "$BACKUP_DIR/$dump_name"
cp "$ENV_FILE" "$BACKUP_DIR/$secrets_name"
chmod 600 "$BACKUP_DIR/$dump_name" "$BACKUP_DIR/$secrets_name"

find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name 'open-science-*.dump' -o -name 'open-science-secrets-*.env' \) \
  -mmin +$((RETENTION_DAYS * 1440)) -delete

echo "backup complete: $BACKUP_DIR/$dump_name"
