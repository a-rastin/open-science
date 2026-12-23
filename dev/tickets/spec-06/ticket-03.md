---
name: ticket-03
---

# 03: Refunded Payments excluded from gates, lifecycle separation, and invoice resend

What to build: Payment-gate queries used for Deposit, Final Payment, and Revision Fee consider only Payments that have an applied timestamp and no refunded timestamp, so refunding an applied Payment immediately stops it satisfying its gate while keeping the refunded Payment visible on Order and revision surfaces for audit. Refunding an applied Revision Fee makes a later Manager confirmation reject with `REVISION_FEE_UNPAID`, leave the message unpaid and the request Submitted, and re-send the fee payment message; a new successful Revision Fee payment after the refund is recorded and applied for the same Revision Request, is permitted because the refunded applied Payment no longer occupies the one-applied-unrefunded slot, and then satisfies confirmation. Refunding an applied Final Payment or Deposit does not change Order state, and cancelling an Order never refunds Payments automatically; cancellation and refund remain independent Manager actions. Customer-facing payment actions for Deposit, Final Payment, and Revision Fee resend the stored invoice or ensure it first without creating a duplicate invoice or Payment row, and after a fee refund the same Revision Fee invoice/message is reused until a new successful payment creates a new Payment. Refunded and unattached Payments stay on their Order or Revision for audit and are never deleted.

**Blocked by:** Ticket 01 (Payment read model, anomaly visibility, and Manager Payment surfaces) and Ticket 02 (Explicit Manager refund action through Telegram Stars with atomic same-row recording)

**Status:** ready-for-agent

- [ ] Deposit, Final Payment, and Revision Fee gate queries accept only Payments with an applied timestamp and no refunded timestamp, while refunded Payments remain visible for audit.
- [ ] Refunding an applied Revision Fee makes confirmation fail with `REVISION_FEE_UNPAID`, keeps the request Submitted, and re-sends the fee message; a replacement successful fee payment is applied and then satisfies confirmation.
- [ ] A new applied payment is allowed after refunding an earlier applied payment for the same target because the refunded one no longer occupies the applied-unrefunded uniqueness slot.
- [ ] Refunding applied Deposit or Final Payment leaves Order lifecycle state unchanged, and cancelling an Order refunds nothing automatically.
- [ ] Bot payment actions for Deposit, Final Payment, and Revision Fee resend or ensure the existing invoice without duplicate invoices or Payment rows, reusing the same Revision Fee invoice/message after a refund.
- [ ] Refunded, unattached, and applied Payments remain listed on their Order or Revision surfaces and are never deleted.
- [ ] Tests with fakes cover gate exclusion of refunded Payments, `REVISION_FEE_UNPAID` confirmation rejection and fee-message resend, re-payment after refund, deposit/final-payment state preservation, cancellation without refund, invoice reuse without duplicate rows, and audit visibility.
