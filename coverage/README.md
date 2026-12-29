# Tax rule coverage registry

This folder is the source of truth for one question: **which tax rules does the engine handle, and which does it not?**

It replaces hand-written gap lists. A gap list only shows the gaps someone thought of. The registry works the other way round: it defines a closed universe of rules, and every cell of that universe must be resolved with an explicit status. A cell nobody has looked at fails validation.

## The closed universe

| Level | Universe | Defined in |
| --- | --- | --- |
| Federal | Every line of Form 1040 and Schedules 1, 1-A, 2 and 3, plus every form that can attach to an individual return, plus cross-cutting rules | `federal/line-universe.json` |
| State | 51 jurisdictions × 25 rule categories | `taxonomy.json` |
| Local | Every local income, wage or payroll regime that an individual can owe or see withheld | `local/universe.json` |

The universes are kept apart from the entries on purpose. When a tax authority adds a line, a category or a local tax, add it to the universe first. Validation then fails until someone writes the entry.

## Files

- `taxonomy.json`: statuses, tiers, the 25 state categories, the list of jurisdictions.
- `federal/line-universe.json`: the federal forms and their lines.
- `federal/*.json`: federal entries.
- `states/XX.json`: one file per state and DC.
- `local/universe.json`: the local regimes.
- `local/XX.json`: local entries, one file per state that has local taxes.
- `cases/federal.json`, `cases/states/XX.json`, `cases/local/XX.json`: test cases (see [Test cases](#test-cases)).

## Entry format

```json
{
  "id": "CA.rates_brackets",
  "category": "rates_brackets",
  "title": "California tax rate schedules X, Y, Z",
  "form": "Form 540, line 31",
  "authority": "https://www.ftb.ca.gov/forms/2025/2025-540-tax-rate-schedules.pdf",
  "status": "partial",
  "byYear": { "2024": "implemented", "2025": "not_modeled", "2026": "not_modeled" },
  "engineAnchor": "{ rate: 0.093, min: 68350, max: 349137 }",
  "testAnchor": null,
  "gap": "Only the 2024 schedule is in the code and it is applied to every tax year.",
  "planItemsClosingGap": ["PLAN 4.2"],
  "verified": { "date": "2026-11-22", "source": "https://www.ftb.ca.gov/forms/2025/2025-540-tax-rate-schedules.pdf", "finding": "2024 values match. 2025 single 9.3% bracket starts at $70,606, not $68,350." },
  "notes": "Optional free text."
}
```

| Field | Rule |
| --- | --- |
| `id` | Unique. Starts with the jurisdiction code (`CA.`, `FED.`). Add a suffix when a category has several entries: `CA.other_credits.renters`. |
| `category` | State files: one of the 25 ids in `taxonomy.json`. Federal and local files: free text grouping. |
| `title` | The rule, in plain words. |
| `form` | State and local: free text naming the form and line. Federal: the form id from `line-universe.json`, with `line` as a separate field. |
| `authority` | https URL on the tax authority's own site where the rule is stated. |
| `status` | `unreviewed`, `implemented`, `partial`, `passthrough`, `not_modeled` or `not_applicable`. Definitions are in `taxonomy.json`. |
| `byYear` | One status per supported tax year. Required for `standard_deduction`, `personal_exemptions` and `rates_brackets`. Optional elsewhere. `status` must equal the worst year. |
| `tier` | Federal and local entries only: `core` or `situational`. State entries take the tier from their category. |
| `regime` | Local entries only: the regime id from `local/universe.json`. |
| `engineAnchor` | Required when anything is in the code. An exact substring of `src/tax-engine.ts` (or of `engineFile`) that sits in the code implementing the rule. Validation fails if the substring disappears, which is how the registry notices that code moved or was deleted. Pick something distinctive. |
| `testAnchor` | Optional. An exact substring of `src/tests/test-tax-engine.ts` (or of `testFile`) in a test that covers the rule. |
| `testFile` | Optional, mirroring `engineFile`: the file `testAnchor` is checked against, as a path from the repository root, when it is not `src/tests/test-tax-engine.ts`. It can be another test file under `src/tests/`, or a case file such as `coverage/cases/federal.json` with the case id as `testAnchor`. Requires `testAnchor`. |
| `gap` | Required for `partial`, `passthrough` and `not_modeled`: what is missing or wrong, specifically. |
| `planItemsClosingGap` | Optional, on an open entry of any level: the items of [PLAN.md](../PLAN.md) that close the gap, as a list with the plan's name before each id: `["PLAN 1.7"]`, or `["PLAN 1.7", "PLAN Followup.2"]` when no single item closes it. Recorded on the entry and shown in the open gaps report (owner, 2026-12-29). A finished entry must not have it (agent's reading, 2026-12-29). |
| `verified` | `null`, or `{ date, source, finding }`. Set it only when the source URL was actually opened and read. Never fill it from memory. |
| `notes` | Required for `not_applicable` (say why). Optional elsewhere. |

A state file wraps its entries like this:

```json
{ "jurisdiction": "CA", "name": "California", "hasIncomeTax": true, "authorityHome": "https://www.ftb.ca.gov", "entries": [ ... ] }
```

States without a broad income tax set `hasIncomeTax` to `false` and only need the four categories in `noIncomeTaxCategories`.

## Choosing a status

- Nobody has audited the cell: `unreviewed`. These are placeholders written by `npm run coverage:seed`. They count as open gaps, so a jurisdiction with unreviewed cells is never reported as ready. Auditing a cell means replacing its placeholder with a real entry.
- The engine has rule logic and the numbers match the authority for that year: `implemented`.
- The engine has rule logic but a number is stale, a limit is not enforced, or a class of filer gets the wrong answer: `partial`.
- The user can type an amount into a generic field or panel and the engine adds or subtracts it, with no logic of its own: `passthrough`.
- Nothing in the engine: `not_modeled`.
- The state has no such rule: `not_applicable`.

When in doubt between two statuses, pick the worse one.

## Test cases

A test case is a return worked from an official source, stored as data so the project can count cases per jurisdiction and see which rules no case reaches. `src/tests/test-cases.ts` runs every case in `npm test`.

One file per jurisdiction: `cases/federal.json`, `cases/states/XX.json`, `cases/local/XX.json` (XX is the state code). Each file is `{ "jurisdiction": "XX", "cases": [ ... ] }` (`"FED"` for the federal file).

```json
{
  "id": "FED.2026.mfj_140k_two_children",
  "jurisdiction": "FED",
  "year": 2026,
  "kind": "hand_calculation",
  "source": "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf",
  "sourceNote": "Section 4.14(1): standard deduction $32,200 ... line 16 = 11,600 + 0.22 x 7,000 = 13,140 ...",
  "covers": ["FED.f1040.12e", "FED.f1040.15", "FED.f1040.16"],
  "input": { "filingStatus": "married_joint", "w2s": [{ "box1": 140000 }], "dependents": { "childrenCount": 2 } },
  "expect": { "deductionCalc.result": 32200, "taxableIncomeCalc.result": 107800, "taxBeforeCreditsCalc.result": 13140 }
}
```

| Field | Rule |
| --- | --- |
| `id` | Unique across all case files: jurisdiction, tax year, name (`CA.2025.booklet_example_1`). |
| `jurisdiction` | The jurisdiction of the file the case is in. |
| `year` | A supported tax year. The runner sets it on the state, so `input` must not. |
| `kind` | One of `caseKinds` in `taxonomy.json`: `vendor_scenario` (a test return the authority publishes for software developers), `worked_example` (an example in official instructions or a publication), `tax_table_row` (a row the authority prints), `hand_calculation` (worked by a session on the official form). The first three are official; the last is not. |
| `source` | https URL of the page or PDF the case comes from. |
| `sourceNote` | Where in the source (page, example number). Required for `hand_calculation`, where it must give the steps and where each figure is in the source. |
| `covers` | Registry entry ids whose rule changes this case's expected values. Only those: do not list an entry the case does not exercise. Every id must exist. |
| `input` | Overrides of the default `TaxAppState` from `src/tests/helpers.ts` (tax year 2025, single, resident of Texas, no income). Plain objects merge key by key; arrays replace. Each W-2 needs only the boxes that matter: boxes 3 and 5 default to box 1, the rest to 0. |
| `expect` | Map of result path to expected value. A path is read from the `calculateTaxes` result with dots; inside an array, a segment picks the element whose `state`, `id`, `code` or `regime` matches, so `stateReturnsCalc.CA.stateTaxableIncome` reads the California return. Numbers are whole dollars unless `rounding` is `"cent"`. |
| `rounding` | Optional. `"dollar"` (default) or `"cent"`: how the engine's value is rounded before it is compared, as the form rounds. |

A case that fails means the engine or the reading of the source is wrong. Find out which; never change the expected value to make it pass. An existing test moves into a case only when its expected value comes from the source. Tests of UI helpers stay in `src/tests/test-tax-engine.ts`.

`node scripts/coverage-check.mjs` validates the cases together with the registry (unique ids, known kind, https source, supported year, `covers` ids that exist), adds a **Cases** column to the matrix, and writes `docs/coverage_test_cases.md`: cases per kind for the federal return, each state and each local regime, then three lists:

1. Entries that are `implemented` with no case.
2. Entries that are `implemented` whose only cases are `hand_calculation`.
3. Year-sensitive entries (`byYear`) with no case for one of the years they mark `implemented`.

`--strict-cases` makes lists 1 and 3 errors. It stays off in `npm test` until the entries that were implemented before cases existed have cases.

### Writing a test in code

`src/tests/helpers.ts` builds a minimal valid `TaxAppState`, so a test is a few lines:

```ts
import { makeState } from './helpers.js';
const res = calculateTaxes(makeState({ year: 2026, residentState: 'PA', w2s: [{ box1: 60000, states: [{ state: 'PA', stateWages: 60000 }] }] }));
```

A new test file goes in `src/tests/` with a name starting `test-`. `npm test` runs every compiled `dist/tests/**/test-*.js` through `scripts/run-tests.mjs`, each in its own process.

## Commands

```
npm test                  compile, run every test file under dist/tests/ (including the case runner), then validate
                          the registry
npm run coverage:seed     add an `unreviewed` placeholder for every cell of the universe that has no entry, and drop
                          federal placeholders (federal/unreviewed.json) whose cell has since been audited
npm run coverage          validate, then regenerate docs/coverage_matrix.md, docs/coverage_open_gaps.md and
                          docs/coverage_test_cases.md
npm run coverage:branches run the case runner under c8 and list, per file, the branches of src/tax-engine.ts and
                          src/state-rules/ that no case reaches (--summary for counts only, --out <file> to save the list)
node scripts/coverage-check.mjs --check                          validate only (also runs in npm test)
node scripts/coverage-check.mjs --check --strict-cases           also fail on implemented entries without cases
node scripts/coverage-check.mjs --file coverage/states/CA.json   validate one file (a case file is checked against the whole registry)
node scripts/run-tests.mjs test-cases                            run only the compiled test files whose path contains "test-cases"
```

`coverage:branches` is the second check on `covers`, which is a claim made by whoever wrote the case. It compiles `src/` with source maps into `.cache/branch-coverage/` (git-ignored, so `dist/` is untouched) and does not gate the build. V8 reports a block only where its run count differs from the enclosing block, so the output lists every unreached block but gives no meaningful percentage. c8 is pinned to 7.x because later versions need Node 14.18 or newer.

Validation fails when a file or test case is malformed, a cell of the universe has no entry, an `engineAnchor` or `testAnchor` no longer matches its file, or a state file and the local universe disagree about local taxes. Open gaps never fail validation. They are counted and listed in the generated reports. An open entry that names no plan item isn't an error either: `docs/coverage_open_gaps.md` counts them for each level. The check looks at the form of `planItemsClosingGap` only, not at whether the item exists, because finished items are deleted from the plan (both are the agent's reading, 2026-12-29).

## When to touch the registry

- **Planning or finishing work** (agent's reading, 2026-12-29). When a plan item is added, moved to another id or narrowed, correct `planItemsClosingGap` on the entries it closes. An entry that only adds up other entries names every item those name. When an item is done, take it off its entries: an entry it finished loses the field, and one still open names the item that closes the rest.
- **The universe grows** (a new form line, category, jurisdiction or local regime). Add it to the universe file, run `npm run coverage:seed`, then audit the new `unreviewed` cells.
- **Changing the engine.** Update the entries for the rules you changed, in the same commit, and add a case for each rule with an expected value from the source. If you renamed code an anchor points at, validation tells you.
- **New tax year.** Add the year to `SUPPORTED_TAX_YEARS`. Every year-sensitive entry then fails until it has a status for the new year.
- **A law changes.** Update the entry's `authority`, `status` and `gap`, and clear `verified` until the new source has been read.
- **Readiness.** A jurisdiction is core-ready for a year when it has no open core entry, and fully covered when it has no open entry at all. The generated matrix shows both.
