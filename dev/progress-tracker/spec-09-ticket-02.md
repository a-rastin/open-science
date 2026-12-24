---
name: spec-09-ticket-02
---

# Spec - 09 - Ticket - 02

Publish independent rates and availability together. Status: complete; authenticated expanded
price publication, invoice-bound validation, independent Degree updates, and all-paused intake
are covered by tests.

## Delivered

- **Expanded price publication** (`src/app/server.ts`, `src/modules/ordering/index.ts`):
  `POST /manager/prices` requires an authenticated Manager session, the session CSRF token once,
  one `form_id` UUID, each spec-09 prefix's `_base` and `_enabled` field, `rush_surcharge`, and
  `revision_fee`, with explicit `0`/`1` radios and numeric-keyboard text amounts. It rejects
  missing, duplicate, or unexpected fields and derives the publisher from the session identity.
  Expanded current price lists require expanded submissions; the four-field legacy form remains
  accepted only while the current pointer holds no expanded fields. Invalid pricing, CSRF,
  authentication, or transaction failures show Persian field errors and leave history and pointer
  unchanged.
- **Amount parsing and invoice-limit validation** (`src/app/server.ts`,
  `src/modules/ordering/index.ts`): normalizes ungrouped mixed ASCII, Persian, and Arabic-Indic
  digits and rejects empty amounts, signs, separators, fractions, exponents, unsafe integers, and
  storage or addition overflow. Requires positive even bases, nonnegative even surcharge, and a
  positive integer fee, accepting zero surcharge and odd fees. Validates `base / 2`,
  `(base + surcharge) / 2`, and the entire Revision Fee against inclusive ordinary XTR invoice
  limits for every Degree including paused ones, without treating the Order total as one invoice.
- **Atomic publication and pause visibility** (`src/app/server.ts`,
  `src/modules/ordering/index.ts`): a valid fresh save appends all twelve values with the session
  Manager, time, and form UUID and advances the pointer atomically. Saving only a changed PhD rate
  preserves professional study's 800-Star base; saving all Degrees disabled renders the prominent
  `ثبت سفارش جدید موقتاً متوقف است.` alert (`role="alert"`, `data-paused-intake`) in the editor
  and `غیرفعال` states for all five Degrees in history.
- **Tests** (`tests/tdd/spec-09-ticket-02-harness.ts` and
  `tests/tdd/spec-09-ticket-02-test-01..03.ts`): cover authentication and CSRF refusal, exact field
  contract and legacy submission rejection, explicit radio values, digit normalization, Persian
  calculation errors with unchanged history/pointer, transaction rollback, inclusive invoice
  boundaries at and just outside limits for every Degree including paused ones, overflow rejection,
  session-derived publisher, independent PhD changes, and all-paused editor and history display.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-02-test-*.ts` — 3 test files, 16 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Rationale for the expanded availability publication and pause behavior is recorded in
  `dev/why/manager-dashboard.md` and `dev/why/ordering.md`.
- The ticket file `dev/tickets/spec-09/ticket-02.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `b2e6383` (red tests), `40bf688` (implementation), and `8e64190` (rationale).
