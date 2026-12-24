# System Architecture

## 1. Purpose and vocabulary

This document defines the system architecture of **Open Science** for version 1. It sits between the
[User Requirements](user-requirements.md), the [Glossary](glossary.md), and accepted ADRs on one side,
and the [System Design](system-design.md), specifications, and tickets on the other. It fixes:

- the system edge and the governing decisions that shape every module,
- the subsystem and module decomposition,
- which module owns which information and invariant,
- the end-to-end behavior across modules,
- failure and availability expectations,
- system-wide constraints,
- and the responsibility map from requirements to architecture.

Technical choices inside a module (framework, schema, HTML rendering, route layout, deployment files)
belong to System Design. The vocabulary of the [Glossary](glossary.md) is authoritative; this document
does not redefine its terms. In particular: **Customer** is identified by a verified mobile phone
number (ADR-001), an **Order** is the single engagement with one price, one Deadline and one lifecycle,
**Payment** is a positive Stars transfer labelled with its purpose, **Deliverable** is a versioned
package of the four output files, **Revision** is a formal change request with a fixed turnaround,
and **Manager** is the single operator role.

Terms used in the architecture language follow `codebase-design`: a **module** is anything with an
interface and an implementation; a **seam** is where a module's interface lives; an **adapter** is a
concrete fulfillment of an interface at a seam. Subsystems are coarse groupings of modules, not
separate deployables.

## 2. System boundary and governing decisions

### 2.1 System edge

Inside the system:

- one TypeScript application process running on a single VPS, containing the Telegram webhook
  receiver, the Manager dashboard, the in-process job scheduler, and all business modules;
- one PostgreSQL database on the same VPS, which is the system of record for all business state,
  metadata, job records, and Manager sessions/auth challenges;
- a reverse proxy in front of the process that terminates TLS for a domain and exposes only two
  authenticated or verified entry paths: the Telegram webhook and the Manager dashboard.

Outside the system, reached through explicit seams:

- **Telegram Bot API** for updates, messages, documents, Stars invoices, pre-checkout answers, and
  refunds;
- **Telegram cloud storage** for the actual bytes of Deliverable packages and Revision Request
  `.docx` files; the system stores only file references and metadata;
- the public **Telegram Channel** remains human-operated. The bot checks membership, not
  posts. **Telegram Support Account** and **Email support** are contact links only.

External prerequisites are therefore: a domain with a valid TLS certificate, a Telegram bot token,
bot administrator access to the public channel for reliable membership checks,
Stars enabled for the bot, a pre-registered Manager Telegram identity, a private Telegram destination
chat for uploaded Deliverable files, and a PostgreSQL instance.

### 2.2 Governing decisions

| # | Decision | Consequence |
|---|----------|-------------|
| D1 | **Single-process modular monolith** on one VPS: webhook, dashboard, scheduler, and all modules share one process and one codebase. | Simple deployment and shared transactions; v1 assumes a single running instance. Modules still meet only at explicit interfaces. |
| D2 | **PostgreSQL** is the single system of record. | Strong transactions and concurrency for payments, lifecycle transitions and jobs; operations must run and back up PostgreSQL. |
| D3 | **Telegram webhook over HTTPS** behind a reverse proxy on a domain; the dashboard is served on the same TLS edge. | Lower latency and resource use than polling; requires domain, certificate, reverse proxy, and webhook secret validation. |
| D4 | **Manager authentication by one-time link/code sent through the bot** to a pre-registered Telegram identity, followed by a dashboard session. | No password storage or reset flow, no Login Widget dependency; login depends on Telegram availability. |
| D5 | **Files live in Telegram, not on the VPS.** Manager uploads `proposal.zip` in the dashboard; the process streams it to the private Telegram destination chat, records the resulting file reference, and discards bytes. Customer `.docx` Revision files arrive at the bot, are recorded by reference, and are forwarded to the Manager's Telegram chat. | No durable blob store or file backup on the VPS; subject to Telegram Bot API file limits; metadata must point at Telegram messages that are never deleted. |
| D6 | **Durable in-process scheduling**: scheduled work is persisted as job records in PostgreSQL and executed by an in-process scheduler with idempotent handlers. | Restart-safe work without external cron/queue; requires single-instance discipline and idempotency. |
| D7 | **Customer identity is the verified mobile phone** normalized to E.164, per [ADR-001](ADR/ADR-001.md); Telegram account and chat are contact channels. | No Order can exist before phone verification; changing phone creates a new Customer. |
| D8 | **Manager-published prices.** Pricing owns one versioned list in PostgreSQL. Each valid save publishes the entire list immediately; the last committed save wins, even from an older dashboard tab. | No deployment or scheduled activation. A stale save can overwrite newer values, so the Manager can review earlier versions. Existing Quotes and assessed fees never change. |
| D9 | **Six availability switches** in each publication: five fixed thesis Degrees and one research project Service. | Disabling all Degrees pauses new thesis Drafts only. Saved selections retain last enabled rates (§6). |
| D10 | **Delivery requires Telegram success to the Customer.** Readiness plus satisfied Final Payment starts Awaiting Delivery. | The Service slot stays occupied until first handoff. Retrying an uncertain send can duplicate a copy. |
| D11 | **Names belong to the Order.** Required answers depend on Service. | Fixing the Quote locks intake except Title, which locks at acceptance. Named researchers gain no access. |
| D12 | **One Active Order per Customer and Service** ([ADR-002](ADR/ADR-002.md)). | Both Drafts can coexist. One focused prompt per chat limits ambiguous replies. |
| D13 | **Orders coordinates checkout** in PostgreSQL. Wallet credit is distinct from Payments ([ADR-003](ADR/ADR-003.md)). | One commit protects competing claims. A zero Quote needs no transfer. |
| D14 | **Live Channel Membership checks**, including pre-checkout. | No stale positive cache; protected interactions depend on Telegram availability. |
| D15 | **Wallet movement history and synchronous Invitation Reward** at qualifying handoff. | Credit is immediately explainable and spendable. Recording handoff depends on the Wallet write. |

