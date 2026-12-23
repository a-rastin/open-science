---
name: spec-06-ticket-01
---

# Spec - 06 - Ticket - 01

Payment read model, anomaly visibility, and Manager Payment surfaces. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **Payment read model** (`src/modules/payments/index.ts`): Payments exports
  `PAYMENT_PURPOSE_LABELS` for `deposit` (`پیش‌پرداخت`), `final_payment` (`تسویه`), and
  `revision_fee` (`هزینهٔ بازنگری`), plus `paymentReadModel` returning the full Payment facts
  with `purposeLabel`, classification as `applied` (applied time set, no refunded time),
  `unattached` (no applied time), or `refunded` (refunded time set), and a
  `needsAttention` flag for unattached Payments. Payments stay unattached with no lifecycle or
  gate effect.
- **Repository invariants** (`tests/tdd/spec-02-ticket-04-harness.ts`): the shared fake
  repository validates positive whole-Star amounts, Revision Request reference iff purpose is
  `revision_fee`, unique Telegram payment charge id on insert and update, at most one applied
  unrefunded Deposit/Final Payment per Order and purpose and one applied unrefunded Revision Fee
  per Revision Request, allows unattached extras and a replacement after refund, keeps refund
  markers on the same Payment row, and leaves Payment facts intact when an Order is cancelled.
- **Successful-payment behavior verified**: duplicate Telegram payment charge ids are idempotent
  with no new Payment row; late state-changed transfers and amount/currency mismatches are
  recorded unattached with anomaly logging and visible attention flags; unknown invoice payloads
  are logged and ignored without creating a Payment.
- **Manager Order detail Payments** (`src/app/server.ts`): lists every Payment for the Order
  with purpose label, whole-Star amount in Persian digits, Telegram user id, payment charge id,
  Jalali paid time in `Asia/Tehran`, applied/unattached/refunded status labels, refunded and
  applied times, and `نیازمند بررسی` attention flag for unattached Payments.
- **Revision Fee payment state**: the revisions queue and Order detail show each Revision
  Request's Revision Fee payment state (`بدون نیاز به پرداخت`, `پرداخت‌شده`,
  `بازپرداخت‌شده`, or `پرداخت‌نشده`) derived from that Order's Payments and read model, so
  blocked or allowed confirmation is explainable without Manager Console owning money rules.
- **Tests** (`tests/tdd/spec-06-ticket-01-harness.ts` and
  `tests/tdd/spec-06-ticket-01-test-01..05.ts`) cover read-model classification, purpose labels
  and Persian/Jalali formatting, repository invariants, duplicate charge id, late state-changed
  and mismatch anomalies, unknown payload handling, Order detail Payment rendering, attention
  flags, and Revision Fee payment state visibility on the revisions queue and Order detail.

## Verification

- `npx vitest run tests/tdd/spec-06-ticket-01-test-*.ts` — 5 test files, 15 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- The applied-unrefunded uniqueness check on update, the narrow zero-Star Revision Fee mismatch
  allowance, and Revision Fee payment state derivation from all Order Payments are recorded in
  `dev/why/payments.md`, indexed in `dev/why/index.md`.
- Commits: `33571d4` (red tests), `d65b6d6` (implementation), and `137f6e5` (rationale).
