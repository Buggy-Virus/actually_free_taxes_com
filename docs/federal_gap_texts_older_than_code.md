# Federal gap texts that look older than the code

Made by PLAN 1.1 on 2026-12-29, by reading each open situational federal entry's `gap` against `src/`. No status was
changed. "Closed" means the code appears to do what the gap says is missing; nobody checked a row against a source or a
test case. The session of the plan item an entry names checks the row, corrects the entry, and deletes the row here.
PLAN 1.6 (merged 2026-12-29, e2388ce) may already have corrected the rows for its own entries: read the entry first.

| Entry | What the gap says | What the code does |
| --- | --- | --- |
| FED.sch1.8e | names nothing open | Form 8853 Sections A, B and C are figured; FED.f8853.form is implemented; 6 cases |
| FED.input_docs.1099_ltc | no input | Form 8853 Section C rows (form8853.ts computeForm8853SectionC) |
| FED.input_docs.w2_box7_8 | box 7 unused, box 8 not added | box 7 on Schedule SE line 8a and Schedule 1-A tips; box 8 is the least Form 4137 line 4 |
| FED.input_docs.w2g | no input without a W-2G; box 15 not in SALT | winnings on no W-2G are typed and raise the loss limit; FED.schA.salt_taxes_paid counts W-2G withholding, typed as one amount |
| FED.input_docs.1099_k | no path for personal items | two fields split off what is not income and what is reported elsewhere |
| FED.f2120.form | no multiple support handling | household.ts multipleSupportOk; the paper form is still missing |
| FED.f8332.form | cannot say what a release allows | the release field drives the dependent tests; the paper form is still missing |
| FED.f6251.preferences | no private activity bond interest or refund subtraction | lines 2b and 2g are figured; stock options, depreciation and passive items are still open |
| FED.f6251.amti | no net qualified disaster loss | lines 2a and 3 handle it (tax-engine.ts, form6251['3']) |
| FED.f2555.feie, FED.sch1.8d | EIC and additional child credit not blocked | both blocked (family-credits.ts files2555) |
| FED.schSE.other_se_income | EIC does not use Schedule SE line 4b | FED.schEIC.earned_income is implemented with it; Form 2441 and Schedule 8812 not checked |
| FED.f1040.5c | public safety officer exclusion has no input | it has one (publicSafetyOfficerPremiums) |
| FED.f1040.17 | Form 8936 typed | figured (form8936.ts) |
| FED.f1040.7a | carryforward not produced | worksheet figured (FED.schD.carryover implemented); printing remains |
| FED.f8615.form | no input for a loss deduction on the Alternate Worksheet | alternateWorksheetAddBack includes it |
| FED.schE.rental | states see only the first property's state | residency.ts rentalPropertyAmounts reads each property |
| FED.schF.farm_profit | city and county taxes do not read a farm; no net operating loss | local-rules/farm-and-property-income.ts; form172.ts |
| FED.f2106.form | AL and AR do not read line 12 | state-rules/employee-business-expenses.ts (AL, AR); others not checked |
| FED.f4972.form | 11 states still typed | all 11 modules read the form's result, most through lump-sum-distribution.ts |
| FED.f8962.ptc | Form 8814 is not built | built; whether Worksheet 1-2 reads it was not checked |
| FED.input_docs.k1 | passive loss limits open | Form 8582 takes passive K-1s |
| FED.input_docs.2439_1099_patr | no inputs | Form 2439 gain and tax are typed inputs; cooperative distributions on Schedule F only |
| FED.f8801, f3800, f8396, f4136, f8911, f5405 (2024), f8828, f4970 | not_modeled | the result can be typed on its Schedule 2 or 3 line, so by the README these are `passthrough` |
| FED.f6252, f8824, f6781 | not_modeled | the resulting gain can be typed as a Schedule D row, so also `passthrough` |

Texts that still say Form 2555 waits for the owner's rare forms decision: FED.sch1a.3 (core, not in 1.1) and
`docs/owner_actions.md` B2. The same row lists the pre-1994 lump sums.
