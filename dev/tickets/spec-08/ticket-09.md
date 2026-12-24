---
name: ticket-09
---

# 09: Rehearse concurrent publication and recovery before reopening writes

**What to build:** Give the operator a repeatable release check that protects publication history and Customer obligations across the upgrade, restart and restore.

**Blocked by:** [Ticket 03](ticket-03.md), [Ticket 08](ticket-08.md)

**Status:** ready-for-agent

- [ ] Extend the release runbook with prerequisites, verified ordinary XTR bounds and Telegram source beside the adapter, backup, writer shutdown, one-off migration, failure stop conditions and compatible rollback. Use a disposable PostgreSQL copy for manual checks, not an automated SQL suite.
- [ ] Rehearse Ticket 01’s good and inconsistent legacy cases. Check fresh offers replace legacy Rush buttons. In competing sessions hold binding through a save, then reverse lock acquisition. Verify each binding and first fee assessment sees a single committed version and no mixed amounts.
- [ ] Race two saves and replay the earlier UUID. Verify last commit wins, replay identifies the original publication without moving the pointer, and existing quotes and fees remain unchanged.
- [ ] Restart and restore a backup containing Manager changes. Before reopening writes verify the singleton pointer, complete history, frozen references, splits, fees and pending invoice recovery without reseeding. Document expected results and how to halt and restore if checks fail.
