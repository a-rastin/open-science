---
name: notifications.md
---

# Notifications

## Ready notice, Final Payment, and Revision Fee messages are scheduled in the transaction and attempted immediately after commit

**Id:** c1e191d9-83be-4063-9eed-9671ebd5d82b
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 14–15 and Implementation Decisions ("First readiness", "Final Payment invoice and pre-checkout"); dev/specs/spec-05.md user stories 25–26 and Implementation Decisions ("Submission and fee invoice"); dev/system-design.md §8.1 and job table; `src/app/operations/index.ts` (`uploadDeliverable`, `resendFinalPayment`, `ensureRevisionFeeInvoice`, `scheduleRevisionFeePayment`, `attemptMessage`, `handleJob`, `TELEGRAM_MESSAGE_JOB`); `src/modules/notifications/index.ts`; tests/tdd/spec-04-ticket-02-test-03.ts, tests/tdd/spec-05-ticket-02-test-02.ts; commits 1638e74 and 250b475
**Revisit when:** the scheduler can dispatch a job immediately and report its outcome, or messages no longer need both an immediate attempt and a durable record

The first-upload transaction schedules `telegram.send_message` with `runAt = clock.now()`
and the dedupe key `order:<orderId>:ready` carrying the ready notice, then after commit
`attemptMessage` sends that payload directly once. Resending Final Payment from
`سفارش‌های من` similarly schedules `invoice:<invoiceId>:send` at the current time and attempts
the message after commit. The Revision Fee payment message uses the same pattern:
`scheduleRevisionFeePayment` schedules `invoice:<invoiceId>:send` inside the submission or pay
transaction and `attemptMessage` sends it after commit. Immediate send failures are logged as `notification_immediate_failed`
and swallowed, leaving the scheduled job pending so the scheduler can retry it; `handleJob`
dispatches a due `telegram.send_message` job to the Gateway.

**Reason:** the ready notice must not wait for the Deadline or for the scheduler to next poll,
but a delivery failure after the upload transaction commits must not lose the notice. Enqueuing
the job inside the same transaction makes the durable record atomic with the readiness transition,
while the direct attempt gives immediate delivery; the dedupe keys keep repeated triggers or
payment requests from creating a second pending job. Swallowing the immediate error is what
preserves the committed order state and lets the durable job own retries.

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
**Source:** `src/app/operations/index.ts` (`attemptMessage`, `attemptInvoiceEnsure`, `uploadDeliverable`, `resendFinalPayment`, `handleJob`, `OperationsScope.scheduler`); tests/tdd/spec-04-ticket-02-test-03.ts, tests/tdd/spec-08-ticket-04-test-02.ts; dev/system-design.md JobScheduler interface; commit 3ff40cf
**Revisit when:** the scheduler seam exposes completion or cancellation for a job, or immediate delivery is routed through the scheduler runner instead of a direct Gateway call

`attemptMessage` sends through the Gateway directly, and the scheduler seam in
`OperationsScope` exposes only `schedule`. A successful immediate send therefore leaves the
scheduled `order:<orderId>:ready` or `invoice:<invoiceId>:send` job pending; if the scheduler
later runs that job, `handleJob` sends the same payload a second time. The ticket-04 Deposit
recovery path repeats the pattern: `attemptInvoiceEnsure` enqueues the payment message and also
sends it directly, leaving that message job pending too. The ticket tests cover immediate success
without running due jobs and retry after immediate failure.

**Open question:** whether at-least-once duplicate delivery of the ready notice, Final Payment,
Revision Fee, and Deposit payment messages is acceptable, or a successful immediate attempt must
complete the durable job so a later scheduler run is a no-op.
