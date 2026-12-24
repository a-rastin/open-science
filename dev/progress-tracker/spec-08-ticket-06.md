---
name: spec-08-ticket-06
---

# Spec - 08 - Ticket - 06

Send the frozen Final Payment action at first readiness. Status: complete; every acceptance
criterion in the ticket is covered by the operations, payments, and webhook tests.

## Delivered

- **First readiness with shared `invoice.ensure`** (`src/app/operations/index.ts`):
  `uploadDeliverable`'s In Progress branch now registers the Deliverable version and moves the
  Order to Awaiting Final Payment, then commits one `invoice.ensure` job with dedupe key
  `invoice:final_payment:<orderId>:ensure` and the eight-attempt/five-second policy inside the
  same transaction. A scheduling failure rolls back the version, Order transition, and job
  before any Gateway call. The ensure payload reuses a widened `InvoiceEnsurePayload` carrying
  `purpose`, generated `invoiceId`, `chatId`, `messageKey`, and an optional
  `readyNotice` flag.
- **Attempt after commit and combined ready notice** (`src/app/operations/index.ts`,
  `src/modules/notifications/index.ts`): first readiness schedules `order:<orderId>:ready`
  with `readyNotice: true` and `attemptInvoiceEnsure(..., { rethrow: true })` runs only after
  commit, so a link or invoice-insert failure keeps readiness committed and the pending ensure
  job recovers on retry while the upload still rejects. `runInvoiceEnsure` builds and
  schedules the single combined message from `readyNotice(invoice)` — `پروپوزال شما آماده
  است!` plus the frozen Final Payment amount and `پرداخت تسویه` `url` button — so no separate
  early notice exists and the first message is the notice and payment action together. Final
  Payment message jobs schedule at `max(clock.now(), parent.runAt)` with no offset and the same
  eight-attempt policy.
- **Frozen second half without live Pricing** (`src/app/operations/index.ts`):
  `invoiceTargetEligible` now serves both Deposit and Final Payment; for Final Payment it
  requires an existing Order in `awaiting_final_payment` with non-null frozen
  `finalPaymentStars` and no applied unrefunded Final Payment, and returns that stored
  `finalPaymentStars` as the invoice amount. Link creation requests `XTR` for the stored
  475-Star half outside the transaction, then inserts or reads the unique winning invoice under
  lock through `createInvoiceIfAbsent`/`getInvoiceForTargetForUpdate`. The earlier
  `ensureFinalPaymentInvoice` helper was removed.
- **Reuse, replacement, eligibility, and races** (`src/app/operations/index.ts`): an existing
  Final Payment invoice is reused with no second `createInvoiceLink` call and its ready notice
  and payment action still scheduled under the stable key. A replacement upload while Awaiting
  Final Payment appends version 2 with `deliveredAt: null` and returns before readiness work,
  adding neither a new obligation nor another notice, invoice, or link. Required Final Payment
  message jobs carry `invoiceCheck: { orderId, invoiceId, purpose: "final_payment" }` and
  `telegram.send_message` rechecks eligibility before calling the Gateway, stripping the check
  and completing as a suppression when the Order is cancelled or settled. Competitive
  `invoice.ensure` workers converge on one winning invoice and never schedule or send the
  losing link.
- **Deliberate Customer retry from My Orders** (`src/app/operations/index.ts`):
  `resendFinalPayment` validates the owning Customer, Order state, and non-null frozen
  `finalPaymentStars`, then schedules the same stable `invoice:final_payment:<orderId>:ensure`
  key with a fresh `invoice:<invoiceId>:resend:<id>` message key and `readyNotice: false`,
  and attempts after commit. It recovers missing invoice work without a Pricing pointer, or
  resends the winning link with the `پرداخت تسویه` action only (no ready notice, no duplicate
  invoice) under a fresh key on every deliberate retry.
- **Tests** (`tests/tdd/spec-08-ticket-06-harness.ts` and
  `spec-08-ticket-06-test-01..04.ts`, plus updated
  `tests/tdd/spec-04-ticket-02-test-02.ts`): cover the committed ensure job, frozen 475-Star
  invoice and combined notice after a base raise to 900, rollback when scheduling fails,
  existing-invoice reuse, replacement-upload no-op, cancellation in flight and after
  settlement suppression, racing workers with one winner and no losing link, My Orders recovery
  without Pricing, repeated fresh-key resends, and the end-to-end 475-Star scenario through
  price raise, lost link reply, replacement Deliverable, restart without current prices, retry,
  and settlement releasing only version 2 with no obsolete notices.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-06-test-*.ts` — 4 test files, 9 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Live PostgreSQL locking and the manual release checks in spec-08 remain operator checks;
  concurrency is exercised through the transactional fake repository, scheduler, and Gateway
  gates.
- Rationale for the combined ready-notice payload with the stable first-readiness key, the
  fresh-key action-only resend, post-commit readiness failure keeping retry work, frozen Final
  Payment eligibility shared with Deposit, and send-time suppression for both purposes is
  recorded in `dev/why/payments.md`, `dev/why/notifications.md`, and
  `dev/why/index.md`.
- The ticket file `dev/tickets/spec-08/ticket-06.md` is left unchanged, matching ticket-04 and
  ticket-05 convention.
- Commits: `12012fe` (red tests), `8b4a9ed` (implementation), and `c6ef090` (rationale).
