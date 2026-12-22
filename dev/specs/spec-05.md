---
name: spec-05
---

# Specification - 05: Revisions and Revision Fee

## Problem Statement

After the Customer receives the first Deliverable, they may want changes: one Revision is free for one
month after the first Deliverable, later or additional Revisions cost a fixed 100-Star Revision Fee,
Revision Requests are made from free text and/or a single `.docx` that stays editable until the
Manager confirms it, and the Revision itself has a fixed four-day turnaround. The shop must preserve
old Deliverable versions, number new versions, evaluate free versus paid eligibility at the right
moment, and never start unpaid revision work.

## Solution

From a Delivered Order the Customer starts a Revision Request in the bot by sending free text and/or
a single `.docx`. The request is Submitted and can be edited or withdrawn until the Manager confirms
it; each `.docx` is forwarded to the Manager's Telegram chat by a durable job and shown with text and
file metadata in the Manager dashboard. The Revision Window is fixed as 30 whole 24-hour periods from
the earliest released Deliverable and is never extended. If the request qualifies inside the window
while the single Free Revision Entitlement is unspent, it is free; otherwise a 100-Star Revision Fee
invoice is issued and payment is required before confirmation. The Manager confirms from the revisions
queue: confirmation either atomically spends the entitlement on the free path inside the window or
requires an applied unrefunded Revision Fee Payment, then sets Confirmed, starts the four-day
turnaround, and moves the Order to In Revision. The Manager uploads the revised `proposal.zip` as a
new Deliverable version, which fulfils the request, returns the Order to Delivered, keeps all old
versions, and sends the new package to the Customer. In Revision does not occupy the Customer's Active
Order slot.

## User Stories

1. As a Delivered Customer, I want a `درخواست بازنگری` action on my Order, so that I can ask for a
   change to my Deliverable.
2. As a Customer, I want revision intake to accept free text, a single `.docx` document, or both, so
   that I can choose the clearest way to describe my changes.
3. As a Customer, I want a request with neither text nor a document to be rejected with a Persian
   reason, so that empty requests cannot reach the Manager.
4. As a Customer, I want my revision text limited to 4096 characters, so that it fits one Telegram
   message.
5. As a Customer, I want text longer than 4096 characters rejected with a Persian reason suggesting a
   `.docx`, so that I know the alternative.
6. As a Customer, I want a non-`.docx` document rejected with a Persian reason, so that only the
   supported file type is accepted.
7. As a Customer, I want an empty `.docx` rejected with a Persian reason, so that a meaningless file
   cannot be submitted.
8. As a Customer, I want the first valid content to create a Submitted Revision Request for my
   Delivered Order, so that the Manager can see and confirm it.
9. As the shop, I want at most one non-terminal (Submitted or Confirmed) Revision Request per Order, so
   that concurrent or repeated requests cannot multiply.
10. As a Customer, I want a new Revision Request rejected while another Submitted or Confirmed request
    exists, with a Persian reason, so that the rule is clear.
11. As a Customer, I want a Revision Request rejected on an Order that is not Delivered, so that
    revisions are only requested for released Deliverables.
12. As a Customer, I want to edit my Submitted request's text and/or single `.docx` until the Manager
    confirms it, so that I can correct details before work starts.
13. As a Customer, I want an edit to keep at least one of text or `.docx`, so that the request never
    becomes empty.
14. As a Customer, I want editing my request after a fee was required to keep the same request and
    invoice/payment linkage, so that I do not pay twice for the same request.
15. As a Customer, I want a replacement `.docx` to be forwarded to the Manager chat, so that the
    Manager sees my latest file.
16. As a Customer, I want to withdraw a Submitted request, so that I can take it back before work
    starts.
17. As the shop, I want only Submitted requests to be editable or withdrawable, so that Confirmed,
    Fulfilled, and Withdrawn requests stay immutable.
18. As the Customer, I want withdrawing to free the active-request slot, so that I can later submit a
    new request.
19. As the Customer, I want a paid Revision Fee on a withdrawn request to remain recorded and
    refundable by the Manager, so that money is not silently lost.
