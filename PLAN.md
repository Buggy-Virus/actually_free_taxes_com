# Plan

The ordered work for ActuallyFreeTaxes.com. Rules: `~/.claude/CLAUDE_PLANS.md`. To work through a
group: `/work-plan-group <number>`.

**Next:** 1.7 (federal lane) after 1.20, and 1.3.4 (state lane) after 1.3.3; 1.20 and 1.3.3 are
being built

The aim: no open entry in the [coverage registry](coverage/README.md) for tax years 2024, 2025 and
2026, except those the owner accepts; every entry checked against an official source; and returns that
can be printed on acceptable forms. This plan gives the order. The registry gives the detail: an
entry's `gap` text says what is missing, and
[docs/coverage_open_gaps.md](docs/coverage_open_gaps.md) lists them all. On 2026-12-29, 981 of 1,726
entries were open, many of them partly built.

Ids such as `WP-F8` in code comments, commits and registry entries come from the plan before this one.
[docs/implementation_plan.md](docs/implementation_plan.md) says which group each became.

## Finished before this plan

| Phase | Dates | What was built | Commits |
|-------|-------|----------------|---------|
| First app | 2026-11-07 to 11-19 | The page, W-2s, arrows, formulas, drafts, a first pass at federal and state rules | 26eb433 to 95a99b3 |
| Audit | 2026-11-19 to 11-24 | The coverage registry, the first full audit, the first plan | 1d77c67 to 0f3bdd7 |
| Federal core and state modules | 2026-11-24 to 12-01 | False e-file message removed, test cases, federal core, a module for 42 jurisdictions | f5b9779 to da99238 |
| Moves and multi-state | 2026-12-01 to 12-04 | Part-year and nonresident returns, credit for other states' tax | 04297c3 to 0b08e97 |
| Local taxes | 2026-12-04 | Local returns for all but two of the regimes | 5018982 to 286eac5 |
| Payroll and federal lines | 2026-12-10 to 12-18 | State payroll contributions; remaining lines of Form 1040 and its schedules | 3dddba9 to ad63edd |
| Supporting forms | 2026-12-18 to 12-28 | Fifteen parts, about thirty forms, and a browser check of every panel | d401eca to 84a773e |

## 1. Finish supporting forms

Purpose: close what the fifteen merged parts of the supporting forms left open, so that the federal
result other groups read stops moving. Group 2 rests on it. Highest number used: 1.20.

Coordination, for the cloud coordinator (2026-12-29). The owner moved this group's coordinator from
their computer to the cloud once 1.6 was merged (owner, 2026-12-29). Read
[docs/cloud_sessions.md](docs/cloud_sessions.md) first, above all its section on `/work-plan-group`;
the skill itself is at `.claude/skills/work-plan-group/`. One coordinator runs this group
(`docs/owner_actions.md` D4): the one on the owner's computer started nothing after 1.6 and has
nothing unmerged.

- **State on 2026-12-29:** 1.1 and 1.6 are done and on `origin/master` (merges d99c2cf and e2388ce).
  The cloud coordinator built and merged 1.2, 1.3.1, 1.3.2 and 1.16, and has 1.20 and 1.3.3 in
  helpers (2026-12-30). A helper's branch exists only on its machine until it is merged: if that machine is
  gone and the item isn't on `origin/master`, start it again.
- **How an item runs:** in a helper, as `docs/cloud_sessions.md` says: on Opus, in the background, in
  a worktree of its own, committing on its own branch. The coordinator checks the report against the
  code, merges the branch into its own, runs `npm test`, and pushes `master`. It also pushes after
  every commit to this plan.
- **Tax sites from the cloud (2026-12-29):** irs.gov opens, pages and PDFs, and so do most state
  sites tried. revenue.ky.gov, michigan.gov and dor.ms.gov answered HTTP 403, as they do on the
  owner's computer.
