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
