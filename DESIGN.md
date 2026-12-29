# ActuallyFreeTaxes.com: design

How the app should work. When the code differs, the code is wrong or behind. Rules for this doc:
`~/.claude/CLAUDE_DESIGN.md`.

## 1. Purpose

A free web page where a person works out their own federal, state and local income tax and sees how
every figure came about. Everything is on one scrolling page: the forms they received at the top,
each calculation below, and lines connecting an input to what it changes. Tax years 2024, 2025 and
2026.

What it does not do:

- Send a return to a tax agency. The filer files it. (agent's reading, 2026-12-29: the default until
  the owner decides on electronic filing, PLAN Undecided.1)
- Give tax advice.

## 2. Principles

Numbered and binding. A change is judged against these.

1. **Every figure shows its working.** A calculated amount comes with the general formula and the same
   formula with the filer's numbers in it. Rules out a total nobody can trace. (owner, 2026-12-29)
2. **Tax figures come from an official source.** Rates, limits and rules are read on the tax
   authority's own page or form before they are written. Never from memory, and never projected for a
   year that isn't published. (owner, 2026-12-29)
3. **Say "not figured" rather than guess.** Where a rule, year or answer is missing, the return says
   so in words. Another year's rules are never used silently. (owner, 2026-12-29)
4. **Never imply that a return was filed or is complete when it isn't.** (owner, 2026-12-29)
5. **Tax data stays in the browser.** What the filer types is never sent anywhere, and bank numbers
   are left out of exports. (owner, 2026-12-29)
6. **Each figure is worked out once.** Whatever needs it reads the result. State and local returns
   read the federal result and never recompute it. (owner, 2026-12-29)
7. **Each state or local tax lives in its own module.** What only one state or place does never goes
   into the shared engines. (owner, 2026-12-29)
8. **Every rule has a registry entry and a test taken from its source.** An expected value is never
   changed just to make a test pass. (owner, 2026-12-29)

## 3. The parts

| Part | Directory | What it's for |
|------|-----------|---------------|
| App | [`src/`](src/DESIGN.md) | The federal return, the screens and the saved drafts |
| State returns | [`src/state-rules/`](src/state-rules/DESIGN.md) | One module for each state with an income tax |
| Local returns | [`src/local-rules/`](src/local-rules/DESIGN.md) | City, county, school district and transit taxes |
| Coverage registry | [`coverage/`](coverage/README.md) | Which tax rules are handled, and the test cases that prove it |

**How they connect:** the screens save what the filer enters. One calculation reads all of it: the
federal return first, then the state returns, which read the federal result, then the local returns,
which read both. A summary adds them up, counting each return once. The screens draw the result. The
registry stands beside the code: each entry points at the code that carries out its rule, and the
check fails when that code moves or disappears.

## 4. Rules every part shares

- Round where the form rounds, following that form's own instructions. (from commit fec972b) Enforced
  by: the test cases.
- A figure carried over because this year's isn't published is named in a note on the return and
  marked `partial` in the registry. (from commit fec972b)
- When a page and the registry disagree, the page wins and the entry is corrected. When no official
  source can be read, the rule isn't built, and what was tried is written down. (from commit fec972b)
- When unsure between two registry statuses, take the worse one. (from commit e726291)
- A return saved earlier still opens. When a new form replaces an older single amount, both ways of
  entering the same facts give the same state and local tax. (agent's reading, 2026-12-29) Enforced
  by: `test-inputs-entered-in-two-forms`.
- `dist/` is tracked in git, because GitHub Pages serves it as it is. It is committed with the source
  it was compiled from. There is no bundler: browser modules are plain ES modules. (from commit
  fec972b)
- When a jurisdiction's last rule is built, add every test scenario and worked example the authority
  makes public, then fill in its row in `docs/form_approval_requirements.md`. Never label an invented
  scenario official. (from commit 0f3bdd7)

## 5. Read this when

| Your change touches | Read |
|---------------------|------|
| Any tax rule, or a test case | [coverage/README.md](coverage/README.md) |
| A state module | [docs/state_module_guide.md](docs/state_module_guide.md) |
| A local tax | [docs/local_module_guide.md](docs/local_module_guide.md) |
| A screen | [docs/browser_check.md](docs/browser_check.md) |
| Printed forms | [docs/form_approval_requirements.md](docs/form_approval_requirements.md) |
| Something only the owner can do, or a reading of an unclear tax rule | [docs/owner_actions.md](docs/owner_actions.md) |

An unclear tax rule that a session had to interpret is recorded in `docs/owner_actions.md` section 2,
not here. This doc holds decisions about the app.

## 6. Where the code differs

| Today | In the design | Plan item |
|-------|---------------|-----------|
| The filing screen's print button makes a short summary with mailing steps, as if it were Form 1040 | Principle 4 | PLAN 3.1 |
| The filing screen recommends IRS Direct File, which was discontinued before the 2026 filing season (`docs/state_filing_reference.md`) | Principle 4 | PLAN 3.1 |
| Nothing warns that a printed return touches a rule that is only partly handled | Principles 3 and 4 | PLAN 3.4 |
| Massachusetts uses one rate table for every tax year | Principles 3 and 7 | PLAN 4.1 |
| More than half of the registry's entries are open, and 20 finished entries have no test case | Principle 8 | PLAN groups 1 to 7; PLAN 2.3 and 4.6 |
