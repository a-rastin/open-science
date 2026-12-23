# Open Science — Installation Guide

This guide installs and operates **Open Science Version 1** as a single-VPS Docker Compose stack with three services:

| Service | Image | Role | Published ports |
| --- | --- | --- | --- |
| `app` | Built from `Dockerfile` (`node:24-bookworm-slim`) | Application process (webhook, Manager dashboard, scheduler) | None (internal `3000`) |
| `db` | `postgres:17-alpine` | PostgreSQL system of record | None (internal `5432`) |
| `caddy` | `caddy:2` | Automatic HTTPS and reverse proxy to `app:3000` | `80`, `443` |

PostgreSQL data lives in the `pgdata` volume, Caddy state in `caddy_data` and `caddy_config`, and temporary upload files live in the container's ephemeral `TEMP_DIR`. Telegram holds the actual uploaded file bytes.

---

## Important: current implementation status

Before following the full deployment, be aware that the repository currently passes its test suite but is **not yet runnable end-to-end**:

- `src/app/server.ts` exports `createServer` (used by tests through `inject()`), but nothing listens on a real HTTP port. `node dist/app/server.js` exits without serving traffic.
- `src/app/wiring.ts` (the composition root described in `dev/system-design.md`) does not exist, and there are no production PostgreSQL repository adapters or runtime database dependency.
- `dist/ops/migrate.js` exports `runMigrationCommand` requiring an injected `connect` callback, and `dist/ops/set-webhook.js` exports `runSetWebhookCommand`; neither has a CLI entrypoint, so the documented `node dist/ops/...` commands currently do nothing.
- There is no `/telegram/webhook` HTTP route or Telegram Surface/customer-registry module, and the spec-01 placeholder test is excluded in `vitest.config.ts`.
- The lifecycle, scheduler, logger, and business modules exist as injectable seams, but no production process constructs and starts them.

Until those runtime pieces are implemented, use this guide to prepare configuration, infrastructure, backups, and verification steps. The migration, webhook registration, and smoke-check steps below describe the intended deployment procedure and will not fully succeed yet.

---

## 1. Prerequisites

### Server

- A Linux VPS (Ubuntu 22.04/24.04 or Debian 12 recommended) with sudo access.
- Docker Engine with the Compose v2 plugin.
- `git`, `curl`, and `openssl`.
- A public IPv4 (and optionally IPv6) address.
- Inbound firewall ports open: `22/tcp` (SSH), `80/tcp`, and `443/tcp`.

Install Docker on Ubuntu/Debian (official convenience script; see Docker documentation for manual repository setup if preferred):

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl git openssl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

Log out and back in (or run `newgrp docker`) so the group change applies, then verify:

```sh
docker --version
docker compose version
```

### Domain and DNS

- A domain or subdomain (referred to below as `manager.example.com`) must have an A/AAAA DNS record pointing to the VPS public IP.
- Www or apex redirects are not configured in the provided `Caddyfile`; use the single configured hostname.

### Telegram and business prerequisites

Before starting the app, prepare:

1. **Bot token** — create or open the bot in BotFather and copy its token into `TELEGRAM_BOT_TOKEN`.
2. **Stars payments** — enable Stars payments for the bot in BotFather so Deposit, Final Payment, and Revision Fee invoices work.
3. **Manager chat** — the Manager must press **Start** in the bot chat, and `TELEGRAM_MANAGER_CHAT_ID` must be that private chat's numeric ID. Login links are delivered there.
4. **Private delivery chat** — add the bot to the private delivery chat/channel and grant it posting rights. Set `TELEGRAM_DELIVERY_CHAT_ID` to its numeric ID (usually negative, e.g. `-100...`).
5. **Never delete destination-chat messages** — Telegram destination-chat messages are the durable file store for Deliverables and revision documents. They are not backed up by the VPS.
6. **Manager Telegram identity** — know the Manager's Telegram user/chat identity for dashboard authorization.
7. **Support and channel values** — `SUPPORT_USERNAME`, `SUPPORT_EMAIL`, and `CHANNEL_URL` shown to Customers.

### Optional host backup directory

Create an off-volume backup directory:

```sh
sudo mkdir -p /var/backups/open-science
sudo chmod 700 /var/backups/open-science
```

### Optional local-check prerequisites

To run repository tests/typechecks on the host, install Node.js 24 LTS and npm. This is not required inside the runtime container, which builds TypeScript in its builder stage.

