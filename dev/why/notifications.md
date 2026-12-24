---
name: notifications.md
---

# Notifications

## Ready notice, Final Payment, and Revision Fee messages are scheduled in the transaction and attempted immediately after commit

**Id:** c1e191d9-83be-4063-9eed-9671ebd5d82b
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 14–15 and Implementation Decisions ("First readiness", "Final Payment invoice and pre-checkout"); dev/specs/spec-05.md user stories 25–26 and Implementation Decisions ("Submission and fee invoice"); dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-07.md; dev/system-design.md §8.1 and job table; `src/app/operations/index.ts` (`uploadDeliverable`, `resendFinalPayment`, `buildRevisionFeeInvoiceEnsurePayload`, `scheduleInvoiceEnsure`, `runInvoiceEnsure`, `attemptInvoiceEnsure`, `attemptMessage`, `handleJob`, `TELEGRAM_MESSAGE_JOB`); `src/modules/notifications/index.ts`; tests/tdd/spec-04-ticket-02-test-03.ts, tests/tdd/spec-05-ticket-02-test-02.ts, tests/tdd/spec-08-ticket-06-test-01.ts, tests/tdd/spec-08-ticket-07-test-02.ts, tests/tdd/spec-08-ticket-07-test-04.ts; commits 1638e74, 250b475, 8b4a9ed, and cad0972
**Revisit when:** the scheduler can dispatch a job immediately and report its outcome, or messages no longer need both an immediate attempt and a durable record

First readiness and Revision Fee assessment schedule `invoice.ensure` inside their transaction
and attempt it after commit through `attemptInvoiceEnsure`. Once `runInvoiceEnsure` has the
winning invoice it schedules `telegram.send_message` carrying the outgoing message and attempts
that returned message directly once through `attemptMessage`. For Final Payment the message uses
dedupe key `order:<orderId>:ready` on first readiness (combined ready notice and payment action)
or a fresh resend key for `سفارش‌های من`; Revision Fee uses
`invoice:revision_fee:<requestId>:send`. Chargeable submission, unpaid confirmation, and the
Customer pay action schedule `invoice.ensure` in their transaction. Immediate send failures are
logged as `notification_immediate_failed` and swallowed, leaving the scheduled job pending so
the scheduler can retry it; `handleJob` dispatches a due `telegram.send_message` job to the
Gateway.

**Reason:** the ready notice must not wait for the Deadline or for the scheduler to next poll,
but a failure after the upload or assessment transaction commits must not lose the notice or the
payment action. Enqueuing `invoice.ensure` in the readiness or assessment transaction makes the
durable recovery work atomic with that transition, and the link-dependent message job is
enqueued in the transaction that records the invoice; the direct attempt gives immediate
delivery. The dedupe keys keep repeated triggers, retries, or payment requests from creating a
second pending job. Swallowing an immediate message error is what preserves the committed
request or order state and lets the durable job own retries; upload, submission, and pay still
rethrow post-commit failure to their caller while unpaid confirmation swallows it, as recorded
in `payments.md` and `revisions.md`.

**Rejected alternative:** send directly without scheduling a job, or only schedule a job for the
scheduler to deliver later. The first loses the notice permanently if Telegram fails after
commit; the second contradicts the requirement to attempt the notice immediately instead of
waiting for a Deadline or scheduler tick.

## Ready notice lookup uses optional findChatByPhone and is skipped when absent

**Id:** 058154e8-e583-43ba-9528-59f45b00af57
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** `src/app/operations/index.ts` (`OperationsScope.customers.findChatByPhone`, `uploadDeliverable`); tests/tdd/spec-04-ticket-01-harness.ts; tests/tdd/spec-04-ticket-02-harness.ts; dev/specs/spec-04.md Implementation Decisions ("First readiness"); commits 2187e02 and 1638e74
**Revisit when:** every Customer adapter implements phone-to-chat lookup, or the production composition root wires a chat lookup for upload readiness

`uploadDeliverable` resolves the Customer chat with the optional
`customers.findChatByPhone(order.customerPhone)`. When the method is absent or returns
`null`, it still registers the Deliverable version, moves the Order to Awaiting Final
Payment, and ensures the Final Payment invoice, but schedules no ready notice and sends none.
The ticket-02 harness adds `findChatByPhone` (alongside aliases); the ticket-01 harness and
earlier fake Customers implementations expose only chat/user lookups.

**Reason:** the upload is started by the Manager from the dashboard, so the operation holds the
Order and its Customer phone but not the Customer chat id; reaching the Customer needs a reverse
phone-to-chat lookup. Keeping the method optional avoids editing earlier ticket fakes and
composition seams for a later ticket's need, matching the existing optional-method workarounds
for repository writes and conversation cleanup.

**Rejected alternative:** require `findChatByPhone` on every Customers seam and update all
earlier harnesses. Rejected because it changes earlier tickets' tests for a later ticket. The
trade-off is that an adapter omitting the method silently suppresses the ready notice even
though readiness commits.

## Immediate send does not complete the scheduled message job

