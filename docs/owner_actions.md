# Owner Actions

Work that only the owner can do: things a Claude session cannot do, or must not do without the owner. Sessions add a row here when they hit such a step, and move it to "Done" when the owner has finished it. Last updated 2026-12-04.

Each item says what to do, why a session cannot, and what it unblocks.

## 1. Blocking work now

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| A1 | Save the Massachusetts documents into `sources/MA/` in this repository (create the folder): the Form 1 instruction booklet and Schedules B, D, X, Y, HC and CB, for tax years 2024 and 2025, as PDFs from mass.gov. Add any 2026 versions that exist. | mass.gov returns HTTP 403 to automated downloads. | The Massachusetts state module. Until then the engine taxes Massachusetts income over $1,053,750 at 13% instead of 9%. Massachusetts is scheduled last. |
| A2 | Save the Michigan documents into `sources/MI/`, as PDFs from michigan.gov: the MI-1040 instruction booklets for 2024 and 2025, and the Schedule NR forms for 2024 and 2025. | michigan.gov returned HTTP 403 to automated downloads on 2026-12-02 and again on 2026-12-03. | The Michigan part-year return, nonresident return and credit for tax paid to other states. Until then Michigan part-year filers see "Part-year return not figured yet" and nonresidents get the old approximation. |
| A3 | Save the Kentucky documents into `sources/KY/`, as PDFs from revenue.ky.gov: the 2025 Form 740-NP form and instructions packet (including page 4), the 2025 Form 740 instructions packet, and the 2024 Form 740-NP packet (including page 4). | revenue.ky.gov returned HTTP 403 to automated downloads on 2026-12-03, including for the 2024 packet that opened a day earlier. | The Kentucky part-year return, nonresident return and credit for tax paid to other states. Until then Kentucky part-year filers see "Part-year return not figured yet" and nonresidents get the old approximation. |
| A4 | Save three web pages as PDFs: into `sources/LA/`, the Louisiana Department of Revenue page that gives the day threshold for nonresident employees' Louisiana wages (payroll sources report 25 days, 30 from 2026); into `sources/NE/`, the Nebraska Department of Revenue "Conversion Chart" for Schedule II, which names the line of each other state's return to use; into `sources/WV/`, the West Virginia Tax Division web list of states that the Schedule E instructions point to (a session searched for it and found only the 2023 printed list). | None of the pages could be read or found by an automated fetch on 2026-12-04. | Louisiana: the day threshold on the nonresident return, which is not applied today. Nebraska: certainty about which income and tax of the other state go on Schedule II lines 2 and 5. West Virginia: certainty about which states' taxes qualify for the Schedule E credit. None of them blocks other work. |

Optional, not blocking: the 2024 Colorado form DR 0104PN downloaded damaged, so a session read the copy inside the 2024 booklet instead. To have the form itself on file, save https://tax.colorado.gov/sites/default/files/documents/DR0104PN_2024.pdf into `sources/CO/`.

## 2. Decisions

