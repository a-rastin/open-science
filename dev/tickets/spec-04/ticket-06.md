---
name: ticket-06
---

# 06: Replacement upload while Awaiting Final Payment and version history

What to build: The Manager upload form remains available while an Order is Awaiting Final Payment. A valid replacement `proposal.zip` appends the next append-only Deliverable version (maximum existing version + 1) with delivered time null, preserving all older versions, without changing Order state, Deadline, or sending another ready notice. Failed or oversized replacements insert no version and delete temporary bytes; stale uploads for Orders in any other state are rejected with `INVALID_STATE_TRANSITION` and a Persian explanation with no side effects. Unique Order/version and unique Revision Request association constraints protect concurrent uploads from ambiguous numbering. The current version is the maximum version; the latest unreleased version is the one Final Payment releases, and package delivery sends that version's stored Telegram reference. Delivered timestamps are set only when a version is released; first released Deliverable time is the earliest delivered timestamp across the Order's versions, so later released versions never move that anchor.

**Blocked by:** Ticket 01 (Manager package upload, validation, Telegram relay, and first Deliverable version), Ticket 04 (Idempotent Final Payment settlement and atomic Deliverable release), and Ticket 05 (Package delivery job and Customer file resend)

**Status:** ready-for-agent

- [ ] A valid replacement upload while Awaiting Final Payment appends version max + 1 with delivered time null, preserves older versions, and changes no Order state, Deadline, or ready notice.
- [ ] Invalid or oversized replacement uploads leave no version and clean temporary bytes; stale uploads outside In Progress and Awaiting Final Payment fail with `INVALID_STATE_TRANSITION` and Persian copy without side effects.
- [ ] Append-only unique Order/version and unique Revision Request association constraints plus guarded transactions prevent concurrent uploads from creating ambiguous numbering.
- [ ] Final Payment settlement marks the latest unreleased version delivered and delivery sends that version's stored Telegram reference, while older versions remain preserved.
- [ ] Deliverables exposes the current version as the maximum version and first released Deliverable time as the minimum delivered timestamp across versions, so a later released version never moves the anchor.
- [ ] Tests with fakes cover replacement numbering, no state or notice change, failed/oversize cleanup, unique constraint concurrency rollback, latest-version release and delivery, preserved history, first delivered time minimum, and stale upload rejection.
