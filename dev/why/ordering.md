---
name: ordering.md
---

# Ordering

## Quote is frozen on the Order once intake is complete

**Id:** 6ef0e293-5c49-41a1-a158-30926b014352
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 17 and Implementation Decisions ("Pricing policy", "Order persistence"); dev/system-design.md §5 Information ownership; `src/modules/ordering/index.ts`
**Revisit when:** Pricing stops being code constants, or Orders gains an explicit re-quote operation

`Orders.updateDraft` calls `Pricing.quote` only for a Draft whose Degree, Major, Title, and
Rush choice are all present, and copies the three amounts onto the Order as `totalStars`,
`depositStars`, and `finalPaymentStars`. Nothing re-derives the quote when it is displayed,
invoiced, or settled: the bot renders the stored fields and Payments compares against them.

**Reason:** the quote is the amount the Customer agreed to. Deriving it at read time would let a
later change to the Pricing constants silently re-price an Order that is already being paid — the
Deposit invoice and the later Final Payment could disagree, and the Customer would be shown an
amount they never agreed to.

**Rejected alternative:** keep only Degree and Rush on the Order and compute the quote wherever it
is needed (display, invoice, pre-checkout, settlement). Rejected because every caller would then
need Pricing and would silently follow price changes, turning the single owner into "whoever
asks", and the two payment halves could no longer be guaranteed to match.

## Every quote total must be even

**Id:** 347d1731-ba10-4727-ade2-b61bc52dfcf6
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/user-requirements.md items 6–8; dev/specs/spec-02.md "Pricing policy" and "Order persistence"; `src/modules/ordering/index.ts` (`createPricing`, `validateDraft`)
**Revisit when:** a base price, the Rush surcharge, or the equal-halves rule changes

`Pricing.quote` returns `totalStars / 2` for both halves with no rounding, and the Order
persistence invariant requires Deposit and Final Payment to be equal positive whole Stars summing
to the total. Version 1's constants — base 800 and 1000, Rush surcharge 150 — are all even, so
every reachable total (800, 950, 1000, 1150) is even and both halves are whole.

**Reason:** halving is exact only for even totals. The constants were chosen for their prices, not
for that property, so nothing in the code states or enforces the dependency.

**Consequence:** an odd base price or an odd surcharge yields fractional Stars and breaks the
persistence invariant at the first complete Draft, with no error pointing at the price constant.
Change prices in pairs, or add an explicit rounding rule and update the invariant with it.

## Title-lock is enforced when saving an edited Title, not only when offering the action

**Id:** b51993b3-69ec-439e-a952-51c2b51b1d1a
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user stories 34–35 and Implementation Decisions ("Order lifecycle in this slice", "Error codes"); dev/system-design.md §4.1 and §9.3 ("Title edit"); `src/modules/ordering/index.ts` (`updateTitle`); `src/app/operations/index.ts` (`editTitle`, `submitEditedTitle`); tests/tdd/spec-02-ticket-05-test-01.ts
**Revisit when:** Title becomes editable after acceptance, or acceptance no longer races an open Title-edit prompt

`ویرایش عنوان` is offered only in Draft and Awaiting Acceptance, the callback re-checks those states
before prompting, and `Orders.updateTitle` checks the state again on save and rejects every other
state with `TITLE_LOCKED`. Only those two states allow the change; an edit already in progress when
the Manager accepts the Order is stopped when the new text is saved and leaves the Title unchanged.

**Reason:** the Manager can accept an Order while the Customer is still typing a new Title, so hiding
the button and checking state when the callback arrives cannot protect an Order that was editable at
prompt time. Enforcement has to sit on the write path so a save started before acceptance cannot
change a locked Order.

**Rejected alternative:** rely only on hiding the action and checking state when the callback opens
the edit prompt. Rejected because the state can change between the prompt and the reply, leaving an
open edit conversation able to write to an Order whose Title is already locked.

## A recorded missed Deadline outranks state while Clock-derived overdue is state-scoped

**Id:** a09cd4be-6a5d-4a9b-a83d-a2820628e7a9
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 31 and 33 and Implementation Decisions ("Deadline job and overdue visibility"); dev/system-design.md §7 ("Overdue visibility"); `src/modules/ordering/index.ts` (`isOrderOverdue`); tests/tdd/spec-03-ticket-03-test-03.ts
**Revisit when:** Deadline job timing changes, or delivered and cancelled Orders stop keeping a historical missed-Deadline marker

`isOrderOverdue(order, now)` returns true whenever `deadlineMissedAt` is set, regardless of
the Order's state or the Clock. Only when no miss was recorded does it require the state to be
In Progress or Awaiting Final Payment and `now` to be strictly after `deadlineAt`.

**Reason:** the two branches answer different questions. The persisted marker records that the
Order was already late while it was eligible, so a later delivery or cancellation does not erase
that history; the Clock branch surfaces an overdue Order before the Deadline job has run, but only
for the two states still on the clock, so Delivered, In Revision, and Cancelled Orders do not
become overdue as time passes. Strict `>` follows "past its Deadline"; at the exact Deadline only
a recorded marker shows overdue.

**Rejected alternative:** apply the state filter to the persisted marker too, or derive overdue
from the Clock alone. Applying the state filter first would hide a recorded miss once the Order
leaves those states, and Clock-only derivation would miss a recorded miss after delivery and mark
finished Orders overdue later.

## Acceptance fixes the Deadline from the Clock and stores it once

**Id:** 95bb5ec4-e343-45a1-9826-309a8857714b
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 22–25 and Implementation Decisions ("Acceptance"); dev/system-design.md §4.1 ("Deadline") and §7; `src/modules/ordering/index.ts` (`accept`); `src/app/operations/index.ts` (`acceptOrder`); tests/tdd/spec-03-ticket-04-test-01.ts
**Revisit when:** a Manager can extend a Deadline, or acceptance can be re-run after the Clock changes

`Orders.accept` reads `acceptedAt = clock.now()` and computes `deadlineAt` as
`acceptedAt + (rush ? 3 : 7) × 24 × 60 × 60 × 1000` ms in the same guarded transition, writing
both timestamps onto the Order. Nothing derives or overwrites `deadlineAt` later: a repeated or
stale acceptance fails with `INVALID_STATE_TRANSITION`, and advancing the Clock leaves the stored
Deadline unchanged.

