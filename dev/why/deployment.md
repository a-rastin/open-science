---
name: deployment.md
---

# Deployment

## Production build emits CommonJS with a dist package marker for compiled entry points

**Id:** 9a021939-bc21-4c57-ac0e-ad3adce13bb0
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/system-design.md DS1; `tsconfig.json`, `tsconfig.build.json`, `package.json` (`build`); `src/ops/migrate.ts` (`DEFAULT_MIGRATIONS_DIR`); `Dockerfile`; `README.md`; tests/tdd/spec-07-ticket-06-test-01.ts; commit 834b964
**Revisit when:** source imports gain explicit extensions, production switches to ESM output, or migration assets stop being discovered relative to compiled output

`tsconfig.json` stays ESM-oriented (`module: ESNext`, `moduleResolution: bundler`,
`verbatimModuleSyntax: true`, `noEmit: true`). The `build` script runs
`tsc -p tsconfig.build.json`, which overrides to `module: commonjs`,
`moduleResolution: node`, `verbatimModuleSyntax: false`, and `outDir: dist`, then
writes `dist/package.json` containing `{"type":"commonjs"}` because the root
`package.json` declares `"type":"module"`. The Dockerfile copies `dist` and also copies
`src/db/migrations` to `dist/db/migrations` (the TypeScript compiler emits no SQL), then
runs `node dist/app/server.js`; the documented one-off commands run
`node dist/ops/migrate.js` and `node dist/ops/set-webhook.js` from the same image.
`DEFAULT_MIGRATIONS_DIR` in `src/ops/migrate.ts` uses
`join(__dirname, "../db/migrations")` when `__dirname` is a string (the compiled CommonJS
image) and `join(process.cwd(), "src/db/migrations")` otherwise (raw TypeScript under
Vitest). The previous implementation used
`fileURLToPath(new URL("../db/migrations/", import.meta.url))`.

**Reason:** inferred. Source modules use extensionless relative imports
(`./config`, `../modules/.../index`) that stock Node ESM does not resolve without
explicit `.js` specifiers, and the migration command needs a path relative to its compiled
location. Emitting CommonJS lets the slim runtime image run the compiled server and one-off
commands directly with unchanged source imports and `__dirname`; the sidecar
`dist/package.json` overrides the root package's module type for files under `dist`. The
working-directory fallback keeps the existing Vitest runs against raw source working where
`__dirname` is absent. Copying the migrations directory is required because `tsc` does
not copy `.sql` files and the compiled migration command's default path points at
`dist/db/migrations`.

**Rejected alternative:** keep the source ESM settings for the production build and rewrite
relative imports with `.js` extensions and migration lookup with `import.meta.url`. Not
chosen; inferred reason is avoiding a repository-wide import rewrite and keeping the compiled
and test execution paths aligned. Emitting CommonJS without the `dist/package.json` marker
was also not viable because the root `"type":"module"` would make Node parse the emitted
files as ESM.

## Container health checks probe the Manager login page without a public health route

**Id:** acf46d6e-1ae1-4877-af7a-c54f89d6f565
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user story 10 and Implementation Decisions ("Stack and artifacts"); dev/system-design.md §11.1; dev/tickets/spec-07/ticket-06.md; `compose.yaml` (`app.healthcheck`, `caddy.healthcheck`, `db.healthcheck`, `app.depends_on`); `Dockerfile`; tests/tdd/spec-07-ticket-06-test-03.ts; commit 834b964
**Revisit when:** a dedicated liveness or readiness endpoint is added, the app base image gains an HTTP client, or the login page stops being reachable without authentication or database state

The `app` health check runs an inline Node fetch against
`http://127.0.0.1:3000/manager/login` and exits non-zero unless the response is ok. The
`caddy` health check runs `wget -q --spider http://app:3000/manager/login`; the
`db` health check runs `pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB`, and `app`
waits for `db` with `condition: service_healthy`. No `/health` route exists:
ticket-06 test-03 asserts `/manager/login` returns 200 while `/health` returns 404, and
that neither health check targets `/health` or `/healthz`.

**Reason:** the confirmed part is that spec-07 user story 10 and the ticket require a
container health check probing the Manager login page without adding a public health route, so
the already-public login page is reused as the readiness target instead of adding an
unauthenticated endpoint to the public surface. The app image is
`node:24-bookworm-slim` and the Dockerfile installs no curl or wget, so using Node's
built-in `fetch` avoids adding an HTTP client to the runtime image; `caddy:2` provides
`wget`, which lets its probe check reachability of the app service over the internal
network (both tool choices inferred from the images and Dockerfile). The login-page choice
also confirms the app serves HTTP without exposing an operational route to the internet.

**Rejected alternative:** add a public `/health` route for container probes. Explicitly
excluded by spec-07 user story 10, the ticket, and ticket-06 test-03's 404 assertion.
Installing curl or wget in the app runtime image to mirror Caddy's probe was not chosen;
inferred reason is keeping the runtime image free of extra packages when Node already ships
`fetch`.

## Only Caddy publishes ports while app and database stay on an internal network

**Id:** e90942bb-f2b5-4d45-b94d-10dc6b64225a
**Type:** decision
**Status:** active
**Evidence:** confirmed
**Source:** dev/specs/spec-07.md user stories 7 and 8 and Implementation Decisions ("Stack and artifacts"); dev/system-design.md DS7, §7, §11.1; dev/tickets/spec-07/ticket-06.md; `compose.yaml` (`services.app.expose`, `services.caddy.ports`, `networks`); `Caddyfile`; tests/tdd/spec-07-ticket-06-test-02.ts, tests/tdd/spec-07-ticket-06-test-04.ts; commit 834b964
**Revisit when:** another service must be publicly reachable, TLS terminates elsewhere, or the app or database must be reached from outside the Compose host

