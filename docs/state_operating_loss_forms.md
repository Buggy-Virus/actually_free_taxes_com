# The states' own operating loss forms

A net operating loss is a business loss larger than the year's income, carried to another year. The states below don't take
the federal deduction (Schedule 1 line 8a) as it stands and allow a loss of their own. Nebraska and New Mexico are figured.
For the others the filer enters the amount, and the return says so: California, Georgia and North Carolina are PLAN 1.3.3,
the rest PLAN 1.3.4. What each state does with the federal deduction, with its source, is in the registry entries
`XX.business_income.net_operating_loss`.

## The shared inputs, and how the next states would use them

One panel has a row for each state and loss year (`src/state-rules/own-net-operating-losses.ts`). The filer gives the loss
and what earlier years used up, or the lines of the loss year: the amount the state's form starts from, the changes that
make it larger or smaller, and the loss from sources in the state for a year in which they lived elsewhere. A module words
the questions and leaves out those its form doesn't need. (agent's reading, 2026-12-30)

- **Years lost to a carryback** need no question of their own. "Used up before this year" includes what an earlier year used,
  or had to use, and is nothing when the carryback was given up.
- **Non-business items** go into the changes that make the loss smaller: the excess of non-business deductions over
  non-business income is one amount on each form below.
- **This year's loss** isn't worked out. The return tells the filer to fill in the state's form and keep it.

The six forms, read 2026-12-30:

| State | Amount the form starts from | Changes | Loss year as a nonresident | What the calculation needs beyond today's rules |
| --- | --- | --- | --- | --- |
| California, FTB 3805V | California taxable income of the loss year, below zero | Smaller: non-business deductions over income, capital losses that don't count | California income and losses only. After a move to California, older losses are restated as if a resident, so the filer enters the restated loss | A suspended year is income of 0 for the losses, and `lastYearLossCounts` adds the years the form gives back. A disaster loss isn't suspended: the row needs a kind of loss |
| Georgia, Form 500 Schedule 4 | Line 15a of the loss year, below zero | Larger: loss over the yearly limit (Schedule 4 line 7). Smaller: exemptions (line 2), non-business deductions over income (line 3), non-business capital losses (line 4) | Amounts attributable to Georgia only | The 80% is of all income (Form 500 line 15a), not of what the losses before 2018 leave, so the shared limit needs a second form. The form must be filed within 3 years of the due date. An insurance loss ends after 20 years, a farm loss may go back 2 |
| North Carolina, NC-NOL | North Carolina gross income less deductions, below zero | Larger: from 2026 the loss over the yearly limit. Smaller: non-business deductions over income, the child deduction, capital losses over gains | Business in North Carolina only; a part-year resident adds all business income of the time lived there | None for the limit (all income, 15 years, none back). The module puts the loss in the numerator of the nonresident fraction. Read from G.S. 105-153.5A; the form didn't open |
| Wisconsin, Schedules NOL1 to NOL3 | Form 1 line 7 less the federal standard deduction, below zero (NOL1 line 3) | Smaller: capital gain exclusion (line 4), non-business deductions over income (line 13), capital losses (line 23), losses of other years (line 24) | Form 1NPR has lines of its own | The return of the loss year must be filed within 4 years: a rule on the date of filing that can end the loss, not only put it off (`lastYearLossCounts` gets the first year of use). Income is NOL2 line 7, use is NOL2 Part II |
| Idaho, Form 56 | Idaho taxable income as changed by Idaho Code 63-3021, below zero | Larger: loss over the yearly limit | Losses from activities Idaho doesn't tax don't count | None: 20 years, all income. The carryback of up to $100,000 counts as used. Read from Idaho Code 63-3022(c); the form didn't open |
| Oklahoma, 511-NOL | Form 511 line 7 less deductions, below zero. A federal loss isn't needed | Smaller: non-business deductions over income (line 11), capital losses (lines 23 and 24), losses of other years (line 25) | Form 511-NOL is for full-year residents only; the nonresident form wasn't read | None: years of the federal law. Use is Schedule B, modified taxable income for each year |

A loss from before a couple's marriage has its own question: whose it was, and that spouse's income of this year, which is
one limit for all of that spouse's losses. Nebraska asks it. A state that taxes spouses separately, such as Arkansas, also
needs to know whose a loss of the marriage is: the first such state adds that question, with the calculation that reads it.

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
| Done | New Mexico | 147,640 | RPD-41369 | PIT-ADJ line 8 | None back, forward 19 years. The form only records use: the loss is the federal one with New Mexico's changes | Easy |
| Done | Nebraska | 146,760 | Nebraska Form NOL | Schedule I line 24 (2024), 27 (2025), 30 (2026) | Starts from the federal loss of the year and takes out U.S. interest, railroad benefits, college savings and income from outside Nebraska | Easy: the lines are listed one by one |
| 15 | Hawaii | 118,110 | Form N-109 Schedule A | Hawaii subtractions | The federal rule as it stood at the end of 2019; mostly bonus depreciation. Farm loss back 2 years | Easy once the loss years hold depreciation |

Next come California, Georgia and North Carolina, which together have more than half of the returns above. (agent's reading, 2026-12-30)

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
