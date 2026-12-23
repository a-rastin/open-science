#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/open-science}"
MAX_AGE_MINUTES="${BACKUP_MAX_AGE_MINUTES:-1440}"

if [ ! -d "$BACKUP_DIR" ]; then
  echo "backup check failed: backup directory not found: $BACKUP_DIR" >&2
  exit 1
fi

newest="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'open-science-*.dump' \
  -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 1 | cut -d' ' -f2- || true)"

if [ -z "$newest" ]; then
  echo "backup check failed: no database backup found in $BACKUP_DIR" >&2
  exit 1
fi

age_minutes=$(( ( $(date +%s) - $(stat -c %Y "$newest") ) / 60 ))
if [ "$age_minutes" -ge "$MAX_AGE_MINUTES" ]; then
  echo "backup check failed: newest backup $newest is ${age_minutes} minutes old (limit ${MAX_AGE_MINUTES})" >&2
  exit 1
fi

echo "backup check ok: $newest (${age_minutes} minutes old)"
