---
name: spec-09-ticket-06
---

# Spec - 09 - Ticket - 06

Keep the last enabled rates until a Degree switch. Status: complete; saved disabled Degree
pricing from immutable history, fail-closed missing history, unquoted Draft Degree switching with
answer preservation and stale-click rejection, and current-price Revision Fee assessment with
frozen obligations are covered by tests.

## Delivered

- **Saved disabled Degree pricing** (`src/modules/ordering/index.ts`,
  `degreeEnabledInVersion`, `resolveDegreeOptions`): `Pricing.options` and `Pricing.bind` take
  the shared-locked current pointer and resolve an enabled Degree from that pointer row, while a
  saved Degree disabled in the pointer resolves both base and surcharge from the latest historical
  version at or below the pointer where that Degree was enabled. Unexpanded legacy versions count
  only the two legacy Degrees as enabled. The bound Quote records the resolved source version,
  re-enabling a Degree returns to current rates, and a missing pointer, missing enabled history,
  or invalid base fails closed with `PRICING_UNAVAILABLE` and no fabricated offer or obligation.
- **Current-price Revision Fee** (`src/modules/ordering/index.ts`,
  `Pricing.assessRevisionFee`): new Revision Fee assessments keep reading only the current pointer
  row, so a new fee uses current pricing even during a full pause, while frozen Revision Fee and
  Quote Deposit obligations remain payable and confirmable without current pricing.
- **Unquoted Draft Degree switch** (`src/app/operations/index.ts`,
  `isUnquotedDraft`, `orderActionsKeyboard`, `startDegreeSwitch`, `chooseDegree`): Order detail
  offers `order:switch:<id>` only for a Draft with a saved Degree and no quote fields, and the
  callback rechecks ownership and the unquoted guard before reusing Degree selection. Switching
  under Ticket 05's enabled-Degree and locking guards retires the previous Price Offer even at
  equal totals, preserves University, Major, Title, and name answers or skips, resumes at the
  first gap or issues a fresh Rush offer, and rejects stale switch, Degree, and Rush clicks so a
  forfeited selection cannot be restored. Refused switches keep the saved Degree and answers, and
  quoted Drafts are never switchable.
- **Tests** (`tests/tdd/spec-09-ticket-06-harness.ts` and
  `tests/tdd/spec-09-ticket-06-test-01..04.ts`): cover PhD 800/950 when the disabled publication
  stores 900/1,100, latest-enabled history selection before pause, re-enable returning to current
  rates, `PRICING_UNAVAILABLE` with missing pointer or history, unquoted switching with equal-total
  offer retirement, answer and skip preservation, first-gap resumption, stale-click rejection,
  refused switch and pricing-unavailable preservation, quoted-Draft refusal, current-price
  Revision Fee during a full pause, and frozen fee and Deposit obligations without current
  pricing.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-06-test-*.ts` — 4 test files, 13 tests pass.
- `npx vitest run` — 934 tests pass across 220 files.
- `npx tsc --noEmit` — clean.
- No live PostgreSQL or deployment checks were performed.

## Notes

- Rationale for historical pricing resolution, unquoted Degree switching, and keeping Revision Fee
  assessment on the current pointer is recorded in `dev/why/conversation.md` and
  `dev/why/ordering.md`.
- The ticket file `dev/tickets/spec-09/ticket-06.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `04fa7a1` (red tests), `af29d0f` (implementation), and `072d500` (rationale).
