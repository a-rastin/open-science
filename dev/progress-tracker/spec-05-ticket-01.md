---
name: spec-05-ticket-01
---

# Spec - 05 - Ticket - 01

Revision intake, .docx forwarding, Submitted Request lifecycle, and fee eligibility at
submission. Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Revisions** (`src/modules/revisions/index.ts`): `submit`, `updateContent`, and `withdraw`
  implement the Submitted Revision Request lifecycle. Intake accepts free text up to 4096
  characters, one non-empty `.docx` document (case-insensitive file name suffix, positive file
  size, file id, and unique file id), or both; it rejects empty content and over-limit text with
  Persian copy suggesting `.docx`, and rejects invalid or empty documents with `DOCX_INVALID`
  and Persian copy without changing the request. Stored document metadata includes Telegram file
  id, unique file id, file name, size, and update time. Submission requires a Delivered Order
  (`INVALID_STATE_TRANSITION` otherwise) and rejects any active Submitted or Confirmed request
  with `REVISION_ACTIVE_EXISTS`. While Submitted, `updateContent` replaces or clears the text
  and/or single document, keeps at least one part present, and preserves fee state, status, and
  invoice/payment linkage; other statuses fail with `REVISION_NOT_EDITABLE`. `withdraw` records
  `withdrawnAt`, frees the active-request slot, and leaves Payment rows untouched, so a later
  submission after Withdrawn or Fulfilled is evaluated fresh.
- **Fee eligibility**: `feeRequiredAt` grants a free revision only at or before
  `firstDeliveredAt + 30 × 24h` with an unspent Free Revision Entitlement; the exact window end
  instant is inside and one millisecond later requires a fee. The window anchor is the earliest
  delivered Deliverable time across versions and never moves for later versions; a missing
  first delivered time requires a fee. The Order-keyed entitlement record is created unspent and
  is never spent or modified by submission, editing, or withdrawal.
- **Operations** (`src/app/operations/index.ts`): a Delivered Order with no active request shows
  `درخواست بازنگری` in `سفارش‌های من`, sets the `revision_intake` conversation step, and prompts
  for text or a `.docx`. While a Submitted request is active the Order actions instead offer
  `ویرایش درخواست بازنگری` and `پس گرفتن درخواست`, and the bot reply and Order detail show whether
  the request currently requires a fee. Intake messages create or replace the request content on
  the same Submitted request, and the withdraw callback clears the intake step. Each received or
  replaced `.docx` schedules a durable `telegram.send_document` forward to the Manager chat with
  dedupe key `revision:<requestId>:docx:<fileUniqueId>` and a stored file-reference payload; the
  job handler sends the reference to the Manager without downloading bytes or consulting
  Deliverable release rules, retries dedupe per unique file id, and replacements with a new
  unique id enqueue a new forward. Stale intake messages and callbacks on non-Delivered Orders,
  inactive slots, or non-Submitted requests reply with Persian copy and no state, payment, or job
  changes.
- **Tests** (`tests/tdd/spec-05-ticket-01-harness.ts` and
  `tests/tdd/spec-05-ticket-01-test-01..07.ts`) cover content validation, metadata, 4096-character
  boundaries, submission guards and concurrent active-request uniqueness, edit and withdrawal
  rules, slot reuse and fresh re-evaluation after Withdrawn/Fulfilled, fee eligibility at window
  boundaries and entitlement preservation, bot intake and action flows, forward-job dedupe and
  failure durability, and stale intake messages and callbacks.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-01-test-*.ts` — 7 test files, 46 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Optional revision wiring in Operations scopes/dependencies, revision `.docx` forward payload
  handling, and fee fallback for a missing first delivered Deliverable are recorded in
  `dev/why/revisions.md`, indexed in `dev/why/index.md`.
- Commits: `d4a364d` (red tests), `0bfa237` (implementation), and `a2d8e2e` (rationale).
