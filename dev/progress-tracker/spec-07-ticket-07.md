---
name: spec-07-ticket-07
---

# Spec - 07 - Ticket - 07

Daily PostgreSQL backup, off-volume retention, and restore procedure.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Daily backup script** (`ops/backup.sh`): a fail-fast
  (`set -euo pipefail`) host/ops script that checks the environment file,
  uses `umask 077`, and streams
  `docker compose -f compose.yaml exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc`
  into a `mktemp` file before moving it into `BACKUP_DIR` (default
  `/var/backups/open-science`, outside the `pgdata` container volume) as
  `open-science-<UTC timestamp>.dump`. A trap removes the temporary dump on
  failure so a failed `pg_dump` exits non-zero and leaves no dump that looks
  successful. It copies the repository `.env` separately to
  `open-science-secrets-<UTC timestamp>.env`, sets mode `600` on both
  artifacts, and prunes dump and secrets files older than
  `BACKUP_RETENTION_DAYS` (default 14) by mtime.
- **Daily freshness check** (`ops/check-backup.sh`): a fail-fast script that
  fails when `BACKUP_DIR` is missing, no `open-science-*.dump` file exists,
  or the newest dump selected by mtime older than `BACKUP_MAX_AGE_MINUTES`
  (default 1440, 24 hours), and prints the newest path and age on success.
- **Operator runbook** (`README.md`): documents the daily host/ops systemd
  timer (with an equivalent cron entry), custom-format `pg_dump` to host
  storage outside `pgdata`, 14-day retention and pruning, separate secrets
  backups never embedded in the dump, and the freshness check. Documents the
  restore procedure: restore secrets as `.env`, stop `app`, recreate a fresh
  database and `pg_restore` the dump, apply migrations if needed with
  `node dist/ops/migrate.js`, start `app`, and verify the Manager login page,
  webhook secret rejection/acceptance, and dashboard Order list. States the
  recovery expectations: RPO at most the backup interval (≤ 24 hours), RTO
  roughly restore time and under 1 hour for a small shop, Telegram file bytes
  are not backed up because destination-chat messages are the file store and
  are never deleted, and temporary files are never backed up.
- **Tests** (`tests/tdd/spec-07-ticket-07-harness.ts` and
  `tests/tdd/spec-07-ticket-07-test-01..05.ts`): use a fake `docker` shim via
  the executable scripts and a temporary `BACKUP_DIR` to cover custom-format
  `pg_dump` against the `db` service, off-volume dump output without embedded
  secrets, loud failure with no leftover dump when `pg_dump` fails, 14-day
  retention pruning, separate secrets backups, freshness check success and
  failure for missing or stale dumps, documented daily timer and retention,
  and documented restore steps, verification checks, and recovery expectations.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-07-test-*.ts` — 5 test files, 13
  tests pass.
- Full TDD suite: 149 test files, 715 tests pass.
- `npm run typecheck` — clean.
- Real PostgreSQL dump/restore against the Compose stack and installing the
  systemd timer were not exercised in this environment; they remain manual
  deployment checks.

## Notes

- `dev/why/backups.md` (indexed in `dev/why/index.md`) records the
  temporary-file dump publishing with separately copied `.env` secrets, and
  the mtime-based freshness and retention choices, including the trade-off
  that a failed secrets copy can still leave a fresh dump.
- Commits: `59db9b8` (red tests), `5480a5a` (implementation), and `6b587ca`
  (rationale).
