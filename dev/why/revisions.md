---
name: revisions.md
---

# Revisions

## Revision support stays optional in Operations scopes and dependencies for earlier harnesses

**Id:** ba47b81f-abc4-4961-b45b-549f0d79cc97
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** `src/app/operations/index.ts` (`OperationsScope.revisions`, `availableRevisions`, `createOperations`, `orderActionsKeyboard`, `showOrderDetail`, `startRevisionIntake`, `loadOwnedRevision`, `handleRevisionIntakeMessage`, `handleJob`); earlier Operations harnesses in `tests/tdd/spec-02-ticket-04-harness.ts`, `tests/tdd/spec-03-ticket-04-harness.ts`, `tests/tdd/spec-03-ticket-05-harness.ts`, `tests/tdd/spec-03-ticket-06-harness.ts`, `tests/tdd/spec-04-ticket-01-harness.ts`, `tests/tdd/spec-04-ticket-02-harness.ts`, and `tests/tdd/spec-04-ticket-04-harness.ts`; `tests/tdd/spec-05-ticket-01-harness.ts`; commits d4a364d and 0bfa237
**Revisit when:** earlier ticket harnesses supply Revisions and a Manager chat id, or OperationsScope and OperationsDependencies stop accepting partial revision wiring

`OperationsScope` carries `revisions?: Revisions`, and `availableRevisions(scope)` treats it as present only when `findActiveForOrder` is a function. Without it, Order detail renders no revision actions or fee status and revision callbacks and intake are refused without side effects, while the rest of Order detail still works. `OperationsDependencies.managerChatId` is also optional; the forward job payload uses `chatId: managerChatId ?? ""`. The new spec-05 harness supplies both, while earlier spec-02, spec-03, and spec-04 harnesses construct scopes and `createOperations` without them.

**Reason:** those earlier harnesses predate the Revisions module, and the existing Operations patterns already keep later-ticket dependencies optional to avoid rewriting earlier ticket tests. The trade-off is that a composition that omits `revisions` silently hides revision actions instead of failing at startup, an adapter exposing only `findActiveForOrder` still breaks other revision operations at runtime, and omitting `managerChatId` schedules forward jobs addressed to an empty chat id.

**Rejected alternative:** require `revisions` on every Operations scope and `managerChatId` on every `createOperations` call and update all earlier harnesses. Rejected because it modifies earlier tickets' tests and seams for a later ticket's dependency.

## Revision .docx forward jobs carry the Telegram reference in the payload and bypass Deliverable release lookup

**Id:** 3b7b96c3-cdc6-427b-a425-77c05b3d05e7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user story 35 and Implementation Decisions ("Revision Request content and intake"); dev/tickets/spec-05/ticket-01.md; `src/app/operations/index.ts` (`handleRevisionIntakeMessage`, `handleJob`); `src/modules/revisions/index.ts` (`RevisionRequest`); `tests/tdd/spec-05-ticket-01-test-06.ts`; commits d4a364d and 0bfa237
**Revisit when:** Telegram or the scheduler gains a dedicated file-forward job, or customer-submitted revision documents become Deliverable versions

Intake schedules `telegram.send_document` in the submission/edit transaction with dedupe key `revision:<requestId>:docx:<fileUniqueId>`, `runAt` equal to the current Clock instant, `maxAttempts: 8`, `backoffMs: 5000`, and payload `{ revisionRequestId, chatId, fileId, fileName }`. The job handler tests `typeof payload.fileId === "string"` before the Deliverable order/version lookup and calls the Gateway file-reference `sendDocument` directly with the payload's chat, file id, and file name. It never loads the request or Deliverables, never reads package bytes, and never checks customer release.

**Reason:** a revision `.docx` is attached to a Revision Request and has no Deliverable version row; it is forwarded to the Manager as a Telegram file reference because server-side download is forbidden. Carrying the stored reference in the payload keeps the forwarding job independent of customer release rules, while the dedupe key absorbs retries and duplicate receipts for one file unique id and still lets a replacement document with a new unique id enqueue its own forward. A failed send leaves the job pending for scheduler retry instead of changing request or Order state.

**Rejected alternative:** route revision documents through `handleSendDocumentJob` by registering the uploaded file as a Deliverable version or carrying an order/version reference. Rejected because a customer's revision document is not a Deliverable package and registering one would enter the append-only customer version history, resend, and release checks. A separate job kind was also rejected because the specification fixes `telegram.send_document` as the forward job kind.

## A missing first delivered Deliverable makes the Revision fee-required

**Id:** 3ac12cf7-abf1-4f68-acd9-16275dcab9f3
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 21 and 23 and Implementation Decisions ("Revision Window and entitlement"); `src/modules/revisions/index.ts` (`feeRequiredAt`); `tests/tdd/spec-05-ticket-01-test-04.ts`; commits d4a364d and 0bfa237
**Revisit when:** a Delivered Order can exist without a released Deliverable, or fee eligibility stops deriving its window from the first delivered time

When `deliverables.firstDeliveredAt(orderId)` returns `null`, `feeRequiredAt` grants no free revision and submission stores `feeRequired: true`.

**Reason:** the Revision Window has no start or end without a first released Deliverable, so being inside the window cannot be established. The free path is the exception and requires positive evidence of being at or before the window end with an unspent entitlement; requiring the fee fails closed instead of granting a free revision from unknown timing, while still letting a Delivered Order accept the request.

**Rejected alternative:** throw an invariant error or treat the missing anchor as inside the window and free. Rejected because submission is allowed whenever the Order is Delivered, so throwing would block a valid request, and treating it as free would grant an entitlement with no recorded window evidence.

## Revision Fee invoices are keyed by Revision Request, not only Order and purpose

**Id:** 217ba098-aaf9-4e14-a792-bdb422318d60
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 14, 25, and 27 and Implementation Decisions ("Submission and fee invoice"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-05/ticket-02.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`buildRevisionFeeInvoiceEnsurePayload`, `scheduleInvoiceEnsure`, `runInvoiceEnsure`, `payRevisionFee`, `handleRevisionIntakeMessage`); `src/modules/payments/index.ts` (`InvoiceTarget`, `ensureInvoice`); `tests/tdd/spec-05-ticket-02-test-01.ts`, `tests/tdd/spec-08-ticket-07-test-04.ts`; commits 64d4637, 250b475, and cad0972
**Revisit when:** an Order can hold only one outstanding Revision Fee invoice, or Revision Fee invoices are reconciled by Order rather than by request

