---
name: spec-08-ticket-02
---

# Spec - 08 - Ticket - 02

Publish all four Proposal Writing prices from the dashboard. Status: complete; every
acceptance criterion in the ticket is covered by the dashboard, Pricing, and adapter tests.

## Delivered

- **Dashboard price editor** (`src/app/server.ts`, `src/app/runtime.ts`): linked
  `قیمت‌ها` from dashboard navigation and added session-gated `GET` and `POST
  /manager/prices` with session CSRF validation on POST. The editor shows the current
  version, a fresh form with four ungrouped Persian-digit text inputs on numeric keyboards
  (`professional_base`, `clinical_base`, `rush_surcharge`, `revision_fee`) with
  `ستاره` units and the `انتشار قیمت‌ها` submit button, plus newest-first history with
  all amounts, publisher or `راه‌اندازی اولیه`, and Jalali Tehran time. Successful posts
  redirect 303 to the editor showing `نسخهٔ ثبت‌شده` separately from `نسخهٔ جاری`;
  missing pricing wiring returns the Persian 404 page, while a missing current pointer
  renders `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`).
- **Form normalization and validation** (`src/app/server.ts`,
  `src/modules/manager-console/index.ts`): added `PRICE_AMOUNT_FIELDS`,
  `PRICE_FIELD_LABELS`, and `normalizeStarAmount`, requiring exactly one of each amount,
  fresh UUID `form_id`, and `csrf_token`; rejecting extras, empty values, whitespace,
  signs, grouping, fractions, exponents, and unsafe integers; and normalizing mixed Persian,
  Arabic-Indic, and ASCII digits (e.g. `۹0٠` → 900). Authorized errors render in Persian by
  field without publishing.
- **Pricing validation and limits** (`src/modules/ordering/index.ts`,
  `src/app/adapters/telegram.ts`, `src/app/adapters/postgres.ts`): `Pricing.priceErrors`
  and `validatePriceList` reject nonpositive or odd bases, negative or odd surcharge,
  nonpositive fee, and storage or addition overflow, accept zero surcharge and fee 125, and
  check inclusive local invoice limits on each Degree's standard half, each Rush half, and
  the entire Revision Fee rather than totals or surcharge. The Telegram Gateway adapter
  records ordinary XTR limits (1–10,000 Stars) and the `createInvoiceLink` source and
  passes them through PostgreSQL wiring into Pricing, with a matching Pricing default for
  no-options construction; validation makes no network calls.
- **Atomic publication and replay** (`src/modules/ordering/index.ts`,
  `src/app/adapters/postgres.ts`): extended `PricingRepository` with
  `lockCurrentForUpdate`, `findByFormId`, `listVersions`, `commitPublication`, and an
  optional `transaction` seam. `Pricing.publish` locks the fixed `price_current`
  pointer `FOR UPDATE` before checking replay, returns the original version for the same
  authenticated Manager chat ID and normalized values on a known `form_id` without moving
  the pointer, rejects conflicting values or actor, and otherwise appends the next version
  from the locked pointer with UTC instant, chat ID, and form UUID while advancing the
  pointer atomically. Publication never locks Orders or Revision Requests; the PostgreSQL
  adapter inserts and advances in one CTE transaction, and failed commits leave history and
  current prices unchanged. Identical values under a fresh UUID publish another version.
- **Pricing module wiring** (`src/app/adapters/postgres.ts`, `src/app/runtime.ts`,
  `src/app/server.ts`): added `createPricingModule` to the Postgres environment, passed
  the Pricing module into the server as an optional dependency for earlier harnesses, and
  connected `pricing.editor`/`pricing.publish` to the new dashboard routes.
- **Tests** (`tests/tdd/spec-08-ticket-02-harness.ts` and
  `spec-08-ticket-02-test-01..05.ts`): cover session/CSRF enforcement, navigation, editor
  rendering, malformed and extra fields, digit normalization, Persian field errors, Pricing
  rules and inclusive limits with a spy gateway, adapter limit/source recording, pointer
  locking order, replay/conflict handling, rollback, missing-pointer failure, and the full
  save A → stale B → replay A flow with B remaining current.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-02-test-*.ts` — 5 test files, 25 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Publication runs through a fake transactional repository with snapshot rollback in tests;
  live PostgreSQL locking/rollback and the manual release checks in spec-08 remain operator
  verification.
- Rationale for optional dashboard Pricing dependencies, gateway-recorded limits with a
  Pricing default, and the optional transaction seam is recorded in
  `dev/why/manager-dashboard.md`, `dev/why/ordering.md`, and `dev/why/index.md`.
- Commits: `8250c70` (red tests), `82c4118` (implementation), and `06ee929` (rationale).
