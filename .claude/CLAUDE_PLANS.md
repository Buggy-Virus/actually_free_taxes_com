# Implementation plans

How to work through a plan of ordered work, and how to add the work you find on the way, so the
plan stays readable. A plan here is a doc the project names as its list of work to do (for
example `PLAN.md` or `IMPLEMENTATION.md`). In a project without one, don't create one unless
asked.

Working on an item nearly always turns up more work. That is expected. What goes wrong is filing
all of it the same way: at the end, under an id that says nothing, with no word on how soon it
matters. The rules below make you decide three things for each piece of new work, and write the
answers down.

## What a plan has

- **Numbered groups**, in the order they are built. Each starts with one or two lines saying
  what the group is for and what later groups rest on it. That purpose line decides what belongs
  in the group.
- **Four later groups**, after the numbered ones: Follow-ups, Undecided, Known defects, Ideas
  (see "The later groups").
- **Items** inside groups. An item says what to do and how to tell it is done.
- **Marks**: `[ ]` open, `[~]` started, `[x]` done with the date. Change the mark in the same
  commit as the work.
- **Next**: one line near the top naming the id to take next.

## Where the plan lives

- **One plan per project**, not one per directory: a plan is an order, and work crosses
  directories. A part gets a plan of its own only when it is large and mostly independent, so
  that its work has its own order. The main plan then names it. Leave existing plans as they are.
- **Start with one `PLAN.md`.** When it passes about 400 lines, or two groups are worked on at
  once, propose splitting it: `PLAN.md` becomes an index, and each group gets a file in `plan/`
  (`plan/group_13_water_in_rooms.md`). The four later groups share `plan/later_groups.md`.
- **The index** holds the groups in order, each with its purpose line, its state and a link. A
  group's own **Next** is in its file, so parallel groups don't edit the same line.
