---
name: ticket-01
---

# 01: Complete configuration contract, `.env.example`, and fail-fast validation

**What to build:** The operator configures a deployment from one documented environment contract. The app reads configuration once at boot and fails fast with a clear error naming any missing or malformed required variable. The contract covers `NODE_ENV`, `PORT`, `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_MANAGER_CHAT_ID`, `TELEGRAM_DELIVERY_CHAT_ID`, `DASHBOARD_BASE_URL`, `SUPPORT_USERNAME`, `SUPPORT_EMAIL`, `CHANNEL_URL`, `TEMP_DIR`, and `LOG_LEVEL`, with defaults `SCHEDULER_INTERVAL_MS=5000`, `LOGIN_CHALLENGE_TTL_SECONDS=600`, and `SESSION_TTL_SECONDS=604800`. Numeric settings require positive whole integers, `DASHBOARD_BASE_URL` must be a valid `http` or `https` URL, and validation failures name the variable without echoing its value or any secret. Secrets come only from the environment and are never stored in business tables, written to logs, or committed. A committed `.env.example` documents every variable, whether it is required or defaulted, its default, and its purpose with placeholder secret values. Tests at the configuration parsing seam verify missing required variables, default values, invalid numeric and URL values, and that validation errors never echo bot tokens, webhook secrets, or database credentials.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Configuration parsing exposes the complete environment contract with the specified defaults, positive-integer validation, and `http`/`https` URL validation.
- [ ] Missing or malformed values fail at boot with an error identifying the variable and never echoing secret values.
- [ ] `.env.example` documents every variable and default with placeholder secrets and no real credentials.
- [ ] Tests at the configuration seam cover required-variable failures, defaults, numeric/URL validation, and secret non-echo.
