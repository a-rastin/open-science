---
name: spec-08
---

# Specification - 08: Manager-Published Prices, Order Quotes, and Revision Fees

## Problem Statement

The Manager needs to see and change every Proposal Writing price without deploying the shop.
A Customer may be choosing between two prices, returning to an unpaid Draft, or waiting for
a Revision Request to be confirmed when prices change. The Customer needs to know which
amount applies before paying. The Manager needs to explain that amount even after later saves.

## Solution

The Manager publishes all four prices together from `قیمت‌ها` and can review every earlier
list. The bot asks the Customer to choose again if either displayed total changed. Once the
Customer makes a valid choice, both halves of the Order price are fixed. A Revision Fee is
fixed separately when that Revision Request first requires payment. A delayed Telegram link
never changes what the Customer owes.

## User Stories

1. As the Manager, I want one dashboard page for all four Star amounts, so that I can review them together.
2. As the Manager, I want to enter familiar Persian digits, so that I need not switch keyboards.
3. As the Manager, I want field errors before publication, so that one mistake cannot change any price.
4. As the Manager, I want to set the Rush Order surcharge to zero, so that I can offer faster delivery at no extra cost.
5. As the Manager, I want each save to take effect at commit, so that I know when new prices apply.
6. As the Manager, I want to distinguish my saved version from the latest one, so that I notice a later save from another tab.
7. As the Manager, I want a repeated submission to return its original result, so that a lost response cannot undo a later change.
8. As the Manager, I want to browse dated publications without changing the editor, so that I can compare prices safely.
9. As the Manager, I want to republish earlier amounts, so that I can correct a mistake without erasing history.
10. As a Customer, I want both totals before choosing, so that I can compare the cost of the two Deadlines.
11. As a Customer, I want another choice if even the unselected price changes, so that I can reconsider the difference.
12. As a Customer, I want my choice accepted when neither total changed, so that unrelated changes do not interrupt intake.
13. As a Customer, I want an old button to be harmless, so that it cannot commit me to a newer offer.
14. As a Customer, I want my quoted Draft to survive a restart or Title edit, so that I keep both agreed amounts.
15. As a Customer, I want the same Final Payment even after a replacement upload, so that my Deposit still covers half.
16. As a Customer, I want a free Revision Request to remain unpriced while eligible, so that I am not billed in advance.
17. As a Customer, I want to see the fee when my request first becomes chargeable, so that I know what to pay before confirmation.
18. As a Customer, I want edits and payment retries to preserve that fee, so that I never pay a later rate for the same request.
19. As the Manager, I want a blocked confirmation to retain the fee and payment action, so that I can confirm after payment.
20. As a Customer, I want to request a missing payment link, so that a Telegram outage does not force a new quote.
21. As the Manager, I want existing obligations to remain payable during a pricing fault, so that I can fulfil agreed work.
22. As the Manager, I want upgrades and restores to preserve prices and their origins, so that I can reconcile earlier Payments.

## Implementation Decisions

### Manager Dashboard and Pricing

- Link `قیمت‌ها` from dashboard navigation. Require a Manager session for GET and POST
  `/manager/prices` and session CSRF validation for POST. Show the current version and
  prefill a fresh form with ungrouped digits in text fields with numeric keyboards.
  Label amounts in `ستاره`; submit with `انتشار قیمت‌ها`.

  | Field | Label | Initial Stars | Pricing rule |
  |---|---|---:|---|
  | `professional_base` | دکتری حرفه‌ای | 800 | Positive, even |
  | `clinical_base` | دکتری تخصصی بالینی | 1000 | Positive, even |
  | `rush_surcharge` | هزینهٔ اضافی سفارش فوری | 150 | Nonnegative, even |
  | `revision_fee` | هزینهٔ بازنگری | 100 | Positive, odd or even |

- Require exactly one of each field, one UUID `form_id` and one `csrf_token`. Reject extra
  fields. Normalize Persian, Arabic-Indic and ASCII digits, including mixtures. Require digits
  only: no empty values, whitespace, signs, separators, fractions, exponents or unsafe integers.
  Render Persian errors by field, e.g. `مبلغ پایه باید عددی زوج و بزرگ‌تر از صفر باشد.`
