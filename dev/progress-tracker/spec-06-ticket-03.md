---
name: spec-06-ticket-03
---

# Spec - 06 - Ticket - 03

Refunded Payments excluded from gates, lifecycle separation, and invoice resend. Status:
complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Refunded gate exclusion** (`src/modules/payments/index.ts`): `findApplied` returns only
  Payments with an applied timestamp and no refunded timestamp for Deposit, Final Payment, and
  Revision Fee gates, so refunding an applied Payment immediately stops it satisfying its gate
  while the refunded row stays listed on Order and Revision surfaces for audit and is never
  deleted.
- **Applied-slot reuse**: because a refunded applied Payment no longer occupies the
  applied-unrefunded uniqueness slot, a new successful payment for the same Order and purpose or
  Revision Request can be recorded and applied on a new Payment row alongside the refunded row.
- **Refunded Revision Fee confirmation** (`src/app/operations/index.ts`): confirming a Submitted
  fee-required request after its applied Revision Fee was refunded rejects with
  `REVISION_FEE_UNPAID`, leaves the request Submitted, the fee unpaid, and the Order Delivered,
  and re-sends the existing fee payment message after commit through `attemptMessage` while
  reusing the stored invoice. A replacement successful Revision Fee payment for the same request
  is recorded and applied on a new Payment row and then satisfies confirmation.
- **Lifecycle separation**: refunding an applied Deposit leaves an Awaiting Acceptance Order
  unchanged, refunding an applied Final Payment leaves a Delivered Order unchanged, and cancelling
  an Order calls no refund and preserves Payment facts.
- **Customer payment action invoice reuse**: Deposit, Final Payment, and Revision Fee bot actions
  reuse the stored invoice through `ensureInvoice`, creating it once only when missing, and
  resend the stored payment message with no duplicate invoices or Payment rows, including the
  Revision Fee pay action after a refund.
- **Audit visibility**: applied, unattached, and refunded Payments remain listed on Manager Order
  detail and Revision surfaces with their status labels and `نیازمند بررسی` flag; none are ever
  deleted.
- **Tests** (`tests/tdd/spec-06-ticket-03-harness.ts` and
  `tests/tdd/spec-06-ticket-03-test-01..04.ts`) cover refunded gate exclusion for all three
  purposes and replacement slot reuse, `REVISION_FEE_UNPAID` confirmation rejection and
  fee-message resend, re-payment after refund satisfying confirmation, Deposit and Final Payment
  refund state preservation, cancellation without refund, invoice reuse without duplicate rows,
  and audit visibility.

## Verification

- `npx vitest run tests/tdd/spec-06-ticket-03-test-*.ts` — 4 test files, 12 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Best-effort post-commit fee-message resend on unpaid confirmation is recorded in
  `dev/why/revisions.md`, indexed in `dev/why/index.md`.
- Commits: `b7137a0` (red tests), `1747048` (implementation), and `fb2f232` (rationale).
