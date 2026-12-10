/**
 * State payroll contributions (WP-P1): amounts a state makes employees pay through payroll (disability insurance, paid
 * family and medical leave, the employee share of unemployment insurance), usually shown in W-2 box 14, sometimes in
 * box 19 with the program named in box 20.
 *
 * For each contribution, state and year this file holds the employee rate, the wage base and the yearly maximum one
 * employer may withhold, each with its source, and from the W-2s it works out per person:
 * - what each employer withheld (W-2s with the same employer identification number are one employer);
 * - whether one employer withheld more than the yearly maximum: that excess is refunded by the employer, never on a
 *   return, and a note says so;
 * - the excess across two or more employers, and how the state gives it back (`excessAcrossEmployers`): a credit on its
 *   income tax return (New Jersey Form NJ-2450, read by the state module), a refund claim filed with the state agency
 *   (Alaska, Rhode Island), or nothing because each employer's maximum stands alone (New York, Oregon);
 * - the amount that belongs on federal Schedule A line 5a as state income tax (`federal.treatment`), counted once when
 *   the same contribution is in both box 14 and box 19.
 *
 * Federal treatment, read 2026-12-10: the Schedule A instructions for 2024 and 2025 (line 5a, "State and local income
 * taxes") list "Mandatory contributions you made to the California, New Jersey, or New York Nonoccupational Disability
 * Benefit Fund, Rhode Island Temporary Disability Benefit Fund, or Washington State Supplemental Workmen's Compensation
 * Fund", "Mandatory contributions to the Alaska, California, New Jersey, or Pennsylvania state unemployment fund" and
 * "Mandatory contributions to state family leave programs, such as the New Jersey Family Leave Insurance (FLI) program
 * and the California Paid Family Leave program". Rev. Rul. 2025-4 (effective for payments on or after January 1, 2025)
 * holds that mandatory employee contributions withheld under a state paid family and medical leave statute "are
 * employee payments of State income tax" deductible under section 164(a)(3).
 *
 * The rules are data (`PAYROLL_CONTRIBUTIONS`); `computePayrollContributions` takes the table as a parameter so a test
 * can run it on a made-up state.
 */
import type { PayrollContributionId, PersonRole, TaxYear, W2Box14Item, W2Data } from '../types.js';

/** IRS sources for the federal treatment. */
const IRS_SCHEDULE_A_2024 = 'https://www.irs.gov/pub/irs-prior/i1040sca--2024.pdf';
const IRS_SCHEDULE_A_2025 = 'https://www.irs.gov/pub/irs-pdf/i1040sca.pdf';
const IRS_REV_RUL_2025_4 = 'https://www.irs.gov/pub/irs-drop/rr-25-04.pdf';

/** How a state gives back what two or more employers together withheld over the yearly maximum. */
export type ExcessAcrossEmployersRule =
  /** A credit on the state's income tax return, figured by the state module (New Jersey Form NJ-2450). */
  | 'credit_on_state_return'
  /** A refund claim filed with the state agency on its own form, not on the return (Alaska, Rhode Island). */
  | 'claim_with_state_agency'
  /** Each employer's maximum stands alone: paying the maximum to two employers is not an excess (New York, Oregon). */
  | 'each_employer_separately'
  /** The contribution has no yearly maximum (California SDI from 2024). */
  | 'no_maximum'
  /**
   * The maximum is per employer, and the agency's pages read do not say whether paying it to two employers is
   * refunded: the amount over one employer's maximum is shown, not claimed (Colorado, Maine, Minnesota, Delaware,
   * Washington).
   */
  | 'refund_not_published';

/** Whether the contribution is state income tax on federal Schedule A line 5a. */
export type PayrollContributionFederalTreatment = 'state_income_tax' | 'not_state_income_tax';

export interface PayrollContributionYearRules {
  /** The employee's rate, as a fraction of the wages subject to the contribution. */
  employeeRate: number;
  /** Wages subject to the contribution for one employer in the year; null when every wage is subject, or when the
   * state publishes only the yearly maximum (New York Paid Family Leave). */
  wageBasePerEmployer: number | null;
  /** The most one employer may withhold from one employee in the year, as published; null when there is none. */
  maxPerEmployer: number | null;
  /** A weekly limit instead of a yearly one (Hawaii TDI, New York disability benefits). */
  maxPerWeek?: number;
  sources: string[];
  /** The year's figures are not published: these are the named year's, carried, with a note on the return. */
  carriedFrom?: TaxYear;
}

export interface PayrollContributionDefinition {
  id: PayrollContributionId;
  /** The state that charges it (two-letter code). */
  state: string;
  /** The programme's name, as the state's agency writes it. */
  name: string;
  /** A short name for notes (the label a W-2 usually carries). */
  shortName: string;
  /**
   * Box 14 or box 20 labels that name this contribution with its state, tested on the label in upper case with
   * everything but letters and digits removed ("NJ FLI" is "NJFLI").
   */
  labelWithState: RegExp;
  /** Labels without a state ("SDI", "FLI"): they name this contribution only when the W-2 has a line for its state. */
  labelWithoutState?: RegExp;
  years: Partial<Record<TaxYear, PayrollContributionYearRules>>;
  excessAcrossEmployers: ExcessAcrossEmployersRule;
  /** How an excess across employers is recovered, said to the user: the form, who to send it to, its conditions. */
  excessRecovery: string;
  /** The smallest excess the claim form accepts (Alaska $5; Rhode Island refunds nothing under $1). */
  minimumClaim?: number;
  federal: { treatment: PayrollContributionFederalTreatment; sources: string[]; reason: string };
}

/** The most weekly paydays a calendar year can hold: a weekly limit times this is the yearly limit checked. */
export const MAX_WEEKLY_PAYDAYS_IN_YEAR = 53;

// ---------------------------------------------------------------------------------------------------------------
// The contributions.
// ---------------------------------------------------------------------------------------------------------------

const EDD_RATES = 'https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/';
const FTB_540_BOOKLET_2025 = 'https://www.ftb.ca.gov/forms/2025/2025-540-booklet.pdf';
const FTB_540_BOOKLET_2024 = 'https://www.ftb.ca.gov/forms/2024/2024-540-booklet.pdf';

/**
 * California State Disability Insurance (SDI, with Paid Family Leave), read 2026-12-10 on the EDD "Rates and
 * Withholding" page: "The SDI withholding rate for 2024 is 1.1 percent", 1.2 percent for 2025, 1.3 percent for 2026,
 * and "Effective January 1, 2024, Senate Bill 951 removes the taxable wage limit and maximum withholdings for each
 * employee subject to SDI contributions". The 2024 and 2025 Form 540 booklets ("What's New", State Disability
 * Insurance): "the excess SDI (or VPDI) withheld line has been removed from the personal income tax return by updating
 * the line as 'reserved for future use'". So there is no excess across employers; an amount withheld in error is the
 * employer's to refund.
 */
const CA_SDI: PayrollContributionDefinition = {
  id: 'ca_state_disability_insurance',
  state: 'CA',
  name: 'California State Disability Insurance (SDI), including Paid Family Leave',
  shortName: 'CA SDI',
  labelWithState: /^(CA|CALIF|CALIFORNIA)(SDI|VPDI|DI|PFL|SDIPFL|SDIVPDI|DISABILITY|STATEDISABILITY|STATEDISABILITYINSURANCE)$|^(SDI|VPDI)CA$|^VPDI$/,
  labelWithoutState: /^(SDI|DI|STATEDISABILITY|STATEDISABILITYINSURANCE)$/,
  years: {
    2024: { employeeRate: 0.011, wageBasePerEmployer: null, maxPerEmployer: null, sources: [EDD_RATES, FTB_540_BOOKLET_2024] },
    2025: { employeeRate: 0.012, wageBasePerEmployer: null, maxPerEmployer: null, sources: [EDD_RATES, FTB_540_BOOKLET_2025] },
    2026: { employeeRate: 0.013, wageBasePerEmployer: null, maxPerEmployer: null, sources: [EDD_RATES] },
  },
  excessAcrossEmployers: 'no_maximum',
  excessRecovery: 'California has no SDI wage limit or maximum from 2024, and Form 540 no longer has an excess SDI line ("reserved for future use"): nothing is refunded on the return. An amount withheld in error is refunded by the employer.',
  federal: {
    treatment: 'state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025],
    reason: 'Schedule A instructions, line 5a: mandatory contributions to the California Nonoccupational Disability Benefit Fund and to the California Paid Family Leave program.',
  },
};

