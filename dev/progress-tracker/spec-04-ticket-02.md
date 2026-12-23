---
name: spec-04-ticket-02
---

# Spec - 04 - Ticket - 02

Final Payment invoice, ready notice, and My Orders payment action. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Payments** (`src/modules/payments/index.ts`): adds shared `ensureInvoice`, `invoicePayload`,
  and `INVOICE_CURRENCY = "XTR"`; `ensureInvoice` returns the existing invoice for the target
  Order/purpose or creates one with a unique `os:invoice:<invoiceId>` payload through
  `createInvoiceLink` and records it only after a link is returned. Deposit invoice creation now
  uses the same helper.
- **Notifications** (`src/modules/notifications/index.ts`): owns Persian message wording and
  `toPersianDigits`, exporting `readyNotice` (contains `پروپوزال شما آماده است!` and a
  `پرداخت تسویه` URL button pointing at the stored invoice link), `finalPaymentMessage`, and
  the shared `TelegramButton`, `ReplyMarkup`, and `OutgoingMessage` types.
- **Operations** (`src/app/operations/index.ts`):
  - `uploadDeliverable` extends its UnitOfWork transaction to ensure the Final Payment invoice
    for the Order's frozen `finalPaymentStars`, resolve the Customer chat, and enqueue a
    `telegram.send_message` job with dedupe key `order:<orderId>:ready`, `runAt: clock.now()`,
    `maxAttempts: 8`, and `backoffMs: 5_000`; after commit it attempts the ready notice
    immediately, logging and swallowing failures so the durable job remains for retry. Any
    invoice, scheduling, or guard failure rolls back the version, transition, invoice, and job.
  - `resendFinalPayment` handles `order:final:<orderId>` from `سفارش‌های من`, rejects
    Orders not in Awaiting Final Payment with the Persian stale-callback message and no side
    effects, ensures or reuses the invoice, schedules `invoice:<invoiceId>:send`, and attempts
    the payment message immediately.
  - `handleJob` dispatches due `telegram.send_message` jobs to the Gateway; the My Orders
    keyboard offers `پرداخت تسویه` only for Awaiting Final Payment Orders.
- **Tests** (`tests/tdd/spec-04-ticket-02-test-01..04.ts`) cover invoice creation and reuse for
  both Degrees, separation from Deposit invoices, atomic rollback of version/transition/invoice/
  job, ready-notice content, immediate attempt plus durable retry and dedupe, payment message
  resend, stale action rejection, and Persian digit rendering with fakes.

## Verification

- `npx vitest run` — 334 tests pass across 54 test files; the 15 tests in
  `tests/tdd/spec-04-ticket-02-test-01..04.ts` cover the Final Payment invoice, first-upload
  atomicity, ready notice, and My Orders action.
- `npx tsc --noEmit` — clean.

## Notes

- Shared invoice helper, ready-notice scheduling, optional chat lookup, and the open
  immediate-send completion question are recorded in `dev/why/notifications.md`,
  `dev/why/payments.md`, and `dev/why/ordering.md`, indexed in `dev/why/index.md`.
- Commits: `1638e74` (red tests), `2187e02` (implementation), and `a497ca2` (rationale).
