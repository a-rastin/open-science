---
name: spec-07-ticket-03
---

# Spec - 07 - Ticket - 03

Daily `maintenance.cleanup` job scheduling, retention, and idempotent cleanup.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Maintenance scheduler** (`src/modules/scheduling/index.ts`): exports
  `MAINTENANCE_CLEANUP_KIND`, `createMaintenanceScheduler`, and the
  `MaintenanceScheduler` seam (`ensureScheduled` and `handleJob`) over a Clock, a
  scheduler queue, and a cleanup repository. `ensureScheduled()` schedules one
  `maintenance.cleanup` job for the Clock's current UTC day with dedupe key
  `maintenance:<UTC date>`, `runAt` at that day's 00:00 UTC, and `maxAttempts: 3`,
  so repeated startups on the same UTC day converge on one job and rollover schedules the
  new day's key.
- **Next-day rescheduling** (`handleJob`): before running any delete, the handler
  schedules the following UTC day's `maintenance.cleanup` job (key
  `maintenance:<next date>`, next 00:00 UTC, three attempts), deriving the following day
  from the UTC date parsed out of the job's own dedupe key and falling back to the Clock's
  current UTC day when the key is missing or malformed. A cleanup failure propagates to
  the scheduler with the next day already scheduled, so the day's job stays eligible for
  retries up to the attempt limit and the chain never skips a day.
- **Cleanup handler** (`handleJob`): snapshots `now = clock.now()` once and calls
  `deleteExpiredLoginChallenges(now)`, `deleteExpiredManagerSessions(now)`, and
  `deleteFinishedJobsBefore(now - 30 days)`, deleting expired authentication artifacts
  and finished jobs strictly older than the 30-day retention boundary while leaving
  `pending` and `running` jobs untouched. Repeated runs and retries are idempotent.
- **Tests** (`tests/tdd/spec-07-ticket-03-harness.ts` and
  `tests/tdd/spec-07-ticket-03-test-01..04.ts`) cover expired challenge and session
  selection against the injected Clock with unexpired artifacts retained, the 30-day
  retention boundary with recent and boundary jobs kept and older removed,
  `pending`/`running` preservation, repeated idempotent execution, daily dedupe-key
  scheduling across same-day restarts and UTC day rollover, rescheduling and chaining
  after completion, and retry and maximum-attempt behavior with next-day scheduling
  intact.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-03-test-*.ts` — 4 test files, 11 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Anchoring cleanup to UTC day starts with startup ensuring only the current day (no
  backfill), scheduling the next day before cleanup from the job's dedupe-key date, and
  the unused optional logger seam are recorded in `dev/why/scheduling.md` and indexed in
  `dev/why/index.md` (the logger seam as an open question).
- Commits: `a57dd5e` (red tests), `fea58cf` (implementation), and `e8814c4` (rationale).
