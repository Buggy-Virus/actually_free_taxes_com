# Design docs

How design docs are laid out, what goes in them, and how to treat them while you work. A design
doc says how the system *should* work: what each part is for, the rules it keeps, and why. It
records what you can't learn by reading the code. In a project without design docs, don't create
them unless asked (`/setup-design-and-plan` sets them up).

## The files

| File | What it is |
|------|------------|
| `DESIGN.md` at the repo root | The whole: purpose, numbered principles, the parts and how they connect, project-wide rules. |
| `DESIGN.md` inside a directory | That part's own design. |
| `VOCABULARY.md` at the root | Words with one fixed meaning. Only if the project needs it. |

**Projects with other names keep them.** Where a project has `ARCHITECTURE.md` and `INTENT.md`
files, read "root `DESIGN.md`" as `ARCHITECTURE.md` and "a directory's `DESIGN.md`" as its
`INTENT.md`. Everything here applies to them. A project may also keep feature docs in one folder
(`docs/design/<Feature>.md`). Don't convert, move or rename any of these unasked, and never run
two systems side by side in one project.

## What goes at which level

- **A doc covers its own level only.** It names each part directly below it, says what that part
  is for in a line or two, how the parts connect, and the rules they share. It links to a part's
  own doc and doesn't repeat or summarize its details.
- **Something that concerns several parts goes in the lowest doc above all of them.** Write each
  rule once and refer to it from elsewhere.
- **Which directories get one:** those holding a part with a function and rules of its own. Skip
  asset folders, generated code, tests that mirror source, helpers, and folders their parent's
  doc already explains. A doc with nothing to say beyond its parent's line shouldn't exist.
- **Split code by function.** When a part grows a second purpose, or its doc covers two things
  that could be understood apart, propose splitting the directory and its doc together.
- When you create a directory that deserves a doc, write the doc and add its line to the
  parent's in the same commit.

## What to read

Read the root doc at the start of a task, then each `DESIGN.md` on the path down to every
directory you'll change. Don't read the docs of parts you aren't touching, unless a doc you did
read sends you there.

## What a doc contains

Leave out any part that would be empty.

1. **Purpose or intent**: what it's for, and what it is not responsible for. No implementation.
   Changes are judged against this.
2. **Parts and how they connect** (or, for a doc with no parts below it, what it uses and what
   uses it).
3. **How it works**: rules, states and behaviour in plain language, with important settings.
4. **Promises**: what always holds, what can happen, and what is meant to vary. Tests are
   written from this list (`CLAUDE_TESTS.md`), so keep the three apart. Name the test that
   guards an always-promise where there is one.
5. **What it must leave alone.**
6. **Decisions**, each with its source (below).
7. **Where the code differs**: each gap, with the plan item that closes it.
8. **Gotchas**: traps the code doesn't make obvious.

The root doc also has the numbered principles, and a "Read this when" table if there are detail
docs outside the directories.

## Say whose decision it is

Every principle, decision and rule that isn't plain from the purpose carries its source:

- `(owner, 2026-12-29)`: the user stated or approved it. Binding.
- `(agent's reading, 2026-12-29)`: you filled a gap. It stands until the user rules on it, and
  it is never a reason to refuse or reshape what the user asks for.
- `Why: unknown (ask)`: nobody recorded it. Never invent a reason.

When the user approves a reading, change its mark. When you build on a reading, name it in your
report. A user's "looks good" approves the readings you listed, not ones you didn't mention.

## How to treat them

- **The design wins.** If the code differs, the code is wrong or behind. Record the gap, with a
  plan item. Never change a design doc to match the code.
- **When the design is silent**, take the reading that fits its principles, mark it as yours and
  report it. Ask first only when the question blocks (`CLAUDE_PLANS.md`, "Questions").
- **If a task would break an owner's decision or principle, stop and raise it.** Decisions can
  be wrong: propose replacing one that no longer fits, rather than building around it.
- **For a new part, a new feature or a change in behaviour, change the design first**, and show
  the user what changed. Bug fixes, refactors and small changes skip this.

## Special cases

Special cases pile up one reasonable step at a time. Before adding behaviour, say in chat which
part of the design handles it. Try these in order:

1. Configure what exists.
2. Extend something general, so any part could use it.
3. Change the design, on purpose, with the user.

A code path that only one situation triggers is none of these. If you're adding the second
special case around the same thing, stop and propose the redesign that would remove both.
Prefer weighted preferences to hard limits where the design allows a choice.

Mark code that differs from the design:
`// LEGACY (DOC.md): what it does instead, and how it's meant to change.`
Don't copy LEGACY code. Code comments cite lasting docs only, never a plan.

## Keep them current

Before you call a task done, check each directory you changed. If a responsibility, promise,
connection, decision or gotcha changed, update the doc in the same commit as the code. In your
summary, list the docs you updated, or write "design docs: no change needed".

## Writing them

- Current truth only. Git keeps the history. A replaced decision is edited in place.
- No file listings, signatures, step-by-step logic, line numbers or general coding advice.
- No task state. Progress and to-do lists belong in the plan.
- Short: about 150 lines for a directory's doc and 400 for the root. Past that, split the
  directory, or move a self-contained area into its own doc.
- Plain whole words. `CLAUDE_NAMING.md` covers names and vocabulary words.

## Names of parts

Each part has one official name, defined in its parent's doc (or the `ARCHITECTURE.md` system
map). Use it everywhere. If the user calls a part something else, say which one you take it to
mean. A new part's name is one or two plain words, and the user confirms it. Renaming a part is
a decision: record it.

## Phrases the user may use

| Phrase | Meaning |
|--------|---------|
| **check the design** / **check intent** | Say whether the planned change fits the docs. Write no code. |
| **design first** / **intent first** | Draft the doc change and wait for approval before coding. |
| **sync the design** / **sync intent** | Bring the docs up to date with this change, recording gaps rather than changing the design to match the code. |
| **drift check** | Compare docs with code. Report mismatches, unknown reasons, agent's readings nobody ruled on, and promises with no test. Change nothing. |
| **record a decision** | Add it, with its source and date, to the lowest doc it applies to. |
| **name check** | List the part names used in this change and flag any that aren't official. |
| **bootstrap intent docs** | Run `/setup-design-and-plan` on an existing project. |