- **Two lanes, one item of each at a time.** Every federal item changes `src/tax-engine.ts`, so
  federal items never run side by side. State items work in `src/state-rules/` and run beside a
  federal item, except beside 1.12 and 1.13, which change what a dozen state modules read. The order
  below puts the four state items beside 1.16, 1.7, 1.8 and 1.9, so that the state lane is finished
  before 1.12 starts (the coordinator's proposal, agreed by the owner, 2026-12-29). Plan usage can't
  be read in the cloud: keep to these two.
- **Each brief** uses `.claude/skills/work-plan-group/item-brief.md` and adds what 1.1 and 1.6
  taught:
  - The item's entries are those naming it in `planItemsClosingGap`. Some have gap text older than
    the code: quote the item's rows from
    [docs/federal_gap_texts_older_than_code.md](docs/federal_gap_texts_older_than_code.md), and have
    the helper check each against the code and a source before it changes the entry.
  - A federal helper leaves `src/state-rules/` and `src/local-rules/` alone and reports each state
    effect as new work. The coordinator files it in the state lane.
  - At least one test of a new rule enters it the way the screen does. In 1.6 a case set a field
    that no filer could reach, and passed.
  - One full design review, then one narrow look at any fix that changed how a rule works. A finding
    that is a fault in what the item built is fixed; one that adds a rule, an input or a year is
    reported as new work. 1.6 ran five rounds, because each round's fixes added behaviour for the
    next round to review.
  - The browser check covers the panels the item changed, or every panel once if shared screen code
    changed. Pictures don't outlast a cloud session: the coordinator shows them with the Read tool
    and says in the report that they were not kept.
- **Waiting on the owner:** nothing. The owner answered all three questions of 2026-12-29 the same
  day, with "Go ahead with your recommended answers":
  1. Form 2555 is built in this group as 1.10, not kept with the rare forms in group 8 (owner,
     2026-12-29).
  2. All ten items that 1.1 found (1.10 to 1.19) stay in this group as needed (owner, 2026-12-29).
  3. Two lanes rather than three, with 1.9 in the federal lane, in the order below (owner,
     2026-12-29).

For every item in this group, "done" also means: each registry entry that names the item is closed,
or names the 2026 document it waits for, and an entry the item finished no longer names it.

- [x] **1.1. Sort the open federal entries.** (2026-12-29, from the old plan; done 2026-12-29, merge
  d99c2cf) Every one of the 144 open situational federal entries names the plan item that closes it,
  in the new registry field `planItemsClosingGap` (owner, 2026-12-29). Where they went: 1.6 to 1.9
  take 38, the new items 1.10 to 1.19 take 104, printing (3.2 and 3.3) 12, rare forms (8.1) 28 and
  electronic filing (Undecided.1) 1; 32 entries name two items. An entry went to group 8 only when
  it is a whole form that isn't started, serves few filers, and no figure in this group reads it
  (owner, 2026-12-29).

- [x] **1.6. Leftover Form 1040 and Schedule 1 lines.** (2026-12-18; done 2026-12-29, merge e2388ce)
  Built, each shown line by line with the filer's numbers: line 1h (excess deferrals, Trump
  accounts), line 5b (the General Rule of Pub. 939), the social security worksheet with lump sums
  from before 1994, Schedule 1 line 1 (refunds by tax year, with the earlier year's tax figured
  again for 2018 and later), line 16, bankruptcy income on Schedule SE, Form 2441, a kidnapped
  qualifying relative, Schedule H and the adoption credit by year. Nine of its twelve entries are
  `implemented`; Form 1040 line 6c, Schedule 3 line 7 and other self-employment income stay
  `partial` for 3.2, for 1.18 with 8.1, and for 1.12. Its readings of unclear rules are
  `docs/owner_actions.md` B31 and B82 to B87, not ruled on. Reviews added more than the twelve
  entries asked for: the line-by-line worksheet view with a test of every formula shown
  (`test-figured-worksheets`), separate returns of a couple for earlier years, "Whose Form" on Form
  1099-G, and one loader for rate tables (`src/rate-tables.ts`).

### Federal lane, in this order

