---
name: spec-08-ticket-01
---

# Spec - 08 - Ticket - 01

Preserve existing quotes and Revision Fees on upgrade. Status: complete; every acceptance
criterion in the ticket is covered by tests and the forward-only migration.

## Delivered

- **Pricing version readback** (`src/modules/ordering/index.ts`,
  `src/app/adapters/postgres.ts`): added `PriceVersion`, `PricingRepository`, and
  `VersionedQuote`; repository-backed `createPricing` reads the current pointer and version
  rows asynchronously, returns `null` when the pointer is missing, and raises
  `PRICING_UNAVAILABLE` instead of substituting version 1. With no options, `createPricing`
  keeps the synchronous in-memory version-1 path for earlier harnesses. Production wiring
  injects the database-backed Pricing into Ordering, Revisions, and Operations scopes.
- **Forward-only migration** (`src/db/migrations/0002_price_versions.sql`): one transaction
  creates append-only `price_versions` and the singleton `price_current` pointer, seeds
  version 1 with 800, 1000, 150, and 100 Stars and UTC `published_at`
  `2026-01-15 10:00:00+00` with no Manager chat ID or form ID, and blocks updates/deletes on
  `price_versions` and insert/delete on `price_current`. Runtime may only advance the pointer.
- **Legacy validation and backfill**: before linking, the migration aborts entirely on
  incomplete quote sets, quotes not matching Degree, Rush, and version-1 rates, non-positive
  or unequal halves, or Deposit/Final Payment/Revision Fee invoices that do not match their
  obligations. Consistent Orders get `quote_version = 1`; `fee_required` Revision Requests get
  `fee_stars = 100` and `fee_version = 1`; unquoted Drafts and unassessed requests stay
  null.
- **Quote and fee invariants**: replaced the legacy unnamed Order constraints with named
  `orders_quote_fields_check`, `orders_quote_amounts_check`, and
  `orders_complete_after_draft_check` requiring Rush, quote version, total, and equal positive
  halves all present or all absent, with only Draft and Cancelled allowed to lack a complete
  quote. Added `bot_conversations_offer_fields_check` requiring offer UUID and version to be
  paired and bound to a Draft, and `revision_requests_fee_check` plus
  `revision_fee_immutable_trigger` requiring a positive fee and version exactly when required
  and freezing them once assessed.
- **Ordering and Revisions writes**: `Orders` persists `quoteVersion` and freezes it together
  with the quote when intake completes; `Revisions` freezes `feeStars` and `feeVersion` on
  `submit` and `markFeeRequired` from current Pricing and preserves an existing assessment
  through `confirmFee` and later retries.
- **Conversation offer fields**: `Conversation` and the conversation store carry optional
  `offerId` and `offerVersion`; the PostgreSQL adapter rejects half-paired offers and offers
  without a Draft with Persian `INVALID_INPUT` messages while legacy rows stay readable and
  resumable with both fields absent.
- **Tests** (`tests/tdd/spec-08-ticket-01-harness.ts` and
  `spec-08-ticket-01-test-01..04.ts`): cover version-1/current-pointer readback, missing-pointer
  `null` and `PRICING_UNAVAILABLE`, Draft/legacy quote readback, immutable quote and fee
  freezing, partial-quartet rejection, legacy and newly assessed Revision Requests, and paired
  pending-offer persistence/clearing through the conversation seam.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-01-test-*.ts` — 4 test files, 16 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Per the ticket, no automated SQL suite was added. Manual rehearsal of a clean install,
  consistent upgrade, and rollback on a bad split or invoice on disposable PostgreSQL remains an
  operator/release check; migration 0002 is exercised through its schema/seed contract and
  in-memory readback tests here.
- Rationale for the migration constraint replacement, unconfigured Pricing compatibility path,
  optional conversation offer fields, and incomplete fee-assessment fallback is recorded in
  `dev/why/operations.md`, `dev/why/ordering.md`, `dev/why/conversation.md`, and
  `dev/why/revisions.md` and indexed in `dev/why/index.md`.
- Commits: `50f0a05` (red tests), `72ac743` (implementation), and `db1ea48` (rationale).
