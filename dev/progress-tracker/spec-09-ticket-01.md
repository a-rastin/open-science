---
name: spec-09-ticket-01
---

# Spec - 09 - Ticket - 01

Inspect five Base Prices without rewriting history. Status: complete; the fresh-install editor,
legacy history, runtime fail-closed behavior, and forward migration are covered by tests.

## Delivered

- **Five-Degree price editor** (`src/modules/manager-console/index.ts`, `src/app/server.ts`):
  `PRICE_DEGREES`, `PRICE_EDITOR_AMOUNT_FIELDS`, and `PRICE_EDITOR_FIELD_LABELS` define the
  spec-09 order, Persian labels, named prefixes, and stored values. The authenticated,
  CSRF-protected editor requires each prefix's `_base` text input plus explicit `_enabled`
  `0`/`1` radios, `rush_surcharge`, and `revision_fee` once, rejecting missing, duplicate, or
  unexpected fields. Fresh-install version 1 uses 1,000 / 900 / 800 / 800 / 700 Stars with all
  five Degrees enabled, Rush surcharge 150, and Revision Fee 100. Expanded validation requires
  positive even bases and nonnegative even surcharge, checks `base / 2`,
  `(base + surcharge) / 2`, and the entire fee against inclusive invoice limits for every
  Degree even when paused, and publishes all twelve values atomically into the immutable current
  price list.
- **Paged history without changing defaults** (`src/app/server.ts`): history renders all five
  bases and switches per row, newest first with the existing exclusive version cursor. Expanded
  rows show Persian-digit amounts and `فعال`/`غیرفعال`; legacy two-Degree rows show missing
  bases and switches as `در دسترس نیست`, never zero or disabled. The editor prefill and fresh
  form UUID always come from the current expanded prices even when `?before=` pages older
  history.
- **Expanded pricing shape** (`src/modules/ordering/index.ts`,
  `src/app/adapters/postgres.ts`): `PriceVersion` and `PriceList` add optional
  `subspecialtyBase`, `phdBase`, `mastersBase`, and five `*Enabled` fields while preserving
  the two-Degree fields. `validatePriceList` routes expanded shapes to
  `validateExpandedPriceList` and rejects partial shapes; `Pricing.publish` compares the
  expanded values in form-ID replay and rejects conflicting reuse, while the PostgreSQL adapter
  maps nullable named columns to optional fields.
- **Forward-only migration** (`src/db/migrations/0003_five_degree_pricing.sql`): adds nullable
  named `subspecialty_base`, `phd_base`, `masters_base`, and five `*_enabled` columns without
  dropping or updating legacy columns or rows. It aborts on unlinked Quotes or assessed fees,
  adds `price_versions_expanded_shape_check` requiring all eight added fields absent or all
  present with valid bases, locks `price_current` `FOR UPDATE`, returns when the current pointer
  is already expanded, and otherwise appends one expanded publication with the preserved
  two-Degree bases, surcharge, and fee plus 1,000 / 800 / 700 for subspecialty / PhD / masters,
  all five enabled, null Manager and form UUID, and advances the pointer. A `BEFORE INSERT`
  trigger rejects future rows missing expanded fields. Pricing never seeds version 1 at runtime
  and fails closed with `PRICING_UNAVAILABLE` when the pointer is absent.
- **Tests** (`tests/tdd/spec-09-ticket-01-harness.ts` and
  `tests/tdd/spec-09-ticket-01-test-01..04.ts`): cover authenticated editor access, fresh
  version-1 labels/order/prefixes/rates/radios, legacy and paused history distinction with
  paging and unchanged current editor defaults, migration-row preservation of two-Degree bases
  with the three added bases and all enabled, runtime non-seeding with a missing pointer, the
  migration contract (named columns, preserved legacy checks, pointer lock, shape check, null
  Manager/form UUID, trigger rules), and idempotent one-time migration application.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-01-test-*.ts` — 4 test files, 7 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Manual upgrade verification on a disposable PostgreSQL copy remains an operator check; the
  tests exercise the migration contract, migration idempotency, dashboard editor/history, and
  repository-backed pricing shapes.
- Rationale for unavailable legacy fields versus paused Degrees, the optional expanded price
  shape, and the pointer-locked one-time expansion migration is recorded in
  `dev/why/manager-dashboard.md`, `dev/why/ordering.md`, and `dev/why/operations.md`.
- The ticket file `dev/tickets/spec-09/ticket-01.md` is left unchanged, matching earlier
  ticket convention.
- Commits: `689f334` (red tests), `a7ed4fb` (implementation), and `a29103a` (rationale).