| # | Decision | Default if you say nothing | What it unblocks |
| --- | --- | --- | --- |
| B1 | Some federal rules are marked `implemented` although a few rare inputs are missing (Form 4563, Puerto Rico income, qualified conservation contributions, the SALT cap precedent). Should they go back to `partial`? | They stay `implemented`, with the missing input named in the entry. | An honest count of finished federal rules. |
| B2 | Rare forms (for example Form 1040-NR, 8621, 3520, 8990, 6781): implement them, or detect the situation and tell the user the app cannot prepare their return? This is decision D3 in [implementation_plan.md](./implementation_plan.md). | Nothing is built. WP-F9 does not start. | WP-F9. |
| B3 | Part-year returns split income that nobody assigned to a state by days of residence in each state. This is a session's own default, not a rule read from every state. Is it acceptable as the default? Evidence from the 21 states done so far: about seven have a rule that matches a days split for at least some income (for example South Carolina interest and dividends, North Carolina partnership income); the rest tax income "received or earned while a resident", so for them a days split is an approximation the user must correct by assigning items. | It stays, and each return names the items split this way. | Confidence in the part-year returns of all states, which build on this split. |
| B4 | Confirm a departure from an official example. The Connecticut CT-1040NR/PY instructions print $1,441 as the tax on $40,000 for a single filer. A session found that this matches the rates from before 2024 and that the 2025 tax table shows $1,191, so the test case expects $1,191. Open the 2025 Connecticut tax table and check the row. | The case keeps the table value. | Trust in the Connecticut part-year cases. |
| B5 | The branch `feature/efile-api` (your commit 5559dd2 of 2026-11-16, in the folder `actually_free_taxes_com_feature-efile-api`) adds a direct e-file API layer and is not merged. It predates the audit, and the plan's decision D1 says not to build transmission. Merge it, keep it aside, or delete it? | It stays unmerged and untouched. | Nothing in the plan depends on it. |
| B6 | Confirm a reading of Nebraska Schedule III. Line 1 says to report income "as stated on the federal return", and a session followed that literally, so resident-period income that Nebraska exempts (US bond interest, Social Security) stays in the Nebraska share of a part-year return. That may overstate Nebraska tax. Check with the Nebraska Department of Revenue or against commercial software. Update of 2026-12-04: the 2025 and 2026 forms still use the same words, so the reading stays; one part changed because the booklet states it: resident-period income that another state taxed is now left out of line 1. | The literal reading stays. | Trust in Nebraska part-year returns for filers with exempt income. |
| B7 | Two rounding rules the state instructions do not give, chosen by a session: the Oklahoma Form 511-NR line 17 percentage (kept to 0.01%) and the Mississippi Form 80-205 line 13c ratio. Confirm with each state if you want certainty. | The session's choices stay. | Cent-level accuracy of Oklahoma and Mississippi part-year returns. |
| B8 | Washington part-year returns: a capital gain with no sale date that the user has not assigned to a period is counted in full as a Washington gain, with a note on the return. This never understates the tax but can overstate it. Is that acceptable? | It stays. | Washington part-year returns for filers who do not enter sale dates. |
| B9 | Two more official examples disagree with the authority's own rule or table, and the cases follow the rule or table: the DC 2024 booklet prints a ratio of 0.1945 (a 365-day year in a leap year; the rule gives 0.1940, and both round to the same $123), and Maine's 2025 Schedule NR guidance prints a tax of 5,626 where Maine's tax table gives 5,623. West Virginia's instructions and form also disagree on which lines Schedule A line 26 adds; the form was followed. Confirm if you want certainty. | The cases keep the table, rule and form values. | Trust in the DC, Maine and West Virginia part-year cases. |
| B10 | Three readings a session made for Montana and North Dakota. Montana's Form 2 instructions give a nonresident example ("Marla") that disagrees with the form itself, and the cases follow the form. For a Montana part-year resident, Schedule III line 3 is taken from Schedule II line 16, as the form prints it. For a North Dakota part-year resident, Schedule ND-1CR line 1b is read as the income the other state taxed. Confirm with each state or against commercial software if you want certainty. | The session's readings stay, and the cases keep the form values. | Trust in the Montana nonresident return and in the Montana and North Dakota other-state credits. |
| B11 | Readings a session made for Maryland, Virginia, DC and New Jersey. Maryland: the Form 505NR instructions say "Line 29" for line 12 but the form says line 28, and the form was followed; Form 502CR line 2 uses the other state's income as that state's own return defines it. Virginia: Schedule OSC line 3 uses the other state's income as the app figures it, not its taxable income after deductions. DC: Calculation K line d is rounded to 4 places (the form gives no rounding), and a part-year credit is not prorated again by days. New Jersey: interest and dividends count in NJ-1040NR column B only when the user assigns them to New Jersey, and line 41 is not capped at 100%, following the instructions' 125% example. Confirm with each authority or against commercial software if you want certainty. | The session's readings stay. | Trust in the nonresident returns and other-state credits of these four jurisdictions. |
| B12 | Readings a session made for the other-state credits of Hawaii, New Mexico, Rhode Island, Vermont and Delaware. Hawaii: the Schedule CR worksheet's "out-of-state income" counts only states that actually taxed the income, which is narrower than the form's wording and gives a smaller credit. New Mexico: when the other state reports taxable income for the whole year, it is scaled by that state's share of income. Rhode Island: the Schedule II ratio is rounded to four places, and with several states the per-state credits are added up (Forms RI-1040MU and RI-1040NR-MU were not read). Vermont: the Schedule IN-117 line 19 ratio is not rounded, and for part-year residents the other state's tax on line 20 is reduced in proportion to the income on line 9. Delaware: the worksheet ratios use four places. Confirm with each state or against commercial software if you want certainty. | The session's readings stay. | Trust in the other-state credits of these five states. |
| B13 | Readings a session made for Alabama and Mississippi. Alabama: Form 40NR line 10 has no printed rounding rule, so the session followed the script inside the Department's fillable form (two decimals of a percent, each prorated amount to whole dollars); a part-year resident gets the other-state credit only when all of the other state's income fell in the Alabama residence period; Schedule OC line A3 is kept to four places; in column C, IRA deductions are prorated by the Alabama share of earned income while the 529, firefighter, ABLE and moving deductions are taken in full. Mississippi: a state counts for the Form 80-160 credit only if it holds income received while a Mississippi resident, and line 5 keeps four places of the ratio. The 2025 Mississippi instructions still give no rounding rule for Form 80-205 line 13c (see B7). Confirm with each state or against commercial software if you want certainty. | The session's readings stay. | Trust in the Alabama nonresident return and in the Alabama and Mississippi other-state credits. |
| B14 | Readings a session made for the local taxes of New York and Maryland. New York Form IT-360.1: columns B and C take the income of the city residence periods as the residency inputs assign it, and the New York modifications are split by days; a month counts as a full month of residence when more than half its days fall in the period; part-year income ratios are capped at 1. Form IT-270: investment income is read as Form 1040 lines 2a, 2b, 3b and 7 only. A person who is not a city resident but had New York City tax withheld gets a zero-tax city return that refunds the withholding. Yonkers: the worksheet lines for credits the app does not figure (c, f, g, i, k) are left out, and Yonkers withholding is claimed on the resident return when the filer was ever a Yonkers resident. Unincorporated Business Tax: all of one owner's Schedule C businesses are treated as one business on Form NYC-202S, gross income for the $95,000 test is Schedule C lines 3 and 6 plus other business income, and amounts are in whole dollars. Form IT-219 Worksheet B: line 5 is rounded to three places and line 10 is used unrounded. Maryland: W-2 box 17 stays on the State return and box 19 goes to the county return; the 2026 county rates come from the Comptroller's withholding memo; Form 502CR Part A line 15 leaves out the other state's local taxes. Confirm with each authority or against commercial software if you want certainty. | The session's readings stay. | Trust in the New York City, Yonkers, MCTMT, Unincorporated Business Tax and Maryland county returns. |

