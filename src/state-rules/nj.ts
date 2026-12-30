/**
 * New Jersey (WP-S1): resident Form NJ-1040 for tax years 2024, 2025 and 2026, line by line.
 *
 * Sources, read 2026-11-30 on nj.gov (treasury/taxation/pdf/...):
 * - NJ-1040 instruction booklets: other_forms/tgi-ee/2024/1040i.pdf and tgi-ee/2025/1040i.pdf: filing threshold
 *   (p. 3), rounding (p. 4), exemptions lines 6-13 (pp. 6-7), income lines 15-27 (pp. 7-20) with Schedule NJ-DOP,
 *   pension exclusions lines 28a-28c and Worksheet D (pp. 20-22), deductions lines 30-39 with Worksheet F (pp. 23-25),
 *   property tax deduction / credit with Worksheets G and H (pp. 25-30), line 43 and the Tax Table (pp. 31, 54-62),
 *   Tax Rate Schedules (p. 63), use tax Worksheet K (pp. 35-36), credits and payments lines 55-80 (pp. 41-45).
 * - Form NJ-1040 for 2024 and 2025; the Tax Rate Schedules (current/njtaxratesch.pdf).
 * - 2026 (read 2026-12-26): current/1040.pdf, current/1040i.pdf, current/1040nr.pdf and current/1040nri.pdf, final. Compared
 *   whole with 2025: the lines, rates, Tax Table and amounts are the same, except the child tax credit (line 65), the
 *   NJEITC amount for filers who miss only the federal age test (line 58) and a new item on the list of exempt income,
 *   gain on qualified small business stock "to the extent the gains are excluded for federal income tax purposes"
 *   (p. 9). That exemption is P.L. 2025, c. 67 (C.54A:6-34), for "taxable years beginning on or after the January 1 next
 *   following the date of enactment" (June 30, 2025; read 2026-12-27 at pub.njleg.state.nj.us/Bills/2024/PL25/67_.HTM), so
 *   2024 and 2025 returns add back the gain left out federally. Form NJ-1040X is discontinued for 2026: an amended return is a new NJ-1040 with an oval filled in.
 *
 * New Jersey does not start from federal AGI. It adds up categories of income (wages from W-2 box 16, interest,
 * dividends, net business profits, net gains, pensions, partnership and S corporation income, rents, gambling,
 * alimony, other); a net loss in a category is reported as nothing and cannot reduce another category. Social Security,
 * unemployment, U.S. obligation interest and military pensions are not taxed.
 *
 * Part-year residents (WP-M1): NJ-1040 for the resident period, `computeNjPartYear`.
 *
 * Nonresidents (WP-M2): Form NJ-1040NR, `computeNjNonresident` (2024 to 2026 NJ-1040NR and instructions, read
 * 2026-12-03 and 2026-12-26 at other_forms/tgi-ee/<year>/1040nr(i).pdf and current/1040nr(i).pdf): column A the NJ-1040 lines 15-39 as
 * for a resident, column B the New Jersey source part, the tax on line 39 times line 29 B / line 29 A. Credit for taxes
 * paid to other jurisdictions (WP-M2): Schedule NJ-COJ with Worksheet I, `njScheduleCoj` (NJ-1040 instructions pp.
 * 31-35, 2024 to 2026).
 *
 * Excess UI/WF/SWF, DI and FLI contributions (WP-P1): Form NJ-2450 for each person, `njForm2450`, from the W-2 amounts
 * read by src/state-rules/payroll-contributions.ts (rates, wage bases and maxima there), on NJ-1040 lines 59-61 and
 * NJ-1040NR lines 53-55 as refundable credits.
 * Left to other packages: the return itself (WP-O3).
 * No NJ city taxes income.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import type { BracketDef } from '../types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { retirementDistributionsWithCorrective, form4797Amounts, bracketTax, creditableReturns, dollars, num, otherStateBase, sourcedWhileResident, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding, typedOtherIncomeOfPerson } from './common.js';
import { lumpSumForms, lumpSumLeftOutOfFederalIncome, shareOfLumpSumReceivedAsResident } from './lump-sum-distribution.js';
import { canceledDebtInActivities } from './canceled-debt.js';
import { dayOfYear, monthsOfResidence, rentBeforeLossLimitOfState, type NonresidentInfo, type PartYearInfo } from './residency.js';
import { allocationLinesWithoutOtherIncomeItems, federalOtherIncomeInTypedAmountField, otherIncomeOnStateLines, type OtherIncomeOnStateLines, type StateLineOfOtherIncome } from './schedule-one-other-income.js';
import { isAnswered } from './adjustments-of-each-spouse.js';
import { alimonyNotOnFederalReturn, alimonyNotOnFederalReturnOrTyped, alimonyPaidAmounts, alimonyReceivedAmounts } from './alimony-amounts.js';
import { payrollContributionPeople } from './payroll-contributions.js';
import type { PayrollContributionId } from '../types.js';

const TAXATION = 'https://www.nj.gov/treasury/taxation/pdf';

/** Form NJ-2450 columns: A UI/WF/SWF, B disability insurance, C family leave insurance. */
const NJ_2450_COLUMNS: { column: 'A' | 'B' | 'C'; contribution: PayrollContributionId; excessLine: '4' | '5' | '6' }[] = [
  { column: 'A', contribution: 'nj_unemployment_workforce_funds', excessLine: '4' },
  { column: 'B', contribution: 'nj_disability_insurance', excessLine: '5' },
  { column: 'C', contribution: 'nj_family_leave_insurance', excessLine: '6' },
];

/**
 * Form NJ-2450, Employee's Claim for Credit for Excess UI/WF/SWF, Disability Insurance, and/or Family Leave Insurance
 * Contributions (2024, 2025 and 2026 forms, read 2026-12-10), one per person ("Each spouse/CU partner must file a
 * separate Form NJ-2450"). Line 1: each employer's amount, not more than the maximum ("enter the maximum in the
 * appropriate column(s) and contact that employer for a refund of the balance"); line 2 the total; line 3 the
 * maximum; lines 4-6 line 2 less line 3, only with two or more employers (with one, "Do not complete Form NJ-2450").
 * Lines are prefixed '2450T-' (taxpayer) and '2450S-' (spouse), in cents; the totals of lines 4, 5 and 6 go on NJ-1040
 * lines 59, 60 and 61 (NJ-1040NR lines 53, 54 and 55), in whole dollars.
 */
export function njForm2450(ctx: StateContext): { lines: Record<string, number>; excessUi: number; excessDi: number; excessFli: number } {
  const lines: Record<string, number> = {};
  const totals = { '4': 0, '5': 0, '6': 0 };
  NJ_2450_COLUMNS.forEach(col => {
    payrollContributionPeople(ctx.federal.payrollContributions, col.contribution).forEach(p => {
      const prefix = p.person === 'spouse' ? '2450S-' : '2450T-';
      lines[`${prefix}2${col.column}`] = p.totalUpToEachEmployersMaximum;
      lines[`${prefix}3${col.column}`] = p.maximum ?? 0;
      lines[`${prefix}${col.excessLine}`] = p.excessAcrossEmployers;
      totals[col.excessLine] = r2(totals[col.excessLine] + p.excessAcrossEmployers);
    });
  });
  return { lines, excessUi: dollars(totals['4']), excessDi: dollars(totals['5']), excessFli: dollars(totals['6']) };
}

/** The refundable credits of NJ-1040 lines 59-61 (NJ-1040NR lines 53-55). */
function njExcessContributionCredits(lines: Record<string, number>, line: { ui: string; di: string; fli: string }): StateCredit[] {
  return [
    { id: 'excess_ui_wf_swf', line: line.ui, label: 'Excess UI/WF/SWF contributions (Form NJ-2450)', amount: lines[line.ui], refundable: true },
    { id: 'excess_disability_insurance', line: line.di, label: 'Excess disability insurance contributions (Form NJ-2450)', amount: lines[line.di], refundable: true },
    { id: 'excess_family_leave_insurance', line: line.fli, label: 'Excess family leave insurance contributions (Form NJ-2450)', amount: lines[line.fli], refundable: true },
  ].filter(c => c.amount > 0);
}

type NjSchedule = 'A' | 'B';
type Bands = { income: number; joint: number; single: number; mfs: number };

export interface NjYearRules extends StateYearRulesBase {
  /** Tax Rate Schedules, Table A (single, MFS) and Table B (MFJ, HOH, QSS). */
  schedules: Record<NjSchedule, BracketDef[]>;
  /** Line 43: below this taxable income the Tax Table ($50 rows) is used. */
  taxTableBelow: number;
  /** Exemptions, lines 6-12. */
  exemptions: { regular: number; senior: number; blindDisabled: number; veteran: number; dependent: number; college: number };
  /** Filing threshold (gross income over this): single / MFS, and MFJ / HOH / QSS. */
  filingThreshold: { single: number; joint: number };
  /** Line 28a chart and Worksheet D: the maximum exclusion when line 27 is $100,000 or less, and the shares above. */
  pensionExclusion: { limit: number; full: Bands; mid: { joint: number; single: number; mfs: number }; high: { joint: number; single: number; mfs: number }; midTo: number };
  /** Worksheet D line 8: earned income at most this amount. */
  otherRetirementEarnedLimit: number;
  /** Special Exclusion: joint / HOH / QSS, and single / MFS. */
  specialExclusion: { joint: number; single: number };
  /** Worksheet F: medical expenses above this share of NJ gross income. */
  medicalFloor: number;
  /** Lines 37a-37c and their gross income limit. */
  collegeAffordability: { incomeLimit: number; njbest: number; njclass: number; tuition: number };
  /** Worksheet H: deduction cap (MFS sharing a home: half) and the credit (MFS sharing a home: half). */
  propertyTax: { deductionCap: number; credit: number; rentShare: number };
  /** Line 58: share of the federal EIC, and the amount for filers who miss only the federal age test. */
  eitc: { share: number; ageException: number };
  /** Worksheet J: share of the federal child and dependent care credit by NJ taxable income (upTo, share). */
  careCredit: { upTo: number; share: number }[];
  /** Line 65: per child 5 or younger, by NJ taxable income (upTo, amount). */
  childTaxCredit: { upTo: number; amount: number }[];
  /** Worksheet K: use tax rate and the Estimated Use Tax Chart by NJ gross income. */
  useTax: { rate: number; chart: { upTo: number; amount: number }[]; overShare: number; overMax: number };
  /** Gain on small business stock left out federally under section 1202 is exempt too (C.54A:6-34, from 2026). */
  smallBusinessStockGainExcludedFederallyIsExempt: boolean;
  /** Figures of this year that no published NJ-1040 for the year confirms (shown as a note on every return). */
  provisional: string[];
}

// Tax Rate Schedules (njtaxratesch.pdf, "Schedule used for 2020 and after"; the 2026 booklet p. 63 prints the same).
const TABLE_A: BracketDef[] = [
  { rate: 0.014, min: 0, max: 20000 }, { rate: 0.0175, min: 20000, max: 35000 }, { rate: 0.035, min: 35000, max: 40000 },
  { rate: 0.05525, min: 40000, max: 75000 }, { rate: 0.0637, min: 75000, max: 500000 }, { rate: 0.0897, min: 500000, max: 1000000 },
  { rate: 0.1075, min: 1000000, max: Infinity },
];
const TABLE_B: BracketDef[] = [
  { rate: 0.014, min: 0, max: 20000 }, { rate: 0.0175, min: 20000, max: 50000 }, { rate: 0.0245, min: 50000, max: 70000 },
  { rate: 0.035, min: 70000, max: 80000 }, { rate: 0.05525, min: 80000, max: 150000 }, { rate: 0.0637, min: 150000, max: 500000 },
  { rate: 0.0897, min: 500000, max: 1000000 }, { rate: 0.1075, min: 1000000, max: Infinity },
];

