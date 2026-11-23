# Coverage Audit Findings (November 2026)

This is the written summary of the audit that first filled the [coverage registry](../coverage/README.md). The registry and its generated reports are the living record. This file is a snapshot dated 2026-11-23 and is not regenerated.

- Every rule and its status: [coverage_matrix.md](./coverage_matrix.md)
- Every open gap with its source: [coverage_open_gaps.md](./coverage_open_gaps.md)

## Verdict

**No.** The engine cannot yet be relied on to file a return for any state or locality, and the federal return has gaps that affect ordinary filers.

| Scope | Result |
| --- | --- |
| Rules tracked | 1,709 |
| Implemented | 100 |
| Partial (computed, but wrong for some filers or some years) | 591 |
| Pass-through (user types the final amount) | 240 |
| Not modeled | 576 |
| Not applicable | 202 |
| Income-tax jurisdictions with every core rule implemented | 0 of 43, in all three tax years |
| Local tax regimes implemented | 0 of 27 |
| Federal core rules still open | 77 |
| States whose rate schedule is right for 2024 / 2025 / 2026 | 12 / 9 / 6 of 43 |

## Defects that repeat across jurisdictions

These are engine-wide causes. Fixing each one closes entries in many state files at once.

1. **State rules have no tax-year dimension.** `STATE_TAX_RULES` is one table. Its values are mostly 2024 figures (2023 for North Dakota, Nebraska and California's brackets) and they are applied to 2024, 2025 and 2026 alike. Federal rules are keyed by year; state rules need the same.
2. **Head-of-household brackets are invented.** `makeBrackets` multiplies single brackets by 1.4. No state does this. Some use the single schedule, some the joint schedule, some publish their own table. Joint brackets derived by a multiplier are also wrong in several states (for example Maryland, Minnesota, Wisconsin).
3. **Refundable state credits never refund.** State tax after credits is wrapped in `Math.max(0, …)`, so the refundable part of every state EITC and child credit is lost.
4. **Deductions that do not exist.** New Jersey, Ohio, Michigan, Illinois, Indiana, Utah and West Virginia get a "standard deduction" from the rate table on top of the real personal exemption, so the exemption is counted twice.
5. **Wrong starting point.** States that start from federal taxable income (Colorado, North Dakota, and others) are computed from AGI minus the 2024 federal standard deduction, which is wrong for itemizers and for anyone with a QBI or Schedule 1-A deduction.
6. **No retirement or Social Security subtractions** in any state.
7. **No part-year residents, and nonresident returns use a full deduction** instead of each state's proration or tax-ratio method.
8. **Reciprocity errors.** Arizona's credit arrangement with CA, IN, OR and VA is treated as wage reciprocity, which zeroes tax that is actually owed. Reciprocity also exempts 1099 income, not only wages.
9. **Local taxes.** Only NYC and Yonkers resident taxes are computed. Maryland uses a flat 3.2% that is wrong for 10 of 24 jurisdictions in 2026. Everywhere else the liability is copied from W-2 Box 19, so there can never be a local refund or balance due. NYC residency is inferred from the W-2 locality, which charges commuters resident tax.
10. **No official output.** The app prints a summary worksheet, not official federal or state forms, and the e-file button is a simulation that tells the user the IRS received the return.

## Federal findings

The year constants (brackets, standard deduction, capital-gain breakpoints, AMT, EITC, child tax credit, Schedule 1-A amounts) matched the IRS revenue procedures for 2024, 2025 and 2026. The gaps are in the logic:

- Qualifying surviving spouse is mapped to married filing jointly for every rule. That is right for brackets and the standard deduction and wrong for the child tax credit phase-out, EITC, Additional Medicare Tax, education and saver's credits, and the Social Security worksheet.
- A filer who can be claimed as a dependent gets the full standard deduction.
- EITC counts only children under 17, has no age test for childless filers, and uses a formula where the IRS requires the table.
- Tax on taxable income under $100,000 is computed by formula where the IRS requires the Tax Table, so results differ by a few dollars.
- Additional Medicare Tax withheld by employers is never credited.
- AMT subtracts itemized amounts even for standard-deduction filers, and nonrefundable credits never offset AMT.
- IRA, HSA, SEP and student-loan deductions have no limits or phase-outs.
- 25% and 28% capital gains are taxed at the flat rate even when the filer's ordinary rate is lower.
- Inputs are too coarse: Schedule C cannot produce a loss, 1099-R has no gross/taxable split, W-2 box 12 codes are ignored, and 1099-B sales are net totals only.

## Individual errors worth knowing

- Massachusetts: income over $1,053,750 is taxed at 13% (the 9% top bracket plus a separate 4% surtax) instead of 9%.
- Colorado: 2024 rate should be 4.25%, not 4.4%. State EITC is 38% in the engine against 50% for 2024 and 2025.
- California: single 9.3% bracket starts at $68,350 in the engine against $72,724 for 2025.
- District of Columbia: wages of nonresidents from states other than MD and VA are taxed, which DC has no power to do.
- Washington: the additional 2.9% rate on capital gains over $1 million (from 2025) is missing.

## How the audit was done, and its limits

- The engine code was read against official sources: IRS forms, instructions and revenue procedures; each state's revenue department; city and county tax offices.
- **1,054 of the 1,709 entries (62%) are not verified against a source.** For those, the rule is recorded from general knowledge of the law and `verified` is `null`. Verification effort went to the numbers that decide most returns: rate schedules, standard deductions, exemptions and resident form instructions for tax year 2025.
- Many 2026 state figures were not yet published. Those entries are marked `partial` for 2026 and say so.
- Some official pages would not open (for example Kansas City, St. Louis, the Michigan city list, parts of the Ohio and New York sites). The affected entries are unverified.
- One lead was reported but not checked: a Washington tax on high earners said to have been signed in March 2026. It is not in the registry.
- Statuses were assigned strictly: when unsure between two, the worse one was chosen. A `partial` entry can mean a single stale number or a broadly wrong computation; read its `gap` text.

## Suggested order for implementation

1. Key state rules by tax year and replace `makeBrackets` with each state's published schedules per filing status (items 1 and 2 above).
2. Remove the non-existent standard deductions and fix the starting point for federal-taxable-income states (items 4 and 5).
3. Let refundable state credits produce a refund (item 3).
4. Fix the federal core gaps listed above, starting with qualifying surviving spouse, dependents' standard deduction and EITC.
5. Add residency inputs (resident locality, move dates) before attempting local taxes or part-year returns.
6. Decide the filing path per jurisdiction (official forms or a supported state portal) before telling users a return is filed.

After each change, update the matching registry entries and run `npm run coverage`.