**Reason:** the Deadline is the date agreed when the Order is accepted, so it is fixed at that
instant like the frozen quote. Recomputing it from `acceptedAt` at read time would let a later
change to the Rush policy or day-count constants silently move deadlines for Orders already in
progress; recomputing on a retry would let a second submission after the Clock advanced extend
the Deadline.

**Rejected alternative:** store only `acceptedAt` and derive `deadlineAt` from it with the
current policy whenever overdue visibility, a job, or the dashboard needs it, or recompute on
each acceptance call. Rejected because policy changes would retroactively re-date accepted Orders
and repeated submissions would become a way to extend a Deadline without a Manager action.

## Acceptance and its Deadline job commit in one transaction

**Id:** 2439166a-aa8b-40b3-8713-a174cd3b6e9c
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user story 25 and Implementation Decisions ("Acceptance", "Orders list and detail"); dev/system-design.md §2.2 and §4.1; `src/app/operations/index.ts` (`acceptOrder`); tests/tdd/spec-03-ticket-04-test-02.ts
**Revisit when:** the scheduler can reconcile accepted Orders missing a Deadline job, or acceptance no longer schedules work

`Operations.acceptOrder` opens one UnitOfWork scope, calls `orders.accept`, and then schedules
`order.deadline_due` at the stored `deadlineAt` with dedupe key `order:<orderId>:deadline` and
payload `{ orderId }` before the scope returns. If scheduling fails, the scope rolls back the
acceptance and Title lock too, leaving the Order in Awaiting Acceptance.

**Reason:** the Deadline job is what records a missed Deadline after a restart. If the Order were
accepted and committed without its job, nothing would later notice the miss because dashboard
overdue derivation only reports lateness and does not persist the marker; the accepted Order
would have no Deadline job and no discovery path in version 1. Scheduling the job with the same
dedupe key as scheduler retries keeps one job per accepted Order.

**Rejected alternative:** commit acceptance first and schedule the job in a separate scope
afterwards, or rely on a later sweep to add missing jobs. Rejected because a scheduler failure
would leave an accepted Order with an orphaned Deadline obligation and no repair path, whereas
rolling back leaves the Order safely awaiting acceptance for a retry.

## Cancellation eligibility is an actor-state matrix enforced in Orders

**Id:** b77511bb-d0d2-4dff-8107-8b08fbfbeb45
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 26–29 and Implementation Decisions ("Cancellation", "State guards and persistence"); dev/system-design.md §4.1; `src/modules/ordering/index.ts` (`MANAGER_CANCELLABLE_STATES`, `cancel`); `src/app/server.ts` (`orderDetailPage`, cancel POST route); tests/tdd/spec-03-ticket-05-test-01.ts, tests/tdd/spec-03-ticket-05-test-05.ts
**Revisit when:** cancellation eligibility changes, another actor can cancel, or the dashboard renders actions from a different source

`Orders.cancel(orderId, actor)` allows a Customer to cancel only a Draft and the Manager to
cancel Draft, Awaiting Acceptance, In Progress, or Awaiting Final Payment Orders. Delivered,
In Revision, and Cancelled Orders fail with `INVALID_STATE_TRANSITION` without a write. The
dashboard shows `لغو سفارش` only when the Order state is in the exported
`MANAGER_CANCELLABLE_STATES`, but its POST still calls `Operations.cancelOrder` and maps a
guard failure back to the detail page with a Persian reason.

**Reason:** a rendered form is a snapshot, so a stale tab or second submission can arrive after
the Order changed state; only the domain guard can reject that transition. Keeping the actor
matrix in Orders and exporting one list for the UI prevents the offered action and the write
path from drifting apart. Delivered and In Revision Orders stay non-cancellable so completed or
revising work moves through the revision flow instead of being erased, and Cancelled is already
terminal.

**Rejected alternative:** let the bot and dashboard check the state and call a cancellation
method that assumes eligibility. Rejected because every caller would repeat the matrix and a
stale form or callback could bypass the check before writing.

## Guarded acceptance, cancellation, missed-Deadline, and Final Payment writes use an optional conditional repository update

**Id:** af9ef56b-a927-4b10-bf52-9c1ad9bdb4f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md Implementation Decisions ("State guards and persistence") and Testing Decisions; dev/specs/spec-04.md Implementation Decisions ("Ordering guards"); dev/system-design.md §2.2 and §5; commits 1034140, 3682187, dec6aba, and 8eb1313; `src/modules/ordering/index.ts` (`OrdersRepository`, `accept`, `cancel`, `markDeadlineMissed`, `recordFinalPayment`); tests/tdd/spec-03-ticket-04-harness.ts, tests/tdd/spec-03-ticket-05-test-01.ts, tests/tdd/spec-03-ticket-06-harness.ts, tests/tdd/spec-04-ticket-04-test-01.ts
**Revisit when:** earlier fakes implement `updateIfState` or a production repository replaces the repository seam

`OrdersRepository.updateIfState(order, expectedState): Promise<boolean>` is optional.
`Orders.accept` uses it when present to write only while the stored Order is still
`awaiting_acceptance`, and throws `INVALID_STATE_TRANSITION` when it returns false.
`Orders.cancel` uses it similarly to write only while the stored Order is still the state it
read, throwing `INVALID_STATE_TRANSITION` if the update loses a race. `Orders.markDeadlineMissed`
uses it with the state it read so a concurrent transition cannot receive a missed-Deadline
marker, and throws `INVALID_STATE_TRANSITION` if the state changed. `Orders.recordFinalPayment`
uses it to move only from `awaiting_final_payment` to `delivered` and throws
`INVALID_STATE_TRANSITION` when it returns false. When absent all four fall back to an
unconditional `repository.update(next)`.

