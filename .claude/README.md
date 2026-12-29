# What is in this folder

| Path | What it is | Edit it here? |
|------|------------|---------------|
| `agents/design-reviewer.md` | This project's design reviewer. | Yes. |
| `CLAUDE.md`, `CLAUDE_*.md` | Copies of the owner's rules for all projects, from `~/.claude` on their computer. | No. |
| `skills/` | Copies of the owner's skills (`/work-plan-group`, `/setup-design-and-plan`). | No. |
| `hooks/check_short_names.py` | Copy of the script that lists new names with fewer than three words. | No. |

The copies exist because a cloud session has only this repository. The project's `CLAUDE.md` ("The
owner's rules") says how they are read. To change one, edit the original in `~/.claude` on the owner's
computer, then run `node scripts/copy-rules-from-home.mjs` and commit. `--check` lists the copies that
differ from the originals.