20. As the Customer, I want to see whether my request currently requires a fee and, when it does, an
    action to pay the Revision Fee, so that I know what blocks confirmation.
21. As the shop, I want a request to require a fee unless the current time is inside the Revision
    Window (inclusive of its exact end instant) and the Free Revision Entitlement is unspent, so that
    the free rule is exact.
22. As the shop, I want the Revision Window to start at the first released Deliverable's delivered
    time and last 30 whole 24-hour periods, so that later Deliverables never move or extend it.
23. As the shop, I want the Free Revision Entitlement spent only at Manager confirmation on the free
    path inside the window, never at submission, edit, or withdrawal, so that abandoned requests do not
    consume it.
24. As the shop, I want a free-eligible request that reaches confirmation after the window ends or
    after another free confirmation to switch to the fee path at confirmation, so that confirmation
    re-evaluates eligibility.
25. As the Customer, I want a 100-Star Revision Fee invoice issued when a fee is required at
    submission, so that I can pay before the Manager confirms.
26. As the Customer, I want the Revision Fee invoice ensured and its payment message sent if the fee
    becomes required only when the window expires before confirmation, so that I can still pay.
27. As the shop, I want one Revision Fee invoice per Revision Request reused on repeated requests, so
    that conflicting invoices cannot be paid.
28. As the Customer, I want Revision Fee pre-checkout approved only when the invoice exists, belongs to
    my verified Customer identity, matches 100 Stars and `XTR`, my request is Submitted with
    `fee_required` true, and no applied unrefunded Revision Fee exists, so that wrong payments are
    rejected.
29. As the Customer, I want a rejected Revision Fee pre-checkout to show a Persian reason, so that I
    know why payment did not proceed.
30. As the shop, I want a successful Revision Fee observation recorded idempotently by Telegram charge
    id, so that repeated delivery of the same charge never records two fees.
31. As the Customer, I want a successful Revision Fee payment for a Submitted fee-required request to
    be applied to that request and confirmed in a Persian reply awaiting Manager confirmation, so that
    I know payment is recorded.
32. As the shop, I want a Revision Fee payment observed for a request that is no longer Submitted or
    no longer accepts a fee to be recorded unattached with no lifecycle effect, so that late or
    duplicate transfers stay visible and refundable.
33. As the Manager, I want a revisions queue listing Submitted and Confirmed Revision Requests with
    Order link, content indicator, fee state, and turnaround/overdue markers, so that I can process
    them.
34. As the Manager, I want the dashboard and Order detail to show a request's text and `.docx` file
    metadata, so that I can read the text and find the forwarded file in my Telegram chat.
35. As the Manager, I want every received or replaced `.docx` forwarded to my Telegram chat by a
    durable job, so that the file is reachable without server-side download.
36. As the Manager, I want confirmation of a Submitted request to take the free path only when it is
    still inside the Revision Window and the entitlement is unspent, atomically recording the spend, so
    that two confirmations cannot both get a free Revision.
37. As the Manager, I want a free-path confirmation to set the charge kind to free and status to
    Confirmed with timestamps, so that the result is auditable.
38. As the Manager, I want the fee path at confirmation to require an applied unrefunded Revision Fee
    Payment and otherwise reject with `REVISION_FEE_UNPAID`, ensure the fee invoice/message, and let me
    retry after payment, so that no unpaid revision work starts.
39. As a Customer, I want a confirmed request to start a four-day turnaround, so that I know how long
    the Revision takes.
40. As the shop, I want confirmation to move the Order from Delivered to In Revision and schedule a
    revision deadline job, so that the Revision is tracked independently of the Order Deadline.
41. As the shop, I want an In Revision Order not to occupy the Customer's Active Order slot, so that
    the Customer can already start a new Order.
42. As the Management dashboard, I want a Confirmed request whose four-day turnaround passed to show
    overdue, and a due job to persist the missed marker without automatic action, so that overdue
    Revisions stay visible for Manager judgment.
43. As the Manager, I want to upload the revised `proposal.zip` on an In Revision Order, so that the
    Revision can be fulfilled.
44. As the Manager, I want the revision upload to use the same package validation, relay, and cleanup
    rules as the first Deliverable, so that the four required files are guaranteed.
