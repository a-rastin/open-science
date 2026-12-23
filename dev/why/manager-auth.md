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