## 3. Applications to tax authorities

A session can read each authority's rules and record them, but it cannot register a business, sign an agreement or send a letter of intent. These steps decide whether a printed or e-filed return is accepted. None of them blocks the coding work; they block publishing with confidence.

The full rule, source and date for each state are in [form_approval_requirements.md](./form_approval_requirements.md). Of the 42 jurisdictions recorded so far, 36 require approval, 5 are unclear (Arkansas, Georgia, Idaho, Louisiana, Maine) and Washington needs none. Rows for the IRS, Massachusetts and the local tax regimes are not filled in yet.

| State | Approval needed | First step | Timing noted on the state's site |
| --- | --- | --- | --- |
| AL | yes | Register in SAVI and submit a Letter of Intent (paper) | 2026-2027 form year closed; reopens about late July 2027 |
| AR | unclear | Ask the Individual Income Tax Section whether a printed AR1000F needs a Software ID or approval |  |
| AZ | yes | Email the Letter of Intent and the Forms Supported spreadsheet | |
| CA | yes | Apply to the FTB Substitute Forms Program | |
| CO | yes | Register as a substitute form developer and submit filled test copies | |
| CT | yes | Complete the DRS Software Developers Registration Form (needs an NACTP vendor code) |  |
| DC | yes | Submit the New Tax Software Developer Participation Form, then the annual Letter of Intent | Closed for processing year 2027 (deadline was October 15, 2026); from next year the deadline is August 31 |
| DE | yes | Email for the Letter of Intent, then submit samples of each form | At the start of the design year |
| GA | unclear | Ask the Department of Revenue how a software provider is approved for Form 500 | |
| HI | yes | Submit Form EF-6 with Publication EF-4, then test the forms with Form QA-1 | Before the filing season |
| IA | yes | Register on iowaforms.gov for substitute forms and barcode approval | Every year |
| ID | unclear | Ask the Substitute Forms Help Desk whether printed software forms need approval |  |
| IL | yes | Submit Form IL-8633-SF each year | Accepted from September 1 |
| IN | yes | Register on the MeF Vendor Portal and submit the annual Letter of Intent | |
| KS | yes | Ask the Department of Revenue how to join the approved software vendor list |  |
| KY | yes | Complete the Kentucky Letter of Intent on the State Exchange System | |
| LA | unclear | Ask the Department of Revenue how a vendor joins the Approved Software Vendors list | |
| MD | yes | Submit a signed Income Tax Letter of Intent, then sample forms | Letter of Intent by October 31 |
| ME | unclear | Ask the e-file unit for the 2-D barcode specifications and whether a filled official Form 1040ME is accepted |  |
| MI | yes | File Form 4430 | Tax year 2026 letters no longer accepted; next is tax year 2027 |
| MN | yes | Submit a Letter of Intent through Software Provider e-Services | |
| MO | yes | Register once with Form 4349, then submit Form 5529 each year | |
| MS | yes | Call the Department to become an approved provider and submit each printed form for review | Each tax year |
| MT | yes | Ask the Department of Revenue how a new vendor gets its Form 2 tested and listed |  |
| NC | yes | Request State Exchange System access and submit a Letter of Intent | |
| ND | yes | Send each year's generated forms to the Office of State Tax Commissioner for approval | Every year |
| NE | yes | Submit the MeF Income Tax Letter of Intent, which also covers substitute forms |  |
| NJ | yes | Email Data Systems for the paper-form specifications | |
| NM | yes | Submit the annual Letter of Intent and non-disclosure agreement | When the Department announces it |
| NY | yes | Get a vendor code, then file Form TR-376-IT | |
| OH | yes | Ask for State Exchange System access to the specifications | |
| OK | yes | Send the Letter of Intent to the e-file developers address | |
| OR | yes | Email for the annual Letter of Intent and developer handbook | |
| PA | yes | Sign agreement DAD-89 and email proposed forms | |
| RI | yes | Complete the MeF and Substitute Paper Income Tax Letter of Intent and register as a forms vendor | Suggested by November 16, 2026 |
| SC | yes | Email the Letter of Intent | 2026 season deadline was August 17, 2026 |
| UT | yes | Submit each substitute form as a PDF with a TC-99 cover sheet |  |
| VA | yes | Submit the Software Provider Letter of Intent | |
| VT | yes | Send the Request for Participation (needs a 4-digit NACTP ID) | Every year |
| WA | no | Nothing to approve: the user files on the state's My DOR site using the app's worksheet. Transmitting from software would need coordination with the Department of Revenue |  |
| WI | yes | Ask for a vendor identification number, then submit the barcoded Form 1 set | |
| WV | yes | Register on the MVP site and submit the Letter of Intent | Between September 4 and October 31 |