- [x] **1.16. Depreciation, home office and rental property.** (2026-12-29, done 2026-12-30; from 1.1; needed:
  vehicles and improvements can't be depreciated; large; 7 entries) Form 4562's listed property and
  car limits, alternative system, improvement property and amortization; Form 8829's daycare,
  part-year and second home; the personal part of a rental's interest and taxes. Done when: an asset
  of any class in Pub. 946 can be entered. Split into two sub-items by the cloud coordinator
  (2026-12-29), one helper each, in this order:
  - [x] **1.16.1. Depreciation and amortization.** (2026-12-29; done 2026-12-30) Every class of
    property in Pub. 946, cars with their yearly limits, short years, amortization. One history of
    each asset (`src/depreciable-asset-history.ts`) is read by Forms 4562, 4684 and 4797, and one
    table of property kinds by the screen and the rules. Readings: `docs/owner_actions.md` B88. What
    its entry leaves open is in 1.7 and 1.12.
  - [x] **1.16.2. Home office and rental property.** (2026-12-29; done 2026-12-30) One list of homes
    (`src/homes-used-for-business.ts`); each payment is divided once between the business, the rental
    and Schedule A (`src/home-interest-and-taxes.ts`); standard or itemized is settled by figuring the
    whole return both ways. Readings: `docs/owner_actions.md` B91. What it leaves open is in 1.7.
- [~] **1.20. Show the notes of a state return on the screen.** (2026-12-29, from 1.2; started
  2026-12-30 in a helper; moved here from 4.7 because a hidden warning can make a wrong state tax look right (owner, 2026-12-30); needed;
  small) Every state module writes notes: what isn't figured, what to check, how an amount was worked
  out. The state card draws only its formulas and the reciprocity note. Changes `src/app.ts`, so it
  runs in the federal lane, after 1.16.2 and before 1.7. Done when: every note of every state return
  shows on its card, warnings stand out from explanations, and none contradicts what the card shows.
  Also (from 1.3.2): a state panel's field can't see the filing status, so single filers in Nebraska
  are asked about a loss from before a marriage; and a nonresident whose home state has no return
  gets the warning on an assigned amount only in the panel.
- [ ] **1.7. Business and farm leftovers.** (2026-12-25; 13 entries) Farm accrual method, Forms 4835,
  6198 and 2210-F; Form 4797 Part IV with Forms 6252 and 8824, and the alternative minimum tax gain
  difference; Form 4684 Sections C and D, the home office part and inventory; the Form 2106 lease
  inclusion amount and cars from before 2018. Form 6198 here is for Schedules C, E and F (K-1s are
  in 1.12). Also (from 1.1): Form 4797 for partial dispositions, opportunity funds and property not
  used in business; and casualty losses on Form 8829.
  Also (from 1.16.1): the income when business use of listed property falls to 50% or less (Form
  4797 Part IV), and the sale of an intangible, which ends its amortization.
  Also (from 1.16.2): a home office whose area changes, or that is used in two separate periods of a
  year; days a home was the main home before or after renting (Pub. 527); depreciation of the
  building's rented part, typed today; the special allowance for a home that is qualified production
  property (rare).
- [ ] **1.8. Loss and debt leftovers.** (2026-12-25; 8 entries) Form 1045; basis lowered on Form 982
  reaching Form 4562; partnership debt and foreclosure sales; gambling winnings on Schedule C or E
  raising the limit on losses; tax paid shown on Form 2439. Also (from 1.1): splitting a joint loss
  between spouses who now file separately; the loss carried forward for the alternative minimum tax
  and section 1411; the loss deduction on Form 1116; farm income outside Schedule F.
- [ ] **1.9. Filing and paying: who must file, by when, and what is owed.** (2026-12-28, widened by
  1.1 on 2026-12-29; medium; 5 entries) Form 1040-V and the ways to pay an amount owed
  (`FED.output.refund_payment`). Also (from 1.1): filing thresholds; due dates and postponements;
  late filing and payment penalties, interest and the three-year refund limit; the rest of Form
  2210. After 1.7, because both change `form2210.ts`.
- [ ] **1.12. Schedules K-1 by box, with their loss limits.** (2026-12-29, from 1.1; needed, and
  before 1.11, 1.13, 1.17 and 1.18, which read its boxes; large; 12 entries) Boxes of Forms 1065,
  1120-S and 1041 with their character; partner and shareholder basis (Form 7203); at-risk limits
  for K-1s; what Form 8582 leaves open; publicly traded partnerships, cooperatives and aggregation
  in the business income deduction; section 179 deductions from K-1s, typed on Form 4562 line 10
  today (from 1.16.1). Changes `residency.ts`, and twelve state modules read K-1
  income. Done when: each box reaches its own line and losses stop at basis, at-risk and passive
  limits.
- [ ] **1.13. Income documents read as one amount or not at all.** (2026-12-29, from 1.1; needed:
  rents and royalties land on the wrong line; medium; 12 entries) Form 1099-MISC by box, royalties
  on Schedule E, Forms 1099-OID, RRB-1099 and RRB-1099-R, the remaining 1099-G boxes, the annuity
  mark for Form 8960, and the home sale exclusion. About ten state modules read these amounts. Done
  when: each box goes to its own line.
  Also (from 1.6): a new row in the list of earlier years' refunds starts at the year before last,
  even when it is meant for last year.
- [ ] **1.10. Foreign income: Form 2555, then the rest of Form 1116.**
  (2026-12-29, from 1.1; needed: tax is too low today for anyone with the exclusion; large; 18
  entries) Each spouse's own exclusion, the residence and presence tests, day limits, housing
  exclusion and deduction, the Foreign Earned Income Tax Worksheet wherever it is used, and Form
  2350. Then Form 1116's other categories, high-tax rule, loss recapture and carrybacks. Done when:
  Form 2555 is figured from facts for each spouse, and every figure that adds the exclusion back
  reads it. Until 2026-12-29 `docs/owner_actions.md` B2 had the Form 2555 lines waiting for the rare
  forms decision (8.1); 1.1 put them here because the form is partly built and other forms read it,
  and the owner agreed to build it here (owner, 2026-12-29). Its session also corrects
  `FED.sch1a.3`, whose gap still says Form 2555 waits for the owner, and the code comment that calls
  Schedule 1-A line 2c the housing exclusion (it is the housing deduction).
- [ ] **1.11. Alternative minimum tax: stock options, adjustments and the credit for earlier years.**
  (2026-12-29, from 1.1; needed: people who exercise stock options get no minimum tax; medium; 9
  entries) Forms 3921 and 3922, depreciation and passive differences, refunds on line 8z, Form 6251
  for a child, Form 8801. Done when: an option exercise gives the tax this year and the credit next
  year.
  Form 6251 lines 4 to 7 moved to `src/form6251.ts` in 1.6.
- [ ] **1.17. Investment income, children's income and leftover itemized deductions.** (2026-12-29,
  from 1.1; needed: the 2026 limit on itemized deductions is too large with business income; medium;
  12 entries) Form 4952 with its election and carryover, Form 8960's remaining lines, Forms 8615 and
  8814, the 2/37 limit, Form 8283, Schedule B Part III. Done when: Form 4952 is figured line by line
  and every worksheet reads it.
