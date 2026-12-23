---
name: deliverables.md
---

# Deliverables

## Zip package validation reads only the central directory

**Id:** 97cb156f-32c4-4e6c-a50f-6deafd4f476d
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 3–8 and Implementation Decisions ("Package upload pipeline"); dev/system-design.md §2.5 and DS16; `src/modules/deliverables/index.ts` (`readZipEntryNames`, `validatePackage`, `REQUIRED_PACKAGE_FILES`); tests/tdd/spec-04-ticket-01-test-01.ts
**Revisit when:** the package contract needs entry contents or compression methods that cannot be checked from the central directory, or a zip library replaces the parser

`preparePackage` validates by locating the zip end-of-central-directory record in the
last 22 + 65,535 bytes, checking single-disk 32-bit bounds, and reading each central
directory entry name. It rejects encryption flags, multi-disk archives, and ZIP64
sentinel sizes/offsets as `PACKAGE_INVALID`, requires the exact root entry names
`proposal.pdf`, `proposal.docx`, `slides.pdf`, and `slides.html`, and ignores extra
entries. Entry contents are never read or extracted.

**Reason:** only member names matter for the package contract, and listing the central
directory avoids path traversal, decompression bombs, and extra temporary disk use.
Rejecting structures the reader does not support fails closed instead of interpreting
ZIP64 or encrypted metadata as ordinary entries; requiring exact root names keeps a
nested file from satisfying the root contract.

**Rejected alternative:** extract the archive or stream local file headers and test the
resulting files. Rejected because extraction reintroduces the hazards the design forbids
and needs cleanup of extracted trees, whereas the central directory already carries the
names. dev/system-design.md DS16 names `yauzl`; the implementation uses `node:fs` with
no runtime dependency, and no source records the reason the library was skipped.

## Upload serialization is a process-wide queue with request-scoped TEMP_DIR bytes

**Id:** 472c2bb0-0352-4683-9f08-019615ee3274
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user story 11 and Implementation Decisions ("Package upload pipeline"); dev/system-design.md §2.3, §2.5, and §8.4; `src/app/server.ts` (`uploadQueue`, `withUploadLock`, `uploadDeliverableRoute`); `src/modules/deliverables/index.ts` (`cleanupStaleTempFiles`); tests/tdd/spec-04-ticket-01-test-06.ts
**Revisit when:** the app can run multiple processes or an upload worker owns queueing and temp storage, or concurrent in-flight temp bytes become acceptable

`src/app/server.ts` queues every deliverable upload through a module-level promise
chain (`uploadQueue` / `withUploadLock`), not a queue stored on the `createServer`
instance. A request holds the lock from writing its random `TEMP_DIR/<uuid>.upload`
file through validation, Telegram relay, and the metadata transaction. `createServer`
empties `TEMP_DIR` at startup, and the route removes its upload file in `finally`.

**Reason:** the 50 MB limit caps one file, so serializing is what bounds aggregate
temporary disk use to one upload per process. Keeping the chain at module scope makes
the bound hold across every server instance constructed in the process; a per-instance
queue would let two instances upload at once, and a per-Order queue would still allow
many Orders to fill the disk. Random names avoid collisions and never reuse the
Manager's filename, while startup cleanup clears crash leftovers because no upload can
be in flight at boot.

**Rejected alternative:** rely on per-file caps and allow concurrent uploads, or keep
the queue on each server instance. Rejected because concurrent uploads multiply temp
disk use, and a per-instance queue does not enforce the per-process bound the design
states.

## Package bytes are relayed before the metadata transaction and destination messages are never deleted

**Id:** 39ceec4d-5bdc-4b55-bad6-81cd812c8d96
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 7–12, 40 and Implementation Decisions ("Package upload pipeline", "Deliverable versions"); dev/system-design.md §2.3 and §8.3; `src/app/server.ts` (`uploadDeliverableRoute`); `src/app/operations/index.ts` (`uploadDeliverable`); tests/tdd/spec-04-ticket-01-test-04.ts, tests/tdd/spec-04-ticket-01-test-05.ts
**Revisit when:** Telegram exposes an idempotent upload or delete-by-reference flow the app can safely use, or metadata can be written before relay without dangling references

