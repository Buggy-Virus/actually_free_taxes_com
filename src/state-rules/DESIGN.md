# State returns: design

How to write a module, step by step: [docs/state_module_guide.md](../../docs/state_module_guide.md).

## Intent

Works out each state's own return the way that state's form does: for someone who lived there all
year, part of the year, or only earned money there. Not responsible for city or county taxes, or for
any federal figure.

## Uses and used by

- Uses: the federal result, the filer's inputs, and where they lived and when.
- Used by: local returns, which read the state result, and the summary.

## How it works

- **A module per state** holds its figures by year, its calculation and its input panels. The shared
  engine picks the year, orders credits, builds the return and shows it.
- **Plain amounts are data. Rules with logic of their own are functions in the module.** States
  differ too much for one shape, and none is forced.
- **Income is divided once**, by shared code. What the filer assigned comes first, then the state
  wages on each W-2, then days of residence for whatever is left.
- **Three methods** cover part-year and nonresident returns: multiply the full-year tax by a ratio,
  prorate the deductions, or tax only the state's share. Each module names the one its form uses.
- **Order:** nonresident returns first, then the home state's return, which reads them for its credit
  for tax paid elsewhere, then the few states that give that credit in the other direction.
- **Business losses over the yearly limit** (federal Schedule 1 line 8p): a state follows the federal
  amount unless its module says that it leaves the amount out, figures its own, or has a rule the app
  can't figure. The shared income splits read that one statement, so a state's income and its credit
  for tax paid elsewhere count the same amount. (agent's reading, 2026-12-29)
- **Losses carried from an earlier year** (federal Schedule 1 line 8a): every income tax module states
  whether its state takes the federal deduction, takes part of it or leaves it out, with the source
  beside it, and the same shared code reads it. A form that leaves the loss out of the income it
  compares between states leaves it out of the income taxed twice as well. An amount the filer typed
  counts the same in the income and in the credit, and the return has one note on the loss. The
  return asks for the state's own loss until the filer enters it. (agent's reading, 2026-12-30)
- **A state's own losses** have one panel and one calculation for all states. The filer adds one row
  for each loss year: the loss, or the lines of that year it is worked out from, and what earlier years
  used up. The shared code drops the losses that ended, uses the rest from the earliest year, applies
  the limit and gives what is carried to next year. A module states only its rules and gives this
  year's income in its form's words. Losses by year replace the one amount an older draft holds for
  the form line; the two are never added. (agent's reading, 2026-12-30)
- **A part of a loss assigned to a state lowers income**, whether or not the filer typed a minus sign.
  Only an item that can earn money in one place and lose it in another, such as a business, asks which
  it was. When an assigned part doesn't fit the whole item, the panel and the return say what the
  other parts then come to. (agent's reading, 2026-12-30)
- **Reciprocity** (two states agreeing not to tax each other's commuters) covers wages only.

## Promises

- **Always:** a year with no rules gives a "not supported" return, with nothing figured. Enforced by:
  `test-state-framework`.
- **Always:** a part-year resident never gets a full-year return in place of one the app can't
  figure. Enforced by: `test-state-framework`.
- **Always:** credits that can't be refunded are limited to the tax left, in the form's order;
  refundable ones can produce a refund. Enforced by: `test-state-framework`.
- **Can happen:** a state taxes something other than wages (Washington's capital gains), or an
  official example disagrees with the state's own table. The table or rule is followed, and the
  disagreement goes in `docs/owner_actions.md`.

## Must leave alone

- Other states' modules. Whatever two states share goes in the shared files.

## Decisions

- One file per state, so that parallel sessions don't conflict. (from commit fec972b)
- Income nobody assigned to a state is divided by days of residence. It is an approximation, and the
  return says so. (agent's reading; waiting on the owner in `docs/owner_actions.md` B3)

## Where the code differs

| Today | In the design | Plan item |
|-------|---------------|-----------|
| Massachusetts has no module | One module per state | PLAN 4.1 |
| Michigan and Kentucky use an approximation for nonresidents and have no part-year return | The state's own form | PLAN 5.1, 5.2 |
| One return per state, so someone who moves away and keeps earning there gets a note, not a second return | Every return the filer owes | PLAN 5.3 |
| The Illinois module reads federal credit figures from the engine that calls it | Modules read results | PLAN Idea.1 |

## Gotchas

- W-2 wages of a commuter covered by reciprocity are left out of the income lines but not out of the
  list of items.
- A part-year calculation that starts from the full-year one must not take the credit for other
  states' tax twice.
