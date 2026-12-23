---
name: ticket-06
---

# 06: Revision fulfilment upload, new Deliverable version, and return to Delivered

What to build: The Manager can upload a revised `proposal.zip` on an In Revision Order through the existing multipart deliverable upload form with Manager session and CSRF protection, enforcing the same package validation, 50 MB limit, serialized temporary streaming, Telegram relay to the destination chat, temp cleanup, and metadata rules as the first Deliverable, with no durable raw package bytes on the VPS. In one UnitOfWork transaction the application operation requires a Confirmed Revision Request for the Order and an In Revision Order, registers a new append-only Deliverable version numbered current maximum plus one with the Revision Request reference, marks that version delivered at fulfilment time, marks the request Fulfilled with fulfilment time, moves the Order In Revision → Delivered through the guarded transition, and enqueues the package send job for the new version to the Customer's Telegram chat. Old Deliverable versions remain stored and unchanged, the first released Deliverable time remains the earliest delivered timestamp so the Revision Window anchor never moves, and the success response redirects with a Persian flash while validation, relay, or guard failures re-render Persian errors with no version or state change. An upload without a Confirmed Revision Request or on an Order that is not In Revision is rejected with `INVALID_STATE_TRANSITION` or `REVISION_NOT_EDITABLE` and Persian copy creating no Deliverable version, and any failure rolls back the version, request, Order, and job together.

**Blocked by:** Ticket 05 (Manager revisions queue, confirmation with free or fee path, Order In Revision, and deadline scheduling)

**Status:** ready-for-agent

- [ ] A revised `proposal.zip` upload from an In Revision Order requires Manager session and CSRF, reuses the same validation, 50 MB limit, serialization, relay, cleanup, and metadata rules, and stores no raw package bytes durably.
- [ ] Successful fulfilment in one transaction registers append-only version max + 1 referencing the Confirmed Revision Request, marks it delivered, marks the request Fulfilled with `fulfilled_at`, moves Order In Revision → Delivered, and enqueues the package send job for the new version.
- [ ] Old Deliverable versions remain intact and the first released Deliverable time stays the minimum delivered timestamp, so the Revision Window anchor never moves after fulfilment.
- [ ] Uploads without a Confirmed request or on a non-In-Revision Order fail with the guarded domain error and Persian copy, create no version, and failures roll back all version, request, Order, and job changes.
- [ ] Validation, relay, and guard failures show Persian errors without state changes, successful posts redirect 303 with a Persian flash, and stale uploads receive Persian explanations.
- [ ] Tests with fakes cover new version numbering and Revision Request link, delivered marking, request fulfilment, Order return to Delivered, package send enqueue, old version retention, first delivered time unchanged, rollback, and illegal or stale upload rejection.
