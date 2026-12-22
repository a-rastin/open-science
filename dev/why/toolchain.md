---
name: toolchain.md
---

# Toolchain

## Repository uses npm while the design names pnpm

**Id:** 9e47bf37-e8d8-4635-86ea-3e0d7088f3c9
**Type:** constraint
**Status:** open
**Evidence:** unknown
**Source:** dev/system-design.md DS1; `package.json` and `package-lock.json`; commit 1ca711c
**Revisit when:** the toolchain is pinned for a later specification, or DS1 is amended

DS1 fixes "TypeScript (strict) on Node.js 24 LTS, pnpm, Vitest", but the repository carries
`package-lock.json`, has no `pnpm-lock.yaml`, and its scripts are run through npm.

**Reason:** unknown. The lockfile arrived with the first implementation commit, and no source says
whether npm was a deliberate environment constraint or an unchosen default.

**Alternative:** pnpm as written in DS1 — not followed, reason unknown.

**Conflict left open:** AGENTS.md ranks the system design above existing tests and code, so a strict
reading says the lockfile should move to pnpm. Nothing here decides that; both records stay as they
are until someone confirms which one is authoritative.