Compose defines `edge` and `internal: true` networks. `app` joins only `internal`
and exposes port 3000 without publishing it; `db` joins only `internal` and publishes
no port; `caddy` joins both `edge` and `internal` and publishes only host ports 80 and
443. The Caddyfile reverse-proxies only to `app:3000`. Ticket-06 test-02 validates with
`docker compose config` that only 80 and 443 are published, app and db use only internal
networks, and Caddy shares the app's internal network; test-04 restricts every
`reverse_proxy` target to `app:3000`.

**Reason:** the TLS reverse proxy is the only public entry point. Keeping the app and
database off published ports and on an internal network makes the database and internal
application port unreachable from the internet, while Caddy's membership in the internal
network lets it resolve and proxy to `app:3000` and its edge network/published ports let it
serve the domain. The spec states this isolation directly as the reason for exposing only
80/443.

**Rejected alternative:** publish the app port or attach the database to the edge network.
Rejected because it would bypass the TLS edge and expose the internal app port or database
outside the host, contradicting user story 8. Proxying to the database or another target was
likewise excluded by the single `app:3000` Caddy target.

## Only PostgreSQL data and Caddy state are durable; app temporary storage is ephemeral

**Id:** 586c6dfa-16e2-42fb-9dcf-7a34644adb91
**Type:** decision
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user stories 9, 11, 12, 28, and 32 and Implementation Decisions ("Stack and artifacts", "Backup and restore"); dev/system-design.md §5, §7, §11.1; dev/tickets/spec-07/ticket-06.md; `compose.yaml` (`volumes`, app mounts, `env_file`); `.env.example` (`TEMP_DIR`); `README.md`; tests/tdd/spec-07-ticket-06-test-02.ts; commit 834b964
**Revisit when:** durable local file storage is introduced, file bytes leave Telegram, or backups move off the host

The only named volumes are `pgdata` mounted at PostgreSQL's data directory,
`caddy_data` at `/data`, and `caddy_config` at `/config`. `app` has no bind mount or
named volume; its `TEMP_DIR` is configured from `.env` (the example uses
`/tmp/open-science`), so temporary upload bytes live in the container's ephemeral layer.
Ticket-06 test-02 asserts the exact volume set, the database and Caddy mount targets, and
that `app` has no durable volume mounts. The README documents that PostgreSQL data lives in
`pgdata`, Caddy state in `caddy_data` and `caddy_config`, and app temporary storage is
ephemeral.

**Reason:** the confirmed parts are that PostgreSQL is the system of record and must survive
container recreation in its own container, and that temporary upload files are transient
relay buffers while Telegram destination-chat messages are the durable file store and are
never deleted. Giving the app a durable volume would leave file bytes on the VPS, requiring
separate backup and cleanup and contradicting the stated rule that file bytes never live
durably on the VPS; ephemeral storage lets container recreation discard temp data and
startup cleanup remove stale files. That `caddy_data` and `caddy_config` retain
automatic-TLS certificates and Caddy configuration across restarts is inferred from the
volume names and the specification's "state volumes" wording.

**Rejected alternative:** mount a bind or named volume for app uploads or temporary files.
Rejected because it would retain file bytes on the VPS outside PostgreSQL and Telegram,
violating the information-ownership and backup model; publishing PostgreSQL without its own
volume was likewise excluded by user story 9's persistence requirement.

## PostgreSQL credentials are duplicated between DATABASE_URL and POSTGRES_* in .env

**Id:** 69d976c8-6c5a-4cb2-a0a2-d816201e4e38
**Type:** constraint
**Status:** active
**Evidence:** inferred
**Source:** dev/specs/spec-07.md user stories 1, 4, and 9; dev/tickets/spec-07/ticket-06.md; `.env.example`; `compose.yaml` (`services.db.environment`, `services.app.env_file`); `README.md`; tests/tdd/spec-07-ticket-06-test-02.ts, tests/tdd/spec-07-ticket-06-test-05.ts; commit 834b964
**Revisit when:** Compose builds DATABASE_URL from the PostgreSQL variables, the app stops reading DATABASE_URL directly, or a secret-file mechanism replaces `.env`

`.env.example` declares both `DATABASE_URL`, whose host is the Compose service name
`db`, and `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB`. Compose passes
the full `.env` to the app via `env_file` and interpolates the `POSTGRES_` variables
into the `db` service's environment; the example comments state that
`POSTGRES_PASSWORD` must match the password in `DATABASE_URL`. Ticket-06 test-02 requires
the app environment to include every key in `.env.example`, and test-05 keeps `.env`
untracked and key-aligned with `.env.example`.

**Reason:** inferred. The official `postgres` image creates its user, password, and
database only from `POSTGRES_*`, while the application's existing validated configuration
contract reads a single `DATABASE_URL`. With `env_file: .env` passing literal values to
the app and Compose interpolating the database service's variables, both representations
must exist in the single uncommitted `.env`; the app therefore receives the
`POSTGRES_*` keys too, and changing the password in one place without the other breaks
database connectivity. Keeping the real `.env` uncommitted follows the secrets-stay-in-
environment rule.

**Rejected alternative:** pass a Compose-constructed `DATABASE_URL` to the app instead of
duplicating credentials in `.env`, or keep `POSTGRES_*` out of the app environment. Not
chosen; inferred reason is that `.env` is passed wholesale by `env_file` and the app
already validates one `DATABASE_URL`, while Compose would have to assemble the URL from
parts and keep it aligned with the database container's variables.
