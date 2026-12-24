---
name: payments.md
---

# Payments

## An invoice is linked with Telegram before it is recorded

**Id:** ef3e545c-cf52-4d64-b55e-7f3e9bd33b3e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md Implementation Decisions ("Invoices"); dev/specs/spec-04.md Implementation Decisions ("Final Payment invoice and pre-checkout"); dev/system-design.md §4.3; `src/modules/payments/index.ts` (`ensureInvoice`, `invoicePayload`, `INVOICE_CURRENCY`); `src/app/operations/index.ts` (`ensureDepositInvoice`, `ensureFinalPaymentInvoice`); tests/tdd/spec-02-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-01.ts
**Revisit when:** the Telegram Gateway can create an invoice without a link, or invoices are reconciled from Telegram

A Deposit or Final Payment invoice is created with a generated id and payload
`os:invoice:<invoiceId>`, then `createInvoiceLink` is called for the Order's frozen Deposit or
Final Payment amount in `XTR`. Only after Telegram returns a link is the invoice inserted in
Payments; if the gateway call fails, no invoice exists. The shared `ensureInvoice` helper in
Payments owns this lookup, link, and insert sequence for both purposes.

**Reason:** the Telegram link is obtained from an external service that can fail. Recording first
would leave an invoice row with a missing or placeholder link and require a recovery state or
cleanup; calling first keeps every stored invoice payable and makes a failed attempt a clean retry.

**Rejected alternative:** insert the invoice with a nullable link, then call `createInvoiceLink`
and update the row. Rejected because a gateway failure would leave an unusable persisted invoice,
requiring every reuse path to detect an unlinked row and finish or replace it before the Customer
could pay.

## One invoice is reused per Order and purpose

**Id:** aec87ced-8d03-4850-ba23-06bc0024eb26
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 20 and Implementation Decisions ("Invoices"); dev/specs/spec-04.md user stories 14–16 and Implementation Decisions ("First readiness", "Final Payment invoice and pre-checkout"); dev/system-design.md §4.3; `src/modules/payments/index.ts` (`ensureInvoice`); `src/app/operations/index.ts` (`ensureDepositInvoice`, `ensureFinalPaymentInvoice`, `uploadDeliverable`, `resendFinalPayment`); tests/tdd/spec-02-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-04.ts
**Revisit when:** invoices can be reissued or invalidated, or multiple invoice purposes per Order are added

A Deposit or Final Payment request first looks up the existing invoice for
`{ orderId, purpose }` and reuses its link; `createInvoiceLink` is called only when none exists.
The Final Payment ensure runs inside the upload transaction and also on the `پرداخت تسویه`
action, so repeated requests and repeated ready triggers share one invoice for
`{ orderId, purpose: "final_payment" }`. The invoice payload is unique, so a duplicate cannot
create a second payable link for the same purpose.

**Reason:** repeated requests — such as resending the payment message from `سفارش‌های من` — must
point at the same invoice. Creating a fresh link each time would give the Customer multiple live
links for one Deposit, allowing a second payment for the same half.

**Rejected alternative:** issue a new invoice on every request. Rejected because it produces
conflicting invoices and payable links for one Order and purpose, and the persistence invariant
allows only one invoice for that target.

## Pre-checkout validates the invoice purpose against the Order and does not settle it

**Id:** f4166231-99f1-40e9-a12e-e6fbc0cdb4a6
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 23 and Implementation Decisions ("Payment observation and settlement"); dev/specs/spec-03.md user story 30 and Implementation Decisions ("Cancellation"); dev/specs/spec-04.md user stories 23–25 and Implementation Decisions ("Final Payment invoice and pre-checkout"); dev/glossary.md (Deposit, Final Payment); dev/system-design.md §4.3; `src/app/operations/index.ts` (`handlePreCheckout`, `FINAL_PAYMENT_ALREADY_PAID_MESSAGE`); tests/tdd/spec-03-ticket-05-test-03.ts, tests/tdd/spec-04-ticket-03-test-03.ts, tests/tdd/spec-04-ticket-03-test-04.ts
**Revisit when:** Telegram changes the pre-checkout guarantee, a payment method can be confirmed before completion, or another invoice purpose becomes payable

