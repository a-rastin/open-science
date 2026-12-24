---
name: ticket-07
---

# 07: Recheck both totals before freezing a Quote

**What to build:** Ask the Customer to choose again if either total changes and protect both halves once a choice binds.

**Blocked by:** [Ticket 06](ticket-06.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the webhook and dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Apply [spec-11’s offer identity contract](../../specs/spec-11.md) before comparing prices: verified ownership, acting chat, unquoted Draft, Degree, complete intake and matching current offer IDs. A stale action cannot replace a newer offer or invoice. Leave name collection and cross-chat coordination to spec-11.
- [ ] Lock the acting conversation and Order, then share-lock the pointer through commit and read its version in a subsequent statement. Reconstruct both shown totals from the immutable source and compare with Ticket 06’s applicable pair. Missing required pricing fails closed without binding.
- [ ] Re-enable PhD at 800 + 200 after showing 800/950. Even a standard click replaces the offer with 800/1,000 and `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` Persist no Rush choice, Quote or invoice. Also test a changed standard total with unchanged Rush total.
- [ ] Equal pairs bind the applicable version despite intervening publications. Rush at 1,000 freezes 500 Deposit and 500 Final Payment. Clear the offer and queue one Deposit obligation atomically; no Telegram call under lock. Duplicate or competing clicks cannot bind twice.
- [ ] At zero surcharge test explicit standard and Rush choices with equal invoices but seven- and three-day Deadlines respectively from acceptance. After publication, pause or missing pointer, resume and retry invoices against the original split.
