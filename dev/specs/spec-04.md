---
name: spec-04
---

# Specification - 04: Deliverable Upload, Ready Notice, Final Payment, and Delivery

## Problem Statement

Once the Manager accepts an Order, the Customer has paid only the Deposit and has no result yet. The
Manager must upload the `proposal.zip` Deliverable from the dashboard without storing durable file
bytes on the VPS, the package must be validated and kept in Telegram as the file store, the Customer
must be told `پروپوزال شما آماده است!` and asked for the Final Payment, and the files must be released
only after a verified Final Payment is recorded. Deliverable versions must be preserved, and a
replacement package or a later revision must not lose older versions.

## Solution

The Manager uploads `proposal.zip` from the Order detail page. The upload is streamed to a bounded
temporary file, validated without extraction as an unencrypted zip whose root contains exactly the
four required entries, relayed to the private Telegram destination chat, and recorded as a Deliverable
version whose metadata references the Telegram document; the temporary bytes are deleted. The first
upload moves an In Progress Order to Awaiting Final Payment and immediately sends the ready notice
with the Final Payment invoice action. A replacement upload while still awaiting payment appends a
new unreleased version and delivery later sends the latest one. The Final Payment is collected through
a Stars invoice with pre-checkout validation and idempotent successful-payment settlement. On an
applied Final Payment the Order moves to Delivered, the current unreleased version is marked delivered,
and a durable job sends the stored `proposal.zip` to the Customer. The Customer can re-request the
current released Deliverable from `سفارش‌های من`.

## User Stories

1. As the Manager, I want an upload form on an In Progress Order detail page, so that I can submit the
   finished `proposal.zip`.
2. As the Manager, I want the upload to reject files larger than 50 MB with a Persian message, so that
   Telegram's upload limit is respected before relay.
3. As the Manager, I want an unreadable, encrypted, or invalid zip rejected with a Persian message, so
   that a broken package never becomes a Deliverable.
4. As the Manager, I want the archive validated by listing its central directory without extraction, so
   that path traversal and decompression hazards cannot affect the VPS.
5. As the Manager, I want the archive root to contain `proposal.pdf`, `proposal.docx`, `slides.pdf`, and
   `slides.html` with exact names, so that the Customer receives the required package contract.
6. As the Manager, I want extra archive entries ignored, so that harmless extras do not block an
   otherwise valid package.
7. As the Manager, I want an invalid upload to leave no Deliverable version and delete its temporary
   file, so that failed attempts leave no debris or misleading state.
8. As the Manager, I want the package relayed to the configured private delivery chat through Telegram,
   so that file bytes live in Telegram rather than on the VPS.
9. As the Manager, I want the stored Deliverable metadata to include chat/message reference, file id,
   unique file id, file name, file size, upload time, and version, so that delivery can reuse the
   Telegram reference without re-uploading bytes.
10. As the shop, I want temporary upload bytes deleted after success or failure and stale temporary
    files cleaned at startup, so that no durable file copy remains on the VPS.
11. As the shop, I want package uploads serialized to one in flight per process, so that temporary disk
    use stays bounded.
12. As the shop, I want destination-chat messages referenced by Deliverable metadata never deleted, so
    that stored file references stay usable.
13. As the Manager, I want the first valid upload for an In Progress Order to record readiness and move
    the Order to Awaiting Final Payment, so that the Customer can pay the second half.
14. As a Customer, I want a ready notice containing `پروپوزال شما آماده است!` immediately when the
    Deliverable becomes ready, so that I can pay the Final Payment as soon as the package exists even
    if the Deadline is still ahead.
15. As a Customer, I want the ready notice to include the Final Payment action, so that I can start the
    second half payment from the notice.
16. As the Manager, I want the first upload to start Final Payment invoicing immediately,
    so that the ready notice and payment action have a valid target.
17. As the Customer, I want the Final Payment to be the remaining half of my frozen quote in whole
    Stars, so that the total I pay matches the displayed quote.
18. As a Customer, I want the same Final Payment invoice reused on repeated payment requests, so that I
    do not receive conflicting invoices.
