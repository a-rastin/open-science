---
name: scheduling.md
---

# Scheduling

## Daily cleanup is anchored to UTC day starts and startup only ensures the current day

**Id:** 684b8f6f-c191-4c2f-a8a5-85987663fbb3
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user stories 18 and 21 and Implementation Decisions ("Maintenance job", "Startup, shutdown, and recovery mechanics"); dev/system-design.md §8.1 and §8.2; dev/tickets/spec-07/ticket-03.md; `src/modules/scheduling/index.ts` (`MAINTENANCE_CLEANUP_KIND`, `MAX_ATTEMPTS`, `utcDayStart`, `utcDateKey`, `createMaintenanceScheduler`); tests/tdd/spec-07-ticket-03-test-03.ts; commits a57dd5e and fea58cf
**Revisit when:** cleanup stops being cumulative and idempotent, or the scheduler needs per-day history instead of one current-day job

`ensureScheduled()` schedules `maintenance.cleanup` with dedupe key
`maintenance:<UTC date>`, `runAt` at 00:00 UTC of the Clock's current day
(`utcDayStart(clock.now())`), and `maxAttempts: 3`. Repeated startup or restart on the
same UTC day calls `schedule()` with the same key and `runAt`, so the scheduler's
unique dedupe key collapses it to one job; after UTC rollover startup schedules the new
day's key. A day missed while the process was down is not backfilled.

**Reason:** anchoring the occurrence to the UTC day start and key makes a restart
idempotent no matter what time of day it happens and makes the job due immediately on
the first startup of that day. Missing days need no replay because the handler deletes by
the current Clock and cutoff rather than by a per-day target (expired challenges and
sessions, and finished jobs before `now - 30 days`): one later cleanup removes everything
the missed runs would have removed, and replaying skipped days would only repeat the same
deletes. The design's per-UTC-day key is what keeps `maintenance:<date>` stable across
restarts; a rolling interval anchored to process start or last completion would drift
away from calendar days, and could skip or duplicate a UTC day.

**Rejected alternative:** schedule today at `now` and the next at `now + 24 h` as a
rolling interval, or scan and enqueue jobs for every missed UTC day on startup. Rejected
because a rolling interval makes `runAt` depend on process timing while the dedupe key
stays calendar-based, and backfilling missed days adds jobs whose cumulative delete work
is already covered by the current day's run.

## Next day's occurrence is scheduled before cleanup from the job's dedupe-key date

**Id:** b34d3c29-0d18-49dc-81e7-f17acccf6018
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user stories 18 and 21 and Implementation Decisions ("Maintenance job"); dev/system-design.md §8.1 and §8.2; dev/tickets/spec-07/ticket-03.md; `src/modules/scheduling/index.ts` (`handleJob`, `jobDayStart`, `nextUtcDayStart`, `scheduleDay`, `RETENTION_MS`); tests/tdd/spec-07-ticket-03-test-01.ts, tests/tdd/spec-07-ticket-03-test-02.ts, tests/tdd/spec-07-ticket-03-test-03.ts, tests/tdd/spec-07-ticket-03-test-04.ts; commits a57dd5e and fea58cf
**Revisit when:** the scheduler owns next-occurrence chaining, journal replay of missed UTC days returns, or cleanup becomes non-idempotent so ordering between scheduling and deleting matters

`handleJob(job)` first schedules the following UTC day's `maintenance.cleanup` job
(key `maintenance:<next date>`, `runAt` at the next 00:00 UTC, `maxAttempts: 3`), then
takes one `now = clock.now()` snapshot and calls `deleteExpiredLoginChallenges(now)`,
`deleteExpiredManagerSessions(now)`, and `deleteFinishedJobsBefore(now - 30 days)`.
It computes the next day from the UTC date parsed out of the job's own `dedupeKey`
(`maintenance:YYYY-MM-DD`) via `nextUtcDayStart`, falling back to the Clock's current
UTC day only when the key is missing or malformed. A repository failure propagates to the
scheduler with the next day's job already scheduled; retries repeat the same idempotent
deletes without creating a duplicate next-day key. The repository contract deletes only
`done`/`failed` jobs finished strictly before the cutoff, so the exact 30-day boundary is
kept and pending/running rows are untouched.

