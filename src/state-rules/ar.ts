/**
 * Arkansas (WP-S3): resident Form AR1000F for tax years 2024, 2025 and 2026, line by line, with AR1000ADJ, AR-OI,
 * AR1000D, AR3, AR2441 and AR1000TC.
 *
 * Sources, read 2026-11-30 on dfa.arkansas.gov (wp-content/uploads/):
 * - 2024 and 2025 AR1000F and AR1000NR Instructions (<year>_AR1000F_and_AR1000NR_Instructions.pdf): who must file
 *   (p. 10), exempt income (pp. 10-11), filing statuses (pp. 11-12), personal tax credits (p. 12), income lines 8-25
 *   (pp. 12-14), tax computation lines 26-38 and the standard deduction (p. 14), payments and refund lines 39-52 (pp.
 *   15-16), AR3 instructions (pp. 17-18), Student Loan Interest Worksheet (p. 19), Additional Tax Credit for Qualified
 *   Individuals Worksheet and table (p. 21), Low Income Tax Tables (pp. 24-25), Regular Tax Table (pp. 26-30, "For
 *   $100,001 and over, your tax is $3,811 (2024) / $3,809 (2025) + 3.9% of the excess over $100,000").
 * - <year>_TaxBrackets.pdf: the indexed brackets with the "Minus Adjustment" for each, the phase-out rows above $92,300
 *   (2024) / $94,700 (2025), and the rule "The calculations in the table are made at the midpoint of each income level".
 * - 2024 and 2025 forms: AR1000F, AR1000ADJ (and instructions), AR-OI, AR1000D, AR3, AR4, AR2441 (and instructions),
 *   AR1000TC (and instructions).
 * - 2026: no AR1000F or tax table is published. 2026_Final_AR1000ES_2.pdf (AR1000ES Worksheet R 5/6/2026) prints the
 *   2026 Tax Rate Schedule (top rate 3.7%, with its own table for $94,701-$97,600.99) and "the standard deduction of
 *   $2,470 per taxpayer"; the low income tables, additional credit table, filing thresholds and the child care decimal
 *   table are the 2025 ones (see provisional).
 *
 * Arkansas does not start from federal AGI: the AR1000F builds Arkansas income line by line (lines 8-22) from the
 * federal figures, leaving out exempt income (Social Security, U.S. obligation interest, active duty military pay,
 * military retirement, the first $6,000 of employer plan and qualified IRA distributions, the state income tax refund),
 * taxes half of net long-term capital gain, subtracts the AR1000ADJ adjustments and then the standard or AR3 itemized
 * deduction, or uses a Low Income Tax Table (deduction built in). Tax comes from the table, then the $29 personal credits
 * and other credits. A married couple may file jointly (status 2) or separately on the same return (status 4, columns
 * A and B, each spouse taxed separately); this module figures both for a federal joint return and keeps the smaller tax
 * unless the user picks one.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form AR1000NR with the line 38C apportionment,
 * `computeArPartYear`. The Other State Tax Credit (WP-M2): AR1000TC line 2, `arOtherStateCredit`.
 *
 * Left to other packages: the return itself (WP-O3).
 *
 * AR3 line 28 (Form AR4684 2025 and its instructions, read 2026-12-26): "Individuals, enter the amount from
 * income-producing property on AR3, line 28" (line 32), and the net qualified disaster loss of line 15 goes on "AR3 line 28
 * as 'Net Qualified Disaster Loss'". Impairment-related work expenses are there too: the AR2106 instructions take them off
 * line 20, and line 28 has the deductions "not subject to the two percent (2% or .02) AGI limit".
 */