const NJ_DOL_RATES = 'https://www.nj.gov/labor/ea/employer-services/rate-info/';
const NJ_2450_2024 = 'https://www.nj.gov/treasury/taxation/pdf/other_forms/tgi-ee/2024/2450.pdf';
const NJ_2450_2025 = 'https://www.nj.gov/treasury/taxation/pdf/other_forms/tgi-ee/2025/2450.pdf';
const NJ_2450_2026 = 'https://www.nj.gov/treasury/taxation/pdf/current/2450.pdf';
const NJ_EXCESS_RECOVERY = 'New Jersey credits it on your return with Form NJ-2450 (Form NJ-1040 lines 59-61, Form NJ-1040NR lines 53-55): enclose the NJ-2450 and the W-2s, which must show the UI/WF/SWF, disability and family leave amounts separately; on a joint return each spouse files a separate NJ-2450; claims later than two years after the year the wages were paid are not processed. If the Division of Taxation denies it, refile with the Department of Labor and Workforce Development on Form UC-9A.';
const NJ_FEDERAL_SOURCES = [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025];

/**
 * New Jersey worker contributions, read 2026-12-10 on the Department of Labor and Workforce Development "Rate
 * Information" page (worker rates and taxable wage bases by year) and on Form NJ-2450 for 2024, 2025 and 2026 (line 3,
 * "Correct UI/WF/SWF, Disability Insurance, and/or Family Leave Deductions"):
 * - UI 0.3825% + WF/SWF 0.0425% = 0.425% on wages up to $42,300 (2024), $43,300 (2025), $44,800 (2026); NJ-2450 line 3
 *   $179.78, $184.02, $190.40 (0.425% x 43,300 is 184.025: the form prints 184.02).
 * - DI 0.00% (2024), 0.23% (2025), 0.19% (2026) and FLI 0.09%, 0.33%, 0.23% on wages up to $161,400, $165,400,
 *   $171,100 ("TDI, FLI - workers only"); NJ-2450 line 3 DI $0.00, $380.42, $325.09 and FLI $145.26, $545.82, $393.53.
 * The NJ-1040 and NJ-1040NR instructions (lines 59-61 and 53-55): "If you had only one employer, you must contact that
 * employer for the refund of any amount that was overwithheld. Do not complete Form NJ-2450"; "If you had multiple
 * employers but one employer withheld more than the maximum, do not enter more than the maximum amount for that
 * employer on Form NJ-2450." Workers of governmental reimbursable employers pay UI at 0.0825%; the form's maximum is
 * the same.
 */
const NJ_UI: PayrollContributionDefinition = {
  id: 'nj_unemployment_workforce_funds',
  state: 'NJ',
  name: 'New Jersey unemployment insurance, Workforce Development Partnership Fund and Supplemental Workforce Fund (UI/WF/SWF)',
  shortName: 'NJ UI/WF/SWF',
  labelWithState: /^(NJ)?(UIWFSWF|UIHCWD|UIWF|UIWFSWFWD)$|^NJ(UI|SUI|UC|UNEMPLOYMENT)$/,
  labelWithoutState: /^(UI|SUI)$/,
  years: {
    2024: { employeeRate: 0.00425, wageBasePerEmployer: 42300, maxPerEmployer: 179.78, sources: [NJ_DOL_RATES, NJ_2450_2024] },
    2025: { employeeRate: 0.00425, wageBasePerEmployer: 43300, maxPerEmployer: 184.02, sources: [NJ_DOL_RATES, NJ_2450_2025] },
    2026: { employeeRate: 0.00425, wageBasePerEmployer: 44800, maxPerEmployer: 190.40, sources: [NJ_DOL_RATES, NJ_2450_2026] },
  },
  excessAcrossEmployers: 'credit_on_state_return',
  excessRecovery: NJ_EXCESS_RECOVERY,
  federal: { treatment: 'state_income_tax', sources: NJ_FEDERAL_SOURCES, reason: 'Schedule A instructions, line 5a: mandatory contributions to the New Jersey state unemployment fund.' },
};

const NJ_DI: PayrollContributionDefinition = {
  id: 'nj_disability_insurance',
  state: 'NJ',
  name: 'New Jersey disability insurance (DI)',
  shortName: 'NJ DI',
  labelWithState: /^NJ(SDI|DI|TDI|DISABILITY|DISABILITYINSURANCE)(PP[0-9]*)?$/,
  labelWithoutState: /^(SDI|DI|TDI)(PP[0-9]*)?$/,
  years: {
    2024: { employeeRate: 0, wageBasePerEmployer: 161400, maxPerEmployer: 0, sources: [NJ_DOL_RATES, NJ_2450_2024] },
    2025: { employeeRate: 0.0023, wageBasePerEmployer: 165400, maxPerEmployer: 380.42, sources: [NJ_DOL_RATES, NJ_2450_2025] },
    2026: { employeeRate: 0.0019, wageBasePerEmployer: 171100, maxPerEmployer: 325.09, sources: [NJ_DOL_RATES, NJ_2450_2026] },
  },
  excessAcrossEmployers: 'credit_on_state_return',
  excessRecovery: NJ_EXCESS_RECOVERY,
  federal: { treatment: 'state_income_tax', sources: NJ_FEDERAL_SOURCES, reason: 'Schedule A instructions, line 5a: mandatory contributions to the New Jersey Nonoccupational Disability Benefit Fund.' },
};

const NJ_FLI: PayrollContributionDefinition = {
  id: 'nj_family_leave_insurance',
  state: 'NJ',
  name: 'New Jersey family leave insurance (FLI)',
  shortName: 'NJ FLI',
  labelWithState: /^(NJ)?FLI(PP[0-9]*)?$|^NJ(FAMILYLEAVE|FAMILYLEAVEINSURANCE)$/,
  years: {
    2024: { employeeRate: 0.0009, wageBasePerEmployer: 161400, maxPerEmployer: 145.26, sources: [NJ_DOL_RATES, NJ_2450_2024] },
    2025: { employeeRate: 0.0033, wageBasePerEmployer: 165400, maxPerEmployer: 545.82, sources: [NJ_DOL_RATES, NJ_2450_2025] },
    2026: { employeeRate: 0.0023, wageBasePerEmployer: 171100, maxPerEmployer: 393.53, sources: [NJ_DOL_RATES, NJ_2450_2026] },
  },
  excessAcrossEmployers: 'credit_on_state_return',
  excessRecovery: NJ_EXCESS_RECOVERY,
  federal: { treatment: 'state_income_tax', sources: NJ_FEDERAL_SOURCES, reason: 'Schedule A instructions, line 5a: mandatory contributions to state family leave programs, such as the New Jersey Family Leave Insurance (FLI) program.' },
};

const AK_RATE_AND_WAGE_BASE = 'https://labor.alaska.gov/estax/faq/w1.htm';
const AK_EMPLOYEE_REFUND = 'https://labor.alaska.gov/estax/forms/eerefund.pdf';

/**
 * Alaska employee unemployment insurance contribution, read 2026-12-10 on the Department of Labor and Workforce
 * Development, Employment Security Tax, "What is the taxable wage base for this year?": employee rate 0.50%, wage base
 * $49,700 / $51,700 / $54,200, "Employee Total" $248.50 / $258.50 / $271.00 for 2024 / 2025 / 2026. The Employee
 * Application for Refund (Form 07-1466 (8/22)): eligible when "employed by two or more liable employers", withholdings
 * "exceed the maximum annual employee tax", the application "is filed by December 31 of the year following the year in
 * which the deductions were made", copies of the W-2s are provided, and "your overpayment is $5 or greater". Nothing on
 * any return (Alaska has no individual income tax).
 */