- **The plan file is the memory.** Anything a fresh session needs to carry on (what is running
  and where, the user's answers, what was learned) is written there as it happens.

## Ids

- An item's id is its group and its number in that group: `3.4` is item 4 of group 3. An item in
  a later group uses the group's word: `Followup.2`, `Undecided.1`, `Defect.5`, `Idea.3`.
- A sub-item adds a number: `3.4.1`, `Defect.5.1`.
- A group's own follow-up puts the group first: `13.Followup.2`. It has its own numbers,
  separate from the general `Followup.2`.
- A new item takes the next number never used in its group. Ids are never reused. When finished
  items are deleted, the group keeps a line saying the highest number used.
- The order to do items in is their order in the file, not their numbers. A new item goes where
  the order puts it, above whatever rests on it, even if that is above lower numbers.
- Parallel branches clash when both take the next number. Choose a new item's number just before
  merging, after `master` is merged in. In a coordinated group (`/work-plan-group`), item sessions
  report new work and the coordinator files it.
- Cite ids in commits and docs. Outside the plan itself, write the plan's name before the id
  (`PLAN 3.4`, `PLAN Defect.5`): a bare `3.4` reads as a section or version number, and a
  project may have two plans numbered the same way.

## New work: three decisions

### 1. How soon it matters

Ask these in order. The first yes decides.

| Class | The test | What you do |
|-------|----------|-------------|
| **Fix in passing** | Does it take a few minutes, in files this change already touches, with no design choice to make? | Do it now. Name it in the commit and in your report. File no item. |
| **Do first** | Would later items or groups be written differently depending on how it turns out? | File it above everything that rests on it. Bring the item in hand to a working state, then stop and tell the user before taking another item: the order has changed. |
| **Needed for its group** | Would the group's purpose line be untrue without it? | File it in that group. The group isn't done until it is. |
| **Worth doing with its group** | Is the same code open while the group is worked on, and would coming back later cost clearly more (reading it again, testing it again, redoing work)? | File it in that group, marked `(can be cut)`. |
| **Later** | None of these. | File it in a later numbered group or in one of the four later groups. |

- Unsure between two classes: take the later one. The exception is "do first" against "needed
  for its group": ask the user.
- "Worth doing with its group" is how a group grows without end. Use it only when you can say
  what coming back later would cost, and write that on the item.

### 2. Which group it lives in

How soon it matters and what it is about are separate questions. The class answers the first;
the groups' purpose lines answer the second.

1. A numbered group whose purpose line covers it, wherever that group is in the order: the one
   in hand, a later one, or an earlier one. An earlier, finished group that gets a new item is
   open again; say so.
2. Otherwise, one of the four later groups.

A follow-up goes in a group's own list only if the group can't be finished without it (see
"Follow-ups: a group's own or general"). Otherwise it goes in the general pool.

- The item must fit the purpose line as written. If it fits none, it goes to a later group, not
  to the numbered group that sounds closest.
- In a group that isn't being worked on yet, keep the item to a few lines: what and why. It is
  written out when work reaches that group.
- Judge "needed" or "can be cut" against the group that receives the item. If you can't tell
  yet, mark it `(class not set)`; it is settled when that group starts.
- Never add a numbered group yourself. If several items fit no group and share a subject,
  propose a group to the user and put the items in Undecided until they answer.

### 3. Sub-item or its own item

| Shape | Meaning | Rule |
|-------|---------|------|
| Sub-item, `3.12.1` | Part of item 3.12: what 3.12 says it delivers isn't true without it. | 3.12 stays `[~]` until every sub-item is done. |
| Own item, `3.35` | Separate work in the same group. | Takes the next number and its place in the order. |

- A sub-item is always needed by its parent. Work that would only improve on an item is its own
  item, never a sub-item.
- When part of an item is left unbuilt, either the item stays started with that part as a
  sub-item, or the item's text is rewritten to say what it now covers and the rest is filed as
  its own item. Never mark an item done while its text still promises more than was built.

### What to write on a new item

After the title, in brackets: the date, where it came from, and its class with the reason in a
few words. For example: `(2026-12-05, from 3.12's review; can be cut: the placement code is open
now and its tests would need reseeding again later)`. An item with no class written is needed
for its group.

## The later groups

They differ by what happens to their items, so sort by that, not by subject.

| Group | What goes in | What happens to it |
|-------|--------------|--------------------|
| **Follow-ups** (the general pool) | Agreed work that nothing else rests on and no group needs in order to be finished, whichever group turned it up. | Done in order once the numbered groups are done, without asking. |
| **Undecided** | Work that can't be classed or built until the user decides something. | Never built from here. Once decided, it moves to its real group. |
| **Known defects** | A fault that shows rarely, or a risk nobody has seen happen, that nothing else rests on. | Skipped unless the user names one. |
| **Ideas** | Something new or better that nothing is wrong without. | Skipped unless the user names one. |

- An item that needs the user's decision and that ordered work rests on stays in its numbered
  group, marked `(owner)`. Undecided is for decisions nothing is waiting on.
- A known defect carries its evidence: how to show it (the input, the seed), how often it
  happens, and any check that was skipped or loosened because of it. When later work changes that
  evidence, update the item in the same commit. A fault that is common, or that ordered work
  rests on, is not a known defect: class it like any other new work.
- Unsure between Follow-ups and Ideas: if the design or the user already says it should be so,
  it is a follow-up; if it is your own suggestion, it is an idea.

## Questions for the user

**Does it block?** A question blocks only if later items depend on the answer, or a wrong guess
would be hard to undo.

- **Blocking:** ask, and carry on with whatever doesn't depend on it.
- **Not blocking:** build the reading that fits the design best, mark it `(agent's reading)`,
  and list it in your report.
- **Only a number or a default:** choose it and move on. Ask about how features work, not tuning.
- **At the start of a group**, read all its items and ask the questions about intent together,
  before building.

**How to write one.** The user reads it cold, often on a phone. Every question has:

1. What it's about in plain words. Define any term that isn't everyday language. Never use a
   name you coined while building without saying what it means.
2. What happens now, and a concrete example (a place, a number, a small sketch if it's about
   shape or layout).
3. Lettered options. For each, what the user would see differently in the result.
4. Your recommendation and why, marked as yours.

```
**Should an import retry after a timeout?** (blocks 3.8)
Today one timeout fails the whole import. Example: a 2 GB file on a slow link fails at 90%.
(a) Fail at once, as now: simple, but the user starts again.
(b) Retry three times, then fail: most slow imports finish, and a dead link takes longer to report.
Recommended: (b), because most timeouts so far went away on their own.
```

Record the answer where it applies, with `(owner, <date>)`, in the user's words where they
matter. Then update every item it affects.

## Follow-ups: a group's own or general

What decides is when the work should be done, not which group it came from (the owner,
2026-12-29).

| Where | What goes in | When it's done |
|-------|--------------|----------------|
| **A group's own**: a "Follow-ups" list at the end of that group | Work needed to finish that group, best done at its end, once its other items are built | Last in the group. The group isn't done until they are. |
| **The general pool**: the later group "Follow-ups" | Every other agreed follow-up, including one that a group's work turned up but that makes sense later | In order, once the numbered groups are done |

- The test for a group's own: would the group be unfinished without it? If not, it goes in the
  general pool, however close its subject is. Note there which group it came from.
- If other items of the group rest on it, it is an ordinary item in its place in the order.
- At a group's end, do its follow-ups before the design review.
- In an existing plan, propose moves of follow-ups and wait for the user. A moved one takes a new
  id and leaves a pointer line.

## Finishing and moving

- **A group ends with a design review with the user**, before the next one starts. Look at the
  group as a whole, not item by item, and show: what was built (with something to look at), each
  special case or exception added and whether a simpler design would remove it, every agent's
  reading still not ruled on, and settings nobody asked for. Its findings become items.
- **Then clear the group out.** Delete its finished items (git keeps them), apart from what open
  items need as context, and keep the highest-number line. Check that **Next**, the marks and
  the items still open match what is really built.

- A group is done when every item in it is done, apart from `(can be cut)` items the user has
  moved out. When only those are left open, list them and ask: finish them here, or move them
  to the general follow-ups. Don't move them yourself.
- An item that moves to another group takes a new id there. Its old id stays as one line
  pointing at the new one (`3.31: moved to Defect.6, 2026-12-05`), because commits cite it.
- Moving an item out of the order (to Undecided, Known defects or Ideas) is the user's call
  unless they have already said so. Propose it.

## What to report

Report on plan work in the layout in `~/.claude/skills/work-plan-group/report-format.md`, whether
or not a coordinator is running. Read it before your first report. In short, in this order: a
first line with what finished and how much needs the user; what's new; what was decided without
the user; what was checked and what wasn't; problems; what's running and next; and last, what
needs the user, numbered so they can answer "go" or "1a, 2 ok".

When a major item is finished, include something to look at: a picture, a sample of the output
or a command to try.

At the end of every prompt that changed the plan, also list:

- Each item added: its id, its class and the reason in a line.
- Anything fixed in passing.
- Anything moved, and any earlier group that is open again.

When a group finishes, also list what is in Undecided, so the user can rule on it before the
next group starts.

## Project rules

- A project's own plan rules add to these and win where they differ.
- A plan that already uses another id scheme keeps it: don't renumber unasked, and never change
  an id that commits or docs cite without leaving the pointer line. Sort new work by the three
  decisions all the same, as far as the plan's groups allow, and say once that the plan could be
  converted.
- When you write a new plan, give every group its purpose line and its ids in this form from the
  start.
