---
name: spec-05-ticket-05
---

# Spec - 05 - Ticket - 05

Manager revisions queue, confirmation with free or fee path, Order In Revision, and deadline
scheduling. Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Manager revisions queue** (`GET /manager/revisions` in `src/app/server.ts`): requires a
  Manager session and lists only Submitted and Confirmed Revision Requests with an Order detail
  link, content indicator for text and/or `.docx` file name, fee state, registration time, and
  turnaround deadline in Persian digits, plus a CSRF-protected confirm form for Submitted requests.
  Manager Order detail now lists every Revision Request on the Order with its text, `.docx` file
  name and size, charge kind label, timestamps, and the exact Persian status labels
  `ثبت‌شده`, `تأییدشده`, `انجام‌شده`, and `پس‌گرفته‌شده`.
- **Confirmation route** (`POST /manager/revisions/:revisionId/confirm`): session- and
  CSRF-protected with Persian errors, rejecting missing/mismatched CSRF tokens with status 400 and
  no side effects. Success answers with a 303 redirect to the revisions queue and a Persian flash
  cookie; unknown requests return a Persian 404; stale confirmations of non-Submitted requests and
  Order transition failures return Persian 409 explanations with no state changes.
- **Free confirmation path** (`Revisions.confirmFree` and `Operations.confirmRevision` inside one
  UnitOfWork transaction): confirmation requires a Submitted request and re-evaluates eligibility
  against the current Clock, the inclusive Revision Window end from the earliest released
  Deliverable, and the Order's unspent Free Revision Entitlement. The entitlement is spent
  conditionally only when still empty, and on success the request is set to `confirmed` with
  `chargeKind: "free"`, confirmation time, and a four-day
  (`4 × 24 × 60 × 60 × 1000` ms) turnaround deadline. The Order moves Delivered → In Revision
  through guarded `Orders.enterRevision` (`updateIfState`), and `revision.deadline_due` is
  scheduled at the deadline with dedupe key `revision:<requestId>:deadline`, `maxAttempts: 5`,
  and `backoffMs: 60_000`. Concurrent confirmations spend the entitlement and transition the Order
  only once; scheduling failure rolls back all changes.
- **Fee confirmation path**: a free-eligible request confirmed after the window closes or after
  another free spend, a request already marked `feeRequired`, a missing first-delivered anchor,
  or an entitlement spend race falls through in the same transaction to the fee path. It sets
  `feeRequired: true` when false, ensures the Revision Fee invoice, and enqueues its deduped
  payment message. Without an applied unrefunded Revision Fee Payment for the request it rejects
  with `REVISION_FEE_UNPAID` and Persian copy while leaving the request Submitted and the Order
  Delivered (the fee-required state, invoice, and payment message commit so the Manager can retry
  after payment). With a valid payment it records `chargeKind: "fee"`, Confirmed status,
  timestamps and four-day deadline, Order Delivered → In Revision transition, and the
  `revision.deadline_due` job atomically. Refunded fees do not satisfy the gate and a fresh
  unrefunded payment succeeds afterward.
- **In Revision Active Order slot**: `Orders.enterRevision` moves the Order to `in_revision`, which
  no longer occupies the Customer's Active Order slot, so the Customer can start a new Order while
  the revision is active and a Delivered Order can still be confirmed even when another Active
  Order exists.
- **Tests** (`tests/tdd/spec-05-ticket-05-harness.ts` and
  `tests/tdd/spec-05-ticket-05-test-01..05.ts`) cover queue and detail rendering, session and CSRF
  form behavior, stale statuses and missing requests, free and fee confirmation paths, exact
  inclusive window boundary re-evaluation, entitlement spend only at confirmation, single spend
  and transition under concurrency, deadline scheduling and rollback, `REVISION_FEE_UNPAID`
  retry after payment, refunded fee re-blocking, and Active Order slot exclusion.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-05-test-*.ts` — 5 test files, 21 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- In-transaction free eligibility re-check with fall-through to the fee path and deferred
  `REVISION_FEE_UNPAID` after committing fee setup are recorded in `dev/why/revisions.md`,
  indexed in `dev/why/index.md`.
- Commits: `cf20127` (red tests), `dc113a0` (implementation), and `26cd20f` (rationale).
