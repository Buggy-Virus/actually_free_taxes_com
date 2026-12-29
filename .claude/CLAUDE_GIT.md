# Git hygiene

Git behavior is controlled by the settings below. The goal is that the working tree is never left
dirty: uncommitted changes exist only while you are editing during a prompt. A Stop hook
(`~/.claude/hooks/dirty-tree-stop.ps1`) checks this. If you edited files and the tree is still
dirty when you try to end your turn, it makes you continue once.

## Settings

| Setting | Values (default in bold) | What it does |
|---------|--------------------------|--------------|
| `sync` | **`on`** \| `off` | At the start of each new task, before reading code, if the branch isn't `master`, merge the local `master` into it. This includes read-only tasks (questions, reviews, design write-ups): answers from a stale branch are wrong answers. |
| `commit` | **`on`** \| `off` | Before ending any prompt that changed files, commit them. |
| `merge-back` | **`on-request`** \| `after-edit` | `on-request`: merge the branch into `master` only when the user asks or says the task is finished. `after-edit`: also do it at the end of every prompt that changed files. |
| `push` | `off` \| **`after-merge`** | `off`: never push unless asked. `after-merge`: push `master` to `origin` after each successful merge-back, and after any commit made directly on `master`. See "Pushing `master`". |
| `godot` | **`auto`** \| `off` | `auto`: if the repo root has `project.godot`, apply "Godot projects" below. |

## Where settings come from

The highest source in this list wins, one setting at a time:

1. **The user in chat**, for example "don't commit this one". This applies to that prompt only
   unless they say otherwise.
2. **The project**, through a line in the repo's `CLAUDE.md`:
   `Git hygiene: merge-back=after-edit`. Settings the line doesn't name keep their defaults.
   Read `AGENTS.md` for git rules only if the repo has no `CLAUDE.md`. When both files exist,
   `AGENTS.md` is often written for other agents, such as Gemini, so ignore its git rules.
3. **The defaults** in the table above.

Some projects use older free-form rules instead of a settings line. Treat those as the setting
they match. For example, "merge into master after editing" means `merge-back=after-edit`, and
"never commit" means `commit=off`. Mention once that the project could replace the rule with a
settings line. If a free-form project rule conflicts with these settings in some way they don't
cover, follow the project and tell the user about the conflict.

## Order within a prompt

1. **Sync** (if `sync=on`), first thing in a new task. In a worktree, use the sync script with
   `-Action start` (it always merges `master` by name); otherwise run `git merge master`. Don't
   fetch or pull from a remote. Resolve conflicts as described in "When starting a task".
2. **Edit.**
3. **Verify.** Build, plus the project's checks (for example the Godot headless run in
   `CLAUDE_GODOT.md`). Only *new* failures count. Failures the project already lists as known
   don't count.
4. **Commit** (if `commit=on`).
   - On a feature branch, commit even if verification failed. A branch commit is a safe
     checkpoint.
   - On `master`, commit only if verification passed. Other sessions sync from `master`, so a
     broken commit there spreads to every branch.
   - Stage only the files you changed, plus the generated files described in "Godot projects".
     Write a real message.
5. **Merge back** (if `merge-back` applies this prompt), and only if verification passed.
   - In a worktree, run `-Action finish` as described in "When finishing a task".
   - In a plain checkout on a feature branch, don't switch branches yourself, because other
     sessions or the Godot editor may be using that folder. Ask the user first.
6. **Push** (if `push=after-merge` and the merge succeeded, or you committed on `master`). See
   "Pushing `master`".

## Pushing `master`

New sessions start their worktrees from `origin/master`, not the local `master`, and they read
`CLAUDE.md`, `AGENTS.md` and `.claude/` (rules, agents, settings) once, when they start. Syncing
with the local `master` afterwards updates the code on disk but not the instructions the session
already loaded. So if `origin/master` falls behind, every new session follows old instructions.
Keeping `origin/master` current is what keeps them current.

- With `push=after-merge`, run `git -C <main-checkout> push origin master` once `master` has your
  merge or commit and its build passed.
- **Instructions matter most.** If what reached `master` changes `CLAUDE.md`, `AGENTS.md` or
  anything under `.claude/`, push it in the same prompt, even if your other work is still in
  progress on the branch. If `push=off` stops you, tell the user that new sessions will keep the
  old instructions until `master` is pushed.
- Push only `master`, only to the repo's existing `origin`, and only as a fast-forward. Never
  force-push and never push feature branches unless asked.
- If the push is rejected because `origin/master` has commits the local `master` doesn't, don't
  pull, merge or force. Tell the user, since someone else pushed there.
- If the repo has no `origin`, or the push fails for network or credential reasons, say so in one
  line and carry on. Retry once at most.
- Report the push in your summary, as the range it moved (for example `97e6bb89..9f3366db`).

## When you don't commit

If `commit=on` and you end a prompt without committing any of your changes (because
verification failed on `master`, a hook blocked the commit, or for any other reason), end your
response with this block:

> **⚠ Not committed**
> - Files: `<list>`
> - Why: `<the failing build or test, the hook error, and so on>`
> - Suggested fix: `<what would unblock the commit>`

This block also applies when verification failed and you therefore skipped a merge-back. Name
the failure and the suggested fix in the same way. Never bypass a hook that blocks a commit.

## Always true, whatever the settings

- Never commit, stash or reset changes another session or the user made. If they leave the tree
  dirty, say so in one line.
