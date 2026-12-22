---
name: spec-01
---

# Specification - 01: Telegram Bot Access, Customer Verification, and Menu

## Problem Statement

Prospective Customers reach Open Science through a Telegram bot, but the shop cannot serve an
unidentified person: a Customer is identified only by a verified mobile phone number
[ADR-001](../ADR/ADR-001.md). Before any selling flow exists, the bot must reliably receive Telegram
updates, verify a Customer's own phone number through contact sharing, keep conversation state across
restarts, deliver Persian replies through a durable outbound path, and present the four main menu
entries `فروشگاه`, `سفارش‌های من`, `پشتیبانی`, and `اطلاعات کاربری`. Without this foundation every
later capability would invent its own update handling, identity check, and message delivery.

## Solution

A single application receives Telegram updates through a secret-verified HTTPS webhook, deduplicates
each Telegram update, handles it inside one transaction that also records durable outbound job rows,
and returns the webhook acknowledgement only after durable handling. An unverified chat is asked to
share its own mobile number; Customer Registry normalizes the number to E.164 and binds the chat to
that Customer. Every other input from an unverified chat re-prompts verification and performs no shop
operation.

A verified Customer sees the Persian main menu. `اطلاعات کاربری` shows the verified phone number and a
short profile summary; `پشتیبانی` shows the configured Support Account, email, and Channel link. In
this slice the `فروشگاه` and `سفارش‌های من` entries are present and acknowledge with a short Persian
notice that the section is not yet available; their business flows are defined by later
specifications. Outbound messages are delivered by durable, retried jobs rather than by inline
Telegram calls during update handling.

## User Stories

1. As a Customer, I want to message the shop's Telegram bot, so that I can reach Open Science where I
   already chat.
2. As a Customer, I want to accept the bot's request to share my own mobile phone number, so that I am
   verified without typing a number by hand.
3. As a Customer, I want the bot to reject a shared contact that belongs to someone else, so that
   another person's phone number cannot be bound to my chat.
4. As a Customer, I want the bot to reject a malformed phone number with a Persian retry message, so
   that I know to share my contact again.
5. As a Customer, I want spaces and hyphens in my shared number to be normalized, so that a valid
   number is accepted regardless of formatting.
6. As a Customer, I want my phone number stored in E.164 form, so that the same number is one Customer
   across the system.
7. As a Customer, I want to verify the same phone number from a new Telegram chat or account, so that I
   keep the same Customer identity even if my Telegram account changes.
8. As a Customer, I want my chat bound to exactly one Customer, so that profile and Order views cannot
   mix two people's information.
9. As an unverified chat, I want every menu action, button, or text to ask me to verify my phone first,
   so that no shop operation is available before verification.
10. As an unverified chat, I want the verification prompt to include a contact-sharing button labeled
    `اشتراک شمارهٔ موبایل`, so that verifying is one tap.
11. As an unverified chat, I want a clear Persian instruction
    `برای استفاده از فروشگاه، شمارهٔ موبایل خود را با دکمهٔ زیر به اشتراک بگذارید.`, so that I know what
    to do.
12. As a verified Customer, I want the main menu to show `فروشگاه`, `سفارش‌های من`, `پشتیبانی`, and
    `اطلاعات کاربری`, so that I can navigate the shop.
13. As a verified Customer, I want `/start` to show the main menu without destroying my in-progress
    intake, so that I can return to the bot safely.
14. As a verified Customer, I want `پشتیبانی` to show the configured Support Account, email address,
    and Channel link, so that I can reach a human.
15. As a verified Customer, I want `اطلاعات کاربری` to show my verified phone number and a short
    profile summary, so that I can confirm which identity the shop uses for me.
16. As a verified Customer, I want numbers in bot messages to appear with Persian digits, so that the
    interface reads naturally in Persian.
17. As a verified Customer, I want selecting `فروشگاه` or `سفارش‌های من` in this first slice to give a
    short Persian notice that the section is not yet available, so that the bot never fails silently.
18. As a Telegram user, I want an update sent with a wrong or missing webhook secret to be rejected, so
    that only Telegram can reach the bot surface.
19. As the shop, I want a repeated Telegram update with the same update id to have no additional side
    effects, so that Telegram retries cannot duplicate replies or verification.
20. As the shop, I want a concurrent retry of an update that is still being processed to be answered so
    that Telegram retries later, so that an in-flight update is not executed twice.
21. As the shop, I want a failed update transaction to roll back and answer non-success so that
    Telegram retries it later and no partial state is kept.
