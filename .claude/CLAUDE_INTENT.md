# Intent docs

The rules for `ARCHITECTURE.md` and `INTENT.md` files are now part of `~/.claude/CLAUDE_DESIGN.md`.
Read that instead. This file stays because projects such as bridge_troll point to it.

A project that uses these names keeps them: `ARCHITECTURE.md` is its root design doc, and each
`INTENT.md` is that directory's design doc. Their `Accepted` decisions are the owner's and
binding, `Proposed` ones are agent's readings, and "Open questions" are undecided: don't settle
them yourself. For a new `INTENT.md` in such a project, copy the shape of its existing ones, or
use `~/.claude/intent-docs/templates/INTENT.template.md`.
