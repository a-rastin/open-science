---
name: manager-dashboard.md
---

# Manager Dashboard

## Orders, Payments, and Operations server dependencies stay optional during the dashboard rollout

**Id:** 9f17e8fb-6cd2-4e29-bb0d-84c50dc8e7f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** commits 3b9c87a and 1034140; `src/app/server.ts` (`ServerDependencies`, `orderPaymentRows`, `ordersListPage`, detail route, accept route); tests/tdd/spec-03-ticket-01-harness.ts, tests/tdd/spec-03-ticket-02-harness.ts, tests/tdd/spec-03-ticket-03-harness.ts, and tests/tdd/spec-03-ticket-04-harness.ts
**Revisit when:** the earlier ticket harnesses supply Ordering, Payments, and Operations fakes, or the app gains a composition root that must pass all three modules

`createServer` accepts `orders?: Orders`, `payments?: Payments`, and
`operations?: { acceptOrder(orderId: string): Promise<Order> }`. When either `orders` or `payments`
is omitted, the Orders list renders as empty and Order detail shows no Payments; a missing
`orders` also makes every detail lookup return the Persian 404 page. When `operations` is omitted,
the accept POST returns the Persian 404 page and schedules nothing, though an Awaiting Acceptance
detail page still offers the action. Only the ticket-03 harnesses pass Orders and Payments, and
only the ticket-04 harness passes Operations; earlier harnesses pass none of them.

**Reason:** the ticket-01 and ticket-02 harnesses already construct `createServer` with only
`config`, `managerAuth`, `gateway`, and `clock`, and the ticket-03 harness adds Orders and Payments
without Operations. Leaving the new dependencies optional lets the Orders list, detail, and accept
action be added without rewriting earlier ticket test harnesses while the existing authenticated
dashboard routes keep working.

**Rejected alternative:** make each new dependency required and add fake Orders, Payments, and
Operations modules to the earlier ticket harnesses. Rejected because it modifies earlier ticket
tests for a later ticket's wiring. The trade-off is that a composition that forgets `orders` or
`payments` silently serves an empty dashboard, and one that forgets `operations` renders an accept
form whose POST returns 404, instead of failing at startup.
