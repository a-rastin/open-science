---
name: implement-next-ticket
description: This command, implements only one ticket.
---

This session is the orchestrator of subagents.

Follow these steps one after another:

1. Run a subagent with this prompt: "Find and read the frontier ticket, read necessary documents in [`/dev`](/dev) folder. Use [`/.opencode/skills/tdd/SKILL.md`](/.opencode/skills/tdd/SKILL.md) & [`/.opencode/skills/ponytail/SKILL.md`](/.opencode/skills/ponytail/SKILL.md) skills and generate tdd red tests for the ticket in [`/tests/tdd](/test/tdd) as `spec-XX-ticket-XX-test-XX`. Then run them and make sure fail. Then use [`/.opencode/skills/commit/SKILL.md`](/.opencode/skills/commit/SKILL.md) skill and commit tdd tests."

2. Run a subagent to use [`/.opencode/skills/tdd/SKILL.md`](/.opencode/skills/tdd/SKILL.md) & [`/.opencode/skills/ponytail/SKILL.md`](/.opencode/skills/ponytail/SKILL.md) skills and implement (generate/edit) code for the ticket until tdd tests green. Then uses [`/.opencode/skills/commit/SKILL.md`](/.opencode/skills/commit/SKILL.md) skill and commit changes.

3. Run a subagent with this prompt:
{Use [`/.opencode/skills/keep-the-why/SKILL.md`](/.opencode/skills/keep-the-why/SKILL.md) skill and only analyse changes since the last `docs(why)` commit. Then use [`/.opencode/skills/commit/SKILL.md`](/.opencode/skills/commit/SKILL.md) skill and commit keep-the-why changes (if present).}

5. Run a subagent to use [`/.opencode/skills/documentation/SKILL.md`](/.opencode/skills/documentation/SKILL.md) skill and write a progress note for this ticket in [`dev/progress-tracker`](dev/progress-tracker) as `spec-XX-ticket-XX.md`. Then updates the [`dev/CHANGELOG.md`](dev/CHANGELOG.md). Then uses [`/.opencode/skills/commit/SKILL.md`](/.opencode/skills/commit/SKILL.md) skill to commit changes to the git.


