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

## Pending offer fields are optional on conversation save and validated by the PostgreSQL adapter

**Id:** 067fbf3c-e58d-4848-b2fb-60b15b8f0157
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Customer choice and binding"); dev/tickets/spec-08/ticket-01.md; `src/app/adapters/postgres.ts` (`createConversationStore.get`, `save`); `src/app/operations/index.ts` (`Conversation`, `OperationsScope.conversations.save`); `src/db/migrations/0002_price_versions.sql` (`bot_conversations_offer_fields_check`); tests/tdd/spec-08-ticket-01-test-04.ts; commit 72ac743
**Revisit when:** every conversation adapter persists offer fields, or offer binding moves into a shared domain module with its own repository seam

Conversation `save` accepts optional `offerId` and `offerVersion` defaulting to null, and
`get` returns both (null for legacy rows). The PostgreSQL adapter rejects a save with only one
of the pair and a save with an offer but no `draftOrderId` using `INVALID_INPUT` Persian
messages; migration 0002 adds the matching CHECK that the two offer columns are both absent or
both present with a Draft. Legacy rows and saves omitting the fields remain readable and
resumable with both absent.

**Reason:** spec-08 requires the pending offer UUID and price version to be stored together
against the conversation and Draft, while earlier conversation fakes and callers implement
only `step` and `draftOrderId` and must keep working during the rollout of later offer
tickets. Enforcing the pairing in the PostgreSQL adapter and table constraint protects every
caller of the store, including future Operations writers, without requiring earlier fakes to
adopt the new fields. The trade-off is that validation lives in the adapter rather than a
domain module, so in-memory test fakes can still store a mismatched pair.

**Rejected alternative:** make the offer fields required on `Conversation`/`save` and update all
earlier conversation fakes, or rely only on future Operations code to pass a paired offer.
Requiring them edits earlier tickets' seams; caller-only checks leave other store callers and
direct database writes able to persist a half offer or an offer detached from its Draft.

## Rush buttons embed the pending offer UUID and reject stale or foreign choices

**Id:** 7f290a04-49a9-4415-8dc0-0a2109794f02
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md "Customer choice and binding"; dev/tickets/spec-08/ticket-05.md; `src/app/operations/index.ts` (`askRushOffer`, `rushKeyboard`, `parseRushChoice`, `chooseRush`); `src/modules/ordering/index.ts` (`Orders.choose`, `assertCompleteUnquotedDraft`); tests/tdd/spec-08-ticket-05-test-03.ts; commit 400ae7f
**Revisit when:** a pending offer can be bound by something other than its own inline button, or the conversation stops storing `offerId` and `offerVersion`

`askRushOffer` commits a fresh offer UUID and the price version with the `rush` step for the chat
and Draft, sends both Persian totals, and puts `rush:<offerId>:no` / `rush:<offerId>:yes` on the
buttons. On callback, `chooseRush` parses the offer id and option, locks the phone-verified
Customer's conversation, and requires `step = rush`, a matching `offerId`, a non-null
`offerVersion`, the conversation's `draftOrderId`, and a Draft owned by that phone with all four
intake fields and no Rush flag or quote amounts; otherwise it replies with the stale-action message
and writes nothing. `Orders.choose` repeats the complete unquoted Draft guard under its lock.
Legacy `rush:no` / `rush:yes` callbacks carry no matching offer id, so they are stale.

**Reason:** a chat can contain prompts from before a restart, buttons from an offer superseded by
a price change, or a prompt in a foreign chat pointing at the same Draft. A button that does not
name the offer can only be checked against whatever offer is stored now, so an older button could
bind a replacement offer the Customer never saw; embedding the offer UUID ties each button to one
committed offer, and the conversation/Order/pointer locks ensure a replacement or first binding
wins exactly once. Re-checking the Draft in Orders keeps the invariant even if another caller
skips the Operations checks.

**Rejected alternative:** keep `rush:no` / `rush:yes` and rely on the stored conversation step,
offer version, and Draft state to reject stale presses. Rejected because an older button pressed
after a replacement offer was stored would match the new conversation state and bind the new offer
instead of being ignored.

## فروشگاه offers an existing Draft before checking the full pause

