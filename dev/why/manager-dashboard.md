---
name: manager-dashboard.md
---

# Manager Dashboard

## Orders and Payments server dependencies stay optional during the dashboard rollout

**Id:** 9f17e8fb-6cd2-4e29-bb0d-84c50dc8e7f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** commit 3b9c87a; `src/app/server.ts` (`ServerDependencies`, `orderPaymentRows`, `ordersListPage`, detail route); tests/tdd/spec-03-ticket-01-harness.ts and tests/tdd/spec-03-ticket-02-harness.ts
**Revisit when:** the earlier ticket harnesses supply Ordering and Payments fakes, or the app gains a composition root that must pass both modules

`createServer` accepts `orders?: Orders` and `payments?: Payments`. When either is omitted,
the Orders list renders as empty and Order detail shows no Payments; a missing `orders` also makes
every detail lookup return the Persian 404 page. Only the ticket-03 harnesses pass module
instances built from fake repositories.

**Reason:** the ticket-01 and ticket-02 harnesses already construct `createServer` with only
`config`, `managerAuth`, `gateway`, and `clock`. Leaving the new dependencies optional lets the
Orders list and detail be added without rewriting earlier ticket test harnesses while the existing
authenticated dashboard routes keep working.

**Rejected alternative:** make both dependencies required and add fake Orders and Payments modules
to the earlier ticket harnesses. Rejected because it modifies earlier ticket tests for a later
ticket's wiring. The trade-off is that a composition that forgets to pass either module silently
serves an empty dashboard instead of failing at startup.
