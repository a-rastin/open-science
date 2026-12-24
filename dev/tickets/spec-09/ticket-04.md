---
name: ticket-04
---

# 04: Respect paused intake at declaration and resumption

**What to build:** Let a verified Customer resume existing work during a full pause without reserving a new Active Order slot.

**Blocked by:** [Ticket 02](ticket-02.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the webhook and dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] In `فروشگاه` offer the verified Customer’s Draft first, including after restart. Otherwise if all five Degrees are paused show `ثبت سفارش جدید موقتاً متوقف است.` instead of starting intake.
- [ ] Pause between the declaration and `تایید`. Recheck verified phone ownership, free Active Order slot and availability. `SHOP_PAUSED` shows the notice and records no acceptance, Draft or reservation. Missing pricing yields `PRICING_UNAVAILABLE`, not a pause or default.
- [ ] Lock the acting conversation and applicable Order before share-locking the pointer through commit. Read its version in a subsequent statement. With an enabled Degree, record acceptance and create one Draft atomically even on duplicate confirmation.
- [ ] Prompt `نام دانشگاه محل تحصیل خود را وارد کنید`. A pause never expires a Draft. Resume at the first missing answer without losing University or forcing another declaration; a quoted Draft resumes at its frozen split.