const AK_UI: PayrollContributionDefinition = {
  id: 'ak_unemployment_insurance',
  state: 'AK',
  name: 'Alaska employee unemployment insurance contribution',
  shortName: 'AK UI',
  labelWithState: /^(AK|ALASKA)(UI|SUI|ESC|ESD|UC|UNEMPLOYMENT|UITAX|ESTAX)$/,
  labelWithoutState: /^(UI|SUI|ESC)$/,
  years: {
    2024: { employeeRate: 0.005, wageBasePerEmployer: 49700, maxPerEmployer: 248.50, sources: [AK_RATE_AND_WAGE_BASE] },
    2025: { employeeRate: 0.005, wageBasePerEmployer: 51700, maxPerEmployer: 258.50, sources: [AK_RATE_AND_WAGE_BASE] },
    2026: { employeeRate: 0.005, wageBasePerEmployer: 54200, maxPerEmployer: 271.00, sources: [AK_RATE_AND_WAGE_BASE] },
  },
  excessAcrossEmployers: 'claim_with_state_agency',
  excessRecovery: 'Alaska refunds it on the Employee Application for Refund (Form 07-1466), sent to the Department of Labor and Workforce Development, Employment Security Tax, not on any return: copies of every W-2 attached, filed by December 31 of the year after the year the contributions were withheld, and only for an overpayment of $5 or more.',
  minimumClaim: 5,
  federal: { treatment: 'state_income_tax', sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025], reason: 'Schedule A instructions, line 5a: mandatory contributions to the Alaska state unemployment fund.' },
};

const RI_TDI_RATES_2025 = 'https://dlt.ri.gov/press-releases/2025-tax-rates-unemployment-insurance-and-temporary-disability-insurance';
const RI_TDI_RATES_2026 = 'https://dlt.ri.gov/press-releases/2026-tax-rates-unemployment-insurance-and-temporary-disability-insurance';
const RI_TX16 = 'https://dlt.ri.gov/sites/g/files/xkgbur571/files/2026-01/TX-16%202026.pdf';
const RI_TDI_REFUNDS = 'https://dlt.ri.gov/employers/employer-tax-unit/temporary-disability-refunds';

/**
 * Rhode Island Temporary Disability Insurance (TDI, with Temporary Caregiver Insurance), read 2026-12-10 on the
 * Department of Labor and Training: the 2025 rates press release ("taxable wage base ... $89,200 in 2025 ... from the
 * 2024 taxable wage base of $87,000. The TDI contribution rate will be set at 1.3 percent for calendar year 2025 up from
 * 1.2 percent in 2024. The maximum TDI contribution in 2025 will be $1,159.60 ... from the 2024 maximum contribution of
 * $1,044"); the 2026 release ($100,000, 1.1 percent, maximum $1,100.00); Form TX-16 (Rev. 1/26), Claim for Refund of
 * Temporary Disability Tax, and the "Temporary Disability Refunds" page: for an employee who "earns more than the TDI
 * taxable wage base from two or more employers"; one form per year; "Spouses cannot combine wages"; a W-2 for each
 * employer, "Each employer must have a different Federal Identification Number"; only the last three calendar years;
 * no "refund of under one dollar". The 2025 RI-1040 instructions: "You can not claim Rhode Island Temporary Disability
 * Insurance payments (RI TDI or SDI) as income tax withheld."
 */
const RI_TDI: PayrollContributionDefinition = {
  id: 'ri_temporary_disability_insurance',
  state: 'RI',
  name: 'Rhode Island Temporary Disability Insurance (TDI) and Temporary Caregiver Insurance (TCI)',
  shortName: 'RI TDI',
  labelWithState: /^(RI|RHODEISLAND)(TDI|SDI|TCI|TDITCI|DI)$/,
  labelWithoutState: /^(TDI|SDI|TCI|TDITCI)$/,
  years: {
    2024: { employeeRate: 0.012, wageBasePerEmployer: 87000, maxPerEmployer: 1044.00, sources: [RI_TDI_RATES_2025, RI_TX16] },
    2025: { employeeRate: 0.013, wageBasePerEmployer: 89200, maxPerEmployer: 1159.60, sources: [RI_TDI_RATES_2025, RI_TX16] },
    2026: { employeeRate: 0.011, wageBasePerEmployer: 100000, maxPerEmployer: 1100.00, sources: [RI_TDI_RATES_2026] },
  },
  excessAcrossEmployers: 'claim_with_state_agency',
  excessRecovery: 'Rhode Island refunds it on Form TX-16, Claim for Refund of Temporary Disability Tax, sent to the Department of Labor and Training, Employer Tax Division, not on the RI-1040 (where TDI cannot be claimed as tax withheld): one form per year and per person (spouses cannot combine wages), a copy of each W-2, each employer with its own federal identification number, only for the last three calendar years, and no refund under $1.',
  minimumClaim: 1,
  federal: { treatment: 'state_income_tax', sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025], reason: 'Schedule A instructions, line 5a: mandatory contributions to the Rhode Island Temporary Disability Benefit Fund.' },
};

const NY_PFL_RATES_2024 = 'https://www.wcb.ny.gov/content/main/PressRe/pfl-enhancements-2024.jsp';
const NY_PFL_NOTICE_2025 = 'https://www.wcb.ny.gov/content/main/forms/PFLDocs/pfl-pay-deduction-notice-2025.pdf';
const NY_PFL_NOTICE_2026 = 'https://www.wcb.ny.gov/content/main/forms/PFLDocs/pfl-pay-deduction-notice-2026.pdf';
const NY_PFL_PART_TIME_FACT_SHEET = 'https://docs.paidfamilyleave.ny.gov/content/main/forms/PFLDocs/PFL-PartTime-Employees-Fact-Sheet.pdf';
const NY_TAX_NOTICE_N_17_12 = 'https://www.tax.ny.gov/pdf/notices/n17_12.pdf';
const NY_DISABILITY_BENEFITS_EMPLOYEE = 'https://www.wcb.ny.gov/content/main/DisabilityBenefits/employee-disability-benefits.jsp';
const NY_IT201_INSTRUCTIONS_2025 = 'https://www.tax.ny.gov/pdf/2025/inc/it201i_2025.pdf';
const NY_NO_RETURN_LINE = 'The New York return (Form IT-201 or IT-203) has no line for it: the IT-201 instructions for 2024 and 2025 do not mention it.';

/**
 * New York Paid Family Leave, read 2026-12-10 on the Workers' Compensation Board: the 2024 press release ("the employee
 * contribution rate has decreased to 0.373% of an employee's gross wages each pay period, capped at an annual maximum
 * of $333.25"); the employee payroll deduction notices for 2025 ("0.388% of an employee's wages each pay period and is
 * capped at an annual maximum of $354.53") and 2026 (0.432%, $411.91). The cap is the rate times 52 weeks of the State
 * Average Weekly Wage ($1,757.19 in 2025, $1,833.63 in 2026); the 2024 average weekly wage is not on a page read, so the
 * wage base is left out and only the published maximum is used. The part-time employees fact sheet: "If you are paying
 * into Paid Family Leave for more than one employer, you are entitled to take leave from each" and "Your average weekly
 * wage ... is calculated individually for each employer": each employer's coverage, and its cap, stands alone. Tax
 * Department notice N-17-12: "Premiums will be deducted from employees' after-tax wages"; employers report them in
 * W-2 box 14; benefits are taxable non-wage income.
 */
const NY_PFL: PayrollContributionDefinition = {
  id: 'ny_paid_family_leave',
  state: 'NY',
  name: 'New York Paid Family Leave (PFL)',
  shortName: 'NY PFL',
  labelWithState: /^(NY|NYS|NEWYORK)(PFL|PFLI|PFML|FLI|PAIDFAMILYLEAVE|FAMILYLEAVE)$|^PFLNY$/,
  labelWithoutState: /^(PFL|PFLI|PAIDFAMILYLEAVE)$/,
  years: {
    2024: { employeeRate: 0.00373, wageBasePerEmployer: null, maxPerEmployer: 333.25, sources: [NY_PFL_RATES_2024, NY_PFL_PART_TIME_FACT_SHEET] },
    2025: { employeeRate: 0.00388, wageBasePerEmployer: null, maxPerEmployer: 354.53, sources: [NY_PFL_NOTICE_2025, NY_PFL_PART_TIME_FACT_SHEET, NY_TAX_NOTICE_N_17_12, NY_IT201_INSTRUCTIONS_2025] },
    2026: { employeeRate: 0.00432, wageBasePerEmployer: null, maxPerEmployer: 411.91, sources: [NY_PFL_NOTICE_2026, NY_PFL_PART_TIME_FACT_SHEET, NY_TAX_NOTICE_N_17_12] },
  },
  excessAcrossEmployers: 'each_employer_separately',
  excessRecovery: `New York Paid Family Leave is insured by each employer, and you are covered (and may take leave) with each one, so each employer withholds up to its own annual maximum and nothing is refunded for paying more than one. ${NY_NO_RETURN_LINE}`,
  federal: {
    treatment: 'state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025, IRS_REV_RUL_2025_4],
    reason: 'Schedule A instructions, line 5a: mandatory contributions to state family leave programs; Rev. Rul. 2025-4: employee contributions to a state paid family leave program are state income tax.',
  },
};

