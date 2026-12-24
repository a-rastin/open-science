---
name: spec-09-ticket-07
---

# Spec - 09 - Ticket - 07

Recheck both totals before freezing a Quote. Status: complete; pending-offer Degree identity,
total rechecks across offer refresh and missing pricing, equal-pair quote freeze with one
atomic Deposit obligation, and zero-surcharge Deadlines with frozen invoice retry are covered by
tests.

## Delivered

- **Pending offer Degree identity** (`src/db/migrations/0005_conversation_offer_degree.sql`,
  `src/app/adapters/postgres.ts`, `src/app/operations/index.ts`, `src/modules/ordering/index.ts`,
  `offerDegree`, `askRushOffer`, `chooseRush`, `Orders.choose`): forward-only migration 0005
  adds a nullable `offer_degree` column to `bot_conversations` with the five-Degree CHECK, the
  PostgreSQL conversation store and `Conversation`/`save` accept an optional `offerDegree` so
  legacy rows and earlier fakes stay valid, and `askRushOffer` records the owned Draft's Degree
  with each offer while a changed-price replacement stores the current Degree. `chooseRush`
  treats a stored `offerDegree` that differs from the Draft's Degree as stale and passes it as
  `expectedDegree` to `Orders.choose`, which rechecks it against the locked Order and throws
  `STALE_OFFER`; the stale path replies with the stale-action message and changes no
  conversation, Draft, invoice, or job. Rows without `offerDegree` skip the guard.
- **Total recheck and offer refresh** (`src/app/operations/index.ts`, `chooseRush`,
  `Pricing.bind`): a stale Rush action is rejected for a changed Degree, unverified or foreign
  chat, or incomplete Draft without retiring the owner's offer; re-enabling PhD at 800 + 200
  after showing 800/950 replaces the offer with `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.`
  even for a standard click, persisting no Rush choice, Quote, or invoice; a changed standard
  total with an unchanged Rush total also requires a fresh choice; missing pointer or enabled
  history fails closed with `PRICING_UNAVAILABLE`; and publications committed while locking
  the conversation, Order, or shared pointer are observed before comparison.
- **Quote freeze and single obligation** (`Pricing.bind`, `Orders.choose`,
  `chooseRush`): equal pairs bind the applicable version despite intervening publications,
  Rush at 1,000 freezes 500 Deposit and 500 Final Payment, the pending offer is cleared in the
  same transaction that queues one Deposit obligation, Telegram calls stay outside the
  transaction, queue failure rolls back the freeze and clear, and duplicate or competing clicks
  cannot bind twice or create a second Deposit obligation.
- **Zero-surcharge Deadlines and frozen invoice retry**
  (`src/app/operations/index.ts`, `Orders.accept`): at zero
  surcharge explicit standard and Rush choices produce equal 800-Star invoices split 400/400
  with seven- and three-day Deadlines from acceptance, and after publication, a full pause, and
  a missing pointer the original split is preserved and the retried Deposit invoice keeps the
  original amount.
- **Tests** (`tests/tdd/spec-09-ticket-07-harness.ts` and
  `tests/tdd/spec-09-ticket-07-test-01..04.ts`): cover offer Degree identity guards before and
  under the Order lock, stale refresh, foreign/unverified/incomplete rejection, total-change
  re-choices, fail-closed pricing, boundary publications, equal-pair freeze, atomic rollback,
  duplicate and racing clicks, zero-surcharge Deadlines, and frozen invoice retry.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-07-test-*.ts` — 4 test files, 20 tests pass.
- `npx vitest run` — 954 tests pass across 224 files.
- `npx tsc --noEmit` — clean.
- No live PostgreSQL or deployment checks were performed.

## Notes

- Rationale for recording pending-offer Degree and rechecking it under the Order lock is
  recorded in `dev/why/conversation.md`, with the index updated in `dev/why/index.md`.
- The ticket file `dev/tickets/spec-09/ticket-07.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `2b12982` (red tests), `ed2ba7e` (implementation), and `bcd89b2` (rationale).
