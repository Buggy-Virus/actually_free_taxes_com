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
| AZ | Arizona | Approved Tax Software Vendors page: the department lists "Approved Software Vendors ... who have had their paper tax forms for the 2025 tax year approved by the department", so printed core forms are approved each year; e-file software is supported through the Arizona MeF program on the department's electronic return specifications. | yes | For e-file, email the Tax Year 2026 Letter of Intent and the Forms Supported spreadsheet (forms, IND credit forms, COR credit forms) to the address on the Arizona MeF Letter of Intent page; specifications for earlier years are by request. For printed forms, get the year's core forms approved to be listed (the page does not give the submission steps: ask the department). | none found (no public test scenarios; specifications come after the Letter of Intent. The booklet's worked examples, the Jorge and Kate 529 example and the Table V example, are cases) | https://azdor.gov/forms/approved-tax-software-vendors ; https://azdor.gov/file-and-pay/e-file-services/e-file-software-developers ; https://azdor.gov/file-and-pay/e-file-services/e-file-software-developers/arizona-mef-letter-intent | 2026-11-30 |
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
| MI | Michigan | not checked | | | | | |
| MN | Minnesota | not checked | | | | | |
| MS | Mississippi | not checked | | | | | |
| MO | Missouri | not checked | | | | | |
| MT | Montana | not checked | | | | | |
| NE | Nebraska | not checked | | | | | |
| NJ | New Jersey | not checked | | | | | |
| NM | New Mexico | not checked | | | | | |
| NY | New York | not checked | | | | | |
| NC | North Carolina | not checked | | | | | |
| ND | North Dakota | not checked | | | | | |
| OH | Ohio | not checked | | | | | |
| OK | Oklahoma | not checked | | | | | |
| OR | Oregon | not checked | | | | | |
| PA | Pennsylvania | Miscellaneous Tax Bulletin 2008-02 (revised May 5, 2025): "The Department requires that substitute tax forms be approved by the Department prior to filing or dissemination"; a computer-generated form that differs in any way from the official form is a substitute, and the PA-40 and Schedules DC, SP, UE, G-L and OC are on its list of forms that must be approved. Exact reproductions made for distribution also need approval. | yes | Obtain and sign DAD-89 (Agreement to Comply with Third Party Computer-Generated Tax Forms Specifications) and follow REV-1159; email proposed forms to the Third Party Forms Coordinator, thirdpartyforms@pa.gov; first submission by Nov. 14, final approval by Dec. 31 each year; the Department issues a year-specific document ID. Forms need 10-point OCR-A and the document ID in three places. E-file (separate): REV-721 letter of intent and testing through RA-RV-BIT-MEF@PA.GOV (REV-993 e-File Handbook). | registration required (test files, schemas and business rules only for registered vendors at collab.pa.gov after a REV-721 letter of intent; none public) | https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/taxlawpoliciesbulletinsnotices/taxbulletins/misc/documents/misc_bulletin_2008-02.pdf ; https://www.pa.gov/content/dam/copapwp-pagov/en/revenue/documents/formsandpublications/otherforms/documents/2025_rev-993.pdf ; https://www.pa.gov/agencies/revenue/forms-and-publications/approved-forms-sofware-vendors/forms-developers | 2026-11-29 |
| RI | Rhode Island | not checked | | | | | |
| SC | South Carolina | not checked | | | | | |
| UT | Utah | not checked | | | | | |
| VT | Vermont | not checked | | | | | |
| VA | Virginia | e-File Developer Specifications page: Virginia Tax has "created substitute versions of existing tax forms, and put all software vendors through our testing and approval process"; "We require software companies to support print versions of any form or schedule that is supported within e-File"; the substitute form guidelines and standards for formatting, content and approval, 760CG exact specifications and test scripts are on the State Exchange System. | yes | Submit the 2026 Software Provider Letter of Intent (one per product) to start the approval process, then get access to the State Exchange System for the substitute form guidelines, 760CG specifications and test scripts, and pass testing; early-release draft forms may be submitted for approval but not released before final forms are published. | registration required (test packages and 760CG test scripts are on the State Exchange System for approved software providers; none public. The booklet worked examples, the Smiths STA example and the rate schedule example, are cases) | https://www.tax.virginia.gov/e-file-developer-specifications ; https://www.tax.virginia.gov/sites/default/files/inline-files/virginia-tax-software-provider-letter-of-intent.pdf | 2026-11-30 |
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
