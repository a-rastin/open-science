---
name: payments.md
---

# Payments

## A Deposit invoice is linked with Telegram before it is recorded

**Id:** ef3e545c-cf52-4d64-b55e-7f3e9bd33b3e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md Implementation Decisions ("Invoices"); dev/system-design.md §4.3; `src/app/operations/index.ts` (`ensureDepositInvoice`); tests/tdd/spec-02-ticket-02-test-01.ts
**Revisit when:** the Telegram Gateway can create an invoice without a link, or invoices are reconciled from Telegram

A Deposit invoice is created with a generated id and payload `os:invoice:<invoiceId>`, then
`createInvoiceLink` is called for the Order's frozen Deposit amount in `XTR`. Only after Telegram
returns a link is the invoice inserted in Payments; if the gateway call fails, no invoice exists.

**Reason:** the Telegram link is obtained from an external service that can fail. Recording first
would leave an invoice row with a missing or placeholder link and require a recovery state or
cleanup; calling first keeps every stored invoice payable and makes a failed attempt a clean retry.

**Rejected alternative:** insert the invoice with a nullable link, then call `createInvoiceLink`
and update the row. Rejected because a gateway failure would leave an unusable persisted invoice,
requiring every reuse path to detect an unlinked row and finish or replace it before the Customer
could pay.

## One Deposit invoice is reused per Order and purpose

**Id:** aec87ced-8d03-4850-ba23-06bc0024eb26
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 20 and Implementation Decisions ("Invoices"); dev/system-design.md §4.3; `src/app/operations/index.ts` (`ensureDepositInvoice`); `src/modules/payments/index.ts`
**Revisit when:** invoices can be reissued or invalidated, or multiple invoice purposes per Order are added

A Deposit request first looks up the existing invoice for `{ orderId, purpose: "deposit" }` and
resends its link; `createInvoiceLink` is called only when none exists. The invoice payload is
unique, so a duplicate cannot create a second payable link for the same Deposit.

**Reason:** repeated requests — such as resending the payment message from `سفارش‌های من` — must
point at the same invoice. Creating a fresh link each time would give the Customer multiple live
links for one Deposit, allowing a second payment for the same half.

**Rejected alternative:** issue a new invoice on every request. Rejected because it produces
conflicting invoices and payable links for one Order and purpose, and the persistence invariant
allows only one invoice for that target.

## Pre-checkout validates the Deposit but does not settle it

**Id:** f4166231-99f1-40e9-a12e-e6fbc0cdb4a6
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 23 and Implementation Decisions ("Payment observation and settlement"); dev/system-design.md §4.3; `src/app/operations/index.ts` (`handlePreCheckout`)
**Revisit when:** Telegram changes the pre-checkout guarantee, or a payment method can be confirmed before completion

Answering `pre_checkout_query` only checks that the payload resolves to an invoice, the querying
Telegram user maps to the invoice Order's Customer, currency is `XTR`, amount equals the invoice's
stored Deposit, the Order is a complete Draft, and no applied unrefunded Deposit exists. It answers
ok or a Persian rejection and changes no Order, Payment, or invoice state; only an observed
`successful_payment` can record and apply the Deposit.

**Reason:** Telegram's pre-checkout query is permission to proceed with payment, not proof that
Stars moved; the Customer can still cancel or the payment can fail after ok is answered. Marking
the Deposit applied or moving the Draft to Awaiting Acceptance at that point would put an unpaid
Order into the Manager's queue. The same eligibility checks are required again when settlement is
applied, so money is attached only to a still-eligible Order.

**Rejected alternative:** mark the Deposit applied and advance the Order when answering
pre-checkout ok. Rejected because no verified payment has occurred yet; the Order would show as
awaiting the Manager before any Stars were transferred, and a failed or abandoned payment would
leave no verified record to reconcile.
