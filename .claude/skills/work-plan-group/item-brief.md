# Brief for one item's session

Fill in every part, and delete what doesn't apply.

**prompt**

```
Build <plan path> item <id>: <title>.

What to deliver: <the item in plain words, with what "done" looks like>
Where: <directories and files>
Not part of this: <neighbouring items, and who has them>

Read first: CLAUDE.md, <design docs>, <earlier items' notes>, and the ~/.claude modules that
CLAUDE.md's table names for this work (CLAUDE_GIT, CLAUDE_DESIGN, CLAUDE_TESTS, CLAUDE_NAMING).

How to work:
- Sync with master first. Before coding, say which part of the design handles this. If it can't
  fit without a special case, stop and report that.
- Build only this item. Don't add plan items: list new work in your report with its class and
  reason, and the coordinator files it.
- A blocking question (later work depends on it, or it's hard to undo): finish what it doesn't
  affect, then end your turn with the question, written as CLAUDE_PLANS.md says. Anything else:
  build your best reading, mark it "(agent's reading)" in the doc, and list it.
- Settle number-only defaults yourself.
- Tests check what the design promises. Never add logic, reduce randomness or change seeds to
  make one pass. Run new tests that use seeds with the seeds shifted too.
- Names have at least three meaningful words.
- Before merging: <the project's checks for this area>, and <its design reviewer, if any>.
- If the work changes how anything looks, make preview pictures of the finished result, over
  several seeds where it varies. Save them where the project keeps pictures, or in a folder named
  for the item outside every worktree, never only in the scratchpad or worktree: those get deleted.
- Update the design docs in the same commit. Merge as CLAUDE_GIT.md and the project say.

Your last message:
- Merged: yes, with the commit, or no, and why
- What was built, in plain words, and something to look at: <picture, sample or command>
- Every picture you made that shows the result: its full path (as code, not a link), the seed or settings it shows, and
  what to look for. Say which are before and after, and which show something wrong. If you made
  none, say why
- Checked / assumed, kept apart
- Every decision you made without asking: gaps in the design you filled, options you turned down,
  defaults that shape the result, work put off. For each, one line on why and what it changes
- Special cases or exceptions added, and why nothing general would do
- Tests loosened, deleted, set aside or re-seeded, each with the reason
- New work found
- Questions, if any
```

**background**

```
<What the group is for, and what rests on it. What earlier items built that this one uses.>
<The owner's decisions that apply, in their own words, with dates.>
<Known traps, and which other sessions are running and what they are touching.>
```
