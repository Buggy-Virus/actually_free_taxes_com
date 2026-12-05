# Local Module Guide

How to add a local tax (city, county, school district, district payroll tax) to the engine. The framework came with
WP-L1 (New York City, Yonkers, MCTMT, NYC UBT, Maryland county tax); WP-L2 and WP-L3 add the other regimes of
`coverage/local/universe.json` the same way.

## Files a local session touches

| File | What goes there |
| --- | --- |
| `src/local-rules/<regime or state>.ts` | The module: rules by year, `applies`, `compute`, panels. One file per regime or per state. |
| `src/local-rules/data/<table>.ts` | Rate tables too large to keep in the module (many localities). Exported as `TABLE: RateTable`. |
| `src/local-rules/index.ts` | Register the module in `LOCAL_MODULES` (order matters, see below) and its tables with `registerLocalTable`. |
| `coverage/local/XX.json` | Registry entries for the regime (status, `byYear`, `engineFile`, `engineAnchor`, `gap`, `verified`). |
| `coverage/cases/local/XX.json` | Test cases from official sources. Paths read `localReturnsCalc.<id>.<field>`. |

Nothing local goes in `src/tax-engine.ts` or in a state module.

## What the framework does

- Runs every local module after all state returns, in the order of `LOCAL_MODULES`. A module that reads another
  local return (NYC resident tax reads the UBT return for the IT-219 credit) is listed after it.
- Asks the module whether the regime `applies`: `false` (no return), `true` (figure it) or `{ notFigured, withheld }`
  (a return that says why nothing was figured and names the withholding it leaves out of the totals).
- Refuses a year the module has no rules for ("not supported"); adds a note when the year's rules are carried from
  another year (`carriedFrom`).
- Refuses to figure when a rate table the module names in `tables` is not loaded (the app loads tables for the states
  in play on demand; the test runners load all of them first).
- Limits nonrefundable credits to the tax in the order given; refundable credits and payments can give a refund.
- Builds the `LocalReturnCalculation`: tax, credits, payments, refund or amount owed, lines, steps, notes. For a tax
  filed on the state form (`filedWith: 'state_return'`), `combined` gives that form's bottom line with the local
  amounts in (display only).
- The unified summary gets one line per local return and `totalLocalLiability`, `totalLocalWithholding`,
  `totalLocalNet`; the grand total is federal + states + local. Each local return is counted once.
- A state with local modules gets no W-2 box 19 passthrough on its state return: its modules account for every box 19
  amount (claim it as a payment, or name it in a not-figured return). States with no local module keep the passthrough.

## Who owes the tax

From the residency inputs, never from the name in W-2 box 20:

- `TaxAppState.residentLocality`: the locality on December 31 in `residentState` (a code of the state's modules, or
  `'OTHER'`; missing means not answered). The Primary State panel offers it when the state has local modules.
- `ResidencyPeriod.locality`: the locality of each period. The residency panel offers the state's localities.
- `ctx.residence` (`src/local-rules/residence.ts`) resolves both into periods with a locality code; helpers
  `statusIn`, `daysIn`, `periodsIn`, `lastLocality`, `unanswered`.
- Work location (a tax on wages earned in a place) comes from the module's own panels, for example the Yonkers days
  of each W-2 on Form Y-203.
- WP-L2, a second answer of residence: a state where the school district is asked apart from the city (Ohio) sets
  `schoolDistricts` on its module (`list`, the form of the codes, the input label). The inputs are
  `TaxAppState.residentSchoolDistrict` and `ResidencyPeriod.schoolDistrict`; `ctx.residence` periods carry
  `schoolDistrict`, with helpers `daysInDistrict` and `districtUnanswered`.
- WP-L2, long lists: a module whose localities live in a rate table defines `localities` (or `schoolDistricts.list`)
  as a getter over the loaded table and sets `localityPattern` (for example `/^\d{6}$/` for a PSD code), so a stored
  code is kept while the table loads. Lists longer than 100 entries are a searchable input (`src/locality-input.ts`:
  an `<input list>` with "Name (code)" options); the inputs store the code.

W-2 box 20 may still say which local tax a box 19 amount paid (NYC or Yonkers), since both are entered on different
lines of the state form. That classification of a payment is the only use of box 20.

## A regime not figured yet, beside one that is

Once a state has a local module, its state return no longer copies W-2 box 19, so a regime of that state that is not
figured yet is registered with `passthroughModule` (`src/local-rules/passthrough.ts`): it claims the box 19 amounts its
`claims(document, ctx)` picks (from the box 20 name; WP-L3 passes the context too, so a passthrough can leave a blank
box 20 to a figured regime of the same state that claims it from the residence or work answers), shows them as both the
tax and the payment (net zero, the summary's
local totals as before) and says why it is not figured. Replace it with the real module when the regime is done (Ohio municipal tax, Philadelphia and the
Pennsylvania LST started as passthroughs). Michigan keeps one: Detroit is figured (`src/local-rules/mi-city.ts`) and
the other cities' box 19 stays a passthrough, split by the box 20 name.

