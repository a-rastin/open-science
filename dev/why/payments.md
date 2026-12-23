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