## 3. Subsystem decomposition

```
        Telegram Bot API / Stars                 Manager browser
                 |  HTTPS webhook + secret           |  HTTPS dashboard session
                 v                                   v
        +-------------------- one process on one VPS --------------------+
        |  Telegram Surface      Manager Console       Scheduling &     |
        |  (entry)               (entry + auth)        Notifications    |
        |                                                                |
        |  Ordering   Payments   Deliverables   Revisions                |
        |                                                                |
        |  Platform adapters: Telegram Gateway, PostgreSQL, Clock, HTTP  |
        +----------------------------------------------------------------+
                     |                            |
                     v                            v
          Telegram Bot API / files       PostgreSQL (on VPS)
```

| Subsystem | Role | Contains |
|-----------|------|----------|
| **Telegram Surface** | Entry module for everything a Customer does in the bot, including identity verification, menu navigation, conversation flow, and inbound file handling. | Channel Access, Customer Registry, Shop & Order Conversation, Bot Webhook Receiver |
| **Manager Console** | Entry module for the Manager: authentication, dashboard views, and Manager actions that call business modules. | Manager Authentication, Manager Dashboard |
| **Ordering** | Owns the Order aggregate, its lifecycle, editable Title rule, per-Service slots, pricing, discounts, invitations, credit and Deadlines. | Pricing, Orders, Discounts, Invitations, Wallet |
| **Payments** | Owns Stars invoicing, verified settlement, Payment records, purpose labels, idempotency and recorded refunds. | Payments |
| **Deliverables** | Owns Deliverable versions, package validation, Telegram file references, upload relay, and customer delivery of packages. | Deliverables |
| **Revisions** | Owns Revision Requests, Revision Window evaluation, Free Revision Entitlement, Revision Fee decision, and revision turnaround. | Revisions |
| **Scheduling & Notifications** | Owns durable jobs, time-based checks, and outbound Persian notifications to Customers. | Job Scheduler, Notifications |
| **Platform** | Driven adapters and cross-cutting seams shared by modules; owns no business rules. | Telegram Gateway, PostgreSQL persistence adapters, Clock, ID/one-time-code source, HTTP edge |

Dependency direction is inward: entry modules (Telegram Surface, Manager Console) and Scheduling call
business modules (Ordering, Payments, Deliverables, Revisions); business modules do not call entry
modules and do not depend on Telegram or HTTP directly; they use Platform seams where external effects
are needed. Scheduling and Notifications reach the Customer only through the Telegram Gateway seam.

## 4. Subsystems and modules

### Telegram Surface

- **Bot Webhook Receiver** — verifies the Telegram webhook secret, accepts updates, deduplicates by
  update id, and maps each update to a module operation. It acknowledges updates only after durable
  handling so Telegram retries can cover transient failures. Seam: Telegram Gateway adapter (production
  and test fake).
- **Customer Registry** — owns Customer records, verified phone number (E.164), and Telegram chat/user
  bindings. Its interface exposes verifying a phone from Telegram contact sharing and resolving the
  Customer for a chat; it enforces that no Order operation is available to an unverified chat. It is the
  only module that applies ADR-001.
- **Channel Access** — checks the acting Telegram user against the public channel through
  the Telegram Gateway before each protected interaction. See §6 for exemptions.
- **Shop & Order Conversation** — renders `فروشگاه`, `سفارش‌های من`, `پشتیبانی`, `اطلاعات کاربری`,
  `کد دعوت` and `کیف پول`. It tracks one focused prompt and resumes each Order from saved
  answers. It presents Price Offers, never computes them. It shows the Customer's own
  Invitation Code, accepts another Customer's code and displays available and reserved
  Wallet credit separately from Stars due.
- **Revision File Intake** — part of the bot update handling for Submitted Revision Requests: accepts
  free text and/or a single `.docx` document, stores the Telegram reference through Revisions, and
  triggers forwarding of the document to the Manager chat.

### Manager Console

- **Manager Authentication** — owns the pre-registered Manager Telegram identity, short-lived
  single-use login challenges, and dashboard sessions. Interface: request login (sends a one-time
  link/code through the bot), verify it, authenticate a request, log out. No password login and no
  general multi-user account model in v1.
