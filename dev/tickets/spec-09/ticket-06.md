---
name: ticket-06
---

# 06: Keep the last enabled rates until a Degree switch

**What to build:** Let a Customer finish with a paused Degree or give it up for another enabled Degree without repeating intake.

**Blocked by:** [Ticket 05](ticket-05.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the webhook and dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Save PhD at 800 + 150, disable it at 900 + 200 and pause every Degree. On resume show 800/950 with the immutable source version, not 900/1,100 or a mixed pair.
- [ ] For a saved disabled Degree take both amounts from the latest enabled version at or below the pointer, even if rates changed between selection and pause. Re-enabling uses current rates. Missing pointer or required history yields `PRICING_UNAVAILABLE` with no fabricated offer or obligation.
- [ ] Switch an unquoted Draft only to an enabled Degree under Ticket 05’s guard. Retire the previous Price Offer even at equal totals. Preserve University, Major, Title and any name answers or skips. Resume at the first gap or issue a fresh offer if complete. A stale click cannot restore the forfeited selection.
- [ ] A refused switch preserves the saved Degree. Never switch a quoted Draft. Verify a new Revision Fee assessment uses current pricing even during a full pause, not the last enabled rates. Frozen obligations remain usable without current pricing.
