---
name: ticket-08
---

# 08: Convert interrupted intake and rehearse cutover

**What to build:** Give the operator a repeatable upgrade that resumes interrupted conversations without reviving obsolete buttons or changing a Customer’s bill.

**Blocked by:** [Ticket 03](ticket-03.md), [Ticket 07](ticket-07.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the upgrade and webhook interfaces with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Using legacy fixtures verify the forward conversion maps `medicine` → پزشکی, `dentistry` → دندان پزشکی, `pharmacy` → داروسازی, `internal_medicine` → بیماری‌های داخلی and `general_surgery` → جراحی عمومی. Replace catalogue constraints with trimmed text validation. Preserve missing answers, saved Degrees and unrelated details.
- [ ] Retire obsolete menu jobs and callbacks. On restart resume an unfinished Major as text, refresh only unbound offers and reject their old buttons. Reruns preserve converted text and never reopen a Quote or duplicate pending work.
- [ ] Extend the release runbook and rehearse with writers stopped and a verified backup on disposable PostgreSQL. Exercise fresh, pre-versioned, two-Degree, partial and already-expanded cases from Ticket 01. Verify pointer, history, frozen references and pending prompts before restart. Document halt and restore steps for mismatches.
- [ ] In separate disposable PostgreSQL sessions race publication against Draft creation, Degree selection and binding in both lock orders. Verify each decision sees one complete publication: pause first rejects new intake, selection first survives pause, binding first freezes the old split, changed totals first require another choice. No mixed pair or second obligation appears.
- [ ] Race Manager saves and replay the earlier form after a pause. Confirm one history row per fresh UUID and no pointer reversal. Keep SQL rehearsals manual per [System Design §2.6](../../system-design.md). Retain spec-11’s separate stopped-writer empty-Orders check; never erase Orders to pass it.
