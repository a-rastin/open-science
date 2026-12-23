---
name: spec-02-ticket-04
---

# Spec - 02 - Ticket - 04

My Orders list, Order detail, and Draft resume and cancellation. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Orders** (`src/modules/ordering/index.ts`) exports `ORDER_STATE_LABELS` with the exact Persian
  labels for all seven Order states (`پیش‌نویس`, `در انتظار تأیید مدیر`, `در حال نگارش`,
  `در انتظار تسویه`, `تحویل‌شده`, `در حال بازنگری`, `لغوشده`), and adds `cancel`: it cancels
  only a Draft, recording `cancelledAt` and preserving its details, frees the Active Order slot,
  and rejects an unknown Order with `ORDER_NOT_FOUND` or any non-Draft with
  `INVALID_STATE_TRANSITION`.
- **Orders list and detail** (`src/app/operations/index.ts`) handles `سفارش‌های من` and the
  `menu:orders` callback: it requires a verified Customer, lists all and only that Customer's
  Orders with Persian state labels, and opens an Order detail showing state, stored intake fields,
  and frozen amounts in Persian digits. Draft Orders include `ادامهٔ سفارش` and `لغو پیش‌نویس`
  buttons; other states show no Draft-only actions. Selecting another Customer's or an unknown
  Order is rejected with a Persian explanation and no side effect.
- **Resume** (`resumeOrder`) resumes a Draft at its first missing University, Degree, Major,
  Title, or Rush field by reading the Order, ignores a stale persisted conversation step, and
  overwrites the step with the resumed field so completed answers are never repeated after a
  restart.
- **Cancellation** runs `Orders.cancel` and clears the conversation draft reference (via `clear`
  or a saved null step and draft reference) in one UnitOfWork, so a stale, repeated, or foreign
  cancel callback rolls back and leaves the conversation and Order unchanged while replying with a
  Persian explanation.
- **Menu handling** intercepts `/start`, `فروشگاه`, and `سفارش‌های من` before intake dispatch:
  the main menu stays available during intake without storing labels as answers, and `/start`
  shows the menu without deleting a Draft.

## Verification

- `npx vitest run` — 107 tests pass across 12 test files; the 34 tests in
  `tests/tdd/spec-02-ticket-04-test-01..04.ts` cover Orders cancel and list/detail queries, the
  bot list/detail/ownership flow, resume after restart and stale conversation steps, menu
  interception, and successful and stale cancellation with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Resume from Order fields rather than the saved step, menu interception during intake, and
  atomic conversation clearing on cancellation are recorded in `dev/why/conversation.md`.
- Manager review, subsequent Order transitions, and the Final Payment flow are out of this ticket
  and belong to later specs.