import type { FilingStatus, PersonRole, StudentLoanCancellationReason, TaxYear } from '../types.js';
import type { FederalResult, OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { amountTypedOnFormLine, retirementDistributionsWithCorrective, form4797Amounts, creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, typedOtherIncomeOfPerson } from './common.js';
import { lumpSumAveragingTax, lumpSumTotal, taxByRateSchedule } from './lump-sum-distribution.js';
import { employeeBusinessExpensesByPerson } from './employee-business-expenses.js';
import { Form4972ForParticipant } from '../form4972.js';
import { mainHomeDebtLeftOutOnlyAsSuch, ofBothPeople, shareOfDebtNotOnFederalReturn, studentLoanDebtLeftOutFederally } from './canceled-debt.js';
import { gamblingLossesWithoutNinetyPercentLimit, federalLossesBesideTypedAmount, federalLossesInTypedAmountField, otherFederalItemizedDeductions } from './other-federal-itemized-deductions.js';
import { alimonyPaidAmounts, alimonyReceivedAmounts, type AlimonyAmounts } from './alimony-amounts.js';
import { ALLOCATION_LINES, formRatio } from './residency.js';
import { noteForTypedAmountsWithoutPerson } from './typed-amounts-of-each-spouse.js';
import { studentLoanInterestFromSavedStatePanelNote, studentLoanInterestPaidBySpouse } from './adjustments-of-each-spouse.js';
import { allocationLinesWithoutOtherIncomeItems, federalOtherIncomeInTypedAmountField, otherIncomeOnStateLines, type OtherIncomeOnStateLines, type StateLineOfOtherIncome } from './schedule-one-other-income.js';

const DFA = 'https://www.dfa.arkansas.gov/wp-content/uploads';

/** A Low Income Tax Table: tax 0 through `zeroThrough`; then rows of $100 (the first ends at the next multiple of 100). */
export interface ArLowTable { zeroThrough: number; taxes: number[] }
export type ArLowTableKey = 'single' | 'hoh01' | 'hoh2' | 'mfj01' | 'mfj2';

/** The Regular Tax Table as the indexed brackets build it: tax = midpoint of the row x rate - minus adjustment. */
export interface ArRegularTable {
  /** Brackets below the phase-out, each through `upTo`: rate and minus adjustment. */
  base: { upTo: number; rate: number; minus: number }[];
  /** Phase-out rows at the top rate: [through, minus adjustment]. */
  phase: [number, number][];
  topRate: number;
  /** Minus adjustment for every row above the last phase-out row. */
  finalMinus: number;
  /** "For $100,001 and over, your tax is $X + 3.9% of the excess over $100,000". */
  over100k: number;
}

/** AR1000ES 2026 Tax Rate Schedule: rows "tax is `base` plus `rate` of the excess over `over`", and a band table. */
export interface ArRateSchedule {
  rows: { from: number; base: number; rate: number; over: number }[];
  flatFrom: number;
  /** Tax for each $100 band starting at `flatFrom` (94,701.00 - 94,800.99, ...). */
  flat: number[];
}

export interface ArYearRules extends StateYearRulesBase {
  /** Regular Tax Table (2024, 2025). */
  table: ArRegularTable | null;
  /** Rate schedule used when no tax table is published (2026: the AR1000ES schedule). */
  schedule: ArRateSchedule | null;
  /** Line 27 standard deduction, per taxpayer (status 2: twice; status 4: each column). */
  standardDeduction: number;
  lowIncome: Record<ArLowTableKey, ArLowTable>;
  /** Additional Tax Credit for Qualified Individuals table: `amount` through `fullThrough`, then `decrement` less per $100. */
  additionalCredit: { fullThrough: number; amount: number; decrement: number };
  /** Lines 7A and 7B: per box / dependent. */
  personalCredit: number;
  /** Who must file (gross income at least): single, HOH / surviving spouse 0-1 and 2+ dependents, MFJ 0-1 / 2+, MFS. */
  filingThreshold: { single: number; hoh01: number; hoh2: number; mfj01: number; mfj2: number; mfs: number };
  /** Student Loan Interest Worksheet line 6: phase-out start for status 1, 3, 6 and for 2, 4 ($15,000 / $30,000 range). */
  studentLoanStart: [number, number];
  /** AR2441 line 8 decimal table: `maxRate` through `firstUpTo`, 1% less per `band`, `minRate` above `lastOver`. */
  careRate: { maxRate: number; firstUpTo: number; band: number; minRate: number };
  /** AR1000ADJ caps per taxpayer. */
  adjCaps: { tuitionAr: number; tuitionOther: number; tuitionRollover: number; intergenerational: number; disabledEach: number; organDonor: number; able: number };
  provisional: string[];
}

/** Low Income Tax Tables 2024 (booklet pp. 24-25), every row as printed. */
const LOW_2024: ArYearRules['lowIncome'] = {
  single: { zeroThrough: 14265, taxes: [27, 34, 41, 48, 55, 62, 69, 76, 83, 90, 97, 104, 111, 118, 125, 132, 139, 146, 153, 160, 167, 174, 181, 188, 195, 202, 209, 216] }, // to 17,000
  hoh01: { zeroThrough: 20282, taxes: [65, 75, 84, 93, 103, 112, 122, 131, 140, 150, 159, 169, 178, 187, 197, 206, 216, 225, 234, 244, 253, 263, 272, 281, 291, 300, 310, 319, 328, 338, 347, 357, 366, 375, 385, 394, 404, 413, 422, 432, 441, 451, 460, 469] }, // to 24,600
  hoh2: { zeroThrough: 24176, taxes: [92, 104, 116, 129, 141, 154, 166, 178, 191, 203, 216, 228, 240, 253, 265, 278, 290, 302, 315, 327, 340, 352, 364, 377, 389, 402, 414, 426, 439, 451, 464, 476, 488, 501, 513, 526, 538, 550, 563, 575, 588] }, // to 28,200
  mfj01: { zeroThrough: 24057, taxes: [75, 85, 95, 106, 116, 127, 137, 147, 158, 168, 179, 189, 199, 210, 220, 231, 241, 251, 262, 272, 283, 293, 303, 314, 324, 335, 345, 355, 366, 376, 387, 397, 407, 418, 428, 439, 449, 459, 470, 480, 491, 501, 511] }, // to 28,300
  mfj2: { zeroThrough: 28953, taxes: [108, 118, 129, 139, 150, 160, 170, 181, 191, 202, 212, 222, 233, 243, 254, 264, 275, 286, 296, 307, 318, 329, 340, 351, 362, 373, 384, 395, 405, 416, 427, 438, 449, 460, 471, 482, 493, 504, 514, 525, 536, 547, 558, 569, 580, 591, 602, 613, 623, 634, 645, 656, 667, 678, 689, 700, 711, 722, 732, 743, 754, 765] }, // to 35,100
};
/** Low Income Tax Tables 2025 (booklet pp. 24-25, Rev 12/12/2025 and 09/29/2025), every row as printed. */
const LOW_2025: ArYearRules['lowIncome'] = {
  single: { zeroThrough: 14643, taxes: [29, 33, 40, 47, 54, 61, 68, 75, 82, 89, 96, 103, 110, 117, 124, 131, 138, 145, 152, 159, 166, 173, 180, 187, 194, 201, 208, 215, 222] }, // to 17,500
  hoh01: { zeroThrough: 20820, taxes: [67, 77, 86, 95, 105, 114, 124, 133, 142, 152, 161, 171, 180, 189, 199, 208, 218, 227, 236, 246, 255, 265, 274, 283, 293, 302, 312, 321, 330, 340, 349, 359, 368, 377, 387, 396, 406, 415, 424, 434, 443, 453, 462, 471, 481] }, // to 25,300
  hoh2: { zeroThrough: 24818, taxes: [94, 107, 119, 132, 144, 156, 169, 181, 194, 206, 218, 231, 243, 256, 268, 280, 293, 305, 318, 330, 342, 355, 367, 380, 392, 404, 417, 429, 442, 454, 466, 479, 491, 504, 516, 528, 541, 553, 566, 578, 590, 603] }, // to 29,000
  mfj01: { zeroThrough: 24695, taxes: [77, 87, 98, 108, 118, 129, 139, 150, 160, 170, 181, 191, 202, 212, 222, 233, 243, 254, 264, 274, 285, 295, 306, 316, 326, 337, 347, 358, 368, 378, 389, 399, 410, 420, 430, 441, 451, 462, 472, 482, 493, 503, 514, 524] }, // to 29,000
  mfj2: { zeroThrough: 29722, taxes: [111, 122, 132, 143, 153, 163, 174, 184, 195, 205, 215, 226, 236, 247, 257, 267, 278, 289, 300, 311, 322, 333, 343, 354, 365, 376, 387, 398, 409, 420, 431, 442, 452, 463, 474, 485, 496, 507, 518, 529, 540, 551, 561, 572, 583, 594, 605, 616, 627, 638, 649, 660, 670, 681, 692, 703, 714, 725, 736, 747, 758, 769, 779, 790] }, // to 36,100
};

/** Phase-out rows: `count` rows of $100 from `from`, the minus adjustment starting at `first` and 10 less per row. */
const phaseRows = (from: number, count: number, first: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [from - 1 + 100 * (i + 1), Math.round((first - 10 * i) * 100) / 100] as [number, number]);

// 2024_TaxBrackets.pdf: 0% to $5,499; 2% to $10,899 (minus $109.98); 3% to $15,599 ($218.97); 3.4% to $25,699
// ($281.37); 3.9% to $92,300 ($409.86); then $92,301-$92,400 $397.40, ten dollars less per $100 row, with the starred
// row $94,301-$94,500 (two hundred dollars wide, $197.40); $95,501 and over $87.40.
const TABLE_2024: ArRegularTable = {
  base: [{ upTo: 5499, rate: 0, minus: 0 }, { upTo: 10899, rate: 0.02, minus: 109.98 }, { upTo: 15599, rate: 0.03, minus: 218.97 },
    { upTo: 25699, rate: 0.034, minus: 281.37 }, { upTo: 92300, rate: 0.039, minus: 409.86 }],
  phase: [...phaseRows(92301, 20, 397.40), [94500, 197.40], ...phaseRows(94501, 10, 187.40)],
  topRate: 0.039,
  finalMinus: 87.40,
  over100k: 3811, // booklet p. 30: "For $100,001 and over, your tax is $3,811 + 3.9% of the excess over $100,000"
};
// 2025_TaxBrackets.pdf: 0% to $5,599; 2% to $11,199 ($111.98); 3% to $15,999 ($223.97); 3.4% to $26,399 ($287.97);
// 3.9% to $94,700 ($419.96); then $94,701-$94,800 $399.30, ten dollars less per $100 row to $97,701-$97,800 $99.30;
// $97,801 and over $89.30; "For $100,001 and over, $3,809 + 3.9% of the excess over $100,000".
const TABLE_2025: ArRegularTable = {
  base: [{ upTo: 5599, rate: 0, minus: 0 }, { upTo: 11199, rate: 0.02, minus: 111.98 }, { upTo: 15999, rate: 0.03, minus: 223.97 },
    { upTo: 26399, rate: 0.034, minus: 287.97 }, { upTo: 94700, rate: 0.039, minus: 419.96 }],
  phase: phaseRows(94701, 31, 399.30),
  topRate: 0.039,
  finalMinus: 89.30,
  over100k: 3809,
};
// AR1000ES Worksheet 2026 (R 5/6/2026), Tax Rate Schedule: under $5,599 zero; then "tax is ... plus % of the excess
// over", and the table for $94,701.00 - $97,600.99.
const SCHEDULE_2026: ArRateSchedule = {
  rows: [
    { from: 5600, base: 0, rate: 0.02, over: 5599.99 }, { from: 11200, base: 111, rate: 0.03, over: 11199.99 },
    { from: 16000, base: 255, rate: 0.034, over: 15999.99 }, { from: 26400, base: 608, rate: 0.037, over: 26399.99 },
    { from: 30000, base: 741, rate: 0.037, over: 29999.99 }, { from: 40000, base: 1111, rate: 0.037, over: 39999.99 },
    { from: 50000, base: 1481, rate: 0.037, over: 49999.99 }, { from: 60000, base: 1851, rate: 0.037, over: 59999.99 },
    { from: 70000, base: 2221, rate: 0.037, over: 69999.99 }, { from: 80001, base: 2591, rate: 0.037, over: 80000.99 },
    { from: 97601, base: 3533, rate: 0.037, over: 97600.99 }, { from: 100000, base: 3618, rate: 0.037, over: 99999.99 },
  ],
  flatFrom: 94701,
  flat: [3136, 3150, 3163, 3177, 3191, 3204, 3218, 3232, 3245, 3259, 3273, 3287, 3300, 3314, 3328, 3341, 3355, 3369, 3382,
    3396, 3410, 3424, 3437, 3451, 3465, 3478, 3492, 3506, 3519],
};

// AR1000ADJ instructions (2024 and 2025): line 2 "cannot exceed $5,000 per taxpayer", rolled over from another state's
// plan "$7,500", other states' plans "up to $3,000"; line 7 "limited to $4,000 per year"; line 13 "$500 for each
// individual"; line 14 "up to $10,000"; line 18 ABLE "$5,000 per taxpayer".
const ADJ_CAPS: ArYearRules['adjCaps'] = { tuitionAr: 5000, tuitionOther: 3000, tuitionRollover: 7500, intergenerational: 4000, disabledEach: 500, organDonor: 10000, able: 5000 };
// AR2441 (2024, 2025) line 8: .35 for AGI $0-$15,000, one hundredth less per $2,000, .20 over $43,000.
const CARE_RATE: ArYearRules['careRate'] = { maxRate: 0.35, firstUpTo: 15000, band: 2000, minRate: 0.20 };

export const AR_RULES: Partial<Record<TaxYear, ArYearRules>> = {
  2024: {
    sources: [`${DFA}/2024_AR1000F_and_AR1000NR_Instructions.pdf`, `${DFA}/2024_TaxBrackets.pdf`, `${DFA}/2024_AR1000F_FullYearResidentIndividualIncomeTaxReturn.pdf`,
      `${DFA}/2024_AR1000ADJ_AdjustmentsSchedule_Instructions.pdf`, `${DFA}/2024_AR1000D_CapitalGains.pdf`, `${DFA}/2024_AR2441_Child_and_DependentCareExpenses_1.pdf`],
    table: TABLE_2024,
    schedule: null,
    standardDeduction: 2410, // booklet p. 14: "$2,410 $4,820 $2,410 $2,410 each $2,410 $2,410"
    lowIncome: LOW_2024,
    additionalCredit: { fullThrough: 25800, amount: 60, decrement: 5 }, // p. 21: "$0 - $25,800 $60 ... $26,801 - $26,900 $5"
    personalCredit: 29,
    filingThreshold: { single: 14266, hoh01: 20283, hoh2: 24177, mfj01: 24058, mfj2: 28954, mfs: 9410 }, // p. 10
    studentLoanStart: [80000, 165000], // p. 19 line 6
    careRate: CARE_RATE,
    adjCaps: ADJ_CAPS,
    provisional: [],
  },
  2025: {
    sources: [`${DFA}/2025_AR1000F_and_AR1000NR_Instructions.pdf`, `${DFA}/2025_TaxBrackets.pdf`, `${DFA}/2025_AR1000F_FullYearResidentIndividualIncomeTaxReturn_1.pdf`,
      `${DFA}/2025_AR1000ADJ_AdjustmentsSchedule_Instructions.pdf`, `${DFA}/2025_AR1000D_CapitalGains.pdf`, `${DFA}/2025_AR2441_Child_andDependentCareExpenses.pdf`,
      `${DFA}/2025_AR1000TC_Instructions.pdf`, `${DFA}/2025_AR4_Interest_and_Dividend.pdf`],
    table: TABLE_2025,
    schedule: null,
    standardDeduction: 2470, // booklet p. 14: "$2,470 $4,940 $2,470 $2,470 each $2,470 $2,470"
    lowIncome: LOW_2025,
    additionalCredit: { fullThrough: 26500, amount: 60, decrement: 5 }, // p. 21: "$0 - $26,500 $60 ... $27,501 - $27,600 $5"
    personalCredit: 29,
    filingThreshold: { single: 14644, hoh01: 20821, hoh2: 24819, mfj01: 24696, mfj2: 28723, mfs: 9470 }, // p. 10
    studentLoanStart: [85000, 170000], // p. 19 line 6
    careRate: CARE_RATE,
    adjCaps: ADJ_CAPS,
    provisional: [],
  },
  2026: {
    sources: [`${DFA}/2026_Final_AR1000ES_2.pdf`],
    table: null,
    schedule: SCHEDULE_2026,
    standardDeduction: 2470, // AR1000ES 2026 worksheet line 2: "the standard deduction of $2,470 per taxpayer"
    lowIncome: LOW_2025,
    additionalCredit: { fullThrough: 26500, amount: 60, decrement: 5 },
    personalCredit: 29, // AR1000ES 2026 tax credits: "$29", "$29 each"
    filingThreshold: { single: 14644, hoh01: 20821, hoh2: 24819, mfj01: 24696, mfj2: 28723, mfs: 9470 },
    studentLoanStart: [85000, 170000],
    careRate: CARE_RATE,
    adjCaps: ADJ_CAPS,
    provisional: [
      'No 2026 AR1000F or tax table is published yet: the tax is figured from the 2026 AR1000ES Tax Rate Schedule (top rate 3.7%) and the $2,470 standard deduction it states; the low income tax tables, the additional tax credit table, the filing thresholds and the child care decimal table are the 2025 ones.',
    ],
  },
};

/** Tax from the Regular Tax Table (or, without a table, the rate schedule) for net taxable income (line 28). */
export function arTableTax(netTaxable: number, rules: ArYearRules): number {
  const x = Math.max(0, Math.round(netTaxable));
  if (rules.schedule) return arScheduleTax(x, rules.schedule);
  const t = rules.table as ArRegularTable;
  if (x > 100000) return dollars(t.over100k + t.topRate * (x - 100000));
  // Rows: "As much as / But less than" $100 rows to 74,900; then 74,900-75,001; then 75,001-75,101 and so on to
  // 99,901-100,001 (booklet pp. 26-30). Tax at the row midpoint (TaxBrackets.pdf).
  let lo: number;
  let hi: number;
  if (x < 74900) { lo = Math.floor(x / 100) * 100; hi = lo + 100; }
  else if (x < 75001) { lo = 74900; hi = 75001; }
  else { lo = Math.floor((x - 1) / 100) * 100 + 1; hi = lo + 100; }
  return dollars(Math.max(0, arBracketFormula((lo + hi) / 2, t)));
}

/**
 * Tax Rate Schedule of the Form AR1000TD instructions (2024: R 10/29/2024; 2025). From the end of each schedule to $100,000
 * the form prints single amounts in $100 rows, which are those of the regular tax table. 2026: no form yet.
 */
const LUMP_SUM_RATE_SCHEDULE: Record<string, { rows: [number, number, number][]; tableFrom: number; over100k: number }> = {
  '2024': { rows: [[0, 0, 0], [5499.99, 0, 0.02], [10899.99, 107, 0.03], [15599.99, 248, 0.034], [25699.99, 591, 0.039], [29999.99, 758, 0.039], [39999.99, 1148, 0.039], [49999.99, 1538, 0.039], [59999.99, 1928, 0.039], [69999.99, 2318, 0.039], [80000.99, 2708, 0.039]], tableFrom: 92301, over100k: 3811 },
  '2025': { rows: [[0, 0, 0], [5599.99, 0, 0.02], [11199.99, 111, 0.03], [15999.99, 255, 0.034], [26399.99, 608, 0.039], [29999.99, 748, 0.039], [39999.99, 1138, 0.039], [49999.99, 1528, 0.039], [59999.99, 1918, 0.039], [69999.99, 2308, 0.039], [80000.99, 2698, 0.039]], tableFrom: 94701, over100k: 3809 },
};

/**
 * Form AR1000TD: 10 times the tax on a tenth of Form 1099-R boxes 2a and 8, less the minimum distribution allowance. No
 * capital gain election, death benefit exclusion or estate tax line. Shared distributions: figured on the whole, then shared.
 */
export function arLumpSumTax(form: Form4972ForParticipant, year: number, rules: ArYearRules): number {
  if (!form.usesTenYearOption) return 0;
  const schedule = LUMP_SUM_RATE_SCHEDULE[String(year)];
  const taxOnEqualPart = (amount: number): number => {
    if (!schedule) return arTableTax(amount, rules);
    if (amount >= 100000) return schedule.over100k + 0.039 * (amount - 100000);
    return amount >= schedule.tableFrom ? arTableTax(amount, rules) : taxByRateSchedule(schedule.rows)(amount);
  };
  return lumpSumAveragingTax({
    taxableAmount: form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0) / form.shareOfDistribution, annuityValue: num(form.lines['11']),
    hasMinimumDistributionAllowance: true, taxOnEqualPart,
  }) * form.shareOfDistribution;
}

/** The bracket formula at an amount: amount x rate - minus adjustment of the bracket the amount falls in. */
export function arBracketFormula(amount: number, t: ArRegularTable): number {
  for (const b of t.base) if (amount <= b.upTo) return amount * b.rate - b.minus;
  for (const [upTo, minus] of t.phase) if (amount <= upTo) return amount * t.topRate - minus;
  return amount * t.topRate - t.finalMinus;
}

/** Tax from a rate schedule (AR1000ES 2026). */
export function arScheduleTax(x: number, s: ArRateSchedule): number {
  if (x >= s.flatFrom && x < s.flatFrom + 100 * s.flat.length) return s.flat[Math.floor((x - s.flatFrom) / 100)];
  let row: ArRateSchedule['rows'][number] | null = null;
  for (const r of s.rows) if (x >= r.from) row = r;
  return row ? dollars(row.base + row.rate * (x - row.over)) : 0;
}

/** Low Income Tax Table lookup on AGI (line 25); null when the AGI is above the table. */
export function arLowIncomeTax(agi: number, table: ArLowTable): number | null {
  const x = Math.max(0, Math.round(agi));
  if (x <= table.zeroThrough) return 0;
  const firstTo = Math.ceil((table.zeroThrough + 1) / 100) * 100;
  const idx = x <= firstTo ? 0 : Math.ceil((x - firstTo) / 100);
  return idx < table.taxes.length ? table.taxes[idx] : null;
}

/** The last AGI a Low Income Tax Table covers. */
export function arLowIncomeMax(table: ArLowTable): number {
  return Math.ceil((table.zeroThrough + 1) / 100) * 100 + 100 * (table.taxes.length - 1);
}

/** Additional Tax Credit for Qualified Individuals (AR1000TC line 6 worksheet) for one net taxable income (line 28). */
export function arAdditionalCredit(netTaxable: number, rules: ArYearRules): number {
  const c = rules.additionalCredit;
  const x = Math.max(0, Math.round(netTaxable));
  if (x <= c.fullThrough) return c.amount;
  return Math.max(0, c.amount - c.decrement * Math.ceil((x - c.fullThrough) / 100));
}

