# Cloud sessions

What differs when a session runs in the cloud (started with the cloud option of the Claude app, or at
claude.ai/code) instead of on the owner's computer. Read it before the first edit in a cloud session.
You are in one when `~/.claude/CLAUDE_GIT.md` doesn't exist.

Written 2026-12-29 from the Claude Code documentation, and corrected the same day by the first cloud
session on this repository. Where a session finds that something here is wrong, it corrects this file in the same
commit.

## What a cloud session has

- A fresh Linux machine with a clone of GitHub's `master`, and nothing from the owner's computer: no
  `~/.claude`, no hooks, no memory of earlier sessions, no folder beside the repository, and none of
  the desktop app's tools (starting sessions, reading plan usage).
- Node 22. Run `npm ci` first. The tests pass on Node 14, 20 and 22 (22 since 2026-12-29). If one
  fails on 22 and passes on 20, report that as its own finding. Scripts must still run on 14.
- Chrome at `/usr/bin/google-chrome`, which the browser check finds by itself. Where `python` is
  missing, use `python3`.
- The machine can be replaced while the session waits, and uncommitted work is then lost. Commit
  often, and push your branch as a checkpoint (see Git).

## The owner's rules

`CLAUDE.md` says how the copies in `.claude/` are read. Three things have no copy:

| Missing | Do this instead |
|---------|-----------------|
| The hook that stops a turn while files are uncommitted | Before ending a turn, run `git status` and commit what is yours. |
| The hook that lists new names with fewer than three words | Before a commit that adds names: `python3 .claude/hooks/check_short_names.py --since origin/master` |
| `sync_worktree.ps1`, which the git module's worktree steps call | The plain git commands under Git below. |

## Git

`CLAUDE.md`, "Git settings", gives the rules. The commands in a cloud session:

1. **Before starting, and before delivering:** `git fetch origin master`, then `git merge origin/master`.
2. **Checkpoint:** `git push -u origin HEAD` pushes your own branch. It publishes nothing, because the
   website is built from `master` only.
3. **Deliver:** with `origin/master` merged in and `npm test` passing, `git push origin HEAD:master`.
4. **Rejected:** another session pushed first. Repeat steps 1 and 3. Never force-push.

## Reading tax sources

The rule in `CLAUDE.md` stands: no tax figure from memory. Two different failures look alike:

| What you see | What it means | What to do |
|--------------|---------------|------------|
| "Host not allowed", or every site outside GitHub and the package registries fails | The cloud environment's network setting blocks it. The site itself is fine. | Stop reading sources, leave those rules open, and tell the owner: `docs/owner_actions.md` D3. |
| HTTP 403 or a bot check from one site, while others open | That site refuses automated reading. | As on the owner's computer: a row in `docs/owner_actions.md` section 1. |

Documents the owner saved for a session are in `sources/` only once they are committed and pushed.

## What can't be done here

- **Plan usage can't be read.** Skip the check that `CLAUDE.md` asks for before starting a helper,
  and keep to its limit of three at once.
- **Folders outside the repository don't exist.** A plan or brief that points at one (such as a notes
  folder beside the repository) can't be followed: say so and ask for the file to be committed.
- **Pictures don't outlast the session** unless they are committed. Show them in the session with the
  Read tool, as the report format says, and say in the report that they were not kept.

## `/work-plan-group` in a cloud session

The skill starts each plan item in a session of its own, with the desktop app's `start_session`
tool, and says to stop where that tool is missing. A cloud session doesn't have the tool. The owner
chose to run coordinators in the cloud as ordinary sessions all the same (owner, 2026-12-29), so the
skill's "say so and stop" doesn't apply here. What replaces it is the agent's reading, 2026-12-29:

1. **If this session has a tool that starts a separate session the owner can open**, use it as the
   skill says, and ignore the rest of this list. The first cloud coordinator had one
   (`create_session`, seen 2026-12-29) and used helpers all the same, because the owner's notes for
   that run asked for "a helper on Opus, in the background, in its own worktree and branch" (owner,
   2026-12-29). Notes like that come before this rule.
2. **Otherwise each item runs in a helper**: the Agent tool, in the background, in a git worktree of
   its own (`isolation: "worktree"`, or `git worktree add` with the path named in the brief). The
   owner can't open a helper or write to it, so everything they would have asked it reaches them
   only through the coordinator's report.
3. **The brief** is the skill's `item-brief.md`, filled in as for a session, with its background: the
   helper knows nothing else. Add that it is a helper inside a cloud coordinator, that it commits on
   its own branch and neither merges nor pushes, and that its last message is the report the brief
   asks for.
4. **Model:** helpers that build an item run on Opus, not on the coordinator's model (the owner's
   standing preference for heavy work in this project, 2026-11-22).
5. **How many:** at most three at once, and only items the plan says can run side by side.
6. **When a helper reports**, the coordinator does what the skill's section 3 says, then merges the
   helper's branch into its own, runs `npm test` and delivers to `master` as under Git above. Only
   the coordinator pushes `master`.
7. **A blocking question** ends the helper's turn. Put it to the owner as the skill's section 4 says,
   and send the answer to the same helper, or start a new one from the helper's branch.
8. **The plan file is the memory.** Push `master` after every commit to the plan, so a replaced
   machine or a new coordinator can carry on.
9. **One coordinator for a group.** Before starting, read the group's coordination note in `PLAN.md`
   and the last commits on `master`. If another coordinator is running the group, on the owner's
   computer or in the cloud, stop and ask the owner which one continues.
10. **Parts of the skill that don't apply:** section 6 (archiving sessions), the disk space check,
    and the refusals under Remote Control. Section 5 applies to helpers: before saying one is
    running, check that it is.