- [ ] **1.14. Retirement, health savings and education accounts.** (2026-12-29, from 1.1; needed:
  disaster distributions are taxed all at once; large; 14 entries) Form 8915-F with Form 8606 lines
  15b and 25b, one-time transfers to a health savings account, limits still typed on Form 5329, Forms
  8889, 1099-Q and 1098-T with credit recapture, ABLE accounts, the remaining Form 4972 tests, and
  Form 8815's education coordination. Done when: no limit or taxable part on these forms has to be
  worked out by the filer.
- [ ] **1.15. Premium tax credit special cases.** (2026-12-29, from 1.1; needed: people who married
  get the wrong credit; medium; 8 entries) Form 8962 Part V, policies shared by three or more
  families, employer reimbursement plans, unlawfully present members, dependents' income in Pub. 974,
  and self-employment months by plan. Done when: Part V matches a Pub. 974 example.
- [ ] **1.18. Credits worked out from facts.** (2026-12-29, from 1.1; needed: business credits from
  Form 8936 are typed by hand; medium; 10 entries) Forms 3800, 8396, 8911 and 4136; what Forms 5695
  and 8936 and Schedule R leave open. Done when: each has inputs of its own.
- [ ] **1.19. Community property for separate returns.** (2026-12-29, from 1.1; needed: these couples
  report the wrong wages; medium; 2 entries) Form 8958, relief rules and registered domestic
  partners, in the nine states the entry lists. Done when: a couple's two returns split income and
  withholding as Pub. 555 does.

### State lane, in this order

- [x] **1.2. Excess business loss on state returns.** (2026-12-25; done 2026-12-29) Every income tax
  state has an entry `XX.business_income.excess_business_loss` naming its rule. Most follow the
  federal limit. Alabama and Wisconsin leave the federal add-back out, California (FTB 3461) and
  Georgia figure their own, Indiana takes code 151. A module states its rule in
  `treatmentOfFederalLossAmounts`, which its income and its credit for other states' tax both read.
  Not figured, with a note: Kentucky, Michigan, and South Carolina for 2026. Readings:
  `docs/owner_actions.md` B89. What is left is 4.8, and 4.2 and 4.3 for the other partial entries.