45. As the Manager, I want fulfilling a Revision to append a new Deliverable version numbered after the
    current maximum with the Revision Request reference, so that version history is preserved and
    linked.
46. As a Customer, I want fulfilling a Revision to mark the new version delivered, return the Order to
    Delivered, mark the request Fulfilled, and send the new package to me, so that I receive the
    revised files.
47. As the shop, I want a Revision upload to require a Confirmed Revision Request and an In Revision
    Order in one transaction, so that an illegal or duplicate upload cannot create an unattached
    version.
48. As the shop, I want old Deliverable versions kept and the first released Deliverable time
    unchanged after a Revision fulfilment, so that the Revision Window anchor never moves.
49. As a Customer, I want to submit another Revision Request after a request is Withdrawn or Fulfilled,
    evaluated against the current fee/window rules, so that I can ask for more changes when allowed.
50. As a Customer, I want a late Revision after the one-month Revision Window to cost the 100-Star
    Revision Fee, so that the paid rule is applied consistently.
51. As the shop, I want stale revision intake messages, callbacks, and Manager actions on requests in
    the wrong state to receive Persian explanations without side effects, so that old buttons or
    messages are harmless.
52. As the shop, I want a `.docx` forward job deduplicated by request and file unique id, so that
    retries do not schedule duplicate forwards while still allowing a new file to be forwarded.

## Implementation Decisions

- **Modules and ownership.** Revisions owns Revision Request records, status transitions, Revision
  Window evaluation, Free Revision Entitlement state, fee-required decision, and turnaround deadline.
  Deliverables owns Deliverable versions, first released Deliverable time, and new-version
  registration; Deliverables exposes the first delivered time rather than Revisions reading its
  tables. Orders owns the Delivered ↔ In Revision transitions. Payments owns Revision Fee invoices and
  payments with purpose `revision_fee`. Manager Console owns revisions queue and confirm/upload actions;
  Telegram Surface owns revision intake and `.docx` receipt. Scheduling & Notifications owns forwarding
  and deadline jobs. Platform provides UnitOfWork and the Telegram Gateway file-reference send.
- **Revision Request content and intake.** Content is free text (≤ 4096 characters) and/or a single
  `.docx` reference, at least one present. A `.docx` is accepted only when the Telegram document file
  name ends with `.docx` case-insensitively and the document is non-empty; the bot stores Telegram's
  file id, unique file id, file name, and size. The file is forwarded to the Manager chat by a
  `telegram.send_document` job using the file reference with dedupe key such as
  `revision:<requestId>:docx:<fileUniqueId>`; there is no server-side download. Text longer than 4096
  is rejected with a Persian reason suggesting `.docx`; wrong extension or empty documents yield
  `DOCX_INVALID` with Persian copy. `درخواست بازنگری` sets the bot's revision-intake step for a
  Delivered Order with no active request. The first valid content creates the Submitted request;
  subsequent text/document messages while Submitted replace the corresponding content part (keeping at
  least one) and forward a new document. Withdrawing clears the intake step.
- **Request statuses and guards.** Statuses are Submitted, Confirmed, Fulfilled, Withdrawn. At most one
  Submitted or Confirmed request exists per Order, enforced by guard and partial unique index. Creation
  and content edits/withdrawal require the Order to be Delivered and the request Submitted for
  edit/withdraw. Confirm requires Submitted. Fulfil requires Confirmed. Withdraw requires Submitted.
  Illegal actions raise `REVISION_NOT_EDITABLE`, `REVISION_ACTIVE_EXISTS`, or
  `INVALID_STATE_TRANSITION`. Confirmed requires confirmation and turnaround timestamps; Fulfilled
  requires fulfilment time; Withdrawn requires withdrawal time; a charge kind is set at confirmation.
- **Revision Window and entitlement.** First released Deliverable time is the minimum delivered time
  across the Order's Deliverable versions. Window end is that instant plus
  `30 × 24 × 60 × 60 × 1000` milliseconds; free eligibility requires the current Clock instant to be
  less than or equal to the window end (the exact end instant is inside). The entitlement record is
  keyed by Order with a nullable free-spend timestamp and is set only with a conditional update
  requiring it to be empty. Revisions evaluates fee eligibility at submission and re-evaluates at
  confirmation. `fee_required` is false only inside the window with the entitlement unspent;
  otherwise true. Later Deliverables never update the first released Deliverable time.