19. As the Manager, I want to upload a replacement `proposal.zip` while the Order is Awaiting Final
    Payment, so that I can fix the package before release.
20. As the Manager, I want a replacement upload to append a new version without deleting the old
    version, so that version history is preserved.
21. As the Manager, I want a replacement upload while Awaiting Final Payment not to send another ready
    notice, so that the Customer is not spammed while still paying.
22. As the Customer, I want delivery after payment to send the latest unreleased version, so that I
    receive the replacement rather than a superseded package.
23. As the Customer, I want the Final Payment pre-checkout approved only when the invoice exists,
    belongs to my verified Customer identity, matches its amount and Stars currency, my Order is
    Awaiting Final Payment, and no applied unrefunded Final Payment exists, so that the wrong payment
    is rejected.
24. As the Customer, I want a rejected Final Payment pre-checkout to show a Persian reason, so that I
    know why payment did not proceed.
25. As the shop, I want pre-checkout handling to change no Order or Payment state, so that only a
    verified successful payment releases files.
26. As the shop, I want a successful Final Payment observation recorded idempotently by Telegram charge
    id, so that repeated delivery of the same charge never releases the Deliverable twice.
27. As the Customer, I want the Final Payment settlement, Order Delivered transition, marking the
    current unreleased version delivered, and enqueueing the package send to happen atomically, so
    that money, state, and delivery cannot disagree.
28. As the Customer, I want nothing released before the Final Payment is recorded, so that the
    Deliverable is protected until the second half is paid.
29. As the Customer, I want the current `proposal.zip` sent to my Telegram chat after the Final
    Payment, so that I receive the four output files.
30. As the Customer, I want package delivery retried if Telegram is temporarily unavailable, so that a
    transient failure does not lose my Deliverable.
31. As the Customer, I want at-least-once delivery to be acceptable if Telegram's response is lost, so
    that eventual delivery is preferred over silence.
32. As the Customer, I want available actions in `سفارش‌های من` for an Awaiting Final Payment Order to
    pay the Final Payment, so that I can complete the purchase from the list.
33. As a Delivered Customer, I want a `دریافت فایل‌ها` action to resend the current released Deliverable,
    so that I can recover files I lost in chat.
34. As the Customer, I want `دریافت فایل‌ها` only to send a released version and never an unreleased
    upload, so that unpaid files cannot leak.
35. As the shop, I want a successful Final Payment whose Order no longer expects it to be recorded
    unattached with no lifecycle effect and logged, so that a late transfer is visible for Manager
    handling.
36. As the shop, I want an amount or currency mismatch on a Final Payment recorded unattached with an
    anomaly log, so that money is not lost and does not release files.
37. As the Manager, I want a Final Payment invoice for a cancelled Order to be unpayable in
    pre-checkout, so that cancelling stops collection.
38. As the shop, I want Deliverable versions append-only with a unique Order/version pair and at most
    one version per Revision Request, so that concurrent uploads cannot create ambiguous numbering.
39. As the shop, I want the first released Deliverable time to be the earliest delivered version
    timestamp, so that later versions do not move the Revision Window anchor.
40. As the shop, I want an upload failure before the database transaction to leave no metadata and at
    most an unreferenced destination message, so that the Manager can retry harmlessly.
41. As the Customer, I want a stale payment or upload action on an Order in the wrong state to receive a
    Persian explanation without side effects, so that old buttons are harmless.

## Implementation Decisions

- **Modules and ownership.** Deliverables owns Deliverable versions, package validation, Telegram
  reference metadata, the upload relay, and delivery by stored reference. Ordering owns the Order
  transitions In Progress → Awaiting Final Payment and Awaiting Final Payment → Delivered. Payments owns
  the Final Payment invoice, pre-checkout validation rules, settlement, and applied/unattached Payment
  records. Manager Console renders the upload form and Order payment facts. Scheduling & Notifications
  owns ready-notice wording and durable message/document jobs. Platform extends the Telegram Gateway
  seam with document upload/send while keeping file bytes out of module storage.