- **Manager Dashboard** — Persian dashboard pages for the Manager: Orders awaiting acceptance, active
  Orders and Deadlines, Deliverable uploads, Revision Requests, Payment state, and a price editor
  showing eight amounts, six availability switches and prior versions. The Manager can
  generate Discount Codes for either or both Services. Order lists and details show the
  relevant names, distinguishing unanswered and skipped entries. The dashboard delegates
  every action to the owning module and never writes module tables directly.

### Ordering

- **Pricing** — owns the research project rate, the five Degree choices, availability, price history and validation. The
  authenticated Manager can review and publish complete lists. The bot requests eligible choices
  and a Price Offer through Orders; Orders asks Pricing to validate the selection and calculate the Quote.
  Revisions requests the current Revision Fee independently. Pricing identifies the applicable
  version in each result. Callers never calculate amounts or infer eligibility from a bot menu.

  | Price (first five rows are thesis Degrees) | Initial Stars | Valid values in Stars |
  |---|---:|---|
  | Base Price: دکتری فوق تخصصی بالینی | 1000 | Positive integer |
  | Base Price: دکتری تخصصی بالینی | 900 | Positive integer |
  | Base Price: دکتری حرفه‌ای | 800 | Positive integer |
  | Base Price: PhD | 800 | Positive integer |
  | Base Price: کارشناسی ارشد | 700 | Positive integer |
  | Research Project Proposal Writing Base Price | 800 | Positive integer |
  | Rush Order surcharge | 150 | Nonnegative integer |
  | Revision Fee | 100 | Positive integer |

  A fresh list enables both Services and all five Degrees. Each has an independent Base Price, even when two
  amounts coincide. Validate disabled entries too, so enabling a Degree always yields valid totals.
  Initialize the first list once, never on top of Manager changes. Pricing rejects a list if any
  offered payment would exceed Telegram's supported Stars limits. Both Services share the
  Rush surcharge and Revision Fee. A zero surcharge still gives a three-day Deadline.
  The Manager cannot change the split, Deadlines, Revision Window or Free Revision Entitlement.

- **Orders** — owns Service selection, intake completeness, edits, Quote fixation, lifecycle,
  Deadline and per-Service slot. Callers ask for an offer, choose a displayed option or report
  a lifecycle event; they never sequence reservations themselves. Orders obtains rates and
  totals from Pricing, claims resources through Discounts and Wallet, and coordinates the
  transactions in §6. It accepts Clock for time decisions.
- **Discounts** — issues unique, unpredictable Discount Codes from Manager-selected terms.
  It checks scope, expiry and single use, returns the Discount Amount, and reserves, spends
  or releases a code for one Order. It never discounts Rush or a Revision Fee.
- **Invitations** — provides a reusable personal Invitation Code per verified Customer,
  registers the direct inviter and determines the single qualifying delivery per invitee.
  Orders supplies full Order existence evidence, not just the current Active Order count.
- **Wallet** — returns available credit net of holds and records each reward, reservation,
  spend, release and restoration with its source. Spending converts a hold without deducting
  twice. Credit cannot be purchased, transferred, withdrawn or applied to a Revision Fee.

### Payments

- **Payments** — owns Payment records and their purpose labels (Deposit, Final Payment, Revision Fee),
  positive XTR invoice creation, correlation with Telegram payment identifiers, idempotent settlement, and
  refund recording on the same Payment. Interface: start an invoice for a labelled purpose; apply a
  Telegram successful-payment observation; apply a refund outcome; query Payment state for an Order or
  Revision. It enforces that a given Telegram payment cannot be recorded twice and that amounts paid are
  compared against the Order's fixed Quote or the fee frozen on the Revision Request,
  never the current price list. This applies to invoice creation, retries, pre-checkout and settlement.
  Seams: Telegram Gateway and persistence adapters.

### Deliverables

- **Deliverables** — owns Deliverable versions for an Order and their Telegram file references
  (including message/chat references and file metadata), validates the `proposal.zip` package contract,
  retains old versions when a Revision produces a new version, and delivers the current version to the
  Customer only on instruction from the owning lifecycle module. Interface: register a new Deliverable
  version from a relayed upload; list/read version metadata; send a specified version to its Customer and record Telegram success;
  expose the first Deliverable time for Revision Window evaluation. Seam: Telegram Gateway/file relay
  adapter; persistence adapter. Temporary uploaded bytes exist only during the relay and are discarded
  after a file reference is obtained or the attempt fails.

### Revisions

- **Revisions** — owns the Revision Request aggregate (content text, at most one `.docx` reference,
  status Submitted/Confirmed/Fulfilled/Withdrawn, charge decision, turnaround deadline) and the
  Order-scoped Free Revision Entitlement state. It evaluates the Revision Window against the first
  Deliverable timestamp from Deliverables and Clock and decides whether a Revision is free or requires the
  Revision Fee. When payment first becomes necessary, Revisions records the amount and version
  from Pricing on the request before invoicing. Edits and retries preserve both. Operations:
  submit/edit/withdraw while Submitted;
  confirm (Submitted → Confirmed, atomically spending the free entitlement when it applies and starting
  the four-day turnaround); fulfil (Confirmed → Fulfilled, paired with a new Deliverable version);
  evaluate charge. It never derives the Revision Window from a later Deliverable.

### Scheduling & Notifications

