---
name: spec-05-ticket-04
---

# Spec - 05 - Ticket - 04

Revision Fee settlement, idempotent charge dedupe, and unattached anomaly recording. Status:
complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Idempotent Revision Fee observations** (`src/app/operations/index.ts`): a successful Telegram
  payment observation for a `revision_fee` invoice resolves the invoice Revision Request and
  records the Payment through `Payments.recordSuccessfulPayment`. Repeated observations with the
  same Telegram payment charge id return the existing Payment as a no-op with no duplicate Payment,
  applied marker, message reply, anomaly log, or lifecycle change.
- **Valid applied settlement**: for a Submitted Revision Request with `feeRequired: true`, an
  observed payment matching the stored invoice amount at 100 Stars in `XTR`, and no applied
  unrefunded `revision_fee` Payment for that `revisionRequestId`, one transaction records the
  Payment with purpose `revision_fee`, amount, request/Order reference, Telegram payment and
  provider identifiers, payer Telegram user id, and paid time, then marks it applied. After the
  transaction commits, the Customer receives the Persian confirmation that the Revision Fee is
  recorded and the request awaits Manager confirmation.
- **Unattached recording and anomalies**: new Revision Fee payments for requests that are no longer
  Submitted (Confirmed, Fulfilled, or Withdrawn), requests with `feeRequired: false`, mismatched
  observed amount or currency, or requests that already have an applied unrefunded Revision Fee
  Payment are still recorded unattached with the observed amount and no Revision Request, Order,
  Deliverable, scheduler, conversation, or message changes, and are logged as payment anomalies.
  A `revision_fee` invoice whose Revision Request is missing, null, or belongs to another Order,
  and a payload matching no invoice, are logged and ignored with no Payment created.
- **Withdrawal, refunds, and rollback**: withdrawing a paid request changes only its status and
  withdrawal time and leaves the applied Payment recorded and unrefunded with no refund call or
  duplicate on charge replay. Refunded Revision Fee Payments are excluded from applied unrefunded
  checks so a later successful payment can be recorded and applied. If marking the Payment applied
  fails, the transaction rolls back the Payment and applied marker, no reply is sent, and a
  redelivered charge settles successfully afterward.
- **Tests** (`tests/tdd/spec-05-ticket-04-harness.ts` and
  `tests/tdd/spec-05-ticket-04-test-01..06.ts`) cover applied settlement and Persian reply,
  charge-id dedupe, unattached status/amount/currency/already-applied cases, unknown invoice and
  request handling, withdrawal after payment, refunded fee replacement, and rollback recovery
  through the webhook/application operation seam.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-04-test-*.ts` — 6 test files, 15 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Request-resolved Revision Fee settlement and request-scoped eligibility, withdrawal keeping paid
  fees unrefunded, and post-commit settlement reply delivery are recorded in
  `dev/why/revisions.md`, indexed in `dev/why/index.md`.
- Commits: `a5549b9` (red tests), `6261930` (implementation), and `04a84a8` (rationale).
