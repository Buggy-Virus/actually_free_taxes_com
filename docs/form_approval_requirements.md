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
| CA | California | FTB Pub. 1345 (2025), section 6.5: "Authorized FTB e-file Providers must use only the official form or an approved substitute form that duplicates the official form in format, language, content, and size" and "Software Developers who use substitute tax forms must get written approval from us." | yes | Apply to the FTB Substitute Forms Program (substituteforms@ftb.ca.gov; ATTN: Substitute Forms Program, Tax Forms Dev & Dist Section, Franchise Tax Board, PO Box 1468 M/S F284). E-file (separate): IRS e-file acceptance (EFIN/ETIN), the CA Tax Software Developer Participation Form and a Letter of Intent, then PATS testing every year (FTB Pub. 1436X). | registration required (the Letter of Intent gives access to the technical and testing specifications; under PATS developers send their own test submissions, and no current Pub. 1436X or scenario set is published; the only public 1436X is the 2018 edition) | https://www.ftb.ca.gov/forms/2025/2025-1345.pdf ; https://www.ftb.ca.gov/tax-pros/efile/efile-for-developers.html ; https://www.ftb.ca.gov/forms/2018/18_1436x.pdf | 2026-11-30 |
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
| NY | New York | Income tax information for software developers: "To receive software approval, a Software Developer must test each form it supports electronically as Modernized e-Filing (MeF) and paper print reproduction (1D and 2D barcode) processing"; Publication 75 (10/25) sets the testing standards for vendors who "plan to market, distribute, or file substitute tax forms", NYSDTF "reserves the right to reject any reproduced form that does not meet the criteria", and substitute forms may not be released before the Department releases its own form. | yes | Get a vendor code for each product (from NACTP, or from the 1D Test Team); file Form TR-376-IT (Letter of Intent to Develop Substitute Income Tax Forms, 1D and 2D) and the PIT MeF Letter of Intent (TR-376-PIT MeF); pass 1D paper testing (TR-376.1-IT cover sheet), 2D barcode testing (TR-376.2-IT) and MeF testing (Publications 75, 95 and 95-T); 90% of paper form testing must be done before e-file approval. Contacts: 1D.Vendor.Inquiries@tax.ny.gov, 2D.Vendor.Inquiries@tax.ny.gov, NYSPITMEF@tax.ny.gov. | registration required (Pub. 95-T: test scenarios are given with the calculation lines missing; the PIT additional specifications page holding them, /swd/pit_additional_specs.htm, is password-protected (HTTP 401), and the 2D test scenarios page too) | https://www.tax.ny.gov/bus/efile/Ind_income_tax_home_page.htm ; https://www.tax.ny.gov/pdf/publications/income/pub75.pdf ; https://www.tax.ny.gov/pdf/mef/pit/2025/pub95-t-2025.pdf | 2026-11-30 |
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