---

## 2. Get the repository

Install into `/opt/open-science` (the path used throughout the README examples and systemd unit below):

```sh
cd /opt
sudo git clone <YOUR_REPOSITORY_URL> open-science
sudo chown -R "$USER:$USER" /opt/open-science
cd /opt/open-science
```

If you already have the repository checked out locally, copy it to `/opt/open-science` instead.

Ensure the backup scripts are executable:

```sh
chmod +x ops/backup.sh ops/check-backup.sh
```

Confirm the key files are present:

```sh
ls -la Dockerfile compose.yaml Caddyfile .env.example ops/backup.sh ops/check-backup.sh
```

---

## 3. Configure firewall and DNS

1. Point your domain's DNS A/AAAA record at the VPS IP and confirm propagation:

   ```sh
   getent hosts manager.example.com
   ```

2. Allow HTTP/HTTPS and SSH through the host firewall. For UFW:

   ```sh
   sudo ufw allow OpenSSH
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   sudo ufw status
   ```

Do **not** publish PostgreSQL port `5432` or app port `3000` publicly. Compose only publishes `80` and `443` on Caddy.

---

## 4. Set the public domain in `Caddyfile`

Replace the placeholder `manager.example.com` with your real domain:

```sh
sed -i 's/manager\.example\.com/your-real-domain.example/g' Caddyfile
cat Caddyfile
```

The resulting file should look like:

```caddyfile
your-real-domain.example {
	reverse_proxy app:3000
}
```

DNS must resolve to this server before Caddy can complete its automatic TLS challenge.

---

## 5. Generate and edit `.env`

1. Copy the example environment file:

   ```sh
   cp .env.example .env
   chmod 600 .env
   ```

2. Generate strong secrets. Use hexadecimal passwords to avoid URL-encoding characters in `DATABASE_URL`:

   ```sh
   openssl rand -hex 24   # use for POSTGRES_PASSWORD and DATABASE_URL password
   openssl rand -hex 32   # use for TELEGRAM_WEBHOOK_SECRET
   ```

3. Edit `.env` and replace every placeholder value:

   ```sh
   nano .env
   ```

Required variables:

