---
name: spec-04-ticket-05
---

# Spec - 04 - Ticket - 05

Package delivery job and Customer file resend. Status: complete; every acceptance criterion in the
ticket is covered by tests.

## Delivered

- **Operations** (`src/app/operations/index.ts`): adds the `fileId` variant to
  `OperationsGateway.sendDocument` and routes `telegram.send_document` jobs in `handleJob` to
  `handleSendDocumentJob`. The handler reloads the Order's versions, finds the version by the
  payload's `versionId`, throws `DELIVERABLE_NOT_FOUND` when the version is missing or
  `deliveredAt` is null, and sends `telegramFileId` and `fileName` to the payload chat through the
  Gateway's file-reference `sendDocument`, reading no package bytes from the VPS and storing none.
- **Operations resend action**: `orderActionsKeyboard` offers `دریافت فایل‌ها`
  (`order:files:<orderId>`) only for a Delivered Order with a released Deliverable.
  `resendDeliverableFiles` answers `PAYMENT_REQUIRED_MESSAGE` for an Awaiting Final Payment Order,
  `STALE_CALLBACK_MESSAGE` for any other non-Delivered state, and `NO_RELEASED_DELIVERABLE_MESSAGE`
  when no version has `deliveredAt`; otherwise it schedules `telegram.send_document` for the highest
  released version at `clock.now()` with dedupe key `deliver:<orderId>:<version>` and the shared
  `TELEGRAM_MESSAGE_JOB` retry fields (eight attempts, five-second exponential backoff capped at one
  hour). Unreleased versions are filtered out before selection, and order detail tolerates earlier
  scopes without `listVersions`.
- **Deliverables** (`src/modules/deliverables/index.ts`): `DeliverablesGateway.sendDocument`
  accepts either an `uploadPath` for the upload relay or a `fileId` for delivery.
- **Tests** (`tests/tdd/spec-04-ticket-05-harness.ts` and
  `tests/tdd/spec-04-ticket-05-test-01..04.ts`) cover delivery by stored reference without package
  bytes, eight-attempt exponential backoff to one hour with failed `last_error`, Telegram 429
  retry-after, mark-done-only-on-success, at-least-once resend after a lost Telegram response,
  visibility of `دریافت فایل‌ها` with and without a released version, idempotent resend of the
  current released version, payment-required refusal without sending an unreleased Deliverable, and
  stale callback refusals across Order states with no state or job changes.

## Verification

- `npx vitest run` — 399 tests pass across 66 test files; the 17 tests in
  `tests/tdd/spec-04-ticket-05-test-01..04.ts` cover delivery, retries, resend, and refusals with
  fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Stored-reference delivery, released-version resend, and exponential/429 retry policy are recorded
  in `dev/why/deliverables.md` and `dev/why/ordering.md`, indexed in `dev/why/index.md`.
- Commits: `1e9ddf4` (red tests), `a7a62c5` (implementation), and `200a0bf` (rationale).
