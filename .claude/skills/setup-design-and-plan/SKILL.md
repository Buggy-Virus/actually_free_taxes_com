---
name: setup-design-and-plan
description: Set up a project with design docs, an ordered plan and agent instructions, either from the start of a new project or fitted to the history of an existing one.
argument-hint: "[what the project is, or which part or period of an existing project to cover]"
disable-model-invocation: true
---

# Set up design docs and a plan

What I said about it: $ARGUMENTS

Read `~/.claude/CLAUDE_DESIGN.md`, `CLAUDE_PLANS.md`, `CLAUDE_TESTS.md`, `CLAUDE_NAMING.md` and
`CLAUDE_GIT.md` first. They hold the rules. This skill only says how to get a project to the
point where they apply. Write docs and instructions only: don't change the project's code.

Work in the current project. If the folder isn't a git repo, ask before running `git init`. If
it already has design docs or a plan under any names, keep and extend those: show me what's
missing instead of starting a second system.

Little or no code and history: follow **A**. Otherwise: follow **B**. Then **C** for both.

## A. New project

1. Ask me, in one message, only what you can't infer: what it's for and who uses it, what it
   must never do, what I already know I want, and the language or engine if it isn't clear.
2. Propose, in chat, and wait for my OK:
   - the purpose, and 4 to 8 principles, each one a rule a change can be judged against;
   - the parts, split by function, with the directory for each;
   - the first groups of work, each with its purpose line;
   - the questions that shape the design, written as `CLAUDE_PLANS.md` says.

## B. Existing project

1. **Study it.** Trust sources in this order: the code as it is, git history with the diffs of
   significant commits, existing docs and TODOs, then notes or transcripts I give you. Work out:
   - the parts, and the model they fit into;
   - the principles the code follows, those it should, and where they differ;
   - the phases of work so far: what was built in what order, and what rested on what;
   - the choices made between real alternatives, and who made them;
   - loose ends: unfinished work, TODOs, known bugs, open questions.
2. **Show me, and wait:** the parts and which directories get a doc; the principles; the groups,
   each with its purpose line and date range; and your most important questions.
3. **Stay honest.**
   - Never invent a reason or a decision. Mark each `(owner, <date>)` only if I said it,
     `(from commit <sha>)` if history shows it, otherwise `(agent's reading, <date>)` or
     `Why: unknown (ask)`.
   - Where the code falls short of a sensible design, write the design as it should be, list the
     gap under "Where the code differs", and add a plan item. If that's a judgment call, mark
     it `(owner)`.
   - Finished work gets one line per group, with dates and commits. Write out finished items in
     full only if I ask for a reconstructed history.
   - Don't move code to match the directory split you'd prefer. Propose it as a plan item.

## C. Write it

Use the templates in [templates/](templates/). Leave out whatever would be empty: a small project
may need only `DESIGN.md`, `PLAN.md` and `CLAUDE.md`.

1. **`DESIGN.md`** at the root, and one in each directory that deserves it (`DESIGN.root.md`,
   `DESIGN.directory.md`). Check that no parent repeats a child's details.
2. **`VOCABULARY.md`**, only if the project has words that need one fixed meaning. I approve
   each word.
3. **`PLAN.md`** (`PLAN.md` template), with the four later groups. Split it into group files only
   if it's already past the size `CLAUDE_PLANS.md` gives.
4. **`CLAUDE.md`** (`CLAUDE.project.md`). Merge with what exists and keep its rules. If one of
   them conflicts with mine, show me both. Try every command you put in it.
5. **`.claude/agents/design-reviewer.md`** (`design-reviewer.md`), once there is code to review.
6. **Tests.** Define the tiers: narrow, quick, by area, full. Time them if tests exist. If results
   are random anywhere, add a plan item, early in the order, for a test helper that supplies
   every seed and takes one offset from the environment (`CLAUDE_TESTS.md`, "Shifted seeds").

Then commit as the project's git rules say, and finish with:

- the files made and what each is for, in a line;
- every agent's reading, unknown reason and `(owner)` item, for me to rule on;
- anything you left out, and why;
- the plan's **Next**, and the command to start it: `/work-plan-group <number>`.

Write my rulings into the docs with their date.