A Revision Fee invoice uses target `{ orderId, purpose: "revision_fee", revisionRequestId }`. New chargeable submission and unpaid confirmation schedule `invoice.ensure` with dedupe key `invoice:revision_fee:<requestId>:ensure` and payment message key `invoice:revision_fee:<requestId>:send`; the pay action schedules the same ensure key. The request id rather than the generated invoice id keeps repeated ensures, retries, and the pay action coalesced even when a new payload's generated `invoiceId` differs from the already winning invoice. `runInvoiceEnsure` reuses the invoice for the request's target, so two sequential fee-required requests on the same Order receive distinct invoices and distinct `os:invoice:<invoiceId>` payloads. Content edits keep the same request, assessment, invoice, and payment linkage without re-ensuring or resending.

**Reason:** Deposit and Final Payment are one per Order and purpose because an Order pays each once. A Revision Fee belongs to a Revision Request, and one Order can later produce another request after withdrawal or fulfilment, so keying only by Order and purpose would let a new request reuse an earlier request's invoice and payment linkage, and an old payable link could settle the wrong request. Adding `revisionRequestId` preserves the Order linkage while isolating requests, and the request-keyed dedupe/message keys remain stable before the winning invoice id is known. Reusing the stored invoice row and link across repeated pay actions avoids conflicting payable links for one request.

**Rejected alternative:** key Revision Fee by `{ orderId, purpose }` alone like Deposit and Final Payment, or issue a fresh invoice per pay action. Keying by Order and purpose was rejected because sequential requests would collide on one invoice and its payload; issuing a new invoice per request to pay was rejected because repeated pay actions would produce multiple live links for the same Revision Fee.

## A failed Revision Fee invoice link rolls back the Submitted request

**Id:** 49dab0f4-6120-440e-8fb9-70ef33af7068
**Type:** decision
**Status:** superseded
**Evidence:** inferred
**Source:** dev/specs/spec-05.md Implementation Decisions ("Submission and fee invoice"); dev/tickets/spec-05/ticket-02.md; `src/app/operations/index.ts` (`handleRevisionIntakeMessage`, `ensureRevisionFeeInvoice`); `src/modules/payments/index.ts` (`ensureInvoice`); `tests/tdd/spec-05-ticket-02-test-01.ts`; commits 64d4637 and 250b475
**Revisit when:** invoice link creation moves to a durable job or a Submitted request may exist without a payable invoice

Superseded by "Revision Fee assessment commits durable invoice.ensure instead of rolling back the Submitted request" below.

For a new Submitted request with `feeRequired` true, `handleRevisionIntakeMessage` calls `ensureRevisionFeeInvoice` inside the same `uow.run` transaction that creates the request and schedules the `.docx` forward and payment message jobs. `ensureInvoice` calls Telegram `createInvoiceLink` before recording the invoice; if it throws, the whole transaction rolls back, leaving no Submitted request, invoice, or scheduled job, and the error propagates to the intake handler rather than being translated into a revision validation reply.

**Reason:** `ensureInvoice` cannot persist an invoice without a link, and the specification requires the Revision Fee invoice to be ensured in the submission transaction. Committing the request first would briefly create a fee-required Submitted request with no payable invoice and no payment message, forcing the pay action or later confirmation to recover the missing fee artifacts and hiding the Telegram failure from the submission response. Rolling back keeps the request's fee state and invoice linkage consistent and lets the Customer simply resend the request.

**Rejected alternative:** commit the Submitted request, then create the invoice and payment message in a separate transaction or durable job. Rejected because it introduces a recovery state where a fee-required Submitted request has no invoice, and the submission would report success even though the fee payment path failed to materialize.

## Revision Fee pre-checkout enforces the fixed 100-Star fee, not only the stored invoice amount

**Id:** d5c30150-29b0-4115-bdf2-9ea17c69d4c9
**Type:** decision
**Status:** superseded
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 28-29 and Implementation Decisions ("Revision Fee pre-checkout and settlement"); dev/tickets/spec-05/ticket-03.md; `src/app/operations/index.ts` (`handlePreCheckout`, `REVISION_FEE_STARS`); tests/tdd/spec-05-ticket-03-test-03.ts; commits 58913af and 70fac27
**Revisit when:** the Revision Fee amount becomes configurable or per-Order, or pre-checkout stops checking a stored invoice's own amount

Superseded by "Frozen Revision Fee governs confirmation and pre-checkout amount checks" below.

For a `revision_fee` invoice, pre-checkout still requires the querying amount to equal the stored invoice amount, then additionally requires both `invoice.amountStars` and `update.totalAmount` to equal `REVISION_FEE_STARS` (100), rejecting with the amount mismatch message when either differs. This is stricter than the Deposit and Final Payment path, which compares the observed amount only to the invoice row.

**Reason:** the Revision Fee is a fixed specification amount, unlike an Order's frozen Deposit or Final Payment quote. A stored `revision_fee` invoice whose amount is not 100 Stars is invalid data, so an observed 50-Star charge matching that row must still be refused before money moves. Pre-checkout remains the last permission gate before Stars leave the Customer.

**Rejected alternative:** rely on the stored invoice amount alone, as Deposit and Final Payment do. Rejected because that would authorize payment of a corrupt or misconfigured Revision Fee invoice instead of preventing the wrong charge.

## Revision Fee pre-checkout eligibility and paid lookup follow the Revision Request