Answering `pre_checkout_query` only checks that the payload resolves to an invoice, the querying
Telegram user and querying chat both map to the invoice Order's Customer, currency is `XTR`,
amount equals the invoice's stored amount, the Order still accepts the invoice's purpose — a
Deposit only in a complete Draft and a Final Payment only in Awaiting Final Payment — and no
applied unrefunded Payment exists for that Order and purpose. An already applied unrefunded
payment is rejected with the glossary term for the purpose — `تسویه` for a Final Payment and
`پیش‌پرداخت` for a Deposit. It answers ok or a Persian rejection and changes no Order, Payment, or
invoice state; only an observed `successful_payment` can record and apply the payment.

**Reason:** Telegram's pre-checkout query is permission to proceed with payment, not proof that
Stars moved; the Customer can still cancel or the payment can fail after ok is answered. Marking
the Deposit applied or moving the Draft to Awaiting Acceptance at that point would put an unpaid
Order into the Manager's queue. The same eligibility checks are required again when settlement is
applied, so money is attached only to a still-eligible Order. Checking the Order's current state
by purpose also makes pending invoice links stop working when the Order advances or is cancelled,
without changing or deleting the invoice row.

**Rejected alternative:** mark the Deposit applied and advance the Order when answering
pre-checkout ok. Rejected because no verified payment has occurred yet; the Order would show as
awaiting the Manager before any Stars were transferred, and a failed or abandoned payment would
leave no verified record to reconcile. Trusting only the invoice's existence and amount was also
rejected because a stale link for a cancelled or already-advanced Order would pass pre-checkout.

## Pre-checkout treats the querying chat binding as part of Customer ownership

**Id:** 3435f4de-317c-4249-98fb-f8d50b2439de
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user story 23 and Implementation Decisions ("Final Payment invoice and pre-checkout"); dev/system-design.md §4.3 ("Pre-checkout"); `src/app/operations/index.ts` (`handlePreCheckout`); tests/tdd/spec-04-ticket-03-test-01.ts, tests/tdd/spec-04-ticket-03-test-02.ts; tests/tdd/spec-02-ticket-02-test-02.ts
**Revisit when:** pre-checkout updates no longer carry a chat id, Customers can own Orders without chat/user verification, or Telegram allows a rejection that names which identity check failed

`handlePreCheckout` resolves both `customers.resolveByTelegramUser(update.userId)` and
`customers.requireByChat(update.chatId)` and approves ownership only when the Order's
`customerPhone` equals both resolved phones. An absent user binding, an unbound chat
(`requireByChat` throwing `CUSTOMER_UNVERIFIED`), or a user or chat bound to another Customer
all answer `ok=false` with the same Persian owner rejection and change no state; the
`CUSTOMER_UNVERIFIED` throw is caught and folded into that rejection. Earlier pre-checkout
test fixtures include the Customer's chat id.

**Reason:** the spec defines ownership as the querying user belonging to a chat bound to the
invoice's Customer, so the Telegram user id alone is not enough: a user bound to the Order's
Customer could otherwise approve a payment while querying from a chat bound to a different
Customer or from an unbound chat. Catching `CUSTOMER_UNVERIFIED` keeps the pre-checkout answer
inline as the design requires; letting it throw would skip `answerPreCheckoutQuery` and turn an
unverified chat into a webhook failure that Telegram retries. One owner message avoids revealing
which binding is known or mismatched and preserves the side-effect-free rejection path.

