---
name: spec-09
---

# Specification - 09: Five Degrees, Free-Text Major and Paused Intake

## Problem Statement

Students outside the old medical catalogue cannot describe their studies. The Manager
cannot price two Degrees independently if they share a rate, or stop taking new work
without disrupting Customers who already selected a Degree.

## Solution

Let the Customer choose an available Degree and type any Major. Let the Manager publish
five independent Base Prices and availability switches together. A pause stops new
selections. A saved Degree remains usable, and a fixed Quote never changes.

## User Stories

1. As a Customer, I want to see only available Degrees, so that I can choose one the shop accepts.
2. As a Customer, I want to enter my own Major, so that an unrelated catalogue cannot exclude me.
3. As a Customer, I want invalid text to leave my Draft intact, so that I can correct just that answer.
4. As a Customer, I want a pause explained before I start, so that I do not reserve an unusable slot.
5. As a Customer, I want an old keyboard refreshed, so that I can choose from the current options.
6. As a Customer, I want to resume after a pause, so that I keep my University even without a saved Degree.
7. As a Customer, I want to finish with a saved Degree during a pause, so that my Order can proceed.
8. As a Customer, I want to switch to an enabled Degree without retyping details, so that I can correct a mistake.
9. As a Customer, I want both totals shown again if either changes, so that I can reconsider Rush.
10. As a Customer, I want the same two halves after selection, so that later publications cannot change my bill.
11. As the Manager, I want separate Base Prices for PhD and professional study, so that I can change just one.
12. As the Manager, I want to pause one Degree or all five, so that I can manage demand.
13. As the Manager, I want invalid rates rejected even for paused Degrees, so that reopening is safe.
14. As the Manager, I want history to distinguish absent fields from disabled Degrees, so that I can explain earlier Quotes.
15. As the Manager, I want a retried save to preserve later changes, so that a lost response cannot reopen intake.

## Implementation Decisions

### Pricing and Manager Dashboard

Use this display order and fresh-install version 1. Enable all five, with a 150-Star
Rush surcharge and 100-Star Revision Fee. The shared starting value of 800 is not a link.

| Degree | Stored value | Price field prefix | Base Price (Stars) |
|---|---|---|---:|
| دکتری فوق تخصصی بالینی | `clinical_subspecialty_doctorate` | `subspecialty` | 1,000 |
| دکتری تخصصی بالینی | `clinical_specialty_doctorate` | `clinical` | 900 |
| دکتری حرفه‌ای | `professional_doctorate` | `professional` | 800 |
| PhD | `phd` | `phd` | 800 |
| کارشناسی ارشد | `masters` | `masters` | 700 |

- Extend the authenticated, CSRF-protected editor and paged history from spec-08.
  Require each prefix's `_base` and explicit `_enabled` radio (`0` or `1`), plus
  `rush_surcharge` and `revision_fee`, exactly once. Reject missing, duplicate or
  unexpected fields. Show a prominent pause when all switches are off.
- Normalize ungrouped Persian, Arabic-Indic or ASCII digits. Reject signs, separators,
  fractions, exponents, unsafe values and overflow. Require positive even bases,
  nonnegative even surcharge and positive integer fee. For every Degree, even paused,
  check `base / 2`, `(base + surcharge) / 2`, and
  the entire fee against inclusive ordinary XTR invoice bounds. Show Persian field
  errors and publish nothing on any failure.
- Publish all twelve values atomically. Include switches in normalized form replay
  comparisons. The same form UUID, Manager and values return the original version
  without moving the pointer; conflicting reuse fails. Each fresh form publishes a
  whole version, even unchanged or from an older tab. Show saved and current versions
  separately after redirect. Mark absent historical fields unavailable.

### Shop & Order Conversation and Orders

- In `فروشگاه`, offer Draft resumption first. If none can start because all Degrees
  are paused, show `ثبت سفارش جدید موقتاً متوقف است.` Recheck on `تایید` after the
  declaration. Require verified ownership and a free Active Order slot. Record acceptance
  with Draft creation; `SHOP_PAUSED` creates neither a Draft nor a reservation.
