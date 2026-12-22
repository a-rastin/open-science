---
name: ticket-05
---

# 05: Title editing and Deposit payment resend from Order detail

What to build: From the Order detail view, the Customer can edit the Title with `ویرایش عنوان` while the Order is Draft or Awaiting Acceptance. The new Title is validated as non-empty and at most 500 characters and stored through `Orders.updateTitle`; once the Manager accepts the Order the action is hidden and a stale edit callback is rejected with `TITLE_LOCKED` and a Persian explanation without changing the Order. From the same detail view, `پرداخت پیش‌پرداخت` resends the stored Deposit payment message for a complete Draft, ensuring the Deposit invoice exists first if it is missing while reusing an existing one, and rejects an incomplete Draft with `ORDER_INCOMPLETE` and a Persian reason. Stale action callbacks for an Order in the wrong state receive a Persian explanation with no side effect.

**Blocked by:** Ticket 02 (Deposit invoice, payment message, and pre-checkout answer), Ticket 03 (Idempotent Deposit settlement to Awaiting Acceptance), and Ticket 04 (My Orders list, Order detail, and Draft resume and cancellation)

**Status:** ready-for-agent

- `ویرایش عنوان` succeeds in Draft and Awaiting Acceptance, validates the new Title (non-empty, at most 500 characters, `INVALID_INPUT` mapped to Persian copy), and persists the change through `Orders.updateTitle`.
- After the Order leaves Awaiting Acceptance, the edit action is not offered and a stale edit callback is rejected with `TITLE_LOCKED` and a Persian explanation with no Title change.
- `پرداخت پیش‌پرداخت` resends a payment message with the stored invoice link for a complete Draft, creates the Deposit invoice once if missing, reuses an existing invoice, and rejects an incomplete Draft with `ORDER_INCOMPLETE` and a Persian reason.
- Stale callbacks for an Order in the wrong state receive a Persian explanation and change no Order, Payment, or conversation state.
- Tests cover Title editing boundaries, lock rejection, payment resend/invoice reuse, incomplete Draft rejection, and stale callbacks through the bot operation, Orders, and Payments seams with fakes.