- **Job Scheduler** — persists jobs in PostgreSQL (kind, payload, run time, dedupe key, attempt state)
  and runs due jobs in-process with a single-instance lock, retry/backoff and idempotent handlers.
  Interface: schedule a job at a time with a dedupe key, cancel, and run due work. Jobs cover Deadline
  checks/overdue visibility, time-bound Customer notifications, and version-specific delivery attempts.
- **Notifications** — composes Persian Customer notifications (for example `پروپوزال شما آماده است!`)
  and dispatches them through the Telegram Gateway seam with idempotency keys, persisting delivery
  attempts as jobs. Business modules request notifications after a state change; Notifications owns
  wording and delivery, not lifecycle decisions.

### Platform

- **Telegram Gateway** — the single seam for the Telegram Bot API: checking membership, sending messages/documents,
  forwarding/copying a stored document by file reference, answering pre-checkout queries, creating
  Stars invoice links, and refunds. Production adapter uses HTTPS to Telegram; a test fake fulfills the
  same interface.
- **Persistence adapters** — each module accesses its own tables through its own repository seam.
  Cross-module state changes happen through module interfaces inside a database transaction where
  atomicity is required (for example entitlement spend plus Revision confirmation).
- **Clock, ID, and one-time-code source** — injected seams so Deadlines, Revision Windows, challenges,
  and session expiry are deterministic in tests.
- **HTTP edge** — one process serves the webhook path and the dashboard path behind the reverse proxy;
  TLS terminates at the proxy.

## 5. Information ownership

| Information | Owner | Store | Key invariants |
|-------------|-------|-------|----------------|
| Customer identity, verified phone, Telegram chat binding | Customer Registry | PostgreSQL | Phone is E.164 primary key; one phone is one Customer; no Order without verified phone (ADR-001). |
| Bot conversation step state | Telegram Surface | PostgreSQL | Per-chat state survives restart; no business state is kept only in conversation state. |
| Order details, Service, Rush Order, state, Deadline, Title | Orders (Quote calculated by Pricing) | PostgreSQL | One Active Order per Customer and Service; Title editable only until acceptance; state transitions only from valid states; quoted total = Deposit + Final Payment; Deadline = acceptance + 7 or 3 whole 24-hour periods. |
| Price list and publication history | Pricing | PostgreSQL | One current version; new publications retain eight amounts, six availability flags, publication time and Manager identity. Earlier versions are immutable. |
| Degree selection and Major | Orders | PostgreSQL | A saved selection, not an old button, establishes eligibility during a pause. Major is free text for every Degree. |
| Student Name, Supervisor Names, Advisor Names | Orders | PostgreSQL | One free-text entry per answer, not separate people or verified identities. Student Name and Supervisor Names must be nonblank. Advisor Names may be unanswered in a partial Draft, explicitly skipped, or supplied. |
| Researcher names, Study Type, Additional Details | Orders | PostgreSQL | Names are answers, not identities. Missing legacy Study Type differs from explicit uncertainty. |
| Focused prompt | Shop & Order Conversation | PostgreSQL | Bound to verified chat, Order and step. Switching does not discard answers. |
| Pending Price Offer | Orders | PostgreSQL | Bind both options, inputs, source version and intake revision to verified Customer, chat and Draft. No reservation yet. |
| Frozen Quote | Orders | PostgreSQL | Retain source rates, selected option, discount, Wallet contribution, net total and split. Never reprice. |
| Discount Code and Discount Reservation | Discounts | PostgreSQL | One code per Order; one exclusive claim shop-wide, even across Services. |
| Invitation Code, direct inviter, qualifying Order | Invitations | PostgreSQL | One immutable inviter at most; no cycles; reward keyed by invitee, not Order. |
| Wallet movements | Wallet | PostgreSQL | Each effect once per source; no negative available credit. Restoration requires cancellation, not a refund. |
| Assessed Revision Fee | Revisions | PostgreSQL | Freeze amount and source version once per chargeable Revision Request, independently of the Order Quote. |
| Payment, purpose, amount, Telegram payment identity, refund | Payments | PostgreSQL | Settlement idempotent per Telegram payment; refund recorded on the same Payment; release requires satisfied Final Payment (zero or verified settlement). |
| Deliverable versions, package metadata, Telegram file references, successful send per version | Deliverables | PostgreSQL metadata; Telegram bytes | Versions append-only and older versions retained; package has the required four files; file bytes never stored durably on the VPS; references are never orphaned by deleting Telegram messages. |
| Revision Request, status, text/`.docx` reference, charge decision, turnaround | Revisions | PostgreSQL metadata; Telegram bytes for `.docx` | Content editable/withdrawable only while Submitted; free entitlement spent at most once and only on confirmation inside Revision Window; window anchored to first Deliverable; turnaround fixed at four days. |
| Revision Window / Free Revision Entitlement state | Revisions | PostgreSQL | Derived/evaluated against first Deliverable time and Clock; never extended by later Deliverables. |
| Manager identity, login challenges, dashboard sessions | Manager Authentication | PostgreSQL | Single Manager Telegram identity; challenges single-use and short-lived; session expires. |
| Jobs, notification attempts and dedupe keys | Job Scheduler / Notifications | PostgreSQL | Every scheduled effect survives restart; handlers idempotent; single-instance execution lock. |
| External channel links and secrets | Configuration | Environment/config | Public channel identifier and contact links are configuration, not business records; bot token and webhook secret are not stored in business tables. |

