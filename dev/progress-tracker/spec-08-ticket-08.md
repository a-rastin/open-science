---
name: spec-08-ticket-08
---

# Spec - 08 - Ticket - 08

Check every Payment against its frozen obligation. Status: complete; every acceptance
criterion in the ticket is covered by the webhook and Manager detail tests.

## Delivered

- **Frozen-obligation checks at pre-checkout and settlement** (`src/app/operations/index.ts`):
  pre-checkout resolves the known invoice, verifies the querying Telegram user and chat both
  belong to the invoice Order's Customer, checks the purpose and target against Order and
  Revision Request lifecycle, rejects an applied unrefunded Payment, requires `XTR`, and
  requires the observed amount, stored invoice amount, and frozen Order half (`depositStars`
  or `finalPaymentStars`) or Revision Request fee (`feeStars`) to agree. Invalid
  pre-checkout answers `ok: false` with Persian copy and mutates nothing. Obligations are
  read through Orders and Revisions; no Pricing pointer is consulted.
- **Settlement recheck and unattached anomaly recording** (`src/app/operations/index.ts`):
  successful payments recheck currency, observed/invoiced/frozen amounts, Customer ownership of
  both user and chat, the Revision Request belonging to the invoice Order, Order/Revision
  lifecycle, and the absence of an applied unrefunded Payment even after approval. A known
  invoice's new mismatched, extra, foreign, late, withdrawn, cancelled, or cross-order charge is
  recorded once by Telegram payment charge id, left unapplied, logged as an anomaly, and shown on
  Manager Order detail with `نیازمند بررسی`. Unknown payloads are logged and ignored without
  creating a Payment.
- **Existing settlement effects preserved** (`src/app/operations/index.ts`): valid Deposit,
  Final Payment, and Revision Fee settlements retain their existing effects exactly once,
  including same-row refund markers, lifecycle separation, and repayment gates: replaying a
  charge is a no-op, an extra approved charge stays unattached, refunding the first payment keeps
  the Order state and frees the applied slot so a replacement payment can settle, and Final
  Payment still releases only the latest Deliverable with one document send.
- **Tests** (`tests/tdd/spec-08-ticket-08-test-01.ts`): 31 tests covering all three
  purposes with mismatched observed amount, invoice amount, frozen amount, and currency; payer,
  chat-only, and user-only ownership changes after approval; cancellation and withdrawal before
  late charges; two approved charges with refund and replacement repayment; unknown payloads; and
  a Revision Fee invoice targeting another Order's Revision Request, asserting Gateway answers,
  durable Payment state, and absence of unintended Order, Revision Request, release, or document
  send transitions.

## Verification

- `npx vitest run tests/tdd/spec-08-ticket-08-test-01.ts` — 1 test file, 31 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Rationale for frozen-obligation checks, Customer ownership verification, settlement recheck
  after approval, and unattached anomaly recording is recorded in `dev/why/payments.md`,
  `dev/why/revisions.md`, and `dev/why/index.md`.
- The ticket file `dev/tickets/spec-08/ticket-08.md` is left unchanged, matching
  ticket-04 through ticket-07 convention.
- Commits: `6e49973` (red tests), `edec3d5` (implementation), and `8668e84`
  (rationale).
