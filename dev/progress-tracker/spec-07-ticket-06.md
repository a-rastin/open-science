---
name: spec-07-ticket-06
---

# Spec - 07 - Ticket - 06

Single-VPS Docker Compose stack with app image, PostgreSQL, and Caddy.
Status: complete; every acceptance criterion in the ticket is covered by tests.

## Delivered

- **Multi-stage application image** (`Dockerfile`, `tsconfig.build.json`,
  `package.json`): builds TypeScript with `npm ci` and `npm run build` on
  `node:24-bookworm-slim`, while the runtime stage installs production
  dependencies only, copies `dist` and `src/db/migrations`, exposes port 3000,
  and runs `node dist/app/server.js`. The `build` script compiles through
  `tsconfig.build.json` as CommonJS into `dist` and writes a
  `dist/package.json` module marker; `src/ops/migrate.ts` resolves the
  default migrations directory from `__dirname` in the compiled image with a
  working-directory fallback under Vitest. `.dockerignore` excludes
  `node_modules`, `.git`, `.openidea`, `.env`, `dev`, `tests`, and
  `coverage`.
- **Compose topology** (`compose.yaml`): defines exactly `app`, `db`
  (`postgres:17-alpine`), and `caddy` (`caddy:2`). Only Caddy publishes host
  ports 80 and 443; `app` exposes 3000 and joins only the internal network,
  `db` publishes no port and joins only the internal network, and `caddy` joins
  both the edge and internal networks. Named volumes are `pgdata` for PostgreSQL
  and `caddy_data` and `caddy_config` for Caddy; `app` has no durable host or
  named volume, receives `.env` via `env_file`, and keeps its `TEMP_DIR`
  ephemeral under `/tmp`. All services use JSON-file logging with
  `max-size: "10m"` and `max-file: "3"`.
- **Health checks and startup ordering** (`compose.yaml`): `db` probes
  `pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB`; `app` waits for
  `db` with `condition: service_healthy`; `app` and `caddy` probe the
  Manager login page at `/manager/login` through Node `fetch` and `wget`
  respectively, with no public `/health` route added.
- **Caddy, configuration, and operator docs** (`Caddyfile`, `.env.example`,
  `.gitignore`, `README.md`): Caddy serves the configured domain with automatic
  HTTPS and reverse-proxies only to `app:3000`. `.env.example` points
  `DATABASE_URL` at the Compose `db` host and adds required
  `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` values. `.gitignore`
  ignores `.env` and `dist/`. `README.md` documents configuration, migration
  and webhook commands, volume ownership, and smoke checks for the HTTPS login
  page, public port 80/443 exposure, and healthy containers.
- **Tests** (`tests/tdd/spec-07-ticket-06-harness.ts` and
  `tests/tdd/spec-07-ticket-06-test-01..05.ts`): parse the Dockerfile, Compose
  configuration through `docker compose config`, Caddyfile, `.env.example`,
  repository ignore state, and operator docs to cover the multi-stage production
  image, service and network topology, published ports, volume ownership,
  health-check targets and absence of public `/health` while `/manager/login`
  returns 200, startup ordering, JSON-file log rotation, automatic TLS target,
  `.env` being untracked and key-aligned with `.env.example`, and documented
  smoke checks.

## Verification

- `npx vitest run tests/tdd/spec-07-ticket-06-test-*.ts` — 5 test files, 14
  tests pass.
- Full TDD suite: 144 test files, 702 tests pass.
- `npm run build` and `npm run typecheck` — succeeded.
- `docker compose config -q` — succeeded.
- Docker daemon build and `docker compose up` could not run because access to
  the Docker socket was permission denied; live HTTPS reachability and port
  exposure smoke checks remain a manual release check.
- `.env` exists locally as untracked and gitignored, matching
  `.env.example`.

## Notes

- `dev/why/deployment.md` (indexed in `dev/why/index.md`) records the
  CommonJS production build and migration path decisions, login-page health
  probes, public-port and volume boundaries, and the duplicated PostgreSQL
  credentials between `DATABASE_URL` and `POSTGRES_*`.
- Commits: `cd6308d` (red tests), `834b964` (implementation), and `2ff192e`
  (rationale).