| Variable | Example / notes |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `3000` (must be a positive whole integer and match Caddy's proxy target) |
| `DATABASE_URL` | `postgres://open_science:<DB_PASSWORD>@db:5432/open_science` |
| `POSTGRES_USER` | Database owner user, e.g. `open_science` |
| `POSTGRES_PASSWORD` | Must exactly match the password in `DATABASE_URL` |
| `POSTGRES_DB` | Database name, e.g. `open_science` |
| `TELEGRAM_BOT_TOKEN` | BotFather token, e.g. `123456789:AA...` |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret; do not reuse the bot token |
| `TELEGRAM_MANAGER_CHAT_ID` | Manager chat ID (Manager must have pressed Start) |
| `TELEGRAM_DELIVERY_CHAT_ID` | Private delivery chat ID (bot must be able to post) |
| `DASHBOARD_BASE_URL` | `https://your-real-domain.example` (must be `http://` or `https://`) |
| `SUPPORT_USERNAME` | e.g. `@your_support` |
| `SUPPORT_EMAIL` | e.g. `support@your-domain.example` |
| `CHANNEL_URL` | e.g. `https://t.me/your_channel` |
| `TEMP_DIR` | `/tmp/open-science` (ephemeral path inside container) |
| `LOG_LEVEL` | `info` (also supports `debug`, `warn`, `error`, `silent`) |

Optional variables and defaults:

| Variable | Default | Meaning |
| --- | --- | --- |
| `SCHEDULER_INTERVAL_MS` | `5000` | Scheduler polling interval in milliseconds |
| `LOGIN_CHALLENGE_TTL_SECONDS` | `600` | Manager login challenge lifetime in seconds |
| `SESSION_TTL_SECONDS` | `604800` | Manager dashboard session lifetime in seconds (7 days) |

Rules to check:

- All values must be non-blank; configuration fails fast when a required variable is missing.
- `PORT`, `SCHEDULER_INTERVAL_MS`, `LOGIN_CHALLENGE_TTL_SECONDS`, and `SESSION_TTL_SECONDS` must be positive whole integers.
- `DASHBOARD_BASE_URL` must start with `http://` or `https://`.
- `.env` is ignored by git. Never commit it or paste its secrets into logs or tickets.
- The host `db` in `DATABASE_URL` refers to the Compose service name, not localhost.
- If you later change `POSTGRES_USER`, `POSTGRES_PASSWORD`, or `POSTGRES_DB`, you must either recreate the database volume deliberately or align the existing PostgreSQL data; the initial database is created only on first volume initialization.

Verify `.env` is untracked:

```sh
git status --short -- .env
```

It should produce no output.

---

## 6. Validate the Compose configuration

Run from `/opt/open-science`:

```sh
docker compose config
```

Confirm the three services are listed:

```sh
docker compose config --services
# app
# db
# caddy
```

If Compose reports missing variables, check `.env` for blank or misspelled values.

---

## 7. Build the application image

```sh
docker compose build app
```

The multi-stage Dockerfile:

- installs dependencies and compiles TypeScript in a builder stage on `node:24-bookworm-slim`;
- copies compiled files, SQL migrations, and production dependencies into the runtime stage;
- writes `dist/package.json` with `{"type":"commonjs"}`;
- sets the startup command to `node dist/app/server.js`.

Record the current image for rollback before later upgrades:

```sh
docker image tag open-science-app:latest open-science-app:previous 2>/dev/null || true
docker compose images app
```

---

## 8. Start PostgreSQL

```sh
docker compose up -d db
```

Wait for the database health check to become healthy:

```sh
docker compose ps
docker compose logs --tail=50 db
```

The `db` service uses `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` and stores data in the named volume `pgdata`.

Verify connectivity from inside the database container (optional):

```sh
set -a; . ./.env; set +a
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c 'SELECT version();'
```

---

## 9. Apply database migrations

Migrations are checked-in, forward-only SQL files under `src/db/migrations/` and are applied explicitly by a one-off command. They are not run automatically per request.

```sh
docker compose run --rm app node dist/ops/migrate.js
```

Expected behavior:

- Reads numbered `.sql` files in repository order.
- Applies each unapplied migration once inside its own transaction together with its applied record.
- Skips already applied migrations, so rerunning is safe.
- Exits non-zero and leaves earlier migrations intact if a migration fails.
- Never prints database URLs, credentials, tokens, or secrets.

Current implementation caveat: as noted at the top, `dist/ops/migrate.js` currently has no CLI entrypoint or PostgreSQL connection adapter, so this command will exit without applying the schema until runtime wiring is implemented.

Verify applied tables after successful migration:

```sh
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c '\dt'
```

The initial migration `0001_initial_schema.sql` creates tables for customers, chat bindings, Telegram updates, conversations, orders, revision requests and entitlements, invoices, payments, deliverables, manager login challenges and sessions, and jobs.

---

## 10. Start the application and Caddy

```sh
docker compose up -d app caddy
```

Check status and logs:

```sh
docker compose ps
docker compose logs -f --tail=100 app
docker compose logs -f --tail=100 caddy
```

Expected topology:

- `app` waits for a healthy `db`, runs on the internal network, and exposes port `3000` internally only.
- `caddy` joins both the edge and internal networks, publishes only host ports `80` and `443`, obtains TLS automatically for the domain in `Caddyfile`, and reverse-proxies HTTPS traffic to `app:3000`.
- Both `app` and `caddy` have health checks probing `/manager/login`; there is no public `/health` route.
- All services use Docker's `json-file` log driver with rotation (`max-size: 10m`, `max-file: 3`).

Current implementation caveat: because `dist/app/server.js` does not bind port `3000` yet, the `app` container will not pass its health check and Caddy will return a proxy error until the server entrypoint/wiring exists.

---

## 11. Register the Telegram webhook

Register the webhook as a one-off command:

```sh
docker compose run --rm app node dist/ops/set-webhook.js
```

The command should configure Telegram with:

- **URL**: `${DASHBOARD_BASE_URL}/telegram/webhook`
- **Secret token**: `TELEGRAM_WEBHOOK_SECRET`
- **Allowed updates**: `message`, `callback_query`, `pre_checkout_query`
- A bounded timeout and non-zero exit on failure, with bot token and webhook secret redacted from output.

Current implementation caveat: `dist/ops/set-webhook.js` currently has no CLI entrypoint, so this one-off command will not call Telegram until wiring is added. You can still verify/cancel an existing registration with Telegram directly.

Verify webhook status with Telegram's `getWebhookInfo` (avoid leaving the token in shell history if the host is shared):

```sh
set -a; . ./.env; set +a
curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo"
```

Confirm:

- `url` equals `${DASHBOARD_BASE_URL}/telegram/webhook`;
- `allowed_updates` includes `message`, `callback_query`, and `pre_checkout_query`;
- `last_error_message` is absent once configured correctly.
- Do not paste the token or secret into tickets, chat messages, or logs.

---

## 12. Run post-installation smoke checks

Run these after installation and after every deployment.

### 12.1 HTTPS login page reachable

```sh
curl -fsS https://your-real-domain.example/manager/login -o /dev/null -w '%{http_code}\n'
```

Expected: HTTP `200` after server implementation and healthy startup.

### 12.2 Only ports 80 and 443 are public

```sh
docker compose ps
ss -ltnup | grep -E ':(80|443)\b'
```

Confirm `app` and `db` ports `3000` and `5432` are not published on the host.

### 12.3 All containers are healthy

```sh
docker compose ps
```

Wait for `app`, `db`, and `caddy` to report healthy/running.

### 12.4 Webhook secret rejection and acceptance

Invalid/missing secret must be rejected:

```sh
curl -sS -o /dev/null -w '%{http_code}\n' \
  -X POST https://your-real-domain.example/telegram/webhook \
  -H 'Content-Type: application/json' \
  -d '{}'
```

Expected after webhook route implementation: a non-success response (e.g. `401` or `403`).

A request with the configured secret must be accepted. Use a harmless or synthetic update payload only in a controlled environment; do not expose the secret in logs:

```sh
set -a; . ./.env; set +a
curl -sS -o /dev/null -w '%{http_code}\n' \
  -X POST https://your-real-domain.example/telegram/webhook \
  -H 'Content-Type: application/json' \
  -H "X-Telegram-Bot-Api-Secret-Token: ${TELEGRAM_WEBHOOK_SECRET}" \
  -d '{"update_id":1,"message":{"message_id":1,"date":0,"chat":{"id":1,"type":"private"},"from":{"id":1,"is_bot":false,"first_name":"Smoke"},"text":"/start"}}'
```

Expected after implementation: accepted response (2xx), and no secret/token leakage in app logs.

### 12.5 Manager login and dashboard

1. Open `https://your-real-domain.example/manager/login`.
2. Request a login link via the form (`POST /manager/login/request`).
3. Confirm the login link arrives in the configured Manager Telegram chat (the Manager must have pressed Start in the bot).
4. Open the one-time link, confirm you receive the dashboard session cookie, and open `https://your-real-domain.example/manager/orders`.
5. Confirm existing Orders are listed and overdue Orders/Revision Requests appear on the dashboard.

### 12.6 Scheduler tick and daily maintenance job

Wait at least `SCHEDULER_INTERVAL_MS` (default 5 seconds), then inspect logs and the database:

```sh
docker compose logs --since=1m app
set -a; . ./.env; set +a
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c "SELECT id, kind, dedupe_key, status, attempts, max_attempts, run_at FROM jobs WHERE kind = 'maintenance.cleanup' ORDER BY run_at DESC LIMIT 5;"
```

Confirm:

- No `scheduler_job_failed` burst in redacted logs.
- The daily `maintenance.cleanup` job exists with dedupe key `maintenance:<UTC date>`.
- The scheduler holds the single-instance advisory lock and reclaims stale running jobs after restart.
- Startup cleaned stale entries under `TEMP_DIR` without deleting durable data.

---

## 13. Configure daily backups

PostgreSQL is the system of record. Set up a daily host timer that runs `ops/backup.sh` (custom-format `pg_dump` through Compose to storage outside the `pgdata` volume) and `ops/check-backup.sh` (freshness check).

Defaults:

- Backup directory: `BACKUP_DIR`, default `/var/backups/open-science`
- Retention: `BACKUP_RETENTION_DAYS`, default `14` days
- Freshness limit: `BACKUP_MAX_AGE_MINUTES`, default `1440` minutes (24 hours)
- Database service: `DB_SERVICE=db`
- Environment file: `ENV_FILE` default `/opt/open-science/.env`

The backup script writes `open-science-<timestamp>.dump` and separately `open-science-secrets-<timestamp>.env` (a copy of `.env`) with mode `0600`; secrets are never embedded in the database dump. A failed backup exits non-zero and removes the temporary dump.

### 13.1 Test a manual backup

```sh
cd /opt/open-science
sudo BACKUP_DIR=/var/backups/open-science ./ops/backup.sh
sudo BACKUP_DIR=/var/backups/open-science ./ops/check-backup.sh
ls -l /var/backups/open-science
```

### 13.2 Install systemd timer (recommended)

Create the service unit:

```sh
sudo tee /etc/systemd/system/open-science-backup.service > /dev/null <<'EOF'
[Unit]
Description=Open Science daily PostgreSQL backup
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
WorkingDirectory=/opt/open-science
Environment=BACKUP_DIR=/var/backups/open-science
ExecStart=/opt/open-science/ops/backup.sh
ExecStartPost=/opt/open-science/ops/check-backup.sh
EOF
```

Create the timer unit:

```sh
sudo tee /etc/systemd/system/open-science-backup.timer > /dev/null <<'EOF'
[Unit]
Description=Run the Open Science daily backup

[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
EOF
```

Enable and verify:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now open-science-backup.timer
systemctl list-timers --all | grep open-science
sudo systemctl start open-science-backup.service
sudo journalctl -u open-science-backup.service -n 50 --no-pager
```

If you run the timer as a non-root user instead of the default root, ensure that user can run Docker (member of the `docker` group), read `.env`, and write to `BACKUP_DIR`.

### 13.3 Alternative: cron

```cron
0 3 * * * cd /opt/open-science && ops/backup.sh >> /var/log/open-science-backup.log 2>&1
30 3 * * * cd /opt/open-science && ops/check-backup.sh >> /var/log/open-science-backup.log 2>&1
```

### 13.4 Recovery expectations

- **RPO**: at most the backup interval (≤ 24 hours).
- **RTO**: roughly restore time (under 1 hour for a small shop).
- **Telegram files**: not backed up by the VPS; destination-chat messages are the durable file store and must never be deleted.
- **Temporary files**: never backed up; `TEMP_DIR` is ephemeral.

---

## 14. Restore procedure

Use this after data loss, corruption, or an incompatible failed migration.

1. Restore secrets from the separate backup into `/opt/open-science/.env`:

   ```sh
   cd /opt/open-science
   cp /var/backups/open-science/open-science-secrets-<timestamp>.env .env
   chmod 600 .env
   ```

2. Stop the app:

   ```sh
   docker compose stop app
   ```

3. Load the database credentials and recreate a fresh database:

   ```sh
   set -a; . ./.env; set +a
   docker compose exec -T db dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB"
   docker compose exec -T db createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
   ```

4. Restore the latest custom-format dump:

   ```sh
   ls -lt /var/backups/open-science/open-science-*.dump | head
   docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
     --no-owner --no-privileges \
     < /var/backups/open-science/open-science-<timestamp>.dump
   ```

5. Apply any newer migrations if needed:

   ```sh
   docker compose run --rm app node dist/ops/migrate.js
   ```

6. Start the app:

   ```sh
   docker compose up -d app
   ```

7. Verify recovery:
   - `curl -fsS https://your-real-domain.example/manager/login` returns 200.
   - Webhook rejects a missing/wrong secret and accepts the configured secret.
   - `https://your-real-domain.example/manager/orders` lists existing Orders after Manager login.
   - Containers are healthy and the scheduler tick is clean.

If an incompatible upgrade caused the problem, also restore the previous app image and rerun the release smoke checks (see Release and rollback below).

---

## 15. Release and rollback

### 15.1 Upgrade a running deployment

1. Back up first and verify the backup:

   ```sh
   cd /opt/open-science
   sudo BACKUP_DIR=/var/backups/open-science ./ops/backup.sh
   sudo BACKUP_DIR=/var/backups/open-science ./ops/check-backup.sh
   ```

2. Keep the previous image for rollback:

   ```sh
   docker image tag open-science-app:latest open-science-app:previous
   docker compose images app
   ```

3. Update the source (or copy the new checkout), then rebuild:

   ```sh
   git pull
   docker compose build app
   ```

4. Run forward-only migrations as a one-off step:

   ```sh
   docker compose run --rm app node dist/ops/migrate.js
   ```

   Check that the command exits successfully and reports the applied count. Migrations never run automatically per request.

5. Recreate the app service:

   ```sh
   docker compose up -d --force-recreate app
   ```

6. Run release smoke checks (manual verification):
   - Login page returns 200 over HTTPS.
   - Telegram `getWebhookInfo` shows the expected URL, allowed updates, and no `last_error_message`.
   - Wait at least `SCHEDULER_INTERVAL_MS` and confirm a clean scheduler tick (no `scheduler_job_failed` in redacted logs) and the daily `maintenance.cleanup` row in `jobs`.
   - All containers report healthy.

### 15.2 Rollback

If the schema remains compatible with the previous image:

```sh
docker image tag open-science-app:previous open-science-app:latest
docker compose up -d --force-recreate --no-build app
```

If you recorded an image ID instead of a tag, restore that image ID and recreate the app.

If a migration is incompatible/breaking, follow the Restore procedure in section 14 to restore the backup into a fresh database, apply migrations only if needed, and start the previous image. Then rerun the release smoke checks.

---

## 16. Daily operations checklist

Run once a day:

1. **Backup freshness**

   ```sh
   cd /opt/open-science
   sudo BACKUP_DIR=/var/backups/open-science ./ops/check-backup.sh
   ```

   If it fails, investigate and run `ops/backup.sh`.

2. **Container health**

   ```sh
   docker compose ps
   ```

   Restart unhealthy services and inspect logs.

3. **Redacted log review**

   ```sh
   docker compose logs --since=24h app
   ```

   Look for failed jobs and webhook 5xx bursts. Logs are structured JSON and redact tokens, secrets, phone numbers, titles, revision text, raw updates, and session/auth tokens; never paste unredacted secrets or personal data anywhere.

   Inspect failed jobs only with redacted output:

   ```sh
   set -a; . ./.env; set +a
   docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c \
     "SELECT id, kind, dedupe_key, status, attempts, max_attempts, run_at, locked_until, last_error, updated_at FROM jobs WHERE status IN ('failed', 'pending') ORDER BY updated_at DESC LIMIT 20;"
   ```

   Avoid selecting payloads that may contain personal data.

4. **Manager daily inbox**

   Open the dashboard without relying on Manager Telegram alerts:
   - `https://your-real-domain.example/manager/orders` — work overdue Orders.
   - `https://your-real-domain.example/manager/revisions` — work overdue Revision Requests (shown with `مهلت بازنگری گذشته`).

### Common incident actions

- **Send a Manager login link**: open `/manager/login` and submit `POST /manager/login/request` (the `ارسال لینک ورود` button). If delivery fails, confirm the Manager pressed Start in the bot chat and the bot token is valid.
- **Re-send payment messages**: from the Customer bot, open the Order and use `order:deposit` or `order:final`.
- **Re-send the current Deliverable**: from the Customer bot, open the delivered Order and use `order:files`.
- **Re-upload a corrected Deliverable**: on Manager Order detail use the package upload form (`POST /manager/orders/<orderId>/deliverable`, multipart field `package`, ZIP up to 50 MB). This creates a new Deliverable version; never delete destination-chat messages.
- **Explicit refund**: on Manager Order detail, submit `POST /manager/payments/<paymentId>/refund` from the Payment view. Refunds are full-amount, recorded on the same Payment row after Telegram accepts, and are never automatic.
- **Rotate bot token and webhook secret together**:
  1. Update `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` in `.env`.
  2. Recreate the app: `docker compose up -d --force-recreate app`.
  3. Re-register the webhook immediately: `docker compose run --rm app node dist/ops/set-webhook.js`.
  4. Confirm via `getWebhookInfo`; never paste tokens or secrets into logs or tickets.
- **Revoke all dashboard sessions**:

  ```sh
  set -a; . ./.env; set +a
  docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -c "DELETE FROM manager_sessions;"
  ```

---

## 17. Local development and verification

For repository checks outside Docker (requires Node.js 24 LTS):

```sh
npm ci
npm test          # Vitest suites under tests/tdd
npm run typecheck # tsc --noEmit
npm run build     # emits compiled files into dist/
```

Expected from the current repository state:

- `npm test` passes (154 test files, 721 tests at the time of writing);
- `npm run typecheck` passes;
- `npm run build` emits `dist/` including `dist/app/server.js`, `dist/ops/migrate.js`, and `dist/ops/set-webhook.js`.

Note that `tests/tdd/spec-01-ticket-01-test-01.ts` is an empty placeholder explicitly excluded in `vitest.config.ts`, and tests exercise modules through injected fakes; they do not validate a running HTTP server, real PostgreSQL adapter, CLI entrypoints, or Telegram webhook route yet.

---

## 18. Stop, reset, and uninstall

Stop all services without deleting data:

```sh
docker compose down
```

Stop and delete containers plus named volumes (`pgdata`, Caddy state) — **destructive; destroys the database**:

```sh
docker compose down -v
```

Remove the application directory and host backup data only after confirming you have an independent copy of anything needed:

```sh
sudo rm -rf /opt/open-science
sudo rm -rf /var/backups/open-science
```

Remember that Telegram destination-chat messages remain the file store; do not delete them when uninstalling.

---

## 19. Troubleshooting

| Symptom | Checks and resolution |
| --- | --- |
| Caddy fails TLS / certificate errors | Confirm DNS A/AAAA points to the VPS, ports 80/443 are open, `Caddyfile` has the real domain (not `manager.example.com`), and Caddy logs show no ACME error. |
| `docker compose config` warns about variables | Ensure `.env` exists at `/opt/open-science/.env`, is readable, and defines all required variables from `.env.example`. |
| `app` restarts or is unhealthy | Run `docker compose logs app`. Check required config values and note the current missing HTTP listener/CLI wiring described at the top. Health check probes `http://127.0.0.1:3000/manager/login`. |
| `db` unhealthy | `docker compose logs db`; confirm `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` are set. If credentials were changed after volume initialization, reconcile or deliberately recreate the volume (data loss). |
| App cannot connect to database | Confirm `DATABASE_URL` uses host `db`, port `5432`, and the exact same user/password/database as `POSTGRES_*`. Special characters in passwords must be URL-encoded; hexadecimal passwords avoid this issue. |
| Migration command fails | Ensure `db` is healthy, `DATABASE_URL` is correct, and migrations directory exists in the image (`dist/db/migrations`). Output is redacted; check exit code and logs. Migrations are forward-only; restore from backup if incompatible. |
| Webhook registration fails | Confirm `DASHBOARD_BASE_URL` is the public HTTPS URL, `TELEGRAM_BOT_TOKEN` is valid, outbound HTTPS to `api.telegram.org` works, and the webhook endpoint is reachable. Remember the current missing CLI entrypoint caveat. |
| Webhook requests rejected | Use exact configured secret in `X-Telegram-Bot-Api-Secret-Token`. Rotate token and secret together and re-register the webhook after rotation. |
| Manager login link not delivered | Confirm `TELEGRAM_MANAGER_CHAT_ID` is correct and the Manager has pressed Start in the bot chat; check app logs for redacted Telegram errors. |
| Deliverable or revision file relay fails | Confirm bot has posting rights in `TELEGRAM_DELIVERY_CHAT_ID` and destination-chat messages are never deleted. |
| Backup fails | Ensure Docker is running, `.env` exists, and the user running the timer can run `docker compose` and write `BACKUP_DIR`. Check `journalctl -u open-science-backup.service`. |
| Backup freshness check fails | Check `BACKUP_DIR`, run a new backup, and confirm the timer/cron is enabled and succeeding. |
| Health check on `app`/`caddy` fails | Confirm `/manager/login` responds internally at `http://app:3000/manager/login`; check app startup/config logs. No separate public `/health` route exists by design. |

---

## 20. Installation checklist

- [ ] Docker Engine + Compose v2 installed and verified
- [ ] Repository at `/opt/open-science`; `ops/*.sh` executable
- [ ] DNS points to VPS; ports 22/80/443 allowed; 5432/3000 closed publicly
- [ ] `Caddyfile` contains the real domain
- [ ] `.env` created with `0600`, all placeholders replaced, not tracked by git
- [ ] `DATABASE_URL` credentials match `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB`
- [ ] Telegram bot created; Stars enabled; Manager pressed Start; bot can post in delivery chat
- [ ] `docker compose config` validates
- [ ] `docker compose build app` succeeds
- [ ] `db` healthy
- [ ] Migrations applied (once migration CLI/DB wiring exists)
- [ ] `app` and `caddy` started and healthy
- [ ] Webhook registered with secret and allowed updates (once webhook CLI/wiring exists)
- [ ] Smoke checks pass: HTTPS login 200, only 80/443 public, webhook secret rejection/acceptance, dashboard login and Orders list, scheduler tick clean
- [ ] Backup directory created and manual backup + freshness check pass
- [ ] systemd timer (or cron) installed and enabled
- [ ] Restore procedure reviewed and tested where appropriate
- [ ] Daily operations checklist and incident runbook reviewed
