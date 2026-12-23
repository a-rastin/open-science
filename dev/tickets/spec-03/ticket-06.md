---
name: ticket-06
---

# 06: Deadline job handler, missed-Deadline marker, and overdue visibility

What to build: `order.deadline_due` runs through the Job Scheduler with up to five attempts and one-minute backoff, deduplicated by `order:<orderId>:deadline` so retries or repeated acceptance cannot create duplicate work. Its idempotent handler re-reads the Order and records `deadlineMissedAt` only when the Order is still In Progress or Awaiting Final Payment and the Clock is at or after `deadlineAt`; otherwise it is a no-op. Re-running the handler leaves one missed marker and changes no Order state, triggering no automatic cancellation, refund, or Customer notification. The Orders list and detail show the persisted missed-Deadline marker and derive current overdue state from the Clock: an Order is overdue when now is strictly past its Deadline and its state is In Progress or Awaiting Final Payment, so just-before and exactly-at Deadline are not derived overdue while just-after is; a recorded missed marker remains visible in the dashboard even when the Order later leaves those states.

**Blocked by:** Ticket 03 (Dashboard Orders list with filters and Order detail page) and Ticket 04 (Manager acceptance with Deadline, Title lock, and deduplicated Deadline job)

**Status:** ready-for-agent

- The `order.deadline_due` job uses dedupe key `order:<orderId>:deadline`, retries up to five attempts with one-minute backoff, and survives through the durable scheduler seam.
- The due handler records `deadlineMissedAt` only when the Order is In Progress or Awaiting Final Payment and Clock now is at or after `deadlineAt`; a future due time, Delivered, In Revision, or Cancelled Order is a no-op.
- Re-running the handler is idempotent: the missed marker is recorded once and no Order state, Payment, refund, job, or notification changes as a result of a missed Deadline.
- The dashboard shows the persisted missed-Deadline marker and derives current overdue state from the Clock with just-before and exactly-at Deadline not overdue and just-after overdue, only for In Progress and Awaiting Final Payment states.
- A missed Deadline remains visible after later lifecycle changes, and no automatic cancellation, refund, or notification is triggered.
- Tests cover due-time eligibility, state eligibility, idempotency, retry/backoff and dedupe through the scheduler seam, persistence of the missed marker, and overdue display boundaries at just-before, at, and just-after Deadline with fakes.