/**
 * New York disability benefits (DBL), read 2026-12-10 on the Workers' Compensation Board's employee disability benefits
 * page: "Your contribution is calculated at the rate of one half of one percent of your wages, but no more than 60 cents
 * a week (WCL §209). If you have more than one job at the same time, with combined wages of more than $120 per week, you
 * may request each of your employers to adjust your contributions in proportion to the earnings of each employment. The
 * combined contributions may not exceed 60 cents per week." The adjustment is asked of the employers; there is no
 * refund form and no line on the return. The statute has not changed, so the same figures hold for 2024 to 2026.
 */
const NY_DBL: PayrollContributionDefinition = {
  id: 'ny_disability_benefits',
  state: 'NY',
  name: 'New York disability benefits (DBL) employee contribution',
  shortName: 'NY DBL',
  labelWithState: /^(NY|NYS|NEWYORK)(SDI|DBL|DI|DIS|DISAB|DISABILITY|NYDBL)$|^(SDI|DBL)NY$/,
  labelWithoutState: /^(DBL|SDI|DI)$/,
  years: {
    2024: { employeeRate: 0.005, wageBasePerEmployer: null, maxPerEmployer: null, maxPerWeek: 0.60, sources: [NY_DISABILITY_BENEFITS_EMPLOYEE] },
    2025: { employeeRate: 0.005, wageBasePerEmployer: null, maxPerEmployer: null, maxPerWeek: 0.60, sources: [NY_DISABILITY_BENEFITS_EMPLOYEE, NY_IT201_INSTRUCTIONS_2025] },
    2026: { employeeRate: 0.005, wageBasePerEmployer: null, maxPerEmployer: null, maxPerWeek: 0.60, sources: [NY_DISABILITY_BENEFITS_EMPLOYEE] },
  },
  excessAcrossEmployers: 'each_employer_separately',
  excessRecovery: `With two jobs at the same time, the combined contributions may not exceed 60 cents a week, but this is put right by asking each employer to adjust its deduction in proportion to the earnings from each job (as soon as the second job starts), not by a refund. ${NY_NO_RETURN_LINE}`,
  federal: {
    treatment: 'state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025],
    reason: 'Schedule A instructions, line 5a: mandatory contributions to the New York Nonoccupational Disability Benefit Fund.',
  },
};

const OR_PAID_LEAVE_CONTRIBUTIONS = 'https://paidleave.oregon.gov/employers/contributions-calculator.html';
const OR_PAID_LEAVE_EMPLOYERS = 'https://paidleave.oregon.gov/employers-overview/';
const IRS_PUBLICATION_15_2024 = 'https://www.irs.gov/pub/irs-prior/p15--2024.pdf';
const OR_40_INSTRUCTIONS_2025 = 'https://www.oregon.gov/dor/forms/FormsPubs/form-or-40-inst_101-040-1_2025.pdf';

/**
 * Paid Leave Oregon, read 2026-12-10 on paidleave.oregon.gov: the employers overview ("The total contribution rate for
 * 2026 is 1% of gross wages up to $184,500 ... employees pay 60% of the 1% contribution rate") and the contributions
 * calculator ("The annual maximum employee wage for contributions is set at the Social Security wage index ... For 2025,
 * it is $176,100 and for 2026 it is $184,500. ... If you have more than one employer, you must reach your maximum wage
 * for each employer before they stop taking out contributions"). The 2024 maximum wage is not on those pages; it is the
 * 2024 Social Security wage base, $168,600, from IRS Publication 15 (2024). The OR-40 instructions (2024, 2025) have no
 * line for Paid Leave contributions. The statewide transit tax is not here: it is box 19 local withholding.
 */
const OR_PAID_LEAVE: PayrollContributionDefinition = {
  id: 'or_paid_leave',
  state: 'OR',
  name: 'Paid Leave Oregon employee contribution',
  shortName: 'OR Paid Leave',
  labelWithState: /^(OR|OREGON)(PL|PLO|PFML|PFL|FLI|PAIDLEAVE|PAIDLEAVEOREGON|PAIDLEAVEOR)$|^PAIDLEAVEOREGON$|^(PLO|PFML|PL)OR$/,
  labelWithoutState: /^(PLO|PFML|PAIDLEAVE)$/,
  years: {
    2024: { employeeRate: 0.006, wageBasePerEmployer: 168600, maxPerEmployer: 1011.60, sources: [OR_PAID_LEAVE_CONTRIBUTIONS, IRS_PUBLICATION_15_2024] },
    2025: { employeeRate: 0.006, wageBasePerEmployer: 176100, maxPerEmployer: 1056.60, sources: [OR_PAID_LEAVE_CONTRIBUTIONS, OR_40_INSTRUCTIONS_2025] },
    2026: { employeeRate: 0.006, wageBasePerEmployer: 184500, maxPerEmployer: 1107.00, sources: [OR_PAID_LEAVE_CONTRIBUTIONS, OR_PAID_LEAVE_EMPLOYERS] },
  },
  excessAcrossEmployers: 'each_employer_separately',
  excessRecovery: 'Paid Leave Oregon applies the maximum wage to each employer you work for: with more than one employer, each withholds until your wages with it reach the maximum, so nothing is refunded for paying more than one. The OR-40 has no line for it.',
  federal: {
    treatment: 'state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025, IRS_REV_RUL_2025_4],
    reason: 'Schedule A instructions, line 5a: mandatory contributions to state family leave programs; Rev. Rul. 2025-4: employee contributions to a state paid family and medical leave program are state income tax.',
  },
};

const HI_TDI_ABOUT = 'https://labor.hawaii.gov/dcd/home/about-tdi/';
const HI_TDI_2026 = 'https://labor.hawaii.gov/dcd/files/2025/12/2026-Maximum-Weekly-Wage-Base.pdf';
const HI_N11_INSTRUCTIONS_2025 = 'https://files.hawaii.gov/tax/forms/2025/n11ins.pdf';

/**
 * Hawaii Temporary Disability Insurance, read 2026-12-10 on the Disability Compensation Division's "About TDI" page:
 * the employer may share the cost of its TDI plan with employees, but "the employee's contribution cannot exceed 0.5%
 * of the employee's weekly wages, nor the maximum weekly deduction"; and the 2026 notice (December 10, 2025): maximum
 * weekly wage base $1,500.21, "Maximum Weekly Deduction ... 7.50". The limit belongs to each employer's own plan, so
 * nothing is pooled across employers. The 2024 and 2025 notices (newWBA.pdf and 2025-Max-Weekly-Wage-Base-Rev-2025.03.pdf
 * on labor.hawaii.gov) could not be fetched, so those years have no figures here and the amount is shown unchecked.
 * The N-11 instructions (2025) have no line for TDI. Not on the IRS Schedule A list: contributions go toward the
 * employer's insurance premium, not a state fund.
 */
const HI_TDI: PayrollContributionDefinition = {
  id: 'hi_temporary_disability_insurance',
  state: 'HI',
  name: 'Hawaii Temporary Disability Insurance (TDI) employee contribution',
  shortName: 'HI TDI',
  labelWithState: /^(HI|HAWAII)(TDI|SDI|DI|DISABILITY)$|^TDIHI$/,
  labelWithoutState: /^(TDI|SDI)$/,
  years: {
    2026: { employeeRate: 0.005, wageBasePerEmployer: null, maxPerEmployer: null, maxPerWeek: 7.50, sources: [HI_TDI_2026, HI_TDI_ABOUT, HI_N11_INSTRUCTIONS_2025] },
  },
  excessAcrossEmployers: 'each_employer_separately',
  excessRecovery: 'Hawaii TDI is each employer\'s own insurance plan: each may deduct up to 0.5% of the weekly wages it pays, up to the weekly maximum, and nothing is refunded for paying into more than one. The N-11 has no line for it; ask the employer about an amount over its limit.',
  federal: {
    treatment: 'not_state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025],
    reason: 'the Schedule A line 5a list of state disability and unemployment funds does not include Hawaii, whose TDI is paid toward the employer\'s private insurance plan, not a state fund.',
  },
};