**Id:** bc01682f-07bf-4d0f-913b-cc48e7f162ec
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 19, 28 and Implementation Decisions ("Revision Fee pre-checkout and settlement", "Submission and fee invoice"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-05/ticket-03.md, dev/tickets/spec-08/ticket-08.md; `src/app/operations/index.ts` (`handlePreCheckout`, `REVISION_FEE_STALE_MESSAGE`, `REVISION_FEE_NOT_REQUIRED_MESSAGE`, `REVISION_FEE_ALREADY_PAID_MESSAGE`); tests/tdd/spec-05-ticket-03-test-01.ts, tests/tdd/spec-05-ticket-03-test-03.ts, tests/tdd/spec-05-ticket-03-test-04.ts, tests/tdd/spec-08-ticket-08-test-01.ts; commits 58913af, 70fac27, and edec3d5
**Revisit when:** a fee-required request can pay outside the Submitted state, a Revision Fee Payment can cover multiple requests, or Order state stops being implied by request state

After the shared invoice, owner, currency, and amount checks, a `revision_fee` pre-checkout resolves the invoice's Revision Request and succeeds only when the request exists on the invoice's Order, has status `submitted`, has `feeRequired` true, and has no applied unrefunded `revision_fee` Payment for that `revisionRequestId`. Since spec-08 ticket-08 it also requires the Order itself to be `delivered`, rejecting a non-Delivered Order with the stale message. It returns before the generic Order-state `payable` check used for Deposit and Final Payment. A missing request, or a composition without Revisions support, is rejected as not found; a non-Submitted request is rejected as stale, including Confirmed, Fulfilled, and Withdrawn; `feeRequired: false` gets the free-revision rejection.

**Reason:** the fee belongs to one Revision Request, and only the Submitted request still accepts payment. Editing preserves the request and its invoice, while confirmation, fulfilment, or withdrawal ends its payability even though the Order may still exist in another state; a later request on the same Order owns its own fee. Scoping the applied lookup by `revisionRequestId` prevents an earlier paid fee from blocking a new request, and `findApplied` ignoring refunded payments lets a refunded fee be paid again instead of locking the request out permanently.

**Rejected alternative:** reuse the generic Order-state `payable` gate and Order-and-purpose applied lookup. Rejected because Order state does not distinguish which Revision Request the invoice pays for, so a stale invoice could be approved after its request left Submitted and a fee paid on an earlier request would wrongly block payment for a newer one.

## Revision Fee settlement resolves the request before recording and scopes eligibility to it

**Id:** 463c9f1c-2a35-4b70-b296-092df4b53f5f
**Type:** decision
**Status:** superseded
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 30–32 and Implementation Decisions ("Revision Fee pre-checkout and settlement"); dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-05/ticket-04.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`handleSuccessfulPayment`, `REVISION_FEE_RECORDED_MESSAGE`); `src/modules/payments/index.ts` (`recordSuccessfulPayment`, `findApplied`); tests/tdd/spec-05-ticket-04-test-01.ts, tests/tdd/spec-05-ticket-04-test-03.ts, tests/tdd/spec-05-ticket-04-test-04.ts, tests/tdd/spec-08-ticket-07-test-04.ts; commits a5549b9, 6261930, and cad0972
**Revisit when:** a Revision Fee Payment can be recorded without an existing Revision Request, or request-scoped eligibility and frozen-fee checks move into Payments

Superseded by "Revision Fee settlement records the charge against the known invoice Order and keeps foreign requests unattached" below.

For a `revision_fee` invoice, `handleSuccessfulPayment` resolves the invoice's Revision Request before calling `recordSuccessfulPayment`. If Revisions support is absent, `invoice.revisionRequestId` is null, the request does not exist, or `revision.orderId` differs from the invoice's Order, it logs a `payment_anomaly` and returns without recording a Payment or replying. Once the request resolves, it records the Payment with observed amount and request reference, then requires currency `XTR`, observed amount equal to both the stored invoice amount and the request's positive integer `feeStars`, request status `submitted` with `feeRequired` true, and no applied unrefunded `revision_fee` Payment for that `revisionRequestId`. Each failed check leaves the newly recorded Payment unattached, logs an anomaly, and changes no request, Order, or job state.

**Reason:** the Revision Fee belongs to one Revision Request, so an invoice whose request cannot be resolved has no valid target and must be treated like an unknown payload rather than pointing a Payment at a missing or foreign request. Once a real request exists, a mismatched, late, or duplicate charge still means Stars moved and must remain recorded for refund, while the request-scoped applied lookup and frozen-fee check repeat the pre-checkout gate so a stale or corrupt invoice cannot attach a payment to work it does not cover.

**Rejected alternative:** record an unattached Payment using the invoice's `revisionRequestId` even when the request is missing, or apply a request-resolved Payment without re-checking amount, fee state, and applied status. Rejected because the first creates an orphan Payment that cannot be tied to an Order's request and the second lets a mismatched or duplicate fee count toward confirmation. Ignoring every invalid Revision Fee observation was also rejected because it would erase the refund record for real Stars.

## Withdrawal keeps a paid Revision Fee attached and unrefunded for a separate Manager refund

**Id:** 9c2a4bbc-8af3-42e6-9549-211b17e00bb4
**Type:** decision
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user story 19 and Implementation Decisions ("Submission and fee invoice"); dev/tickets/spec-05/ticket-04.md; `src/modules/revisions/index.ts` (`withdraw`); `src/app/operations/index.ts` (`withdrawRevisionRequest`, `handleSuccessfulPayment`); tests/tdd/spec-05-ticket-04-test-05.ts; commits a5549b9 and 6261930
**Revisit when:** Manager refunds gain an automatic path or withdrawal is allowed to release a paid fee

Withdrawing a Submitted request changes only its status, withdrawal time, and the active-request slot; it does not touch Payments, clear `appliedAt`, or call a refund. A paid Revision Fee therefore remains recorded and applied but unrefunded, and replaying its charge is still a no-op by charge id. Independently, `findApplied` ignores refunded Payments, so after the Manager marks a fee refunded a new successful payment for the same Submitted fee-required request can be applied.

**Reason:** a Customer may withdraw after paying, and the money must not vanish from the record; refund is an explicit Manager action separate from request withdrawal, matching the Order-cancellation rule. Leaving the Payment attached also preserves the audit trail and lets an already-recorded charge deduplicate, while refunded-fee exclusion prevents a refunded charge from permanently blocking a replacement payment.

