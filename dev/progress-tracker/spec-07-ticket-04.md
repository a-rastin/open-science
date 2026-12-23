---
name: spec-07-ticket-04
---

# Spec - 07 - Ticket - 04

Startup temporary-file cleanup, scheduler recovery, and graceful shutdown.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Application lifecycle** (`src/app/lifecycle.ts`): exports `createAppLifecycle`
  and the `AppLifecycle` seam over injected `FileOperations`,
  `HttpServerLifecycle`, `SchedulerLifecycle`, and `DatabasePoolLifecycle`
  dependencies, with optional HTTP-drain and scheduler-shutdown timeouts (5000 ms
  defaults). `start()` removes every entry under the configured `TEMP_DIR` through
  the file-operations seam (treating a missing directory as empty) before starting the
  HTTP server and then the scheduler, so stale temporary uploads are gone before the
  app accepts requests or claims jobs. `shutdown()` stops accepting HTTP requests,
  drains in-flight HTTP work within the HTTP bound, shuts down the scheduler within the
  scheduler bound, and closes the database pool.
- **Scheduler worker** (`src/modules/scheduling/index.ts`): exports
  `createJobScheduler` and the `JobScheduler` seam over a Clock, store, job
  handlers, optional maintenance scheduler, and optional logger. `start()` acquires
  the single-instance PostgreSQL advisory lock `open-science:job-scheduler` and
  returns `false` without touching jobs when another worker holds it; once acquired it
  reclaims stale `running` jobs whose lease expired and ensures the daily
  `maintenance.cleanup` schedule. `runDue()` claims due `pending` jobs one at a
  time, marks completed jobs `done`, and on failure either reschedules the job after
  its backoff up to `maxAttempts` or marks it `failed` with the last error and
  completion time. `shutdown()` stops claiming new jobs, waits boundedly for the
  active job (5000 ms default), and releases the advisory lock even when the active job
  exceeds the bound.
- **Tests** (`tests/tdd/spec-07-ticket-04-harness.ts` and
  `tests/tdd/spec-07-ticket-04-test-01..05.ts`) cover stale temporary-file removal
  under `TEMP_DIR` without touching unrelated or durable files and cleanup ordering
  before request acceptance and scheduler start, scheduler boot acquiring the lock,
  reclaiming expired leases, resuming pending work, and ensuring daily cleanup,
  durable sessions/challenges/jobs surviving cleanup and restart, a second worker
  being unable to acquire the lock or claim jobs while the first holds it and a fresh
  worker acquiring it after release, bounded scheduler shutdown that stops claiming,
  waits for the active job, releases the lock, and still releases on timeout, and
  application shutdown ordering across HTTP stop, bounded HTTP drain, bounded
  scheduler shutdown, lock release, and pool closure.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-04-test-*.ts` — 5 test files, 10 tests pass.
- `npx tsc --noEmit` — clean.
- Full suite: 133 test files, 674 tests pass.

## Notes

- Startup ensures only the current UTC day's maintenance job, reclaims stale leases
  before claiming, and shuts down with independent HTTP and scheduler bounds; these
  decisions and the scheduler's runtime `jobs` compatibility path used by the
  ticket-04 fake store are recorded in `dev/why/scheduling.md` and indexed in
  `dev/why/index.md`.
- Commits: `fb13ac2` (red tests), `cddec8e` (implementation), and `525c1c2`
  (rationale).
