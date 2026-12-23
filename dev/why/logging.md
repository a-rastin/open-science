---
name: logging.md
---

# Logging

## Structured logger is hand-written instead of pino

**Id:** 1cb68c7f-f969-4942-8c8a-95cecee9ff30
**Type:** constraint
**Status:** open
**Evidence:** unknown
**Source:** dev/system-design.md DS2, DS16, §2.7; `src/app/logger.ts` (`createLogger`, `createStructuredLogger`); `package.json`; tests/tdd/spec-07-ticket-02-test-01.ts, tests/tdd/spec-07-ticket-02-test-02.ts, tests/tdd/spec-07-ticket-02-test-03.ts; commits 474469a and bb2517c
**Revisit when:** pino or another logging runtime dependency is added, or the system design's pino requirement is amended

`src/app/logger.ts` implements the structured logger with `JSON.stringify` and an injectable
`write` defaulting to `process.stdout.write`, handling levels `debug`, `info`, `warn`,
`error`, and `silent` itself. `dev/system-design.md` DS2, DS16, and §2.7 specify pino JSON on
stdout with pino redaction paths configured as a safety net, and DS2 also ties logging to
Fastify. `package.json` has no runtime dependencies at all — the server, validation, and zip
parsing also use Node built-ins — and no source records whether pino was deliberately avoided or
simply not added.

**Reason:** unknown. No source records whether pino was skipped as part of the repository's
zero-runtime-dependency approach or because it was not available in the test environment.

**Alternative:** use pino as the design names, with pino redaction paths and Fastify's logger
integration. Not implemented; whether it should be is unresolved.

**Conflict left open:** the system design names pino and pino redaction paths, while the
implementation and ticket-02 tests use a Node-only logger with its own redaction function. Both
records stay as they are until someone confirms which is authoritative.

## Redaction is layered over field names, configured secret values, and string patterns

**Id:** 49de0e41-aebf-4fd2-83cb-c9644546cd21
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user story 13; dev/tickets/spec-07/ticket-02.md; dev/system-design.md §2.7 and DS16; `src/app/logger.ts` (`isSensitiveKey`, `configuredSecrets`, `redactString`, `redactValue`, `emit`); tests/tdd/spec-07-ticket-02-test-01.ts, tests/tdd/spec-07-ticket-02-test-02.ts
**Revisit when:** logging payload shapes are constrained to an allowlist, structured redaction paths cover every log site, or new sensitive categories appear that the key and pattern rules miss

Every metadata value is redacted recursively before serialization, including nested objects, arrays,
and `Error` instances, with circular references replaced. A key is redacted when its normalized
name is `rawUpdate`, `update`, `body`, `requestBody`, `responseBody`, `headers`, or
`text`, or contains `phone`, `title`, `databaseUrl`/`dbUrl`,
`password`/`passwd`/`pwd`/`credential`, `username`, `token`, `secret`, `session`,
`authorization`, `cookie`, or `auth`; a `revision` key is redacted when its name also
contains `text` or `content`. String values are further scrubbed for exact configured secrets
(database URL, bot token, webhook secret, plus decoded DB URL username and password), postgres
URLs, Telegram bot-token patterns, Bearer tokens, `token=`/`secret:`-style assignments,
plus-prefixed phone numbers, and any 10–15 digit run. An `Error` becomes `{ name, message }`
with the message scrubbed and its `code` preserved; `emit` promotes that code to top-level
`errorCode`. `time`, `level`, and `event` are written after spreading metadata so fields
cannot override them.

**Reason:** the ticket requires secrets and personal data removed from both messages and metadata,
and log records come from many call sites whose keys are not centrally controlled. Exact literal
replacement of configured secrets stops a known credential from leaking even under an innocuous
key or inside error text; key matching catches structured sensitive fields that may arrive without
a configured value (Titles, Revision text, raw update bodies); pattern matching catches
login/session tokens and phone numbers that are not configuration secrets. The broad rules are
conservative: any key containing `title`, `token`, `session`, or `text` is redacted even if
harmless, and any standalone 10–15 digit number in a string is replaced, which can hide non-phone
numeric identifiers in messages but prevents a phone number written without `+` from leaking.

**Rejected alternative:** redact only by configured pino-style field paths or only by sensitive
field names. Rejected because sensitive values can appear inside free-text error messages and
unexpected nested keys, and the ticket-02 tests pass such values through `message`, nested
metadata, arrays, and raw update objects. Logging only fixed allowlisted fields at every call site
was also not used; the shared logger must be a safety net across webhook, dashboard, job,
payment-anomaly, and maintenance paths, and central redaction lets operation context remain.

## Logger dependency stays optional on Server and Operations seams for earlier harnesses

**Id:** caf57116-d001-44f8-8c28-5b47db9d1d5c
**Type:** workaround
**Status:** active
**Evidence:** inferred
**Source:** `src/app/server.ts` (`ServerDependencies.logger`, `inject` request logging); `src/app/operations/index.ts` (`OperationsDependencies.logger`, `logPaymentAnomaly`, `handleJob`, notification-failure log); tests/tdd/spec-07-ticket-02-harness.ts; earlier ticket harnesses; commits 474469a and bb2517c; prior optional-dependency patterns in dev/why/manager-dashboard.md and dev/why/revisions.md
**Revisit when:** the production composition root wires the structured logger into both seams, or earlier ticket harnesses are updated to pass a logger

`ServerDependencies.logger` and `OperationsDependencies.logger` are typed as optional `Logger`.
`createServer` emits `request_completed`/`request_failed` only when `logger` is present, and
`createOperations` emits notification-failure, payment-anomaly, job-completion, and job-failure
records only when it is present. The ticket-02 harness constructs a capturing logger and passes it
to both `createServer` and `createOperations`; earlier server harnesses construct
`createServer` without a logger, and earlier Operations harnesses either omit it or pass fakes
with variadic debug/info/warn/error methods.

**Reason:** earlier ticket harnesses predate the logger and call `createServer` and
`createOperations` without it; keeping the dependency optional follows the established pattern
of optional later-ticket dependencies and avoids editing earlier tickets' tests and seams. The
trade-off is that a production composition that forgets to wire the logger produces no structured
diagnostics, and startup does not fail to signal the omission.

**Rejected alternative:** make `logger` required in both dependencies and add a logger to every
earlier harness. Rejected because it modifies earlier tickets' test harnesses for a later ticket's
dependency, matching the rationale already recorded for optional dashboard and revision wiring.
