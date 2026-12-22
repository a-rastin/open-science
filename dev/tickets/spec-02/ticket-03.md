---
name: ticket-03
---

# 03: Idempotent Deposit settlement to Awaiting Acceptance

What to build: When a Telegram successful payment is observed, the settlement operation records a Payment with purpose, amount, Telegram identifiers, and paid time, deduplicated by Telegram charge id so a repeated observation returns the existing Payment and changes nothing. When the observation matches its invoice, the amount and currency match, and the Order still accepts the Deposit (complete Draft with no applied unrefunded Deposit), one transaction records the Payment, marks it applied, advances the Order from Draft to Awaiting Acceptance, and enqueues the Customer confirmation message; any failure rolls all of it back. When the Order no longer accepts the Deposit (not Draft, cancelled, or already settled) or the observed amount or currency does not match the invoice, the charge is still recorded as a Payment for the Order and purpose for honesty but remains unattached with no lifecycle effect and is logged as an anomaly for Manager refund. A successful payment whose payload matches no invoice is logged and ignored with no side effect. Applied unrefunded Payments are unique per Order and purpose while unapplied or extra Payments remain allowed.

**Blocked by:** Ticket 01 (Shop entry, declaration, Draft intake, and Pricing quote) and Ticket 02 (Deposit invoice, payment message, and pre-checkout answer)

**Status:** ready-for-agent

- A successful payment with a matching complete Draft records a Payment and moves the Order to Awaiting Acceptance in one transaction with the Payment marked applied and the Customer confirmation enqueued; a failure in any step rolls back the Payment, the transition, and the job.
- Re-delivering the same Telegram charge id returns the existing Payment and changes nothing; the applied unrefunded Payment uniqueness per Order and purpose is enforced alongside allowed unattached extras.
- A successful payment with mismatched amount or currency is recorded unattached for the Order and purpose, logged as an anomaly, and does not advance the Order.
- A successful payment for an Order that no longer expects the Deposit is recorded unattached with no lifecycle effect and logged; a payload matching no invoice is logged and ignored with no Payment.
- Tests cover idempotency, atomic settlement with rollback, unattached anomalies, unknown payloads, and the guard rules through the application operation with fakes.
