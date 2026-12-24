# System Design

This document turns the [System Architecture](system-architecture.md) into the technical design of
**Open Science** version 1: the concrete stack, module seams, transaction model, lifecycles,
persistent data model, policy registry, calculations, scheduled work, application contracts,
security, recovery, and deployment. Vocabulary follows the [Glossary](glossary.md); the
architecture's subsystem and module names are used unchanged.

## 1. Authority, scope, and confirmed decisions

### 1.1 Authority and scope

Conflicts are resolved in the order fixed by `AGENTS.md`: explicit user instructions in the current
session, accepted ADRs, glossary, system architecture, then this design. This document covers the
single-process application on one VPS, the Manager dashboard, the Telegram surface, all business
modules, PostgreSQL persistence, Telegram file references, scheduled jobs, and deployment.

Out of scope for version 1: Services beyond Thesis Proposal Writing, multiple
Managers or roles, password login, automatic cancellation or refunds, Manager Telegram event
notifications, customer self-service deletion, analytics/exports, MCP servers, a frontend build
toolchain, high availability, and automated PostgreSQL integration tests.

### 1.2 Confirmed technical decisions

| # | Decision | Consequence |
|---|----------|-------------|
| DS1 | **TypeScript (strict) on Node.js 24 LTS, npm, Vitest**; one package, one application. | Build to `dist/` with `tsc`; tests run with Vitest; no separate frontend build. |
| DS2 | **Fastify** serves the Telegram webhook and Manager dashboard on one internal port behind Caddy. | Use `@fastify/cookie`, `@fastify/formbody`, `@fastify/multipart`; pino logging; `app.inject` in tests. |
| DS3 | **PostgreSQL 17 + Drizzle ORM + drizzle-kit** with SQL migrations checked into the repository. | Drizzle schema is the source of SQL DDL; migrations run as a release step, not automatically per request. |
| DS4 | **Thin fetch-based Telegram Gateway adapter**, no Telegram framework. | Only the Bot API methods listed in §2.4 are implemented; production and fake adapters satisfy one interface. |
| DS5 | **Server-rendered Persian HTML** dashboard from the same process, plain typed template functions and ordinary form POSTs. | No SPA, no client-side state; Persian RTL CSS in one shared layout; HTML escaping at render time. |
| DS6 | **One-time login link through the Manager's Telegram chat, then opaque session cookie**; hashed tokens in PostgreSQL. | Single-use, short-lived challenges; revocable sessions; HttpOnly/Secure/SameSite cookie; CSRF token on POSTs. |
| DS7 | **Docker Compose on one VPS: `app`, `db` (PostgreSQL), `caddy` (automatic TLS)**. | One command to bring the stack up; named volumes for PostgreSQL and Caddy state; app not published directly to the host. |
| DS8 | **Revision Window = 30 × 24 hours** from the first confirmed Customer handoff. | Same 24-hour-period arithmetic as Deadlines and revision turnaround; simple deterministic tests. |
| DS9 | **Revision Fee is paid before Manager confirmation**: freeze and invoice at the first chargeable submission or confirmation attempt. Confirmation requires an applied, unrefunded Payment. | No unpaid revision work; Manager sees a blocked confirmation with a Persian reason until payment is recorded. |
| DS10 | **Ready notice is sent immediately when the Manager uploads the Deliverable** (Order enters Awaiting Final Payment), even before the Deadline. | The ready message carries the Final Payment action; Deadline misses only flag overdue visibility, never delay the notice. |
| DS11 | **Only the Manager cancels Orders**, including Drafts. No automatic expiry. | Customers resume a Draft or contact support to request cancellation. |
| DS12 | **Refund is an explicit Manager action per Payment**; cancellation and refund are separate; refund does not change lifecycle state. | One full Stars refund per Payment, recorded on the same Payment; cancellation alone refunds nothing. |
| DS13 | **No Manager Telegram event notifications**; the dashboard is the Manager's inbox. Only login challenges, revision `.docx` forwards, and configured customer messages use the bot. | No job kinds for Manager alerts; Manager checks Orders and Revision Requests in the dashboard. |
| DS14 | **Tests use in-memory fakes only** (repositories, Telegram Gateway, Clock, ID/one-time-code source); no PGLite or PostgreSQL integration tests in v1. | Domain modules and orchestration are tested at their interfaces with deterministic adapters; SQL adapter correctness relies on Drizzle migrations, constraints, and deployment smoke checks. |
| DS15 | **In Revision does not occupy the Customer's Active Order slot** (user decision; glossary and architecture amended). | Active Order = Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment, or Awaiting Delivery. A revision-confirmed Order may coexist with a new Active Order. |
| DS16 | **Validation with Zod; zip package listing with `yauzl`; pino structured logs with redaction.** | One validation vocabulary for bot input, dashboard forms, webhook payloads, and config; package bytes are never extracted. |
| DS17 | **Star amounts are integers; timestamps are UTC `timestamptz`; Persian display uses `Asia/Tehran` and Jalali calendar.** | No floating money; time-dependent rules use the injected Clock; renderer formats numbers and dates in Persian. |
| DS18 | **Manager-published prices** (requirement 15, [architecture D8](system-architecture.md#22-governing-decisions)). Pricing locks a single current-version row and retains every complete list. | Each distinct save wins at commit. A form ID distinguishes retries from new saves. The dashboard pages through history. |
| DS19 | **Bind the first complete quote, not the preview.** Store the offer ID and version in the conversation; match the ID against the Draft. Freeze a Revision Fee separately. | For the current offer, compare both totals, not version numbers. See DS24 for edits. Payments never consults live prices. |
| DS20 | **Queue invoice creation with the frozen obligation.** The Telegram adapter supplies release-verified per-invoice XTR limits. | No Telegram round trip under pricing locks. A failed link request can resume without repricing. |
| DS21 | **Five fixed Degrees, free-text Major.** Pricing uses named columns and immutable history. | Paused selections keep their last enabled rates. Another Degree requires a migration. |
| DS22 | **First confirmed send, not settlement, completes delivery.** Use Telegram message time. | The initial slot stays occupied and the applied Final Payment cannot be refunded until handoff. Revision delivery never occupies a slot. |
| DS23 | **Recover the same version.** Show exhausted sends on the dashboard. | The Manager can retry or restore an identical ZIP by digest. No Manager bot alert. |
| DS24 | **Order names lock at Quote** ([D11](system-architecture.md#22-governing-decisions)). At most one current Price Offer ID per Draft across all chats. | Opening an edit retires the offer. The last valid save of a field wins before Quote. Even unchanged prices require fresh buttons. |

Content still pinned by specifications: the exact Persian declaration wording shown before
`متن را خوانده و مفاد آن را می‌پذیرم` (requirements do not quote it), dashboard copy, and
support/contact values supplied by configuration.

## 2. Technical structure

### 2.1 Process and module layout

One Node.js process starts the Fastify server, the in-process Job Scheduler worker, and the
composition root. Fastify listens on an internal address (`0.0.0.0:3000`) reachable only from the
Caddy container. Graceful shutdown stops accepting requests, finishes in-flight work, stops
claiming jobs, releases the scheduler advisory lock, and closes the PostgreSQL pool.

Modules mirror the architecture and meet only through their public interface file:

```
src/
  app/
    server.ts             # Fastify construction, plugins, route registration, shutdown
    config.ts             # env parsing/validation with Zod
    operations/           # application operations: one transaction boundary per use case
    wiring.ts             # composition root: adapters, modules, operations, scheduler
  modules/
    telegram-surface/     # webhook receiver, customer registry, conversation, revision intake
    manager-console/      # manager authentication, dashboard pages/actions
    ordering/             # pricing, orders
    payments/             # invoices, payments, refunds
    deliverables/         # package validation, relay, versions
    revisions/            # revision requests, entitlement, window evaluation
    scheduling/           # job scheduler, notifications
    platform/             # telegram gateway, db/transaction, clock, ids, migrations helpers
  db/                     # Drizzle schema and SQL migrations
  ops/                    # maintenance scripts (migrations runner, set-webhook, cleanup)
tests/                    # Vitest suites against interfaces and operations with fakes
```

Rules:

- Each module exposes an `index.ts` with its interface types, constants it owns, and a factory
  that accepts its dependencies. Other modules import only that public file; internal files are
  private. Entry modules never write another module's tables.
- The composition root (`app/wiring.ts`) constructs production adapters and modules once. Every
  external dependency (database, Telegram, Clock, ID/one-time-code source) is injected rather than
  constructed inside modules, so tests and production cross the same interfaces.
- Module interfaces expose guarded business operations and queries; they never accept raw SQL,
  Fastify requests, Telegram updates, or HTTP objects. Entry adapters translate external shapes
  into module operations and Persian copy.
- `app/operations/` holds thin orchestration functions that sequence multiple module interfaces
  inside one transaction (for example settlement → Order transition → job enqueue). Operations
  own no business rules; guards stay in the owning modules, and cross-module preconditions are
  verified inside the operation transaction.

Configuration is read once and validated at boot (fail fast): `NODE_ENV`, `PORT`,
`DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`,
`TELEGRAM_MANAGER_CHAT_ID`, `TELEGRAM_DELIVERY_CHAT_ID`, `DASHBOARD_BASE_URL`,
`SUPPORT_USERNAME`, `SUPPORT_EMAIL`, `CHANNEL_URL`, `TEMP_DIR`,
`SCHEDULER_INTERVAL_MS` (default 5000), `LOGIN_CHALLENGE_TTL_SECONDS` (default 600),
`SESSION_TTL_SECONDS` (default 604800), `LOG_LEVEL`. Secrets come only from environment; they are
never stored in business tables or logs.

### 2.2 Transactions and orchestration

The Platform exposes a `UnitOfWork` seam:

```ts
interface UnitOfWork {
  run<T>(work: (scope: TransactionScope) => Promise<T>): Promise<T>;
}

interface TransactionScope {
  customers: CustomerRegistry;
  conversations: ConversationStore;
  pricing: Pricing;
  orders: Orders;
  payments: Payments;
  deliverables: Deliverables;
  revisions: Revisions;
  managerAuth: ManagerAuthentication;
  scheduler: Pick<JobScheduler, "schedule">;
}
```

- `run` opens one PostgreSQL transaction and yields module interfaces whose repositories use that
  transaction. Throwing rolls everything back. Calls are not nested; each application operation
  opens at most one `run`.
- State changes that must be atomic happen in one operation scope: Payment recording + Order
  transition + applied marker + job enqueue; Deliverable registration + readiness or delivery job;
  confirmed send + lifecycle completion + job completion; Revision confirmation + entitlement spend + Order transition + deadline
  job; Order acceptance + Deadline job; cancellation; conversation state update + Order update.
- External Telegram calls are not made while holding a database transaction except
  `answerPreCheckoutQuery` (which Telegram time-boxes and which changes no state) and the
  Manager login/refund interactions where the response matters. All customer notifications and
  document sends are enqueued as jobs in the same transaction and attempted immediately after
  commit; failures remain durable jobs for the scheduler.
- Concurrency safety inside a transaction uses guarded conditional updates and row locks:
  `UPDATE orders SET state = ... WHERE id = ... AND state = ... RETURNING`; unique partial indexes
  protect the active-order slot, active revision request, applied Payments, and one invoice per
  target; duplicate Telegram payment charge ids are unique. In tests, fake repositories emulate
  these guards and transaction rollback.

**Pricing transactions.** At PostgreSQL READ COMMITTED, Pricing locks the singleton
`price_current` row by its fixed key. A publication takes `FOR UPDATE`, checks for a replay
under that lock, inserts the next complete version and advances the pointer in the same commit.
Allocate the version from the locked pointer, not a timestamp. A rolled-back save changes neither
history nor the pointer. Publication never locks Orders or Revision Requests.

For Draft creation, Degree selection, Quote binding or fee assessment, lock the affected conversation, Order and Revision Request as applicable
in that order, then take `FOR SHARE` on the pointer. Read the immutable list by the returned
version in a subsequent statement and hold the lock through commit. Concurrent decisions may
share the lock; a save either precedes the decision or waits for it. Ordinary previews need only
one joined read. Neither a cached list nor a browser field is authoritative.

**One Price Offer across verified chats.** Lock the acting conversation, then the owned
Order, as above. Never lock a second chat. Orders holds the authoritative current offer ID;
Shop & Order Conversation keeps the displayed version, Degree and matching ID for that chat.

1. Opening a name edit clears the current ID and records the edit step in one commit.
   Keep the saved answer until replacement. A button from an offer must still match that
   offer to open an edit; an Order detail action checks ownership and editability directly.
2. On each answer, recheck the step and unquoted Draft under lock. Write only that field
   against the latest Order. Two valid edits to the same field serialize in commit order;
   the second wins. A newer offer in another chat does not block an already open edit.
3. Saving invalidates any intervening offer. If intake is complete, read Pricing, generate
   a fresh UUID, replace `orders.current_offer_id` and the conversation's offer tuple,
   and enqueue the prompt in the same transaction. Otherwise prompt for the first gap.
   Every fresh offer, including resume or cancel-edit on complete intake, supersedes all
   older buttons. Exiting a conversation clears the shared ID only if it still matches.
4. Selection requires the current verified binding, matching Order owner, conversation step,
   Draft ID, Degree, complete intake and the same non-null offer ID on button, conversation
   and Order. Only then run §7. Clear the shared ID on Quote, cancellation or Degree change.
   A losing selection cannot invoice or refresh over a newer offer. A winning Quote blocks
   even an edit opened earlier in another chat. Stale conversation copies confer no rights.

### 2.3 Request pipelines

**Telegram webhook** — `POST /telegram/webhook`:

1. Compare `X-Telegram-Bot-Api-Secret-Token` with `TELEGRAM_WEBHOOK_SECRET` in constant time;
   reject with 401 when missing or wrong.
2. Parse the Update with Zod. Extract `update_id`; ignore unknown update kinds.
3. In one transaction, insert `telegram_updates(update_id)`. When the row already exists and is
   processed, return 200 without side effects. When it exists and is unprocessed (concurrent
   retry), return 503 so Telegram retries later. Otherwise handle the update (state changes and
   job enqueues only) and mark `processed_at` in the same transaction.
   For name actions, place a savepoint after update deduplication. On an expected rejection
   (including unavailable prices when issuing an offer), roll back the action to that
   savepoint, enqueue only the Persian error and mark the update processed. This prevents
   a Telegram retry from applying a rejected answer to a later step.
4. Commit, optionally flush newly created outbound jobs immediately, and return 200. Any thrown
   error rolls back and returns 500 so Telegram retries; `pre_checkout_query` is answered inline
   and then marked processed.

The webhook performs no file download and no slow Telegram upload, keeping update handling short.

**Dashboard** — each request passes through session authentication (except login routes), CSRF
check on POSTs, form validation, one application operation, and a redirect-after-post with a
Persian flash message. Guard failures render the same page with the mapped Persian reason.

**Package upload** — `POST /manager/orders/:orderId/deliverable`:

1. Stream the multipart file to a unique file in `TEMP_DIR` with a hard 50 MB limit; reject with a
   Persian message above the limit.
2. Validate the package contract (zip readable, required entries present, not encrypted) without
   extracting.
3. Relay the file to `TELEGRAM_DELIVERY_CHAT_ID` with `sendDocument` and obtain the Telegram
   document reference.
4. Lock the Order and recheck the expected state and, for a Revision, request ID. Reject a
   stale upload, including a replacement racing a committed Final Payment. Register the next
   version and its SHA-256 digest (computed during upload). For initial readiness, queue
   invoicing; for a replacement before payment, retain the invoice. For a Confirmed request,
   queue delivery of this version without completing the Revision.
5. Commit before dispatch. Always delete the temporary file in `finally`. If registration
   failed after relay, the private message alone carries no delivery or payment rights.

Package uploads are serialized (one in flight per process) to bound temporary disk use.

### 2.4 Telegram Gateway seam

```ts
interface TelegramGateway {
  readonly invoiceLimits: { minStars: number; maxStars: number }; // local, no network call
  sendMessage(input: {
    chatId: string;
    text: string;
    replyMarkup?: ReplyMarkup;
  }): Promise<{ messageId: number }>;
  editMessageText(input: {
    chatId: string;
    messageId: number;
    text: string;
    replyMarkup?: ReplyMarkup;
  }): Promise<void>;
  answerCallbackQuery(input: { callbackQueryId: string; text?: string }): Promise<void>;
  sendDocument(input:
    | { chatId: string; fileId: string; caption?: string }
    | { chatId: string; uploadPath: string; fileName: string; caption?: string }
  ): Promise<TelegramDocumentRef>;
  createInvoiceLink(input: {
    title: string;
    description: string;
    payload: string;
    currency: "XTR";
    prices: Array<{ label: string; amount: number }>;
  }): Promise<string>;
  answerPreCheckoutQuery(input: {
    preCheckoutQueryId: string;
    ok: boolean;
    errorMessage?: string;
  }): Promise<void>;
  refundStarPayment(input: {
    userId: string;
    telegramPaymentChargeId: string;
  }): Promise<void>;
  getMe(): Promise<{ username: string }>;
}

interface TelegramDocumentRef {
  chatId: string;
  messageId: number;
  sentAt: Date; // returned Message.date, Unix seconds converted to UTC
  fileId: string;
  fileUniqueId: string;
  fileName?: string;
  fileSize?: number;
}
```

The production adapter calls `https://api.telegram.org/bot<token>/<method>` with `fetch`,
attaching `AbortSignal.timeout` (10 s for messages/answers, 60 s for document uploads). Failures
become a typed `TelegramError` carrying `method`, `errorCode`, `retryAfterSeconds`, and
`retryable`; HTTP 429 honors `retry_after`. Message text uses HTML parse mode with escaping of
customer-provided values. The bot token appears only in the request URL and is redacted from logs.
The test fake records calls and returns queued results or errors.

### 2.5 File handling rules

- Temporary uploads live only under `TEMP_DIR` with random names and are deleted on success,
  failure, and process startup (stale files). No durable file bytes are stored on the VPS.
- Deliverable package `proposal.zip`: readable, unencrypted zip; at archive root it must contain
  `proposal.pdf`, `proposal.docx`, `slides.pdf`, and `slides.html` (exact names). Extra entries
  are ignored. The archive is never extracted; only its central directory is listed, which also
  avoids zip-slip and decompression bombs. Upload limit is 50 MB (Telegram Bot API bot-upload
  limit). The relay sends the same file to the destination chat via multipart upload.
- Revision `.docx`: accepted when the Telegram document file name ends with `.docx`
  (case-insensitive) and is a non-empty document; the bot stores Telegram's `file_id`,
  `file_unique_id`, file name, and size. The file is forwarded to the Manager chat by
  `sendDocument({ fileId })` — no server-side download, so the 20 MB download limit is irrelevant.
  Text content is limited to 4096 characters (one Telegram text message); longer content requires
  a `.docx`.
- Destination-chat messages referenced by Deliverable metadata are never deleted; sending a
  Deliverable later reuses its stored `file_id`.

### 2.6 Verification strategy (fakes only)

Confirmed decision DS14: automated tests use in-memory fakes only. Tests cover module interfaces
and application operations through the same seams callers use:

- In-memory repositories emulate table rows, unique constraints, guarded updates, and rollback
  snapshots for `UnitOfWork`.
- Fake `TelegramGateway`, deterministic `Clock`, sequential `IdSource`, deterministic
  `OneTimeCodeSource`, and in-memory job runner make lifecycles and payments deterministic.
- Exercise Pricing through the dashboard and bot: mixed digit scripts, missing/duplicate fields,
  parity and XTR limits, zero surcharge, stale forms versus retries, and failed saves. Cover both
  choices after a changed offer, unrelated publications, resumed Drafts, first fee assessment
  on either path, and invoice retries after a price change or missing pointer.
- Exercise all five Degrees, independent equal bases, blank and overlong Major, stale buttons,
  pause before and after selection, switching away and re-enabling with changed totals.
- Test each name at its limit and one code point beyond, whitespace, Persian text, skip,
  clear, restart and cancel-edit. With two chats for one phone, exercise both edit/Quote
  orderings, last-save wins, equal-price replacements, pricing rollback and duplicate updates.
  Assert one frozen Quote and one Deposit obligation. Check owner-only details, Manager
  lists and details, and absence of name values from logs, jobs and payment data.
- Drive settlement and both handoffs through the same operations as production. Simulate a
  lost response, restart after send, duplicate completion, failed restore, retry and a later
  Active Order. Assert the exact slot, evidence, entitlement, refund guard and job outcomes.
- Package validation runs against small fixture zips created in tests; the relay is faked through
  the Gateway seam.
- SQL adapters remain thin Drizzle translations with no automated database integration suite in
  v1; migrations and constraints are verified by a deployment smoke check (first login page and
  webhook validation). Any SQL adapter change requires manual verification against PostgreSQL
  before release.

### 2.7 Time, IDs, and logging

- All stored instants are UTC `timestamptz`; all duration math uses the injected `Clock` and
  millisecond constants. Persian date rendering uses
  `Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: "Asia/Tehran" })`; Stars and numbers use
  `Intl.NumberFormat("fa-IR")`.
- IDs are UUID strings from an injected `IdSource` (production `crypto.randomUUID`); one-time
  tokens are 32 random bytes base64url from an injected `OneTimeCodeSource` and stored only as
  SHA-256 hashes.
- Logs are pino JSON on stdout with request/job ids, module, operation, and error code. Phone
  numbers, Order names, titles, revision text, file contents, bot tokens, webhook secrets, and raw update
  bodies are never logged; pino redaction paths are configured as a safety net.

## 3. Identity, privacy, and access

### 3.1 Customer identity

ADR-001 applies: a Customer is a verified mobile phone number in E.164 and is the primary key.

- Unverified chats: every menu, button, text, or callback operation replies asking the Customer to
  share their phone with a Telegram contact button (`request_contact: true`) and performs no
  Order operation.
- On a contact message, Customer Registry accepts it only when `contact.user_id` equals the
  sender's Telegram user id (the Customer's own number). The number is normalized by trimming
  whitespace, removing spaces/hyphens, requiring a leading `+`, and validating
  `^\+[1-9]\d{7,14}$`; invalid input is rejected with a Persian retry message.
- Verification upserts `customers` by phone and upserts `customer_chat_bindings` by `chat_id`
  to that phone. One chat maps to one Customer; one Customer may accumulate bindings from
  different chats/Telegram accounts verified with the same phone. There is no unbinding UI in v1;
  changing phone creates a new Customer per ADR-001.
- The binding is the authorization check for all Customer bot operations; no Order can exist
  without a verified Customer (service guard plus foreign key).

### 3.2 Manager identity and dashboard access

- The Manager is one Telegram chat id configured by `TELEGRAM_MANAGER_CHAT_ID`; there is no
  Manager password and no multi-user account model.
- Login: `POST /manager/login/request` creates a single-use challenge (token, SHA-256 hash
  stored, 10-minute TTL) and sends a one-time link
  `${DASHBOARD_BASE_URL}/manager/login/verify?token=<raw>` to the configured Manager chat
  through the bot. The request endpoint is rate-limited in memory (for example 5 requests / 10
  minutes per IP) to prevent message spam; failures to send are shown as Persian errors.
- `GET /manager/login/verify?token=...` atomically marks an unexpired unused challenge as used
  (conditional update), creates a session (random 32-byte token, SHA-256 hash stored, 7-day TTL,
  random CSRF token), sets cookie `os_manager_session` with `HttpOnly`, `Secure`,
  `SameSite=Lax`, `Path=/`, `Max-Age`, and redirects to the dashboard. Replayed, expired, or
  unknown tokens render an error and set no cookie.
- Subsequent dashboard requests hash the cookie token, look up an unexpired session, and attach
  the session (including CSRF token). `POST /manager/logout` deletes the session and clears the
  cookie. Sessions are revocable; expired sessions and challenges are cleaned by the maintenance
  job.
- Every Manager POST form carries a hidden `csrf_token`; the server compares it in constant time
  with the session's token. Responses include security headers (no-referrer,
  `X-Content-Type-Options: nosniff`, restrictive Content-Security-Policy, frame denial).

### 3.3 Access surface

| Surface | Path | Protection |
|---------|------|------------|
| Telegram webhook | `POST /telegram/webhook` | Secret header comparison; Telegram-only update shape |
| Manager login | `GET /manager/login`, `POST /manager/login/request`, `GET /manager/login/verify` | Public; challenge rate-limited; single-use link |
| Manager dashboard | `/manager/*` | Valid session cookie; CSRF on every POST |

There is no public health or static route; the container healthcheck probes
`GET /manager/login`. Caddy terminates TLS and forwards only the domain's traffic to the app
container.

### 3.4 Privacy and data minimization

Only data required for the service is stored: verified phone, Telegram bindings, order details
(University, Degree, Major, Title, Student Name, Supervisor Names, Advisor Names, Rush flag), payment metadata and Telegram charge ids, revision
content references/text, Deliverable metadata and Telegram file references, conversation step, and
Manager auth artifacts. Telegram file bytes stay in Telegram. Do not archive inbound messages.
Keep names only on the Order, not in Customer profiles, callbacks, jobs, notifications,
payment metadata or logs. For private Order details queue references, not rendered names.
At dispatch recheck the verified chat against the Order owner and render from Orders;
suppress the reply on mismatch. Never show names in menus, price prompts or bot lists.
Logs are redacted; backups and secrets are handled per §10–§11. Data is kept for the life of the
shop in v1 (needed for support and revisions); no customer deletion endpoint exists.

## 4. Lifecycles

### 4.1 Order lifecycle

States and transitions (all guarded in Orders; every transition writes timestamps; illegal source
states yield `INVALID_STATE_TRANSITION`):

| From | Action / actor | Guard | To | Effects |
|------|----------------|-------|----|---------|
| — | Create Draft / Customer | Verified chat; declaration accepted; no Active Order for phone; at least one enabled Degree | Draft | Record `declaration_accepted_at`; bind conversation to draft; Active Order slot occupied |
| Draft | Save intake answer / Customer | Unquoted Draft, valid step and answer | Draft | Save one answer; prompt for the first missing field or issue a fresh Price Offer (§2.2) |
| Draft | Choose standard or Rush / Customer | Complete details, current offer for this unquoted Draft | Draft | Compare both totals (§7); refresh changed options or freeze choice, quote and source version and queue Deposit invoicing atomically |
| Draft | Update Title / Customer | State Draft | Draft | Title change only |
| Draft | Cancel / Manager | State Draft | Cancelled | Slot freed; conversation cleared |
| Draft | Record Deposit settled / operation | Draft complete + quote; applied Deposit Payment exists | Awaiting Acceptance | Title remains editable; slot stays occupied |
| Awaiting Acceptance | Update Title / Customer | State Awaiting Acceptance | Awaiting Acceptance | Title change only |
| Awaiting Acceptance | Accept / Manager | State Awaiting Acceptance | In Progress | Set `accepted_at`, `deadline_at = accepted_at + (rush ? 3 : 7) × 24h`; schedule `order.deadline_due`; Title locks |
| Awaiting Acceptance | Cancel / Manager | State Awaiting Acceptance | Cancelled | Slot freed |
| In Progress | Register Deliverable version / Manager | State In Progress; package valid & relayed | Awaiting Final Payment | Set `ready_at`; queue Final Payment invoicing to send the ready notice with its payment action |
| In Progress | Cancel / Manager | State In Progress | Cancelled | Slot freed; pending invoice becomes unpayable (pre-checkout rejects) |
| Awaiting Final Payment | Register replacement Deliverable version / Manager | State Awaiting Final Payment; package valid & relayed | Awaiting Final Payment | Append new unreleased version; no extra ready notice; delivery sends latest version |
| Awaiting Final Payment | Record Final Payment / operation | Applied Final Payment exists | Awaiting Delivery | Pin latest version and queue send; keep slot; no new invoice |
| Awaiting Delivery | Confirm first send / job | Telegram success for pinned version and Customer chat | Delivered | Record handoff, start Revision Window and release slot together |
| Awaiting Final Payment | Cancel / Manager | State Awaiting Final Payment | Cancelled | Slot freed |
| Delivered | Enter Revision / operation | Confirmed Revision Request; fee rules satisfied | In Revision | Does not occupy Active Order slot; schedule revision deadline job |
| In Revision | Register revised package / Manager | Confirmed request without a version; valid relay | In Revision | Append version linked to request and queue its send; request stays Confirmed |
| In Revision | Confirm revised send / job | Telegram success for that version and Customer chat | Delivered | Record handoff and fulfil request; preserve original window and any other Order's slot |
| Cancelled | — | Terminal | — | No further transition |

Rules:

- **Active Order slot**: one Order per Customer in {Draft, Awaiting Acceptance, In Progress,
  Awaiting Final Payment, Awaiting Delivery}. Delivered, In Revision, and Cancelled do not occupy it (DS15). Enforced
  by the module guard and a partial unique index.
- **Title**: required before Deposit is payable; editable only in Draft and Awaiting Acceptance;
  immutable from In Progress onward (manager acceptance is the lock point).
- **Intake**: University and Major (each trimmed, 1–200 Unicode code points), saved Degree,
  Title (nonempty, ≤ 500 characters), Student Name, Supervisor Names and an explicit Advisor
  Names answer or skip are required for both preview and binding. Only selection fixes Rush
  and the Quote. Resume a quoted Draft at the frozen split. Cancellation frees the slot
  even for an incomplete Draft.
- **Names**: Orders trims outer whitespace and counts Unicode code points, not UTF-16 units.
  Require 1–200 for Student Name and 1–500 for each supplied group. Preserve internal text;
  do not parse people, verify identity or require a particular spelling. Reject blank or
  oversized text without changing the step or answer. Only explicit skip clears Advisor
  Names. After Quote, reject every name write, even before Deposit. Title remains editable.
- **Degree selection**: Orders checks a new selection against Pricing under §2.2, not the
  keyboard. Only a saved selection survives disabling. Switching to another enabled Degree
  forfeits the old selection, clears the offer and retains University, Major, Title and all name answers.
  Reject stale or disabled choices without changing the Draft. Resume at the next missing answer.
- **Deadline** measures first valid readiness, not payment or handoff. Never reset `ready_at`
  on replacement. Record a miss even if the due job runs late (§7).
- **Cancellation**: only the Manager may cancel Draft, Awaiting Acceptance, In Progress or
  Awaiting Final Payment. Serialize with settlement on the Order. Reject all other states.

### 4.2 Revision lifecycle and Free Revision Entitlement

Revision Request states: Submitted, Confirmed, Fulfilled, Withdrawn. At most one non-terminal
(Submitted or Confirmed) request per Order (partial unique index). The Order must be Delivered to
submit.

- **First Deliverable time**: `delivered_at` of the initial Customer handoff (§8.1). The Revision Window ends exactly
  30 × 24 hours after it and is never extended by later Deliverables.
- **Entitlement**: one free Revision per Order, stored by Revisions as
  `order_revision_entitlements.free_revision_spent_at`. It is spent atomically only when a
  confirmation takes the free path inside the window. It is never spent at submission, edit, or
  withdrawal.
- **Submit** (Customer, Order Delivered, no active request, at least text or one `.docx`, text ≤
  4096 chars): create Submitted request; store text and/or `.docx` reference; forward a received
  `.docx` to the Manager chat via job; evaluate `fee_required`: false only if `now ≤ window end`
  and entitlement unspent, otherwise true. When chargeable, freeze Pricing's current Revision Fee and source
  version on this request and queue invoicing in the submission transaction. Otherwise leave
  both fields null. There is no fee assessment job at window expiry.
- **Edit** (Customer): allowed only while Submitted; replace text and/or the single `.docx` so at
  least one remains; new `.docx` is forwarded to the Manager chat. If the request already required
  a fee, editing keeps the same request/invoice/payment linkage.
- **Withdraw** (Customer): allowed only while Submitted → Withdrawn; frees the active-request slot;
  paid fees remain recorded and can be refunded by the Manager explicitly.
- **Confirm** (Manager): allowed only while Submitted. Evaluate again at confirmation:
  - If `fee_required` is false, `now ≤ window end`, and entitlement is unspent, take the free
    path: conditionally set `free_revision_spent_at = now`, set `charge_kind = "free"`.
  - Otherwise, if not already assessed, set `fee_required`, freeze the current amount and
    version and queue invoicing. Reuse an existing assessment even after edits, refunds or
    publication. Only an applied, unrefunded Payment for this request and amount qualifies.
    If absent, **commit** the assessment and invoice work, returning `REVISION_FEE_UNPAID`
    as a result, not a thrown error. Keep the request Submitted, the Order Delivered and the
    entitlement and turnaround untouched. The Manager retries confirmation after payment.
  - On a valid path: set status Confirmed, `confirmed_at`, `charge_kind` (`free`/`fee`),
    `turnaround_deadline_at = confirmed_at + 4 × 24h`; set Order Delivered → In Revision;
    schedule `revision.deadline_due`.
- **Fulfil** only on confirmed send (§8.1). Set `fulfilled_at` to the recorded handoff time,
  mark the linked request Fulfilled and return its Order to Delivered in the same commit.
- **Turnaround**: fixed 4 × 24 hours from confirmation. A due job marks
  `revision_requests.deadline_missed_at` under §7; visible in dashboard,
  no automatic action.
- Only Submitted requests are editable/withdrawable; Confirmed/Fulfilled/Withdrawn are immutable
  except Fulfilled transition. Customer may submit another request after Withdrawn or Fulfilled
  (subject to fee/window evaluation at that new request).

### 4.3 Payment lifecycle

- **Invoices**: one invoice per target and purpose (`deposit`/`final_payment` per Order;
  `revision_fee` per Revision Request), with payload `os:invoice:<invoiceId>`. Amount comes from
  the Order's frozen split or the Revision Request's frozen fee; currency is `XTR`. Queue
  `invoice.ensure` with the target and purpose in the transaction that creates the obligation.
  A payment action reuses an existing invoice or requests the same work again.
- **Link creation**: the worker loads the target through Orders or Revisions, checks eligibility
  and uses the frozen amount. For a missing invoice, call `createInvoiceLink` outside the
  transaction with a stable invoice UUID from the job. Recheck eligibility and amount under lock,
  insert or read the unique winning invoice, and enqueue its payment message in one commit.
  Never send an uncommitted link. A retry after an uncertain Telegram response may create an
  unused link but cannot create a second payable target. Skip obsolete work, including withdrawn
  requests. Recheck eligibility before sending. A deliberate resend uses a fresh message key.
- **Pre-checkout** (Telegram `pre_checkout_query`): parse payload to invoice; verify invoice
  exists; verify the querying user belongs to a chat bound to the invoice's Customer; verify
  amount = invoice amount = frozen target amount, currency `XTR`, and that the target still expects this purpose:
  - deposit: Order Draft, complete, no applied unrefunded Deposit;
  - final_payment: Order Awaiting Final Payment, no applied unrefunded Final Payment;
  - revision_fee: Revision Request Submitted, `fee_required` true, no applied unrefunded fee.
  Answer ok, or ok=false with a Persian reason. No state changes in pre-checkout.
- **Successful payment** (Telegram `message.successful_payment`): handled idempotently by
  `telegram_payment_charge_id` (unique). Record a Payment row with purpose, amount, Telegram user
  id, charge ids, and paid time; re-delivery of the same charge returns the existing Payment and
  changes nothing. When the target still accepts the purpose (same rules as pre-checkout, checked
  inside the transaction), apply it in one transaction:
  - deposit → Orders Draft → Awaiting Acceptance; mark payment applied;
  - final_payment → lock the Order, pin its latest unreleased version, mark Payment applied,
    move to Awaiting Delivery and queue that version in one commit;
  - revision_fee → link payment to the Submitted Revision Request; mark applied; reply that the
    fee is recorded and the request awaits Manager confirmation.
  When the target no longer accepts the purpose (state changed, cancelled, already settled), the
  successful transfer is still recorded for honesty, but remains unattached
  (`applied_at` null) and has no lifecycle effect; the Manager sees it on the Order and may
  refund it. When the observed amount or currency does not match the invoice or frozen obligation, the new charge is
  still recorded as a Payment for the invoice's Order/purpose so money is not lost, application
  is skipped (`applied_at` null), and the anomaly is logged for Manager refund. An observation
  whose payload matches no invoice is logged and ignored (no Order exists to attach it to).
- **Refund**: Manager action on a Payment with `refunded_at IS NULL`. Lock the target Order
  and reject refund of its applied Final Payment while Awaiting Delivery, including after
  exhausted retries. This guard does not prevent refund of an unapplied duplicate. Otherwise call
  `refundStarPayment(telegram_user_id, telegram_payment_charge_id)`; on success set
  `refunded_at`. Only full refund is possible (Telegram API semantics). Refunded applied payments
  no longer satisfy payment gates (for example a refunded Revision Fee makes confirmation require
  another Payment at the same frozen fee). Refunding does not change Order/Revision state; cancel and refund are separate
  Manager actions. A failed Telegram call records nothing and shows a Persian error.

## 5. Persistent data model and invariants

Conventions: UUID primary keys from `IdSource`; timestamps `timestamptz` UTC; enums as text
with CHECK constraints; amounts as integer Stars (only the surcharge can be zero); migrations in `db/migrations` generated
by drizzle-kit; no table stores file bytes. Every module accesses only its own tables through its
repository seam; cross-module reads inside an operation happen through the owning module's
interface.

| Table (owner) | Key columns | Constraints and invariants |
|---------------|-------------|----------------------------|
| `customers` (Customer Registry) | `phone_e164` PK, `created_at` | Phone matches E.164 check; one phone is one Customer (ADR-001). |
| `customer_chat_bindings` (Customer Registry) | `chat_id` PK, `telegram_user_id`, `phone_e164` FK, `verified_at` | One chat binds one Customer; index on `phone_e164`. |
| `telegram_updates` (Telegram Surface) | `update_id` PK, `received_at`, `processed_at` nullable | Deduplicates Telegram retries; processed only with durable handling. |
| `price_versions` (Pricing) | `version` bigint PK, five `<prefix>_base` integers and five `<prefix>_enabled` booleans (§6.1), `rush_surcharge`, `revision_fee`, `published_at`, `manager_chat_id`, `form_id` unique | Append only. Require all twelve values for expanded lists, including disabled rates (§7). Preserve legacy rows (§11.3). Seed and migration publications have no Manager or form; Manager saves require both. |
| `price_current` (Pricing) | `singleton` boolean PK CHECK (singleton), `version` non-null FK to price_versions | Exactly one seeded row; runtime may update the pointer, never insert or delete it. |
| `bot_conversations` (Telegram Surface) | `chat_id` PK, `step`, nullable `offer_id` UUID, `offer_degree`, `offer_version` FK to price_versions, `draft_order_id` nullable, `revision_request_id` nullable, `updated_at` | Offer fields all present only for a pending choice bound to this chat and Draft; usable only while the shared ID matches (§2.2). Step from fixed set; survives restart; business state remains in owning modules. |
| `orders` (Ordering) | `id` PK, `customer_phone` FK, `service`, `state`, `declaration_accepted_at`, `university`/`degree`/`major`/`title`/`rush` nullable in Draft, name columns below, `current_offer_id` nullable UUID, `quote_version` FK to price_versions, `total_stars`/`deposit_stars`/`final_payment_stars`, `accepted_at`, `deadline_at`, `ready_at`, `deadline_missed_at`, `cancelled_at`, `created_at`, `updated_at` | State in {draft, awaiting_acceptance, in_progress, awaiting_final_payment, awaiting_delivery, delivered, in_revision, cancelled}; Rush, version and three amounts all absent or all present; only Draft and Cancelled may lack a complete quote; `total_stars = deposit_stars + final_payment_stars`, `deposit_stars = final_payment_stars`, all > 0; Major is trimmed free text (§4.1); partial unique index on `customer_phone` where state in {draft, awaiting_acceptance, in_progress, awaiting_final_payment, awaiting_delivery}; `deadline_at` required after acceptance; service fixed to `proposal_writing`. |
| `invoices` (Payments) | `id` PK, `order_id` FK, `revision_request_id` FK nullable, `purpose`, `amount_stars`, `payload` unique, `telegram_invoice_link`, `created_at` | Purpose in {deposit, final_payment, revision_fee}; `revision_request_id` set iff purpose revision_fee; one invoice per (order_id, purpose) for deposit/final_payment and per revision_request_id for revision_fee (partial unique indexes); amount > 0; payload unique. |
| `payments` (Payments) | `id` PK, `order_id` FK, `revision_request_id` FK nullable, `purpose`, `amount_stars`, `telegram_payment_charge_id` unique, `provider_payment_charge_id`, `telegram_user_id`, `paid_at`, `applied_at` nullable, `refunded_at` nullable, `created_at` | Charge id unique (idempotency); amount > 0; revision_request_id set iff purpose revision_fee; partial unique on (order_id, purpose) where applied_at not null and refunded_at is null and purpose in deposit/final_payment; partial unique on revision_request_id where applied_at not null and refunded_at is null and purpose revision_fee; unapplied/extra payments allowed; refund recorded only on the same row. |
| `deliverables` (Deliverables) | `id` PK, `order_id` FK, `version` int, `revision_request_id` FK nullable, `file_name`, `telegram_chat_id`, `telegram_message_id`, `telegram_file_id`, `telegram_file_unique_id`, `file_size_bytes`, `uploaded_at`, `zip_sha256`, nullable `sent_chat_id`, `sent_message_id`, `delivered_at` | Versions append-only; unique(order_id, version); unique(revision_request_id) where not null; version ≥ 1; package entries validated before insert. Require digest for new uploads. Set all three send fields together once on Customer handoff, never from private relay. First handoff is the sent version without a Revision Request. |
| `deliverable_restores` (Deliverables) | `id` PK, `deliverable_id` FK, replacement Telegram reference, `restored_at`, Manager chat ID | Append only after digest match. Latest committed restoration supplies the reference; retain original evidence. |
| `revision_requests` (Revisions) | `id` PK, `order_id` FK, `status`, `content_text` nullable, `docx_file_id`/`docx_file_unique_id`/`docx_file_name`/`docx_file_size` nullable, `docx_updated_at` nullable, `fee_required` boolean, `fee_stars`, `fee_version` FK to price_versions, `charge_kind` nullable (`free`/`fee`), `confirmed_at`, `fulfilled_at`, `withdrawn_at`, `turnaround_deadline_at`, `deadline_missed_at`, `created_at`, `updated_at` | Positive fee and version both required when fee_required, both null otherwise; immutable once assessed. Status in {submitted, confirmed, fulfilled, withdrawn}; at least content_text or docx_file_id; partial unique on order_id where status in {submitted, confirmed}; Confirmed requires confirmed_at and turnaround_deadline_at; Fulfilled requires fulfilled_at; Withdrawn requires withdrawn_at; charge_kind set at confirmation. |
| `order_revision_entitlements` (Revisions) | `order_id` PK FK, `free_revision_spent_at` nullable, `created_at` | At most one free spend per Order; set conditionally (`WHERE free_revision_spent_at IS NULL`). |
| `manager_login_challenges` (Manager Authentication) | `id` PK, `token_hash` unique, `created_at`, `expires_at`, `used_at` nullable | Single-use and short-lived; raw token never stored. |
| `manager_sessions` (Manager Authentication) | `id` PK, `token_hash` unique, `csrf_token`, `created_at`, `expires_at` | Raw session token never stored; expiry enforced on lookup; logout deletes row. |
| `jobs` (Job Scheduler) | `id` PK, `kind`, `dedupe_key` unique, `payload` jsonb, `run_at`, `status`, `attempts`, `max_attempts`, `locked_until` nullable, `last_error` nullable, `created_at`, `updated_at`, `completed_at` nullable | Status in {pending, running, done, failed}; dedupe_key unique makes scheduling idempotent; index on (status, run_at); crash recovery via `locked_until`. |

**Order name constraints.** Add nullable text columns `student_name`, `supervisor_names`
and `advisor_names`, plus `advisor_answered boolean NOT NULL DEFAULT false`. Check trimmed
lengths against §4.1 for every non-null value, including partial and Cancelled Orders.

| advisor_answered | advisor_names | Meaning in Order details and Manager lists |
|---|---|---|
| false | NULL | Unanswered (پاسخ داده نشده) |
| true | NULL | Explicitly skipped or cleared (بدون مشاور) |
| true | text | Supplied; display the escaped entry |
| false | text | Reject by CHECK |

A CHECK requires both mandatory names non-null and `advisor_answered` true whenever
`current_offer_id` or `quote_version` is present. Only an unquoted Draft can hold a
current offer ID. Guard name updates with `state = 'draft' AND quote_version IS NULL`;
a zero-row result is not a successful edit. Do not store empty strings or display labels.

Concurrency and integrity: state transitions use guarded conditional UPDATEs so two requests
cannot both advance the same Order/Revision; the active slot, active revision, invoice target,
applied Payment, deliverable version, and update id are protected by unique indexes. Drizzle
transactions cover multi-module operations. No cascading deletes are used on business tables;
business records are append-oriented (Deliverables, Payments) or state-guarded.

## 6. Policy registry and original reasoning

### 6.1 Catalogue codes and Persian labels

| Dimension | Stored code | Persian label | Notes |
|-----------|-------------|---------------|-------|
| Service | `proposal_writing` | نگارش پروپوزال پایان‌نامه | Only Service in v1. |
| Degree | `clinical_subspecialty_doctorate` | دکتری فوق تخصصی بالینی | `subspecialty`: 1,000 Stars |
| Degree | `clinical_specialty_doctorate` | دکتری تخصصی بالینی | `clinical`: 900 Stars |
| Degree | `professional_doctorate` | دکتری حرفه‌ای | `professional`: 800 Stars |
| Degree | `phd` | PhD | `phd`: 800 Stars |
| Degree | `masters` | کارشناسی ارشد | `masters`: 700 Stars |

Notes give the column prefix and fresh-install Base Price. All five start enabled.
Major has no catalogue. The two 800-Star entries are independent.

Order state labels shown to Customers/Manager: پیش‌نویس, در انتظار تأیید مدیر, در حال نگارش,
در انتظار تسویه, در انتظار تحویل, تحویل‌شده, در حال بازنگری, لغوشده. Revision status labels: ثبت‌شده, تأییدشده,
انجام‌شده, پس‌گرفته‌شده.

### 6.2 Initial prices and rule owners

| Rule | Value / rule | Owner | Source |
|------|--------------|-------|--------|
| Base Price | Five independent amounts and switches (§6.1) | Pricing | Flows 3, 6, 15 |
| Rush Order | Initially +150 Stars and 3-day Deadline instead of 7 | Pricing (surcharge), Orders (Deadline) | Flows 7, 15 |
| Deposit / Final Payment | Each exactly half the total, whole Stars | Pricing | Requirement flow 8, glossary |
| Revision Fee | Initially 100 Stars | Pricing supplies rate; Revisions freezes it | Flows 14, 15 |
| Revision Window | 30 × 24 hours after first confirmed Customer handoff; never extended | Revisions (+ Deliverables query) | Requirement flow 11, DS8 |
| Free Revision Entitlement | One per Order; spent at Manager confirmation inside the window; not at submission | Revisions | Glossary, requirement flow 11 |
| Revision turnaround | 4 × 24 hours from confirmation | Revisions | Requirement flow 13 |
| Active Order slot | States Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment, Awaiting Delivery | Orders | DS15, glossary |
| Title edit boundary | Editable through Awaiting Acceptance; locked at acceptance | Orders | Requirement flow 5 |
| Student Name, Supervisor Names, Advisor Names | Complete before Price Offer; immutable at Quote; no effect on totals | Orders | Intake steps 6–8, DS24 |
| Ready notice | Immediate when Deliverable becomes ready; text `پروپوزال شما آماده است!` | Notifications | Requirement flow 9, DS10 |
| Revision Fee timing | Assess at chargeable submission or first chargeable confirmation attempt; confirmation requires settled payment | Revisions + Payments | DS9 |
| Refund | Explicit Manager action per Payment; full amount; recorded on same Payment; no automatic refund | Payments | DS12 |
| Draft | Customer resumes; Manager cancels; no expiry | Orders | DS11 |

### 6.3 Original reasoning for design-level decisions

- **Fastify + server-rendered HTML** keep one process, one deployable, and one test style while
  giving mature multipart, cookie, and logging support for the VPS deployment selected in the
  architecture. A SPA or separate API would add build and state complexity for one Manager.
- **Drizzle** gives typed schema and SQL migrations aligned with PostgreSQL-only transactions;
  no second data store or query layer is introduced.
- **Thin Telegram adapter** keeps the Gateway seam small and fully fakeable, covering only the
  methods the flows call.
- **30 × 24-hour Revision Window** matches the architecture's whole 24-hour Deadline framing and
  keeps boundary math deterministic; the calendar-month alternative was rejected for month-end
  and time-zone complexity.
- **Fee before confirmation** prevents scheduling unpaid revision work; payment is verified at the
  same confirmation gate that spends the free entitlement.
- **Ready notice immediately** lets the Customer pay as soon as the package exists instead of
  waiting for the Deadline; Deadline timers still flag overdue work.
- **No Draft expiry** preserves intake during pauses. Manager-only cancellation means an
  abandoned Draft blocks a new Order until the Manager intervenes.
- **Explicit refunds** keep irreversible Telegram refunds under Manager judgment; cancellation and
  money movement stay separate facts.
- **In Revision excluded from the slot** (DS15) avoids deadlocking confirmation when a Customer
  has already started a new Order after delivery; the glossary definition of Active Order and the
  architecture text were amended accordingly.
- **Fakes-only tests** (DS14) follow the user's choice; the trade-off is unverified SQL adapters,
  mitigated by thin adapters, database constraints, and release smoke checks.

## 7. Calculations

Use integer arithmetic for Stars and elapsed time. Read “now” from the injected Clock and
handoff time from the Telegram receipt (§8.1). Never parse amounts using locale defaults.

**Publication.** Pricing requires all five Base Prices, including disabled ones, to be positive even integers, the Rush
surcharge to be a nonnegative even integer and the Revision Fee to be a positive integer
(odd is valid). Reject overflow before storing or adding amounts. For **each** Degree, calculate
`standard = base` and `rushTotal = base + rushSurcharge`. Check both halves of each option
and the entire fee against the Telegram adapter's supported inclusive XTR invoice range.
The cap applies to each payment, not the Order total or the surcharge alone. Reject the
whole list on any failure. The Manager cannot change timing, split or entitlement rules.

**Applicable version.** With the current pointer locked, use its version for an enabled
Degree. For a saved, now disabled selection, take the highest version at or below that pointer
where its flag was true. Read **both** base and surcharge from that row. Never combine versions.
If history is missing, return `PRICING_UNAVAILABLE`. This lookup grants no right to select a
disabled Degree. Revision Fees always use the current list at assessment.

**Binding.** After the identity and intake guards in §2.2, reconstruct the displayed pair from the conversation's immutable source version
and Degree. Compare both totals with the applicable pair. If either differs, replace the offer
and require another choice, even if the selected amount matches. Otherwise freeze
`total = rush ? rushTotal : standard`, `deposit = finalPayment = total / 2` and the applicable
version. A version change alone is harmless. Zero surcharge still requires an explicit choice.

For example, disable PhD after a publication at 800 + 150. A Draft with PhD saved still sees
800 and 950 even if the new surcharge is 200. Re-enable at 800 + 200 and that unquoted Draft
must show 800 and 1,000 again. An existing Quote never changes.

For example, changing the professional base from 800 to 900 with a 150 surcharge leaves an
already quoted Rush Order at 950 (475 + 475). A pending choice must show 900 and 1,050 again.
Choosing Rush now freezes 525 + 525. A fee-only change to 125 does not invalidate either option;
a newly chargeable request freezes 125 even for the older Order.

**Time and display rules:**
- Order Deadline: `deadline = acceptedAt + (rush ? 3 : 7) × 24 × 60 × 60 × 1000 ms`.
- Revision Window end: `windowEnd = firstDeliverableAt + 30 × 24 × 60 × 60 × 1000 ms`; free
  eligibility requires `now <= windowEnd` (the exact boundary instant is inside the window).
- Revision turnaround Deadline: `revisionDeadline = confirmedAt + 4 × 24 × 60 × 60 × 1000 ms`.
- First Deliverable time is the Telegram message time recorded for the initial handoff.
  Neither a resend nor a revised version can change it.
- Initial work is currently overdue only while In Progress and `now > deadline_at`. A Revision
  is overdue while Confirmed and `now > turnaround_deadline_at`. Compare first readiness or
  fulfilment to the respective deadline for historical misses. Equality is on time. Due jobs
  recheck after the inclusive instant and persist misses even after late completion; skip
  Orders cancelled before the Deadline. Dashboard visibility does not wait for a job.
- Phone normalization: trim, remove spaces and hyphens, require leading `+`, check
  `^\+[1-9]\d{7,14}$`; stored as `phone_e164`.
- Display formatting: Stars and counts use Persian digits (`Intl.NumberFormat("fa-IR")`); dates
  use Jalali calendar in `Asia/Tehran`; storage and comparisons use UTC instants.

## 8. Scheduled jobs, failures and capacity

No MCP servers, brokers, or caches exist in v1. The `jobs` table in PostgreSQL is the durable
queue, and one in-process worker executes it.

### 8.1 Job kinds

| Kind | Purpose | Dedupe key | Retry policy |
|------|---------|------------|--------------|
| `invoice.ensure` | Ensure link and enqueue payment message (§4.3); try immediately after commit | `invoice:<purpose>:<targetId>:ensure` | Same as message; coalesce pending work, allow explicit retry of exhausted work |
| `telegram.send_message` | Deliver Persian bot message, ready notice, invoice message, or UI reply (private Order details by reference only, §3.4) | Event-specific stable key (for example `order:<id>:ready`, `invoice:<id>:send`, `update:<updateId>:reply:1`) | Up to 8 attempts; exponential backoff from 5 s capped at 1 h; Telegram 429 honors `retry_after` |
| `telegram.send_document` | Send Deliverable package by Order and version to Customer; forward revision `.docx` to Manager chat | `deliver:<orderId>:<version>`, `revision:<requestId>:docx:<fileUniqueId>` | Same as message |
| `order.deadline_due` | Flag `deadline_missed_at` for late or missing first readiness (§7) | `order:<id>:deadline` | Up to 5 attempts, 1 min backoff |
| `revision.deadline_due` | Flag `deadline_missed_at` for late or missing fulfilment (§7) | `revision:<id>:deadline` | Up to 5 attempts, 1 min backoff |
| `maintenance.cleanup` | Delete expired challenges/sessions and old terminal jobs except unresolved handoffs | `maintenance:<UTC date>` | Up to 3 attempts |

Notifications composes wording and enqueues `telegram.*` jobs with deterministic dedupe keys;
callers provide text only for conversational replies. Job handlers are idempotent: sending a
document/message may be repeated if a response is lost (at-least-once delivery), and the handler
marks the job done only after success. A failed job retains a redacted error code.

**Customer handoff protocol.** The durable job carries Order ID, version and optional Revision
Request ID, not a cached destination. The unique `deliver:<orderId>:<version>` key pins one
handoff. Claim it as in §8.2, then:

1. Check that the version belongs to the Order, is unsent and matches the pending state in
   §4.1. For a revised package require the linked Confirmed request. Resolve the Customer's
   current verified chat and latest matching file reference. Never send on a missing binding.
2. Outside the transaction call `sendDocument`. Require a successful document response for
   that chat with message ID and date. A timeout, private relay or job claim proves nothing.
3. Lock the Order, linked request if present, version and job. Recheck the target and binding.
   Record the returned chat, message ID and UTC message time, apply the matching transition
   in §4.1 and mark the job done in one transaction. If already recorded, return the existing
   result without touching lifecycle state. Never clear a slot by Customer phone.
4. A lost response or rollback after sending can produce a duplicate copy. Retry the same
   version under the message policy. Guard failure updates by running claim and attempt so a
   stale worker cannot undo success. Exhaustion leaves payment, request and Order unchanged.
   Show an unresolved dashboard alert with Order, version, attempts and last safe error until
   success. Do not send a Manager notification or purge this work.

**Recovery.** Under lock, retry only the matching failed handoff. Reset its attempt budget and
requeue the same key; repeated clicks cannot create parallel jobs. For an inaccessible reference,
the Manager supplies the original ZIP. Validate it as in §2.3 and compare its SHA-256 digest
before relay. Reject a mismatch or missing trusted digest. Recheck the failed target after relay,
append the replacement reference and requeue atomically. No new version, charge or window.
Without identical bytes, leave the alert open for manual resolution. Customer resends use
separate update-specific keys and only the latest successfully handed-off version; they never
perform a lifecycle transition.

### 8.2 Scheduler mechanics

- On boot and every `SCHEDULER_INTERVAL_MS` (default 5 s), the worker tries a PostgreSQL
  session-level advisory lock with a fixed constant key; only the lock holder claims work
  (single-instance discipline).
- Claiming selects due `pending` jobs in a batch (max 20) with `FOR UPDATE SKIP LOCKED`, sets
  `status = running`, `locked_until = now + timeout`, increments attempts, and commits before
  executing. Stale `running` jobs whose `locked_until` passed are reclaimed.
- Success sets `done` and `completed_at`; failure sets `pending` with the next `run_at` from the
  retry policy or `failed` when attempts are exhausted.
- `notifications` exposes an immediate flush after commit: the worker is nudged to attempt the
  new job right away; if the attempt fails, the row stays durable for the next tick.
- Graceful shutdown stops claiming, waits for the active job (bounded), releases the advisory
  lock, and closes the pool.

### 8.3 Failure matrix

| Failure | Behavior |
|---------|----------|
| Missing current price list | Block publication, new offers, binding and new fee assessments; return a Persian error. Never reseed at runtime. Frozen obligations, free confirmations and settlement need no current list. |
| Pricing unavailable while a name save requires an offer | Roll back the answer, ID changes and prompt together. Keep the previously committed step and answer. Tell the Customer in Persian that the answer was not saved and must be entered again. An offer retired on edit opening stays retired. |
| PostgreSQL unavailable | Webhook returns 5xx so Telegram retries; dashboard shows an error; scheduler retries later; no partial transaction commits. |
| Telegram API down/slow | State already committed; outbound messages/documents stay queued and retry. Pre-checkout answer failure rejects payment in Telegram and the Customer retries. Login link or refund failure surfaces an error without changing local state (refund is recorded only after Telegram accepts). |
| Process crash/restart | PostgreSQL state, jobs, challenges, and sessions survive; advisory lock is released; stale running jobs are reclaimed; stale temp files are cleaned at boot. Telegram retries unacknowledged updates; processed update ids are deduped. |
| Duplicate/concurrent updates or actions | `telegram_updates` dedupe; unique constraints on charge id, applied payment, active slot, active revision, invoice target; guarded state updates; entitlement conditional spend. |
| Invalid package / oversized upload | Persian error to Manager; temp file deleted; no Deliverable row; Telegram unattached message (if relay succeeded before DB failure) is harmless. |
| Revision `.docx` rejected | Reply with Persian reason (wrong extension, empty document, text too long); no Revision content change. |
| Telegram file reference inaccessible | Preserve the pending handoff. After exhaustion use the dashboard restoration procedure (§8.1), not a new version. |
| Deadline missed | Flag + dashboard visibility; no auto-cancel, auto-refund, or state change. |
| Lost Telegram response after send | At-least-once duplicate message/document possible; dedupe key prevents scheduled duplicates, not ambiguous retries. |

### 8.4 Capacity assumptions

Version 1 serves one Manager and the small shop's low request volume on one VPS: one Node process,
one PostgreSQL instance, one scheduler worker, one concurrent package upload at a time (50 MB
max temp), and low tens of concurrent chats. Fastify handles webhook and dashboard requests
concurrently; database transactions stay short and never span file uploads or Telegram sends.
The design does not support multiple app instances without moving scheduler locking to distributed
leasing and reviewing webhook routing (architecture evolution trigger).

## 9. Application API contracts

### 9.1 HTTP edge

All dashboard POST actions are form-encoded except the package upload (multipart field
`package`), require a valid session and `csrf_token`, and respond with 303 redirect-after-post
or re-rendered page with Persian error on guard failure.

| Method & path | Auth | Purpose |
|---------------|------|---------|
| `POST /telegram/webhook` | Telegram secret header | Receive updates (message, callback_query, pre_checkout_query); 200 after durable handling |
| `GET /manager/login` | Public | Login page with "ارسال لینک ورود" button |
| `POST /manager/login/request` | Public, rate-limited | Create challenge and send one-time link via bot to Manager chat |
| `GET /manager/login/verify?token=...` | Public | Consume challenge, set session cookie, redirect to `/manager/orders` |
| `POST /manager/logout` | Session + CSRF | Delete session and clear cookie |
| `GET /manager/prices` | Session | Current editor and publication history; optional exclusive `before` version cursor |
| `POST /manager/prices` | Session + CSRF | Publish a complete list or return the original result for a retried form |
| `GET /manager/orders` | Session | Orders queue/list with all three name entries (§5), state, Deadline, overdue markers, unresolved delivery alerts, payment summary, filters (awaiting acceptance, active, delivered, cancelled) |
| `GET /manager/orders/:orderId` | Session | Order detail: customer phone, details, Title, all three name entries (§5), state, Deadline, Payments/refunds, Deliverable versions, Revision Requests, actions |
| `POST /manager/orders/:orderId/accept` | Session + CSRF | Accept Order (Awaiting Acceptance → In Progress) |
| `POST /manager/orders/:orderId/cancel` | Session + CSRF | Cancel Order in allowed states |
| `POST /manager/orders/:orderId/deliverable` | Session + CSRF | Upload/relay `proposal.zip`: first ready, replacement before payment, or registration for a Confirmed Revision |
| `POST /manager/orders/:orderId/deliverables/:version/retry` | Session + CSRF | Requeue a failed handoff (§8.1) |
| `POST /manager/orders/:orderId/deliverables/:version/restore` | Session + CSRF | Restore matching ZIP and retry (§8.1) |
| `POST /manager/payments/:paymentId/refund` | Session + CSRF | Refund a Payment through Telegram and record it |
| `GET /manager/revisions` | Session | Submitted and Confirmed Revision Requests queue with Order link, content indicator, fee state, turnaround/overdue |
| `POST /manager/revisions/:revisionId/confirm` | Session + CSRF | Confirm Revision Request (free or paid path), start turnaround, move Order to In Revision |

**Price editor (قیمت‌ها).** Link from dashboard navigation. Show the current version and
seven labelled Star amounts and five availability switches. Below it, show prior versions newest first, with amounts, flags,
publisher (or initial setup), and local publication time. Page by version below the last
displayed row, not offset. A history cursor never selects the form defaults. To restore older
prices the Manager enters those amounts and saves a new version.

Each fresh form carries a generated UUID `form_id` separate from `csrf_token`. Require exactly
one of each, all five `<prefix>_base` fields (§6.1), `rush_surcharge`, `revision_fee` and
all five `<prefix>_enabled` choices (explicit radio values `0` or `1`; omission is invalid).
Allow all disabled and show the pause prominently. Label missing historical fields as unavailable,
not zero or disabled. Include the switches in replay comparisons.
Use text fields with numeric keyboards and ungrouped digits. Convert Persian and Arabic-Indic
digits to ASCII, accept ASCII directly and require a nonempty digit string. Reject signs,
separators, fractions, exponents, unknown fields and unsafe integers. Pricing validates §7.
Render Persian field errors without publication. Obtain the actor from the authenticated
Manager, never from form data.

A fresh ID publishes even unchanged values or an older tab's complete list. For a known ID
and identical normalized values and actor, return the original version without moving the
pointer; reject conflicting reuse. Respond with 303 to the editor, identifying the saved
version separately from the latest one. After an uncertain response reload current and history
before another save; never silently resubmit with a new ID.

### 9.2 Webhook update mapping

Accepted updates: `message` (text, contact, document, successful_payment), `callback_query`,
`pre_checkout_query`; other types are marked processed without side effects. The handler never
logs raw update bodies. Callback data is short and fits Telegram's 64-byte limit; IDs are UUIDs.

### 9.3 Bot conversation contract

Main menu (reply keyboard): `فروشگاه` | `سفارش‌های من` | `پشتیبانی` | `اطلاعات کاربری`.

- Unverified chat: `برای استفاده از فروشگاه، شمارهٔ موبایل خود را با دکمهٔ زیر به اشتراک بگذارید.`
  with contact button `اشتراک شمارهٔ موبایل`; all other inputs re-prompt verification.
- `فروشگاه`: show `نگارش پروپوزال پایان‌نامه`. Offer existing Draft resumption first.
  If all Degrees are disabled, show `ثبت سفارش جدید موقتاً متوقف است.` instead of starting
  a new Draft. End the declaration with `متن را خوانده و مفاد آن را می‌پذیرم` and show
  `تایید` (callback `decl:accept`). Recheck availability on acceptance before creating a Draft.
  1. `نام دانشگاه محل تحصیل خود را وارد کنید` (text)
  2. `مقطع تحصیلی خود را انتخاب کنید` (enabled choices in §6.1 order). Reject stale selections
     and refresh choices. If none remain, preserve partial answers for later. A saved Degree
     can continue without reselection even during a full pause.
  3. `نام رشته تحصیلی خود را وارد کنید` (free text for every Degree; §4.1)
  4. `عنوان پروپوزال خود را وارد کنید` (text)
  5. `نام و نام خانوادگی دانشجو را وارد کنید` (Student Name)
  6. `نام استاد(ان) راهنما خود را وارد کنید` (Supervisor Names, one message)
  7. `نام استاد(ان) مشاور خود را وارد کنید` (Advisor Names, one message or `بدون مشاور`).
     Save each answer before advancing. Resume at the first unanswered step, not at a
     skipped advisor entry. Do not treat silence, blank text or menu navigation as skip.
  8. Show both totals in Persian digits with عادی and `عجله دارم`. Persist a fresh offer UUID
     with Degree and applicable source version with the conversation and enqueue the prompt in the same commit.
     Buttons carry only `rush:<offerId>:no` or `rush:<offerId>:yes`. Verify chat ownership,
     Draft, step and offer ID before binding (§7). Never accept amounts from a callback.
  9. If either total changed, commit a replacement offer and prompt
     `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` without setting Rush, quoting or invoicing.
     Otherwise clear the offer and show the frozen total, Deposit and Final Payment. The
     Deposit link follows via §4.3. Superseded buttons cannot select a newer offer.
- `سفارش‌های من`: lists the Customer's Orders with Persian state labels; selecting an Order
  shows the verified owner's details including names (§3.4, §5) and state-appropriate actions: `ادامهٔ سفارش`, `ویرایش عنوان`,
  `پرداخت پیش‌پرداخت`, `پرداخت تسویه`, `درخواست بازنگری`, `ویرایش درخواست بازنگری`,
  `پس گرفتن درخواست`, `دریافت فایل‌ها` (re-sends latest handed-off version). Payment actions resend
  the stored invoice message (or ensure the invoice first).
- Awaiting Delivery: show `تسویه انجام شد؛ در انتظار تحویل`. Hide payment and Revision
  actions. The dashboard shows the pending version and recovery status. During revised delivery
  show In Revision and block another upload for that request.
- Name edits: on the Price Offer and private Order details, show field buttons for answered
  entries on an unquoted Draft: `ویرایش نام دانشجو`, `ویرایش استادان راهنما` and
  `ویرایش استادان مشاور`. Include skipped advisors. Use `edit:<field>:<offerId>` on offers
  and `name:<field>:<orderId>` on details, with field in `student|supervisors|advisors`.
  Persist the target step and Draft ID, then repeat the corresponding prompt. Accept
  `skip:<orderId>` only at the advisor step (including edit) and `cancel_edit:<orderId>`
  only while editing. Cancel-edit retains all saved answers and resumes intake (§2.2);
  it never cancels the Order. Hide name controls after Quote and reject stale writes.
- Title edit: only in Draft / Awaiting Acceptance; `edit_title` captures the new text through
  Orders.updateTitle; after acceptance the action is hidden and a stale callback is rejected with
  a Persian message.
- Revision intake: from a Delivered Order with no active Revision Request, `درخواست بازنگری`
  sets step `revision_intake` and asks for text or a `.docx`. The first content creates the
  Submitted request; subsequent text/document messages while Submitted replace text and/or the
  single document (at least one remains). The bot shows fee state and payment action when
  required; a `.docx` is forwarded to the Manager chat via job. Withdrawing clears the intake
  step.
- `پشتیبانی`: shows configured `SUPPORT_USERNAME`, `SUPPORT_EMAIL`, and `CHANNEL_URL`.
  `اطلاعات کاربری`: shows the verified phone and a short profile summary.
- Conversation state (`bot_conversations`) stores `step`, `draft_order_id`, `revision_request_id`
  and the pending offer reference; partial intake values live in the Draft Order, so restart/resume works
  from any missing field. Menu buttons remain available during intake; `/start` shows the menu
  (or verification) without deleting a Draft. Stale callbacks whose target is no longer in the
  required state receive a Persian explanation without side effects.

### 9.4 Internal module interfaces and error model

Guards throw typed domain errors (`DomainError` with a code); adapters map codes to Persian copy.
Representative codes: `CUSTOMER_UNVERIFIED`, `ORDER_ACTIVE_EXISTS`, `ORDER_INCOMPLETE`,
`INVALID_STATE_TRANSITION`, `TITLE_LOCKED`, `NAMES_LOCKED`, `STALE_OFFER`, `PAYMENT_REQUIRED`, `REVISION_ACTIVE_EXISTS`,
`REVISION_NOT_EDITABLE`, `INVALID_PRICE_LIST`, `PRICING_UNAVAILABLE`, `PACKAGE_INVALID`, `PACKAGE_TOO_LARGE`,
`SHOP_PAUSED`, `DEGREE_DISABLED`, `HANDOFF_PENDING`, `PACKAGE_MISMATCH`, `DOCX_INVALID`, `AUTH_INVALID`, `INVALID_INPUT`.

A changed offer and `REVISION_FEE_UNPAID` are committed results (§2.2), not exceptions.
Pricing receives the adapter's local invoice limits. Only authenticated Manager operations
use its editor and publication methods. Orders and Revisions use transaction-scoped Pricing.

Key interfaces (shapes only; invariants live in the modules):

```ts
// Ordering
type Degree = "clinical_subspecialty_doctorate" | "clinical_specialty_doctorate"
  | "professional_doctorate" | "phd" | "masters";
type Rate = { base: number; enabled: boolean };
type Prices = { degrees: Record<Degree, Rate>; rushSurcharge: number; revisionFee: number };
type Published<T> = T & { version: bigint; publishedAt: Date; managerChatId: string | null };
type Publication = Published<Prices>;
type Legacy = Published<{ professionalBase: number; clinicalBase: number;
  rushSurcharge: number; revisionFee: number }>;
type Options = { version: bigint; standard: number; rushTotal: number };
type Quote = { version: bigint; totalStars: number; depositStars: number; finalPaymentStars: number };
type Choice<T> = { kind: "bound"; value: T } | { kind: "changed"; options: Options };
interface Pricing {
  editor(before?: bigint): Promise<{ current: Publication; history: (Publication | Legacy)[]; next?: bigint }>;
  publish(manager: ManagerSession, formId: string, prices: Prices): Promise<Publication>;
  enabledDegrees(): Promise<readonly Degree[]>;
  options(savedDegree: Degree): Promise<Options>;
  bind(savedDegree: Degree, shownVersion: bigint, rush: boolean): Promise<Choice<Quote>>;
  revisionFee(): Promise<{ version: bigint; stars: number }>;
}
type NameAnswer =
  | { field: "student" | "supervisors"; text: string }
  | { field: "advisors"; text: string | null }; // null = explicit skip or clear
interface Orders {
  createDraft(customerPhone: string): Promise<Order>;
  selectDegree(orderId: string, degree: Degree): Promise<Order>;
  updateDraft(orderId: string, patch: Partial<{ university: string; major: string;
    title: string }>): Promise<Order>;
  saveName(orderId: string, answer: NameAnswer): Promise<Order>;
  retireOffer(orderId: string, expectedOfferId?: string): Promise<void>;
  issueOffer(orderId: string): Promise<{ offerId: string; options: Options }>;
  choose(orderId: string, offerId: string, shownVersion: bigint, rush: boolean):
    Promise<{ kind: "bound"; value: Order } | { kind: "changed"; offerId: string; options: Options }>;
  updateTitle(orderId: string, title: string): Promise<Order>;
  recordDepositSettled(orderId: string): Promise<Order>;
  accept(orderId: string): Promise<Order>;
  attachReadyDeliverable(orderId: string): Promise<Order>;
  recordFinalPayment(orderId: string): Promise<Order>;
  confirmFirstHandoff(orderId: string): Promise<Order>;
  enterRevision(orderId: string): Promise<Order>;
  completeRevision(orderId: string): Promise<Order>;
  cancel(orderId: string, manager: ManagerSession): Promise<Order>;
  markDeadlineMissed(orderId: string): Promise<void>;
  get(orderId: string): Promise<Order | null>;
  listForCustomer(phone: string): Promise<Order[]>;
  findActiveForCustomer(phone: string): Promise<Order | null>;
  listForDashboard(filter?: OrderFilter): Promise<Order[]>;
}

// Payments
interface Payments {
  getInvoiceForTarget(target: InvoiceTarget): Promise<Invoice | null>;
  createInvoice(input: { id: string; target: InvoiceTarget; amountStars: number;
    link: string; payload: string }): Promise<Invoice>;
  findInvoiceByPayload(payload: string): Promise<Invoice | null>;
  recordSuccessfulPayment(obs: PaymentObservation): Promise<{ payment: Payment; isNew: boolean }>;
  markApplied(paymentId: string): Promise<void>;
  findApplied(target: InvoiceTarget): Promise<Payment | null>; // unrefunded applied
  recordRefund(paymentId: string): Promise<void>;
  listForOrder(orderId: string): Promise<Payment[]>;
}

// Deliverables
type PreparedPackage = { ref: TelegramDocumentRef; sha256: string };
interface Deliverables {
  preparePackage(path: string, expectedDigest?: string): Promise<PreparedPackage>;
  registerVersion(input: { orderId: string; prepared: PreparedPackage;
    revisionRequestId?: string }): Promise<Deliverable>;
  recordHandoff(versionId: string, receipt: TelegramDocumentRef): Promise<Deliverable>;
  restoreReference(versionId: string, prepared: PreparedPackage, manager: ManagerSession): Promise<void>;
  latestDelivered(orderId: string): Promise<Deliverable | null>;
  currentVersion(orderId: string): Promise<Deliverable>;
  firstDeliveredAt(orderId: string): Promise<Date | null>;
  listVersions(orderId: string): Promise<Deliverable[]>;
}

// Revisions
interface Revisions {
  submit(orderId: string, content: RevisionContent): Promise<RevisionRequest>;
  updateContent(revisionRequestId: string, content: RevisionContent): Promise<RevisionRequest>;
  withdraw(revisionRequestId: string): Promise<RevisionRequest>;
  confirm(revisionRequestId: string,
    input: { feePaymentId: string | null }): Promise<
      { kind: "confirmed"; request: RevisionRequest } |
      { kind: "REVISION_FEE_UNPAID"; request: RevisionRequest }>;
  fulfil(revisionRequestId: string, handedOffAt: Date): Promise<RevisionRequest>;
  markDeadlineMissed(revisionRequestId: string): Promise<void>;
  get(revisionRequestId: string): Promise<RevisionRequest | null>;
  findActiveForOrder(orderId: string): Promise<RevisionRequest | null>;
  listForDashboard(): Promise<RevisionRequest[]>;
}

// Customer Registry and Manager Authentication
interface CustomerRegistry {
  verifyPhoneFromContact(input: { chatId: string; telegramUserId: string;
    phoneNumber: string }): Promise<Customer>;
  resolveByChat(chatId: string): Promise<Customer | null>;
  requireByChat(chatId: string): Promise<Customer>;
}
interface ManagerAuthentication {
  createChallenge(): Promise<{ rawToken: string; expiresAt: Date }>;
  verifyChallenge(rawToken: string): Promise<{ rawSessionToken: string; csrfToken: string }>;
  authenticate(rawSessionToken: string): Promise<ManagerSession | null>;
  logout(rawSessionToken: string): Promise<void>;
}

// Scheduling and notifications
interface JobScheduler {
  schedule(job: { kind: string; dedupeKey: string; runAt: Date; payload: unknown;
    maxAttempts?: number }): Promise<void>;
  retryFailedHandoff(orderId: string, version: number): Promise<void>;
  start(): void;
  stop(): Promise<void>;
}
interface Notifications {
  enqueueMessage(input: { chatId: string; text: string; replyMarkup?: ReplyMarkup;
    dedupeKey: string }): Promise<void>;
  enqueueDocument(input: { chatId: string; fileId: string; caption?: string;
    dedupeKey: string }): Promise<void>;
}
```

Application operations (entry points for adapters, each one `UnitOfWork.run`) include: verify
contact, handle bot menu/callback/intake/name edit/title/revision updates, request login and verify login,
review/publish prices, accept/cancel Order, upload Deliverable (prepare outside transaction, register inside), confirm
Revision, settle successful Payment, answer pre-checkout, refund Payment, withdraw/update
Revision, confirm handoff, retry or restore a failed send, and resend the latest delivered version. Tests target these operations and module
interfaces with fakes.

## 10. Security, audit, reports and recovery

- **Edge security**: only Caddy exposes ports 80/443; app and PostgreSQL stay on the internal
  Compose network. Caddy terminates TLS with automatic certificates. The webhook requires the
  Telegram secret header; dashboard routes require a session; login routes are rate-limited and
  single-use; all secrets are environment-only. Basic security headers are sent on dashboard
  responses; HTML output escapes all dynamic values to prevent injection; bot text escapes
  customer-provided values for HTML parse mode.
- **Input trust**: Zod validates webhook payloads, form fields, phone numbers, content lengths,
  and upload limits. Telegram `file_id` values are opaque references, never URLs fetched by the
  server. Zip archives are inspected without extraction, avoiding path traversal and decompression
  hazards. SQL goes through Drizzle parameterization; no raw string concatenation of user input.
- **Audit trail**: business tables retain timestamps, state, Payment charge ids, applied/refunded
  markers, price publications and their quote/fee references, Deliverable version metadata, and Revision lifecycle timestamps, which form the
  operational audit record. pino logs record request/job ids, operation, error codes, and state
  changes without PII. No separate audit table or event sourcing exists in v1; no reporting or
  export feature is included.
- **Backups and recovery**: Caddy and PostgreSQL data live in named volumes. A daily `pg_dump`
  (`-Fc`) runs from the host/ops timer to storage outside the container volume, retained for at
  least 14 days (recommended); secrets are backed up separately (not in the dump). Restore
  procedure: stop `app`, restore the dump into a fresh database with `pg_restore`, run
  migrations if needed, reconcile charges and sends (§11.3), start `app`, verify login page, webhook secret validation, and a dashboard
  list. RPO is the backup interval (≤ 24 h); RTO is roughly the restore time (< 1 h for a small
  shop). Telegram file bytes are not backed up by the system; destination-chat messages are kept
  undeleted so file references remain valid. Temp files are never backed up.
- **Incident handling**: rotate `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` together with
  `setWebhook`, revoke dashboard sessions by deleting `manager_sessions`, and restore the database
  if corruption is suspected. Telegram charge ids support reconciliation with the bot's Stars
  payment history.

## 11. Deployment and operations

### 11.1 Docker Compose services

| Service | Image / build | Role | Storage / exposure |
|---------|---------------|------|--------------------|
| `app` | Multi-stage Dockerfile on `node:24-bookworm-slim` running `node dist/app/server.js` | Fastify + scheduler | Internal network only; `TEMP_DIR` ephemeral; env from `.env` (not committed) |
| `db` | `postgres:17-alpine` | PostgreSQL system of record | Named volume `pgdata`; healthcheck `pg_isready`; not published |
| `caddy` | `caddy:2` with Caddyfile | Automatic HTTPS, reverse proxy to `app:3000` and container health probe to `/manager/login` | Ports 80/443; volumes `caddy_data`, `caddy_config` |

Docker logs use rotation (`json-file`, `max-size`, `max-file`). The app has no host volume except
optional ephemeral temp; PostgreSQL data is never stored in the app container.

### 11.2 Configuration and one-time setup

- Copy `.env.example` to `.env` on the VPS with file mode `600`; fill the variables listed in
  §2.1; set the domain in the Caddyfile.
- Build and start: `docker compose up -d db`, run migrations with
  `docker compose run --rm app node dist/ops/migrate.js`, then
  `docker compose up -d app caddy`.
- Register the Telegram webhook once with
  `docker compose run --rm app node dist/ops/set-webhook.js`, which calls Telegram's
  `setWebhook` for `${DASHBOARD_BASE_URL}/telegram/webhook` with
  `secret_token = TELEGRAM_WEBHOOK_SECRET` and allowed updates
  `message`, `callback_query`, `pre_checkout_query`. The Manager must have pressed Start in
  the bot chat so the bot can send login links, and the bot must have posting rights in the
  destination chat.
- Stars must be enabled for the bot; `TELEGRAM_MANAGER_CHAT_ID` is the pre-registered Manager
  chat; `TELEGRAM_DELIVERY_CHAT_ID` is the private destination chat that must never have its
  referenced messages deleted.

### 11.3 Release and operations

- Release flow: stop writers and scheduler → back up PostgreSQL → build the new image → run migrations as a one-off step
  (forward-only) → recreate `app` (`docker compose up -d app`) → smoke-check
  `/manager/login` and `getWebhookInfo` → verify scheduler startup and one job tick. Rollback
  uses the previous image and restores the backup if a migration is incompatible.
- **Cutover:** stop the old app and scheduler before the final backup. Rehearse on a copy.
  Run the appropriate pricing path once under migration control. Never seed on process startup.
  - **Fresh database:** create version 1 from §§6.1–6.2 and point to it.
  - **Before versioned pricing:** first reconstruct the original two-Degree publication
    (professional 800, clinical 1,000, surcharge 150, fee 100). Verify historical splits and
    invoices before linking Quotes and assessed fees. Stop on discrepancies. Leave unquoted
    Drafts and unassessed requests unpriced. Then follow the expansion path.
  - **Two-Degree history:** keep old rows unchanged. Distinguish legacy rows by absent added
    columns; reject partially populated rows. Require expanded shape for new inserts and the
    current pointer after migration. Lock the pointer and append one expanded version with
    both existing bases, surcharge and fee unchanged. Seed only the three missing bases and
    enable all five. For example, an existing clinical 1,000 stays 1,000, not 900. Do not
    rewrite earlier Quotes, fees, invoices or Payments. A rerun must not re-enable paused Degrees.
- **Intake conversion:** replace Major constraints with text validation. Map `medicine` → پزشکی,
  `dentistry` → دندان پزشکی, `pharmacy` → داروسازی, `internal_medicine` → بیماری‌های داخلی,
  `general_surgery` → جراحی عمومی. Preserve missing answers, saved Degrees and other details.
  Retire obsolete menu jobs and callbacks, move unfinished Major prompts to text intake and
  refresh unbound offers. Never reopen a Quote.
- **Delivery reconciliation:** before enabling the new state and slot index, inventory legacy
  initial and revised releases against Customer send receipts, jobs, Payments, subsequent
  Orders and entitlement use. Old enqueue timestamps alone are not receipts. Stop cutover
  for Manager review of missing or ambiguous evidence, conflicting slots or dependent history.
  Do not invent timestamps, remove later Orders or silently shorten Revision rights.
  For verified sends import the actual receipt. For verified unsent paid work, after resolving
  conflicts, clear false completion evidence and restore Awaiting Delivery or In Revision +
  Confirmed as applicable. Preserve the original version, payment and entitlement spend.
  Reconcile old jobs to one pending handoff per unsent version. Require a trusted digest for
  pending packages before cutover; never trust a replacement upload as its own proof.
  Verify the expanded unique index and job counts before restarting. After a restore reconcile
  sends and charges since the backup before allowing retries.
- **D11 rollout:** after the earlier upgrades, stop writers and verify that `orders` is empty
  before applying the name constraints and new conversation steps. If not, halt for review;
  do not invent names, infer skips or exempt old Quotes. Deploy the schema, bot and dashboard
  together before opening intake. On a disposable copy, race edit and selection from two
  sessions in both orders. Verify stale buttons cannot create invoices, quoted names cannot
  change, and missing answers and explicit skips remain distinct after restart.
- **Release checks:** record the verified ordinary XTR invoice bounds and Telegram source
  with the adapter; do not infer them from subscription limits. Before release, use a disposable
  PostgreSQL copy to check migration, restart, and competing sessions: hold a binding read
  while saving, reverse the order, then race two saves and retry the earlier form. Verify
  whole versions, last-commit wins, stable obligations and no duplicate publication. After
  restore check the pointer, history and frozen references before reopening writes.
- Daily operations: verify backup exists and timestamp is fresh; check container health; inspect
  logs for `failed` jobs and webhook 5xx bursts; the dashboard surfaces overdue Orders and
  Revision Requests for Manager action. `maintenance.cleanup` removes expired auth artifacts and
  old terminal job rows except unresolved handoffs.
- Runbook actions: send Manager login link from the login page; inspect failed jobs via SQL/logs
  (redacted); resend payment messages or the last handed-off version from the Customer bot;
  replace before payment or recover a failed handoff via §8.1; refund eligible Payments;
  rotate bot token and webhook secret;
  restore database from backup. 