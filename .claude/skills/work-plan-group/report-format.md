# Report format

For every report on plan work: when an item finishes, when a group ends, and when the user asks
where things stand. Keep the order. Leave out a section with nothing in it, except **Running**
and **Needs you**, which say "nothing". Plain words throughout: the user may be reading on a
phone, without having seen the work or its names.

```
**Group <number>, <name>: <item> is done. <n> of <n> items finished. <n> questions, <n> choices to check.**

**What's new**
<What now exists or behaves differently, in two or three plain sentences.>
<One short line for each preview picture opened just before this report. Or a sample.>

**Decided without you**
- <The decision, and why, in one line.> (<design doc it's in, if any>)

**Checked:** <merged, with the commit; what was tested or looked at>
**Not checked:** <what is assumed, or taken on the session's word>

**Problems and changes to know about**
- <Tests loosened, deleted, set aside or re-seeded, and why>
- <Special cases added, and why nothing general would do>
- <Faults found and new work filed, with ids>

**Now and next**
- **Running:** <each session, checked just now>
- **Next:** <the item, and what it's waiting for, if anything>
- **Archived:** <old sessions archived since the last report; leave out if none>

**Needs you**

**1. <Question>** (holds up <item>)
<Now, with a concrete example.>
(a) <Option, and what it changes in the result.>
(b) <Option, and what it changes in the result.>
**I recommend (<letter>)**, because <reason>.

**2. Choice I made, fine unless you object:** <what, and what it changes>

*Reply "go" to accept my recommendations, or answer by number, like "1a, 2 ok".*
```

## Rules

- **First line:** what finished, how far along the group is, how much needs the user.
- **Decided without you** is a condensed list of the design and other decisions that were settled
  without asking: by the item's session or by you.
  - Include how something behaves, a gap in the design that was filled, an option turned down that
    the user might have wanted, a default that shapes the result, and work put off or left out.
  - Leave out routine coding choices. Put small number-only defaults together in one line.
  - One line each, at most about six, the most consequential first. If there are more, give the
    count and say where they're written down.
  - Take them from the diff and design docs as well as the session's report, which may miss some.
- **Pictures are shown, not just mentioned.** Whenever a session made preview pictures of its
  result, for a small item as well as a major one:
  - Open each with the Read tool, all together in one step just before you write the report, so
    the user can view and open them in this session. This is the way that works on their phone;
    SendUserFile doesn't (the owner, 2026-12-29).
  - They support the report and mustn't dominate it. Under **What's new**, give each one short
    line, in the order opened: what it shows, its seed, what to look for. Never link a picture or write its path as the way to see it: a
    link opens a browser on the desktop and nothing on a phone. Name the folder once, as code.
  - Usually two to four, six at most: before and after, the seeds that differ most, and always any
    that shows a fault. If there are more, say how many and give the folder.
  - Leave out debugging pictures and ones a later picture replaced.
  - If a question is about how something looks, show its picture in the same turn.
  - If the work changes how something looks and there's no picture, say so under **Not checked**.
- **A choice goes in Needs you instead** if it changes what the user would see or how a feature
  works in a way they might well reject, or if it would be hard to undo later. List it in only
  one of the two places.
- **Needs you comes last,** next to the message box. Its questions and choices share one set of
  numbers, starting at 1 in each report. Use letters only for options.
- An unanswered question is repeated in full in the next report, not by its old number.
- "go" accepts every recommendation and choice in the latest report, and starts whatever is
  ready. Record each as `(owner, <date>)`. If the user answers only some, the rest stay open.
- **Small updates stay small.** With no picture and nothing to decide or know about, send only the first
  line and **Now and next**.
- **At the end of a group,** use the same layout for the whole group, and add before **Needs you**:

```
**Design review**
- **Special cases and exceptions:** <each, and the simpler design that would remove it, if any>
- **Decisions you haven't ruled on:** <all from the group that are still marked as agent's readings>
- **Settings nobody asked for:** <each, with what it controls>
- **Left for later:** <each follow-up this group added to the general pool, in a line>
```
