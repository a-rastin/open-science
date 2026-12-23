# Open Science

Version 1 runs as one Docker Compose stack on a single VPS: the `app` container, PostgreSQL, and Caddy for automatic HTTPS.

## Configuration

1. Copy `.env.example` to `.env` and fill in the real values. `.env` is ignored by git and must never be committed.
2. Replace `manager.example.com` in `Caddyfile` with the deployed domain.

## Start the stack

```sh
docker compose up -d db
docker compose run --rm app node dist/ops/migrate.js
docker compose up -d app caddy
docker compose run --rm app node dist/ops/set-webhook.js
```

The app temporary directory is ephemeral and the app container has no durable host volume. PostgreSQL data lives in the `pgdata` volume and Caddy state lives in `caddy_data` and `caddy_config`.

## Deployment smoke checks

Run these smoke checks after every deployment:

1. Confirm the HTTPS login page is reachable and returns HTTP 200:

   ```sh
   curl -fsS https://manager.example.com/manager/login
   ```

2. Confirm only ports 80 and 443 are exposed publicly, and the app and database ports are not published publicly:

   ```sh
   docker compose ps
   ss -ltnup | grep -E ':(80|443) '
   ```

3. Confirm all containers report healthy:

   ```sh
   docker compose ps
   ```


## Backups

A daily host/ops systemd timer runs `ops/backup.sh` once a day. The script runs `pg_dump` in custom format (`-Fc`) against the Compose `db` service and writes the dump to `BACKUP_DIR` (default `/var/backups/open-science`), which is host storage outside the `pgdata` container volume. Example units:

```ini
# /etc/systemd/system/open-science-backup.service
[Service]
Type=oneshot
WorkingDirectory=/opt/open-science
ExecStart=/opt/open-science/ops/backup.sh

# /etc/systemd/system/open-science-backup.timer
[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

Enable the daily timer with `systemctl enable --now open-science-backup.timer`. Equivalent daily cron:

```cron
0 3 * * * cd /opt/open-science && ops/backup.sh >>/var/log/open-science-backup.log 2>&1
```

The backup retains at least 14 days of backups and prunes older backup and secrets files after each successful run. Secrets are backed up separately into a timestamped `open-science-secrets-*.env` file in `BACKUP_DIR`; secrets are not included in the database dump and are never embedded in it. Both `ops/backup.sh` and the freshness check fail loudly with a non-zero exit status on error, and a failed backup leaves no dump file behind.

The daily freshness check `ops/check-backup.sh` confirms a fresh backup exists with an acceptable timestamp: it fails when the backup directory is missing, no backup dump exists, or the newest dump is older than 24 hours. Run it after the daily backup, for example from the same timer job.

## Restore

1. Restore the separately backed-up secrets to the repository root as `.env` with mode `0600`, then stop the app:

   ```sh
   docker compose stop app
   ```

2. Restore the custom-format dump into a fresh database with `pg_restore`:

   ```sh
   docker compose exec -T db dropdb -U "$POSTGRES_USER" --if-exists "$POSTGRES_DB"
   docker compose exec -T db createdb -U "$POSTGRES_USER" "$POSTGRES_DB"
   docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges \
     < /var/backups/open-science/open-science-<timestamp>.dump
   ```

3. Apply any newer migrations if needed:

   ```sh
   docker compose run --rm app node dist/ops/migrate.js
   ```

4. Start the app:

   ```sh
   docker compose up -d app
   ```

5. Verify recovery:
   - Confirm the Manager login page returns HTTP 200: `curl -fsS https://manager.example.com/manager/login`.
   - Confirm webhook secret rejection and acceptance: a POST to `https://manager.example.com/telegram/webhook` with an invalid or missing `X-Telegram-Bot-Api-Secret-Token` header is rejected, while a request with the configured webhook secret from `TELEGRAM_WEBHOOK_SECRET` is accepted.
   - Open the dashboard list at `https://manager.example.com/manager/orders` after Manager login and confirm existing Orders are listed.

