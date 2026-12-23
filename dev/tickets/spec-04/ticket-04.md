---
name: ticket-04
---

# 04: Idempotent Final Payment settlement and atomic Deliverable release

What to build: Handling a Telegram successful Final Payment observation deduplicates by Telegram payment charge id, so a repeated observation returns the existing Payment and changes nothing. A new observation records a Payment with purpose `final_payment`, observed amount, Telegram payment identifiers, and paid time. When the invoice matches an Order still Awaiting Final Payment, the observed amount equals the invoice amount, currency is `XTR`, and no applied unrefunded Final Payment exists, one transaction records the Payment, marks it applied, calls Ordering's guarded `recordFinalPayment` to move Awaiting Final Payment → Delivered, marks the current unreleased (latest) Deliverable version delivered with the settlement instant, and enqueues a `telegram.send_document` job with dedupe key `deliver:<orderId>:<version>`; any failure rolls all of it back so nothing is released before an applied Final Payment exists. A charge whose Order no longer expects Final Payment (cancelled, delivered, or already settled) or whose amount or currency mismatches is still recorded for honesty but remains unattached with no lifecycle effect and is logged as an anomaly for Manager handling; an observation matching no invoice is logged and ignored. Repeated observations create no duplicate Payment, release, or delivery job.

**Blocked by:** Ticket 02 (Final Payment invoice, ready notice, and My Orders payment action) and Ticket 03 (Final Payment pre-checkout validation and Persian rejection)

**Status:** ready-for-agent

- [ ] Successful payment observations are idempotent by Telegram charge id; a repeated charge returns the existing Payment and creates no new Payment, applied marker, version release, or job.
- [ ] A matching valid Final Payment in one transaction records and applies the Payment, moves the Order Awaiting Final Payment → Delivered via guarded `recordFinalPayment`, marks the current unreleased Deliverable version delivered, and enqueues `telegram.send_document` with dedupe key `deliver:<orderId>:<version>`; a rollback leaves all state and jobs unchanged.
- [ ] No Deliverable is marked delivered or sent before an applied Final Payment exists, and `recordFinalPayment` rejects illegal source states with `INVALID_STATE_TRANSITION` without side effects.
- [ ] Payments for Orders that no longer accept Final Payment and observations with amount or currency mismatch are recorded unattached with no lifecycle effect and logged as anomalies; observations matching no invoice are logged and ignored.
- [ ] Moving to Delivered frees the Customer's Active Order slot through the existing state rule.
- [ ] Tests with fakes cover dedupe, atomic release, rollback, illegal state guard, unattached and mismatch recording, unknown payload logging, and no delivery before applied settlement.
