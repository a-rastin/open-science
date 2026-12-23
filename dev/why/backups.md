---
name: backups.md
---

# Backups

## Host backup writes pg_dump to a temporary file before publishing, and copies secrets separately

**Id:** 297b2d7d-fed2-41e2-9a04-fb98af300c34
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user stories 28–32 and Implementation Decisions ("Backup and restore"); dev/tickets/spec-07/ticket-07.md; `ops/backup.sh`; `README.md`; tests/tdd/spec-07-ticket-07-test-01.ts, tests/tdd/spec-07-ticket-07-test-02.ts; commit 5480a5a
**Revisit when:** backups move into the app or a Compose service, freshness checking starts validating dump contents or paired secrets files, or a separate secret store replaces `.env` copies

The host-run `ops/backup.sh` streams `docker compose exec -T db pg_dump -Fc`
into a `mktemp` file and moves it into `BACKUP_DIR` (default
`/var/backups/open-science`) under a UTC timestamped name only after
`pg_dump` succeeds; a trap removes the temporary file on failure. It then
copies the repository `.env` to a timestamped `open-science-secrets-*.env`
file, sets `umask 077` and `chmod 600` on both artifacts, and prunes dump and
secrets files older than 14 days by mtime.

**Reason:** the confirmed parts are the spec's requirements that a host/ops
timer run a daily custom-format dump outside the `pgdata` container volume,
back secrets up separately without embedding them in the dump, retain at least
14 days, and fail loudly. Inferred: using a temporary file and publishing by
rename keeps a failed or interrupted `pg_dump` from leaving a truncated dump
under its final name, which the mtime-based freshness check would count as a
fresh backup; copying the whole `.env` gives restore the complete
configuration without a separate secret manager, and the restrictive
permissions keep the standalone credentials copy readable only by the backup
user on the host. Transferring the dump to the host through Compose `exec`
stdout avoids giving the app access to Docker or a backup endpoint, matching
the spec's exclusion of in-app backups.

**Rejected alternative:** redirect `pg_dump` directly to the final timestamped
dump path. Not chosen because a partial failed dump would satisfy the
freshness check. Embedding secrets in the database dump or omitting a secrets
backup was excluded by user story 29; off-host replication and an external
secret store are outside spec-07's documented scope.

## Backup freshness and retention use filesystem mtime rather than filename timestamps

**Id:** 176c59ce-2187-494e-99fc-769268f98fd9
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** `ops/backup.sh` (`find -mmin`); `ops/check-backup.sh` (`stat -c %Y`, default 1440 minutes); `README.md`; tests/tdd/spec-07-ticket-07-test-02.ts, tests/tdd/spec-07-ticket-07-test-03.ts; commit 5480a5a
**Revisit when:** backup files are copied or restored in a way that resets mtime, backups leave the host, or the freshness check must also assert a paired secrets backup exists

The dump filenames include a UTC timestamp, but `ops/check-backup.sh` picks
the newest `open-science-*.dump` by `stat -c %Y` mtime and fails when it is at
least 24 hours old; `ops/backup.sh` prunes with `find -mmin +$((14 * 1440))`
over dump and secrets files. The freshness check looks only at `.dump` files,
not the secrets backup.

**Reason:** inferred. Using file mtime lets both scripts rely on standard
`find`/`stat` age checks without parsing filename timestamps, and the tests
age backups by setting mtime. The timestamp in the name remains an operator-
facing label rather than the source of truth. Because the backup script
writes dump and secrets files in the same run and prunes them with the same
age rule, checking only the dump is treated as sufficient evidence that the
run happened; the trade-off is that manually copying an old dump without
preserving mtime resets its perceived age and can satisfy the check, and
because the dump is published before secrets are copied, a failed secrets copy
still leaves a fresh dump that satisfies the check despite the script exiting
non-zero.

**Rejected alternative:** parse the UTC timestamp from the dump filename (and
require a matching secrets file). Not chosen; inferred reason is simpler,
portable shell arithmetic and no dependence on the filename pattern beyond
the prefix/suffix glob.
