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
| CA | California | FTB Pub. 1345 (2025), section 6.5: "Authorized FTB e-file Providers must use only the official form or an approved substitute form that duplicates the official form in format, language, content, and size" and "Software Developers who use substitute tax forms must get written approval from us." | yes | Apply to the FTB Substitute Forms Program (substituteforms@ftb.ca.gov; ATTN: Substitute Forms Program, Tax Forms Dev & Dist Section, Franchise Tax Board, PO Box 1468 M/S F284). E-file (separate): IRS e-file acceptance (EFIN/ETIN), the CA Tax Software Developer Participation Form and a Letter of Intent, then PATS testing every year (FTB Pub. 1436X). | registration required (the Letter of Intent gives access to the technical and testing specifications; under PATS developers send their own test submissions, and no current Pub. 1436X or scenario set is published; the only public 1436X is the 2018 edition) | https://www.ftb.ca.gov/forms/2025/2025-1345.pdf ; https://www.ftb.ca.gov/tax-pros/efile/efile-for-developers.html ; https://www.ftb.ca.gov/forms/2018/18_1436x.pdf | 2026-11-30 |
| CO | Colorado | not checked | | | | | |
| CT | Connecticut | not checked | | | | | |
| DE | Delaware | not checked | | | | | |
| DC | District of Columbia | not checked | | | | | |
| GA | Georgia | No rule on computer-generated or substitute forms was found on dor.georgia.gov (the IT-511 booklets for 2024 and 2025 and the site search have none). DOR publishes yearly lists of "Individual Approved Software Providers" (TY 2023-2025), one of them marked "(Paper Only)", which implies an approval process for software that prints Form 500, but the process is not published. Returns that claim or generate Schedule 2 (series 100) credits must be filed electronically. | unclear | Ask DOR how a software provider is approved for Form 500 (paper and e-file) and gets onto the Approved Software Providers list; IRS e-file approval is also required for e-file. | none found (no public developer test scenarios on dor.georgia.gov) | https://dor.georgia.gov/approved-software-providers ; https://dor.georgia.gov/document/document/2025-it-511-individual-income-tax-booklet/download | 2026-11-30 |
| HI | Hawaii | not checked | | | | | |
| ID | Idaho | not checked | | | | | |
| IL | Illinois | Substitute Forms Guidelines (IL-8633-SF Instructions, R-08/26): "Each substitute form must be reviewed, and approved by us"; a form set up or altered in any way, including a scan line or barcode, is a substitute, and the IL-1040 needs a 2-D barcode tested under IL-1351. No review is needed for "an unaltered graphic image (picture) of the IDOR form or a copy printed from our public Forms web page" without a scan line or 2-D barcode. | yes (for a generated or barcoded IL-1040; no for an unaltered copy of the official PDF) | Each year: submit Form IL-8633-SF (Substitute Forms Annual Provider Enrollment; accepted from Sept. 1, recommended by end of October) to REV.VendorForms@illinois.gov, receive a 3-digit vendor ID and access to the draft forms, email each form as a PDF for review (reply within 15 business days), and pass the 2-D barcode test package (IL-1371) built to IL-1351 (about one week) before printing 2-D returns; the vendor ID goes on the form and the IL-1040-V. Fonts Courier or Arial 10-12, black ink, anchor squares in each corner. E-file (separate): MyDevPortal registration and certification. | public (IL-1371 2-D Barcode Test Package, 10 test cases per year with the expected IL-1040 lines, for 2024, 2025 and 2026; 19 of them are in coverage/cases/states/IL.json as vendor_scenario (Test Cases 1, 3, 4, 5 and 6 each year, 7 for 2024-2025, 10 for 2025-2026); Test Case 2 needs Schedule CR and Test Cases 8 and 9 are nonresident and part-year (WP-M2)) | https://tax.illinois.gov/content/dam/soi/en/web/tax/taxprofessionals/documents/2026-il-8633-sf-instr.pdf ; https://tax.illinois.gov/taxprofessionals/substituteformsdevelopers.html ; https://tax.illinois.gov/taxprofessionals/electronic-transmitters-and-software-developers.html ; https://tax.illinois.gov/content/dam/soi/en/web/tax/taxprofessionals/documents/2026-il1371.pdf | 2026-11-30 |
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
| NY | New York | Income tax information for software developers: "To receive software approval, a Software Developer must test each form it supports electronically as Modernized e-Filing (MeF) and paper print reproduction (1D and 2D barcode) processing"; Publication 75 (10/25) sets the testing standards for vendors who "plan to market, distribute, or file substitute tax forms", NYSDTF "reserves the right to reject any reproduced form that does not meet the criteria", and substitute forms may not be released before the Department releases its own form. | yes | Get a vendor code for each product (from NACTP, or from the 1D Test Team); file Form TR-376-IT (Letter of Intent to Develop Substitute Income Tax Forms, 1D and 2D) and the PIT MeF Letter of Intent (TR-376-PIT MeF); pass 1D paper testing (TR-376.1-IT cover sheet), 2D barcode testing (TR-376.2-IT) and MeF testing (Publications 75, 95 and 95-T); 90% of paper form testing must be done before e-file approval. Contacts: 1D.Vendor.Inquiries@tax.ny.gov, 2D.Vendor.Inquiries@tax.ny.gov, NYSPITMEF@tax.ny.gov. | registration required (Pub. 95-T: test scenarios are given with the calculation lines missing; the PIT additional specifications page holding them, /swd/pit_additional_specs.htm, is password-protected (HTTP 401), and the 2D test scenarios page too) | https://www.tax.ny.gov/bus/efile/Ind_income_tax_home_page.htm ; https://www.tax.ny.gov/pdf/publications/income/pub75.pdf ; https://www.tax.ny.gov/pdf/mef/pit/2025/pub95-t-2025.pdf | 2026-11-30 |
| NC | North Carolina | D-401 (2025) pp. 7 and 11: "Any facsimile or substitute tax form must be approved by the Department of Revenue prior to its use. If you use computer-generated returns, the software company is responsible for requesting approval and receiving an assigned identification number"; photocopies are not accepted, and software-generated and web-fill versions of the forms may not be mixed in one return (p. 4). | yes | Before developing substitute NC forms or MeF testing, submit a Letter of Intent: request State Exchange System access by emailing allaboutforms@ncdor.gov (subject "SES LOI Access Request"), complete the LOI from SES and email it to allaboutforms@ncdor.gov; NCDOR publishes the approved software developers. Until then a printable return can only be the NCDOR web-fill D-400 and schedules, filled in. | registration required (MeF ATS through the LOI; the public 2025 VITA Test Booklet holds blank forms only, no scenarios or answers) | https://www.ncdor.gov/2025-d-401-individual-income-tax-instructions/open ; https://www.ncdor.gov/file-pay/efile-resources-taxpayers/resources-software-developers/instructions-submitting-letter-intent ; https://www.ncdor.gov/2025-vita-test-booklet/open | 2026-11-30 |
| ND | North Dakota | not checked | | | | | |
| OH | Ohio | The Department's Software Developers page: "All MeF and 2D specification resources will be provided to our partnered software developers through the State Exchange System"; its Approved Software Products list (Nov. 2, 2026) says participation "requires approval from both the IRS and the Ohio Department of Taxation" and lists separate electronic filing and paper forms approval for products that "produce 2D paper Ohio individual and school district income tax returns". Ohio Adm. Code 5703-1-15 sets the approval criteria. The site does not say whether an unaltered copy of the official fill-in IT 1040 needs approval. | yes (for software-produced 2D paper returns and e-file); unclear for an unaltered official fill-in form | Contact individual.mef@tax.ohio.gov for State Exchange System access to the MeF and 2D specifications, complete the Department's testing for e-file and 2D paper forms, and be listed as approved before release (IRS e-file approval also required). | registration required (specifications and test materials only through the State Exchange System; none public) | https://tax.ohio.gov/wps/portal/gov/tax/individual/resources/software-developers ; https://tax.ohio.gov/wps/portal/gov/tax/individual/resources/approved-software-products ; https://tax.ohio.gov/wps/portal/gov/tax/professional/software-developers/software-developers | 2026-11-30 |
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
