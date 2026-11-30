# Owner Actions

Work that only the owner can do: things a Claude session cannot do, or must not do without the owner. Sessions add a row here when they hit such a step, and move it to "Done" when the owner has finished it. Last updated 2026-11-30.

Each item says what to do, why a session cannot, and what it unblocks.

## 1. Blocking work now

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| A1 | Save the Massachusetts documents into `sources/MA/` in this repository (create the folder): the Form 1 instruction booklet and Schedules B, D, X, Y, HC and CB, for tax years 2024 and 2025, as PDFs from mass.gov. Add any 2026 versions that exist. | mass.gov returns HTTP 403 to automated downloads. | The Massachusetts state module. Until then the engine taxes Massachusetts income over $1,053,750 at 13% instead of 9%. Massachusetts is scheduled last. |

## 2. Decisions

| # | Decision | Default if you say nothing | What it unblocks |
| --- | --- | --- | --- |
| B1 | Some federal rules are marked `implemented` although a few rare inputs are missing (Form 4563, Puerto Rico income, qualified conservation contributions, the SALT cap precedent). Should they go back to `partial`? | They stay `implemented`, with the missing input named in the entry. | An honest count of finished federal rules. |
| B2 | Rare forms (for example Form 1040-NR, 8621, 3520, 8990, 6781): implement them, or detect the situation and tell the user the app cannot prepare their return? This is decision D3 in [implementation_plan.md](./implementation_plan.md). | Nothing is built. WP-F9 does not start. | WP-F9. |

## 3. Applications to tax authorities

A session can read each authority's rules and record them, but it cannot register a business, sign an agreement or send a letter of intent. These steps decide whether a printed or e-filed return is accepted. None of them blocks the coding work; they block publishing with confidence.

The full rule, source and date for each state are in [form_approval_requirements.md](./form_approval_requirements.md). Of the 23 states recorded so far, 21 require approval and 2 are unclear. Rows for the IRS and the remaining states are not filled in yet.

| State | Approval needed | First step | Timing noted on the state's site |
| --- | --- | --- | --- |
| AL | yes | Register in SAVI and submit a Letter of Intent (paper) | 2026-2027 form year closed; reopens about late July 2027 |
| AZ | yes | Email the Letter of Intent and the Forms Supported spreadsheet | |
| CA | yes | Apply to the FTB Substitute Forms Program | |
| CO | yes | Register as a substitute form developer and submit filled test copies | |
| GA | unclear | Ask the Department of Revenue how a software provider is approved for Form 500 | |
| IL | yes | Submit Form IL-8633-SF each year | Accepted from September 1 |
| IN | yes | Register on the MeF Vendor Portal and submit the annual Letter of Intent | |
| KY | yes | Complete the Kentucky Letter of Intent on the State Exchange System | |
| LA | unclear | Ask the Department of Revenue how a vendor joins the Approved Software Vendors list | |
| MD | yes | Submit a signed Income Tax Letter of Intent, then sample forms | Letter of Intent by October 31 |
| MI | yes | File Form 4430 | Tax year 2026 letters no longer accepted; next is tax year 2027 |
| MN | yes | Submit a Letter of Intent through Software Provider e-Services | |
| MO | yes | Register once with Form 4349, then submit Form 5529 each year | |
| NJ | yes | Email Data Systems for the paper-form specifications | |
| NY | yes | Get a vendor code, then file Form TR-376-IT | |
| NC | yes | Request State Exchange System access and submit a Letter of Intent | |
| OH | yes | Ask for State Exchange System access to the specifications | |
| OK | yes | Send the Letter of Intent to the e-file developers address | |
| OR | yes | Email for the annual Letter of Intent and developer handbook | |
| PA | yes | Sign agreement DAD-89 and email proposed forms | |
| SC | yes | Email the Letter of Intent | 2026 season deadline was August 17, 2026 |
| VA | yes | Submit the Software Provider Letter of Intent | |
| WI | yes | Ask for a vendor identification number, then submit the barcoded Form 1 set | |

Related items:

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| C1 | Decide whether to pursue real e-file. It needs an authorized IRS e-file provider (EFIN and ETIN) and IRS software testing. This is decision D1 in the plan. | It is a business registration in the owner's name. | Electronic filing. Without it the app produces printable returns only. |
| C2 | Where you register with a state, pass the test scenarios it releases to a session by saving them into `sources/XX/`. Thirteen states release test scenarios only to registered developers (AL, CA, IN, KY, MI, MN, NJ, NY, NC, OH, OK, PA, VA) and Oregon sends them on request. | The material sits behind a registration or an email request. | Official test cases for those states. Georgia currently has no official case at all. |

## 4. Steps that need you at the desktop

| # | What to do | Why a session cannot | What it unblocks |
| --- | --- | --- | --- |
| D1 | Approve a browser check of the app's screens, or look at them yourself. No state screen has been viewed in a browser. | Opening the preview asks for an approval that only shows on the desktop app. A session that asked for it earlier stalled for two days. | Confidence that the new state panels display and accept input. |
| D2 | Say when to push. All work since the audit is in local commits on `master` only. | Sessions never push unless asked. | A backup on GitHub and the published site. |

## Done

Nothing yet.
