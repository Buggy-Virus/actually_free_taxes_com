# Implementation Plan: Closing the Coverage Gaps

Written 2026-11-24 as a handoff to implementation sessions. It turns the audit in [coverage_audit_findings.md](./coverage_audit_findings.md) into ordered work packages.

**Goal:** every entry in the [coverage registry](../coverage/README.md) is `implemented` or `not_applicable` for tax years 2024, 2025 and 2026, with `verified` set from an official source.

**Starting point:** 1,709 entries. 100 implemented, 591 partial, 240 passthrough, 576 not modeled, 202 not applicable. 1,054 entries have never been checked against a source.

## How to use this plan

1. Read this file, then [coverage/README.md](../coverage/README.md). Read the findings file once.
2. Take the first work package (WP) in the progress table whose status is `todo` and whose dependencies are `done`. Do one WP per session. The per-state packages (WP-S) are one batch of states per session.
3. Follow the rules in the next section.
4. At the end, update the progress table in this file in the same commit.

The live list of what is open is always [coverage_open_gaps.md](./coverage_open_gaps.md) (regenerate with `npm run coverage`). This plan gives the order and the design. The registry gives the detail: each entry's `gap` text says what is wrong, and `authority` says where the rule is stated.

## Rules for every work package

**Sources**

- Never write a tax figure from memory. Open the official page (IRS, state revenue department, city tax office), read the number, then write it. This applies to rates, thresholds, deduction amounts, phase-out ranges and credit percentages.
- 62% of registry entries are unverified, and their `gap` text was written from general knowledge. Treat that text as a lead. Confirm it against the source before coding to it. If the source disagrees with the entry, the source wins: correct the entry.
- If the audit's `verified.finding` and the page you read disagree, re-read the page and record what it says now.
- If a 2026 figure is not yet published, implement 2024 and 2025, leave `byYear.2026` as `partial`, and say so in `gap`. Do not project or inflate a figure yourself.
- If a page will not open, try the form instructions PDF for the same year. If no official source can be read, do not implement the rule. Leave the entry open and note what was tried.

**Code**

- Source is in `src/` (strict TypeScript). `dist/` is tracked in git and is what GitHub Pages serves, so run `npm test` (which compiles) and commit the changed `dist/` files with the source.
- Local Node is v14. CI is Node 20. Do not use syntax or APIs that Node 14 lacks in tests or scripts.
- There is no bundler. Browser modules are plain ES modules, so imports need the `.js` extension, and every new module is one more HTTP request.
- Keep amounts in dollars as numbers, and round where the form rounds. Most forms round each line to whole dollars; follow the form's instructions for each state.

**Tests**

- Every rule gets a test with an expected value that comes from the authority: a worked example in the instructions, a row of the tax table, or a hand calculation on the official form whose steps are written in a comment. A test that only repeats the engine's own formula proves nothing.
- For each state and year, include at least: one filer per filing status in the middle of the schedule, one at a bracket edge, one at zero taxable income, and one for each credit or subtraction added.
- Write every such test as a case in `coverage/cases/` (format in WP-A1), with the registry entries it covers. That is how the project counts test cases per jurisdiction and knows which rules no case reaches.

**After a jurisdiction's logic is complete**

Do these two steps when the last rule of a state, a local regime or the federal return is implemented, before marking the package done.

1. **Official test cases.** Search the authority's site for test scenarios published for software developers (the IRS publishes them for e-file testing; some states do too) and for worked examples in the instruction booklet and publications. Add every one that is public as a case and run it. Use only what the authority published: do not invent a scenario and label it official. A case that fails means the engine or your reading of the case is wrong. Find out which; never change the expected value to make it pass.
2. **Form approval.** Read the authority's rule on computer-generated or substitute forms and fill in its row in [form_approval_requirements.md](./form_approval_requirements.md), including whether official test scenarios exist and are public. Applying for approval is the owner's step.

**Registry**

- In the same commit as the code: set `status` and `byYear`, set `engineAnchor` (and `engineFile` if the code is outside `src/tax-engine.ts`), set `testAnchor`, clear `gap` when nothing is left, and set `verified` with the date, URL and what you read.
- Set `implemented` only when the rule is right for every filer the entry covers. Otherwise keep `partial` and rewrite `gap` to say what remains.
- Run `npm run coverage` to regenerate the two report files, and commit them.

**Git**

- `npm test` must exit 0 before each commit. Check the exit code itself; do not pipe the command into something that hides it.
- After a change to a screen (`src/app.ts`, a `*-ui.ts` file, a panel catalog, `css/styles.css`), run the matching part of the browser check (docs/browser_check.md). It runs headless and needs no approval. It was merged with the screen faults it found fixed (23d9e4a).
- Commit in small steps (one state, one form). Do not push unless the owner asks.
- When a step needs the owner's own work (a document a site will not let you download, a registration, a signature, a decision, an approval at the desktop), do not work around it. Add a row to [owner_actions.md](./owner_actions.md) saying what to do, why a session cannot, and what it unblocks, then carry on with the rest.

## Decisions the owner must make

These are not blocked on code. Until each is decided, follow the default.

| # | Decision | Default until decided |
| --- | --- | --- |
| D1 | **Real e-file.** Sending returns to the IRS needs an authorized e-file provider and IRS software testing, and most states have their own approval. This is a business step, not a coding task. | Do not build transmission. Build printable returns for mailing (WP-O2). |
| D2 | **State forms on paper.** Many states must approve software-generated forms before they accept them. | Each state's rule is recorded in [form_approval_requirements.md](./form_approval_requirements.md) when its logic is finished. Where approval is needed, fill the state's own official PDF and do not redraw it. |
| D3 | **Rare forms** (for example Form 1040-NR, 8621, 3520, 8990, 6781). The alternative to implementing them is to detect the situation and tell the user the app cannot prepare their return. That needs a new registry status. | Leave for WP-F9, last. Ask the owner before starting it. |
| D4 | **Tax year 2024.** Supporting it triples the state data work, and it is now a prior-year return. | Implement all three years. |

## Progress

Update the status column: `todo`, `in progress`, `done`. Add the commit hash when done.

