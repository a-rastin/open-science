---
name: spec-02
---

# Specification - 02: Shop, Proposal Writing Order Intake, Pricing, and Deposit Payment

## Problem Statement

A verified Customer needs to buy the single version 1 Service, `نگارش پروپوزال`, through the Telegram
bot. The Customer must read and accept a declaration, enter a University, choose a Degree and a valid
Major for that Degree, enter a Title they can still correct until the Manager accepts the Order,
choose whether the Order is a Rush Order, see the whole-Star quote, and pay the Deposit before the
Order can await Manager acceptance. The shop must allow only one Active Order per Customer, keep
intake progress across restarts, and collect the Deposit through Telegram Stars with verified
settlement rather than trusting a client-side payment claim.

## Solution

The bot's `فروشگاه` entry offers `نگارش پروپوزال`. Accepting the declaration creates a Draft Order and
walks the Customer through University, Degree, Major, Title, and Rush Order selection, showing a quote
computed by Pricing with Persian digits. A Stars invoice for the half-price Deposit is issued once and
can be paid from its payment message. Telegram's pre-checkout query is answered from the invoice and
Order state, and only a verified successful-payment observation records an applied Deposit Payment
and moves the Order from Draft to Awaiting Acceptance in one transaction. `سفارش‌های من` lists the
Customer's Orders with their Persian state labels, lets the Customer resume an unfinished Draft, edit
the Title while it remains editable, resend the Deposit payment message, or cancel a Draft. One
Customer can hold at most one Active Order.

## User Stories

1. As a verified Customer, I want `فروشگاه` to list `نگارش پروپوزال`, so that I can start buying the
   offered Service.
2. As a verified Customer, I want to read the Proposal Writing declaration and press
   `متن را خوانده و مفاد آن را می‌پذیرم`, so that my explicit acceptance is recorded on the Draft
   Order before intake begins.
3. As a verified Customer, I do not want a Draft Order created before I accept the declaration, so
   that only my accepted Orders occupy my slot.
4. As a verified Customer, I want the bot to ask `نام دانشگاه محل تحصیل خود را بنویسید.`, so that my
   University is captured as free text.
5. As a verified Customer, I want my University answer rejected if it is empty or longer than 200
   characters, so that incomplete details never reach a payable Order.
6. As a verified Customer, I want the bot to ask `لطفا مقطع تحصیلی خود را انتخاب کنید.` with the two
   version 1 options `دکتری حرفه‌ای` and `دکتری تخصصی بالینی`, so that I pick a valid Degree by button.
7. As a verified Customer, I want the Major choices to depend on my chosen Degree, so that only valid
   Degree-Major combinations can be submitted.
8. As a `دکتری حرفه‌ای` Customer, I want Major choices `پزشکی`, `دندان پزشکی`, and `داروسازی`, so that I
   can select one of the allowed majors.
9. As a `دکتری تخصصی بالینی` Customer, I want Major choices `بیماری‌های داخلی` and `جراحی عمومی`, so that
   I can select one of the allowed majors.
10. As a verified Customer, I want a crafted or stale callback that selects a Major outside my Degree
    to be rejected with a Persian reason, so that invalid combinations are impossible.
11. As a verified Customer, I want the bot to ask `عنوان پروپوزال خود را بنویسید.`, so that my
    tentative Title is captured.
12. As a verified Customer, I want my Title rejected if it is empty or longer than 500 characters, so
    that the Order carries a usable Title.
13. As a verified Customer, I want to choose between a normal Order and `عجله دارم`, so that I can
    decide whether a three-day Deadline is worth the surcharge.
14. As a verified Customer, I want to see the total, Deposit, and Final Payment in Persian digits, so
    that I know exactly what I will pay now and later.
15. As a `دکتری حرفه‌ای` Customer, I want a base price of 800 Stars, and as a `دکتری تخصصی بالینی`
    Customer a base price of 1000 Stars, so that the price matches my Degree.
16. As a Customer choosing `عجله دارم`, I want 150 Stars added to the total and a three-day Deadline
    instead of seven days, so that the Rush Order policy is applied once and consistently.
17. As a verified Customer, I want my quote frozen when all required Order details are present, so that
    changing nothing can silently change my agreed price.
18. As a verified Customer, I want the Deposit and Final Payment each to be exactly half of the total
    in whole Stars, so that the later Final Payment is predictable.
