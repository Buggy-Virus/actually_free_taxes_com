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
| `testAnchor` | Optional. An exact substring of `src/tests/test-tax-engine.ts` in a test that covers the rule. |
| `gap` | Required for `partial`, `passthrough` and `not_modeled`: what is missing or wrong, specifically. |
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

## Commands

```
npm run coverage:seed     add an `unreviewed` placeholder for every cell of the universe that has no entry, and drop
                          federal placeholders (federal/unreviewed.json) whose cell has since been audited
npm run coverage          validate, then regenerate docs/coverage_matrix.md and docs/coverage_open_gaps.md
node scripts/coverage-check.mjs --check                          validate only (also runs in npm test)
node scripts/coverage-check.mjs --file coverage/states/CA.json   validate one file
```

Validation fails when a file is malformed, a cell of the universe has no entry, an `engineAnchor` or `testAnchor` no longer matches the code, or a state file and the local universe disagree about local taxes. Open gaps never fail validation. They are counted and listed in the generated reports.

## When to touch the registry

- **The universe grows** (a new form line, category, jurisdiction or local regime). Add it to the universe file, run `npm run coverage:seed`, then audit the new `unreviewed` cells.
- **Changing the engine.** Update the entries for the rules you changed, in the same commit. If you renamed code an anchor points at, validation tells you.
- **New tax year.** Add the year to `SUPPORTED_TAX_YEARS`. Every year-sensitive entry then fails until it has a status for the new year.
- **A law changes.** Update the entry's `authority`, `status` and `gap`, and clear `verified` until the new source has been read.
- **Readiness.** A jurisdiction is core-ready for a year when it has no open core entry, and fully covered when it has no open entry at all. The generated matrix shows both.
