---
name: manager-dashboard.md
---

# Manager Dashboard

## Orders, Payments, Deliverables, Operations, and Pricing server dependencies stay optional during the dashboard rollout

**Id:** 9f17e8fb-6cd2-4e29-bb0d-84c50dc8e7f5
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** commits 3b9c87a, 1034140, dec6aba, 37d360b, and 82c4118; `src/app/server.ts` (`ServerDependencies`, `orderPaymentRows`, `ordersListPage`, detail route, accept route, cancel route, upload route, prices route); tests/tdd/spec-03-ticket-01-harness.ts, tests/tdd/spec-03-ticket-02-harness.ts, tests/tdd/spec-03-ticket-03-harness.ts, tests/tdd/spec-03-ticket-04-harness.ts, tests/tdd/spec-03-ticket-05-harness.ts, tests/tdd/spec-04-ticket-01-harness.ts, and tests/tdd/spec-08-ticket-02-harness.ts
**Revisit when:** the earlier ticket harnesses supply Ordering, Payments, Deliverables, Operations, and Pricing fakes, or the app gains a composition root that must pass every module

`createServer` accepts `orders?: Orders`, `payments?: Payments`, `deliverables?: Deliverables`,
`operations?: { acceptOrder(orderId: string): Promise<Order>; cancelOrder?(orderId: string): Promise<Order>; uploadDeliverable?(orderId: string, ref: TelegramFileRef): Promise<{ version: unknown; order: Order }> }`,
and `pricing?: Pricing`.
When either `orders` or `payments` is omitted, the Orders list renders as empty and Order detail
shows no Payments; a missing `orders` also makes every detail lookup return the Persian 404 page.
When `operations` is omitted, the accept and cancel POSTs return the Persian 404 page and schedule
nothing, though an Awaiting Acceptance or cancellable detail page still offers the action. When
`operations` is present but its optional `cancelOrder` is absent, the cancel POST returns the
Persian 404 page while accept still works. When either `deliverables` or
`operations.uploadDeliverable` is missing, the upload POST returns the Persian 404 page and changes
nothing, while an In Progress detail page still renders the upload form. When `pricing` is omitted,
`GET` and `POST /manager/prices` return the Persian 404 page without publishing, while the
dashboard navigation still renders the `قیمت‌ها` link. The ticket-03, ticket-04, and ticket-05
harnesses pass Orders and Payments; the ticket-04 and ticket-05 harnesses also pass Operations;
the spec-04 ticket-01 harness passes all four earlier dependencies; the spec-08 ticket-02
harness passes Pricing; earlier harnesses pass none of them.

**Reason:** the ticket-01 and ticket-02 harnesses already construct `createServer` with only
`config`, `managerAuth`, `gateway`, and `clock`, and the ticket-03 harness adds Orders and Payments
without Operations. Leaving the new dependencies, cancel action, and upload action optional lets
the Orders list, detail, accept, cancel, and upload features be added without rewriting earlier
ticket test harnesses while the existing authenticated dashboard routes keep working. Pricing
reuses the same optional dependency so earlier server harnesses that never request the prices
page keep compiling.

**Rejected alternative:** make each new dependency required and add fake Orders, Payments,
Deliverables, Operations, and Pricing modules to the earlier ticket harnesses. Rejected because it
modifies earlier ticket tests for a later ticket's wiring. The trade-off is that a composition that
forgets `orders` or `payments` silently serves an empty dashboard, one that forgets `operations`,
`deliverables`, `uploadDeliverable`, or `cancelOrder` renders an action form whose POST returns
404, and one that omits `pricing` renders a navigation link whose route returns 404, instead of
failing at startup.

## Price history pages by exclusive version cursor while the editor stays bound to current prices with a fresh form ID

**Id:** 7b018953-136d-4886-a498-a46f5f12d715
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-08.md Implementation Decisions ("Manager Dashboard and Pricing"); dev/tickets/spec-08/ticket-03.md; `src/app/server.ts` (`PRICE_HISTORY_PAGE_SIZE`, `pricesEditorPage`, GET `/manager/prices` route); tests/tdd/spec-08-ticket-03-harness.ts, tests/tdd/spec-08-ticket-03-test-01.ts, tests/tdd/spec-08-ticket-03-test-02.ts, tests/tdd/spec-08-ticket-03-test-03.ts, tests/tdd/spec-08-ticket-03-test-04.ts; commit cabf87f
**Revisit when:** history gains offset or page-number navigation, the editor may prefill a selected historical version for editing, or form IDs become reusable across GET requests

