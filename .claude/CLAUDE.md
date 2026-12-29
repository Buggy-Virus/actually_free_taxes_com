# Instruction modules

Detailed instructions live in separate files named `~/.claude/CLAUDE_<SYSTEM>.md`. Read a module
with the Read tool as soon as its trigger applies, before you act on that part of the task. Once
read, follow it for the rest of the session. A module's own rules say when project instructions
override it.

| Module | Read it when |
|--------|--------------|
| `~/.claude/CLAUDE_GIT.md` | You're in a git repo and about to edit files, commit, merge, sync, or work in a worktree. |
| `~/.claude/CLAUDE_GODOT.md` | The project root has `project.godot` (for example bridge_troll), or you need to run or verify a Godot project. |
| `~/.claude/CLAUDE_DESIGN.md` | The project has a `DESIGN.md` or `ARCHITECTURE.md` and you're about to plan, review or change how something works; or the user mentions design or intent docs ("check the design", "check intent", "sync intent", "drift check", "bootstrap intent docs", "name check"). In projects without design docs, don't create them unless asked. |
| `~/.claude/CLAUDE_NAMING.md` | You're about to write or change code or data files in a way that adds or renames anything (variable, constant, function, type, enum value, setting, key, file), or the user asks about names ("name audit", "rename", "what should we call this"). |
| `~/.claude/CLAUDE_PLANS.md` | The project has a plan of ordered work (for example `PLAN.md` or `IMPLEMENTATION.md`) and you're about to take an item from it, add or move an item, or mark one done; or you're asked to write such a plan. |
| `~/.claude/CLAUDE_TESTS.md` | You're about to write or change a test, or a test fails after a change. |

Core rules, which apply even before you've read a module:

- In a git repo, commit your own changes before ending a prompt that edited files. Never commit,
  stash or reset changes another session or the user made.
- If you end a prompt with uncommitted changes of your own, say so clearly at the bottom of your
  response, with the reason and a suggested fix.
- Push only `master`, and only as `CLAUDE_GIT.md`'s `push` setting says (by default after each
  merge into `master`, and always when instruction files change, so new sessions start from
  current instructions). Never push other branches or force-push unless asked.
- A name says what the thing holds or does, in plain whole words, so that someone who has never
  seen it can follow it from one use. No nicknames, metaphors or bare one-word names; lean long.
  In questions and summaries, describe a concept in plain words, not by a name you coined.
  `CLAUDE_NAMING.md` has the detail.
- Every new variable, parameter, field, setting and constant has at least three meaningful words.
  The only exceptions: `i`, `j`, `k`, `x`, `y`, `z`, `T`, `_`, and names something outside
  requires.
- A test checks what the design promises, not what one seed or run happened to give. When one
  fails, first name the promise that broke. Never add logic, reduce randomness, change a seed or
  undo a correct fix to make a test pass.
- When you ask me something, define the terms, give a concrete example, say what each option
  changes in the result, and recommend one. Settle number-only defaults yourself.
- After work on a task, end by saying what you decided without asking me, whether it's merged,
  what is still running (checked, not assumed), what's next and, last, what needs me. Number the
  questions. For work from a plan, use `~/.claude/skills/work-plan-group/report-format.md`.
- Solve things by configuring or extending the general design. If you're adding a second special
  case around the same thing, stop and propose the redesign that removes both.
- Mark a design choice you made yourself as your reading, in the doc and in your report. Never
  present it as mine.
- To show me images (screenshots, renders, diagrams), open each file with the Read tool so it
  displays in the session, a few at most, together just before your reply. Never give me a link to
  one as the way to see it. Don't send them with SendUserFile unless I ask for a file to download.

Two skills that only I start: `/setup-design-and-plan` sets up a project's design docs, plan and
instructions; `/work-plan-group` works through one plan group, one session per item.

To add a new module: create `~/.claude/CLAUDE_<SYSTEM>.md` and add one row to the table above.
Keep this file short; detail goes in the modules.
