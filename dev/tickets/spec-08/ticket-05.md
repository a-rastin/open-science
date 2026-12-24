---
name: ticket-05
---

# 05: Refresh changed offers or freeze the Customer’s explicit choice

**What to build:** A Customer compares both totals, chooses a Deadline and keeps the agreed split across restarts. A publication interrupts intake only if it changes either displayed total.

**Blocked by:** [Ticket 02](ticket-02.md), [Ticket 04](ticket-04.md)

**Status:** ready-for-agent

- [ ] After University, Degree, valid Major and Title, read both totals and version in one joined Pricing read. Commit the Persian prompt (`عادی`, `عجله دارم` and Persian totals) with a pending UUID and version for this chat and Draft. Send only `rush:<offerId>:no` or `rush:<offerId>:yes`.
- [ ] Invalidate on Degree change or exit. Verify the phone-identified Customer, chat, step, offer, unquoted Draft and all four fields. Legacy, foreign, incomplete or superseded choices cannot mutate the Draft. Resume at the missing step and replace legacy prompts with fresh offers.
- [ ] Lock conversation then Order, then take `FOR SHARE` on the fixed pointer at READ COMMITTED. Read its returned immutable version in a subsequent statement and hold through commit. Pricing reconstructs the displayed pair from the stored version and Degree, never callback or cached amounts.
- [ ] If either differs, commit a replacement offer and both totals with `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` Leave Rush and quote unset and queue no invoice. Missing current prices on preview or binding return `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`) without fallback.
- [ ] Otherwise atomically freeze the explicit choice, current version, total and equal positive halves, clear the offer, show the split and schedule Deposit work. A fee-only or other Degree change binds the latest version. Even with zero surcharge require a choice and use three or seven days from acceptance.
- [ ] Resume a quoted Draft without live Pricing. Only Title remains editable until acceptance. A professional Rush quote keeps 475 + 475 after base 800 → 900 with surcharge 150. A pending offer refreshes to 900 and 1,050; fresh standard and Rush choices freeze 450 + 450 and 525 + 525 respectively.
- [ ] Start with failing TypeScript/Vitest webhook flows using transactional fakes and deterministic IDs. Exercise both choices, surcharge-only change while choosing standard, restart, Title edit, stale buttons, missing pointer and two verified chats racing for one Draft. Observe one binding and one Deposit obligation.