The upload route writes the package, calls `deliverables.preparePackage` to validate it
and send it with `sendDocument`, and only then calls `Operations.uploadDeliverable`,
which registers the version and runs `Orders.attachReadyDeliverable` in one UnitOfWork.
The Telegram reference must therefore exist before the transaction starts. If the
transaction fails, both writes roll back, the temporary file is deleted, and the
destination-chat document produced by the relay stays unreferenced; no code deletes
destination-chat messages.

**Reason:** the version row stores Telegram's returned message and file ids, so metadata
cannot be inserted before Telegram replies, and holding a database transaction open
across a multipart upload would block other work for the upload duration. An
unreferenced destination message is harmless and the Manager can retry, whereas
deleting after a failed transaction could remove a message whose metadata did commit
under an ambiguous failure, breaking a stored file reference.

**Rejected alternative:** open the transaction before relaying, or register metadata
first and delete the Telegram message on failure. Rejected because the first holds
database locks through a slow network upload and the second can delete referenced bytes
and leave a version pointing at a missing document.

## Deliverable versions append with computed numbers and let uniqueness reject collisions

**Id:** 439ac208-3f83-4e6f-a457-d8777095b157
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-04.md user stories 20 and 38 and Implementation Decisions ("Deliverable versions"); dev/system-design.md §5 and §7; `src/modules/deliverables/index.ts` (`registerVersion`, `listVersions`, `currentVersion`); tests/tdd/spec-04-ticket-01-test-02.ts
**Revisit when:** Deliverables gets a stored per-Order counter or the repository can allocate version numbers atomically

`Deliverables.registerVersion` reads the Order's existing versions, chooses
`max(version) + 1`, sets `uploadedAt` from the Clock and `deliveredAt: null`, and inserts
the new row; nothing updates or deletes an earlier version. An optional
`revisionRequestId` is stored on the version and relies on uniqueness to allow at most
one version per Revision Request. A concurrent pair of registrations can compute the
same number, so one insert is rejected by the Order/version uniqueness constraint and
its transaction rolls back instead of renumbering. `currentVersion` and
`listVersions` sort by version number rather than insertion order.

**Reason:** append-only history plus a unique Order/version pair preserves numbering
without a second counter field that could drift from the stored versions. Letting a
collision fail matches the rule that a failed upload leaves no metadata and can be
retried, while sorting explicitly means the current version does not depend on how a
repository returns rows.

**Rejected alternative:** store a next-version counter on the Order or retry with a
recomputed number inside `registerVersion`. Rejected because a stored counter duplicates
information already in the version list, and an internal retry would hide a concurrent
collision and complicate the transaction boundary rather than rolling back cleanly.

## Delivery sends the stored file reference and re-checks release when the job runs

**Id:** 076bfa60-da56-4a23-a067-66d18b8b88f5
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/tickets/spec-04/ticket-05.md; dev/specs/spec-04.md user stories 27–31 and 34 and Implementation Decisions ("Deliverable versions", "Delivery and resend", "Telegram Gateway extension"); dev/system-design.md §8.1 and §8.3; `src/app/operations/index.ts` (`OperationsGateway.sendDocument`, `handleSuccessfulPayment`, `resendDeliverableFiles`, `handleSendDocumentJob`); `src/modules/deliverables/index.ts` (`DeliverablesGateway.sendDocument`); tests/tdd/spec-04-ticket-05-test-01.ts, tests/tdd/spec-04-ticket-05-test-02.ts; commits 1e9ddf4 and a7a62c5
**Revisit when:** Telegram removes file-id sends, or storage moves away from Telegram file references

`telegram.send_document` jobs carry `orderId`, `versionId`, `version`, and `chatId` in
their payload — not the Telegram file id or an upload path. `handleSendDocumentJob` reloads the
Order's versions, finds the version by `versionId`, throws `DELIVERABLE_NOT_FOUND` when the
version is missing or `deliveredAt` is null, and otherwise calls the Gateway's file-reference
`sendDocument` with `version.telegramFileId` and `version.fileName` to the payload chat.
`OperationsGateway` exposes only the `fileId` variant, while `DeliverablesGateway.sendDocument`
accepts either `uploadPath` for the upload relay or `fileId` for delivery. Package bytes are
never read or written during delivery.

