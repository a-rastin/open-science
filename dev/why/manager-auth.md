---
name: manager-auth.md
---

# Manager Authentication

## A login challenge is stored before its verification link is sent

**Id:** 546da5ec-ae27-44ee-9bc6-14210f401832
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user story 4 and Implementation Decisions ("Manager identity and authentication", "HTTP surface and protection"); dev/system-design.md §2.6; `src/app/server.ts` (`requestLogin`), `src/modules/manager-console/index.ts` (`createChallenge`); tests/tdd/spec-03-ticket-01-test-03.ts
**Revisit when:** challenge creation and link delivery are separated, or a failed send must leave no stored challenge

`POST /manager/login/request` creates and inserts the hashed ten-minute challenge before
calling the Telegram Gateway with the verification URL built from its raw token. If delivery
fails, the response is the Persian send-failure page with no cookie or session, while the
inserted challenge remains until its TTL expires; the raw token never left the server, so the
orphaned row cannot authenticate anyone.

**Reason:** the token in the link is the one `createChallenge` returns, and persisting before
sending guarantees that any link delivered to the Manager already has a matching challenge that
can be verified. Sending first would deliver a link before storage succeeds, so a persistence
failure would leave the Manager holding a dead link.

**Rejected alternative:** send the Telegram message first and insert the challenge only after a
successful send, or delete the challenge when sending fails. Rejected because sending before
storage can hand out an unverifiable link, and deleting on failure adds a cleanup path for a
row that is already unusable and expires with its TTL.

## Login rate limiting is process-local, per forwarded IP, and counts every attempt

**Id:** 19d63bd4-4d42-44a3-b5cd-f173d1306e01
**Type:** decision
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user story 13 and Implementation Decisions ("Manager identity and authentication"); dev/system-design.md §2.6 and deployment notes (Caddy reverse proxy); dev/system-architecture.md (single-process deployment); `src/app/server.ts` (`requestLogin`, `attemptsByIp`); tests/tdd/spec-03-ticket-01-test-03.ts
**Revisit when:** the app runs as multiple instances behind a shared proxy, login abuse needs durable lockout, or the app is exposed directly without Caddy

Login requests are limited to five per ten-minute window per client IP in an in-memory map of
attempt timestamps, keyed by the first `X-Forwarded-For` value with the connection address as
fallback. The attempt is recorded before challenge creation and Telegram delivery, so failed
sends still consume quota, and an over-limit request returns a Persian 429 only after no
challenge is inserted and no message is attempted.

**Reason:** the deployment is one app process behind Caddy, so an in-memory guard avoids a
database write on every public login request and the limit is anti-spam, not account lockout;
a restart resetting the window is acceptable. Caddy terminates the connection, so the raw
connection address would put every caller in the same bucket and the forwarded client IP is
needed. Counting attempts before side effects bounds Telegram sends and challenge inserts even
when delivery fails, and keeps rejected requests free of side effects.

**Rejected alternative:** persist attempts in PostgreSQL or a shared store so limits survive
restarts and span instances, trust only the socket address, or count only successful
deliveries. Rejected because the single process does not need shared state for a short
anti-spam window, the socket address behind Caddy collapses all clients into one bucket, and
counting only successful sends lets a failing gateway or DB be hammered without limit.

## Logout flash is carried by a short-lived cookie

**Id:** 5b81a274-d553-45f8-afec-cc48afd234b8
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user stories 12 and 38 and Implementation Decisions ("HTTP surface and protection"); dev/system-design.md §2.6; `src/app/server.ts` (`logout`, `loginPage`, `FLASH_COOKIE`); tests/tdd/spec-03-ticket-02-test-05.ts
**Revisit when:** flash messages must appear on authenticated pages, or the dashboard adopts a server-side session flash store

Successful logout deletes the session row, clears `os_manager_session`, and sets a separate
`os_manager_flash` cookie with the URL-encoded Persian message, `HttpOnly`, `Secure`,
`SameSite=Lax`, `Path=/`, and a 60-second `Max-Age`. `GET /manager/login` decodes, escapes, and
renders the flash above the login form.

**Reason:** logout deletes the session before redirecting, so no server-side session remains to
carry a one-time message, and a separate cookie keeps the flash working without introducing
storage just for logout. Keeping it in a cookie also avoids putting the message in the redirect
URL, where it would be user-editable and appear in browser history and access logs. The short
lifetime bounds how long the message can reappear on a refresh.

**Rejected alternative:** pass the flash as a query parameter on the redirect to `/manager/login`,
or store it server-side keyed by session. Rejected because a query parameter exposes mutable
message text in URLs and logs, and a server-side flash would need to outlive the session row that
logout deletes or use another store.

## Logout revokes only the presented session

**Id:** 79e5ce45-d304-4f92-83f7-5db55b1a87fe
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-03.md user story 12 and Implementation Decisions ("Manager identity and authentication"); dev/system-design.md §2.6; `src/modules/manager-console/index.ts` (`logout`); tests/tdd/spec-03-ticket-02-test-02.ts
**Revisit when:** the Manager needs a "log out everywhere" action or a session list in the dashboard

`logout(rawSessionToken)` deletes the session row whose token hash matches the presented cookie
and leaves other session rows for the same Manager untouched, so another browser or device that
logged in separately stays authenticated.

**Reason:** each verification creates an independent session per browser login, and logout ends
access for the presented session, matching the shared-device use case; the single-Manager model
does not make all sessions one shared credential. Revoking every session on each logout would
sign the Manager out of other devices unexpectedly.

**Rejected alternative:** delete all Manager sessions on logout. Rejected because a logout on one
browser or shared device should not terminate sessions established elsewhere.
