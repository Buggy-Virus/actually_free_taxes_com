# Local returns: design

How to write a module, step by step: [docs/local_module_guide.md](../../docs/local_module_guide.md).

## Intent

Works out taxes owed to a city, county, school district or transit district, each as a return of its
own with tax, payments, and a refund or balance due. Not responsible for state tax, even where the
local tax is filed on the state's form.

## Uses and used by

- Uses: the federal and state results, the residence answers, and the state returns' shared code for
  dividing income.
- Used by: the summary.

## How it works

- **A module per local tax or per state** decides whether the tax applies, then works it out. A tax
  whose credit depends on another local return runs after it.
- **Who owes comes from where the filer says they lived and worked**, never from the place name on a
  W-2. That name only says which tax a withheld amount paid.
- **A tax not worked out yet** still accounts for its withholding: it shows the withheld amount as
  both tax and payment, and says so.
- **Where the law makes withholding final**, that is the rule itself, not a placeholder.
- **Large rate tables** are kept apart from the modules and loaded when their state is in play, by the
  same loader as the federal ones (`src/rate-tables.ts`).

## Promises

- **Always:** in a state with local modules, every amount of local tax withheld is counted by exactly
  one local return. Enforced by: `test-local-withholding-claims`.
- **Always:** a year with no rules gives a "not supported" return. Rules carried from another year
  come with a note. Enforced by: `test-local-framework`.
- **Always:** when local tax was withheld and the filer hasn't said where they live, the
  return asks for it and names the withholding, which isn't counted. Enforced by: `test-local-framework`.
- **Can happen:** a rate table isn't loaded, a filer moves between two taxed places, or the work city
  and home city both tax the same wages.

## Must leave alone

- State returns. A local tax is never added into a state's refund or balance.

## Decisions

- Ask for a tax the inputs make likely, but stay silent about an unlikely one. (agent's reading,
  2026-12-04, recorded in the guide)

## Where the code differs

| Today | In the design | Plan item |
|-------|---------------|-----------|
| Kansas City, Wilmington and Michigan cities other than Detroit show withholding as the tax | A figured return | PLAN 6.1, 6.2, 6.3 |
| Spouses who live in different cities or counties are not handled in New York and Maryland | Each spouse's own place | PLAN 6.4 |

## Gotchas

- The first local module added for a state takes over all of that state's local withholding.
- Module ids use `-` where the registry uses `.`, because test paths split on dots.