**Rejected alternative:** automatically refund or unattach the fee when a paid request is withdrawn. Rejected because it couples withdrawal to money movement and the refund gateway, can fail withdrawal on a gateway error, and would erase or silently reopen a paid fee outside the Manager's refund flow.

## Revision Fee confirmation reply is sent after the settlement transaction commits

**Id:** cfbb114a-3533-47f8-844c-9dbf7d2e8f27
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user story 31 and Implementation Decisions ("Revision Fee pre-checkout and settlement"); dev/tickets/spec-05/ticket-04.md; `src/app/operations/index.ts` (`handleSuccessfulPayment`, `REVISION_FEE_RECORDED_MESSAGE`); tests/tdd/spec-05-ticket-04-test-01.ts, tests/tdd/spec-05-ticket-04-test-02.ts, tests/tdd/spec-05-ticket-04-test-06.ts; commits a5549b9 and 6261930
**Revisit when:** the confirmation reply must survive a Telegram send failure, or successful-payment reply delivery is unified with scheduled confirmation messages

On an applied Revision Fee, `handleSuccessfulPayment` stores the Persian confirmation in a local `settledReply` while inside `uow.run`, lets the transaction commit the Payment and `appliedAt`, then calls `gateway.sendMessage` after the transaction. A failure while marking applied rolls back the Payment and returns no reply; the charge can settle on Telegram redelivery. The reply itself is not enqueued as a durable job, so a post-commit send failure is not retried because a redelivered charge is deduplicated before the reply is set again.

**Reason:** the Customer should be told the fee is recorded only after the Payment and applied marker are committed, and this ticket specifies a reply to the successful payment rather than a durable confirmation job like the Deposit path. Sending after commit avoids a message job row for a single confirmation and makes a rolled-back settlement silent. The trade-off is accepted: no reply retry if Telegram fails after commit.

**Rejected alternative:** enqueue a durable `telegram.send_message` job inside the settlement transaction, as Deposit settlement does. Rejected because the specification calls for a reply to the observed payment and no follow-up scheduled action, so a message job would add scheduler state for a single confirmation; the reply is instead coupled to the committed transaction, accepting that delivery is not retried after a post-commit send failure.

## Failed fee-path confirmation commits fee setup before reporting REVISION_FEE_UNPAID

**Id:** 730cbb97-78d8-4e90-b11c-8fd7dacac74c
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 24, 26, and 38 and Implementation Decisions ("Confirmation"); dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-05/ticket-05.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`confirmRevision`, `scheduleInvoiceEnsure`, `attemptInvoiceEnsure`); `src/modules/revisions/index.ts` (`markFeeRequired`); tests/tdd/spec-05-ticket-05-test-04.ts, tests/tdd/spec-08-ticket-07-test-03.ts; commits cf20127, dc113a0, and cad0972
**Revisit when:** confirmation stops needing an invoice or payment message at reveal time, or fee setup moves to a separately retried job

When `Operations.confirmRevision` takes the fee path and `payments.findApplied` finds no applied unrefunded Revision Fee Payment matching the request's frozen `feeStars`, it still calls `markFeeRequired`, schedules durable `invoice.ensure`, then records an `unpaid` flag and returns `null` from the `uow.run` callback. Only after the transaction commits does it call `attemptInvoiceEnsure(payload, { rethrow: false })` and throw `DomainError("REVISION_FEE_UNPAID", ...)`. The request stays Submitted with its frozen fee, the Order stays Delivered, no entitlement is spent, and no `revision.deadline_due` job is scheduled, but `fee_required: true`, the fee fields, and the `invoice.ensure` job (and invoice/message once ensured) persist.

**Reason:** a free-eligible request can reach confirmation after the 30-day Revision Window closed or after another confirmation spent the entitlement, and its stored `fee_required` is still false with no invoice. Throwing inside the transaction would roll back the fee-required flip, frozen assessment, and `invoice.ensure` work, leaving a request that can neither be paid by the Customer nor confirmed by a retry; committing this setup while still refusing confirmation keeps the unpaid gate side-effect-free for the Revision and Order lifecycle while letting the Manager retry after payment. The throw is deferred past `uow.run` because the transaction wrapper rolls back on error, and `rethrow: false` lets a link failure remain logged rather than replacing the unpaid outcome.

**Rejected alternative:** throw `REVISION_FEE_UNPAID` directly inside the transaction. Rejected because rollback would erase the fee-required state, frozen fee, and payment/ensure work the Customer needs to pay for a request that became fee-required only at confirmation. Deferring invoice and payment-message creation to a separate job after rollback was also rejected because a failed enqueue would leave a fee-required request with no payable invoice or message.

## Confirmation re-checks free eligibility in-transaction and falls through to the fee path

**Id:** 98231c94-f98e-40d9-9a91-f0a9867a86a1
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 24 and 36 and Implementation Decisions ("Revision Window and entitlement", "Confirmation"); dev/tickets/spec-05/ticket-05.md; `src/app/operations/index.ts` (`confirmRevision`); `src/modules/revisions/index.ts` (`confirmFree`, `markFeeRequired`, `confirmFee`); tests/tdd/spec-05-ticket-05-test-02.ts, tests/tdd/spec-05-ticket-05-test-04.ts; commits cf20127 and dc113a0
**Revisit when:** confirmation splits free eligibility into a pre-transaction check, or a failed free attempt rejects instead of falling through to the fee path

`Operations.confirmRevision` first calls `Revisions.confirmFree` inside its UnitOfWork transaction. `confirmFree` re-reads the request and returns `null` rather than throwing when `fee_required` is already true, when `feeRequiredAt` re-evaluates true (past the inclusive window end, missing first delivered anchor, or entitlement already spent), or when the conditional `spendEntitlement` loses a race. On `null`, the same transaction immediately marks the request fee-required, ensures the invoice, and takes the paid or unpaid fee path; only the confirming path updates the request, calls `orders.enterRevision` for the guarded Delivered → In Revision transition, and schedules `revision.deadline_due`.

