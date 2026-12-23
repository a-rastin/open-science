---
name: spec-03-ticket-06
---

# Spec - 03 - Ticket - 06

Deadline job handler, missed-Deadline marker, and overdue visibility. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Ordering** (`src/modules/ordering/index.ts`) adds `Orders.markDeadlineMissed(orderId)`:
  - Re-reads the Order and records `deadlineMissedAt` from the injected Clock only when the
    marker is unset, the state is In Progress or Awaiting Final Payment, `deadlineAt` exists,
    and the Clock is at or after `deadlineAt`; before the Deadline, on Delivered, In Revision,
    or Cancelled Orders, or with no Deadline it returns without writing, and a missing Order
    throws `ORDER_NOT_FOUND`.
  - Preserves the first recorded miss on re-runs and changes only `deadlineMissedAt` and
    `updatedAt`, using optional `updateIfState` to reject a concurrent state change with
    `INVALID_STATE_TRANSITION` and falling back to an unconditional update when absent.
  - `isOrderOverdue` keeps a recorded missed marker visible after later lifecycle changes and
    otherwise derives overdue only strictly after `deadlineAt` for In Progress and Awaiting
    Final Payment Orders, so exactly-at Deadline is not derived overdue.
- **Operations** (`src/app/operations/index.ts`):
  - `acceptOrder` schedules `order.deadline_due` with the `order:<orderId>:deadline` dedupe
    key, `{ orderId }` payload, `maxAttempts: 5`, and `backoffMs: 60_000`; both retry fields
    stay optional on `OperationsScope.scheduler.schedule` so earlier message jobs keep the
    adapter's defaults.
  - `handleDeadlineDue(orderId)` runs `Orders.markDeadlineMissed` inside one UnitOfWork scope,
    so a due run records at most one marker and triggers no automatic cancellation, refund, or
    Customer notification.
- **Dashboard visibility** (`src/app/server.ts`): the Manager Orders list and detail render the
  `مهلت گذشته` overdue marker through `isOrderOverdue`, so a persisted missed marker remains
  visible after the Order leaves eligible states and Clock-derived overdue follows the
  just-before, exactly-at, and just-after Deadline boundaries.

## Verification

- `npx vitest run` — 282 tests pass across 44 test files; the 25 tests in
  `tests/tdd/spec-03-ticket-06-test-01..04.ts` cover due-time and state eligibility, idempotent
  re-runs, handler no-ops and re-reads, dedupe and five-attempt one-minute retry/backoff through
  the scheduler seam, missed-marker persistence, and overdue display boundaries with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Deadline retry policy, optional conditional updates, and missed-marker side-effect boundary
  rationale is recorded in `dev/why/ordering.md` and indexed in `dev/why/index.md`.
- Commits: `6423089` (red tests), `8eb1313` (deadline handler and missed marker), and
  `4c5d8ef` (Deadline rationale).
