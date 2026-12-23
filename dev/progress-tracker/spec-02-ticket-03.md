---
name: spec-02-ticket-03
---

# Spec - 02 - Ticket - 03

Idempotent Deposit settlement to Awaiting Acceptance. Status: complete; every acceptance criterion
in the ticket is covered by tests.

## Delivered

- **Payments** (`src/modules/payments/index.ts`) records successful payments through
  `recordSuccessfulPayment`: the first observation of a `telegramPaymentChargeId` creates an
  unattached Payment with Order and purpose, amount, Telegram identifiers, and paid time, while a
  repeated charge id returns the existing Payment and changes nothing. `markApplied` sets
  `appliedAt` from the Clock, and the repository invariant allows one applied unrefunded Payment
  per Order and purpose while keeping extra unattached Payments allowed. `listForOrder` reads all
  Payments for an Order.
- **Orders** (`src/modules/ordering/index.ts`) adds `recordDepositSettled`, which moves only a
  complete Draft to Awaiting Acceptance while preserving draft details, frozen quote, and the
  Active Order slot. It rejects a missing Order with `ORDER_NOT_FOUND`, a non-Draft state with
  `INVALID_STATE_TRANSITION`, and an incomplete Draft with `ORDER_INCOMPLETE`.
- **Settlement** (`src/app/operations/index.ts`) handles `successful_payment` inside one
  UnitOfWork: it resolves the invoice by payload, records the Payment, deduplicates by charge id as
  an early no-op, then in the same transaction marks the Payment applied, advances the Order to
  Awaiting Acceptance, and enqueues the Customer confirmation message with a stable dedupe key. Any
  failure rolls back the Payment, transition, and job so redelivery can complete settlement.
- **Anomalies** are recorded unattached with no lifecycle effect and logged: mismatched currency or
  amount, a non-Deposit invoice, an Order that is not a complete Draft (including cancelled or
  already settled), or a complete Draft with an already applied unrefunded Deposit. A payload
  matching no invoice is logged and ignored without creating a Payment.

## Verification

- `npx vitest run` — 73 tests pass across 8 test files; the 31 tests in
  `tests/tdd/spec-02-ticket-03-test-01..03.ts` cover Payment recording and invariants, Order
  settlement guards, deduplication, atomic rollback on enqueue or Order failure, unattached
  anomalies, unknown payloads, and the refunded-Deposit re-settlement path with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Settlement atomicity, charge-id deduplication, and keeping unsettleable payments unattached for
  Manager refund are recorded in `dev/why/payments.md`.
- The Manager review, deadline, and later Order lifecycle beyond Awaiting Acceptance are out of this
  ticket and belong to later specs.
