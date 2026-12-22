---
name: ticket-01
---

# 01: Shop entry, declaration, Draft intake, and Pricing quote

What to build: A verified Customer selects `فروشگاه`, sees the single version 1 Service `نگارش پروپوزال`, reads the Proposal Writing declaration, and presses `متن را خوانده و مفاد آن را می‌پذیرم` (callback `decl:accept`). No Draft exists before that acceptance. Accepting creates a Draft Order with service `proposal_writing`, records the declaration acceptance time, binds the chat's conversation to the Draft, and walks the Customer through intake: University free text with the exact prompt `نام دانشگاه محل تحصیل خود را بنویسید.`, Degree buttons with `لطفا مقطع تحصیلی خود را انتخاب کنید.` and the two version 1 options, Major buttons whose choices depend on the chosen Degree, Title with `عنوان پروپوزال خود را بنویسید.`, and an explicit Rush choice between normal and `عجله دارم`. Pricing is the single owner of the quote: base 800 Stars for `دکتری حرفه‌ای` and 1000 Stars for `دکتری تخصصی بالینی`, Rush Order adds 150 Stars, and Deposit and Final Payment are each exactly half the total in whole Stars. When Degree, Major, Title, and the Rush choice are all present the Order freezes its quote, and the bot shows total, Deposit, and Final Payment in Persian digits. Partial intake values are stored on the Draft Order itself so a restart resumes at the first missing field; conversation state holds only the step and draft reference. The Active Order slot is enforced by the Orders guard and a partial unique index: a second Draft or intake while any Draft, Awaiting Acceptance, In Progress, or Awaiting Final Payment Order exists is rejected with a Persian reason, while Delivered, In Revision, and Cancelled Orders do not occupy the slot.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- Selecting `فروشگاه` offers `نگارش پروپوزال`, shows the declaration with inline button `متن را خوانده و مفاد آن را می‌پذیرم` (callback `decl:accept`), and creates no Draft before acceptance.
- Accepting the declaration creates one Draft Order for the verified Customer with service `proposal_writing`, `declaration_accepted_at`, and the conversation's draft reference; an Active Order rejects creation with `ORDER_ACTIVE_EXISTS` and a Persian reason; an unverified chat is rejected with `CUSTOMER_UNVERIFIED`.
- Intake asks the exact University, Degree, Major, Title, and Rush prompts; Degree buttons are `دکتری حرفه‌ای` and `دکتری تخصصی بالینی`; Major choices are `پزشکی`, `دندان پزشکی`, `داروسازی` for `دکتری حرفه‌ای` and `بیماری‌های داخلی`, `جراحی عمومی` for `دکتری تخصصی بالینی`; stored values are codes and crafted or stale Majors outside the Degree are rejected with a Persian reason.
- University is rejected when empty or longer than 200 characters and Title when empty or longer than 500 characters, with `INVALID_INPUT` mapped to Persian copy; partial answers persist on the Draft and survive a simulated restart.
- Pricing returns totals in {800, 950, 1000, 1150} with equal positive whole-Star Deposit and Final Payment summing to the total; the Order freezes the quote once Degree, Major, Title, and Rush are present and the bot displays all three amounts in Persian digits.
- Orders persistence enforces the state set, fixed service, nullable Draft detail fields, complete detail and quote invariants outside Draft, Major-for-Degree validity, and the partial unique Active Order slot; fakes emulate the constraints and transaction rollback.
- Tests assert Pricing, Orders guarded operations, and the full shop-to-quote bot walkthrough through module interfaces and application operations using literal expected values and fakes only.
