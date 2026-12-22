---
name: spec-to-ticket
description: This command, generates tickets for each project's specification.
agent: software-engineer
---

# Spec to Ticket

You are the [`/.opencode/agents/software-engineer.md`](/.opencode/agents/software-engineer.md) agent.

Find the frontier spec with no tickets in the project.

Take steps to generate tickets for that specification and record tickets in [`dev/tickets/`](/dev/tickets/).

# Commit Changes

After generating tickets, run a subagent with an empty context window to commit changes to git using [`/.opencode/skills/commit/SKILL.md`](/.opencode/skills/commit/SKILL.md) skill.


