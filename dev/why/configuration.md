---
name: configuration.md
---

# Configuration

## `LOG_LEVEL` is required even though spec-07 user story 3 promises a default

**Id:** f13154fd-f11a-4c28-a6fa-39f21521c5f4
**Type:** constraint
**Status:** open
**Evidence:** unknown
**Source:** dev/specs/spec-07.md user story 3 and Implementation Decisions ("Configuration"); dev/system-design.md §2.1; dev/tickets/spec-07/ticket-01.md; `src/app/config.ts` (`parseConfig`); `.env.example`; tests/tdd/spec-07-ticket-01-test-01.ts, tests/tdd/spec-07-ticket-01-test-02.ts
**Revisit when:** a default log level is specified, or spec-07 user story 3 is amended

`LOG_LEVEL` is mandatory in `parseConfig`, `.env.example`, and the ticket-01 contract tests:
a missing or blank value fails boot. Spec-07 user story 3 names log level among the settings
that have configuration defaults, while the same spec's Implementation Decisions and system
design §2.1 give defaults only for scheduler interval, login challenge TTL, and session TTL,
leaving `LOG_LEVEL` without one.

**Reason:** unknown. No source records whether a default was considered and dropped or whether
the user story is stale.

**Alternative:** default `LOG_LEVEL` when unset, as spec-07 user story 3 describes. Not
implemented; whether it should be is unresolved.

**Conflict left open:** the ticket-01 contract tests and existing `parseConfig` treat
`LOG_LEVEL` as required, while spec-07 user story 3 lists it among the settings with defaults.
Both records stay as they are until someone confirms which is authoritative.