**Reason:** eligibility computed at submission is only a prediction: the window can close, another request can consume the single entitlement, or concurrent confirmations can pass an eligibility read before either spends. Re-evaluating inside the confirmation transaction and treating a failed free claim as "not free" makes the exact boundary and conditional entitlement spend govern the write, so only one confirmation can claim the entitlement and a late free-eligible request still gets the payable fee path instead of an error requiring resubmission.

**Rejected alternative:** trust the stored `fee_required` from submission, or pre-check eligibility with a read before opening the confirmation transaction and reject mismatches. Rejected because window end and entitlement can change between the read and the writes, and two concurrent confirmations could both observe an unspent entitlement. Rejecting a free candidate that loses the spend race with a stale error was also rejected because the specification requires it to switch to the fee path at confirmation.

## Revision fulfilment branches in the deliverable upload path and returns to Delivered through a dedicated guarded transition

**Id:** ab7da2fe-dff0-4281-abfb-8e5e5023fc27
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 44-48 and Implementation Decisions ("Fulfilment and new Deliverable version"); dev/tickets/spec-05/ticket-06.md; `src/app/operations/index.ts` (`uploadDeliverable`); `src/app/server.ts` (`uploadDeliverableRoute`, `orderDetailPage`); `src/modules/ordering/index.ts` (`completeRevision`); `src/modules/revisions/index.ts` (`fulfil`); tests/tdd/spec-05-ticket-06-test-01.ts through spec-05-ticket-06-test-06.ts; commit 601e38c
**Revisit when:** revision uploads get their own route or operation, or Order return to Delivered can share the readiness transition without side effects

The existing deliverable upload form and route accept an In Revision Order only when revisions support is wired. The route looks up the active Revision Request and requires status `confirmed` before writing temporary bytes or relaying to Telegram. Inside the single upload transaction, `uploadDeliverable` takes the In Revision branch only with an active confirmed request, registers the next append-only Deliverable version with `revisionRequestId`, marks that version delivered, calls `revisions.fulfil` to set Fulfilled with fulfilment time, calls the new `orders.completeRevision` for the guarded In Revision → Delivered transition, and schedules `telegram.send_document` with dedupe key `deliver:<orderId>:<version>` when a Customer chat is bound. Old versions are untouched, so the earliest delivered timestamp stays the Revision Window anchor.

**Reason:** reusing the existing upload pipeline keeps validation, the 50 MB limit, process-wide serialization, relay, temp cleanup, and metadata rules identical to the first Deliverable, while checking state and the Confirmed request before writing or relaying avoids leaving a stale upload's file or unreferenced Telegram document behind. A dedicated `completeRevision` mirrors the guarded `enterRevision` transition and cannot accidentally trigger the In Progress readiness effects (Final Payment invoice and ready notice), and performing version registration, release, request fulfilment, Order transition, and job scheduling in one UnitOfWork rolls all of them back together on failure.

**Rejected alternative:** add a separate revision upload route or operation, or mark the Order Delivered with a generic update or by reusing `attachReadyDeliverable`. A separate path duplicates the multipart, validation, relay, and cleanup pipeline; reusing readiness would repeat or require suppressing Final Payment and notice side effects, and an unguarded update would lose the conditional In Revision guard against a concurrent change.

## Revision deadline handling is Confirmed-scoped and stale guard misses complete the due job silently

**Id:** 0b0eaed1-4270-418e-8806-590b5e7031ee
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 41–42 and Implementation Decisions ("Deadlines and overdue"); dev/tickets/spec-05/ticket-07.md; `src/modules/revisions/index.ts` (`markDeadlineMissed`); `src/app/operations/index.ts` (`confirmRevision`, `handleJob`); `src/app/server.ts` (`isRevisionOverdue`, `orderDetailPage`, `revisionsPage`); tests/tdd/spec-05-ticket-07-test-01.ts, tests/tdd/spec-05-ticket-07-test-02.ts, tests/tdd/spec-05-ticket-07-test-03.ts; commits 06bc054 and 01ede3b
**Revisit when:** a Fulfilled or Withdrawn Revision Request must keep showing a historical overdue marker, or Revision deadline marking moves away from the conditional Confirmed guard