/** AR2441 line 8 decimal for federal AGI (Form 1040 line 11). */
export function arCareRate(agi: number, rules: ArYearRules): number {
  const c = rules.careRate;
  if (agi <= c.firstUpTo) return c.maxRate;
  const steps = Math.ceil((agi - c.firstUpTo) / c.band);
  return Math.max(c.minRate, Math.round((c.maxRate - steps * 0.01) * 100) / 100);
}

/** AR1000F filing status codes. */
const STATUS_LABEL: Record<string, string> = {
  '1': 'Single', '2': 'Married filing joint', '3': 'Head of household', '4': 'Married filing separately on the same return',
  '5': 'Married filing separately on different returns', '6': 'Surviving spouse',
};
type ArCode = '1' | '2' | '3' | '4' | '5' | '6';

/** The AR1000F status for the federal status (booklet pp. 11-12); a federal joint return may also use status 4. */
export function arFilingStatus(status: FilingStatus): ArCode {
  if (status === 'married_joint') return '2';
  if (status === 'married_separate') return '5';
  if (status === 'head_of_household') return '3';
  if (status === 'qualifying_surviving_spouse') return '6';
  return '1';
}

type Who = PersonRole;
const WHO: Who[] = ['taxpayer', 'spouse'];
type ByWho = Record<Who, number>;
const both = (): ByWho => ({ taxpayer: 0, spouse: 0 });

/** "On January 1, <year + 1>, were you age 65 or over?" (booklet p. 12). */
function is65(dateOfBirth: string | undefined, year: number): boolean {
  return !!dateOfBirth && dateOfBirth <= `${year - 64}-01-01`;
}

/** Facts gathered once, by person, before the status and table choice. */
interface ArFacts {
  joint: boolean;
  /** AR1000F lines 8-22 by person, before the exclusions the low income tables make the filer give up. */
  L: Record<string, ByWho>;
  /** AR1000D inputs by person: long-term and short-term net (federal Schedule D lines 15 and 7, with adjustments). */
  capital: Record<Who, { lt: number; st: number }>;
  militaryPay: ByWho;
  militaryRetirement: ByWho;
  /** Line 18 taxable amounts (employer plans and qualified IRAs) before the $6,000 exemption. */
  line18Taxable: ByWho;
  /** Exempt income counted for the low income table qualification ("total income from all sources"). */
  exemptIncome: number;
  /** AR1000ADJ lines by person. */
  adj: Record<string, ByWho>;
  adjNotes: string[];
  studentLoanPaid: ByWho;
  dependents: number;
  notes: string[];
}