**Reason:** package bytes live only in Telegram, and the Deliverable version owns their reference,
so the job carries an identifier for that metadata instead of copying the file id into the queue.
Reloading at execution time lets the handler confirm the version still exists and has been
released before exposing it to the Customer; an unreleased version is never sent even from a stale
or malformed payload. Throwing on a missing or unreleased target lets the scheduler retry and then
leave a visible failed job with `last_error`, whereas silently returning would mark delivery done
without sending anything.

**Rejected alternative:** embed `telegramFileId` in the scheduled payload or read
`proposal.zip` from a temporary or VPS path at delivery time. Rejected because durable bytes are
not stored on the VPS and the file reference belongs to Deliverables; returning without error for a
missing or unreleased version was rejected because it would disguise a paid delivery failure as
success.

## File retrieval targets the highest released version and re-validates the callback

**Id:** f624d102-a729-420c-904a-36aea8843c49
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/tickets/spec-04/ticket-05.md; dev/specs/spec-04.md user stories 33–34 and 41 and Implementation Decisions ("Delivery and resend"); dev/system-design.md §8.1; `src/app/operations/index.ts` (`FILE_RETRIEVAL_LABEL`, `PAYMENT_REQUIRED_MESSAGE`, `NO_RELEASED_DELIVERABLE_MESSAGE`, `orderActionsKeyboard`, `showOrderDetail`, `resendDeliverableFiles`); tests/tdd/spec-04-ticket-05-test-03.ts, tests/tdd/spec-04-ticket-05-test-04.ts; commit a7a62c5
**Revisit when:** a released version can be withdrawn or re-released, or resends should target a version other than the latest released one

Order detail renders `دریافت فایل‌ها` (`order:files:<orderId>`) only when the Order is Delivered
and at least one version has `deliveredAt !== null`. The callback loads the owned Order and
answers `PAYMENT_REQUIRED_MESSAGE` while Awaiting Final Payment, `STALE_CALLBACK_MESSAGE` for
every other non-Delivered state, and `NO_RELEASED_DELIVERABLE_MESSAGE` when filtering versions
to `deliveredAt !== null` yields none. Otherwise it chooses the highest-version released entry
(the last element after the ascending `listVersions` sort), schedules
`telegram.send_document` with dedupe key `deliver:<orderId>:<version>` at the current time, and
changes no Order, Payment, Deliverable, conversation, or Gateway state before the job runs;
repeated taps are absorbed by job dedupe.

**Reason:** filtering to released versions before choosing the latest prevents an unreleased
upload or replacement version from being sent while still resending the newest released package
when older versions were also released. Sharing the settlement delivery dedupe key makes an
automatic post-settlement delivery and a manual resend converge on one job per Order and version
instead of piling up jobs. Showing the button only when a release exists keeps the UI truthful,
but rendered buttons are snapshots, so the callback repeats ownership, state, and release checks
and refuses stale actions without side effects; Awaiting Final Payment gets the payment-specific
explanation before the generic stale-copy branch.

**Rejected alternative:** reuse `deliverables.currentVersion(orderId)` or the latest version
number regardless of `deliveredAt`. Rejected because once a newer replacement or revision version
exists unreleased, that would select an unpaid package or fail to resend an older released one.
Offering the action on every Delivered Order and relying on the callback to refuse was rejected
because the action is specified only for a Delivered Order with a released Deliverable.

## Order detail tolerates earlier Deliverables scopes without `listVersions`