**Reason:** the guarded conditional update is what makes concurrent or repeated acceptance
submissions leave one acceptance, one job, and unchanged timestamps, concurrent or repeated
cancellations leave one `cancelledAt` and one transition, and a concurrent transition blocks a
missed-Deadline write from landing on the Order's new state; a repeated or racing Final Payment
transition likewise leaves one Delivered write instead of overwriting a cancelled or advanced Order.
Earlier ticket fake repositories implement only `insert`, `update`, and reads, so making the
method optional let acceptance, cancellation, missed-Deadline, and Final Payment writes be added
without rewriting the spec-02 and spec-03 fakes; the spec-03 ticket-04 and ticket-05 harnesses add
the conditional method, and the spec-03 ticket-06 harness extends it to inject write failures,
emulating `UPDATE ... WHERE state = ?`.

**Rejected alternative:** make `updateIfState` required and add it to every existing fake
repository. Rejected because that edits earlier tickets' tests for a later ticket's seam. The
trade-off is that a repository omitting the method falls back to a plain update, so the
concurrency guard depends on the repository supplying it.

## Retry policy travels on the scheduled job, not as a scheduler default by kind

**Id:** 41c5530f-de5e-44ca-86c2-7396ca43dfdd
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user story 34 and Implementation Decisions ("Deadline job and overdue visibility"); dev/specs/spec-04.md Implementation Decisions ("Final Payment invoice and pre-checkout", "Final Payment settlement and release", "Delivery and resend"); dev/tickets/spec-04/ticket-05.md; dev/system-design.md §8.1 ("Job kinds") and §8.3; `src/app/operations/index.ts` (`OperationsScope.scheduler.schedule`, `acceptOrder`, `uploadDeliverable`, `resendFinalPayment`, `handleSuccessfulPayment`, `resendDeliverableFiles`, `handleDeadlineDue`, `TELEGRAM_MESSAGE_JOB`); tests/tdd/spec-03-ticket-06-harness.ts; tests/tdd/spec-03-ticket-06-test-03.ts; tests/tdd/spec-04-ticket-02-harness.ts; tests/tdd/spec-04-ticket-05-harness.ts; tests/tdd/spec-04-ticket-05-test-02.ts
**Revisit when:** a production scheduler adapter replaces the test fakes, the scheduler owns retry defaults per job kind, or another job kind needs a different backoff field

`Operations.acceptOrder` passes `maxAttempts: 5` and `backoffMs: 60_000` on the
`order.deadline_due` job in addition to its dedupe key and payload. `uploadDeliverable`,
`resendFinalPayment`, `handleSuccessfulPayment`, and `resendDeliverableFiles` pass
`maxAttempts: 8` and `backoffMs: 5_000` on their message and `telegram.send_document` delivery
jobs through `TELEGRAM_MESSAGE_JOB`. Both retry fields are optional on
`OperationsScope.scheduler.schedule`. In the fakes, a handler success marks the job `done` and
clears `lastError`, while a thrown error records `lastError` and either leaves the job pending
or marks it `failed` once `attempts` reaches `maxAttempts` (8 for delivery/messages). The
ticket-05 delivery scheduler fake spaces ordinary retries exponentially as
`min(backoffMs × 2^(attempt − 1), 1 h)` — 5 s, 10 s, 20 s, … — and when a thrown error carries a
finite non-negative `retryAfterSeconds`, schedules the next attempt at
`now + retryAfterSeconds × 1000` instead (Telegram 429). Earlier spec-03 and ticket-02 harnesses
keep the fixed `now + backoffMs` delay. The dedupe key keeps a repeated schedule from creating
another job, and the scheduler applies the retry settings stored on the job rather than a handler
or a kind switch choosing them.

**Reason:** the scheduler is a generic durable seam shared by message, document, and Deadline jobs
with different retry policies, so the policy belongs to the job the operation schedules rather than
to the handler or to a kind-conditional switch inside a scheduler. Carrying the fields on each
job lets the Deadline and message/document call sites state their spec policies (five attempts and
one minute for Deadline; eight attempts and five seconds for message and delivery jobs, growing
exponentially and capped at one hour per the design) while earlier callers that do not own a retry
policy leave them unset for the adapter's defaults. Exponential backoff avoids hammering Telegram
during an outage while keeping retries frequent early on, and honoring Telegram's 429
`retry_after` waits the interval Telegram explicitly requires instead of retrying early or
over-waiting. Marking done only after success preserves at-least-once delivery: a lost Telegram
response retries and may duplicate a document, which the spec accepts over losing a paid
Deliverable. The retry loop currently exists only in the test scheduler fakes because the
production adapter is not in `src/` yet.

**Rejected alternative:** have the scheduler choose retry policy by `kind` (for example
`order.deadline_due` implies five attempts and one minute), or require both fields on every
`schedule` call. Rejected because the scheduler adapter would embed Ordering's policy, and
requiring the fields would force unrelated message-job producers to choose retry settings they
do not own. Keeping the earlier fixed `now + backoffMs` delay for delivery, or ignoring Telegram
429 `retry_after`, was rejected because the design requires exponential capped backoff and
honoring the rate-limit retry time.

## A missed Deadline is one Clock-stamped marker with no automatic lifecycle side effects

**Id:** c48c6a79-b723-47ec-915d-e680e2638a32
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 31–32 and Implementation Decisions ("Deadline job and overdue visibility"); dev/system-design.md §4.1, §7, and §8.3 ("Deadline missed"); `src/modules/ordering/index.ts` (`markDeadlineMissed`); `src/app/operations/index.ts` (`handleDeadlineDue`); tests/tdd/spec-03-ticket-06-test-01.ts, tests/tdd/spec-03-ticket-06-test-02.ts, tests/tdd/spec-03-ticket-06-test-04.ts
**Revisit when:** a missed Deadline triggers automatic Order transition, refund, or notification, or the missed-marker timestamp policy changes

`Operations.handleDeadlineDue(orderId)` opens one UnitOfWork scope and calls
`Orders.markDeadlineMissed(orderId)`. The method re-reads the Order and returns without writing
unless `deadlineMissedAt` is null, the state is In Progress or Awaiting Final Payment,
`deadlineAt` exists, and the Clock `now` is at or after `deadlineAt`. It stores
`deadlineMissedAt = now` (the time the run observed the miss) and updates `updatedAt`; it changes
no Order state, Payment, refund, job, or Telegram message. A re-run returns early because the
marker is already set, preserving the first recorded time, and stored markers remain visible in
the dashboard after the Order later leaves the eligible states.