`Revisions.markDeadlineMissed(id)` re-reads the request and writes only when `status` is `confirmed`, `deadlineMissedAt` is null, `turnaroundDeadlineAt` is non-null, and the execution-time Clock is at or after the deadline. It stores `deadlineMissedAt = now` (the run's Clock time, not the scheduled due instant) and `updatedAt`, using `repository.updateIfStatus(next, "confirmed")`, and returns `null` on any guard miss or lost conditional write. `Operations.handleJob` throws only for an invalid payload or missing request or Revisions wiring; a request fulfilled or withdrawn before a retry yields `null` and the job completes. `isRevisionOverdue(request, now)` returns false unless `status` is `confirmed`, then true when `deadlineMissedAt` is set or `now` is strictly after `turnaroundDeadlineAt`. The exact deadline instant is not overdue, and a persisted marker on a Fulfilled or Withdrawn request is not shown as overdue in the revisions queue or Order detail.

**Reason:** only a Confirmed Revision Request is still waiting on the fixed four-day turnaround for Manager judgment; Fulfilled and Withdrawn requests are already resolved. Unlike an Order's historical missed-Deadline marker, which outranks state, the Revision marker should stop displaying overdue once the request leaves Confirmed, and a stale retry must neither mark it nor turn an already-satisfied guard into a failed or retried job. Recording the run's Clock time matches the Order policy of preserving the first observed miss rather than the agreed due instant, and the conditional write keeps a concurrent fulfilment from receiving a late marker.

**Rejected alternative:** mirror Order semantics by letting the persisted marker outrank state in overdue visibility and having `markDeadlineMissed` throw like `Orders.markDeadlineMissed` when the conditional update loses a race. Rejected because a Fulfilled or Withdrawn request would remain flagged overdue after the Manager resolved it, and a retry racing fulfilment would fail and retry for an outcome that is already correct. Storing the turnaround deadline or scheduled run time instead of the execution Clock was also rejected for the same reason as Orders: it conflates the agreed due instant with the first observed miss.

## Unpaid revision confirmation re-attempts the stored fee message after commit

**Id:** cf2b5410-4537-4428-b960-4d0f5080085a
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-06.md user stories and Implementation Decisions ("Gate behavior and lifecycle separation", "Modules and ownership"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-06/ticket-03.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`confirmRevision`, `runInvoiceEnsure`, `attemptInvoiceEnsure`, `attemptMessage`); tests/tdd/spec-06-ticket-03-test-02.ts, tests/tdd/spec-06-ticket-03-test-03.ts, tests/tdd/spec-08-ticket-07-test-04.ts; commits b7137a0, 1747048, and cad0972
**Revisit when:** each confirmation is expected to enqueue a fresh fee-message job, or the fee message resend gains durable retry semantics

`confirmRevision` schedules `invoice.ensure` inside its UnitOfWork transaction, captures the payload, and after the transaction commits and only when `unpaid` is true calls `attemptInvoiceEnsure(payload, { rethrow: false })` before throwing `REVISION_FEE_UNPAID`. `runInvoiceEnsure` finds the existing per-request invoice, schedules its payment message with key `invoice:revision_fee:<requestId>:send`, and returns that message; `attemptInvoiceEnsure` attempts it immediately through `attemptMessage`, which catches send errors and logs `notification_immediate_failed`, so a Telegram failure does not replace the unpaid error. No new invoice or Payment row is created; the resend reuses the existing per-request Revision Fee invoice link and message.

**Reason:** confirmation after a fee refund must visibly re-send the existing fee message without duplicating the invoice, Payment, or per-request scheduler state. The stored payment message job is deduped by the request-keyed message key, so scheduling alone cannot deliver fresh after a prior send; an immediate post-commit attempt makes the rejected confirmation actually resend it. Keeping the send after commit and outside the rollback means an external Telegram call cannot undo or block the committed fee setup and unpaid outcome, matching the other immediate-send paths. The trade-off is that this resend is best-effort and not durably retried beyond the pending ensure/message jobs: if Telegram fails after commit, the Manager or Customer must trigger the action again.

**Rejected alternative:** rely only on rescheduling the deduped `invoice:revision_fee:<requestId>:send` job, or mint a per-confirmation dedupe key or durable job row. Relying only on the stable key leaves the Customer without a new message once the original job ran; a fresh key or row adds scheduler state for a resend and needs lifecycle cleanup. Sending inside the transaction or turning a send failure into a different error was also rejected because the unpaid gate and committed fee artifacts must stand even when Telegram is temporarily unavailable, and a transaction rollback cannot undo an external send.

## Incomplete stored Revision Fee assessment is priced at confirmation instead of rejected

**Id:** ca69edf4-6ae5-4e87-920d-7e2bd1661131
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment"); dev/tickets/spec-08/ticket-01.md, dev/tickets/spec-08/ticket-07.md; `src/modules/revisions/index.ts` (`assessFee`, `markFeeRequired`, `confirmFee`); `src/app/adapters/postgres.ts` (`lockCurrentForShare`); `src/db/migrations/0002_price_versions.sql` (`revision_requests_fee_check`, `revision_fee_immutable_trigger`); commits 72ac743 and cad0972
**Revisit when:** every stored fee-required request is guaranteed assessed and validated before confirmation, or an incomplete assessment must fail rather than be priced at the current version

New assessments in `submit` and `markFeeRequired` freeze `feeStars` and `feeVersion` from
the current Pricing pointer together with `feeRequired`. `confirmFee` keeps the stored pair
only when `feeRequired` is true and both values are positive integers; otherwise it calls
`assessFee()` (through `Pricing.assessRevisionFee`) and writes the current Revision Fee and
version with `feeRequired: true`. Production migration 0002 backfills existing `fee_required` requests to
100 Stars and version 1, adds a CHECK that requires a positive fee and version exactly when
required, and blocks later changes once required; earlier Revisions harnesses do not enforce
that invariant and can still present a fee-required request lacking the new fields.

**Reason:** spec-08 requires edits, retries, refunds, and confirmation to preserve an existing
assessment, but earlier spec-05/06 harness fixtures construct `feeRequired: true` requests
before the fee columns existed and must remain confirmable. The fallback reprices only a request
that has no usable assessment, while the repository check and immutability trigger prevent
migrated or newly written rows from carrying a half assessment. The trade-off is that a
malformed fee-required row bypassing those guards is silently priced at the current version at
confirmation rather than raising an invariant error.

**Rejected alternative:** throw on a fee-required request with missing or invalid fee fields, or
hard-code 100 Stars and version 1 as the fallback. Throwing would require rewriting earlier
harnesses and could block a legitimate legacy request; hard-coding version 1 would ignore the
configured pointer and mask corrupted data while duplicating the migration seed in code.

## Revision Fee stays unassessed while free-eligible and free confirmation does not read Pricing

**Id:** 034253ca-a59a-4751-9b1c-cbcd1334b18d
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md user stories 16–18 and Implementation Decisions ("Revision Fee assessment"); dev/tickets/spec-08/ticket-07.md; `src/modules/revisions/index.ts` (`submit`, `updateContent`, `markFeeRequired`, `confirmFree`, `confirmFee`, `assessFee`); `src/modules/ordering/index.ts` (`Pricing.assessRevisionFee`); tests/tdd/spec-08-ticket-07-test-01.ts, tests/tdd/spec-08-ticket-07-test-02.ts, tests/tdd/spec-08-ticket-07-test-03.ts; commits 6ff6efb and cad0972
**Revisit when:** free eligibility must be priced before confirmation, or edits and time passing can change an already-determined Revision Fee

`Revisions.submit` evaluates `feeRequiredAt(orderId, clock.now())`; only when it is true does it call
`Pricing.assessRevisionFee` and store `feeRequired: true` with `feeStars` and `feeVersion` together.
An eligible request stores `feeRequired: false` with both fee fields null. `updateContent` text and
`.docx` edits, time passing, and free-eligibility checks do not assess a fee; at exactly 30 × 24
hours from first release an unspent entitlement still confirms free, spends the entitlement, and
reads no Pricing events even when the pointer is missing. `markFeeRequired` is the first assessment
on the confirmation path after eligibility fails.

**Reason:** spec-08 separates free eligibility from chargeable requests: a free request should never
show or lock a fee it does not owe, and only the first chargeable submission or confirmation
attempt should freeze one. Deferring assessment keeps the free path independent of Pricing and
prevents edits, window expiry, or price publication from repricing a request. Free confirmation
spends the entitlement inside its transaction only after the boundary check succeeds.

**Rejected alternative:** assess the Revision Fee for every submission, even while free-eligible, or
reassess on edits or confirmation. Early assessment would price free requests and make the free path
depend on a current Pricing pointer; reassessment would let a publication change what the same
request owes after its fee was first fixed.

## Revision Fee assessment locks the price pointer FOR SHARE and fails closed without it

**Id:** 681f4557-d299-4243-a4e0-60526e6718d0
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-08/ticket-07.md; `src/modules/ordering/index.ts` (`PricingRepository.lockCurrentForShare`, `Pricing.assessRevisionFee`); `src/app/adapters/postgres.ts` (`lockCurrentForShare`); `src/modules/revisions/index.ts` (`assessFee`); `src/app/operations/index.ts` (`handleRevisionIntakeMessage`, `confirmRevision`); tests/tdd/spec-08-ticket-07-test-02.ts, tests/tdd/spec-08-ticket-07-test-03.ts; commits 6ff6efb and cad0972
**Revisit when:** price version rows become mutable, publication stops locking the pointer FOR UPDATE, or another price reader joins a multi-row transaction

`Pricing.assessRevisionFee` calls `repository.lockCurrentForShare()` when present and otherwise
`repository.getCurrent()`, then returns the pointer version's `revisionFee` and `version`. The
PostgreSQL adapter takes `SELECT ... FOR SHARE` on the `price_current` pointer and reads the
immutable `price_versions` row it names in a following statement. A missing pointer throws
`PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`); `Revisions.assessFee` delegates to it, and the
intake transaction rolls back the new request, assessment, and `invoice.ensure` work while sending
that Persian reply. Previously assessed fees and free confirmation do not call it.

