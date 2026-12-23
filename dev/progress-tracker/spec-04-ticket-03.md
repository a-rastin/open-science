---
name: spec-04-ticket-03
---

# Spec - 04 - Ticket - 03

Final Payment pre-checkout validation and Persian rejection. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Operations** (`src/app/operations/index.ts`): `handlePreCheckout` now resolves both the
  querying Telegram user and the querying chat through Customers, requiring the Order's
  `customerPhone` to match both; an unknown or other-Customer user or chat, or an unbound chat
  whose `requireByChat` throws `CUSTOMER_UNVERIFIED`, is folded into the Persian owner rejection
  with no state change. Payload resolution, invoice lookup, `XTR` currency, exact whole-Star
  amount, Order state matching the invoice purpose (Final Payment only while Awaiting Final
  Payment, including rejecting cancelled Orders), and absence of an applied unrefunded Payment for
  the Order and purpose remain the approval rules.
- **Purpose-specific rejection copy**: an already applied unrefunded payment is rejected with
  `تسویه این سفارش قبلاً پرداخت شده است.` for Final Payment and the existing `پیش‌پرداخت` copy
  for Deposit; all other rejections keep their existing Persian reasons.
- **Tests** (`tests/tdd/spec-04-ticket-03-harness.ts` and
  `tests/tdd/spec-04-ticket-03-test-01..04.ts`) cover approval for an eligible Awaiting Final
  Payment Order, repeated consistent answers, a refunded earlier Final Payment, a payment on
  another Order, query-user/query-chat ownership combinations, unknown and malformed payloads,
  wrong amount and currency, every non-Awaiting Order state including Cancelled, cancellation
  making a pending invoice unpayable, and already-applied unrefunded Final Payment rejection,
  asserting that no Order, Payment, Deliverable, job, or conversation state changes. The earlier
  pre-checkout fixture in `tests/tdd/spec-02-ticket-02-test-02.ts` now supplies `chatId`.

## Verification

- `npx vitest run` — 357 tests pass across 58 test files; the 23 tests in
  `tests/tdd/spec-04-ticket-03-test-01..04.ts` cover the Final Payment pre-checkout approval and
  rejection cases with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Pre-checkout ownership checking, purpose-specific already-paid copy, and the side-effect-free
  query rationale are recorded in `dev/why/payments.md` and indexed in `dev/why/index.md`.
- Commits: `2d0d542` (red tests), `6d9d412` (implementation), and `2805bef` (rationale).
