---
name: spec-05-ticket-02
---

# Spec - 05 - Ticket - 02

Revision Fee invoice, payment message, and Customer pay action. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Revision Fee invoice** (`src/app/operations/index.ts`): a fee-required Submitted Revision
  Request ensures one `revision_fee` invoice in the submission transaction with 100 Stars,
  `XTR` currency, Order and Revision Request linkage, and a unique
  `os:invoice:<invoiceId>` payload; an existing invoice for that request is reused and
  `createInvoiceLink` is called only when the invoice is missing. If link creation fails the
  whole submission transaction rolls back, leaving no Submitted request, invoice, or scheduled
  job.
- **Payment message job**: submission schedules a `telegram.send_message` job with dedupe key
  `invoice:<invoiceId>:send` carrying the stored invoice link and Persian Revision Fee copy,
  attempts immediate delivery after commit, and leaves a failed immediate send as a durable
  retryable job. Repeated requests deduplicate on that key, while the Notifications module owns
  `REVISION_FEE_PAYMENT_LABEL` and `revisionFeePaymentMessage`.
- **Customer pay action** (`revision:pay:<requestId>`): fee-required Submitted requests show the
  fee-required state and a `پرداخت هزینه بازنگری` action in the bot reply and Order detail; the
  action reuses or ensures the invoice, schedules/resends the stored payment message through the
  deduped job, and creates no duplicate invoice. Free-eligible submissions get no invoice, pay
  action, or payment job.
- **Edit and stale handling**: editing a Submitted request keeps the same request, invoice,
  payload, link, and payment linkage without re-ensuring or resending. Stale pay actions on
  non-Submitted requests, requests that no longer require a fee, or requests with an applied
  unrefunded Revision Fee Payment reply with Persian explanations and change no state, invoice,
  or job.
- **Tests** (`tests/tdd/spec-05-ticket-02-harness.ts` and
  `tests/tdd/spec-05-ticket-02-test-01..05.ts`) cover invoice creation and reuse, 100-Star and
  `XTR` fields, payload uniqueness, transaction rollback on link failure, immediate delivery and
  durable retry, pay action resend and same-invoice reuse, no fee artifacts for free-eligible
  requests, edit linkage preservation, and stale pay actions.

## Verification

- `npx vitest run` — 81 test files, 481 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Per-request Revision Fee invoice keying and submission rollback on invoice link failure are
  recorded in `dev/why/revisions.md`, and the shared scheduled-then-immediate message pattern is
  updated in `dev/why/notifications.md`, indexed in `dev/why/index.md`.
- Commits: `64d4637` (red tests), `250b475` (implementation), and `5f50002` (rationale).