- **Submission and fee invoice.** On submit, Revisions creates the Submitted request with content and
  evaluates `fee_required`. When true, the application operation ensures a Revision Fee invoice for
  this request (purpose `revision_fee`, 100 Stars, currency `XTR`, shared payload scheme) and enqueues
  its payment message; the bot shows fee state and payment action. An existing invoice for the request
  is reused. Editing content while Submitted preserves the request and invoice/payment linkage.
  Withdrawal records Withdrawn, frees the active-request slot, and leaves paid fees recorded for the
  Manager to refund separately.
- **Revision Fee pre-checkout and settlement.** Pre-checkout resolves the invoice payload, verifies
  invoice existence, that the querying Telegram user belongs to a chat bound to the invoice's
  Customer, amount equals 100 Stars, currency is `XTR`, the request is Submitted with `fee_required`
  true, and no applied unrefunded Revision Fee exists. It answers ok or a Persian reason with no state
  changes. Successful payment observations are idempotent by Telegram charge id. A new Revision Fee
  Payment records purpose, amount, request reference, Telegram identifiers, and paid time; if the
  request still accepts a fee, the operation marks it applied in the same transaction and replies in
  Persian that the fee is recorded and the request awaits Manager confirmation. If the target no
  longer accepts it or amounts mismatch, the Payment is recorded unattached with no lifecycle effect
  and logged for Manager handling. A refunded fee no longer satisfies the confirmation gate.
- **Confirmation.** Confirm is guarded to Submitted. Inside the confirmation transaction, Revisions
  re-evaluates eligibility against the Clock, window end, and entitlement. On the free path (still
  inside window and entitlement unspent), it conditionally sets the free-spend timestamp and charge
  kind `free`. Otherwise it takes the fee path: sets `fee_required` true if needed, ensures the
  Revision Fee invoice and payment message, and requires an applied unrefunded Revision Fee Payment
  for the request; with none, confirmation fails with `REVISION_FEE_UNPAID` so the Manager can retry
  after payment. On a valid path the transaction sets status Confirmed, confirmation time, charge kind,
  turnaround deadline as confirmation plus `4 × 24 × 60 × 60 × 1000` milliseconds, moves the Order
  from Delivered to In Revision, and schedules `revision.deadline_due` with dedupe key
  `revision:<requestId>:deadline`. Only one confirmation can win the guarded transition/spend.
- **Fulfilment and new Deliverable version.** Package upload for an In Revision Order uses the same
  validation, 50 MB limit, relay, temporary cleanup, and metadata rules as spec-04. On success one
  transaction registers a new Deliverable version whose number is the previous maximum plus one and
  whose Revision Request reference is the Confirmed request, marks that version delivered, marks the
  request Fulfilled with fulfilment time, moves the Order from In Revision to Delivered, and enqueues
  the package send job for the new version. Old versions stay append-only; the first released
  Deliverable time remains the earliest delivered timestamp. An upload without a Confirmed request or
  on a non-In-Revision Order is rejected with no version.
- **Deadlines and overdue.** Revision turnaround is fixed at four whole 24-hour periods from
  confirmation and is never recomputed. `revision.deadline_due` retries up to five times with a
  one-minute backoff and flags the missed marker only if the request is still Confirmed at the due
  instant; it changes no status and triggers no automatic action. The dashboard shows a Confirmed
  request overdue when the Clock is past its turnaround deadline as well as the persisted missed
  marker.
- **Dashboard contract.** The revisions queue lists Submitted and Confirmed requests with Order link,
  content indicator, fee state, and turnaround/overdue; the Order detail shows Revision Requests,
  text, `.docx` metadata, charge kind, and state. Confirm is a CSRF-protected form POST with Persian
  errors and redirect-after-post. The dashboard does not download `.docx` bytes; the Manager uses the
  forwarded Telegram document. Manager-facing labels follow the Persian revision status labels
  `ثبت‌شده`, `تأییدشده`, `انجام‌شده`, and `پس‌گرفته‌شده`.
