---
name: spec-03-ticket-01
---

# Spec - 03 - Ticket - 01

Manager login page, login challenge creation, and one-time link delivery. Status: complete; every
acceptance criterion in the ticket is covered by tests.

## Delivered

- **ManagerAuthentication** (`src/modules/manager-console/index.ts`) exposes `createChallenge`:
  it draws a raw token from the injected `OneTimeCodeSource`, computes its SHA-256 hex digest, and
  inserts a challenge with a fresh id, `createdAt`, a null `usedAt`, and `expiresAt` ten minutes
  after the injected Clock (configurable through `loginChallengeTtlSeconds`). The raw token is
  returned to the caller and never stored.
- **Login configuration** (`src/app/config.ts`) validates the required login settings at boot:
  `TELEGRAM_MANAGER_CHAT_ID`, `DASHBOARD_BASE_URL` (must be a valid `http` or `https` URL),
  Telegram credentials, and the other required environment variables fail fast with descriptive
  validation errors when missing or blank; `LOGIN_CHALLENGE_TTL_SECONDS` defaults to 600 and is
  parsed as a positive integer alongside the other numeric settings.
- **HTTP edge** (`src/app/server.ts`) serves `GET /manager/login` as a Persian RTL page with an
  `ارسال لینک ورود` form posting to `/manager/login/request`, reachable without a Manager session.
  `POST /manager/login/request` creates a hashed challenge, builds
  `${DASHBOARD_BASE_URL}/manager/login/verify?token=<url-encoded raw token>`, and sends it through
  the Telegram Gateway only to `TELEGRAM_MANAGER_CHAT_ID`.
- **Delivery failure** renders a Persian error page indicating the link was not sent (502) and
  sets no cookie or session.
- **Rate limiting** keeps in-memory login-attempt timestamps per client IP (first
  `X-Forwarded-For` value, falling back to the socket address): five requests per ten-minute
  window are allowed, and a sixth gets a Persian 429 message creating no challenge and sending no
  Telegram message; the limit resets after the window and is tracked independently per IP.

## Verification

- `npx vitest run` — 168 tests pass across 20 test files; the 19 tests in
  `tests/tdd/spec-03-ticket-01-test-01..04.ts` cover challenge hashing and TTL, link construction
  and delivery target, delivery failure, per-IP rate limiting and window reset, and boot
  configuration validation through `ManagerAuthentication` and the HTTP injection seam with fakes.
- `npx tsc --noEmit` — clean.

## Notes

- Challenge-before-send ordering and the in-memory per-forwarded-IP rate-limit design are recorded
  in `dev/why/manager-auth.md`.
- Commits: `ccbe530` (red tests), `5d02e3d` (login page, challenge creation, and link delivery),
  and `eb0f9f6` (manager-auth rationale).
- Verification of the one-time link, session establishment, and the rest of the Manager console are
  out of this ticket and belong to later spec-03 tickets.
