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
