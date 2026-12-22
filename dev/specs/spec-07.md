---
name: spec-07
---

# Specification - 07: Deployment and Operations

## Problem Statement

Version 1 must run as one application process on a single VPS with PostgreSQL, a TLS-terminating edge,
telegram webhook registration, forward-only migrations, secret configuration, daily maintenance, and a
recoverable backup/restore and release procedure. Without an explicit deployment and operations
specification, the features defined by earlier specifications have no reproducible way to install,
start, upgrade, back up, clean up, or run on the required infrastructure.

## Solution

The system ships as a Docker Compose stack on one VPS with three services: the application (Fastify
webhook, Manager dashboard, and in-process scheduler), PostgreSQL, and Caddy (automatic TLS and reverse
proxy). The app builds from a multi-stage Node 24 slim image, reads all configuration from validated
environment variables and fails at boot if required values are missing, and stays unpublished on the
internal Compose network. A one-off release command runs forward-only migrations; a one-off command
registers the Telegram webhook with the secret and allowed updates. The durable scheduler runs a daily
`maintenance.cleanup` job that removes expired authentication artifacts and old finished jobs, and
startup performs stale-job reclamation and temporary-file cleanup. Logs are structured JSON with
rotation and redaction. A documented backup, restore, release, rollback, and incident runbook relies on
daily `pg_dump` backups stored outside the database volume, while Telegram destination-chat messages
remain the file store and are never deleted.

## User Stories

1. As the operator, I want one configuration file with all required environment variables documented,
   so that a fresh deployment can be configured without reading source code.
2. As the operator, I want the application to fail at boot when a required variable is missing or
   malformed, so that a misconfigured process never serves incomplete behavior.
3. As the operator, I want configuration defaults for scheduler interval, login challenge TTL, session
   TTL, and log level, so that routine operation needs few explicit values.
4. As the operator, I want secrets (bot token, webhook secret, database credentials) supplied only from
   the environment, so that they are never stored in business tables or committed to git.
5. As the operator, I want a multi-stage application image running compiled JavaScript on Node 24 LTS,
   so that production does not need build tooling in the runtime image.
6. As the operator, I want one Compose stack with `app`, `db`, and `caddy` services, so that the whole
   version 1 deployment starts with one command.
7. As the operator, I want Caddy to terminate TLS automatically for the configured domain and proxy
   only to the app, so that the webhook and dashboard share a valid HTTPS edge.
8. As the operator, I want only ports 80 and 443 exposed publicly, with app and PostgreSQL on the
   internal network, so that the database and internal port are not reachable from the internet.
9. As the operator, I want PostgreSQL data in a named volume with `pg_isready` health checking, so
   that data survives container recreation and startup order is reliable.
10. As the operator, I want a container health check probing the Manager login page, so that unhealthy
    app containers are detectable without adding a public health route.
11. As the operator, I want the app container's temp directory ephemeral and no durable host volume, so
    that file bytes stay out of the VPS and PostgreSQL stays in its own container.
12. As the operator, I want Docker logs with structured JSON and rotation limits, so that disk use is
    bounded and diagnostics are searchable.
13. As the shop, I want logs to redact tokens, secrets, phone numbers, titles, revision text, and raw
    update bodies, so that operational diagnostics do not leak private data.
14. As the operator, I want migrations checked into the repository and applied by a one-off release
    command, not automatically per request, so that schema changes are deliberate and forward-only.
15. As the operator, I want a one-off webhook registration command that sets the dashboard-base webhook
    URL, the secret token, and the allowed update kinds (message, callback_query, pre_checkout_query),
    so that Telegram delivers the expected updates only to the verified endpoint.
16. As the operator, I want a documented prerequisite that the Manager has pressed Start in the bot
    chat and the bot has posting rights in the delivery chat, so that login links and file relays work.
17. As the operator, I want a documented prerequisite that Stars payments are enabled for the bot and
    that the destination chat's referenced messages are never deleted, so that payments and file
    delivery remain possible.
18. As the operator, I want the scheduler to schedule a daily `maintenance.cleanup` job with a
    per-UTC-day dedupe key, so that cleanup runs once per day across restarts.
19. As the operator, I want cleanup to delete expired login challenges and sessions, so that
    authentication artifacts do not accumulate.
20. As the operator, I want cleanup to delete old done/failed job rows (for example older than 30 days)
    while keeping pending/running work, so that the jobs table stays bounded without losing scheduled
    effects.
21. As the operator, I want cleanup retries (up to three attempts) and idempotency, so that a
    transient failure does not skip a day's cleanup or lose the job.