## Recovery expectations

- RPO is at most the backup interval (≤ 24 hours).
- RTO is roughly restore time, under 1 hour for a small shop.
- Telegram file bytes are not backed up by the system; Telegram destination-chat messages are the file store and are never deleted.
- Temporary files are never backed up; the app temporary directory is ephemeral.

## Operator runbook

### Prerequisites

Confirm these prerequisites before the first deployment and whenever the bot or chats are reset:

- The Manager has pressed Start in the bot chat (`TELEGRAM_MANAGER_CHAT_ID`), so one-time Manager login links can be delivered.
- The bot has posting rights in the private delivery chat (`TELEGRAM_DELIVERY_CHAT_ID`), so delivery and revision file relays can post.
- Stars payments are enabled for the bot in BotFather, so deposit, final payment, and revision fee invoices can be paid.
- Destination-chat messages referenced by Deliverable metadata are never deleted. Telegram destination-chat messages are the durable file store; Telegram file bytes are not backed up by the system.

### Single-VPS recovery model

Version 1 runs one Docker Compose stack (`app`, `db`, `caddy`) on a single VPS. PostgreSQL holds the system of record and is backed up off-volume by `ops/backup.sh`; recovery follows the backup and restore procedure in the Backups and Restore sections above (restore secrets as `.env`, stop `app`, restore the dump into a fresh database with `pg_restore`, apply migrations if needed, start `app`, and verify login, webhook secret validation, and a dashboard list). Telegram destination-chat messages remain the file store for Deliverables and are never deleted. RPO is at most 24 hours and RTO is under 1 hour for a small shop.

Keep logs and diagnostics redacted: the application emits structured JSON logs and redacts secrets and personal data, and operators must review only redacted output and never paste unredacted secrets or personal data into tickets, chats, or notes.

### Release flow

1. Back up PostgreSQL before upgrading by running `ops/backup.sh`, and confirm the new backup with `ops/check-backup.sh`. Backups are custom-format `pg_dump` dumps written outside the `pgdata` volume.
2. Keep the previous app image for rollback, for example by tagging it before building:

   ```sh
   docker image tag open-science-app:latest open-science-app:previous
   ```

   Alternatively record the current image ID from `docker compose images app`.
3. Build the new image with `docker compose build app`.
4. Run forward-only migrations as a one-off step:

   ```sh
   docker compose run --rm app node dist/ops/migrate.js
   ```

   Migrations do not run per request; check that the command exits successfully and reports the applied count.
5. Recreate the `app` service:

   ```sh
   docker compose up -d --force-recreate app
   ```

6. Run release smoke checks. Release smoke checks remain manual verification:
   - Confirm the Manager login page returns HTTP 200:

     ```sh
     curl -fsS https://manager.example.com/manager/login
     ```

   - Confirm Telegram webhook info using the Telegram `getWebhookInfo` API with the bot token from `.env`: the URL is `https://manager.example.com/telegram/webhook`, allowed updates include message, callback_query, and pre_checkout_query, and `last_error_message` is absent.
   - Confirm one scheduler job tick completes cleanly: wait at least `SCHEDULER_INTERVAL_MS` (default 5 seconds), check redacted `docker compose logs app` for scheduler activity without `scheduler_job_failed`, and confirm the daily `maintenance.cleanup` job row exists in `jobs`.
   - Confirm all containers report healthy with `docker compose ps`, as described in Deployment smoke checks.

### Rollback

1. To roll back to the previous app image when the schema remains compatible, retag or restore the previous image and recreate `app` without rebuilding:

   ```sh
   docker image tag open-science-app:previous open-science-app:latest
   docker compose up -d --force-recreate --no-build app
   ```

   If the recorded image ID differs, restore that image ID instead and recreate `app`.
