---
name: spec-04-ticket-01
---

# Spec - 04 - Ticket - 01

Manager package upload, validation, Telegram relay, and first Deliverable version. Status: complete;
every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Deliverables** (`src/modules/deliverables/index.ts`) adds `createDeliverables` with
  `preparePackage`, `registerVersion`, `listVersions`, `currentVersion`,
  `firstDeliveredAt`, and `markDelivered`:
  - `preparePackage` validates a `proposal.zip` by reading only the zip central directory, with
    no extraction: it rejects unreadable, multi-disk, ZIP64, and encrypted archives with
    `PACKAGE_INVALID` and a Persian message, requires the exact root entries `proposal.pdf`,
    `proposal.docx`, `slides.pdf`, and `slides.html`, and ignores extra entries. A valid file
    is relayed through `gateway.sendDocument({ chatId: deliveryChatId, uploadPath, fileName })`.
  - `registerVersion` appends the next per-Order version starting at 1 with `deliveredAt: null`,
    optional `revisionRequestId`, chat/message/file ids, file name, file size, and upload time
    from the injected Clock, leaving uniqueness to repository constraints.
  - `currentVersion` returns the latest version, `firstDeliveredAt` returns the earliest
    non-null delivery time, and `cleanupStaleTempFiles` empties a temp directory at startup.
- **Ordering** (`src/modules/ordering/index.ts`): `Orders.attachReadyDeliverable(orderId)`
  succeeds only from In Progress, sets `readyAt` and `updatedAt` from the Clock, moves the
  Order to Awaiting Final Payment, and rejects other states or lost `updateIfState` races with
  `INVALID_STATE_TRANSITION`.
- **Operations** (`src/app/operations/index.ts`): `uploadDeliverable(orderId, ref)` runs
  `deliverables.registerVersion` and `orders.attachReadyDeliverable` inside one UnitOfWork
  scope, so the version and the state transition commit or roll back together.
- **Dashboard upload** (`src/app/server.ts`):
  - The Manager Order detail page renders a multipart `package` upload form only for In
    Progress Orders, requiring the Manager session and CSRF token, and includes Persian copy.
  - `POST /manager/orders/:orderId/deliverable` parses the multipart body, enforces the CSRF
    token and session, serializes uploads through a process-wide queue, streams the file to a
    unique random path under `TEMP_DIR` with a hard 50 MB cap, deletes stale temporary files
    at server startup, and removes the temporary file in every outcome.
  - Oversized uploads fail with `PACKAGE_TOO_LARGE`; invalid packages, relay failures, missing
    files, wrong Order states, and guard failures re-render the detail page with Persian
    messages and no state change, while success returns a 303 redirect to the detail page with
    a Persian flash.
- **Tests** (`tests/tdd/spec-04-ticket-01-test-01..06.ts`) cover fixture zip archives with
  valid and extra entries, missing/wrong-case/corrupt/encrypted archives, oversize and
  serialization at the upload seam, Telegram reference capture and temporary cleanup on success
  and failure, append-only version numbering and uniqueness, guarded transition rollback, and
  the HTTP multipart form behavior.

## Verification

- `npx vitest run` — 319 tests pass across 50 test files; the 37 tests in
  `tests/tdd/spec-04-ticket-01-test-01..06.ts` cover package validation, upload limits and
  cleanup, relay metadata, append-only versions, transactional readiness, and HTTP form flows
  with fixture archives and fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Package validation, upload serialization, and relay rationale is recorded in
  `dev/why/deliverables.md` and indexed in `dev/why/index.md`.
- Commits: `92fef4e` (red tests), `37d360b` (implementation), and `397460d` (rationale).
