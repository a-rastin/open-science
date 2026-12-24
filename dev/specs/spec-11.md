---
name: spec-11
---

# Specification - 11: Order Names and One Current Price Offer Across Chats

## Problem Statement

The Manager needs the names that belong on each proposal. The Customer may not be the
student, may have several supervisors or no advisor, and may correct an answer from
another verified chat. An old price button could lock answers the Customer meant to change
even when the price itself has not changed.

## Solution

Collect three Order entries after Title. Let the Customer explicitly skip Advisor Names
and correct saved entries until choosing a price. Only the latest Price Offer for that
Draft can fix the Quote. Show names in private Order details and the authenticated
Manager dashboard, never in the Customer profile.

## User Stories

1. As a Customer, I want to enter the student's full name, so that it need not match my account.
2. As a Customer, I want to enter several supervisors in one message, so that I can preserve their order and spelling.
3. As a Customer, I want to enter several advisors together, so that I need not create separate profiles.
4. As a Customer, I want to state that I have no advisor, so that I can finish without inventing a name.
5. As a Customer, I want a blank message rejected, so that it cannot silently skip a question.
6. As a Customer, I want to resume at the first gap, so that I do not repeat saved or skipped answers.
7. As a Customer, I want to check my answers privately, so that I can catch mistakes before selection.
8. As a Customer, I want to edit one answer from the Price Offer, so that I need not restart.
9. As a Customer, I want to replace a skip or clear Advisor Names, so that I can correct either decision.
10. As a Customer, I want to abandon an edit, so that I can keep the previous answer and the Order.
11. As a Customer, I want fresh buttons after editing, so that an older message cannot lock changed answers.
12. As a Customer, I want to continue from another verified chat, so that I am not tied to one Telegram account.
13. As a Customer, I want a failed save explained, so that I know which answer to enter again.
14. As a Customer, I want selection to lock names before Deposit, so that another open chat cannot rewrite my submission.
15. As a Customer, I want to edit Title until acceptance, so that fixing the Quote does not prevent a title correction.
16. As a Customer, I want private replies suppressed after a change of ownership, so that someone else cannot receive my names.
17. As the Manager, I want names on Order lists and details, so that I can identify the intended student.
18. As the Manager, I want skipped advisors distinguished from unfinished intake, so that I know whether an answer is missing.
19. As the Manager, I want to cancel an incomplete Draft, so that an abandoned intake need not block a Customer indefinitely.

## Implementation Decisions

### Intake and storage

Follow spec-09 through Title. Orders owns the entries, not Customers. ADR-001 still
identifies the Customer by verified phone. Collect one message per field in this order:

| Entry | Persian prompt | Accepted answer after trimming |
|---|---|---|
| Student Name | `نام و نام خانوادگی دانشجو را وارد کنید` | 1–200 Unicode code points |
| Supervisor Names | `نام استاد(ان) راهنما خود را وارد کنید` | 1–500 Unicode code points |
| Advisor Names | `نام استاد(ان) مشاور خود را وارد کنید` | 1–500 Unicode code points or explicit `بدون مشاور` button |

- Preserve internal text. Do not split people, verify names or impose spelling rules.
  Blank or oversized text changes neither answer nor step. Silence and navigation do
  not skip. Save each answer before advancing. Resume at the first gap; an explicit
  skip counts as complete. Allow Manager cancellation even with missing answers.
- Store nullable `student_name`, `supervisor_names`, `advisor_names` and non-null
  `advisor_answered` defaulting to false. Enforce trimmed lengths on every supplied
  value, including partial and Cancelled Orders. Store no empty strings or labels.

  | Answered | Advisor Names | Meaning and display |
  |---|---|---|
  | false | null | Unanswered: `پاسخ داده نشده` |
  | true | null | Skipped or cleared: `بدون مشاور` |
  | true | text | Supplied: escaped text |
  | false | text | Reject at persistence |

- Require complete intake for preview and binding. Constrain both required names and
  answered advisors whenever a current offer or Quote exists. Only an unquoted Draft
  may carry `current_offer_id`. Guard every name write by that state; zero updated rows
  cannot count as success. Names do not affect price.

### Edits and selection

- Shop & Order Conversation shows `ویرایش نام دانشجو`, `ویرایش استادان راهنما` and
  `ویرایش استادان مشاور` for answered fields, including a skip, on the Price Offer and
  private unquoted Draft details. Use `edit:<field>:<offerId>` and `name:<field>:<orderId>`
  respectively, with `student`, `supervisors` or `advisors`. Keep callbacks within
  64 bytes. Accept `skip:<orderId>` only at advisor intake or edit and
  `cancel_edit:<orderId>` only during an edit of that Draft.