2. If a migration is incompatible (breaking) with the previous image, follow the Restore procedure above to restore the backup/dump into a fresh database (using `pg_restore`), apply migrations only if needed, and start the previous image. Then rerun the release smoke checks above.
3. Verify the previous release with the Manager login page, Telegram webhook info, and one scheduler job tick before closing the incident.

### Daily operations

Run these checks once a day:

1. **Backup freshness:** run `ops/check-backup.sh`; it fails when no backup exists or the newest dump is older than 24 hours. Investigate and run `ops/backup.sh` if the check fails.
2. **Container health:** run `docker compose ps` and confirm all containers are healthy (running health checks report healthy); restart an unhealthy service and review its redacted logs.
3. **Redacted log review:** review the last 24 hours of `docker compose logs --since 24h app`. Look for failed jobs (`status = 'failed'` in `jobs`) and webhook 5xx responses, especially any burst of failures. Logs are structured JSON and keep secrets and personal data redacted; never paste unredacted secrets or personal data into tickets or chats.
4. **Manager daily inbox:** open `https://manager.example.com/manager/orders` and `https://manager.example.com/manager/revisions` and work the overdue Orders and overdue Revision Requests. The dashboard's overdue Orders and Revision Requests are the Manager's daily inbox. There are no Manager Telegram event alerts, so daily operations depend on the dashboard rather than Telegram notifications.

### Incident actions

- **Send a Manager login link:** open `/manager/login` and submit `POST /manager/login/request` (the "ارسال لینک ورود" button) to send a Manager login link to the Manager chat. If delivery fails, confirm the Manager has pressed Start in the bot chat and the bot token is valid.
- **Inspect failed jobs:** inspect failed jobs with their `last_error` via redacted logs or SQL. For example, query the jobs table with:

  ```sql
  SELECT id, kind, dedupe_key, status, attempts, max_attempts, run_at, locked_until, last_error, updated_at
  FROM jobs
  WHERE status IN ('failed', 'pending')
  ORDER BY updated_at DESC
  LIMIT 20;
  ```

  Review only redacted output and avoid selecting payloads containing personal data. See Scheduling in `dev/system-design.md` for retry limits and dedupe keys; permanent failures remain `failed` with their `last_error`.
- **Re-send payment messages:** from the Customer bot, the Customer can open the Order and use the deposit or final payment action (`order:deposit` or `order:final`) to re-send payment messages for that Order.
- **Re-send the current Deliverable:** from the Customer bot, the Customer can open the delivered Order and use the files action (`order:files`) to re-send the current Deliverable from the Customer bot.
- **Re-upload a corrected Deliverable version:** on the Manager dashboard Order detail page, use the package upload form (`POST /manager/orders/<orderId>/deliverable`, multipart field `package`, ZIP up to 50 MB) to re-upload a corrected Deliverable version. This creates a new Deliverable version; never delete destination-chat messages.
- **Explicit refund:** issue an explicit refund from the Payment view on the Manager dashboard Order detail page by submitting the refund action (`POST /manager/payments/<paymentId>/refund`). Refunds are full-amount and recorded on the same Payment; there is no automatic refund.
- **Rotate the bot token and webhook secret together:** update `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` together in `.env` (both are backed up separately in the secrets file only), recreate the `app` service with `docker compose up -d --force-recreate app`, and re-register the Telegram webhook immediately:

  ```sh
  docker compose run --rm app node dist/ops/set-webhook.js
  ```

  The re-registration command sets the webhook URL, the new secret token, and the allowed updates. Confirm `getWebhookInfo` afterward and never paste the token or secret into logs.
- **Revoke dashboard sessions:** to revoke all dashboard sessions, delete the session rows from `manager_sessions` and have the Manager log in again:

  ```sh
  docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DELETE FROM manager_sessions;"
  ```

  Deleting session rows invalidates every existing dashboard session immediately; logout in the dashboard only revokes the presented session.