**Reason:** a late or retried Deadline job can run after delivery or cancellation, or before the
Deadline, so the write is guarded to flag only Orders that are still on the clock; otherwise a
stale job would permanently mark finished work as missed. Recording the miss as a flag leaves
the response to the Manager as required: cancellation and refunds are separate facts and refunds
move money irreversibly, and no Customer or Manager notification is part of version 1's overdue
handling.

**Rejected alternative:** cancel the Order, refund the Deposit, or send a notice when the
Deadline is missed, or mark every past-Deadline Order regardless of state. Rejected because
automatic cancellation/refund/notification is out of scope and would take irreversible action
without Manager judgment, and unconditional marking would let late jobs alter delivered,
in-revision, or cancelled Orders. Recording the stored `deadlineAt` instead of the run's Clock
time, or overwriting the marker on each retry, was also rejected because it conflates the
agreed due instant with the first observed miss and would make a retry change history.

## Unconfigured Pricing serves static version-1 rates while repository-backed Pricing fails closed

**Id:** 2a6ceea7-d25d-4ba3-aa42-f305adfe2313
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Manager Dashboard and Pricing", "Invoicing and recovery") and dev/tickets/spec-08/ticket-01.md; `src/modules/ordering/index.ts` (`VERSION_ONE`, `createPricing`, `Pricing`); `src/modules/revisions/index.ts` (`pricing = createPricing()`); `src/app/adapters/postgres.ts` (`createPricingRepository`, `createPricingFor`); tests/tdd/spec-02-ticket-01-test-01.ts; tests/tdd/spec-08-ticket-01-test-01.ts, tests/tdd/spec-08-ticket-01-harness.ts; commit 72ac743
**Revisit when:** earlier tests and harnesses stop constructing `createPricing()` without a repository, production stops injecting a `PricingRepository`, or the version-1 seed moves out of the migration

`createPricing` takes optional `{ repository, clock }`. With no options it returns an
in-memory implementation backed by the constant `VERSION_ONE` (800, 1000, 150, 100 and
`publishedAt` 2026-01-15T10:00:00Z, with no Manager chat or form ID): `getCurrent` and
`getVersion(1)` clone that version, `getVersion` returns null for any other version, and
`quote`/`quoteVersion` compute synchronously from it. `createRevisions` defaults its
optional `pricing` dependency to this unconfigured factory. With a repository,
`createPricing` reads the current pointer and version rows asynchronously, makes `quote`
and `quoteVersion` return Promises, returns `null` from `getCurrent` when the pointer is
missing, and throws `PRICING_UNAVAILABLE` from `quoteVersion`, `quote`, and Revisions'
`assessFee` rather than substituting version 1. `createOrders` awaits
`pricing.quoteVersion` and stores both the quote and `quoteVersion`. Production wiring in
`createPostgresEnvironment` always supplies the database-backed Pricing to every Ordering,
Revisions, and Operations scope.

**Reason:** spec-08 gives the database pointer and version table ownership of prices and forbids
substituting initial rates when the current list is absent, so the repository path fails closed.
Earlier spec-02–06 tests and harnesses call `createPricing()` and compose Revisions without a
Pricing dependency, and spec-02 pricing tests read `pricing.quote(...)` synchronously, so
keeping a no-options synchronous version-1 path preserves those seams without rewriting them for
a later ticket. The trade-off is that an unconfigured Pricing silently returns stale initial
rates and callers of `quote` must tolerate a sync-or-async result; only production composition
guarantees the pointer is consulted.

**Rejected alternative:** make `repository` required and migrate every earlier harness and test
to async pricing, or fall back to version 1 inside repository-backed Pricing when the pointer is
missing. Rewriting earlier tests edits their seams for this ticket, and a repository-path
fallback would hide a missing pointer from publication, offers, binding, and assessment contrary
to the specification.

## Telegram XTR invoice limits live on the gateway adapter and default inside Pricing

**Id:** 253c5efd-4413-406e-95db-fbb7d4f38aa3
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Manager Dashboard and Pricing"); dev/tickets/spec-08/ticket-02.md; `src/app/adapters/telegram.ts` (`TELEGRAM_XTR_INVOICE_LIMITS`, `TELEGRAM_XTR_INVOICE_LIMITS_SOURCE`, `TelegramBotGateway.invoiceLimits`); `src/app/adapters/postgres.ts` (`WiringDependencies.gateway.invoiceLimits`, `createPricingFor`); `src/modules/ordering/index.ts` (`DEFAULT_INVOICE_LIMITS`, `InvoiceLimits`, `PricingOptions.invoiceLimits`, `validatePriceList`); tests/tdd/spec-08-ticket-02-harness.ts (`DEFAULT_INVOICE_LIMITS`), tests/tdd/spec-08-ticket-02-test-03.ts; commit 82c4118
**Revisit when:** the Telegram adapter stops supplying invoice limits, the XTR range changes, or Pricing validation requires configured limits instead of a fallback

The Telegram bot adapter exports the ordinary XTR invoice limits (1 to 10,000 Stars) and the
`createInvoiceLink` documentation URL next to the gateway, and `createPostgresEnvironment`
forwards `gateway.invoiceLimits` into `createPricing`. Pricing stores its own
`DEFAULT_INVOICE_LIMITS` with the same 1–10,000 range and uses it whenever
`PricingOptions.invoiceLimits` is omitted, as in unconfigured `createPricing()` and earlier
ticket harnesses; `validatePriceList` checks each base half, each base-plus-surcharge half,
and the whole Revision Fee locally against those limits.

**Reason:** the specification requires the ordinary XTR limits and their Telegram source to be
recorded with the Gateway adapter rather than inferred from subscription limits, while Pricing
must validate publication locally without network calls and remains a module that can be
constructed without a gateway. Passing the adapter's limits through wiring keeps the source of
truth at Telegram's boundary, and defaulting to the same range keeps no-options Pricing and
earlier harnesses constructing Pricing without limit configuration working instead of rewriting
those seams. The trade-off is that production wiring which omits `invoiceLimits` silently
validates against the duplicated constants, and a Telegram limit change requires updating both
the adapter and the Pricing default.

