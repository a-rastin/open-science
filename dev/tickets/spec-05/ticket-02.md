---
name: ticket-02
---

# 02: Revision Fee invoice, payment message, and Customer pay action

What to build: When a Revision Request is Submitted with `fee_required` true, the submission application operation ensures one Revision Fee invoice for that request in the same transaction, with purpose `revision_fee`, amount 100 Stars, currency `XTR`, the request and Order linkage, and a unique payload following the shared `os:invoice:<invoiceId>` scheme; an existing invoice for the request is reused and `createInvoiceLink` is called only when that invoice is missing. It enqueues the Revision Fee payment message job carrying the stored invoice link and Persian copy so the Customer can pay before confirmation, attempting it immediately after commit while leaving failed delivery as a durable retryable job. The bot reply shows that the request requires a fee and offers an action to pay the Revision Fee; selecting that action on a Submitted fee-required request ensures or reuses the invoice, resends the stored payment message through a durable job, and creates no duplicate invoice. Editing a Submitted request keeps the same request, invoice, and payment linkage, and repeated payment requests reuse the same invoice with a stable payload and link. Stale pay actions on requests that are no longer Submitted, no longer require a fee, or already have an applied unrefunded Revision Fee receive Persian explanations with no side effects. A free-eligible request does not get an invoice or payment action at submission.

**Blocked by:** Ticket 01 (Revision intake, .docx forwarding, Submitted Request lifecycle, and fee eligibility at submission)

**Status:** ready-for-agent

- [ ] A fee-required Submitted Revision Request ensures exactly one `revision_fee` invoice with 100 Stars, `XTR`, request/Order linkage, unique `os:invoice:<invoiceId>` payload, and a single `createInvoiceLink` call when missing.
- [ ] Submission enqueues the Revision Fee payment message job with the stored link; immediate delivery is attempted after commit and failures remain durable retryable jobs.
- [ ] The bot shows fee-required state and an action to pay the Revision Fee; the action ensures or reuses the invoice and resends the stored payment message without duplicating invoices; a free-eligible request has no invoice or pay action.
- [ ] Editing the request preserves the same invoice and payment linkage; repeated requests reuse the same invoice, payload, and link; payment message jobs are deduplicated and retries do not duplicate sends.
- [ ] Stale pay actions on non-Submitted, fee-not-required, or already-paid requests receive Persian explanations without state, invoice, or job changes.
- [ ] Tests with fakes cover invoice creation and reuse, 100-Star and `XTR` fields, payload uniqueness, immediate attempt with durable retry, message resend, edit linkage, stale actions, and no fee artifacts for free-eligible requests.
