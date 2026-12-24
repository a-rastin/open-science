---
name: ticket-08
---

# 08: Check every Payment against its frozen obligation

**What to build:** The Customer can settle an agreed amount during a pricing outage. The Manager can review money received against an invalid or late payment action without advancing the Order or Revision Request.

**Blocked by:** [Ticket 06](ticket-06.md), [Ticket 07](ticket-07.md)

**Status:** ready-for-agent

- [ ] At both pre-checkout and successful payment resolve the known invoice and verify the payer’s chat belongs to its Customer, the purpose and target match, lifecycle still permits payment, no applied unrefunded Payment exists, currency is XTR and observed, invoiced and frozen amounts agree. Read obligations through Orders or Revisions, never the pointer.
- [ ] Reject invalid pre-checkout in Persian without mutation. Recheck at settlement even after approval. Record a known invoice’s new mismatched, extra or late charge once by Telegram charge ID, unapplied and visible for Manager review. Unknown payloads do not fabricate Payments.
- [ ] Valid Deposit, Final Payment and Revision Fee settlements retain their existing effects exactly once. Preserve [spec-06](../../specs/spec-06.md) same-row refunds, lifecycle separation and repayment gates.
- [ ] Start with failing TypeScript/Vitest webhook and Manager detail examples for all three purposes. Remove the pointer, vary each amount independently, change payer or currency, race cancellation, withdrawal or settlement after approval and replay charges. Assert Gateway answers, durable Payment state and absence of unintended transitions or release.
