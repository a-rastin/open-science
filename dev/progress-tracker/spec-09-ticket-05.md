---
name: spec-09-ticket-05
---

# Spec - 09 - Ticket - 05

Save an enabled Degree and accept any Major. Status: complete; enabled Degree selection,
locking and pause guards, retired Major keyboards, free-text Major intake with independent
trimming and code-point limits, migration constraints, and escaped Order details are covered by
tests.

## Delivered

- **Enabled Degree selection** (`src/modules/ordering/index.ts`,
  `src/app/operations/index.ts`): `DEGREE_ORDER` and `DEGREE_LABELS` define the five spec-09
  Degrees in display order, and `Pricing.enabledDegrees` reads the shared-locked current price
  version, filters its enabled switches, returns the two legacy Degrees for unexpanded versions,
  and fails closed with `PRICING_UNAVAILABLE` when the pointer, version, or an enabled base is
  missing. `Orders.enabledDegrees` exposes that list, `askDegree` sends
  `مقطع تحصیلی خود را انتخاب کنید` with enabled labels only, and selecting a Degree persists
  its stored value.
- **Degree selection locks and pause handling** (`src/app/operations/index.ts`,
  `src/modules/ordering/index.ts`): `chooseDegree` locks the acting conversation and the owned
  Draft inside one transaction, checks step, Draft ownership, and Draft state, then saves the
  Degree and advances to `major`. `Orders.updateDraft` rechecks availability against
  `Pricing.enabledDegrees()` and throws `DEGREE_DISABLED`, so a click after a disabling pause or
  concurrent publication refreshes the keyboard with remaining enabled choices while keeping
  prior answers and the conversation at `degree`; when no choices remain it sends the pause
  explanation with no keyboard, and reopening resumes at Degree. Missing pricing fails closed
  without changing answers, stale callbacks change nothing, and another Customer cannot acquire
  a paused selection.
- **Free-text Major intake** (`src/app/operations/index.ts`,
  `src/modules/ordering/index.ts`): every Degree, including one paused after saving, is asked
  `نام رشته تحصیلی خود را وارد کنید` with no Major keyboard; obsolete `major:*` callbacks are
  ignored without advancing. Expanded intake accepts nonmedical Major text and continues to
  `عنوان پروپوزال خود را وارد کنید`, leaving name steps to spec-11, while legacy two-Degree
  prompts and catalogue keyboards remain for earlier harnesses.
- **Independent trimming and validation** (`src/modules/ordering/index.ts`): `Orders.updateDraft`
  trims University and Major independently before validation. Expanded validation requires a
  nonblank trimmed Major of 1–200 Unicode code points (`[...value].length`) and University at
  most 200 code points, accepting supplementary characters; blank and 201-code-point inputs
  repeat the same prompt without changing prior answers. `MAJOR_LABELS` stays as a legacy-code
  display lookup using own-key checks, and `Major` becomes a plain string.
- **Free-text Major migration** (`src/db/migrations/0004_five_degree_free_text_major.sql`):
  alters the existing `orders` table by dropping unnamed legacy Degree and Major constraints and
  adding named `orders_degree_five_degrees_check` (five stored Degree values) and
  `orders_major_free_text_check` (trimmed text of 1–200 characters), preserving legacy values
  until the ticket-08 cutover conversion.
- **Escaped Order details** (`src/app/operations/index.ts`, `src/app/server.ts`):
  `escapeText` escapes Title, University, and Major in Customer Order detail, and Manager Order
  detail maps legacy Major codes only by own keys and renders stored free text escaped; valid
  trimmed values survive restart.
- **Tests** (`tests/tdd/spec-09-ticket-05-harness.ts` and
  `tests/tdd/spec-09-ticket-05-test-01..07.ts`): cover all five enabled Degrees in display order
  and persisted stored values, `DEGREE_DISABLED` refresh and pause/resume behavior, another
  Customer isolation, conversation/Draft/pricing-pointer locking against concurrent pause,
  cancellation, and publication, retired Major keyboards and obsolete callbacks, Major intake
  after a paused Degree, University and Major trimming and 1/200/201-code-point and blank cases
  with supplementary characters, and restart survival plus HTML escaping in Customer and Manager
  Order details.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-05-test-*.ts` — 7 test files, 15 tests pass.
- `npx vitest run` — 921 tests pass across 216 files.
- `npx tsc --noEmit` — clean.
- No live PostgreSQL or deployment checks were performed.

## Notes

- Rationale for prompt-copy selection, conversation and Draft locking with disabled-keyboard
  refresh, in-place free-text Order constraint expansion, and expanded-shape Major validation is
  recorded in `dev/why/conversation.md`, `dev/why/ordering.md`, and
  `dev/why/operations.md`.
- The ticket file `dev/tickets/spec-09/ticket-05.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `609d208` (red tests), `c2a9906` (implementation), and `dd95999` (rationale).
