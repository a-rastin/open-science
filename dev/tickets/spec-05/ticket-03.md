---
name: ticket-03
---

# 03: Revision Fee pre-checkout validation and Persian rejection

What to build: Handling a Telegram `pre_checkout_query` for a `revision_fee` invoice payload resolves the invoice and approves payment only when the invoice exists, the querying Telegram user belongs to a chat bound to the invoice's Customer, the observed amount equals 100 Stars, the currency is `XTR`, the Revision Request is Submitted with `fee_required` true, and no applied unrefunded Revision Fee Payment exists for that request. On success the bot answers ok; otherwise it answers ok=false with Persian copy covering an unknown payload or missing invoice, wrong owner, amount mismatch, currency mismatch, request status that no longer accepts the fee including Confirmed, Fulfilled, and Withdrawn, fee not required, and an already applied unrefunded Revision Fee Payment. Pre-checkout handling changes no Order, Revision Request, Payment, invoice, or job state, and repeated queries produce consistent answers.

**Blocked by:** Ticket 02 (Revision Fee invoice, payment message, and Customer pay action)

**Status:** ready-for-agent

- [ ] Revision Fee pre-checkout approves only when the invoice exists, the querying Telegram user belongs to a chat bound to the invoice's Customer, amount is 100 Stars, currency is `XTR`, the request is Submitted with `fee_required` true, and no applied unrefunded Revision Fee Payment exists.
- [ ] Rejections answer ok=false with Persian reasons for unknown payload/missing invoice, wrong owner, wrong amount, wrong currency, non-Submitted request states including Withdrawn and Confirmed, `fee_required` false, and already applied unrefunded Revision Fee Payment.
- [ ] Pre-checkout changes no Order, Revision Request, Payment, invoice, or job state and repeated queries remain consistent.
- [ ] Tests with fakes cover every acceptance and rejection case through the webhook/application operation seam and assert no state mutation.
