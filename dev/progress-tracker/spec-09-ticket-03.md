---
name: spec-09-ticket-03
---

# Spec - 09 - Ticket - 03

Retry a save without undoing a later pause. Status: complete; idempotent replay of an older
publication, normalized conflict rejection, serialized concurrent publications, fresh-UUID whole
list saves, saved-versus-current feedback, and uncertain-response recovery are covered by tests.

## Delivered

- **Serialized price publication** (`src/modules/ordering/index.ts`, `createPricing.publish`):
  each publication awaits a module-local `publicationTail` promise chain and releases its slot in
  `finally` around the repository transaction or direct run. Concurrent identical submissions run
  one after the other so the first appends the version and the second returns that same saved
  version with `303 saved=<version>`; concurrent fresh-UUID saves both append complete lists
  without losing a version. Repository pointer locking remains in place for cross-process
  safety, and a failed save releases the queue slot so later attempts are not blocked.
- **Replay after a later pause** (`src/modules/ordering/index.ts`, `src/app/server.ts`):
  publishing A and then pausing all five Degrees as B, replaying A with the same Manager and form
  UUID in equivalent mixed ASCII/Persian/Arabic-Indic digit scripts returns A's original version
  `saved=2` without appending a version or moving the pointer from B's version 3. Following the
  redirect shows `نسخهٔ ثبت‌شده: ۲` beside `نسخهٔ جاری: ۳`, the all-paused alert, B's current editor
  values, and history rows `[3, 2, 1]` preserving A's and B's published values and switches.
- **Normalized conflict checks** (`src/modules/ordering/index.ts`): form-ID replay compares the
  publisher and every normalized amount and switch. Reusing the same UUID with a changed flag
  alone, one changed amount, or another Manager fails with `409` and Persian copy, leaving
  history and pointer unchanged.
- **Fresh UUID and uncertain responses** (`src/modules/ordering/index.ts`, `src/app/server.ts`):
  each fresh UUID publishes the whole list even when unchanged or submitted from an older tab,
  after a 303 redirect saved and current versions remain distinct when another publication
  intervenes, and after an uncertain response the Manager can reload current values and paged
  history before saving again without silent resubmission under a fresh UUID. Replaying the same
  committed form is idempotent while saving with the newly loaded form UUID appends a new version.
- **Tests** (`tests/tdd/spec-09-ticket-03-harness.ts` and
  `tests/tdd/spec-09-ticket-03-test-01..04.ts`): cover replay after pause across digit scripts,
  normalized amount and switch conflicts plus another-Manager UUID reuse, concurrent identical and
  fresh-UUID publications, unchanged and older-tab whole-list saves, saved/current separation
  across intervening publications, and uncertain-response reload, paging, idempotent replay, and
  deliberate new-form save.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-03-test-*.ts` — 4 test files, 7 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Rationale for the in-process publication promise chain and database pointer locking is recorded
  in `dev/why/ordering.md`.
- The ticket file `dev/tickets/spec-09/ticket-03.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `d91eac1` (red tests), `9a5883f` (implementation), and `eff7807` (rationale).