- Pricing owns the calculations. Reject storage or addition overflow. For each Degree check
  half the base and half the sum of base and surcharge against the Telegram Gateway adapter's
  inclusive local XTR invoice limits. Check the entire Revision Fee. Neither the Order total
  nor the surcharge is an invoice. Any failure rejects the whole list.
- Pricing owns immutable `price_versions` and one `price_current` pointer. Each publication
  records all amounts, version, UTC instant, authenticated Manager chat ID and unique form ID.
  Only version 1 has no actor or form ID. At READ COMMITTED lock the pointer by fixed key
  `FOR UPDATE`, then check replay. A known ID with the same actor and normalized values
  returns its original version without moving the pointer. Reject conflicting reuse.
- For a fresh ID insert the next version from the locked pointer and advance it atomically.
  Last commit wins even for unchanged amounts or an older tab. Publication never locks Orders
  or Revision Requests. Rollback leaves history and current prices unchanged.
- Redirect with 303 to the editor on success. Identify `نسخهٔ ثبت‌شده` separately from
  `نسخهٔ جاری`. Show prior versions newest first with all amounts, publisher or `راه‌اندازی اولیه`,
  and Jalali time in Tehran. Use Persian digits. Page with exclusive `before` set to the last
  displayed version; never prefill from history. Restore by entering the amounts on a fresh form.
  After an uncertain response reload current and history before saving again; never retry
  automatically with a new ID.

### Customer choice and binding

- Shop & Order Conversation requests both totals from Pricing in one joined read after
  University, Degree, valid Major and Title. Commit the prompt and pending offer UUID and
  version together for this chat and Draft. Show `عادی` and `عجله دارم` with Persian totals.
  Buttons carry only `rush:<offerId>:no` or `rush:<offerId>:yes`. Invalidate on Degree change
  or exit. Reject old, foreign or superseded buttons without changing the Draft.
- For binding and first fee assessment, lock the applicable conversation, Order and Revision
  Request in that order. Take `FOR SHARE` on the pointer, read the returned immutable version
  in a subsequent statement and hold the lock through commit. Never trust a cached price,
  form amount or callback amount for a Customer obligation.
- Verify binding to the Customer, chat, step, offer and unquoted Draft with all four intake fields. Pricing
  reconstructs the displayed pair for that Degree from the stored version. If either total
  differs, commit a fresh offer and both totals with `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.`
  This is a result, not a rollback. Set no Rush flag, quote or invoice work.
- Otherwise Orders freezes the explicit choice, **current** version, total and equal positive
  halves together. Clear the offer, show the split and queue Deposit invoicing in that commit.
  A zero surcharge still requires a choice: acceptance fixes three or seven days accordingly.
  Only Draft and Cancelled may lack a quote. Resume an unquoted Draft at the missing step;
  resume a quoted one with its frozen split. Only Title remains editable until acceptance.

### Revision Fee assessment

- Revisions leaves fee amount and version null while unassessed. Freeze both from Pricing
  and set `fee_required` together at chargeable submission or the first chargeable confirmation
  attempt. Queue invoicing in that transaction. Neither expiry nor editing triggers assessment.
  The Order quote version does not determine the fee.
- At exactly 30 × 24 hours from first release an unspent entitlement still permits free
  confirmation. Only that confirmation spends it. Otherwise require an applied, unrefunded
  Payment for this request and frozen amount. Without it commit the assessment and invoice
  work and return `REVISION_FEE_UNPAID`: `هزینهٔ بازنگری هنوز پرداخت نشده است.`
  Keep Submitted and Delivered, with no entitlement spend or turnaround. Successful confirmation
  starts four days. Edits, retries and refunds preserve the assessment; a new request after
  withdrawal or fulfilment gets its own evaluation.

### Invoicing and recovery

- Schedule `invoice.ensure` with a stable invoice UUID and key `invoice:<purpose>:<targetId>:ensure`
  for Deposit at binding, Final Payment at first readiness and Revision Fee at assessment.
  Attempt immediately after commit. Coalesce pending work; reuse a committed invoice or allow
  explicit retry after exhaustion. Use message retries (eight attempts, exponential from five
  seconds up to one hour, honoring Telegram `retry_after`).