/** Line 65 (2024 and 2025 booklets p. 44): "$30,000 or less $1,000; Over $30,000 Not over $40,000 $800; ... $60,000 - $80,000 $200". */
const CHILD_TAX_CREDIT_THROUGH_2025 = [{ upTo: 30000, amount: 1000 }, { upTo: 40000, amount: 800 }, { upTo: 50000, amount: 600 }, { upTo: 60000, amount: 400 }, { upTo: 80000, amount: 200 }];

const COMMON = {
  schedules: { A: TABLE_A, B: TABLE_B } as Record<NjSchedule, BracketDef[]>,
  taxTableBelow: 100000, // line 43: "If the income on line 42 is less than $100,000, use the Tax Table"
  // Lines 6-12 (booklets pp. 6-7, 2024 to 2026): $1,000, $1,000, $1,000, $6,000, $1,500, $1,000.
  exemptions: { regular: 1000, senior: 1000, blindDisabled: 1000, veteran: 6000, dependent: 1500, college: 1000 },
  filingThreshold: { single: 10000, joint: 20000 }, // booklet p. 3
  // Line 28a chart (p. 20): $100,000 / $75,000 / $50,000 up to $100,000 of income; 50% / 37.5% / 25% to $125,000;
  // 25% / 18.75% / 12.5% to $150,000.
  pensionExclusion: {
    limit: 150000, midTo: 125000,
    full: { income: 100000, joint: 100000, single: 75000, mfs: 50000 },
    mid: { joint: 0.5, single: 0.375, mfs: 0.25 }, high: { joint: 0.25, single: 0.1875, mfs: 0.125 },
  },
  otherRetirementEarnedLimit: 3000, // Worksheet D line 8
  specialExclusion: { joint: 6000, single: 3000 }, // p. 20
  medicalFloor: 0.02, // Worksheet F line 2
  collegeAffordability: { incomeLimit: 200000, njbest: 10000, njclass: 2500, tuition: 10000 }, // p. 24
  propertyTax: { deductionCap: 15000, credit: 50, rentShare: 0.18 }, // pp. 25-29
  // Worksheet J (p. 43).
  careCredit: [{ upTo: 30000, share: 0.5 }, { upTo: 60000, share: 0.4 }, { upTo: 90000, share: 0.3 }, { upTo: 120000, share: 0.2 }, { upTo: 150000, share: 0.1 }],
  // Worksheet K (pp. 35-36): 6.625%; Estimated Use Tax Chart by NJ gross income, ".0852% ... or $494, whichever is less".
  useTax: {
    rate: 0.06625,
    chart: [{ upTo: 15000, amount: 14 }, { upTo: 30000, amount: 44 }, { upTo: 50000, amount: 64 }, { upTo: 75000, amount: 84 }, { upTo: 100000, amount: 106 }, { upTo: 150000, amount: 134 }, { upTo: 200000, amount: 170 }],
    overShare: 0.000852, overMax: 494,
  },
};

export const NJ_RULES: Partial<Record<TaxYear, NjYearRules>> = {
  2024: {
    sources: [`${TAXATION}/other_forms/tgi-ee/2024/1040i.pdf`, `${TAXATION}/other_forms/tgi-ee/2024/1040.pdf`, `${TAXATION}/current/njtaxratesch.pdf`],
    ...COMMON,
    childTaxCredit: CHILD_TAX_CREDIT_THROUGH_2025,
    eitc: { share: 0.40, ageException: 253 }, // 2024 booklet line 58: "40% of the federal EIC"; "enter $253 on line 58"
    smallBusinessStockGainExcludedFederallyIsExempt: false,
    provisional: [],
  },
  2025: {
    sources: [`${TAXATION}/other_forms/tgi-ee/2025/1040i.pdf`, `${TAXATION}/other_forms/tgi-ee/2025/1040.pdf`, `${TAXATION}/current/njtaxratesch.pdf`],
    ...COMMON,
    childTaxCredit: CHILD_TAX_CREDIT_THROUGH_2025,
    eitc: { share: 0.40, ageException: 260 }, // 2025 booklet line 58: "enter $260 on line 58"
    smallBusinessStockGainExcludedFederallyIsExempt: false,
    provisional: [],
  },
  2026: {
    sources: [`${TAXATION}/current/1040i.pdf`, `${TAXATION}/current/1040.pdf`, `${TAXATION}/current/njtaxratesch.pdf`],
    ...COMMON,
    // 2026 booklet line 65 (p. 44): "The New Jersey Child Tax Credit increased for Tax Year 2026."
    childTaxCredit: [{ upTo: 30000, amount: 1250 }, { upTo: 40000, amount: 1000 }, { upTo: 50000, amount: 750 }, { upTo: 60000, amount: 500 }, { upTo: 80000, amount: 250 }],
    eitc: { share: 0.40, ageException: 266 }, // 2026 booklet line 58 (p. 42): "enter $266 on line 58"
    smallBusinessStockGainExcludedFederallyIsExempt: true, // P.L. 2025, c. 67
    provisional: [],
  },
};

/** NJ-1040 filing status (lines 1-5) and its rate schedule. */
export function njFilingStatus(status: FilingStatus): { code: string; label: string; schedule: NjSchedule; band: 'joint' | 'single' | 'mfs' } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married/CU couple, filing joint return', schedule: 'B', band: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married/CU partner, filing separate return', schedule: 'A', band: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', schedule: 'B', band: 'single' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying widow(er)/surviving CU partner', schedule: 'B', band: 'single' };
    default: return { code: '1', label: 'Single', schedule: 'A', band: 'single' };
  }
}

/**
 * Line 43: tax on NJ taxable income. Under $100,000 the Tax Table: each $50 row's tax is the rate schedule applied to
 * the middle of the row, rounded to whole dollars (checked against the booklet's rows and its Evans example: $39,850 -
 * $39,900, filing status 2, $628). At $100,000 or more, the rate schedule itself.
 */
export function njTax(taxable: number, schedule: NjSchedule, rules: NjYearRules): number {
  const ti = Math.max(0, taxable);
  if (ti < rules.taxTableBelow) return dollars(bracketTax(Math.floor(ti / 50) * 50 + 25, rules.schedules[schedule]));
  return dollars(bracketTax(ti, rules.schedules[schedule]));
}

/** Line 28a chart (and Worksheet D line 1 with `base` = line 27): the maximum exclusion for the income on line 27. */
export function njPensionExclusionMax(line27: number, base: number, band: 'joint' | 'single' | 'mfs', r: NjYearRules['pensionExclusion']): number {
  if (line27 > r.limit) return 0;
  if (line27 <= r.full.income) return r.full[band];
  return dollars(base * (line27 <= r.midTo ? r.mid[band] : r.high[band]));
}

/** Worksheet K line 2: Estimated Use Tax Chart by NJ gross income. */
export function njUseTaxChart(grossIncome: number, t: NjYearRules['useTax']): number {
  const row = t.chart.find(c => grossIncome <= c.upTo);
  return row ? row.amount : Math.min(t.overMax, dollars(grossIncome * t.overShare));
}

/**
 * WP-M1: what a part-year NJ-1040 needs besides the residency split. New Jersey has no part-year form: a part-year
 * resident files NJ-1040 for the period of residence ("Only report income you earned while a New Jersey resident") and
 * NJ-1040NR for New Jersey-source income of the nonresident period (WP-M2).
 */
interface NjPartYear {
  info: PartYearInfo;
  /** Months of residence: "15 days or more is considered a month". */
  months: number;
  /** The return figured for the entire year: "income for the entire year" (lines 27, 29) and "taxable income for the entire year" (line 42). */
  full: Record<string, number>;
}

/** Months of New Jersey residence: each month in which the periods cover 15 days or more (GIT-6: "January 27 to July 21" is six months). */
export function njResidentMonths(periods: { startDay: number; endDay: number }[], year: number): number {
  return monthsOfResidence(periods, year, 'at_least_15_days');
}

/**
 * NJ-1040 line of each federal Schedule 1 amount (2024, 2025 and 2026 NJ-1040 booklets). Compensation: "fees for services
 * rendered, including jury duty". Line 26: "any prize won in a raffle, drawing", "digital assets that is not reported
 * elsewhere on the return", and "any other taxable income for which a place has not been provided somewhere else".
 * Cancellation of debt is on the list of exempt income. Medical savings and ABLE distributions are exempt only when the
 * federal return excludes them.
 */
const NJ_ENTER_BY_LINE = 'If it is taxable, enter it under "New Jersey income by line".';
const NJ_LINE_OF_OTHER_INCOME: StateLineOfOtherIncome = {
  '8c': { leftOut: 'Cancellation of debt is on New Jersey\'s list of exempt income.' },
  '8e medical savings account': { line: '26' },
  '8e typed': { leftOut: `The New Jersey instructions do not say whether payments from a long-term care contract over the federal limit are taxable. ${NJ_ENTER_BY_LINE}` },
  '8f': { leftOut: `New Jersey gives no deduction for health savings account contributions, so a distribution is at least partly your own taxed money, and its instructions name no line for the rest. ${NJ_ENTER_BY_LINE}` },
  '8g': { leftOut: `The New Jersey instructions do not name this payment from another state. ${NJ_ENTER_BY_LINE}` },
  '8h': { line: '15' }, '8i': { line: '26' },
  '8j': { leftOut: `New Jersey taxes it only in the category it belongs to (such as business, rents or other income), after that category's own rules. ${NJ_ENTER_BY_LINE}` },
  '8k': { line: '15' }, '8l': { line: '23' }, '8m': { line: '26' },
  '8n': { leftOut: `The New Jersey instructions name no line for this inclusion. ${NJ_ENTER_BY_LINE}` },
  '8o': { leftOut: `The New Jersey instructions name no line for this inclusion. ${NJ_ENTER_BY_LINE}` },
  '8q': { line: '16a' },
  '8r': { leftOut: 'New Jersey does not tax a grant given mainly to further your education, that is not pay for services and is not for the grantor\'s benefit. If yours fails one of these conditions, enter it on line 26 under "New Jersey income by line".' },
  '8t': { line: '20a' }, '8u': { line: '15' }, '8v': { line: '26' },
};
const njOtherIncomeOnLines = (ctx: StateContext): OtherIncomeOnStateLines => {
  const out = otherIncomeOnStateLines(ctx, 'NJ', NJ_LINE_OF_OTHER_INCOME, line => panelRows(ctx, 'nj-income-by-line').filter(r => String(r.line) === line && !r.replacesFederalK1), line => `New Jersey income ${line === '15' ? 'from wages and other compensation' : line === '16a' ? 'from interest' : line === '20a' ? 'from pensions' : line === '23' ? 'from rents and royalties' : 'on the line for other income'}`);
  const typedLine8z = pos(ctx.federal.typedScheduleOneOtherIncome?.otherIncomeLine8z);
  if (typedLine8z) out.notes.push(`Not added: $${dollars(typedLine8z).toLocaleString('en-US')} of other income (Schedule 1 line 8z). New Jersey has a list of exempt income and a line for each category. ${NJ_ENTER_BY_LINE}`);
  return out;
};