**Id:** 2cacf793-3d4e-4d21-b8b9-e53144505e65
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user stories 6 and 7 and Implementation Decisions ("Shop & Order Conversation and Orders"); dev/tickets/spec-09/ticket-04.md; `src/app/operations/index.ts` (`sendShop`, `orderDetailText`, `orderActionsKeyboard`); tests/tdd/spec-09-ticket-04-test-01.ts, tests/tdd/spec-09-ticket-04-test-04.ts; commit e5f0fc4
**Revisit when:** reopening the shop stops offering resumption before the pause guard, or Drafts can expire while paused

`Operations.sendShop` verifies the chat's phone in one UnitOfWork, reads the customer's active
Order, and if its state is `draft` replies with the Order detail and its action keyboard
(including `ادامهٔ سفارش`) without consulting the pause status or sending the declaration. Only
when no active Draft exists does it call `Orders.isIntakePaused()`: all five Degrees paused sends
`ثبت سفارش جدید موقتاً متوقف است.` with no declaration or button, otherwise it sends the shop
declaration. A missing pricing pointer maps to the unavailable message.

**Reason:** a full pause stops new Orders, not work already accepted into a Draft. The existing
Order holds the University, selected Degree, and any frozen quote, so offering it first lets a
Customer resume at the first missing answer (or at the frozen split for a quoted Draft) across
restarts and pauses without re-declaring or losing answers. Testing the active Draft before the
pause keeps the pause guard from hiding or stranding existing work, and reading both inside one
scope avoids basing the reply on a half-updated view. The pause notice is withheld when a Draft
exists because new-order intake is not what the Customer is being offered.

**Rejected alternative:** check the pause status first and show the paused notice even when the
Customer has a Draft, or send the declaration and rely on the later acceptance guard to reject it.
Rejected because the first hides resumable work and conflicts with "pause never expires a Draft",
while the second shows an acceptance path that cannot succeed and never surfaces the saved Draft.

## Duplicate declaration acceptance reuses only the Draft its conversation references under a lock

**Id:** d17e385c-35bc-4fdd-953b-a576a76d9730
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md Implementation Decisions ("Shop & Order Conversation and Orders"); dev/tickets/spec-09/ticket-04.md; `src/app/operations/index.ts` (`acceptDeclaration`, `OperationsScope.conversations.lock?`); `src/modules/ordering/index.ts` (`Orders.createDraft`, `Orders.findActiveForCustomer`); tests/tdd/spec-09-ticket-04-test-02.ts, tests/tdd/spec-09-ticket-04-test-03.ts; commit e5f0fc4
**Revisit when:** declaration callbacks gain an explicit idempotency key, the conversation lock becomes required on every adapter, or a confirmed active Order can be shared across chats

`acceptDeclaration` runs in one UnitOfWork: it verifies the chat's phone, locks the conversation via
`conversations.lock` when present (otherwise reads it with `get`), and re-reads the customer's
active Order. If the active Order is a Draft and `conversation.draftOrderId` equals that Order's
id, it returns the existing Draft and expanded-pricing flag and prompts University again instead of
throwing. Any other active Order—non-Draft, or a Draft the conversation does not reference—throws
`ORDER_ACTIVE_EXISTS`. With no active Order it creates the Draft through `Orders.createDraft`
(rechecking the pause status), saves the `university` step with the new `draftOrderId`, and only
then sends the prompt.

**Reason:** a double tap or retried `تایید` after a lost response must yield one Draft, one
acceptance timestamp, and still continue to the University prompt rather than showing an
active-order error. Requiring the stored conversation reference to match distinguishes that retry
from a fresh chat or stale prompt trying to adopt another active Draft, while a non-Draft active
Order still fails closed to preserve the single active Order slot. Locking the acting conversation
first serializes duplicate confirmations from the same chat and means availability and the active
slot are checked after any pause or competing callback already in flight; the lock remains optional
so earlier conversation fakes that implement only `get`/`save` keep working, matching the existing
optional-seam pattern. Creating the Draft and saving the conversation step in the same scope keeps
a failure from leaving an orphan Draft or a prompt with no stored reference.

