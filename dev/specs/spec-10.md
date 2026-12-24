---
name: spec-10
---

# Specification - 10: Confirmed Deliverable Handoff and Recovery

## Problem Statement

A Customer can pay and still receive no files. Treating a queued send as delivery starts
the Revision Window too early, frees the Active Order slot and hides failed work from
the Manager. A queued revised package can likewise appear to fulfil an outstanding request.

## Solution

Show `تسویه انجام شد؛ در انتظار تحویل` after Final Payment. Complete delivery only when
Telegram confirms sending the pinned version to the Customer's verified chat. Keep failed
sends visible in the dashboard and let the Manager recover the same package without
another charge.

## User Stories

1. As a Customer, I want the ready notice as soon as work is ready, so that I can pay early.
2. As a Customer, I want to see that I paid, so that I do not try to pay again during an outage.
3. As a Customer, I want the latest version available at payment, so that I receive the corrected files.
4. As a Customer, I want delivery to my verified chat, so that an obsolete destination does not receive my work.
5. As a Customer, I want my full Revision Window after handoff, so that retries cost me no time.
6. As a Customer, I want my slot freed on delivery, so that I can start another Order.
7. As a Customer, I want a revised package tracked until sent, so that an upload cannot close my request.
8. As a Customer, I want a Revision to leave a newer Order alone, so that both can proceed.
9. As a Customer, I want to request the last delivered files, so that I can recover a lost copy.
10. As the Manager, I want to replace a package before payment, so that I can correct it without another invoice.
11. As the Manager, I want missed Deadlines distinguished from slow payment, so that I can identify late work.
12. As the Manager, I want persistent failed-send alerts, so that I can find paid work still owed.
13. As the Manager, I want to retry a failed send once per version, so that repeated clicks cannot schedule parallel sends.
14. As the Manager, I want to restore an inaccessible file, so that the Customer receives exactly the promised package.
15. As the Manager, I want to refund an extra charge separately, so that I can correct it without disrupting delivery.
16. As the Manager, I want uncertain historical sends flagged before upgrade, so that missing evidence cannot silently remove Customer rights.

## Implementation Decisions

### Readiness, settlement and fulfilment

- Deliverables serializes uploads, limits each to 50 MB and computes SHA-256 while
  streaming. Validate a readable, unencrypted `proposal.zip` containing `proposal.pdf`,
  `proposal.docx`, `slides.pdf` and `slides.html` without extraction. Relay privately to
  Telegram. Always remove temporary bytes. Under Order lock recheck state and request
  before registering the version, digest and Telegram reference. A private relay alone
  proves neither registration nor Customer delivery.
- First registration from In Progress records readiness, enters Awaiting Final Payment
  and queues the frozen payment action with `پروپوزال شما آماده است!` immediately.
  Replacement before settlement appends a version without resetting readiness, repeating
  the notice or replacing the invoice. Serialize replacement, cancellation and settlement
  on the Order. A late upload cannot replace a pinned version.
- Apply a valid Final Payment, pin the latest unreleased version, enter Awaiting Delivery
  and enqueue its handoff in one commit. Preserve spec-08 charge deduplication. Include
  Awaiting Delivery in the unique Active Order index and active dashboard filter.
  Hide payment and Revision actions. Reject cancellation, replacement, repeat payment
  application and refund of the applied Final Payment even after retry exhaustion.
  An unapplied duplicate remains refundable. After delivery normal refund rules resume.
- For a Confirmed Revision Request register at most one linked version and enqueue its
  handoff atomically. Keep In Revision and Confirmed until success. Block another upload
  or request. No Active Order slot is required or acquired.

### Evidence and retries

1. Job Scheduler uses one `deliver:<orderId>:<version>` key. Store Order, version and
   optional Revision Request identifiers, not a destination. Check ownership, unsent
   version, matching pending state and linked request. Resolve the current verified
   Customer chat and latest committed file reference. Never send without a binding.
