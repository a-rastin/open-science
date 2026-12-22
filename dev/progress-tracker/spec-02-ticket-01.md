---
name: spec-02-ticket-01
---

# Spec - 02 - Ticket - 01

Shop entry, declaration acceptance, Draft intake, and the Pricing quote. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Pricing** (`src/modules/ordering/index.ts`) owns the version 1 quote constants and formula: base
  800 Stars for `professional_doctorate`, 1000 Stars for `clinical_specialty_doctorate`, a 150 Star
  Rush surcharge, and Deposit and Final Payment each exactly half the total. Reachable totals are
  only 800, 950, 1000, and 1150, so both halves stay whole Stars. Callers never re-derive prices.
- **Orders** (`src/modules/ordering/index.ts`) creates a Draft with the fixed service
  `proposal_writing`, the declaration acceptance time, and nullable Draft detail and quote fields;
  `updateDraft` validates University (non-empty, at most 200 characters), Title (non-empty, at most
  500 characters), and Major-for-Degree, stores the catalogue codes, and freezes the quote through
  Pricing only once Degree, Major, Title, and Rush are all present. Detail updates outside Draft are
  rejected with `INVALID_STATE_TRANSITION`.
- **Active Order slot** is enforced by the Orders repository adapter: a partial unique constraint
  rejects a second Draft while an Order in Draft, Awaiting Acceptance, In Progress, or Awaiting Final
  Payment exists, surfacing `ORDER_ACTIVE_EXISTS`; Delivered, In Revision, and Cancelled free the
  slot. The fake repository emulates the constraint and transaction rollback.
- **Bot conversation** (`src/app/operations/index.ts`) renders `فروشگاه` with `نگارش پروپوزال` and
  the declaration button `متن را خوانده و مفاد آن را می‌پذیرم` (`decl:accept`) and creates no Draft
  before acceptance. It asks the exact University, Degree, Major, Title, and Rush prompts, builds
  Degree-dependent Major keyboards, rejects a stale or crafted Major outside the chosen Degree, and
  stores only the step and draft reference in conversation state, so partial answers on the Draft
  survive a restart and resume at the first missing field.
- **Display** renders total, Deposit, and Final Payment in Persian digits; `ORDER_ACTIVE_EXISTS`,
  `CUSTOMER_UNVERIFIED`, and `INVALID_INPUT` map to Persian copy with no side effects.

## Verification

- `npx vitest run` — 22 tests pass across `tests/tdd/spec-02-ticket-01-test-01..03.ts`, covering
  Pricing, guarded Orders operations, and the full shop-to-quote walkthrough with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Quote freezing, the even-total constraint, and the npm/pnpm toolchain choice are recorded in
  `dev/why/ordering.md` and `dev/why/toolchain.md`.
- Invoices, pre-checkout, and Deposit settlement are out of this ticket and belong to the later
  spec-02 tickets.