**Rejected alternative:** treat any active Draft for the phone as an idempotent retry, always
reject a second `تایید` with `ORDER_ACTIVE_EXISTS`, or check the active slot before acquiring the
conversation lock. The first would let another chat or a stale prompt hijack a Draft it never
referenced; the second turns a common retry into an error and drops the University prompt; the
third leaves duplicate confirmations racing between the slot check and insert.

## Five-Degree intake prompt copy is selected from the current price shape

**Id:** e475407b-956a-437a-accb-cf37c189336a
**Type:** decision
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md Implementation Decisions ("Shop & Order Conversation and Orders"); dev/specs/spec-02.md Implementation Decisions ("Bot conversation contract"); dev/tickets/spec-09/ticket-04.md and ticket-05.md; `src/app/operations/index.ts` (`UNIVERSITY_PROMPT`, `UNIVERSITY_PROMPT_FIVE_DEGREES`, `DEGREE_PROMPT`, `DEGREE_PROMPT_FIVE_DEGREES`, `MAJOR_PROMPT`, `MAJOR_PROMPT_FIVE_DEGREES`, `TITLE_PROMPT`, `TITLE_PROMPT_FIVE_DEGREES`, `expandedPricing`, `universityPromptText`, `degreePromptText`, `askMajor`, `submitMajor`, `titlePromptText`, `acceptDeclaration`); `src/modules/ordering/index.ts` (`Orders.usesExpandedPricing`); tests/tdd/spec-02-ticket-01-test-03.ts, tests/tdd/spec-09-ticket-04-test-03.ts, tests/tdd/spec-09-ticket-05-test-04.ts, tests/tdd/spec-09-ticket-05-test-07.ts; commits e5f0fc4 and c2a9906
**Revisit when:** earlier two-Degree harnesses stop asserting the original prompt copy, or the static version-1 Pricing fallback is removed

University, Degree, Major, and Title prompts use the spec-09 wording (`نام دانشگاه محل تحصیل خود را وارد کنید`,
`مقطع تحصیلی خود را انتخاب کنید`, `نام رشته تحصیلی خود را وارد کنید`, and
`عنوان پروپوزال خود را وارد کنید`) only when `Orders.usesExpandedPricing()` sees a current price
version whose `subspecialtyBase` is present; legacy two-Degree pricing and unconfigured
`createPricing()` keep `نام دانشگاه محل تحصیل خود را بنویسید.`,
`لطفا مقطع تحصیلی خود را انتخاب کنید.`, `رشتهٔ تحصیلی خود را انتخاب کنید.`, and
`عنوان پروپوزال خود را بنویسید.`. The choice is re-read when re-prompting after invalid input
or resuming a step, not stored on the conversation.

**Reason:** spec-09 changes the prompt copy across the five-Degree flow, including free-text
Major and Title wording, while spec-02 tests and earlier in-memory harnesses still compose Pricing
without a repository and assert the original wording. Selecting copy from the current price shape
keeps those characterization tests green without editing earlier ticket tests and matches the
compatibility rule already used for optional expanded price fields. Re-reading the shape on retries
and resumption reflects the current publication instead of a stale conversation field; prompt copy
is not persisted because it is presentation determined by Pricing.

**Rejected alternative:** replace all four prompts unconditionally with the new wording, or change
every earlier test and harness to an expanded price repository. Rejected because it edits earlier
tickets' seams for a later ticket's copy change and breaks the legacy `createPricing()` path that
earlier suites document.

## Degree selection rechecks Pricing and refreshes a disabled keyboard under conversation and Draft locks

**Id:** 4cc046af-8420-4e8b-9864-7e35f71118b7
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user stories 5 and 8 and Implementation Decisions ("Pricing and Manager Dashboard", "Shop & Order Conversation and Orders"); dev/system-design.md §2.2 and §4.1 ("Degree selection"); dev/tickets/spec-09/ticket-05.md and ticket-06.md; `src/app/operations/index.ts` (`askDegree`, `chooseDegree`, `startDegreeSwitch`, `isUnquotedDraft`, `degreeKeyboard`, `DEGREE_DISABLED_MESSAGE`, `DEGREE_PAUSED_MESSAGE`); `src/modules/ordering/index.ts` (`Pricing.enabledDegrees`, `Orders.enabledDegrees`, `Orders.updateDraft`); tests/tdd/spec-09-ticket-05-test-01.ts, tests/tdd/spec-09-ticket-05-test-02.ts, tests/tdd/spec-09-ticket-05-test-03.ts, tests/tdd/spec-09-ticket-06-test-03.ts; commits c2a9906 and af29d0f
**Revisit when:** Degree eligibility stops being derived from the current price version, Degree selection no longer locks the conversation and Draft together, or earlier fakes implement required locks