- [~] **1.3. Operating losses on state returns.** (2026-12-26) The states' own loss forms (California
  3805V, Alabama NOL-85A and others) are typed. Colorado and Detroit add a federal loss back only when
  it is typed. Iowa adds back only losses whose year is entered. Ohio doesn't check the deduction of
  earlier depreciation add-backs in a loss year. Settle whether an operating loss bars the Nebraska
  earned income credit. Split by the cloud
  coordinator (2026-12-29), because figuring every state's own form is too much for one helper:
  - [x] **1.3.1. What each state does with an operating loss, and the known faults.** (2026-12-29;
    done 2026-12-30) Every income tax state's rule, from its source, on its module beside 1.2's
    (`treatmentOfFederalLossAmounts.netOperatingLoss`), read by its income, its part-year column and
    its credit for another state's tax. Readings: `docs/owner_actions.md` B90. The list for the
    rest is `docs/state_operating_loss_forms.md`.
  - [x] **1.3.2. Shared inputs for a state's own loss, with Nebraska and New Mexico.** (2026-12-29,
    split 2026-12-30; done that day) `src/state-rules/own-net-operating-losses.ts` holds the panel,
    one row for each loss year, and the calculation; `src/losses-carried-forward.ts` the order that
    federal Form 172 shares with it. A module states only its rules. Readings:
    `docs/owner_actions.md` B92.
  - [~] **1.3.3. California, Georgia and North Carolina.** (2026-12-30; started that day in a helper)
    FTB 3805V, Form 500 Schedule 4 and Form NC-NOL, with 1.3.2's inputs. Done when: the three forms
    are figured for a resident, a mover and a nonresident.
  - [ ] **1.3.4. The other states' own losses.** (2026-12-30) The rest of the list, and the six states
    that take the federal loss but need one fact about it (Arizona, Colorado, Louisiana, Maryland,
    Oregon, Vermont), with Ohio's check. Kentucky, Michigan, Mississippi and Arkansas wait for
    `docs/owner_actions.md` A11. After 1.3.3. May need more than one helper.
  From 1.2: California carries its excess on FTB 3461 line 14b, never on 3805V; Georgia's goes to
  Schedule 4 line 7; Indiana's code 151 lowers the loss through Schedule NOL-MOD Part 2; Idaho's
  becomes an Idaho loss. Alabama and Wisconsin have no excess, so a federal carryover that came from
  one must not be deducted a second time. New York's A-215 is about operating losses.
- [ ] **1.4. Small state effects of the federal forms.** (2026-12-25 to 12-28) Arkansas and Mississippi
  divide retirement income by lines that no longer include corrective distributions; Virginia's 2026
  section 179 and cannabis items are typed; Alabama and Detroit may limit moving expenses by where the
  new job is; Michigan household resources leave out Schedule 1 lines 8e to 8v; California asks an
  insolvent filer to enter the insolvent part themselves; the Georgia comment on its conformity date
  is older than House Bill 1199. From 1.6 (2026-12-29; needed: amounts may be wrong): Kentucky,
  Virginia, Missouri and West Virginia subtract the spouse's refund in the taxpayer's column, which
  is wrong in the first three when a couple enters the spouse's own federal income. Check also:
  whether line 1h reaches Pennsylvania and New Jersey, which start from W-2s; the care credits of
  Colorado, Hawaii, Idaho and Wisconsin, which now read the lower expenses; Illinois, Ohio, North
  Carolina and Kentucky, which read refund lines that now include property tax refunds and separate
  years; state adoption credits; Maryland and Missouri, which now see whose Form 1099-G it is.
  From 1.16.1 (2026-12-30; needed: a deduction is lost without a word): reforestation costs entered
  as costs to amortize go to neither spouse in the states that split a couple's income. It needs
  whose cost it is, and one line in `adjustments-of-each-spouse.ts`.
  From 1.16.2: New Jersey line 40a keeps the taxes of a separate rented unit in the main home.
