---
name: spec-06
---

# Specification - 06: Payment Oversight and Refunds

## Problem Statement

Payments can be applied to an Order or Revision, or can remain unattached when the target state
changed, an amount/currency mismatched, or a late transfer arrived; the Manager must be able to see
these facts rather than only whether an Order progressed. Refunds are irreversible Telegram Stars
operations, only full-amount, and must be an explicit Manager decision recorded on the same Payment;
cancelling an Order must not silently move money. Refunded applied Payments must also stop satisfying
payment gates so unpaid work cannot proceed on money that was returned.

## Solution

Order and revision surfaces show every Payment for the target with purpose, amount, Telegram charge
identifiers, paid time, and whether it is applied, unattached, or refunded. Unattached and mismatched
Payments are visibly flagged for Manager attention. The Manager can refund an unrefunded Payment from a
CSRF-protected form; the system calls Telegram's Stars refund for the Payment's Telegram user and
charge id, records the refund timestamp on that same Payment only after Telegram accepts, and returns
a Persian success or error. A failed Telegram call records nothing. Refunding changes no Order or
Revision lifecycle state; cancellation and refund stay separate. Payment-gate queries ignore refunded
Payments, so a refunded Revision Fee re-blocks confirmation until a new fee is applied.

## User Stories

1. As the Manager, I want every Payment for an Order or Revision Request listed with its purpose
   (`پیش‌پرداخت`, `تسویه`, or `هزینهٔ بازنگری`), so that I can reconcile money with lifecycle events.
2. As the Manager, I want each Payment to show its whole-Star amount in Persian digits, so that I can
   verify the quote halves or the fixed Revision Fee.
3. As the Manager, I want each Payment to show its Telegram user id, payment charge id, and paid time,
   so that I can reconcile with Telegram and support a Customer inquiry.
4. As the Manager, I want each Payment marked as applied, unattached, or refunded, so that I can tell
   which Payments count toward a gate and which need attention.
5. As the Manager, I want unattached Payments caused by a state change or a late transfer to be
   visible on the Order or Revision with no lifecycle effect, so that I can decide whether to refund.
6. As the Manager, I want Payments recorded because of an amount or currency mismatch to be visible
   unattached and flagged, so that money that should not satisfy a gate is still recoverable.
7. As the shop, I want a successful payment payload that matches no invoice to be logged and ignored,
   so that there is no Order to attach it to and no silent corruption.
8. As the Manager, I want a refund action only on a Payment that is not already refunded, so that the
   same charge cannot be refunded twice.
9. As the Manager, I want the refund form protected by my session and CSRF token, so that another site
   cannot trigger an irreversible refund.
10. As the Manager, I want the refund action to call Telegram's Stars refund with the Payment's
    Telegram user id and payment charge id, so that the money returns through the original channel.
11. As the Manager, I want only a full refund of the Payment amount, so that the system matches
    Telegram's refund semantics and never implies partial refunds.
12. As the Manager, I want a successful refund to record the refund timestamp on the same Payment, so
    that refund is a fact of that Payment rather than a separate entity.
13. As the Manager, I want a failed Telegram refund call to record nothing and show a Persian error, so
    that a non-refunded Payment is not falsely marked refunded.
14. As the Manager, I want concurrent or double-clicked refund attempts to result in at most one
    Telegram refund and one refunded record, so that money is not refunded twice.
15. As the Manager, I want a successful refund to redirect after POST with a Persian flash, so that
    refreshing the page does not repeat the refund.
16. As the Manager, I want a rejected refund action to re-render with a Persian reason and no state
    change, so that I understand why it failed.
17. As the shop, I want refunding an applied Payment to stop it satisfying payment gates, so that a
    refunded Revision Fee blocks confirmation until a new fee is applied.
18. As the shop, I want refunding a Final Payment or Deposit not to change the Order's lifecycle
    state, so that money movement and lifecycle are separate facts.
19. As the Manager, I want cancellation and refund to remain separate actions, so that cancelling an
    Order refunds nothing automatically and refunding does not cancel an Order.
20. As the Manager, I want refunding a Deposit after Awaiting Acceptance to leave the Order as it is,
    so that I choose separately whether to cancel the Order.
21. As the Manager, I want refunding a paid Revision Fee on a Withdrawn request to remain possible, so
    that money from an abandoned request can be returned.
22. As the shop, I want refund recording on a Payment to require Telegram acceptance, so that local
    state never claims a refund Telegram rejected.
23. As the Manager, I want the Order detail page to show the Payment summary and refund actions, so
    that all money facts for that Order are in one place.
24. As the Manager, I want the revisions queue/Order detail to show the Revision Fee payment state, so
    that I can tell why a confirmation is blocked or allowed.
25. As the Manager, I want customer-facing payment messages to remain resendable without creating a new
    invoice, so that payment recovery does not change Payment records.
26. As the shop, I want Payment records append/state-guarded: applied and refunded markers on the same
    row, unique Telegram charge id, and at most one applied unrefunded Payment per Order and purpose
    (and per Revision Request for the fee), so that duplicate money facts are impossible.
27. As the shop, I want refund timestamps recorded only on the same Payment row, never as a separate
    refund record, so that reconciliation stays simple.
28. As the shop, I want Payment facts to remain in the operational audit trail, so that the Manager can
    investigate an Order later without exports.

## Implementation Decisions

- **Modules and ownership.** Payments owns Payment records, purpose labels, applied/refunded markers,
  payment-gate queries filtering unrefunded applied payments, and the refund operation. Manager Console
  renders Payment lists, unattached/mismatch flags, and refund forms/actions on Order and revision
  surfaces; it calls Payments and holds no money rules. Platform supplies UnitOfWork/persistence and
  the Telegram Gateway refund method; Scheduling/Notifications is not involved in refund calls (the
  response matters synchronously).
