# ActuallyFreeTaxes.com

A single web page that works out federal, state and local income tax and shows the working. Strict
TypeScript in `src/`, compiled to plain ES modules in `dist/`. No bundler and no server.

## Which docs to read

- **Any change to how something works:** `DESIGN.md`, then each `DESIGN.md` on the path down to the
  directories you'll change.
- **Taking work:** `PLAN.md`, at **Next** unless I name another item. Items marked (owner) are mine to
  decide: ask.
- **Any tax rule or test case:** `coverage/README.md`.
- **A state module:** `docs/state_module_guide.md`. **A local tax:** `docs/local_module_guide.md`.
- **An old id such as `WP-F8`:** `docs/implementation_plan.md`.
- **In a cloud session:** `docs/cloud_sessions.md`, before the first edit.

## The owner's rules

`.claude/` holds copies of my rule files and skills from `~/.claude` on my computer, so that a session
with only this repository has them. Wherever a doc names `~/.claude/<path>` and that file doesn't
exist, read `.claude/<path>` here instead. Never edit the copies: `.claude/README.md` says how they
are brought up to date.

A session where `~/.claude/CLAUDE_GIT.md` doesn't exist is a cloud session.

## Git settings

Git hygiene: merge-back=after-edit, push=after-merge

GitHub's `master` is the one shared line of work for every session, on my computer or in the cloud
(owner, 2026-12-29). Pushing it publishes the website. Unfinished states going live is accepted: "No
one is using it and we are actively developing it" (owner, 2026-12-29).

- **Take work from `origin/master`.** Before starting a task, and again before merging: `git fetch
  origin`, then merge `origin/master` into your branch. On my computer, bring the local `master` up to
  it as well. This replaces the git module's "don't fetch or pull from a remote".
- **Deliver work to `origin/master`.** Merge your own sessions' finished branches without asking, run
  `npm test` on the merged result, and push `master` only when it passes. A cloud session has no
  local `master` of mine to merge into: `docs/cloud_sessions.md` gives its commands.
- **A rejected push** means another session pushed first. Fetch, merge `origin/master`, run `npm test`
  again and push again. Never force-push. This replaces the git module's "tell the user".
- Stop and ask if a conflict is in logic rather than in a list, or if the branch isn't from your
  sessions (such as `feature/efile-api`).
- Commit the changed `dist/` files with their source.
- The three generated reports (`docs/coverage_matrix.md`, `docs/coverage_open_gaps.md`,
  `docs/coverage_test_cases.md`) always conflict between branches: take either side, then run
  `npm run coverage`.

## Verifying a change

1. Build: `npm run build`
2. Run it: `npm start`, then open `http://localhost:8080`
3. Tests:

| When | Command | About |
|------|---------|-------|
| While iterating | `npm run build`, then `node scripts/run-tests.mjs <part of the file name>` | 20 seconds |
| Before a commit | `npm test` (compiles, runs everything, checks the registry) | 1 minute |
| Registry or cases changed | also `npm run coverage`, and commit the reports | seconds |
| A screen changed, before a merge | `python scripts/browser_check/check_screens.py <panels>` (`docs/browser_check.md`) | 4 minutes for `basic` |
| Shared screen code changed, or when asked | the same with no panels named | 1 hour |

Check the exit code itself; don't pipe `npm test` into something that hides it. Results are never
random, so there are no seeds to shift.

Before merging a change to how something works, run the `design-reviewer` agent on the diff.

## Tax rules

- Never write a tax figure from memory. Open the official page or form, read it, then write it. If it
  can't be opened, leave the rule open and note what you tried.
- In the same commit as the code: the registry entry, and a test case whose expected value comes from
  the source. Never change an expected value to make a case pass.
- A reading of an unclear tax rule goes in `docs/owner_actions.md` section 2 and in your report.

## Working with me

- **`docs/owner_actions.md`** lists everything only I can do (a blocked download, a registration, a
  decision). Add a row in the same turn you find one, and move it to "Done" when it's finished.
- At most three sub-sessions at once. Check plan usage before starting one.
- When a plan item finishes: merge, push, report, and start the next one without asking. Items marked
  (owner) and the usage limits are the exceptions.

## Notes

- Node is version 14 on my computer, 20 in the deploy workflow and 22 in a cloud session. Tests and
  scripts can't use anything newer than 14.
- Imports need the `.js` extension.
- After compiling on Windows, `git status` can list many `dist/` files whose only change is line endings.
  `git add dist` clears them, and stages only real changes.