- [ ] **1.5. State income averaging for farmers.** (2026-12-25) Oregon Schedule OR-FIA-40, North Dakota
  Schedule ND-1FA, Kentucky Form 740 line 12; Vermont's credit is typed.

## 2. Prove the federal return

Purpose: every ordinary federal rule is finished and checked against returns the IRS published, so
that a printed return can be trusted. Group 3 rests on it. Highest number used: 2.4.

- [ ] **2.1. Close the open core entries.** (2026-12-29) 44 core federal entries are open. Four of them
  are about output and belong to 1.9 and group 3; the rest are here. Several wait only on wording or
  on 2026 forms not yet published. Done when: none is open, or each names the document it waits for.
  From 1.1 (2026-12-29): the final 2026 Form 1040, Schedules 1-A, 2, 3, B and D and Forms 2555, 4684,
  5695, 6251 and 8962 are now posted (Schedule A and Form 4797 still showed 2025), and Schedule 2 is
  renumbered for 2026: line 17o is 13o, 17p and 17q are 19a and 19b, and 20 is 12. None of the 44
  names a plan item in `planItemsClosingGap` yet. After 1.6, `FED.sch1.1` stays `partial`: for refunds
  of years before 2018 the filer enters part of the result, and the limit on itemized deductions of
  years before 2010 and of 2013 to 2017 isn't figured. Few filers get such refunds now, so the owner
  may accept it as it is.
- [ ] **2.2. Run the IRS test returns.** (2026-11-24) Add every public IRS e-file test scenario as a
  case of kind `vendor_scenario`; there are none today. Then fill in the federal row of
  `docs/form_approval_requirements.md`.
- [ ] **2.3. Cases for finished federal rules that have none.** (2026-12-29) Five: Form 1040 lines 11b,
  25a and 32, Schedule 1-A line 2b, and Form 3903.
- [ ] **2.4. Rules no case reaches.** (2026-11-24) Run `npm run coverage:branches` for the federal code.
  Give each unreached branch a case, or say why it needs none. (can be cut: it finds gaps in the
  tests rather than wrong tax)

## 3. Print the federal return

Purpose: a filer can print an official, complete federal return and mail it. Group 7 reuses how it is
done. Highest number used: 3.4.

- [x] **3.1. Stop the filing screen promising what it can't do.** (2026-12-29, done 2026-12-29; found while writing the
  design; needs nothing else first) The print button makes a ten-line summary with steps for signing
  and mailing it as Form 1040, and some of its labels are wrong. The screen also recommends IRS Direct
  File, which was discontinued. Done when: the printout says it is a worksheet and not a return, and
  Direct File is gone.
- [ ] **3.2. Fill the official Form 1040.** (2026-11-24) In the browser, on the IRS's own PDF for the
  tax year. There is no bundler, so one PDF library is kept in the repository and loaded only when
  printing.
- [ ] **3.3. Attach the schedules and forms the return needs.** (2026-11-24) Only those, in attachment
  order, with signature lines, direct deposit, the payment voucher and the mailing address by state.
  Also (from 1.1, 2026-12-29): Forms 1310, 2120, 8332 and 8862, and Schedule LEP;
  and (from 1.16.1) the vehicle questions of Form 4562 Part V, which change no tax.
- [ ] **3.4. Refuse to print an unfinished return as complete.** (2026-11-24) When a return touches a
  rule that isn't finished in the registry, say which, before printing.

## 4. Finish resident state returns

Purpose: someone who lived in one state all year gets that state's return right. Groups 5 and 7 rest
on it. Highest number used: 4.8.

- [ ] **4.7. Real formulas on state returns.** (2026-12-29, from 1.2; needed: design principle 1 isn't
  met for any state) The formulas shown for a state often only repeat the line's name ("Line 10: With
  Colorado additions = With Colorado additions"); each needs its real formula and the filer's
  numbers, through `formulaOfAmount` (from 1.3.1). The notes are 1.20. Also (from 1.3.2): `engine.ts` ends
  the income block at the first label with the words "taxable income"; mark that step with a field.
- [ ] **4.1. Massachusetts (owner).** (2026-11-30) Waits for documents the site won't let a session
  download: `docs/owner_actions.md` A1. Then write its module and part-year and nonresident returns,
  and delete the last of the old rate table. From the cloud on 2026-12-29 one of the documents, the
  2024 Form 1 instructions, downloaded from mass.gov as a PDF: try the others before asking the
  owner. Also (from 1.3.1): the old approximation lets a federal operating loss lower Massachusetts
  income, which G.L. c. 62 s. 2(d)(1)(C) forbids.
