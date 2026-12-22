---
name: commit
description: Safe git commit workflow for AI coding agents. Use when the user asks to commit, prepare a commit, stage changes, create a PR-ready checkpoint, or finish work with a conventional commit while avoiding unrelated user changes.
license: MIT
---

# Commit

Make one intentional, verified commit without sweeping in unrelated work.

## Commit Contract

1. Check repository state with `git status --short --branch`, `git diff --stat`, and `git diff`.
2. Identify the files that belong to the requested change. Treat pre-existing user edits, local config, generated artifacts, dependency caches, build outputs, and unrelated formatting churn as out of scope unless the user explicitly includes them.
3. Re-check with `git diff --cached --stat`, `git diff --cached`, and `git status --short`.
4. Write a concise conventional commit message: `<type>(optional-scope): <summary>`.
5. Ask user to confirm the commit message and files you want to commit.
6. Commit, then report the commit SHA, final status, and any unstaged/untracked files left behind.

## Guardrails

- Do not commit secrets, credentials, `.env` files, local machine config, caches, coverage, logs, screenshots, or generated files unless the change explicitly requires them.
- Do not amend, rebase, force-push, reset, or delete branches unless the user explicitly asks for that operation.
- If the repo has commit hooks, let them run.

## Message Style

Use semantic or conventional commit types that match the change:

- `feat`: frontend and backend development
- `fix`: bug fix
- `docs`: documentation-only change
- `test`: test-only change
- `refactor`: behavior-preserving code restructuring

Keep the subject under about 72 characters when practical, imperative, and specific.