19. As a verified Customer, I want a Deposit Stars invoice with a payment message and URL button, so
    that I can pay the first half from Telegram.
20. As a verified Customer, I want the same Deposit invoice reused when I request payment again, so
    that I am not given conflicting invoices.
21. As a verified Customer, I want Telegram's pre-checkout step to approve my payment only when the
    invoice exists, belongs to my verified Customer identity, matches its amount and Stars currency,
    and my Order is still a complete Draft without an applied unrefunded Deposit, so that the wrong
    payment cannot be accepted.
22. As a verified Customer, I want a rejected pre-checkout to show a Persian reason, so that I know why
    payment did not proceed.
23. As the shop, I want pre-checkout handling to change no Order or Payment state, so that only a
    verified successful payment can advance the Order.
24. As the shop, I want a successful payment observation recorded idempotently by Telegram charge id, so
    that repeated delivery of the same payment never duplicates a Payment or advances the Order twice.
25. As the shop, I want the Payment record and Draft to Awaiting Acceptance transition applied in one
    transaction, so that money and lifecycle cannot disagree.
26. As a Customer, I want an Order with an applied unrefunded Deposit to move to Awaiting Acceptance and
    show that state in `سفارش‌های من`, so that I know my Order is waiting for the Manager.
27. As the shop, I want a successful payment whose amount or currency does not match the invoice still
    recorded as an unattached Payment for the Order and logged, so that money is not lost and the
    Manager can refund it.
28. As the shop, I want a successful payment for an Order that no longer expects the Deposit to be
    recorded unattached with no lifecycle effect, so that a late transfer remains visible and refundable.
29. As the shop, I want a successful payment whose payload matches no invoice to be logged and ignored,
    so that unknown observations have no side effect.
30. As a verified Customer, I want `سفارش‌های من` to list all my Orders with Persian state labels, so
    that I can find each Order I created.
31. As a verified Customer, I want to open an Order from the list and see its details, state, and
    available actions, so that I know what to do next.
32. As a verified Customer, I want `ادامهٔ سفارش` to resume a Draft at its first missing field after a
    restart, so that I do not have to repeat completed answers.
33. As a verified Customer, I want the menu buttons to remain available during intake and `/start` not
    to delete my Draft, so that I can leave and return safely.
34. As a verified Customer, I want to edit my Title while the Order is Draft or Awaiting Acceptance, so
    that I can correct it until the Manager accepts the Order.
35. As a verified Customer, I want a stale Title-edit action to be rejected once the Title is locked, so
    that an old button cannot change an accepted Order.
36. As a verified Customer, I want to pay the Deposit from `سفارش‌های من` by resending the payment
    message, so that I can complete a Draft started earlier.
37. As a verified Customer, I want an incomplete Draft to be rejected as not payable, so that the
    Deposit cannot be paid before the quote and details exist.
38. As a verified Customer, I want to cancel my Draft, so that I can leave an unwanted Order and free my
    Active Order slot.
39. As a verified Customer, I want only one Active Order at a time, so that second Order creation is
    rejected with a Persian reason while a Draft, Awaiting Acceptance, In Progress, or Awaiting Final
    Payment Order exists.
40. As a verified Customer, I want a Delivered, In Revision, or Cancelled Order not to occupy my
    Active Order slot, so that I can start another Order when allowed.
41. As a verified Customer, I want attempts to select the Service or start intake while I already have
    an Active Order to be rejected with a Persian reason, so that the one-slot rule is clear.
42. As a verified Customer, I want stale callbacks for an Order in the wrong state to receive a Persian
    explanation with no side effect, so that old buttons are harmless.
43. As the shop, I want all Draft details stored on the Order itself rather than only in conversation
    state, so that a process restart never loses intake answers.
44. As the shop, I want the Service stored as the fixed code `proposal_writing`, so that version 1
    orders unambiguously identify Proposal Writing.
45. As the shop, I want the Draft created from the declaration to record the declaration acceptance
    time, so that the Customer's acceptance is auditable.

## Implementation Decisions

- **Modules and ownership.** Ordering owns Pricing and Orders. Shop & Order Conversation in Telegram
  Surface renders the shop, intake, Order list/detail, and Title-edit flows and calls Ordering and
  Payments interfaces; it holds only conversation step and references. Payments owns invoices and
  Payment records/purpose labels, and records Deposit settlement. Platform provides UnitOfWork,
  Telegram Gateway, Clock, ID source, and persistence adapters. No entry module writes Ordering or
  Payments tables directly.
