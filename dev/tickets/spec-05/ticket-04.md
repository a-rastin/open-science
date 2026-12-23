---
name: ticket-04
---

# 04: Idempotent Revision Fee settlement and applied or unattached recording

What to build: Handling a Telegram successful payment observation for a Revision Fee deduplicates by Telegram payment charge id, so a repeated observation returns the existing Payment and changes nothing. A new observation records a Payment with purpose `revision_fee`, observed amount, request and Order reference when resolved, Telegram payment identifiers, payer Telegram user id, and paid time. When the invoice targets a Revision Request that is still Submitted with `fee_required` true, the observed amount equals 100 Stars, currency is `XTR`, and no applied unrefunded Revision Fee Payment exists for the request, one transaction records the Payment and marks it applied, then replies in Persian that the Revision Fee is recorded and the request awaits Manager confirmation. A successful payment observed for a request that is no longer Submitted, no longer requires a fee, mismatches amount or currency, or targets an already fee-applied request is still recorded for honesty but remains unattached with no lifecycle effect and is logged as an anomaly for Manager handling; an observation matching no invoice or request is logged and ignored. Withdrawing a request that already has a paid fee leaves the Payment recorded and unrefunded for the Manager to refund separately. A refunded Revision Fee Payment no longer counts as applied unrefunded for the confirmation gate. Repeated observations create no duplicate Payment or applied marker.

**Blocked by:** Ticket 02 (Revision Fee invoice, payment message, and Customer pay action)

**Status:** ready-for-agent

- [ ] Successful payment observations are idempotent by Telegram payment charge id; a repeated charge returns the existing Payment and creates no duplicate Payment or applied marker.
- [ ] A valid Revision Fee payment for a Submitted fee-required request records purpose `revision_fee`, amount, request/Order reference, Telegram identifiers, and paid time, marks the Payment applied in one transaction, and replies in Persian that the fee is recorded and the request awaits Manager confirmation.
- [ ] Late, duplicate, non-applicable, or amount/currency-mismatched payments are recorded unattached with no Revision Request, Order, or job lifecycle change and logged as anomalies; observations matching no invoice or request are logged and ignored.
- [ ] Withdrawal after fee payment leaves the Payment recorded and unrefunded; a refunded Revision Fee Payment no longer satisfies applied unrefunded checks, and repeated observations have no extra effect.
- [ ] Tests with fakes cover charge-id dedupe, applied recording and Persian reply, unattached late and mismatched cases, withdrawal after payment, refunded fee exclusion, unknown payload logging, and rollback preserving consistency.