`GET /manager/prices` reads `pricing.editor()`, shows history rows newest first below the
publication form, and filters them to `version.version < before` when the `before` query
value matches `/^[1-9]\d*$/`, otherwise starts from the newest version. It slices
`PRICE_HISTORY_PAGE_SIZE` (10) rows and renders an older-page link
`/manager/prices?before=<last displayed version>` only when older rows remain. Each history
row shows the version, all four amounts, the publisher (`شناسهٔ مدیر: <Persian digits>` when
`managerChatId` is set, otherwise `راه‌اندازی اولیه`), and Jalali Tehran time in Persian
digits. Every page still prefills the form from `editor.current` and generates a new v4
`form_id`.

**Reason:** the `before` cursor names a version rather than a page offset so a publication
between loading two history pages adds a higher version without shifting the older page: rows
below the cursor neither repeat nor skip. Keeping the form bound to current prices and
minting a fresh form UUID on every request keeps history read-only: re-entering a historical
row's amounts on a fresh form appends a new publication instead of editing a version or
replaying an earlier publication's form ID. Treating a malformed `before` as absent follows
the same pattern as the `saved` query value; no source records a separate reason.

**Rejected alternative:** offset or page-number pagination (for example `?page=2` with a
fixed index range). Rejected because a save between pages inserts a newer version at the front
and shifts rows, so a page boundary repeats one row or skips another. Prefilling a selected
history row into the editor or reusing a form ID across history pages was also rejected
because restoring earlier prices would overwrite or replay history instead of appending. The
10-row page size is a local presentation constant; the spec sets no page size and no rejected
size is recorded.

## Expanded price editor and history separate unavailable legacy fields from paused Degrees

**Id:** 174bfb50-cc1b-4bc2-96cb-2ad23a14b616
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-09.md user stories 12 and 14 and Implementation Decisions ("Pricing and Manager Dashboard"); dev/system-design.md §6.1, §7, and §11.3; dev/tickets/spec-09/ticket-01.md and ticket-02.md; `src/app/server.ts` (`PRICE_DEGREES`, `PRICE_EDITOR_AMOUNT_FIELDS`, `PRICE_ENABLED_FIELDS`, `pricesEditorPage`, price POST route); `src/modules/manager-console/index.ts` (`PRICE_DEGREES`, `PRICE_EDITOR_FIELD_LABELS`); tests/tdd/spec-09-ticket-01-test-01.ts, tests/tdd/spec-09-ticket-01-test-02.ts, tests/tdd/spec-09-ticket-01-test-03.ts, tests/tdd/spec-09-ticket-02-test-01.ts, tests/tdd/spec-09-ticket-02-test-03.ts; commits 689f334, a7ed4fb, b2e6383, and 40bf688
**Revisit when:** legacy rows are converted, historical rows gain a dedicated shape, the editor is intended to edit a selected historical version, or legacy four-field submission support is removed

The prices page renders five Degree base inputs and explicit `0`/`1` enabled radios in spec
order (the fresh values are 1,000 / 900 / 800 / 800 / 700 with surcharge 150 and fee 100) and
renders history rows from the current publication list. For an expanded row every base,
surcharge, fee, and switch renders as its amount or `فعال`/`غیرفعال`; for a legacy two-Degree
row the missing bases and switches render `در دسترس نیست`, never `۰` or `غیرفعال`. When all
five switches are off, the page shows the prominent alert `ثبت سفارش جدید موقتاً متوقف است.`
The editor always prefills from `current` (including expanded values and switches) and mints a
fresh form ID, even when `?before=` views an older history page. The POST accepts the expanded
twelve-field form requiring each field exactly once, rejects missing, duplicate, or unexpected
fields and radio values other than `0` or `1`, and accepts the earlier four-field amount form
only while current pricing is absent or legacy and the submission names no expanded field.

**Reason:** spec-09 user story 14 requires history to distinguish fields that predate the
columns from Degrees the Manager actually paused. Rendering a missing base as zero would present
a false free price, and rendering a missing switch as disabled would falsely claim a pause;
showing unavailable leaves the legacy row honest. Keeping the editor on current prices preserves
the existing history pagination rule that browsing history is read-only, so a Manager cannot
accidentally overwrite or reopen paused Degrees by submitting a historical page. Gating the
legacy parser on current pricing keeps preserved two-Degree rows and earlier harnesses working
while ensuring a save against expanded prices cannot omit the five bases and switches or fall
back to a legacy publication that discards them.

**Rejected alternative:** backfill missing legacy fields with guessed bases or all-enabled
switches, render nulls as zero/false, or prefill the editor from the displayed historical
version. Backfilling alters immutable history and invents data; zero/disabled misreports absent
fields; editing history would overwrite current prices instead of appending a publication.
Choosing the legacy four-field parser whenever expanded field names are absent, or dropping it
entirely, was also rejected: absent expanded fields would let a legacy save bypass the required
expanded fields on a live expanded shop, while dropping legacy parsing would break pre-expansion
two-Degree forms and tests.
