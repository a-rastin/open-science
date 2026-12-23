---
name: ticket-05
---

# 05: Forward-only migrations and one-off Telegram webhook registration commands

**What to build:** Schema migrations are forward-only SQL checked into the repository, covering the persistent tables and constraints defined by earlier specifications, and are applied only by a one-off release command that connects with `DATABASE_URL`, applies each unapplied migration once in repository order, and records applied migrations; it never runs automatically on boot or per request and exits non-zero without partial application on failure. A second one-off command calls Telegram's webhook registration for `${DASHBOARD_BASE_URL}/telegram/webhook` with `secret_token` set to `TELEGRAM_WEBHOOK_SECRET` and allowed updates exactly `message`, `callback_query`, and `pre_checkout_query`; it reads secrets only from the environment, never prints them, and exits non-zero on failure. Both commands are available in the application image as built production scripts. Automated tests exercise migration ordering and idempotent application through a fake migration target and webhook request shape through a fake Telegram HTTP boundary, with no PostgreSQL or Docker integration suite; real-database application is verified by the release smoke check.

**Blocked by:** Ticket 01 (Complete configuration contract, `.env.example`, and fail-fast validation)

**Status:** ready-for-agent

- [ ] Forward-only SQL migrations are checked into the repository and applied once in order by a one-off command that records applied migrations and never runs during boot or requests.
- [ ] The one-off webhook command registers `${DASHBOARD_BASE_URL}/telegram/webhook` with the configured secret token and allowed updates `message`, `callback_query`, `pre_checkout_query`.
- [ ] Command failures exit non-zero without partial migration application or leaked secrets.
- [ ] Tests with fake migration and Telegram HTTP seams verify ordering, idempotence, webhook payload, and failure behavior; real-database checks are manual release smoke steps.
