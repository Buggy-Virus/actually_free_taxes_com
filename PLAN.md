# Plan

The ordered work for ActuallyFreeTaxes.com. Rules: `~/.claude/CLAUDE_PLANS.md`. To work through a
group: `/work-plan-group <number>`.

**Next:** 1.1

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
result other groups read stops moving. Group 2 rests on it. Highest number used: 1.9.

Coordination (2026-12-29): a coordinator session runs this group with `/work-plan-group 1`, one new
session per item, at most three at once. Item sessions commit on their own branch; the coordinator
merges into the local `master` and runs `npm test`. Nothing is pushed. Until 1.1 is merged, the ids
1.10 upward are reserved for the items it proposes, and the order of 1.2 to 1.9 is provisional: the
federal items 1.6, 1.7, 1.8 one after another, the state items 1.2, 1.3, 1.4, 1.5 one after another,
and 1.9 beside them, if 1.1's file lists show the three lanes don't touch the same files.

- [~] **1.1. Sort the open federal entries.** (2026-12-29, from the old plan; started 2026-12-29,
  session `federal-entries-1-1`, branch `claude/plan-1-1-sort-federal-entries-a24b84`) Two rules it
  builds on, proposed by the coordinator and accepted by the owner with "go": the plan item is
  recorded as a new field on the registry entry and shown in the open gaps report (owner,
  2026-12-29); an entry goes to group 8 only when it is a whole form that isn't started, serves few
  filers, and that no figure in 1.2 to 1.9 reads, so group 1 may grow by a few items (owner,
  2026-12-29). Read the `gap` of the 144
  open situational federal entries. For each: name the item here that closes it, add an item, or move
  it to group 8. Seven say only "Not modeled" (Schedule 2 lines 17o, 17p, 17q and 20, Schedule 3
  lines 6l and 13d, Schedule 1-A line 2c). Done when: every one names a plan item.
- [ ] **1.2. Excess business loss on state returns.** (2026-12-25) Federal Schedule 1 line 8p moves the
  income of every state that starts from federal AGI, and no module applies the state's own limit.
  California (FTB 3461) and Kentucky (Form 461-K) have one; check every other state. Arkansas,
  Mississippi, New Jersey and Pennsylvania don't limit the loss at all.
- [ ] **1.3. Operating losses on state returns.** (2026-12-26) The states' own loss forms (California
  3805V, Alabama NOL-85A and others) are typed. Colorado and Detroit add a federal loss back only when
  it is typed. Iowa adds back only losses whose year is entered. Ohio doesn't check the deduction of
  earlier depreciation add-backs in a loss year. Settle whether an operating loss bars the Nebraska
  earned income credit.
- [ ] **1.4. Small state effects of the federal forms.** (2026-12-25 to 12-28) Arkansas and Mississippi
  divide retirement income by lines that no longer include corrective distributions; Virginia's 2026
  section 179 and cannabis items are typed; Alabama and Detroit may limit moving expenses by where the
  new job is; Michigan household resources leave out Schedule 1 lines 8e to 8v; California asks an
  insolvent filer to enter the insolvent part themselves; the Georgia comment on its conformity date
  is older than House Bill 1199.
- [ ] **1.5. State income averaging for farmers.** (2026-12-25) Oregon Schedule OR-FIA-40, North Dakota
  Schedule ND-1FA, Kentucky Form 740 line 12; Vermont's credit is typed.
- [ ] **1.6. Leftover Form 1040 and Schedule 1 lines.** (2026-12-18) Schedule 1 line 1 (last year's
  refund when there was alternative minimum tax, unused credits or the 0% gain rate); line 16 (older
  drafts not limited, defined benefit plans typed, one worksheet per plan); Form 1040 line 5b (the
  General Rule of Pub. 939); employer contributions over $2,500 to a Trump account (W-2 code TA) on
  line 1h; the adoption credit carried forward by year; a kidnapped child who was a qualifying
  relative.
- [ ] **1.7. Business and farm leftovers.** (2026-12-25) Farm accrual method, Forms 4835, 6198 and
  2210-F; Form 4797 Part IV with Forms 6252 and 8824, and the alternative minimum tax gain difference;
  Form 4684 Sections C and D, the home office part and inventory; the Form 2106 lease inclusion amount
  and cars from before 2018.
- [ ] **1.8. Loss and debt leftovers.** (2026-12-25) Form 1045; basis lowered on Form 982 reaching Form
  4562; partnership debt and foreclosure sales; gambling winnings on Schedule C or E raising the limit
  on losses; tax paid shown on Form 2439.
- [ ] **1.9. Payment by the filer.** (2026-12-28) Form 1040-V and the ways to pay an amount owed
  (`FED.output.refund_payment`).

## 2. Prove the federal return

Purpose: every ordinary federal rule is finished and checked against returns the IRS published, so
that a printed return can be trusted. Group 3 rests on it. Highest number used: 2.4.

- [ ] **2.1. Close the open core entries.** (2026-12-29) 44 core federal entries are open. Four of them
  are about output and belong to 1.9 and group 3; the rest are here. Several wait only on wording or
  on 2026 forms not yet published. Done when: none is open, or each names the document it waits for.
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
- [ ] **3.4. Refuse to print an unfinished return as complete.** (2026-11-24) When a return touches a
  rule that isn't finished in the registry, say which, before printing.

## 4. Finish resident state returns

Purpose: someone who lived in one state all year gets that state's return right. Groups 5 and 7 rest
on it. Highest number used: 4.6.

- [ ] **4.1. Massachusetts (owner).** (2026-11-30) Waits for documents the site won't let a session
  download: `docs/owner_actions.md` A1. Then write its module and part-year and nonresident returns,
  and delete the last of the old rate table.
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
  answers.
  (a) Build each one: complete, but a lot of work for few filers.
  (b) Detect the situation and say the app can't prepare the return: quick and honest, but those
  filers go elsewhere. The registry needs a new status for it.
  Recommended (agent's): (b), then build only what people ask for.

## Follow-ups

Agreed work that no group needs in order to be finished, whichever group turned it up. Done in order
after the numbered groups. Highest number used: Followup.2.

- [ ] **Followup.1. Turn on strict case checking.** (2026-11-24) Add `--strict-cases` to `npm test` once
  2.3, 4.6 and 6.7 are done.
- [ ] **Followup.2. Check the remaining sources.** (2026-11-24) 303 entries were not verified against a
  source on 2026-12-29. Most will be read in groups 1 to 6; this is the rest.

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