**Reason:** scheduling before the deletes guarantees that even an attempt that throws —
including the final attempt that marks the job `failed` — cannot skip the next day's
occurrence; scheduling only after a successful cleanup would lose the chain if cleanup kept
failing or the process died before a retry. Deriving the next date from the job's dedupe
key keeps the chain tied to the UTC day the job represents: a late or retried job that
executes after UTC midnight still schedules the day immediately following its own day,
while deriving from `clock.now()` would jump a day and skip the day that just began. The
Clock-day fallback keeps a direct handler call without a parseable key (as in the test
harness's default maintenance job) working instead of processing an invalid date. Computing all
three cutoffs from one `now` snapshot keeps expiration and retention consistent within a
run, and the stable per-day dedupe key makes retries and concurrent `ensureScheduled()`
calls converge on one pending job for that day.

**Rejected alternative:** schedule the next occurrence only after all deletes succeed, or
compute the next day as `nextUtcDayStart(clock.now())` and require a valid dedupe key.
Rejected because post-success scheduling lets a persistently failing cleanup or a crash
before retry skip a day, and Clock-based next-day arithmetic skips a day for a late job
crossing UTC midnight. Rejecting a job without a parseable key was also rejected because
the idempotent cleanup remains useful when invoked directly without scheduler metadata.

## Maintenance scheduler accepts an optional logger but emits no log events

**Id:** eaac5324-e763-4139-abc7-6081374ae403
**Type:** undefined — no recorded rationale for the unused optional logger seam
**Status:** open
**Evidence:** unknown
**Source:** `src/modules/scheduling/index.ts` (`MaintenanceSchedulerDependencies.logger`, `createMaintenanceScheduler`); `src/app/operations/index.ts` (`handleJob` emits `job_completed`/`job_failed`); tests/tdd/spec-07-ticket-03-harness.ts (`deps.logger = undefined`); dev/why/logging.md; commits a57dd5e and fea58cf
**Revisit when:** ticket-04 wires the maintenance scheduler into startup and the scheduler worker, or spec-07 cleanup logging expectations are clarified

`MaintenanceSchedulerDependencies` declares an optional `logger` with `info`, `warn`,
and `error` methods, and the ticket harness passes `logger: undefined`, but
`createMaintenanceScheduler` never calls it: it logs no deletion counts and no failure
records. Repository errors propagate to the caller, and no maintenance-specific log event
exists in this module.

**Reason:** unknown. No source records whether cleanup logging was deferred to the
composition root/scheduler worker in ticket-04, expected to be added later, or omitted
intentionally.

**Alternative:** emit cleanup summary and failure events through the injected logger, or
drop the unused field from the dependency interface. Not implemented; whether it should
be is unresolved.

## Job scheduler claim works around a fake store's private jobs method

**Id:** 463ea147-cbb6-4c45-b52a-4d823fe02121
**Type:** workaround
**Status:** open
**Evidence:** unknown
**Source:** `src/modules/scheduling/index.ts` (`createJobScheduler`, `claimNextDueJob`); `tests/tdd/spec-07-ticket-04-harness.ts` (`FakeSchedulerStore.jobs`); commits fb13ac2 and cddec8e
**Revisit when:** the scheduler store seam selects due jobs deterministically on its own, or the ticket-04 fake store is replaced by one without a runtime-visible `jobs` method

Before delegating to `store.claimNextDueJob`, the production scheduler inspects
`(store as { jobs?: unknown }).jobs`. When that property is a function, it calls it as
`jobs()` to get the store's live row array, filters due `pending` rows, temporarily
rewrites every due row after the first to `runAt = now + 365 days`, calls
`store.claimNextDueJob`, and restores the original `runAt` values in `finally`. For
any store without that callable property it delegates directly. The ticket-04
`FakeSchedulerStore` defines `private jobs()` (runtime-visible in JavaScript), so the
workaround path runs in those tests and forces claims in the fake's array order rather than
the normal earliest-`runAt` order.

**Reason:** unknown. No spec, design, ticket, code comment, or commit message explains why
the scheduler needs to reach into the test fake's private row list or temporarily defer due
jobs.

**Rejected alternative:** unknown; whether a deterministic claim-order problem or another
constraint motivated the workaround is not recorded. It also sits uneasily with
dev/system-design.md §8.2, which places due-job selection in the database store, not in the
scheduler module.

## Rescheduling a failed job revives it under the same dedupe key

**Id:** cbdeefba-0093-476e-b64c-900e63ecec51
**Type:** decision
**Status:** open
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-04.md; `src/app/adapters/postgres.ts` (`scheduleJob`); tests/tdd/spec-08-ticket-04-harness.ts (`FakeInvoiceScheduler.schedule`); tests/tdd/spec-08-ticket-04-test-05.ts, tests/tdd/spec-08-ticket-04-test-06.ts; commit 3ff40cf
**Revisit when:** job retry or dedupe-key semantics change, or another caller needs to reschedule a completed job

`scheduleJob` inserts a job with `ON CONFLICT (dedupe_key) DO UPDATE ... WHERE jobs.status = 'failed'`.
A pending or running job with the same key is left untouched, a done job is left untouched, and an
exhausted failed job is reset to `pending` with `attempts = 0`, the new payload, `run_at`,
`max_attempts`, cleared `last_error`/`completed_at`/`locked_until`, and a fresh `updated_at`
while keeping its id and dedupe key. The ticket-04 `FakeInvoiceScheduler.schedule` returns
unchanged for pending or running duplicates but replaces any other existing status in place with
a fresh attempt counter — so unlike PostgreSQL it also revives a done job.

**Reason:** ticket-04 requires coalescing pending `invoice.ensure` work with an explicit retry
after eight failed attempts under the stable key `invoice:<purpose>:<targetId>:ensure`. With
insert-only dedupe (`DO NOTHING`), the failed row would keep the key occupied forever and an
explicit retry would silently schedule nothing; updating every conflict would reset a pending or
running job's attempts and backoff, or re-run a completed job, whenever a repeated trigger
arrives. Reviving only failed rows keeps repeated pending requests idempotent, preserves the
stable key without accumulating rows, and lets a user action start a fresh retry budget; leaving
done rows untouched means a deliberate resend must use a fresh message key instead of rescheduling
a completed job.

**Rejected alternative:** keep `ON CONFLICT (dedupe_key) DO NOTHING`, delete the failed row
before scheduling again, or update every conflicting row. `DO NOTHING` blocks explicit retry
after exhaustion; delete-then-insert loses the job id/history and adds a race between callers;
unconditional update can reset an in-flight job's attempts or replay a completed job's side
effect.

**Open discrepancy:** the ticket-04 fake revives done jobs while the PostgreSQL adapter updates
only failed rows; no test covers rescheduling a done job, so which behavior is intended is
unresolved.