`Pricing.enabledDegrees` reads the current expanded version through the same shared pointer lock as pause status, filters the five Degrees in display order (`DEGREE_ORDER`) by their `*Enabled` switches, returns the two legacy Degrees for an unexpanded version, and throws `PRICING_UNAVAILABLE` when the pointer or version is missing or an enabled Degree has no valid positive integer base. `Orders.updateDraft` re-checks any new Degree against `Pricing.enabledDegrees()` and throws `DEGREE_DISABLED` before writing. `Operations.chooseDegree` opens one UnitOfWork, locks the conversation through `conversations.lock` when present (otherwise `get`), checks that its step is `degree` and references the Draft, locks the owned Draft through `orders.lock` when present and checks ownership and unquoted Draft state, then saves the Degree and advances the conversation to the first remaining answer (`major`, `title`, or a fresh Rush offer) in the same scope. When `Orders.updateDraft` throws `DEGREE_DISABLED`, the same scope reloads `Orders.enabledDegrees()` and returns to the operations layer, which sends the disabled-choice message and a refreshed keyboard of remaining enabled Degrees (or the pause message and no keyboard when none remain), leaving prior answers, the Draft, and the conversation at `degree`. `askDegree` reads enabled Degrees before saving the `degree` step so a missing pricing pointer sends `PRICING_UNAVAILABLE` without advancing. Other stale conversation or Draft states reply with the stale-callback message and change nothing.

**Reason:** an old inline keyboard outlives the publication that produced it, so the callback payload is never proof that a Degree may still be saved. Checking under a conversation lock first, then an owned Draft lock, and taking the pricing pointer `FOR SHARE` inside the write transaction makes selection serialize with a pause or publication whether it falls wholly before or after the click, matching the declaration and price-binding lock order. Refreshing the keyboard from the reloaded enabled list turns a disabled click into a choice among current options while keeping University and other answers intact; when no choices remain, explaining the pause and keeping the conversation at `degree` lets reopening resume the Draft at Degree. The optional lock seams preserve earlier conversation and Order fakes that implement only `get`, following the same pattern as later ticket adapters.

**Rejected alternative:** trust the button that was rendered and save its Degree without re-reading Pricing, check availability only in Operations before the write, or treat every disabled choice as a generic stale callback. Trusting the rendered keyboard lets a click after a pause or disabling save an unavailable Degree; checking only in Operations leaves other callers of `Orders.updateDraft` able to bypass availability; a generic stale error hides the remaining enabled choices and strands the Customer at an old keyboard.

## Degree switch is offered only on an unquoted Draft and reuses Degree selection

**Id:** d456ea2e-28f6-4f38-b979-0ed3d492dbe9
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user story 8 and Implementation Decisions ("Shop & Order Conversation and Orders"); dev/system-design.md §2.2 ("One Price Offer across verified chats") and §4.1 ("Degree selection"); dev/tickets/spec-09/ticket-06.md; `src/app/operations/index.ts` (`isUnquotedDraft`, `orderActionsKeyboard`, `startDegreeSwitch`, `chooseDegree`, `resumeOrder`); tests/tdd/spec-09-ticket-06-test-03.ts; commit af29d0f
**Revisit when:** quoted Drafts become switchable, Degree switching gets a separate mutation outside the Degree prompt, or offers no longer use fresh IDs per prompt

