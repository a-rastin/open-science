---
name: spec-03-ticket-02
---

# Spec - 03 - Ticket - 02

Verify login link, dashboard session cookie, CSRF protection, and logout. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **ManagerAuthentication** (`src/modules/manager-console/index.ts`) extends the `ManagerAuthRepository`
  seam with `consumeChallenge`, `insertSession`, `findSessionByTokenHash`, and
  `deleteSessionByTokenHash`, and adds:
  - `verifyChallenge(rawToken)` hashes the token, atomically consumes an unexpired unused challenge,
    and throws `ManagerAuthError` with code `AUTH_INVALID` for unknown, expired, or replayed tokens
    without creating a session. On success it creates a session storing only the SHA-256 hash of a
    fresh random 32-byte base64url token, a fresh random CSRF token, and expiry from
    `SESSION_TTL_SECONDS` (default 604800).
  - `authenticate(rawSessionToken)` hashes the cookie token, loads the session, and returns `null`
    for missing, unknown, or expired sessions.
  - `logout(rawSessionToken)` deletes only the session row matching the presented token hash, so
    other sessions for the same Manager stay authenticated.
  - `verifyCsrfToken(expected, submitted)` compares the session's CSRF token with the submitted
    `csrf_token` in constant time.
- **HTTP edge** (`src/app/server.ts`):
  - `GET /manager/login/verify?token=...` verifies the token, sets `os_manager_session` with
    `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and `Max-Age=` the session TTL, and redirects
    (303) to `/manager/orders`. Invalid tokens render a Persian 400 `AUTH_INVALID` error and set no
    cookie or session.
  - Every `/manager` or `/manager/*` request except the login routes (`GET /manager/login`,
    `POST /manager/login/request`, `GET /manager/login/verify`) requires a valid session cookie;
    missing, unknown, or expired sessions redirect to `/manager/login` without exposing dashboard
    data. `GET /manager/orders` renders a protected Persian RTL placeholder with a logout form and
    escaped HTML; there is no public health or static route.
  - `POST /manager/logout` requires a valid session and matching `csrf_token`; a missing or wrong
    token renders a Persian 400 error and changes no state. Success deletes the session, clears
    `os_manager_session`, sets a short-lived `os_manager_flash` cookie read and cleared by
    `GET /manager/login`, and redirects to `/manager/login`.
  - Responses carry `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`,
    `X-Frame-Options: DENY`, frame-ancestors CSP denial, and a restrictive CSP; untrusted tokens and
    cookies are HTML-escaped in rendered pages.

## Verification

- `npx vitest run` — 193 tests pass across 25 test files; the 26 tests in
  `tests/tdd/spec-03-ticket-02-test-01..05.ts` cover challenge consumption and TTL, session lookup
  and expiry, cookie attributes, replay rejection, logout flash and revocation, CSRF rejection,
  unauthenticated refusal, security headers, and escaping through `ManagerAuthentication` and the
  HTTP injection seam with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Session and logout rationale (hashed session tokens, single-session logout, and the flash cookie)
  is recorded in `dev/why/manager-auth.md`.
- Commits: `401776c` (red tests), `4c5e9fd` (verification, session cookie, CSRF, and logout), and
  `227747d` (session and logout rationale).
- Replacing the `/manager/orders` placeholder with the Orders list is out of this ticket and belongs
  to a later spec-03 ticket.
