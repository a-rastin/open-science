---
name: ticket-06
---

# 06: Single-VPS Docker Compose stack with app image, PostgreSQL, and Caddy

**What to build:** The version 1 deployment is one Compose stack with three services. The `app` image is a multi-stage build on `node:24-bookworm-slim` that compiles TypeScript and runs the compiled server entry point with production dependencies only; it listens on the internal port, is not published to the host, uses an ephemeral temporary directory, and has no durable host volume. `db` uses `postgres:17-alpine` with the `pgdata` named volume, a `pg_isready` health check, and no published port. `caddy` uses `caddy:2` with a Caddyfile that obtains TLS automatically for the configured domain and reverse-proxies only to the app, publishes only ports 80 and 443, keeps `caddy_data` and `caddy_config` volumes, and probes the Manager login page for health. The app container health check probes the Manager login page without adding a public health route, and the app waits for a healthy database. Docker logging uses the JSON-file driver with `max-size` and `max-file` rotation. Configuration comes from an uncommitted `.env` matching `.env.example`. The stack validates with `docker compose config` and is verified by the documented release smoke checks (HTTPS login page reachable, only 80/443 exposed publicly).

**Blocked by:** Ticket 01 (Complete configuration contract, `.env.example`, and fail-fast validation), Ticket 02 (Structured JSON logging with secret and personal-data redaction), Ticket 04 (Startup temporary-file cleanup, scheduler recovery, and graceful shutdown), and Ticket 05 (Forward-only migrations and one-off Telegram webhook registration commands)

**Status:** ready-for-agent

- [ ] Multi-stage `node:24-bookworm-slim` app image runs the compiled server with production dependencies and no build tooling in the runtime image.
- [ ] Compose defines `app`, `db`, and `caddy` with only ports 80/443 published, app and PostgreSQL on the internal network, and `pgdata` plus Caddy state named volumes.
- [ ] PostgreSQL uses `pg_isready` health checking; app waits for healthy database; app and Caddy health checks probe the Manager login page without a public health route.
- [ ] App has an ephemeral `TEMP_DIR` and no durable host volume; Docker logs use JSON-file rotation limits; `.env` is documented and not committed.
- [ ] `docker compose config` validates and the documented smoke check confirms HTTPS login reachability and no public database/app port.
