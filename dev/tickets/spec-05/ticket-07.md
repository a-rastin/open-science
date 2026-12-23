---
name: ticket-07
---

# 07: Revision deadline due job, persisted missed marker, and overdue dashboard visibility

What to build: The `revision.deadline_due` job scheduled at confirmation runs at the Confirmed request's four-day turnaround deadline, is identifiable by dedupe key `revision:<requestId>:deadline`, retries up to five attempts with a one-minute backoff, and flags the request's `deadline_missed_at` marker only if the request is still Confirmed at the due instant; it changes no request status, Order state, or Payment and triggers no automatic rejection, cancellation, refund, or message. If the request was Fulfilled or otherwise left Confirmed before the due instant, no missed marker is recorded. The revisions queue and Order detail derive a Confirmed request as overdue when the current Clock is past its `turnaround_deadline_at` or when `deadline_missed_at` is persisted, with the exact deadline instant not overdue, and keep overdue Revisions visible for Manager judgment. A retry after a transient failure still respects the Confirmed guard at execution time.

**Blocked by:** Ticket 05 (Manager revisions queue, confirmation with free or fee path, Order In Revision, and deadline scheduling)

**Status:** ready-for-agent

- [ ] `revision.deadline_due` is scheduled with dedupe key `revision:<requestId>:deadline`, retries up to five attempts with one-minute backoff, and persists `deadline_missed_at` only when the request is still Confirmed at or after the due instant.
- [ ] The due job changes no status, Order state, Payment, or outbound message and triggers no automatic action; a request no longer Confirmed at execution gets no missed marker.
- [ ] The dashboard queue and Order detail show Confirmed requests overdue when the Clock is past `turnaround_deadline_at` or `deadline_missed_at` is set, with the exact deadline instant still not overdue.
- [ ] Tests with fakes cover job scheduling payload and dedupe, retries and backoff, missed marking only while Confirmed, no automatic side effects, overdue boundary derivation, and persisted marker display.
