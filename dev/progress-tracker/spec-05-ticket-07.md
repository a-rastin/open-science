---
name: spec-05-ticket-07
---

# Spec - 05 - Ticket - 07

Revision deadline due job, persisted missed marker, and overdue dashboard visibility. Status:
complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Deadline job handling** (`Operations.handleJob`): `revision.deadline_due` jobs validate
  their `revisionRequestId` payload, resolve the configured Revisions module, and run
  `Revisions.markDeadlineMissed` inside one UnitOfWork, throwing only for a missing payload,
  missing request, or unavailable Revisions wiring.
- **Confirmed-scoped missed marker** (`Revisions.markDeadlineMissed`): re-reads the request and
  sets `deadlineMissedAt` to the execution Clock time only when the request is still Confirmed,
  has no existing marker, has a non-null turnaround deadline, and the Clock is at or after that
  deadline. The write goes through `updateIfStatus(next, "confirmed")` and returns `null` on any
  guard miss or lost race, so a request Fulfilled or otherwise no longer Confirmed before the due
  instant receives no missed marker.
- **No automatic side effects**: marking a missed revision deadline changes no Revision status,
  Order state, Payment, or outbound message and triggers no automatic rejection, cancellation,
  refund, or notification.
- **Retries and backoff**: the `revision:<requestId>:deadline` job carries its five-attempt,
  one-minute-backoff scheduling from confirmation; transient failures retry with that backoff,
  exhaust after five attempts leaving the marker unset, and re-evaluate the Confirmed guard on
  each retry.
- **Overdue visibility** (`isRevisionOverdue`): the `GET /manager/revisions` queue and Manager
  Order detail render `مهلت بازنگری گذشته` for a Confirmed Revision Request when the current Clock
  is strictly past `turnaroundDeadlineAt` or when `deadlineMissedAt` is persisted. The exact
  deadline instant is not overdue, a persisted marker remains visible while Confirmed, and
  Fulfilled, Withdrawn, or Submitted requests are not shown as overdue.
- **Tests** (`tests/tdd/spec-05-ticket-07-harness.ts` and
  `tests/tdd/spec-05-ticket-07-test-01..03.ts`) cover job scheduling payload, dedupe key,
  attempts, and backoff; missed marking at and after the due instant only while Confirmed; no
  automatic side effects; retry and attempt exhaustion behavior; guard re-check on retry; overdue
  boundary derivation with the exact deadline instant not overdue; and persisted marker display
  in both the revisions queue and Order detail.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-07-test-*.ts` — 3 test files, 12 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Confirmed-scoped deadline marking, silent stale-job completion, and overdue visibility that
  stops once a request leaves Confirmed are recorded in `dev/why/revisions.md`, indexed in
  `dev/why/index.md`.
- Commits: `06bc054` (red tests), `01ede3b` (implementation), and `2841461` (rationale).
