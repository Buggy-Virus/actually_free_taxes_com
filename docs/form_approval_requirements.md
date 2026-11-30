# Form Approval Requirements and Official Test Sources

This file records, for each tax authority, two things the owner needs before publishing printable returns with confidence:

1. Whether the authority accepts a return printed by software, and whether the software publisher must get its forms approved first.
2. Whether the authority publishes test scenarios for software developers, and whether they are open to the public.

It is filled in by hand, one row at a time, by the session that finishes that jurisdiction's tax logic (see [implementation_plan.md](./implementation_plan.md), "After a jurisdiction's logic is complete"). Applying for approval is the owner's step. No session can do it.

## How to fill in a row

- Write only what was read on the authority's own site. Give the URL and the date.
- **Rule:** one sentence on what the authority says about computer-generated or substitute forms.
- **Approval needed:** `yes`, `no`, or `unclear`. Use `unclear` when the site does not say; do not guess.
- **What the owner must do:** the application, contact or deadline, if any.
- **Official test scenarios:** `public` (with the URL in Source), `registration required`, or `none found`. Scenarios that are public go into `coverage/cases/` as test cases.
- `not checked` in the Rule column means nobody has looked yet.

## Federal

| Authority | Name | Rule | Approval needed | What the owner must do | Official test scenarios | Source | Date checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| IRS | Internal Revenue Service | not checked | | | | | |

## States and DC

| Code | Name | Rule | Approval needed | What the owner must do | Official test scenarios | Source | Date checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AL | Alabama | not checked | | | | | |
| AZ | Arizona | not checked | | | | | |
| AR | Arkansas | not checked | | | | | |
| CA | California | not checked | | | | | |
| CO | Colorado | not checked | | | | | |
| CT | Connecticut | not checked | | | | | |
| DE | Delaware | not checked | | | | | |
| DC | District of Columbia | not checked | | | | | |
| GA | Georgia | not checked | | | | | |
| HI | Hawaii | not checked | | | | | |
| ID | Idaho | not checked | | | | | |
| IL | Illinois | not checked | | | | | |
| IN | Indiana | not checked | | | | | |
| IA | Iowa | not checked | | | | | |
| KS | Kansas | not checked | | | | | |
| KY | Kentucky | not checked | | | | | |
| LA | Louisiana | not checked | | | | | |
| ME | Maine | not checked | | | | | |
| MD | Maryland | not checked | | | | | |
| MA | Massachusetts | not checked | | | | | |
| MI | Michigan | Treasury's Software Developer Website for Substitute Forms and Electronic Filing: developers producing Treasury computer-generated forms or tax preparation software file a Letter of Intent (Form 4430), get access to the State Exchange System, submit substitute forms under the Substitute Forms Submissions Manual (only once forms are posted as "Final Drafts"), and must support e-file for every Michigan IIT form in the package; the e-file program accepts only software that passed the IRS and Michigan Assurance Testing System (2025 IIT E-file Preparer Handbook). | yes | File Form 4430 for the tax year with Treasury (MIFormsEfile@michigan.gov). On 2026-11-30 the page said Treasury is no longer accepting TY26/WH27 Letters of Intent, so the next chance is the TY27 cycle. Until approved, a printable return can only be the official fillable MI-1040 and schedules. | registration required (ATS material is posted on the State Exchange System for registered developers; none found on the public site) | https://www.michigan.gov/taxes/efile/software-developer-web-site-for-substitute-forms-and-electronic-filing ; https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Efile-Publications/TY2025/2025-IIT-Preparer-Handbook.pdf | 2026-11-30 |
| MN | Minnesota | not checked | | | | | |
| MS | Mississippi | not checked | | | | | |
| MO | Missouri | not checked | | | | | |
| MT | Montana | not checked | | | | | |
| NE | Nebraska | not checked | | | | | |
| NJ | New Jersey | Division of Taxation, Approved Tax Software page: software vendors are listed as approved to produce the paper NJ-1040, NJ-1040NR, NJ-1041, NJ-1040X and NJ-EZ "only if they have passed testing procedures established by the Division of Taxation and are producing forms that contain all required data fields"; vendors request the specifications, grids, returns and instructions by email to Data Systems. E-file (MeF) needs a Letter of Intent to e-GovServices@treas.nj.gov, after which the Division gives schema access and requires test cases. | yes | Email Data Systems (from the Approved Tax Software page) for the paper-form specifications and pass the Division's testing; for e-file, send a Letter of Intent to e-GovServices@treas.nj.gov (testing open all year except during the IRS cutover). Until approved, a printable return can only be the official fillable NJ-1040. | registration required (paper-form test returns come with the specifications; MeF test cases after the Letter of Intent; none public) | https://www.nj.gov/treasury/taxation/software.shtml ; https://www.nj.gov/treasury/revenue/swdev.shtml | 2026-11-30 |
| NM | New Mexico | not checked | | | | | |
| NY | New York | not checked | | | | | |
| NC | North Carolina | D-401 (2025) pp. 7 and 11: "Any facsimile or substitute tax form must be approved by the Department of Revenue prior to its use. If you use computer-generated returns, the software company is responsible for requesting approval and receiving an assigned identification number"; photocopies are not accepted, and software-generated and web-fill versions of the forms may not be mixed in one return (p. 4). | yes | Before developing substitute NC forms or MeF testing, submit a Letter of Intent: request State Exchange System access by emailing allaboutforms@ncdor.gov (subject "SES LOI Access Request"), complete the LOI from SES and email it to allaboutforms@ncdor.gov; NCDOR publishes the approved software developers. Until then a printable return can only be the NCDOR web-fill D-400 and schedules, filled in. | registration required (MeF ATS through the LOI; the public 2025 VITA Test Booklet holds blank forms only, no scenarios or answers) | https://www.ncdor.gov/2025-d-401-individual-income-tax-instructions/open ; https://www.ncdor.gov/file-pay/efile-resources-taxpayers/resources-software-developers/instructions-submitting-letter-intent ; https://www.ncdor.gov/2025-vita-test-booklet/open | 2026-11-30 |
| ND | North Dakota | not checked | | | | | |
| OH | Ohio | not checked | | | | | |
| OK | Oklahoma | not checked | | | | | |
| OR | Oregon | not checked | | | | | |
| PA | Pennsylvania | Miscellaneous Tax Bulletin 2008-02 (revised May 5, 2025): "The Department requires that substitute tax forms be approved by the Department prior to filing or dissemination"; a computer-generated form that differs in any way from the official form is a substitute, and the PA-40 and Schedules DC, SP, UE, G-L and OC are on its list of forms that must be approved. Exact reproductions made for distribution also need approval. | yes | Obtain and sign DAD-89 (Agreement to Comply with Third Party Computer-Generated Tax Forms Specifications) and follow REV-1159; email proposed forms to the Third Party Forms Coordinator, thirdpartyforms@pa.gov; first submission by Nov. 14, final approval by Dec. 31 each year; the Department issues a year-specific document ID. Forms need 10-point OCR-A and the document ID in three places. E-file (separate): REV-721 letter of intent and testing through RA-RV-BIT-MEF@PA.GOV (REV-993 e-File Handbook). | registration required (test files, schemas and business rules only for registered vendors at collab.pa.gov after a REV-721 letter of intent; none public) | https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/taxlawpoliciesbulletinsnotices/taxbulletins/misc/documents/misc_bulletin_2008-02.pdf ; https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/otherforms/documents/2025_rev-993.pdf ; https://www.pa.gov/agencies/revenue/forms-and-publications/approved-forms-sofware-vendors/forms-developers | 2026-11-29 |
| RI | Rhode Island | not checked | | | | | |
| SC | South Carolina | not checked | | | | | |
| UT | Utah | not checked | | | | | |
| VT | Vermont | not checked | | | | | |
| VA | Virginia | not checked | | | | | |
| WA | Washington | not checked | | | | | |
| WV | West Virginia | not checked | | | | | |
| WI | Wisconsin | not checked | | | | | |