**Reason:** publication locks the pointer `FOR UPDATE`, so taking `FOR SHARE` during assessment holds
off publication until the assessment commits without serializing concurrent Customers or requests.
Reading the version row after locking the pointer ensures `feeStars` and `feeVersion` come from the
version named by the locked pointer at READ COMMITTED, the same guarantee used for binding a quote.
Spec-08 forbids substituting initial rates when the current list is missing, so failure is explicit
rather than falling back to 100 Stars or version 1.

**Rejected alternative:** read the current pointer unlocked, lock the pointer `FOR UPDATE`, or fall
back to static version 1 when it is missing. An unlocked read could race publication and freeze a
version that was no longer current when the request committed; exclusive locks would serialize
unrelated assessments; a fallback would price a new obligation at stale rates.

## Revision intake and confirmation lock conversation, Order, and Revision Request through optional seams

**Id:** 3eb6fb8f-a283-44aa-8650-2989e532ef12
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Customer choice and binding", "Revision Fee assessment"); dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`handleRevisionIntakeMessage`, `confirmRevision`); `src/modules/revisions/index.ts` (`RevisionsRepository.lockById`, `lockActiveForOrder`, `getLockedRequest`, `getActiveForUpdate`, mutations); `src/modules/ordering/index.ts` (`Orders.lock`); `src/app/adapters/postgres.ts` (`lockById`, `lockActiveForOrder`); tests/tdd/spec-08-ticket-07-harness.ts; commits 6ff6efb and cad0972
**Revisit when:** earlier ticket fakes supply lock methods, or revision mutations stop reading before conditional writes

`Operations.handleRevisionIntakeMessage` opens one transaction that locks the chat's conversation
via optional `conversations.lock`, locks the Order via optional `orders.lock` (falling back to
`orders.get`), and resolves or updates the Revision Request; `confirmRevision` locks the Order through
`orders.lock` before confirming a free or fee path. `Revisions` reads and writes requests through
optional `repository.lockById` / `lockActiveForOrder` when implemented (falling back to `getById` /
`findActiveForOrder`) for submit, content edits, withdraw, `markFeeRequired`, `confirmFree`,
`confirmFee`, `markDeadlineMissed`, and fulfil. Thus the lock order is conversation → Order →
Revision Request, followed by the `FOR SHARE` price pointer read during assessment.

**Reason:** two verified chats can target the same Draft, and edits, withdrawal, confirmation, or
deadline marking can race on one request or Order; locking the conversation, then Order, then
Revision Request serializes those paths without deadlocking the existing binding flow that takes
conversation and Order locks first. Earlier spec-05/06 fakes implement only non-locking reads, so
keeping the lock methods optional preserves those seams while PostgreSQL supplies
`SELECT ... FOR UPDATE`. The trade-off is that adapters omitting the methods get only the existing
conditional writes and sequential test behavior, not row locks.

**Rejected alternative:** require lock methods on every repository and conversation adapter and
update all earlier fakes, or rely on unlocked reads plus conditional updates alone. Requiring the
methods rewrites earlier tickets' seams for this ticket; unlocked reads cannot protect the
active-request check or the assessment read-check-write sequence from a concurrent editor.

## Revision Fee assessment commits durable invoice.ensure instead of rolling back the Submitted request

**Id:** d90f35ec-564d-46cd-874d-000543caa04d
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`buildRevisionFeeInvoiceEnsurePayload`, `scheduleInvoiceEnsure`, `attemptInvoiceEnsure`, `runInvoiceEnsure`, `handleRevisionIntakeMessage`, `payRevisionFee`, `confirmRevision`); `src/modules/revisions/index.ts`; tests/tdd/spec-08-ticket-07-test-02.ts, tests/tdd/spec-08-ticket-07-test-04.ts, tests/tdd/spec-05-ticket-02-test-01.ts; commits 6ff6efb and cad0972
**Revisit when:** link creation moves back inside the submission transaction, or a chargeable submission stops needing recoverable invoice work

