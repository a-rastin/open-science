---
name: spec-07-ticket-08
---

# Spec - 07 - Ticket - 08

Release, rollback, daily operations, and incident runbook.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Operator runbook** (`README.md`): added prerequisites requiring the Manager to
  have pressed Start in the bot chat, bot posting rights in the private delivery
  chat, Stars payments enabled for the bot, and destination-chat messages
  referenced by Deliverable metadata never being deleted.
- **Release flow** (`README.md`): documents backing up PostgreSQL with
  `ops/backup.sh` and confirming with `ops/check-backup.sh`, tagging the previous
  app image before building, building the new image, running forward-only
  migrations as a one-off step, recreating `app`, and manual smoke checks for
  the Manager login page, Telegram webhook info, one scheduler job tick, and
  container health.
- **Rollback** (`README.md`): documents recreating `app` with the previous image
  when the schema remains compatible, restoring the backup into a fresh database
  when a migration is incompatible, and re-verifying login, webhook info, and a
  scheduler tick afterward.
- **Daily operations and incidents** (`README.md`): documents daily backup
  freshness and container health checks, redacted failed-job and webhook-5xx log
  review, and the dashboard's overdue Orders and Revision Requests as the
  Manager's daily inbox without Manager Telegram event alerts. Incident actions
  cover sending a Manager login link, inspecting failed jobs with `last_error`
  via redacted logs/SQL, re-sending payment messages or the current Deliverable
  from the Customer bot, re-uploading a corrected Deliverable version, explicit
  refund from the Payment view, rotating the bot token and webhook secret
  together with webhook re-registration, and revoking dashboard sessions by
  deleting session rows.
- **Recovery model and redaction** (`README.md`): records the single-VPS
  Compose recovery model, references the backup and restore procedure with
  RPO/RTO expectations, requires redacted logs/output and never pasting secrets
  or personal data, and states that release smoke checks remain manual
  verification.
- **Tests** (`tests/tdd/spec-07-ticket-08-harness.ts` and
  `tests/tdd/spec-07-ticket-08-test-01..05.ts`): parse the README runbook to
  cover the prerequisites, release flow, rollback, daily checks, incident
  actions, redaction guidance, manual smoke checks, and single-VPS recovery
  references.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-08-test-*.ts` — 5 test files, 6 tests
  pass.
- Release smoke checks remain manual verification; no live deployment was
  performed for this documentation ticket.

## Notes

- The keep-the-why review found no `dev/why/` changes needed.
- Commits: `ab95d96` (red tests) and `2085e58` (runbook implementation).