2. Call Telegram outside the transaction. Require a successful document response for
   that chat with message ID and date. Lock Order, linked request, version and job;
   recheck target and binding. Record sent chat, message ID and UTC Telegram message
   time together once, commit the transition below and complete the job atomically.
   A repeated completion returns existing evidence without reapplying the transition.

   | Pending work | Result of confirmed send |
   |---|---|
   | Awaiting Delivery | Delivered; release only this Order's slot. Start the inclusive 30 × 24-hour Revision Window at message time. |
   | In Revision + Confirmed | Delivered + Fulfilled; set fulfilment to message time. Preserve initial window, entitlement spend and any newer Order's slot. |

3. A timeout, wrong chat, missing receipt or rollback cannot complete delivery. Retry the
   same version after failure or expired lease. A duplicate document is possible. Guard
   failure writes by running claim and attempt. Allow eight attempts, exponential delays
   from five seconds capped at one hour, respecting Telegram `retry_after`.
4. On exhaustion retain the job and pending state. Show Order, version, attempts and last
   safe error on the dashboard until success, including during recovery. Exclude unresolved
   work from cleanup. No Manager bot alert.
5. `دریافت فایل‌ها` uses a separate key per Customer update. Only resend the latest
   successfully handed-off version, never a pending replacement. Do not change receipts,
   lifecycle, entitlement or dates.

### Manager recovery and timing

- Require session and CSRF for version-specific retry and restore actions. Lock and
  verify the matching failed handoff. Reset its attempt budget and requeue the same key.
  Concurrent or stale actions cannot create another job.
- For restore, validate the original ZIP and compare its digest with trusted evidence
  **before** private relay. Reject missing evidence or mismatches. Recheck the failed
  target after relay. Append the new reference, Manager and time and requeue atomically;
  retain original evidence. No new version, charge or window. Without matching bytes
  leave the alert open for manual resolution.
- Compare initial readiness against acceptance plus 7 × 24 hours (Rush: 3), and revised
  fulfilment against confirmation plus 4 × 24 hours. Equality is on time. Show overdue
  work immediately while In Progress or Confirmed after its due instant. Due jobs
  recheck after that instant and preserve historical misses even after late completion.
  Skip Orders cancelled before the Deadline. Never penalize late initial payment or send.

## Testing Decisions

Use TypeScript and Vitest red first. Extend spec-04 upload and settlement, spec-05
Revision, spec-06 refund and spec-07 scheduler tests. Drive production operations and
dashboard requests with controlled Telegram responses, Clock and disposable PostgreSQL.
Assert receipts, actions, slots and job outcomes rather than private call sequences.

- Race cancellation and replacement against settlement in both orders. Verify one pinned
  version, one applied charge and no false delivery. Test protected and duplicate refunds.
- Lose the response, crash after send, change binding, reclaim a lease and replay success
  followed by stale failure. Verify one recorded handoff using message time, not job time.
- Exhaust retries, run cleanup, double-click retry and race restore against success.
  Reject unauthenticated actions, invalid ZIPs and different bytes with identical filenames.
  Verify an exact restore retains the version and clears the alert only on success.
- Deliver a Revision while a newer Draft occupies the slot. Check resend before and after,
  deadline equality and one instant late, delayed due jobs and the original window end.

## Out of Scope

Read receipts, exactly-once Telegram delivery, replacement content after settlement,
automatic refunds, new storage infrastructure and Manager Telegram notifications.

## Further Notes

DS22–23 supersede conflicting completion, slot and refund rules in specs 02–08.
Before enabling the new index, reconcile historical sends against receipts, jobs,
Payments, later Orders and entitlement use with writers stopped. Import actual receipts,
never enqueue times. Stop for Manager review on ambiguity, dependent history or slot
conflicts. For proven unsent work restore the matching pending states, remove false
completion evidence and retain version, Payment and entitlement spend. Require a trusted
digest and one pending job per unsent target. Verify index and counts before restart.
After backup restoration reconcile intervening sends and charges before retrying.
