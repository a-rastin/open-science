---
name: ticket-02
---

# 02: Publish all four Proposal Writing prices from the dashboard

**What to build:** The Manager opens `قیمت‌ها`, sees the current version and publishes a complete list. A stale tab can publish a new list, but repeating a submitted form cannot undo a later save.

**Blocked by:** [Ticket 01](ticket-01.md)

**Status:** ready-for-agent

- [ ] Require a Manager session for GET and POST `/manager/prices` and session CSRF for POST. Link from navigation. Use the four exact field names and Persian labels in [spec-08](../../specs/spec-08.md#manager-dashboard-and-pricing), `ستاره`, current ungrouped Persian digits, text inputs with numeric keyboards and `انتشار قیمت‌ها`.
- [ ] Require exactly one of each amount, fresh-form UUID `form_id` and separate `csrf_token`; reject extras. Normalize mixed Persian, Arabic-Indic and ASCII digits (`۹0٠` → 900). Reject empty, whitespace, signed, grouped, fractional, exponential and unsafe values. Show authorized errors by field in Persian without publishing.
- [ ] Pricing rejects storage or addition overflow, nonpositive or odd bases, negative or odd surcharge and nonpositive fee. Accept zero surcharge and fee 125. Record verified ordinary XTR limits and Telegram source with the Gateway adapter, not subscription limits. Validate locally without network calls.
- [ ] With inclusive limits 10–500, accept bases 20 and 1000, surcharge 0 and fee 500. Reject base 18, surcharge 2 on that list or fee 501 independently. Check each standard and Rush half and the entire fee, not totals or surcharge as invoices.
- [ ] At READ COMMITTED lock the fixed pointer `FOR UPDATE` before checking replay. Same authenticated actor and normalized values for a known UUID return the original version; conflicting values or actor fail. Otherwise append the next version with all amounts, UTC instant, session chat ID and unique UUID, and advance atomically without locking Orders or Revision Requests.
- [ ] Redirect 303 to the editor showing `نسخهٔ ثبت‌شده` separately from `نسخهٔ جاری`. A missing pointer gives `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`), never defaults.
- [ ] Write failing TypeScript/Vitest dashboard injection tests first with deterministic Clock, IDs and transactional fakes. Cover session, CSRF, malformed forms and limits; save A, save stale B, replay A in different digits, conflict and inject rollback. B stays current with no extra publication. Identical values under a fresh UUID publish once more.