- **Pricing policy.** Pricing is the single owner of the quote constants and formula: base 800 Stars
  for `professional_doctorate` (`دکتری حرفه‌ای`) and 1000 Stars for
  `clinical_specialty_doctorate` (`دکتری تخصصی بالینی`); Rush Order adds 150 Stars; total is in
  {800, 950, 1000, 1150}; Deposit and Final Payment are each exactly half the total in whole Stars and
  sum to the total. Callers never re-derive prices. `عجله دارم` also determines the Deadline period
  used later by Orders at acceptance (seven days normally, three days for a Rush Order).
- **Catalogue codes and labels.** Service is `proposal_writing` (`نگارش پروپوزال`). Majors are
  `medicine` (`پزشکی`), `dentistry` (`دندان پزشکی`), and `pharmacy` (`داروسازی`) only for
  `professional_doctorate`; `internal_medicine` (`بیماری‌های داخلی`) and `general_surgery`
  (`جراحی عمومی`) only for `clinical_specialty_doctorate`. Labels are presented as Persian buttons;
  stored values are codes.
- **Order lifecycle in this slice.** An Order starts in Draft only after declaration acceptance by a
  verified Customer with no existing Active Order. Draft detail updates store University (non-empty,
  ≤ 200 characters), Degree, Major (valid for Degree), Title (non-empty, ≤ 500 characters), and an
  explicit Rush choice. When Degree, Major, Title, and Rush are all present, the Order freezes its
  quote from Pricing. A complete Draft with an applied unrefunded Deposit moves to Awaiting Acceptance.
  Draft cancellation by the Customer frees the slot and clears the conversation's draft reference.
  Title is editable only in Draft and Awaiting Acceptance; acceptance (owned by a later specification)
  locks it. All state transitions are guarded by source state and yield typed domain errors for
  illegal attempts.
- **Active Order slot.** An Order occupies the Customer's single slot while in Draft, Awaiting
  Acceptance, In Progress, or Awaiting Final Payment. Delivered, In Revision, and Cancelled do not
  occupy it. The guard and a partial unique database index both enforce one Active Order per Customer.
- **Order persistence.** The Order record owns Customer phone, Service, state, declaration acceptance
  time, detail fields (nullable while Draft), frozen quote fields, and lifecycle timestamps including
  acceptance, Deadline, readiness, missed Deadline, and cancellation as they become relevant. Non-Draft
  states require complete detail and quote fields; quote halves are equal positive integers summing
  to the total; Major must be valid for Degree. The Orders interface exposes guarded operations for
  the flows in this slice: create Draft, update Draft details, update Title, record Deposit settled,
  cancel Draft/customer, read an Order, list Orders for a Customer, and find the Active Order. It also
  exposes the future guarded transitions described by the design so later specifications add only
  their entry flows.
- **Invoices.** The Deposit invoice is created once per Order and purpose with amount equal to the
  Frozen Deposit, currency `XTR`, and a unique payload of the form `os:invoice:<invoiceId>`. Creation
  obtains the invoice link from the Telegram Gateway first and then records the invoice; an existing
  invoice for the Order/purpose is reused. The bot sends or resends a payment message with a URL
  button pointing at the stored invoice link.
- **Payment observation and settlement.** A pre-checkout query resolves the invoice by payload and
  checks invoice existence, that the querying Telegram user belongs to a chat bound to the invoice's
  Customer, exact amount and Stars currency, and that the Order is a complete Draft with no applied
  unrefunded Deposit. It answers ok or a Persian rejection and changes no state. A successful payment
  is deduplicated by Telegram charge id: a repeated observation returns the existing Payment and
  changes nothing. A new Payment is recorded with purpose, amount, Telegram identifiers, and paid
  time; when the Order still accepts the purpose, the operation applies it in one transaction,
  advances the Order to Awaiting Acceptance, marks the Payment applied, and enqueues the Customer
  confirmation message. If the target no longer accepts the purpose or the amount/currency does not
  match, the charge is still recorded for honesty but remains unattached with no lifecycle effect and
  is logged as an anomaly. An observation matching no invoice is logged and ignored. Applied
  unrefunded Payments are unique per Order and purpose; unapplied/extra Payments are allowed.