const IRS_PUBLICATION_15_2025 = 'https://www.irs.gov/pub/irs-prior/p15--2025.pdf';
const IRS_PUBLICATION_15_2026 = 'https://www.irs.gov/pub/irs-pdf/p15.pdf';
const PFML_FEDERAL = {
  treatment: 'state_income_tax' as const,
  sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025, IRS_REV_RUL_2025_4],
  reason: 'Rev. Rul. 2025-4: employee contributions to a state paid family and medical leave fund are state income tax; for 2024, the Schedule A line 5a instructions list mandatory contributions to state family leave programs.',
};
/** What every paid family and medical leave programme without a published multi-employer refund tells the user. */
const ASK_THE_PROGRAM = 'If you think you paid too much across jobs, ask the program; the state income tax return has no line for it.';

const PA_EMPLOYEE_WITHHOLDING = 'https://www.pa.gov/agencies/dli/resources/for-employers-and-educators/how-to-file/uc-tax/employee-withholding.html';

/**
 * Pennsylvania employee unemployment compensation contribution, read 2026-12-10 on the Department of Labor and
 * Industry's "Employee Withholding" page: "2023 and thereafter 0.07% (.0007)", withheld on "total gross wages earned in
 * covered employment", with no wage limit. No maximum, so no excess.
 */
const PA_UC: PayrollContributionDefinition = {
  id: 'pa_unemployment_compensation',
  state: 'PA',
  name: 'Pennsylvania employee unemployment compensation (UC) contribution',
  shortName: 'PA UC',
  labelWithState: /^(PA|PENN|PENNSYLVANIA)(UC|SUI|UI|UCEE|UCTAX|SUIEE|SUTA|UNEMPLOYMENT|UCEMPLOYEE)$|^(UC|SUI)PA$/,
  labelWithoutState: /^(UC|SUI|UI)$/,
  years: {
    2024: { employeeRate: 0.0007, wageBasePerEmployer: null, maxPerEmployer: null, sources: [PA_EMPLOYEE_WITHHOLDING] },
    2025: { employeeRate: 0.0007, wageBasePerEmployer: null, maxPerEmployer: null, sources: [PA_EMPLOYEE_WITHHOLDING] },
    2026: { employeeRate: 0.0007, wageBasePerEmployer: null, maxPerEmployer: null, sources: [PA_EMPLOYEE_WITHHOLDING] },
  },
  excessAcrossEmployers: 'no_maximum',
  excessRecovery: 'The Pennsylvania employee UC contribution is on all gross wages, with no maximum, so nothing is over-withheld by having two employers. An amount withheld in error is the employer\'s to refund.',
  federal: { treatment: 'state_income_tax', sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025], reason: 'Schedule A instructions, line 5a: mandatory contributions to the Pennsylvania state unemployment fund.' },
};

const WA_PFML_2024 = 'https://esd.wa.gov/newsroom/paid-leave-2024-premiums';
const WA_PFML_2025 = 'https://esd.wa.gov/about-us/news-release/2024/paid-family-medical-leave-premiums-increase-2025';
const WA_PFML_2026 = 'https://esd.wa.gov/about-us/news-release/2025/paid-family-medical-leave-premium-rate-increases-113-2026';
const WA_EMPLOYER_ROLES = 'https://paidleave.wa.gov/employer-roles-responsibilities/';
const WA_RCW_50A_10_030 = 'https://app.leg.wa.gov/RCW/default.aspx?cite=50A.10.030';
const WA_RCW_50B_04_080 = 'https://app.leg.wa.gov/RCW/default.aspx?cite=50B.04.080';

/**
 * Washington Paid Family and Medical Leave, read 2026-12-10 on the Employment Security Department: the 2024 release
 * ("The premium rate will be 0.74% ... employees will pay 71.43%"), the 2025 release (0.92%, "employees will pay
 * 71.52%") and the 2026 release (1.13%, 71.43%); the employer page: premiums on "gross wages, not including tips, up to
 * the 2026 Social Security cap ($184,500)"; RCW 50A.10.030(4): the wage limit "is equal to the maximum wages subject to
 * taxation for social security". The employee rate is the published share of the total rate (0.74% x 71.43%, and so
 * on); Social Security wage bases from IRS Publication 15. ESD's employer toolkit, which the search engine quotes on
 * workers with two jobs, could not be fetched (it answered with an HTML page), so no rule on multiple employers is used.
 */
const WA_PFML: PayrollContributionDefinition = {
  id: 'wa_paid_family_medical_leave',
  state: 'WA',
  name: 'Washington Paid Family and Medical Leave employee premium',
  shortName: 'WA PFML',
  labelWithState: /^(WA|WASH|WASHINGTON)(PFML|PFL|PML|FML|FMLI|PFMLI|PAIDLEAVE|FLI|MLI|FAMLI|PFMLEE)$|^(PFML|PFL)WA$/,
  labelWithoutState: /^(PFML|PFMLI|FMLI)$/,
  years: {
    2024: { employeeRate: 0.0074 * 0.7143, wageBasePerEmployer: 168600, maxPerEmployer: 891.19, sources: [WA_PFML_2024, WA_RCW_50A_10_030, IRS_PUBLICATION_15_2024] },
    2025: { employeeRate: 0.0092 * 0.7152, wageBasePerEmployer: 176100, maxPerEmployer: 1158.71, sources: [WA_PFML_2025, WA_RCW_50A_10_030, IRS_PUBLICATION_15_2025] },
    2026: { employeeRate: 0.0113 * 0.7143, wageBasePerEmployer: 184500, maxPerEmployer: 1489.21, sources: [WA_PFML_2026, WA_EMPLOYER_ROLES] },
  },
  excessAcrossEmployers: 'refund_not_published',
  excessRecovery: 'Washington applies the Social Security wage cap to the premiums each employer reports. If you think you paid too much across jobs, ask the Employment Security Department; Washington has no income tax return.',
  federal: PFML_FEDERAL,
};

/**
 * WA Cares Fund (long-term services and supports), read 2026-12-10: RCW 50B.04.080(1): "beginning July 1, 2023, the
 * employment security department shall assess for each individual in employment with an employer a premium ... The
 * initial premium rate is .58 percent of the individual's wages"; the Paid Leave employer page: "The WA Cares premium
 * rate is 0.58 percent of each employee's gross wages— there is no Social Security cap. The WA Cares premium is paid
 * by the employee." Not paid family leave, and not on the Schedule A line 5a list.
 */
const WA_CARES: PayrollContributionDefinition = {
  id: 'wa_cares_long_term_care',
  state: 'WA',
  name: 'WA Cares Fund long-term care premium',
  shortName: 'WA Cares',
  labelWithState: /^(WA|WASH|WASHINGTON)(CARES|CARESFUND|LTC|LTCI|LTSS|LONGTERMCARE|WACARES)$|^WACARES(FUND)?$|^(LTC|LTSS)WA$/,
  labelWithoutState: /^(LTC|LTSS|CARES)$/,
  years: {
    2024: { employeeRate: 0.0058, wageBasePerEmployer: null, maxPerEmployer: null, sources: [WA_RCW_50B_04_080] },
    2025: { employeeRate: 0.0058, wageBasePerEmployer: null, maxPerEmployer: null, sources: [WA_RCW_50B_04_080] },
    2026: { employeeRate: 0.0058, wageBasePerEmployer: null, maxPerEmployer: null, sources: [WA_RCW_50B_04_080, WA_EMPLOYER_ROLES] },
  },
  excessAcrossEmployers: 'no_maximum',
  excessRecovery: 'The WA Cares premium is on all wages, with no Social Security cap, so having two employers does not make it too much. Washington has no income tax return.',
  federal: {
    treatment: 'not_state_income_tax',
    sources: [IRS_SCHEDULE_A_2024, IRS_SCHEDULE_A_2025, IRS_REV_RUL_2025_4],
    reason: 'it is a long-term care insurance premium, not a paid family or medical leave contribution (Rev. Rul. 2025-4) and not on the Schedule A line 5a list of state funds.',
  },
};

const CT_CONTRIBUTIONS = 'https://www.ctpaidleave.org/how-ct-paid-leave-works/contributions';
const CT_WORKER_GUIDE = 'https://www.ctpaidleave.org/-/media/ctpl/english-pdfs-and-docs/employee-resource-pdfs/ctpl-employee-fact-sheet-english-rev-0523.pdf';

