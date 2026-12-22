---
name: spec-03
---

# Specification - 03: Manager Console, Order Acceptance, Cancellation, and Deadline Tracking

## Problem Statement

After a Customer pays the Deposit, the single Manager must be able to reach a private Persian
dashboard without password infrastructure, see Orders awaiting acceptance, accept an Order so its
Deadline starts and its Title locks, cancel Orders that will not be fulfilled, and notice Orders whose
Deadline passed. The bot alone cannot carry these operator actions, and a public or unauthenticated
management surface would expose Customer phone numbers, titles, and payment facts.

## Solution

The Manager logs in through a one-time link sent by the bot to the pre-registered Manager Telegram
chat. Verifying the single-use, short-lived challenge creates a revocable opaque session cookie. The
session-protected, server-rendered Persian dashboard lists and filters Orders and shows each Order's
Customer phone, details, Title, state, Deadline, payment summary, and allowed actions. Accepting an
Order in Awaiting Acceptance moves it to In Progress, records acceptance, fixes the Deadline as
acceptance plus seven whole 24-hour periods (three for a Rush Order), locks the Title, and schedules a
Deadline job. The Manager may cancel an Order in Draft, Awaiting Acceptance, In Progress, or Awaiting
Final Payment; cancellation frees the Customer's Active Order slot. A due job marks overdue Orders
without changing their state, and the dashboard also derives current overdue state from the Clock.

## User Stories

1. As the Manager, I want a login page with an `ارسال لینک ورود` button, so that I can request a login
   link from my phone.
2. As the Manager, I want the login link sent only to the pre-registered Manager Telegram chat, so that
   no other Telegram account can receive or use it.
3. As the Manager, I want the login link delivered through the bot, so that I do not need a password or
   a Telegram Login Widget.
4. As the Manager, I want a failed delivery of the login link to show a Persian error, so that I know
   the link was not sent.
5. As the Manager, I want login challenges to be single-use, so that replaying a link cannot create
   another session.
6. As the Manager, I want login challenges to expire after ten minutes, so that an old link is useless.
7. As the Manager, I want the raw challenge token never stored, only its hash, so that a database leak
   does not reveal usable login links.
8. As the Manager, I want an unknown, expired, or already used login token to render an error and set
   no cookie, so that invalid links cannot authenticate me.
9. As the Manager, I want a successful link verification to set an opaque session cookie and redirect
   to the Orders list, so that I can start working immediately.
10. As the Manager, I want the session cookie to be HttpOnly, Secure, SameSite=Lax, path-scoped, and
    time-limited to seven days, so that scripts and other sites cannot steal it.
11. As the Manager, I want session tokens stored only as hashes and expiry enforced on lookup, so that
    old or leaked database rows cannot authenticate.
12. As the Manager, I want logout to delete my session and clear the cookie, so that I can end access
    on a shared device.
13. As the shop, I want login link requests rate-limited per IP (for example five requests per ten
    minutes), so that the bot cannot be used to spam the Manager chat.
14. As the Manager, I want every dashboard form POST to carry and verify a per-session CSRF token, so
    that another site cannot trigger my dashboard actions.
15. As the Manager, I want security headers and HTML escaping on dashboard responses, so that
    Customer-provided values cannot inject script or markup.
16. As the Manager, I want the dashboard in Persian and right-to-left, so that it matches the shop's
    language.
17. As the Manager, I want the Orders list to show each Order's state, Deadline, overdue marker, and
    payment summary, so that I can triage work at a glance.
18. As the Manager, I want filters for awaiting acceptance, active, delivered, and cancelled Orders, so
    that I can focus on the relevant queue.
19. As the Manager, I want an Order detail page showing Customer phone, University, Degree, Major,
    Title, Rush choice, quote, state, Deadline, and Deposit payment facts, so that I can decide whether
    to accept or cancel it.
20. As the Manager, I want to accept an Order only from Awaiting Acceptance, so that illegal states
    cannot be forced into In Progress.
21. As the Manager, I want acceptance to record the acceptance time and move the Order to In Progress,
    so that the production period has a precise start.
22. As the Manager, I want the Deadline fixed as acceptance plus seven whole 24-hour periods, so that a
    normal Order gets its agreed seven days.
23. As the Manager, I want a Rush Order Deadline fixed as acceptance plus three whole 24-hour periods,
    so that the Rush Order surcharge is honored.
24. As the Manager, I want accepting an Order to lock its Title, so that the Customer cannot change the
    agreed Title during production.
25. As the Manager, I want accepting an Order to schedule a Deadline job, so that a missed Deadline is
    recorded even after a restart.
26. As the Manager, I want to cancel an Order in Draft, Awaiting Acceptance, In Progress, or Awaiting
    Final Payment, so that Orders that will not be fulfilled can be closed.
27. As the Manager, I want cancelling an Order to move it to Cancelled and free the Customer's Active
    Order slot, so that the Customer can start another Order.
