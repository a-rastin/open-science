---
name: ticket-05
---

# 05: Manager and Customer cancellation matrix and Active Order slot release

What to build: Cancellation distinguishes actors and states in Orders. A Customer may cancel only a Draft; the Manager may cancel a Draft, Awaiting Acceptance, In Progress, or Awaiting Final Payment Order. Delivered, In Revision, and Cancelled Orders cannot be cancelled by either actor and fail with `INVALID_STATE_TRANSITION` without change. A successful cancellation records `cancelledAt`, moves the Order to Cancelled, frees the Customer's Active Order slot so another Order can be created, and clears the chat's draft reference when applicable, all in one transaction. Cancellation never refunds or modifies a Payment; cancel and refund stay separate facts. Invoices for a cancelled Order become unpayable because pre-checkout checks that the Order still accepts the purpose (Deposit only in a complete Draft, Final Payment only in Awaiting Final Payment). On the Order detail page, the Manager sees `لغو سفارش` posting to `/manager/orders/:orderId/cancel` with the session CSRF token only for cancellable states; success responds with a 303 redirect and Persian flash, guard failures re-render with a Persian reason, and double submissions change nothing. The Customer's existing bot cancellation of a Draft continues to free the slot and clear the conversation reference.

**Blocked by:** Ticket 03 (Dashboard Orders list with filters and Order detail page) and Ticket 04 (Manager acceptance with Deadline, Title lock, and deduplicated Deadline job)

**Status:** ready-for-agent

- The cancellation matrix allows Customer cancellation only in Draft and Manager cancellation in Draft, Awaiting Acceptance, In Progress, and Awaiting Final Payment; Delivered, In Revision, and Cancelled fail with `INVALID_STATE_TRANSITION` for both actors.
- A successful cancellation records `cancelledAt`, moves the Order to Cancelled, frees the Active Order slot so a new Order can be created, and clears the conversation draft reference in one transaction; a failure rolls back.
- Cancellation mutates no Payment and records no refund; cancel and refund remain separate facts.
- After cancellation, pre-checkout for a pending Deposit or Final Payment invoice rejects payment with a Persian reason because the Order no longer accepts that purpose.
- The dashboard cancel action is offered only in cancellable states for the Manager, requires session and CSRF, responds with 303 redirect and Persian flash on success, re-renders with a Persian reason on guard failure, and rejects stale or repeated submits without change.
- Customer bot cancellation of a Draft continues to work and releases the slot.
- Tests cover the full actor-by-state matrix, slot release, conversation clearing, rollback, no refund side effects, post-cancellation pre-checkout rejection, and dashboard POST behavior with fakes.
