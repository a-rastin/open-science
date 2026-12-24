---
name: spec-08-ticket-03
---

# Spec - 08 - Ticket - 03

Compare and republish earlier prices safely. Status: complete; every acceptance criterion in
the ticket is covered by the dashboard and Pricing tests.

## Delivered

- **Paged publication history** (`src/app/server.ts`): below the current price editor,
  `GET /manager/prices` now renders prior publications newest first with each version,
  all four amounts, the publisher as `شناسهٔ مدیر: <Persian digits>` or `راه‌اندازی اولیه`,
  and Jalali Tehran time in Persian digits. History is read through `pricing.editor().versions`
  in pages of 10, filtering to versions strictly below a valid positive-integer `before`
  query cursor. Each page keeps the form prefilled with `editor.current` and generates a
  fresh v4 `form_id`. A `نمایش نسخه‌های قدیمی‌تر` link appears only when older rows remain,
  pointing at `/manager/prices?before=<last displayed version>`.
- **Stable cursor under concurrent publication** (`src/app/server.ts`): using the last
  displayed version as an exclusive `before` cursor means a save appended between history
  pages adds a higher version without shifting older rows, so later pages neither repeat nor
  skip versions.
- **Safe restore and uncertain-save recovery** (existing dashboard and Pricing behavior,
  verified by tests): after an uncertain response, reloading current prices and history
  shows the committed version once and offers a fresh form UUID; the dashboard never
  automatically retries with a new UUID. Re-entering historical amounts on a fresh form
  appends a new publication through Pricing while every earlier version remains unchanged.
- **Tests** (`tests/tdd/spec-08-ticket-03-harness.ts` and
  `spec-08-ticket-03-test-01..04.ts`): cover newest-first history rendering with valid
  Jalali Tehran dates and Persian digits, current-price prefill and fresh form UUIDs across
  pages, exclusive `before` paging with a concurrent save between pages, absence of older
  rows at the oldest version, a lost post-commit response with no automatic retry, and
  restoring historical amounts as a new appended version with earlier rows preserved through
  Pricing.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-03-test-*.ts` — 4 test files, 6 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- The page size of 10 is a local presentation constant; the ticket sets no specific page
  size.
- Rationale for cursor paging, keeping the editor bound to current prices, and minting a
  fresh form UUID per request is recorded in `dev/why/manager-dashboard.md` and
  `dev/why/index.md`.
- Commits: `99be4e5` (red tests), `cabf87f` (implementation), and `90f2690` (rationale).
