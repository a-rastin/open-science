---
name: ticket-03
---

# 03: Final Payment pre-checkout validation and Persian rejection

What to build: Handling a Telegram `pre_checkout_query` for a Final Payment invoice payload resolves the invoice and approves payment only when the invoice exists, the querying Telegram user belongs to a chat bound to the invoice's Customer, the observed amount matches the invoice amount in whole Stars, the currency is `XTR`, the Order is Awaiting Final Payment, and no applied unrefunded Final Payment exists for the Order. The bot answers ok when all checks hold, or ok=false with a Persian reason covering an unknown payload or missing invoice, wrong owner, amount mismatch, currency mismatch, Order state that no longer accepts Final Payment (including cancelled Orders), and an already applied unrefunded Final Payment. A Final Payment invoice for a cancelled Order is unpayable. Pre-checkout handling changes no Order, Payment, Deliverable version, or job state, and repeated queries produce consistent answers.

**Blocked by:** Ticket 02 (Final Payment invoice, ready notice, and My Orders payment action)

**Status:** ready-for-agent

- [ ] Final Payment pre-checkout approves only when the invoice exists, the querying Telegram user belongs to a chat bound to the invoice's Customer, amount equals the invoice amount, currency is `XTR`, the Order is Awaiting Final Payment, and no applied unrefunded Final Payment exists.
- [ ] Rejections answer ok=false with a Persian reason for unknown payload/missing invoice, wrong owner, wrong amount, wrong currency, non-Awaiting Order state including Cancelled, and already applied unrefunded Final Payment.
- [ ] Cancelling an Order makes its pending Final Payment invoice unpayable in pre-checkout.
- [ ] Pre-checkout changes no Order, Payment, Deliverable version, or job state and repeated queries remain consistent.
- [ ] Tests with fakes cover every acceptance and rejection case through the webhook/application operation seam and assert no state mutation.
