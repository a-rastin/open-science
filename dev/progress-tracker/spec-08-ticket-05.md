---
name: spec-08-ticket-05
---

# Spec - 08 - Ticket - 05

Refresh changed offers or freeze the Customer's explicit choice. Status: complete; every
acceptance criterion in the ticket is covered by the ordering, operations, and webhook tests.

## Delivered

- **Versioned Rush offer prompt** (`src/modules/ordering/index.ts`,
  `src/app/operations/index.ts`): `Orders.offerOptions` validates a complete, unquoted Draft
  and reads `Pricing.options(degree)` for the current `version`, Standard total, and Rush total
  in one read. `askRushOffer` commits the fresh offer UUID and that version with the `rush`
  step for the chat and Draft, then sends the Persian prompt `عادی` / `عجله دارم` with both
  Persian-digit totals and buttons carrying `rush:<offerId>:no` / `rush:<offerId>:yes`.
- **Verified, guarded choice callback** (`src/app/operations/index.ts`): `chooseRush` parses
  the offer id and option, locks the conversation for the phone-identified Customer, and
  requires `step = rush`, the matching `offerId`, a stored `offerVersion`, the conversation's
  Draft owned by that Customer with all four intake fields and no Rush flag, quote version, or
  frozen amounts. Legacy `rush:no` / `rush:yes` callbacks, foreign chats, incomplete Drafts,
  superseded offers, and stale presses reply with the Persian stale-action message and mutate
  nothing. Resuming an unquoted Draft at the missing Rush step replaces a legacy prompt with a
  fresh offer.
- **Pair comparison against the latest price version** (`src/modules/ordering/index.ts`):
  `Pricing.bind(degree, shownVersion, rush)` locks the `price_current` pointer `FOR SHARE`,
  reloads the immutable shown-version row in a following statement, reconstructs its Standard and
  Rush totals from that row and the Order's Degree, and compares only those two totals with the
  current pair. A difference returns `{ kind: "changed", options }`; a match binds the
  **current** version's totals into the equal positive halves even when an unrelated publication
  (Revision Fee or the other Degree's base) advanced the version. A missing pointer throws
  `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`) without falling back to initial rates; a
  missing shown-version row is treated as changed.
- **Changed-offer replacement and explicit freeze** (`src/app/operations/index.ts`): on
  `changed`, one transaction commits a replacement offer UUID and version with both current
  totals and leaves Rush, quote, and invoice work unset, then sends
  `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` with the fresh prompt. On `bound`,
  `Orders.choose` writes the explicit Rush choice, current `quoteVersion`, total, and equal
  positive halves through the guarded `updateIfState`, clears the offer, advances the
  conversation to the quote step, shows the split, and schedules one durable Deposit
  `invoice.ensure` obligation. A zero surcharge still requires a choice, and acceptance keeps
  the stored three- or seven-day Deadline rule.
- **Quoted Draft resume and Title edits without live Pricing** (`src/app/operations/index.ts`,
  existing behavior verified): a quoted Draft resumes from stored fields and only the Title
  stays editable until acceptance; a professional Rush quote keeps `475 + 475` after a base
  raise from 800 to 900 with a 150 surcharge, while a pending offer refreshes to 900 and 1,050
  and fresh Standard and Rush choices freeze `450 + 450` and `525 + 525`.
- **Locking and adapter seams** (`src/modules/ordering/index.ts`,
  `src/app/operations/index.ts`, `src/app/adapters/postgres.ts`): binding locks the
  conversation row, then the Draft, then takes `FOR SHARE` on the fixed pointer at READ
  COMMITTED and reads its immutable version before commit. The PostgreSQL adapter adds
  `createConversationStore.lock`, `createOrdersRepository.lockById`, and
  `createPricingRepository.lockCurrentForShare`; these seams are optional so earlier ticket
  fakes stay compatible, and an in-process per-Order promise chain plus `updateIfState` backs
  the guard when locks are absent.
- **Tests** (`tests/tdd/spec-08-ticket-05-harness.ts` and
  `spec-08-ticket-05-test-01..04.ts`): cover both choices, prompt/totals emission, offer
  commit and clearing, surcharge-only change while choosing Standard, fee-only and other-Degree
  publications binding the latest version, restart, quoted Draft Title edit without Pricing,
  stale and foreign/superseded buttons, legacy callbacks, missing pointer on preview and binding,
  and two verified chats racing one Draft with one binding and one Deposit obligation.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-05-test-*.ts` — 4 test files, 17 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Live PostgreSQL locking and the manual release checks in spec-08 remain operator checks;
  concurrency is exercised through the transactional fake repository and locking fakes.
- Rationale for offer-UUID buttons, pair-based binding against the latest version, the
  conversation→Order→`FOR SHARE` pointer lock order, and the optional lock seams with a
  process-local mutex is recorded in `dev/why/conversation.md`, `dev/why/ordering.md`, and
  `dev/why/index.md`.
- Commits: `e988782` (red tests), `400ae7f` (implementation), and `8fe79c7` (rationale).
