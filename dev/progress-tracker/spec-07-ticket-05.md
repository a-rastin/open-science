---
name: spec-07-ticket-05
---

# Spec - 07 - Ticket - 05

Forward-only migrations and one-off Telegram webhook registration commands.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Forward-only SQL migration** (`src/db/migrations/0001_initial_schema.sql`):
  hand-written numbered SQL creating the persistent `customers`,
  `customer_chat_bindings`, `telegram_updates`, `bot_conversations`, `orders`,
  `revision_requests`, `order_revision_entitlements`, `invoices`, `payments`,
  `deliverables`, `manager_login_challenges`, `manager_sessions`, and `jobs`
  tables with their primary keys, foreign keys, CHECK constraints, and partial
  unique indexes from earlier specifications, without down or rollback
  migrations.
- **Migration command** (`src/ops/migrate.ts`): exports
  `runMigrationCommand({ env, connect, migrationsDir?, write?, writeError? })`
  over the `MigrationTarget` / `MigrationTransaction` seam. It requires
  `DATABASE_URL`, reads numbered `*.sql` files in lexicographic order, applies
  each unapplied migration once in its own transaction alongside its
  `recordApplied` entry, skips already applied IDs, reports counts on success,
  and exits non-zero on a missing URL, connection error, SQL failure, or
  recording failure while redacting database URLs, credentials, tokens, and
  secrets; a failed migration rolls back and leaves later migrations unapplied.
- **Webhook registration command** (`src/ops/set-webhook.ts`): exports
  `runSetWebhookCommand({ env, write?, writeError? })` using `parseConfig`,
  calling Telegram `setWebhook` with `url` set to
  `${DASHBOARD_BASE_URL}/telegram/webhook`, `secret_token` set to
  `TELEGRAM_WEBHOOK_SECRET`, and `allowed_updates` exactly `message`,
  `callback_query`, and `pre_checkout_query`, with a 10-second timeout. It
  fails fast on missing configuration without calling Telegram, exits non-zero
  on HTTP, API, or network failure, and redacts bot tokens, webhook secrets,
  database URLs, and credentials from all output.
- **Tests** (`tests/tdd/spec-07-ticket-05-harness.ts` and
  `tests/tdd/spec-07-ticket-05-test-01..06.ts`) use a fake `MigrationTarget`
  and stubbed `fetch` boundary to cover repository migration numbering, table
  and constraint coverage, ordered application, idempotent reruns, newly added
  migrations, failed-migration rollback preserving earlier migrations and
  skipping later ones, missing `DATABASE_URL` before connecting, secret
  redaction, command-only isolation from boot/request sources and package
  scripts, and exact webhook request payloads and API/HTTP/configuration
  failure behavior without leaking secrets.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-05-test-*.ts` — 6 test files, 14
  tests pass.
- `npx tsc --noEmit` — clean.
- Full suite: 139 test files, 688 tests pass.

## Notes

- The initial migration is hand-written SQL while `dev/system-design.md` DS3
  and §5 describe Drizzle ORM/drizzle-kit SQL DDL, and
  `runMigrationCommand` carries a module-level `lastDatabaseUrlConnect`
  compatibility workaround for zero-arity connect callbacks. Both opens, plus
  per-migration transaction rationale, are recorded in `dev/why/operations.md`
  and indexed in `dev/why/index.md`.
- Real PostgreSQL migration application is not covered by an integration suite
  and remains a manual release smoke check.
- Commits: `9b715ed` (red tests), `9970a2e` (implementation), and `9dbb880`
  (rationale).
