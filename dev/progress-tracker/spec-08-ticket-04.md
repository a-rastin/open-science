---
name: spec-08-ticket-04
---

# Spec - 08 - Ticket - 04

Recover a missing Deposit link without changing the Draft quote. Status: complete; every
acceptance criterion in the ticket is covered by the operations, Payments, and scheduler tests.

## Delivered

- **Committed Deposit work** (`src/app/operations/index.ts`): `chooseRush` now commits the
  Rush update, the conversation step, and one `invoice.ensure` job in a single Unit of Work,
  using stable dedupe key `invoice:<purpose>:<targetId>:ensure` and a stable invoice UUID with
  `os:invoice:<invoiceId>` payload. The link request is attempted immediately only after
  commit; a failed commit rolls back the frozen Draft, the job, and any external call. The
  Order-detail `resendDepositPayment` path schedules the same ensure work with a fresh
  `resend` message key and attempts immediately.
- **Frozen eligibility and reuse** (`src/app/operations/index.ts`): `runInvoiceEnsure` reads a
  complete Draft and an unapplied Deposit through Orders and `scope.payments`, taking the frozen
  `depositStars` rather than live Pricing. It reuses an existing invoice for the target,
  rechecks eligibility and the target lock after requesting an XTR `createInvoiceLink` outside
  the transaction, and atomically records or reads the unique winner per purpose and target
  before scheduling its payment message. The link request is skipped when the target already
  exists or the Order is cancelled or settled.
- **Send-time suppression** (`src/app/operations/index.ts`): payment messages produced for a
  Deposit target carry an `invoiceCheck` descriptor, and `telegram.send_message` jobs recheck
  Deposit eligibility before calling the Gateway, discarding the descriptor from the outgoing
  message and treating an ineligible target as a completed suppression. Cancellation or
  settlement while the link is being created or a message is waiting suppresses obsolete
  invoice and message work; cancellation or settlement before the link request leaves no new
  invoice.
- **Coalescing, retry, and explicit resend** (`src/app/operations/index.ts`,
  `src/app/adapters/postgres.ts`, `src/app/runtime.ts`): `invoice.ensure` jobs use eight
  attempts with exponential backoff from five seconds honoring Telegram `retry_after`, and an
  exhausted job ends `failed` without an invoice or message. `scheduleJob` revives a failed
  job under the same dedupe key so an explicit retry can start a fresh budget, while pending
  or running duplicates coalesce without resetting attempts. Suppressed messages complete as
  `done`. The runtime registers the `invoice.ensure` job kind, and a deliberate Order-detail
  resend uses a fresh message key without creating another invoice.
- **Payments repository atomicity** (`src/modules/payments/index.ts`,
  `src/app/adapters/postgres.ts`): added `createInvoiceIfAbsent` and
  `getInvoiceForTargetForUpdate` to `Payments`, with optional
  `insertInvoiceOrGetExisting` and `findInvoiceForTargetForUpdate` repository capabilities
  and fallbacks so earlier fakes stay compatible. The PostgreSQL adapter implements the atomic
  insert with `INSERT ... ON CONFLICT DO NOTHING RETURNING`, resolves an existing target or
  payload winner, and reads targets with `SELECT ... FOR UPDATE`. The exported synchronous
  `requestDepositPayment` path remains for earlier spec-02/spec-03 tests.
- **Tests** (`tests/tdd/spec-08-ticket-04-harness.ts` and
  `spec-08-ticket-04-test-01..06.ts`): cover committed job and rollback, lost reply with a
  restart and no Pricing pointer, racing workers with one winning invoice and no losing link,
  cancellation and settlement suppression, coalescing and eight-attempt/retry-after backoff,
  and explicit retry plus fresh-key resend without duplicate invoices.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-04-test-*.ts` — 6 test files, 10 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Live PostgreSQL locking and the manual release checks in spec-08 remain operator checks;
  concurrency is exercised through the transactional fake repository and scheduler.
- Rationale for optional repository methods, send-time eligibility checks, the retained
  synchronous `requestDepositPayment`, and failed-job revival is recorded in
  `dev/why/payments.md`, `dev/why/scheduling.md`, `dev/why/notifications.md`, and
  `dev/why/index.md`.
- Commits: `c37e6bd` (red tests), `3ff40cf` (implementation), and `8ca5964` (rationale).