22. As the operator, I want startup to remove stale temporary upload files and the scheduler to reclaim
    stale running jobs whose lease expired, so that a crash or restart leaves no orphaned files or
    stuck work.
23. As the operator, I want graceful shutdown to stop accepting requests, finish in-flight work
    boundedly, stop claiming jobs, wait for the active job, release the scheduler advisory lock, and
    close the database pool, so that deployments and restarts do not corrupt running work.
24. As the operator, I want the single-instance scheduler lock to prevent two workers from claiming the
    same job, so that running exactly one app instance is safe.
25. As the operator, I want a documented release flow: back up PostgreSQL, build the new image, run
    migrations as a one-off step, recreate the app, then smoke-check the login page, webhook info, and
    one scheduler tick, so that upgrades are repeatable.
26. As the operator, I want a rollback path using the previous image and, when a migration is
    incompatible, restoring the backup, so that a bad release can be reversed.
27. As the operator, I want daily operations to verify a fresh backup, container health, failed jobs,
    and webhook error bursts, so that problems are noticed early.
28. As the operator, I want a daily `pg_dump` backup stored outside the container volume and retained
    for at least 14 days, so that the system of record can be recovered after loss.
29. As the operator, I want database secrets backed up separately from the dump, so that restore is
    possible without coupling credentials to the data backup.
30. As the operator, I want a restore procedure that stops the app, restores the dump into a fresh
    database, applies migrations if needed, starts the app, and verifies the login page, webhook secret
    validation, and a dashboard list, so that recovery is verifiable.
31. As the operator, I want a documented recovery expectation that RPO is at most the backup interval
    (≤ 24 hours) and RTO is roughly the restore time (< 1 hour for a small shop), so that availability
    trade-offs are explicit.
32. As the operator, I want to know that Telegram file bytes are not backed up by the system and that
    destination-chat messages are kept undeleted, so that file restore relies on Telegram and never on
    the VPS.
33. As the operator, I want runbook actions for sending a login link, inspecting failed jobs with
    redacted logs/SQL, resending payment messages or the current Deliverable, re-uploading a corrected
    package, refunding a Payment, rotating the bot token and webhook secret with webhook re-registration,
    and revoking sessions by deleting session rows, so that common incidents have explicit procedures.
34. As the operator, I want failed jobs to remain inspectable with their last error, so that retries
    and root causes can be investigated.
35. As the operator, I want the dashboard to surface overdue Orders and Revision Requests as the daily
    inbox, so that production operations do not depend on Manager Telegram alerts.

## Implementation Decisions

