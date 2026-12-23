---
name: spec-02-ticket-05
---

# Spec - 02 - Ticket - 05

Title editing and Deposit payment resend from Order detail. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Orders** (`src/modules/ordering/index.ts`) adds `updateTitle`: it allows a Title edit only
  while the Order is Draft or Awaiting Acceptance, validates a non-empty Title of at most 500
  characters with `INVALID_INPUT` and a Persian message, rejects an unknown Order with
  `ORDER_NOT_FOUND` and every locked state with `TITLE_LOCKED` and a Persian explanation, and
  persists the new Title with an updated timestamp while preserving every other field.
- **Order detail actions** (`src/app/operations/index.ts`) render `ویرایش عنوان` for Draft and
  Awaiting Acceptance Orders, and `پرداخت پیش‌پرداخت` only for Draft Orders. Selecting
  `ویرایش عنوان` checks ownership and state, sets the `edit_title` conversation step, prompts
  for the new Title, and saves it through `Orders.updateTitle`; validation failures and a
  `TITLE_LOCKED` rejection reply with Persian copy and change no Order, while a successful save
  clears the conversation step and confirms the update.
- **Deposit payment resend** reuses `ensureDepositInvoice` from the shared flow: a complete Draft
  resends a payment message with a button pointing at the stored Deposit invoice link, creating the
  invoice once if missing and reusing an existing one without another `createInvoiceLink` call.
  An incomplete Draft is rejected with `ORDER_INCOMPLETE` and a Persian reason.
- **Stale callbacks** for an Order in the wrong state, unknown Orders, or another Customer's Order
  reply with a Persian explanation and change no Order, Payment, invoice, or conversation state;
  locked states do not offer the edit action and non-Draft Orders do not offer the payment resend.

## Verification

- `npx vitest run` — 149 tests pass across 16 test files; the 42 tests in
  `tests/tdd/spec-02-ticket-05-test-01..04.ts` cover Title editing boundaries and lock rejection,
  Order detail action visibility, payment resend with existing and missing invoices, incomplete
  Draft rejection, ownership checks, and stale callbacks with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Enforcing the Title lock on the save path, in addition to hiding the action and re-checking state
  when the prompt opens, is recorded in `dev/why/ordering.md`.
- Commits: `e5de3d3` (red tests), `4bfdb03` (Title editing and payment resend), and `c980fc2`
  (Title-lock rationale).
- Manager acceptance and later Order lifecycle transitions are out of this ticket and belong to
  later specs.