- At the end of your response, list every merge conflict you resolved yourself (file names and
  one line on how you resolved each), so the user can check the risky ones.
- Merge-back requires `commit=on`. If a project sets `commit=off` with `merge-back=after-edit`,
  skip the merge and point out the conflict.
- Favor keeping parallel sessions in sync. Don't add or propose gates that delay syncing or
  merging beyond build and test verification. For example, don't hold back a merge because a
  feature is unfinished. The user tracks feature state themselves. The bigger risks are
  sessions drifting apart and one session rebuilding what another already built.

## Godot projects (`godot=auto` and `project.godot` exists)

**`.gitignore` setup.** On your first edit in a Godot repo, check its `.gitignore`. If any of the
entries below are missing, add them, then untrack anything that is already tracked but should be
ignored (`git rm -r --cached <path>`; this keeps the files on disk). Commit that change on its own
and tell the user what you changed.

```gitignore
# Godot 4 editor cache: imported assets, shader cache, editor layout, script class cache, export credentials
.godot/
# C# build output
bin/
obj/
.mono/
# IDE and OS files
.vs/
.idea/
*.user
*.suo
.DS_Store
Thumbs.db
# Exported builds
builds/
export/
# Translations Godot compiles from CSV on import
*.translation
```

**Commit these when they change. They are real project state:**
- `project.godot`: project settings, input map, autoloads.
- `*.import` sidecar files next to assets: import settings. Commit them together with their
  asset.
- `*.uid` files (Godot 4.4 and later): stable resource IDs.
- `*.tscn`, `*.tres`, `*.gd`, `*.cs`, `*.csproj`, `*.sln`, `export_presets.cfg`,
  `default_bus_layout.tres`, `icon.svg`.
- `.vscode/` only if the project already tracks it.

**Files Godot rewrites during your task.** Before you run Godot (headless or the editor), note
which files are already dirty. Afterwards, files that became dirty count as yours *if* they are
in the list above and are related to your work. Examples: a new asset's `.import` file, or a
`project.godot` change made by a setting or autoload you added. Commit those with your work.
If Godot rewrote something unrelated to your change (for example it reordered `project.godot`
or rewrote a `.tscn` you never touched), don't commit it silently. Revert it with
`git checkout -- <file>` if it's just noise, or list it for the user if you can't tell.
Never hand-edit `.import` files or `uid://` references.

# Git worktree workflow

Applies when the working directory is a git worktree on a feature branch (check with
`git worktree list` and `git branch --show-current`). Skip it on `master` in the main checkout.

Several sessions may be working in sibling worktrees at the same time, each on its own branch.
Work only in your assigned worktree, on its own branch. Don't switch branches there, and don't
touch other worktrees' uncommitted changes.

Both steps use the sync script. Run it from the worktree root; it finds the main checkout from
the first entry in `git worktree list`:

`powershell -ExecutionPolicy Bypass -File "$HOME\.claude\scripts\sync_worktree.ps1" -Action <start|finish>`

This is Claude's own copy (taken 2026-11-05). Gemini uses the original at
`~/.gemini/config/skills/git-worktree-manager/scripts/sync_worktree.ps1`, so a project's
`AGENTS.md` or `WORKTREES.md` may name that path. Ignore it and use this one. The two copies can
drift apart. If they differ and the difference matters, tell the user rather than syncing them
yourself.

Exit codes: 0 success, 1 build failed, 2 merge conflict. On exit 2 it prints
`[CONFLICT DETECTED]` and lists the conflicting files.

## When starting a task

1. Commit your own uncommitted changes first. If there are changes that aren't yours, ask.
2. Run the script with `-Action start`. It merges `master` into the branch, then builds.
3. Resolve conflicts yourself: read both sides, keep what each side intended, remove the
   markers, run `dotnet build`, then commit the merge. Stop and ask only when a conflict has no
   clear resolution (for example, two branches made incompatible design decisions); describe what
   conflicts and the options. Don't abort or force-overwrite.
4. Confirm the build passes before you start the feature work.

## When finishing a task

These steps are how a merge-back runs in a worktree (see the `merge-back` setting).

1. Commit the work, staging only the intended files, so the script's `git add -A` catch-all
   commit has nothing left to pick up.
2. Verify (see `CLAUDE_GODOT.md` for Godot projects). Don't merge if anything new fails; report
   it instead.
3. Run the script with `-Action finish`. It builds, merges `master` into the branch again, then
   merges the branch into `master` in the main checkout, and builds `master`.
4. On exit 2 during the branch-side merge, resolve the conflicts as above and run
   `-Action finish` again.
5. If the merge into `master` itself conflicts (the script leaves `master` mid-merge), resolve
   it in the main checkout as above, run `dotnet build` there, and commit. If it's tricky, run
   `git -C <main-worktree-path> merge --abort` so `master` isn't left half-merged while other
   sessions work, then report.
6. If the main checkout has uncommitted changes from another session, the merge still goes ahead
   unless the files overlap. Never stash, reset or commit those changes. If they block the
   merge, leave the branch unmerged and tell the user.
7. If the `master` build fails after the merge, fix it if the cause is clear; otherwise report it.
   If the script stops because the main checkout isn't on `master`, leave it and tell the user.
8. Once the script reports `[SUCCESS]`, push `master` as "Pushing `master`" says (with
   `push=after-merge`), then tell the user the work was built, verified, merged into `master`
   and pushed.
