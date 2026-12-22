---
name: ticket-02
---

# 02: Deposit invoice, payment message, and pre-checkout answer

What to build: A complete Draft with a frozen quote can request its Deposit. Payments owns invoices: it creates at most one Deposit invoice per Order and purpose with amount equal to the frozen Deposit, currency `XTR`, and unique payload `os:invoice:<invoiceId>`; creation obtains the invoice link from the Telegram Gateway first and then records the invoice, and a repeat request reuses the existing invoice instead of creating a conflicting one. The bot sends a payment message carrying a URL button pointing at the stored invoice link. When Telegram sends a `pre_checkout_query`, the operation resolves the invoice by payload and accepts the payment only when the invoice exists, the querying Telegram user belongs to a chat bound to the invoice's Customer, the observed amount and Stars currency match the invoice, and the Order is a complete Draft with no applied unrefunded Deposit. It answers ok or ok=false with a Persian reason and changes no Order or Payment state. An incomplete Draft is rejected as not payable with `ORDER_INCOMPLETE`, and invoice creation for one is refused, so the Deposit cannot be paid before the quote and details exist.

**Blocked by:** Ticket 01 (Shop entry, declaration, Draft intake, and Pricing quote)

**Status:** ready-for-agent

- Requesting the Deposit for a complete Draft creates one Deposit invoice with the Frozen Deposit amount, currency `XTR`, unique payload `os:invoice:<invoiceId>`, and a link obtained from the Telegram Gateway before the invoice is recorded; a later request reuses that invoice and does not call `createInvoiceLink` again.
- A complete Draft sends a payment message with a URL button pointing at the stored invoice link; an incomplete Draft is rejected with `ORDER_INCOMPLETE` and a Persian reason and gets no invoice.
- Pre-checkout accepts only when the invoice exists, the querying user is bound to the invoice's Customer, amount and `XTR` currency match, and the Order is a complete Draft with no applied unrefunded Deposit; each violation rejects with `ok=false` and a Persian reason.
- Pre-checkout handling changes no Order, Payment, or invoice state, and stale or unknown payloads are rejected without side effects.
- Tests cover invoice creation/reuse, payload lookup, and every pre-checkout acceptance and rejection case through Payments and the application operation with fake UnitOfWork and Telegram Gateway.
