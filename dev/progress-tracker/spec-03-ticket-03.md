---
name: spec-03-ticket-03
---

# Spec - 03 - Ticket - 03

Dashboard Orders list with filters and Order detail page. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Ordering** (`src/modules/ordering/index.ts`) adds the `OrderListFilter` union
  (`awaiting_acceptance`, `active`, `delivered`, `cancelled`), `Orders.list(filter)` backed by
  the new `OrdersRepository.listAll()` seam method, and `isOrderOverdue(order, now)`:
  - `list` returns all Orders without a filter, filters to a single state for awaiting-acceptance,
    delivered, and cancelled, and treats active as the glossary active states Draft, Awaiting
    Acceptance, In Progress, and Awaiting Final Payment.
  - `isOrderOverdue` returns true whenever `deadlineMissedAt` is recorded regardless of state or
    Clock, and otherwise returns true only for In Progress or Awaiting Final Payment Orders whose
    Deadline is strictly before the Clock.
- **HTTP edge** (`src/app/server.ts`):
  - `GET /manager/orders` stays session-gated and lists every Order or the selected filter from
    `?filter=`, rendering each Order's Persian state label, Jalali Deadline in `Asia/Tehran` with
    Persian digits, overdue marker, Payment summary drawn from `Payments.listForOrder`, and a link
    to its detail page. Unknown filter values fall back to all Orders.
  - `GET /manager/orders/:orderId` stays session-gated and shows Customer phone, University,
    Degree and Major Persian labels, Title, Rush choice, quote total, Deposit, and Final Payment in
    Persian digits, state, dates, Deadline, and Deposit Payment facts; missing Order ids render a
    Persian 404 not-found page without exposing other data.
  - Customer-provided values are HTML escaped in both the list and detail pages, and both pages read
    only through the `Orders` and `Payments` interfaces with no direct table writes.
  - `orders` and `payments` remain optional `ServerDependencies` so the earlier ticket harnesses
    stay unchanged.

## Verification

- `npx vitest run` — 214 tests pass across 30 test files; the 21 tests in
  `tests/tdd/spec-03-ticket-03-test-01..05.ts` cover the Orders list, all four filters, Order
  detail content across states and missing optional fields, unknown Order ids, overdue derivation
  from both Clock and recorded misses, escaping, session gating, and read-only module use through
  the HTTP injection seam with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Orders dashboard dependency wiring and overdue visibility rationale is recorded in
  `dev/why/manager-dashboard.md` and `dev/why/ordering.md`.
- Commits: `623cae8` (red tests), `3b9c87a` (Orders list, filters, and detail dashboard), and
  `c033f22` (dashboard and overdue rationale).