- **Payment read model.** Payment facts include Order reference, optional Revision Request reference
  (set only for `revision_fee`), purpose (`deposit`, `final_payment`, `revision_fee`), positive
  integer Star amount, unique Telegram payment charge id, provider charge id, Telegram user id, paid
  time, nullable applied time, nullable refunded time, and creation time. The dashboard presents
  purpose labels using the glossary terms, Persian digits, and Jalali dates in `Asia/Tehran`. A
  Payment with an applied time and no refunded time satisfies its gate; a Payment with no applied time
  is unattached/extra and visible for Manager attention; a Payment with a refunded time is refunded.
  Anomalies (state-changed late payment, amount/currency mismatch) are logged at recording time and
  remain visible unattached; an unknown payload is logged and ignored.
- **Refund operation.** Refund is allowed only on a Payment with no refund timestamp. The operation
  makes the Telegram refund call with the Payment's Telegram user id and Telegram payment charge id
  (full amount per Telegram API), and on success sets the refund timestamp on the same Payment row.
  Only the currency/amount semantics of Telegram apply: there is no partial refund and no separate
  refund record. A failed Telegram call records nothing and surfaces a typed error mapped to Persian
  copy. The operation is serialized/guarded so concurrent attempts cannot issue more than one
  Telegram refund or record a second refund; an already-refunded Payment is rejected. The design
  permits the Telegram call with the transaction open because its response determines the recorded
  state.
- **Access and HTTP contract.** Refund is a session-protected, CSRF-protected dashboard form POST
  under `/manager/payments/:paymentId/refund`, responding with 303 redirect-after-post and a Persian
  flash on success, or re-rendering with a Persian error on rejection/failure. Unauthenticated
  requests are refused; forged CSRF tokens change nothing. The refund control appears only for
  unrefunded Payments.
- **Gate behavior and lifecycle separation.** Payment-gate queries (for Deposit, Final Payment, and
  Revision Fee) consider only applied Payments with no refund timestamp. Refunding does not mutate
  Order or Revision state; cancel and refund stay independent operations. Consequently a refunded
  Revision Fee makes a later confirmation fail `REVISION_FEE_UNPAID` and re-request the fee message,
  while refunding a delivered Order's Final Payment leaves the Order Delivered. A withdrawn Revision's
  paid fee remains refundable; refunded Payment records stay on their Order/Revision for audit.
- **Invoice resend.** Bot payment actions resend the stored invoice message or ensure the invoice
  first without creating duplicate invoices or Payment rows; this reuses the Payments invoice contract
  rather than adding another path.
- **Persistence invariants.** The existing Payments table invariants apply: unique Telegram payment
  charge id; positive amount; Revision Request reference iff purpose is `revision_fee`; at most one
  applied unrefunded Deposit/Final Payment per Order and purpose; at most one applied unrefunded
  Revision Fee per Revision Request; unapplied/extra Payments allowed; refund recorded only on the
  same row. No cascading delete of Payment facts.
- **Telegram Gateway extension.** The seam exposes the refund call with the Telegram user id and
  payment charge id, typed error mapping (retryability/error code), bounded timeout, and a fake adapter
  that records calls and returns queued success/errors. The bot token stays only in the request URL
  and redacted from logs.

## Testing Decisions

- Tests assert external behavior at Payments' interface, the refund application operation, dashboard
  HTTP routes, and interactions with Ordering/Revisions gates, using expected values from the
  requirements/glossary/design (purpose labels, frozen Revision Fee, state transitions). Tests do not inspect
  private helpers or internal call sequences.
- Fakes-only testing per DS14: in-memory repositories enforce unique constraints, guarded updates, and
  rollback; a fake Telegram Gateway records refund calls and returns success or typed errors;
  deterministic Clock and IDs stabilize timestamps and charge identifiers; dashboard requests use the
  Fastify injection seam with a real session/CSRF flow and fake repositories. No PostgreSQL integration
  suite exists in version 1.
- Payments tests cover listing on Order/Revision, applied/unattached/refunded classification,
  purpose-specific gate queries ignoring refunded Payments, refund success setting the same row's
  refund timestamp, already-refunded rejection, failed Telegram call recording nothing and surfacing an
  error, concurrent/double refund issuing one Telegram call and one refund marker, and no lifecycle
  state change on refund.
- Gate interaction tests cover refunding a Revision Fee causing confirmation to reject with
  `REVISION_FEE_UNPAID` and re-send the fee message, re-paying after refund satisfying the gate, and
  refunding Final Payment/Deposit leaving Order state unchanged; cancellation still does not refund.
- Dashboard tests cover Payment list rendering with purpose labels/Persian digits/paid times, flags
  for unattached/mismatch payments, refund button presence only for unrefunded Payments, session and
  CSRF protection, redirect-after-post flash, and Persian failure rendering without state change.
- Anomaly recording tests cover state-changed late payment, amount/currency mismatch, unknown payload
  ignored, duplicate charge id idempotency, and visibility of unattached Payments.

## Out of Scope

- Partial refunds, automatic refunds on cancellation or missed Deadline, and reversing a recorded
  refund.
- Customer-initiated refund requests, chargeback flows, payment provider reconciliation beyond shown
  charge ids, financial reporting/export/accounting integrations, and multi-currency support.
- Deployment/operations packaging (spec-07) and any change to the number or timing of Stars invoices
  defined by earlier specifications.

## Further Notes

Refunds are intentionally explicit and irreversible under Manager judgment. The system never combines
cancellation and refund automatically, and never invents a separate refund entity: the refund marker
lives on the same Payment that was originally recorded. Payment anomalies are recorded for honesty
even when they cannot be applied, so money is visible and recoverable rather than discarded.