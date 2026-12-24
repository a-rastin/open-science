---
name: CHANGELOG.md
---

# CHANGELOG

All notable changes to this project are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · Versioning: [SemVer](https://semver.org/)

> **Agent rule:** Prepend new entries under `[Unreleased]` only. Never rewrite released sections. Keep bullets to 1–2 lines, include affected paths/symbols, and document breaking changes or failed approaches under `Breaking` / `Known Issues`.

## [Unreleased]

### Added
- **[scope]** Short description of new capability. (`path/to/file.ext`, `SymbolName`)

### Changed
- **[scope]** Behavior or architecture change and *why* it changed. (`path/to/file.ext`)

### Fixed
- **[scope]** Root cause → fix. (`path/to/file.ext`)

### Removed
- **[scope]** What was removed and its replacement, if any.

### Security
- **[scope]** Vulnerability class mitigated or dependency bumped.

### Breaking
- **[scope]** Contract/API/schema/env change. **Migration:** exact step or new key/flag.

### Known Issues / Reverted
- **[scope]** What failed or was rolled back (prevents agents from retrying the same dead end).

---

## [1.2.0] - 2026-12-23

### Added
- **[auth]** Token refresh endpoint with rotating refresh tokens. (`src/auth/refresh.ts`, `rotateRefreshToken`)
- **[cli]** `--dry-run` flag to preview config migrations without writing files. (`src/cli/migrate.ts`)

### Changed
- **[db]** Switched session store from in-memory map to Redis TTL keys to survive restarts. (`src/store/session.ts`)

### Fixed
- **[parser]** Crash on empty frontmatter blocks by guarding null YAML output before key lookup. (`src/parser/meta.ts`)

### Breaking
- **[env]** Renamed `API_KEY` → `SERVICE_API_KEY`. **Migration:** update `.env` and container secrets.

### Verified
- `pytest tests/auth` (pass), `npm run build` (pass)

---

## [1.1.0] - 2026-12-01

### Added
- **[core]** Initial release baseline.

  
## Unreleased

### Fixed

- Customers can now share their contact when Telegram omits the leading `+` from a full international phone number.

### Added

- Multi-stage `node:24-bookworm-slim` application image building TypeScript in a builder stage, running `node dist/app/server.js` with production dependencies only, copying compiled SQL migrations, and emitting CommonJS output into `dist` with a `dist/package.json` module marker through the build config and script, plus a compiled-image migration directory fallback and a `.dockerignore` excluding development and secret files.
- Single-VPS Compose stack defining only `app`, `db` on `postgres:17-alpine` with the `pgdata` volume, and `caddy` on `caddy:2` with `caddy_data` and `caddy_config` volumes, publishing only ports 80 and 443 on Caddy, keeping app and database on an internal network with app exposing port 3000 without a durable volume, reading configuration from an uncommitted `.env`, and rotating JSON-file Docker logs for every service with `max-size` and `max-file`.
- PostgreSQL `pg_isready` health check with the app waiting for a healthy database, and app and Caddy health checks probing the Manager login page without adding a public health route, while the Caddyfile obtains TLS automatically for the configured domain and reverse-proxies only to `app:3000`.
- Updated `.env.example` with the Compose database host and required `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` values, `.gitignore` entries for `.env` and `dist/`, and operator `README.md` documentation for configuration, startup, migration and webhook commands, volume ownership, and deployment smoke checks confirming HTTPS login reachability and only ports 80/443 exposed publicly.
- Ticket tests parsing the Dockerfile, validated Compose configuration, Caddyfile, `.env.example`, git ignore state, and operator docs covering the production image stages, service topology and published ports, networks and named volumes, startup ordering, login-page health checks with no public `/health`, automatic TLS reverse proxy target, JSON-file log rotation, `.env` being untracked and aligned with `.env.example`, and documented smoke checks.
- Forward-only numbered SQL migration `0001_initial_schema.sql` covering the persistent customers, chat bindings, Telegram updates, conversations, orders, revision requests and entitlements, invoices, payments, deliverables, manager login challenges and sessions, and jobs tables with their primary, foreign-key, CHECK, and partial unique constraints and no down migrations.
- One-off migration command `runMigrationCommand` applied only explicitly through an injected `DATABASE_URL` connection, reading numbered SQL files in repository order, applying each unapplied migration once in its own transaction together with its applied record, skipping already applied migrations, exiting non-zero without partial application on failure, and redacting database URLs, credentials, tokens, and secrets from output.
- One-off Telegram webhook registration command `runSetWebhookCommand` parsing configuration from the environment and calling `setWebhook` for `${DASHBOARD_BASE_URL}/telegram/webhook` with `secret_token` from `TELEGRAM_WEBHOOK_SECRET` and allowed updates `message`, `callback_query`, and `pre_checkout_query`, with a bounded timeout, fail-fast missing-configuration errors, non-zero API/HTTP/network failures, and token and secret redaction.
- Ticket tests with a fake migration target and stubbed Telegram HTTP boundary covering repository migration numbering and schema coverage, ordered idempotent application and rerun skipping, failed-migration rollback preserving earlier migrations and skipping later ones, missing-configuration fail-fast, secret non-echo, command-only isolation from boot/request sources and package scripts, and exact webhook payload and failure behavior.
- Application lifecycle `createAppLifecycle` seam cleaning stale entries under `TEMP_DIR` (missing directory treated as empty) through injected file operations before accepting HTTP requests and starting the scheduler, and shutting down by stopping request acceptance, draining in-flight HTTP work within a 5-second bound, shutting down the scheduler within a 5-second bound, and closing the database pool.
- Job scheduler `createJobScheduler` acquiring the single-instance `open-science:job-scheduler` PostgreSQL advisory lock on start, rejecting a second worker without claiming jobs, reclaiming stale `running` leases, resuming pending work, ensuring daily `maintenance.cleanup` scheduling, marking completed jobs `done`, retrying failures with backoff up to `maxAttempts` then marking them `failed` with the last error, and gracefully shutting down by stopping claims, waiting boundedly for the active job, and releasing the lock even on timeout.
- Ticket tests with temporary directories and fake lifecycle/scheduler/database seams covering stale temporary-file removal preserving unrelated and durable files, cleanup before request acceptance and scheduler start, durable sessions/challenges/jobs across restart, lock exclusion and release, bounded scheduler and HTTP drain, lock release on timeout, and pool closure.
- Daily `maintenance.cleanup` scheduling ensuring one job per UTC day with dedupe key `maintenance:<UTC date>`, `runAt` at the day's 00:00 UTC, at most three attempts, idempotent same-day startup deduplication, UTC rollover to a new key, and next-day rescheduling before cleanup derived from the job's dedupe-key date with a Clock-day fallback so failed runs never skip a day.
- Maintenance cleanup handler using the injected Clock to delete expired Manager login challenges and Manager sessions and to delete `done` and `failed` jobs strictly older than the 30-day retention cutoff while leaving all `pending` and `running` jobs untouched, with repeated execution and retries idempotent.
- Ticket tests with a deterministic Clock and fake repositories covering expired challenge and session selection, the 30-day retention boundary, `pending`/`running` preservation, repeated idempotent execution, retry and maximum-attempt behavior with next-day scheduling, and daily dedupe-key scheduling across restarts and UTC day rollover.
- Structured JSON logger honoring `LOG_LEVEL` with `debug`, `info`, `warn`, `error`, and `silent` thresholds, one parseable JSON object per event with `time`, `level`, `event`, `module`, `operation`, request or job correlation fields, preserved `errorCode`, injectable clock and output, and stdout default output.
- Shared recursive redaction removing Telegram bot tokens, webhook secrets, database URLs and credentials, phone numbers, Titles, Revision Request text, raw Telegram update bodies, request headers/body, and session or authentication tokens from messages, nested metadata, arrays, and Error instances while preserving diagnostic context and error codes.
- Optional logger wiring on dashboard and operations seams emitting request completion/failure with request ids, webhook payment anomalies with request correlation, job completion/failure with job ids and kinds, and immediate notification failures without logging raw update bodies or personal data.
- Ticket tests with the logging harness covering JSON structure and levels, error-code preservation, maintenance diagnostics, sensitive-value redaction across keys and string patterns, and end-to-end dashboard, payment-anomaly, and job logging with no login or session token leakage.
- Committed `.env.example` documenting the complete environment contract with required variables, optional defaults, purposes, and placeholder secret values and no real credentials.
- Ticket contract tests at the `parseConfig` seam covering every required and defaulted environment variable, required-variable failures, defaults, positive whole-integer and `http`/`https` URL validation, secret non-echo, and a valid `.env.example` that parses with the documented defaults.
- Payment-gate queries for Deposit, Final Payment, and Revision Fee excluding refunded Payments by returning only applied unrefunded rows from `findApplied`, keeping refunded Payments visible on Order and Revision surfaces for audit and never deleting them, and freeing the applied-unrefunded slot so a replacement successful payment can be recorded and applied on a new Payment row.
- Refunded Revision Fee confirmation rejection with `REVISION_FEE_UNPAID`, keeping the request Submitted, fee unpaid, and Order Delivered, re-sending the existing fee payment message after commit as a best-effort immediate attempt while reusing the stored invoice, and allowing a replacement successful Revision Fee payment on the same request to be applied and then satisfy confirmation.
- Refund lifecycle separation preserving Order state when an applied Deposit or Final Payment is refunded, keeping cancellation independent of refunds so cancelling an Order refunds nothing automatically, and retaining applied, unattached, and refunded Payments on Manager Order detail and Revision surfaces.
- Customer payment actions for Deposit, Final Payment, and Revision Fee reusing the stored invoice or ensuring it once without duplicate invoices or Payment rows, and reusing the same Revision Fee invoice and message after a refund.
- Ticket tests with fakes covering refunded Payment gate exclusion for all three purposes and replacement slot reuse, `REVISION_FEE_UNPAID` with fee-message resend, re-payment after refund satisfying confirmation, Deposit and Final Payment refund state preservation, cancellation without refund, invoice reuse without duplicate rows, and audit visibility.
- Telegram Gateway `refundStarPayment` using Telegram user id and payment charge id with full-amount semantics and no partial-amount input, a bounded 10-second timeout, typed `TelegramError` carrying method, error code, retryability, and retry-after, bot-token redaction from logs and error text, and a recording fake gateway with queued success or error outcomes and a concurrency gate.
- Payments `refundPayment` and `getPaymentById` allowed only when `refunded_at` is empty, recording `refundedAt` on the same Payment row only after Telegram accepts, rejecting missing or already-refunded Payments, creating no separate refund entity, recording nothing on failed Telegram calls with typed `PAYMENT_REFUND_FAILED` mapped to Persian copy, and serializing concurrent or double-clicked attempts to at most one Telegram refund and one refunded marker.
- Manager Order detail refund form rendered only for unrefunded Payments and session- and CSRF-protected `POST /manager/payments/:paymentId/refund`, returning a 303 redirect to the Order detail page with a Persian flash so refresh does not repeat the refund, re-rendering Order detail with a Persian reason and no state change on guard or Telegram failure, and refusing unauthenticated or forged-CSRF requests without side effects.
- Refund lifecycle separation leaving Order and Revision states unchanged, including refunding a Deposit after Awaiting Acceptance, refunding a delivered Order's Final Payment, and refunding a paid Revision Fee on a Withdrawn request.
- Ticket tests with fakes covering Gateway refund arguments and typed errors, successful same-row timestamp, already-refunded rejection, failed call recording nothing, concurrency and double-click guard, dashboard refund control presence, session and CSRF protection, redirect and flash, Persian failure rendering, and unchanged lifecycle states.
- Payments read model through `paymentReadModel` and `PAYMENT_PURPOSE_LABELS`, exposing every Payment's Order and optional Revision Request references, purpose label `پیش‌پرداخت`، `تسویه`، or `هزینهٔ بازنگری`, positive whole-Star amount, Telegram user id, Telegram and provider charge ids, paid time, applied and refunded times, creation time, applied/unattached/refunded status, and an attention flag for unattached extras with no lifecycle or gate effect.
- Shared fake Payments repository invariants enforcing unique Telegram payment charge id, positive whole-Star amount, Revision Request reference iff purpose is `revision_fee`, at most one applied unrefunded Deposit or Final Payment per Order and purpose and one applied unrefunded Revision Fee per Revision Request, allowed unattached extras, same-row refund markers, and preservation of Payment facts after Order cancellation.
- Manager Order detail Payment list rendering every Order Payment with purpose label, Persian-digit whole-Star amount, Telegram user id, payment charge id, Jalali paid time in `Asia/Tehran`, applied/unattached/refunded Persian status, and a `نیازمند بررسی` attention flag for unattached Payments.
- Revision Fee payment state `بدون نیاز به پرداخت`، `پرداخت‌شده`، `بازپرداخت‌شده`، or `پرداخت‌نشده` shown for each Revision Request in the Manager revisions queue and Order detail from the Order's Payments read model, explaining blocked or allowed confirmation without Manager Console owning money rules.
- Ticket tests covering Payment read-model classification, purpose labels and Persian/Jalali formatting, repository invariants, duplicate charge id idempotency, late state-changed and amount/currency mismatch anomalies, unknown payload handling, and visibility of unattached Payments on Order detail and revision surfaces.
- Confirmed-scoped revision deadline marking: `Operations.handleJob` handles
  `revision.deadline_due` jobs through `Revisions.markDeadlineMissed`, persisting
  `deadline_missed_at` at the execution Clock time only when the Revision Request is still
  Confirmed, unmarked, and at or after its four-day turnaround deadline, with no status, Order,
  Payment, or outbound message changes and no automatic rejection, cancellation, refund, or
  notice, and with Fulfilled, Withdrawn, or Submitted requests receiving no marker.
- Revision deadline retry handling that retries transient marking failures with one-minute backoff
  up to five attempts, leaves the marker unset on exhaustion, and re-evaluates the Confirmed guard
  at execution time so a request fulfilled before a retry gets no missed marker.
- Revisions queue and Order detail overdue visibility for Confirmed Revision Requests through
  `isRevisionOverdue`, showing `مهلت بازنگری گذشته` when the Clock is strictly past
  `turnaround_deadline_at` or when `deadline_missed_at` is persisted, keeping the exact deadline
  instant not overdue and showing overdue Revisions for Manager judgment.
- Revision fulfilment multipart `package` upload on an In Revision Order through the existing
  Manager Order detail form and `POST /manager/orders/:orderId/deliverable` route, reusing the
  same validation, 50 MB limit, serialized temporary streaming, Telegram relay, cleanup, and
  metadata rules as the first Deliverable with no durable raw package bytes on the VPS.
- Single-transaction revision fulfilment requiring a Confirmed Revision Request: registers an
  append-only Deliverable version numbered maximum + 1 linked to the request, marks it delivered,
  fulfils the request with `fulfilledAt`, moves the Order In Revision → Delivered through guarded
  `Orders.completeRevision`, and enqueues `telegram.send_document` with dedupe key
  `deliver:<orderId>:<version>`, rolling back version, request, Order, and job together on any
  failure.
- Old Deliverable versions retained unchanged and the first released Deliverable time kept as the
  earliest delivered timestamp so the Revision Window anchor never moves after revision
  fulfilment, with a later request past the original window still requiring the fee.
- Stale or illegal revision uploads rejected with `INVALID_STATE_TRANSITION` or
  `REVISION_NOT_EDITABLE` and Persian copy, creating no version or job, validation and relay
  failures re-rendered with Persian errors and no state change, and successful posts answered with
  a 303 redirect and Persian flash.
- Manager revisions queue at `GET /manager/revisions` listing Submitted and Confirmed Revision
  Requests with Order links, text and `.docx` content indicators, fee state, registration time,
  and Persian-digit turnaround information, plus Revision Request rows on Order detail with text,
  `.docx` metadata, charge kind, and Persian status labels `ثبت‌شده`, `تأییدشده`,
  `انجام‌شده`, and `پس‌گرفته‌شده`.
- Session- and CSRF-protected `POST /manager/revisions/:revisionId/confirm` form with Persian
  errors, 303 redirect-after-post with a Persian flash, stale-status and missing-request
  explanations with no side effects, and `REVISION_FEE_UNPAID` rejection when the fee is unpaid.
- Single-transaction Revision confirmation that re-evaluates free eligibility against the Clock,
  inclusive Revision Window end, and unspent Free Revision Entitlement; the free path spends the
  entitlement conditionally, sets `chargeKind` `free`, Confirmed status, confirmation time, and
  four-day turnaround deadline, moves the Order Delivered → In Revision through guarded
  `Orders.enterRevision`, and schedules `revision.deadline_due` with dedupe key
  `revision:<requestId>:deadline`; concurrent confirmations spend and transition only once.
- Fee-path Revision confirmation that switches late, entitlement-spent, or already fee-required
  requests to `feeRequired: true`, ensures the Revision Fee invoice and payment message, requires
  an applied unrefunded Revision Fee Payment, commits fee setup before reporting
  `REVISION_FEE_UNPAID` with the request Submitted and Order Delivered, and succeeds after payment
  with `chargeKind` `fee`, Confirmed status, confirmation and turnaround timestamps, Order
  Delivered → In Revision, and deadline job atomically; refunded fees do not satisfy the gate.
- In Revision Orders excluded from the Customer's Active Order slot so a new Order can be started
  while the revision is active, including confirming a Delivered Order into In Revision alongside
  an existing new Order.
- Idempotent successful payment observations for `revision_fee` invoices that deduplicate by
  Telegram payment charge id so repeated charges return the existing Payment with no new Payment,
  applied marker, reply, or state change.
- Revision Fee settlement for a Submitted fee-required Revision Request whose payment matches the
  stored 100-Star invoice amount in `XTR` and has no applied unrefunded Revision Fee Payment:
  one transaction records the `revision_fee` Payment with request/Order references, Telegram
  identifiers, payer Telegram user id, and paid time, marks it applied, and sends a post-commit
  Persian reply that the fee is recorded and the request awaits Manager confirmation.
- Unattached Revision Fee Payment recording with anomaly logging for Confirmed, Fulfilled, and
  Withdrawn requests, `feeRequired` false, mismatched observed amount or currency, and
  already fee-applied requests, with no Revision Request, Order, or job changes; missing, null, or
  foreign Revision Request targets and unknown invoice payloads are logged and ignored without a
  Payment.
- Paid Revision Fee preservation on withdrawal as recorded and unrefunded for separate Manager
  refund with charge replay as a no-op, exclusion of refunded fees from applied unrefunded checks
  so a replacement payment can settle, and rollback of the Payment and applied marker on failure
  with successful settlement on redelivery.
- Revision Fee pre-checkout validation for `revision_fee` invoices that approves payment only
  for an existing invoice whose querying Telegram user and chat both belong to the invoice
  Order's Customer, with exact 100-Star amount and stored invoice amount, `XTR` currency, a
  Submitted Revision Request with `feeRequired` true, and no applied unrefunded Revision Fee
  Payment for that request, leaving Order, Revision Request, Payment, invoice, and job state
  unchanged across repeated queries.
- Purpose-specific Persian pre-checkout rejections naming the Revision Fee for unknown or missing
  invoice payloads, wrong owner, wrong amount including non-100-Star stored invoices, wrong
  currency, non-Submitted request states including Confirmed, Fulfilled, and Withdrawn,
  `feeRequired` false, and an already applied unrefunded Revision Fee Payment.
- Revision Fee invoice ensured in the submission transaction for fee-required Submitted Revision
  Requests with 100 Stars, `XTR`, request/Order linkage, a unique `os:invoice:<invoiceId>`
  payload, one `createInvoiceLink` call when missing, reuse of an existing request invoice, and
  rollback of the Submitted request and jobs when link creation fails; free-eligible submissions
  get no invoice or pay action.
- Durable Revision Fee payment message job scheduled on submission with dedupe key
  `invoice:<invoiceId>:send` carrying the stored invoice link and Persian copy, attempted
  immediately after commit with failed delivery left as a retryable job.
- My Orders and bot-reply `پرداخت هزینه بازنگری` action for fee-required Submitted Revision
  Requests that reuses or ensures the invoice and resends the stored payment message through the
  deduped job without duplicating invoices, across repeated actions and edits while preserving
  request, invoice, payload, link, and payment linkage.
- Stale `revision:pay` actions on non-Submitted requests, requests no longer requiring a fee, or
  requests with an applied unrefunded Revision Fee Payment reply with Persian explanations and no
  state, invoice, or job changes.
- Revisions module Submitted Revision Request lifecycle: intake accepts free text up to 4096
  characters, one non-empty `.docx`, or both; rejects empty content and over-limit text with
  Persian copy suggesting `.docx` and invalid documents with `DOCX_INVALID`; stores Telegram
  file id, unique file id, file name, size, and update time; submits only on Delivered Orders and
  enforces one active Submitted or Confirmed request per Order with `REVISION_ACTIVE_EXISTS`;
  edits Submitted content while keeping at least one part and preserving fee and invoice/payment
  linkage; withdraws with `withdrawnAt` freeing the slot; and rejects other statuses with
  `REVISION_NOT_EDITABLE`.
- Fee eligibility computed at submission as free only at or before `firstDeliveredAt + 30 × 24h`
  with an unspent Free Revision Entitlement, anchored to the earliest delivered Deliverable time
  without moving for later versions, treating the exact window end as inside, falling back to
  fee-required when no first delivered time exists, and never spending the entitlement during
  submission, editing, or withdrawal.
- My Orders `درخواست بازنگری` action for Delivered Orders with no active request that sets the
  `revision_intake` step and prompts for text or `.docx`, replaced by `ویرایش درخواست بازنگری`
  and `پس گرفتن درخواست` actions while Submitted, with fee status in the bot reply and Order
  detail, intake messages creating or replacing the Submitted request, and stale intake messages
  and callbacks answering with Persian copy and no side effects.
- Durable `telegram.send_document` forward jobs for each received or replaced revision `.docx`
  to the Manager chat with dedupe key `revision:<requestId>:docx:<fileUniqueId>`, sending the
  stored Telegram file reference without server-side download, deduping retries per unique file
  id, forwarding replacement files under a new key, and leaving failures durable and retryable.
- Replacement upload while Awaiting Final Payment through `Operations.uploadDeliverable`, which
  rejects missing Orders with `ORDER_NOT_FOUND` and stale states outside In Progress and Awaiting
  Final Payment with `INVALID_STATE_TRANSITION` before registering anything, and appends only the
  next unreleased Deliverable version (max + 1, `deliveredAt: null`) for Awaiting Final Payment
  Orders while preserving older versions and leaving Order state, Deadline, Final Payment invoice,
  and ready notices unchanged, with failed, oversized, and Telegram-failed replacements inserting
  no version and cleaning temporary bytes.
- Manager Order detail multipart `package` upload form and upload route available for both In
  Progress and Awaiting Final Payment Orders, expanding the wrong-state Persian copy to cover both
  allowed states, rejecting stale HTTP uploads with `INVALID_STATE_TRANSITION` before temporary
  writes and again inside the upload lock, and keeping unique Order/version and Revision Request
  constraints, sequential concurrent replacement numbering, latest-replacement release and stored
  reference delivery, maximum-version current selection, and earliest-delivered-timestamp anchor
  verified.
- `telegram.send_document` delivery job that resolves the stored Deliverable version metadata
  from its payload, sends the package through the Telegram Gateway `sendDocument` file-reference
  variant to the Customer chat without reading or storing package bytes on the VPS, uses dedupe key
  `deliver:<orderId>:<version>`, retries up to eight attempts with exponential backoff from five
  seconds capped at one hour while honoring Telegram 429 retry-after, marks done only after
  success, and leaves permanent failures as visible failed jobs with `last_error`.
- My Orders `دریافت فایل‌ها` action for a Delivered Order with a released Deliverable that enqueues
  delivery of the current released version under the shared dedupe key, while Awaiting Final
  Payment replies with a `PAYMENT_REQUIRED` Persian explanation, other non-Delivered states receive
  stale-action Persian copy, missing released versions are refused without side effects, and
  unreleased Deliverables are never sent.
- Idempotent Final Payment settlement on `successful_payment` deduplicating by Telegram payment
  charge id so repeated observations return the existing Payment with no new Payment, applied
  marker, version release, or job, and recording new off-pathway payments unattached.
- Single-transaction Final Payment release that, for a matching `XTR` amount on an Awaiting Final
  Payment Order with no applied unrefunded Final Payment, marks the Payment applied, calls guarded
  `Orders.recordFinalPayment` to move to Delivered, marks the latest Deliverable version delivered
  at the settlement instant, and enqueues `telegram.send_document` with dedupe key
  `deliver:<orderId>:<version>`, rolling back all state and jobs on failure.
- Final Payment observations for Orders that no longer accept payment, already applied Final
  Payments, or amount/currency mismatches recorded unattached with no lifecycle effect and logged
  as anomalies, while payloads matching no invoice are logged and ignored.
- Final Payment pre-checkout validation approving only an existing invoice whose querying
  Telegram user and querying chat both belong to the invoice Order's Customer, with exact
  whole-Star amount, `XTR` currency, an Awaiting Final Payment Order, and no applied unrefunded
  Final Payment, and rejecting every violation with a Persian reason and no state change.
- Purpose-specific already-paid pre-checkout rejection naming `تسویه` for Final Payment and
  `پیش‌پرداخت` for Deposit, while cancelled Orders make their pending Final Payment invoices
  unpayable and repeated queries stay consistent.
- Final Payment invoice creation on first upload through a shared Payments `ensureInvoice`
  helper with unique per-Order/purpose storage, frozen Final Payment half in whole Stars,
  `XTR` currency, unique `os:invoice:<invoiceId>` payload, one `createInvoiceLink` call when
  missing, and reuse of the existing invoice on repeats.
- Atomic first-upload transaction registering the Deliverable version, moving the Order to
  Awaiting Final Payment, ensuring the Final Payment invoice, and enqueuing the ready notice
  job with dedupe key `order:<orderId>:ready` at the current time, rolling back all changes on
  failure.
- Notifications module owning Persian ready-notice wording `پروپوزال شما آماده است!`, the
  `پرداخت تسویه` URL action pointing at the stored Final Payment invoice link, the Final
  Payment payment message, and Persian digit rendering.
- Immediate post-commit ready-notice attempt with failures logged and swallowed so the durable
  retryable job remains, deduplicated on repeated triggers, plus `handleJob` dispatch for due
  `telegram.send_message` jobs.
- My Orders `پرداخت تسویه` action offered only for Awaiting Final Payment Orders that reuses or
  creates the Final Payment invoice and resends the payment message as a durable job, while
  stale actions receive a Persian explanation with no state change.
- Manager package upload at `POST /manager/orders/:orderId/deliverable` from the In Progress Order
  detail page's multipart `package` form, requiring the Manager session and CSRF token,
  streaming to a unique random file under `TEMP_DIR` with a 50 MB cap, serializing one upload
  per process, cleaning stale temporary files at startup and every request's bytes on success or
  failure, and rejecting oversize uploads with `PACKAGE_TOO_LARGE` and Persian copy.
- Deliverables module with central-directory-only `proposal.zip` validation requiring exact root
  `proposal.pdf`, `proposal.docx`, `slides.pdf`, and `slides.html` entries while ignoring extra
  entries, rejecting unreadable/encrypted/wrong-shape archives with `PACKAGE_INVALID` and Persian
  messages, and relaying valid files through Telegram `sendDocument` to
  `TELEGRAM_DELIVERY_CHAT_ID` with recorded chat, message, file, unique file, name, size, and
  upload metadata and no durable raw bytes on the VPS.
- Append-only per-Order Deliverable versions starting at 1 with unique Order/version and unique
  Revision Request association when present, `deliveredAt` left null on upload, and latest
  version and first delivered time queries.
- Guarded `Orders.attachReadyDeliverable`, `Operations.uploadDeliverable`, and the upload form
  route that register version 1 and move the Order In Progress → Awaiting Final Payment with
  `readyAt` in one transaction, reject illegal states with `INVALID_STATE_TRANSITION` and no
  version, and respond with a 303 redirect and Persian flash on success or re-rendered Persian
  errors with no state change on failure.
- `order.deadline_due` scheduling with `maxAttempts: 5` and `backoffMs: 60_000` carried on the job alongside the `order:<orderId>:deadline` dedupe key and `{ orderId }` payload, so repeated acceptance cannot create duplicate Deadline jobs and failed runs retry with one-minute backoff up to five attempts.
- Idempotent `Operations.handleDeadlineDue` and `Orders.markDeadlineMissed` recording `deadlineMissedAt` at the observed Clock time only when the Order is In Progress or Awaiting Final Payment, a Deadline exists, and now is at or after it; future, Delivered, In Revision, Cancelled, and already-marked Orders are no-ops, no state, Payment, refund, job, or Customer notification changes, and concurrent transitions are rejected through `updateIfState`.
- Manager Orders list and detail overdue visibility through `isOrderOverdue`, showing `مهلت گذشته` just after the Deadline for In Progress and Awaiting Final Payment Orders but not just before or exactly at it, while a persisted missed-Deadline marker stays visible after later lifecycle changes.
- Manager Order cancellation at `POST /manager/orders/:orderId/cancel` from the detail page's
  `لغو سفارش` action, offered only in Manager-cancellable states, requiring the Manager session
  and CSRF token, returning a 303 redirect with a Persian flash message on success,
  re-rendering the detail page with a Persian guard reason on failure, and rejecting stale or
  repeated submissions without change.
- Actor-aware `Orders.cancel` matrix allowing Customer cancellation only in Draft and Manager
  cancellation in Draft, Awaiting Acceptance, In Progress, and Awaiting Final Payment, rejecting
  Delivered, In Revision, and Cancelled with `INVALID_STATE_TRANSITION`, recording
  `cancelledAt`, moving the Order to Cancelled, and rejecting concurrent transitions through
  `updateIfState` while leaving Payments untouched.
- Single-transaction Manager cancellation that also clears the chat's draft reference, releasing
  the Active Order slot for a new Order and rolling back both changes on failure.
- Purpose-aware pre-checkout validation accepting Deposit only for a complete Draft and Final
  Payment only for Awaiting Final Payment Orders, so cancelled Orders reject payment with a
  Persian reason, and matching applied Payments by the invoice's purpose.
- Manager Order acceptance at `POST /manager/orders/:orderId/accept` from the detail page's
  `پذیرش سفارش` action, offered only in Awaiting Acceptance, requiring the Manager session and CSRF
  token, returning a 303 redirect with a Persian flash message on success or re-rendering the
  detail page with the mapped Persian guard reason; repeated or stale submissions are rejected
  without side effects.
- Guarded `Orders.accept` that succeeds only from Awaiting Acceptance, records `acceptedAt` from
  the injected Clock, sets `deadlineAt` to seven whole 24-hour periods later or three for a Rush
  Order once and never recomputed, moves the Order to In Progress, locks the Title with
  `TITLE_LOCKED` on later edits, and rejects other source states with `INVALID_STATE_TRANSITION`.
- Single-transaction acceptance scheduling of an `order.deadline_due` job with dedupe key
  `order:<orderId>:deadline` at `deadlineAt`, with rollback of acceptance and the job on failure
  and a single acceptance and job under repeated or concurrent submissions.
- Manager Orders list at `GET /manager/orders` that requires a valid session, shows each Order's
  Persian state label, Jalali Deadline in `Asia/Tehran` with Persian digits, overdue marker, and
  Payment summary from `Payments`, and offers awaiting-acceptance, active, delivered, and
  cancelled filters plus links to Order detail.
- Manager Order detail page at `GET /manager/orders/:orderId` showing Customer phone, University,
  Degree and Major Persian labels, Title, Rush choice, quote total, Deposit, and Final Payment in
  Persian digits, state, dates, Deadline, and Deposit Payment facts, with a Persian not-found page
  for unknown Order ids; Customer-provided values are HTML escaped and the dashboard reads only
  through the Orders and Payments interfaces.
- `Orders.list` filtering with the added `OrdersRepository.listAll` seam and `isOrderOverdue`,
  which marks In Progress and Awaiting Final Payment Orders overdue when the Clock passes their
  Deadline and honors a recorded missed-Deadline marker regardless of state.
- Login link verification at `GET /manager/login/verify?token=...` that atomically consumes an
  unexpired unused challenge, rejects unknown, expired, or replayed tokens with a Persian
  `AUTH_INVALID` error and no cookie or session, and on success creates a session storing only the
  SHA-256 hash of a random 32-byte base64url token with a random CSRF token and a seven-day expiry
  from `SESSION_TTL_SECONDS` (default 604800), sets `os_manager_session` with `HttpOnly`,
  `Secure`, `SameSite=Lax`, `Path=/`, and `Max-Age`, and redirects to `/manager/orders`.
- Session-gated `/manager` dashboard routes that hash the cookie token, redirect missing, unknown,
  or expired sessions to the login page without exposing data, serve a protected Persian RTL
  `سفارش‌ها` placeholder with escaped HTML, and send no-referrer, nosniff, frame-denial, and
  restrictive CSP headers.
- Constant-time CSRF validation of `csrf_token` on dashboard POSTs and `POST /manager/logout` that
  deletes only the presented session, clears the cookie, and redirects to the login page with a
  short-lived Persian flash cookie.
- Manager login page at `GET /manager/login` with a Persian RTL `ارسال لینک ورود` form posting
  to `POST /manager/login/request`, reachable without a Manager session. Each request creates a
  single-use login challenge storing only the SHA-256 hash of a random 32-byte base64url token with
  a ten-minute expiry configurable through `LOGIN_CHALLENGE_TTL_SECONDS` (default 600), and sends
  the `DASHBOARD_BASE_URL` verification link with the URL-encoded token through the Telegram
  Gateway only to `TELEGRAM_MANAGER_CHAT_ID`; a Telegram failure renders a Persian error and sets
  no cookie or session.
- In-memory per-client-IP login rate limiting of five requests per ten minutes, rejecting a sixth
  with a Persian message and creating no challenge or Telegram message, plus boot-time validation
  of required login configuration such as `TELEGRAM_MANAGER_CHAT_ID` and `DASHBOARD_BASE_URL`.
- Shop entry `فروشگاه` offering the single version 1 Service `نگارش پروپوزال`, with the Proposal
  Writing declaration and `decl:accept` callback that creates the Draft Order only after acceptance.
- Draft intake for University, Degree, Major, Title, and the explicit Rush choice, with the exact
  Persian prompts, Degree-dependent Major buttons, stored catalogue codes, and `INVALID_INPUT`
  validation (University at most 200 characters, Title at most 500 characters).
- Pricing as the single owner of the quote: 800 Stars for `دکتری حرفه‌ای`, 1000 Stars for
  `دکتری تخصصی بالینی`, a 150 Star Rush surcharge, and equal whole-Star Deposit and Final Payment.
  The quote freezes on the Draft once Degree, Major, Title, and Rush are present and is displayed in
  Persian digits.
- Partial intake values stored on the Draft Order so a restart resumes at the first missing field,
  with conversation state holding only the step and draft reference.
- Active Order slot enforcement for Draft, Awaiting Acceptance, In Progress, and Awaiting Final
  Payment Orders, leaving Delivered, In Revision, and Cancelled free.
- Deposit invoice creation through the Telegram Gateway for a complete Draft, with frozen
  Deposit amount, `XTR` currency, unique `os:invoice:<invoiceId>` payload, and the invoice recorded
  only after a link is returned; repeat requests reuse the stored invoice without calling
  `createInvoiceLink` again.
- Payment message with a URL button pointing at the stored Deposit invoice link, and
  `ORDER_INCOMPLETE` rejection with a Persian reason and no invoice for an incomplete Draft.
- Pre-checkout answer validating invoice existence, Customer ownership, `XTR` currency, matching
  amount, complete Draft state, and no applied unrefunded Deposit, rejecting each violation with
  `ok=false` and a Persian reason while changing no Order, Payment, or invoice state.
- Idempotent Deposit settlement on `successful_payment`: a matching complete Draft records and
  applies the Payment, advances the Order to Awaiting Acceptance, and enqueues the Customer
  confirmation in one transaction; a repeated charge id returns the existing Payment as a no-op,
  and any failure rolls back all three changes.
- Unsettleable successful payments (amount or currency mismatch, non-payable Order, or an already
  applied unrefunded Deposit) are recorded unattached for the Order and purpose, logged as an
  anomaly, and leave the Order unchanged; a payload matching no invoice is logged and ignored, and
  applied unrefunded Payments stay unique per Order and purpose while extra Payments are allowed.
- My Orders list `سفارش‌های من` showing all and only the verified Customer's Orders with exact
  Persian state labels, Orders queries, and an Order detail view with state, stored intake fields,
  frozen amounts in Persian digits, and `ادامهٔ سفارش` and `لغو پیش‌نویس` actions only for a Draft;
  unverified chats, unknown Orders, and other Customers' Orders are rejected with a Persian
  explanation and no side effect.
- Draft resume at the first missing University, Degree, Major, Title, or Rush field on the Order,
  ignoring a stale persisted conversation step, so completed answers survive a restart.
- Guarded Draft cancellation that sets `cancelledAt`, preserves Draft details, frees the Active
  Order slot, and clears the conversation draft reference in the same transaction; stale, repeated,
  or foreign cancel callbacks leave Order and conversation unchanged with a Persian explanation.
- Menu handling that intercepts `/start`, `فروشگاه`, and `سفارش‌های من` before intake, keeping
  the main menu available mid-intake without storing labels as answers and showing the menu on
  `/start` without deleting a Draft.
- Title editing from Order detail with `ویرایش عنوان` while the Order is Draft or Awaiting
  Acceptance, validating a non-empty Title of at most 500 characters through `Orders.updateTitle`,
  saving the change, rejecting invalid input with `INVALID_INPUT`, and hiding the action and
  rejecting stale saves with `TITLE_LOCKED` once the Order is locked.
- Deposit payment resend from Order detail with `پرداخت پیش‌پرداخت` for a complete Draft, reusing
  the stored Deposit invoice link or creating the invoice once if missing, and rejecting an
  incomplete Draft with `ORDER_INCOMPLETE` and a Persian reason; stale action callbacks reply with
  a Persian explanation and change no Order, Payment, invoice, or conversation state.
- Host/ops daily backup script `ops/backup.sh` using fail-fast `set -euo pipefail`, a `mktemp` staging dump published to `BACKUP_DIR` outside the `pgdata` volume only on `pg_dump -Fc` success, separate `open-science-secrets-*.env` backup of `.env` with mode `600` artifacts, 14-day mtime retention pruning, and loud non-zero failure leaving no dump on error.
- Daily freshness check `ops/check-backup.sh` failing loudly when the backup directory is missing, no dump exists, or the newest dump is older than 24 hours, plus operator runbook documentation of the daily systemd timer or cron schedule, custom-format `pg_dump` outside `pgdata`, separate secrets backup, restore steps stopping `app`, recreating a fresh database with `pg_restore`, applying migrations, starting `app`, and verifying login, webhook secret rejection/acceptance, and the dashboard list, and recovery expectations for RPO ≤ 24 hours, RTO under 1 hour for a small shop, Telegram destination-chat message durability never deleted, and no temporary-file backup.
- Ticket tests with a fake `docker` shim and temporary backup directory covering custom-format off-volume backup, secret separation and non-inclusion in dumps, loud failed-backup behavior with no leftover dump, 14-day retention, freshness check success and stale/missing failure, and documented timer, restore procedure, and recovery expectations.
- Release, rollback, daily operations, and incident runbook in `README.md` documenting deployment prerequisites, backup/build/one-off-migration/app-recreate release flow with manual login, webhook-info, and scheduler-tick smoke checks, previous-image and backup-restore rollback, daily backup freshness, container health, redacted failed-job and webhook-5xx review, dashboard overdue inbox without Manager Telegram event alerts, and incident actions for login links, failed jobs, payment message and Deliverable re-sends, corrected version re-upload, explicit refund, paired bot token and webhook secret rotation with webhook re-registration, and session revocation, plus the single-VPS recovery model and redaction guidance.
- Login-link Telegram messages now disable link previews so Telegram's server-side preview fetch cannot consume the single-use login challenge before the Manager clicks it.
- Immutable Pricing versions and upgrade preservation: forward-only migration `0002_price_versions.sql` creating append-only `price_versions` and singleton `price_current` with one seeded version 1 (800/1000/150/100 Stars, UTC instant, no Manager chat or form ID), aborting on inconsistent legacy quote splits or invoice obligations before backfilling `quote_version`/100-Star `fee_version`, replacing legacy Order quote constraints with complete-quartet and Draft/Cancelled rules, and adding paired conversation offer fields plus immutable Revision fee assessment constraints.
- Manager price publication dashboard at `GET` and session/CSRF-protected `POST /manager/prices` linked as `قیمت‌ها`, with four labeled `ستاره` text fields on numeric keyboards, ungrouped Persian digits, a fresh form UUID, newest-first history with publisher or `راه‌اندازی اولیه` and Jalali Tehran times, 303 saved-version feedback separate from the current version, and persistent field errors for extra, duplicate, missing, malformed, or non-digit input. Pricing normalizes mixed Persian, Arabic-Indic, and ASCII digits, rejects overflow and invalid base/surcharge/fee rules, accepts zero surcharge and fee 125, validates each standard and Rush half plus the entire Revision Fee against gateway-recorded inclusive ordinary XTR limits (1–10,000 Stars) with no network calls, and atomically locks the pointer `FOR UPDATE` before replay checks, returning original versions for matching actor/form/values, rejecting conflicts, appending complete dated versions with Manager chat ID and form UUID while advancing the pointer, failing closed with `PRICING_UNAVAILABLE` when the pointer is missing, and leaving Orders or Revision Requests unlocked.
- Safely paged price publication history below the current editor: prior versions appear newest first with version, all four amounts, publisher or `راه‌اندازی اولیه`, and Jalali Tehran time in Persian digits, paged with an exclusive `before` version cursor so a publication between pages neither repeats nor skips older rows, while every page keeps the current-price form prefill with a fresh form UUID. After an uncertain save response the dashboard reloads current prices and history without automatic retry under a new UUID, and re-entering historical amounts on a fresh form appends a new publication leaving all earlier versions unchanged.
- Durable Deposit invoice recovery: `chooseRush` commits the Rush choice, conversation step, and one `invoice.ensure` job under stable key `invoice:<purpose>:<targetId>:ensure` with a stable invoice UUID and `os:invoice:<invoiceId>` payload in one transaction and attempts immediately only after commit, rolling back Draft, job, and external call on failure. Workers reuse existing invoices, read frozen Deposit amounts and complete-Draft eligibility through Orders without live Pricing, request `XTR` links outside the transaction, recheck under lock, atomically insert or read the unique winning invoice per purpose and target, and schedule a payment message carrying an `invoiceCheck` descriptor that suppresses obsolete sends after cancellation or settlement. Pending requests coalesce on one job with eight attempts, five-second exponential backoff honoring Telegram `retry_after`, failed-job revival for explicit retry under the same key, and fresh message keys for deliberate Order-detail resends without duplicate invoices.
- Customer Rush choice binding with versioned offers: after Title intake `askRushOffer` commits a fresh offer UUID and the current Pricing version with the `rush` step for the chat and Draft, sends the Persian `عادی` / `عجله دارم` prompt with both totals in Persian digits, and puts `rush:<offerId>:no` / `rush:<offerId>:yes` on the buttons. `chooseRush` locks the phone-identified Customer's conversation, requires the matching offer id, version, step, and owned complete unquoted Draft, and rejects legacy, foreign, incomplete, or superseded choices with Persian copy and no Draft mutation while resume replaces legacy prompts with fresh offers. `Pricing.bind` locks the `price_current` pointer `FOR SHARE`, reloads the shown immutable version, compares only the displayed Standard and Rush pair, binds the latest version on a match, and returns `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`) without fallback when the pointer is missing. A pair change commits a replacement offer and both totals with `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` and leaves Rush, quote, and invoice work unset. Otherwise one transaction freezes the explicit choice, current version, total, and equal positive halves, clears the offer, advances to the quote step, shows the split, and schedules one Deposit `invoice.ensure` obligation, including zero surcharge; conversation, Draft, and pointer locking with optional adapter lock seams and a process-local per-Order mutex keeps racing chats to one binding and one Deposit obligation, while quoted Drafts resume and edit Titles without live Pricing.
- Final Payment action at first readiness: `uploadDeliverable` commits one durable `invoice.ensure` job under `invoice:final_payment:<orderId>:ensure` with the eight-attempt five-second policy and attempts it only after commit, so link or invoice-insert failure keeps the version, Awaiting Final Payment readiness, and pending recovery work while the upload still rejects. Workers read the Order's frozen `finalPaymentStars` and eligibility without live Pricing, reuse an existing invoice or create one unique `XTR` invoice for its `os:invoice:<invoiceId>` payload under lock, and schedule one combined first message carrying `پروپوزال شما آماده است!`, the frozen amount, and the `پرداخت تسویه` `url` button under `order:<orderId>:ready`, with no separate early notice. Final Payment payment-message jobs carry an `invoiceCheck` descriptor rechecked before sending so cancellation or settlement suppresses obsolete notices and leaves no losing link from racing workers. Replacement uploads while Awaiting Final Payment append the next unreleased version and return before readiness work, creating no new obligation or notice. My Orders deliberate retries schedule the same stable ensure key with a fresh message key and no ready notice to recover missing work or resend the winning link without a duplicate invoice, and settlement releases only the latest Deliverable.
- Revision Fee assessment frozen at first chargeable submission or confirmation: free-eligible submissions store `fee_required` false with null amount and version and never read Pricing through edits, time passing, or free confirmation, while at exactly 30 × 24 hours an unspent Free Revision Entitlement still confirms free and spends the entitlement. Chargeable assessment takes `FOR SHARE` on the Pricing pointer and reads the returned version separately, freezes `feeStars` and `feeVersion` together, and fails closed with `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`) without committing a new request or work when the pointer is missing.
- Conversation → Order → Revision Request locking on revision intake and confirmation through optional conversation, Order, and Revision Request `FOR UPDATE` seams that preserve earlier ticket fakes, so concurrent edits, withdrawal, confirmation, and deadline marking serialize without changing the existing binding lock order.
- Durable Revision Fee `invoice.ensure` committed with the frozen assessment under request-keyed dedupe `invoice:revision_fee:<requestId>:ensure` and attempted only after commit, replacing synchronous link creation and link-failure rollback. Workers read the frozen request fee without live Pricing, reuse the winning request invoice on retry, schedule the payment message with the frozen amount in Persian digits and URL button, and suppress obsolete payment-message jobs after withdrawal or settlement through an `invoiceCheck` descriptor. The `revision:pay` action uses the same ensure key.
- Frozen Revision Fee paid confirmation gate requiring an applied unrefunded Payment whose amount matches the request's frozen `feeStars`, otherwise committing the assessment and invoice work, attempting the payment message best-effort after commit, and returning `REVISION_FEE_UNPAID` (`هزینهٔ بازنگری هنوز پرداخت نشده است.`) with the request Submitted and Order Delivered. A matching payment confirms the request, starts the four-day turnaround deadline, moves the Order to In Revision, and schedules `revision.deadline_due`; pre-checkout and settlement validate the positive frozen fee against both the stored invoice and observed total instead of a fixed 100-Star constant, and a new chargeable request after withdrawal or fulfilment assesses the current price.
- Ticket tests with a deterministic Clock, frozen pointer, fake-runner, dashboard, and webhook harness covering 125-Star assessment on submission and confirmation paths including just beyond the window, preserved 125 through edits, lost link, blocked confirmation, restart, refund, and repayment without a Pricing pointer, obsolete payment-message suppression, 135-Star pricing for new requests after withdrawal or fulfilment, and rollback of scheduling or missing-pointer failures.
- Pre-checkout and settlement validation against frozen obligations through Orders and Revisions without reading current Pricing: verifies the payer's Telegram user and chat both belong to the invoice Order's Customer, the purpose and target match Order or Revision Request lifecycle, no applied unrefunded Payment exists, currency is XTR, and observed, invoiced, and frozen amounts agree. Invalid pre-checkout answers with Persian copy and no mutation, settlement rechecks after approval, and unknown payloads are logged and ignored without creating a Payment.
- Known invoice mismatched, extra, foreign, cancelled, withdrawn, or cross-order successful charges are recorded once by Telegram payment charge id, left unattached, logged as anomalies, and surfaced on Manager Order detail with `نیازمند بررسی` for review, while replaying the same charge is a no-op. Valid Deposit, Final Payment, and Revision Fee settlements retain their effects exactly once, preserve same-row refunds, lifecycle separation, and repayment gates, and keep Final Payment Deliverable release and document sending unchanged.
- Ticket tests with webhook and Manager detail coverage across Deposit, Final Payment, and Revision Fee for mismatched observed, invoiced, frozen, and currency amounts, payer or chat ownership changes after approval, cancellation and withdrawal before late charges, two approved charges with refund and replacement repayment, unknown payloads, and cross-Order Revision Fee targets, asserting Gateway answers, durable Payment state, and absence of unintended transitions or release.
- Pricing release checks in `README.md` extending the operator runbook with prerequisites, verified ordinary XTR invoice bounds of 1 to 10,000 Stars and the Telegram `createInvoiceLink` source beside the adapter, PostgreSQL backup, writer shutdown, one-off migration, failure stop conditions, compatible rollback, manual checks on a disposable PostgreSQL copy rather than an automated SQL suite, rehearsal of Ticket 01 good and inconsistent legacy cases with inconsistent data aborting without changing obligations and fresh offers replacing legacy Rush buttons, competing sessions holding binding through a save while reversing lock acquisition order to observe a single committed version and no mixed amounts, racing two saves and replaying an earlier UUID for last commit wins, original-publication replay without moving the pointer and unchanged existing quotes and fees, and restart/restore verification of the singleton pointer, complete history, frozen references, splits, fees and pending invoice recovery without reseeding, with expected results and halting writes and restoring the backup if checks fail before reopening writes.
- Five-Degree price editor and paged history at `GET`/`POST /manager/prices` in spec-09 order (دکتری فوق تخصصی بالینی، دکتری تخصصی بالینی، دکتری حرفه‌ای، PhD، کارشناسی ارشد) with Persian labels, named `_base` text inputs and explicit `_enabled` `0`/`1` radios, fresh-install version 1 at 1,000 / 900 / 800 / 800 / 700 Stars with all enabled, surcharge 150, and fee 100, atomic twelve-value publication with expanded-shape validation including paused Degrees, and history rows that show missing legacy bases/switches as `در دسترس نیست` rather than zero or disabled while the editor always prefills from current prices with a fresh form UUID.
- Optional expanded `PriceVersion`/`PriceList` five-Degree shape with `isExpandedPriceList`, `validateExpandedPriceList`, and PostgreSQL nullable-column mapping, plus forward-only migration `src/db/migrations/0003_five_degree_pricing.sql` that preserves two-Degree rows, columns, Quotes, fees, and frozen references, verifies pre-versioned links, rejects partial expanded shapes with a CHECK and insert trigger, locks `price_current` `FOR UPDATE`, and appends one complete expanded publication retaining existing bases, surcharge, and fee with 1,000 / 800 / 700 for subspecialty / PhD / masters, all five enabled, and null Manager and form UUID; runtime still never seeds and fails closed with `PRICING_UNAVAILABLE`.
- Ticket tests (`tests/tdd/spec-09-ticket-01-harness.ts` and `spec-09-ticket-01-test-01..04.ts`) covering fresh-install editor access/order/rates/radios, unavailable legacy fields versus paused Degrees with paging and unchanged editor defaults, migration-row preservation, runtime non-seeding, migration contract shape/pointer/trigger checks, and one-time idempotent migration application.
- Manager price publication validation and pause visibility at `POST /manager/prices`: requires authenticated session CSRF once, UUID form ID, all five `_base`/`_enabled` fields plus surcharge and fee exactly once with explicit `0`/`1` radios and numeric-keyboard amounts, accepts the legacy four-field form only while current prices lack expanded fields, normalizes mixed ASCII/Persian/Arabic-Indic digits, rejects malformed, signed, separated, fractional, exponent, unsafe, storage-overflow and addition-overflow values with Persian field errors, requires positive even bases, nonnegative even surcharge and positive integer fee while accepting zero surcharge and odd fees, validates `base / 2`, `(base + surcharge) / 2` and the entire fee against inclusive ordinary XTR invoice limits for every Degree including paused ones, atomically appends all twelve values with session Manager, time and form UUID while advancing the pointer, leaves history and pointer unchanged on failure, renders the all-paused editor alert `ثبت سفارش جدید موقتاً متوقف است.` and explicit `فعال`/`غیرفعال` history states, and preserves the 800-Star professional base when only PhD changes.
- Ticket tests (`tests/tdd/spec-09-ticket-02-harness.ts` and `tests/tdd/spec-09-ticket-02-test-01..03.ts`) covering authentication/CSRF/field contract, digit normalization, Persian field errors and rollback, inclusive and just-outside invoice boundaries plus overflow for every Degree including paused ones, session-derived publisher, independent PhD rate change, and all-paused editor and history visibility.
- Serialized Manager price publication in `Pricing.publish` through an in-process promise chain that awaits the prior save and releases its slot in `finally`, so concurrent identical submissions produce one version and return that same saved version, concurrent fresh-UUID saves append both whole lists, and repository pointer locking still covers cross-process writes; verified idempotent replay after a later all-paused publication returns the original version without moving the pointer across mixed digit scripts, changed amounts or switches fail and another Manager's reused UUID fails, all with `409` and no mutation, fresh UUIDs publish unchanged or older-tab lists, and 303 saved-versus-current feedback plus reloaded current values and paged history recover from uncertain responses without silent resubmission.
- Ticket tests (`tests/tdd/spec-09-ticket-03-harness.ts` and `spec-09-ticket-03-test-01..04.ts`) covering replay after pause, normalized conflict rejection, concurrent identical and fresh-UUID publication, whole-list fresh saves, saved/current separation after intervening publication, and uncertain-response reload, paging, idempotent replay, and deliberate new-form save.
- Paused-intake guards and Draft-first resumption in `فروشگاه`: `Pricing.getIntakeStatus` derives the full five-Degree pause from the shared-locked current expanded price version while failing closed with `PRICING_UNAVAILABLE` on missing pricing, `Orders.createDraft` rejects paused intake with `SHOP_PAUSED`, `Operations.sendShop` offers an existing Draft and its actions before checking the pause (sending `ثبت سفارش جدید موقتاً متوقف است.` with no declaration only when no Draft exists), `acceptDeclaration` serializes on the acting conversation lock and rechecks verified phone, active slot, and pause/availability while reusing only the conversation-referenced Draft on duplicate `تایید`, and University/Degree prompt copy selects the five-Degree wording from the current price shape while preserving legacy two-Degree prompts.
- Ticket tests (`tests/tdd/spec-09-ticket-04-harness.ts` and `spec-09-ticket-04-test-01..04.ts`) covering Draft-first shop offers after restart, full-pause notice with no Order or conversation changes, post-pause and missing-pricing acceptance guards, phone and active-slot rechecks, conversation-lock serialization against a concurrent pause, duplicate `تایید` reusing one Draft, and unfinished or quoted Draft survival and resumption through pauses.
- Enabled five-Degree selection and free-text Major intake: `Pricing.enabledDegrees` reads the shared-locked current price version in spec-09 display order while failing closed with `PRICING_UNAVAILABLE`, `Orders.updateDraft` rechecks availability with `DEGREE_DISABLED` and trims University and Major independently with 1–200 Unicode code-point validation accepting supplementary characters, and `Operations.chooseDegree` locks the conversation and owned Draft before saving, refreshes remaining enabled choices or explains the pause when none remain, keeps prior answers and resumes at Degree, and accepts nonmedical Major text while retiring Major keyboards, ignoring obsolete callbacks, continuing to `عنوان پروپوزال خود را وارد کنید`, and escaping Customer and Manager Order details.
- Forward-only migration `0004_five_degree_free_text_major.sql` alters the existing `orders` table to drop unnamed legacy Degree/Major constraints and add `orders_degree_five_degrees_check` for the five stored Degree values and `orders_major_free_text_check` for trimmed 1–200-character text, preserving legacy values until the ticket-08 cutover conversion.
- Ticket tests (`tests/tdd/spec-09-ticket-05-harness.ts` and `spec-09-ticket-05-test-01..07.ts`) covering five enabled Degrees in order and persisted values, disabled-choice refresh and pause/resume behavior, Customer isolation, conversation/Draft/pointer locking, retired Major keyboards and obsolete callbacks, Major after a paused Degree, independent trimming and blank/1/200/201-code-point cases with supplementary characters, and restart survival with escaped Customer and Manager Order details.
- Saved disabled Degree pricing from immutable history: `Pricing.options` and `Pricing.bind` resolve an enabled Degree from the shared-locked current pointer, and resolve a saved disabled Degree's base and surcharge together from the latest enabled version at or below the pointer so a paused selection keeps its last advertised rates (PhD 800/950 rather than 900/1,100), binds that immutable source version, returns to current rates when re-enabled, and fails closed with `PRICING_UNAVAILABLE` with no offer or obligation when the pointer or required history is missing; legacy unexpanded rows enable only the two legacy Degrees.
- Unquoted Draft Degree switching and current-price Revision Fee: Order detail offers `order:switch:<id>` only for an unquoted Draft with a saved Degree, `startDegreeSwitch` and `chooseDegree` recheck ownership, unquoted state, enabled Degrees, and locks, retire the previous Price Offer even at equal totals, preserve University, Major, Title, and name answers or skips, resume at the first gap or a fresh Rush offer, and reject stale clicks so a forfeited selection cannot return; refused switches preserve the saved Degree, quoted Drafts never switch, and new Revision Fee assessments use the current pointer while frozen Revision Fee and Deposit obligations stay usable without current pricing.
- Ticket tests (`tests/tdd/spec-09-ticket-06-harness.ts` and `spec-09-ticket-06-test-01..04.ts`) covering paused Degree last-enabled pairs, history and re-enable pricing, missing pointer or history failure, unquoted switching with equal-total offer retirement and answer preservation, first-gap and skipped-answer resumption, stale-click rejection, refused switch and quoted-Draft guards, and current-price Revision Fee assessment with frozen obligations without current pricing.
- Pending offer Degree identity and total rechecks: forward-only migration `0005_conversation_offer_degree.sql` adds a nullable constrained `offer_degree` column to `bot_conversations`; `askRushOffer` stores the priced Degree with each offer and a changed-price replacement stores the current Degree, while `chooseRush` rejects a mismatched stored Degree as stale and passes it as `expectedDegree` to `Orders.choose`, which rechecks the locked Order and throws `STALE_OFFER` without changing conversation, Draft, invoice, or job state, and legacy rows without `offerDegree` skip the guard.
- Ticket tests (`tests/tdd/spec-09-ticket-07-harness.ts` and `spec-09-ticket-07-test-01..04.ts`) covering offer Degree guards before and under the Order lock, stale/unverified/foreign/incomplete rejection, re-enabled Degree and changed-standard-total offer replacements, fail-closed missing pricing, conversation/Order/pointer boundary publications, equal-pair version binding, Rush 1,000 frozen as 500 + 500 with one atomic Deposit obligation and rollback on queue failure, duplicate and competing clicks, zero-surcharge seven/three-day Deadlines with equal invoices, and frozen invoice retry after publication, pause, and missing pointer.
- Forward-only migration `0006_convert_legacy_major.sql` converts legacy Major codes `medicine` → پزشکی، `dentistry` → دندان پزشکی، `pharmacy` → داروسازی، `internal_medicine` → بیماری‌های داخلی and `general_surgery` → جراحی عمومی in existing Orders while preserving missing answers, saved Degrees, frozen Quote values and unrelated details, never deleting Orders and keeping trimmed free-text validation.
- Repeatable `runIntakeUpgrade` at `src/ops/intake-upgrade.ts` converts legacy Major text, retires obsolete Major menu jobs, resumes unfinished Major conversations with one text prompt, refreshes only unbound Rush offers using current Pricing, leaves quoted Drafts and frozen obligations untouched, rejects obsolete callbacks through existing conversation checks, and makes reruns idempotent without duplicate pending jobs; PostgreSQL conversation/job stores expose `listAll` and `retire`, and `dist/ops/intake-upgrade.js` provides the one-off command.
- Intake conversion and cutover rehearsal section in `README.md` documenting stopped writers, verified backup and disposable PostgreSQL, all five Major mappings, obsolete menu/callback retirement, text Major resumption, unbound offer refresh, idempotent reruns, Ticket 01 fresh/pre-versioned/two-Degree/partial/already-expanded cases, pre-restart pointer/history/frozen-reference/pending-prompt checks, halt/restore on mismatch, publication races against Draft creation, Degree selection and binding in both lock orders, Manager save races and earlier form replay without pointer reversal, manual SQL rehearsals per System Design §2.6, and spec-11's stopped-writer empty Orders check without erasing Orders.
- Ticket tests (`tests/tdd/spec-09-ticket-08-harness.ts` and `spec-09-ticket-08-test-01..05.ts`) covering legacy Major mapping and preservation, migration text checks, obsolete Major menu job retirement and text resumption, unbound offer refresh and quoted Draft rejection, idempotent reruns, and cutover rehearsal documentation.