**Id:** d75fcf7a-8dcb-4fa1-9978-ffb65e7a4c3d
**Type:** constraint
**Status:** open
**Evidence:** inferred
**Source:** `src/app/operations/index.ts` (`attemptMessage`, `attemptInvoiceEnsure`, `uploadDeliverable`, `resendFinalPayment`, `buildRevisionFeeInvoiceEnsurePayload`, `handleJob`, `OperationsScope.scheduler`); tests/tdd/spec-04-ticket-02-test-03.ts, tests/tdd/spec-08-ticket-04-test-02.ts, tests/tdd/spec-08-ticket-07-test-04.ts; dev/specs/spec-08.md Implementation Decisions ("Invoicing and recovery"); dev/system-design.md JobScheduler interface; commits 3ff40cf and cad0972
**Revisit when:** the scheduler seam exposes completion or cancellation for a job, or immediate delivery is routed through the scheduler runner instead of a direct Gateway call

`attemptMessage` sends through the Gateway directly, and the scheduler seam in
`OperationsScope` exposes only `schedule`. A successful immediate send therefore leaves the
scheduled `order:<orderId>:ready`, `invoice:revision_fee:<requestId>:send`, or fresh Final Payment
resend job pending; if the scheduler later runs that job, `handleJob` sends the same payload a
second time. Deposit, Final Payment, and Revision Fee recovery paths repeat the pattern through
`attemptInvoiceEnsure` (enqueues the payment message and also sends it directly), leaving that
message job pending too. The ticket tests cover immediate success without running due jobs and
retry after immediate failure.

**Open question:** whether at-least-once duplicate delivery of the ready notice, Final Payment,
Revision Fee, and Deposit payment messages is acceptable, or a successful immediate attempt must
complete the durable job so a later scheduler run is a no-op.

## One Final Payment payload sends the combined ready notice on first readiness and only the action on resend

**Id:** 196300d4-18f3-4634-ae55-1c6d6dd577a9
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md user story 15 and Implementation Decisions ("Invoicing and recovery"); dev/tickets/spec-08/ticket-06.md, dev/tickets/spec-08/ticket-07.md; `src/app/operations/index.ts` (`InvoiceEnsurePayload`, `buildFinalPaymentInvoiceEnsurePayload`, `invoiceEnsureMessage`, `scheduleInvoicePaymentMessage`, `uploadDeliverable`, `resendFinalPayment`, `runInvoiceEnsure`); `src/modules/notifications/index.ts` (`readyNotice`, `finalPaymentMessage`); tests/tdd/spec-08-ticket-06-test-01.ts, tests/tdd/spec-08-ticket-06-test-02.ts, tests/tdd/spec-08-ticket-06-test-03.ts, tests/tdd/spec-08-ticket-06-test-04.ts; commits 8b4a9ed and cad0972
**Revisit when:** first readiness and deliberate resends stop sharing `invoice.ensure`, or the ready notice and Final Payment action become separate messages or keys

`InvoiceEnsurePayload` is shared by Deposit, Final Payment, and Revision Fee and carries an
optional `readyNotice` flag (Revision Fee instead requires `revisionRequestId`).
`buildFinalPaymentInvoiceEnsurePayload(orderId, chatId, freshMessageKey)` uses `messageKey: order:<orderId>:ready` with `readyNotice: true` for first readiness and
`messageKey: invoice:<invoiceId>:resend:<nextId>` with `readyNotice: false` for a deliberate
resend. For Final Payment, `invoiceEnsureMessage` returns `readyNotice(invoice)` (the ready
notice text with the frozen amount and the `پرداخت تسویه` button) when the flag is true, and
`finalPaymentMessage(invoice)` (the payment-ready text and button only) when false. Both the
existing-invoice branch and the newly inserted-invoice branch of `runInvoiceEnsure` schedule
their message job with that same message key and an `invoiceCheck` descriptor. A failed link
attempt retries the same payload, so the first delivered message after recovery is the combined
ready notice and action once; a resend from `سفارش‌های من` sends only the payment action, and a
replacement upload returns before readiness work and sends neither.

**Reason:** ticket-06 requires the first message to combine `پروپوزال شما آماده است!` with its
payment action and forbids a separate early notice, while the action cannot exist before the
invoice link is recorded. Carrying the notice choice on the durable ensure payload lets retries
after a lost link reply still produce exactly one combined message, and the stable
`order:<orderId>:ready` key keeps the earlier readiness dedupe key and coalesces readiness
retries. A deliberate resend must resend the winning link without re-announcing readiness, so it
needs a fresh message key that does not collide with a completed readiness message job and a
payload that suppresses the ready notice.

**Rejected alternative:** schedule the ready notice separately from the payment message, or
always use `readyNotice: true` / the stable key for resends. Separate messages would send either
an early notice with no action or two messages where the spec requires one combined first
message. Always sending the ready notice on retry would repeat it after a replacement upload or
deliberate resend, while reusing the stable key for resends would collapse a deliberate new
message into the completed readiness job and hide the resent action.
