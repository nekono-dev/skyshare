---
name: bmw-workflow
description: Use before changing files in this repo, and for commit, push, or PR requests. Run finish as soon as the work is done, without being asked.
---
# bmw workflow
Make branch changes in a dedicated worktree.
Flow: start → edit and commit → finish. **A task is not done until `finish` has run.**
Command: `node .branch-manage-workflow/bmw.mjs` (no `bmw` on PATH). For this work use only `start` and `finish`. Skip for read-only tasks.

Sandboxed shell: `start`, `git commit`, and `finish` write to `.git` or use the network. Request escalated permissions on the first try.

## 1. Start (from the original checkout)
`node .branch-manage-workflow/bmw.mjs start <branch>`
- Read `.branch-manage-workflow/config.json` first. `<branch>` must match a key in `branches` (e.g. `feature/<topic>` for `feature/*`).
- If the key's `parent` is a pattern (e.g. `develop/*`), name the branch `<prefix><id>/<topic>`, where `<id>` is the `*` part of the parent, any string (`feature/blog/api` is cut from `develop/blog` or `hotfix/blog`). If that parent does not exist, `start` it first (this also pushes it).
- Never commit on a `protected` branch. Run `finish` on a protected pattern branch (`develop/<id>`) only when the user asks to open its PR.
- If a protected `<branch>` with a `parent` (e.g. `develop`) is missing on origin, `start <branch>` recreates it from the parent and pushes it. It prints no worktree path; `start` your work branch next.
- Only if the task needs changes from a work branch that is not merged yet: `start <branch> --on <that branch>` (same key in `branches`, already pushed by `finish`). `finish` then opens the PR against that branch. Otherwise never use `--on`.
- The last output line is the worktree path.
- If `start` fails, never edit the original checkout instead. Fix the cause or stop and report.
- From now on, set the shell tool's working directory to that path on **every** call; `cd` does not carry over.
- Edit only files under that path.
- `node_modules` and Python venvs are not copied. A new worktree runs the `setup` commands in `config.json`, so allow `start` a long timeout. On `warning: setup failed`, or with no `setup`, install dependencies yourself if needed.

## 2. Work
Test and commit in the worktree. Do not cut child branches yourself.

## 3. Finish (immediately when the work is done)
Once the requested change is complete and verified, run `finish` **before ending your reply**. Do not wait for the user to say they are done, and do not ask for permission.
1. Commit everything (`finish` fails on uncommitted changes).
2. Set the working directory back to the original checkout.
3. `node .branch-manage-workflow/bmw.mjs finish <branch>`
4. Report every PR URL (or the pushed branch if there is no PR).

`finish` pushes, opens the PR if required, removes the worktree, and fast-forwards local protected branches (`start` does too). `warning: local <branch> not updated` is not a failure: report it, do not fix it yourself. Do not run `git push`, `gh pr create`, or `git worktree remove` yourself.
Add `--pr` when a PR is optional and wanted.
If `start` returned a path outside `.worktree/`, run `finish` with no name inside it.

Skip `finish` only if the work is incomplete (failing tests, need the user's answer) or the user asked to keep it open. Say why.

## After finish
- Follow-ups or review fixes: `start` the same branch again, then `finish` again.
- If its PRs are already merged, use a new branch name.
- If `finish` says the base branch was merged and prints a `git rebase --onto` command: run it in the worktree, resolve conflicts, re-test, then `finish` again. Do not push it yourself.
- bmw does not merge; leave merging to the user.

## If blocked
On `blocked:`, do not retry variants; follow the steps above. To only catch up a protected branch: `git pull --ff-only`.