/**
 * Connecticut Paid Leave, read 2026-12-10 on the CT Paid Leave Authority: the Guide for Workers (updated October 2024):
 * "Employees have contributions of 1/2 of 1% (0.5%) of their wages deducted", "up to the defined Social Security wage
 * base"; the Contributions page: "Employers deduct 0.5% from an employee's pay"; "If an employee works for more than one
 * employer, each employer will be required to continue remitting the contributions until the employee reaches the
 * Social Security contribution limit with that employer. If this process results in an overpayment of contributions,
 * the employee may apply to the CT Paid Leave Authority for a refund of the overpayment", by the Contact Us form
 * ("Employee Overpayment Reimbursement"), with proof of year-end earnings, not for the current year.
 */
const CT_PAID_LEAVE: PayrollContributionDefinition = {
  id: 'ct_paid_leave',
  state: 'CT',
  name: 'Connecticut Paid Leave employee contribution',
  shortName: 'CT Paid Leave',
  labelWithState: /^(CT|CONN|CONNECTICUT)(PL|PFL|PFML|FMLI|PFMLI|PAIDLEAVE|CTPL)$|^CTPL$|^(PFML|PL)CT$/,
  labelWithoutState: /^(PFML|FMLI|PFMLI)$/,
  years: {
    2024: { employeeRate: 0.005, wageBasePerEmployer: 168600, maxPerEmployer: 843.00, sources: [CT_WORKER_GUIDE, IRS_PUBLICATION_15_2024] },
    2025: { employeeRate: 0.005, wageBasePerEmployer: 176100, maxPerEmployer: 880.50, sources: [CT_CONTRIBUTIONS, CT_WORKER_GUIDE, IRS_PUBLICATION_15_2025] },
    2026: { employeeRate: 0.005, wageBasePerEmployer: 184500, maxPerEmployer: 922.50, sources: [CT_CONTRIBUTIONS, IRS_PUBLICATION_15_2026] },
  },
  excessAcrossEmployers: 'claim_with_state_agency',
  excessRecovery: 'The CT Paid Leave Authority refunds the overpayment, not the CT-1040: apply after the year ends through the Authority\'s Contact Us form, choosing "Employee Overpayment Reimbursement", with proof of your year-end earnings (your W-2s).',
  federal: PFML_FEDERAL,
};

const CO_FAMLI_EMPLOYERS = 'https://famli.colorado.gov/employers';
const CO_SB25_144 = 'https://content.leg.colorado.gov/sites/default/files/documents/2025A/bills/2025a_144_rev.pdf';

/**
 * Colorado Family and Medical Leave Insurance (FAMLI), read 2026-12-10: SB 25-144 amending C.R.S. 8-13.3-507(3): "From
 * January 1, 2023, through December 31, 2025, the premium amount is nine-tenths of one percent of wages per employee"
 * and 0.88 percent for 2026; the FAMLI employers page: "employees are never required to pay more than 50% of the total
 * premium" and "Premiums are paid on wages up to the Federal Social Security Wage Cap". So the employee's most is
 * 0.45% (2024, 2025) and 0.44% (2026) of wages up to the Social Security wage base (IRS Publication 15).
 */
const CO_FAMLI: PayrollContributionDefinition = {
  id: 'co_paid_family_medical_leave',
  state: 'CO',
  name: 'Colorado Family and Medical Leave Insurance (FAMLI) employee premium',
  shortName: 'CO FAMLI',
  labelWithState: /^(CO|COLO|COLORADO)(FAMLI|PFML|PFL|FML|FAMLIEE|PAIDLEAVE)$|^FAMLI(CO|EE)?$/,
  labelWithoutState: /^(PFML)$/,
  years: {
    2024: { employeeRate: 0.0045, wageBasePerEmployer: 168600, maxPerEmployer: 758.70, sources: [CO_SB25_144, CO_FAMLI_EMPLOYERS, IRS_PUBLICATION_15_2024] },
    2025: { employeeRate: 0.0045, wageBasePerEmployer: 176100, maxPerEmployer: 792.45, sources: [CO_SB25_144, CO_FAMLI_EMPLOYERS, IRS_PUBLICATION_15_2025] },
    2026: { employeeRate: 0.0044, wageBasePerEmployer: 184500, maxPerEmployer: 811.80, sources: [CO_SB25_144, CO_FAMLI_EMPLOYERS, IRS_PUBLICATION_15_2026] },
  },
  excessAcrossEmployers: 'refund_not_published',
  excessRecovery: `Colorado's FAMLI Division applies the Social Security wage cap to each employer's premiums. ${ASK_THE_PROGRAM}`,
  federal: PFML_FEDERAL,
};

const ME_PFML_FAQ = 'https://www.maine.gov/paidleave/docs/2024/pfml/languages/englishfaq09122024.pdf';

/**
 * Maine Paid Family and Medical Leave, read 2026-12-10 in the Department of Labor's FAQ (September 2024): contributions
 * "begin on January 1, 2025"; "For calendar years 2025-2027, the combined contribution rate is set at either 0.5 or 1
 * percent of wages": employers with 15 or more employees pay 1 percent "and may deduct up to half", smaller employers
 * 0.5 percent and "may deduct the entire amount" (so 0.5% at most either way); "Wages exclude amounts above the annual
 * base limit set by the U.S. Social Security Administration". Nothing in 2024.
 */
const ME_PFML: PayrollContributionDefinition = {
  id: 'me_paid_family_medical_leave',
  state: 'ME',
  name: 'Maine Paid Family and Medical Leave employee contribution',
  shortName: 'ME PFML',
  labelWithState: /^(ME|MAINE)(PFML|PFL|FML|PL|PAIDLEAVE|PFMLEE)$|^(PFML)ME$/,
  labelWithoutState: /^(PFML)$/,
  years: {
    2025: { employeeRate: 0.005, wageBasePerEmployer: 176100, maxPerEmployer: 880.50, sources: [ME_PFML_FAQ, IRS_PUBLICATION_15_2025] },
    2026: { employeeRate: 0.005, wageBasePerEmployer: 184500, maxPerEmployer: 922.50, sources: [ME_PFML_FAQ, IRS_PUBLICATION_15_2026] },
  },
  excessAcrossEmployers: 'refund_not_published',
  excessRecovery: `Maine applies the Social Security wage limit to each employer's wages. ${ASK_THE_PROGRAM}`,
  federal: PFML_FEDERAL,
};

const MN_HOW_PAID_LEAVE_WORKS = 'https://pl.mn.gov/individuals/how-paid-leave-works';
const MN_SMALL_EMPLOYER_RATE = 'https://mn.gov/deed/assets/paid-leave-small-employer-premium-rate-designation-acc_tcm1045-716947.pdf';

/**
 * Minnesota Paid Leave, read 2026-12-10: "For 2026 and 2027, the premium rate is 0.88 percent ... Employers can collect
 * up to 0.44 percent from employees" (pl.mn.gov); DEED's small employer rate notice: "0.88% of wages paid to employees
 * up to the Social Security withholding limit, rounded to the nearest thousand dollars (currently $185,000)". Premiums
 * start in 2026; nothing in 2024 or 2025.
 */
const MN_PAID_LEAVE: PayrollContributionDefinition = {
  id: 'mn_paid_leave',
  state: 'MN',
  name: 'Minnesota Paid Leave employee premium',
  shortName: 'MN Paid Leave',
  labelWithState: /^(MN|MINN|MINNESOTA)(PL|PFML|PFL|PAIDLEAVE|MNPL|PLEE)$|^MNPL$|^(PFML|PL)MN$/,
  labelWithoutState: /^(PFML)$/,
  years: {
    2026: { employeeRate: 0.0044, wageBasePerEmployer: 185000, maxPerEmployer: 814.00, sources: [MN_HOW_PAID_LEAVE_WORKS, MN_SMALL_EMPLOYER_RATE] },
  },
  excessAcrossEmployers: 'refund_not_published',
  excessRecovery: `Minnesota applies its wage limit to the wages each employer pays. ${ASK_THE_PROGRAM}`,
  federal: PFML_FEDERAL,
};

const DE_START_OF_CONTRIBUTIONS = 'https://laborfiles.delaware.gov/main/pfl/Notice_of_the_Start_of_Contributions.pdf';

/**
 * Delaware Paid Leave, read 2026-12-10 in the Department of Labor's "Notice that Payroll Deductions for Delaware Paid
 * Leave are Starting": from January 1, 2025, "Employers can require their employees to pay up to 0.4% of covered wages
 * (or 0.16%, if the employer is only mandated to provide Parental Leave). In any year, 'covered wages' are limited to the
 * same maximum as is used for Social Security taxes." Nothing in 2024. The rate is recalculated from 2027.
 */