- **Package upload pipeline.** The multipart upload (field `package`) streams to a unique random file
  under the configured temporary directory with a hard 50 MB limit; over-limit uploads fail with
  `PACKAGE_TOO_LARGE`. Validation opens the zip central directory only, requires a readable,
  unencrypted archive whose archive root contains `proposal.pdf`, `proposal.docx`, `slides.pdf`, and
  `slides.html` (exact names), and ignores extra entries. Failure yields `PACKAGE_INVALID` with a
  Persian Manager message, removes the temporary file, and inserts no Deliverable version. The valid
  file is relayed to the configured private Telegram delivery chat with `sendDocument` using the
  upload path; the returned chat/message/file/unique-id/size/name reference is recorded. Temporary
  bytes are deleted in all outcomes and stale files are cleaned at process startup. One upload runs at
  a time per process.
- **Deliverable versions.** Versions are append-only and numbered per Order starting at 1; a unique
  Order/version constraint and a unique Revision Request association (when present) protect
  concurrency. A version stores Order reference, version, optional Revision Request reference, file
  name, Telegram chat/message/file identifiers, file size, upload time, and nullable delivered time.
  A version is created with no delivered time; it becomes delivered only when released by Final
  Payment settlement or Revision fulfilment. The current version is the maximum version; the latest
  unreleased version is what Final Payment releases. First released Deliverable time is the minimum
  delivered time across the Order's versions. Raw package bytes are never stored in module storage.
- **First readiness.** On an In Progress Order with a valid relayed package, the application operation
  opens one transaction: register the new version, move the Order to Awaiting Final Payment with a
  readiness timestamp, and queue Final Payment invoicing under spec-08. After commit the worker
  ensures the invoice and queues the ready notice with a deterministic key
  (for example `order:<orderId>:ready`). The notice text contains
  `پروپوزال شما آماده است!` and carries the Final Payment action; wording and delivery belong to
  Notifications. The ready notice is attempted immediately after commit and remains a durable job on
  failure; it is not delayed until the Deadline.
- **Replacement before payment.** While Awaiting Final Payment, a valid upload registers the next
  version unreleased without changing Order state, without sending another ready notice, and without
  changing the Deadline. Final Payment release marks the current unreleased version delivered, and the
  delivery job sends the current version's stored reference.
- **Final Payment invoice and pre-checkout.** The Final Payment invoice has purpose `final_payment`,
  amount equal to the frozen Final Payment half in whole Stars, currency `XTR`, and the unique payload
  scheme shared with Deposit. An existing invoice for Order/purpose is reused. The payment message and
  action are sent or resent through durable jobs. Pre-checkout resolves the payload, checks invoice
  existence, that the querying Telegram user belongs to a chat bound to the invoice's Customer, exact
  amount and `XTR` currency, Order state Awaiting Final Payment, and absence of an applied unrefunded
  Final Payment. It answers ok or a Persian rejection with no state change.
- **Final Payment settlement and release.** Successful payment observations are deduplicated by
  Telegram charge id. A new Payment records purpose, amount, Telegram identifiers, paid time, and
  applied time when accepted. When the Order still accepts Final Payment and the observation matches
  the invoice amount/currency, one transaction records the Payment, marks it applied, moves the Order
  to Delivered, marks the current unreleased Deliverable version delivered (starting the Revision
  Window anchor used by a later specification), and enqueues the package delivery job. Repeated
  observations change nothing. A payment that no longer matches Order state, or whose amount/currency
  mismatches, is still recorded for honesty but unattached with no lifecycle effect and logged for
  Manager handling; a payload matching no invoice is logged and ignored. No Deliverable is sent before
  the applied Final Payment exists.
- **Delivery and resend.** Package delivery is a `telegram.send_document` job identified by a stable
  key such as `deliver:<orderId>:<version>`, retrying up to eight attempts with the shared backoff
  policy and honoring Telegram rate limits; it sends the stored `file_id` reference to the Customer's
  chat. Delivery is at-least-once and the job is done only after success; permanent failure remains
  visible as a failed job for operations. The bot's `دریافت فایل‌ها` action for a released Order
  enqueues the same delivery for the current released version and is refused with Persian copy when
  no released version exists or the Order still awaits payment.