`isUnquotedDraft` requires `state = draft` and every quote field (`rush`, `quoteVersion`, `totalStars`, `depositStars`, `finalPaymentStars`) to be null. Order detail offers `order:switch:<id>` only when that guard holds and a Degree is saved; `startDegreeSwitch` rechecks ownership and the guard, replies with the stale-action message for a quoted or changed Draft, and calls `askDegree` to save the `degree` conversation step without an offer. `chooseDegree` also accepts only an unquoted Draft, saves the new Degree through `Orders.updateDraft` (rechecking enabled Degrees), then continues to Major if missing, else Title if missing, else a fresh Rush offer; it leaves University, Major, Title, and all name answers untouched. A refused choice keeps the saved Degree and answers and refreshes options as before; superseded offer and Degree buttons are rejected by their step and offer checks.

**Reason:** a quoted Draft has a frozen Quote, so allowing a Degree switch would either reprice an agreed Order or leave a Quote for the wrong Degree; guarding both the button and the callback stops a stale switch action that predates the Quote from bypassing the hidden action. Reusing Degree selection keeps the Pricing recheck, conversation/Draft locks, and offer invalidation in one path instead of adding a second mutation that could skip them. Routing to the first gap preserves answers as the specification requires, and issuing a fresh offer UUID retires the previous Price Offer even at equal totals because older buttons must not bind its replacement. Moving the conversation through `degree` and then to the next step also makes older Degree and Rush callbacks stale, so a stale click cannot restore the forfeited selection.

**Rejected alternative:** add a separate direct Degree mutation outside the Degree prompt, allow switching a quoted Draft and re-quote it, or restart intake from University. A separate mutation bypasses the selection rechecks and lock flow; switching a quoted Draft breaks the frozen Quote; restarting intake forces the Customer to repeat preserved answers.

## Pending offers record their Degree and recheck it under the Order lock before price comparison

**Id:** 00905a8e-e09c-4e03-b66a-5f6d8f1bd418
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-11.md Implementation Decisions ("Edits and selection"); dev/tickets/spec-09/ticket-07.md; `src/db/migrations/0005_conversation_offer_degree.sql`; `src/app/adapters/postgres.ts` (`createConversationStore.get`, `lock`, `save`); `src/app/operations/index.ts` (`Conversation`, `askRushOffer`, `chooseRush`); `src/modules/ordering/index.ts` (`Orders.choose`); tests/tdd/spec-09-ticket-07-test-01.ts; commits 2b12982 and ed2ba7e
**Revisit when:** the pending offer no longer records the Degree it was priced for, Degree cannot change while an offer is pending, or Orders owns the current offer ID directly

Migration 0005 adds a nullable `offer_degree` column to `bot_conversations`, and
`Conversation`/`save` accept an optional `offerDegree` so legacy rows and earlier
conversation fakes remain valid. `askRushOffer` stores the owned Draft's Degree with the
offer UUID and version, and a changed-price replacement stores the current Degree. Before
comparing totals, `chooseRush` treats a stored `offerDegree` that differs from the Draft's
saved Degree as stale, and passes it as `expectedDegree` to `Orders.choose`, which
re-checks it against the locked Order and throws `STALE_OFFER`; the stale path changes no
conversation, Draft, or invoice. Rows without `offerDegree` skip the guard.

**Reason:** an Offer is priced for one Degree, and the Draft's Degree can change after the
prompt was sent. Keeping the offered Degree with the pending offer lets a stale button be
rejected before `Pricing.bind` even when the old and new Degree pairs overlap or both reach
zero surcharge, where the two-total comparison alone would not force a re-choice. Re-checking
inside `Orders.choose` closes the window between the Operations read and the Order lock, and
returning stale without writing leaves a newer offer or invoice in place. The optional field
preserves earlier fakes and legacy conversation rows during the spec-11 rollout.

**Rejected alternative:** rely only on the conversation step and offer UUID, compare totals
without an expected Degree, or check the Degree only in Operations. Step and offer UUID reject
offers retired through a switch, but another write that changes the Draft's Degree while the
pending offer row still matches would slip through; pair-only comparison cannot distinguish
Degrees with equal totals; an Operations-only check races a Degree change committed before the
Order lock is taken.

## Repeatable intake upgrade retires obsolete Major menu jobs and resumes unfinished Major as text