## 6. End-to-end behavior

1. **Access and invitations.** Allow membership guidance and support contacts without
   membership or phone verification. Check Channel Membership live for all other Customer
   interactions, including contact sharing and pre-checkout on old invoices. Never gate
   Manager authentication, settlement or refund evidence, Order notifications or paid
   delivery on Customer membership. Customer Registry verifies the sender's own shared
   contact and resolves the E.164 Customer before shop access. A verified Customer can
   register another Customer's Invitation Code once before **any** Order, including a
   legacy Draft or Cancelled Order. Serialize registration with first Draft creation and
   competing registrations so self-invitation and cycles cannot commit.

2. **Intake and checkout.** Select a Service in `فروشگاه`. Require explicit Declaration
   acceptance (`تایید`) before creating each Draft, not on resume. Orders checks availability
   and claims the Customer's slot for that immutable Service in one transaction. Draft,
   Awaiting Acceptance, In Progress, Awaiting Final Payment and Awaiting Delivery occupy it.
   Resume the first unanswered step. Switching through the menu invalidates the previous
   prompt; reject stale replies and ask for clarification rather than guessing an Order.

   - **نگارش پروپوزال پایان‌نامه**: University, enabled Degree, free-text Major for any
     Degree, Title, Study Type, Student Name, Supervisor Names, optional Advisor Names.
   - **نگارش پروپوزال طرح تحقیقاتی**: University of the study, Title, Study Type, Principal
     Researcher Name, optional Other Researcher Names. No Degree or Major.
   - Both use the [ten Study Type choices](user-requirements.md), including explicit
     uncertainty. Collect optional Additional Details (text only, at most 500 words),
     optional Discount Code and a Wallet choice. Distinguish a skip from an unanswered
     prompt. Require nonblank mandatory text. Study Type never affects price or Deadline.

   **Price Offer.** For each option, subtract the Discount Amount from Base Price
   (round the integer 1–99% discount up, capped at Base Price), add the surcharge only for Rush
   (`عجله دارم`), then subtract the maximum available Wallet credit up to that subtotal
   if selected. Show both net totals. At most one code applies. A code must cover this Service and be unspent,
   unreserved and unexpired. Interpret Discount Expiry in Tehran time; a date alone
   includes that entire day. No new reservation is possible at or after expiry.

   **Selection.** In one transaction verify ownership, focused action, complete intake
   and current offer, then recompute both options against current eligible rates and
   resources. If either total changes or selected credit or code is lost, refresh and
   require a new choice. A publication number alone does not invalidate matching terms.
   Accepted edits to intake or checkout choices invalidate old buttons even at equal
   totals. Serialize edits with selection. Fix the Quote once, reserve the code and
   selected credit exclusively, and lock every answer except Title. Title remains
   editable until acceptance. A reservation survives code expiry.

   **Deposit.** Round half the net Quote up; Final Payment is the remainder. For example,
   800 less 10% plus 150 Rush less 201 credit gives 669 Stars: 335 now and 334 later.
   Invoice only a positive Deposit. On verified settlement, record the Payment, spend
   both reservations if present and move to Awaiting Acceptance atomically. At zero,
   perform the same spend and transition inside selection without invoice or Payment.

3. **Acceptance and production.** The Manager logs in to the dashboard with a one-time bot-delivered
   link/code. The Manager accepts the Order; Orders fixes the Deadline as acceptance plus 7 days, or
   3 days for a Rush Order, and moves it to In Progress. The Manager uploads `proposal.zip` in the
   dashboard; Deliverables streams it to the private Telegram destination chat, obtains and records the
   file reference and metadata, discards the bytes, and Orders enters Awaiting Final Payment
   only for a positive remainder. At zero, proceed directly to Awaiting Delivery.
   Notifications informs the Customer that the proposal is ready (`پروپوزال شما آماده است!`) once it is
   first ready, even before the Deadline. The Deadline measures readiness, not payment or handoff.
   The Job Scheduler tracks Deadline/overdue work across restarts.
4. **Final Payment and delivery.** In the transaction recording verified Final Payment,
   or the readiness transaction for a zero remainder, enter Awaiting Delivery and schedule
   the version-specific send. A one-Star Quote needs only its Deposit. Never invoice zero.
   After commit, Deliverables sends `proposal.zip` to the Customer's verified chat. Only Telegram
   success for that send counts, not upload to the private chat, queueing or a read receipt.
   Record the successful send and move to Delivered atomically, freeing the slot and anchoring
   the Revision Window to that first successful handoff. In that same commit, Invitations
   identifies the first successful delivery of a settled Order without prior refund for
   this invitee, regardless of creation order or a zero Quote. Credit the direct inviter
   alone with 200 permanent Wallet units once per distinct invitee, without a count limit.
   Serialize competing deliveries and refund observations. Later refunds never claw back
   a reward; resends and Revision versions cannot earn another.