## A tax whose withholding is final

Read the law before modeling a return: when the employee files no return for a local tax on wages (Kentucky
occupational license taxes: returns are a duty of business entities, KRS 67.768, and the employer must withhold,
KRS 67.780), the module says so instead of passing box 19 through: the tax is the amount withheld, shown as the tax
and the payment, with a note citing the law, and only what the employee can actually file is figured (Kentucky: the
refund application for days worked outside the district, `src/local-rules/ky-occupational.ts`). The registry entry is
`implemented`, not `passthrough`: the result is the rule, not a placeholder.

WP-L3 reuses the pattern:

- Alabama occupational taxes (`src/local-rules/al-occupational.ts`): every Alabama box 19 amount is final, with the
  two things an employee can file figured from rows: the city's refund request for time worked outside the city, and
  the city's individual return when the employer did not withhold (gross pay times the percent in the city times a
  typed rate).
- Flat amounts per month or week (Colorado occupational privilege taxes, West Virginia city service fees):
  `employerWithheldFlatFeeModule` (`src/local-rules/employer-withheld-flat-fee.ts`) takes the regime, the years with
  any known self-employed amount per city, the period (`'month'` or `'week'`), the notes and the panel texts, and
  builds a module that claims every box 19 amount of the state, figures a self-employed person's fee (periods times
  the amount, less amounts paid) and, when the cities take employee refund claims, a typed refund of a fee withheld in
  error. Use it only for a state where no locality taxes income, since it claims all of the state's box 19.
- A module that adds the first local module of a state takes over that state's box 19 for good: add the state to
  `src/tests/test-local-withholding-claims.ts` with W-2s whose box 20 names each regime, a blank box 20, and a
  nonresident.

## Patterns added in WP-L3

- One locality list for several modules of a state: the Primary State and residency panels offer the union of the
  state's modules' `localities` (`localitiesOf` in `src/local-rules/index.ts`), so modules that share residence
  answers export one list and the others use it (Oregon: `OR_LOCALITIES` in `src/local-rules/or-portland-area.ts`, with `METRO_LOCALITIES` and
  `MULTNOMAH_LOCALITIES` for the Metro SHS and Multnomah PFA tests). A module with no residence test (transit
  self-employment tax, Portland business taxes) sets `localities: []` and reads the shared lists.
- Two regimes on one form: Metro SHS and Multnomah PFA share one `figure()` (resident lines 1-5, the Schedule INC
  nonresident and part-year lines, then the rate lines) and differ in their year rules and tiers; each is its own
  module and return.
- A prompt instead of silence: when the inputs make a regime likely (a Portland-area resident with self-employment
  earnings, a Portland or Multnomah resident with a Schedule C) but its panel is empty, `applies` returns
  `{ notFigured }` with what to enter; rows that answer "none" return `false`. Do this only where the regime is likely;
  Kansas intangibles (most counties levy 0%) shows no prompt.
- Typed rates, partial status: where no official table can be loaded (Alabama city rates, Kansas intangibles rates
  laid out in many columns in Form 200, West Virginia weekly fees), the panel asks for the rate with where to find it,
  the registry entry is `partial`, and the gap says what the app does not check.

## Module shape

See `src/local-rules/types.ts`. A module has `regime` (universe id), `id` (the regime id with `-` for `.`, since test
paths split on dots; a regime filed on more than one return registers one module per return with the same `regime` and
its own `id`, as Philadelphia's Earnings Tax `PA-philadelphia_wage` and Net Profits Tax `PA-philadelphia_npt`), `state`, `name`, `form`, `filedWith`, `localities`, `years`, optional `tables`, `applies`,
`compute` and `panels` (WP-L2: optional `localityPattern` and `schoolDistricts`). A computation may set `formName` when the
form depends on the locality (Ohio: RITA Form 37 for a RITA member, the city's own return otherwise). A regime owed to
two places, such as the Ohio work city and residence city, can register two modules: the one listed first (work
cities) is read by the second through `ctx.localReturns` for its credit. Panel keys start with the state code (`ny-nyc-...`, `md-local-...`) and are stored with the
state's panels.

## Checklist

1. Universe regime exists; registry entries resolved with sources.
2. Module header comment: forms, years, what is figured, what is left out (with the registry gap).
3. Cases from official sources, each with `source` and, where needed, `sourceNote`.
4. `npm test` exits 0.