22. As the shop, I want unknown Telegram update kinds to be marked processed without side effects, so
    that unrelated updates do not break handling.
23. As the shop, I want a Telegram API failure to leave the composed message queued as a durable job,
    so that a temporary outage does not lose the reply.
24. As the shop, I want scheduled outbound messages deduplicated by a stable dedupe key, so that
    retrying a flow does not enqueue duplicate notifications.
25. As the shop, I want outbound jobs to retry with backoff and honor Telegram rate limiting, so that
    deliveries recover from transient failures without hammering Telegram.
26. As the shop, I want newly enqueued replies to be attempted immediately after the transaction
    commits, so that Customers usually see quick responses while durability remains intact.
27. As the shop, I want the job scheduler to survive process restarts, reclaim stale running jobs, and
    hold a single-instance lock, so that a restart cannot lose or double-run work.
28. As the shop, I want a graceful shutdown to stop claiming work and finish the active job within a
    bound, so that deployments do not corrupt running deliveries.
29. As the shop, I want conversation step state stored in PostgreSQL per chat, so that a restart or
    deployment does not lose where the Customer was.
30. As the shop, I want bot messages escaped for Telegram HTML parse mode, so that Customer-provided
    content cannot break or inject markup.
31. As the shop, I want logs to exclude phone numbers, raw updates, and secrets, so that operational
    logs do not leak private data.
32. As the shop, I want missing required configuration to fail at boot, so that a misconfigured process
    never starts serving incomplete behavior.

## Implementation Decisions

- **Modules involved.** Telegram Surface owns the Bot Webhook Receiver, Customer Registry, and the
  menu/support/profile part of Shop & Order Conversation. Scheduling & Notifications owns the job
  scheduler and outbound message composition/dispatch. Platform supplies the Telegram Gateway seam,
  persistence/UnitOfWork seam, Clock, ID and one-time-code source, and the HTTP edge. Dependency
  direction follows the System Architecture: entry modules and scheduling call business/platform seams,
  and the Telegram Gateway is the only path to the Bot API.
- **Update ingress contract.** The webhook route compares the Telegram secret header with the
  configured secret in constant time and rejects missing or wrong secrets. A valid update is parsed and
  validated; the update id is recorded for deduplication. An already processed update returns success
  with no side effects; an unprocessed duplicate in flight returns a retry response; otherwise the
  update is handled and marked processed in one transaction. Any thrown error rolls back and returns a
  server error so Telegram retries. The webhook performs no file downloads or slow Telegram calls.
- **Supported updates in this specification.** Text messages, contact messages, and callback queries
  needed for verification and menu interaction are handled. Unknown update kinds are marked processed
  without side effects. Invoice, document, and payment updates are introduced by later specifications.
- **Customer Registry.** The registry owns Customer records and chat bindings. Verifying a contact
  accepts only a contact whose Telegram user id equals the sender's user id. Normalization trims
  whitespace, removes spaces and hyphens, requires a leading `+`, validates
  `^\+[1-9]\d{7,14}$`, and stores the result as the Customer's phone primary key. Verification upserts
  the Customer by phone and upserts the chat binding for the chat id to that phone. One chat maps to
  one Customer; one Customer may accumulate bindings from different chats/accounts. There is no
  unbinding operation in version 1; a changed phone creates a new Customer per ADR-001.
- **Identity gate.** Every bot operation first resolves the chat binding. An unverified chat receives
  the Persian verification prompt with a Telegram contact button (`request_contact: true`) and no
  shop operation is performed. The failure code is `CUSTOMER_UNVERIFIED` at module level so later
  flows can reuse the same guard.
- **Menu and profile views.** The verified main menu is a reply keyboard with the four exact Persian
  labels. `پشتیبانی` renders the configured `SUPPORT_USERNAME`, `SUPPORT_EMAIL`, and `CHANNEL_URL`
  as links or addresses; these channels remain external and human-operated, and the system neither
  ingests nor archives their conversations. `اطلاعات کاربری` renders the verified phone and a short
  profile summary. Selecting `فروشگاه` or `سفارش‌های من` before their flows exist returns a short Persian
  notice.
- **Conversation state.** Per-chat state lives in a conversation record with step and optional
  order/revision references, survives restart, and holds no business state beyond navigation. This
  slice uses the stable default/menu step; later specifications extend the fixed step set. `/start`
  shows the menu (or verification) and does not clear any draft or intake progress.
- **Telegram Gateway seam.** The single seam wraps the Bot API with typed errors carrying method,
  error code, retry-after seconds, and retryability; the production adapter uses HTTPS with bounded
  timeouts and the test fake records calls. This slice exercises message sending/editing and callback
  answering; the remaining methods needed by later specifications extend the same seam. Customer
  values inserted into HTML messages are escaped; the bot token stays only in the request URL and is
  redacted from logs.