5. **Revision flow.** After delivery, the Customer submits text and/or one `.docx`. The bot forwards
   the document to the Manager's Telegram chat; the dashboard shows text and file metadata.
   The Customer may edit or withdraw the Submitted Revision Request until confirmation.
   Revisions checks the unspent entitlement and one-month window at submission and again at
   confirmation. If the request is chargeable at submission, freeze the fee then. If the window
   expires while a free request waits, freeze the fee at the first confirmation attempt requiring
   payment. In either case Payments invoices that amount and confirmation waits for verified,
   unrefunded payment. On the free path, confirmation atomically spends the entitlement.
   Confirmation moves the Order to In Revision and starts the four-day turnaround. The Manager
   uploads a new Deliverable version. Register it and schedule its delivery atomically, retaining
   older versions. While sending, the request stays Confirmed and the Order stays In Revision
   without occupying the slot. On Telegram success, record handoff, mark the request Fulfilled
   and return the Order to Delivered together. Never restart the Revision Window.
6. **Orders and profile views.** `سفارش‌های من` renders the Customer's Orders and their current state.
   Only the verified owner can see the names in the bot's Order details;
   `اطلاعات کاربری` renders the Customer's profile. `پشتیبانی` shows the configured Support Account,
   email address, and Channel link.
7. **Cancellation and terminal states.** Cancelled is reachable only through an explicit Manager action
   from Draft, Awaiting Acceptance, In Progress or Awaiting Final Payment. Release only
   that Service's slot. In the same commit release unspent reservations, or, after Deposit
   satisfaction, restore spent Wallet credit once and leave the code spent. Cancellation
   is never automatic and issues no refund. A Payment refund alone changes neither claim.
8. **Manager publication.** The authenticated Manager saves eight amounts and six
   availability flags together through Pricing. Commit makes the new version current.
   The dashboard shows the saved version. To restore earlier prices, the Manager can enter those
   amounts and publish a new version without rewriting history.

   For example, a Rush Order quoted at 800 + 150 keeps its 475-Star Deposit and 475-Star Final
   Payment even if the Manager raises the base to 900 before payment. A new Rush Quote is then
   1,050 Stars, split into two payments of 525. A later chargeable Revision uses the fee current
   when first assessed, not the fee from either Order Quote.

9. **Pause and resume.** Hide disabled Degrees from new selections. If none are enabled, show
   a Persian pause notice instead of creating a thesis Draft. Preserve Drafts without a Degree
   for resumption. A Draft with a saved Degree can continue even during a full pause. While
   disabled, Pricing uses the last publication in which that Degree was enabled for **both**
   its Base Price and the Rush surcharge. Later edits while disabled affect neither total.
   Re-enabling restores current rates for unquoted Drafts; step 2 still checks both totals.
   Changing Degree forfeits the previous selection; changing chat focus does not.
   A research project Draft qualifies at creation: disabling that Service blocks only
   new Drafts and preserves its last enabled base and Rush rates until re-enabled.
   Quotes, Payments and Revisions continue normally.

## 7. Failure and availability boundaries

- **Single VPS / single process.** There is no high availability in version 1. A process or VPS outage
  stops webhook handling, the dashboard and the scheduler together. Telegram retries undelivered webhook
  updates; on restart, PostgreSQL state and durable jobs resume; dashboard sessions may require login
  again. Recovery relies on restarting the process and restoring PostgreSQL from backup.
- **Database unavailable.** Requests fail without recording business state; webhook responses are
  non-2xx so Telegram retries; dashboard actions surface an error; jobs stay pending. No partial
  settlement or lifecycle transition may be committed.
- **Membership unavailable.** Fail closed on unknown membership. Offer guidance, support
  and retry without changing the Draft. Reject or let pre-checkout expire rather than
  approve without evidence. Never discard a successful transfer because membership changed.
- **Competing claims.** Serialize selection against Wallet movements and code claims across
  Orders. A failed reservation rolls back the entire selection. A losing Customer receives
  an updated offer, never a partial hold or an invoice against stale terms. Replay cannot
  duplicate a spend, restoration or reward. If recording a handoff and reward fails, retry
  the same version under the uncertain handoff rule below.
- **Telegram unavailable or slow.** Outbound notifications and file delivery are retried through durable
  jobs; settlement does not depend on immediate delivery. Pre-checkout answers are time-limited by
  Telegram; failure rejects payment in Telegram and the Customer can retry. If Telegram loses access to a
  stored file, the system cannot resend it from the VPS because bytes are not kept locally; therefore
  destination-chat messages referenced by metadata are never deleted.
- **Failed or uncertain handoff.** Retry the same version with bounded backoff, including when
  Telegram may have sent it but the response was lost. After exhaustion show the failed send on the
  Manager dashboard for recovery. Keep the pending state and payment evidence. A duplicate document is possible;
  deduplicate completion by Order and version so retries never charge again, create another
  version, free a later Order's slot or move the Revision Window.
- **Price publication.** Invalid or failed saves leave the current list intact and return a Persian
  error. Serialize publications with Draft creation, Degree selection, Quote and fee decisions so each sees one complete version,
  never a mixture. If no current list is available, block new pricing decisions rather than
  falling back to initial amounts. Existing invoices need only their frozen amounts. After an
  uncertain save response, reload the current list and history before resubmitting.
