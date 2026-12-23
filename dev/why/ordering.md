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

## Guarded acceptance and cancellation use an optional conditional repository update

**Id:** af9ef56b-a927-4b10-bf52-9c1ad9bdb4f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md Implementation Decisions ("State guards and persistence") and Testing Decisions; dev/system-design.md §2.2 and §5; commits 1034140, 3682187, and dec6aba; `src/modules/ordering/index.ts` (`OrdersRepository`, `accept`, `cancel`); tests/tdd/spec-03-ticket-04-harness.ts, tests/tdd/spec-03-ticket-05-test-01.ts
**Revisit when:** earlier fakes implement `updateIfState` or a production repository replaces the repository seam

`OrdersRepository.updateIfState(order, expectedState): Promise<boolean>` is optional.
`Orders.accept` uses it when present to write only while the stored Order is still
`awaiting_acceptance`, and throws `INVALID_STATE_TRANSITION` when it returns false.
`Orders.cancel` uses it similarly to write only while the stored Order is still the state it
read, throwing `INVALID_STATE_TRANSITION` if the update loses a race. When absent both fall back
to an unconditional `repository.update(next)`.

**Reason:** the guarded conditional update is what makes concurrent or repeated acceptance
submissions leave one acceptance, one job, and unchanged timestamps, and concurrent or repeated
cancellations leave one `cancelledAt` and one transition. Earlier ticket fake repositories
implement only `insert`, `update`, and reads, so making the method optional let acceptance and
cancellation be added without rewriting the spec-02 and spec-03 fakes; only the ticket-04 and
ticket-05 harnesses add the conditional method that emulates
`UPDATE ... WHERE state = ?`.

**Rejected alternative:** make `updateIfState` required and add it to every existing fake
repository. Rejected because that edits earlier tickets' tests for a later ticket's seam. The
trade-off is that a repository omitting the method falls back to a plain update, so the
concurrency guard depends on the repository supplying it.
