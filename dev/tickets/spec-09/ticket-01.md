---
name: ticket-01
---

# 01: Inspect five Base Prices without rewriting history

**What to build:** Show the Manager a complete current price list and distinguish absent historical fields from paused Degrees.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] On a fresh install open the authenticated editor. Version 1 uses [spec-09’s table](../../specs/spec-09.md) for labels, codes, prefixes and order. All five are enabled at 1,000 / 900 / 800 / 800 / 700 Stars with Rush surcharge 150 and Revision Fee 100.
- [ ] For pre-versioned data first verify historical splits and invoices against professional 800, clinical 1,000, surcharge 150 and fee 100 before linking Quotes and assessed fees. Halt on discrepancies; leave unquoted Drafts and unassessed requests unpriced.
- [ ] Under pointer lock append one expanded publication to two-Degree history. Preserve both current bases, surcharge and fee, add only the three missing bases and enable all five. Clinical 1,000 stays 1,000. Reruns never republish or reopen intake.
- [ ] Keep immutable named columns, original rows and frozen references. Reject partial shapes; require expanded new rows and a single expanded current pointer after migration. Seed and migration rows have no Manager or form UUID. Never seed at runtime.
- [ ] In authenticated history page by version without changing editor defaults. Missing legacy fields show as unavailable, never zero or disabled. Verify upgrade cases manually on disposable PostgreSQL.
