---
name: ticket-02
---

# 02: Structured JSON logging with secret and personal-data redaction

**What to build:** The application emits structured JSON logs on stdout at the configured `LOG_LEVEL`, with stable correlation fields such as time, level, module, operation or event, request or job identifier, and error code. A shared redaction rule removes Telegram bot tokens, the webhook secret, database credentials, customer phone numbers, Order Titles, Revision Request text, raw Telegram update bodies, and authentication tokens or session values from both messages and metadata. Webhook handling, dashboard actions, job execution, payment anomalies, and maintenance cleanup use the same logger; no raw update body, phone number, Title, or revision content is written to logs, while errors retain enough operation context for diagnosis. Tests pass sensitive values through the logger and representative failure/anomaly events and assert that values are redacted, log lines parse as JSON, and request/job correlation fields are present.

**Blocked by:** Ticket 01 (Complete configuration contract, `.env.example`, and fail-fast validation)

**Status:** ready-for-agent

- [ ] A shared structured JSON logger honors `LOG_LEVEL` and emits parseable JSON with correlation fields for requests and jobs.
- [ ] Logs redact bot token, webhook secret, database credentials, phone numbers, Titles, Revision text, raw update bodies, and session/auth tokens from messages and metadata.
- [ ] Webhook, dashboard, job, payment-anomaly, and maintenance paths emit diagnostics without raw personal data or secrets.
- [ ] Tests verify redaction, JSON structure, and correlation fields for representative events.