**Rejected alternative:** hard-code limits only in Pricing, make `invoiceLimits` required, or
have Pricing query or import the Telegram adapter. Hard-coding alone would leave the adapter
without a recorded source and give the module a Telegram policy without configuration;
requiring limits would force earlier harnesses and the unconfigured `createPricing()` path to
adopt the new option; importing the adapter would couple Pricing to the Telegram boundary and
contradict local validation.

## Price publication runs inside an optional PricingRepository transaction seam

**Id:** 26d37383-0e53-4f68-be59-5b0038d2b7b2
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Manager Dashboard and Pricing"); dev/tickets/spec-08/ticket-02.md; `src/modules/ordering/index.ts` (`PricingRepository.transaction`, `Pricing.publish`, `lockCurrentForUpdate`, `findByFormId`, `commitPublication`); `src/app/adapters/postgres.ts` (`createPricingRepository`, `createPricingFor` transaction wiring); tests/tdd/spec-08-ticket-01-harness.ts (`FakePricingRepository`); tests/tdd/spec-08-ticket-02-harness.ts (`FakePricingRepository.commitPublication` snapshot rollback), tests/tdd/spec-08-ticket-02-test-04.ts; commit 82c4118
**Revisit when:** every PricingRepository implementation supplies `transaction`, the earlier ticket-01 fake stops being used, or publication atomicity moves out of the repository seam

`PricingRepository` declares an optional `transaction(work)` method. In PostgreSQL,
`createPricingRepository(db, transaction)` binds a transaction runner that opens a UnitOfWork
when none is active and passes a repository bound to the transaction client;
`Pricing.publish` wraps locking the pointer `FOR UPDATE`, replay lookup by form ID, and
next-version insertion in `repository.transaction` when present, otherwise runs those steps
directly. The ticket-01 `FakePricingRepository` implements no `transaction`, so the
ticket-02 fake subclass instead snapshots versions and pointer in `commitPublication` and
restores them when the injected commit failure is thrown.

**Reason:** publication must lock the fixed current pointer before checking replay and advance
version plus pointer atomically under READ COMMITTED, but ticket-01 fakes already implement only
read methods and the ticket-02 tests need to inject failures without adding a transaction
wrapper to every fake. Making the seam optional lets the PostgreSQL adapter provide a real
transaction and keeps earlier repository fakes compiling. The trade-off is that an adapter
omitting `transaction` executes lock, replay check, and commit without a surrounding
transaction, so concurrency safety and rollback then depend on the individual adapter or fake
(the ticket-02 fake manually restores its snapshot on failure) rather than on Publishing's
orchestration.

**Rejected alternative:** require `transaction` on `PricingRepository` and update every
earlier fake, or accept a plain database handle and open the transaction inside Pricing.
Requiring it rewrites earlier ticket test seams for a later ticket; opening transactions inside
the domain module would cross the module/adapter boundary and duplicate how other repositories
receive transaction scopes. Leaving publication without a seam and relying on individual
repository calls would not hold the lock and insert/advance atomically.

## Price binding compares the displayed pair against the applicable Degree pricing

**Id:** c04d4de4-257d-4de1-81cc-1f3efb80074f
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md "Customer choice and binding"; dev/specs/spec-09.md Implementation Decisions ("Price Offer and Quote"); dev/tickets/spec-08/ticket-05.md and dev/tickets/spec-09/ticket-06.md; `src/modules/ordering/index.ts` (`Pricing.options`, `Pricing.bind`, `resolveDegreeOptions`, `optionsFromVersion`, `boundQuote`); `src/app/operations/index.ts` (`chooseRush`); tests/tdd/spec-08-ticket-05-test-02.ts, tests/tdd/spec-09-ticket-06-test-01.ts; commits 400ae7f and af29d0f
**Revisit when:** the prompt stops showing both Standard and Rush totals, or binding is allowed to use pricing other than the Degree's applicable pair

`Pricing.options(degree)` resolves the applicable source version and returns its `version`,
`standard` total, and `rushTotal` in one read: the current pointer version for an enabled Degree,
or the latest enabled historical version at or before the pointer for a saved disabled Degree.
`Pricing.bind(degree, shownVersion, rush)` locks the current price pointer, resolves the same
applicable pair, reloads the stored `shownVersion` row, rebuilds its Standard and Rush totals from
that immutable row and the Order's Degree, and compares only those two totals with the applicable
pair. If either differs it returns `{ kind: "changed", options: currentOptions }`; otherwise it
returns `{ kind: "bound", value }` with `quoteVersion = options.version` taken from the
**applicable** options even when `shownVersion` is older. A missing current pointer or required
history throws `PRICING_UNAVAILABLE`; a missing shown-version row is treated as changed, not as
an error.

**Reason:** what the Customer chose is the pair of totals shown on the prompt. A publication that
changes only the Revision Fee or the other Degree's base still creates a new version without
changing this Order's pair, so rejecting every version mismatch would force needless re-choices,
while binding the applicable version keeps "the explicit choice, applicable version, total"
consistent. Saved disabled Degrees use their last enabled rates rather than a disabled
publication's new rates, and recording that source version on the frozen Quote lets history
explain it. Reconstructing the shown pair from the stored version instead of trusting callback or
cached amounts is what lets the comparison notice a surcharge change even when the Customer chose
the unchanged Standard option. Changed is returned as a result rather than thrown because the
caller must commit a replacement offer and both totals in the same transaction; throwing would
roll back that replacement. Operations catches `PRICING_UNAVAILABLE` on preview or binding, sends
the Persian unavailable message, and leaves the Draft, pending offer, and invoice work unset
rather than falling back to initial rates.

**Rejected alternative:** bind only when `shownVersion === current.version`, forcing a new prompt
on any publication, or throw a domain error on change. Rejected because unrelated price changes
would interrupt intake without changing a displayed total, and because a thrown change would
discard the replacement offer the specification requires committing as a result.

