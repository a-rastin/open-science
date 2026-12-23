---
name: spec-04-ticket-04
---

# Spec - 04 - Ticket - 04

Idempotent Final Payment settlement and atomic Deliverable release. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Orders** (`src/modules/ordering/index.ts`): adds `Orders.recordFinalPayment`, which moves an
  Order from Awaiting Final Payment to Delivered with the Clock's settlement instant as
  `updatedAt`, rejects an unknown Order with `ORDER_NOT_FOUND` and every other source state with
  `INVALID_STATE_TRANSITION` and a Persian message, and uses `updateIfState` when the repository
  supplies it so a lost race rejects without overwriting the newer state.
- **Operations** (`src/app/operations/index.ts`): `handleSuccessfulPayment` records a new
  successful payment first and returns early when `recordSuccessfulPayment` reports a duplicate
  Telegram charge id, so repeated observations create no Payment, applied marker, version release,
  or delivery job. For a Final Payment invoice, after the existing amount/currency check, a
  non-Awaiting Final Payment Order or an already applied unrefunded Final Payment is recorded
  unattached, logged as a `payment_anomaly`, and left without lifecycle effect; an observation
  matching no invoice is logged and ignored. A valid Final Payment settles inside the existing
  UnitOfWork transaction by marking the Payment applied, calling `Orders.recordFinalPayment`,
  marking `Deliverables.currentVersion(orderId)` — the latest unreleased version — delivered at
  the settlement instant, and scheduling a `telegram.send_document` job with dedupe key
  `deliver:<orderId>:<version>` at `clock.now()` and the shared message retry policy; a missing
  Deliverable version throws `DELIVERABLE_NOT_FOUND` so the transaction rolls back instead of
  recording an unattached Payment, and any scheduling, guard, or write failure rolls back the
  Payment, applied marker, Order transition, release, and job together.
- **Tests** (`tests/tdd/spec-04-ticket-04-harness.ts` and
  `tests/tdd/spec-04-ticket-04-test-01..04.ts`) cover the guarded transition and lost-race
  rejection, valid settlement with the latest version released and delivery job enqueued,
  idempotent repeated charge ids, release of the Active Order slot, refunded earlier Final
  Payment replacement, rollback on scheduling/transition/release failure, no release on
  pre-checkout approval alone, unattached recording for non-payable Orders, already-applied Final
  Payments, amount/currency mismatch, and unknown payload logging with fakes.

## Verification

- `npx vitest run` — 382 tests pass across 62 test files; the 25 tests in
  `tests/tdd/spec-04-ticket-04-test-01..04.ts` cover Final Payment settlement, release atomicity,
  guards, and anomalies with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Atomic settlement and versioned release, guarded `recordFinalPayment`, and delivery-job retry
  fields are recorded in `dev/why/payments.md` and `dev/why/ordering.md`, indexed in
  `dev/why/index.md`.
- Commits: `f80f04c` (red tests), `fd8cc87` (implementation), and `cddb4d8` (rationale).
