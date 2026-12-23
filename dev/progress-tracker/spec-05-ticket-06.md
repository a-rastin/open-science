---
name: spec-05-ticket-06
---

# Spec - 05 - Ticket - 06

Revision fulfilment upload, new Deliverable version, and return to Delivered. Status: complete;
every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Revision upload form and route** (`src/app/server.ts`): the Manager Order detail multipart
  `package` upload form is offered for In Revision Orders when revisions are wired, alongside In
  Progress and Awaiting Final Payment Orders. `POST /manager/orders/:orderId/deliverable` requires
  the Manager session and CSRF token, reuses the same 50 MB cap, serialized temporary streaming,
  `proposal.zip` validation, Telegram relay to `TELEGRAM_DELIVERY_CHAT_ID`, cleanup, and metadata
  rules as the first Deliverable, and stores no durable raw package bytes on the VPS.
- **Pre-write and in-lock guards**: an In Revision upload checks for the active Confirmed Revision
  Request before writing temporary bytes or relaying to Telegram, rejecting non-In-Revision Orders
  with `INVALID_STATE_TRANSITION` and In Revision Orders with a missing or non-Confirmed request
  with `REVISION_NOT_EDITABLE` and Persian copy. The same checks repeat inside the upload lock,
  so stale or concurrent uploads create no version, job, or state change and leave temporary bytes
  cleaned up.
- **Single-transaction fulfilment** (`Operations.uploadDeliverable`): the In Revision branch
  requires a Confirmed Revision Request, registers a new append-only Deliverable version numbered
  current maximum + 1 with `revisionRequestId`, marks that version delivered at fulfilment time,
  calls `Revisions.fulfil` to set Fulfilled with `fulfilledAt`, calls the new guarded
  `Orders.completeRevision` for In Revision → Delivered through `updateIfState`, and schedules
  `telegram.send_document` for the new version to the Customer's Telegram chat with dedupe key
  `deliver:<orderId>:<version>`. Any validation, relay, guard, or scheduling failure rolls back
  the version, request fulfilment, Order state, and job together.
- **Append-only history and window anchor**: old Deliverable versions stay stored and unchanged, and
  the first released Deliverable time remains the earliest delivered timestamp, so the Revision
  Window anchor never moves after fulfilment and a later revision request past the original 30-day
  window still requires the fee. A duplicate upload after fulfilment is rejected with no second
  version or job.
- **Responses and copy**: successful revision posts answer with a 303 redirect to the Order detail
  page and a Persian flash stating the revised package was uploaded and the Order returned to
  Delivered; invalid packages, Telegram relay failures, guard failures, and stale uploads re-render
  Persian errors with no state change.
- **Tests** (`tests/tdd/spec-05-ticket-06-harness.ts` and
  `tests/tdd/spec-05-ticket-06-test-01..06.ts`) cover the In Revision upload form, session and
  CSRF protection, the full fulfilment flow with redirect, flash, relay, cleanup, version linkage,
  request fulfilment, Order return, and package job, version max + 1 numbering with gaps, old
  version retention and fixed first-delivered anchor, invalid package and relay failures with no
  state change, illegal and stale upload rejection, single success under concurrent uploads,
  duplicate upload rejection, and rollback with retry.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-06-test-*.ts` — 6 test files, 23 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Revision fulfilment branching in the existing upload path with the dedicated guarded
  `Orders.completeRevision` transition is recorded in `dev/why/revisions.md`, indexed in
  `dev/why/index.md`.
- Commits: `38caa0b` (red tests), `601e38c` (implementation), and `99a79a7` (rationale).
