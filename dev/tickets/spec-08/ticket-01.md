---
name: ticket-01
---

# 01: Preserve existing quotes and Revision Fees on upgrade

**What to build:** Let the operator upgrade a shop without changing what any Customer owes. Make the original rates traceable through Pricing, Orders and Revisions. Stage this forward-only migration with the new writers; do not deploy it beneath the old application.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Back up and stop old writers. In one migration transaction create immutable `price_versions` and the singleton `price_current` reference. Seed version 1 once with 800, 1000, 150 and 100 Stars respectively and a UTC instant. Only this version lacks a Manager chat ID and form ID. Runtime can advance the pointer but never insert, delete or reseed it.
- [ ] Verify every legacy quote against Degree, Rush choice and both halves before linking it to version 1. Check existing invoices against obligations. Backfill requests with `fee_required` at 100 Stars and version 1. Any inconsistent record aborts the entire migration without repairing amounts.
- [ ] Enforce [design §5](../../system-design.md#5-persistent-data-model-and-invariants): Rush, quote version, total and equal positive halves summing to total are all present or all absent. Only Draft and Cancelled may lack them. A positive fee and its version exist exactly when required. Preserve unquoted Drafts and unassessed requests.
- [ ] Persist pending offer UUID and version together against the conversation and Draft, with version references for offers, quotes and fees. Leave legacy choice steps resumable without treating an old button as a versioned offer.
- [ ] Start with failing TypeScript/Vitest readback examples through the module interfaces using in-memory repositories. Manually rehearse a clean install, consistent upgrade and rollback on a bad split or invoice on disposable PostgreSQL; no automated SQL suite.