Chargeable submission and unpaid confirmation schedule `invoice.ensure` inside their transaction
with dedupe key `invoice:revision_fee:<requestId>:ensure`, `runAt` equal to the Clock, and the
eight-attempt five-second job policy. The payload carries `orderId`, `purpose: "revision_fee"`, the
required `revisionRequestId`, a generated `invoiceId`, `chatId`, and message key
`invoice:revision_fee:<requestId>:send`. If scheduling throws inside the transaction, the request,
assessment, and job roll back and Telegram is not called. After commit `attemptInvoiceEnsure` runs:
intake and the Customer pay action pass `{ rethrow: true }`, while unpaid confirmation passes
`{ rethrow: false }`. If link creation or invoice insertion fails after commit, the Submitted
request, frozen fee, and pending job remain and a due retry creates or reuses one winning invoice;
the earlier spec-05 link-failure test now expects committed request plus job instead of rollback.

**Reason:** spec-08 requires `invoice.ensure` to be queued in the assessment transaction and
attempted only after commit. Telegram link creation cannot be atomic with the database transaction,
so rolling the request back on a post-commit Telegram failure discarded the frozen assessment and
recovery work; keeping the job recovers the same 125-Star link across edits, restart, and a missing
Pricing pointer. Scheduling inside the transaction still rolls back when no job was committed.
Rethrowing on intake and pay preserves their caller-visible failure, while swallowing on unpaid
confirmation keeps `REVISION_FEE_UNPAID` as the Manager-visible outcome.

**Rejected alternative:** keep the former synchronous `ensureInvoice` inside the submission
transaction and roll back the Submitted request when the link fails. Rejected because an external
Telegram failure undid the request, frozen fee, and durable recovery work; scheduling only after
commit without a committed job or attempting once would lose recovery if the process stops.

## Frozen Revision Fee governs confirmation and pre-checkout amount checks

**Id:** 4cbea830-875e-4695-8456-9d63cd84b06f
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md user stories 17–19 and Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`confirmRevision`, `handlePreCheckout`, `revisionFeeStatusText`); tests/tdd/spec-08-ticket-07-test-03.ts, tests/tdd/spec-08-ticket-07-test-04.ts; commits 6ff6efb and cad0972
**Revisit when:** Revision Fee can change after assessment, or Payments gains a request-scoped amount check used by confirmation

`confirmRevision` treats the fee path as unpaid unless `payments.findApplied({ orderId, purpose:
"revision_fee", revisionRequestId })` returns a Payment whose `amountStars` equals the request's
frozen `feeStars`; a request-scoped Payment with another amount still returns `REVISION_FEE_UNPAID`.
After request ownership and Submitted/feeRequired checks, pre-checkout requires a positive integer
`revision.feeStars` equal to both `invoice.amountStars` and the observed `update.totalAmount`, else
rejects with the amount-mismatch message. Revision Fee status text renders the request's frozen
`feeStars` rather than a constant 100.

**Reason:** the Manager-published Revision Fee is fixed on the request at first assessment, so a
constant 100 or a fresh Pricing read would block or misprice an obligation after publication,
restart, or a missing pointer. Comparing the frozen fee with the stored invoice and observed charge
keeps a corrupt invoice or wrong-amount charge from passing the last pre-checkout gate, and checking
the applied Payment amount keeps an unrelated or mismatched payment from satisfying confirmation.

**Rejected alternative:** keep the fixed 100-Star constant, read current Pricing at confirmation or
pre-checkout, or trust the stored invoice amount or any applied request-scoped Payment. Each would
either reprice a frozen obligation, authorize a mismatched charge, or let a wrong-amount Payment
pass the paid gate.

## Revision Fee settlement records the charge against the known invoice Order and keeps foreign requests unattached

**Id:** 163a4a2e-56f8-4286-8f8c-82889404f89e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-05.md user stories 30–32 and Implementation Decisions ("Revision Fee pre-checkout and settlement"); dev/specs/spec-08.md Implementation Decisions ("Revision Fee assessment", "Invoicing and recovery"); dev/tickets/spec-05/ticket-04.md, dev/tickets/spec-08/ticket-08.md; `src/app/operations/index.ts` (`handleSuccessfulPayment`, `orderCustomerMatches`); tests/tdd/spec-08-ticket-08-test-01.ts; commits a5549b9, 6261930, 6e49973, and edec3d5
**Revisit when:** a known Revision Fee invoice can always identify a single valid Revision Request and Order, or a foreign-request charge can be attached without crossing Order ownership

For a `revision_fee` invoice, `handleSuccessfulPayment` resolves the request first only to confirm
it exists; a missing request, absent Revisions support, or null `revisionRequestId` is logged and
ignored without a Payment as an unknown target. Otherwise it records the Payment immediately
against the invoice's own `orderId` and `revisionRequestId`, even when that request belongs to
another Order, then re-checks currency, observed/invoiced/frozen Revision Fee equality, Order
existence and user/chat Customer ownership, `revision.orderId === order.id`, `order.state ===
"delivered"`, `revision.status === "submitted"`, `revision.feeRequired`, and no applied
unrefunded request-scoped Payment. Any failed check logs an anomaly and returns leaving the
recorded Payment unapplied; only a fully matching charge marks it applied and sends the
settlement reply.

**Reason:** once a successful payment arrives for a known invoice, Stars have already moved and
the invoice names an Order that can own the refund record; dropping a charge for a foreign or
mismatched request would erase that record. Attaching it to the request's actual Order instead
would inject money into an Order the invoice does not cover, so the record stays under the
invoice Order and unattached while the mismatched request never satisfies another Order's
obligation. Checking Order Delivered alongside Submitted repeats the Order lifecycle requirement
at both pre-checkout and settlement, and resolving only request existence first preserves the
unknown-target rule without fabricating a Payment.

**Rejected alternative:** keep the former behavior of rejecting a foreign request before recording
anything, record the Payment under `revision.orderId`, or apply the charge to the request that was
found. Rejected because the first loses the audit record of a real transfer, the second records
against an unrelated Order's obligation, and the third would let an invoice for one Order pay
another Order's Revision Fee.

