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
