---
name: ticket-04
---

# 04: Manager acceptance with Deadline, Title lock, and deduplicated Deadline job

What to build: An Order in Awaiting Acceptance offers the Manager `پذیرش سفارش` on its detail page, posting to `/manager/orders/:orderId/accept` with the session CSRF token. Orders exposes a guarded `accept` operation allowed only from Awaiting Acceptance; in one transaction it records `acceptedAt` from the injected Clock, computes `deadlineAt` as acceptance plus seven whole 24-hour periods (three for a Rush Order), moves the Order to In Progress, locks the Title so later edits fail with `TITLE_LOCKED`, and schedules an `order.deadline_due` job with dedupe key `order:<orderId>:deadline` at `deadlineAt`. The Deadline is stored once and never recomputed. Acceptance from any other state is rejected with `INVALID_STATE_TRANSITION` and changes nothing; repeated or double-clicked submissions are rejected by the guarded conditional update and never create a second job or change `acceptedAt`/`deadlineAt`. A successful form action responds with a 303 redirect to the Order detail page and a Persian flash message; a guard failure re-renders the detail page with the mapped Persian reason; stale actions are rejected without side effects, and the accept action is not offered outside Awaiting Acceptance.

**Blocked by:** Ticket 03 (Dashboard Orders list with filters and Order detail page)

**Status:** ready-for-agent

- `Orders.accept` succeeds only from Awaiting Acceptance, recording `acceptedAt` from the injected Clock and moving the Order to In Progress; any other source state fails with `INVALID_STATE_TRANSITION` and no change.
- `deadlineAt` equals `acceptedAt` plus seven whole 24-hour periods, or three for a Rush Order, and is stored once and never recomputed.
- Acceptance locks the Title so a subsequent Title edit is rejected with `TITLE_LOCKED`, and schedules `order.deadline_due` with dedupe key `order:<orderId>:deadline` at `deadlineAt` in the same transaction; a failure rolls back acceptance, Title lock, and the job.
- Repeated or concurrent acceptance submissions record a single acceptance and a single job, with later attempts rejected and no changed timestamps.
- The dashboard accept POST requires the Manager session and CSRF token, shows the action only in Awaiting Acceptance, responds on success with a 303 redirect to the detail page plus a Persian flash, and re-renders the detail page with a Persian reason on guard failure.
- Tests cover the acceptance state guard, normal and Rush Deadline arithmetic from the Clock, Title lock, job dedupe key and run time, rollback, repeated submissions, and HTTP redirect/flash/re-render behavior with fakes.
