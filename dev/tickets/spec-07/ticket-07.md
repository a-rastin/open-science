---
name: ticket-07
---

# 07: Daily PostgreSQL backup, off-volume retention, and restore procedure

**What to build:** A daily host/ops backup runs `pg_dump` in custom format against the `db` service and writes to storage outside the `pgdata` container volume, retaining at least 14 days of backups and pruning older ones. Database credentials and other secrets are backed up separately from the dump and are never embedded in it. A documented restore procedure stops `app`, restores the dump into a fresh database with `pg_restore`, runs migrations if needed, starts `app`, and verifies the Manager login page, webhook secret rejection/acceptance, and a dashboard list. The documentation states the recovery expectations (RPO at most the backup interval, ≤ 24 hours; RTO roughly restore time, under 1 hour for the small shop), that Telegram file bytes are not backed up and destination-chat messages are never deleted, and that temporary files are never backed up. The backup script fails loudly on error, and the daily check confirms a fresh backup exists with an acceptable timestamp.

**Blocked by:** Ticket 01 (Complete configuration contract, `.env.example`, and fail-fast validation), Ticket 05 (Forward-only migrations and one-off Telegram webhook registration commands), and Ticket 06 (Single-VPS Docker Compose stack with app image, PostgreSQL, and Caddy)

**Status:** ready-for-agent

- [ ] A documented host/ops daily timer/runbook runs `pg_dump` in custom format to storage outside the database volume with at least 14 days retention.
- [ ] Secrets are backed up separately and are not included in the database dump.
- [ ] The restore procedure stops the app, restores into a fresh database, applies migrations if needed, starts the app, and verifies login, webhook secret rejection/acceptance, and a dashboard list.
- [ ] Documentation states RPO ≤ 24 hours, RTO under 1 hour for a small shop, Telegram file durability relying on undeleted destination-chat messages, and that temporary files are never backed up.
- [ ] The backup script fails loudly and the daily check verifies a fresh backup exists.