## Binding locks the conversation, the Order, then the price pointer FOR SHARE

**Id:** 1b7565cd-d420-4e07-aa7f-1df1d0f1cf33
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md "Customer choice and binding"; dev/tickets/spec-08/ticket-05.md; `src/app/operations/index.ts` (`chooseRush`); `src/modules/ordering/index.ts` (`Orders.choose`, `Pricing.bind`); `src/app/adapters/postgres.ts` (`createConversationStore.lock`, `createOrdersRepository.lockById`, `createPricingRepository.lockCurrentForShare`); tests/tdd/spec-08-ticket-05-test-04.ts; commit 400ae7f
**Revisit when:** price version rows become mutable, publication stops locking the pointer FOR UPDATE, or another lock enters the binding path

`Operations.chooseRush` opens one transaction, locks the chat's conversation row (`FOR UPDATE` via
`conversations.lock`), then `Orders.choose` locks the Draft (`FOR UPDATE` via `orders.lockById`),
and `Pricing.bind` takes `FOR SHARE` on the single `price_current` pointer and reads the
immutable version row it names in a following statement, holding the lock through commit.
`Orders.choose` checks the Draft is complete and unquoted, writes through `updateIfState` when
present, freezes the quote only on `bound`, and writes no Order on `changed`.

**Reason:** two verified chats can hold separate conversation rows for the same phone and race for
one Draft, so locking only the conversation does not serialize them; locking conversation then
Order in a fixed order stops that race and leaves one binding, one frozen quote, and one Deposit
obligation. `FOR SHARE` on the pointer lets concurrent Customer bindings share the price list
while blocking a publication's `FOR UPDATE` pointer lock until the binding commits, so each
binding holds a fixed pair without serializing all Customers. The version row is immutable and
read in a separate statement at READ COMMITTED after the pointer lock is held, so the version
named by the locked pointer cannot be swapped before it is read.

**Rejected alternative:** lock the pointer `FOR UPDATE` for binding, or read the pointer and
version in one unlocked query. Rejected because exclusive pointer locks would serialize unrelated
bindings against each other, while an unlocked read could race publication and bind a pair that
was no longer current when the Order froze it.

## Optional lock seams and a process-local per-Order mutex back choice binding

**Id:** c9261a32-80ea-42b0-97dd-49c5201d29fd
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/tickets/spec-08/ticket-05.md; `src/modules/ordering/index.ts` (`withOrderChoiceLock`, `OrdersRepository.lockById?`, `PricingRepository.lockCurrentForShare?`); `src/app/adapters/postgres.ts` (`lockById`, `lockCurrentForShare`, `createConversationStore.lock`); `src/app/operations/index.ts` (`OperationsScope.conversations.lock?`); tests/tdd/spec-08-ticket-05-test-04.ts; commit 400ae7f
**Revisit when:** every repository and conversation adapter supplies lock methods, or concurrent binding happens across multiple processes without database locks

`Orders.choose` serializes calls per `orderId` through `withOrderChoiceLock`, an in-process
promise-chain map released and cleaned up in `finally`. Conversation, Order, and Pricing locks are
optional: adapters implementing `lock`, `lockById`, and `lockCurrentForShare` supply the database
row locks, while fakes that omit them fall back to `get`, `getById`, and `getCurrent`.

**Reason:** earlier ticket fakes implement only non-locking reads and must keep working for this
ticket's seam, while a test or single-process runtime racing callbacks without row locks would
otherwise interleave the Order read-bind-write steps; the promise chain makes the loser run after
the winner and see the bound Draft, so one binding and one Deposit job result. The trade-off is
that an adapter omitting the locks gets only `updateIfState` guarding the Order write, not a
locked price pointer or conversation, and the in-memory map does not coordinate separate processes.

**Rejected alternative:** require the lock methods on all adapters and rewrite earlier fakes.
Rejected because that edits earlier tickets' seams for this ticket, following the existing
optional-seam pattern.

## Five-Degree prices are an optional expanded shape on PriceVersion and PriceList

**Id:** 292e2377-7247-4348-b9a3-d3f8b6dc08f6
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md Implementation Decisions ("Pricing and Manager Dashboard", "Shop & Order Conversation and Orders") and "Further Notes"; dev/system-design.md §6.1, §6.3 ("Publication"), and §11.3; dev/tickets/spec-09/ticket-01.md and ticket-02.md; `src/modules/ordering/index.ts` (`PriceVersion`, `PriceList`, `isExpandedPriceList`, `validateExpandedPriceList`, `validatePriceList`, `createPricing.publish`); `src/app/adapters/postgres.ts` (`PRICE_VERSION_COLUMNS`, `mapPriceVersion`, `createPricingRepository.commitPublication`); `src/db/migrations/0003_five_degree_pricing.sql`; `src/app/server.ts` (`allowsLegacyForm`, `hasExpandedSubmission`, price POST route); tests/tdd/spec-09-ticket-01-harness.ts, tests/tdd/spec-09-ticket-01-test-01.ts, tests/tdd/spec-09-ticket-01-test-04.ts, tests/tdd/spec-09-ticket-02-test-01.ts; commits 689f334, a7ed4fb, b2e6383, and 40bf688
**Revisit when:** earlier two-Degree harnesses stop constructing legacy price shapes, preserved legacy rows are converted, or every price publication must supply five Degrees at the domain boundary

`PriceVersion` and `PriceList` keep `professionalBase` and `clinicalBase` required and add
optional `subspecialtyBase`, `phdBase`, `mastersBase`, and the five `*Enabled` flags.
`isExpandedPriceList` treats any of those optional fields as selecting the expanded shape, and
`validateExpandedPriceList` then requires all five bases, all five switches, the surcharge, and
the fee, rejecting partial shapes, non-even bases or surcharge, unsafe integers, and any base
half, base-plus-surcharge half, or whole Revision Fee outside the invoice limits, including for
disabled Degrees. `Pricing.publish` writes expanded fields only when the submission uses that
shape and compares them in form-ID replay only for expanded submissions; the PostgreSQL adapter
maps each nullable column to an optional field and writes null for absent legacy fields. The
dashboard POST uses the expanded parser whenever current pricing is expanded or an expanded
field name is present, and accepts the legacy four-field payload only while current pricing is
absent or legacy. Migration 0003 adds the nullable named columns and a CHECK allowing either all
eight expanded fields absent or all present with valid bases, plus a trigger rejecting new rows
that omit them.

