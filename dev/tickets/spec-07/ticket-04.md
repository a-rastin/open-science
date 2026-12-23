---
name: ticket-04
---

# 04: Startup temporary-file cleanup, scheduler recovery, and graceful shutdown

**What to build:** On boot, after configuration validation, the app removes stale temporary upload files under the configured `TEMP_DIR` using an injected file-operations seam without touching unrelated files or durable data, then starts accepting requests and starts the scheduler. The scheduler acquires the single-instance PostgreSQL session advisory lock, reclaims stale `running` jobs whose lease expired, resumes pending work, and ensures the daily `maintenance.cleanup` schedule is in place. Graceful shutdown stops accepting HTTP requests, finishes in-flight requests within a bound, stops claiming jobs, waits boundedly for the active job, releases the advisory lock, and closes the database pool; restarts leave durable state, sessions, challenges, and jobs intact and a second worker cannot claim jobs while the lock is held. Tests at the startup/shutdown seams with temporary directories and fake scheduler/database seams verify stale temporary-file removal while preserving unrelated files, no deletion of durable data, stale-job reclamation, single-instance lock exclusion, bounded drain of the active job, lock release, and pool closure; scheduler recovery and shutdown behavior reuse the spec-01 fakes and tests rather than introducing a parallel scheduler.

**Blocked by:** Ticket 01 (Complete configuration contract, `.env.example`, and fail-fast validation) and Ticket 03 (Daily `maintenance.cleanup` job scheduling, retention, and idempotent cleanup)

**Status:** ready-for-agent

- [ ] Startup removes stale files under `TEMP_DIR` without touching unrelated files or durable data.
- [ ] Scheduler boot acquires the single-instance advisory lock, reclaims stale running jobs whose lease expired, resumes pending work, and ensures daily cleanup scheduling.
- [ ] Graceful shutdown stops accepting requests, drains in-flight work within a bound, stops claiming, waits boundedly for the active job, releases the lock, and closes the pool.
- [ ] Tests verify temporary-file cleanup, restart/reclaim/lock behavior, bounded shutdown, and durable-state survival using injected seams and the existing spec-01 fakes.
