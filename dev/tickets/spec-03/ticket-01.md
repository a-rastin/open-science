---
name: ticket-01
---

# 01: Manager login page, login challenge creation, and one-time link delivery

What to build: The Manager opens the public Persian RTL login page at `GET /manager/login` and presses `ارسال لینک ورود`. Submitting `POST /manager/login/request` creates a single-use login challenge: the raw random 32-byte base64url token is returned while only its SHA-256 hash is stored with a ten-minute TTL from `LOGIN_CHALLENGE_TTL_SECONDS` (default 600). The raw token is placed in `${DASHBOARD_BASE_URL}/manager/login/verify?token=<raw>` and sent through the Telegram Gateway only to the configured `TELEGRAM_MANAGER_CHAT_ID` chat; there is no password, Login Widget, or multi-user account model. A failed Telegram delivery renders a Persian error showing the link was not sent and sets no cookie. Login requests are rate-limited in memory per client IP to five requests per ten minutes; an over-limit request gets a Persian message and creates no challenge and sends no message. Required login configuration is validated at boot so a misconfigured server fails fast. This slice establishes the Fastify HTTP edge for the dashboard behind the same process as the webhook.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- `GET /manager/login` renders a Persian RTL page with an `ارسال لینک ورود` form posting to `/manager/login/request`; the login routes are reachable without a Manager session.
- A login request persists one challenge whose stored value is the SHA-256 hash of a 32-byte random token with an expiry of ten minutes (configurable through `LOGIN_CHALLENGE_TTL_SECONDS`, default 600), never storing the raw token, and builds the verification link from `DASHBOARD_BASE_URL` with the token URL-encoded.
- The verification link is delivered through the Telegram Gateway only to `TELEGRAM_MANAGER_CHAT_ID`; a Telegram failure renders a Persian error indicating the link was not sent and sets no cookie or session.
- The sixth login request from the same client IP within ten minutes is rejected with a Persian message and creates no challenge and no Telegram message.
- Missing `TELEGRAM_MANAGER_CHAT_ID`, `DASHBOARD_BASE_URL`, or Telegram configuration fails at boot with validation errors.
- Tests cover challenge hashing and TTL, link construction, delivery target, delivery failure, rate limiting, and configuration validation through Manager Authentication and the HTTP injection seam using fake Clock, OneTimeCodeSource, and Telegram Gateway.