- **Payment uncertainty.** An unpaid or failed Stars payment leaves the Order in its prior state (no
  Deposit means still Draft; unpaid Final Payment means still Awaiting Final Payment; unpaid Revision Fee
  does not start a charged Revision). Payments are recorded only from verified Telegram settlement
  observations; duplicate observations are idempotent. Refund results are recorded on the same Payment.
- **File limits.** Telegram Bot API bounds upload/send size (50 MB for bot uploads/sends) and file
  download size (20 MB); the architecture avoids server-side downloads. Dashboard uploads and inbound
  documents above Telegram limits are rejected with a clear Persian message. Temporary relay buffers are
  cleaned up on success and failure.
- **Deadline overrun.** A missed Deadline does not auto-cancel or auto-compensate an Order; the overdue
  state is visible in the dashboard and handled by the Manager. The same due-time tracking applies to the
  four-day revision turnaround.
- **Concurrency and retries.** Although the process is single, Telegram retries and asynchronous
  callbacks create repeated observations. Webhook updates are deduplicated; Payment settlement and job
  handlers are idempotent; lifecycle transitions are guarded in transactions; the active-order slot and
  entitlement spend are enforced atomically.
- **Security edge.** Only the webhook and dashboard are publicly reachable through the TLS reverse
  proxy. The webhook requires Telegram's secret header; the dashboard requires a valid Manager session;
  one-time challenges are single-use and short-lived; secrets stay in configuration/environment; logs
  exclude phone numbers, names, titles, codes, free text and file contents.

## 8. System-wide constraints

- **Implementation stack**: TypeScript on Node.js, one codebase, tested with Vitest and TDD per project
  rules. Modules meet only at explicit interfaces; seams have production and test adapters where
  behavior varies (Telegram Gateway, Clock, one-time-code/ID source, persistence).
- **Single-instance assumption**: one process and one scheduler instance in version 1; job execution uses
  a single-instance lock so a restart cannot double-execute concurrent runs.
- **Persistence**: PostgreSQL holds all durable business state, metadata, jobs and sessions; timestamps
  are stored as UTC instants; time-dependent policy evaluates against the injected Clock.
- **Telegram constraints**: updates arrive by HTTPS webhook with secret validation; customer-facing
  messages and buttons are Persian; Stars payments use Telegram's native invoice flow with pre-checkout
  answering and verified successful-payment observations; refunds use Telegram's refund path.
- **Numbers and durations**: all prices are whole Stars under D8; Deposit rounds up and Final
  Payment takes the remainder; order Deadline uses 7 or 3 whole 24-hour periods from acceptance; Revision
  turnaround is 4 days; Revision Window is one month after the first Deliverable and is never extended.
- **Privacy**: Customer identity follows ADR-001; only required personal data (verified phone, Telegram
  binding, intake answers and request content) is kept. Keep names and free text
  out of notifications, callback payloads and payment metadata. File bytes stay in Telegram.
- **External human channels**: Telegram Channel, Support Account, and Email support remain outside the
  system. The bot checks membership but does not read posts or support conversations.
- **Deployment**: one VPS, reverse proxy, one application process, PostgreSQL on the same host; the
  dashboard and webhook share the domain's TLS edge.

## 9. Requirements responsibility map

| Requirement | Responsible architecture element |
|-------------|----------------------------------|
| Persian language | Persian copy in Telegram Surface, Notifications, Manager Console; Persian requirement labels in Pricing/Revisions policy |
| Shop, own Orders, support and profile | Shop & Order Conversation; Customer Registry; Channel Access (§6, step 1) |
| Declaration, University, Title and shared intake | Orders and Shop & Order Conversation (§6, step 2); Study Type, optional Additional Details and edits |
| Thesis Proposal Writing | Orders: Degree, Major, Student Name, Supervisor Names, Advisor Names; Pricing by Degree |
| Research Project Proposal Writing | Orders: Principal Researcher Name and Other Researcher Names; independent Pricing |
| Manager prices and pauses | Manager Dashboard → Pricing (D8–D9); standard and Rush options, shared surcharge and Revision Fee |
| Discount Codes | Manager Dashboard → Discounts for issuance; Orders coordinates reservation and spend |
| Invitation Code and Wallet menus | Shop & Order Conversation → Invitations and Wallet; qualifying delivery (§6, step 4) |
| Price Offer, Quote, Deposit and Final Payment | Pricing and Orders (§6, step 2); Payments only for positive Stars; cancellation (§6, step 7) |
| Preparation, readiness and release | Orders, Job Scheduler and Notifications (§6, steps 3–4); Deliverables after satisfaction |
| Delivery of `proposal.zip` with four files | Deliverables validates `proposal.pdf`, `proposal.docx`, `slides.pdf`, `slides.html`; successful send → Delivered |
| Single free Revision for 1 month after files | Revisions Revision Window + Free Revision Entitlement, anchored to first Deliverable |
| Revision via `.docx` or text, editable until confirm | Shop & Order Conversation/Revision File Intake, Revisions Submitted state; forward `.docx` to Manager chat; dashboard display |
| 4-day revision turnaround | Revisions Confirmed → Fulfilled deadline; Job Scheduler tracking |
| Extra/late Revision, initially 100 Stars | Pricing supplies rate; Revisions freezes fee; Payments collects it |
| Manager edits prices and toggles Degrees | Manager Authentication → Manager Dashboard → Pricing; versioned publication (D8–D9) |
| Telegram Channel, Support Account, Email support | External human-operated channels; links plus live Channel Membership check |
| Telegram Native Payment (Stars) | Payments + Telegram Gateway seam |
| Backend on VPS, Database | Single-process deployment decision D1; PostgreSQL D2; reverse proxy/TLS D3 |
| Manager Dashboard | Manager Console; Manager Authentication; actions delegated to business modules |
| Manager accepts Orders, uploads Deliverables, confirms Revision Requests | Manager Dashboard → Orders, Deliverables (dashboard upload relay per D5), Revisions |
| Customer identity by verified phone | Customer Registry, ADR-001 |

