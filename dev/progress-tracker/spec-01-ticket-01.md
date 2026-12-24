---
name: spec-01-ticket-01
---

# Spec - 01 - Ticket - 01

## 2026-12-24 — Telegram contact recognition (`9f7e32b`)

Telegram sometimes sends a shared contact’s full international number without the leading `+`. The parser now restores the prefix before validation so both formats identify the same Customer. The shared normalizer still requires `+` for other inputs.

The [regression test](../../tests/tdd/spec-01-ticket-01-test-02.ts) failed before the fix and passed afterward. It also covers rejection of local and malformed numbers. All 731 tests and TypeScript checks passed. Live Telegram verification was not performed.