**Id:** f8dbfe5e-7762-4e3c-acea-03a132488f71
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md "Further Notes"; dev/system-design.md §11.3 ("Intake conversion"); dev/tickets/spec-09/ticket-08.md; `README.md` ("Intake conversion and cutover rehearsal"); `src/ops/intake-upgrade.ts` (`runIntakeUpgrade`, `isObsoleteMajorMenuJob`, `containsMajorCallback`); `src/app/adapters/postgres.ts` (`createJobSchedulerStore.retire`); `src/app/operations/index.ts` (`MAJOR_PROMPT_FIVE_DEGREES`, `major:` callback rejection under expanded pricing); tests/tdd/spec-09-ticket-08-test-02.ts; commit a3ece2c
**Revisit when:** old Major menu messages are no longer deliverable, conversations can resend prompts without a job queue, or Major accepts callbacks again

The upgrade scans `telegram.send_message` jobs and retires active ones when their payload text matches the legacy Major menu prompt or any `replyMarkup` callback starts with `major:`. Retirement marks the job `done` with `completedAt` set and lock/error cleared rather than deleting it; unrelated jobs and already `done` or `failed` jobs are left unchanged. For each conversation at `major` whose Draft still has `major = null`, it schedules one text-only prompt using dedupeKey `intake-upgrade:major:<chat>` without changing the conversation step or Draft. Old `major:` callbacks receive the stale-callback response once expanded pricing is live, and the next text answer advances to Title.

**Reason:** spec-09 requires retiring obsolete menu jobs and moving unfinished Major prompts to text intake while preserving saved answers and Drafts. Inferred: retiring by terminal state stops the old keyboard message from being sent while keeping the job row and its dedupe key instead of erasing scheduler history; the fixed dedupe key makes repeated upgrade runs schedule at most one replacement prompt; and leaving the conversation at `major` lets the existing text handler resume at the first missing answer without restarting intake. Old menu buttons cannot save a catalogue code because the callback branch rejects `major:` when expanded pricing is active.

**Rejected alternative:** unknown. No source records a considered alternative; deleting obsolete jobs or resetting affected conversations to Degree was not chosen.

## Upgrade refreshes only unbound complete Draft offers that are stale, leaving quoted Drafts frozen

**Id:** e193721c-0e0e-477d-984d-08f55687e71e
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md "Further Notes"; dev/system-design.md §11.3 ("Intake conversion"); dev/tickets/spec-09/ticket-08.md; `README.md` ("Intake conversion and cutover rehearsal"); `src/ops/intake-upgrade.ts` (`isCompleteUnquotedDraft`, Rush refresh branch); tests/tdd/spec-09-ticket-08-test-03.ts; commits 6e18c77 and a3ece2c
**Revisit when:** quoted Drafts can be repriced, unbound offers can be refreshed without changing the conversation offer ID, or pending prompt dedupe keys change

For conversations at `rush`, the upgrade refreshes only when the referenced Order is a Draft with University, Degree, Major, and Title present and all Rush and quote amount fields null. It skips the refresh when the conversation already stores a pending offer whose ID, Pricing options version, and Degree match; otherwise it saves a fresh offer UUID, version, and Degree, then schedules a Rush prompt with fresh `rush:<offerId>` buttons under dedupeKey `intake-upgrade:rush:<chat>`. Quoted Drafts and conversations without a complete unquoted Draft are skipped entirely; no invoice or obligation job is created.

**Reason:** spec-09 and system-design §11.3 require refreshing unbound offers while never reopening a Quote. An unbound Rush offer has no frozen obligation, so replacing its offer UUID at current Pricing (including last-enabled pricing for a paused saved Degree through `Pricing.options`) lets old buttons become stale while fresh buttons bind current rates. Inferred: checking both the stored offer version and Degree avoids overwriting an already-current offer and makes reruns preserve conversation state and avoid duplicate pending prompts. A quoted Draft's split and Quote are frozen, so refreshing it would contradict the frozen-Quote rule and could alter a Customer's bill.

**Rejected alternative:** refresh every conversation parked at Rush regardless of quote state, issue a new offer on every upgrade run, or leave stale unbound offers untouched. These alternatives are inferred from the spec constraints rather than recorded as considered options: refreshing quoted Drafts violates "never reopen a Quote"; unconditional replacement duplicates pending work on reruns and invalidates fresh offers; leaving stale offers binds against an obsolete price list instead of current Pricing.