const ADJ_LINES = ['1', '2', '3', '4', '5', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18'];

/**
 * Lines 12 of Form AR1000F and Form AR1000ADJ: alimony "received as the result of a court order", and paid the same way
 * (2024 and 2025 instructions). Arkansas keeps the alimony rules of the Internal Revenue Code as in effect on January 1,
 * 1987 (Ark. Code 26-51-417), so the date of the agreement does not matter; but the payment is alimony only when the two
 * "did not designate that the payment was not alimony" (Department of Finance, Alimony Paid), so an agreement that says
 * the alimony is not income to the recipient does not count.
 */
const arkansasAlimony = (amounts: AlimonyAmounts, who: PersonRole): number => amounts.onFederalReturnBy[who] + amounts.underLaterAgreementsBy[who];

function arkansasAlimonyNotes(received: AlimonyAmounts, paid: AlimonyAmounts): string[] {
  const total = (by: Record<PersonRole, number>) => by.taxpayer + by.spouse;
  const notes = noteForTypedAmountsWithoutPerson({ incomeWithoutPerson: received.withoutPerson, adjustmentsWithoutPerson: paid.withoutPerson }, 'counted in the taxpayer\'s column');
  if (total(received.underLaterAgreementsBy) + total(paid.underLaterAgreementsBy) > 0) {
    notes.push('Alimony under a court order from 2019 or later: Arkansas taxes the person who receives it and lets the person who pays it deduct it (lines 12 of Form AR1000F and Form AR1000ADJ), although your federal return leaves it out.');
  }
  if (total(received.underAgreementsChangedToExcludeBy) + total(paid.underAgreementsChangedToExcludeBy) > 0) {
    notes.push('Alimony under an agreement that says it is not income to the recipient is left out of the Arkansas return too: Arkansas counts a payment only when you and the other person did not designate it as not alimony.');
  }
  return notes;
}

/**
 * AR1000ADJ line 9, Self-Employed Health Insurance Deduction Worksheet (2024 and 2025 booklets, p. 20): the smaller of the
 * premiums paid and "your net profit and any other earned income from the business under which the insurance plan was
 * established, less any deductions on Form AR1000ADJ, line 10" (retirement plans). The federal limit also takes off half of
 * the self-employment tax, which Arkansas does not deduct, so the Arkansas amount can be the larger one.
 */
function arkansasSelfEmployedHealthInsurance(fed: FederalResult): ByWho {
  const deduction = both();
  const worksheet = fed.selfEmployedHealthInsuranceWorksheet;
  if (worksheet) deduction[worksheet.owner] = Math.min(worksheet.line1, pos(worksheet.line2BeforeSelfEmploymentTax));
  (fed.form7206?.forms || []).forEach(f => {
    const F = f.lines;
    const earnedIncome = F['11'] ?? num(F['4']) - num(F['9']);
    // A Marketplace plan with the premium tax credit keeps the federal deduction for its premiums (deduction less line 14).
    deduction[f.owner] += Math.min(num(F['3']), pos(earnedIncome - num(F['12']))) + pos(f.deduction - num(F['14']));
  });
  return deduction;
}
const OI_ADD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const OI_SUB = ['12', '13', '14', '15', '16', '17', '18'];

/**
 * AR-OI line of each federal Schedule 1 amount (2025 AR-OI and its instructions; the 2024 form has the same items with
 * other numbers for "Other"). Ark. Code 26-51-404(a)(1)(E) taxes "income derived from any source whatever". The federal
 * exclusions behind lines 8c and 8r are Arkansas law: sections 108 (26-51-404(b)(10)) and 117 (26-51-404(a)(4)).
 */
const AR_TAXED_STUDENT_LOAN_REASONS: StudentLoanCancellationReason[] = ['closedSchoolOrMisled', 'educationDepartment', 'stateProgram', 'privateLender'];
/**
 * Canceled debt left out federally that is Arkansas income (AR-OI line 8). Sections 108 and 1017 are adopted "as in effect
 * on January 1, 2019" (Act 870 of 2019, Ark. Code 26-51-404(b)(10)), before the main home exclusion was extended past 2017;
 * student loans canceled "from other programs would be included" (instructions, item 15). An amount typed on AR-OI line 8
 * is used alone until the filer says it does not hold the federal amounts.
 */
function arCanceledDebtLeftOutFederally(ctx: StateContext): Record<PersonRole, number> {
  const typed = panelRows(ctx, 'ar-other-income').filter(r => String(r.line) === '8' && pos(r.amount) > 0);
  if (typed.length && !typed.some(r => r.federalOtherIncomeInTypedAmount === 'no')) return { taxpayer: 0, spouse: 0 };
  const home = mainHomeDebtLeftOutOnlyAsSuch(ctx);
  const loans = studentLoanDebtLeftOutFederally(ctx, AR_TAXED_STUDENT_LOAN_REASONS);
  return { taxpayer: home.taxpayer + loans.taxpayer, spouse: home.spouse + loans.spouse };
}
const AR_NOT_RECEIVED_INCOME = 'Arkansas taxes income "in the taxable year in which received" (Ark. Code 26-51-404(a)(2)), and an inclusion under section 951 or 951A is not a payment you received. If Arkansas taxes it in your case, enter it as an AR-OI addition.';
const AR_OI_LINE_OF_OTHER_INCOME: StateLineOfOtherIncome = {
  '8c': { line: '8' }, '8e medical savings account': { line: '2' }, '8e typed': { line: '3' }, '8f': { line: '2' },
  '8g': { line: '10' }, '8h': { line: '10' }, '8i': { line: '5' }, '8j': { line: '10' }, '8k': { line: '10' }, '8l': { line: '10' },
  '8m': { line: '10' }, '8n': { leftOut: AR_NOT_RECEIVED_INCOME }, '8o': { leftOut: AR_NOT_RECEIVED_INCOME }, '8q': { line: '10' },
  '8r': { line: '6' }, '8t': { line: '10' }, '8u': { line: '10' }, '8v': { line: '10' },
};
const AR_OI_LINE_NAMES: Record<string, string> = {
  '2': 'HSA / MSA taxable distributions', '3': 'long-term care insurance contracts', '5': 'lottery and contest winnings',
  '6': 'scholarships, fellowships and stipends', '8': 'cancellation of debt', '10': 'other additions',
};
const arOtherIncomeOnOi = (ctx: StateContext): OtherIncomeOnStateLines =>
  otherIncomeOnStateLines(ctx, 'AR', AR_OI_LINE_OF_OTHER_INCOME, line => panelRows(ctx, 'ar-other-income').filter(r => String(r.line) === line), line => `Line 22 (AR-OI, ${AR_OI_LINE_NAMES[line]})`);

function gatherFacts(ctx: StateContext, rules: ArYearRules): ArFacts {
  const fed = ctx.federal;
  const input = ctx.input;
  const joint = input.filingStatus === 'married_joint';
  const ownerOf = (x: { owner?: unknown }): Who => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const sources = input.otherIncome?.sources || [];
  const incomeLines = fed.incomeLines || {};
  const s1 = fed.schedule1Lines || {};
  const notes: string[] = [];
  const L: Record<string, ByWho> = {};
  ['8', '10', '11', '12', '13', '14', '15', '16', '19', '20', '21', '22'].forEach(l => { L[l] = both(); });
  /** Split a federal total between the spouses by each one's share of the documents. */
  const split = (line: string, total: number, shares: ByWho) => {
    const sum = shares.taxpayer + shares.spouse;
    const sp = joint && sum !== 0 ? total * shares.spouse / sum : 0;
    L[line].spouse += sp;
    L[line].taxpayer += total - sp;
  };
  const person = panelRows(ctx, 'ar-person-facts');
  const facts = (who: Who) => person.filter(r => ownerOf(r) === who);

  // Line 8: W-2 wages (box 1); active duty military pay goes on line 9 and is exempt.
  const militaryPay = both();
  WHO.forEach(who => {
    militaryPay[who] = facts(who).reduce((s, r) => s + pos(r.militaryPay), 0);
    // Medicaid waiver payments in W-2 box 1 that section 131 excludes (Notice 2014-7): Arkansas has adopted section 131
    // (Ark. Code 26-51-404(b)(18)). The other line 8s payments were never in these wages.
    const waiverPayments = joint || who === 'taxpayer' ? Math.min(pos(input[who]?.medicaidWaiverPayments?.nontaxableInW2Box1), pos(fed.personIncome?.[who]?.wages) - militaryPay[who]) : 0;
    if (waiverPayments > 0) notes.push(`Line 8 leaves out $${dollars(waiverPayments).toLocaleString('en-US')} of Medicaid waiver payments in W-2 box 1 that your federal return excludes (Schedule 1 line 8s): Arkansas follows section 131 on foster care payments.`);
    L['8'][who] = pos(fed.personIncome?.[who]?.wages) - militaryPay[who] - waiverPayments;
  });

  // Line 10: interest (federal line 2b) less U.S. obligation interest (1099-INT box 3, less box 12), plus interest on
  // other states' bonds (1099-INT box 8, 1099-DIV box 12), which Arkansas taxes (AR4 Part I), less the part from
  // Arkansas bonds.
  const interestFacts = panelRows(ctx, 'ar-interest-facts');
  const intShare = both();
  const usInt = both();
  const muni = both();
  sources.forEach(s => {
    const who = ownerOf(s);
    if (s.type === '1099-INT') {
      intShare[who] += pos(s.amount) + pos(s.treasuryInterest);
      usInt[who] += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
      muni[who] += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
    }
    if (s.type === '1099-DIV') muni[who] += pos(s.exemptInterestDividends);
  });
  const govFundDividends = both();
  interestFacts.forEach(r => {
    const who = ownerOf(r);
    usInt[who] += pos(r.usObligationOther);
    muni[who] = Math.max(0, muni[who] - pos(r.arkansasBondInterest)) + pos(r.otherStateInterestNotOn1099);
    govFundDividends[who] += pos(r.governmentFundDividends);
  });
  split('10', num(incomeLines['2b']), intShare);
  WHO.forEach(who => { L['10'][who] += muni[who] - usInt[who]; });

  // Line 11: dividends (federal line 3b), less dividends from U.S. government securities funds ("Interest from
  // government securities paid to individuals through a mutual fund is exempt", p. 10).
  const divShare = both();
  sources.forEach(s => { if (s.type === '1099-DIV') divShare[ownerOf(s)] += pos(s.amount); });
  split('11', num(incomeLines['3b']), divShare);
  WHO.forEach(who => { L['11'][who] -= govFundDividends[who]; });

  // Line 12: alimony received; line 13: business income (Schedule C); line 20: farm income; line 19: Schedule E;
  // line 21: unemployment (1099-G box 1).
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  WHO.forEach(who => { L['12'][who] += arkansasAlimony(alimonyReceived, who); });
  const seShare: ByWho = { taxpayer: num(fed.personIncome?.taxpayer?.selfEmploymentProfit), spouse: num(fed.personIncome?.spouse?.selfEmploymentProfit) };
  split('13', num(s1['3']), seShare);
  split('20', num(s1['6']), seShare);
  // Line 15: the ordinary gain or loss from Part II of federal Form 4797.
  WHO.forEach(who => { L['15'][who] += joint || who === 'taxpayer' ? form4797Amounts(ctx.input, fed, joint ? { owner: who } : {}).ordinary : 0; });
  const k1 = both();
  sources.forEach(s => { if (s.type === 'Schedule K-1') k1[ownerOf(s)] += num(s.amount); });
  L['19'].spouse += joint ? k1.spouse : 0;
  L['19'].taxpayer += num(s1['5']) - (joint ? k1.spouse : 0);
  const ui = both();
  sources.forEach(s => { if (s.type === '1099-G') ui[ownerOf(s)] += pos(s.amount); });
  split('21', num(s1['7']), ui);

  // Line 22 (AR-OI): gambling winnings (line 4), other income (line 10) and the foreign earned income exclusion (line
  // 14) as on federal Schedule 1 lines 8b, 8z and 8d; the other AR-OI lines from the panel.
  const gamb = both();
  const other = both();
  const typedOtherIncome = typedOtherIncomeOfPerson(ctx);
  WHO.forEach(who => { gamb[who] += pos(typedOtherIncome[who]['8b']); });
  sources.forEach(s => {
    if (s.type === 'W-2G') gamb[ownerOf(s)] += pos(s.amount);
    if (s.type === 'Other' || s.type === '1099-MISC') other[ownerOf(s)] += num(s.amount);
  });
  split('22', num(s1['8b']), gamb);
  split('22', num(s1['8z']), other);
  L['22'].taxpayer += num(s1['8d']);
  // Schedule 1 lines 8c, 8e to 8o and 8q to 8v on their AR-OI lines.
  const otherIncome = arOtherIncomeOnOi(ctx);
  otherIncome.counted.forEach(a => { L['22'][a.owner] += a.amount; });
  notes.push(...otherIncome.notes);
  const debtTaxedByArkansasOnly = arCanceledDebtLeftOutFederally(ctx);
  WHO.forEach(who => { L['22'][who] += debtTaxedByArkansasOnly[who]; });
  if (ofBothPeople(mainHomeDebtLeftOutOnlyAsSuch(ctx)) > 0) notes.push('Arkansas taxes canceled main home debt that federal law leaves out (AR-OI line 8): it follows section 108 as in effect on January 1, 2019, which covers only debt canceled before 2018 or under an arrangement in writing before 2018. If yours was agreed in writing before 2018, enter it as a subtraction on AR-OI.');
  if (ofBothPeople(studentLoanDebtLeftOutFederally(ctx, AR_TAXED_STUDENT_LOAN_REASONS)) > 0) notes.push('Arkansas taxes canceled student loans that federal law leaves out, except Public Service Loan Forgiveness and total and permanent disability (AR-OI line 8).');
  panelRows(ctx, 'ar-other-income').forEach(r => {
    const line = String(r.line || '');
    const amt = pos(r.amount);
    if (OI_ADD.includes(line)) L['22'][ownerOf(r)] += amt;
    else if (OI_SUB.includes(line)) L['22'][ownerOf(r)] -= amt;
  });

  // Line 14: AR1000D. Federal Schedule D line 15 (long-term) and line 7 (short-term), or the capital gain
  // distributions on Form 1040 line 7 when there is no Schedule D.
  const sd = fed.scheduleD?.lines;
  const fedLT = sd && (sd['15'] !== undefined || sd['7'] !== undefined) ? num(sd['15']) : num(incomeLines['7']);
  const fedST = sd && sd['7'] !== undefined ? num(sd['7']) : 0;
  // A joint return's gain by person: the spouse's sales and capital gain distributions; the rest is the taxpayer's.
  const spLT = joint ? arSpouseCapital(ctx, 'long') : 0;
  const spST = joint ? arSpouseCapital(ctx, 'short') : 0;
  const capAdj = panelRows(ctx, 'ar-capital');
  const ltAdj = both();
  const stAdj = both();
  capAdj.forEach(r => { ltAdj[ownerOf(r)] += num(r.longTermAdjustment); stAdj[ownerOf(r)] += num(r.shortTermAdjustment); });
  const D = (who: Who) => {
    const lt = (who === 'spouse' ? spLT : fedLT - spLT) + ltAdj[who];
    const st = (who === 'spouse' ? spST : fedST - spST) + stAdj[who];
    return { lt, st };
  };
  const capital = { taxpayer: D('taxpayer'), spouse: D('spouse') };

  // Lines 16-18: 1099-R distributions. Employer plans and qualified IRA distributions (age 59 1/2: code 7; death: 4;
  // disability: 3) go on line 18 with the $6,000 exemption; other IRA distributions and nonqualified annuities on line
  // 16; uniformed services retirement on line 17 (exempt); Railroad Retirement Board benefits are exempt.
  const retire = panelRows(ctx, 'ar-retirement');
  const militaryRetirement = both();
  const line18Taxable = both();
  let exemptIncome = 0;
  retirementDistributionsWithCorrective(fed).forEach(d => {
    if (d.line === 'none') return;
    const who: Who = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const row = retire.find(r => String(r.sourceId) === String(d.id)) || {};
    const kind = String(row.kind || 'auto');
    const taxable = pos(d.taxable);
    if (kind === 'military') { militaryRetirement[who] += taxable; return; }
    if (kind === 'rrb') { exemptIncome += taxable; return; }
    if (kind === 'annuity') { L['16'][who] += taxable; return; }
    const qualifiedIra = d.codes.some(c => c === '7' || c === '3' || c === '4' || c === 'Q' || c === 'G');
    if (kind === 'employer' || (kind === 'auto' && d.line === 'pension')) line18Taxable[who] += taxable;
    else if (kind === 'ira_qualified' || (kind === 'auto' && qualifiedIra)) line18Taxable[who] += taxable;
    else L['16'][who] += taxable;
  });
  // Social Security and other exempt income count toward the low income table limit (p. 24, qualification 1).
  exemptIncome += sources.filter(s => s.type === 'SSA-1099').reduce((s, x) => s + pos(x.amount), 0);
  exemptIncome += usInt.taxpayer + usInt.spouse + interestFacts.reduce((s, r) => s + pos(r.arkansasBondInterest), 0);

  // AR1000ADJ.
  const adj: Record<string, ByWho> = {};
  ADJ_LINES.forEach(l => { adj[l] = both(); });
  const adjNotes: string[] = [];
  const sa = fed.schedule1Adjustments;
  // Line 3: IRA deduction as figured on the federal return (Arkansas uses the federal limits with Arkansas AGI: p. 19).
  const iraPersons = sa?.ira?.persons || [];
  if (iraPersons.length) iraPersons.forEach((p, i) => { adj['3'][joint && i === 1 ? 'spouse' : 'taxpayer'] += pos(p.deduction); });
  else adj['3'].taxpayer += pos(sa?.ira?.deduction);
  // Line 5: HSA (Form 8889) by account holder.
  (sa?.hsa?.forms || []).forEach(f => { adj['5'][ownerOf(f)] += pos(f.deduction); });
  // Line 10: Keogh, SEP and SIMPLE plans; line 9: self-employed health insurance; line 11: early withdrawal penalty;
  // line 12: alimony paid.
  (sa?.seRetirement?.plans || []).forEach(p => { adj['10'][joint && p.owner === 'spouse' ? 'spouse' : 'taxpayer'] += pos(p.deduction); });
  if (!(sa?.seRetirement?.plans || []).length) adj['10'].taxpayer += pos(sa?.seRetirement?.deduction);
  const adjIn = input.adjustments || {};
  const healthInsurance = arkansasSelfEmployedHealthInsurance(fed);
  WHO.forEach(who => { adj['9'][joint ? who : 'taxpayer'] += healthInsurance[who]; });
  sources.filter(s => s.type === '1099-INT').forEach(s => { adj['11'][ownerOf(s)] += pos(s.earlyWithdrawalPenalty); });
  adj['11'][ownerOf({ owner: adjIn.earlyWithdrawalPenaltyOwner })] += pos(adjIn.earlyWithdrawalPenalty);
  const alimonyPaid = alimonyPaidAmounts(ctx);
  WHO.forEach(who => { adj['12'][who] += arkansasAlimony(alimonyPaid, who); });
  notes.push(...arkansasAlimonyNotes(alimonyReceived, alimonyPaid));
  // Lines typed per line: Texarkana, tuition savings, MSA, intergenerational trust, moving, disabled individuals, organ
  // donor, military reserve, reforestation, teachers, ABLE.
  const caps = rules.adjCaps;
  const tuition = { ar: both(), other: both(), rollover: both() };
  panelRows(ctx, 'ar-adjustments').forEach(r => {
    const line = String(r.line || '');
    const who = ownerOf(r);
    const amt = pos(r.amount);
    if (line === '2ar') tuition.ar[who] += amt;
    else if (line === '2other') tuition.other[who] += amt;
    else if (line === '2rollover') tuition.rollover[who] += amt;
    else if (line === '7') adj['7'][who] += Math.min(caps.intergenerational, amt);
    else if (line === '13') adj['13'][who] += caps.disabledEach * Math.floor(amt);
    else if (line === '14') adj['14'][who] += Math.min(caps.organDonor, amt);
    else if (line === '18') adj['18'][who] += Math.min(caps.able, amt);
    else if (ADJ_LINES.includes(line)) adj[line][who] += amt;
  });
  WHO.forEach(who => {
    // Line 2: $5,000 per taxpayer for the Arkansas plan, $3,000 for another state's plan, $7,500 for a rollover.
    const t = Math.min(caps.tuitionAr, tuition.ar[who]) + Math.min(caps.tuitionOther, tuition.other[who]) + Math.min(caps.tuitionRollover, tuition.rollover[who]);
    adj['2'][who] += t;
    // Line 15: a reservist's travel more than 100 miles from home, "whether or not you itemize" (AR2106 instructions, line 10).
    if (!adj['15'][who]) adj['15'][who] = employeeBusinessExpensesByPerson(ctx)[who].reservistTravel;
    if (tuition.ar[who] > caps.tuitionAr) adjNotes.push(`AR1000ADJ line 2: $${dollars(tuition.ar[who] - caps.tuitionAr)} of tuition savings contributions over $${caps.tuitionAr} may be carried forward to the next 4 years.`);
  });
  const studentLoanPaid: ByWho = { taxpayer: pos(adjIn.studentLoan), spouse: 0 };
  // The spouse's part (filing status 4): the question on the federal screen, or the field this state's panel had before it.
  if (joint) {
    const spouseAmountOnSavedPanel = panelRows(ctx, 'ar-person-facts').filter(r => ownerOf(r) === 'spouse').reduce((s, r) => s + pos(r.studentLoanInterestShare), 0);
    const answered = studentLoanInterestPaidBySpouse(ctx);
    studentLoanPaid.spouse = answered ?? Math.min(studentLoanPaid.taxpayer, spouseAmountOnSavedPanel);
    studentLoanPaid.taxpayer -= studentLoanPaid.spouse;
    if (answered === null && studentLoanPaid.spouse > 0) notes.push(studentLoanInterestFromSavedStatePanelNote(studentLoanPaid.spouse, 'panel "Arkansas facts about you and your spouse"'));
  }

  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);

  return { joint, L, capital, militaryPay, militaryRetirement, line18Taxable, exemptIncome, adj, adjNotes, studentLoanPaid, dependents, notes };
}

/** The spouse's long- or short-term net from the spouse's own sales and capital gain distributions. */
function arSpouseCapital(ctx: StateContext, term: 'long' | 'short'): number {
  let t = 0;
  (ctx.input.otherIncome?.capitalSales || []).forEach(s => {
    if (s.owner !== 'spouse') return;
    const long = s.inherited || s.term === 'long' || (!s.term && !!s.dateAcquired && !!s.dateSold && arMoreThanAYear(s.dateAcquired, s.dateSold));
    if ((term === 'long') === long) t += num(s.proceeds) - num(s.costBasis) + num(s.adjustmentAmount) + pos(s.washSaleLossDisallowed);
  });
  if (term === 'long') (ctx.input.otherIncome?.sources || []).forEach(s => { if (s.owner === 'spouse' && s.type === '1099-DIV') t += pos(s.capitalGainDistributions); });
  if (term === 'long') t += form4797Amounts(ctx.input, ctx.federal, { owner: 'spouse' }).capital;
  t += capitalGainsFromOtherFormsByTerm(ctx.input.otherIncome?.capitalGainsFromOtherForms, 'spouse')[term];
  return t;
}

function arMoreThanAYear(acquired: string, sold: string): boolean {
  const a = new Date(`${acquired}T00:00:00Z`);
  const oneYear = new Date(Date.UTC(a.getUTCFullYear() + 1, a.getUTCMonth(), a.getUTCDate()));
  return new Date(`${sold}T00:00:00Z`) > oneYear;
}

