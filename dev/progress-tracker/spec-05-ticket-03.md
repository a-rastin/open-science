---
name: spec-05-ticket-03
---

# Spec - 05 - Ticket - 03

Revision Fee pre-checkout validation and Persian rejection. Status: complete; every acceptance
criterion in the ticket is covered by tests.

## Delivered

- **Approval gate** (`src/app/operations/index.ts`): a `pre_checkout_query` for a
  `revision_fee` invoice payload answers `ok: true` only when the invoice exists, the querying
  Telegram user and chat both belong to the invoice Order's Customer, the observed amount equals
  100 Stars and the stored invoice amount is also 100 Stars, the currency is `XTR`, the invoice's
  Revision Request exists on its Order with status `submitted` and `feeRequired: true`, and no
  applied unrefunded `revision_fee` Payment exists for that `revisionRequestId`. It returns
  before the generic Order-state gate used by Deposit and Final Payment, and repeated queries
  approve consistently without state changes.
- **Persian rejections**: unknown, malformed, and empty invoice payloads, a missing Revision
  Request, unbound or differently bound Telegram users and chats, wrong amount or currency,
  non-Submitted request states including Confirmed, Fulfilled, and Withdrawn, `feeRequired: false`,
  and an already applied unrefunded Revision Fee Payment all answer `ok: false` with Persian
  reasons. Non-100-Star stored invoice amounts are rejected with the amount mismatch message, and
  already-paid rejections name the Revision Fee in Persian.
- **No side effects**: pre-checkout handling changes no Order, Revision Request, Payment, invoice,
  or job state, including on unknown payloads, stale request states, and repeated rejections; an
  applied Revision Fee Payment that was refunded, an unapplied payment, or an applied payment for a
  different Revision Request does not block approval.
- **Tests** (`tests/tdd/spec-05-ticket-03-harness.ts` and
  `tests/tdd/spec-05-ticket-03-test-01..04.ts`) cover every approval and rejection case through
  the webhook/application operation seam and assert no state mutation.

## Verification

- `npx vitest run tests/tdd/spec-05-ticket-03-test-*.ts` — 4 test files, 22 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- Fixed 100-Star Revision Fee validation and request-scoped eligibility and paid lookup are
  recorded in `dev/why/revisions.md`, indexed in `dev/why/index.md`.
- Commits: `58913af` (red tests), `70fac27` (implementation), and `7c1b43e` (rationale).
