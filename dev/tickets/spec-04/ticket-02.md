---
name: ticket-02
---

# 02: Final Payment invoice, ready notice, and My Orders payment action

What to build: The first-upload operation extends its single transaction to ensure the Final Payment invoice exists for the Order and purpose `final_payment`, with amount equal to the frozen Final Payment half in whole Stars, currency `XTR`, and a unique payload `os:invoice:<invoiceId>`; the invoice link is obtained through Telegram Gateway `createInvoiceLink` only when the invoice is missing, and an existing Order/purpose invoice is reused. In that same transaction it enqueues a ready notice message job with dedupe key `order:<orderId>:ready` for the current time, and after commit attempts the notice immediately rather than waiting for the Deadline; an immediate failure leaves the durable job for retry. Notifications composes the Persian ready notice containing `پروپوزال شما آماده است!` and carrying the Final Payment action labeled `پرداخت تسویه` that opens the stored invoice link. The Final Payment payment message with a URL button is sent or resent through durable jobs. In `سفارش‌های من`, an Awaiting Final Payment Order offers `پرداخت تسویه`, which ensures the invoice exists (reusing any existing one) and resends its payment message; stale actions on Orders in other states receive a Persian explanation with no state change. Repeated payment requests reuse the same invoice and repeated ready triggers do not duplicate the notice.

**Blocked by:** Ticket 01 (Manager package upload, validation, Telegram relay, and first Deliverable version)

**Status:** ready-for-agent

- [ ] The Final Payment invoice is unique per Order and purpose `final_payment`, has amount equal to the Order's frozen Final Payment half in whole Stars, currency `XTR`, and a unique `os:invoice:<invoiceId>` payload; creation calls `createInvoiceLink` once when missing and repeated requests reuse the existing invoice.
- [ ] The first valid upload transaction atomically registers the Deliverable version, moves the Order to Awaiting Final Payment, ensures the Final Payment invoice, and enqueues the ready notice job with dedupe key `order:<orderId>:ready`; a transaction failure leaves none of these changes.
- [ ] The ready notice is attempted immediately after commit, contains `پروپوزال شما آماده است!`, carries a `پرداخت تسویه` action pointing at the stored invoice link, is not delayed until the Deadline, remains a durable retryable job on delivery failure, and is deduplicated on repeated triggers.
- [ ] The payment message with a URL button resends the stored Final Payment invoice link; the `سفارش‌های من` `پرداخت تسویه` action is offered only for Awaiting Final Payment Orders, ensures or reuses the invoice, and stale actions receive a Persian explanation without state change.
- [ ] Notifications owns Persian ready-notice wording and action assembly while Payments owns invoice amount/currency/payload and Orders remains the state owner; displayed Stars use Persian digits.
- [ ] Tests with fakes cover invoice creation and reuse for both Degrees, atomic first-upload rollback, ready-notice content and action, immediate attempt plus durable retry and dedupe, payment message resend, stale action rejection, and Persian digit rendering.