const DE_PAID_LEAVE: PayrollContributionDefinition = {
  id: 'de_paid_leave',
  state: 'DE',
  name: 'Delaware Paid Leave employee contribution',
  shortName: 'DE Paid Leave',
  labelWithState: /^(DE|DEL|DELAWARE)(PL|PFL|PFML|DPL|PAIDLEAVE|FML)$|^DPL$|^(PFML|PL)DE$/,
  labelWithoutState: /^(PFML|DPL)$/,
  years: {
    2025: { employeeRate: 0.004, wageBasePerEmployer: 176100, maxPerEmployer: 704.40, sources: [DE_START_OF_CONTRIBUTIONS, IRS_PUBLICATION_15_2025] },
    2026: { employeeRate: 0.004, wageBasePerEmployer: 184500, maxPerEmployer: 738.00, sources: [DE_START_OF_CONTRIBUTIONS, IRS_PUBLICATION_15_2026] },
  },
  excessAcrossEmployers: 'refund_not_published',
  excessRecovery: `Delaware limits covered wages to the Social Security maximum for each employer's contributions. ${ASK_THE_PROGRAM}`,
  federal: PFML_FEDERAL,
};

/** Every contribution the app knows, in state order. */
export const PAYROLL_CONTRIBUTIONS: PayrollContributionDefinition[] = [AK_UI, CA_SDI, CO_FAMLI, CT_PAID_LEAVE, DE_PAID_LEAVE, HI_TDI, ME_PFML, MN_PAID_LEAVE, NJ_UI, NJ_DI, NJ_FLI, NY_PFL, NY_DBL, OR_PAID_LEAVE, PA_UC, RI_TDI, WA_PFML, WA_CARES];

// ---------------------------------------------------------------------------------------------------------------
// Recognising box 14 and box 20 labels.
// ---------------------------------------------------------------------------------------------------------------

