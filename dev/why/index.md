---
name: index
---

# Index.md

## 0

## 1

## 2

## 3

## 4

## 5

## 6

## 7

## 8

## 9

## A

## B

- [backups.md](backups.md) — temporary-file dump publishing with separately copied secrets, and mtime-based freshness and retention

## C

- [configuration.md](configuration.md) — required `LOG_LEVEL` versus spec-07 user story 3's promised default (open conflict)
- [conversation.md](conversation.md) — resume from Order fields, menu interception during intake, atomic conversation clear on cancellation, Manager Draft-reference lookup, optional pending-offer persistence with pair/Draft validation, offer-UUID Rush buttons with stale/foreign callback rejection, shop Draft-first resumption before the full-pause guard, duplicate declaration reuse keyed by the conversation's Draft reference under a lock, price-shape-selected University/Degree/Major/Title prompt copy, Degree-selection rechecks that refresh a disabled keyboard under conversation and Draft locks, Degree switches only on unquoted Drafts preserving answers while retiring prior offers, and pending offers that record their Degree and recheck it under the Order lock before price comparison, plus a repeatable intake upgrade retiring obsolete Major menu jobs and resuming unfinished Major as text, and a rerun-safe refresh of only stale unbound Rush offers leaving quoted Drafts frozen

## D

- [deployment.md](deployment.md) — CommonJS dist build with package marker and migration path fallback, login-page health checks without a public route, internal-only app/db network with Caddy as sole public edge, ephemeral app temp with PostgreSQL/Caddy durable volumes, and PostgreSQL credentials duplicated between DATABASE_URL and POSTGRES_*
- [deliverables.md](deliverables.md) — central-directory zip validation, process-wide upload serialization, relay-before-transaction ordering, computed append-only version numbering, stored-reference delivery with release re-check, highest-released file resend, side-effect-free replacement upload branching before readiness, and optional `listVersions` scope compatibility

## E

## F

## G

## H

## I

## J

## K

## L

- [logging.md](logging.md) — hand-written structured logger versus system-design pino, layered key/value/pattern redaction, and optional logger wiring for earlier harnesses

## M

- [manager-auth.md](manager-auth.md) — challenge persistence before link delivery, in-memory forwarded-IP rate limiting, logout flash cookie, and single-session logout
- [manager-dashboard.md](manager-dashboard.md) — optional Orders, Payments, Deliverables, Operations (accept, cancel, and upload), and Pricing publication server dependencies for earlier ticket harnesses, price history paged by an exclusive version cursor with the editor kept on current prices and a fresh form ID, and an expanded five-Degree price editor and history separating unavailable legacy fields from paused Degrees, showing an all-paused alert and accepting legacy four-field saves only while current pricing is unexpanded

## N

- [notifications.md](notifications.md) — immediate attempt plus durable message job for Deposit, Final Payment, and Revision Fee assessment, combined first-readiness ready notice with fresh-key Final Payment resends, optional phone-to-chat lookup for ready notices, and the open question of a pending job after immediate success

## O

- [operations.md](operations.md) — hand-written SQL migration against the Drizzle ORM/drizzle-kit design (open conflict), per-migration transactions with applied-record inside the transaction, the open `lastDatabaseUrlConnect` workaround for zero-arity connect callbacks, version-2 definition-pattern dropping of unnamed legacy Order constraints, manual pricing release checks on a disposable PostgreSQL copy rather than an automated SQL suite, offline fail-closed pricing migration with restore verification without reseeding, five-Degree expansion appending one complete publication under the pointer lock with a shape check and insert trigger, and in-place free-text Order constraint expansion preserving legacy values until cutover conversion, plus legacy Major conversion as an in-place forward migration paired with a repeatable application upgrade that preserves Orders
- [ordering.md](ordering.md) — frozen quotes, the even-total halves rule, Title-lock enforcement on save, actor-state cancellation matrix, stored acceptance Deadlines, atomic Deadline job scheduling with job-carried retry policy, exponential backoff with Telegram 429 override, missed-marker side-effect boundary, optional conditional repository updates, overdue marker precedence, static version-1 Pricing fallback versus repository-backed fail-closed pricing, gateway-adapter-owned XTR invoice limits with a duplicated Pricing default, an optional PricingRepository transaction seam for publication, pair-based price binding against applicable Degree pricing with changed-price results, conversation→Order→FOR SHARE pointer locking with an in-process per-Order choice mutex and optional lock seams, optional expanded five-Degree price shapes validated as complete while preserving legacy two-Degree compatibility, an in-process promise chain serializing price publication, intake pause derived from the current expanded price version's five switches under a pointer share lock with fail-closed missing pricing, free-text Major validation selected by the expanded price shape while preserving legacy catalogue codes and labels, and saved disabled Degree pricing resolved from the latest enabled historical version under a pointer share lock

## P

- [payments.md](payments.md) — link-before-record invoices, one invoice reused per Order and purpose, purpose-aware validation-only pre-checkout with chat-bound ownership, atomic idempotent settlement with versioned Deliverable release, unattached anomalies, cancellation leaving Payments untouched, update-path applied-unrefunded uniqueness, a narrow zero-Star Revision Fee fake allowance, Revision Fee state labels derived from all Payments, direct Payments refunds independent of lifecycle state, process-local per-Payment refund serialization, durable Deposit, Final Payment, and Revision Fee recovery with send-time eligibility checks on payment-message jobs, post-commit Final Payment failure keeping committed readiness and retry work, frozen Final Payment and request-scoped Revision Fee eligibility without Pricing, optional atomic invoice insert and lock repository methods, a retained synchronous requestDepositPayment compatibility path, and frozen-obligation amount equality plus settlement user/chat ownership checks

## Q

## R

- [revisions.md](revisions.md) — optional Revisions and Manager-chat wiring for earlier Operations harnesses, payload-carried .docx forward jobs bypassing Deliverable release lookup, fee-required fallback when no first delivered Deliverable anchors the window, lazy unpriced free eligibility with FOR SHARE pointer assessment and frozen Revision Fee, optional lock seams and lock ordering on intake and confirmation, request-keyed durable Revision Fee invoice.ensure replacing link-failure rollback, frozen fee amount checks at confirmation and pre-checkout, request-scoped pre-checkout and settlement eligibility, ignored unknown request targets, withdrawal keeping paid fees unrefunded, post-commit settlement reply without durable retry, deferred commit of fee setup on unpaid confirmation with post-commit fee-message resend, in-transaction conditional free-to-fee fall-through, revision fulfilment branching with a dedicated guarded return to Delivered, Confirmed-scoped revision deadline marking with silent stale-job completion, confirmFee current-price fallback for incomplete fee assessment, and foreign-request charges recorded unattached under the invoice Order with a Delivered Order lifecycle gate

## S

- [scheduling.md](scheduling.md) — UTC-day cleanup anchoring and next-occurrence chaining before cleanup, the unused optional logger seam (open), a claimNextDueJob workaround that inspects a fake store's private jobs method (open), and rescheduling a failed job reviving it under the same dedupe key (with an open fake-store done-job discrepancy)

## T

- [toolchain.md](toolchain.md) — npm lockfile against DS1's pnpm

## U

## V

## W

## X

## Y

## Z
