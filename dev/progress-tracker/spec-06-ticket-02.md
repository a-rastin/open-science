---
name: spec-06-ticket-02
---

# Spec - 06 - Ticket - 02

Explicit Manager refund action through Telegram Stars with atomic same-row recording. Status:
complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Telegram Gateway refund** (`src/modules/platform/index.ts`): Telegram Gateway exports
  `refundStarPayment` posting `user_id` and `telegram_payment_charge_id` to Telegram with
  full-amount semantics and no partial-amount field, a bounded 10-second timeout, typed
  `TelegramError` carrying method, error code, retryability (429 and 5xx retryable), and
  retry-after seconds. The bot token stays only in the request URL and is redacted from logs,
  error messages, and stacks, and network failures map to typed retryable errors.
- **Recording refund fake** (`tests/tdd/spec-06-ticket-02-harness.ts`): `QueuedRefundGateway`
  records each refund call's arguments and returns queued success or typed error outcomes, with a
  gate and waiter helper for concurrency tests, alongside `FakeTelegramError`.
- **Payments refund operation** (`src/modules/payments/index.ts`): Payments exports
  `getPaymentById` and `refundPayment`. Refund rejects missing, already-refunded, or
  concurrently in-flight Payments with typed `PaymentRefundError` Persian-message codes, invokes
  the Gateway with the Payment's Telegram user id and payment charge id, and writes
  `refundedAt` from the Clock onto that same Payment row only after Telegram accepts, creating no
  separate refund entity. A failed Telegram call records nothing and surfaces typed
  `PAYMENT_REFUND_FAILED` carrying Telegram error code, retryability, and retry-after. A
  process-local per-Payment lock serializes concurrent and double-clicked attempts to at most one
  Telegram refund and one refunded marker.
- **Manager refund controls and route** (`src/app/server.ts`): Order detail renders a refund form
  only for unrefunded Payments, posting to `/manager/payments/:paymentId/refund` with the
  Manager session and CSRF token. Success responds 303 redirect-after-post to the Order detail
  page with a Persian flash cookie so refreshing does not repeat the refund. Guard or Telegram
  failures re-render Order detail with a Persian reason (409 for guard failures, 502 for Telegram
  failures) and no state change; unauthenticated requests are refused and forged or missing CSRF
  tokens return 400 without side effects.
- **Lifecycle separation**: refunding changes no Order or Revision state. An applied Deposit
  refunded after Awaiting Acceptance leaves the Order there, a delivered Order's applied Final
  Payment refund leaves it Delivered, and a paid Revision Fee on a Withdrawn request remains
  refundable with Order and Revision unchanged.
- **Tests** (`tests/tdd/spec-06-ticket-02-harness.ts` and
  `tests/tdd/spec-06-ticket-02-test-01..05.ts`) cover Gateway refund arguments, timeout, typed
  errors, and token redaction; same-row timestamp only after success; already-refunded rejection;
  failed calls recording nothing; concurrent and double-click serialization; dashboard button
  presence; session and CSRF protection; redirect and flash behavior; Persian failure rendering;
  and unchanged lifecycle states.

## Verification

- `npx vitest run tests/tdd/spec-06-ticket-02-test-*.ts` — 5 test files, 16 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Direct Payments refunds independent of lifecycle state and process-local per-Payment refund
  serialization are recorded in `dev/why/payments.md`, indexed in `dev/why/index.md`.
- Commits: `e1fa1ed` (red tests), `485f331` (implementation), and `60bca5e` (rationale).
