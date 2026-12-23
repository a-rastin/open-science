---
name: ticket-03
---

# 03: Daily `maintenance.cleanup` job scheduling, retention, and idempotent cleanup

**What to build:** The Job Scheduler ensures one `maintenance.cleanup` job per UTC day with dedupe key `maintenance:<UTC date>`, rescheduling the next day's occurrence idempotently on startup and after completion, with at most three attempts. The handler uses the injected Clock to delete expired Manager login challenges and expired Manager sessions, and deletes `done` and `failed` job rows older than the 30-day retention period while leaving all `pending` and `running` jobs untouched regardless of age. Repeated execution and retries are harmless and idempotent. A failure leaves the day's job eligible for retry up to the attempt limit and never skips scheduling the next day's occurrence. Tests with a deterministic Clock and fake repositories cover expired challenge and session selection, the 30-day retention boundary (recent kept, older removed), pending/running preservation, repeated idempotent execution, retry and maximum-attempt behavior through the scheduler seam, and daily dedupe-key scheduling and rescheduling across restarts and UTC day rollover.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The scheduler ensures one `maintenance.cleanup` job per UTC day with dedupe key `maintenance:<UTC date>` and up to three attempts, including on startup and completion.
- [ ] The cleanup handler deletes expired login challenges and sessions based on the injected Clock.
- [ ] The cleanup handler deletes `done` and `failed` jobs older than 30 days while leaving pending and running jobs untouched.
- [ ] Repeated execution and retries are idempotent, and tests cover selection, retention boundaries, retry exhaustion, and schedule rescheduling.