- **State and transaction guards.** Guarded conditional updates protect active-request uniqueness,
  entitlement spend, confirmation, and fulfilment. Cross-module work (Document version + Order
  transition + Revision fulfilment; confirmation + entitlement spend + Order transition + job) runs in
  one UnitOfWork transaction. External Telegram sends for `.docx` forwarding and payment messages are
  durable jobs rather than calls inside the transaction.

## Testing Decisions

- Tests assert observable behavior at Revisions, Orders, Deliverables, Payments, and application
  operation seams, with expected time boundaries computed from the design constants (30-day window,
  4-day turnaround, exact inclusive window end) and fixed Clock values, not from production helpers.
  Tests never assert private helpers or internal call order.
- Fakes-only testing per DS14: in-memory repositories enforce the active-request partial unique rule,
  conditional entitlement spend, guarded status updates, and rollback; fake Telegram Gateway records
  document forwards and messages; deterministic Clock, IDs, and job runner make deadlines and dedupe
  keys deterministic. Fixture `.docx` metadata and package zips are supplied at the fake boundaries.
  No PostgreSQL integration tests exist in version 1.
- Revision lifecycle tests cover submit with text only, `.docx` only, and both; empty content
  rejection; text length boundary 4096/4097; wrong extension and empty `.docx` rejection; edit content
  and keep-at-least-one rule; edit/withdraw only while Submitted; withdraw frees active slot; second
  active request rejected; request only on Delivered Orders; submit again after Withdrawn/Fulfilled
  with correct fee evaluation.
- Window/entitlement tests cover exact window end inside, one millisecond after outside, window anchor
  unchanged by later versions, entitlement not spent at submit/edit/withdraw, spent exactly once on
  free confirmation, free-eligible submission that reaches confirmation after window switching to fee,
  concurrent confirmations spending once, and charge kind/timestamps.
- Fee tests cover invoice ensured at submission and at reveal-at-confirmation, invoice reuse, 100-Star
  amount and `XTR`, pre-checkout acceptance/rejection cases (owner, amount, currency, status,
  fee-required, applied fee), idempotent charge settlement, applied reply, unattached late/mismatch
  payments, refunded fee re-blocking confirmation, and `REVISION_FEE_UNPAID` rejection plus retry
  success after payment.
- Fulfilment tests cover new version numbering and Revision Request link, Order In Revision → Delivered,
  request Confirmed → Fulfilled, old version retention, first delivered time unchanged, package
  delivery enqueue for the new version, rejection when no Confirmed request or wrong Order state, and
  transactional rollback on failure.
- Revision deadline and dashboard tests cover job scheduling at confirmation, due-time missed marking
  only while Confirmed, no automatic action, overdue derivation boundaries, queue/detail rendering,
  CSRF-protected confirm, Persian errors, `.docx` forward job dedupe/retry, and In Revision excluded
  from the Active Order slot.
- Existing spec-01 job tests, spec-02 Order/Payment tests, spec-03 auth/dashboard tests, and spec-04
  package-upload tests are prior art and their fakes are reused.

## Out of Scope

- Payment refund execution and payment oversight screens (spec-06) and deployment/operations (spec-07).
- Multiple revisions in parallel per Order, revision of a Revision before the previous request is
  fulfilled, automatic rejection/cancellation on overdue turnaround, and automatic compensation or
  refunds.
- Version diffing, in-dashboard `.docx` download/editing of contents, chatting directly with the
  Manager in the bot, and a separate Revision service.
- More Services or revision rules for other Services.

## Further Notes

The free Revision belongs to the Order rather than to the first request: withdrawing a Submitted
request does not consume it, and a later request can still be free if it is confirmed inside the
window and the entitlement remains unspent. The Revision Window is anchored to the first released
Deliverable and intentionally cannot be extended. Fee timing (invoice at submission, confirmation gate
on the applied payment) prevents the Manager from starting unpaid work while allowing the Customer to
pay while the request is still Submitted. Refund implications are completed in spec-06; this
specification only records fees and checks unrefunded applied payments.