- [ ] **4.2. Finish the partial rules, state by state.** (2026-11-30) In the old order, most filers
  first: CA NY PA IL OH GA NC MI NJ VA; AZ IN MD MO WI CO MN SC AL; LA KY OR OK CT UT IA AR MS KS; NM
  NE ID WV HI ME MT RI DE ND VT DC WA. One sub-item per batch when work starts. Recipe: the state
  guide. Done when: a state's only open entries belong to groups 5, 6 and 7.
- [ ] **4.3. Final 2026 figures.** (2026-11-24) Read the final 2026 forms for each state whose 2026
  entries are `partial`, among them California, New York, New Jersey, Pennsylvania and Minnesota.
- [ ] **4.4. Payroll contributions still unsure.** (2026-12-10) Whether Washington, Colorado, Minnesota,
  Maine and Delaware refund an excess across employers; Hawaii's weekly limits for 2024 and 2025
  (`docs/owner_actions.md` A7); 33 states confirmed only from a 2023 federal comparison.
- [ ] **4.5. Retirement income.** (2026-11-24) 30 states still have an open entry here, and it affects
  many filers. Do it with each state in 4.2.
- [ ] **4.6. Cases for finished state rules that have none.** (2026-12-29) 15 entries with no case, and
  the state entries with no case for a year they claim (`docs/coverage_test_cases.md`, lists 1 and 3).

- [ ] **4.8. Limits on business losses in Kentucky, Michigan and Mississippi (owner).** (2026-12-29,
  from 1.2) Kentucky Form 461-K and Michigan Form MI-461 aren't figured, and no Mississippi source
  could be read. Waits for `docs/owner_actions.md` A9.

## 5. Finish moves and multi-state

Purpose: someone who moved, or earned money in another state, gets every return they owe. Group 7
rests on it. Highest number used: 5.6.

- [ ] **5.1. Michigan part-year and nonresident returns (owner).** (2026-12-02) Waits for
  `docs/owner_actions.md` A2.
- [ ] **5.2. Kentucky part-year and nonresident returns (owner).** (2026-12-03) Waits for
  `docs/owner_actions.md` A3.
- [ ] **5.3. Two returns for one state in one year.** (2026-12-04) Someone who moves away and keeps
  earning there owes a part-year and a nonresident return (Virginia Form 763, NJ-1040NR, Maryland Form
  505). Today they get a note. Needs a second return per state, divided withholding, and totals that
  count both.
- [ ] **5.4. Days worked in each state.** (2026-12-04) A new input for each W-2. Connecticut, Delaware,
  Rhode Island, Maine and Alabama have rules that need it.
- [ ] **5.5. Remaining nonresident rules.** (2026-12-04) Whether the capital gain fix made for Wisconsin
  applies to AR, ND, NM, SC, VT, MT and HI; about 20 modules report the whole year's taxable income to
  the home state's credit; income assigned to a state doesn't create that state's return; Texarkana;
  Alabama Form 40NR Part IV; Mississippi Form 80-320; the DC Form D-30 differences.
- [ ] **5.6. Louisiana day threshold and West Virginia Schedule E list (owner).** (2026-12-04) Waits for
  `docs/owner_actions.md` A4.

## 6. Finish local taxes

Purpose: every local income tax in the registry is worked out, or the return says why not. Group 7
rests on it. Highest number used: 6.7.

- [ ] **6.1. Kansas City (owner).** (2026-12-04) Waits for `docs/owner_actions.md` A6.
- [ ] **6.2. Wilmington (owner).** (2026-12-04) Waits for `docs/owner_actions.md` A6.
- [ ] **6.3. Michigan cities.** (2026-12-04) 23 cities besides Detroit, and Detroit's part-year Form
  5120.
- [ ] **6.4. New York and Maryland leftovers.** (2026-12-04) Spouses who live in different cities or
  counties; Forms IT-216, IT-209, IT-203-A and the long NYC-202; New York City lump-sum taxes; Yonkers
  worksheet lines c, f, g, i and k; Maryland Form 515.
