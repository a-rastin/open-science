---
name: ticket-02
---

# 02: Publish independent rates and availability together

**What to build:** Let the Manager change just PhD or pause all intake in one validated dashboard save.

**Blocked by:** [Ticket 01](ticket-01.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Require authentication and exactly one `csrf_token`, `form_id` UUID, each [spec-09 prefix](../../specs/spec-09.md) with `_base` and `_enabled`, `rush_surcharge` and `revision_fee`. Require explicit `0`/`1` radios. Reject omissions, duplicates and unexpected fields. Derive the actor from the session.
- [ ] Use numeric keyboards for text amounts. Normalize ungrouped ASCII, Persian and Arabic-Indic digits including mixed scripts. Reject empty amounts, signs, separators, fractions, exponents, unsafe integers and storage or addition overflow.
- [ ] Require positive even bases, nonnegative even surcharge and positive integer fee. Accept zero surcharge and odd fee. For every Degree including disabled ones test `base / 2`, `(base + surcharge) / 2` and the entire fee at and just outside both inclusive ordinary XTR invoice limits. Do not cap the Order total as one invoice.
- [ ] Invalid pricing shows Persian field errors. Failed validation, authentication, CSRF or transaction leaves history and pointer unchanged. A valid fresh save atomically appends all twelve values with Manager, time and form UUID and advances the pointer.
- [ ] Change only PhD and reload: professional study still costs 800. Save all disabled and verify a prominent pause in the editor and explicit disabled states in history.
