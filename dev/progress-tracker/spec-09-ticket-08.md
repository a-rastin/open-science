---
name: spec-09-ticket-08
---

# Spec - 09 - Ticket - 08

Convert interrupted intake and rehearse cutover. Status: complete; legacy Major conversion,
text Major resumption, unbound offer refresh, idempotent reruns, forward migration 0006, and
the intake cutover runbook are covered by tests.

## Delivered

- **Forward migration** (`src/db/migrations/0006_convert_legacy_major.sql`): forward-only
  `UPDATE orders` converts `medicine` → پزشکی، `dentistry` → دندان پزشکی، `pharmacy` →
  داروسازی، `internal_medicine` → بیماری‌های داخلی and `general_surgery` → جراحی عمومی,
  preserving missing answers, saved Degrees, frozen Quote values, and unrelated details. It
  never deletes Orders; Ticket 04's trimmed `orders_major_free_text_check` remains in place.
- **Repeatable intake upgrade** (`src/ops/intake-upgrade.ts`, `runIntakeUpgrade`): converts
  legacy Major codes through the Orders repository, retires obsolete Major menu jobs via
  `jobs.retire`, schedules one text Major prompt for unfinished Major conversations, and
  refreshes only complete unquoted Rush offers from current Pricing. Quoted Drafts are left
  untouched, old callbacks are rejected by existing conversation checks, and reruns preserve
  converted text, never reopen Quotes, and do not duplicate pending jobs. A direct CLI entry
  point uses PostgreSQL stores when run as `dist/ops/intake-upgrade.js`.
- **PostgreSQL seams and helpers** (`src/app/adapters/postgres.ts`,
  `src/modules/scheduling/index.ts`, `src/app/operations/index.ts`): conversation store
  exposes `listAll`, job scheduler store exposes `listAll` and `retire`, and the Rush prompt
  formatter/keyboard are exported for reuse by the upgrade.
- **Cutover runbook** (`README.md`): documents stopped writers, verified backup on disposable
  PostgreSQL, legacy Major mapping, obsolete menu job retirement, text Major resumption,
  unbound offer refresh, idempotent reruns, Ticket 01 fresh/pre-versioned/two-Degree/partial/
  already-expanded cases, verifying pointer/history/frozen references/pending prompts before
  restart, halt and restore on mismatch, both lock-order races, Manager save races and earlier
  form replay without pointer reversal, and manual SQL rehearsals per System Design §2.6 while
  retaining spec-11's stopped-writer empty Orders check without erasing Orders.
- **Harness support fixes** (`tests/tdd/spec-09-ticket-08-harness.ts`,
  `tests/tdd/spec-09-ticket-04-harness.ts`): re-export `TITLE_PROMPT` through the ticket-08
  harness and skip active-slot revalidation when an update leaves a row's Customer and state
  unchanged, so seeded legacy fixtures can be converted without weakening assertions.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-08-test-*.ts` — 5 test files, 12 tests pass.
- `npx vitest run` — all tests pass.
- `npx tsc --noEmit -p tsconfig.build.json` — clean.
- No live PostgreSQL or deployment checks were performed.