- **Bot conversation contract.** The detailed Persian copy and button labels follow the System Design
  conversation contract: declaration button callback `decl:accept`; the exact University, Degree,
  Major, Title, and Rush prompts; the service label `نگارش پروپوزال`; and state-appropriate actions
  `ادامهٔ سفارش`, `لغو پیش‌نویس`, `ویرایش عنوان`, `پرداخت پیش‌پرداخت`, and payment resend. Conversation state stores only the current step, draft Order reference, and later revision
  reference; partial intake values live on the Draft Order so resuming starts at the first missing
  field. Stale callbacks whose target is not in the required state receive a Persian explanation and
  no side effects.
- **Error codes.** Guards use typed domain errors including `CUSTOMER_UNVERIFIED`,
  `ORDER_ACTIVE_EXISTS`, `ORDER_INCOMPLETE`, `INVALID_STATE_TRANSITION`, `TITLE_LOCKED`,
  `PAYMENT_REQUIRED`, and `INVALID_INPUT`, mapped by adapters to Persian copy.
- **Display and formatting.** Stars are whole integers formatted with Persian digits. Order state
  labels shown in `سفارش‌های من` are `پیش‌نویس`, `در انتظار تأیید مدیر`, `در حال نگارش`,
  `در انتظار تسویه`, `تحویل‌شده`, `در حال بازنگری`, and `لغوشده`.

## Testing Decisions

- Tests assert observable behavior through module interfaces and application operations with expected
  values from the requirements/design constants (for example quoted totals 800/950/1000/1150 and each
  half), not from re-running production pricing logic. Tests do not inspect private helpers or internal
  call order.
- Testing uses fakes only per DS14: in-memory repositories enforce unique constraints, guarded state
  transitions, and rollback snapshots; fake Telegram Gateway records invoice-link and message calls;
  deterministic Clock, ID source, and job runner make time and invoice payloads stable. SQL adapters
  are thin and have no PostgreSQL integration suite in version 1.
- The highest seams are the application operations (create/intake, quote, cancel, request Deposit
  payment, answer pre-checkout, settle successful payment) passing through UnitOfWork with fake
  adapters. Module interfaces are also tested directly:
  - Pricing: both Degrees, normal and Rush combinations, equal whole-Star halves, and sum invariant.
  - Orders: Draft creation only without an Active Order; detail validation and Major-for-Degree;
    quote freezing; Title editing in Draft/Awaiting Acceptance and `TITLE_LOCKED` afterward; slot
    release on cancellation; guarded Draft-to-Awaiting-Acceptance transition only with complete
    details and an applied Deposit; list/detail queries; typed errors for illegal transitions.
  - Payment operations: invoice reuse, payload lookup, pre-checkout acceptance/rejection cases
    including wrong owner, amount, currency, state, and existing applied Deposit; successful payment
    idempotency by charge id; atomic apply; unattached recording for no-longer-valid targets, amount
    mismatch, and unknown payload.
  - Bot flow: full intake walkthrough with restarts/resume, Persian prompts and labels, Persian
    digits, title edit and stale callback behavior, Draft cancellation, `سفارش‌های من` listing and
    state labels, and rejection when an Active Order exists.
- Boundary tests include the exact quote cases and the boundary where Title stops being editable.
- No automated database integration tests; schema constraints and migrations rely on deployment smoke
  checks.

## Out of Scope

- Manager login and dashboard, Order acceptance, Deadline scheduling and overdue visibility,
  Deliverable upload/production, ready notification, Final Payment, delivery, Revisions, Revision Fee,
  refunds, and deployment packaging.
- Additional Services, Degree/Major values, coupons, installment payments beyond the fixed two halves,
  Draft expiry, automatic cancellation, and payment methods other than Telegram Stars.
- Customer cancellation after Deposit, Manager cancellation, and automatic refunds.

## Further Notes

This specification builds the selling half of version 1 on the Telegram foundation from spec-01 and
the customer/bot seams it established. Payment records created here are reused by the later Final
Payment and Revision Fee flows; the purpose-label and idempotency rules are defined once in Payments
so later specs do not create a second settlement path. A Customer with an Active Order still sees
the menu; starting another purchase is rejected at the Ordering guard.