- Check the current verified binding and lock the acting conversation then its owned
  Order. Never lock a second chat. Opening from an offer requires a current match;
  opening from details checks ownership and editability directly. Retire the shared
  offer and persist the edit step and Draft together. Repeat the field prompt, keeping
  the saved answer. Cancel-edit keeps all answers and resumes intake, not cancellation.
- On save recheck step and Draft, then write only the target field against the latest
  Order. Valid concurrent saves to one field resolve in commit order, last save wins.
  An intervening offer does not block an open edit. Saving retires that offer. Prompt
  for the first gap or, on complete intake, issue a fresh offer. This includes unchanged
  answers, resume and cancel-edit. Exiting a chat clears only its own matching offer.
- Orders owns one current offer UUID per Draft. In one transaction replace it, store
  the acting conversation's matching ID, Degree, Draft and immutable pricing version,
  and queue both totals in Persian digits with `عادی` and `عجله دارم`. Buttons carry
  only `rush:<offerId>:no` or `rush:<offerId>:yes`. No cached chat copy grants rights.
- Require verified ownership, pending choice step, matching Draft and Degree, complete
  intake and identical non-null button, conversation and Order offer IDs. Reject a
  stale action (`STALE_OFFER`) without refreshing over a newer offer or invoicing.
  Only a current choice may run spec-09's two-total comparison and replacement rule.
- A valid choice freezes the Quote and clears the shared ID atomically. Show the frozen
  split and use spec-08's single Deposit obligation. Clear the ID also on cancellation
  or Degree change. Hide name controls after Quote and reject writes (`NAMES_LOCKED`),
  including previously opened edits. Resume a quoted Draft at its split. Title alone
  remains editable until Manager acceptance.

### Rejection and privacy

- After Telegram update deduplication establish a savepoint for name actions. On expected
  rejection roll back the action, enqueue only a Persian explanation and commit the
  processed update. If issuing an offer fails because Pricing is unavailable, restore
  the prior step and answer and say the answer was not saved and must be entered again.
  An offer retired when opening an edit stays retired. Unexpected failures roll back
  the whole update for retry.
- Show all entries, distinguishing missing from skipped, in authenticated Manager lists
  and details and verified owner's private Order details. Escape text for each renderer.
  Queue only references for private details. At dispatch recheck the chat against the
  owner, suppress mismatches and render from the current Order.
- Keep names out of bot lists, menus, profiles, price prompts, callbacks, notifications,
  payment metadata, jobs and logs. Do not archive raw Telegram updates.

## Testing Decisions

Use TypeScript and Vitest red first. Extend spec-02 Draft resumption, spec-03 dashboard
and spec-08 racing chat tests through webhook, dispatch and authenticated dashboard
interfaces. Assert visible replies, stored answers and obligations, not lock calls.
Use two PostgreSQL sessions for races and direct constraint checks for invalid rows.

- Check Persian text, outer and internal whitespace, supplementary characters, each
  limit and one code point over. Restart after each answer, skip, clear and cancel-edit.
  Verify no offer before completion and no advisor prompt after a saved skip.
- Open an edit in chat A and resume in B. If A saves first, B's equal-price button
  cannot bind or refresh. If B binds first, A cannot save even before Deposit. Race
  two valid edits to the same and different fields. Verify a stale exit cannot retire
  another chat's offer. Race standard and Rush: one Quote, one Deposit obligation.
- Interrupt Pricing on the final answer and again during an edit. Restore Pricing,
  replay the rejected update and verify no change. A new valid answer must advance once.
- Use distinctive names containing markup. Verify escaped output, denied unauthenticated
  access, suppressed queued replies after rebinding and no name values in excluded
  outputs. Check Title edits on both sides of acceptance.

## Out of Scope

Customer identity changes, people directories, name verification, price adjustments
based on names, post-Quote name corrections and historical name backfills.

## Further Notes

D11 and DS24 replace earlier Title-to-price and chat-local offer rules. After specs
09 and 10, stop writers and verify that the Orders table is empty **before** adding
constraints and conversation steps. Halt for review on any row, including a Cancelled
Order. Never fabricate names, infer skips or exempt Quotes. Rehearse both race orders
and restart on a disposable copy. Deploy schema, bot and dashboard together before
opening intake.
