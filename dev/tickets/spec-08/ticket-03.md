---
name: ticket-03
---

# 03: Compare and republish earlier prices safely

**What to build:** The Manager can explain a past amount, recover from a lost save response and restore earlier prices without changing the historical record.

**Blocked by:** [Ticket 02](ticket-02.md)

**Status:** ready-for-agent

- [ ] Below the current editor show prior publications newest first with version, all four amounts, publisher or `راه‌اندازی اولیه`, and Jalali time in Tehran. Render Persian digits.
- [ ] Use exclusive `before` equal to the last displayed version. A save between pages neither repeats nor skips older rows. Every page still prefills the current list and supplies a fresh form UUID.
- [ ] After an uncertain response reload current and history before another save. Never automatically retry with a new UUID. Re-entering historical amounts on a fresh form appends a publication; no history edits.
- [ ] Start with failing TypeScript/Vitest dashboard requests across multiple pages, including a concurrent publication, a lost response and a restore. Assert rendered versions, form values and unchanged earlier rows through Pricing.
