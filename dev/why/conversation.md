---
name: conversation.md
---

# Conversation

## Resume starts at the first missing field on the Order, not the saved step

**Id:** af44d378-09d1-4dbe-ab0e-1ea30c06e80d
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user stories 32 and 43, and Implementation Decisions ("Bot conversation contract"); dev/system-design.md §9.3; `src/app/operations/index.ts` (`resumeOrder`); tests/tdd/spec-02-ticket-04-test-03.ts
**Revisit when:** partial intake values stop living on the Order, or the conversation stores a resume cursor that can be trusted as current

`ادامهٔ سفارش` walks the selected Draft's University, Degree, Major, Title,
and Rush fields in order and prompts for the first missing one. It ignores the persisted
conversation `step`; that step is overwritten with the resumed field.

**Reason:** the Order is the only source of truth for what intake has collected, so a stale
conversation step after a restart cannot make the Customer repeat completed answers or skip a
missing field. The conversation record holds display state and references only.

**Rejected alternative:** resume by reissuing the prompt for the stored conversation `step`.
Rejected because a stale or partially updated step would re-ask already stored answers (the
contract says resume at the first missing field) and would couple correctness to state kept
outside the Order.

## Menu commands are intercepted before intake treats text as an answer

**Id:** 383e7935-c752-497d-87c3-14bcb4b8aaae
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 33 and Implementation Decisions ("Bot conversation contract"); dev/system-design.md §9.3; `src/app/operations/index.ts` (`handleMessage`); tests/tdd/spec-02-ticket-04-test-03.ts
**Revisit when:** intake stops accepting free-text answers, or menu entries become callbacks only

`/start`, `فروشگاه`, and `سفارش‌های من` are handled before the intake step dispatch, and none
of them changes the Draft or clears the conversation's draft reference. They remain usable
mid-intake.

**Reason:** University and Title accept free text, so a menu label or `/start` arriving while
those steps are active would otherwise be stored as the Customer's answer. Treating `/start`
as a reset would also delete an in-progress Draft, which DS11 says only the Customer's explicit
cancellation or the Manager ends.

**Rejected alternative:** let intake handle every message in the stored step and reserve menu
keywords only in validation. Rejected because the labels are valid non-empty text and would
silently become a University or Title instead of opening the menu.

## Cancellation clears the conversation only in the successful transaction

**Id:** 52f85fe7-258b-4c02-aad2-781e83155a1c
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-02.md user story 42 and Implementation Decisions ("Order lifecycle in this slice"); dev/system-design.md §7 transaction rules; `src/app/operations/index.ts` (`cancelOrder`); tests/tdd/spec-02-ticket-04-test-04.ts
**Revisit when:** a stale callback is expected to recover or reset conversation state, or Order cancellation and conversation cleanup stop sharing one transaction

`لغو پیش‌نویس` runs the guarded Order cancellation and clears the conversation's draft
reference (by `clear` when available, otherwise by saving null step and draft reference) inside
one UnitOfWork scope. If the Order is no longer a Draft, the domain guard throws, the scope
rolls back, and the conversation is left untouched while the Customer gets the stale-action
message.

**Reason:** stale callbacks must have no side effect, and the design requires conversation
state update and Order update to be atomic. Clearing the conversation first would detach a
Draft whose cancellation was rejected, and clearing outside the transaction could leave the
Conversation pointing at a cancelled Draft or lose the reference after a failed update.

**Rejected alternative:** clear the conversation before calling `Orders.cancel`, or clear it in
a separate scope after a failed cancellation. Rejected because either path changes conversation
state for a stale or unauthorized callback and breaks the no-side-effect contract.

## Manager cancellation clears the Draft reference by Order lookup inside the transaction

**Id:** b1faf3ec-3d83-4d5b-926b-0ba34dc36ca0
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md Implementation Decisions ("Cancellation"); dev/system-design.md §5 and §7; `src/app/operations/index.ts` (`OperationsScope.conversations.clearByDraftOrderId`, `cancelOrder`); tests/tdd/spec-03-ticket-05-test-02.ts
**Revisit when:** every conversation adapter implements a Draft-order lookup, or Manager cancellation is initiated from a Customer chat

`Operations.cancelOrder(orderId)` opens one UnitOfWork, calls `scope.orders.cancel(orderId,
"manager")`, and then calls `scope.conversations.clearByDraftOrderId(orderId)` when that method
is present. It clears only conversations whose `draftOrderId` matches the Order, leaving other
chats untouched; if the clear fails, the scope rolls back the Order cancellation too.
`clearByDraftOrderId` is optional, so an adapter that omits it lets Manager cancellation commit
without clearing any Draft reference.

**Reason:** the Manager acts from the Order detail page and knows only the Order id, not the
Customer chat holding the reference, so clearing must look up by Draft Order rather than by
chat id. Doing it in the same transaction keeps a failed cleanup from detaching the Draft
reference while the Order remains active, and keeps a failed cancellation from clearing a live
Draft. The lookup method stays optional because earlier ticket conversation fakes implement
only `get`, `save`, and chat-keyed `clear` and need no rewrite for the Manager surface.

**Rejected alternative:** require `clearByDraftOrderId` on every conversation adapter and edit
earlier ticket fakes, or clear by scanning conversations from the application layer. Rejected
because the first changes earlier tickets' seam and the second exposes list/scan operations the
conversation interface does not own. The trade-off is that an adapter omitting the optional
method silently skips Draft-reference cleanup.