## 10. Rationale and evolution

- **Why a single-process modular monolith.** Version 1 is operated by one Manager on one VPS with low
  concurrency. Sharing a process gives simple deployment, one database transaction for cross-module
  invariants, and strong locality for maintenance, while deep modules keep seams intact if deployment
  later splits. Separate services with network APIs were rejected as operational overhead without a v1
  benefit.
- **Why PostgreSQL.** Payments, lifecycle transitions, and durable jobs need reliable transactions and
  concurrent access from bot and dashboard activity. SQLite's simpler file backup was rejected because
  its single-writer limits and migration path are a poor fit for settlement correctness.
- **Why webhook and a TLS domain.** A dashboard already requires domain and TLS; webhook adds lower
  latency and resource use than long polling. Polling remains a future adapter behind the Bot Gateway
  seam if no domain is available.
- **Why Manager one-time link/code via bot.** It avoids password management and Login Widget domain
  registration, ties login to a pre-registered Telegram identity, and fits the single-Manager model.
- **Why Telegram file storage.** It removes VPS disk, backup, and cleanup operations for Deliverables and
  Revision files. The cost is dependence on Telegram and its file-size limits. Manager uploads relay
  through the dashboard to avoid pulling work out of the dashboard, while customer Revision files are
  forwarded to the Manager chat because server-side download is limited to 20 MB and unnecessary.
  A future S3-compatible adapter can replace the Telegram file seam without changing owning modules.
- **Why in-process durable scheduling.** Durable job records give restart safety while keeping tests
  deterministic through Clock injection. OS cron was rejected because it fragments business logic and
  complicates testing. If multiple instances are ever needed, the scheduler becomes a separate process
  or uses PostgreSQL-based leader leasing; module interfaces stay unchanged.
- **Why version the full price list.** Prices and availability fit in one save. Unlike independent updates,
  one publication cannot expose a new base with an old surcharge. Keeping prior versions explains
  historical Quotes and helps recover from stale-tab overwrites without introducing conflict
  resolution. Freezing Quotes protects Customers but allows old unpaid Drafts to retain old prices.
- **Upgrade from two Degrees.** Publish an expanded list once, preserving both existing Base
  Prices, the surcharge and the Revision Fee. Seed only missing Degrees from §4 and enable all
  five at migration. For example, an existing clinical specialty rate of 1,000 stays 1,000;
  900 is the fresh-install default. Never rewrite historical publications, Quotes or assessed
  fees. Preserve saved Degree selections and other answers, map legacy Major codes to their
  Persian labels, replace old menus with text intake and refresh pending Price Offers.
- **Why separate settlement and handoff.** PostgreSQL and Telegram cannot commit together.
  A durable send job protects paid work across restarts. Accepting a possible duplicate copy
  avoids waiting for manual review on every uncertain send.
- **Why replace the Price Offer after a name edit.** Selection locks the answers as well as
  the price. Comparing totals alone cannot tell whether an old button refers to the answers
  the Customer intended to submit. A fresh offer costs one extra prompt but removes that ambiguity.
- **Upgrade to two Services.** Treat every pre-expansion Order as a thesis Order. Preserve
  ownership, state, saved answers, eligibility, frozen amounts, Payments, Deliverables and
  Revision history. Extend the current publication once with the enabled research project
  rate of 800 without rewriting history. Change slot enforcement before admitting concurrent
  Drafts. Reissue pending offers; allow older unquoted Drafts to supply new answers and use
  discounts and Wallet credit, but require no new information. Never infer an unknown Study
  Type from absence. Existing Customers receive personal codes; any prior Order bars inviter
  registration. Do not infer invitations or rewards from historical deliveries.
- **Why coordinate in Orders.** Selection, satisfaction and cancellation already change Order
  state. A separate checkout module would split those guards. Discounts and Wallet retain
  their own rules so neither bot nor dashboard has to undo partial claims. Movement history
  costs more storage than a balance alone but explains why reserved credit is unavailable.
- **Target versus rollout.** This document defines the target. Earlier System Design,
  specifications and deployed behavior are not evidence that the expansion is live.
- **Evolution triggers.** Multiple managers/roles extend Manager Console and identity; horizontal scaling
  requires multi-instance scheduling/locking and webhook routing; larger files or stricter retention
  require an object-storage adapter; high availability moves PostgreSQL off-host.