/** AR1000D for one column: Arkansas net capital gain or loss (line 12). */
export function arCapitalGain(lt: number, st: number, lossLimit: number): Record<string, number> {
  const D: Record<string, number> = {};
  D['3'] = dollars(lt);
  D['6'] = st < 0 ? dollars(st) : 0;
  D['7a'] = D['3'] + D['6'];
  D['7b'] = D['7a'] > 0 ? Math.min(10000000, D['7a']) : D['7a'];
  D['8'] = D['7b'] > 0 ? dollars(D['7b'] * 0.5) : D['7b'];
  D['11'] = st > 0 ? dollars(st) : 0;
  D['12'] = Math.max(-lossLimit, D['8'] + D['11']);
  return D;
}

/** One complete AR1000F. */
interface ArFigured { comp: StateComputation; netTax: number; valid: boolean; why: string }

type Col = 'A' | 'B';

/** AR1000F income lines and the federal allocation lines each is built from (as column C of AR1000NR reads them). */
const AR_LINE_KEYS: [string, string[]][] = [
  ['8', ['1z']], ['10', ['2b']], ['11', ['3b']], ['12', ['s1-2a']], ['13', ['s1-3']], ['15', ['s1-4']],
  ['16', ['4b', '5b']], ['19', ['s1-5']], ['20', ['s1-6']], ['21', ['s1-7']], ['22', ['s1-8b', 's1-8z']],
];

/**
 * AR1000TC line 2, Step 2: the AR1000F facts "with all the other states' income/losses removed". Each Arkansas income
 * line (and the capital gains and line 18 retirement amounts) keeps the part of its federal line that is not in
 * `removed` (the income received while an Arkansas resident and sourced to the other states, by allocation line).
 */
function arFactsWithout(facts: ArFacts, fed: FederalResult, removed: Record<string, number>): ArFacts {
  const keep = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + (ALLOCATION_LINES.find(l => l.key === k)?.federal(fed) || 0), 0);
    const r = keys.reduce((t, k) => t + (removed[k] || 0), 0);
    return f ? Math.min(1, Math.max(0, 1 - r / f)) : 1;
  };
  const scale = (v: ByWho, k: number): ByWho => ({ taxpayer: v.taxpayer * k, spouse: v.spouse * k });
  const L: Record<string, ByWho> = { ...facts.L };
  AR_LINE_KEYS.forEach(([line, keys]) => { if (L[line]) L[line] = scale(L[line], keep(...keys)); });
  const cg = keep('7');
  const capital = { taxpayer: { lt: facts.capital.taxpayer.lt * cg, st: facts.capital.taxpayer.st * cg }, spouse: { lt: facts.capital.spouse.lt * cg, st: facts.capital.spouse.st * cg } };
  return { ...facts, L, capital, line18Taxable: scale(facts.line18Taxable, keep('4b', '5b')) };
}