**Reason:** spec-09 adds five independent Degrees and availability switches without breaking the
existing spec-02/spec-08 price rows, frozen `quote_version`/`fee_version` references, earlier
ticket harnesses, or tests that build two-Degree price lists. Optional domain fields let those
callers keep compiling and let old rows remain unchanged; validating any expanded submission as a
complete shape prevents a published or historical row from having a missing base or switch that
would make paused and absent rates indistinguishable, while keeping legacy validation for the old
two-field payload only while current prices remain legacy. Gating legacy submission on current
pricing prevents a four-field save from omitting the expanded shape once it is live. The database
shape check and insert trigger enforce the same boundary for direct SQL writes and future
publications.

**Rejected alternative:** make the five bases and switches required on `PriceVersion` and
`PriceList` and migrate every earlier harness, seed, and test to the expanded shape, or fill
missing expanded fields with defaults in the adapter or domain. Requiring them rewrites earlier
seams and cannot represent preserved two-Degree rows; filling defaults would fabricate rates or
availability for historical rows and erase the distinction the manager history must show.

## In-process promise chain serializes price publication

**Id:** fe4fa2ca-b665-4bf9-b06a-dec7b02e1447
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md Implementation Decisions ("Pricing and Manager Dashboard") and "Further Notes"; dev/tickets/spec-09/ticket-03.md; `src/modules/ordering/index.ts` (`createPricing.publish`, `publicationTail`); tests/tdd/spec-09-ticket-03-test-03.ts; commit 9a5883f
**Revisit when:** publication moves to a separate process, a repository serializes concurrent publications itself, or the in-process queue is replaced by database-only locking

`Pricing.publish` chains each call on a module-local `publicationTail` promise, awaits the
previous publication, and releases its slot in `finally` around the repository transaction or
direct run. Concurrent identical form submissions therefore run one after the other: the first
appends the version, and the second finds the same form ID and returns that saved version.

**Reason:** ticket-03 requires concurrent identical submissions to yield one publication and both
requests to return the same saved version, and requires saves to serialize on the pointer. A
repository transaction only serializes if its adapter actually locks the pointer; the in-memory
fake transaction snapshots and restores state without locking, so two concurrent calls read the
same current version, both pass the form lookup, and collide on the version number. The promise
chain serializes publication in the single-process runtime and test seams while still leaving
database pointer locking for cross-process safety. The queue slot is released on rejection so a
failed save does not block later attempts.

**Rejected alternative:** rely only on the repository transaction and `lockCurrentForUpdate`
without an in-process queue, or reject the losing concurrent request as a conflict. Relying on the
repository leaves fakes and adapters without real locks racy and can fail one concurrent retry
with a duplicate-version error instead of returning the saved version; rejecting the second
request violates the requirement that concurrent identical submissions succeed with one
publication.

## Intake pause is derived from the current expanded price version under a pointer share lock

**Id:** 1d01aa30-0672-4b97-af58-59ac7627b560
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user stories 4, 6, 7, and 12 and Implementation Decisions ("Pricing and Manager Dashboard", "Shop & Order Conversation and Orders"); dev/tickets/spec-09/ticket-04.md; dev/system-design.md §6.1, §6.3, and §11.3; `src/modules/ordering/index.ts` (`Pricing.getIntakeStatus`, `currentVersionShared`, `Orders.isIntakePaused`, `Orders.usesExpandedPricing`, `Orders.createDraft`); `src/app/operations/index.ts` (`sendShop`, `acceptDeclaration`); tests/tdd/spec-09-ticket-04-test-01.ts, tests/tdd/spec-09-ticket-04-test-02.ts; commit e5f0fc4
**Revisit when:** intake pause becomes independent of the five price switches, missing pricing is allowed to mean paused, or publication stops taking the pointer FOR UPDATE

`Pricing.getIntakeStatus` reads the current pointer through `currentVersionShared()`, which takes
`lockCurrentForShare` when the repository supplies it and then reads that pointer's version row in
a following statement. It reports `expanded = subspecialtyBase !== undefined` and
`paused = expanded && all five *Enabled flags are exactly false`. A missing pointer or missing
version row throws `PRICING_UNAVAILABLE`; legacy unexpanded rows are never paused; unconfigured
static Pricing returns `{ paused: false, expanded: false }`. `Orders.createDraft` calls this
status before inserting and throws `SHOP_PAUSED`, so no caller can create a Draft or reserve an
active Order slot while intake is paused, while `Orders.isIntakePaused` lets the shop decide
whether to show the declaration.

**Reason:** pause is published atomically with the five availability switches in one price version,
so deriving it from that same row keeps pause consistent with the prices and switches and avoids a
second mutable flag. Taking the pointer `FOR SHARE` through the version-row read makes the
decision fall wholly before or after a publishing transaction's `FOR UPDATE` lock, so a pause
committed while a request waits is observed instead of racing a stale read. Requiring an expanded
shape with every switch explicitly false distinguishes paused Degrees from historical two-Degree
rows where the switches are absent, and failing closed on missing pricing follows spec-08's rule
that absent pricing is `PRICING_UNAVAILABLE` rather than a pause or a default rate. Keeping the
guard in `Orders.createDraft` covers every entry point into intake, not only the bot's
declaration callback.

**Rejected alternative:** keep a separate shop-pause setting outside the price version, treat a
missing pointer or unexpanded legacy price list as paused, or check pause only in Operations before
calling `Orders.createDraft`. A separate flag could disagree with the published switches and split
the atomic publication; treating absence as pause would report an outage as an intentional closure
and block legacy two-Degree intake; checking only in Operations leaves other callers able to create
Drafts while paused.

## Free-text Major replaces catalogue validation only for the expanded price shape