- **Durable notifications and jobs.** Outbound messages are persisted as `telegram.send_message`
  jobs with stable event-specific dedupe keys such as `update:<updateId>:reply:1`; job dedupe keys are
  unique. Workers retry up to eight attempts with exponential backoff starting at 5 seconds capped at
  1 hour, honoring Telegram's `retry_after` on rate limiting. Delivery is at-least-once; a duplicate
  reply can occur if a Telegram response is lost after the send. The scheduler claims due pending jobs
  in bounded batches using `FOR UPDATE SKIP LOCKED`, stores a lease timestamp, reclaims stale running
  jobs, persists attempt counts and last error, and uses a single-instance session advisory lock.
  Graceful shutdown stops claiming, waits for the active job boundedly, releases the lock, and closes
  the pool. A job is marked done only after the Telegram call succeeds.
- **Number and text formatting.** Numbers shown to Customers use Persian digits; message copy is
  Persian. Phone storage and comparison never use localized digits.
- **Error and validation model.** Inputs are validated at the Telegram surface with the shared
  validation vocabulary; guards throw typed domain errors such as `CUSTOMER_UNVERIFIED` and
  `INVALID_INPUT`, which the surface maps to Persian copy. Logs are structured and redact phone
  numbers, raw update bodies, tokens, and secrets.
- **Configuration needed by this slice.** Telegram bot token, webhook secret, support username, support
  email, channel link, database connection, and scheduler interval are read from environment and
  validated at boot with fail-fast validation. The complete production configuration set is fixed by
  the operations specification.

## Testing Decisions

- A good test asserts observable behavior at a caller-visible seam and uses expected values taken from
  the requirements, glossary, or design constants, not values re-derived by the production code under
  test. Tests do not assert private helpers, internal call ordering, or implementation details.
- Testing follows the confirmed fakes-only decision: in-memory repositories emulate rows, unique
  constraints, guarded updates, and transaction rollback snapshots; the Telegram Gateway is a fake
  recording calls and returning queued results or errors; Clock, ID source, and one-time-code source
  are deterministic; the scheduler runs deterministically in tests.
- The highest seam for the bot is the update-handling application operation over a UnitOfWork with
  fake adapters, plus the webhook HTTP route exercised through the Fastify injection seam to verify
  secret validation, acknowledgement statuses, and retry semantics. Module interfaces are tested
  directly at their public seams:
  - Customer Registry: own-contact acceptance, foreign-contact rejection, normalization cases (valid
    E.164, spaces/hyphens, missing plus, too short/long), upsert by phone, chat binding replacement,
    and lookup/require behavior.
  - Conversation/menu: unverified gate for every input, verification prompt and button, verified menu
    labels, support links from configuration, profile phone display, `/start` preserving state, and
    graceful notices for not-yet-available entries.
  - Durable outbound path: job dedupe uniqueness, retry/backoff progression and cap, rate-limit
    handling, mark-done-only-on-success, stale lease reclamation, single-instance advisory lock
    behavior, immediate flush attempt after commit, and graceful stop behavior.
  - Update handling transaction: duplicate processed update returns success without side effects,
    in-flight duplicate returns retry, failure rolls back and returns server error, and unknown kinds
    are marked processed with no jobs.
- No PostgreSQL integration suite exists in version 1; SQL adapters remain thin translations backed by
  schema constraints and deployment smoke checks.

## Out of Scope

- Shop catalog and Order intake, Pricing, Order lifecycle, Deposit and other Payments, invoices,
  Manager authentication and dashboard, Deliverables and file handling, Revisions, refunds, and
  deployment packaging.
- The business behavior behind `فروشگاه` and `سفارش‌های من`, which later specifications replace the
  temporary notice with.
- Message archiving, broadcasting to the Telegram Channel, ingesting Support Account or email
  conversations, customer self-service deletion, and multiple languages.
- Additional Manager roles, polling mode, and multi-instance scheduling.

## Further Notes

This specification implements the first vertical slice of the System Design: webhook ingress, customer
identity per ADR-001, the four menu entries, and the durable Telegram outbound foundation. Later
specifications extend the same seams (Telegram Gateway methods, conversation steps, job kinds) rather
than adding parallel Telegram or scheduling code. The outbound path is at-least-once by design;
dedupe keys prevent repeated scheduling, while an ambiguous Telegram retry may still produce a
duplicate message.