- Load eligibility and frozen amount through Orders or Revisions. For a missing invoice request
  an XTR link outside the transaction using `os:invoice:<invoiceId>`. Recheck under lock,
  insert or read the unique winning invoice per purpose and target and enqueue its payment
  message atomically. Never send an uncommitted or losing link. An uncertain reply may leave
  an unused link. Check eligibility again before sending; skip cancelled, withdrawn or settled
  targets. A deliberate resend uses a fresh message key. The first Final Payment message is
  `پروپوزال شما آماده است!` with its action; a replacement upload adds no notice.
- Payments checks Customer ownership, purpose, lifecycle, no applied unrefunded Payment,
  XTR and equality of observed, invoiced and frozen amounts at pre-checkout and settlement.
  Reject invalid pre-checkout without mutation. Record a known invoice's new mismatched or
  late charge once, unapplied, for Manager review. Preserve spec-06 refund rules.
- With no current list return `PRICING_UNAVAILABLE` (`قیمت‌ها در دسترس نیستند.`) for
  publication, offers, binding and new assessments. Never substitute initial rates.
  Free confirmation, previously assessed fees, frozen quotes, invoicing and settlement
  do not need the pointer.

## Testing Decisions

Use TypeScript and Vitest, red before green. Extend the Manager dashboard injection tests,
bot webhook flows and fake job runner from specs 02–05. Use deterministic Clock and IDs,
in-memory transactional repositories and a recording Telegram Gateway. Assert rendered
responses, durable state through module interfaces and outbound calls, not private helpers.

| Exercise | Observable result |
|---|---|
| Missing session, wrong CSRF, duplicate, missing, unknown or malformed fields | No publication; authorized input errors appear in Persian. |
| Mixed `۹0٠`, zero surcharge and fee 125; odd base or surcharge, zero fee, overflow | Normalize to 900 and accept the valid list; each invalid save changes nothing. |
| Fake limits 10–500, bases 20 and 1000, surcharge 0, fee 500 | Accept both endpoints despite total 1000. Reject base 18, surcharge 2 on that list, or fee 501. |
| Save A, save stale B, replay A, conflict on A, fail a fresh save, page history | B stays current; replay identifies A; no extra versions. Fresh identical save creates one. |
| Raise professional base 800 → 900 with surcharge 150 | Quoted Rush stays 475 + 475. Pending choice shows 900 and 1,050 again; new standard splits 450 + 450 and Rush 525 + 525. |
| Change only surcharge, choose standard; change only another Degree or fee | First case requires another choice. Unchanged pair binds the latest version without another prompt. |
| Restart, change Degree, replay an old button or race two verified chats for one Draft | Only a valid current choice binds once; Title edits and resume preserve the split. |
| Assess at submission or just after window end at confirmation; change fee 125 → 135 | Both paths retain 125 through edits, failed confirmation, refund and repayment. A fresh chargeable request uses 135. |
| Lose link response, restart, remove pointer, retry each purpose, race cancellation or withdrawal | One committed invoice per eligible target, no obsolete message, no repricing. Frozen settlement and free confirmation work; new pricing fails. |

### Manual release checks

1. Record the ordinary XTR invoice limits and Telegram source with the adapter. Do not infer
   them from subscription limits. Use a disposable PostgreSQL copy; no automated SQL suite.
2. Back up and stop old writers. In one migration transaction seed version 1 and its pointer,
   verify legacy splits against Degree and Rush before linking complete quotes, and backfill
   chargeable requests at 100 Stars after checking existing invoices. Inconsistency must abort
   the migration, not rewrite obligations. Leave unquoted Drafts and unassessed requests unpriced.
   Resume legacy Rush prompts with fresh offers.
3. In competing sessions hold a binding read during a save, reverse the order, then race two
   saves and replay the earlier form. Verify whole versions, last commit wins, no duplicate
   publication and stable obligations. Restart and restore without reseeding. Check pointer,
   history and frozen references before reopening writes.

## Out of Scope

New Services, per-Customer prices, discounts, scheduled publication, history edits, automatic
repricing, and Manager changes to the split, Deadlines, Revision Window or entitlement.

## Further Notes

This extends specs 02–07 for [requirement 15](../user-requirements.md) under
[architecture D8](../system-architecture.md#22-governing-decisions) and
[design DS18–DS20](../system-design.md#12-confirmed-technical-decisions).
Flows 6, 7 and 14 supply initial amounts, not permanent rates.
