---
name: spec-09-ticket-04
---

# Spec - 09 - Ticket - 04

Respect paused intake at declaration and resumption. Status: complete; paused-shop notice,
Draft-first resumption, post-pause declaration guards, serialized duplicate acceptance, pricing
fail-closed behavior, and Draft survival through pauses are covered by tests.

## Delivered

- **Pause derived from published pricing** (`src/modules/ordering/index.ts`, `Pricing.getIntakeStatus`
  and `Orders.createDraft/isIntakePaused/usesExpandedPricing`): reads the current pointer through
  `lockCurrentForShare` when available and then loads that version row, reporting
  `{ paused, expanded }` where a full pause means an expanded five-Degree version whose five
  Degree switches are all `false`. A missing pointer or version throws `PRICING_UNAVAILABLE`
  rather than pausing or defaulting, legacy unexpanded rows are never paused, and
  `createDraft` rejects a paused shop with `SHOP_PAUSED`.
- **Shop Draft-first resumption and pause notice** (`src/app/operations/index.ts`, `sendShop`):
  verifies the chat's Customer and checks the active Order before the pause status. An existing
  Draft is offered with its Order detail and action keyboard instead of the declaration, across
  restarts, pauses, and frozen quotes; otherwise all five Degrees paused sends
  `ثبت سفارش جدید موقتاً متوقف است.` with no declaration or acceptance button and no Order or
  conversation changes. Missing pricing shows the unavailable message.
- **Declaration acceptance guards** (`src/app/operations/index.ts`, `acceptDeclaration`): rechecks
  the verified phone, active Order slot, and pause/availability under the acting conversation lock
  (optional `conversations.lock` seam with `get` fallback). A duplicate `تایید` reuses only the
  Draft referenced by the conversation's stored `draftOrderId` and re-prompts University without
  creating another Order or changing acceptance; a missing pricing pointer maps to
  `PRICING_UNAVAILABLE`; paused intake sends the pause notice and records no acceptance, Draft, or
  reservation.
- **Five-Degree prompt copy** (`src/app/operations/index.ts`, `universityPromptText` and
  `degreePromptText`): selects `نام دانشگاه محل تحصیل خود را وارد کنید` and
  `مقطع تحصیلی خود را انتخاب کنید` only when the current price version has the expanded shape,
  keeping legacy two-Degree wording for earlier harnesses and the static version-1 fallback, and
  re-reads the price shape on re-prompts.
- **Tests** (`tests/tdd/spec-09-ticket-04-harness.ts` and
  `tests/tdd/spec-09-ticket-04-test-01..04.ts`): cover Draft-first `فروشگاه` after restart,
  full-pause notice without intake or persistence, post-pause and missing-pricing acceptance
  guards, phone-ownership and active-slot rechecks, conversation-lock serialization against a
  concurrent pause, duplicate `تایید` reusing one Draft, and unfinished and quoted Draft survival
  and resumption through pauses.

## Verification

- `npx vitest run tests/tdd/spec-09-ticket-04-test-*.ts` — 4 test files, 10 tests pass.
- `npx vitest run` — 906 tests pass across 209 files.
- `npx tsc --noEmit` — clean.
- No live PostgreSQL or deployment checks were performed.

## Notes

- Rationale for Draft-first shop resumption, conversation-locked duplicate acceptance, prompt-copy
  selection, and pause derivation from the shared price version is recorded in
  `dev/why/conversation.md` and `dev/why/ordering.md`.
- The ticket file `dev/tickets/spec-09/ticket-04.md` is left unchanged, matching earlier ticket
  convention.
- Commits: `22a7e00` (red tests), `e5f0fc4` (implementation), and `9b41605` (rationale).
