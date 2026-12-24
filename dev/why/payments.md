---
name: payments.md
---

# Payments

## An invoice is linked with Telegram before it is recorded

**Id:** ef3e545c-cf52-4d64-b55e-7f3e9bd33b3e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md Implementation Decisions ("Invoices"); dev/specs/spec-04.md Implementation Decisions ("Final Payment invoice and pre-checkout"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/system-design.md §4.3; `src/modules/payments/index.ts` (`ensureInvoice`, `invoicePayload`, `INVOICE_CURRENCY`); `src/app/operations/index.ts` (`runInvoiceEnsure`); tests/tdd/spec-02-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-01.ts, tests/tdd/spec-08-ticket-06-test-01.ts, tests/tdd/spec-08-ticket-07-test-02.ts; commits 8b4a9ed and cad0972
**Revisit when:** the Telegram Gateway can create an invoice without a link, or invoices are reconciled from Telegram

A Deposit, Final Payment, or Revision Fee invoice is created with a generated id and payload
`os:invoice:<invoiceId>`, then `createInvoiceLink` is called for the Order's frozen Deposit,
Final Payment, or Revision Fee amount in `XTR`. Only after Telegram returns a link is the invoice
inserted in Payments; if the gateway call fails, no invoice exists. The shared `ensureInvoice`
helper owns this lookup, link, and insert sequence for the retained synchronous Deposit
compatibility path, and `Operations.runInvoiceEnsure` repeats the same order for durable
`invoice.ensure` work for Deposit, Final Payment, and Revision Fee since spec-08.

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
**Source:** dev/specs/spec-02.md user story 20 and Implementation Decisions ("Invoices"); dev/specs/spec-04.md user stories 14–16 and Implementation Decisions ("First readiness", "Final Payment invoice and pre-checkout"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/system-design.md §4.3; `src/modules/payments/index.ts` (`ensureInvoice`, `createInvoiceIfAbsent`); `src/app/operations/index.ts` (`uploadDeliverable`, `resendFinalPayment`, `runInvoiceEnsure`); tests/tdd/spec-02-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-01.ts, tests/tdd/spec-04-ticket-02-test-04.ts, tests/tdd/spec-08-ticket-06-test-02.ts, tests/tdd/spec-08-ticket-06-test-03.ts; commit 8b4a9ed
**Revisit when:** invoices can be reissued or invalidated, or multiple invoice purposes per Order are added

A Deposit or Final Payment request first looks up the existing invoice for
`{ orderId, purpose }` and reuses its link; `createInvoiceLink` is called only when none exists.
The Final Payment ensure runs as the durable `invoice.ensure` job committed with first
readiness and attempted after commit, and again through `resendFinalPayment` on the
`پرداخت تسویه` action, so repeated requests, retries, and ready triggers share one invoice for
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
amount equals the invoice's stored amount and the frozen obligation (see "Pre-checkout and
settlement compare observed, invoiced, and frozen amounts" below), the Order still accepts the
invoice's purpose — a Deposit only in a complete Draft and a Final Payment only in Awaiting Final
Payment — and no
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
**Source:** dev/specs/spec-02.md user stories 27–28 and Implementation Decisions ("Payment observation and settlement"); dev/specs/spec-04.md user stories 35–36 and Implementation Decisions ("Final Payment settlement and release"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-08.md; dev/system-design.md DS12; `src/app/operations/index.ts` (`handleSuccessfulPayment`); tests/tdd/spec-02-ticket-03-test-03.ts, tests/tdd/spec-04-ticket-04-test-04.ts, tests/tdd/spec-08-ticket-08-test-01.ts; commits 6e49973 and edec3d5
**Revisit when:** version 1 gains automatic refunds or a reconciliation queue for anomalous payments

When a successful payment resolves to an invoice but currency or amount does not match, the Order no
longer accepts that invoice purpose — not a complete Draft for a Deposit, not Awaiting Final
Payment for a Final Payment — or an applied unrefunded Payment already exists for that Order and
purpose, the operation still records the Payment for that Order and purpose with `appliedAt = null`,
logs an anomaly, and leaves the Order and other state unchanged. Since spec-08 ticket-08, mismatched
frozen obligation amounts, a payer or chat that does not belong to the Order's Customer, and a
Revision Fee invoice whose Revision Request belongs to another Order are also recorded unattached
this way. A payload that matches no invoice is logged and ignored because there is no Order or
purpose to record it against.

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


## Invoice recovery rechecks eligibility on stored payment-message jobs and suppresses obsolete sends

**Id:** 6cd6ffd6-ce76-4f92-9d03-0ae01e552be7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-04.md, dev/tickets/spec-08/ticket-06.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`InvoiceEnsurePayload`, `buildDepositInvoiceEnsurePayload`, `buildFinalPaymentInvoiceEnsurePayload`, `buildRevisionFeeInvoiceEnsurePayload`, `runInvoiceEnsure`, `attemptInvoiceEnsure`, `handleJob`, `invoiceTargetEligible`); tests/tdd/spec-08-ticket-04-test-02.ts, tests/tdd/spec-08-ticket-04-test-04.ts, tests/tdd/spec-08-ticket-06-test-02.ts, tests/tdd/spec-08-ticket-07-test-04.ts; commits 3ff40cf, 8b4a9ed, and cad0972
**Revisit when:** another payment purpose uses invoice.ensure, the scheduler can cancel or inspect enqueued jobs, or message eligibility needs more than order or request state and an applied Payment

`invoice.ensure` carries `orderId`, `purpose` (`deposit`, `final_payment`, or `revision_fee`),
`invoiceId`, `chatId`, `messageKey`, optional `readyNotice`, and for `revision_fee` a required
non-empty `revisionRequestId`. Its payload's invoice UUID is used for
`os:invoice:<invoiceId>` on every attempt, and `runInvoiceEnsure` re-reads eligibility and the
frozen amount through Orders or Revisions before and after the gateway call: a complete Draft with
`depositStars` and no applied Deposit, Awaiting Final Payment with non-null
`finalPaymentStars` and no applied Final Payment, or a Submitted fee-required Revision Request on
a Delivered Order with a positive integer `feeStars` and no applied request-scoped Payment. A
winning or existing invoice produces a `telegram.send_message` job whose payload is the outgoing
message plus `invoiceCheck: { orderId, invoiceId, purpose, revisionRequestId }`; the message is
scheduled at `max(clock.now(), parent.runAt) + 1 ms` for Deposit and with no offset for Final
Payment and Revision Fee. When `handleJob` later dispatches a `telegram.send_message` job with
`invoiceCheck`, it repeats the same purpose-specific eligibility check for all three purposes,
strips `invoiceCheck` before calling the Gateway, and treats an ineligible target as a completed
suppression rather than an error. For Revision Fee the request id also keys the ensure dedupe and
payment message, so a queued message is suppressed after withdrawal or settlement.

**Reason:** cancellation, settlement, withdrawal, or confirmation can happen while the link
request is in flight or while the payment message waits for retry, and ticket-04/ticket-07 forbid
sending an obsolete link. Storing the check descriptor on the message payload lets the retryable
job re-read current eligibility at send time without a new job kind, a stored foreign key from the
message job, or scheduler cancellation support, which the scheduler seam does not offer. Returning
normally for a suppressed message marks the now-useless job done instead of retrying eight times
or leaving a failed job for a terminal target. The 1 ms offset and parent `runAt` floor keep a
Deposit message enqueued by `invoice.ensure` out of the scheduler batch that just ran the parent:
ticket-05 tests assert one executed job per due pass while the test Clock stays at NOW despite a
future `now` argument, and no spec records whether the same separation is needed beyond that fake
scheduler behavior. The ticket-06 Final Payment path and ticket-07 Revision Fee path schedule
their message jobs at `max(clock.now(), parent.runAt)` with 0 ms offset, and no spec or test
records why they differ or whether those purposes need the same separation. The duplicate-message
consequence of also attempting the message immediately is recorded in `notifications.md`.

**Rejected alternative:** enqueue the payment message without a send-time check (rejected because
a queued message would still be delivered after cancellation, settlement, withdrawal, or
confirmation), throw from `handleJob` when ineligible (rejected because a terminal cancellation or
settlement would burn all retries and end as a failed job), or add scheduler cancellation/lookup
(rejected because the scheduler seam has no such operation and the job remains valid until it
runs). Checking only at `invoice.ensure` time was also rejected because cancellation, settlement,
or withdrawal can race the message send.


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

## First readiness commits durable Final Payment work and reports post-commit failure without rolling back readiness

**Id:** 75d49b9b-8837-48d5-b123-a68a7f09b2b6
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md user story 15 and Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-06.md; `src/app/operations/index.ts` (`uploadDeliverable`, `buildFinalPaymentInvoiceEnsurePayload`, `scheduleInvoiceEnsure`, `attemptInvoiceEnsure`, `runInvoiceEnsure`); tests/tdd/spec-08-ticket-06-test-01.ts, tests/tdd/spec-08-ticket-06-test-04.ts, tests/tdd/spec-04-ticket-02-test-02.ts; commit 8b4a9ed
**Revisit when:** first readiness stops scheduling `invoice.ensure` in its transaction, or link creation can participate in that transaction

`uploadDeliverable`'s In Progress branch registers the Deliverable version, calls
`attachReadyDeliverable`, and, when the Customer chat resolves, schedules `invoice.ensure`
with dedupe key `invoice:final_payment:<orderId>:ensure` and a payload carrying a generated
`invoiceId`, `chatId`, `messageKey: order:<orderId>:ready`, `readyNotice: true`, and the
eight-attempt five-second job policy. If scheduling throws inside the UnitOfWork, the Deliverable
version, Order transition, and job all roll back. After commit
`attemptInvoiceEnsure(payload, { rethrow: true })` runs `runInvoiceEnsure`: it re-reads
eligibility and the frozen `finalPaymentStars` through Orders, requests the XTR link outside the
transaction, then under lock inserts or reads the winning invoice and schedules its payment
message job. If link creation or invoice insert fails after commit, readiness, the Deliverable
version, and the pending `invoice.ensure` job stay committed and recover on a due run, while the
upload call still rejects. The earlier spec-04 ticket-02 tests that asserted rollback of the
version, Order, and notice on invoice or link failure now assert committed readiness, one pending
job, and retry recovery.

**Reason:** spec-08 requires `invoice.ensure` to commit with first readiness and be attempted
only after commit. External Telegram link creation cannot be atomic with the database
transaction, and a transient Telegram or storage failure after readiness must not undo the ready
Order or lose the notice and invoice work; a committed retryable job is what recovers it. Keeping
the schedule call inside the transaction still rolls back when no job was committed. Passing
`rethrow: true` on upload preserves the existing caller-visible failure and ticket-02 rejection
expectation while the committed state and job own retry; deliberate resends pass `false` to
log and swallow.

**Rejected alternative:** keep the former behavior of ensuring the Final Payment invoice and
calling `createInvoiceLink` inside the upload transaction, rolling readiness back on failure.
Rejected because a Telegram outage undid committed readiness and lost the notice instead of
recovering through retry. Swallowing the post-commit upload failure (`rethrow: false`) or
attempting once without a committed job was also rejected: the former hides that the Customer
still has no link and changes the earlier upload failure contract, and the latter loses recovery
if the process stops after commit.

## Final Payment recovery reads the frozen Order half and reuses send-time suppression

**Id:** b32bd101-16bb-4efe-924c-34ebdc8abb47
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md user story 15 and Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-06.md; `src/app/operations/index.ts` (`invoiceTargetEligible`, `buildFinalPaymentInvoiceEnsurePayload`, `runInvoiceEnsure`, `resendFinalPayment`, `handleJob`, `uploadDeliverable`); tests/tdd/spec-08-ticket-06-test-01.ts, tests/tdd/spec-08-ticket-06-test-02.ts, tests/tdd/spec-08-ticket-06-test-03.ts, tests/tdd/spec-08-ticket-06-test-04.ts; commit 8b4a9ed
**Revisit when:** the Final Payment amount can change after Awaiting Final Payment, or another payment purpose uses the shared eligibility check

`invoiceTargetEligible` handles both payment purposes. For `final_payment` it requires the
Order to exist, its state to be `awaiting_final_payment`, `finalPaymentStars` to be non-null,
and no applied Payment for `{ orderId, purpose: "final_payment" }`, and returns the Order's
frozen `finalPaymentStars` as the amount. `runInvoiceEnsure` calls it before requesting the
link and again under lock before inserting or reusing the invoice; neither first readiness nor
`resendFinalPayment` nor retries read Pricing. Deliberate resend from `سفارش‌های من` checks
the owning Customer, state, and non-null `finalPaymentStars`, then schedules the same stable
`invoice.ensure` key with a fresh message key, recovering a missing invoice or resending the
winning link without a second obligation. Payment message jobs carry
`invoiceCheck: { orderId, invoiceId, purpose: "final_payment" }`; `handleJob` repeats the
eligibility check before sending and suppresses the message when the target is no longer
eligible. A replacement upload while Awaiting Final Payment registers only another version and
returns before readiness work, so it creates no new obligation or notice.

**Reason:** the Order's frozen second half is the agreed Final Payment and is the only source
that remains correct after a price publication, a restart without a Pricing pointer, or a
replacement Deliverable. Rechecking state and applied Payment for both purposes extends the
Deposit recovery guarantee to Final Payment so cancellation or settlement while a link request
is in flight or while a combined notice waits for retry suppresses the obsolete obligation or
message. Reusing one eligibility function keeps Deposit and Final Payment from drifting in what
counts as payable.

**Rejected alternative:** compute Final Payment from current Pricing or only consult Pricing on
resend/retry. Rejected because a price raise would change the agreed split and a missing current
version would make an existing obligation unpayable. Scheduling the notice without a send-time
eligibility recheck, or creating a fresh invoice on each retry, was also rejected: the former
could deliver an obsolete payment action after cancellation or settlement, and the latter would
produce multiple live links for one Final Payment.

## Pre-checkout and settlement compare observed, invoiced, and frozen amounts

**Id:** 31eed106-8357-43b1-a88e-31befbbdc6d7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-08.md; `src/app/operations/index.ts` (`handlePreCheckout`, `handleSuccessfulPayment`); tests/tdd/spec-08-ticket-08-test-01.ts; commits 6e49973 and edec3d5
**Revisit when:** a frozen Deposit, Final Payment, or Revision Fee can change after assessment, or obligations can be stored somewhere other than Orders and Revisions

Pre-checkout and settlement for Deposit use `order.depositStars`, for Final Payment use
`order.finalPaymentStars`, and for Revision Fee use `revision.feeStars`. In every case the
frozen amount must be present (non-null, positive integer for the fee) and both the stored
`invoice.amountStars` and the observed `update.totalAmount` must equal it; a mismatch rejects
pre-checkout with the Persian amount message and leaves settlement's recorded Payment
unattached. Obligations are loaded through Orders or Revisions, never through Pricing or the
price pointer. Pre-checkout for a Revision Fee also requires the Order still `delivered`
alongside the Submitted request, and settlement repeats that Order lifecycle check.

**Reason:** the frozen Order half or Revision Fee is the amount the Customer agreed to and the
only figure that stays valid after a price publication, restart, or pointer removal; the invoice
row alone can lag or be corrupt, so a stale or altered invoice could otherwise charge or settle
an amount that differs from the frozen obligation. Pre-checkout is the gate before Stars move
and settlement is authoritative after they move, so both must repeat the comparison rather than
trusting an earlier approval or a single stored row. Reading through Orders and Revisions keeps
existing obligations valid during the pricing outage when the pointer is gone.

**Rejected alternative:** compare the observed amount only with `invoice.amountStars` as Deposit
and Final Payment did before ticket-08, or read the current Pricing amount at either gate. The
first lets a corrupt or stale invoice authorize an amount different from the frozen obligation;
the second would reprice agreed work and fail during a pricing outage.

## Settlement re-checks user and chat Customer ownership before applying

**Id:** 2464a8ee-2394-4543-a881-5539fd636af6
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-08.md; `src/app/operations/index.ts` (`orderCustomerMatches`, `handlePreCheckout`, `handleSuccessfulPayment`); tests/tdd/spec-08-ticket-08-test-01.ts; commits 6e49973 and edec3d5
**Revisit when:** Telegram guarantees a successful payment's payer and chat belong to the invoice's intended Customer, or the Customer ownership model changes

`orderCustomerMatches` requires the Order to exist, `customers.resolveByTelegramUser(update.userId)`
and `customers.requireByChat(update.chatId)` both to resolve, and both resolved phones to equal
`order.customerPhone`; a `CUSTOMER_UNVERIFIED` throw from `requireByChat` means no match rather
than an error. Pre-checkout applies this check before amount and lifecycle validation, and
`handleSuccessfulPayment` applies it again for Deposit, Final Payment, and Revision Fee after
recording the observed charge; a foreign user or foreign chat logs `order_not_payable`, leaves
the Payment unattached, and changes no Order, Revision, or job state.

**Reason:** pre-checkout ok is not proof of who pays; Telegram can deliver a successful payment
for a shared invoice, from another user or chat, or after a pre-checkout rejection, so settlement
must enforce the same two-binding ownership definition itself. Checking both the Telegram user and
the querying chat preserves the spec's rule that a user bound to the Customer querying from a chat
bound to someone else is not the owner; recording the charge before the check still preserves the
audit record of Stars that already moved and makes it visible to the Manager for refund.

**Rejected alternative:** rely on the pre-checkout ownership approval, or check only
`telegramUserId` on settlement. Rejected because settlement may follow no approval or an old one
and the spec treats the chat binding as part of ownership; dropping a foreign charge instead of
recording it unattached was rejected because it erases the record of money received.
