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
