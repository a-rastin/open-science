---
name: ticket-03
---

# 03: Retry a save without undoing a later pause

**What to build:** Let the Manager recover a lost response while still permitting deliberate saves from older tabs.

**Blocked by:** [Ticket 02](ticket-02.md)

**Status:** ready-for-agent

- [ ] Start red in TypeScript/Vitest through the dashboard with in-memory fakes. Assert visible results and persisted decisions, not internal calls.
- [ ] Publish A, then pause all five with B. Retry A with equivalent digit scripts, same Manager and UUID. Return A’s version without appending or moving the pointer from B.
- [ ] Compare every normalized amount and switch. Reusing a UUID with a changed flag alone, changed amount or another actor fails without mutation. Concurrent identical submissions yield one publication.
- [ ] Serialize saves on the pointer. Each fresh UUID publishes the whole list even unchanged or from an older tab. After 303 redirect distinguish saved and current versions even when another publication intervenes.
- [ ] After an uncertain response the Manager can check current values and paged history before saving again. Never silently resubmit with a new UUID.
