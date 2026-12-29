# <Project>

<One or two lines: what it is, the language or engine, and where the main code lives.>

## Which docs to read

- **Any change to how something works:** `DESIGN.md`, then each `DESIGN.md` on the path down to
  the directories you'll change.
- **Taking work:** `PLAN.md`, at **Next** unless I name another item. Items marked (owner) are
  mine to decide: ask.
- <A kind of task this project has often>: <the doc for it>

## Git settings

Git hygiene: merge-back=<on-request | after-edit>

## Verifying a change

1. Build: `<command>`
2. Run it: `<command, and what to look for>`
3. Tests:

| When | Command | About |
|------|---------|-------|
| While iterating | <only the classes or files you changed> | seconds |
| Before a commit | <quick suite> | <time> |
| Before a merge | <quick suite plus the areas touched> | <time> |
| Shared code changed, or when asked | <everything> | <time> |

<If results are random: how to run the tests with every seed shifted.>

Before merging a change to how something works, run the `design-reviewer` agent on the diff.

## Notes

- <Only what an agent would otherwise get wrong>
