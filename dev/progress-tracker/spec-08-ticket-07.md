---
name: spec-08-ticket-07
---

# Spec - 08 - Ticket - 07

Freeze the Revision Fee when payment first becomes necessary. Status: complete; every
acceptance criterion in the ticket is covered by the revisions, operations, and webhook tests.

## Delivered

- **Unpriced free eligibility and frozen first assessment** (`src/modules/revisions/index.ts`,
  `src/modules/ordering/index.ts`): `Revisions.submit` evaluates `feeRequiredAt` against the
  Clock and first-release anchor, and only a chargeable submission calls
  `Pricing.assessRevisionFee`, storing `feeRequired: true` with `feeStars` and `feeVersion`
  together. An eligible request stores `feeRequired: false` with both fee fields null; text and
  `.docx` edits, time passing, and free-eligibility checks never assess a fee. At exactly
  30 × 24 hours from first release an unspent Free Revision Entitlement still confirms free,
  spends the entitlement, moves the Order to In Revision, and reads no Pricing events even when
  the pointer is missing.
- **Pointer lock and missing-pointer failure** (`src/modules/ordering/index.ts`,
  `src/app/adapters/postgres.ts`, `src/app/operations/index.ts`): `Pricing.assessRevisionFee`
  takes `lockCurrentForShare` (`SELECT ... FOR SHARE` on `price_current` at READ COMMITTED),
  reads the returned immutable `price_versions` row separately, and returns its
  `revisionFee` and `version`. A missing pointer throws `PRICING_UNAVAILABLE`
  (`قیمت‌ها در دسترس نیستند.`), which the intake path sends as the Persian reply while the new
  request, assessment, and `invoice.ensure` work roll back. The dashboard revision route maps
  `PRICING_UNAVAILABLE` to the same Persian error.
- **Conversation → Order → Revision Request locks** (`src/app/operations/index.ts`,
  `src/modules/revisions/index.ts`, `src/modules/ordering/index.ts`,
  `src/app/adapters/postgres.ts`): `handleRevisionIntakeMessage` locks the chat's conversation,
  then the Order, then resolves or updates the Revision Request; `confirmRevision` locks the
  Order before free or fee confirmation. `Revisions` uses optional
  `lockById`/`lockActiveForOrder` seams (falling back to non-locking reads) across submit,
  edit, withdraw, `markFeeRequired`, `confirmFree`, `confirmFee`, `markDeadlineMissed`, and
  `fulfil`, and the PostgreSQL adapter adds `SELECT ... FOR UPDATE` methods for the Order and
  Revision Request rows. Optional seams keep earlier spec-05/06 fakes compatible.
- **Committed `invoice.ensure` with frozen fee** (`src/app/operations/index.ts`): the
  synchronous `ensureRevisionFeeInvoice` and `scheduleRevisionFeePayment` helpers were replaced
  by `buildRevisionFeeInvoiceEnsurePayload` and the shared `scheduleInvoiceEnsure`, which
  schedules one `invoice.ensure` job under dedupe key
  `invoice:revision_fee:<requestId>:ensure` with the eight-attempt/five-second policy in the
  assessment transaction. The payload carries `purpose: "revision_fee"`, required
  `revisionRequestId`, generated `invoiceId`, `chatId`, and message key
  `invoice:revision_fee:<requestId>:send`. A scheduling failure rolls back the Submitted
  request, assessment, and job before any Telegram call. `attemptInvoiceEnsure` runs only after
  commit (rethrowing on intake and the Customer pay action, swallowing on unpaid confirmation),
  and a failed link or invoice insert keeps the Submitted request, frozen fee, and pending job
  for retry. `runInvoiceEnsure` reads eligibility and the frozen `feeStars` for a
  `revision_fee` target without live Pricing, reuses any existing invoice for the request, and
  schedules the payment message with the frozen amount in Persian digits and its URL button under
  the request-stable key; competitive workers converge on one winning invoice and no losing link.
  The `revision:pay` action now schedules the same ensure key, and payment-message jobs carry
  `invoiceCheck` including `revisionRequestId` so withdrawal or settlement suppresses obsolete
  sends.
- **Frozen amount paid gate and confirmation** (`src/app/operations/index.ts`,
  `src/modules/revisions/index.ts`): `confirmRevision` proceeds only when an applied,
  unrefunded Revision Fee Payment for the request has `amountStars` equal to the request's frozen
  `feeStars`. Otherwise `markFeeRequired` freezes the first assessment, commits the durable
  `invoice.ensure` job, attempts it best-effort after commit, and returns
  `REVISION_FEE_UNPAID` with the exact message `هزینهٔ بازنگری هنوز پرداخت نشده است.` while
  keeping the request Submitted and the Order Delivered with no entitlement spend or turnaround
  job. A matching applied payment confirms with `chargeKind: "fee"`, starts the four-day
  turnaround deadline, moves the Order to In Revision, and schedules one `revision.deadline_due`
  job. The `100`-Star constant was removed; pre-checkout and settlement both require a positive
  integer frozen `feeStars` equal to the stored invoice amount and observed `XTR` total, and
  Revision Fee status text renders the frozen amount. A new chargeable request after withdrawal
  or fulfilment assesses the current price (135 after a 125 → 135 publication), while an existing
  request keeps 125 through edits, a lost link, blocked confirmation, restart, refund, and
  repayment even with no Pricing pointer.
- **Tests** (`tests/tdd/spec-08-ticket-07-harness.ts` and
  `spec-08-ticket-07-test-01..05.ts`, plus updated
  `tests/tdd/spec-05-ticket-01-harness.ts`, `spec-05-ticket-02-test-01.ts`, and
  `spec-05-ticket-02-test-02.ts`): cover exact-boundary free confirmation without Pricing
  events, unassessed free submission through time and text/`.docx` edits, 125-Star assessment
  with a `FOR SHARE` pointer event and committed `invoice.ensure` plus payment action,
  scheduling-failure rollback, `PRICING_UNAVAILABLE` with no committed request or work, blocked
  dashboard confirmation at 409 with committed assessment/invoice and confirmation after payment
  without a pointer, wrong-amount applied Payment rejection, preserved 125 across edits, lost
  link, restart, refund, and repayment with one winning invoice, suppression of obsolete payment
  messages after withdrawal and settlement, and 135-Star assessment for new requests after
  withdrawal or fulfilment.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-07-test-*.ts` — 5 test files, 13 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Live PostgreSQL locking and the manual release checks in spec-08 remain operator checks;
  concurrency is exercised through the transactional fake repository, pointer-event/locking
  fakes, scheduler, and Gateway gates.
- Rationale for unpriced free eligibility, `FOR SHARE` pointer assessment failing closed,
  conversation→Order→Revision Request lock order with optional seams, committed durable
  `invoice.ensure` instead of link-failure rollback, and frozen fee enforcement at confirmation
  and pre-checkout is recorded in `dev/why/revisions.md`, `dev/why/payments.md`,
  `dev/why/notifications.md`, and `dev/why/index.md`.
- The ticket file `dev/tickets/spec-08/ticket-07.md` is left unchanged, matching ticket-04
  through ticket-06 convention.
- Commits: `6ff6efb` (red tests), `cad0972` (implementation), and `d2bae60` (rationale).