/** Each Form 8949 sale with code Q (section 1202) and the gain its column (g) leaves out of federal income. */
export function njSmallBusinessStockGainLeftOutFederally(sales: { adjustmentCode?: string; adjustmentAmount?: number; dateSold?: string }[] | undefined): { gain: number; dateSold?: string; hasOtherCodes: boolean }[] {
  return (sales || []).map(sale => {
    const codes = String(sale.adjustmentCode || '').toUpperCase().replace(/[^A-Z]/g, '');
    return { gain: codes.includes('Q') ? Math.max(0, -num(sale.adjustmentAmount)) : 0, dateSold: sale.dateSold, hasOtherCodes: codes.replace(/Q/g, '') !== '' };
  }).filter(sale => sale.gain > 0);
}

/** 1 when the date sold falls in a New Jersey period, 0 when it does not, `shareWithoutDate` when there is no date in the year. */
function njShareOfSaleWhileResident(dateSold: string | undefined, year: number, info: PartYearInfo, shareWithoutDate: number): number {
  const day = dayOfYear(String(dateSold || ''), year);
  if (day === null || day < 1 || day > info.yearDays) return shareWithoutDate;
  return info.periods.some(p => day >= p.startDay && day <= p.endDay) ? 1 : 0;
}

function computeNj(ctx: StateContext, rules: NjYearRules, py?: NjPartYear): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const status = njFilingStatus(input.filingStatus);
  const joint = input.filingStatus === 'married_joint';
  const mfs = status.band === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const birthYear = (dob?: string) => { const m = /^(\d{4})/.exec(String(dob || '')); return m ? Number(m[1]) : null; };
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const dobOf = (p: PersonRole) => (p === 'spouse' ? input.spouse?.dateOfBirth : input.taxpayer?.dateOfBirth);
  const ageAtLeast = (p: PersonRole, age: number) => { const b = birthYear(dobOf(p)); return b !== null && b <= year - age; };

  // Part-year (WP-M1): the share of each federal line received while a New Jersey resident (the residency split), and the
  // proration by months of residence.
  const monthShare = py ? py.months / 12 : 1;
  const resShare = (...keys: string[]) => {
    if (!py) return 1;
    const f = keys.reduce((t, k) => t + num(py.info.lines[k]?.federal), 0);
    const r = keys.reduce((t, k) => t + num(py.info.lines[k]?.resident), 0);
    return f ? Math.min(1, Math.max(0, r / f)) : py.info.dayShare;
  };
  const itemShare = (ref: string) => {
    if (!py) return 1;
    const it = py.info.items.find(x => x.ref === ref);
    if (!it || !it.amount) return py.info.dayShare;
    return Math.min(1, Math.max(0, it.parts.filter(p => p.periodState === 'NJ').reduce((t, p) => t + p.amount, 0) / it.amount));
  };
  const daysShare = py ? py.info.dayShare : 1;
  // Schedule 1 lines 8c, 8e to 8o and 8q to 8v by New Jersey line; a part-year return counts what was received while a resident.
  const otherIncome = njOtherIncomeOnLines(ctx);
  notes.push(...otherIncome.notes);
  const otherIncomeOnLine = (line: string, owner?: PersonRole) => otherIncome.counted.filter(a => a.line === line && (!owner || a.owner === owner)).reduce((t, a) => t + (py ? a.residentAmount : a.amount), 0);
  let withheldOutside = 0;

  // ---- Lines 6-13: exemptions.
  const ex = panelRows(ctx, 'nj-exemptions')[0] || {};
  lines['6'] = (people.length + (ex.domesticPartner ? 1 : 0)) * rules.exemptions.regular;
  lines['7'] = people.filter(p => ageAtLeast(p, 65)).length * rules.exemptions.senior;
  const blindOrDisabled = (p: PersonRole) => (p === 'spouse' ? !!input.spouse?.blind || !!ex.spouseDisabled : !!input.taxpayer?.blind || !!ex.disabled);
  lines['8'] = people.filter(blindOrDisabled).length * rules.exemptions.blindDisabled;
  lines['9'] = ((ex.veteran ? 1 : 0) + (joint && ex.spouseVeteran ? 1 : 0)) * rules.exemptions.veteran;
  const deps = fed.dependentsCalc.people.filter(d => d.dependent);
  const list = input.dependents?.list || [];
  const depInfo = deps.map(d => list.find(x => x.id === d.id)).filter(Boolean) as NonNullable<typeof list>[number][];
  const depCount = fed.dependentsCalc.fromList ? deps.length : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  lines['10+11'] = depCount * rules.exemptions.dependent;
  const collegeKids = fed.dependentsCalc.fromList
    ? depInfo.filter(d => d.fullTimeStudent && (birthYear(d.dateOfBirth) ?? 0) >= year - 21).length
    : Math.floor(pos(ex.collegeDependents));
  lines['12'] = collegeKids * rules.exemptions.college;
  lines['13'] = lines['6'] + lines['7'] + lines['8'] + lines['9'] + lines['10+11'] + lines['12'];

  // ---- Lines 15-27: income by category. A category with a net loss is reported as nothing.
  const facts = panelRows(ctx, 'nj-income-facts')[0] || {};
  // Line 15: State wages (W-2 box 16) from all employment; a W-2 with no state line: box 1.
  // Part-year: "Include from each W-2 only the 'State wages, tips, etc.' (box 16) that you earned while you were a New
  // Jersey resident" (the W-2's share received in the New Jersey periods); New Jersey tax withheld follows the same share.
  lines['15'] = dollars((input.w2s || []).reduce((s, w, i) => {
    const st = w.states || [];
    const nj = st.find(x => (x.state || '').toUpperCase().trim() === 'NJ');
    const share = itemShare(`w2:${w.id ?? i}`);
    if (nj) withheldOutside += pos(nj.stateTaxWithheld) * (1 - share);
    if (nj) return s + num(nj.stateWages) * share;
    if (st.length) return s + num(st[0].stateWages) * share;
    return s + num(w.box1) * share;
  }, 0) + otherIncomeOnLine('15'));
  // Line 16a: taxable interest (box 1 less the early withdrawal penalty, plus tax-exempt interest from other states'
  // obligations); 16b: tax-exempt interest (NJ obligations, U.S. obligations in box 3).
  // The penalty typed on Schedule 1 line 18 lowers it too: "you can subtract the amount of the penalty from your interest income".
  let interest = pos(input.otherIncome?.interest) - pos(input.adjustments?.earlyWithdrawalPenalty);
  let exemptNj = 0;
  sources.filter(s => s.type === '1099-INT').forEach(s => {
    interest += Math.max(0, num(s.amount) - pos(s.accruedInterestPaid) - pos(s.nomineeAmount)) - pos(s.earlyWithdrawalPenalty) + pos(s.taxExemptInterest);
    exemptNj += pos(s.treasuryInterest);
  });
  const njMuni = Math.min(pos(facts.njObligationInterest), sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0), 0));
  interest -= njMuni;
  exemptNj += njMuni;
  lines['16a'] = Math.max(0, dollars(interest * resShare('2b') + otherIncomeOnLine('16a')));
  lines['16b'] = dollars(exemptNj * resShare('2b'));
  // Line 17: dividends (box 1a) less the part paid from U.S. obligations, plus exempt-interest dividends from funds not
  // holding NJ obligations (box 12 less the NJ part). Capital gain distributions are net gains (Schedule NJ-DOP line 2).
  let dividends = 0; let exemptDivs = 0; let cgDist = 0;
  sources.filter(s => s.type === '1099-DIV').forEach(s => {
    dividends += Math.max(0, num(s.amount) - pos(s.nomineeAmount));
    exemptDivs += pos(s.exemptInterestDividends);
    cgDist += pos(s.capitalGainDistributions);
  });
  lines['17'] = Math.max(0, dollars((dividends - pos(facts.usObligationDividends) + Math.max(0, exemptDivs - pos(facts.njExemptDividends))) * resShare('3b')));
  // Typed income by NJ line (NJ K-1 amounts, estates and trusts, other income).
  const typed = panelRows(ctx, 'nj-income-by-line');
  const typedLine = (l: string) => typed.filter(r => String(r.line) === l).reduce((s, r) => s + num(r.amount), 0);
  const replaceK1 = typed.some(r => r.replacesFederalK1);
  // Line 18: net profits from business (Schedule NJ-BUS-1 Part I): Schedule C and F as figured federally.
  const s1 = fed.schedule1Lines || {};
  // Gains and losses from property of the business or farm go on NJ-BUS-1 too, not on Schedule NJ-DOP (line 19).
  const businessPropertyGain = form4797Amounts(input, fed, { activity: 'businessOrFarm' }).wholeGain;
  if (fed.form4797) notes.push('Form 4797 sales: gains on business and farm property are in line 18 and the others in line 19, before the federal passive loss limit. If special depreciation or section 179 was deducted, the New Jersey gain differs (Worksheet GIT-DEP): enter the difference as New Jersey income by line.');
  // "Cancellation of debt" is not New Jersey income, so what Form 982 leaves on Schedules C, E and F comes out (B75).
  const canceledBusinessDebt = canceledDebtInActivities(ctx, ['scheduleC', 'scheduleF']);
  const canceledRentalDebt = canceledDebtInActivities(ctx, ['scheduleE']);
  if (canceledBusinessDebt + canceledRentalDebt > 0) notes.push(`New Jersey does not tax canceled debt: $${dollars(canceledBusinessDebt + canceledRentalDebt).toLocaleString('en-US')} that is in your federal business, farm or rental income is left out.`);
  lines['18'] = Math.max(0, dollars((num(s1['3']) + num(s1['6']) - canceledBusinessDebt + businessPropertyGain) * resShare('s1-3', 's1-6') + typedLine('18') * daysShare));
  // Line 19: Schedule NJ-DOP: sales (no $3,000 limit, no carryover), capital gain distributions, other gains. The federal
  // column (g) amount is used, so small business stock gain left out there (code Q) is left out here too: right from 2026,
  // and added back below for 2024 and 2025. Gain put off by a section 1045 rollover (code R) stays left out in every year:
  // net gains are figured with "the method of accounting allowed for federal income tax purposes" and a sale whose gain is
  // not recognized federally is not one here (N.J.S.A. 54A:5-1(c); docs/owner_actions.md B66).
  let gains = cgDist;
  (input.otherIncome?.capitalSales || []).forEach(sale => { gains += num(sale.proceeds) - num(sale.costBasis) + num(sale.adjustmentAmount) + pos(sale.washSaleLossDisallowed); });
  // Gains from Forms 2439, 6252, 6781 and 8824 and Schedules K-1, less what section 1202 leaves out (added back below).
  const gainsFromOtherForms = capitalGainsFromOtherFormsByTerm(input.otherIncome?.capitalGainsFromOtherForms);
  gains += gainsFromOtherForms.short + gainsFromOtherForms.long;
  if (gainsFromOtherForms.short || gainsFromOtherForms.long) notes.push('Gains from Forms 2439, 6252, 6781 and 8824 and Schedules K-1 are on line 19 with the federal amount. New Jersey reports your share of a partnership\'s or S corporation\'s income on its own Schedule NJK-1 (lines 21 and 22), where gains and losses are not separate: if you have one, move the amount with New Jersey income by line.');
  const cg = input.otherIncome?.capitalGains;
  if (cg) gains += num(cg.shortTerm) + num(cg.longTerm);
  if (fed.form4684 && fed.form4684.lines['13'] > 0) notes.push('Form 4684: a casualty gain on personal-use property is not added to Schedule NJ-DOP; enter it as New Jersey income by line (line 19) if it is taxable.');
  gains += form4797Amounts(input, fed, { activity: 'other' }).wholeGain;
  // 2024 and 2025: the gain excluded federally under section 1202 is taxed. Part-year: a sale counts when its date falls in a
  // New Jersey period, because a gain left out in full is not on federal line 7, which the residency split divides.
  let smallBusinessStockGain = 0;
  if (!rules.smallBusinessStockGainExcludedFederallyIsExempt) {
    const salesWithGainLeftOut = [...njSmallBusinessStockGainLeftOutFederally(input.otherIncome?.capitalSales),
      ...(gainsFromOtherForms.exclusion > 0 ? [{ gain: gainsFromOtherForms.exclusion, dateSold: undefined, hasOtherCodes: false }] : [])];
    salesWithGainLeftOut.forEach(sale => { smallBusinessStockGain += sale.gain * (py ? njShareOfSaleWhileResident(sale.dateSold, year, py.info, resShare('7')) : 1); });
    if (salesWithGainLeftOut.length) {
      notes.push(`New Jersey taxes the gain on small business stock that your federal return leaves out (Form 8949 code Q, section 1202): $${dollars(smallBusinessStockGain).toLocaleString('en-US')} is added on line 19. New Jersey exempts this gain only from tax year 2026 (P.L. 2025, c. 67).${py ? ' A sale counts when you lived in New Jersey on the date sold.' : ''}`);
      if (salesWithGainLeftOut.some(sale => sale.hasOtherCodes)) notes.push('A small business stock sale also has another adjustment code. All of its negative adjustment is added back as small business stock gain: enter the part that is for the other reason as New Jersey income by line (line 19), with a minus.');
      if (py && salesWithGainLeftOut.some(sale => !sale.dateSold)) notes.push('Enter the date sold of your small business stock: without it, the gain left out federally is divided like your other capital gains.');
    }
  }
  // The same gain when no Form 8949 row shows it: the panel answer for typed capital gain totals, otherwise what Form 172 says
  // was left out federally above the code Q rows. Neither is used in 2026, when the gain is exempt.
  if (!rules.smallBusinessStockGainExcludedFederallyIsExempt) {
    const gainOnCodeQSales = njSmallBusinessStockGainLeftOutFederally(input.otherIncome?.capitalSales).reduce((total, sale) => total + sale.gain, gainsFromOtherForms.exclusion);
    const gainOnForm172 = Math.max(0, pos(input.otherIncome?.form172Facts?.section1202Exclusion) - gainOnCodeQSales);
    const answered = isAnswered(facts.smallBusinessStockGainLeftOutOfTypedTotals);
    const typedOnLine19 = typedLine('19') !== 0;
    const gainNotOnASale = answered ? pos(facts.smallBusinessStockGainLeftOutOfTypedTotals) : typedOnLine19 ? 0 : gainOnForm172;
    if (gainNotOnASale > 0) {
      smallBusinessStockGain += gainNotOnASale * resShare('7');
      notes.push(`New Jersey taxes the gain on small business stock that your federal return leaves out (section 1202): $${dollars(gainNotOnASale).toLocaleString('en-US')} ${answered ? 'from the New Jersey income facts' : 'from Form 172'} is counted on line 19${py ? ', divided like your other capital gains' : ''}. New Jersey exempts this gain only from tax year 2026 (P.L. 2025, c. 67).`);
    } else if (!answered && gainOnForm172 > 0) {
      notes.push(`Form 172 says that $${dollars(gainOnForm172).toLocaleString('en-US')} of small business stock gain (section 1202) is left out of your federal income. New Jersey taxes it in this year. It is not added, because you also typed an amount for line 19: check that your amount holds it, or enter the gain in the New Jersey income facts.`);
    } else if (!answered && num(cg?.longTerm) !== 0) {
      notes.push('You typed your long-term capital gain as a total. If it leaves out gain on qualified small business stock (section 1202), New Jersey taxes that gain in this year: enter it in the New Jersey income facts, or enter 0 there if there is none.');
    }
  }
  lines['DOP-smallBusinessStock'] = dollars(smallBusinessStockGain);
  lines['DOP-4'] = dollars(gains * resShare('7') + smallBusinessStockGain + typedLine('19') * daysShare);
  lines['19'] = Math.max(0, lines['DOP-4']);
  // Lines 20a / 20b: pensions, annuities and IRA withdrawals: the federally taxable amount unless the NJ amount
  // (Worksheets A-C) is entered; military pensions are not taxable.
  const retireFacts = panelRows(ctx, 'nj-retirement');
  const pension: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let excludable = 0;
  retirementDistributionsWithCorrective(fed).forEach(d => {
    const f = retireFacts.find(r => String(r.sourceId) === String(d.id)) || {};
    const gross = pos(d.gross) - pos(d.rolledOver);
    let taxable = pos(d.taxable);
    if (f.military) taxable = 0;
    else if (f.njTaxable !== undefined && f.njTaxable !== '') taxable = pos(f.njTaxable);
    // Part-year: the share of lines 4b and 5b, or of the form itself for a corrective distribution (federal line 1h).
    const share = (fed.correctiveDistributions || []).some(c => c.id === d.id) ? itemShare(`source:${d.id}`) : resShare('4b', '5b');
    pension[ownerOf(d)] += taxable * share;
    excludable += Math.max(0, gross - taxable) * share;
  });
  // "New Jersey has no provision for income averaging of lump-sum distributions. Report the taxable amount on line 20a."
  lumpSumForms(ctx).forEach(form => {
    const total = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0);
    form.distributions.forEach(d => {
      const f = retireFacts.find(r => String(r.sourceId) === String(d.sourceId)) || {};
      if (f.military || (f.njTaxable !== undefined && f.njTaxable !== '') || !total) return;
      pension[form.recipient] += lumpSumLeftOutOfFederalIncome(form) * d.taxableAmount / total * (ctx.residency === 'nonresident' ? 1 : shareOfLumpSumReceivedAsResident(ctx, form));
    });
  });
  people.forEach(p => { pension[p] += otherIncomeOnLine('20a', p); });
  lines['20a'] = dollars(pension.taxpayer + pension.spouse);
  lines['20b'] = dollars(excludable);
  // Lines 21 and 22: partnership and S corporation income (federal K-1s go to line 21 unless NJ amounts replace them).
  const k1 = replaceK1 ? 0 : sources.filter(s => s.type === 'Schedule K-1').reduce((s, x) => s + num(x.amount), 0);
  // Part-year: "Prorate your distributive share of partnership income based on the number of days in the partnership's
  // fiscal year" you were a resident (a calendar fiscal year is read here: the days of residence).
  lines['21'] = Math.max(0, dollars((k1 + typedLine('21')) * daysShare));
  lines['22'] = Math.max(0, dollars(typedLine('22') * daysShare));
  // Line 23: rents and royalties, before the federal passive loss limit.
  const se = fed.scheduleECalc;
  lines['23'] = Math.max(0, dollars((se && (se.grossRents || se.netBeforePal) ? num(se.netBeforePal) - canceledRentalDebt : 0) * itemShare('rental') + typedLine('23') * daysShare + otherIncomeOnLine('23')));
  const typedOtherIncome = typedOtherIncomeOfPerson(ctx);
  // Line 24: gambling winnings less losses, on a Form W-2G or not (NJ lottery prizes of $10,000 or less are not taxable: enter them under facts).
  const gambling = sources.filter(s => s.type === 'W-2G').reduce((s, x) => s + pos(x.amount), 0) + pos(typedOtherIncome.taxpayer['8b']) + pos(typedOtherIncome.spouse['8b']) - pos(facts.njLotteryUnder10k);
  lines['24'] = Math.max(0, dollars((gambling - pos(input.itemizedDeductions?.gamblingLosses)) * resShare('s1-8b') + typedLine('24') * daysShare));
  // Line 25: alimony received: "any court-ordered alimony or separate maintenance", whatever the date of the agreement.
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  const alimonyReceivedNotFederal = alimonyNotOnFederalReturnOrTyped(alimonyReceived, facts.alimonyNotFederal, 'Alimony received that is not on your federal return (line 25)');
  notes.push(...alimonyReceivedNotFederal.notes);
  lines['25'] = dollars(alimonyReceived.onFederalReturn * resShare('s1-2a') + alimonyReceivedNotFederal.amount * daysShare);
  lines['26'] = Math.max(0, dollars(typedLine('26') * daysShare + otherIncomeOnLine('26')));
  lines['27'] = ['15', '16a', '17', '18', '19', '20a', '21', '22', '23', '24', '25', '26'].reduce((s, k) => s + lines[k], 0);

  // ---- Lines 28a-28c: retirement exclusions.
  const pe = rules.pensionExclusion;
  const eligible = (p: PersonRole) => ageAtLeast(p, 62) || blindOrDisabled(p);
  const lineA = dollars(people.filter(eligible).reduce((s, p) => s + pension[p], 0));
  // Part-year: "Your income for the entire year must have been $150,000 or less ... If your income for the entire year is
  // $0-$100,000, prorate the maximum exclusion amount ... based on the number of months you were a New Jersey resident".
  const entire27 = py ? num(py.full['27']) : lines['27'];
  const exclProrate = py && entire27 <= pe.full.income ? monthShare : 1;
  const lineB = dollars(njPensionExclusionMax(entire27, lines['20a'], status.band, pe) * exclProrate);
  lines['28a'] = people.some(eligible) ? Math.min(lineA, lineB) : 0;
  // Worksheet D: 62 or older, line 27 not over $150,000, earned income (lines 15, 18, 21, 22) not over $3,000.
  let wsD = 0;
  // Part-year: Worksheet E instead (the maximum prorated as above; earned income for the entire year).
  if (people.some(p => ageAtLeast(p, 62)) && entire27 <= pe.limit) {
    const unused = Math.max(0, dollars(njPensionExclusionMax(entire27, lines['27'], status.band, pe) * exclProrate) - lines['28a']);
    const src = py ? py.full : lines;
    const earned = num(src['15']) + num(src['18']) + num(src['21']) + num(src['22']);
    if (unused > 0 && earned <= rules.otherRetirementEarnedLimit) wsD = unused;
  }
  const special = facts.specialExclusion ? (status.band === 'joint' || input.filingStatus === 'head_of_household' || input.filingStatus === 'qualifying_surviving_spouse' ? rules.specialExclusion.joint : rules.specialExclusion.single) : 0;
  lines['28b'] = wsD + special;
  lines['28c'] = lines['28a'] + lines['28b'];
  lines['29'] = Math.max(0, lines['27'] - lines['28c']);
  const threshold = status.band === 'joint' || input.filingStatus === 'head_of_household' || input.filingStatus === 'qualifying_surviving_spouse' ? rules.filingThreshold.joint : rules.filingThreshold.single;

  // ---- Lines 30-39: exemptions and deductions.
  const ded = panelRows(ctx, 'nj-deductions')[0] || {};
  // Part-year: "Prorate the total on line 13 for the time you were a New Jersey resident" (months / 12).
  lines['30'] = py ? dollars(lines['13'] * monthShare) : lines['13'];
  const legacyMedical = panelItems(ctx, 'nj-medical-2pct').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const medical = pos(input.itemizedDeductions?.medicalExpenses) + legacyMedical;
  lines['F-3'] = Math.max(0, dollars(medical - lines['29'] * rules.medicalFloor));
  // Worksheet F line 5: self-employed health insurance, figured like the federal deduction (no more than the earned income
  // of the business; the engine passes the figured amount), but a child under 27 counts only as a dependent (TAM 2011-14).
  lines['F-5'] = Math.max(0, dollars(pos(input.adjustments?.seHealthInsurance) - pos(ded.healthInsuranceOfChildNotDependent)));
  lines['31'] = lines['F-3'] + dollars(pos(ded.archerMsa)) + lines['F-5'];
  // Line 32: court-ordered alimony paid, whatever the date of the agreement. Part-year: "Include only those payments made
  // while you were a resident": the residency split of the federal adjustments, and days for the rest. The amount typed on
  // the panel is taken as entered, as the other typed deductions are.
  const alimonyPaid = alimonyPaidAmounts(ctx);
  const alimonyPaidNotFederal = alimonyNotOnFederalReturnOrTyped(alimonyPaid, ded.alimonyPaidNotFederal, 'Alimony paid that is not on your federal return (line 32)');
  notes.push(...alimonyPaidNotFederal.notes);
  const alimonyPaidNotFederalWhileResident = Math.max(alimonyNotOnFederalReturn(alimonyPaid) * daysShare, pos(ded.alimonyPaidNotFederal));
  lines['32'] = dollars(alimonyPaid.onFederalReturn * resShare('adj') + alimonyPaidNotFederalWhileResident);
  if (alimonyReceived.underAgreementsChangedToExcludeBy.taxpayer + alimonyReceived.underAgreementsChangedToExcludeBy.spouse + alimonyPaid.underAgreementsChangedToExcludeBy.taxpayer + alimonyPaid.underAgreementsChangedToExcludeBy.spouse > 0) {
    notes.push('Alimony under an agreement changed after 2018 to say that it is not income: New Jersey still counts court-ordered alimony (lines 25 and 32). If your court order says the alimony is not taxable, the Division of Taxation may accept that: ask it before you file.');
  }
  if (py && (alimonyPaid.onFederalReturn > 0 || alimonyNotOnFederalReturn(alimonyPaid) > 0 || lines['25'] > 0)) notes.push('Lines 25 and 32: New Jersey counts only alimony received or paid while you were a resident. It was divided by days of residence unless you assigned it to a period.');
  lines['33'] = dollars(pos(ded.conservation));
  lines['34'] = dollars(pos(ded.healthEnterpriseZone));
  lines['35'] = dollars(pos(ded.alternativeBusiness));
  lines['36'] = Math.min(10000, dollars(pos(ded.organDonation)));
  const ca = rules.collegeAffordability;
  const caOk = lines['29'] <= ca.incomeLimit;
  const legacy529 = panelItems(ctx, 'nj-529-deduction').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  lines['37a'] = caOk ? Math.min(ca.njbest, dollars(pos(ded.njbest) + legacy529)) : 0;
  lines['37b'] = caOk ? Math.min(ca.njclass, dollars(pos(ded.njclass))) : 0;
  lines['37c'] = caOk ? Math.min(ca.tuition, dollars(pos(ded.tuition))) : 0;
  if (!caOk && (pos(ded.njbest) + pos(ded.njclass) + pos(ded.tuition) + legacy529) > 0) notes.push('Gross income is over $200,000: the college affordability deductions (lines 37a-37c) are not allowed.');
  lines['38'] = ['30', '31', '32', '33', '34', '35', '36', '37a', '37b', '37c'].reduce((s, k) => s + lines[k], 0);
  lines['39'] = Math.max(0, lines['29'] - lines['38']);

  // ---- Lines 40a-43: property tax deduction or credit (Worksheet H), tax.
  const pt = panelRows(ctx, 'nj-property-tax')[0];
  const legacyPt = panelItems(ctx, 'nj-property-tax-deduction').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const sharedMfs = mfs && !!pt?.sharedHomeWithSpouse;
  let paid = 0;
  if (pt) paid = pos(pt.propertyTaxes) + pos(pt.rentPaid) * rules.propertyTax.rentShare;
  else if (legacyPt > 0) paid = legacyPt;
  else if (pos(fed.wholeTaxesOfMainHome) > 0) {
    paid = pos(fed.wholeTaxesOfMainHome);
    notes.push('Property tax deduction: the real estate taxes entered for your federal return, typed or on a Form 1098, were taken as the property taxes on your New Jersey main home; enter them under "NJ property tax deduction or credit" if that is not right.');
  }
  lines['40a'] = dollars(sharedMfs ? paid / 2 : paid);
  const seniorOrDisabled = people.some(p => ageAtLeast(p, 65) || blindOrDisabled(p));
  // Part-year: the filing threshold is tested on "income for the entire year (not just your period of New Jersey residency)".
  const overThreshold = (py ? num(py.full['29']) : lines['29']) > threshold;
  const ptEligible = lines['40a'] > 0 && (overThreshold || seniorOrDisabled);
  const capDed = sharedMfs ? rules.propertyTax.deductionCap / 2 : rules.propertyTax.deductionCap;
  // Part-year: "prorate the $50 ($25 ...) based on the number of months you occupied your New Jersey residence" (read here
  // as the months of residence).
  const credit = r2((sharedMfs ? rules.propertyTax.credit / 2 : rules.propertyTax.credit) * monthShare);
  lines['H-2'] = Math.min(lines['40a'], capDed);
  const taxWith = njTax(lines['39'] - lines['H-2'], status.schedule, rules);
  const taxWithout = njTax(lines['39'], status.schedule, rules);
  lines['H-7'] = taxWithout - taxWith;
  let useDeduction = false;
  // Schedule NJ-COJ (WP-M2), both columns: A with the property tax deduction, B without. A nonresident's column A (the
  // NJ-1040NR) takes none.
  const coj = ctx.residency === 'nonresident' || !overThreshold
    ? { lines: {}, A: { total: 0, credited: [] }, B: { total: 0, credited: [] }, notes: [] } as NjCoj
    : njScheduleCoj(ctx, rules, { gross: lines['29'], taxable: lines['39'], ptDeduction: ptEligible ? lines['H-2'] : 0, schedule: status.schedule });
  // A filer at or under the threshold (65+ or disabled) gets the credit; otherwise the deduction when it saves at least
  // the credit (Worksheet H line 8; with a Schedule NJ-COJ credit, Worksheet I: the balance of tax without the deduction
  // less the balance with it, $50 or more).
  if (ptEligible) useDeduction = overThreshold && (coj.B.total > 0 || coj.A.total > 0
    ? (taxWithout - coj.B.total) - (taxWith - coj.A.total) >= credit
    : lines['H-7'] >= credit);
  if (ptEligible && (coj.A.total > 0 || coj.B.total > 0)) { lines['I-3A'] = taxWith - coj.A.total; lines['I-3B'] = taxWithout - coj.B.total; lines['I-4'] = lines['I-3B'] - lines['I-3A']; }
  lines['41'] = ptEligible && useDeduction ? lines['H-2'] : 0;
  lines['56'] = ptEligible && !useDeduction ? dollars(credit) : 0;
  lines['42'] = lines['39'] - lines['41'];
  lines['43'] = njTax(lines['42'], status.schedule, rules);
  // Gross income at or under the filing threshold: "Do not complete lines 30 through 50. Continue completing the return
  // with line 51" (booklet p. 23): no tax and no property tax deduction (65+ or disabled filers may take the credit).
  if (!overThreshold) ['30', '31', '32', '33', '34', '35', '36', '37a', '37b', '37c', '38', '39', '41', '42', '43'].forEach(k => { lines[k] = 0; });

  // ---- Lines 44-54. Line 44: Schedule NJ-COJ line 9, column A with the property tax deduction, else column B.
  const osc = useDeduction ? coj.A : coj.B;
  Object.assign(lines, coj.lines);
  coj.notes.forEach(n => notes.push(n));
  lines['44'] = overThreshold ? Math.min(lines['43'], dollars(osc.total)) : 0;
  lines['45'] = lines['43'] - lines['44'];
  const cr = panelRows(ctx, 'nj-credits')[0] || {};
  lines['46'] = dollars(pos(cr.shelteredWorkshop) * monthShare); // part-year: prorated by months of residence
  lines['47'] = dollars(pos(cr.goldStar));
  lines['48'] = dollars(pos(cr.organDonorEmployer));
  if (!overThreshold) { lines['46'] = 0; lines['47'] = 0; lines['48'] = 0; }
  lines['49'] = Math.min(lines['45'], lines['46'] + lines['47'] + lines['48']);
  lines['50'] = lines['45'] - lines['49'];
  const ut = panelRows(ctx, 'nj-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const small = ut.useChart ? njUseTaxChart(lines['29'], rules.useTax) : Math.max(0, pos(ut.smallPurchases) * rules.useTax.rate - pos(ut.smallOtherStateTax));
    const large = Math.max(0, pos(ut.largePurchases) * rules.useTax.rate - pos(ut.largeOtherStateTax));
    useTax = dollars(small + large);
  }
  lines['51'] = useTax;
  lines['52'] = 0; // NJ-2210 interest: not figured
  lines['53c'] = dollars(pos(cr.sharedResponsibility)); // Schedule NJ-HCC: entered
  lines['54'] = lines['50'] + lines['51'] + lines['52'] + lines['53c'];

  // ---- Lines 55-65: withholding, payments and refundable credits.
  const wh = stateWithholding(ctx);
  lines['55'] = dollars(wh.amount - withheldOutside);
  const other = paymentsFromPanel(ctx, { estimated: '57', priorYearOverpayment: '57', extension: '57' });
  lines['57'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  // Line 58: NJEITC, 40% of the federal EIC; or the fixed amount for a filer who meets every federal requirement but age.
  const fedEic = pos(fed.creditsCalc.eitc);
  const mfsEicOk = !mfs || !!cr.mfsEicQualifies;
  // Part-year: "prorate your federal EIC amount by the number of months you were a New Jersey resident" (and the fixed amount for the age test).
  if (fedEic > 0 && mfsEicOk) lines['58'] = dollars(fedEic * monthShare * rules.eitc.share);
  else if (cr.eicAgeException && fed.dependentsCalc.eicChildren === 0 && !input.taxpayer?.canBeClaimedAsDependent) lines['58'] = dollars(rules.eitc.ageException * monthShare);
  else lines['58'] = 0;
  // Lines 59-61: excess UI/WF/SWF, DI and FLI withheld by two or more employers (Form NJ-2450, WP-P1).
  const nj2450 = njForm2450(ctx);
  Object.assign(lines, nj2450.lines);
  lines['59'] = nj2450.excessUi; lines['60'] = nj2450.excessDi; lines['61'] = nj2450.excessFli;
  lines['62'] = dollars(pos(cr.woundedWarrior));
  lines['63'] = dollars(pos(cr.baitCredit));
  // Line 64: Worksheet J.
  // Part-year (lines 64, 65): "use your taxable income for the entire year when determining your eligibility. Prorate your
  // credit based on the number of months you were a New Jersey resident."
  const entire42 = py ? num(py.full['42']) : lines['42'];
  const careRow = rules.careCredit.find(r => entire42 <= r.upTo);
  lines['J-3-pct'] = careRow ? Math.round(careRow.share * 100) : 0;
  lines['64'] = careRow && (!mfs || !!cr.mfsCareQualifies) ? dollars(pos(fed.creditsCalc.childCareCredit) * careRow.share * monthShare) : 0;
  // Line 65: child tax credit for each dependent 5 or younger at year end, NJ taxable income $80,000 or less; not MFS.
  const young = fed.dependentsCalc.fromList
    ? depInfo.filter(d => (birthYear(d.dateOfBirth) ?? 0) >= year - 5).length
    : Math.floor(pos(ex.childrenFiveOrYounger));
  const ctcRow = rules.childTaxCredit.find(r => entire42 <= r.upTo);
  lines['65-count'] = young;
  lines['65'] = !mfs && ctcRow ? dollars(young * ctcRow.amount * monthShare) : 0;
  lines['66'] = ['55', '56', '57', '58', '59', '60', '61', '62', '63', '64', '65'].reduce((s, k) => s + lines[k], 0);
  lines['67'] = Math.max(0, lines['54'] - lines['66']);
  lines['68'] = Math.max(0, lines['66'] - lines['54']);
  const pay = panelRows(ctx, 'nj-payments')[0] || {};
  lines['69'] = Math.min(lines['68'], dollars(pos(pay.creditForward)));
  lines['70-77'] = dollars(pos(pay.contributions));
  lines['78'] = lines['69'] + lines['70-77'];
  lines['79'] = lines['67'] > 0 ? lines['67'] + lines['78'] : 0;
  lines['80'] = lines['68'] > 0 ? Math.max(0, lines['68'] - lines['78']) : 0;

  if ((py ? num(py.full['29']) : lines['29']) <= threshold && lines['55'] === 0 && lines['57'] === 0 && lines['58'] === 0 && lines['56'] === 0) notes.push(`New Jersey gross income is not more than $${threshold.toLocaleString('en-US')}: a return is not required (booklet p. 3).`);
  if (lines['DOP-4'] < 0) notes.push('Net loss from the disposition of property: New Jersey reports nothing on line 19, and the loss cannot be carried to another year or category.');
  if (lines['70-77'] > 0 && lines['68'] === 0) notes.push('Charitable contributions on lines 70-77 increase your balance due.');
  rules.provisional.forEach(n => notes.push(n));
  if (py) {
    lines['PY-months'] = py.months;
    notes.unshift(`Part-year resident (New Jersey ${py.info.label}): Form NJ-1040 reports the income you received while a New Jersey resident and prorates exemptions, the pension exclusion and credits by ${py.months} month${py.months === 1 ? '' : 's'} of residence (15 days or more count as a month).`);
    if (num(py.info.lines['9']?.sourced) > 0) notes.push('Income from New Jersey sources while you were a nonresident goes on a separate Form NJ-1040NR for that period, which the app does not figure for a part-year resident.');
    notes.push('Part-year: deductions on lines 31-37 and the property taxes or rent on line 40a are what you paid while a New Jersey resident; enter only those amounts.');
    if (withheldOutside > 0.5) notes.push('New Jersey tax withheld from wages of your nonresident period is left for Form NJ-1040NR (each W-2\'s withholding follows its split of wages).');
  }

  const credits: StateCredit[] = [
    { id: 'other_states', line: '44', label: 'Credit for income taxes paid to other jurisdictions (Schedule NJ-COJ)', amount: lines['44'], refundable: false },
    { id: 'nj_business_credits', line: '49', label: 'Sheltered workshop, Gold Star family counseling and organ donor employer credits', amount: lines['49'], refundable: false },
    { id: 'property_tax_credit', line: '56', label: 'Property tax credit', amount: lines['56'], refundable: true },
    { id: 'eitc', line: '58', label: 'New Jersey earned income tax credit', amount: lines['58'], refundable: true },
    ...njExcessContributionCredits(lines, { ui: '59', di: '60', fli: '61' }),
    { id: 'wounded_warrior', line: '62', label: 'Wounded Warrior Caregivers credit', amount: lines['62'], refundable: true },
    { id: 'bait', line: '63', label: 'Pass-Through Business Alternative Income Tax credit', amount: lines['63'], refundable: true },
    { id: 'child_care', line: '64', label: 'Child and dependent care credit', amount: lines['64'], refundable: true },
    { id: 'child_tax_credit', line: '65', label: 'New Jersey child tax credit', amount: lines['65'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['55']) payments.push({ id: 'withholding', line: '55', label: 'New Jersey income tax withheld', amount: lines['55'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [
    { line: '51', label: 'Use tax', amount: lines['51'] },
    { line: '53c', label: 'Shared responsibility payment', amount: lines['53c'] },
  ].filter(l => l.amount > 0);

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('15', 'Wages (W-2 box 16)'), step('16a', 'Taxable interest'), step('17', 'Dividends'), step('18', 'Net profits from business'),
    step('19', 'Net gains from disposition of property'), step('20a', 'Taxable pensions, annuities and IRA withdrawals'),
    step('27', 'Total income'), step('28c', 'Retirement exclusions'), step('29', 'New Jersey gross income'),
    step('38', 'Exemptions and deductions'), step('39', 'Taxable income'), step('41', 'Property tax deduction'),
    step('42', 'New Jersey taxable income'), step('43', 'Tax'), step('50', 'Balance of tax after credits'),
    step('54', 'Total tax due'), step('66', 'Withholding, credits and payments'), step('67', 'Amount you owe'), step('68', 'Overpayment'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'NJ-1040 line 27: total income (categories; not federal AGI)', amount: lines['27'] },
    stateIncome: lines['29'],
    deductions: r2(lines['38'] - lines['30'] + lines['41']),
    exemptions: lines['30'],
    taxableIncome: lines['42'],
    taxBeforeCredits: lines['43'],
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // WP-M2: what another state's credit reads: New Jersey gross income (line 29) and the tax after the credits other than
    // Schedule NJ-COJ (line 43 less line 49, the credits of lines 46-48).
    creditBase: { income: Math.max(0, lines['29']), tax: Math.max(0, lines['43'] - lines['49']) },
  };
}

type NjCoj = { lines: Record<string, number>; A: { total: number; credited: OtherStateCreditResult['credited'] }; B: { total: number; credited: OtherStateCreditResult['credited'] }; notes: string[] };

/**
 * WP-M2: Schedule NJ-COJ, Credit for Income or Wage Taxes Paid to Other Jurisdictions (NJ-1040 instructions pp. 31-35,
 * 2024 and 2025), one per state, lines `COJ-<ST>-...`: line 1 the income taxed by both (the income split's income of the
 * resident period sourced to that state, without interest and dividends (intangibles), unemployment and Social
 * Security, which New Jersey does not tax, and Pennsylvania compensation (the Reciprocal Agreement), at most the income
 * the other return taxes and at most line 2); line 2 NJ-1040 line 29; line 3 = line 1 / line 2, seven places
 * (`3-x10000000`); columns A (with the property tax deduction, line 5 = Worksheet H line 2) and B (without): line 4
 * line 39, line 6 = 4 - 5, line 7 the tax on line 6, line 8 = 7 x 3; box 9a the other state's tax on the line 1 income
 * (its tax after its own credits, in the share of line 1 in its income); line 9 the lesser of line 8 and box 9a.
 */
export function njScheduleCoj(ctx: StateContext, rules: NjYearRules, o: { gross: number; taxable: number; ptDeduction: number; schedule: NjSchedule }): NjCoj {
  const out: NjCoj = { lines: {}, A: { total: 0, credited: [] }, B: { total: 0, credited: [] }, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  let pa = false; let intangibles = false;
  for (const r of creditableReturns(ctx)) {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    const notNj = num(by['2b']) + num(by['3b']) + num(by['s1-7']) + num(by['6b']);
    if (num(by['2b']) + num(by['3b']) > 0) intangibles = true;
    let inc = num(by['11']) - notNj;
    if (ctx.allocation && r.state === 'PA' && num(by['1z']) > 0) { inc -= num(by['1z']); pa = true; }
    const c: Record<string, number> = {};
    c['2'] = dollars(Math.max(0, o.gross));
    c['1'] = dollars(Math.max(0, Math.min(inc, base.income, c['2'])));
    if (c['1'] <= 0) continue;
    const pct = c['2'] > 0 ? Math.round((c['1'] / c['2']) * 1e7 + 1e-6) / 1e7 : 0;
    c['3-x10000000'] = Math.round(pct * 1e7);
    c['9a'] = dollars(base.income > c['1'] ? base.tax * c['1'] / base.income : base.tax);
    c['4'] = dollars(o.taxable);
    (['A', 'B'] as const).forEach(col => {
      c[`5${col}`] = col === 'A' ? dollars(o.ptDeduction) : 0;
      c[`6${col}`] = Math.max(0, c['4'] - c[`5${col}`]);
      c[`7${col}`] = njTax(c[`6${col}`], o.schedule, rules);
      c[`8${col}`] = dollars(c[`7${col}`] * pct);
      c[`9${col}`] = Math.min(c[`8${col}`], c['9a']);
      out[col].total += c[`9${col}`];
      out[col].credited.push({ fromState: r.state, sourceTaxPaid: c['9a'], homeAttributableTax: c[`8${col}`], creditAllowed: c[`9${col}`] });
    });
    Object.entries(c).forEach(([k, v]) => { out.lines[`COJ-${r.state}-${k}`] = v; });
    out.notes.push(`Schedule NJ-COJ for ${r.state}: income taxed by both ${c['1']} / New Jersey gross income ${c['2']} = ${(pct * 100).toFixed(5)}% x New Jersey tax ${c['7B']} = ${c['8B']}; ${r.state} tax ${c['9a']}; credit ${c['9B']}${o.ptDeduction > 0 ? ` (with the property tax deduction: ${c['9A']})` : ''}.`);
  }
  if (out.B.credited.length) out.notes.push('Schedule NJ-COJ takes the other state\'s tax and income from its return as figured here (its tax after its own credits, its income as its return defines it).');
  if (pa) out.notes.push('Schedule NJ-COJ leaves out compensation earned in Pennsylvania: under the Reciprocal Agreement Pennsylvania does not tax it (claim a refund of any Pennsylvania tax withheld).');
  if (intangibles) out.notes.push('Schedule NJ-COJ leaves out interest and dividends taxed elsewhere: only income from intangibles of a business carried on in the other state, or reported on two resident returns, counts (not asked).');
  return out;
}

/** NJ-1040NR column B (New Jersey source): the NJ-1040 line it reads, the allocation lines its share comes from. */
const NJ_NR_ROWS: [string, string, string[]][] = [
  // [NJ-1040NR line, NJ-1040 line (column A), allocation lines]
  ['16', '16a', ['2b']], ['17', '17', ['3b']], ['18', '18', ['s1-3', 's1-6']], ['21', '24', ['s1-8b']], ['26', '26', ['s1-8z']],
];

/**
 * WP-M2: Form NJ-1040NR (2024 to 2026 forms and instructions). Column A (income from everywhere) is the NJ-1040 as for
 * a full-year resident: lines 15-29, exemptions (not prorated for a full-year nonresident) and deductions, line 39
 * taxable income, line 40 the tax (table under $100,000, else the rate schedules). Column B: line 15 the New Jersey
 * wages (a Pennsylvania resident's compensation left out: the Reciprocal Agreement, "enter 0 on line 15, column B");
 * lines 16-17 interest and dividends only as the income split sources them to New Jersey (the instructions: only from a
 * business carried on in New Jersey); line 18 business, line 19 gains, line 20 rents, lines 23-24 partnership and S
 * corporation income, line 21 gambling and line 26 other income by their New Jersey-source share; line 22 pensions and
 * line 25 alimony nothing ("not taxable to nonresidents"); line 28b column B as column A (Worksheet D line 9: "column A
 * and column B"). Line 41 = line 29 B / line 29 A, four places, not capped at 100% (the instructions' 125% example);
 * line 42 = line 40 x line 41; lines 43-45 credits; payments lines 50-56. No property tax benefit, use tax or refundable
 * NJ credits on the NJ-1040NR.
 */
function computeNjNonresident(ctx: StateContext, rules: NjYearRules): StateComputation {
  const nr = ctx.nonresident as NonresidentInfo;
  const full = computeNj(ctx, rules);
  const F = full.lines;
  const status = njFilingStatus(ctx.input.filingStatus);
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + num(nr.lines[k]?.federal), 0);
    const st = keys.reduce((t, k) => t + num(nr.lines[k]?.state), 0);
    return f ? Math.min(1, Math.max(0, st / f)) : 0;
  };
  const itemShare = (pred: (ref: string) => boolean) => {
    const its = nr.items.filter(i => pred(i.ref));
    const amt = its.reduce((t, i) => t + i.amount, 0);
    const njAmt = its.reduce((t, i) => t + i.parts.filter(p => p.sourceState === 'NJ').reduce((u, p) => u + p.amount, 0), 0);
    return amt ? Math.min(1, Math.max(0, njAmt / amt)) : 0;
  };
  // Column A, NJ-1040NR numbering.
  const A: Record<string, number> = {
    '15': num(F['15']), '16': num(F['16a']), '17': num(F['17']), '18': num(F['18']), '19': num(F['19']), '20': num(F['23']),
    '21': num(F['24']), '22': num(F['20a']), '23': num(F['21']), '24': num(F['22']), '25': num(F['25']), '26': num(F['26']),
  };
  const B: Record<string, number> = {};
  // Schedule 1 amounts by their own items; the rest of a line follows the federal lines it is built from.
  const otherIncome = njOtherIncomeOnLines(ctx).counted;
  const otherIncomeOnLine = (njLine: string, field: 'amount' | 'stateAmount') => otherIncome.filter(a => a.line === njLine).reduce((t, a) => t + a[field], 0);
  B['15'] = dollars(Math.max(0, num(nr.lines['1z']?.state) + (nr.reciprocalWages ? 0 : otherIncomeOnLine('15', 'stateAmount'))));
  NJ_NR_ROWS.forEach(([nrLine, njLine, keys]) => {
    const rest = allocationLinesWithoutOtherIncomeItems(ctx, 'NJ', keys);
    const restShare = rest.federal ? Math.min(1, Math.max(0, rest.state / rest.federal)) : 0;
    B[nrLine] = Math.max(0, dollars((A[nrLine] - otherIncomeOnLine(njLine, 'amount')) * restShare + otherIncomeOnLine(njLine, 'stateAmount')));
  });
  // Gain on small business stock left out federally (2024, 2025) is in column A only. A nonresident's income "from sources
  // within this State" is from "real or tangible personal property in this State" (N.J.S.A. 54A:5-8a(1)), not from shares,
  // and this gain is not on federal line 7, whose New Jersey share is used here.
  B['19'] = Math.max(0, dollars((num(F['DOP-4']) - num(F['DOP-smallBusinessStock'])) * share('7')));
  if (F['DOP-smallBusinessStock']) notes.push(`The small business stock gain that your federal return leaves out ($${num(F['DOP-smallBusinessStock']).toLocaleString('en-US')}) is in column A only: New Jersey exempts it only from tax year 2026, and a nonresident's sale of shares is not New Jersey income. It can raise the tax on your New Jersey income.`);
  const rentOfNewJerseyProperties = rentBeforeLossLimitOfState(ctx.input, ctx.federal, nr);
  B['20'] = Math.max(0, dollars((rentOfNewJerseyProperties ?? (A['20'] - otherIncomeOnLine('23', 'amount')) * itemShare(ref => ref === 'rental')) + otherIncomeOnLine('23', 'stateAmount')));
  const k1Share = itemShare(ref => ref.startsWith('source:'));
  B['23'] = Math.max(0, dollars(A['23'] * (k1Share || share('s1-5'))));
  B['24'] = Math.max(0, dollars(A['24'] * (k1Share || share('s1-5'))));
  B['22'] = 0; B['25'] = 0;
  Object.keys(A).forEach(k => { L[`${k}A`] = A[k]; L[`${k}B`] = B[k]; });
  L['27A'] = num(F['27']);
  L['27B'] = Object.keys(B).reduce((t, k) => t + B[k], 0);
  L['28aA'] = num(F['28a']); L['28aB'] = 0;
  L['28bA'] = num(F['28b']); L['28bB'] = num(F['28b']);
  L['28cA'] = num(F['28c']); L['28cB'] = L['28bB'];
  L['29A'] = num(F['29']);
  L['29B'] = Math.max(0, L['27B'] - L['28cB']);
  ['30', '31', '32', '33', '34', '35', '36', '37a', '37b', '37c', '38'].forEach(k => { L[k] = num(F[k]); });
  const threshold = status.band === 'joint' || ctx.input.filingStatus === 'head_of_household' || ctx.input.filingStatus === 'qualifying_surviving_spouse' ? rules.filingThreshold.joint : rules.filingThreshold.single;
  const overThreshold = L['29A'] > threshold;
  // "Enter zero on lines 39 and 40" when line 29 column A is not over the filing threshold.
  L['39'] = overThreshold ? Math.max(0, L['29A'] - L['38']) : 0;
  L['40'] = njTax(L['39'], status.schedule, rules);
  const pct = L['29A'] > 0 ? Math.max(0, Math.round((L['29B'] / L['29A']) * 10000 + 1e-9) / 10000) : 0;
  L['41-x10000'] = Math.round(pct * 10000);
  L['42'] = dollars(L['40'] * pct);
  L['43'] = num(F['46']); L['44'] = num(F['47']); L['45'] = num(F['48']);
  L['46'] = Math.min(L['42'], L['43'] + L['44'] + L['45']);
  L['47'] = L['42'] - L['46'];
  L['48'] = 0; // NJ-2210NR interest: not figured
  L['49'] = L['47'] + L['48'];
  const wh = stateWithholding(ctx);
  L['50'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '51', priorYearOverpayment: '51', extension: '51' });
  L['51'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  // Lines 53-55: excess UI/WF/SWF, DI and FLI (Form NJ-2450, WP-P1).
  const nj2450 = njForm2450(ctx);
  Object.assign(L, nj2450.lines);
  L['52'] = 0; L['53'] = nj2450.excessUi; L['54'] = nj2450.excessDi; L['55'] = nj2450.excessFli;
  L['56'] = num(F['63']);
  L['57'] = ['50', '51', '52', '53', '54', '55', '56'].reduce((s, k) => s + L[k], 0);
  L['58'] = Math.max(0, L['49'] - L['57']);
  L['59'] = Math.max(0, L['57'] - L['49']);
  const pay = panelRows(ctx, 'nj-payments')[0] || {};
  L['60'] = Math.min(L['59'], dollars(pos(pay.creditForward)));
  L['61'] = Math.min(L['59'] - L['60'], dollars(pos(pay.contributions)));
  L['62'] = L['60'] + L['61'];
  L['63'] = L['58'] > 0 ? L['58'] + L['62'] : 0;
  L['64'] = L['59'] > 0 ? L['59'] - L['62'] : 0;

  notes.push(`Nonresident: Form NJ-1040NR figures the tax on all your income as if you were a resident (line 40, ${L['40'].toLocaleString('en-US')}) and keeps the part your New Jersey income is of it (line 41, ${(pct * 100).toFixed(2)}%).`);
  if (nr.reciprocalWages) notes.push('Pennsylvania resident: under the Reciprocal Personal Income Tax Agreement your New Jersey compensation is not taxed (line 15, column B is 0); other New Jersey income stays taxed. New Jersey tax withheld from your wages is refunded on this return.');
  if (L['16B'] + L['17B'] > 0) notes.push('Interest and dividends count in column B only when received as a result of a business carried on in New Jersey (NJ-1040NR instructions, lines 16 and 17); remove the New Jersey tag from personal accounts.');
  if (!overThreshold) notes.push(`Line 29, column A is not over $${threshold.toLocaleString('en-US')}: no New Jersey tax (lines 39 and 40 are 0); file to get back any New Jersey tax withheld.`);
  if (L['56']) notes.push('Line 56: the Pass-Through Business Alternative Income Tax credit as entered.');
  rules.provisional.forEach(n => notes.push(n));

  const payments: StatePayment[] = [];
  if (L['50']) payments.push({ id: 'withholding', line: '50', label: 'New Jersey income tax withheld', amount: L['50'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '51' }));
  const credits: StateCredit[] = [
    { id: 'nj_business_credits', line: '46', label: 'Sheltered workshop, Gold Star family counseling and organ donor employer credits', amount: L['46'], refundable: false },
    { id: 'bait', line: '56', label: 'Pass-Through Business Alternative Income Tax credit', amount: L['56'], refundable: true },
    ...njExcessContributionCredits(L, { ui: '53', di: '54', fli: '55' }),
  ].filter(c => c.amount > 0);
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'NJ-1040NR line 27, column A: total income from everywhere (categories; not federal AGI)', amount: L['27A'] },
    stateIncome: L['29B'],
    deductions: r2(L['38'] - L['30']),
    exemptions: L['30'],
    taxableIncome: L['39'],
    taxBeforeCredits: L['42'],
    credits,
    otherTaxes: [],
    payments,
    lines: L,
    steps: [
      step('27A', 'Total income (everywhere)'), step('27B', 'Total income (New Jersey sources)'), step('29A', 'Gross income (everywhere)'),
      step('29B', 'Gross income (New Jersey sources)'), step('38', 'Exemptions and deductions'), step('39', 'Taxable income'),
      step('40', 'Tax on line 39'), step('41-x10000', 'Income percentage (x 10,000)'), step('42', 'New Jersey tax'),
      step('49', 'Total tax due'), step('57', 'Payments and credits'), step('63', 'Balance due'), step('64', 'Refund'),
    ],
    notes,
    // What another state's credit reads: New Jersey-source gross income and the tax after credits.
    creditBase: { income: L['29B'], tax: L['47'] },
  };
}

/**
 * WP-M1: NJ-1040 for a part-year resident (method 'prorated_deductions'), read 2026-12-01 in the 2024 and 2025 NJ-1040
 * instructions (p. 5 "Part-Year Residents", the part-year paragraphs of lines 15-26, 28a, 28b and Worksheet E, 30-37,
 * 40a-41 and Worksheet H, 46, 55-58, 64, 65) and GIT-6 (May 2026). The return is figured twice: for the entire year (the
 * income tests: lines 27, 29, 42) and for the resident period.
 */
function computeNjPartYear(ctx: StateContext, rules: NjYearRules): StateComputation {
  const info = ctx.partYear!;
  const full = computeNj(ctx, rules);
  return computeNj(ctx, rules, { info, months: njResidentMonths(info.periods, ctx.year), full: full.lines });
}

const PANELS: StatePanelDef[] = [
  {
    key: 'nj-exemptions', section: 'adjustments', title: 'New Jersey exemptions (NJ-1040 lines 6-12)',
    officialTitle: 'NJ-1040 lines 6-12',
    shortExplanation: 'Regular, age 65 and dependent exemptions come from your household. Enter what it does not hold: disability, veteran status, a domestic partner and, if you did not list dependents, the counts.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'disabled', label: 'Line 8: I am totally and permanently disabled (blindness is read from your household)', kind: 'check' },
      { key: 'spouseDisabled', label: 'Line 8: my spouse is totally and permanently disabled', kind: 'check' },
      { key: 'veteran', label: 'Line 9: I am an honorably discharged veteran', kind: 'check' },
      { key: 'spouseVeteran', label: 'Line 9: my spouse is an honorably discharged veteran', kind: 'check' },
      { key: 'domesticPartner', label: 'Line 6: registered NJ domestic partner who does not file a NJ return', kind: 'check' },
      { key: 'collegeDependents', label: 'Line 12: dependents under 22 attending college full time (only if dependents are not listed)', kind: 'number' },
      { key: 'childrenFiveOrYounger', label: 'Line 65: dependents 5 or younger (only if dependents are not listed)', kind: 'number' },
    ],
  },
  {
    key: 'nj-income-facts', section: 'other-income', title: 'New Jersey income facts',
    officialTitle: 'NJ-1040 lines 16a-17, 19, 24-25, 28b',
    shortExplanation: 'New Jersey taxes interest from other states\' bonds but not New Jersey or U.S. obligations. Enter the parts your 1099s do not show separately, and other facts the federal return does not hold.',
    ratingKey: 'income-1099-misc', size: 'lg',
    fields: [
      { key: 'njObligationInterest', label: 'Part of 1099-INT box 8 tax-exempt interest from New Jersey obligations', kind: 'money' },
      { key: 'njExemptDividends', label: 'Part of 1099-DIV box 12 exempt-interest dividends from New Jersey obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
      { key: 'njLotteryUnder10k', label: 'NJ lottery prizes of $10,000 or less included in your gambling winnings', kind: 'money' },
      { key: 'smallBusinessStockGainLeftOutOfTypedTotals', label: 'Gain on qualified small business stock (section 1202) left out of the capital gain totals you typed; 2024 and 2025 only (0 if none)', kind: 'money' },
      { key: 'alimonyNotFederal', label: 'Alimony received not reported federally (leave blank if you entered the agreement under federal alimony received)', kind: 'money' },
      { key: 'specialExclusion', label: 'Line 28b Special Exclusion: neither of us will ever be eligible for Social Security or Railroad Retirement', kind: 'check' },
    ],
  },
  {
    key: 'nj-retirement', section: 'other-income', title: 'New Jersey treatment of a 1099-R',
    officialTitle: 'NJ-1040 lines 20a / 20b • Worksheets A-C',
    shortExplanation: 'New Jersey taxes pensions and IRA withdrawals only above contributions already taxed by New Jersey, and never U.S. military pensions. Enter the NJ taxable amount from Worksheet A, B or C when it differs from the federal amount.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'njTaxable', label: 'NJ taxable amount (empty: the federal taxable amount)', kind: 'money' },
      { key: 'military', label: 'U.S. military pension or survivor\'s benefit (not taxable)', kind: 'check' },
    ],
  },
  {
    key: 'nj-income-by-line', section: 'other-income', title: 'New Jersey income by line (NJ K-1s, estates and trusts, other)',
    officialTitle: 'NJ-1040 lines 18-26 • Schedules NJ-BUS-1, NJ-DOP, NJK-1',
    shortExplanation: 'Income the federal forms do not classify for New Jersey: NJ K-1 amounts (partnership, S corporation), estate or trust distributions and other income, each on its NJ line. Prizes, jury duty pay, digital assets, ABLE and MSA distributions and other lines of federal Schedule 1 that New Jersey taxes are included for you.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add amount',
    fields: [
      { key: 'line', label: 'NJ-1040 line', kind: 'select', options: [['18', '18 Net profits from business'], ['19', '19 Net gains (NJ-DOP)'], ['21', '21 Partnership income'], ['22', '22 S corporation income'], ['23', '23 Rents and royalties'], ['24', '24 Gambling'], ['26', '26 Other (estates, trusts, prizes)']] },
      { key: 'amount', label: 'Amount (minus for a loss)', kind: 'signed' },
      { key: 'replacesFederalK1', label: 'These NJ K-1 amounts replace my federal K-1 amounts', kind: 'check' },
      federalOtherIncomeInTypedAmountField('this amount'),
    ],
  },
  {
    key: 'nj-deductions', section: 'adjustments', title: 'New Jersey deductions (NJ-1040 lines 31-37)',
    officialTitle: 'NJ-1040 lines 31-37c',
    shortExplanation: 'Medical expenses over 2% of NJ gross income are read from your federal Schedule A entry, and the self-employed health insurance and alimony from your adjustments. Enter the other deductions here.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'archerMsa', label: 'Line 31: qualified Archer MSA contributions (Form 8853)', kind: 'money' },
      { key: 'healthInsuranceOfChildNotDependent', label: 'Line 31: part of your federal self-employed health insurance deduction that is for a child under 27 who is not your dependent (New Jersey does not allow it)', kind: 'money' },
      { key: 'alimonyPaidNotFederal', label: 'Line 32: court-ordered alimony paid not deducted federally (leave blank if you entered the agreement under federal alimony paid)', kind: 'money' },
      { key: 'conservation', label: 'Line 33: qualified conservation contribution', kind: 'money' },
      { key: 'healthEnterpriseZone', label: 'Line 34: Health Enterprise Zone deduction', kind: 'money' },
      { key: 'alternativeBusiness', label: 'Line 35: alternative business calculation adjustment (NJ-BUS-2 line 11)', kind: 'money' },
      { key: 'organDonation', label: 'Line 36: organ or bone marrow donation expenses (up to $10,000)', kind: 'money' },
      { key: 'njbest', label: 'Line 37a: NJBEST contributions (up to $10,000)', kind: 'money' },
      { key: 'njclass', label: 'Line 37b: NJCLASS loan principal and interest paid (up to $2,500)', kind: 'money' },
      { key: 'tuition', label: 'Line 37c: tuition paid to a NJ institution of higher education (up to $10,000)', kind: 'money' },
    ],
  },
  {
    key: 'nj-property-tax', section: 'credits', title: 'New Jersey property tax deduction or credit',
    officialTitle: 'NJ-1040 lines 40a, 41, 56 • Worksheets G and H',
    shortExplanation: 'For your New Jersey main home: property taxes paid (your share), or rent paid (18% counts as property tax). The return takes the deduction or the $50 credit, whichever is worth more.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'propertyTaxes', label: 'Property taxes paid on your main home (your share; Worksheet G)', kind: 'money' },
      { key: 'rentPaid', label: 'Rent paid for your main home (your share)', kind: 'money' },
      { key: 'sharedHomeWithSpouse', label: 'Married filing separately and my spouse lived in the same main home', kind: 'check' },
    ],
  },
  {
    key: 'nj-credits', section: 'credits', title: 'Other New Jersey credits and amounts',
    officialTitle: 'NJ-1040 lines 46-48, 53c, 58, 62-64',
    shortExplanation: 'Credits from their own schedules, and the facts some credits need.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'shelteredWorkshop', label: 'Line 46: sheltered workshop tax credit', kind: 'money' },
      { key: 'goldStar', label: 'Line 47: Gold Star family counseling credit', kind: 'money' },
      { key: 'organDonorEmployer', label: 'Line 48: credit for employer of organ / bone marrow donor', kind: 'money' },
      { key: 'sharedResponsibility', label: 'Line 53c: shared responsibility payment (Schedule NJ-HCC)', kind: 'money' },
      { key: 'eicAgeException', label: 'Line 58: no qualifying child, 18 or older, and I meet every federal EIC rule except the age test', kind: 'check' },
      { key: 'mfsEicQualifies', label: 'Line 58 (married filing separately): a qualifying child lived with me over half the year and I lived apart from my spouse the last six months', kind: 'check' },
      { key: 'mfsCareQualifies', label: 'Line 64 (married filing separately): I meet the federal exception for the child care credit', kind: 'check' },
      { key: 'woundedWarrior', label: 'Line 62: Wounded Warrior Caregivers credit (Schedule NJ-WWC)', kind: 'money' },
      { key: 'baitCredit', label: 'Line 63: Pass-Through Business Alternative Income Tax credit', kind: 'money' },
    ],
  },
  {
    key: 'nj-use-tax', section: 'credits', title: 'New Jersey use tax',
    officialTitle: 'NJ-1040 line 51 • Worksheet K',
    shortExplanation: 'Use tax (6.625%) on purchases where no New Jersey sales tax was collected. Items under $1,000 each may be estimated from the chart by your gross income; items of $1,000 or more must be listed.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'useChart', label: 'Part I: estimate purchases under $1,000 from the chart', kind: 'check' },
      { key: 'smallPurchases', label: 'Line 1a: purchases under $1,000 each (if not using the chart)', kind: 'money' },
      { key: 'smallOtherStateTax', label: 'Line 1c: sales tax collected by other states on them', kind: 'money' },
      { key: 'largePurchases', label: 'Line 3a: purchases of $1,000 or more each', kind: 'money' },
      { key: 'largeOtherStateTax', label: 'Line 3c: sales tax collected by other states on them', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('NJ'),
    title: 'New Jersey estimated and other payments',
    officialTitle: 'NJ-1040 lines 57, 69-77',
    fields: [
      ...(paymentsPanel('NJ').fields || []),
      { key: 'creditForward', label: 'Line 69: part of the overpayment to credit to next year', kind: 'money' },
      { key: 'contributions', label: 'Lines 70-77: charitable fund contributions', kind: 'money' },
    ],
  },
];