## Local regimes

One row per regime in `coverage/local/universe.json`. Where the local tax is filed on the state return, say so in the Rule column and point to the state's row.

| Regime | Name | Rule | Approval needed | What the owner must do | Official test scenarios | Source | Date checked |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NY.nyc_resident | New York City resident personal income tax | not checked | | | | | |
| NY.yonkers_resident | Yonkers resident income tax surcharge | not checked | | | | | |
| NY.yonkers_nonresident | Yonkers nonresident earnings tax | not checked | | | | | |
| NY.mctmt | Metropolitan Commuter Transportation Mobility Tax on self-employment earnings | not checked | | | | | |
| NY.nyc_ubt | New York City Unincorporated Business Tax | not checked | | | | | |
| MD.county | Maryland county and Baltimore City local income tax (and the 2.25% special nonresident tax) | not checked | | | | | |
| PA.act32_eit | Pennsylvania Act 32 local earned income tax (municipal plus school district) | not checked | | | | | |
| PA.philadelphia_wage | Philadelphia Wage, Earnings and Net Profits taxes | not checked | | | | | |
| PA.philadelphia_sit | Philadelphia School Income Tax on residents' unearned income | not checked | | | | | |
| PA.lst | Pennsylvania Local Services Tax | not checked | | | | | |
| OH.municipal | Ohio municipal income tax (RITA, CCA, self-administered cities, JEDDs/JEDZs) | not checked | | | | | |
| OH.school_district | Ohio school district income tax | not checked | | | | | |
| IN.county | Indiana county local income tax | not checked | | | | | |
| KY.occupational | Kentucky city, county and school board occupational license taxes | not checked | | | | | |
| MI.city | Michigan city income taxes | not checked | | | | | |
| MO.earnings | Kansas City and St. Louis earnings and profits taxes | not checked | | | | | |
| DE.wilmington | Wilmington earned income and net profits tax | not checked | | | | | |
| AL.occupational | Alabama municipal and county occupational license taxes | not checked | | | | | |
| IA.surtaxes | Iowa school district income surtax and emergency medical services surtax | not checked | | | | | |
| KS.intangibles | Kansas local intangibles tax | not checked | | | | | |
| OR.metro_shs | Metro Supportive Housing Services personal income tax | not checked | | | | | |
| OR.multnomah_pfa | Multnomah County Preschool for All personal income tax | not checked | | | | | |
| OR.transit | TriMet and Lane Transit District self-employment taxes | not checked | | | | | |
| OR.portland_business | Portland Business License Tax and Multnomah County Business Income Tax on sole proprietors and rental owners | not checked | | | | | |
| OR.portland_arts_tax | Portland Arts Education and Access Income Tax | not checked | | | | | |
| CO.opt | Colorado municipal occupational privilege taxes | not checked | | | | | |
| WV.city_service_fee | West Virginia municipal city service fees | not checked | | | | | |
