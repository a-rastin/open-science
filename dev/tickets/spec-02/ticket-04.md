---
name: ticket-04
---

# 04: My Orders list, Order detail, and Draft resume and cancellation

What to build: A verified Customer selects `سفارش‌های من` and sees all of their own Orders listed with Persian state labels (`پیش‌نویس`, `در انتظار تأیید مدیر`, `در حال نگارش`, `در انتظار تسویه`, `تحویل‌شده`, `در حال بازنگری`, `لغوشده`). Opening an Order shows its details, state, and the actions valid for that state. `ادامهٔ سفارش` resumes an unfinished Draft at the first missing field after a restart without repeating completed answers. `لغو پیش‌نویس` cancels a Draft, frees the Customer's Active Order slot, and clears the conversation's draft reference. Menu buttons stay available during intake and `/start` shows the menu without deleting a Draft. Stale callbacks targeting an Order not in the required state receive a Persian explanation and have no side effect.

**Blocked by:** Ticket 01 (Shop entry, declaration, Draft intake, and Pricing quote)

**Status:** ready-for-agent

- `سفارش‌های من` lists all and only the verified Customer's Orders with the exact Persian state labels; selecting an Order shows its details, state, and state-appropriate actions.
- `ادامهٔ سفارش` resumes a Draft at its first missing intake field after a simulated restart, preserving previously stored answers, because intake values live on the Order and conversation state holds only the step and reference.
- `لغو پیش‌نویس` cancels a Draft only, frees the Active Order slot so a new purchase can start, and clears the conversation draft reference; cancelling or stale callbacks in other states are rejected with a Persian explanation and no state change.
- Menu buttons remain available during intake and `/start` does not delete the Draft.
- Tests cover list/detail/resume/cancel through Orders queries and guarded cancellation and the bot operations with fakes.