function figureAr(ctx: StateContext, rules: ArYearRules, facts: ArFacts, code: ArCode, useLowTable: boolean, step2 = false): ArFigured {
  const fed = ctx.federal;
  const year = ctx.year;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sep = code === '4';
  const married = code === '2' || code === '4';
  const colOf = (who: Who): Col => (sep && who === 'spouse' ? 'B' : 'A');
  const cols: Col[] = sep ? ['A', 'B'] : ['A'];
  const per = (): Record<Col, number> => ({ A: 0, B: 0 });
  const setCol = (line: string, v: Record<Col, number>) => { lines[line] = v.A; if (sep) lines[`${line}-B`] = v.B; };
  const fromWho = (v: ByWho): Record<Col, number> => {
    const out = per();
    WHO.forEach(w => { out[colOf(w)] += v[w]; });
    cols.forEach(c => { out[c] = dollars(out[c]); });
    return out;
  };

  // ---- Lines 16-18: retirement. The low income tables require giving up the exemptions (p. 14, line 26).
  const ex18 = both();
  const net18 = both();
  WHO.forEach(w => {
    const room = useLowTable ? 0 : Math.max(0, 6000 - facts.militaryRetirement[w]);
    ex18[w] = Math.min(facts.line18Taxable[w], room);
    net18[w] = facts.line18Taxable[w] - ex18[w];
  });
  const L: Record<string, Record<Col, number>> = {};
  Object.keys(facts.L).forEach(l => { L[l] = fromWho(facts.L[l]); });
  if (useLowTable) {
    // Military pay and military retirement are then income (lines 8 and 17 as taxable).
    const mp = fromWho(facts.militaryPay);
    cols.forEach(c => { L['8'][c] += mp[c]; });
  }
  L['17'] = useLowTable ? fromWho(facts.militaryRetirement) : per();
  // Status 2: both spouses' line 18 amounts in column A (18A and 18B); status 4: 18B in column B.
  const L18A = per();
  const L18B = per();
  L18A.A = dollars(net18.taxpayer);
  if (sep) L18B.B = dollars(net18.spouse); else L18B.A = dollars(net18.spouse);
  // Line 14: AR1000D by column.
  const cap = facts.capital;
  const lossLimit = code === '4' || code === '5' ? 1500 : 3000;
  const Dcols: Record<Col, Record<string, number>> = {
    A: arCapitalGain(sep ? cap.taxpayer.lt : cap.taxpayer.lt + cap.spouse.lt, sep ? cap.taxpayer.st : cap.taxpayer.st + cap.spouse.st, lossLimit),
    B: arCapitalGain(cap.spouse.lt, cap.spouse.st, lossLimit),
  };
  L['14'] = { A: Dcols.A['12'], B: sep ? Dcols.B['12'] : 0 };
  Object.entries(Dcols.A).forEach(([k, v]) => { lines[`D-${k}`] = v; });
  if (sep) Object.entries(Dcols.B).forEach(([k, v]) => { lines[`D-${k}-B`] = v; });

  const incomeLines = ['8', '10', '11', '12', '13', '14', '15', '16', '17', '18A', '18B', '19', '20', '21', '22'];
  L['18A'] = L18A; L['18B'] = L18B;
  if (!L['15']) L['15'] = per();
  incomeLines.forEach(l => setCol(l, L[l]));
  lines['9-taxpayer'] = dollars(facts.militaryPay.taxpayer);
  lines['9-spouse'] = dollars(facts.militaryPay.spouse);
  lines['17-taxpayer'] = dollars(facts.militaryRetirement.taxpayer);
  lines['17-spouse'] = dollars(facts.militaryRetirement.spouse);
  lines['18A-exempt'] = dollars(ex18.taxpayer);
  lines['18B-exempt'] = dollars(ex18.spouse);
  const L23 = per();
  cols.forEach(c => { L23[c] = incomeLines.reduce((s, l) => s + (l === '17' ? 0 : L[l][c]), 0); });
  setCol('23', L23);

  // ---- Line 24: AR1000ADJ. Student loan interest from the worksheet (p. 19) on Arkansas figures.
  const ADJ: Record<string, Record<Col, number>> = {};
  Object.keys(facts.adj).forEach(l => { ADJ[l] = fromWho(facts.adj[l]); });
  const otherAdj = per();
  cols.forEach(c => { otherAdj[c] = Object.keys(ADJ).reduce((s, l) => s + ADJ[l][c], 0); });
  ADJ['6'] = per();
  const slPaid = facts.studentLoanPaid.taxpayer + facts.studentLoanPaid.spouse;
  const dependentFiler = !!ctx.input.taxpayer?.canBeClaimedAsDependent;
  if (slPaid > 0 && code !== '5' && !dependentFiler) {
    const W: Record<string, number> = {};
    W['1'] = dollars(slPaid);
    W['2'] = Math.min(W['1'], 2500);
    W['3'] = L23.A + L23.B;
    W['4'] = otherAdj.A + otherAdj.B;
    W['5'] = W['3'] - W['4'];
    const jointLike = code === '2' || code === '4';
    const start = rules.studentLoanStart[jointLike ? 1 : 0];
    const range = jointLike ? 30000 : 15000;
    if (W['5'] >= start + range) W['10'] = 0;
    else {
      W['6'] = start;
      W['7'] = Math.max(0, W['5'] - start);
      W['8'] = Math.round(W['7'] / range * 1000) / 1000;
      W['9'] = dollars(W['2'] * W['8']);
      W['10'] = W['2'] - W['9'];
    }
    if (sep) {
      const share = slPaid > 0 ? Math.round(facts.studentLoanPaid.taxpayer / slPaid * 1000) / 1000 : 1;
      W['14'] = dollars(W['10'] * share);
      W['15'] = W['10'] - W['14'];
      ADJ['6'].A = W['14']; ADJ['6'].B = W['15'];
    } else ADJ['6'].A = W['10'];
    Object.entries(W).forEach(([k, v]) => { lines[`SL-${k}`] = v; });
  }
  const L24 = per();
  cols.forEach(c => { L24[c] = Object.keys(ADJ).reduce((s, l) => s + ADJ[l][c], 0); });
  Object.keys(ADJ).forEach(l => setCol(`ADJ-${l}`, ADJ[l]));
  setCol('24', L24);
  const L25 = per();
  cols.forEach(c => { L25[c] = L23[c] - L24[c]; });
  setCol('25', L25);
  const agi = L25.A + L25.B;

  // ---- Line 27: low income table, standard deduction or AR3 itemized deductions.
  const ded = panelRows(ctx, 'ar-deduction')[0] || {};
  const sa = fed.itemizedCalc.scheduleALines || {};
  const A: Record<string, number> = {};
  A['1'] = dollars(pos(sa['1']));
  A['2'] = agi;
  A['3'] = dollars(Math.max(0, agi) * 0.10);
  A['4'] = Math.max(0, A['1'] - A['3']);
  A['5'] = dollars(pos(sa['5b']));
  A['6'] = dollars(pos(sa['5c']) + pos(ded.otherTaxes));
  A['7'] = A['5'] + A['6'];
  A['8'] = dollars(pos(sa['8a']));
  A['9'] = dollars(pos(sa['8b']));
  A['10'] = Math.max(0, dollars(pos(sa['8e']) - pos(sa['8a']) - pos(sa['8b']) - pos(sa['8d']))); // points (federal line 8c)
  A['11'] = dollars(pos(sa['9']));
  A['12'] = A['8'] + A['9'] + A['10'] + A['11'];
  A['13'] = Math.max(0, dollars(pos(sa['14']) - pos(sa['13'])));
  A['14'] = dollars(pos(ded.artisticContributions));
  A['15'] = 0;
  A['16'] = dollars(pos(sa['13']));
  A['17'] = A['13'] + A['14'] + A['15'] + A['16'];
  A['18'] = dollars(pos(ded.casualtyLoss));
  A['19'] = dollars(pos(ded.tuitionDeduction));
  // Line 20: "Any part of the line 10 total that is not deducted according to the special rules" (AR2106 instructions).
  const employeeExpenses = employeeBusinessExpensesByPerson(ctx);
  A['20'] = dollars(pos(ded.employeeBusinessExpenses)
    || WHO.reduce((sum, who) => sum + employeeExpenses[who].allExpenses - employeeExpenses[who].reservistTravel, 0));
  A['21'] = dollars(pos(ded.otherMiscellaneous2pct));
  A['22'] = A['20'] + A['21'];
  A['23'] = agi;
  A['24'] = dollars(Math.max(0, agi) * 0.02);
  A['25'] = Math.max(0, A['22'] - A['24']);
  A['26'] = Math.min(1000, dollars(pos(ded.volunteerFirefighter)));
  // Ark. Code 26-51-424(a)(2)(B): gambling losses are "deductible to the extent of gambling winnings", its own rule, so the
  // federal 90% limit of 2026 does not apply.
  A['27'] = dollars(gamblingLossesWithoutNinetyPercentLimit(ctx));
  const federalOther = otherFederalItemizedDeductions(ctx);
  const line28 = federalLossesBesideTypedAmount(dollars(federalOther.incomeProducingPropertyLoss + federalOther.netQualifiedDisasterLoss + federalOther.impairmentRelatedWorkExpenses),
    dollars(pos(ded.otherMiscellaneous) + pos(ded.casualtyLoss)), ded.federalLossesInTypedAmount, 'Arkansas AR3 lines 18 and 28');
  notes.push(...line28.notes);
  A['28'] = dollars(pos(ded.otherMiscellaneous)) + line28.amount;
  A['29'] = A['26'] + A['27'] + A['28'];
  A['30'] = A['4'] + A['7'] + A['12'] + A['17'] + A['18'] + A['19'] + A['25'] + A['29'];
  const choice = String(ded.choice || 'auto');
  const std = rules.standardDeduction;
  const stdTotal = code === '2' ? 2 * std : std * cols.length;
  const mustItemize = (code === '4' || code === '5') && !!ded.spouseItemizes;
  const itemize = !useLowTable && (mustItemize || choice === 'itemized' || (choice !== 'standard' && A['30'] > stdTotal));
  const L27 = per();
  if (useLowTable) { /* zero: the standard deduction is built into the table */ }
  else if (itemize) {
    if (sep) {
      // AR3 lines 31-35: prorate by each spouse's AGI (line 25), percentage rounded to a whole percent.
      A['31A'] = L25.A; A['31B'] = L25.B; A['32'] = L25.A + L25.B;
      A['33'] = A['32'] > 0 ? Math.round(Math.max(0, Math.min(1, L25.A / A['32'])) * 100) : 50;
      A['34'] = dollars(A['30'] * A['33'] / 100);
      A['35'] = A['30'] - A['34'];
      L27.A = A['34']; L27.B = A['35'];
    } else L27.A = A['30'];
  } else {
    // "If the amount on line 25 is less than the Standard Deduction, enter the amount from line 25 on line 27."
    if (code === '2') L27.A = Math.max(0, Math.min(2 * std, L25.A));
    else cols.forEach(c => { L27[c] = Math.max(0, Math.min(std, L25[c])); });
  }
  setCol('27', L27);
  lines['26'] = useLowTable ? 1 : itemize ? 3 : 2;
  if (mustItemize && A['30'] < stdTotal) notes.push('Your spouse itemizes, so you must itemize too (booklet p. 14).');

  // ---- Lines 28-30: net taxable income and tax.
  const L28 = per();
  const L29 = per();
  cols.forEach(c => { L28[c] = Math.max(0, L25[c] - L27[c]); });
  let lowKey: ArLowTableKey | null = null;
  let valid = true;
  let why = '';
  if (useLowTable) {
    lowKey = code === '1' ? 'single' : code === '2' ? (facts.dependents >= 2 ? 'mfj2' : 'mfj01') : (facts.dependents >= 2 ? 'hoh2' : 'hoh01');
    const table = rules.lowIncome[lowKey];
    const t = arLowIncomeTax(L25.A, table);
    // Qualification 1: total income from all sources within the table.
    const totalAll = L23.A + facts.exemptIncome;
    if (t === null || totalAll > arLowIncomeMax(table)) { valid = false; why = 'income above the low income table'; }
    L29.A = t || 0;
  } else cols.forEach(c => { L29[c] = arTableTax(L28[c], rules); });
  setCol('28', L28);
  setCol('29', L29);
  lines['30'] = L29.A + L29.B;
  // Line 31: lump-sum distribution averaging (AR1000TD), typed; line 32: 10% of the federal additional tax on early
  // distributions (Form 5329 Parts I and II).
  const tax = panelRows(ctx, 'ar-tax-credits')[0] || {};
  lines['31'] = dollars(pos(tax.lumpSumTax) || lumpSumTotal(ctx, form => arLumpSumTax(form, ctx.year, rules), 'whole'));
  const fed5329 = (fed.retirementDistributions || []).reduce((s, d) => s + pos(d.additionalTax), 0) + pos(tax.coverdellAdditionalTax);
  lines['32'] = dollars(fed5329 * 0.10);
  lines['33'] = lines['30'] + lines['31'] + lines['32'];

  // ---- Line 7: personal tax credits.
  const pf = panelRows(ctx, 'ar-person-facts');
  const deaf = (w: Who) => pf.some(r => (facts.joint && r.owner === 'spouse' ? 'spouse' : 'taxpayer') === w && !!r.deaf);
  const info = (w: Who) => (w === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const people: Who[] = married ? ['taxpayer', 'spouse'] : ['taxpayer'];
  let boxes = 0;
  people.forEach(w => {
    boxes += 1;
    const old = is65(info(w).dateOfBirth, year);
    if (old) boxes += 1;
    if (old && ex18[w] === 0) boxes += 1; // "65 Special": 65 or over and not claiming the exemption on line 18
    if (info(w).blind) boxes += 1;
    if (deaf(w)) boxes += 1;
  });
  if (code === '3' || code === '6') boxes += 1;
  lines['7A-boxes'] = boxes;
  lines['7A'] = boxes * rules.personalCredit;
  lines['7B-count'] = facts.dependents;
  lines['7B'] = facts.dependents * rules.personalCredit;
  lines['7C'] = lines['7A'] + lines['7B'];
  lines['34'] = lines['7C'];

  // ---- Line 35: AR2441, 20% of the federal-style credit (line 6 x decimal for federal AGI), not limited by federal tax.
  const f2441 = fed.creditsCalc.form2441 || {};
  const care = panelRows(ctx, 'ar-child-care')[0] || {};
  const status5ok = code !== '5' || !!care.status5Unmarried;
  const C: Record<string, number> = {};
  C['6'] = status5ok ? pos(f2441['6']) : 0;
  C['7'] = num(fed.agiCalc.result);
  C['8'] = arCareRate(C['7'], rules);
  C['9'] = Math.round(C['6'] * C['8'] * 100) / 100;
  C['10'] = dollars(C['9'] * 0.20);
  const early = Math.min(C['10'], dollars(pos(care.earlyChildhoodPart) * 0.20));
  lines['35'] = C['10'] - early;
  lines['43'] = early;
  Object.entries(C).forEach(([k, v]) => { lines[`2441-${k}`] = v; });

  // ---- Line 36: AR1000TC.
  const T: Record<string, number> = {};
  T['1'] = Math.min(married ? 100 : 50, dollars(pos(tax.politicalContributions)));
  // Line 2: Other State Tax Credit, residents and part-year residents ("Nonresidents cannot claim this credit"); not on
  // the Step 2 recomputation itself.
  const osc: OtherStateCreditResult = step2 || ctx.residency === 'nonresident' ? { total: 0, credited: [], lines: {}, notes: [] }
    : arOtherStateCredit(ctx, rules, { tax: lines['33'], income: agi, taxWithout: removed => figureAr(ctx, rules, arFactsWithout(facts, fed, removed), code, useLowTable, true).comp.lines['33'] });
  T['2'] = dollars(osc.total);
  Object.entries(osc.lines).forEach(([k, v]) => { lines[k] = v; });
  osc.notes.forEach(n => notes.push(n));
  T['3'] = dollars(pos(tax.federalAdoptionCredit) * 0.20);
  T['4'] = dollars(pos(tax.pkuCredit));
  T['5'] = 500 * Math.floor(pos(tax.stillbornCount));
  // Line 6: Additional Tax Credit for Qualified Individuals (worksheet p. 21) on line 28: doubled for status 2, per
  // column for status 4.
  const timely = !tax.lateFiled;
  if (!timely) T['6'] = 0;
  else if (code === '2') T['6'] = 2 * arAdditionalCredit(L28.A, rules);
  else if (sep) T['6'] = arAdditionalCredit(L28.A, rules) + arAdditionalCredit(L28.B, rules);
  else T['6'] = arAdditionalCredit(L28.A, rules);
  T['7'] = 500 * Math.floor(pos(tax.developmentalDisabilityDependents));
  T['8'] = dollars(pos(tax.businessCredits));
  T['9'] = T['1'] + T['2'] + T['3'] + T['4'] + T['5'] + T['6'] + T['7'] + T['8'];
  Object.entries(T).forEach(([k, v]) => { lines[`TC-${k}`] = v; });
  lines['36'] = T['9'];
  lines['37'] = lines['34'] + lines['35'] + lines['36'];
  lines['38'] = Math.max(0, lines['33'] - lines['37']);

  // ---- Payments, lines 39-52.
  const wh = stateWithholding(ctx);
  const w2wh = ctx.documents.filter(d => d.kind === 'W-2' || d.kind === 'W-2G').reduce((s, d) => s + d.stateTaxWithheld, 0);
  lines['39A'] = dollars(w2wh);
  lines['39B'] = dollars(wh.amount) - lines['39A'];
  const other = paymentsFromPanel(ctx, { estimated: '40', priorYearOverpayment: '40', extension: '41' });
  lines['40'] = dollars(other.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines['41'] = dollars(other.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  lines['44'] = lines['39A'] + lines['39B'] + lines['40'] + lines['41'] + lines['43'];
  lines['46'] = lines['44'];
  lines['47'] = Math.max(0, lines['46'] - lines['38']);
  lines['51'] = Math.max(0, lines['38'] - lines['46']);
  const pay = panelRows(ctx, 'ar-payments')[0] || {};
  let left = lines['47'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['48'] = take(pay.creditForward);
  lines['49'] = take(pay.contributions);
  lines['50'] = lines['47'] - lines['48'] - lines['49'];
  if (lines['48'] + lines['49'] > 0) notes.push(`Of your $${lines['47']} overpayment, $${lines['48'] + lines['49']} goes to next year's estimated tax (line 48) or AR1000CO contributions (line 49); $${lines['50']} is refunded.`);
  if (lines['38'] >= 1000 && lines['39A'] + lines['39B'] + lines['40'] < dollars(lines['38'] * 0.9)) notes.push('Net tax is $1,000 or more and withholding plus estimated payments are under 90% of it: an underestimate penalty may apply (Form AR2210, lines 52A-52B), not figured here.');

  // ---- Notes: filing requirement (p. 10), status 4 rule, low income table.
  if (sep && (L23.A < 0 || L23.B < 0)) { valid = false; why = 'one spouse had a total negative income'; }
  const th = rules.filingThreshold;
  const thr = code === '1' ? th.single : code === '5' ? th.mfs : code === '3' || code === '6' ? (facts.dependents >= 2 ? th.hoh2 : th.hoh01) : (facts.dependents >= 2 ? th.mfj2 : th.mfj01);
  const gross = L23.A + L23.B + (useLowTable ? 0 : dollars(ex18.taxpayer + ex18.spouse + facts.militaryPay.taxpayer + facts.militaryPay.spouse + facts.militaryRetirement.taxpayer + facts.militaryRetirement.spouse));
  if (gross < thr && lines['44'] === 0) notes.push(`Gross income is under $${thr}: an Arkansas return is not required for your filing status, except to claim a refund (booklet p. 10).`);
  if (useLowTable && valid) notes.push(`Tax from the Low Income Tax Table (${lowKey === 'single' ? 'single' : lowKey && lowKey.startsWith('hoh') ? 'head of household / surviving spouse' : 'married filing joint'}, ${facts.dependents >= 2 ? 'two or more' : 'one or no'} dependents): the standard deduction is built in${facts.militaryPay.taxpayer + facts.militaryPay.spouse + facts.militaryRetirement.taxpayer + facts.militaryRetirement.spouse + facts.line18Taxable.taxpayer + facts.line18Taxable.spouse > 0 ? ', and the military and retirement exemptions are given up as the table requires' : ''}.`);
  facts.adjNotes.forEach(n => notes.push(n));
  facts.notes.forEach(n => notes.push(n));
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits for the engine, in the form's order (lines 34, 35, 36), and payments.
  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const creditList: StateCredit[] = [
    nonref('personal', '34', 'Personal tax credits (line 7C)', lines['34']),
    nonref('child_care', '35', 'Child care credit (AR2441, 20%)', lines['35']),
    nonref('other_states', '36', 'Other state tax credit (AR1000TC line 2)', T['2']),
    nonref('additional_credit', '36', 'Additional tax credit for qualified individuals (AR1000TC line 6)', T['6']),
    nonref('tc_other', '36', 'Other AR1000TC credits (political, adoption, PKU, stillborn, developmental disabilities, business)', T['1'] + T['3'] + T['4'] + T['5'] + T['7'] + T['8']),
    { id: 'early_childhood', line: '43', label: 'Early childhood program credit (AR2441, approved program)', amount: lines['43'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['39A'] > 0) payments.push({ id: 'withholding', line: '39A', label: 'Arkansas tax withheld on W-2s and W-2Gs', amount: lines['39A'], sourceIds: wh.sourceIds });
  if (lines['39B'] > 0) payments.push({ id: 'withholding_1099', line: '39B', label: 'Arkansas tax withheld on 1099-Rs, 1099-PTs and AR-K1s', amount: lines['39B'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] + (sep && lines[`${line}-B`] !== undefined ? lines[`${line}-B`] : 0) });
  const steps: StateLine[] = [
    step('8', 'Wages'), step('10', 'Interest'), step('11', 'Dividends'), step('13', 'Business income'), step('14', 'Capital gains (AR1000D)'),
    step('16', 'IRA distributions and annuities not qualifying for the exemption'), step('18A', 'Pensions and qualified IRAs after the $6,000 exemption (you)'),
    step('18B', 'Pensions and qualified IRAs after the $6,000 exemption (spouse)'), step('19', 'Rents, royalties, partnerships'), step('21', 'Unemployment'),
    step('22', 'Other income (AR-OI)'), step('23', 'Total income'), step('24', 'Adjustments (AR1000ADJ)'), step('25', 'Adjusted gross income'),
    step('27', useLowTable ? 'Low income table (deduction built in)' : itemize ? 'Itemized deductions (AR3)' : 'Standard deduction'),
    step('28', 'Net taxable income'), step('30', useLowTable ? 'Tax (low income table)' : 'Tax (regular tax table)'), step('32', 'Additional tax on early distributions'),
    step('33', 'Total tax'), step('34', 'Personal tax credits'), step('35', 'Child care credit'), step('36', 'Other credits (AR1000TC)'),
    step('38', 'Net tax'), step('44', 'Total payments'), step('50', 'Refund'), step('51', 'Tax due'),
  ];

  const comp: StateComputation = {
    filingStatus: code,
    filingStatusLabel: STATUS_LABEL[code],
    startingPoint: { label: 'AR1000F line 23: total income (built from the federal income lines)', amount: L23.A + L23.B },
    stateIncome: agi,
    deductions: L27.A + L27.B,
    exemptions: 0,
    taxableIncome: L28.A + L28.B,
    taxBeforeCredits: lines['33'],
    credits: creditList,
    otherTaxes: [],
    payments,
    lines: Object.assign(lines, Object.fromEntries(Object.entries(A).map(([k, v]) => [`AR3-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Arkansas AGI (line 25) and the net tax (line 38).
    creditBase: { income: Math.max(0, agi), tax: lines['38'] },
  };
  return { comp, netTax: lines['38'], valid, why };
}

/** The Arkansas side of AR1000TC line 2: Step 1 total tax (line 33), AGI, and the Step 2 recomputation. */
export interface ArCreditHome extends OtherStateCreditHome {
  /** Step 2: line 33 of the AR1000F redone without the income in `removed` (by allocation line). */
  taxWithout?: (removed: Record<string, number>) => number;
}

/**
 * AR1000TC line 2, Other State Tax Credit (2024 and 2025 AR1000TC instructions; read 2026-12-04): "the lesser of ... the
 * actual tax liability amount from outside states, or ... the other states' taxable income taxed at Arkansas rates",
 * the second found in three steps: Step 1 the Total Tax (line 33) of the AR1000F with everything included; Step 2 the
 * AR1000F redone "with all the other states' income/losses removed"; Step 3 = Step 1 - Step 2. One computation for all
 * other states together. Nonresidents cannot claim it. A part-year resident takes it on columns A and B before line 38
 * is apportioned (lines 36-38D); the other state's tax is then counted on the income received while an Arkansas
 * resident (its tax times that income over the income it taxed: own reading).
 */
export function arOtherStateCredit(ctx: StateContext, rules: ArYearRules, home: ArCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const removed: Record<string, number> = {};
  const rows: { state: string; tax: number }[] = [];
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const s = sourcedWhileResident(ctx, r);
    const dbl = s['11'] || 0;
    if (dbl <= 0) return;
    Object.entries(s).forEach(([k, v]) => { removed[k] = (removed[k] || 0) + v; });
    const tax = dollars(py && base.income > dbl ? base.tax * dbl / base.income : base.tax);
    if (tax > 0) rows.push({ state: r.state, tax });
  });
  if (!rows.length) return out;
  const W: Record<string, number> = {};
  W['TC2-tax'] = rows.reduce((t, x) => t + x.tax, 0);
  W['TC2-S1'] = dollars(home.tax);
  // Without the recomputation (a direct call), Step 2 is Step 1 less the removed share of AGI.
  W['TC2-S2'] = home.taxWithout ? dollars(home.taxWithout(removed))
    : dollars(home.tax * (home.income > 0 ? Math.max(0, 1 - (removed['11'] || 0) / home.income) : 0));
  W['TC2-S3'] = Math.max(0, W['TC2-S1'] - W['TC2-S2']);
  W['TC-2'] = Math.min(W['TC2-tax'], W['TC2-S3']);
  rows.forEach(x => { W[`TC2-${x.state}-tax`] = x.tax; });
  out.total = W['TC-2'];
  out.lines = W;
  let left = out.total;
  rows.forEach((x, i) => {
    // One credit for all states, shown per state in proportion to each state's tax.
    const allowed = i === rows.length - 1 ? left : Math.min(left, dollars(out.total * x.tax / W['TC2-tax']));
    left -= allowed;
    out.credited.push({ fromState: x.state, sourceTaxPaid: x.tax, homeAttributableTax: dollars(W['TC2-S3'] * x.tax / W['TC2-tax']), creditAllowed: allowed });
  });
  out.notes.push(`Other State Tax Credit (AR1000TC line 2): the lesser of the other states' tax ($${W['TC2-tax']}) and the Arkansas tax on that income ($${W['TC2-S3']}: Total Tax $${W['TC2-S1']} less $${W['TC2-S2']} with the other states' income removed). Step 2 removes, from each Arkansas income line, the share of its federal line sourced to those states while you lived in Arkansas; deductions linked to that income (such as other states' gambling losses) are not redone. Attach a signed copy of each other state's return. Mississippi's gambling winnings tax does not qualify.`);
  if (py) out.notes.push('Part-year resident: the Other State Tax Credit is taken on columns A and B before the tax is apportioned (line 38D), and each other state\'s tax is counted on the income received while an Arkansas resident.');
  return out;
}

function computeAr(ctx: StateContext, rules: ArYearRules): StateComputation {
  const facts = gatherFacts(ctx, rules);
  const base = arFilingStatus(ctx.input.filingStatus);
  const filing = panelRows(ctx, 'ar-filing')[0] || {};
  const table = String(filing.table || 'auto');
  const ded = panelRows(ctx, 'ar-deduction')[0] || {};
  const itemizeChosen = String(ded.choice || 'auto') === 'itemized';
  // Candidates: the base status, and status 4 for a federal joint return.
  const choice = String(filing.status || 'auto');
  const codes: ArCode[] = base === '2' ? (choice === '2' ? ['2'] : choice === '4' ? ['4'] : ['2', '4']) : [base];
  const options: ArFigured[] = [];
  codes.forEach(code => {
    if (table !== 'low') options.push(figureAr(ctx, rules, facts, code, false));
    // The low income tables: statuses 1, 2, 3 and 6, no itemizing (p. 24).
    if (table !== 'regular' && code !== '4' && code !== '5' && !itemizeChosen) {
      const low = figureAr(ctx, rules, facts, code, true);
      if (low.valid || table === 'low') options.push(low);
    }
  });
  // The low income tables were asked for, but this status or itemizing rules them out: use the regular table and say so.
  const isLowIncomeTableRuledOut = options.length === 0;
  if (isLowIncomeTableRuledOut) codes.forEach(code => options.push(figureAr(ctx, rules, facts, code, false)));
  const valid = options.filter(o => o.valid);
  const pool = valid.length ? valid : options;
  // The smaller net tax (line 38) less refundable credits; ties keep the earlier (status 2, regular table first).
  const score = (o: ArFigured) => o.netTax - num(o.comp.lines['43']);
  let best = pool[0];
  pool.forEach(o => { if (score(o) < score(best)) best = o; });
  if (isLowIncomeTableRuledOut) best.comp.notes.push('The low income tables cannot be used with status 4 or 5 or with itemized deductions, so the regular tax table is used.');
  if (!best.valid && best.why) best.comp.notes.push(`This return cannot use this method: ${best.why}.`);
  if (codes.length > 1) {
    const other = pool.find(o => o.comp.filingStatus !== best.comp.filingStatus);
    if (other) best.comp.notes.push(`Status ${best.comp.filingStatus} (${STATUS_LABEL[best.comp.filingStatus]}) gives a net tax of $${best.netTax} against $${other.netTax} with status ${other.comp.filingStatus}.`);
  }
  return best.comp;
}

/**
 * WP-M1: part-year resident return, Form AR1000NR. Read 2026-12-02: the 2024 and 2025 AR1000F and AR1000NR Instructions
 * (pp. 12-15: "NONRESIDENTS AND PART YEAR RESIDENTS", lines 38A-38D) and the 2024 and 2025 AR1000NR forms.
 *
 * Columns A (and B for status 4) are figured "as if you were a full year resident. List all of your income from all
 * sources for the entire year" (computeAr, unchanged), down to line 38, the net tax after all credits. Column C is "the
 * total combined income (of both spouses) derived from Arkansas sources and/or received as Arkansas residents (no matter
 * where the income was earned)": each Arkansas income line times the Arkansas part of the federal line it is built from
 * (the residency split). Line 38C = line 25 column C / line 25 columns A and B, "a decimal rounded to six places. Do not
 * exceed 100%"; line 38D = line 38 x line 38C, the apportioned tax that payments are set against (lines 47 and 51).
 */
function computeArPartYear(ctx: StateContext, rules: ArYearRules): StateComputation {
  // WP-M2: the same form for a nonresident, with column C the income "derived from Arkansas sources".
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeAr(ctx, rules);
  const F = full.lines;
  const L: Record<string, number> = { ...F };
  const notes = full.notes.filter(n => !/generic formula|underestimate penalty|overpayment, \$/.test(n));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / f)) : py.dayShare;
  };
  const ab = (l: string) => (F[l] || 0) + (F[`${l}-B`] || 0);

  // ---- Column C, lines 8-25.
  const cMap: [string, string[]][] = [
    ['8', ['1z']], ['10', ['2b']], ['11', ['3b']], ['12', ['s1-2a']], ['13', ['s1-3']], ['14', ['7']], ['15', ['s1-4']],
    ['16', ['4b', '5b']], ['18A', ['4b', '5b']], ['18B', ['4b', '5b']], ['19', ['s1-5']], ['20', ['s1-6']], ['21', ['s1-7']],
    ['22', ['s1-8b', 's1-8z']],
  ];
  cMap.forEach(([line, keys]) => { L[`C-${line}`] = dollars(ab(line) * share(...keys)); });
  // Line 22: each Schedule 1 amount of its own item follows that item; the rest follows lines 8b, 8d and 8z.
  const otherIncome = arOtherIncomeOnOi(ctx).counted;
  const debtTaxedByArkansasOnly = ofBothPeople(arCanceledDebtLeftOutFederally(ctx));
  if (otherIncome.length || debtTaxedByArkansasOnly) {
    const rest = allocationLinesWithoutOtherIncomeItems(ctx, 'AR', ['s1-8b', 's1-8z']);
    const restShare = rest.federal ? Math.min(1, Math.max(0, rest.state / rest.federal)) : py.dayShare;
    L['C-22'] = dollars((ab('22') - otherIncome.reduce((t, a) => t + a.amount, 0) - debtTaxedByArkansasOnly) * restShare + otherIncome.reduce((t, a) => t + a.stateAmount, 0)
      + debtTaxedByArkansasOnly * shareOfDebtNotOnFederalReturn(ctx));
  }
  L['C-23'] = cMap.reduce((t, [line]) => t + L[`C-${line}`], 0);
  // The Texarkana exemption (AR1000ADJ line 1) is income earned in Texarkana, Arkansas (or while a resident there), all
  // of it Arkansas income: taken in full in column C.
  const texarkana = (F['ADJ-1'] || 0) + (F['ADJ-1-B'] || 0);
  L['C-24'] = dollars((ab('24') - texarkana) * share('adj')) + texarkana;
  L['C-25'] = L['C-23'] - L['C-24'];

  // ---- Line 38: net tax of columns A and B after all credits, the Other State Tax Credit included for a part-year
  // resident (AR1000TC line 2; a nonresident cannot claim it, so figureAr leaves it out).

  // ---- Lines 38A-38D: apportionment.
  L['38A'] = L['C-25'];
  L['38B'] = ab('25');
  const ratio = formRatio(L['38A'], L['38B'], 6);
  L['38C-x1000000'] = Math.round(ratio * 1000000);
  L['38D'] = dollars(L['38'] * ratio);

  // ---- Lines 47-51 against the apportioned tax.
  L['47'] = Math.max(0, F['46'] - L['38D']);
  L['51'] = Math.max(0, L['38D'] - F['46']);
  const pay = panelRows(ctx, 'ar-payments')[0] || {};
  let left = L['47'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  L['48'] = take(pay.creditForward);
  L['49'] = take(pay.contributions);
  L['50'] = L['47'] - L['48'] - L['49'];

  if (nr) notes.unshift(`Nonresident: Form AR1000NR figures the tax on all your income as if you were a full-year resident (net tax, line 38: $${L['38']}) and keeps the part your Arkansas-source income is of it (line 38C, ${ratio.toFixed(6)}): $${L['38D']}. Arkansas taxes a nonresident's pay only for work done while physically in Arkansas (Act 1019 of 2021): tag only those wages to Arkansas. Nonresidents cannot claim the Other State Tax Credit.`);
  else notes.unshift(`Part-year resident (Arkansas ${py.label}): Form AR1000NR figures the tax on all your income as if you were a full-year resident (net tax, line 38: $${L['38']}) and keeps the part your Arkansas income is of it (line 38C, ${ratio.toFixed(6)}): $${L['38D']}.`);
  if (!nr) notes.push('Arkansas taxes the income received while an Arkansas resident (column C). Income items not assigned to a residency period were split by days of residence: assign interest, dividends, gains and other income to the period in which you received them.');
  notes.push(`Column C of each Arkansas income line is the line times the Arkansas part of the federal income it is built from (exempt amounts, the $6,000 retirement exemption and adjustments follow the same split; a Texarkana exemption is taken in full). Check column C against the items ${nr ? 'from Arkansas sources' : 'you received while an Arkansas resident'}.`);
  if (L['48'] + L['49'] > 0) notes.push(`Of your $${L['47']} overpayment, $${L['48'] + L['49']} goes to next year's estimated tax (line 48) or AR1000CO contributions (line 49); $${L['50']} is refunded.`);
  if (L['38D'] >= 1000 && F['39A'] + F['39B'] + F['40'] < dollars(L['38D'] * 0.9)) notes.push('Apportioned tax is $1,000 or more and withholding plus estimated payments are under 90% of it: an underestimate penalty may apply (Form AR2210, lines 52A-52B), not figured here.');

  const steps: StateLine[] = [
    ...full.steps.filter(s => ['23', '25', '27', '28', '30', '33', '34', '35', '36'].includes(s.line)),
    { line: '38', label: 'Net tax as a full-year resident', amount: L['38'] },
    { line: '38A', label: 'Arkansas adjusted gross income (column C)', amount: L['38A'] },
    { line: '38C', label: 'Arkansas percentage of income', amount: ratio },
    { line: '38D', label: 'Apportioned tax liability', amount: L['38D'] },
    { line: '44', label: 'Total payments', amount: F['44'] },
    { line: '50', label: 'Refund', amount: L['50'] },
    { line: '51', label: 'Tax due', amount: L['51'] },
  ];
  return {
    ...full,
    stateIncome: L['C-25'],
    taxBeforeCredits: L['38D'],
    // Lines 34-36 are subtracted before the apportionment (line 38); only the early childhood credit (line 43) is left.
    credits: full.credits.filter(c => c.refundable),
    lines: L,
    steps,
    notes,
    creditedStates: full.creditedStates || [],
    // For another state's credit: Arkansas income (line 38A) and the apportioned tax (line 38D).
    creditBase: { income: Math.max(0, L['C-25']), tax: L['38D'] },
  };
}

const OWNER: [string, string][] = [['taxpayer', 'You'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'ar-filing', section: 'adjustments', title: 'Arkansas filing choices',
    officialTitle: 'AR1000F filing status; line 26 tax table',
    shortExplanation: 'Married filing jointly: Arkansas lets spouses figure their tax separately on the same return (status 4), often for less tax. Low incomes may use the Low Income Tax Tables (standard deduction built in). By default the return uses whichever gives less tax.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'status', label: 'Married filing jointly: Arkansas status', kind: 'select', options: [['auto', 'Whichever gives less tax'], ['2', '2: married filing joint'], ['4', '4: separately on the same return']] },
      { key: 'table', label: 'Tax table', kind: 'select', options: [['auto', 'Whichever gives less tax'], ['regular', 'Regular tax table (standard or itemized deduction)'], ['low', 'Low income tax table']] },
    ],
  },
  {
    key: 'ar-person-facts', section: 'adjustments', title: 'Arkansas facts about you and your spouse',
    officialTitle: 'AR1000F lines 7A and 9',
    shortExplanation: 'Active duty military pay (including National Guard and Reserve) is exempt in Arkansas. Deaf filers get an extra $29 credit. Age 65 and blindness come from your personal details.',
    ratingKey: 'credits-age-blind', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: OWNER },
      { key: 'militaryPay', label: 'U.S. active duty military pay included in W-2 box 1', kind: 'money' },
      { key: 'deaf', label: 'Deaf on December 31 (see the booklet definition)', kind: 'check' },
    ],
  },
  {
    key: 'ar-retirement', section: 'adjustments', title: 'Arkansas retirement income (lines 16-18)',
    officialTitle: 'AR1000F lines 16, 17, 18A, 18B',
    shortExplanation: 'Each person may exempt the first $6,000 of employer plan pensions and of IRA distributions taken at 59 1/2 or later (or on death or disability). Military retirement and Railroad Retirement Board benefits are fully exempt. Pensions are treated as employer plans and IRAs by their distribution code unless you mark the 1099-R here.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Arkansas treatment', kind: 'select', options: [['auto', 'By the form (pension: employer plan; IRA: by distribution code)'], ['employer', 'Employer-sponsored plan (line 18)'], ['ira_qualified', 'Traditional IRA after 59 1/2, death or disability (line 18)'], ['annuity', 'Nonqualified annuity or early IRA distribution (line 16)'], ['military', 'Uniformed services retirement (line 17, exempt)'], ['rrb', 'Railroad Retirement Board benefit (exempt)']] },
    ],
  },
  {
    key: 'ar-interest-facts', section: 'adjustments', title: 'Arkansas interest facts (lines 10 and 11)',
    officialTitle: 'AR1000F lines 10, 11; AR4',
    shortExplanation: 'Arkansas taxes interest on other states\' bonds (1099-INT box 8 and 1099-DIV box 12 are added for you) but exempts Arkansas bonds and U.S. government interest (1099-INT box 3 is left out for you).',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'arkansasBondInterest', label: 'Part of box 8 / box 12 interest from Arkansas bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest included in 1099-INT box 1', kind: 'money' },
      { key: 'governmentFundDividends', label: 'Fund dividends from U.S. government securities (in 1099-DIV box 1a)', kind: 'money' },
    ],
  },
  {
    key: 'ar-capital', section: 'adjustments', title: 'Arkansas capital gain adjustments (AR1000D)',
    officialTitle: 'AR1000D lines 2, 5, 10',
    shortExplanation: 'Arkansas taxes half of net long-term gain. Enter depreciation differences or pass-through entity gains to adjust the federal amounts.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'longTermAdjustment', label: 'Long-term adjustment (lines 2 / 5)', kind: 'signed' },
      { key: 'shortTermAdjustment', label: 'Short-term adjustment (line 10)', kind: 'signed' },
    ],
  },
  {
    key: 'ar-other-income', section: 'adjustments', title: 'Arkansas other income and depreciation differences (AR-OI)',
    officialTitle: 'AR-OI lines 1-18',
    shortExplanation: 'Gambling winnings and the other income on federal Schedule 1 (such as canceled debt, HSA distributions, prizes, jury duty pay and digital assets) are included for you. Enter the AR-OI items the federal return does not hold.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add AR-OI line',
    fields: [
      { key: 'line', label: 'AR-OI line', kind: 'select', options: [['1', '1 Federal depreciation (addition)'], ['2', '2 HSA / MSA taxable distributions'], ['3', '3 Long-term care insurance contracts'], ['5', '5 Lottery / contest winnings'], ['6', '6 Scholarships, fellowships, stipends'], ['7', '7 Pass-through entity adjustment (addition)'], ['8', '8 Cancellation of debt'], ['9', '9 Name, image and likeness income'], ['10', '10 Other additions'], ['12', '12 State depreciation (subtraction)'], ['13', '13 Arkansas net operating loss (AR1000NOL)'], ['15', '15 Loss on excess deferral distribution'], ['16', '16 Pass-through entity adjustment (subtraction)'], ['17', '17 Name, image and likeness (subtraction)'], ['18', '18 Other subtractions']] },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
      federalOtherIncomeInTypedAmountField('this AR-OI line'),
    ],
  },
  {
    key: 'ar-adjustments', section: 'adjustments', title: 'Arkansas adjustments (AR1000ADJ)',
    officialTitle: 'AR1000ADJ lines 1-18',
    shortExplanation: 'IRA, HSA, self-employed plans, self-employed health insurance, early withdrawal penalties and alimony paid are taken from your federal entries. Enter the Arkansas-only adjustments here.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add adjustment',
    fields: [
      { key: 'line', label: 'AR1000ADJ line', kind: 'select', options: [['1', '1 Texarkana / border city exemption'], ['2ar', '2 Arkansas tuition savings plan contributions ($5,000 cap)'], ['2other', '2 Other state\'s tuition savings plan ($3,000 cap)'], ['2rollover', '2 Rollover into an Arkansas plan ($7,500 cap)'], ['4', '4 Archer MSA'], ['7', '7 Intergenerational trust ($4,000 cap)'], ['8', '8 Moving expenses (AR3903)'], ['13', '13 Individuals with disabilities (number of AR1000DC certificates)'], ['14', '14 Organ donor expenses ($10,000 cap)'], ['15', '15 Military reserve expenses'], ['16', '16 Reforestation'], ['17', '17 Teachers classroom expenses (AR1000CE)'], ['18', '18 ABLE contributions ($5,000 cap)']] },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount (or number of certificates for line 13)', kind: 'money' },
    ],
  },
  {
    key: 'ar-deduction', section: 'itemized', title: 'Arkansas standard or itemized deduction (AR3)',
    officialTitle: 'AR1000F line 27 • AR3',
    shortExplanation: 'Arkansas itemized deductions: medical over 10% of AGI, real estate and personal property taxes (no state income tax, no cap), mortgage and investment interest, gifts, and miscellaneous deductions over 2% of AGI, from your federal Schedule A entries plus the items below.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Arkansas itemized deductions']] },
      { key: 'otherTaxes', label: 'Line 6: city income taxes, Mississippi gambling taxes, foreign taxes', kind: 'money' },
      { key: 'artisticContributions', label: 'Line 14: donated artistic creations', kind: 'money' },
      { key: 'casualtyLoss', label: 'Line 18: casualty and theft losses (AR4684)', kind: 'money' },
      { key: 'tuitionDeduction', label: 'Line 19: post-secondary education tuition deduction (AR1075)', kind: 'money' },
      { key: 'employeeBusinessExpenses', label: 'Line 20: unreimbursed employee business expenses (AR2106)', kind: 'money' },
      { key: 'otherMiscellaneous2pct', label: 'Line 21: other deductions subject to 2% of AGI (union dues, tax preparation, ...)', kind: 'money' },
      { key: 'volunteerFirefighter', label: 'Line 26: volunteer firefighter expenses (up to $1,000)', kind: 'money' },
      { key: 'otherMiscellaneous', label: 'Line 28: other deductions not subject to the 2% limit', kind: 'money' },
      federalLossesInTypedAmountField('the line 18 or line 28 amount'),
      { key: 'spouseItemizes', label: 'Married filing separately: my spouse itemizes', kind: 'check' },
    ],
  },
  {
    key: 'ar-child-care', section: 'credits', title: 'Arkansas child care credit (AR2441)',
    officialTitle: 'AR2441 • AR1000F lines 35 and 43',
    shortExplanation: 'Arkansas gives 20% of the federal-style child and dependent care credit, figured from your federal Form 2441 entries. Care at an approved early childhood program is claimed on line 43, where it is refundable.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'earlyChildhoodPart', label: 'Credit base for care at an approved early childhood program (AR1000EC certified): the part of AR2441 line 9', kind: 'money' },
      { key: 'status5Unmarried', label: 'Married filing separately: you meet the AR2441 test to be treated as unmarried', kind: 'check' },
    ],
  },
  {
    key: 'ar-tax-credits', section: 'credits', title: 'Arkansas other taxes and credits (AR1000TC)',
    officialTitle: 'AR1000F lines 31, 32; AR1000TC lines 1-8',
    shortExplanation: 'The additional credit for qualified individuals is figured for you. Enter political contributions, the federal adoption credit, certified credits and lump-sum averaging tax.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'politicalContributions', label: 'TC line 1: cash contributions to Arkansas candidates or parties (credit up to $50 / $100)', kind: 'money' },
      { key: 'federalAdoptionCredit', label: 'TC line 3: federal adoption credit allowed (Form 8839)', kind: 'money' },
      { key: 'pkuCredit', label: 'TC line 4: phenylketonuria disorder credit (AR1113)', kind: 'money' },
      { key: 'stillbornCount', label: 'TC line 5: number of stillbirths ($500 each)', kind: 'number' },
      { key: 'developmentalDisabilityDependents', label: 'TC line 7: dependents with developmental disabilities ($500 each)', kind: 'number' },
      { key: 'businessCredits', label: 'TC line 8: business incentive credits (certificates)', kind: 'money' },
      { key: 'lumpSumTax', label: 'Line 31: tax from AR1000TD lump-sum averaging', kind: 'money' },
      { key: 'coverdellAdditionalTax', label: 'Line 32: federal Form 5329 Part II tax on Coverdell ESA distributions', kind: 'money' },
      { key: 'lateFiled', label: 'Return not filed on time (no additional credit for qualified individuals)', kind: 'check' },
    ],
  },
  {
    ...paymentsPanel('AR'),
    title: 'Arkansas estimated and other payments',
    officialTitle: 'AR1000F lines 40, 41, 48, 49',
    fields: [
      ...(paymentsPanel('AR').fields || []),
      { key: 'creditForward', label: 'Line 48: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'contributions', label: 'Line 49: AR1000CO check-off contributions from the overpayment', kind: 'money' },
    ],
  },
];

