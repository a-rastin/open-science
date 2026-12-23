---
name: spec-07-ticket-01
---

# Spec - 07 - Ticket - 01

Complete configuration contract, `.env.example`, and fail-fast validation. Status:
complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Configuration contract tests** (`tests/tdd/spec-07-ticket-01-test-01.ts`): assert the
  complete `parseConfig` environment contract and output shape, the defaults for
  `SCHEDULER_INTERVAL_MS=5000`, `LOGIN_CHALLENGE_TTL_SECONDS=600`, and
  `SESSION_TTL_SECONDS=604800`, fail-fast errors naming every missing or blank required
  variable, rejection of non-positive and non-whole-integer `PORT`,
  `SCHEDULER_INTERVAL_MS`, `LOGIN_CHALLENGE_TTL_SECONDS`, and
  `SESSION_TTL_SECONDS` values, acceptance of `http` and `https`
  `DASHBOARD_BASE_URL` values with rejection of other URLs, and errors that never echo
  bot tokens, webhook secrets, database credentials, or malformed values.
- **`.env.example` contract tests** (`tests/tdd/spec-07-ticket-01-test-02.ts`): require
  a committed `.env.example` documenting every required and defaulted environment variable
  with its requirement status, default where applicable, and purpose; verify the example
  parses through `parseConfig` with the documented defaults; and verify placeholder
  secret values contain no real credentials.
- **Committed `.env.example`** (`.env.example`): documents `NODE_ENV`, `PORT`,
  `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`,
  `TELEGRAM_MANAGER_CHAT_ID`, `TELEGRAM_DELIVERY_CHAT_ID`, `DASHBOARD_BASE_URL`,
  `SUPPORT_USERNAME`, `SUPPORT_EMAIL`, `CHANNEL_URL`, `TEMP_DIR`, and
  `LOG_LEVEL` as required, `SCHEDULER_INTERVAL_MS`, `LOGIN_CHALLENGE_TTL_SECONDS`,
  and `SESSION_TTL_SECONDS` as optional with their defaults, and uses placeholder
  values instead of real credentials.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-01-test-*.ts` — 2 test files, 25 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- `parseConfig` already implemented the required variable contract, defaults, numeric
  validation, URL validation, and secret non-echo from earlier tickets; this ticket adds
  contract tests that lock the behavior and commits the documented `.env.example`.
- The open `LOG_LEVEL` conflict is recorded in `dev/why/configuration.md` and indexed
  in `dev/why/index.md`: `parseConfig`, `.env.example`, and these tests require
  `LOG_LEVEL` even though spec-07 user story 3 lists log level among settings with
  configuration defaults.
- Commits: `061c315` (red tests), `a664462` (implementation), and `d64f938` (rationale).
