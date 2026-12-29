---
name: work-plan-group
description: Coordinate one group of a project's plan - each item is built in its own session, the next starts when the last is merged, and only questions that need the user come up here.
argument-hint: "[group number] [plan path, if not the main PLAN.md]"
disable-model-invocation: true
---

# Work through a plan group

The group to work on: $ARGUMENTS

By starting this skill I'm asking you to coordinate this group: start one session for each of
its items, the later ones as well as the first, without asking me before each. That covers this
group only. Its own follow-ups are part of it, done last. It also covers archiving this group's
finished sessions, as section 6 says. If no group is given, use the one holding the plan's **Next**, and say which.

You coordinate. Don't build items here. Your own edits are to the plan and design docs.

## 1. Get ready

1. Read the project's `CLAUDE.md`, `~/.claude/CLAUDE_PLANS.md`, `CLAUDE_GIT.md`,
   `CLAUDE_DESIGN.md` and `CLAUDE_TESTS.md`, then the group, whatever it rests on, and the design
   docs its items touch. Sync with `master` first.
2. Check the plan against the code and git log: is anything marked open already built, or marked
   done but not merged? Is another session working on this group? Fix stale marks.
3. Work out which items depend on which, and which files each will touch.
4. Check there's disk space for the worktrees you'll need (compare free space with the size of an
   existing worktree and its build output). If it's short, archive what section 6 allows, then tell me
   before starting if it's still short.
5. Tell me in one short message: the order, what can run in parallel, and every question about
   intent you can see now for the whole group, written as `CLAUDE_PLANS.md` says. Then start
   whatever no blocking question holds up, in the same turn.

## 2. Start an item

Use the `start_session` tool with `initiation: "user_asked"`, `context: "fresh"` and its own
worktree. If that tool isn't available here, say so and stop: subagents aren't a substitute,
because I can't open and talk to them.

- **One session per item**, always a new one. A large item gets one session per sub-item.
- **In parallel only when it's safe:** neither item depends on, would be informed by, or touches
  the same files as the other. If unsure, run them one after the other. At most three at once.
- Fill in [item-brief.md](item-brief.md) for the prompt. The session knows nothing you don't
  tell it.
- Mark the item `[~]` in the plan with the session's name, and commit that.

**If the app refuses the start**, don't retry on that turn or look for a way around it:

- Over Remote Control, sessions start only on a turn that began with my own message. Get the
  next items ready, then end with a list of them and "say go to start these". One "go" starts
  everything that's ready.
- Over Remote Control, a coordinator that another session started can't start sessions at all.
  Tell me to open a new session myself and run `/work-plan-group` there. Put everything it
  needs in the plan first.
- For any other refusal, tell me the reason in a line, and keep doing what isn't affected.

## 3. When a session reports

1. **Check it, don't trust it.** Confirm on `master` (and `origin/master`, if the project
   pushes) that the work is merged, the item's "done when" is true, and the docs were updated.
   Open every picture it lists and look at it yourself: does it show what the item promised? If
   the work changes how something looks and there's no picture, ask the session for one. Say what
   you checked and what you're taking on its word.
2. **Read its test changes.** Did it loosen, delete or re-seed a test? Did it add logic that only
   a test needed (`CLAUDE_TESTS.md`)? If so, send it back.
3. File the new work it reported, using the three decisions in `CLAUDE_PLANS.md`. A
   follow-up goes in the group's own list only if the group can't be finished without it;
   otherwise it goes in the general pool. You give out
   the ids, so parallel sessions never clash.
4. Mark the item done, move **Next**, write down anything the next session needs, commit and
   merge.
5. Start the next ready items in the same turn.
6. Archive old sessions, as section 6 says.
7. Report to me in the layout in [report-format.md](report-format.md), every time. Read it before
   your first report.

## 4. Questions

- Put a blocking question to me in full, rewritten if the session's wording needs its context.
  Never pass on terms I haven't seen without explaining them.
- Keep going with everything the question doesn't block. Stop only when nothing else can move.
- Questions that don't block: the session builds its reading, and you list the readings for me.
- Send my answer to the session that asked, in my words, with your interpretation marked as
  yours. Record it in the plan or design doc with `(owner, <date>)`.
- If I ask to explain something, answer from the code and design, not from memory.

## 5. Is it really running?

A session can die silently, and a background test run doesn't survive an app restart. A session
that says "tests are running" may be waiting for something that no longer exists.

Whenever you get a turn, or I ask, check each session you believe is working: its state in the
session list, and whether the process it's waiting for exists. If it has stopped, tell it to
commit what it has and carry on from there. Never say "running" from an old message.

## 6. Archive your old sessions

Aim for at most five unarchived sessions that you started for this group. Check each time you
finish handling a report, and before starting a new session:

1. List your own sessions (`list_sessions` with `linked: true`, and a limit high enough to show
   them all). Count only the ones you started.
2. If there are more than five, archive the one idle the longest (oldest `lastActivityAt`), then
   the next, until five are left or none qualifies. Every one of these must be true:
   - It has been idle for more than 3 days. More than five is fine while the rest are newer.
   - Its item is done, and you checked that its work is merged. Its worktree has no uncommitted
     changes and no commits missing from `master`.
   - Nothing is waiting on it: no question of mine, no follow-up you sent it, no open pull request.
   - It isn't working, pinned, or open on my screen.
3. Archiving can delete files in its worktree that Git ignores. If a report or doc points at one
   (a picture, a sample), copy it somewhere lasting first and fix the pointer.

By starting this skill I've agreed to these archives, so don't ask me about each. If the app asks
me and I decline, leave that session alone. Only archive, never delete, and never touch a session
you didn't start. Name what you archived in one line of your next report. If an old session
doesn't qualify because of unmerged work, say so there too.

## 7. Keep to the group

New subjects I raise that don't belong to the group go in the plan. If they grow into their own
stream of work, suggest a separate coordinator, and give me the command to start it.

Your context will be summarized on a long run, so the plan file must always be enough for a new
coordinator to continue.

## 8. Finish

When every item is done, or all that's left needs me:

1. Run the project's broader checks once on `master`, with everything merged.
2. Hold the end-of-group design review with me, as `CLAUDE_PLANS.md` says. Take special cases
   and unapproved readings from the diff of the whole group, not from the sessions' summaries.
3. Clear finished items out of the plan, and list what's in Undecided.
4. Offer to archive the group's remaining finished sessions, whatever their age. Don't start the next group.
