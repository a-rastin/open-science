---
name: spec-02-ticket-02
---

# Spec - 02 - Ticket - 02

Deposit invoice, payment message, and pre-checkout answer. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Payments** (`src/modules/payments/index.ts`) owns Deposit invoices: `createInvoice` records an
  invoice for an Order and purpose with amount, currency `XTR` link, payload
  `os:invoice:<invoiceId>`, and creation time; `getInvoiceForTarget`, `findInvoiceByPayload`, and
  `findApplied` read it back. The repository invariant allows at most one invoice per target and
  purpose and requires a unique payload.
- **Deposit request** (`src/app/operations/index.ts`) creates the invoice after the frozen quote is
  shown. It looks up the existing Deposit invoice for the Order first and reuses it without calling
  `createInvoiceLink` again; otherwise it calls the Telegram Gateway for the frozen Deposit amount
  in `XTR` with payload `os:invoice:<invoiceId>` and records the invoice only after a link is
  returned, so a failed gateway call leaves no invoice. The bot then sends a payment message with a
  URL button pointing at the stored invoice link. An incomplete Draft is rejected with
  `ORDER_INCOMPLETE` and a Persian reason and gets no invoice.
- **Pre-checkout** resolves the invoice by payload and accepts only when the invoice exists, the
  querying Telegram user belongs to a chat bound to the invoice's Customer, currency is `XTR`,
  amount matches the invoice, the Order is a complete Draft, and no applied unrefunded Deposit
  exists. Every violation answers `ok=false` with a Persian reason, and handling changes no Order,
  Payment, or invoice state; stale or unknown payloads are rejected without side effects.
- **Display** maps `ORDER_INCOMPLETE`, missing invoice, wrong owner, wrong currency, wrong amount,
  non-payable state, and already-paid Deposit to Persian copy.

## Verification

- `npx vitest run` — 42 tests pass across `tests/tdd/spec-02-ticket-02-test-01..02.ts` (plus the
  earlier specs), covering invoice creation and reuse, payload and target lookup, the payment
  message, `ORDER_INCOMPLETE`, gateway failure, and every pre-checkout acceptance and rejection
  case with no state change.
- `npx tsc --noEmit` — clean.

## Notes

- Invoice-before-link ordering, one-invoice-per-target reuse, and the read-only pre-checkout check
  are recorded in `dev/why/payments.md`.
- Deposit settlement on `successful_payment` and the later Order transitions are out of this
  ticket and belong to later spec-02 tickets.