export const AR: StateModule<ArYearRules> = {
  code: 'AR',
  name: 'Arkansas',
  forms: { resident: 'Form AR1000F', nonresident: 'Form AR1000NR' },
  years: AR_RULES,
  computeResident: computeAr,
  // WP-M1: Form AR1000NR, the full-year net tax (line 38) times the Arkansas percentage of income (line 38C).
  partYear: { method: 'income_ratio', form: 'Form AR1000NR (part-year resident)', compute: computeArPartYear },
  // WP-M2: Form AR1000NR for a nonresident (column C from Arkansas sources), and AR1000TC line 2.
  nonresident: { method: 'income_ratio', form: 'Form AR1000NR (nonresident)', compute: computeArPartYear },
  otherStateCredit: { form: 'AR1000TC line 2 (Other State Tax Credit)', compute: arOtherStateCredit },
  // Pre-M2: Arkansas-source income less the standard deduction (twice for a joint return), through the year's table.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = rules.standardDeduction * (status === 'married_joint' ? 2 : 1);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: arTableTax(taxable, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // AR-OI instructions (2024 line 12, 2025 line 13): Arkansas deducts its own loss, from Form AR1000NOL; carrybacks
    // are not allowed.
    netOperatingLoss: {
      kind: 'left_out',
      sentenceOnReturn: contextOfReturn => `Arkansas allows its own loss from an earlier year (AR-OI line ${contextOfReturn.year < 2025 ? 12 : 13}, Form AR1000NOL).`,
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ar-oi', '13') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under Arkansas other income (AR-OI), "Arkansas net operating loss".' },
    },
  },
  // Booklet: Arkansas has no reciprocal agreements (the Texarkana exemption is AR1000ADJ line 1).
  reciprocalWith: [],
  panels: PANELS,
};
