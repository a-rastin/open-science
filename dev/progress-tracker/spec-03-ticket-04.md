---
name: spec-03-ticket-04
---

# Spec - 03 - Ticket - 04

Manager acceptance with Deadline, Title lock, and deduplicated Deadline job. Status: complete;
every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Ordering** (`src/modules/ordering/index.ts`) adds `Orders.accept(orderId)`:
  - Accepts only from Awaiting Acceptance, otherwise throws `INVALID_STATE_TRANSITION` and
    changes nothing; a missing Order throws `ORDER_NOT_FOUND`.
  - Records `acceptedAt` from the injected Clock, computes `deadlineAt` as acceptance plus seven
    whole 24-hour periods, or three for a Rush Order, moves the Order to In Progress, and stores
    both timestamps once so later reads never recompute the Deadline.
  - Uses the optional `OrdersRepository.updateIfState(next, "awaiting_acceptance")` conditional
    update when available, rejecting repeated or concurrent acceptance with
    `INVALID_STATE_TRANSITION` and no changed timestamps; Title updates remain locked after
    acceptance through `TITLE_LOCKED`.
- **Operations** (`src/app/operations/index.ts`):
  - `acceptOrder(orderId)` runs acceptance and scheduling inside one UnitOfWork scope: after
    `orders.accept`, it schedules an `order.deadline_due` job with dedupe key
    `order:<orderId>:deadline` at the stored `deadlineAt` and payload `{ orderId }`.
  - A scheduling failure rolls back acceptance and the Order update, leaving the Order in Awaiting
    Acceptance; retries keep a single job per accepted Order through the dedupe key.
- **HTTP edge** (`src/app/server.ts`):
  - The Order detail page offers the `پذیرش سفارش` form with the session CSRF token only while
    the Order is Awaiting Acceptance.
  - `POST /manager/orders/:orderId/accept` requires an authenticated Manager session and the CSRF
    token; success returns a 303 redirect to the Order detail page with a Persian flash cookie,
    and an `INVALID_STATE_TRANSITION` guard failure re-renders the detail page with the mapped
    Persian reason and no side effect; missing Orders return the Persian 404 page.
  - The `operations` dependency stays optional so earlier ticket harnesses remain unchanged.

## Verification

- `npx vitest run` — 228 tests pass across 34 test files; the tests in
  `tests/tdd/spec-03-ticket-04-test-01..04.ts` cover the acceptance state guard, normal and Rush
  Deadline arithmetic from the Clock, Title lock, Deadline job dedupe key and run time, rollback,
  repeated and concurrent submissions, and the HTTP accept form, redirect, flash, session and CSRF
  guards, and guard re-render behavior with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Acceptance Deadline, single-transaction scheduling, and guarded conditional update rationale is
  recorded in `dev/why/ordering.md`; optional server dependency wiring rationale is recorded in
  `dev/why/manager-dashboard.md`.
- Commits: `538503a` (red tests), `1034140` (acceptance, Deadline job, and dashboard action), and
  `f54fdb9` (manager acceptance and deadline job rationale).