Related items:

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| C1 | Decide whether to pursue real e-file. It needs an authorized IRS e-file provider (EFIN and ETIN) and IRS software testing. This is decision D1 in the plan. | It is a business registration in the owner's name. | Electronic filing. Without it the app produces printable returns only. |
| C2 | Where you register with a state, pass the test scenarios it releases to a session by saving them into `sources/XX/`. Twenty-three jurisdictions release test scenarios only to registered developers (AL, CA, CT, DC, DE, HI, IA, IN, KY, MI, MN, NC, ND, NE, NJ, NM, NY, OH, OK, PA, VA, VT, WV) and Oregon sends them on request. | The material sits behind a registration or an email request. | Official test cases for those states. Georgia, Idaho, Nebraska, Utah and Washington currently have no official case at all. |

## 4. Steps that need you at the desktop

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| D1 | Approve a browser check of the app's screens, or look at them yourself. No state screen has been viewed in a browser. Added 2026-12-04: the city or county select under Primary State, the locality select on each residency period, and the four New York local panels (New York City, Yonkers nonresident, MCTMT, Unincorporated Business Tax) are also unchecked. | Opening the preview asks for an approval that only shows on the desktop app. A session that asked for it earlier stalled for two days. | Confidence that the new state panels display and accept input. |
| D2 | Say when to push. All work since the audit is in local commits on `master` only. | Sessions never push unless asked. | A backup on GitHub and the published site. |

## Done

Nothing yet.
