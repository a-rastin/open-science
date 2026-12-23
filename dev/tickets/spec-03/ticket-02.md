---
name: ticket-02
---

# 02: Verify login link, dashboard session cookie, CSRF protection, and logout

What to build: `GET /manager/login/verify?token=...` hashes the presented token and atomically marks an unexpired unused challenge as used. On success it creates an opaque session with a raw random 32-byte base64url token whose SHA-256 hash is stored, a random CSRF token, and a seven-day TTL from `SESSION_TTL_SECONDS` (default 604800); it sets cookie `os_manager_session` with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and `Max-Age`, and redirects to `/manager/orders`. Unknown, expired, or replayed tokens render a Persian error (`AUTH_INVALID`) and set no cookie. Every `/manager/*` request except the login routes hashes the cookie token and loads an unexpired session; missing, unknown, or expired sessions are refused or redirected without exposing data, and every dashboard POST compares the session's CSRF token with the submitted `csrf_token` in constant time. `POST /manager/logout` deletes the session, clears the cookie, and redirects to the login page with a Persian flash. Responses send `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, frame denial, and a restrictive Content-Security-Policy; pages are Persian RTL and escape HTML. At this slice `/manager/orders` is a protected Persian dashboard placeholder until the next ticket replaces it with the Orders list; there is no public health or static route and the container health check probes the login page.

**Blocked by:** Ticket 01 (Manager login page, login challenge creation, and one-time link delivery)

**Status:** ready-for-agent

- Verifying a valid single-use unexpired token atomically marks the challenge used, creates a session storing only the token hash with the configured seven-day expiry and a random CSRF token, sets `os_manager_session` with `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and `Max-Age`, and redirects to `/manager/orders`.
- Unknown, expired, and already-used tokens render a Persian error with `AUTH_INVALID` mapped to Persian copy and set no cookie or session.
- Session lookup hashes the cookie token and rejects missing, unknown, or expired sessions; unauthenticated `/manager/*` requests are refused or redirected without exposing Order, Customer, payment, or dashboard data.
- Every dashboard POST, including logout, requires a valid session and a matching `csrf_token` compared in constant time; a missing or wrong token renders a Persian error and changes no state.
- Logout deletes the session row, clears the cookie, and redirects to the login page with a Persian flash so the old cookie no longer authenticates.
- Dashboard responses carry no-referrer, nosniff, frame-denial, and restrictive CSP headers, escape HTML, and render Persian RTL; only the login routes and the Telegram webhook are public, with the login page serving as the health probe target.
- Tests cover challenge consumption, cookie attributes, session expiry, replay rejection, logout, CSRF rejection, unauthenticated refusal, security headers, and escaping through the HTTP injection seam and Manager Authentication interface with fakes.
