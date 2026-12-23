---
name: spec-07-ticket-02
---

# Spec - 07 - Ticket - 02

Structured JSON logging with secret and personal-data redaction. Status: complete;
every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Structured JSON logger** (`src/app/logger.ts`): exports `createLogger` and
  `createStructuredLogger` honoring `LOG_LEVEL` (`debug`, `info`, `warn`, `error`,
  `silent`), writing one JSON object per event to stdout with injectable `clock` and
  `write`, top-level `time`, `level`, and `event` fields that metadata cannot
  override, and correlation fields such as `module`, `operation`, `requestId`, `jobId`,
  and `errorCode` promoted from an `Error`'s `code`.
- **Shared redaction rule** (`src/app/logger.ts`): recursively redacts metadata,
  nested objects, arrays, and `Error` instances (preserving `name`, redacted `message`,
  and `code`, and replacing circular references). Sensitive keys cover raw update
  bodies, request bodies/headers, phone numbers, Titles, Revision text, database URLs
  and credentials, passwords, usernames, tokens, secrets, sessions, auth, and cookies.
  String values are scrubbed for exact configured secrets (database URL, bot token,
  webhook secret, and decoded DB URL credentials), postgres URLs, Telegram bot-token
  patterns, Bearer tokens, `token=`/`secret:`-style assignments, plus-prefixed phone
  numbers, and 10–15 digit runs.
- **Application wiring** (`src/app/server.ts`, `src/app/operations/index.ts`):
  `ServerDependencies.logger` and `OperationsDependencies.logger` accept the shared
  logger. Dashboard requests emit `request_completed`/`request_failed` with the
  `x-request-id` header or a generated request id, `module: "dashboard"`, and the
  `METHOD pathname` operation. Webhook payment anomalies emit `payment_anomaly` with
  request correlation and a reason; job execution emits `job_completed` or
  `job_failed` with job id, kind, and error code; failed immediate notifications emit
  `notification_immediate_failed`.
- **Tests** (`tests/tdd/spec-07-ticket-02-harness.ts` and
  `tests/tdd/spec-07-ticket-02-test-01..03.ts`) cover parseable JSON records with
  time/level/event/module/operation and request or job correlation, `LOG_LEVEL`
  filtering including `silent`, error-code preservation with redacted error text,
  maintenance cleanup diagnostics, recursive redaction of secrets, credentials, phones,
  Titles, Revision text, raw updates, headers, and session/login tokens in messages and
  metadata, and end-to-end dashboard request, payment-anomaly, and job success/failure
  logging without leaking login or session tokens.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-02-test-*.ts` — 3 test files, 11 tests pass.
- `npx tsc --noEmit` — clean.

## Notes

- The hand-written logger versus the system design's pino requirement is recorded as an
  open conflict in `dev/why/logging.md` and indexed in `dev/why/index.md`; the layered
  redaction rule and the optional logger seam for earlier harnesses are also recorded
  there.
- `logger` stays optional on `ServerDependencies` and `OperationsDependencies` so
  earlier ticket harnesses continue to construct those seams without a logger.
- Commits: `474469a` (red tests), `bb2517c` (implementation), and `a5713ba` (rationale).