28. As the Manager, I want Delivered, In Revision, and Cancelled Orders to be non-cancellable, so that
    a delivered Order must move forward through the Revision flow rather than being cancelled.
29. As a verified Customer, I want to be unable to cancel an Order after the Deposit is paid, so that
    only the Manager can cancel paid Orders.
30. As the shop, I want cancellation and refund to be separate facts, so that cancelling an Order does
    not silently move money.
31. As the Manager, I want a due Deadline job to mark an Order's Deadline as missed only when the Order
    is still In Progress or Awaiting Final Payment at that instant, so that late jobs cannot mark
    delivered or cancelled Orders overdue.
32. As the Manager, I want a missed Deadline to change no Order state and trigger no automatic cancel or
    refund, so that I decide how to handle overdue work.
33. As the Manager, I want the dashboard to show overdue state derived from the current Clock as well as
    the persisted missed marker, so that an overdue Order is visible even before the job runs.
34. As the shop, I want Deadline jobs deduplicated by Order, so that retries or repeated acceptance
    attempts cannot create duplicate deadline jobs.
35. As the shop, I want a request without a valid session for `/manager/*` to be redirected or refused
    without exposing data, so that the dashboard is protected.
36. As the shop, I want a request with a wrong CSRF token to be rejected with a Persian error and no
    state change, so that forged posts are ineffective.
37. As the Manager, I want guard failures to re-render the page with a Persian reason, so that I
    understand why an action was refused.
38. As the Manager, I want successful form actions to redirect after POST with a Persian flash message,
    so that refreshing the browser does not repeat the action.
39. As the shop, I want public access limited to the login routes and the Telegram webhook, so that no
    other route exposes internal data.
40. As the Manager, I want stale or already processed actions to be rejected by guarded state
    transitions, so that two browser tabs or double-clicks cannot advance an Order twice.

## Implementation Decisions

- **Modules involved.** Manager Console owns Manager Authentication and the dashboard pages/actions.
  Ordering's Orders module owns acceptance, cancellation, Deadline calculation, and missed-Deadline
  recording. Scheduling & Notifications supplies the durable Job Scheduler and job retries. Platform
  supplies Fastify HTTP edge, UnitOfWork/persistence, Clock, Telegram Gateway, ID source, and
  one-time-code source. The dashboard calls module interfaces and executes application operations; it
  never writes Orders tables directly and holds no business rules.
- **Manager identity and authentication.** The single Manager is the configured Telegram chat id.
  There is no Manager password, no multi-user account model, and no Login Widget. Login request
  creates a single-use challenge with a raw random 32-byte token returned to the caller while only its
  SHA-256 hash is stored, with a ten-minute TTL. The raw token is placed in the one-time verification
  URL based on the configured dashboard base URL and sent to the Manager chat through Telegram. The
  request endpoint is rate-limited in memory per IP. Verification atomically marks an unexpired unused
  challenge as used; on success it creates a session with a random 32-byte token whose hash is stored,
  a random CSRF token, and a seven-day TTL, sets the `os_manager_session` cookie, and redirects to the
  Orders list. Replayed, expired, or unknown tokens render a Persian error with no cookie. Every
  authenticated request hashes the cookie token and looks up an unexpired session. Logout deletes the
  session and clears the cookie. Session and challenge TTLs come from configuration.
- **HTTP surface and protection.** The Telegram webhook is the only non-dashboard public entry, and
  login routes are the only public dashboard routes. `/manager/*` requires a valid session; every
  dashboard POST also requires the session's CSRF token compared in constant time. POST actions
  respond with 303 redirect-after-post and a Persian flash on success, or re-render with a mapped
  Persian error on guard failure. Dashboard responses send no-referrer, nosniff, frame-denial, and
  restrictive Content-Security-Policy headers. There is no public health or static route; the container
  health check probes the login page.
- **Orders list and detail.** The Orders list supports filters for awaiting acceptance, active,
  delivered, and cancelled and shows state, Deadline, overdue markers, and payment summary. The Order
  detail shows Customer phone, University, Degree, Major, Title, Rush choice, quote, state, dates,
  Deadline, Deposit Payment facts, and action forms. Later specifications extend the same detail page
  with Deliverable versions and Revision Requests; this specification establishes the order surface
  and its action pattern.
- **Acceptance.** Orders.accept is guarded to Awaiting Acceptance. On success it records the
  acceptance time, computes and stores the Deadline as acceptance plus
  `(rush ? 3 : 7) × 24 × 60 × 60 × 1000` milliseconds using the injected Clock, moves the Order to In
  Progress, locks the Title, and enqueues an `order.deadline_due` job with dedupe key
  `order:<orderId>:deadline` at the Deadline. The Deadline is never recomputed.