- **Stack and artifacts.** The deployment uses Docker Compose with `app`, `db` (`postgres:17-alpine`
  with a `pgdata` named volume and `pg_isready` health check), and `caddy:2` (automatic HTTPS, reverse
  proxy to the app's internal port, state volumes, and a health probe to the login page). The app
  image is multi-stage on `node:24-bookworm-slim` and runs the compiled server entry point; it listens
  on an internal address and is not published to the host. Only Caddy publishes ports 80/443. Docker
  logging uses JSON-file rotation with `max-size` and `max-file`. The app has no durable host volume;
  temporary files are ephemeral.
- **Configuration.** A single validated configuration is read once at boot and fails fast with a
  clear error when a variable is missing/invalid. Variables cover environment, port, database URL,
  Telegram bot token and webhook secret, Manager chat id, delivery chat id, dashboard base URL,
  support username, support email, channel URL, temporary directory, scheduler interval (default
  5000 ms), login challenge TTL (default 600 s), session TTL (default 604800 s), and log level.
  An example environment file documents each variable; secrets come only from the environment and are
  never written to business tables or logs.
- **Migrations and webhook setup.** Schema migrations are forward-only SQL checked into the repository
  and applied by a one-off release command against the configured database before the app is
  recreated; they never run automatically per request. A one-off webhook command calls Telegram's
  webhook registration for the dashboard-base URL's webhook path with the configured secret token and
  allowed updates `message`, `callback_query`, and `pre_checkout_query`. The Manager must have
  started the bot chat and the bot must have posting rights in the private delivery chat; Stars must
  be enabled for the bot; destination-chat messages referenced by metadata are never deleted.
- **Maintenance job.** The Job Scheduler ensures one `maintenance.cleanup` job per UTC day with dedupe
  key `maintenance:<UTC date>`, scheduling the next occurrence idempotently on startup/completion, with
  up to three attempts. The handler deletes expired login challenges and sessions (based on the
  injected Clock) and completed/failed job rows older than the retention period (30 days in version 1),
  leaving pending and running work untouched. It is idempotent so retries and duplicate invocations
  are harmless.
- **Startup, shutdown, and recovery mechanics.** On startup the app validates configuration, cleans
  stale files under the configured temporary directory, and starts the scheduler, which acquires the
  single-instance PostgreSQL advisory lock, reclaims stale running jobs whose lease expired, and
  resumes pending work. Graceful shutdown stops accepting HTTP requests, finishes in-flight work within
  a bound, stops claiming jobs, waits boundedly for the active job, releases the advisory lock, and
  closes the PostgreSQL pool. Durable state, sessions, challenges, and jobs survive restarts.
- **Backup and restore.** PostgreSQL is the system of record. A host/ops timer runs a daily
  `pg_dump` in custom format to storage outside the container volume with at least 14 days retention;
  secrets are backed up separately and not included in the dump. Restore stops the app, restores the
  dump into a fresh database, runs migrations if needed, starts the app, and verifies the login page,
  webhook secret validation, and a dashboard list. RPO is at most the backup interval (≤ 24 h) and
  RTO is roughly restore time (< 1 h for a small shop). Telegram file bytes are not backed up;
  keeping destination-chat messages undeleted is the file-durability rule. Temporary files are never
  backed up.
- **Release, rollback, and daily operations.** The release flow is: back up PostgreSQL, build the new
  image, run migrations as a one-off, recreate `app`, then smoke-check the login page, webhook info,
  and a scheduler job tick. Rollback uses the previous image and restores the backup if a migration is
  incompatible. Daily checks: fresh backup exists, containers are healthy, logs show no burst of
  failed jobs or webhook 5xx responses, and the dashboard is used for overdue work. Runbook actions
  include sending a login link, inspecting failed jobs via redacted logs/SQL, re-sending payment
  messages or the current Deliverable from the Customer bot, re-uploading a corrected Deliverable
  version, explicit refund from the Payment view, rotating the bot token and webhook secret together
  with webhook re-registration, and revoking dashboard sessions by deleting session rows.

## Testing Decisions

- Tests assert observable behavior at configuration parsing, maintenance job handling, and startup/
  shutdown seam behavior, using expected values from the configuration defaults and retention decisions
  above. Deployment manifests and runbooks are verified by release smoke checks rather than unit
  tests; no PostgreSQL or Docker integration suite exists in version 1.
- Config tests pass environment maps through the parsing seam and verify required-variable failures,
  defaults, numeric/URL validation, and that secrets are not echoed in validation errors/logs.
- Maintenance job tests use deterministic Clock and fake repositories to verify expired challenge and
  session selection, 30-day completed/failed job retention boundaries (recent kept, old removed,
  pending/running untouched), idempotent repeated execution, retry/max-attempt behavior through the
  scheduler seam, and daily dedupe key scheduling/rescheduling.
- Startup cleanup tests use a temporary directory with injected file operations/seam to verify stale
  files are removed without touching unrelated files, and that startup does not delete durable data.
- Scheduler restart/reclaim/lock and graceful shutdown behavior reuse the spec-01 fakes and tests;
  this specification adds the operational schedule and cleanup assertions rather than a parallel
  scheduler.
- Release smoke checking is documented as manual verification (login page reachability, webhook
  secret rejection/acceptance, scheduler tick, dashboard list); automated database integration tests
  remain out of scope per DS14.

## Out of Scope

- High availability, multiple app instances, horizontal scaling, Kubernetes, managed PostgreSQL, and
  multi-VPS routing.
- Automated CI/CD pipelines, automatic deployment rollbacks, off-site backup replication beyond the
  documented host/ops timer, monitoring/alerting stacks, and log shipping.
- Automatic database migration in-process, zero-downtime schema changes, and automatic database
  backups inside the app (the app exposes no backup endpoint).
- Backing up Telegram file bytes, archiving Telegram messages, or storing durable files on the VPS.

## Further Notes

Version 1 deliberately accepts a single point of failure on one VPS: one process, one PostgreSQL, one
scheduler worker. The recovery model relies on durable PostgreSQL state and jobs, restart discipline,
and daily backups. Scaling triggers remain those in the System Architecture: multiple instances need
distributed scheduler leasing and webhook routing review; larger files or stricter retention need an
object-storage adapter; high availability moves PostgreSQL off-host. Security rotation couples the
bot token and webhook secret with re-registering the webhook, because Telegram validates the secret
header against registration.