| WP | Title | Depends on | Status |
| --- | --- | --- | --- |
| O1 | Remove the false e-file confirmation | none | done (f5b9779) |
| A1 | Registry, test-case tracking and test scaffolding | none | done (012f87f) |
| F1 | Federal: filing status, dependents, QSS | A1 | done (702b0f5, 208c229, e6f3d02, a147438, e4070a8, 5447dc3; UI checked in headless Chrome) |
| F2 | Federal: standard deduction and tax computation | F1 | done (6660275; 48 cases: 15 tax_table_row, 11 worked_example, 22 hand_calculation; new household checkboxes checked in a browser 2026-12-27, docs/browser_check.md) |
| F3 | Federal: child tax credit and EITC | F1 | done (c80ffea; 52 cases: 21 tax_table_row, 6 worked_example, 25 hand_calculation; EIC Table generated and checked against every printed cell for 2024-2026; new household inputs checked in a browser 2026-12-27, docs/browser_check.md) |
| F4 | Federal: income documents and inputs | A1 | done (5161c0e W-2, 96a205e 1099-INT, 4f1c51d 1099-DIV, 0bee39b 1099-R, 0333634 1099-B / 8949, 00b2e03 SSA-1099, 2980ceb 1099-NEC / Schedule C, 1613e16 1099-G refunds, 9bf04e1 1098, e05e0f4 K-1 and gap sweep, then this table; 92 cases: 39 worked_example, 53 hand_calculation; new panels and inputs checked in a browser 2026-12-27, docs/browser_check.md) |
| F5 | Federal: adjustments and Schedule 1-A | F4 | done (8d6e5d6 IRA, c36f20a HSA / Form 8889, e2f362b student loan interest, afc18bb SEP / SIMPLE / qualified plans, fc5816f Schedule 1-A tips, e428329 overtime, 2e0fc89 car loan interest, 90c7eae senior deduction and line 38, then this table; 90 cases: 46 worked_example, 44 hand_calculation; FED.sch1.16, FED.sch1a.5, FED.sch1a.3 and FED.f1040.13b stay partial with owners named; new panels and inputs checked in a browser 2026-12-27, docs/browser_check.md) |
| F6 | Federal: Schedule A, credits, other taxes | F2, F4 | done (ffb12d2 Schedule A, b3c07fd Schedule SE / 4137 / 8959 / 8960, 2f7b00c Form 6251, 6c65047 Form 2441 and 2026 QSS / lines 12f-13b, 857dcf1 Form 8863, 898c47d Form 8880, 1887ed7 credit order and Credit Limit Worksheet B, 695078c QBI / Forms 8995 and 8995-A, then this table; 82 cases: 22 worked_example, 6 tax_table_row, 54 hand_calculation; FED.schA.salt_taxes_paid, FED.schA.mortgage_interest (2026), FED.schA.charity_limits (2026), FED.sch2.4, FED.sch2.21, FED.sch3.2, FED.f1040.23 and FED.input_docs.ssa_1099 stay partial with owners named; the IRS test scenarios step is left until the federal return is complete; new panels and inputs checked in a browser 2026-12-27, docs/browser_check.md) |
| F6b | Federal core cleanup: items F1 to F6 left open | F6 | done (96526e8 dependent tie-breakers and multiple support agreements, 4a4f566 filing status tests, c5ded6a Form 2441 line 9b, 01534f3 SSA-1099 repayments; merged in the commit after cc86397; 29 cases: 14 worked_example, 15 hand_calculation; all seven entries stay partial for smaller gaps outside the package; new inputs checked in a browser 2026-12-27, docs/browser_check.md) |
| S0 | State framework | A1, F1, F2 | done (5302ec5 framework and Pennsylvania pilot, then this table with docs/state_module_guide.md and the PA form approval row; 62 PA cases: 2 worked_example, 20 tax_table_row, 40 hand_calculation; PA 2026 uses figures the 2026 forms do not yet confirm, marked partial; new PA panels and the 1099 state boxes checked in a browser 2026-12-27, docs/browser_check.md) |
| S1 | States batch 1: CA NY PA IL OH GA NC MI NJ VA | S0 | in progress (resident modules for all ten merged: f58f7ed PA CA NY, 88e0d19 IL OH GA, 7da40a3 NC MI NJ, 1199bcf VA; rate schedules implemented except CA, NY and NJ for 2026; 8 to 21 rules per state still partial, listed in docs/coverage_open_gaps.md; legacy table blocks not yet deleted; screens checked in a browser 2026-12-27, docs/browser_check.md) |
| S2 | States batch 2: AZ MA IN MD MO WI CO MN SC AL | S0 | in progress (resident modules merged: 1199bcf AZ, a52c6c1 IN MD MO, e06a0b5 WI CO MN, e83b058 SC AL; MA not started because mass.gov refuses automated downloads; Maryland county tax is its own local return since WP-L1; most rules per state still partial, listed in docs/coverage_open_gaps.md) |
| S3 | States batch 3: LA KY OR OK CT UT IA AR MS KS | S0 | in progress (resident modules for all ten merged: e83b058 LA, 3da3d09 KY OR OK, 7d2d365 CT UT IA, 70f61e5 AR MS KS; most rules per state still partial, listed in docs/coverage_open_gaps.md; Utah has no official test case) |
| S4 | States batch 4: NM NE ID WV HI ME MT RI DE ND VT DC WA | S0 | in progress (resident modules for all thirteen merged: 04274f1 NM NE ID, 1829d8f WV HI ME, 9a5baae MT RI DE, ef106c0 ND VT, a7b04f2 DC WA; most rules per state still partial, listed in docs/coverage_open_gaps.md; Nebraska, Idaho and Washington have no official test case; Montana has one rule fully implemented; legacy table blocks for all 42 registered jurisdictions deleted in cc86397, which also corrected the Washington label) |
| M1 | Residency inputs and part-year returns | S0 | done for 40 of 43 (framework 04297c3; part-year returns: CA IL PA pilots, c87361f NY NJ CT MD, ce2c409 VA NC GA SC AL, b38af39 OH IN WI, c5b55cc AZ CO OR UT ID MT, 4289d62 MN IA MO KS NE ND, a4bace5 LA AR MS OK NM, 3baa327 DC DE HI ME, 679b98d RI VT WV WA; every part_year entry stays partial because the other-state credit and nonresident parts wait for WP-M2; MI, KY and MA wait on documents the owner must save (owner_actions A1 to A3); for most states the days-of-residence split of unassigned income is an approximation; official examples for CT, OR, DC and ME disagree with the state's own table or rule and the cases follow the table; new panel checked in a browser 2026-12-27, docs/browser_check.md) |
| M2 | Nonresident returns, other-state credit, reciprocity | M1 | done for 39 of 42 (framework and pilots AZ CA NY PA merged in 9464ece; IL IN OH merged in e630b75; WI MN IA ND MT merged in 3186916; MD VA WV DC NJ merged in 4434809; CO UT OR ID NM HI merged in 48c7602; CT DE RI VT ME merged in e296a99; NC SC GA AL MS merged in b756353; LA AR OK KS MO NE merged in 3c9e779; 39 of 42 modules figure their own nonresident return and other-state credit, Washington needs neither, and Michigan and Kentucky keep the old approximation with a note; MI and KY skipped, sources blocked (owner_actions A2, A3); follow-up fixes merged in 0b08e97: Oregon part-year line 41, Idaho part-year line 64, Wisconsin Schedule OS capital-gain exclusion, an explicit credit base on DC nonresident returns, the lower of the two allowed forms for part-year residents of Missouri and Louisiana, Minnesota 2026 figures from the final drafts, the reciprocal-exempt wage amount handed to modules by the engine (used by the Pennsylvania credit), framework tests (h) and (j) on a test-only state, an optional apportioned taxable income field on state results, and the New Mexico booklet host allow-listed; still open: the capital-gain point fixed for Wisconsin may also apply to AR, ND, NM, SC, VT, MT and HI, which were not checked; only New York fills the apportioned taxable income field, about 20 nonresident modules still report whole-year taxable income, and New Mexico keeps its scaling as a fallback for them; Ohio line 14 still works out the reciprocal wages itself; a row that assigns income to a state does not create that state's return; the engine makes one return per state, so a part-year resident's second return for the nonresident period (VA Form 763, NJ-1040NR, MD Form 505) is not produced, the part-year return carries a note naming the form, and building it needs a second return per state code, split withholding and summary totals; the DC Form D-30 approximation differs from the form in four places recorded in the registry; Minnesota 2026 needs one more check when the final booklets are published; follow-ups that need a new screen input: days worked in each state per W-2 (Connecticut apportionment and convenience-of-employer rules, Delaware Schedule PIT-SCW, Rhode Island Schedule II Part 2, Maine's 12-day rule, Alabama's 30-day safe harbor), Arkansas's Texarkana exemption, Alabama Form 40NR Part IV lines 1 to 3, and Mississippi Form 80-320 interest; Louisiana's day threshold for nonresident employees and the West Virginia Schedule E list of states wait on owner_actions A4; NY nonresident-wages panel checked in a browser 2026-12-27, docs/browser_check.md; readings to confirm are in owner_actions B10 to B13) |
| L1 | Local tax framework, NYC, Yonkers, Maryland | M1 | done for 2024 and 2025, 2026 partial (merged in 5018982: local returns beside the state returns in `src/local-rules/`, guide in docs/local_module_guide.md; `MD.county`, `NY.nyc_resident`, `NY.yonkers_resident`, `NY.yonkers_nonresident`, `NY.mctmt` and `NY.nyc_ubt` figured from the residency locality, never from the W-2 box 20 name or the flat 3.2%; a New York or Maryland resident who has not chosen a locality gets a "not figured" local return that asks for it; Form 502 county tax is shown as its own local return, so the Maryland State return and the county return must be read together; 2026 carries the 2025 rules with a note, except the rates that IT-2105-I (2026) and Maryland's 2026 withholding memo give, and the 2026 IT-201, IT-219 and NYC-202S instructions were not published on 2026-12-04; still open, each a registry gap: joint returns where the spouses' city or county differs, IT-216, IT-209, NYC lump-sum taxes, Yonkers worksheet lines c, f, g, i and k, Form IT-203-A, the long Form NYC-202 (only its line 21 is entered), NYC-204, the NYC-221 penalty, and Maryland Form 515; the locality selects and the four New York panels were checked in a browser 2026-12-27, docs/browser_check.md; readings to confirm are in owner_actions B14) |
| L2 | Rate-table localities: PA, OH, IN, KY, MI | L1 | done with open gaps, all 9 regimes have a module (first part merged in c1a204e, second in a625def; first part: `IN.county` on Schedule CT-40, CT-40PNR and IT-40RNR for 2024 to 2026; `OH.school_district` on Form SD 100 for 2024 to 2026, with 2026 on the 2025 form and 2026 rates; `PA.act32_eit` on the uniform return CLGS-32-1 for 2025 and 2026, with the rate typed by the user for 2024 because the 2024 register could not be downloaded (owner_actions A5); rate tables in `src/local-rules/data/` from the official charts and registers read on 2026-12-04; school district is a second residence answer and long lists use a searchable input; a Pennsylvania PSD whose rate changed after January 1 needs the rate typed (21 in 2025, 8 in 2026); second part: `PA.philadelphia_wage` (Wage, Earnings and Net Profits taxes with the two rates of each calendar year, the nonresident refund by days and the income-based rate) and `PA.philadelphia_sit` for 2024 to 2026; `PA.lst` from the state register for 2025 and 2026, rate typed for 2024; `OH.municipal` as a residence-city return and a work-city return, rates from the Ohio Department of Taxation table as of 2025-03-07 and the RITA tables for 2024 to 2026, with 2026 rates outside RITA carried from 2025; `MI.city` figures Detroit only (Forms 5118 and 5119), and the other 23 Michigan cities copy W-2 box 19 as tax and payment; `KY.occupational` treats withholding as the final tax because an employee files no return, and figures only the refund for days worked outside the district; a test checks that every box 19 amount is claimed by exactly one local return in PA, OH, MI and KY; framework test 11 no longer depends on Missouri; still open, each a registry gap: the 23 other Michigan city returns, Detroit part-year Form 5120, Kentucky net profits tax, Ohio net operating losses and the $10 filing thresholds, Local Services Tax for the self-employed, Philadelphia penalty and interest, Pennsylvania 2024 rate tables (owner_actions A5); an Ohio or Michigan resident who has not chosen a city gets a "not figured" return that names the withholding; new inputs checked in a browser 2026-12-27, docs/browser_check.md; readings to confirm are in owner_actions B15 and B16) |
| L3 | Remaining local regimes | L1 | done for 10 of 12 regimes, with open gaps (merged in 286eac5: `IA.surtaxes` from the Form 41-027 rate tables for 2024 and 2025, rate typed for 2026; `MO.earnings` figures St. Louis (Forms E-1, E-1CR and E-234) and copies W-2 box 19 for Kansas City; `AL.occupational`, `CO.opt` and `WV.city_service_fee` treat employer withholding as the final tax, with typed rates or amounts, the Alabama refund for time worked outside the city and the return when the employer did not withhold; `OR.metro_shs` and `OR.multnomah_pfa` for residents, part-year residents and nonresidents; `OR.transit` on Forms OR-TM and OR-LTD; `OR.portland_arts_tax`; `OR.portland_business` on Form SP; `KS.intangibles` on Form 200 with typed county and city rates; not figured: `DE.wilmington` (registry gap only) and Kansas City, because their official pages could not be fetched (owner_actions A6); also open: the Alabama self-employed, Oregon PERS on Schedule INC line 27, rate lists for Kansas, Alabama, West Virginia and Colorado cities other than Denver, and a Schedule A deduction for the flat fees; 2026 carried from 2025 where the form or rate is not published; the coverage check prints 5 warnings for two city hosts that are not on the allow-list (auroragov.org and static.auburnalabama.org); new inputs checked in a browser 2026-12-27, docs/browser_check.md; readings to confirm are in owner_actions B17) |
| P1 | State payroll contributions | S0 | done with open gaps (merged in 3dddba9: one table of 18 employee contributions in `src/state-rules/payroll-contributions.ts`, with the rate, wage base and largest amount one employer may withhold for 2024 to 2026, read from W-2 box 14 or from box 19 when box 20 names the contribution; the seven planned states: California SDI (no maximum from 2024, so no excess), New Jersey Form NJ-2450 as refundable credits on NJ-1040 lines 59 to 61 and NJ-1040NR lines 53 to 55, Rhode Island TDI and Alaska unemployment (the state agency refunds an excess, and the return's notes say how to claim), New York paid family leave and disability, Oregon Paid Leave and Hawaii TDI (each employer's maximum stands alone, no refund); added after checking the 43 entries that said the rule does not apply: Pennsylvania, Washington (paid leave and WA Cares), Colorado, Connecticut, Maine and Delaware from 2025, Minnesota from 2026; federal Schedule A line 5a counts every contribution except Hawaii TDI and WA Cares, once even when box 19 also holds it; the W-2 screen marks a box 14 amount as one of the contributions, from the label or by choice; still open: Massachusetts rates (registry entry reopened as not modeled, owner_actions A1), Hawaii's 2024 and 2025 weekly limits (owner_actions A7), whether Washington, Colorado, Minnesota, Maine and Delaware refund an excess across employers (the app shows the amount and claims nothing), benefits received as income (registry gaps for WP-F7); 33 states were confirmed as having no employee contribution from a 2023 federal comparison only, not from each state's own page; the new input was checked in a browser 2026-12-27, docs/browser_check.md; readings to confirm are in owner_actions B18) |
| F7 | Federal situational: Form 1040 and Schedules 1, 1-A, 2, 3 | F6 | done with open gaps (merged in two parts. Part 2, ad63edd, Schedules 1-A, 2 and 3 and five leftover lines: open entries down from 43 to 16 on Schedule 2, from 29 to 13 on Schedule 3 and from 6 to 3 on Schedule 1-A; built: Schedule SE in full in `src/schedule-se.ts` (lines 1a, 1b, 2, 5a, both optional methods, Forms 4361 and 4029, an exemption choice for each business), a line record for every Schedule 2 line (`otherTaxesCalc.scheduleTwo`) and Schedule 3 line (`creditsCalc.schedule3`) with a typed input for each amount that comes from another form, Form 4137 employer rows with the tips under $20 a month and the Medicare-only government tips, Form 2441 deemed income month by month and Part III lines 13, 14, 21 and 22, Schedule 1-A Part I with excluded Puerto Rico income and Form 4563 line 15, Schedule 1-A tips reported on Form 1099-MISC, Schedule F and a partnership K-1, Form 8853 Part II and Section B, the $3,000 exclusion for retired public safety officers on Form 1040 line 5b, the standard deduction raised by a net qualified disaster loss on line 12e (with Form 6251 lines 2a and 3), and the kidnapped child exception of IRC 152(f)(6); changes for saved returns: railroad retirement compensation now counts on Form 4137 line 8, Form 8919 line 8 and Schedule SE line 8a, and tier 1 railroad retirement tax now counts toward the excess social security credit on Schedule 3 line 11; not reached and moved to WP-F8: Schedule 1 lines 1, 16 and 17; 74 entries stay open on the five forms, each waiting for a form of WP-F8 or for owner decision D3, and seven of them (Schedule 2 lines 17o, 17p, 17q and 20, Schedule 3 lines 6l and 13d, Schedule 1-A line 2c) still say only "Not modeled" in `gap`; readings to confirm are in owner_actions B20. Part 1, 8252d7c, and line 1h in c6f6fe2: the excess elective deferral is figured from W-2 box 12, and Form 1099-R corrective distributions reach line 1h since the seventh part of WP-F8; Form 1040 and Schedule 1; 50 entries now implemented, open entries down from 40 to 24 on Form 1040 and from 53 to 19 on Schedule 1; built: the checkboxes and questions above line 1, lines 1b, 1c, 1d, 1f, 1g, 1i, 12c, 12d, 25c, 27c, 30 and 36, Schedule 1 lines 2a, 2b, most of 8g to 8z, 9, 11, 14, 19a to 19c, 23, most of 24a to 24z, 25 and the Form 1099-K entry space, with Forms 8839, 8919, 3903, 4137 for each person and 8853 Part I; W-2 box 12 code T adoption benefits are now taxable on line 1f until the adopted child is entered on Form 8839, where before they were left out of income; the entries still open each name their reason in `gap`: a form of WP-F8, a form that waits for owner decision D3, or a form no package names yet (listed under WP-F8 below); readings to confirm are in owner_actions B19. New inputs of both parts checked in a browser 2026-12-27, docs/browser_check.md) |
| F8 | Federal situational: supporting forms | F6 | in progress, first part merged (d401eca: Form 8962 figured from Forms 1095-A in `src/form8962.ts`, with the poverty line tables, the monthly calculation, shared policy allocation, married filing separately and the repayment limit, which ends for 2026; Form 8889 Parts II and III in `src/form8889.ts`; Form 8606 Parts I to III with Pub. 590-B Worksheet 1-1 in `src/form8606.ts`; Form 5329 Parts I to XI with every line 2 exception in `src/form5329.ts`; a typed amount from a saved return is still used when the new facts are absent, with a note; changes for saved returns: a Form 1099-R with code J now owes 10% of the taxable amount and one with code S owes 25%, where before neither owed the additional tax; open on these four forms: Form 8962 Part V for the year of marriage and the Pub. 974 calculation with the self-employed health insurance deduction, Form 8889 employer contributions over the limit that are not on the W-2, Form 8606 lines 15b and 25b, which need Form 8915-F, and on Form 5329 the Roth recapture amount, the income reduction of the Roth limit and the Coverdell, Archer MSA and ABLE limits, which are typed; the 2026 Form 8606 instructions were only a draft of 2026-09-21, to read again when final; second part merged (f33984b): Form 1116 in `src/form1116.ts` for the passive and general categories with the qualified dividend and capital gain adjustments, carryback and carryover, and the AMT foreign tax credit on Form 6251 line 8 (changes for saved returns: foreign tax over $300 / $600 on 1099s with no typed credit now gets the Form 1116 credit; Form 6251 line 10 adds Schedule 2 line 1z); Schedule E Part I by property in `src/schedule-e-rental-properties.ts` (days of personal use, use as a home, Pub. 527 Worksheet 5-1) and Form 8582 in `src/form8582.ts` (Parts I-VIII with passive K-1s, carryover, real estate professionals, disposition; change for saved returns: a passive K-1 loss now goes through Form 8582; open: Part IX, K-1 dispositions, at-risk and basis limits, royalties); Form 4562 in `src/form4562.ts` (section 179 with the business income limit and carryover, the special allowance by year and acquisition date, MACRS GDS 5, 7, 27.5 and 39 years with half-year, mid-quarter and mid-month conventions, feeding Schedule C line 13 and Schedule E line 18; open: other classes, listed property and auto limits, dispositions, amortization; the 2026 instructions were not out); Form 8829 in `src/form8829.ts` (regular method with the gross income limit and carryovers, home depreciation, Schedule C line 30, the business part taken off Schedule A; the simplified method kept; open: daycare, casualty losses, part-year use, income earned away from home); third part merged (42f91f1): Form 5695 in `src/form5695.ts` (Part I with the fuel cell limit and the carryforward, Part II with every item limit, the $1,200 and $2,000 limits and the 2025 QMID rule; for 2026 only the carryforward, as P.L. 119-21 ends both credits after 2025; open: joint occupants, business use over 20%, condominium shares, more than one home); Form 8936 in `src/form8936.ts` (a Schedule A row for each new, previously owned or commercial vehicle, the income limits for this year or last year with last year's AGI as a new input, the MSRP and $25,000 price limits, a credit transferred to the dealer and its repayment on Schedule 2 lines 1b and 1c, the P.L. 119-21 end for vehicles acquired after September 30, 2025; open: Form 3800 for the business use part and commercial vehicles, K-1 credits, recapture); Form 2210 in `src/form2210.ts` (Part I with the $1,000 tests and the 90%, 100% and 110% required annual payment, the Part II boxes, Section A, the Penalty Worksheet with each year's rate periods, Schedule AI, the January 31 rule, Form 1040 line 38 taken from the refund or added to the amount owed; new inputs: last year's tax, dated estimated payments, the Form 2210 row; there is no short method on the current forms; open: farmers and fishermen, the 2026 instructions); fourth part merged (2c6bd94): Form 8615 in `src/form8615.ts` (on the child's return when the parent's taxable income is entered: Who Must File with the January 1 birthday rule, line 1 by AGI or the two worksheets, line 2 for itemizers, Line 5 Worksheets #1-#3, the parent's and other children's qualified dividends and gains on line 8, lines 9, 15 and 17 by the capital gain worksheets, lines 12a-13, line 18 to Form 1040 line 16; no tax change for saved returns, a note when the form may be required; open: Form 2555, Form 6251 for the child); Form 8814 in `src/form8814.ts` (one row for each child: the age, gross income and other-income tests, the base amount and the line 7 and 8 shares, line 9 to lines 3a and 3b, line 10 to Schedule D line 13 with its 25% and 28% parts, line 12 to Schedule 1 line 8z, line 15 to line 16 with box 1, the line 3c and 7b boxes, and the EIC investment income; no tax change for saved returns; open: which parent may elect, nominee and OID adjustments, Schedule B listing); Schedule H in `src/schedule-h.ts` (household employee rows: lines A-C with the family and under-18 rules, Part I with the wage base and Additional Medicare Tax withholding, Part II Section A or B with Worksheet 1 for late contributions and Worksheet 2 for each year's credit reduction states, line 26 to Schedule 2 line 9 and through it Form 2210 line 2; the typed total kept for saved returns, with a note; open: noncash wages, state disability payments, more than one state); Schedule R in `src/schedule-r.ts` (the qualified individual tests from the dates of birth and the disability answers, Part I boxes 1-9, the initial amounts, taxable disability income, the reductions for nontaxable social security and pensions and for AGI, line 20 at 15% and the Credit Limit Worksheet, to Schedule 3 line 6d; the typed credit kept for saved returns, with a note; open: the physician's statement is not asked for, Schedule 3 line 6l); fifth part merged (528c9da): Schedule F in `src/schedule-f.ts` (one row for each farm, cash method: every Part I and Part II line, crop insurance deferral, CCC loans, the conservation and prepaid supplies limits, losses, passive farms through Form 8582, line 34 to Schedule 1 line 6 and Schedule SE, line 9 to the farm optional method; Form 4562 now has the 3-, 10-, 15- and 20-year classes and farm assets; a saved return with one typed farm amount is figured as before; open: the accrual method, Form 4835, Form 6198, Form 2210-F); Form 4797 in `src/form4797.ts` (one row for each sale, linked to a Form 4562 asset when there is one: section 1231 netting with the five-year lookback, recapture under sections 1245, 1250, 1252, 1254 and 1255, unrecaptured section 1250 gain; to Schedule D line 11, Schedule 1 line 4, Form 8582 with Part IX, the EIC investment income test, Form 8960 line 5 and QBI; the state modules that name these gains read them; open: Part IV, Forms 6252 and 8824, the AMT gain difference); Form 4684 in `src/form4684.ts` (one row for each property: Section A with the $100 and $500 reductions, 10% of AGI, state-declared disasters from 2026 and the net qualified disaster loss; Section B through Form 4797; open: Sections C and D, the home office part, inventory); Form 8815 in `src/form8815.ts` (savings bond interest exclusion to Schedule B line 3, added back in the social security worksheet, the IRA deduction and Form 8582); sixth part merged (83f20e0): Form 461 in `src/form461.ts` (figured from the return after Forms 4797 and 8582; line 16 to Schedule 1 line 8p; the loss not allowed leaves qualified business income; change for saved returns: business losses over $305,000 / $313,000 / $256,000, twice that on a joint return, with nothing typed on line 8p now have the excess added back); Form 172 in `src/form172.ts` (losses by year with the 80% limit and the carryforward, to Schedule 1 line 8a, Form 6251 lines 2e and 2f, Form 8960 line 7 and QBI; this year's own loss with the farming part; the return is figured first without the deduction; open: Form 1045 and amended returns); Form 7206 in `src/form7206.ts` (one form per business, long-term care limits by age, and the Pub. 974 calculation together with the premium tax credit, iterative with the simplified method as fallback; the figured deduction is passed to the state modules in place of the typed premium); Schedule J in `src/schedule-j.ts` (elected farm income with its capital gain, three base years as inputs, rate schedules of 2021 to 2025, used only when lower; Form 8615 lines 9, 15 and 17, and Form 6251 line 10 without averaging; open: Form 2555 in a base year. State gap: only AL, MO and OR taxes follow, through their deduction for federal tax; the states' own averaging is not figured: Oregon Schedule OR-FIA-40, North Dakota Schedule ND-1FA, Kentucky Form 740 line 12, and Vermont's credit is typed); seventh part merged (609d8ed): self-employed health insurance on state and Detroit returns (every return now passes the federal deduction, not the typed premium; Arkansas uses its own worksheet, which does not take off half of self-employment tax; changes for saved returns with premiums above the limit: AL, AR, MS, NJ, the SC two wage earner credit and Detroit tax the return differently, OH allows more medical premiums, and IA, KS, MN, ND and NE change on part-year and nonresident returns that have other adjustments); Form 982 in `src/form982.ts` (canceled debts row by row from Form 1099-C, the five exclusions with their limits, the taxable part to Schedule 1 line 8c or Schedule C, E or F, and the reductions of losses, credits and basis carried to next year; California adds main home debt back; open: the lowered basis does not reach Form 4562, partnership debt, foreclosure sales); Form 4972 in `src/form4972.ts` (lump sums of participants born before January 2, 1936: the 20% election and the 10-year option for each Form 1099-R marked, to line 16; KS, MO, NE, ND and VT read the tax or amount from it; open: the lump-sum lines of the other states stay typed, Form 1116 category g); Form 2106 in `src/form2106.ts` (reservists, performing artists and fee-basis officials to Schedule 1 line 12, impairment-related work expenses to Schedule A line 16; open: the lease inclusion amount is typed, cars placed in service before 2018, Form 4797 Part IV); Form 1099-R corrective distributions (codes 8 and P, with or without B) in `src/corrective-distributions.ts`, to line 1h instead of line 5b, without taxing this year's excess twice (changes saved returns with such a form: see owner_actions B45); eighth part merged (7dfdce3), four corrections: the 20% special depreciation allowance for property acquired before January 20, 2025 and placed in service in 2026; farms and gains on business property in the local business taxes of St. Louis, the Ohio municipalities, New York City, Philadelphia, Portland and Multnomah County and in Montana Form WMRE; federal Schedule A lines 15 and 16 in the itemized schedules of AL, AR, CA, DE, HI, MN, MS, OR and VA (KY, NC and NY need no change); and federal Schedule 1 lines 8a and 8p on part-year and nonresident returns (NJ and PA allow no carryover; AR and MS keep their typed lines; KY, MA and MI wait for their part-year and nonresident methods); ninth part merged (4bc3622), six corrections: California full-year returns add back the federal net operating loss and take the California loss typed, with its 2024 to 2026 suspension; full-year returns of AL, GA, IA (losses from before 2023), ID, IN, KY, MI, NC, NE, NM, OK and WI no longer keep the federal loss, and Alabama takes the tax from Form NOL-85A; Schedule 1 lines 8c, 8e to 8o and 8q to 8v are split on part-year and nonresident returns; no special depreciation allowance for property acquired before September 28, 2017; Montana Form WMRE by period, with losses as 0; the final 2026 Virginia Schedule A and Minnesota Schedule M1SA; tenth part merged (10eaa8a), five corrections: the 90% limit on gambling losses from 2026 with each state's own rule, and winnings on no Form W-2G on Schedule 1 line 8b (d9ae548); income typed on Schedule 1 lines 8c to 8v on AR, MS, NJ and PA returns, or a note saying why not (1fb5078); the final 2026 Virginia Form 760 booklet with deduction codes 118 and 119 (612259b); an item for the amount typed on line 8z in the part-year and nonresident split (34929c3); and the federal net operating loss read for the 23 states left: New York and Illinois limit it to the federal taxable income it lowered, the other 21 follow the federal deduction, and part-year and nonresident returns no longer divide a false adjustment when losses are larger than the income; eleventh part merged (43b4911): state returns start from the federal AGI below zero when losses are larger than the income, in the 11 states that add the federal net operating loss back, in the 23 other states that start from federal AGI and on Detroit Form 5118 (Montana line 3 also when only the deductions are larger); the final 2026 Hawaii forms (tips line, gift floor and gifts beside the standard deduction, disaster-only casualty losses, no expenses above 2% of AGI, $9,030 reserve pay, capital gains worksheet from $48,000, new line numbers); amounts typed on Schedule 1 for the spouse are the spouse's where DE, KY, MD, MO, VA and WV split a couple's income, with a choice of person on alimony and line 24 amounts; Pennsylvania takes each spouse's gambling costs off that spouse's own winnings; New Jersey 2026 follows the final booklet (child tax credit up to 1,250, NJEITC 266 for the age exception, small business stock); twelfth part merged (e8c5bcf): New Jersey 2024 and 2025 tax small business stock gain that is left out federally (f5224a6); a couple's IRA, HSA, self-employment and student loan adjustments and losses entered by year are divided by person in DE, KY, MD, MO and VA (WV: the losses; AR and MS: the HSA of the spouse alone), with a choice of person beside the inputs (957c624); Hawaii 2024 to 2026 gifts to charity take the percentage limits on Hawaii AGI and the carryover (f44acfc); thirteenth part merged (b76e7d3): Missouri 2026 follows the published MO-1040 instructions (37b984d); alimony entered as agreements reaches AL, AR, CO, GA, ID, IL, MS, MT, NJ, PA and Detroit through `src/state-rules/alimony-amounts.ts`, and Mississippi line 54 takes Form 3903 (ef642c8); New Jersey asks for small business stock gain left out of typed totals and reads Form 172, and Arkansas and Pennsylvania use the federal question on the spouse's student loan interest (60d370d); fourteenth part merged (10b4d14): inputs stored in two forms give the same state and local result, with a test for 44 pairs, and items (20) to (26) of the list below; fifteenth part in progress on branch `claude/federal-f8o-state-items-and-missing-forms-4ff877`, not merged yet: the open state items and the forms not started, item by item under "WP-F8 part 15" below; new inputs checked in a browser 2026-12-28, docs/browser_check.md; the readings to confirm are in owner_actions B21 to B74) |
| O2 | Printable federal return | F1 to F6 | todo |
| O3 | Printable state and local returns | S1 to S4, D2 | todo |
| F9 | Rare forms | D3 | todo |

S1 to S4 touch separate files once S0 is done, so they can run in parallel sessions. So can the F packages and the S packages.

## WP-O1: Remove the false e-file confirmation

`submitMockEfile` in `src/app.ts` tells the user "Your return has been received by the IRS Modernized e-File system". Nothing is sent. This is the only defect that misleads a user about a legal filing, so it goes first.

- Replace the flow with a plain statement that the app does not file electronically and the user must print and mail, or file another way.
- Remove the email, phone and consent fields that exist only for the simulation.
- Registry: `FED.output.mef_efile` stays `not_modeled`; update its `gap`. Check each state `return_output` entry that mentions the simulation.

## WP-A1: Registry and test scaffolding

Small, and everything else leans on it.

1. **Test files.** `testAnchor` is checked only against `src/tests/test-tax-engine.ts`, which is already 1,384 lines. Add an optional `testFile` field to `scripts/coverage-check.mjs`, mirroring `engineFile`. Add a runner so `npm test` runs every compiled file under `dist/tests/`. Document both in `coverage/README.md`.
2. **Test helper.** Add a builder that returns a minimal valid `TaxAppState` with overrides, so a state test is a few lines.
3. **Washington lead.** The audit heard of a Washington tax on high earners signed in March 2026 and did not check it. Read the Washington Department of Revenue site. If it exists and applies to a supported year, add entries to `coverage/states/WA.json`.

4. **Test-case registry.** Tests become data, so they can be counted and tied to rules.

   - Files: `coverage/cases/federal.json`, `coverage/cases/states/XX.json`, `coverage/cases/local/XX.json`.
   - One case:

     ```json
     {
       "id": "CA.2025.booklet_example_1",
       "jurisdiction": "CA",
       "year": 2025,
       "kind": "worked_example",
       "source": "https://www.ftb.ca.gov/forms/2025/2025-540-booklet.html",
       "sourceNote": "Page 12, Example 1",
       "covers": ["CA.rates_brackets", "CA.standard_deduction", "CA.personal_exemptions"],
       "input": { "filingStatus": "single", "w2s": [ ... ] },
       "expect": { "stateReturns.CA.taxableIncome": 48294, "stateReturns.CA.totalTax": 1522 }
     }
     ```

   - `kind` is one of: `vendor_scenario` (a test return the authority publishes for software developers), `worked_example` (an example in official instructions or a publication), `tax_table_row`, `hand_calculation` (worked by the session on the official form, with the steps in `sourceNote`). The first three are official; the last is not.
   - `covers` lists only the entries whose rule changes the expected values of this case. A whole-return scenario covers many entries. Do not list an entry the case does not exercise.
   - A runner (one test file) loads every case, builds the `TaxAppState` from `input` over the default from the test helper, runs the engine, and compares each `expect` path, rounded as the form rounds.
   - Move the existing tests in `src/tests/test-tax-engine.ts` into cases where they have a sourced expected value. Tests of UI helpers stay where they are.

5. **Case validation and reports.** Extend `scripts/coverage-check.mjs`:

   - Fail when a case id is duplicated, `kind` is unknown, `source` is not https, the year is not supported, or a `covers` id does not exist in the registry.
   - Add a `Cases` count to each row of `docs/coverage_matrix.md`.
   - Generate `docs/coverage_test_cases.md` with: the number of cases per kind for the federal return, each state and each local regime; then three lists.
     1. Entries that are `implemented` with no case.
     2. Entries that are `implemented` whose only cases are `hand_calculation`.
     3. Year-sensitive entries (`byYear`) with no case for one of the years they mark `implemented`.
   - Add a `--strict-cases` flag that fails on list 1 and list 3. Leave it off in `npm test` for now, because the 100 entries implemented today have no cases. Turn it on in `npm test` once those are backfilled.

6. **Branch coverage.** `covers` is a claim made by whoever wrote the case, so it can be wrong. As a second check, add `npm run coverage:branches`: run the case runner under a code-coverage tool (c8, or Node's built-in `NODE_V8_COVERAGE`; confirm it works on Node 14 before choosing) over `src/tax-engine.ts` and `src/state-rules/`, and list the uncovered branches per file. This does not gate the build. It answers "is there logic no test example reaches".

Done when: `npm test` runs more than one test file, an entry with `testFile` validates, at least one existing test runs as a case, and `docs/coverage_test_cases.md` is generated with the counts.

## Federal core (WP-F1 to F6)

These close the 77 open core entries. Find them with `"tier": "core"` in `coverage/federal/*.json`, or under "Federal" in the open-gaps report. The year constants in `TAX_CONSTANTS` were verified against Rev. Procs. 2023-34, 2024-40 and 2025-32, apart from the saver's credit thresholds, the 2026 SALT figures and the Social Security wage bases, which still need a check.

### WP-F1: Filing status, dependents, qualifying surviving spouse

Entries: `FED.f1040.filing_status`, `FED.f1040.dependents`, `FED.cross_cutting.qss_mapping`, `.filing_status_tests`, `.dependent_tests`, `.ssn_itin`, `.spouse_attribution`, `FED.sch8812.eligibility`.

- Replace the single `childrenCount` with a list of dependents: date of birth, relationship, months lived with the filer, student, disabled, SSN/ITIN/none. Derive from it who counts for each rule: CTC (under 17), ODC, EITC (under 19, under 24 if a student, any age if disabled), dependent care (under 13), HOH qualifying person. Keep reading old saved states that have only a count.
- Add filer and spouse date of birth and SSN type. Several rules depend on them (age 65, EITC age 25 to 64, Schedule 1-A senior deduction, SSN requirements).
- `normalizeFilingStatus` maps qualifying surviving spouse to married-joint for every rule. Keep that for brackets and the standard deduction. For every other threshold, read the form instructions and use the figure the law gives QSS. Do it per rule, not with one switch.
- On joint returns, keep earned income, self-employment income and Social Security wages per spouse. Self-employment tax, excess Social Security credit and IRA limits are per person.

### WP-F2: Standard deduction and tax computation

Entries: `FED.f1040.12a`, `.12d`, `.12e`, `.16`, `.18`, `.22`, `.24`, `FED.cross_cutting.dependent_filer`, `.tax_table`, `.capital_gain_worksheets`, `FED.schD.netting`, `FED.schA.itemize_election`.

- Limited standard deduction for a filer who can be claimed as a dependent.
- Tax Table for taxable income under $100,000: $50 rows (smaller rows at the very bottom; read the table), tax computed at the row midpoint and rounded. Do not store the table; generate it from the brackets and test against printed rows.
- Capital gains: implement the Schedule D Tax Worksheet so 25% and 28% gains are taxed at the lower of that rate and the ordinary rate, and the Qualified Dividends and Capital Gain Tax Worksheet line by line.
- Married filing separately: if one spouse itemizes, the other must.

### WP-F3: Child tax credit and EITC

Entries: `FED.f1040.19`, `.21`, `.27a`, `.28`, all `FED.sch8812.*`, all `FED.schEIC.*`.

- Schedule 8812 line by line, including Credit Limit Worksheet A and the three-or-more-children ACTC method.
- EITC: the IRS requires the EIC Table ($50 rows), not the formula. Generate the table rows from the parameters and test against printed rows. Add the age test for childless filers, the qualifying-child tests from F1, the investment income limit, the married-filing-separately exception and the disqualifiers.

### WP-F4: Income documents and inputs

Entries: all core `FED.input_docs.*`, `FED.f1040.1z`, `.8`, `FED.sch1.1`, `.3`, `.10`, `FED.schB.interest_dividends`, `FED.schC.net_profit`, `FED.f8949.transactions`, `FED.cross_cutting.ss_worksheet`.

- W-2 box 12 codes and box 13, with their effects (retirement deferrals for the saver's credit, HSA code W, dependent care in box 10, uncollected tax codes, and the rest).
- 1099-R with gross, taxable amount, distribution code and IRA flag. 1099-INT and 1099-DIV with all boxes that reach the return. 1099-B per sale with basis-reported and term, feeding Form 8949 and Schedule D. SSA-1099 with the full worksheet, including the lump-sum and MFS-lived-together rules.
- Schedule C with income and expense lines, and allow a loss.
- State refund taxability (Schedule 1 line 1) from the worksheet.
- This package changes `src/types.ts` and the UI in `src/app.ts` most. Keep each document type in its own commit.

### WP-F5: Adjustments and Schedule 1-A

Entries: `FED.sch1.20`, `.21`, core `FED.sch1a.*`, `FED.f1040.13b`, and the limits on HSA and SEP.

- IRA deduction with contribution limits, age 50 catch-up and the phase-out for filers covered by a workplace plan. HSA limits by coverage type and months (Form 8889). Student loan interest phase-out. SEP limit.
- Schedule 1-A for 2025 and 2026: tips, overtime, car loan interest and senior deduction, each with its MAGI phase-out and SSN rule. The amounts must come from W-2 boxes and inputs, not typed totals.

### WP-F6: Schedule A, credits, other taxes

Entries: core `FED.schA.*`, `FED.sch2.4`, `.21`, `FED.sch3.2`, `.3`, `.8`, `FED.f1040.20`, `.23`, and the `partial` entries for Forms 2441, 8863, 8880, 8959, 8960, 6251, 8995 and Schedule SE.

- Schedule A: SALT cap by year (verify the 2025 and 2026 figures and phase-down), mortgage interest debt limits, charity AGI limits and the 2026 floor, medical floor.
- Additional Medicare Tax: credit the amount employers withheld (Form 8959 Part V).
- AMT: do not subtract itemized amounts for a standard-deduction filer; let nonrefundable credits offset AMT where the law allows.
- Credits in the order the forms apply them, each limited by the tax left.

### WP-F6b: Federal core cleanup

Added 2026-11-29 from the F6 session's list of core entries that F1 to F6 could have closed and did not. Small; run it before or alongside F7.

- `FED.cross_cutting.dependent_tests`: the tie-breaker rules when a child qualifies for more than one person, and multiple support agreements (Form 2120).
- `FED.cross_cutting.filing_status_tests`: whatever its `gap` still lists.
- The entries that depend on those two: `FED.f1040.filing_status`, `FED.f1040.dependents`, `FED.sch8812.eligibility`.
- `FED.input_docs.ssa_1099`: benefit repayments over $3,000.
- `FED.sch3.2`: Form 2441 line 9b, last year's expenses paid this year.

## WP-S0: State framework

This package fixes the engine-wide state defects once, so each state package only supplies data and that state's special rules. It closes few entries by itself.

### Data model

Replace `STATE_TAX_RULES` and `makeBrackets` with one module per state under `src/state-rules/`, each exporting rules keyed by tax year. One file per state lets parallel sessions work without merge conflicts and keeps registry anchors local (`engineFile`).

A sketch, to adapt:

```ts
export interface StateYearRules {
  startingPoint: 'federal_agi' | 'federal_taxable_income' | 'state_gross_income';
  // One schedule per filing status, as published. Never derived by a multiplier.
  brackets: Record<StateFilingStatus, BracketDef[]>;
  taxTable?: { below: number; rowWidth: number };   // states that require a tax table
  standardDeduction: StandardDeductionRule | null;  // null when the state has none
  personalExemption: ExemptionRule | null;          // deduction or credit, with phase-out
  additions: ModificationRule[];
  subtractions: ModificationRule[];                 // incl. retirement and Social Security
  credits: CreditRule[];                            // each marked refundable or not
  surtaxes: SurtaxRule[];
  filingThreshold: FilingThresholdRule;
  source: string;                                   // URL the figures were read from
}
export const CA: Record<TaxYear, StateYearRules> = { 2024: {...}, 2025: {...}, 2026: {...} };
```

Rules that are plain amounts go in data. Rules with their own logic (a recapture worksheet, a phase-out table, a credit with its own schedule) are functions in the state's module. Do not force every state into one shape.

### Engine changes

1. **Year.** `calculateStateReturnsAndUnifiedSummary` picks rules by `state.year`. A missing year must be an explicit "not supported for this year" result, never a silent fallback to another year.
2. **Filing status.** States have their own statuses (combined-separate filing on one return, HOH that uses the single schedule, QSS). Map the federal status through each state's own rule.
3. **Starting point.** Use the real federal figure from the federal calculation: AGI, or federal taxable income including the itemized, QBI and Schedule 1-A deductions actually taken.
4. **Deductions and exemptions.** Remove the standard deductions that do not exist (NJ, OH, MI, IL, IN, UT, WV) and delete `STATE_PERSONAL_EXEMPTION`. Each state's module says what it has.
5. **Refundable credits.** Compute tax, subtract nonrefundable credits down to zero, then apply refundable credits and payments, which can produce a refund. Today everything sits inside one `Math.max(0, …)`.
6. **Withholding and payments.** State withholding from every document that carries it (W-2, 1099-R, 1099-G, 1099-NEC, W-2G), estimated payments and prior-year overpayment applied.
7. **Massachusetts.** Income over the surtax threshold is taxed at 13% (a 9% top bracket plus a separate 4% surtax). Fix when MA's module is written.

Done when: all existing tests pass or are corrected with a sourced expected value; one pilot state (use Pennsylvania: flat rate, no standard deduction) is fully moved to the new model for all three years; the old table is gone or reduced to states not yet migrated, with a clear marker.

## WP-S1 to S4: Per-state packages

Read [state_module_guide.md](./state_module_guide.md) first: the module shape, where each kind of rule goes, the case paths and the exact files a state session touches. One recipe, repeated for each of the 43 income-tax jurisdictions. Batches are ordered by number of filers. Within a session, finish a state completely before starting the next.

For each state, for each of 2024, 2025 and 2026:

1. Open the resident return and its instruction booklet for that year. Read `coverage/states/XX.json` beside it.
2. Write the state module: schedules for every filing status as published, the tax table rule if the state requires one, standard deduction, exemptions, filing threshold.
3. Work down the resident form line by line. Every line maps to an entry in one of the 25 categories. Implement in this order: `starting_point`, `additions_subtractions`, `retirement_income`, `itemized_deductions`, `capital_gains`, `surtaxes_amt_recapture`, `business_income`, `eitc`, `child_dependent_credits`, `property_rent_credits`, `education_529`, `other_credits`, `other_lines`, `withholding_payments`.
4. Replace generic passthrough panels (the shared `src/state-panel-catalog.ts` entries) with panels in the state module, asking for the underlying facts (for example pension amount and payer type, not "subtraction amount"). A credit that needs facts the app does not collect needs new inputs, not a typed total.
5. Cases from the booklet's examples and tax table rows, written as you implement each rule.
6. Update every entry in the state's file. Leave `part_year`, `nonresident_sourcing`, `credit_other_states`, `reciprocity`, `local_income_taxes`, `payroll_contributions` and `return_output` for their own packages.
7. With the resident logic finished, do the two steps under "After a jurisdiction's logic is complete": add and run every public official test scenario and worked example, then fill in the state's row in the form approval document.
8. Run `npm run coverage` and read the state's section of `docs/coverage_test_cases.md`. Any implemented entry with no case needs one before the state is done.

The same two closing steps apply to the federal return (after F8, when the return is complete enough to run the IRS's published test scenarios), to each local regime (L1 to L3), and again to each state after M2 for its nonresident and part-year examples.

Size of the work, from the registry (open entries across all states):

| Category | Open | Note |
| --- | --- | --- |
| rates_brackets, standard_deduction, personal_exemptions | 40, 39, 35 | Mostly year data and per-status schedules |
| starting_point, withholding_payments | 43, 43 | Mostly closed by S0, confirmed per state |
| additions_subtractions | 54 | 42 are passthrough panels |
| retirement_income | 76 | Largest single gap; nothing is computed today |
| itemized_deductions | 35 | |
| eitc, child_dependent_credits | 33, 46 | Need the F1 dependent list |
| other_credits, other_lines | 64, 47 | Long tail; read each state's credit schedule |
| property_rent_credits, education_529 | 36, 32 | |
| capital_gains, surtaxes_amt_recapture, business_income | 28, 23, 45 | |

Known individual errors to fix on the way (confirm each against the source first): Colorado 2024 rate and EITC percentage, California 2025 bracket thresholds, North Dakota, Nebraska and California brackets that are 2023 values, DC taxing nonresident wages, Washington's additional rate on capital gains over $1 million. Added 2026-12-18 from WP-F8: California does not follow the federal HSA rules, and Form 8889 now puts taxable HSA distributions on Schedule 1 line 8f, so check whether `src/state-rules/ca.ts` must take them out (it adjusts the HSA deduction and employer contributions today), and whether another state needs the same.

## Multi-state (WP-M1, M2)

### WP-M1: Residency inputs and part-year returns

Entries: all 43 `part_year`, plus `filing_status_requirements` where residency is the open part.

- `TaxAppState` has one `residentState` and no dates. Add residency periods (state, locality, from, to) and a way to assign each income item to a period or a state.
- Each state uses one of a few methods: tax on all income multiplied by a state-source ratio, proration of deductions and exemptions, or a separate part-year schedule. Read each state's part-year or nonresident form and record the method in its module.

### WP-M2: Nonresident returns, other-state credit, reciprocity

Entries: `nonresident_sourcing` (43 open), `credit_other_states` (43), `reciprocity` (16).

- Nonresident returns with each state's proration method, and sourcing rules by income type (wages by work location, business income, rental property, and the convenience-of-the-employer rule where a state has one).
- Credit for tax paid to other states on each state's own schedule: the limit is usually the lower of the tax paid and the home state's tax on the same income. A few states give the credit in the other direction.
- Reciprocity applies to wages only. Arizona's arrangement with CA, IN, OR and VA is a credit rule, not wage reciprocity: remove it from `reciprocalWith` and implement it as a credit. Check every pair in the table against both states' published lists.

## Local taxes (WP-L1 to L3)

All 27 regimes in `coverage/local/universe.json` are open. All depend on the resident and work locality from M1.

### WP-L1: Framework, NYC, Yonkers, Maryland

- A local return type alongside state returns, with its own tax, withholding, and refund or balance due. Today most local tax is copied from W-2 Box 19, which cannot produce either.
- NYC and Yonkers: decide residency from the residency inputs, not from the W-2 locality name. Add NYC credits, the Yonkers nonresident earnings tax, MCTMT on self-employment and the NYC Unincorporated Business Tax.
- Maryland: a rate per county and Baltimore City per year, and the special nonresident rate. The flat 3.2% is wrong for 10 of 24 jurisdictions in 2026.

### WP-L2: Rate-table localities

Pennsylvania (Act 32 earned income tax, Philadelphia wage and school income taxes, Local Services Tax), Ohio (municipal and school district), Indiana (92 counties), Kentucky (occupational taxes), Michigan (cities).

- These need a lookup from address or locality to rate, by year. Pennsylvania and Ohio have thousands of jurisdictions and publish official rate data. Store the tables as data files loaded on demand, not in the engine module, and record the source and date of each table.
- Resident and work-location rates differ, with credits between them. Read each regime's rule.

### WP-L3: Remaining regimes

Missouri (Kansas City, St. Louis), Delaware (Wilmington), Alabama occupational taxes, Iowa surtaxes, Kansas intangibles tax, Oregon (Metro SHS, Multnomah PFA, transit district self-employment taxes, Portland business and arts taxes), Colorado occupational privilege taxes, West Virginia city service fees.

Several official pages would not open during the audit (Kansas City, St. Louis, the Michigan city list). Entries for those are unverified.

## WP-P1: State payroll contributions

Seven states have open `payroll_contributions` entries (disability, paid family leave and similar amounts withheld on the W-2). Implement the annual maximum per employer and the credit for excess withholding across two or more employers, and the federal Schedule A treatment where it applies.

## Federal situational (WP-F7, F8, F9)

About 300 open entries. Order by how many filers each reaches.

- **WP-F7:** the remaining lines of Form 1040 and Schedules 1, 1-A, 2 and 3 (about 180 entries; 44 are passthrough fields that need real inputs). Merged in two parts; 74 entries stay open, and each waits for WP-F8 or decision D3.
- **WP-F8:** supporting forms that ordinary filers meet: 8889, 8962 (premium tax credit, which needs Form 1095-A input), 1116 (simple foreign tax credit), 5329, 8606, 8582 and Schedule E rentals, 4562 depreciation, 8829 home office, 5695, 8936, 2210 underpayment penalty, 8615, 8814, Schedule H, Schedule F, Schedule R, 1040-ES, 4868, 1040-X, 8379, 8888, 9465. One form per commit. Added 2026-12-10 from the first part of WP-F7, because open Form 1040 and Schedule 1 lines wait for them and no package named them: Forms 4797, 4684 (disaster losses), 982, 172 (net operating loss), 461, 2106, 7206, 8815, 4972 and 8853 Section C (long-term care contracts; Part II and Section B are built since ad63edd), Schedule J, the Schedule D lines with no inputs, the earned income credit for ministers and church employees (Schedule SE itself is built since ad63edd). (Line 1h: the Form 1099-R corrective distributions, codes 8, B and P, are built in the seventh part.) Added 2026-12-25 from them: 2026 employer contributions to a Trump account over $2,500 (W-2 box 12 code TA) belong on line 1h by the 2026 draft instructions and are not added; and on a part-year or other-state credit calculation, Arkansas and Mississippi divide their retirement line by federal lines 4b and 5b, which no longer have a corrective distribution in them. Added 2026-12-18 from the second part of WP-F7, which did not reach them or left them open: Schedule 1 line 1 (the Pub. 525 refiguring of a state tax refund when last year had alternative minimum tax, unused credits or the 0% capital gain rate), Schedule 1 line 16 (a return saved with the older single amount is not limited, the defined benefit deduction is typed, and the worksheet is one for each person, not one for each plan), Schedule 1 line 17 (Form 7206 with the long-term care premium limits by age and more than one source of self-employment income), the General Rule of Pub. 939 for Form 1040 line 5b, the year-by-year adoption credit carryforward on Schedule 3 line 6c, and IRC 152(f)(6)(C), which keeps a kidnapped child who was a qualifying relative as one. Added 2026-12-25 from the fifth part, which reported these and did not fix them (all since fixed). Added 2026-12-25 from the sixth part: federal Schedule 1 line 8p (Form 461) moves the state income of every state that starts from federal AGI, and no state module replaces it with the state's own limit (California FTB 3461 and Kentucky Form 461-K are known; check every other state), while AR, MS, NJ and PA, which start from their own income, do not limit the loss at all; the federal deduction on line 8a stays in the income of the same states, and only some modules have a typed line to add it back or to enter the state's own loss (GA, IA, ID, KY, NC, NE, NM and others): check every state's resident return (line 8a done 2026-12-26 for every state; line 8p is still to check). (The part-year and nonresident split has had rows for lines 8a and 8p since 2026-12-26; the states' own loss carryovers and loss limits are still to build.) Left from the ninth part (2026-12-26): the state loss forms themselves (FTB 3805V, Alabama NOL-85A and the others) stay typed; Iowa adds back only losses whose year is entered on Form 172, and a typed line 8a gets a note; the Nebraska earned income credit still asks whether a net operating loss disqualifies it, though line 8a is known. Left from the tenth part (2026-12-26, found and not fixed): (6) gambling winnings on Schedule C or E do not raise the federal limit on losses; (7) Arkansas adopts section 108 as of January 1, 2019, so main home debt left out on Form 982 line 1e may be taxable there; (8) Ohio bars the deduction of prior years' depreciation add-backs in a year with a loss carryforward, and the typed deduction is not checked; (9) the Virginia conformity items for 2026 (section 179 over $1,280,000, the cannabis deduction) are typed. Found in the eleventh part and not fixed: (11) Colorado adds back a federal loss not allocated to Colorado only when it is typed; (12) Detroit Form 5118 line 28 adds the federal loss back only when it is typed; items (10), (13) and (14) are fixed in the twelfth part (merged, e8c5bcf). Items (15) to (19), found in the twelfth part, are fixed in the thirteenth part (merged, b76e7d3): alimony by agreement, Mississippi line 54, New Jersey small business stock gain and section 1045, the 2026 Missouri instructions, and the spouse's student loan interest in Arkansas and Pennsylvania. Found in the thirteenth part and not fixed (2026-12-28; read in the code and not run, except where it says so): items (20) to (26) are fixed in the fourteenth part (merged, 10b4d14). It adds `src/tests/test-inputs-entered-in-two-forms.ts`, which enters the same facts as the older single amount and as the newer rows or form, for 44 pairs of inputs, and fails when a state or local result differs; the pairs it cannot compare and the differences a state's own rule makes are listed there with the reason. `node dist/tests/test-inputs-entered-in-two-forms.js --all` compares every year, status and residency. A new input that replaces an older one needs a pair there. What it changed: Alabama and Detroit moving expenses; New Jersey self-employed health insurance (it already used the figured deduction; a field was added for a child who is not a dependent) and the typed early withdrawal penalty; Missouri lines 9 and 10 for 2024 and 2025; California and New York alimony under later agreements (Hawaii follows the federal rule); Idaho Form 43 line 22; Oregon's federal tax subtraction (the premium tax credit and its repayment); educator expenses by person in California, Idaho, Montana and Detroit; typed dependent counts in California, New York and the Portland arts tax; rental properties in several states; Forms 1099-NEC with no business entered in St. Louis, Portland, Ohio cities, New York City and New Mexico; and small readers in Georgia, Oklahoma, South Carolina and Wisconsin. Found in the fourteenth part and not fixed (2026-12-28; read in the code and the instructions, not run): (27) Oregon's federal tax subtraction worksheet line 4 also takes the income tax recaptures on Schedule 2 lines 16 and 17 (2024 also line 10), and the app takes only line 8; (28) New York Form IT-203 line 18: the instructions multiply federal alimony paid by line 17 of the New York State column over the Federal column, and the app divides it like the other adjustments; (29) California Form 540NR column E: the same for federal alimony paid, which uses the California ratio; (30) Idaho Form 43 line 21 leaves out Schedule 1 lines 23 and 24f; (31, run) the older state table, used for Massachusetts and for the states with no income tax, does not take off the expenses typed against a Form 1099-NEC with no business, and does not count typed dependents (Massachusetts waits for A1; the others owe nothing, only the income shown is too high); (32) a farm total typed as one amount is divided between states before the shared typed business expenses are taken off it; (33) Alabama and Detroit may limit moving expenses by the place of the new job, which the app does not ask. Added 2026-12-25 from Form 982: only California is checked for conformity (Schedule CA line 8c adds back main home debt excluded federally). Every other state that starts from federal AGI follows the federal exclusion; check which ones tax main home debt or have their own Form 982 (their conformity dates differ), and whether PA, NJ and other states with their own income classes tax canceled debt the way the federal line 8c, C, E or F amount reaches them. Added 2026-12-25 from Form 4972: CT, GA, IA, IL, KY, NM, SC, UT, VA, WI and WV have a typed lump-sum line or mark that the federal form does not fill (read what each adds first: the amount, the ordinary part or its own form, such as Kentucky 4972-K and SC4972), other states that start from federal AGI may tax a lump sum and have no line in the app, and AL, MO and OR deduct federal tax, so check whether their federal tax includes the Form 4972 part. Added 2026-12-25 from Form 2106 (checked by running every state with and without 3,000 of each): AL, AR, MA, MS, NJ and PA do not get Schedule 1 line 12 (read whether each allows it, Arkansas has a military reserve line). Left on Montana Form WMRE: the app does not ask whether the filer materially participates in the business (passive income does not count, ARM 42.15.1501). One form for a joint return is right (its instructions: "complete only one form"). The fault the sixth part reported in the states' self-employed health insurance deduction (they read the typed premium, not the deduction limited to net profit) is fixed in the seventh part.
- **WP-F8 part 15** (started 2026-12-28, branch `claude/federal-f8o-state-items-and-missing-forms-4ff877`, not merged yet). One commit for each item.
  - State items. [x] A1: items (27), (28), (29), (30) and (32) above. Idaho Form 43 line 25 also takes the other deductions (Schedule 1 lines 12 and 24), which were on line 23; a typed farm total also comes after the typed expenses in the St. Louis, Portland, Philadelphia and New York City taxes. [x] A2: canceled debt. A question on each canceled debt says why a student loan was canceled. Changed: Arkansas, Illinois, Indiana, Maryland, Michigan (homestead credit), Minnesota, Mississippi, New Jersey, New Mexico (rebate income), New York, North Carolina and Wisconsin; the other states follow the federal rule, with one case for each year. Readings: B75. [ ] A3: lump-sum distributions. [ ] A4: employee business expenses. [x] A5: Montana Form WMRE asks whether the filer materially participates in the business and the farm (not answered: counted, with a note).
  - Forms. [x] B1: earned income credit of ministers and church employees (housing allowance counted, amounts exempt from self-employment tax not counted), Schedule D lines 4, 5, 11 and 12 from other forms, section 1202 stock on the 28% worksheet and in the AMT, Form 8853 Section C. [ ] B2: Form 1040-ES. [ ] B3: Form 4868. [ ] B4: Form 1040-X. [ ] B5: Form 8379. [ ] B6: direct deposit and Form 8888. [ ] B7: Form 9465.
  - Found in this part and not fixed: (a) Michigan household resources (MI-1040CR line 20) leave out Schedule 1 lines 8e to 8v, which are in federal AGI.
- **WP-F9:** rare forms. See decision D3. Do not start without the owner's answer.

## Output (WP-O2, O3)

Every state `return_output` entry (43) and the four `FED.output.*` entries are open. A correct calculation is not a return until it is on an acceptable form.

### WP-O2: Printable federal return

- Fill the official IRS PDFs (Form 1040 and each schedule and form the return needs) for the tax year, in the browser. This needs a PDF library; the project has no bundler, so vendor one ES module build and load it only on the print step.
- Map every computed line to its form field. Attach only the schedules the return requires, in attachment sequence order.
- Signature lines, refund direct deposit fields (which means collecting bank details; keep them in the browser only), payment voucher 1040-V, and the mailing address by state.
- A return the engine cannot fully compute must not be printable as if complete. Use the registry: if the return touches a rule that is not `implemented`, say so to the user.

### WP-O3: Printable state and local returns

Per state, after its S package: read the state's row in [form_approval_requirements.md](./form_approval_requirements.md) (decision D2), then fill its official PDF, including the nonresident and part-year forms from M1 and M2 and the local returns from L1 to L3.

## What "done" means for the whole plan

- `npm run coverage` reports no open entries, or only entries the owner has explicitly accepted under D1 to D4.
- Every entry has `verified` set.
- `--strict-cases` is on in `npm test` and passes: every implemented entry is covered by at least one case, for every year it claims.
- `docs/coverage_test_cases.md` shows cases for the federal return, every income-tax state and every local regime, and its list of entries covered only by hand calculations has been read by the owner.
- `npm run coverage:branches` has been run and each uncovered branch is either given a case or explained.
- Every row of [form_approval_requirements.md](./form_approval_requirements.md) is filled in.
- The matrix shows all 43 income-tax jurisdictions fully covered for each supported year.
- Adding tax year 2027 to `SUPPORTED_TAX_YEARS` fails validation for every year-sensitive entry until its figures are added. That is the intended behaviour, and the yearly update is: add the year, read each authority's new figures, add the data, update `byYear`.
