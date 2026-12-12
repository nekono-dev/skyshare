**English** | [日本語](branch-rule_ja.md)

# Branch rules

This repository defines, for each kind of branch, where it is cut from, whether it may be changed directly, and whether a PR is created.
Work in a dedicated workspace under `.worktree/`, and merge it in with `finish` when done.

## Workflow

A workspace (worktree) is a separate working folder, prepared per branch, alongside the original folder.

1. **Start**: `node .branch-manage-workflow/bmw.mjs start <name>`
   - `<name>` is treated as `dev/<name>` (the `default` in the config). Pass the full name for other kinds (e.g. `start fix/<name>`).
   - If the branch already exists on the remote, it is fetched and work resumes. Otherwise a new branch is cut from the latest of its parent branch (the one it is cut from).
   - The workspace is created at `.worktree/dev-<name>`.
2. **Work**: commit as often as you like inside the workspace. The tool does not touch the remote in the meantime.
3. **Finish**: `node .branch-manage-workflow/bmw.mjs finish`
   - Pushes all accumulated commits at once.
   - For kinds that need a PR (see the table below), creates a PR to its PR target.
   - Deletes the workspace and the local branch. Everything is already pushed, so the content stays on the remote.
4. **Continue**: run `start` again. Work resumes from the remote branch.

To pause work, run `git push -u origin <branch>` inside the workspace. To resume, run `start` with the same branch name.

## Kinds of branches

| Branch                        | Direct changes | Parent (cut from / PR target) | PR on `finish` |
| ----------------------------- | -------------- | ----------------------------- | -------------- |
| `main`                        | Not allowed    | -                             | -              |
| `develop`                     | Not allowed    | `main`                        | -              |
| `dev/*` (default for `start`) | Allowed        | `develop`                     | Always         |
| `fix/*`                       | Allowed        | `main`                        | Always         |
| `release/*`                   | Allowed        | `main`                        | Never          |

Each line is a branch, each dot is a commit, and a merge is a merge by PR (pattern branches are examples).

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#ffffff","lineColor":"#7a7a7a","primaryColor":"#ffffff","secondaryColor":"#ffffff","tertiaryColor":"#ffffff","mainBkg":"#ffffff","commitLabelColor":"#000000","commitLabelBackground":"#ffffff","tagLabelColor":"#000000","tagLabelBackground":"#ffffff","tagLabelBorder":"#000000","git0":"#7a7a7a","gitInv0":"#ffffff","gitBranchLabel0":"#ffffff","git1":"#7a7a7a","gitInv1":"#ffffff","gitBranchLabel1":"#ffffff","git2":"#7a7a7a","gitInv2":"#ffffff","gitBranchLabel2":"#ffffff","git3":"#7a7a7a","gitInv3":"#ffffff","gitBranchLabel3":"#ffffff","git4":"#7a7a7a","gitInv4":"#ffffff","gitBranchLabel4":"#ffffff","git5":"#7a7a7a","gitInv5":"#ffffff","gitBranchLabel5":"#ffffff","git6":"#7a7a7a","gitInv6":"#ffffff","gitBranchLabel6":"#ffffff","git7":"#7a7a7a","gitInv7":"#ffffff","gitBranchLabel7":"#ffffff"},"themeCSS":".arrow{stroke-width:2px !important}.commit{stroke-width:2px !important}.branchLabelBkg{fill:#fff !important;stroke:#000 !important;stroke-width:1.5px !important}.branch-label0{fill:#000 !important}.branch-label1{fill:#000 !important}.branch-label2{fill:#000 !important}.branch-label3{fill:#000 !important}.branch-label4{fill:#000 !important}.branch-label5{fill:#000 !important}.branch-label6{fill:#000 !important}.branch-label7{fill:#000 !important}","gitGraph":{"mainBranchName":"main","showCommitLabel":false}}}%%
gitGraph
  commit
  checkout "main"
  branch "develop"
  checkout "develop"
  commit
  checkout "develop"
  branch "dev/example"
  checkout "dev/example"
  commit
  commit
  checkout "develop"
  merge "dev/example" tag: "PR"
  checkout "main"
  merge "develop" tag: "PR"
  checkout "main"
  commit
  branch "fix/example"
  checkout "fix/example"
  commit
  commit
  checkout "main"
  merge "fix/example" tag: "PR"
  checkout "main"
  commit
  branch "release/example"
  checkout "release/example"
  commit
  commit
```

## Rules

- Never commit, merge, or push directly to a protected branch (those marked "Not allowed" above).
- A branch with a fixed name pattern (e.g. `feature/*`) can only be cut from its designated parent. A direct-commit branch (one that creates no PR) cannot be cut from another direct-commit branch.
- Work branches may be merged into each other freely.
- These rules are enforced by the agent hook. Operations that violate them are rejected before they run.

## Merging the parent into a branch

This applies to branches that have `protected` (direct changes are forbidden) and `parent` set in the config. In the table above, these are the rows where "Direct changes" is "Not allowed" and "Parent" has a value. In this repository: `develop` (parent: `main`).

To merge the parent into such a branch, do not create a work branch. On that branch itself:

1. `git merge <parent>`
2. If there are conflicts, resolve them by hand and run `git commit`
3. `git push`

The hook allows only this operation (and only when the change consists of nothing but merging the parent).

## Catching up with the remote

On a protected branch, you can pull in the remote's new commits with the following (no history is created, and it simply fails if there are local-only commits).

- `git pull --ff-only` (optionally with `origin <branch>`)
- `git merge --ff-only origin/<branch>`

`git pull` without `--ff-only`, `--rebase` and `--no-ff` are rejected on a protected branch.

## Troubleshooting

| Message                                                                     | Meaning and fix                                                                                                                                                |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local <branch> has N commit(s) not in <parent> and origin has no <branch>` | Unpushed work exists only locally. Push it with `git push -u origin <branch>`, or delete it with `git branch -D <branch>` if unneeded, then run `start` again  |
| `cannot reach origin`                                                       | The remote is unreachable. Retry once you are connected (starting from the parent while offline would make the histories diverge, so it is refused)            |
| `local <branch> diverged from origin/<branch>`                              | Both the local and the remote have commits the other lacks. Inside the workspace, run `git pull --rebase` (or `git merge origin/<branch>`) and resolve by hand |
| `cannot fast-forward`                                                       | Uncommitted changes conflict with bringing the branch up to the remote. Commit or stash them, then run `start` again                                           |
| `uncommitted changes`                                                       | Commit or stash your uncommitted changes before `finish`                                                                                                       |
| A branch that should be merged was resumed by `start`                       | The remote branch was left behind after the PR was merged. Use a different branch name for new work                                                            |

## Glossary

- **Parent**: the branch that a branch was cut from. It is also the PR target unless another one is specified.
- **Protected**: no direct commits, merges, or pushes.
- **Workspace (worktree)**: a separate working folder dedicated to one branch, created alongside the original folder.