- **Ordering guards.** `attachReadyDeliverable` is guarded to In Progress and records readiness;
  `recordFinalPayment` is guarded to Awaiting Final Payment and moves to Delivered. Illegal source
  states raise `INVALID_STATE_TRANSITION`. Registration of a version and Order transition are
  atomic.
- **Telegram Gateway extension.** The seam adds document sending by Telegram file reference and by
  upload path with bounded timeout and typed errors; the production adapter uploads multipart to the
  Bot API; the test fake records calls and returns queued document references or errors.
- **Error codes and copy.** Relevant typed codes include `PACKAGE_INVALID`, `PACKAGE_TOO_LARGE`,
  `PAYMENT_REQUIRED`, `INVALID_STATE_TRANSITION`, and `ORDER_INCOMPLETE`. Manager-facing errors are
  Persian; bot actions use the state-appropriate labels from the conversation contract such as
  `پرداخت تسویه` and `دریافت فایل‌ها`. Stars and file counts/labels shown to users use Persian digits.

## Testing Decisions

- Tests assert external behavior at module interfaces and application operations, with expected
  values from the requirement/design contracts (four exact archive names, 50 MB limit, frozen quote
  halves, ready notice text, state transitions). Tests do not inspect private validator internals or
  internal call order.
- Fakes-only testing per DS14: in-memory repositories emulate unique version constraints, guarded
  updates, and rollback; a fake Telegram Gateway captures uploads/sends and returns deterministic
  document references; deterministic Clock and IDs make jobs and timestamps stable; the existing fake
  job runner executes/retries deterministically. Small fixture zip archives are constructed in tests
  for package validation; no extraction is performed by tests or production. No PostgreSQL
  integration suite exists in version 1.
- Deliverables tests cover valid fixture archives, missing required entries, wrong names/case,
  unreadable/corrupt zip, encrypted zip, huge-size rejection through the upload seam, extra entries
  ignored, no DB write on invalid package, relay reference capture, temporary file cleanup on success
  and failure, version append numbering and uniqueness, current/latest selection, first delivered time
  computation, and delivery by stored reference.
- Application operation tests cover the first upload (In Progress → Awaiting Final Payment, invoice
  job followed by ready notice), replacement upload (new version unreleased, no ready notice), Final
  Payment pre-checkout acceptance/rejection cases, idempotent successful payment settlement, atomic
  release marking version delivered and enqueueing delivery, unattached and mismatch observations,
  cancellation making the invoice unpayable, and customer resend only for released versions.
- Notification/job tests cover the exact ready notice content and payment action, dedupe keys for ready
  and delivery, retry/backoff/rate-limit behavior through the scheduler seam, mark-done-only-on-success,
  and at-least-once docs.
- HTTP dashboard upload tests go through the Fastify injection seam with session/CSRF protection,
  multipart field handling, Persian error rendering, and redirect-after-post behavior.

## Out of Scope

- Revision Requests and their fulfilment using a new Deliverable version, Revision Fee, Revision
  Window, and revision turnaround; these are covered by spec-05.
- Payment refunds, payment oversight screens beyond the Order detail payment summary, and the
  operations/deployment packaging.
- Server-side durable blob storage, archive extraction, antivirus scanning, partial or multi-file
  Deliverables, file formats beyond the four required package entries, and changes to Telegram file
  storage.
- Manager Telegram event notifications and automatic delivery retries beyond the durable job policy.

## Further Notes

File bytes live only in Telegram; the system keeps references and metadata. The destination-chat
messages referenced by Deliverables are never deleted. Delivery is at-least-once by design: a lost
Telegram response can produce a duplicate document, which is accepted rather than losing a paid
Deliverable. Releasing a version is the only event that sets its delivered timestamp, and that
timestamp anchors the Revision Window defined in spec-05; later versions never move the anchor.