/** A label in upper case with everything but letters and digits removed ("NJ UI/WF/SWF" is "NJUIWFSWF"). */
export function normalizedPayrollLabel(label: string): string {
  return String(label || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** The two-letter states of a W-2's state lines (boxes 15), or the resident state when the W-2 has none. */
export function w2StatesOf(w: W2Data, residentState: string): string[] {
  const states = (w.states || []).map(s => String(s.state || '').toUpperCase().trim()).filter(Boolean);
  return states.length ? Array.from(new Set(states)) : [String(residentState || '').toUpperCase().trim()].filter(Boolean);
}

/**
 * The contribution a label names: one whose label with its state matches (when several do, the one whose state is on
 * the W-2), or else the only one whose label without a state matches and whose state is on the W-2. Null when the label
 * names none, or could name more than one.
 */
export function recognizePayrollContributionLabel(label: string, w2States: string[], definitions: PayrollContributionDefinition[] = PAYROLL_CONTRIBUTIONS): PayrollContributionId | null {
  const n = normalizedPayrollLabel(label);
  if (!n) return null;
  const withState = definitions.filter(d => d.labelWithState.test(n));
  if (withState.length === 1) return withState[0].id;
  if (withState.length > 1) {
    const onW2 = withState.filter(d => w2States.includes(d.state));
    return onW2.length === 1 ? onW2[0].id : null;
  }
  const withoutState = definitions.filter(d => d.labelWithoutState && d.labelWithoutState.test(n) && w2States.includes(d.state));
  return withoutState.length === 1 ? withoutState[0].id : null;
}

/**
 * The contribution a box 14 amount is: the one picked for a 'state_benefit_fund' amount, or else the one its label
 * names. An amount with no kind (saved before box 14 kinds existed, or imported) is read by its label too. Any other
 * kind ('other', railroad, overtime, tips) is never a contribution.
 */
export function box14ItemPayrollContribution(item: W2Box14Item, w2States: string[], definitions: PayrollContributionDefinition[] = PAYROLL_CONTRIBUTIONS): PayrollContributionId | null {
  if (item.kind && item.kind !== 'state_benefit_fund') return null;
  if (item.kind === 'state_benefit_fund' && item.payrollContribution && definitions.some(d => d.id === item.payrollContribution)) return item.payrollContribution;
  return recognizePayrollContributionLabel(item.label, w2States, definitions);
}

// ---------------------------------------------------------------------------------------------------------------
// The computation.
// ---------------------------------------------------------------------------------------------------------------

/** One contribution amount on one W-2. */
export interface PayrollContributionAmount {
  contribution: PayrollContributionId;
  state: string;
  person: PersonRole;
  /** Index of the W-2 in the input's list. */
  w2Index: number;
  employerKey: string;
  employerName: string;
  amount: number;
  /** Box 14, or box 19 with the programme named in box 20 (already in Schedule A line 5a as local tax withheld). */
  reportedIn: 'box14' | 'box19';
  sourceId: string;
}

/** One employer's withholding of one contribution from one person. */
export interface PayrollContributionEmployer {
  employerKey: string;
  employerName: string;
  amount: number;
  /** The amount, but not more than the yearly maximum (what a claim form takes for this employer). */
  amountUpToMaximum: number;
  /** What this employer withheld over the yearly maximum: the employer refunds it. */
  overMaximum: number;
  sourceIds: string[];
}

/** One contribution of one person for the year. */
export interface PayrollContributionPerson {
  /** `<contribution>-<person>`, for case paths. */
  id: string;
  contribution: PayrollContributionId;
  state: string;
  person: PersonRole;
  shortName: string;
  total: number;
  employers: PayrollContributionEmployer[];
  employerCount: number;
  /** The yearly maximum per employer for the year (a weekly limit times 53), or null when there is none. */
  maximum: number | null;
  /** The employers' amounts, each not more than the maximum (Form NJ-2450 line 2). */
  totalUpToEachEmployersMaximum: number;
  /** Over the maximum withheld by single employers: refunded by those employers, never on a return. */
  overWithheldBySingleEmployers: number;
  /**
   * What two or more employers together withheld over the maximum and the state gives back (a credit on its return or
   * a refund claim with its agency): 0 under the claim form's minimum or when each employer's maximum stands alone.
   */
  excessAcrossEmployers: number;
  notes: string[];
}

export interface PayrollContributionsResult {
  year: TaxYear;
  amounts: PayrollContributionAmount[];
  people: PayrollContributionPerson[];
  /** Box 14 contributions that are state income tax and not already in box 19: added to Schedule A line 5a. */
  scheduleALine5aAddition: number;
  /** Box 19 amounts that are contributions but not state income tax: taken out of Schedule A line 5a. */
  scheduleALine5aRemoval: number;
  /** Notes for each state's return (and for a state with no return, read from here). */
  notesByState: Record<string, string[]>;
}

const cents = (n: number): number => Math.round(n * 100) / 100;
const money = (n: number): string => `$${cents(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percent = (rate: number): string => `${Math.round(rate * 1000000) / 10000}%`;

/** The yearly maximum one employer may withhold: the published one, or a weekly limit times 53 paydays. */
export function yearlyMaximumPerEmployer(rules: PayrollContributionYearRules | undefined): number | null {
  if (!rules) return null;
  if (rules.maxPerEmployer !== null) return rules.maxPerEmployer;
  return rules.maxPerWeek !== undefined ? cents(rules.maxPerWeek * MAX_WEEKLY_PAYDAYS_IN_YEAR) : null;
}

/** The employer a W-2 is from: its EIN (digits only), else its name, else the W-2 itself. */
function employerKeyOf(w: W2Data, index: number): string {
  const ein = String(w.ein || '').replace(/\D/g, '');
  if (ein) return `ein:${ein}`;
  const name = String(w.employer || '').trim().toLowerCase();
  return name ? `name:${name}` : `w2:${w.id ?? index}`;
}

/**
 * The contributions on the W-2s of the year, per person and contribution, with the excess across employers and the
 * Schedule A line 5a amounts. `definitions` is the table of contributions (a test passes a made-up one).
 */
export function computePayrollContributions(year: TaxYear, w2s: W2Data[], residentState: string, definitions: PayrollContributionDefinition[] = PAYROLL_CONTRIBUTIONS): PayrollContributionsResult {
  const byId = new Map(definitions.map(d => [d.id, d]));
  const amounts: PayrollContributionAmount[] = [];
  const notesByState: Record<string, string[]> = {};
  const note = (state: string, text: string): void => { (notesByState[state] ??= []).push(text); };
  let scheduleALine5aAddition = 0;
  let scheduleALine5aRemoval = 0;

  (w2s || []).forEach((w, w2Index) => {
    const person: PersonRole = w.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const states = w2StatesOf(w, residentState);
    const employerKey = employerKeyOf(w, w2Index);
    const employerName = String(w.employer || '').trim() || `W-2 ${w2Index + 1}`;
    // Box 19 amounts whose box 20 names a contribution.
    const inBox19 = new Set<PayrollContributionId>();
    (w.states || []).forEach((s, lineIndex) => {
      const amount = Math.max(0, Number(s.localTaxWithheld) || 0);
      if (!amount || !s.localityName) return;
      const lineState = String(s.state || residentState || '').toUpperCase().trim();
      const id = recognizePayrollContributionLabel(s.localityName, [lineState], definitions);
      if (!id) return;
      const def = byId.get(id)!;
      inBox19.add(id);
      amounts.push({ contribution: id, state: def.state, person, w2Index, employerKey, employerName, amount: cents(amount), reportedIn: 'box19', sourceId: `w2-${w.id ?? w2Index}-state-${s.id ?? lineIndex}-box19` });
      if (def.federal.treatment !== 'state_income_tax') {
        scheduleALine5aRemoval += amount;
        note(def.state, `${employerName}: the ${money(amount)} in box 19 is ${def.shortName} (box 20 "${s.localityName}"), which is not state income tax for federal Schedule A, so it is left out of line 5a. ${def.federal.reason}`);
      }
    });
    (w.box14Items || []).forEach((item, itemIndex) => {
      const amount = Math.max(0, Number(item.amount) || 0);
      if (!amount) return;
      const id = box14ItemPayrollContribution(item, states, definitions);
      if (!id) {
        if (item.kind === 'state_benefit_fund') {
          states.forEach(st => note(st, `${employerName}: box 14 "${item.label}" (${money(amount)}) is marked as a state contribution, but the app cannot tell which one. Pick it from the list under the W-2; until then it has no effect.`));
        }
        return;
      }
      const def = byId.get(id)!;
      if (inBox19.has(id)) {
        const box19 = amounts.filter(a => a.w2Index === w2Index && a.contribution === id && a.reportedIn === 'box19').reduce((t, a) => t + a.amount, 0);
        note(def.state, `${employerName}: ${def.shortName} is in both box 14 (${money(amount)}) and box 19 (${money(box19)}); it is counted once, from box 19.`);
        return;
      }
      amounts.push({ contribution: id, state: def.state, person, w2Index, employerKey, employerName, amount: cents(amount), reportedIn: 'box14', sourceId: `w2-${w.id ?? w2Index}-box14-${itemIndex}` });
      if (def.federal.treatment === 'state_income_tax') scheduleALine5aAddition += amount;
    });
  });

  // Per person and contribution.
  const people: PayrollContributionPerson[] = [];
  const groups = new Map<string, PayrollContributionAmount[]>();
  amounts.forEach(a => {
    const key = `${a.contribution}-${a.person}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(a);
  });
  groups.forEach((list, id) => {
    const def = byId.get(list[0].contribution)!;
    const person = list[0].person;
    const rules = def.years[year];
    const maximum = yearlyMaximumPerEmployer(rules);
    const whose = person === 'spouse' ? 'Your spouse\'s' : 'Your';
    const employers: PayrollContributionEmployer[] = [];
    list.forEach(a => {
      let e = employers.find(x => x.employerKey === a.employerKey);
      if (!e) { e = { employerKey: a.employerKey, employerName: a.employerName, amount: 0, amountUpToMaximum: 0, overMaximum: 0, sourceIds: [] }; employers.push(e); }
      e.amount = cents(e.amount + a.amount);
      e.sourceIds.push(a.sourceId);
    });
    employers.forEach(e => {
      e.amountUpToMaximum = maximum === null ? e.amount : Math.min(e.amount, maximum);
      e.overMaximum = cents(e.amount - e.amountUpToMaximum);
    });
    const total = cents(employers.reduce((t, e) => t + e.amount, 0));
    const totalUpToEachEmployersMaximum = cents(employers.reduce((t, e) => t + e.amountUpToMaximum, 0));
    const overWithheldBySingleEmployers = cents(employers.reduce((t, e) => t + e.overMaximum, 0));
    const notes: string[] = [];
    if (!rules) {
      notes.push(`${whose} ${def.shortName}: the app has no ${def.name} figures for ${year}, so the amount withheld (${money(total)}) is not checked against a maximum.`);
    } else {
      const base = rules.wageBasePerEmployer !== null ? `on wages up to ${money(rules.wageBasePerEmployer)} per employer`
        : rules.maxPerEmployer !== null ? 'of wages' : 'on all wages';
      const limit = maximum === null ? 'no yearly maximum'
        : rules.maxPerEmployer !== null ? `a yearly maximum of ${money(maximum)} per employer`
          : `a weekly maximum of ${money(rules.maxPerWeek || 0)} per employer`;
      notes.push(`${whose} ${def.shortName} withheld: ${money(total)} (${year}: ${percent(rules.employeeRate)} ${base}, ${limit}).`);
      if (rules.carriedFrom) notes.push(`${def.shortName}: the ${year} figures are not published yet; the ${rules.carriedFrom} figures are used.`);
    }
    employers.filter(e => e.overMaximum > 0).forEach(e => {
      notes.push(`${e.employerName} withheld ${money(e.amount)} of ${def.shortName}, more than the ${year} maximum of ${money(maximum || 0)}. The ${money(e.overMaximum)} over the maximum was withheld in error and is refunded by that employer, not on any return: ask the employer.`);
    });
    let excessAcrossEmployers = 0;
    if (maximum !== null && employers.length >= 2 && totalUpToEachEmployersMaximum > maximum) {
      const excess = cents(totalUpToEachEmployersMaximum - maximum);
      if (def.excessAcrossEmployers === 'refund_not_published') {
        notes.push(`${def.shortName}: your employers together withheld ${money(totalUpToEachEmployersMaximum)}, ${money(excess)} more than one employer's ${year} maximum of ${money(maximum)}. The program's published guidance does not say whether that is refunded, so the app claims nothing. ${def.excessRecovery}`);
      } else if (def.excessAcrossEmployers === 'each_employer_separately') {
        notes.push(`${def.shortName}: your employers together withheld ${money(totalUpToEachEmployersMaximum)}, more than one employer's maximum of ${money(maximum)}, but the maximum applies to each employer separately, so nothing is refunded. ${def.excessRecovery}`);
      } else if (def.minimumClaim !== undefined && excess < def.minimumClaim) {
        notes.push(`${def.shortName}: your employers together withheld ${money(excess)} over the ${year} maximum of ${money(maximum)}, less than the ${money(def.minimumClaim)} the claim needs, so nothing is claimed.`);
      } else {
        excessAcrossEmployers = excess;
        notes.push(`${def.shortName}: your ${employers.length} employers together withheld ${money(totalUpToEachEmployersMaximum)} (each counted up to the maximum), ${money(excess)} more than the ${year} maximum of ${money(maximum)}. ${def.excessRecovery}`);
      }
    }
    notes.push(def.federal.treatment === 'state_income_tax'
      ? `Federal: ${def.shortName} is state income tax on Schedule A line 5a if you itemize (${def.federal.reason})`
      : `Federal: ${def.shortName} is not deductible on Schedule A (${def.federal.reason})`);
    notes.forEach(n => note(def.state, n));
    people.push({ id, contribution: def.id, state: def.state, person, shortName: def.shortName, total, employers, employerCount: employers.length, maximum, totalUpToEachEmployersMaximum, overWithheldBySingleEmployers, excessAcrossEmployers, notes });
  });

  return { year, amounts, people, scheduleALine5aAddition: cents(scheduleALine5aAddition), scheduleALine5aRemoval: cents(scheduleALine5aRemoval), notesByState };
}

/** The people's results for one contribution (both spouses on a joint return). */
export function payrollContributionPeople(result: PayrollContributionsResult | undefined, id: PayrollContributionId): PayrollContributionPerson[] {
  return (result?.people || []).filter(p => p.contribution === id);
}

/** The choices the W-2 screen offers for a 'state_benefit_fund' box 14 amount. */
export function payrollContributionChoices(definitions: PayrollContributionDefinition[] = PAYROLL_CONTRIBUTIONS): [PayrollContributionId, string][] {
  return definitions.map(d => [d.id, `${d.state}: ${d.name}`]);
}