- Ask `نام دانشگاه محل تحصیل خود را وارد کنید`, then `مقطع تحصیلی خود را انتخاب کنید`.
  Recheck each new selection against Pricing. Reject unavailable choices
  (`DEGREE_DISABLED`), refresh the keyboard and keep prior answers, even if none remain.
  Merely seeing a button grants no right to use it later.
- Ask `نام رشته تحصیلی خود را وارد کنید` for every Degree. Trim University and Major;
  accept 1–200 Unicode code points each. Reject blank or oversized input without
  advancing. Retire Major buttons. Escape the stored text when displaying Order details.
  Continue with `عنوان پروپوزال خود را وارد کنید` and the name steps in spec-11.
- Resume at the first missing answer. Switching an unquoted Draft to another enabled
  Degree retires the offer and forfeits the old selection, but preserves all text and
  skips. A quoted Draft resumes at the frozen split. No pause expires a Draft.

### Price Offer and Quote

- For Draft creation, selection and binding, lock the acting conversation and Order
  as applicable, then share-lock the current pointer through commit. Read its version
  in a subsequent statement. A publication must fall wholly before or after the decision.
- For an enabled Degree use the current list. For a saved but paused Degree use the
  latest enabled version at or before the pointer for **both** base and surcharge.
  Re-enabling restores current rates. Revision Fee assessment always uses the current
  list. Missing required pricing returns `PRICING_UNAVAILABLE`, never a default;
  frozen obligations still work.
- Apply spec-11's offer identity checks before comparing totals. Reconstruct the
  displayed pair from its immutable source. If either differs, replace the offer with
  `قیمت‌ها تغییر کرده‌اند. لطفاً دوباره انتخاب کنید.` No Rush selection, Quote or
  invoice yet. Equal pairs bind the applicable version despite a version change.
  With zero surcharge the explicit choice still determines the Deadline.

## Testing Decisions

Use TypeScript and Vitest, red first. Extend spec-08's price editor, racing chats and
Rush choice tests through the dashboard and webhook interfaces. Assert visible prompts,
persisted decisions and invoice amounts, not internal calls. Use disposable PostgreSQL
sessions for serialization and migration checks.

- Walk every Degree with a nonmedical Major. Check whitespace, 200/201 code points,
  old callbacks, restart, a pause between declaration and acceptance, and switching
  away from a paused selection. Verify another Customer cannot acquire it.
- Change only PhD. Verify professional study stays at 800. Save all disabled, retry
  a previous form and check the pause persists. Check odd fee, zero surcharge, invalid
  disabled rate, overflow and both inclusive invoice limits.
- Save PhD at 800 + 150, then disable it while publishing 900 + 200. A saved selection
  still offers 800/950. Re-enable at 800 + 200: even an old standard click requires
  a fresh choice. Rush now fixes 500 + 500. Race publication and binding both ways;
  no mixed pair or second obligation may appear.

## Out of Scope

Adding arbitrary Degrees, restricting Majors, changing payment timing, expiring Drafts
or reopening Quotes. Spec-11 owns the name and cross-chat rules.

## Further Notes

This replaces the two-Degree and catalogue rules of specs 02 and 08 (DS21). Rehearse
the forward upgrade with writers stopped and a backup. Follow System Design §11.3 for
pre-versioned data. Preserve two-Degree rows and frozen references; reject partial
shapes. Under pointer lock append one complete migration version retaining both bases,
surcharge and fee, adding only missing bases and enabling all five. A previous clinical
1,000 stays 1,000. Reruns must not republish. Require expanded new rows and pointer.

Convert `medicine` → پزشکی, `dentistry` → دندان پزشکی, `pharmacy` → داروسازی,
`internal_medicine` → بیماری‌های داخلی and `general_surgery` → جراحی عمومی.
Preserve missing answers. Retire obsolete menu jobs, resume interrupted Major prompts
as text and refresh unbound offers only. This conversion does not waive spec-11's
separate empty-Orders check.