export const NJ: StateModule<NjYearRules> = {
  code: 'NJ',
  name: 'New Jersey',
  forms: { resident: 'Form NJ-1040', nonresident: 'Form NJ-1040NR' },
  years: NJ_RULES,
  computeResident: computeNj,
  // WP-M1: there is no part-year form; NJ-1040 for the resident period, exemptions and credits prorated by months.
  partYear: { method: 'prorated_deductions', form: 'Form NJ-1040 (part-year resident)', compute: computeNjPartYear },
  // WP-M2: Form NJ-1040NR, tax on all income times the New Jersey share of gross income (line 41).
  nonresident: { method: 'income_ratio', form: 'Form NJ-1040NR', compute: computeNjNonresident },
  // WP-M2: Schedule NJ-COJ (computeNj calls it at line 44, with Worksheet I); column B here. New Jersey credits no
  // nonresident: no reverse-credit states.
  otherStateCredit: {
    form: 'Schedule NJ-COJ',
    compute: (ctx, rules, home) => {
      const c = njScheduleCoj(ctx, rules, { gross: home.income, taxable: home.income, ptDeduction: 0, schedule: njFilingStatus(ctx.input.filingStatus).schedule });
      return { total: c.B.total, credited: c.B.credited, lines: c.lines, notes: c.notes };
    },
  },
  // Pre-M2: NJ-source income less one $1,000 exemption per filer, at the schedule rates (the old table subtracted a
  // non-existent standard deduction).
  legacyNonresidentTax: (sourced, status, rules) => {
    const s = njFilingStatus(status);
    const deduction = rules.exemptions.regular * (status === 'married_joint' ? 2 : 1);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: bracketTax(taxable, rules.schedules[s.schedule]), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // NJ-1040 instructions (2024 to 2026): "No carryback or carryover of losses is allowed".
    netOperatingLoss: {
      kind: 'left_out',
      sentenceOnReturn: () => 'New Jersey allows no carryover of losses.',
    },
  },
  reciprocalWith: ['PA'], // the New Jersey - Pennsylvania Reciprocal Personal Income Tax Agreement (compensation only)
  panels: PANELS,
};