**Id:** ecdf8d54-b294-49e8-9004-4c67797ce0b4
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** `src/app/operations/index.ts` (`orderVersions`, `showOrderDetail`); spec-02 scopes with `deliverables: {}` in tests/tdd/spec-02-ticket-01-test-03.ts, tests/tdd/spec-02-ticket-02-test-02.ts, tests/tdd/spec-02-ticket-03-test-03.ts, tests/tdd/spec-02-ticket-04-harness.ts; spec-03 harness scopes without `deliverables` in tests/tdd/spec-03-ticket-04-harness.ts, tests/tdd/spec-03-ticket-05-harness.ts, tests/tdd/spec-03-ticket-06-harness.ts; tests/tdd/spec-04-ticket-05-test-03.ts; commit a7a62c5
**Revisit when:** earlier OperationsScope harnesses supply `listVersions`, or the scope type stops accepting partial Deliverables

`showOrderDetail` looks up versions through `orderVersions(scope, orderId)`, which checks
`!scope.deliverables || typeof scope.deliverables.listVersions !== "function"` and returns
`[]` instead of calling it. Earlier spec-02 test scopes stub `deliverables: {}` and spec-03
harness scopes omit `deliverables` because those tickets had no Deliverable behavior; those tests
still open Order detail through the bot, so the guard keeps them passing unchanged. Production
`createDeliverables` always supplies `listVersions`.

**Reason:** the file-retrieval action needs released-version lookup in `showOrderDetail`, but
editing every earlier ticket's fake scope for a later ticket's dependency would churn earlier
tests, matching the optional-method compatibility pattern used for `findChatByPhone` and
`updateIfState`. The trade-off is that a scope with an incomplete Deliverables object silently
reports no versions, hiding `دریافت فایل‌ها` and making resend reply that no released version
exists rather than surfacing the wiring bug.

**Rejected alternative:** require `listVersions` everywhere and update every earlier harness to
supply a Deliverable stub. Rejected because it changes earlier tickets' tests for a later
ticket's need.

## Replacement upload branches before first readiness and rejects stale Orders before registering

**Id:** 8a775a8e-1b8a-421e-9dad-0ad5ac771e9c
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/tickets/spec-04/ticket-06.md; dev/specs/spec-04.md user stories 19–22 and 41 and Implementation Decisions ("Replacement before payment", "Ordering guards", "Error codes and copy"); `src/app/operations/index.ts` (`uploadDeliverable`); `src/app/server.ts` (`uploadDeliverableRoute`, `orderDetailPage`); tests/tdd/spec-04-ticket-06-test-02.ts; commit 4205714
**Revisit when:** replacement uploads are allowed in other states, or first readiness and replacement can share one transition without changing Order state, Deadline, invoice, or notice

`Operations.uploadDeliverable` reads the Order inside the transaction and rejects every state
except In Progress and Awaiting Final Payment with `INVALID_STATE_TRANSITION` before calling
`deliverables.registerVersion`; a missing Order yields `ORDER_NOT_FOUND`. For Awaiting Final
Payment it registers only the next unreleased version and returns the unchanged Order with
`message: null`: it never calls `orders.attachReadyDeliverable`, ensures no invoice, and
schedules no ready notice. The dashboard upload route repeats the state check before writing
temporary bytes and again inside the upload lock before relaying to Telegram, rendering the
expanded Persian copy (covering In Progress and Awaiting Final Payment) with the
`INVALID_STATE_TRANSITION` error code.

**Reason:** first readiness is the In Progress transition that moves the Order to Awaiting Final
Payment, records readiness, ensures the Final Payment invoice, and enqueues the ready notice.
Reusing that path for a replacement would repeat those effects or require making
`attachReadyDeliverable` harmless in a state where it does not apply. Branching before the
readiness work keeps Order state, Deadline, invoice, and notice untouched, while checking state
before `registerVersion` and before the relay means a stale callback or tab leaves no Deliverable
version, job, message, temp file, or unreferenced Telegram upload behind.

**Rejected alternative:** register the version and rely on a guarded transition or transaction
rollback to reject stale states, or call an idempotent `attachReadyDeliverable` from Awaiting
Final Payment. Rejected because rejecting only after registration still relays bytes for stale
requests and ties the side-effect-free guarantee to rollback, while an idempotent readiness call
mixes two lifecycle meanings in one guard and risks re-ensuring or re-notifying during a
replacement.