**Id:** 8c30e102-d662-4b84-af03-feddaba8f198
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user stories 2, 3, 7, and 8 and Implementation Decisions ("Shop & Order Conversation and Orders") and "Further Notes"; dev/system-design.md §4.1 ("Intake", "Degree selection") and §6.3; dev/tickets/spec-09/ticket-05.md; `src/modules/ordering/index.ts` (`Major`, `MAJOR_LABELS`, `validateDraft`, `Orders.updateDraft`); `src/app/operations/index.ts` (`displayMajor`, `escapeText`, `orderDetailText`, `submitMajor`); `src/app/server.ts` (Manager Order detail Major); tests/tdd/spec-09-ticket-05-test-04.ts, tests/tdd/spec-09-ticket-05-test-05.ts, tests/tdd/spec-09-ticket-05-test-06.ts, tests/tdd/spec-09-ticket-05-test-07.ts, tests/tdd/spec-02-ticket-01-test-02.ts; commit c2a9906
**Revisit when:** legacy two-Degree pricing and catalogue tests are removed, or all Orders rows are converted to Persian Major labels

`Major` is a plain trimmed string and `MAJOR_LABELS` remains as a lookup from legacy stored codes (`medicine`, `dentistry`, `pharmacy`, `internal_medicine`, `general_surgery`) to their Persian labels. Expanded validation accepts any of the five `DEGREE_LABELS` values and any nonblank trimmed Major of 1–200 Unicode code points (`[...value].length`, matching PostgreSQL `char_length`). Legacy validation still requires a catalogue Major valid for the legacy Degree. `validateDraft` receives `expanded`, which `Orders.updateDraft` computes as `pricing.getCurrent()` returning an expanded version or `null`; known legacy rows use legacy validation. `updateDraft` trims University and Major before validation, `displayMajor` and Manager Order detail map only own keys of `MAJOR_LABELS` to labels and otherwise show the stored text, and `escapeText` escapes Title, University, and Major before HTML-rendered Order details.

**Reason:** free-text Majors must not be restricted by the old medical catalogue, but existing Drafts and Orders still store legacy catalogue codes and earlier spec-02 tests assert the legacy Degree-to-Major validation under static two-Degree pricing. Selecting the validation shape from current pricing keeps earlier seams and stored codes valid while the expanded flow accepts arbitrary text and renders legacy codes with their Persian labels until the cutover conversion rewrites them; mapping only own keys prevents arbitrary text that happens to match an Object prototype name from being displayed as inherited data. Trimming in `Orders.updateDraft` enforces the trimmed-text invariant for every caller and matches the database check, and counting code points instead of UTF-16 units accepts supplementary characters as the spec requires. Treating a missing price pointer as expanded validation is inferred to keep text saves from reapplying retired catalogue rules when pricing is unknown, while pricing-dependent operations still fail closed with `PRICING_UNAVAILABLE`.

**Rejected alternative:** reject all non-catalogue Majors until every legacy row is converted, replace the legacy validation unconditionally, or rewrite legacy Major codes during this ticket. Keeping catalogue validation blocks every nonmedical Major and conflicts with the spec-09 flow; removing the legacy branch breaks spec-02 characterization tests and static two-Degree Pricing; converting stored values belongs to ticket-08's stopped-writer cutover with a verified backup, so ticket-05 expands the schema and display compatibility and leaves conversion to that migration.

## Saved disabled Degree pricing resolves from the latest enabled historical version

**Id:** 6aad7a69-5ddd-4cd9-8c84-6293a112d9a7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md Implementation Decisions ("Price Offer and Quote") and Testing Decisions; dev/system-design.md §7 ("Applicable version"); dev/tickets/spec-09/ticket-06.md; `src/modules/ordering/index.ts` (`degreeEnabledInVersion`, `resolveDegreeOptions`, `Pricing.options`, `Pricing.bind`, `Pricing.assessRevisionFee`); tests/tdd/spec-09-ticket-06-test-01.ts, tests/tdd/spec-09-ticket-06-test-02.ts, tests/tdd/spec-09-ticket-06-test-04.ts; commit af29d0f
**Revisit when:** saved Drafts start storing their own price snapshot, disabled Degrees are repriced to current rates, or history rows can be rewritten or deleted

For an enabled Degree in the pointer version, `resolveDegreeOptions(pointer, degree)` uses that pointer row. For a saved Degree disabled in the pointer row, it scans `listVersions()` for rows at or below the pointer where that Degree's enabled flag is true, takes the highest version, and reads both base and surcharge from that single row. `degreeEnabledInVersion` counts an unexpanded legacy row as enabling only the two legacy Degrees, so a legacy row cannot supply an expanded Degree's base or act as an enabled historical match for it. `Pricing.options` and `Pricing.bind` both take the pointer `FOR SHARE` when available and call this resolver; the bound Quote records the resolver's source version, not necessarily the pointer version. A missing pointer, source version, or valid base throws `PRICING_UNAVAILABLE`. `Pricing.assessRevisionFee` still reads only the current pointer row.

**Reason:** resting a saved selection on a paused Degree must keep the last advertised enabled rates instead of repricing it from the disabled publication, while a re-enabled Degree returns to current rates. Taking base and surcharge from the same historical row prevents a mixed pair such as the old base with the new surcharge, and choosing the latest enabled version at or below the pointer preserves rate changes made while the Degree was still enabled without adding a snapshot field or migrating Drafts saved earlier. Failing closed avoids fabricating an offer or obligation when required history is absent. Locking the pointer while reading history keeps pointer selection and the historical list coherent against a concurrent publication. Keeping Revision Fee assessment on the current row means new fees follow the live fee even during a full pause, separate from a saved selection's offer rates.

**Rejected alternative:** price a disabled saved Degree from the current disabled row, combine the newest base with the newest surcharge from different versions, snapshot the price version on the Draft at selection, or fall back to defaults when history is absent. Current-row pricing would reprice saved Drafts whenever a Manager disables a Degree with new rates; per-field lookup can produce a pair that was never published; a Draft snapshot needs persisted state and would freeze rates earlier than the pause policy allows; defaults fabricate offers and obligations.
