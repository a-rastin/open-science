---
name: spec-04-ticket-06
---

# Spec - 04 - Ticket - 06

Replacement upload while Awaiting Final Payment and version history. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Operations** (`src/app/operations/index.ts`): `uploadDeliverable` reads the Order inside the
  transaction, rejects a missing Order with `ORDER_NOT_FOUND`, and rejects every state except In
  Progress and Awaiting Final Payment with `INVALID_STATE_TRANSITION` and Persian copy before
  calling `deliverables.registerVersion`. For an Awaiting Final Payment Order it registers only
  the next append-only Deliverable version (maximum existing version + 1, `deliveredAt: null`) and
  returns the unchanged Order with no ready-message work, so Order state, Deadline, Final Payment
  invoice, and ready notice stay untouched while older versions are preserved. An In Progress
  upload still runs the first-readiness flow.
- **Manager Console** (`src/app/server.ts`): the Order detail page renders the multipart
  `package` upload form for both In Progress and Awaiting Final Payment Orders, with the
  wrong-state Persian copy expanded to cover both states. The upload route rejects other states
  with `INVALID_STATE_TRANSITION` before writing temporary bytes and again inside the upload lock
  before relaying to Telegram, so stale HTTP uploads leave no version, state change, or temporary
  file.
- **Deliverable version invariants**: replacement uploads were verified against the existing
  Deliverables and settlement behavior: versions are append-only under unique Order/version and
  Revision Request constraints, invalid, oversized, and Telegram-failed replacements insert no
  version and clean temporary bytes, concurrent replacements receive unique sequential numbers and
  roll back on a constraint violation, Final Payment releases the latest unreleased replacement
  version while older versions remain preserved, delivery sends that version's stored Telegram
  reference, `currentVersion` is the maximum version, and `firstDeliveredAt` stays at the minimum
  delivered timestamp across versions.
- **Tests** (`tests/tdd/spec-04-ticket-06-harness.ts` and
  `tests/tdd/spec-04-ticket-06-test-01..03.ts`) cover the replacement upload form, max + 1
  numbering with preserved history and unchanged state, Deadline, and ready notices, invalid,
  oversize, and Telegram-failure cleanup, stale upload rejection with no side effects, concurrent
  numbering and unique-constraint rollback, latest replacement release and delivery by stored
  reference, current-version selection, and first-delivered-time minimum.

## Verification

- `npx vitest run` — 419 tests pass across 69 test files; the 20 tests in
  `tests/tdd/spec-04-ticket-06-test-01..03.ts` cover replacement upload and version history with
  fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Replacement-upload branching before first readiness and stale-state rejection are recorded in
  `dev/why/deliverables.md`, indexed in `dev/why/index.md`.
- Commits: `271d9e0` (red tests), `4205714` (implementation), and `3c5c9bf` (rationale).
