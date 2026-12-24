---
name: ticket-04
---

# 04: Recover a missing Deposit link without changing the Draft quote

**What to build:** A Customer can request the Deposit again after a Telegram failure. Replace synchronous link creation on this path with durable work that later payment purposes can reuse.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Commit `invoice.ensure` alongside the frozen Deposit with a stable invoice UUID and `invoice:<purpose>:<targetId>:ensure` key. Attempt immediately after commit only. A rollback leaves no job or external call.
- [ ] Read eligibility and frozen amount through Orders, never live Pricing. Reuse an existing invoice. Otherwise request an XTR link with `os:invoice:<invoiceId>` outside the transaction. Recheck under lock and atomically insert or read the unique winner for purpose and target and enqueue its payment message.
- [ ] Only send a committed winning link. Recheck eligibility before sending, including retries. Cancellation or settlement while creating or sending suppresses obsolete work. An uncertain reply may leave an unused link.
- [ ] Coalesce pending work. Use eight attempts with exponential backoff from five seconds capped at one hour, honoring Telegram `retry_after`. Allow explicit retry after exhaustion. A deliberate resend from Order detail gets a fresh message key, not another invoice.
- [ ] Write failing TypeScript/Vitest webhook and fake-runner scenarios first. With deterministic IDs, Clock, transactional repositories and a recording Gateway, lose a reply, restart without a pointer, race workers, cancel or settle, and retry. Assert stable payload, one winning invoice for an eligible Draft and no losing or premature message.