- [ ] **6.5. Self-employed people.** (2026-12-04) Kentucky net profits, Ohio operating losses, the
  Pennsylvania Local Services Tax, Alabama's occupational tax.
- [ ] **6.6. Rate tables still typed (owner in part).** (2026-12-04) Pennsylvania and Ohio for 2024
  (`docs/owner_actions.md` A5); Kansas, Alabama, West Virginia, and Colorado cities besides Denver.
- [ ] **6.7. Final 2026 local figures and missing cases.** (2026-12-04) Rules carried over from 2025, and
  local entries with no case for a year they claim.

## 7. Print state and local returns

Purpose: a filer can print every state and local return the app works out, on a form that place
accepts. Rests on groups 3 to 6. Highest number used: 7.2.

- [ ] **7.1. Registrations and letters of intent (owner).** (2026-11-30) Some states must approve
  software that prints their forms. `docs/owner_actions.md` section 3 has each state's steps and
  dates; missing a date can cost a filing season.
- [ ] **7.2. Fill each state's official forms.** (2026-11-24) Including part-year, nonresident and local
  returns. One sub-item per state when work starts.

## 8. Rare forms (owner)

Purpose: people with rare situations get either a right return or a plain statement that the app can't
prepare theirs. Nothing rests on it. Highest number used: 8.1.

- [ ] **8.1. Build the rare forms, or detect and warn (owner).** (2026-11-24) Examples: Form 1040-NR
  (people who aren't US residents for tax), 8621, 3520, 8990, 6781. Not started until the owner
  answers. Since 1.1 (2026-12-29), 28 open federal entries name this item in `planItemsClosingGap`:
  Forms 1040-NR, 8833, 8621, 5471, 8992, 3520, 4970, 8938, 965-A, 8978, 6781, 8990, 5405 and 8828,
  and the lines that add them up.
  (a) Build each one: complete, but a lot of work for few filers.
  (b) Detect the situation and say the app can't prepare the return: quick and honest, but those
  filers go elsewhere. The registry needs a new status for it.
  Recommended (agent's): (b), then build only what people ask for.

## Follow-ups

Agreed work that no group needs in order to be finished, whichever group turned it up. Done in order
after the numbered groups. Highest number used: Followup.4.

- [ ] **Followup.1. Turn on strict case checking.** (2026-11-24) Add `--strict-cases` to `npm test` once
  2.3, 4.6 and 6.7 are done.
- [ ] **Followup.2. Check the remaining sources.** (2026-11-24) 303 entries were not verified against a
  source on 2026-12-29. Most will be read in groups 1 to 6; this is the rest.

- [ ] **Followup.3. Make a clean browser check exit 0.** (2026-12-29, from 1.2) The page has no
  favicon, and the check counts the browser's failed request for it as a fault.
- [ ] **Followup.4. Research costs of 2022 to 2024 not yet deducted.** (2026-12-30, from 1.16.1) The
  2025 law lets them be deducted early. Rare on personal returns.

## Undecided

Waiting on the owner. Never built from here. Highest number used: Undecided.3.

- [ ] **Undecided.1. Electronic filing.** Sending returns needs an authorized IRS provider and software
  testing, which is a business registration, and most states have their own approval. The branch
  `feature/efile-api` holds an early attempt and is not merged. Default: don't build it.
  (`docs/owner_actions.md` B5 and C1)
- [ ] **Undecided.2. First visit and W-2 picture.** Should a first visit show an empty return instead of
  the sample one, and should the W-2 picture follow the tax year? (`docs/owner_actions.md`, desktop
  step D1)
- [ ] **Undecided.3. Readings of unclear tax rules.** `docs/owner_actions.md` section 2 lists them, each
  with what the app does until ruled on.

## Known defects

Rare faults nothing rests on, each with how to show it and how often it happens.

None recorded yet.

## Ideas

New things nothing is wrong without. Highest number used: Idea.2.

- [ ] **Idea.1. Split the shared source directory.** `src/` holds the federal rules and the screens
  together, and `tax-engine.ts` is 7,815 lines with several jobs. Separate directories would let each
  have its own design doc and let sessions work without touching the same file. Registry entries point
  at the code by file, so each move updates them.
- [ ] **Idea.2. Run the test files side by side.** `npm test` runs its ten files one after another.
