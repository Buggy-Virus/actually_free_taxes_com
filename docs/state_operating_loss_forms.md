# The states' own operating loss forms

A net operating loss is a business loss larger than the year's income, carried to another year. The states below don't take
the federal deduction (Schedule 1 line 8a) as it stands and allow a loss of their own. The app doesn't figure it: the filer
enters the amount, and the return says so. This list is for the item that will figure these forms (PLAN 1.3.2). What each
state does with the federal deduction, with its source, is in the registry entries `XX.business_income.net_operating_loss`.

## What is missing for every state

The app has the federal losses by year (year, amount, person). It doesn't have, for each loss year:

- the state's income of that year, on the state's own form, and which part came from sources in the state;
- the state's changes to the business result, above all bonus depreciation and section 179;
- income and deductions that aren't from a business, which can't make a loss larger;
- how much of the state's loss was used in each year since, and any carryback.

One shared set of inputs could hold this: one row for each state and loss year, with the loss, the amount used before this
year and, for a filer who doesn't know the loss, the lines of the loss year. The module then applies its own limit and its
years. (agent's reading, 2026-12-30)

## Suggested order

Ordered by the number of 2023 federal returns with a business result (Schedule C) from the state, as a stand-in for the
filers affected; no count of state loss carryovers was found. Source: IRS, Historic Table 2, tax year 2023
(https://www.irs.gov/pub/irs-soi/23in55cmcsv.csv, column N00900), read 2026-12-30.

| # | State | Returns with a business result | Form for the loss | Line that takes it | Rules to build | How hard |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | California | 3,615,260 | FTB 3805V | Schedule CA line 9b2 | Forward 20 years, none back. Suspended 2024 to 2026 when business income and modified income are both $1,000,000 or more. A nonresident counts California income only; a move restates older losses. Disaster losses on their own | Hard |
| 2 | Georgia | 1,275,900 | Form 500 Schedule 4 | Form 500 line 15b | Loss of the year from line 15a, less non-business items; the part over Georgia's own yearly limit joins it. Losses of 2018 and later: at most 80% of Georgia income, no end; older ones 20 years. Farm loss back 2 years | Medium: Georgia's yearly limit is figured already |
| 3 | North Carolina | 957,670 | Form NC-NOL | Schedule S line 39 | Forward 15 years, none back, up to North Carolina taxable income. From 2026 the excess business loss joins it. Nonresidents: North Carolina business only | Medium |
| 4 | Michigan | 805,900 | Form 5674 | Schedule 1 line 30 | Federal rules on Michigan's part of the loss year. The form was not read: michigan.gov refuses | Medium, blocked by A11 |
| 5 | Indiana | 484,130 | Schedule IT-40NOL, with NOL-MOD | Schedule 2 line 9; Schedule C line 11 of IT-40PNR | Starts from income of the loss year, a long list of additions and deductions by year, and four lines of federal Form 172. Forward 20 years, none back | Hard: the list differs by year |
| 6 | South Carolina | 479,020 | No form of its own found | SC1040 other addition or subtraction | Only the difference from the federal loss, mostly bonus depreciation. None back | Easy once the loss years hold depreciation |
| 7 | Alabama | 425,240 | NOL-85 (loss year), NOL-85A (each year it is used) | Tax replaces Form 40 line 17 | Back 2 years unless given up, forward 15. The form figures the whole tax again. The two forms for individuals were not opened | Hard |
| 8 | Wisconsin | 395,370 | Schedules NOL1, NOL2, NOL3; X-NOL for a carryback | Schedule SB line 23; Schedule M of Form 1NPR | NOL1 starts from Form 1 line 7 less the federal standard deduction, then the federal steps for non-business items. No yearly limit on business losses. Back 2 years; the return of the loss year must be filed within 4 years | Medium |
| 9 | Kentucky | 330,230 | Schedule KNOL | Schedule M line 16 | None back. The form was not read: revenue.ky.gov refuses | Medium, blocked by A11 |
| 10 | Oklahoma | 319,920 | 511-NOL schedules | Schedule 511-A line 9; 511-NR-B line 9 | Years of the federal law. Farm loss back, at most $60,000 | Medium |
| 11 | Mississippi | 277,110 | Not found | A Schedule N deduction | Back 2 years unless given up, forward 20. dor.ms.gov refuses | Medium, blocked by A11 |
| 12 | Arkansas | 245,390 | AR1000NOL | AR-OI line 12 (2024), 13 (2025) | None back. The years forward were not read | Medium, blocked by A11 |
| 13 | Iowa | 222,220 | IA 124 | IA 1040 Schedule 1 line 17 | Only losses from before 2023, so fewer each year | Easy, small gain |
| 14 | Idaho | 154,470 | Form 56 | Form 39R Part B line 1; Form 39NR Part B line 1 | Back 2 years up to $100,000 by an amended return within a year, forward 20. An excess business loss joins the Idaho loss | Medium |
| 15 | New Mexico | 147,640 | RPD-41369 | PIT-ADJ line 8 | None back, forward 19 years. The form only records use: the loss is the federal one with New Mexico's changes | Easy |
| 16 | Nebraska | 146,760 | Nebraska Form NOL | Schedule I line 24 (2024), 27 (2025), 30 (2026) | Starts from the federal loss of the year and takes out U.S. interest, railroad benefits, college savings and income from outside Nebraska | Easy: the lines are listed one by one |
| 17 | Hawaii | 118,110 | Form N-109 Schedule A | Hawaii subtractions | The federal rule as it stood at the end of 2019; mostly bonus depreciation. Farm loss back 2 years | Easy once the loss years hold depreciation |

A good first step is Nebraska or New Mexico, to settle the shared inputs on a short form, and then California, Georgia and
North Carolina, which together have more than half of the returns above. (agent's reading, 2026-12-30)

## States that take the federal deduction, with a part the filer still enters

These need one fact, not a form: where or how the loss arose.

| State | Part to add back | Where it is entered |
| --- | --- | --- |
| Arizona | Loss from outside Arizona in a year lived elsewhere | Other additions, 18K |
| Colorado | Loss that was not Colorado's in the year it arose | "Colorado additions and facts" |
| Oregon | Loss from outside Oregon while a nonresident; U.S. interest in the loss | Addition code 116; an Oregon-only loss is subtraction 321 |
| Louisiana | Loss from a year in which a pass-through entity paid the tax itself | Schedule E |
| Maryland | Loss already deducted in Maryland, or from a difference in rules | Form 502 line 5 |
| Vermont | Part from bonus depreciation, or from research costs of a larger business | Schedule IN-112 line 4 |

New Jersey, Pennsylvania and Massachusetts allow no carryover.
