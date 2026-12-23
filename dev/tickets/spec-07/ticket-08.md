---
name: ticket-08
---

# 08: Release, rollback, daily operations, and incident runbook

**What to build:** An operator runbook documents the deployment prerequisites and procedures that make version 1 maintainable. Prerequisites: the Manager has pressed Start in the bot chat, the bot has posting rights in the private delivery chat, Stars payments are enabled for the bot, and destination-chat messages referenced by Deliverable metadata are never deleted. The release flow is: back up PostgreSQL, build the new image, run migrations as a one-off step, recreate `app`, then smoke-check the login page, webhook info, and one scheduler job tick. Rollback uses the previous image and restores the backup when a migration is incompatible. Daily checks verify a fresh backup, container health, no burst of failed jobs or webhook 5xx responses in redacted logs, and use the dashboard's overdue Orders and Revision Requests as the Manager's daily inbox without Manager Telegram event alerts. Incident actions cover sending a Manager login link, inspecting failed jobs with their last error via redacted logs/SQL, re-sending payment messages or the current Deliverable from the Customer bot, re-uploading a corrected Deliverable version, explicit refund from the Payment view, rotating the bot token and webhook secret together with webhook re-registration, and revoking dashboard sessions by deleting session rows. The runbook also records the single-VPS recovery model and references the backup/restore procedure. Release smoke checks remain manual verification.

**Blocked by:** Ticket 02 (Structured JSON logging with secret and personal-data redaction), Ticket 03 (Daily `maintenance.cleanup` job scheduling, retention, and idempotent cleanup), Ticket 05 (Forward-only migrations and one-off Telegram webhook registration commands), Ticket 06 (Single-VPS Docker Compose stack with app image, PostgreSQL, and Caddy), and Ticket 07 (Daily PostgreSQL backup, off-volume retention, and restore procedure)

**Status:** ready-for-agent

- [ ] Runbook documents prerequisites (Manager Start, bot posting rights, Stars enabled, never deleting destination-chat messages).
- [ ] Runbook documents the release flow with backup, build, one-off migrations, app recreation, and smoke checks for login page, webhook info, and one scheduler job tick.
- [ ] Runbook documents rollback with the previous image and backup restore when a migration is incompatible.
- [ ] Runbook documents daily checks (backup freshness, container health, failed-job/webhook-5xx log review, dashboard overdue inbox) and all listed incident actions including token/secret rotation and session revocation.
- [ ] Runbook references backup/restore, states the single-VPS recovery model, keeps secrets and personal data redacted, and requires manual smoke verification.
