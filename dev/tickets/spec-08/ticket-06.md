---
name: ticket-06
---

# 06: Send the frozen Final Payment action at first readiness

**What to build:** A Customer receives the ready notice with the agreed Final Payment even after a price change, delayed link or replacement Deliverable.

**Blocked by:** [Ticket 04](ticket-04.md), [Ticket 05](ticket-05.md)

**Status:** ready-for-agent

- [ ] Commit Final Payment `invoice.ensure` with first readiness and attempt after commit. Use the Order’s frozen second half, never current prices. The first message combines `پروپوزال شما آماده است!` and its payment action; no separate early notice.
- [ ] Reuse Ticket 04’s stable job, winner and eligibility checks for Awaiting Final Payment. Replacement uploads create neither a new obligation nor another notice. A deliberate Customer retry from My Orders recovers missing work or resends the winning link with a fresh message key.
- [ ] Write failing TypeScript/Vitest upload, webhook and fake-runner tests first. After a 475-Star Deposit raise the base, lose a link reply, replace the upload, restart without current prices and retry. Observe one 475-Star invoice, no obsolete notice after settlement and release of the latest Deliverable on valid Payment.
