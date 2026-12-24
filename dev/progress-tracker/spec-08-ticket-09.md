---
name: spec-08-ticket-09
---

# Spec - 08 - Ticket - 09

Rehearse concurrent publication and recovery before reopening writes. Status: complete; the
release runbook covers every acceptance criterion.

## Delivered

- **Pricing release checks in the operator runbook** (`README.md`): added prerequisites,
  the verified ordinary XTR invoice bounds of 1 to 10,000 Stars with the Telegram source
  `https://core.telegram.org/bots/api#createinvoicelink` beside the adapter, PostgreSQL backup
  and writer shutdown, one-off migration, failure stop conditions, compatible rollback, and the
  requirement to perform manual SQL checks on a disposable PostgreSQL copy rather than an
  automated SQL suite.
- **Legacy and concurrency rehearsal steps**: documented good and inconsistent Ticket 01 legacy
  cases with inconsistent data aborting the migration without changing obligations, fresh offers
  replacing legacy Rush buttons, competing sessions holding binding through a save while reversing
  the lock acquisition order to confirm a single committed version and no mixed amounts, and
  racing two saves with replay of the earlier form UUID showing last commit wins, replay
  identifying the original publication without moving the pointer, and existing quotes and fees
  remaining unchanged.
- **Restart and restore rehearsal**: documented restarting and restoring a backup containing
  Manager changes without reseeding, verifying the singleton pointer, complete history, frozen
  references, splits, fees, and pending invoice recovery before reopening writes, the expected
  results, and halting writes and restoring the backup if checks fail.
- **Tests** (`tests/tdd/spec-08-ticket-09-test-01.ts` through
  `tests/tdd/spec-08-ticket-09-test-04.ts`): runbook contract tests covering prerequisites and
  adapter bounds, backup/shutdown/migration/stop/rollback text, disposable-copy manual checks,
  legacy and competing-session rehearsals, racing saves with replay, and restart/restore
  expectations and failure handling.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-09-test-*.ts` — 4 test files, 8 tests pass.
- `npx vitest run tests/tdd/spec-07-ticket-08-test-*.ts` — 5 test files, 6 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- The adapter constants `TELEGRAM_XTR_INVOICE_LIMITS` and
  `TELEGRAM_XTR_INVOICE_LIMITS_SOURCE` already recorded the verified ordinary XTR bounds and
  Telegram source from ticket-02; no source changes were needed.
- Rationale for manual disposable-copy checks and offline fail-closed migration/restore is
  recorded in `dev/why/operations.md`.
- The ticket file `dev/tickets/spec-08/ticket-09.md` is left unchanged, matching earlier
  ticket convention.
- Commits: `6505a8b` (red tests), `deb3494` (implementation), and `cb7f7f0` (rationale).