**Rejected alternative:** keep checking only `resolveByTelegramUser(update.userId)` (rejected
because it ignores the querying chat's Customer binding), or let `CUSTOMER_UNVERIFIED` propagate
or answer with a separate chat-specific message (rejected because the query must still be
answered and binding details should not be disclosed). Making the chat check optional when
`chatId` is missing was also rejected; the update shape carries `chatId`, and earlier
pre-checkout tests were updated to supply it rather than weakening the check.

## Settlement commits Payment, Order transition, and side-effect job together

**Id:** 512b797c-4b9b-4c62-83ea-c1f4524b3c34
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 25 and Implementation Decisions ("Payment observation and settlement"); dev/specs/spec-04.md user stories 26–28 and Implementation Decisions ("Final Payment settlement and release"); dev/system-design.md §2.2; `src/app/operations/index.ts` (`handleSuccessfulPayment`); tests/tdd/spec-02-ticket-03-test-03.ts, tests/tdd/spec-04-ticket-04-test-02.ts, tests/tdd/spec-04-ticket-04-test-03.ts
**Revisit when:** settlement work can be resumed across separate transactions, or the webhook no longer retries on failure

A new successful payment is recorded, marked applied, advances its Order, and enqueues the
resulting job inside one UnitOfWork transaction: a Deposit moves Draft to Awaiting Acceptance and
enqueues the Customer confirmation, while a Final Payment moves Awaiting Final Payment to Delivered,
marks the current Deliverable version delivered, and enqueues its package delivery. Any failure in
the sequence rolls back all of it.

**Reason:** payment deduplication by charge id runs first on every observation. If the Payment were
committed before the Order transition, Deliverable release, or job enqueue, a later failure would
leave the charge recorded, so Telegram's redelivery would return the existing Payment as a no-op and
never finish advancing the Order or releasing the files. Enqueuing the confirmation or delivery in
the same transaction also ensures the Customer is not told the Deposit was recorded when the Order
did not advance, and no package is released or sent when the Final Payment was not applied.

**Rejected alternative:** commit the Payment first and apply the advance, release, or enqueue in
follow-up operations or a repair job. Rejected because partial state makes redelivery look like a
duplicate and requires reconciliation that does not exist in version 1.

## Final Payment release marks only the current Deliverable version

**Id:** 44e738eb-9316-4db9-a41a-78ec59a52ce1
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 22, 29 and Implementation Decisions ("Deliverable versions", "Replacement before payment", "Final Payment settlement and release", "Delivery and resend"); dev/system-design.md §8.1; `src/app/operations/index.ts` (`handleSuccessfulPayment`); tests/tdd/spec-04-ticket-04-test-02.ts, tests/tdd/spec-04-ticket-04-test-03.ts
**Revisit when:** Final Payment can release more than one version, or the delivery job no longer shares the `deliver:<orderId>:<version>` key

On a valid Final Payment, `handleSuccessfulPayment` looks up `deliverables.currentVersion(orderId)`
— the highest version number, which is the latest replacement registered while the Order stayed
Awaiting Final Payment — and marks only that version delivered, leaving earlier unreleased versions
untouched. The scheduled `telegram.send_document` job is keyed `deliver:<orderId>:<version>` and
runs at the settlement instant. If the Order is Awaiting Final Payment but has no Deliverable
version, settlement throws `DELIVERABLE_NOT_FOUND` inside the transaction, rolling back the recorded
Payment and every other write instead of recording the Payment unattached.

**Reason:** a replacement upload appends a new unreleased version without changing Order state, so
the highest version is the package the Customer paid to receive; older versions remain unreleased so
they cannot be sent later by mistake. Scoping the delivery job key by version keeps one delivery job
per released version and lets a later revision's version carry its own delivery, while repeated
settlement of the same version is already absorbed by charge-id dedupe and job dedupe. A missing
version cannot occur through the normal flow because first readiness creates version 1 and moves the
Order to Awaiting Final Payment in one transaction; treating that state as an unattached-payment
anomaly would preserve the Payment while leaving a paid Order with nothing to release, whereas
throwing keeps the webhook retryable and commits no partial settlement.

**Rejected alternative:** treat a missing Deliverable like any other ineligible Final Payment
observation — record the Payment unattached, log an anomaly, and return. Rejected because the
Awaiting Final Payment state asserts that a ready package exists, so its absence is a broken
invariant rather than a charge awaiting a refund; rolling back keeps the settlement all-or-nothing
and surfaces the failure to Telegram's retry.

## Repeated successful payment observations are no-ops by charge id

**Id:** 14a1c7b4-1be0-4046-a099-acb84daef00e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 24 and Implementation Decisions ("Payment observation and settlement"); dev/specs/spec-04.md user story 26 and Implementation Decisions ("Final Payment settlement and release"); dev/system-design.md §2.2; `src/app/operations/index.ts` (`handleSuccessfulPayment`); `src/modules/payments/index.ts` (`recordSuccessfulPayment`); tests/tdd/spec-02-ticket-03-test-03.ts, tests/tdd/spec-04-ticket-04-test-02.ts
**Revisit when:** Telegram changes charge identifiers, or settlement can be initiated from more than one observation path

The operation looks up the Payment by `telegramPaymentChargeId` before inspecting eligibility,
records a Payment only for an unseen charge, and returns early for a duplicate without changing
state, logging another anomaly, or enqueuing another confirmation.

**Reason:** Telegram can deliver the same successful payment more than once. The charge id identifies
the transfer itself, so a second delivery is the same money and must not create another Payment or
repeat side effects; deduplicating before the eligibility checks also makes a repeat of an anomalous
observation a strict no-op.

**Rejected alternative:** deduplicate by Order and purpose instead of charge id. Rejected because one
Order and purpose can legitimately hold several Payments (unattached extras awaiting refund), so that
would collapse distinct charges or miss duplicates among extras.

## Unsettleable successful payments are kept unattached for refund

**Id:** 385cd20b-dfb4-4b56-89d4-7af7f9d1ad0c
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user stories 27–28 and Implementation Decisions ("Payment observation and settlement"); dev/specs/spec-04.md user stories 35–36 and Implementation Decisions ("Final Payment settlement and release"); dev/system-design.md DS12; `src/app/operations/index.ts` (`handleSuccessfulPayment`); tests/tdd/spec-02-ticket-03-test-03.ts, tests/tdd/spec-04-ticket-04-test-04.ts
**Revisit when:** version 1 gains automatic refunds or a reconciliation queue for anomalous payments

When a successful payment resolves to an invoice but currency or amount does not match, the Order no
longer accepts that invoice purpose — not a complete Draft for a Deposit, not Awaiting Final
Payment for a Final Payment — or an applied unrefunded Payment already exists for that Order and
purpose, the operation still records the Payment for that Order and purpose with `appliedAt = null`,
logs an anomaly, and leaves the Order and other state unchanged. A payload that matches no invoice
is logged and ignored because there is no Order or purpose to record it against.

**Reason:** by the time `successful_payment` arrives, Stars have already moved and cannot be
declined. Dropping a mismatched or late charge would erase the only record that the Customer paid
and the Manager owes a refund. Keeping it unattached preserves the money record and the
one-applied-payment invariant without advancing an Order that did not qualify.

**Rejected alternative:** ignore any payment that cannot be settled, or apply it to the Order
anyway. Ignoring loses the record needed for a manual refund; applying it would advance an Order
whose quote does not match the money received or that already has an applied payment for that half.
Automatic refund was also not chosen: Manager refunds are explicit per Payment.

## Cancellation changes only the Order and leaves Payments and invoices untouched

**Id:** 7557f0db-cfc9-4320-9d48-fd6860b312c8
**Type:** decision
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 27 and 30 and Implementation Decisions ("Cancellation", "Out of Scope"); dev/system-design.md §4.1 and §4.3; `src/modules/ordering/index.ts` (`cancel`); `src/app/operations/index.ts` (`cancelOrder`, `handlePreCheckout`); tests/tdd/spec-03-ticket-05-test-02.ts, tests/tdd/spec-03-ticket-05-test-03.ts
**Revisit when:** Manager refunds are implemented or cancellation is allowed to settle or void invoices

Cancelling an Order records `cancelledAt`, moves it to Cancelled, releases the Active Order
slot, and clears any matching Draft conversation reference, but writes no Payment and calls no
refund. Pending Deposit and Final Payment invoices stay stored and become unpayable because
pre-checkout checks the Order's current state against the invoice purpose; refunds remain a
separate fact even when payment has been applied.

**Reason:** cancellation applies to unpaid Drafts and paid Orders alike and may happen when no
refund is owed or when the Manager decides a refund separately later. Coupling the refund API to
the cancellation transaction would make cancellation fail on a gateway error and leave money
movement without its own record. Keeping the invoice history lets the Manager see what was
billed while the Order state alone disables collection.

**Rejected alternative:** auto-refund applied or unattached Payments during cancellation, or
delete/void invoices when the Order is cancelled. Rejected because refund policy is a separate
Manager action defined later and cancellation must be able to close an Order without touching
Payments; deleting invoices would erase payment history and require Order cancellation to write
another module's data.

## Applied-unrefunded Payment uniqueness is enforced on update, not insert

**Id:** 4cb967b7-56ff-452e-b600-8b23f05d6136
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user story 26 and Implementation Decisions ("Persistence invariants"); dev/tickets/spec-06/ticket-01.md; `src/modules/payments/index.ts` (`recordSuccessfulPayment`, `markApplied`); `tests/tdd/spec-02-ticket-04-harness.ts` (`FakePaymentsRepository.validatePayment`, `insertPayment`, `updatePayment`); `tests/tdd/spec-06-ticket-01-test-02.ts`; commit d65b6d6
**Revisit when:** production code can insert an already-applied Payment, or repository inserts must enforce the applied-unrefunded invariant for non-Module callers

`FakePaymentsRepository.validatePayment` always rejects non-positive or fractional
`amountStars`, a `revisionRequestId` that is not set iff `purpose` is `revision_fee`, and a
duplicate `telegramPaymentChargeId` on both insert and update. The "at most one applied
unrefunded Payment per Order and purpose, and per Revision Request for `revision_fee`" check
runs only from `updatePayment`, and only when the candidate has a non-null `appliedAt` and
null `refundedAt`. `insertPayment` returns from validation before that check, so several
unattached or already-applied rows for one target can be inserted directly without a conflict
being raised. `Payments.recordSuccessfulPayment` always inserts with `appliedAt: null`, and
eligibility plus `markApplied` (an update) is the only path that sets the applied marker, so the
second applied attempt fails there as the ticket's test checks.

**Reason:** recording a Telegram charge and applying it to a payment gate are separate steps;
unattached extras and anomalies must remain recordable, and adding an applied row is the
transition that can violate the one-applied-per-target invariant. Validating on update puts the
guard at the repository seam behind `markApplied` (covering direct or repeated calls that skip
the Operation's `findApplied` pre-check) without rejecting inserted rows that production never
writes with `appliedAt` set. The trade-off is that a direct `insertPayment` of an already-applied
row bypasses the uniqueness invariant; the ticket's repository invariant therefore holds for the
apply transition rather than for every insertion path.

**Rejected alternative:** enforce applied-unrefunded uniqueness on insert too, or rely only on
Operations' `findApplied` check before `markApplied`. Insert-time enforcement was unnecessary
because `recordSuccessfulPayment` always inserts unattached rows and fixture seeding uses a
separate path; operation-only checking was rejected because the repository is the shared
invariant seam and tests exercise `markApplied` directly.

## Shared Payment fake permits one observed zero-Star Revision Fee mismatch

**Id:** af60d4c7-ce33-4529-8192-a04eef7d48c1
**Type:** workaround
**Type:** constraint
**Status:** open
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user story 26 and Implementation Decisions ("Payment read model", "Persistence invariants"); dev/tickets/spec-06/ticket-01.md; `tests/tdd/spec-02-ticket-04-harness.ts` (`FakePaymentsRepository.validatePayment`); `tests/tdd/spec-05-ticket-04-test-03.ts`; `tests/tdd/spec-06-ticket-01-test-02.ts`; commit d65b6d6
**Revisit when:** the earlier amount-mismatch test expectation or the positive-amount Payment invariant is reconciled, or observed zero-Star anomalies need a defined stored representation

`FakePaymentsRepository.validatePayment` accepts `amountStars: 0` only when `purpose` is
`revision_fee`, `appliedAt` is null, and `refundedAt` is null; every other non-positive or
fractional amount throws. This preserves the existing spec-05 amount-mismatch test, which sends
`totalAmount: 0` and expects an unattached Revision Fee Payment recorded with the observed
`amountStars: 0`, while spec-06's positive whole-Star amount invariant rejects `0` for Deposit
and other inserted Payments. Behavior is confirmed by the code and tests; the narrow scope's
reason is inferred.

**Reason:** the earlier test records the observed mismatch amount for refund visibility, and
changing it or the operation's recorded amount was out of this ticket's scope; the narrow
allowance lets the new invariant apply everywhere else without rewriting the earlier test. The
tension remains open because the invariant says Payment amounts are positive whole Stars while
the anomaly path still records the observed `totalAmount ?? 0` for any purpose, so a zero-Star
Deposit or Final Payment mismatch would be rejected by the fake instead of stored.

**Rejected alternative:** reject every non-positive amount uniformly, or update the earlier test
and operation to reject or clamp a zero-Star mismatch. Rejecting uniformly breaks the
established spec-05 expectation for observed mismatch recording; clamping or refusing zero
would change which anomaly amounts are retained for refund without a specification decision.

## Revision Fee payment state on Manager surfaces comes from all Order Payments, not findApplied

**Id:** 24a72b5c-5de7-4d3a-b42c-ff124c73dbc5
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user stories 4 and 24 and Implementation Decisions ("Payment read model", "Modules and ownership"); dev/tickets/spec-06/ticket-01.md; `src/app/server.ts` (`revisionFeePaymentStateLabel`, `orderDetailPage`, `revisionsQueuePage`); `src/modules/payments/index.ts` (`paymentReadModel`, `PAYMENT_PURPOSE_LABELS`); `tests/tdd/spec-06-ticket-01-test-05.ts`; commit d65b6d6
**Revisit when:** Payments gains a gate-state query distinguishing unpaid from refunded, or a Revision Request can need a different payment-state explanation

The revisions queue and Order detail compute a Revision Fee payment label with
`revisionFeePaymentStateLabel(request, orderPayments)`. A request with `feeRequired: false`
renders `بدون نیاز به پرداخت`; otherwise the helper filters the Order's Payments to
`purpose: "revision_fee"` and `revisionRequestId === request.id`, maps them through
`paymentReadModel`, and renders `پرداخت‌شده` if any is applied, else `بازپرداخت‌شده` if any is
refunded, else `پرداخت‌نشده`. The Order detail reuses its already loaded Order Payment list; the
queue lists Payments for each request's Order.

**Reason:** `Payments.findApplied` ignores refunded Payments and returns only one applied row, so
rendering its result would show a refunded Revision Fee as never paid and leave the Manager
unable to see why confirmation is blocked after a refund. Reading all Order Payments through the
Payments read model preserves the refunded state and applied precedence (a replacement fee can be
applied after an earlier one was refunded) while keeping labels and classification in Payments so
Manager Console owns no money rules.

**Rejected alternative:** reuse `Payments.findApplied` for the displayed state, or render the
Order's raw Payment rows without per-request classification. Rejected because the gate query
collapses refunded and unpaid into null, and per-surface raw filtering would duplicate Payment
status labeling in Manager Console.


## Refund calls Payments directly and leaves Order and Revision state untouched

**Id:** 10cc98ef-87f7-4b63-bcdf-dfaa368ea973
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user stories 12 and 18–21 and Implementation Decisions ("Modules and ownership", "Gate behavior and lifecycle separation"); dev/tickets/spec-06/ticket-02.md; `src/app/server.ts` (`POST /manager/payments/:paymentId/refund`); `src/modules/payments/index.ts` (`refundPayment`); `tests/tdd/spec-06-ticket-02-test-05.ts`; commit 485f331
**Revisit when:** a refund must also change Order or Revision lifecycle state, or an Operations-level refund transition is added for cross-module coordination

The Manager refund route validates the session and CSRF token, resolves the Payment and its Order, then
calls `payments.refundPayment(paymentId)` directly rather than going through `Operations` or a
UnitOfWork. Payments re-reads the Payment, rejects missing or already-refunded rows, calls the
Telegram refunder with `telegramUserId` and `telegramPaymentChargeId`, and only after success
writes `refundedAt` on the same row through `updatePayment`. The route then 303-redirects to the
Order detail with a Persian flash, or re-renders the Order detail with a Persian error (502 for
`PAYMENT_REFUND_FAILED`, 409 otherwise). Refund works for applied, unattached,
delivered-Final-Payment, Awaiting-Acceptance Deposit, and Withdrawn-Revision-Fee Payments alike.

**Reason:** the spec makes refund a fact about one Payment and explicitly separates money movement
from Order and Revision lifecycle: cancellation does not refund and refunding does not cancel or
advance anything. Having the route call Payments directly keeps the operation available in any
lifecycle state, including a Withdrawn Revision Request, and avoids inventing an Order transition
or Operations coordination that would have to suppress lifecycle side effects. Payments remains the
owner of refund rules while Manager Console only supplies session, CSRF, rendering, and redirect
behavior.

**Rejected alternative:** add an `Operations.refundPayment` transition delivered through a
UnitOfWork alongside accept and cancel. Rejected because there is no Order or Revision state change
to coordinate, a transaction around an irreversible external Telegram call would not undo it, and
an Operations-level guard could accidentally restrict refunds by Order state contrary to the
lifecycle-separation stories.

## Concurrent refund attempts are guarded by a per-Payment in-memory lock

**Id:** 553ec678-7382-400f-a6e0-67842f4bbd4e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user stories 14 and 22 and Implementation Decisions ("Refund operation"); dev/tickets/spec-06/ticket-02.md; `src/modules/payments/index.ts` (`createPayments` `refundLocks`, `refundPayment`); `tests/tdd/spec-06-ticket-02-harness.ts` (`refundGate`), `tests/tdd/spec-06-ticket-02-test-02.ts`, `tests/tdd/spec-06-ticket-02-test-03.ts`; commit 485f331
**Revisit when:** the app runs as more than one process or Payments gains a repository-level conditional refund update

`createPayments` keeps a `Set<string>` of Payment ids whose refund is in flight. A second
concurrent or double-clicked call for the same id throws
`PaymentRefundError("PAYMENT_REFUND_IN_PROGRESS")` before reading the row or calling Telegram; the
lock is released in `finally`. Once the first call succeeds, later calls see `refundedAt` set and
are rejected as `PAYMENT_ALREADY_REFUNDED`. The Telegram call completes before
`repository.updatePayment` writes `refundedAt`, and that update is not conditional on the stored
row still having `refundedAt: null`.

**Reason:** the refund operation must serialize around an external call whose success determines
whether local state is written. The in-memory per-id lock gives at-most-one Telegram call and one
timestamp for direct Payments callers and the HTTP route without holding a broad transaction open
across the Telegram request or adding a new repository method, and it lets refunds for different
Payments proceed independently. The trade-off is that the guard is process-local: two app instances
or a direct repository `updatePayment` could race past it because the repository write is
unconditional; the current single-process setup relies on the Payments lock as the serialization
seam.

**Rejected alternative:** serialize every refund through the UnitOfWork/global queue, or rely on a
repository conditional update such as `updateIfUnrefunded`. Rejected because the queue would block
unrelated work while awaiting Telegram and would not protect direct Payments callers, and a
conditional update only guards the write after Telegram has already been called, so two racing
callers could still trigger two irreversible refunds before one write lost.

## Invoice conditional insert and lock reads are optional repository capabilities

**Id:** 1f7fddd7-fcb8-49b3-a2e3-5531f1437dc1
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-04.md; `src/modules/payments/index.ts` (`PaymentsRepository.insertInvoiceOrGetExisting`, `findInvoiceForTargetForUpdate`, `createInvoiceIfAbsent`, `getInvoiceForTargetForUpdate`); `src/app/adapters/postgres.ts` (`insertInvoiceOrGetExisting`, `findInvoiceForTargetForUpdate`); tests/tdd/spec-08-ticket-04-harness.ts (`FakePaymentsRepository`); tests/tdd/spec-08-ticket-04-test-03.ts; commit 3ff40cf
**Revisit when:** every PaymentsRepository implementation provides atomic insert and locking reads, or earlier ticket fakes are migrated to them

`PaymentsRepository` adds optional `insertInvoiceOrGetExisting(invoice)` and
`findInvoiceForTargetForUpdate(target)`. When present, `Payments.createInvoiceIfAbsent` returns
the repository's `{ inserted, invoice }` and `getInvoiceForTargetForUpdate` uses the locking
read. When absent, `createInvoiceIfAbsent` does `getInvoiceForTarget` then `insertInvoice` and
reports `inserted: true`, and `getInvoiceForTargetForUpdate` falls back to the plain read. The
PostgreSQL adapter implements the former with `INSERT ... ON CONFLICT DO NOTHING RETURNING`, then
reads the target winner (falling back to a payload lookup if that also misses), plus
`SELECT ... FOR UPDATE`; the ticket-04 fake emulates insert-then-read around a uniqueness error.
Earlier Payments fakes implement neither optional method.

**Reason:** the recovery flow needs one winning invoice per target and a locked recheck before
enqueueing the winning payment message, but existing spec-02 through spec-06 Payments fakes
implement only `insertInvoice` and `getInvoiceForTarget` and are reused by earlier suites.
Making the new repository operations optional lets Payments expose the atomic path without editing
those earlier seams, while the PostgreSQL adapter carries the real concurrency semantics. The
trade-off is that an adapter omitting the optional methods gets only lookup-then-insert: a race
can make `insertInvoice` throw a uniqueness error instead of returning the winner, and the
pre-check takes no row lock.

**Rejected alternative:** make both methods required and update every earlier Payments fake, or
leave the interface unchanged and accept get-then-insert everywhere. Making them required edits
earlier ticket tests for a later ticket; relying only on get-then-insert cannot meet the
specification's atomic winner selection and locked recheck. The payload-row fallback in the
PostgreSQL conflict read is defensive; no spec or test records a scenario where target lookup
misses while a payload-conflict winner exists.


## Deposit recovery rechecks eligibility on stored payment-message jobs and suppresses obsolete sends

**Id:** 6cd6ffd6-ce76-4f92-9d03-0ae01e552be7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-04.md; `src/app/operations/index.ts` (`DepositInvoiceEnsurePayload`, `buildDepositInvoiceEnsurePayload`, `runInvoiceEnsure`, `attemptInvoiceEnsure`, `handleJob`, `depositInvoiceTargetEligible`); tests/tdd/spec-08-ticket-04-test-02.ts, tests/tdd/spec-08-ticket-04-test-04.ts; commit 3ff40cf
**Revisit when:** another payment purpose uses invoice.ensure, the scheduler can cancel or inspect enqueued jobs, or message eligibility needs more than order state and an applied Payment

`invoice.ensure` carries `orderId`, `purpose`, `invoiceId`, `chatId`, and `messageKey`. Its
payload's invoice UUID is used for `os:invoice:<invoiceId>` on every attempt, and
`runInvoiceEnsure` re-reads eligibility (a complete Draft with no applied Deposit Payment) and
the frozen `depositStars` through Orders before and after the gateway call. A winning or existing
invoice produces a `telegram.send_message` job whose payload is the outgoing message plus
`invoiceCheck: { orderId, invoiceId, purpose }`; the message is scheduled at
`max(clock.now(), parent.runAt) + 1 ms` when created from the job path. When `handleJob` later
dispatches a `telegram.send_message` job with `invoiceCheck`, it repeats the Deposit eligibility
check, strips `invoiceCheck` before calling the Gateway, and treats an ineligible target as a
completed suppression rather than an error. Only `purpose === "deposit"` currently consults
`invoiceCheck`.

**Reason:** cancellation or settlement can happen while the link request is in flight or while the
payment message waits for retry, and ticket-04 forbids sending an obsolete link. Storing the check
descriptor on the message payload lets the retryable job re-read current eligibility at send time
without a new job kind, a stored foreign key from the message job, or scheduler cancellation
support, which the scheduler seam does not offer. Returning normally for a suppressed message
marks the now-useless job done instead of retrying eight times or leaving a failed job for a
terminal target. The 1 ms offset and parent `runAt` floor keep a message enqueued by
`invoice.ensure` out of the scheduler batch that just ran the parent: ticket-05 tests assert one
executed job per due pass while the test Clock stays at NOW despite a future `now` argument, and
no spec records whether the same separation is needed beyond that fake scheduler behavior. The
duplicate-message consequence of also attempting the message immediately is recorded in
`notifications.md`.

**Rejected alternative:** enqueue the payment message without a send-time check (rejected because
a queued message would still be delivered after cancellation or settlement), throw from
`handleJob` when ineligible (rejected because a terminal cancellation or settlement would burn
all retries and end as a failed job), or add scheduler cancellation/lookup (rejected because the
scheduler seam has no such operation and the job remains valid until it runs). Checking only at
`invoice.ensure` time was also rejected because cancellation or settlement can race the message
send.


## Exported requestDepositPayment keeps the synchronous Deposit path for earlier tests

**Id:** 15a05a2e-bb2f-4543-ace5-5a93b0f4a9e3
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/tickets/spec-08/ticket-04.md; `src/app/operations/index.ts` (`requestDepositPayment`, `chooseRush`, `resendDepositPayment`); tests/tdd/spec-02-ticket-02-test-02.ts, tests/tdd/spec-02-ticket-03-test-03.ts; commit 3ff40cf
**Revisit when:** spec-02 tests stop calling Operations.requestDepositPayment, or all Deposit payment triggers move to durable invoice.ensure

`Operations.requestDepositPayment` remains exported and still calls `ensureInvoice` synchronously
inside one UnitOfWork and sends the payment message inline, while the bot flows `chooseRush` and
`resendDepositPayment` now schedule `invoice.ensure` and attempt it after the transaction.
Earlier spec-02 and spec-03 tests call `requestDepositPayment` directly and assert synchronous
rejects (`ORDER_INCOMPLETE` and gateway link failures) with no scheduler jobs and immediate
invoice persistence, so the old method was kept unchanged rather than routed through the durable
flow.

**Reason:** converting `requestDepositPayment` to durable work would change its error semantics
(failures swallowed or logged by an immediate attempt, or deferred to a job) and require
rewriting earlier tests' seams; keeping it as a compatibility export lets the bot user flows meet
ticket-04 while earlier suites stay untouched. The trade-off is two Deposit payment paths in
Operations, and any external caller of `requestDepositPayment` still gets neither durable retry
nor send-time cancellation or settlement suppression.

**Rejected alternative:** migrate `requestDepositPayment` to schedule `invoice.ensure` and
update the spec-02/spec-03 tests to drive the durable path or job runner. Rejected because it
edits earlier tickets' tests and callers for a later ticket's behavior change.

