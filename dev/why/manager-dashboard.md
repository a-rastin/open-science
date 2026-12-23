---
name: manager-dashboard.md
---

# Manager Dashboard

## Orders, Payments, Deliverables, and Operations server dependencies stay optional during the dashboard rollout

**Id:** 9f17e8fb-6cd2-4e29-bb0d-84c50dc8e7f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** commits 3b9c87a, 1034140, dec6aba, and 37d360b; `src/app/server.ts` (`ServerDependencies`, `orderPaymentRows`, `ordersListPage`, detail route, accept route, cancel route, upload route); tests/tdd/spec-03-ticket-01-harness.ts, tests/tdd/spec-03-ticket-02-harness.ts, tests/tdd/spec-03-ticket-03-harness.ts, tests/tdd/spec-03-ticket-04-harness.ts, tests/tdd/spec-03-ticket-05-harness.ts, and tests/tdd/spec-04-ticket-01-harness.ts
**Revisit when:** the earlier ticket harnesses supply Ordering, Payments, Deliverables, and Operations fakes, or the app gains a composition root that must pass every module

`createServer` accepts `orders?: Orders`, `payments?: Payments`, `deliverables?: Deliverables`,
and `operations?: { acceptOrder(orderId: string): Promise<Order>; cancelOrder?(orderId: string): Promise<Order>; uploadDeliverable?(orderId: string, ref: TelegramFileRef): Promise<{ version: unknown; order: Order }> }`.
When either `orders` or `payments` is omitted, the Orders list renders as empty and Order detail
shows no Payments; a missing `orders` also makes every detail lookup return the Persian 404 page.
When `operations` is omitted, the accept and cancel POSTs return the Persian 404 page and schedule
nothing, though an Awaiting Acceptance or cancellable detail page still offers the action. When
`operations` is present but its optional `cancelOrder` is absent, the cancel POST returns the
Persian 404 page while accept still works. When either `deliverables` or
`operations.uploadDeliverable` is missing, the upload POST returns the Persian 404 page and changes
nothing, while an In Progress detail page still renders the upload form. The ticket-03, ticket-04,
and ticket-05 harnesses pass Orders and Payments; the ticket-04 and ticket-05 harnesses also pass
Operations; the spec-04 ticket-01 harness passes all four dependencies; earlier harnesses pass none
of them.

**Reason:** the ticket-01 and ticket-02 harnesses already construct `createServer` with only
`config`, `managerAuth`, `gateway`, and `clock`, and the ticket-03 harness adds Orders and Payments
without Operations. Leaving the new dependencies, cancel action, and upload action optional lets
the Orders list, detail, accept, cancel, and upload features be added without rewriting earlier
ticket test harnesses while the existing authenticated dashboard routes keep working.

**Rejected alternative:** make each new dependency required and add fake Orders, Payments,
Deliverables, and Operations modules to the earlier ticket harnesses. Rejected because it modifies
earlier ticket tests for a later ticket's wiring. The trade-off is that a composition that forgets
`orders` or `payments` silently serves an empty dashboard, and one that forgets `operations`,
`deliverables`, `uploadDeliverable`, or `cancelOrder` renders an action form whose POST returns
404, instead of failing at startup.