- **Cancellation.** Orders.cancel takes an actor and is guarded to allowed states. A Customer may
  cancel only a Draft. The Manager may cancel Draft, Awaiting Acceptance, In Progress, and Awaiting
  Final Payment. Delivered, In Revision, and Cancelled cannot be cancelled; an In Revision Order must
  move forward by delivering a new version. Cancellation records its timestamp, moves the Order to
  Cancelled, frees the Active Order slot, and clears any conversation draft reference when applicable.
  Cancelling does not refund any Payment; refunds are a separate Manager action defined later.
  Pending invoices for a cancelled Order become unpayable because pre-checkout checks the Order state.
- **Deadline job and overdue visibility.** `order.deadline_due` retries up to five times with a
  one-minute backoff. Its idempotent handler re-reads the Order and sets the missed-Deadline timestamp
  only if the Order is still In Progress or Awaiting Final Payment at or after `deadline_at`; otherwise
  it is a no-op. The handler changes no Order state and triggers no refund or notice. The dashboard
  computes current overdue state from the Clock: an Order is overdue when now is past its Deadline and
  its state is In Progress or Awaiting Final Payment. A missed Deadline remains visible and does not
  auto-cancel, auto-refund, or change state.
- **State guards and persistence.** Acceptance, cancellation, and missed-Deadline updates use guarded
  conditional updates so concurrent or repeated submissions cannot advance the same Order twice.
  Illegal source states yield `INVALID_STATE_TRANSITION`. The existing partial unique index continues
  to enforce the single Active Order slot; cancelling a slot-occupying Order releases it.
- **Error model and copy.** Dashboard adapter maps typed domain errors to Persian messages. The
  authentication invalid case uses `AUTH_INVALID`; illegal transitions use
  `INVALID_STATE_TRANSITION`. No Customer phone numbers, titles, or secrets are logged; request ids
  and error codes are logged for operations.
- **Configuration used.** `TELEGRAM_MANAGER_CHAT_ID`, `DASHBOARD_BASE_URL`,
  `LOGIN_CHALLENGE_TTL_SECONDS` (default 600), and `SESSION_TTL_SECONDS` (default 604800), in addition
  to the Telegram and persistence configuration from earlier specs.

## Testing Decisions

- Tests assert caller-observable behavior at module interfaces, application operations, and the HTTP
  dashboard seam, using expected dates and state results derived from the requirements' 7-day/3-day
  rules and the Clock, not implementation internals. Tests do not mock internal collaborators or
  assert private methods.
- Fakes-only testing per DS14: in-memory repositories enforce guarded updates and rollback; a fake
  Telegram Gateway captures login-link sends; deterministic Clock and token sources make expiry and URL
  tests stable. Dashboard requests are exercised through the Fastify injection seam with fake
  repositories and a real session cookie flow, verifying status/redirect/cookie/CSRF behavior as
  external HTTP behavior. No PostgreSQL integration tests exist in version 1.
- Manager Authentication tests cover challenge creation (hash only, TTL), single-use consumption,
  expired/unknown/replayed token rejection, session creation cookie attributes, session lookup expiry,
  logout deletion, and CSRF comparison.
- Dashboard/HTTP tests cover unauthenticated refusal, login rate limiting, security headers, HTML
  escaping of Customer values, Persian rendering, list filters, Order detail content, POST CSRF
  rejection, redirect-after-post with flash, and guard failures re-rendering with Persian errors.
- Orders tests cover accepting only Awaiting Acceptance, acceptance timestamps and Deadline math for
  both normal and Rush Orders, Title lock, cancellation matrix for Customer and Manager across every
  state, slot release on cancellation, guarded updates under repeated submissions, and no cancellation
  of Delivered/In Revision/Cancelled Orders.
- Deadline job/scheduler tests cover job scheduling at the Deadline with dedupe key, due-time handling
  only in In Progress/Awaiting Final Payment, no-op after delivery/cancellation, retry/max-attempt
  behavior through the existing scheduler seam, and persistence of the missed marker. Overdue
  derivation tests cover just-before/at/just-after Deadline boundaries.
- Existing scheduler/notification tests from spec-01 remain the prior art for job tests; existing
  Orders tests from spec-02 remain the prior art for guarded transition tests.

## Out of Scope

- Deliverable upload and storage, ready notification, Final Payment, file delivery, Revisions and
  Revision Fee, refunds, and deployment packaging.
- Multiple Managers or roles, password login, Telegram Login Widget, account recovery, audit log UI,
  and exports/reports.
- Automatic cancellation, automatic refunds, deadline extension, Manager Telegram event notifications,
  and background cleanup (defined by the operations specification).

## Further Notes

The Manager Console is the Manager's inbox by design decision: no Telegram messages are sent to the
Manager for Order events. Only the one-time login link, later revision `.docx` forwards, and
Customer-facing messages use the bot. Acceptance is the point where Title becomes immutable and the
Deadline becomes fixed; later specifications must call Orders.accept rather than reproducing its
rules. Deadline overruns stay visible for Manager judgment instead of triggering automatic lifecycle
or payment effects.