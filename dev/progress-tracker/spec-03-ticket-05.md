---
name: spec-03-ticket-05
---

# Spec - 03 - Ticket - 05

Manager and Customer cancellation matrix and Active Order slot release. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Ordering** (`src/modules/ordering/index.ts`) generalizes `Orders.cancel(orderId, actor)` to
  Customer and Manager callers and exports `MANAGER_CANCELLABLE_STATES`:
  - A Customer may cancel only a Draft; the Manager may cancel Draft, Awaiting Acceptance,
    In Progress, or Awaiting Final Payment Orders; Delivered, In Revision, and Cancelled fail
    with `INVALID_STATE_TRANSITION` for both actors.
  - Successful cancellation sets `cancelledAt` from the injected Clock and moves the Order to
    Cancelled, leaving Payments and Draft details untouched, so no refund is recorded and only
    cancellation clears the Active Order slot.
  - The conditional `updateIfState` path rejects concurrent or repeated transitions with
    `INVALID_STATE_TRANSITION`; a missing Order throws `ORDER_NOT_FOUND`.
- **Operations** (`src/app/operations/index.ts`):
  - `cancelOrder(orderId)` cancels the Order as the Manager and clears the matching conversation
    draft reference through optional `clearByDraftOrderId` inside one UnitOfWork scope, so a
    failure rolls back both changes; the existing Customer bot cancellation of a Draft keeps
    using the same `Orders.cancel` guard and slot release.
  - Pre-checkout validates that the Order still accepts the invoice's purpose: Deposit only for a
    complete Draft and Final Payment only for Awaiting Final Payment Orders, rejecting cancelled
    Orders with a Persian reason, and looks up an already applied Payment by the invoice's purpose.
- **HTTP edge** (`src/app/server.ts`):
  - The Order detail page offers the Manager `لغو سفارش` form posting to
    `/manager/orders/:orderId/cancel` with the session CSRF token only in Manager-cancellable
    states.
  - The POST route requires the authenticated Manager session and CSRF token; success returns a
    303 redirect to the Order detail page with a Persian flash cookie, guard failures re-render
    the detail page with a Persian reason, missing Orders render the Persian 404 page, and stale
    or repeated submissions change nothing.
  - `operations` stays optional so earlier ticket harnesses remain unchanged, with an optional
    `cancelOrder` method.

## Verification

- `npx vitest run` — 257 tests pass across 40 test files; the 29 tests in
  `tests/tdd/spec-03-ticket-05-test-01..06.ts` cover the full actor-by-state matrix, slot
  release, conversation clearing, rollback, no Payment/refund mutation, post-cancellation
  pre-checkout rejection, and the dashboard POST form, redirect, flash, session and CSRF guards
  with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Cancellation matrix, Active Order slot release, conversation clearing, and Payment separation
  rationale is recorded in `dev/why/ordering.md`, `dev/why/payments.md`,
  `dev/why/conversation.md`, and `dev/why/manager-dashboard.md`.
- Commits: `3682187` (red tests), `dec6aba` (cancellation matrix and Manager cancel route), and
  `eb61e09` (cancellation, slot release, and payment rationale).
