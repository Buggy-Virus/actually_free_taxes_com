/**
 * California (WP-S1): resident Form 540 for tax years 2024, 2025 and 2026, line by line.
 *
 * Sources, read 2026-11-30 on ftb.ca.gov (forms/<year>/<year>-<form>.pdf):
 * - 540 Personal Income Tax Booklet 2024 and 2025 (2024-540-booklet.pdf, 2025-540-booklet.pdf): filing requirement
 *   charts (p. 4), Form 540 line instructions (pp. 12-21), Schedule CA (540) instructions (pp. 47-68), the tax table
 *   (pp. 69-74) and the tax rate schedules (p. 75); Form 540 (pre-printed exemption amounts) and Schedule CA (540).
 * - FTB 3514 booklets 2024 and 2025 (CalEITC, Young Child and Foster Youth Tax Credits, with the EITC Table).
 * - FTB 3506 2024 and 2025 and their instructions (child and dependent care expenses credit).
 * - 2026: the 2026 tax rate schedules (2026-540-tax-rate-schedules.pdf) and FTB Tax News, October 2026, "2026
 *   Indexing" (standard deduction, exemption credits, renter's credit AGI limits). The 2026 Form 540 booklet and
 *   FTB 3514 are not published ("The complete 2026 tax rates and exemption amounts will be available on FTB's website
 *   in late December"); see CA_RULES[2026] for what is carried and what is left out.
 *
 * California starts from federal AGI (line 13) and adjusts it on Schedule CA (540): Social Security, unemployment,
 * state refunds and U.S. obligation interest come out; other states' bond interest, HSA deductions and employer HSA
 * contributions, and educator expenses go back in. For 2025 on, California's general IRC conformity date is January 1,
 * 2025 (SB 711, Tax News October 2026), but the booklet says "In general, California R&TC does not conform to the
 * OBBBA".
 *
 * Read 2026-12-26: Schedule CA (540) instructions 2024 and 2025, lines 8a, 9b1 and 9b2, and FTB 3805V instructions 2024,
 * 2025 and 2026 (the 2026 Schedule CA was not posted; 2026 uses the 2025 lines).
 *
 * Part-year residents (WP-M1): Form 540NR with Schedule CA (540NR), `computeCaPartYear`.
 * WP-M2 (read 2026-12-03, forms/<year>/<year>-540-s-instructions.html and <year>-540nr-booklet.pdf for 2024 and 2025):
 * nonresident Form 540NR (`computeCaPartYear` with the nonresident split) and Schedule S, the other state tax credit
 * (`caOtherStateCredit`, code 187: Form 540 line 43, Form 540NR line 58). California has no reciprocal agreements;
 * residents of Arizona, Oregon and Virginia take Schedule S on Form 540NR for the tax paid at home (a reverse credit).
 * SDI (WP-P1): src/state-rules/payroll-contributions.ts. From 2024 SDI has no wage limit or maximum and Form 540 has no
 * excess SDI line ("reserved for future use"), so nothing reaches this return; the return carries a note with the amount.
 * Left to other packages: the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { alimonyNotOnFederalReturn, alimonyNotOnFederalReturnOrTyped, alimonyPaidAmounts, alimonyReceivedAmounts } from './alimony-amounts.js';
import { addsFederalAmountBesideTyped, creditableReturns, dollars, num, otherStateBase, sourcedWhileResident, twoRatioCredit, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossDeduction } from './net-operating-loss.js';
import { lumpSumAveragingTax, lumpSumTotal, taxByRateSchedule } from './lump-sum-distribution.js';
import { gamblingLossesWithoutNinetyPercentLimit, otherFederalItemizedDeductions, personalCasualtyLossWithoutFederalLimits } from './other-federal-itemized-deductions.js';
import { w2Box12Entries } from '../income-docs.js';
import { federalExcessBusinessLoss, federalExcessBusinessLossIsTyped, netBusinessIncomeForLossLimit } from './excess-business-loss.js';
import { ALLOCATION_LINES, formRatio } from './residency.js';
import { computeHomeMortgageInterest } from '../itemized.js';

const FTB = 'https://www.ftb.ca.gov/forms';

/** The income from which California suspends the net operating loss deduction for 2024 to 2026 (FTB 3805V instructions). */
const CA_LOSS_SUSPENSION_INCOME = 1000000;

/**
 * Whether California's own loss deduction is suspended on this return. "Net business income": Schedule CA Section B lines 3, 4
 * and 6, Schedule E and Form 4797 line 9 (line 10 in 2026). "Modified AGI": line 13 "without regard to the federal NOL
 * carryover deduction".
 */
function isCaliforniaLossSuspended(contextOfReturn: StateContext): boolean {
  const federalResultOfYear = contextOfReturn.federal;
  const scheduleOneLines = federalResultOfYear.schedule1Lines || {};
  const netBusinessIncome = num(scheduleOneLines['3']) + num(scheduleOneLines['4']) + num(scheduleOneLines['5']) + num(scheduleOneLines['6']) + num(federalResultOfYear.form4797?.longTermCapitalGain);
  return netBusinessIncome >= CA_LOSS_SUSPENSION_INCOME && federalAdjustedGrossIncomeOnForm(federalResultOfYear) + federalNetOperatingLossDeduction(federalResultOfYear) >= CA_LOSS_SUSPENSION_INCOME;
}

/** Whether the filer entered a California loss from form FTB 3805V (Schedule CA lines 9b1 and 9b2). */
const hasCaliforniaLossEntered = (contextOfReturn: StateContext): boolean =>
  panelSum(contextOfReturn, 'ca-other-adjustments', 'californiaNetOperatingLossDeduction') + panelSum(contextOfReturn, 'ca-other-adjustments', 'californiaDisasterLossDeduction') > 0;

/**
 * How much of the federal net operating loss deduction the other additions typed as a total may already add back: none when
 * the filer says the loss is not in them.
 */
function caFederalLossInTypedAdditions(contextOfReturn: StateContext): number {
  const additionsTypedByFiler = pos(panelSum(contextOfReturn, 'ca-other-adjustments', 'otherAdditions'));
  const isLossInTypedAdditions = (panelRows(contextOfReturn, 'ca-other-adjustments')[0] || {}).federalNolInOtherAdditions;
  if (isLossInTypedAdditions === 'no') return 0;
  return isLossInTypedAdditions === 'yes' ? Math.min(additionsTypedByFiler, federalNetOperatingLossDeduction(contextOfReturn.federal)) : additionsTypedByFiler;
}

/** One row of a tax rate schedule as printed: over, the tax on that amount, the rate on the excess. */
type ScheduleRow = [number, number, number];

export interface CaYearRules extends StateYearRulesBase {
  /** Tax rate schedules X (single, MFS), Y (MFJ, QSS) and Z (HOH), as printed. */
  schedules: Record<'X' | 'Y' | 'Z', ScheduleRow[]>;
  /** Standard deduction: single / MFS, and MFJ / HOH / QSS (Standard Deduction Chart for Most People). */
  standardDeduction: { single: number; joint: number };
  /** California Standard Deduction Worksheet for Dependents, line 2. */
  dependentMinimum: number;
  /** Form 540 lines 7-9 pre-printed amount (each personal, blind and senior box) and line 10 (each dependent). */
  exemption: { personal: number; dependent: number };
  /** Line 32 AGI Limitation Worksheet line b and Schedule CA Part II line 29: federal AGI above which credits and
   * itemized deductions are limited. */
  agiLimit: { single: number; joint: number; hoh: number };
  /** Nonrefundable renter's credit: CA AGI (line 17) limit, single / MFS and MFJ / HOH / QSS. */
  rentersAgi: { single: number; joint: number };
  /** Credits for joint custody head of household and dependent parent: 30% of line 35, up to this amount. */
  jointCustodyMax: number;
  /** Senior head of household credit: 2% of line 19, up to `max`, when AGI is not over `agi`. */
  seniorHoh: { max: number; agi: number };
  /** Schedule CA Student Loan Interest Deduction Worksheet line 4 (phase-out start). */
  studentLoanStart: { other: number; joint: number };
  /** Military retirement exclusion (2025 on): per type of payment, and the federal AGI limits. null before 2025. */
  militaryRetirement: { max: number; agi: number; agiJoint: number } | null;
  /** Filing requirement: California AGI chart by status row, age and dependents (0, 1, 2+). null when not published. */
  filingAgi: { singleUnder65: number[]; single65: number[]; mfjUnder65: number[]; mfjOne65: number[]; mfjBoth65: number[] } | null;
  /** CalEITC, YCTC and FYTC (FTB 3514). null when the year's FTB 3514 is not published. */
  eitc: {
    /** The EITC Table: credit per $50 row of earned income, from $1, for 0, 1, 2 and 3+ qualifying children. */
    table: number[][];
    /** Federal AGI and earned income must be below this (Step 1a: "less than $32,901"). */
    agiBelow: number;
    /** Worksheet 1 line 13: investment income limit. */
    investmentLimit: number;
    /** Worksheet Part II line 5: AGI below which the AGI lookup is skipped, for 0, 1, 2+ children. */
    agiLookupBelow: [number, number, number];
    /** YCTC and FYTC: the credit, the earned income threshold, the reduction per $100 over it. */
    yctc: { max: number; threshold: number; perHundred: number };
    /** YCTC with zero or negative earned income: net loss and wage limits. */
    yctcLimit: number;
  } | null;
  /** Figures of this year that no published form for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

/** FTB 3506 line 7 chart (federal AGI to decimal) and line 9 chart: the same printed charts in 2024 and 2025. */
const CARE_LINE7: [number, number][] = [
  [15000, 0.35], [17000, 0.34], [19000, 0.33], [21000, 0.32], [23000, 0.31], [25000, 0.30], [27000, 0.29], [29000, 0.28],
  [31000, 0.27], [33000, 0.26], [35000, 0.25], [37000, 0.24], [39000, 0.23], [41000, 0.22], [43000, 0.21], [Infinity, 0.20],
];
const CARE_LINE9: [number, number][] = [[40000, 0.50], [70000, 0.43], [100000, 0.34]];

export const CA_RULES: Partial<Record<TaxYear, CaYearRules>> = {
  2024: {
    sources: [`${FTB}/2024/2024-540-booklet.pdf`, `${FTB}/2024/2024-540-tax-rate-schedules.pdf`, `${FTB}/2024/2024-3514-booklet.pdf`, `${FTB}/2024/2024-3506.pdf`],
    // 2024 tax rate schedules (booklet p. 75).
    schedules: {
      X: [[0, 0, 0.01], [10756, 107.56, 0.02], [25499, 402.42, 0.04], [40245, 992.26, 0.06], [55866, 1929.52, 0.08], [70606, 3108.72, 0.093], [360659, 30083.65, 0.103], [432787, 37512.83, 0.113], [721314, 70116.38, 0.123]],
      Y: [[0, 0, 0.01], [21512, 215.12, 0.02], [50998, 804.84, 0.04], [80490, 1984.52, 0.06], [111732, 3859.04, 0.08], [141212, 6217.44, 0.093], [721318, 60167.30, 0.103], [865574, 75025.67, 0.113], [1442628, 140232.77, 0.123]],
      Z: [[0, 0, 0.01], [21527, 215.27, 0.02], [51000, 804.73, 0.04], [65744, 1394.49, 0.06], [81364, 2331.69, 0.08], [96107, 3511.13, 0.093], [490493, 40189.03, 0.103], [588593, 50293.33, 0.113], [980987, 94633.85, 0.123]],
    },
    standardDeduction: { single: 5540, joint: 11080 }, // Standard Deduction Chart for Most People (p. 13)
    dependentMinimum: 1300, // Standard Deduction Worksheet for Dependents line 2
    exemption: { personal: 149, dependent: 461 }, // Form 540 lines 7-10: "X $149", "X $461"
    agiLimit: { single: 244857, joint: 489719, hoh: 367291 }, // line 32 AGI Limitation Worksheet line b
    rentersAgi: { single: 52421, joint: 104842 }, // Renter's Credit Qualification Record question 2
    jointCustodyMax: 592, // "Enter the result or $592, whichever is less"
    seniorHoh: { max: 1806, agi: 95779 }, // "Did not have AGI over $95,779"; "or $1,806, whichever is less"
    studentLoanStart: { other: 60000, joint: 120000 }, // Schedule CA Student Loan Interest Deduction Worksheet line 4
    militaryRetirement: null, // the exclusion starts with taxable years beginning on or after January 1, 2025
    filingAgi: { // filing requirement chart, California Adjusted Gross Income (p. 4)
      singleUnder65: [17818, 33185, 44710], single65: [25268, 36793, 46013],
      mfjUnder65: [35642, 51009, 62534], mfjOne65: [43092, 54617, 63837], mfjBoth65: [50542, 62067, 71287],
    },
    eitc: {
      table: [], // filled from CALEITC_TABLE below
      agiBelow: 31951, investmentLimit: 4674, agiLookupBelow: [4525, 6794, 9537],
      yctc: { max: 1154, threshold: 26626, perHundred: 21.67 }, yctcLimit: 34602,
    },
    provisional: [],
  },
  2025: {
    sources: [`${FTB}/2025/2025-540-booklet.pdf`, `${FTB}/2025/2025-540-tax-rate-schedules.pdf`, `${FTB}/2025/2025-3514-booklet.pdf`, `${FTB}/2025/2025-3506.pdf`],
    schedules: {
      X: [[0, 0, 0.01], [11079, 110.79, 0.02], [26264, 414.49, 0.04], [41452, 1022.01, 0.06], [57542, 1987.41, 0.08], [72724, 3201.97, 0.093], [371479, 30986.19, 0.103], [445771, 38638.27, 0.113], [742953, 72219.84, 0.123]],
      Y: [[0, 0, 0.01], [22158, 221.58, 0.02], [52528, 828.98, 0.04], [82904, 2044.02, 0.06], [115084, 3974.82, 0.08], [145448, 6403.94, 0.093], [742958, 61972.37, 0.103], [891542, 77276.52, 0.113], [1485906, 144439.65, 0.123]],
      Z: [[0, 0, 0.01], [22173, 221.73, 0.02], [52530, 828.87, 0.04], [67716, 1436.31, 0.06], [83805, 2401.65, 0.08], [98990, 3616.45, 0.093], [505208, 41394.72, 0.103], [606251, 51802.15, 0.113], [1010417, 97472.91, 0.123]],
    },
    standardDeduction: { single: 5706, joint: 11412 },
    dependentMinimum: 1350,
    exemption: { personal: 153, dependent: 475 },
    agiLimit: { single: 252203, joint: 504411, hoh: 378310 },
    rentersAgi: { single: 53994, joint: 107988 },
    jointCustodyMax: 610,
    seniorHoh: { max: 1860, agi: 98652 },
    studentLoanStart: { other: 85000, joint: 170000 },
    // Schedule CA line 5: "not to exceed $20,000 for each type of payments"; "federal AGI must not exceed $125,000 (or
    // $250,000 for a surviving spouse or spouses filing a joint return)".
    militaryRetirement: { max: 20000, agi: 125000, agiJoint: 250000 },
    filingAgi: {
      singleUnder65: [18353, 34186, 46061], single65: [26003, 37878, 47378],
      mfjUnder65: [36711, 52544, 64419], mfjOne65: [44361, 56236, 65736], mfjBoth65: [52011, 63886, 73386],
    },
    eitc: {
      table: [],
      agiBelow: 32901, investmentLimit: 4814, agiLookupBelow: [4661, 6998, 9823],
      yctc: { max: 1189, threshold: 27425, perHundred: 21.71 }, yctcLimit: 35640,
    },
    provisional: [],
  },
  // 2026: published so far are the tax rate schedules (2026-540-tax-rate-schedules.pdf) and, in Tax News October 2026,
  // the standard deduction, the personal / senior and dependent exemption credits and the renter's credit AGI limits.
  // The blind exemption credit is the personal amount by the form's design (lines 7-9 share one pre-printed amount).
  // Carried from 2025 and named in `provisional`: the AGI limitation thresholds, the dependent minimum standard
  // deduction, the joint custody / dependent parent and senior head of household credit amounts and AGI limit, the
  // student loan phase-out start. Not figured for 2026: CalEITC, YCTC and FYTC (no 2026 FTB 3514 or EITC Table) and the
  // filing requirement chart.
  2026: {
    sources: [`${FTB}/2026/2026-540-tax-rate-schedules.pdf`, 'https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html', `${FTB}/2025/2025-540-booklet.pdf`],
    schedules: {
      X: [[0, 0, 0.01], [11456, 114.56, 0.02], [27157, 428.58, 0.04], [42861, 1056.74, 0.06], [59498, 2054.96, 0.08], [75197, 3310.88, 0.093], [384109, 32039.70, 0.103], [460927, 39951.95, 0.113], [768213, 74675.27, 0.123]],
      Y: [[0, 0, 0.01], [22912, 229.12, 0.02], [54314, 857.16, 0.04], [85722, 2113.48, 0.06], [118996, 4109.92, 0.08], [150394, 6621.76, 0.093], [768218, 64079.39, 0.103], [921854, 79903.90, 0.113], [1536426, 149350.54, 0.123]],
      Z: [[0, 0, 0.01], [22927, 229.27, 0.02], [54316, 857.05, 0.04], [70018, 1485.13, 0.06], [86654, 2483.29, 0.08], [102356, 3739.45, 0.093], [522385, 42802.15, 0.103], [626864, 53563.49, 0.113], [1044771, 100786.98, 0.123]],
    },
    standardDeduction: { single: 5900, joint: 11800 }, // Tax News Oct. 2026: "$5,900", "$11,800"
    dependentMinimum: 1350, // carried
    exemption: { personal: 158, dependent: 491 }, // Tax News Oct. 2026: "$158", "$316" (joint), "$491"
    agiLimit: { single: 252203, joint: 504411, hoh: 378310 }, // carried
    rentersAgi: { single: 55830, joint: 111660 }, // Tax News Oct. 2026: "$55,830 or less", "$111,660 or less"
    jointCustodyMax: 610, // carried
    seniorHoh: { max: 1860, agi: 98652 }, // carried
    studentLoanStart: { other: 85000, joint: 170000 }, // carried
    militaryRetirement: { max: 20000, agi: 125000, agiJoint: 250000 }, // R&TC 17132.9 / 17132.10, 2025 through 2029
    filingAgi: null,
    eitc: null,
    provisional: [
      'The 2026 Form 540 booklet is not published: the exemption credit and itemized deduction AGI thresholds, the dependent minimum standard deduction ($1,350), the joint custody / dependent parent credit cap ($610), the senior head of household credit ($1,860, AGI $98,652) and the student loan phase-out start are the 2025 figures.',
      'The 2026 FTB 3514 (CalEITC, Young Child and Foster Youth Tax Credits) is not published: those credits are not figured for 2026.',
    ],
  },
};

/** CA filing status (Form 540 lines 1-5) and its tax rate schedule. */
export function caFilingStatus(status: FilingStatus): { code: '1' | '2' | '3' | '4' | '5'; label: string; schedule: 'X' | 'Y' | 'Z'; joint: boolean } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married/RDP filing jointly', schedule: 'Y', joint: true };
    case 'married_separate': return { code: '3', label: 'Married/RDP filing separately', schedule: 'X', joint: false };
    case 'head_of_household': return { code: '4', label: 'Head of household', schedule: 'Z', joint: false };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse/RDP', schedule: 'Y', joint: false };
    default: return { code: '1', label: 'Single', schedule: 'X', joint: false };
  }
}

/** Tax from a rate schedule as printed: the row's tax plus the rate on the amount over (rounded to cents). */
export function caScheduleTax(taxable: number, rows: ScheduleRow[]): number {
  if (taxable <= 0) return 0;
  let row = rows[0];
  for (const r of rows) if (taxable > r[0]) row = r;
  return r2(row[1] + (taxable - row[0]) * row[2]);
}

/**
 * Form 540 line 31. Taxable income of $100,000 or less: the tax table, whose rows are $100 wide ($51-$150, $151-$250,
 * ...; the first row $1-$50 is $0 and the last $99,951-$100,000) and whose tax is the schedule tax at the middle of
 * the row, rounded to dollars (checked against every printed row of the 2024 and 2025 tables). Over $100,000: the
 * schedule, rounded to dollars (rate schedule example: "After rounding the result, they will enter $4,590").
 */
export function caTax(taxable: number, rows: ScheduleRow[]): number {
  const ti = Math.max(0, Math.round(taxable));
  if (ti <= 50) return 0;
  if (ti <= 100000) {
    const mid = ti > 99950 ? 99975 : Math.ceil((ti - 50) / 100) * 100;
    return dollars(caScheduleTax(mid, rows));
  }
  return dollars(caScheduleTax(ti, rows));
}

/** Line 32 AGI Limitation Worksheet: $6 less per box for each $2,500 ($1,250 MFS) of federal AGI over the threshold. */
export function caExemptionCredits(agi: number, threshold: number, mfs: boolean, boxes: number, boxAmount: number, dependents: number, dependentAmount: number): { personal: number; dependent: number; reduction: number } {
  const h = boxes * boxAmount;
  const l = dependents * dependentAmount;
  if (agi <= threshold) return { personal: h, dependent: l, reduction: 0 };
  const d = Math.ceil((agi - threshold) / (mfs ? 1250 : 2500));
  const e = d * 6;
  return { personal: Math.max(0, h - e * boxes), dependent: Math.max(0, l - e * dependents), reduction: e };
}

/** CalEITC: the EITC Table credit for an amount ($50 rows from $1), for the number of qualifying children (0-3). */
export function caEitcLookup(amount: number, children: number, table: number[][]): number {
  if (amount <= 0) return 0;
  const row = Math.ceil(Math.round(amount) / 50) - 1;
  const col = table[Math.min(3, Math.max(0, children))];
  return row < col.length ? col[row] : 0;
}

/** YCTC / FYTC (FTB 3514 lines 24-28): the credit less the reduction per $100 over the threshold, $1 minimum when positive. */
export function caYoungChildCredit(earned: number, max: number, threshold: number, perHundred: number): number {
  if (earned <= threshold) return max;
  // Lines 26-27: "Enter the result as a decimal out to two decimal places, do not round" (truncated; the epsilon only
  // absorbs binary floating point error).
  const hundreds = Math.floor((earned - threshold) + 1e-6) / 100;
  const reduction = Math.floor(hundreds * perHundred * 100 + 1e-6) / 100;
  const left = max - reduction;
  if (left <= 0) return 0;
  return left < 1 ? 1 : dollars(left);
}

/** Age 65 by Dec. 31 (a 65th birthday on January 1 of the next year counts): born on or before Jan. 1 of year - 64. */
const is65 = (dob: string | undefined, year: number): boolean => /^\d{4}-\d{2}-\d{2}$/.test(dob || '') && String(dob) <= `${year - 64}-01-01`;

/** Schedule G-1 Tax Rate Schedule for Part III, the same in the 2024, 2025 and 2026 instructions. */
const CA_LUMP_SUM_RATE_SCHEDULE: [number, number, number][] = [
  [0, 0, 0.01], [3490, 34.90, 0.02], [6110, 87.30, 0.03], [8710, 165.30, 0.04], [11360, 271.30, 0.05], [13980, 402.30, 0.06],
  [16630, 561.30, 0.07], [19220, 742.60, 0.08], [21850, 953.00, 0.09], [24460, 1187.90, 0.10], [27090, 1450.90, 0.11],
];

/**
 * Schedule G-1: 5.5% of the capital gain part and the 10-year averaging method on the rest, with the same elections as on
 * Form 4972. There is no line for the federal estate tax. "California does not impose tax on distributions from qualified
 * retirement plans received by nonresidents."
 */
function caLumpSumTax(ctx: StateContext): number {
  return lumpSumTotal(ctx, form => {
    const whole = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0);
    const capitalGainFraction = whole > 0 ? Math.min(1, form.capitalGain / whole) : 0;
    const capitalGain = form.usesCapitalGainElection ? Math.max(0, form.capitalGain - form.deathBenefitExclusion * form.shareOfDistribution * capitalGainFraction) : 0;
    const averaged = form.usesTenYearOption ? lumpSumAveragingTax({
      taxableAmount: num(form.lines['10']), annuityValue: num(form.lines['11']), hasMinimumDistributionAllowance: true,
      taxOnEqualPart: taxByRateSchedule(CA_LUMP_SUM_RATE_SCHEDULE),
    }) : 0;
    return capitalGain * 0.055 + averaged * form.shareOfDistribution;
  }, 'receivedAsResident');
}

/** Form FTB 3461 line 15: the limit, doubled on a joint return; and whether line 1 counts wages (2024; "Reserved" from 2025). */
const FTB_3461_RULES_BY_YEAR: Record<TaxYear, { businessLossThreshold: number; countsWagesAsBusinessIncome: boolean }> = {
  // Form and instructions 2024 and 2025. 2026: FTB Tax News, November 2026 (R&TC 17560.5 doesn't follow P.L. 119-21).
  2024: { businessLossThreshold: 305000, countsWagesAsBusinessIncome: true },
  2025: { businessLossThreshold: 313000, countsWagesAsBusinessIncome: false },
  2026: { businessLossThreshold: 320000, countsWagesAsBusinessIncome: false },
};

/** Lines 2, 4, 5 and 6 of form FTB 3461, as allocation lines. */
const FTB_3461_BUSINESS_LINES = ['s1-3', 's1-4', 's1-5', 's1-6'];

/** The business capital gain on Form 461 line 3: a Form 4797 gain, up to the capital gain net income from all sources. */
const businessCapitalGainOnForm4797 = (stateReturnContext: StateContext): number =>
  Math.min(Math.max(0, num(stateReturnContext.federal.form4797?.longTermCapitalGain)), Math.max(0, num(stateReturnContext.federal.scheduleD?.lines?.['16'])));

export interface CaliforniaBusinessLossLimit {
  formLineAmounts: Record<string, number>;
  /** Schedule CA line 8p, column C. */
  excessBusinessLossAdjustment: number;
  /** Schedule CA line 8z, column B. */
  priorCarryoverDeducted: number;
  carriedToNextYear: number;
  limitNotesForReturn: string[];
}

/**
 * Form FTB 3461, California Limitation on Business Losses. Form 540 uses Schedule CA columns A - B + C; Form 540NR uses
 * column E, the California income ("reported on Schedule CA (540NR), Part II, ... column E").
 */
export function caBusinessLossLimit(stateReturnContext: StateContext): CaliforniaBusinessLossLimit {
  const limitRulesOfYear = FTB_3461_RULES_BY_YEAR[stateReturnContext.year];
  const typedLimitFacts = panelRows(stateReturnContext, 'ca-business-loss-limit')[0] || {};
  const californiaPartOfIncome = stateReturnContext.residency === 'part_year' ? stateReturnContext.partYear : stateReturnContext.residency === 'nonresident' ? stateReturnContext.nonresident : undefined;
  const californiaShareOf = (incomeLineKey: string) => {
    const splitOfLine = californiaPartOfIncome?.lines[incomeLineKey];
    return splitOfLine && splitOfLine.federal ? splitOfLine.state / splitOfLine.federal : num(californiaPartOfIncome?.dayShare);
  };
  const formLineAmounts: Record<string, number> = {};
  const employerHealthSavings = (stateReturnContext.input.w2s || []).reduce((sumSoFar, wageStatementOfJob) => sumSoFar + w2Box12Entries(wageStatementOfJob).filter(boxTwelveEntry => boxTwelveEntry.code === 'W').reduce((sumOfEntries, boxTwelveEntry) => sumOfEntries + boxTwelveEntry.amount, 0), 0);
  const californiaWagesOfYear = (num(stateReturnContext.federal.incomeLines?.['1z']) + employerHealthSavings) * (californiaPartOfIncome ? californiaShareOf('1z') : 1);
  formLineAmounts['1'] = limitRulesOfYear.countsWagesAsBusinessIncome ? dollars(californiaWagesOfYear) : 0;
  let netBusinessIncome = netBusinessIncomeForLossLimit(stateReturnContext);
  if (californiaPartOfIncome) {
    // Column E: each business line's California part; the business capital gain by the capital gain's share; what Form 461 took
    // out or added (rent that is not a business, other business income) by the share of the rental and K-1 line.
    const scheduleOneLines = stateReturnContext.federal.schedule1Lines || {};
    const businessCapitalGain = businessCapitalGainOnForm4797(stateReturnContext);
    const otherBusinessAmounts = netBusinessIncome - businessCapitalGain - ['3', '4', '5', '6'].reduce((sumSoFar, scheduleOneLine) => sumSoFar + num(scheduleOneLines[scheduleOneLine]), 0);
    netBusinessIncome = FTB_3461_BUSINESS_LINES.reduce((sumSoFar, incomeLineKey) => sumSoFar + num(californiaPartOfIncome.lines[incomeLineKey]?.state), 0)
      + businessCapitalGain * californiaShareOf('7') + otherBusinessAmounts * californiaShareOf('s1-5');
  }
  // Lines 2 to 13: everything but wages, less what is not from a trade or business, with the filer's California difference.
  formLineAmounts['2-13'] = dollars(netBusinessIncome) + dollars(num(typedLimitFacts.californiaBusinessIncomeDifference));
  formLineAmounts['14a'] = formLineAmounts['1'] + formLineAmounts['2-13'];
  const carryoverFromPriorYears = dollars(pos(typedLimitFacts.priorYearExcessBusinessLossCarryover));
  formLineAmounts['14b'] = -carryoverFromPriorYears || 0;
  formLineAmounts['14c'] = formLineAmounts['14a'] + formLineAmounts['14b'];
  formLineAmounts['15'] = limitRulesOfYear.businessLossThreshold * (caFilingStatus(stateReturnContext.input.filingStatus).joint ? 2 : 1);
  const asDollarText = (wholeDollarAmount: number) => `$${wholeDollarAmount.toLocaleString('en-US')}`;
  const limitNotesForReturn: string[] = [];
  let excessBusinessLossAdjustment = 0;
  let priorCarryoverDeducted = 0;
  let carriedToNextYear = carryoverFromPriorYears;
  const currentYearLoss = Math.max(0, -formLineAmounts['14a']);
  if (currentYearLoss > formLineAmounts['15']) {
    formLineAmounts['16'] = formLineAmounts['14c'] + formLineAmounts['15'];
    carriedToNextYear = -formLineAmounts['16'];
    if (carryoverFromPriorYears) {
      // A blank answer means that all of the carryover was once added to income, which is how it arose.
      const typedPriorIncome = typedLimitFacts.excessBusinessLossIncludedInPriorYearsIncome;
      const includedInPriorYears = typedPriorIncome === undefined || typedPriorIncome === null || typedPriorIncome === '' ? carryoverFromPriorYears : dollars(pos(typedPriorIncome));
      formLineAmounts['17'] = Math.max(0, carriedToNextYear - includedInPriorYears);
      excessBusinessLossAdjustment = formLineAmounts['17'];
      limitNotesForReturn.push(`Form FTB 3461 line 17 = line 16 less the amounts added to income in earlier years = ${asDollarText(carriedToNextYear)} - ${asDollarText(includedInPriorYears)} = ${asDollarText(excessBusinessLossAdjustment)} (Schedule CA line 8p, column C).`);
    } else {
      excessBusinessLossAdjustment = carriedToNextYear;
      limitNotesForReturn.push(`Form FTB 3461 line 16 = business loss less the limit = ${asDollarText(currentYearLoss)} - ${asDollarText(formLineAmounts['15'])} = ${asDollarText(excessBusinessLossAdjustment)} (Schedule CA line 8p, column C).`);
    }
  } else if (carryoverFromPriorYears) {
    // "enter the line 14b amount (up to the business income amount)"; with a loss under the limit, the limit less that loss.
    const roomForCarryover = formLineAmounts['14a'] >= 0 ? formLineAmounts['14a'] : formLineAmounts['15'] - currentYearLoss;
    priorCarryoverDeducted = Math.min(carryoverFromPriorYears, roomForCarryover);
    carriedToNextYear = carryoverFromPriorYears - priorCarryoverDeducted;
    const roomInWords = formLineAmounts['14a'] >= 0 ? 'business income' : 'the limit less the business loss';
    limitNotesForReturn.push(`Form FTB 3461: the loss carried from earlier years is deducted on Schedule CA line 8z, column B: the lesser of the carryover and this year's ${roomInWords} = the lesser of ${asDollarText(carryoverFromPriorYears)} and ${asDollarText(roomForCarryover)} = ${asDollarText(priorCarryoverDeducted)}.`);
  }
  if (carriedToNextYear) limitNotesForReturn.push(`California carries ${asDollarText(carriedToNextYear)} of excess business loss to next year on form FTB 3461 line 14b, not as a net operating loss (form FTB 3805V).`);
  if (formLineAmounts['1'] && formLineAmounts['2-13'] < -formLineAmounts['15']) limitNotesForReturn.push('Form FTB 3461 line 1 (2024): wages count as business income, which makes the loss over the limit smaller. This is how the app reads the 2024 form.');
  return { formLineAmounts, excessBusinessLossAdjustment, priorCarryoverDeducted, carriedToNextYear, limitNotesForReturn };
}

/** The excess business loss in California income: form FTB 3461's, or the federal amount where the filer typed that one. */
function caExcessBusinessLossInIncome(stateReturnContext: StateContext): number {
  if (!federalExcessBusinessLossIsTyped(stateReturnContext)) return caBusinessLossLimit(stateReturnContext).excessBusinessLossAdjustment;
  const californiaIncomeSplit = stateReturnContext.partYear || stateReturnContext.nonresident;
  return californiaIncomeSplit ? num(californiaIncomeSplit.lines['s1-8p']?.state) : federalExcessBusinessLoss(stateReturnContext);
}

function computeCa(ctx: StateContext, rules: CaYearRules): StateComputation {
  const year = ctx.year;
  const fedStatus = ctx.input.filingStatus;
  const status = caFilingStatus(fedStatus);
  const joint = status.joint;
  const mfs = status.code === '3';
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const filer = (p: PersonRole) => (p === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const fed = ctx.federal;
  const fedAgi = federalAdjustedGrossIncomeOnForm(fed);
  const inc = fed.incomeLines || {};
  const s1 = fed.schedule1Lines || {};
  const sources = ctx.input.otherIncome?.sources || [];
  const factsFor = (key: string, id: unknown) => panelRows(ctx, key).find(r => String(r.sourceId) === String(id)) || {};

  // ---- Lines 6-11: exemptions. Line 6: someone can claim you (or your spouse) as a dependent.
  const claimable = people.filter(p => !!(filer(p).canBeClaimedAsDependent || filer(p).claimedAsDependent));
  lines['6'] = claimable.length ? 1 : 0;
  const personalBoxes = !claimable.length ? (joint || status.code === '5' ? 2 : 1) : (joint ? 2 - claimable.length : 0);
  // Lines 8 and 9: "Do not claim this credit if someone else can claim you as a dependent".
  const eligible = people.filter(p => !claimable.includes(p));
  const blindBoxes = eligible.filter(p => !!filer(p).blind).length;
  const seniorBoxes = eligible.filter(p => is65(filer(p).dateOfBirth, year)).length;
  const dependentCount = fed.dependentsCalc.people.filter(d => d.dependent).length || (fed.dependentsCalc.fromList ? 0 : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount));
  lines['7'] = personalBoxes * rules.exemption.personal;
  lines['8'] = blindBoxes * rules.exemption.personal;
  lines['9'] = seniorBoxes * rules.exemption.personal;
  lines['10'] = dependentCount * rules.exemption.dependent;
  lines['11'] = lines['7'] + lines['8'] + lines['9'] + lines['10'];

  // ---- Line 12: state wages (W-2 box 16, all states). Line 13: federal AGI.
  lines['12'] = dollars((ctx.input.w2s || []).reduce((s, w) => s + (w.states || []).reduce((t, st) => t + num(st.stateWages), 0), 0));
  lines['13'] = dollars(fedAgi);

  // ---- Schedule CA (540) Part I. B = subtractions, C = additions, by line.
  const B: Record<string, number> = {};
  const Cc: Record<string, number> = {};
  const add = (m: Record<string, number>, k: string, v: number) => { if (v) m[k] = r2((m[k] || 0) + v); };
  // Line 1h: employer HSA contributions (W-2 box 12 code W) go in column C.
  (ctx.input.w2s || []).forEach(w => w2Box12Entries(w).filter(e => e.code === 'W').forEach(e => add(Cc, '1h', e.amount)));
  // Line 2: U.S. obligation interest (1099-INT box 3) in column B; non-California bond interest (box 8) and
  // exempt-interest dividends from funds that do not meet the 50% rule (1099-DIV box 12) in column C. The California
  // part of box 8 / box 12 is entered per document on the "CA facts about interest" panel.
  sources.forEach(s => {
    const f = factsFor('ca-interest-facts', s.id);
    if (s.type === '1099-INT') {
      add(B, '2', pos(s.treasuryInterest));
      add(Cc, '2', Math.max(0, pos(s.taxExemptInterest) - pos(f.californiaExempt)));
    } else if (s.type === '1099-DIV') {
      add(Cc, '2', Math.max(0, pos(s.exemptInterestDividends) - pos(f.californiaExempt)));
      add(B, '2', Math.min(pos(s.amount), pos(f.usObligationDividends)));
    }
  });
  // Line 5: military retirement exclusion (2025 on), up to $20,000 for each type of payment, AGI limits.
  if (rules.militaryRetirement) {
    const m = rules.militaryRetirement;
    const limit = joint || status.code === '5' ? m.agiJoint : m.agi;
    let retire = 0;
    let sbp = 0;
    sources.filter(s => s.type === '1099-R').forEach(s => {
      const f = factsFor('ca-retirement-facts', s.id);
      if (f.militaryRetirement) retire += pos(s.amount);
      if (f.survivorBenefitPlan) sbp += pos(s.amount);
    });
    if ((retire || sbp) && fedAgi <= limit) add(B, '5', Math.min(m.max, retire) + Math.min(m.max, sbp));
    if ((retire || sbp) && fedAgi > limit) notes.push(`Military retirement exclusion: federal AGI is over $${limit.toLocaleString('en-US')}, so no exclusion.`);
  }
  // Line 6: Social Security and Tier 1 railroad retirement benefits are not taxed.
  add(B, '6', pos(inc['6b']));
  // Section B line 1: state income tax refund; line 7: unemployment compensation (and Paid Family Leave).
  add(B, 's1-1', pos(s1['1']));
  add(B, 's1-7', pos(s1['7']));
  // Section B line 8c: "California law does not conform to federal law regarding the exclusion of income from discharge of
  // indebtedness from the disposition of your principal residence occurring after December 31, 2017" (Schedule CA (540)
  // instructions 2024 and 2025): the debt excluded only as main home debt (Form 982 box 1e) goes back in, in column C.
  const homeDebtExcluded = pos(fed.form982?.principalResidenceExclusion);
  add(Cc, 's1-8c', homeDebtExcluded);
  if (homeDebtExcluded > 0) notes.push('California taxes the canceled main home debt that federal law leaves out (Schedule CA line 8c, column C). If you were insolvent or in bankruptcy, that part may still be left out: enter it as an other subtraction.');
  // Section B line 8a (540 and 540NR): "Enter the amount of the federal NOL included on line 8a,
  // column A, as a positive number in column C". Additions typed as a total may hold it already, so they win unless the filer says they do not.
  const federalLossDeduction = pos(-num(s1['8a']));
  if (!caFederalLossInTypedAdditions(ctx)) add(Cc, 's1-8a', federalLossDeduction);
  // Section B lines 9b1 and 9b2: the California loss carryovers from form FTB 3805V, typed. The one on line 9b2 is
  // suspended for 2024 to 2026 "if your net business income is $1,000,000 or more and modified AGI is $1,000,000 or more"
  // (R&TC 17276.24; FTB 3805V instructions 2024, 2025 and 2026); a disaster loss is not.
  const otherAdjustments = panelRows(ctx, 'ca-other-adjustments')[0] || {};
  const typedCaliforniaLoss = pos(otherAdjustments.californiaNetOperatingLossDeduction);
  const lossSuspended = isCaliforniaLossSuspended(ctx);
  const lossCarryovers: Record<string, number> = {
    '9b1': dollars(pos(otherAdjustments.californiaDisasterLossDeduction)),
    '9b2': lossSuspended ? 0 : dollars(typedCaliforniaLoss),
  };
  if (lossSuspended && typedCaliforniaLoss) notes.push('California has suspended the net operating loss deduction for 2024 to 2026 when business income and modified AGI are both $1,000,000 or more, so the California loss you entered (Schedule CA line 9b2) is not deducted. It carries forward for longer (form FTB 3805V).');
  // Section B line 8p: the federal excess business loss in column B, California's own (form FTB 3461) in column C; the loss
  // carried from earlier years in column B of line 8z.
  const businessLossLimit = caBusinessLossLimit(ctx);
  const californiaLimitApplies = [businessLossLimit.excessBusinessLossAdjustment, businessLossLimit.priorCarryoverDeducted, businessLossLimit.carriedToNextYear, federalExcessBusinessLoss(ctx)].some(limitAmount => limitAmount !== 0);
  if (federalExcessBusinessLossIsTyped(ctx)) {
    notes.push('Your federal excess business loss is an amount you typed, so California\'s is taken to be the same and form FTB 3461 is not figured. Remove the typed amount to figure both.');
  } else if (californiaLimitApplies) {
    add(B, 's1-8p', federalExcessBusinessLoss(ctx));
    add(Cc, 's1-8p', businessLossLimit.excessBusinessLossAdjustment);
    add(B, 's1-8z', businessLossLimit.priorCarryoverDeducted);
    Object.entries(businessLossLimit.formLineAmounts).forEach(([formLine, amountOnLine]) => { lines[`3461-${formLine}`] = amountOnLine; });
    lines['3461-carried-to-next-year'] = businessLossLimit.carriedToNextYear;
    notes.push(...businessLossLimit.limitNotesForReturn);
  }
  // Section B line 8b: California lottery winnings are not taxed.
  add(B, 's1-8b', pos(panelSum(ctx, 'ca-other-adjustments', 'californiaLottery')));
  // Section B line 2a and Section C line 19a, column C: alimony under an agreement executed (or changed to follow the
  // federal rule) after December 31, 2018 is not on the federal return, but is income and a deduction in California. For
  // agreements executed after December 31, 2025 California follows the federal rule (2025 booklet, "Alimony").
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  const alimonyPaid = alimonyPaidAmounts(ctx);
  const receivedOnlyInCalifornia = alimonyNotOnFederalReturnOrTyped(alimonyReceived, panelSum(ctx, 'ca-other-adjustments', 'alimonyReceivedPost2018'),
    'Alimony received that is not on your federal return (Schedule CA line 2a)', alimonyNotOnFederalReturn(alimonyReceived) - alimonyReceived.underAgreementsAfter2025);
  add(Cc, 's1-2a', receivedOnlyInCalifornia.amount);
  notes.push(...receivedOnlyInCalifornia.notes);
  const paidOnlyInCalifornia = alimonyNotOnFederalReturn(alimonyPaid) - alimonyPaid.underAgreementsAfter2025;
  const deductsAlimonyPaid = paidOnlyInCalifornia > 0
    && addsFederalAmountBesideTyped(pos(panelSum(ctx, 'ca-other-adjustments', 'otherSubtractions')), (panelRows(ctx, 'ca-other-adjustments')[0] || {}).alimonyPaidInOtherSubtractions);
  lines['CA-s1-19aC'] = deductsAlimonyPaid ? dollars(paidOnlyInCalifornia) : 0;
  if (paidOnlyInCalifornia > 0) notes.push(deductsAlimonyPaid
    ? 'Schedule CA line 19a, column C: California lets you deduct alimony you paid under an agreement from 2019 to 2025, although your federal return does not.'
    : 'Schedule CA line 19a, column C: the alimony you paid under an agreement from 2019 to 2025 is taken to be in the other Schedule CA subtractions you typed. If it is not, answer the question there.');
  if (ctx.year >= 2026 && [alimonyReceived, alimonyPaid].some(a => a.underAgreementsChangedToExcludeBy.taxpayer + a.underAgreementsChangedToExcludeBy.spouse > 0)) {
    notes.push('Alimony under an agreement that was changed to say it is not income to the recipient: California counts it only when the change was made by December 31, 2025. It is counted here; leave it out if the change was made later.');
  }
  // Section C: adjustments to income California does not allow (column B of Section C adds them back to income).
  const educatorFed = pos(fed.schedule1AdjustmentLines?.['11']);
  const hsaFed = pos(fed.schedule1Adjustments?.hsa?.deduction);
  // Student loan interest: California's own worksheet (phase-out start differs from the federal one in 2024).
  const slFed = pos(fed.schedule1Adjustments?.studentLoanInterest);
  const slPaid = Math.min(2500, pos(ctx.input.adjustments?.studentLoan));
  let slCa = 0;
  if (slFed > 0 || slPaid > 0) {
    const magi = fedAgi + slFed;
    const start = joint ? rules.studentLoanStart.joint : rules.studentLoanStart.other;
    const frac = magi > start ? Math.min(1, Math.round(((magi - start) / (joint ? 30000 : 15000)) * 1000) / 1000) : 0;
    slCa = mfs ? 0 : r2(slPaid - slPaid * frac);
  }
  const sectionCB = educatorFed + hsaFed + Math.max(0, slFed - slCa); // Section C column B (line 26 B)
  const sectionCC = Math.max(0, slCa - slFed) + lines['CA-s1-19aC']; // line 21 column C (worksheet line 9) and line 19a column C
  // Line 27 B = line 10 B - line 26 B; line 27 C = line 10 C - line 26 C.
  const line10B = Object.values(B).reduce((s, v) => s + v, 0);
  const line10C = Object.values(Cc).reduce((s, v) => s + v, 0);
  const otherB = pos(panelSum(ctx, 'ca-other-adjustments', 'otherSubtractions'));
  const otherC = pos(panelSum(ctx, 'ca-other-adjustments', 'otherAdditions'));
  lines['CA-10B'] = dollars(line10B + otherB) + lossCarryovers['9b1'] + lossCarryovers['9b2'];
  lines['CA-10C'] = dollars(line10C + otherC);
  lines['CA-26B'] = dollars(sectionCB);
  lines['CA-26C'] = dollars(sectionCC);
  lines['CA-27B'] = lines['CA-10B'] - lines['CA-26B'];
  lines['CA-27C'] = lines['CA-10C'] - lines['CA-26C'];
  // Form 540 lines 14-17 (line 14 is Schedule CA line 27 column B, line 16 column C; a negative amount is carried as a
  // negative, which gives the same line 17).
  lines['14'] = lines['CA-27B'];
  lines['16'] = lines['CA-27C'];
  lines['15'] = lines['13'] - lines['14'];
  lines['17'] = lines['15'] + lines['16'];
  Object.entries(B).forEach(([k, v]) => { lines[`CA-${k}B`] = dollars(v); });
  Object.entries(Cc).forEach(([k, v]) => { lines[`CA-${k}C`] = dollars(v); });
  Object.entries(lossCarryovers).forEach(([k, v]) => { if (v) lines[`CA-${k}B`] = v; });

  // ---- Line 18: larger of California itemized deductions (Schedule CA Part II) and the standard deduction.
  const stdFull = joint || ['4', '5'].includes(status.code) ? rules.standardDeduction.joint : rules.standardDeduction.single;
  let std = stdFull;
  if (claimable.length) {
    // Standard Deduction Worksheet for Dependents: line 1 is the federal worksheet's earned income plus $450.
    std = Math.min(stdFull, Math.max(dollars(pos(fed.itemizedCalc.dependentEarnedIncome) + 450), rules.dependentMinimum));
  }
  const it = caItemized(ctx, rules, fedAgi, status);
  Object.entries(it.lines).forEach(([k, v]) => { lines[`CA-II-${k}`] = v; });
  const choice = panelRows(ctx, 'ca-deduction-choice')[0] || {};
  const forceItemize = mfs && !!choice.spouseItemizes;
  lines['18'] = forceItemize ? it.total : Math.max(it.total, std);
  const itemized = lines['18'] === it.total && it.total > 0 && (forceItemize || it.total >= std);
  lines['19'] = Math.max(0, lines['17'] - lines['18']);

  // ---- Line 31: tax. Line 32: exemption credits (AGI Limitation Worksheet).
  lines['31'] = caTax(lines['19'], rules.schedules[status.schedule]);
  const thr = joint || status.code === '5' ? rules.agiLimit.joint : status.code === '4' ? rules.agiLimit.hoh : rules.agiLimit.single;
  const ex = caExemptionCredits(lines['13'], thr, mfs, personalBoxes + blindBoxes + seniorBoxes, rules.exemption.personal, dependentCount, rules.exemption.dependent);
  lines['32'] = ex.personal + ex.dependent;
  lines['33'] = Math.max(0, lines['31'] - lines['32']);
  lines['34'] = dollars(caLumpSumTax(ctx)); // Schedule G-1; FTB 5870A is not figured
  lines['35'] = lines['33'] + lines['34'];

  // ---- Lines 40-47: nonrefundable credits.
  const credits: StateCredit[] = [];
  // Line 40: FTB 3506. Line 3 is the federal Form 2441 qualified expenses (line 3, after dependent care benefits) less
  // care given outside California; lines 4-6 the federal earned income limits; line 7 the CA chart by federal AGI,
  // line 9 the second chart (no credit over $100,000).
  const f2441 = fed.creditsCalc.form2441 || {};
  let care = 0;
  if (pos(f2441['3']) > 0 && fedAgi <= 100000) {
    const outsideCa = pos(panelSum(ctx, 'ca-care-facts', 'careOutsideCa'));
    const l3 = Math.max(0, pos(f2441['3']) - outsideCa);
    const l6 = Math.min(l3, pos(f2441['4'] ?? f2441['3']), pos(f2441['5'] ?? f2441['3']));
    const d7 = CARE_LINE7.find(([upTo]) => fedAgi <= upTo)![1];
    const l8 = dollars(l6 * d7);
    const d9 = CARE_LINE9.find(([upTo]) => fedAgi <= upTo)![1];
    care = dollars(l8 * d9);
    lines['3506-6'] = dollars(l6);
    lines['3506-8'] = l8;
    lines['3506-10'] = care;
  }
  lines['40'] = care;
  // Line 43 / 44: the credits figured from household facts (codes 163, 170, 173) and Schedule S (code 187, below).
  const facts = panelRows(ctx, 'ca-credit-facts')[0] || {};
  let special = 0;
  if (facts.jointCustodyHoh || facts.dependentParent) {
    const okJc = !!facts.jointCustodyHoh && (status.code === '1' || mfs);
    const okDp = !!facts.dependentParent && mfs;
    if (okJc || okDp) {
      special = Math.min(rules.jointCustodyMax, dollars(lines['35'] * 0.30));
      lines['code-' + (okJc ? '170' : '173')] = special;
    }
  }
  let seniorHohCredit = 0;
  if (facts.seniorHohQualifyingDied && is65(ctx.input.taxpayer?.dateOfBirth, year) && fedAgi <= rules.seniorHoh.agi) {
    seniorHohCredit = Math.min(rules.seniorHoh.max, dollars(lines['19'] * 0.02));
    lines['code-163'] = seniorHohCredit;
  }
  // Line 46: nonrefundable renter's credit ($60, or $120 for MFJ, HOH, QSS; MFS $60 or the full $120 by agreement).
  const rent = panelItems(ctx, 'ca-renters-credit');
  const rentRow = rent.reduce((acc, p) => acc.concat(p.rows && p.rows.length ? p.rows : (num(p.amount) > 0 ? [{ paidRent: true, legacyAmount: p.amount }] : [])), [] as Record<string, unknown>[])[0];
  let renters = 0;
  if (rentRow && rentRow.paidRent) {
    const agiOk = lines['17'] <= (joint || ['4', '5'].includes(status.code) ? rules.rentersAgi.joint : rules.rentersAgi.single);
    const disq = !!rentRow.livedWithClaimant || !!rentRow.exemptProperty || !!rentRow.homeownersExemption;
    if (agiOk && !disq) renters = joint || ['4', '5'].includes(status.code) ? 120 : (mfs && rentRow.claimFullMfs ? 120 : 60);
    if (!agiOk) notes.push('Renter\'s credit: California AGI is over the limit, so there is no credit.');
  }
  lines['46'] = renters;
  credits.push({ id: 'child_care', line: '40', label: 'Child and dependent care expenses credit (FTB 3506)', amount: care, refundable: false });
  if (special) credits.push({ id: 'joint_custody_or_dependent_parent', line: '43', label: lines['code-170'] ? 'Joint custody head of household credit (code 170)' : 'Dependent parent credit (code 173)', amount: special, refundable: false });
  if (seniorHohCredit) credits.push({ id: 'senior_hoh', line: '43', label: 'Senior head of household credit (code 163)', amount: seniorHohCredit, refundable: false });
  const otherNonref = dollars(panelSum(ctx, 'ca-other-credits', 'nonrefundable'));
  // Schedule S line 2: line 48 without the other state tax credit (line 35 less the other credits); line 4: line 17.
  const homeS: OtherStateCreditHome = { tax: Math.max(0, lines['35'] - care - special - seniorHohCredit - otherNonref - renters), income: lines['17'] };
  const osc = ctx.residency === 'resident' ? caOtherStateCredit(ctx, rules, homeS) : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  credits.push({ id: 'other_states', line: '43', label: 'Other state tax credit (Schedule S, code 187)', amount: osc.total, refundable: false });
  if (otherNonref) credits.push({ id: 'other_special', line: '45', label: 'Other special credits (Schedule P, Part III)', amount: otherNonref, refundable: false });
  credits.push({ id: 'renters', line: '46', label: 'Nonrefundable renter\'s credit', amount: renters, refundable: false });
  // Line 47 and line 48 as the form figures them (the engine limits the same credits in the same order).
  let left = lines['35'];
  credits.filter(c => !c.refundable).forEach(c => { left -= Math.min(left, c.amount); });
  lines['47'] = lines['35'] - left;
  lines['48'] = left;

  // ---- Lines 61-64: other taxes. AMT (Schedule P) is not figured. Line 62: Behavioral (Mental) Health Services Tax.
  lines['61'] = 0;
  lines['62'] = lines['19'] > 1000000 ? dollars((lines['19'] - 1000000) * 0.01) : 0;
  lines['63'] = dollars(pos(panelSum(ctx, 'ca-other-adjustments', 'otherTaxes')));
  lines['64'] = lines['48'] + lines['61'] + lines['62'] + lines['63'];
  const amtTrigger = joint || status.code === '5' ? 'joint' : mfs ? 'mfs' : 'single';
  if (pos(fed.otherTaxesCalc?.amt) > 0) notes.push(`You owe federal AMT: California Schedule P (540) AMT may apply (${amtTrigger} filer) and is not figured here.`);

  // ---- Payments: line 71 withholding, 72 estimated and other payments, 73 Form 592-B / 593 withholding.
  const wh = stateWithholding(ctx);
  lines['71'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '72', priorYearOverpayment: '72', extension: '72' });
  lines['72'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  lines['73'] = dollars(pos(panelSum(ctx, 'ca-payments', 'form592b593')));
  const payments: StatePayment[] = [];
  if (lines['71']) payments.push({ id: 'withholding', line: '71', label: 'California income tax withheld', amount: lines['71'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  if (lines['73']) payments.push({ id: 'form592', line: '73', label: 'Withholding (Form 592-B and/or Form 593)', amount: lines['73'] });

  // ---- Lines 75-77: CalEITC, YCTC, FYTC (FTB 3514), refundable.
  const e = caEarnedIncomeCredits(ctx, rules, fedAgi, status, lines);
  lines['75'] = e.eitc;
  lines['76'] = e.yctc;
  lines['77'] = e.fytc;
  Object.assign(lines, e.lines);
  notes.push(...e.notes);
  credits.push({ id: 'caleitc', line: '75', label: 'California Earned Income Tax Credit (FTB 3514)', amount: e.eitc, refundable: true });
  credits.push({ id: 'yctc', line: '76', label: 'Young Child Tax Credit (FTB 3514)', amount: e.yctc, refundable: true });
  credits.push({ id: 'fytc', line: '77', label: 'Foster Youth Tax Credit (FTB 3514)', amount: e.fytc, refundable: true });
  lines['78'] = lines['71'] + lines['72'] + lines['73'] + lines['75'] + lines['76'] + lines['77'];

  // ---- Line 91: use tax (purchases from out-of-state sellers times the user's sales and use tax rate, less tax paid to
  // another state; the estimated use tax table is not offered). Line 92: ISR penalty, not figured.
  const ut = panelRows(ctx, 'ca-use-tax')[0];
  lines['91'] = ut ? Math.max(0, dollars(pos(ut.purchases) * pos(ut.ratePercent) / 100) - dollars(pos(ut.otherStateTax))) : 0;
  const otherTaxes: StateLine[] = [];
  if (lines['62']) otherTaxes.push({ line: '62', label: 'Behavioral Health Services Tax (1% over $1,000,000)', amount: lines['62'] });
  if (lines['63']) otherTaxes.push({ line: '63', label: 'Other taxes and credit recapture', amount: lines['63'] });
  if (lines['91']) otherTaxes.push({ line: '91', label: 'Use tax', amount: lines['91'] });
  if (panelRows(ctx, 'ca-other-adjustments').some(r => r.noFullYearCoverage)) notes.push('You did not have full-year health coverage: the Individual Shared Responsibility penalty (FTB 3853, line 92) is not figured.');

  // ---- Lines 93-115 as the form figures them (contributions and the amount applied to next year come out of the
  // overpayment; the shared engine's refund does not subtract them, so a note says so).
  const balance = lines['78'] - lines['91'];
  lines['93'] = Math.max(0, balance);
  lines['94'] = Math.max(0, -balance);
  lines['95'] = lines['93'];
  lines['97'] = Math.max(0, lines['95'] - lines['64']);
  lines['98'] = Math.min(lines['97'], dollars(pos(panelSum(ctx, 'ca-payments', 'applyToNextYear'))));
  lines['99'] = lines['97'] - lines['98'];
  lines['100'] = Math.max(0, lines['64'] - lines['95']);
  lines['110'] = dollars(panelRows(ctx, 'ca-contributions').reduce((s, r) => s + pos(r.amount), 0));
  lines['111'] = lines['99'] > 0 ? Math.max(0, lines['110'] - lines['99']) : lines['94'] + lines['100'] + lines['110'];
  lines['115'] = Math.max(0, lines['99'] - lines['110']);
  if (lines['98'] || lines['110']) notes.push(`Line 98 ($${lines['98']} applied to next year) and line 110 ($${lines['110']} in voluntary contributions) come out of your overpayment: the refund on line 115 is $${lines['115']}.`);

  // ---- Filing requirement (Steps 1-2, AGI chart only).
  if (rules.filingAgi && !claimable.length) {
    const kids = Math.min(2, dependentCount);
    const old = people.filter(p => is65(filer(p).dateOfBirth, year)).length;
    const row = joint || mfs ? (old === 2 ? rules.filingAgi.mfjBoth65 : old === 1 ? rules.filingAgi.mfjOne65 : rules.filingAgi.mfjUnder65)
      : (old ? rules.filingAgi.single65 : rules.filingAgi.singleUnder65);
    if (lines['17'] <= row[kids] && lines['71'] === 0) notes.push(`California AGI is not over $${row[kids].toLocaleString('en-US')}: you may not have to file (filing requirement chart; the gross income test and other situations still apply).`);
  }
  if (itemized) notes.push('California itemized deductions are larger than the standard deduction, so they are used (you may itemize for California even if you take the federal standard deduction).');
  if (mfs) notes.push('Married filing separately: if your spouse itemizes, you must itemize too (check it on the deduction choice panel).');
  rules.provisional.forEach(n => notes.push(n));

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('11', 'Exemption amount'), step('13', 'Federal AGI'), step('14', 'California subtractions (Schedule CA)'),
    step('16', 'California additions (Schedule CA)'), step('17', 'California AGI'),
    step('18', itemized ? 'California itemized deductions' : 'Standard deduction'), step('19', 'Taxable income'),
    step('31', 'Tax'), step('32', 'Exemption credits'), step('35', 'Tax after exemption credits'),
    step('47', 'Nonrefundable credits'), step('48', 'Tax after credits'), step('62', 'Behavioral Health Services Tax'),
    step('64', 'Total tax'), step('71', 'California income tax withheld'), step('72', 'Estimated and other payments'),
    step('75', 'CalEITC'), step('76', 'Young Child Tax Credit'), step('78', 'Total payments'), step('91', 'Use tax'),
    step('97', 'Overpaid tax'), step('100', 'Tax due'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 540 line 13: federal AGI', amount: lines['13'] },
    stateIncome: lines['17'],
    deductions: lines['18'],
    exemptions: 0, // California has exemption credits (line 32), not deductions
    taxableIncome: lines['19'],
    taxBeforeCredits: lines['33'], // line 31 less the exemption credits of line 32
    credits: credits.filter(c => c.amount > 0),
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: homeS.income, tax: homeS.tax },
  };
}

/**
 * States whose tax a California resident may credit on Schedule S (General Information C, 2024 and 2025): Arizona,
 * Oregon and Virginia are left out (they credit California tax; Virginia only for dual residents, not offered), as are
 * DC (dual residents and its unincorporated business tax only), New Hampshire and Tennessee (business taxes only).
 */
const CA_RESIDENT_CREDIT = ['AL', 'AR', 'CO', 'CT', 'DE', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'PA', 'RI', 'SC', 'UT', 'VT', 'WV', 'WI'];
/** California nonresidents who live in these states take Schedule S for the tax paid at home (General Information D; GU too). */
const CA_NONRESIDENT_CREDIT_FOR = ['AZ', 'OR', 'VA'];

/**
 * Schedule S Part II, lines 2-12, for one state: line 5 = 3 / 4 and line 10 = 8 / 9, each to four decimal places and at
 * most 1.0000; line 12 the smaller of line 6 (2 x 5) and line 11 (7 x 10).
 */
export function caScheduleS(o: { line2: number; line3: number; line4: number; line7: number; line8: number; line9: number }): Record<string, number> {
  const t = twoRatioCredit({ homeTax: o.line2, homeIncome: o.line4, doubleTaxedHome: o.line3, otherTax: o.line7, otherIncome: o.line9, doubleTaxedOther: o.line8, decimals: 4, round: dollars });
  return { '2': o.line2, '3': o.line3, '4': o.line4, '5-x10000': Math.round(t.homeRatio * 10000), '6': t.homeShare, '7': o.line7, '8': o.line8, '9': o.line9, '10-x10000': Math.round(t.otherRatio * 10000), '11': t.otherShare, '12': t.credit };
}

/**
 * Schedule S for every state it applies to; lines prefixed `S-<state>-`. A resident or part-year resident: each listed
 * state's return; double-taxed income (lines 3 and 8) is the income received while a California resident that the
 * income split sources to that state (California's sourcing rules: wages where the work is done, property where it is),
 * limited to the income that state taxed (line 9, its return's creditBase). A nonresident living in Arizona, Oregon or
 * Virginia: the home return; lines 3 and 8 are the California-source AGI (540NR line 32), line 9 the home state's income.
 */
function caOtherStateCredit(ctx: StateContext, _rules: CaYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  const add = (state: string, both: number, otherTax: number, otherIncome: number) => {
    const f = caScheduleS({ line2: home.tax, line3: both, line4: home.income, line7: otherTax, line8: both, line9: otherIncome });
    Object.entries(f).forEach(([k, v]) => { out.lines[`S-${state}-${k}`] = v; });
    out.credited.push({ fromState: state, sourceTaxPaid: otherTax, homeAttributableTax: f['6'], creditAllowed: f['12'] });
    out.total += f['12'];
  };
  if (ctx.residency === 'nonresident') {
    const homes = ctx.nonresident?.homeStates || [];
    (ctx.otherStateReturns as StateReturnCalculation[]).filter(r => homes.includes(r.state) && CA_NONRESIDENT_CREDIT_FOR.includes(r.state)).forEach(r => {
      const base = otherStateBase(r);
      const both = Math.max(0, Math.min(home.income, dollars(base.income)));
      if (base.tax > 0 && both > 0) add(r.state, both, dollars(base.tax), dollars(base.income));
    });
    if (out.total > 0) out.notes.push(`Schedule S: as a resident of ${out.credited.map(c => c.fromState).join(', ')}, you take the other state tax credit for the tax your home state charges on your California-source income here (line 58, code 187); your home state gives no credit for California tax. Line 7 is your home state's tax as this return figures it: check it against your filed home return.`);
    return out;
  }
  creditableReturns(ctx).forEach(r => {
    if (!CA_RESIDENT_CREDIT.includes(r.state)) {
      out.notes.push(`No Schedule S credit for tax paid to ${r.state}: California residents may not claim it for that state (Schedule S, General Information C).`);
      return;
    }
    const base = otherStateBase(r);
    const both = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income)));
    if (both > 0) add(r.state, both, dollars(base.tax), dollars(base.income));
  });
  if (out.credited.length) out.notes.push('Schedule S: double-taxed income (lines 3 and 8) is the income received while a California resident that has its source in the other state under California rules and that the other state taxed; line 9 is the income that state taxed. Enter your own Part I figures if they differ.');
  return out;
}

/**
 * WP-M1: Form 540NR for a part-year resident (method 'income_ratio'), read 2026-12-01 in the 2024 and 2025 540NR
 * booklets (forms/<year>/<year>-540nr-booklet.pdf): lines 1-19 as a full-year resident (the same as Form 540, so
 * computeCa figures them), line 31 the tax on line 19; Schedule CA (540NR) column E the California part of each column D
 * line (income while a resident plus California-source income while not); Part IV line 3 the deduction percentage
 * (column E / column D AGI, four places), line 5 California taxable income (line 35); line 36 the tax rate
 * (line 31 / line 19, "the FTB rounds the tax rate to four digits after the decimal"), line 37 = line 35 x line 36; line 38
 * the exemption credit percentage (line 35 / line 19, at most 1), line 39 the exemption credits (after the AGI Limitation
 * Worksheet, line n) x line 38; lines 51-53 credits x line 54 (= line 38); line 61 the renter's credit; line 72 the
 * Behavioral Health Services Tax on line 35 over $1,000,000.
 */
function computeCaPartYear(ctx: StateContext, rules: CaYearRules): StateComputation {
  // WP-M2: Form 540NR for a nonresident runs the same columns with the nonresident split (column E = California-source).
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeCa(ctx, rules);
  const F = full.lines;
  const lines: Record<string, number> = {};
  // Lines 6-19, Schedule CA (lines CA-*) and the worksheets are the full-year figures.
  Object.entries(F).forEach(([k, v]) => {
    if (/^(CA-|3506-|3461-|code-)/.test(k) || (/^\d+$/.test(k) && Number(k) >= 6 && Number(k) <= 19)) lines[k] = v;
  });
  const notes = full.notes.filter(n => !/^You owe federal AMT|^California AGI is not over/.test(n));

  // ---- Schedule CA (540NR) Part II: column D = A - B + C by line; column E = the California part of column D.
  const share = (k: string) => {
    const l = py.lines[k];
    return l && l.federal ? l.state / l.federal : py.dayShare;
  };
  const caKey: Record<string, string> = { '1z': '1h', '2b': '2', '3b': '3', '4b': '4', '5b': '5', '6b': '6', '7': '7' };
  let colD = 0;
  let colE = 0;
  let mappedB = 0;
  let mappedC = 0;
  ALLOCATION_KEYS.forEach(k => {
    const ca = caKey[k] || k;
    const b = num(F[`CA-${ca}B`]);
    const c = num(F[`CA-${ca}C`]);
    mappedB += b;
    mappedC += c;
    const d = num(py.lines[k]?.federal) - b + c;
    colD += d;
    // Form FTB 3461 of a Form 540NR is figured from column E, so its results are California income in full.
    if (k === 's1-8p' && (b || c)) colE += c;
    else if (k === 's1-8z' && b) colE += (d + b) * share(k) - b;
    else colE += d * share(k);
  });
  // Lines 9b1 and 9b2, the California loss carryovers: column D is column B as a negative number; column E is the part
  // form FTB 3805V figures from California income, which is typed.
  const lossCarryovers = num(F['CA-9b1B']) + num(F['CA-9b2B']);
  if (lossCarryovers) {
    const typedColumnE = pos((panelRows(ctx, 'ca-other-adjustments')[0] || {}).californiaLossDeductionColumnE);
    mappedB += lossCarryovers;
    colD -= lossCarryovers;
    lines['CANR-9bE'] = Math.min(lossCarryovers, dollars(typedColumnE));
    colE -= lines['CANR-9bE'];
    if (!typedColumnE) notes.push('Schedule CA (540NR) lines 9b1 and 9b2, column E: enter the part of the California loss carryover that form FTB 3805V allows against California income; until then none of it lowers your California income.');
  }
  // Other subtractions and additions typed as totals (not tied to a line): by days of residence.
  const residual = (num(F['CA-10C']) - mappedC) - (num(F['CA-10B']) - mappedB);
  colD += residual;
  // The federal loss in a typed total cancels line 8a, which column E does not hold.
  const lossInTypedAdditions = F['CA-s1-8aC'] === undefined ? Math.min(residual, pos(-num(py.lines['s1-8a']?.federal))) : 0;
  colE += (residual - Math.max(0, lossInTypedAdditions)) * py.dayShare;
  // Adjustments (Section C): federal adjustments less column B plus column C, in the residency split of the adjustments.
  // Line 19a, alimony paid (the federal deduction and column C), is taken out of this split: its column E has its own rule.
  const alimonyPaidOnlyInCalifornia = num(F['CA-s1-19aC']);
  const alimonyPaidOnFederalReturn = dollars(alimonyPaidAmounts(ctx).onFederalReturn);
  const alimonyPaid = alimonyPaidOnFederalReturn + alimonyPaidOnlyInCalifornia; // column D
  const adjD = num(py.lines['adj']?.federal) - num(F['CA-26B']) + num(F['CA-26C']) - alimonyPaid;
  colD -= adjD;
  colE -= adjD * share('adj');
  if (alimonyPaid) {
    // "Multiply the alimony paid while a nonresident by the California ratio" (AGI without the alimony deduction, column E
    // over column D, from 0 to 1) and add the alimony paid while a resident: by days of residence or, for the federal
    // deduction, as the filer assigned the adjustments.
    const californiaRatio = colD > 0 ? Math.min(1, Math.max(0, colE / colD)) : 0;
    colD -= alimonyPaid;
    const adjustments = py.lines['adj'];
    const paidWhileResident = alimonyPaidOnlyInCalifornia * py.dayShare
      + alimonyPaidOnFederalReturn * (adjustments?.federal ? Math.min(1, Math.max(0, adjustments.resident / adjustments.federal)) : py.dayShare);
    lines['CANR-19aE'] = dollars(paidWhileResident + (alimonyPaid - paidWhileResident) * californiaRatio);
    colE -= lines['CANR-19aE'];
  }
  lines['CANR-27D'] = dollars(colD);
  lines['CANR-27E'] = dollars(colE);

  // ---- Part IV.
  lines['IV-1'] = lines['CANR-27E'];
  lines['IV-2'] = F['18'];
  const pct3 = lines['IV-1'] <= 0 ? 0 : formRatio(lines['IV-1'], F['17'], 4);
  lines['IV-3-x10000'] = Math.round(pct3 * 10000);
  lines['IV-4'] = dollars(lines['IV-2'] * pct3);
  lines['IV-5'] = Math.max(0, lines['IV-1'] - lines['IV-4']);

  // ---- Lines 31-42.
  lines['31'] = F['31'];
  lines['32'] = lines['IV-1'];
  lines['35'] = lines['IV-5'];
  const rate36 = F['19'] > 0 ? Math.round((F['31'] / F['19']) * 10000) / 10000 : 0;
  lines['36-x10000'] = Math.round(rate36 * 10000);
  lines['37'] = dollars(lines['35'] * rate36);
  const pct38 = F['19'] > 0 ? formRatio(lines['35'], F['19'], 4) : 0;
  lines['38-x10000'] = Math.round(pct38 * 10000);
  // Line 39: line 11 x line 38, or, over the AGI limit, the worksheet's line n x line 38. computeCa's line 32 is line n.
  lines['39'] = dollars(F['32'] * pct38);
  lines['40'] = Math.max(0, lines['37'] - lines['39']);
  lines['41'] = dollars(caLumpSumTax(ctx)); // Schedule G-1; FTB 5870A is not figured
  lines['42'] = lines['40'] + lines['41'];

  // ---- Credits. Line 50: FTB 3506 (care provided in California, California-source earned income: the full-year figure
  // is kept and the conditions are noted). Lines 51-53 times the line 54 credit percentage. Line 61: renter's credit.
  lines['50'] = num(F['40']);
  if (lines['50']) notes.push('Child and dependent care credit (line 50): allowed only for care provided in California and with California-source earned income; the amount is figured as for a full-year resident.');
  lines['51'] = num(F['code-170']);
  lines['52'] = num(F['code-173']);
  lines['53'] = num(F['code-163']);
  lines['54-x10000'] = lines['38-x10000'];
  lines['55'] = dollars((lines['51'] + lines['52'] + lines['53']) * pct38);
  // "If you paid rent for at least six months in [the year] on your principal residence located in California": read here
  // as California residence for at least half the year.
  const rentOk = py.residentDays * 2 >= py.yearDays;
  lines['61'] = rentOk ? num(F['46']) : 0;
  if (num(F['46']) && !rentOk) notes.push('Renter\'s credit: you lived in California less than six months of the year, so the credit is not claimed (it needs at least six months of rent on a California principal residence).');
  // Lines 58-60: Schedule S (code 187), not prorated. Its line 2 is line 63 without it; its line 4 is line 32.
  const homeS: OtherStateCreditHome = { tax: Math.max(0, lines['42'] - lines['50'] - lines['55'] - lines['61']), income: lines['32'] };
  const osc = caOtherStateCredit(ctx, rules, homeS);
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['58'] = Math.min(osc.total, homeS.tax);
  lines['62'] = lines['50'] + lines['55'] + lines['58'] + lines['61'];
  lines['63'] = Math.max(0, lines['42'] - lines['62']);

  // ---- Other taxes: line 71 AMT (not figured), line 72 Behavioral Health Services Tax on line 35, line 73 other taxes.
  lines['71'] = 0;
  lines['72'] = lines['35'] > 1000000 ? dollars((lines['35'] - 1000000) * 0.01) : 0;
  lines['73'] = num(F['63']);
  lines['74'] = lines['63'] + lines['71'] + lines['72'] + lines['73'];
  // Payments: Form 540 lines 71-73 are Form 540NR lines 81-83.
  lines['81'] = num(F['71']);
  lines['82'] = num(F['72']);
  lines['83'] = num(F['73']);
  lines['91'] = num(F['91']);
  if (num(F['75']) || num(F['76']) || num(F['77'])) notes.push('California EITC, Young Child and Foster Youth tax credits (FTB 3514) are not figured for a part-year resident yet.');
  notes.unshift(`${nr ? 'Nonresident' : `Part-year resident (California ${py.label})`}: Form 540NR taxes your California taxable income (line 35, ${lines['35'].toLocaleString('en-US')}) at the rate on all your income (line 36), with exemption credits prorated by line 38.`);

  const credits: StateCredit[] = [];
  if (lines['50']) credits.push({ id: 'child_care', line: '50', label: 'Nonrefundable child and dependent care expenses credit (FTB 3506)', amount: lines['50'], refundable: false });
  if (lines['55']) credits.push({ id: 'special_credits', line: '55', label: 'Credits on lines 51-53 times the credit percentage', amount: lines['55'], refundable: false });
  if (lines['58']) credits.push({ id: 'other_states', line: '58', label: 'Other state tax credit (Schedule S, code 187)', amount: lines['58'], refundable: false });
  if (lines['61']) credits.push({ id: 'renters', line: '61', label: 'Nonrefundable renter\'s credit', amount: lines['61'], refundable: false });
  const otherTaxes: StateLine[] = [];
  if (lines['72']) otherTaxes.push({ line: '72', label: 'Behavioral Health Services Tax (1% of line 35 over $1,000,000)', amount: lines['72'] });
  if (lines['73']) otherTaxes.push({ line: '73', label: 'Other taxes and credit recapture', amount: lines['73'] });
  if (lines['91']) otherTaxes.push({ line: '91', label: 'Use tax', amount: lines['91'] });
  const payments = full.payments.map(p => ({ ...p, line: p.line === '71' ? '81' : p.line === '72' ? '82' : p.line === '73' ? '83' : p.line }));

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('13', 'Federal AGI'), step('17', 'Adjusted gross income from all sources'), step('18', 'Deductions (all sources)'),
    step('19', 'Total taxable income'), step('31', 'Tax on total taxable income'), step('32', 'California AGI (Schedule CA (540NR) column E)'),
    step('IV-4', 'California deductions (prorated)'), step('35', 'California taxable income'),
    step('37', 'California tax before exemption credits'), step('39', 'Prorated exemption credits'), step('42', 'California regular tax'),
    step('62', 'Total credits'), step('63', 'Tax after credits'), step('72', 'Behavioral Health Services Tax'), step('74', 'Total tax'),
    step('81', 'California income tax withheld'), step('82', 'Estimated and other payments'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'Form 540NR line 13: federal AGI', amount: F['13'] },
    stateIncome: lines['32'],
    deductions: lines['IV-4'],
    exemptions: 0,
    taxableIncome: lines['35'],
    taxBeforeCredits: lines['42'],
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: homeS.income, tax: homeS.tax },
  };
}

/** The residency split's line keys (src/state-rules/residency.ts ALLOCATION_LINES). */
const ALLOCATION_KEYS = ALLOCATION_LINES.map(l => l.key);

/**
 * Schedule CA (540) Part II, lines 1-30, from the federal Schedule A lines: no state income tax, SDI or sales tax
 * (line 5a column B), real estate and personal property taxes without the federal cap (line 5e column C), mortgage
 * interest on up to $1,000,000 of acquisition debt (line 8 column C), charity limited to 50% of federal AGI (lines
 * 11-12 column B), the miscellaneous deductions over 2% of AGI (lines 19-25), and the line 29 limitation.
 */
export function caItemized(ctx: StateContext, rules: CaYearRules, fedAgi: number, status: ReturnType<typeof caFilingStatus>): { total: number; lines: Record<string, number> } {
  const fed = ctx.federal.itemizedCalc;
  const A = fed.scheduleALines || {};
  const inp = ctx.input.itemizedDeductions || ({} as Record<string, unknown>);
  const mfs = status.code === '3';
  const L: Record<string, number> = {};
  L['4'] = dollars(pos(A['4'] ?? fed.allowableMedical));
  // Taxes: real estate (line 5b) and personal property (5c), uncapped; other taxes (line 6) without foreign income tax.
  L['5'] = dollars(pos(A['5b']) + pos(A['5c']));
  const forms = ((inp as { form1098s?: import('../types.js').Form1098[] }).form1098s || []).map(f => ({
    ...f,
    // California keeps the $1,000,000 limit for all acquisition debt (line 8 instructions): every qualified loan is
    // treated as debt of the pre-December 16, 2017 category.
    debtCategory: (f.debtCategory === 'not_home_acquisition' ? 'not_home_acquisition' : 'before_dec_16_2017') as 'not_home_acquisition' | 'before_dec_16_2017',
  }));
  const mort = computeHomeMortgageInterest(ctx.year, mfs, fedAgi, forms, pos((inp as { mortgageInterest?: number }).mortgageInterest));
  L['8'] = dollars(mort.line8a + mort.line8b + mort.line8d);
  L['9'] = dollars(pos(A['9']));
  // Charity: the federal deduction before the 2026 floor, limited to 50% of federal AGI.
  const charityFed = pos(fed.charityWorksheet?.deduction ?? A['14']);
  L['14'] = dollars(Math.min(charityFed, 0.5 * Math.max(0, fedAgi)));
  // Line 15: "California allows personal casualty and theft loss and disaster loss deductions": another Form 4684 with
  // California amounts, so a net qualified disaster loss moves here from line 16 and has the $100 and 10% reductions.
  L['15'] = dollars(personalCasualtyLossWithoutFederalLimits(ctx, fedAgi));
  // Line 16: "California law conforms with federal law" for impairment-related work expenses; California lottery losses and
  // the repayment of social security benefits come off (column B).
  const californiaGamblingLosses = dollars(gamblingLossesWithoutNinetyPercentLimit(ctx) - pos(panelSum(ctx, 'ca-other-adjustments', 'californiaLotteryLosses')));
  const federalOther = otherFederalItemizedDeductions(ctx);
  L['16'] = californiaGamblingLosses + dollars(federalOther.incomeProducingPropertyLoss + federalOther.impairmentRelatedWorkExpenses);
  L['18'] = L['4'] + L['5'] + L['8'] + L['9'] + L['14'] + L['15'] + L['16'];
  const misc = panelRows(ctx, 'ca-misc-deductions')[0] || {};
  L['22'] = dollars(pos(misc.employeeExpenses) + pos(misc.taxPreparation) + pos(misc.otherExpenses));
  L['24'] = dollars(Math.max(0, fedAgi) * 0.02);
  L['25'] = Math.max(0, L['22'] - L['24']);
  L['26'] = L['18'] + L['25'];
  L['28'] = L['26'];
  // Line 29: Itemized Deductions Worksheet when federal AGI is over the threshold.
  const thr = status.joint || status.code === '5' ? rules.agiLimit.joint : status.code === '4' ? rules.agiLimit.hoh : rules.agiLimit.single;
  L['29'] = L['28'];
  if (fedAgi > thr) {
    const w2 = L['4'] + L['9'] + L['15'] + dollars(gamblingLossesWithoutNinetyPercentLimit(ctx)); // medical, investment interest, casualty, gambling
    const w3 = L['28'] - w2;
    if (w3 > 0) {
      const w4 = dollars(w3 * 0.8);
      const w8 = dollars((dollars(fedAgi) - thr) * 0.06);
      L['29'] = L['28'] - Math.min(w4, w8);
    }
  }
  return { total: Math.max(0, L['29']), lines: L };
}

/** FTB 3514: CalEITC (line 20 / Form 540 line 75), YCTC (line 28 / line 76) and FYTC (line 39 / line 77). */
function caEarnedIncomeCredits(ctx: StateContext, rules: CaYearRules, fedAgi: number, status: ReturnType<typeof caFilingStatus>, form: Record<string, number>): { eitc: number; yctc: number; fytc: number; lines: Record<string, number>; notes: string[] } {
  const out = { eitc: 0, yctc: 0, fytc: 0, lines: {} as Record<string, number>, notes: [] as string[] };
  const t = rules.eitc;
  const facts = panelRows(ctx, 'ca-eitc-facts')[0] || {};
  if (!t) {
    return out;
  }
  const fed = ctx.federal;
  const year = ctx.year;
  // Part IV: wages subject to California withholding (W-2 box 16 of California lines), less IHSS / inmate amounts,
  // plus combat pay elected, plus business income (Worksheet 3: Schedule 1 lines 3 and 6, partnership SE earnings, less
  // the deductible part of SE tax).
  const caWages = (ctx.input.w2s || []).reduce((s, w) => s + (w.states || []).filter(st => (st.state || '').toUpperCase().trim() === 'CA').reduce((x, st) => x + num(st.stateWages), 0), 0);
  const s1 = fed.schedule1Lines || {};
  const k1Se = (ctx.input.otherIncome?.sources || []).filter(s => s.type === 'Schedule K-1').reduce((s, k) => s + num(k.partnershipSeEarnings), 0);
  const halfSe = pos(fed.otherTaxesCalc?.halfSelfEmploymentTaxDeduction);
  const business = r2(num(s1['3']) + num(s1['6']) + k1Se - halfSe);
  const l16 = caWages - pos(facts.ihssExcluded) - pos(facts.inmateOrNqdc);
  const earned = dollars(l16 + pos(facts.combatPayElected) + business);
  out.lines['3514-19'] = earned;
  // Qualifying children: the federal EIC qualifying children (California also accepts an ITIN), at most 3.
  const kidsAll = fed.dependentsCalc.people.filter(d => d.eicQualifyingChild);
  const kids = Math.min(3, kidsAll.length);
  // Worksheet 1: investment income.
  const inc = fed.incomeLines || {};
  const invest = pos(inc['2a']) + pos(inc['2b']) + pos(inc['3b']) + Math.max(0, num(inc['7']));
  const someoneUnder18 = (ctx.input.taxpayer?.dateOfBirth || '') > `${year - 18}-12-31`;
  const married = status.joint;
  const mfsBlocked = (status.code === '3') && !facts.separatedSpouseRule;
  let ok = fedAgi < t.agiBelow && invest <= t.investmentLimit && !mfsBlocked;
  if (kids === 0 && someoneUnder18) ok = false; // no qualifying child: 18 or older
  if (ok && earned > 0) {
    const l2 = caEitcLookup(earned, kids, t.table);
    let l6 = l2;
    if (dollars(fedAgi) !== earned && fedAgi >= t.agiLookupBelow[Math.min(2, kids)]) l6 = Math.min(l2, caEitcLookup(fedAgi, kids, t.table));
    out.eitc = earned < t.agiBelow ? l6 : 0;
  }
  out.lines['3514-20'] = out.eitc;
  void married;
  // YCTC: allowed the EITC (or would be with earned income of zero or less), a qualifying child under 6.
  const under6 = kidsAll.some(d => d.age !== null && d.age < 6);
  if (under6 && ok) {
    if (earned > 0 && out.eitc > 0) out.yctc = caYoungChildCredit(earned, t.yctc.max, t.yctc.threshold, t.yctc.perHundred);
    else if (earned <= 0) {
      const wagesAll = (ctx.input.w2s || []).reduce((s, w) => s + num(w.box1), 0);
      const netLoss = Math.max(0, -num(form['17']));
      if (wagesAll <= t.yctcLimit && netLoss <= t.yctcLimit) out.yctc = t.yctc.max;
    }
  }
  // FYTC: allowed the EITC, 18 to 25 at year end, in California foster care at 13 or older. Both spouses: twice the
  // credit and twice the reduction.
  const fy = (['taxpayer', 'spouse'] as PersonRole[]).filter(p => (p === 'taxpayer' || status.joint) && !!facts[p === 'taxpayer' ? 'fosterYouthTaxpayer' : 'fosterYouthSpouse'] && (() => {
    const dob = (p === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer)?.dateOfBirth || '';
    return /^\d{4}-\d{2}-\d{2}$/.test(dob) && dob <= `${year - 18}-12-31` && dob > `${year - 26}-12-31`;
  })());
  if (fy.length && out.eitc > 0) out.fytc = caYoungChildCredit(earned, t.yctc.max * fy.length, t.yctc.threshold, t.yctc.perHundred * fy.length);
  if (!ok && (kids > 0 || earned > 0) && fedAgi < t.agiBelow && invest > t.investmentLimit) out.notes.push(`CalEITC: investment income ($${dollars(invest)}) is over $${t.investmentLimit.toLocaleString('en-US')}.`);
  return out;
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ca-interest-facts', section: 'other-income', title: 'CA facts about interest and dividends',
    officialTitle: 'Schedule CA (540) Part I line 2',
    shortExplanation: 'California taxes interest on other states\' bonds and does not tax U.S. obligation interest. Enter the California part of a 1099-INT box 8 or 1099-DIV box 12, and dividends from U.S. obligations.',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add 1099 facts',
    fields: [
      { key: 'sourceId', label: '1099-INT or 1099-DIV (its number in the income list)', kind: 'number' },
      { key: 'californiaExempt', label: 'Part of box 8 (1099-INT) or box 12 (1099-DIV) from California bonds or qualifying funds', kind: 'money' },
      { key: 'usObligationDividends', label: '1099-DIV: dividends from U.S. obligations exempt in California (fund meeting the 50% rule)', kind: 'money' },
    ],
  },
  {
    key: 'ca-retirement-facts', section: 'other-income', title: 'CA military retirement exclusion',
    officialTitle: 'Schedule CA (540) Part I line 5 (2025 on)',
    shortExplanation: 'From 2025, up to $20,000 of uniformed services retirement pay and up to $20,000 of Survivor Benefit Plan annuity payments are excluded when federal AGI is not over $125,000 ($250,000 joint).',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add 1099-R facts',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'militaryRetirement', label: 'Retirement pay for service in the uniformed services', kind: 'check' },
      { key: 'survivorBenefitPlan', label: 'Department of Defense Survivor Benefit Plan annuity', kind: 'check' },
    ],
  },
  {
    key: 'ca-other-adjustments', section: 'adjustments', title: 'Other California adjustments',
    officialTitle: 'Schedule CA (540) Part I and Part II; Form 540 line 63',
    shortExplanation: 'Items California treats differently that the federal return does not show separately.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'californiaLottery', label: 'California lottery winnings included in federal income (not taxed)', kind: 'money' },
      { key: 'californiaLotteryLosses', label: 'California lottery losses included in federal gambling losses', kind: 'money' },
      { key: 'alimonyReceivedPost2018', label: 'Alimony received under an agreement from 2019-2025, not in federal income (leave blank if you entered the agreement under federal alimony received)', kind: 'money' },
      { key: 'otherSubtractions', label: 'Other Schedule CA subtractions (column B)', kind: 'money' },
      { key: 'alimonyPaidInOtherSubtractions', label: 'If you paid alimony under an agreement from 2019-2025: is it in those other subtractions?', kind: 'select', options: [['', 'Not answered'], ['no', 'No: subtract it'], ['yes', 'Yes']] },
      { key: 'otherAdditions', label: 'Other Schedule CA additions (column C)', kind: 'money' },
      { key: 'federalNolInOtherAdditions', label: 'If you deduct a federal net operating loss: is it in those other additions?', kind: 'select', options: [['', 'Not answered'], ['no', 'No: add it back'], ['yes', 'Yes']] },
      { key: 'californiaNetOperatingLossDeduction', label: 'Line 9b2: California net operating loss carryover deduction (form FTB 3805V)', kind: 'money' },
      { key: 'californiaDisasterLossDeduction', label: 'Line 9b1: California disaster loss carryover deduction (form FTB 3805V)', kind: 'money' },
      { key: 'californiaLossDeductionColumnE', label: 'Part-year or nonresident: the part of lines 9b1 and 9b2 allowed against California income (column E)', kind: 'money' },
      { key: 'otherTaxes', label: 'Line 63: other taxes and credit recapture (FTB 3805P, NQDC, recapture)', kind: 'money' },
      { key: 'noFullYearCoverage', label: 'Someone in the household did not have health coverage all year', kind: 'check' },
    ],
  },
  {
    key: 'ca-business-loss-limit', section: 'adjustments', title: 'California limit on business losses',
    officialTitle: 'Form FTB 3461; Schedule CA line 8p',
    shortExplanation: 'California limits business losses with its own form, figured from your federal return. Enter a loss carried from earlier years, and any business income California counts differently, for example a depreciation difference. That difference only sets this limit: enter it in the other Schedule CA additions or subtractions too. Part-year residents and nonresidents: enter the California (column E) amounts.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'priorYearExcessBusinessLossCarryover', label: 'Line 14b: excess business loss carried from last year (line 16 of last year\'s form FTB 3461)', kind: 'money' },
      { key: 'excessBusinessLossIncludedInPriorYearsIncome', label: 'Line 17: how much of it was added to your California income in earlier years (blank: all of it)', kind: 'money' },
      { key: 'californiaBusinessIncomeDifference', label: 'California business income less federal (minus when lower)', kind: 'signed' },
    ],
  },
  {
    key: 'ca-misc-deductions', section: 'itemized', title: 'CA miscellaneous itemized deductions',
    officialTitle: 'Schedule CA (540) Part II lines 19-21',
    shortExplanation: 'California still allows these deductions above 2% of federal AGI: unreimbursed employee expenses, tax preparation fees, and investment and other expenses.',
    ratingKey: 'itemized-medical', size: 'sm',
    fields: [
      { key: 'employeeExpenses', label: 'Line 19: unreimbursed employee expenses (federal Form 2106, California amounts)', kind: 'money' },
      { key: 'taxPreparation', label: 'Line 20: tax preparation fees', kind: 'money' },
      { key: 'otherExpenses', label: 'Line 21: investment, safe deposit box and other expenses', kind: 'money' },
    ],
  },
  {
    key: 'ca-deduction-choice', section: 'itemized', title: 'CA deduction choice',
    officialTitle: 'Form 540 line 18',
    shortExplanation: 'Married filing separately: if your spouse itemizes, you must itemize too, even when the standard deduction is larger.',
    ratingKey: 'itemized-charity', size: 'sm',
    fields: [{ key: 'spouseItemizes', label: 'Married filing separately and my spouse itemizes', kind: 'check' }],
  },
  {
    key: 'ca-care-facts', section: 'credits', title: 'CA child and dependent care facts',
    officialTitle: 'FTB 3506',
    shortExplanation: 'California allows the credit only for care provided in California and only when federal AGI is $100,000 or less. Enter any expenses (on your federal Form 2441) for care given outside California.',
    ratingKey: 'credits-children', size: 'sm',
    fields: [{ key: 'careOutsideCa', label: 'Qualified expenses for care provided outside California', kind: 'money' }],
  },
  {
    key: 'ca-credit-facts', section: 'credits', title: 'CA household credits',
    officialTitle: 'Form 540 lines 43-44: credit codes 163, 170, 173',
    shortExplanation: 'Facts for the joint custody head of household, dependent parent and senior head of household credits.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'jointCustodyHoh', label: 'Code 170: unmarried (or MFS living apart all year), paid over half the home costs, child lived with me 146-219 days under a custody decree or agreement', kind: 'check' },
      { key: 'dependentParent', label: 'Code 173: married filing separately, spouse not in my home the last 6 months, paid over half the costs of my dependent parent\'s home', kind: 'check' },
      { key: 'seniorHohQualifyingDied', label: 'Code 163: I was head of household in one of the two prior years for a qualifying person who died in that year', kind: 'check' },
    ],
  },
  {
    key: 'ca-renters-credit', section: 'credits', title: 'CA nonrefundable renter\'s credit',
    officialTitle: 'Form 540 line 46 • Renter\'s Credit Qualification Record',
    shortExplanation: 'For California residents who paid rent for at least half the year on their principal residence in California.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'paidRent', label: 'I paid rent for at least half the year on my principal residence in California', kind: 'check' },
      { key: 'livedWithClaimant', label: 'Someone can claim me as a dependent and I lived in their home over half the year', kind: 'check' },
      { key: 'exemptProperty', label: 'The property was exempt from property tax (most dorms, barracks, government housing)', kind: 'check' },
      { key: 'homeownersExemption', label: 'I (or my spouse living with me) claimed the homeowner\'s property tax exemption this year', kind: 'check' },
      { key: 'claimFullMfs', label: 'Married filing separately, same rental, and I claim the full $120 (my spouse claims none)', kind: 'check' },
    ],
  },
  {
    key: 'ca-eitc-facts', section: 'credits', title: 'CA earned income credits facts',
    officialTitle: 'FTB 3514 (CalEITC, YCTC, FYTC)',
    shortExplanation: 'Facts FTB 3514 asks for that the federal return does not hold. Qualifying children come from your dependents.',
    ratingKey: 'credits-children', size: 'lg',
    fields: [
      { key: 'ihssExcluded', label: 'Line 14: nontaxable Medicaid waiver / IHSS payments you elect to exclude', kind: 'money' },
      { key: 'inmateOrNqdc', label: 'Line 15: inmate wages, or nonqualified deferred compensation / 457 pension in box 16', kind: 'money' },
      { key: 'combatPayElected', label: 'Line 17: nontaxable combat pay you elect to include', kind: 'money' },
      { key: 'separatedSpouseRule', label: 'Married filing separately: a qualifying child lived with me over half the year and we lived apart the last 6 months (or are legally separated)', kind: 'check' },
      { key: 'fosterYouthTaxpayer', label: 'FYTC: I was in California foster care at age 13 or older', kind: 'check' },
      { key: 'fosterYouthSpouse', label: 'FYTC: my spouse was in California foster care at age 13 or older', kind: 'check' },
    ],
  },
  {
    key: 'ca-other-credits', section: 'credits', title: 'Other CA credits',
    officialTitle: 'Form 540 lines 43-45 • Schedule P (540) Part III',
    shortExplanation: 'Other credits with their own FTB form (for example the child adoption costs credit or a credit carryover), as figured on that form.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [{ key: 'nonrefundable', label: 'Total of other nonrefundable credits', kind: 'money' }],
  },
  {
    ...paymentsPanel('CA'),
    title: 'CA estimated and other payments',
    officialTitle: 'Form 540 lines 72, 73 and 98',
    fields: [
      ...(paymentsPanel('CA').fields || []),
      { key: 'form592b593', label: 'Line 73: withholding on Forms 592-B and 593', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 98: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
  {
    key: 'ca-use-tax', section: 'credits', title: 'CA use tax',
    officialTitle: 'Form 540 line 91 • Use Tax Worksheet',
    shortExplanation: 'Use tax on purchases from out-of-state sellers that did not charge California tax.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'purchases', label: 'Purchases subject to use tax', kind: 'money' },
      { key: 'ratePercent', label: 'Your sales and use tax rate, percent (CDTFA, by city or county)', kind: 'number' },
      { key: 'otherStateTax', label: 'Sales or use tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    key: 'ca-contributions', section: 'credits', title: 'CA voluntary contributions',
    officialTitle: 'Form 540 lines 400-449 and 110',
    shortExplanation: 'Contributions to California funds; each comes out of your refund or adds to the amount you owe.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add contribution',
    fields: [
      { key: 'code', label: 'Fund code (400-449)', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
];

/**
 * The California Earned Income Tax Credit Table (FTB 3514 booklet, "EITC Table"), every printed cell: the credit for
 * each $50 row of the amount looked up ($1-$50, $51-$100, ...), for 0, 1, 2 and 3 or more qualifying children. Rows
 * after the last printed one are zero. Generated from the 2024 and 2025 booklets.
 */
const CALEITC_TABLE: Record<2024 | 2025, number[][]> = {
  2024: [
    [2,5,8,11,15,18,21,24,28,31,34,37,41,44,47,50,54,57,60,63,67,70,73,76,80,83,86,89,93,96,99,102,106,109,112,115,119,122,125,128,132,135,138,141,145,148,151,154,158,161,164,167,171,174,177,180,184,187,190,193,197,200,203,206,210,213,216,219,223,226,229,232,236,239,242,246,249,252,255,259,262,265,268,272,275,278,281,285,288,291,294,291,288,284,281,278,275,271,268,265,262,258,255,252,249,245,245,244,244,243,243,243,242,242,241,241,240,240,239,239,238,238,238,237,237,236,236,235,235,234,234,233,233,232,232,232,231,231,230,230,229,229,228,228,227,227,226,226,226,225,225,224,224,223,223,222,222,221,221,221,220,220,219,219,218,218,217,217,216,216,215,215,215,214,214,213,213,212,212,211,211,210,210,210,209,209,208,208,207,207,206,206,205,205,204,204,204,203,203,202,202,201,201,200,200,199,199,198,198,198,197,197,196,196,195,195,194,194,193,193,193,192,192,191,191,190,190,189,189,188,188,187,187,187,186,186,185,185,184,184,183,183,182,182,182,181,181,180,180,179,179,178,178,177,177,176,176,176,175,175,174,174,173,173,172,172,171,171,170,170,170,169,169,168,168,167,167,166,166,165,165,165,164,164,163,163,162,162,161,161,160,160,159,159,159,158,158,157,157,156,156,155,155,154,154,154,153,153,152,152,151,151,150,150,149,149,148,148,148,147,147,146,146,145,145,144,144,143,143,142,142,142,141,141,140,140,139,139,138,138,137,137,137,136,136,135,135,134,134,133,133,132,132,131,131,131,130,130,129,129,128,128,127,127,126,126,126,125,125,124,124,123,123,122,122,121,121,120,120,120,119,119,118,118,117,117,116,116,115,115,114,114,114,113,113,112,112,111,111,110,110,109,109,109,108,108,107,107,106,106,105,105,104,104,103,103,103,102,102,101,101,100,100,99,99,98,98,98,97,97,96,96,95,95,94,94,93,93,92,92,92,91,91,90,90,89,89,88,88,87,87,86,86,86,85,85,84,84,83,83,82,82,81,81,81,80,80,79,79,78,78,77,77,76,76,75,75,75,74,74,73,73,72,72,71,71,70,70,70,69,69,68,68,67,67,66,66,65,65,64,64,64,63,63,62,62,61,61,60,60,59,59,58,58,58,57,57,56,56,55,55,54,54,53,53,53,52,52,51,51,50,50,49,49,48,48,47,47,47,46,46,45,45,44,44,43,43,42,42,42,41,41,40,40,39,39,38,38,37,37,36,36,36,35,35,34,34,33,33,32,32,31,31,30,30,30,29,29,28,28,27,27,26,26,25,25,25,24,24,23,23,22,22,21,21,20,20,19,19,19,18,18,17,17,16,16,15,15,14,14,14,13,13,12,12,11,11,10,10,9,9,8,8,8,7,7,6,6,5,5,4,4,3,3,2,2,2,1,1],
    [7,22,36,51,65,80,94,109,123,137,152,166,181,195,210,224,239,253,267,282,296,311,325,340,354,369,383,398,412,426,441,455,470,484,499,513,528,542,556,571,585,600,614,629,643,658,672,687,701,715,730,744,759,773,788,802,817,831,845,860,874,889,903,918,932,947,961,976,990,1004,1019,1033,1048,1062,1077,1091,1106,1120,1134,1149,1163,1178,1192,1207,1221,1236,1250,1265,1279,1293,1308,1322,1337,1351,1366,1380,1395,1409,1423,1438,1452,1467,1481,1496,1510,1525,1539,1554,1568,1582,1597,1611,1626,1640,1655,1669,1684,1698,1712,1727,1741,1756,1770,1785,1799,1814,1828,1843,1857,1871,1886,1900,1915,1929,1944,1958,1954,1940,1925,1911,1897,1882,1868,1853,1839,1824,1810,1795,1781,1767,1752,1738,1723,1709,1694,1680,1665,1651,1636,1622,1608,1593,1579,1564,1550,1535,1521,1506,1492,1478,1463,1449,1434,1420,1405,1391,1376,1362,1347,1333,1319,1304,1290,1275,1261,1246,1232,1217,1203,1189,1174,1160,1145,1131,1116,1102,1087,1073,1058,1044,1030,1015,1001,986,972,957,943,928,914,900,885,871,856,842,827,813,798,784,769,755,741,726,712,697,683,668,654,639,625,616,614,613,611,610,608,607,605,604,602,601,599,598,596,595,593,592,590,589,587,586,584,583,581,580,578,577,575,574,572,571,569,567,566,564,563,561,560,558,557,555,554,552,551,549,548,546,545,543,542,540,539,537,536,534,533,531,530,528,527,525,524,522,521,519,518,516,515,513,512,510,509,507,506,504,503,501,500,498,497,495,494,492,491,489,488,486,485,483,482,480,479,477,476,474,473,471,470,468,467,465,464,462,461,459,458,456,455,453,452,450,449,447,446,444,443,441,440,438,437,435,434,432,431,429,428,426,425,423,422,420,419,417,416,414,413,411,410,408,407,405,404,402,400,399,397,396,394,393,391,390,388,387,385,384,382,381,379,378,376,375,373,372,370,369,367,366,364,363,361,360,358,357,355,354,352,351,349,348,346,345,343,342,340,339,337,336,334,333,331,330,328,327,325,324,322,321,319,318,316,315,313,312,310,309,307,306,304,303,301,300,298,297,295,294,292,291,289,288,286,285,283,282,280,279,277,276,274,273,271,270,268,267,265,264,262,261,259,258,256,255,253,252,250,249,247,246,244,243,241,240,238,237,235,233,232,230,229,227,226,224,223,221,220,218,217,215,214,212,211,209,208,206,205,203,202,200,199,197,196,194,193,191,190,188,187,185,184,182,181,179,178,176,175,173,172,170,169,167,166,164,163,161,160,158,157,155,154,152,151,149,148,146,145,143,142,140,139,137,136,134,133,131,130,128,127,125,124,122,121,119,118,116,115,113,112,110,109,107,106,104,103,101,100,98,97,95,94,92,91,89,88,86,85,83,82,80,79,77,76,74,73,71,70,68,66,65,63,62,60,59,57,56,54,53,51,50,48,47,45,44,42,41,39,38,36,35,33,32,30,29,27,26,24,23,21,20,18,17,15,14,12,11,9,8,6,5,3,2,1],
    [9,26,43,60,77,94,111,128,145,162,179,196,213,230,247,264,281,298,315,332,349,366,383,400,417,434,451,468,485,502,519,536,553,570,587,604,621,638,655,672,689,706,723,740,757,774,791,808,825,842,859,876,893,910,927,944,961,978,995,1012,1029,1046,1063,1080,1097,1114,1131,1148,1165,1182,1199,1216,1233,1250,1267,1284,1301,1318,1335,1352,1369,1386,1403,1420,1437,1454,1471,1488,1505,1522,1539,1556,1573,1590,1607,1624,1641,1658,1675,1692,1709,1726,1743,1760,1777,1794,1811,1828,1845,1862,1879,1896,1913,1930,1947,1964,1981,1998,2015,2032,2049,2066,2083,2100,2117,2134,2151,2168,2185,2202,2219,2236,2253,2270,2287,2304,2321,2338,2355,2372,2389,2406,2423,2440,2457,2474,2491,2508,2525,2542,2559,2576,2593,2610,2627,2644,2661,2678,2695,2712,2729,2746,2763,2780,2797,2814,2831,2848,2865,2882,2899,2916,2933,2950,2967,2984,3001,3018,3035,3052,3069,3086,3103,3120,3137,3154,3171,3188,3205,3222,3239,3229,3212,3195,3178,3161,3144,3127,3110,3093,3076,3059,3042,3025,3008,2991,2974,2957,2940,2923,2906,2889,2872,2855,2838,2821,2804,2787,2770,2753,2736,2719,2702,2685,2668,2651,2634,2617,2600,2583,2566,2549,2532,2515,2498,2481,2464,2447,2430,2413,2396,2379,2362,2345,2328,2311,2294,2277,2260,2243,2226,2209,2192,2175,2158,2141,2124,2107,2090,2073,2056,2039,2022,2005,1988,1971,1954,1937,1920,1903,1886,1869,1852,1835,1818,1801,1784,1767,1750,1733,1716,1699,1682,1665,1648,1631,1614,1597,1580,1563,1546,1529,1512,1495,1478,1461,1444,1427,1410,1393,1376,1359,1342,1325,1308,1291,1274,1257,1240,1223,1206,1189,1172,1155,1138,1121,1104,1087,1070,1053,1036,1019,1002,985,968,951,934,917,900,883,866,849,832,815,798,781,764,747,730,713,696,679,662,645,628,616,614,611,609,607,605,603,601,599,597,595,593,590,588,586,584,582,580,578,576,574,572,569,567,565,563,561,559,557,555,553,551,548,546,544,542,540,538,536,534,532,530,527,525,523,521,519,517,515,513,511,509,506,504,502,500,498,496,494,492,490,488,485,483,481,479,477,475,473,471,469,467,464,462,460,458,456,454,452,450,448,446,443,441,439,437,435,433,431,429,427,425,422,420,418,416,414,412,410,408,406,404,401,399,397,395,393,391,389,387,385,383,380,378,376,374,372,370,368,366,364,362,359,357,355,353,351,349,347,345,343,341,338,336,334,332,330,328,326,324,322,320,317,315,313,311,309,307,305,303,301,299,296,294,292,290,288,286,284,282,280,278,275,273,271,269,267,265,263,261,259,257,254,252,250,248,246,244,242,240,238,236,233,231,229,227,225,223,221,219,217,215,213,210,208,206,204,202,200,198,196,194,192,189,187,185,183,181,179,177,175,173,171,168,166,164,162,160,158,156,154,152,150,147,145,143,141,139,137,135,133,131,129,126,124,122,120,118,116,114,112,110,108,105,103,101,99,97,95,93,91,89,87,84,82,80,78,76,74,72,70,68,66,63,61,59,57,55,53,51,49,47,45,42,40,38,36,34,32,30,28,26,24,21,19,17,15,13,11,9,7,5,3,1],
    [10,29,48,67,86,105,125,144,163,182,201,220,239,258,278,297,316,335,354,373,392,411,431,450,469,488,507,526,545,564,584,603,622,641,660,679,698,717,737,756,775,794,813,832,851,870,890,909,928,947,966,985,1004,1023,1043,1062,1081,1100,1119,1138,1157,1176,1196,1215,1234,1253,1272,1291,1310,1329,1349,1368,1387,1406,1425,1444,1463,1482,1502,1521,1540,1559,1578,1597,1616,1635,1655,1674,1693,1712,1731,1750,1769,1788,1808,1827,1846,1865,1884,1903,1922,1941,1961,1980,1999,2018,2037,2056,2075,2094,2114,2133,2152,2171,2190,2209,2228,2247,2267,2286,2305,2324,2343,2362,2381,2400,2420,2439,2458,2477,2496,2515,2534,2553,2573,2592,2611,2630,2649,2668,2687,2706,2726,2745,2764,2783,2802,2821,2840,2859,2879,2898,2917,2936,2955,2974,2993,3012,3032,3051,3070,3089,3108,3127,3146,3165,3185,3204,3223,3242,3261,3280,3299,3318,3338,3357,3376,3395,3414,3433,3452,3471,3491,3510,3529,3548,3567,3586,3605,3624,3644,3633,3614,3595,3576,3557,3538,3518,3499,3480,3461,3442,3423,3404,3385,3365,3346,3327,3308,3289,3270,3251,3232,3212,3193,3174,3155,3136,3117,3098,3079,3059,3040,3021,3002,2983,2964,2945,2926,2906,2887,2868,2849,2830,2811,2792,2773,2753,2734,2715,2696,2677,2658,2639,2620,2600,2581,2562,2543,2524,2505,2486,2467,2447,2428,2409,2390,2371,2352,2333,2314,2294,2275,2256,2237,2218,2199,2180,2161,2141,2122,2103,2084,2065,2046,2027,2008,1988,1969,1950,1931,1912,1893,1874,1855,1835,1816,1797,1778,1759,1740,1721,1702,1682,1663,1644,1625,1606,1587,1568,1549,1529,1510,1491,1472,1453,1434,1415,1396,1376,1357,1338,1319,1300,1281,1262,1243,1223,1204,1185,1166,1147,1128,1109,1090,1070,1051,1032,1013,994,975,956,937,917,898,879,860,841,822,803,784,764,745,726,707,688,669,650,631,615,613,611,609,607,605,603,601,598,596,594,592,590,588,586,584,581,579,577,575,573,571,569,567,564,562,560,558,556,554,552,549,547,545,543,541,539,537,535,532,530,528,526,524,522,520,518,515,513,511,509,507,505,503,500,498,496,494,492,490,488,486,483,481,479,477,475,473,471,469,466,464,462,460,458,456,454,452,449,447,445,443,441,439,437,434,432,430,428,426,424,422,420,417,415,413,411,409,407,405,403,400,398,396,394,392,390,388,386,383,381,379,377,375,373,371,368,366,364,362,360,358,356,354,351,349,347,345,343,341,339,337,334,332,330,328,326,324,322,320,317,315,313,311,309,307,305,302,300,298,296,294,292,290,288,285,283,281,279,277,275,273,271,268,266,264,262,260,258,256,254,251,249,247,245,243,241,239,236,234,232,230,228,226,224,222,219,217,215,213,211,209,207,205,202,200,198,196,194,192,190,187,185,183,181,179,177,175,173,170,168,166,164,162,160,158,156,153,151,149,147,145,143,141,139,136,134,132,130,128,126,124,121,119,117,115,113,111,109,107,104,102,100,98,96,94,92,90,87,85,83,81,79,77,75,73,70,68,66,64,62,60,58,55,53,51,49,47,45,43,41,38,36,34,32,30,28,26,24,21,19,17,15,13,11,9,7,4,2,1],
  ],
  2025: [
    [2,5,8,11,15,18,21,24,28,31,34,37,41,44,47,50,54,57,60,63,67,70,73,76,80,83,86,89,93,96,99,102,106,109,112,115,119,122,125,128,132,135,138,141,145,148,151,154,158,161,164,167,171,174,177,180,184,187,190,193,197,200,203,206,210,213,216,219,223,226,229,232,236,239,242,246,249,252,255,259,262,265,268,272,275,278,281,285,288,291,294,298,301,302,299,296,292,289,286,283,279,276,273,270,266,263,260,257,253,252,252,251,251,250,250,250,249,249,248,248,247,247,246,246,245,245,244,244,244,243,243,242,242,241,241,240,240,239,239,239,238,238,237,237,236,236,235,235,234,234,233,233,233,232,232,231,231,230,230,229,229,228,228,228,227,227,226,226,225,225,224,224,223,223,222,222,222,221,221,220,220,219,219,218,218,217,217,216,216,216,215,215,214,214,213,213,212,212,211,211,211,210,210,209,209,208,208,207,207,206,206,205,205,205,204,204,203,203,202,202,201,201,200,200,200,199,199,198,198,197,197,196,196,195,195,194,194,194,193,193,192,192,191,191,190,190,189,189,188,188,188,187,187,186,186,185,185,184,184,183,183,183,182,182,181,181,180,180,179,179,178,178,177,177,177,176,176,175,175,174,174,173,173,172,172,172,171,171,170,170,169,169,168,168,167,167,166,166,166,165,165,164,164,163,163,162,162,161,161,160,160,160,159,159,158,158,157,157,156,156,155,155,155,154,154,153,153,152,152,151,151,150,150,149,149,149,148,148,147,147,146,146,145,145,144,144,144,143,143,142,142,141,141,140,140,139,139,138,138,138,137,137,136,136,135,135,134,134,133,133,132,132,132,131,131,130,130,129,129,128,128,127,127,127,126,126,125,125,124,124,123,123,122,122,121,121,121,120,120,119,119,118,118,117,117,116,116,116,115,115,114,114,113,113,112,112,111,111,110,110,110,109,109,108,108,107,107,106,106,105,105,104,104,104,103,103,102,102,101,101,100,100,99,99,99,98,98,97,97,96,96,95,95,94,94,93,93,93,92,92,91,91,90,90,89,89,88,88,88,87,87,86,86,85,85,84,84,83,83,82,82,82,81,81,80,80,79,79,78,78,77,77,76,76,76,75,75,74,74,73,73,72,72,71,71,71,70,70,69,69,68,68,67,67,66,66,65,65,65,64,64,63,63,62,62,61,61,60,60,60,59,59,58,58,57,57,56,56,55,55,54,54,54,53,53,52,52,51,51,50,50,49,49,48,48,48,47,47,46,46,45,45,44,44,43,43,43,42,42,41,41,40,40,39,39,38,38,37,37,37,36,36,35,35,34,34,33,33,32,32,32,31,31,30,30,29,29,28,28,27,27,26,26,26,25,25,24,24,23,23,22,22,21,21,20,20,20,19,19,18,18,17,17,16,16,15,15,15,14,14,13,13,12,12,11,11,10,10,9,9,9,8,8,7,7,6,6,5,5,4,4,4,3,3,2,2,1,1],
    [7,22,36,51,65,80,94,109,123,137,152,166,181,195,210,224,239,253,267,282,296,311,325,340,354,369,383,398,412,426,441,455,470,484,499,513,528,542,556,571,585,600,614,629,643,658,672,687,701,715,730,744,759,773,788,802,817,831,845,860,874,889,903,918,932,947,961,976,990,1004,1019,1033,1048,1062,1077,1091,1106,1120,1134,1149,1163,1178,1192,1207,1221,1236,1250,1265,1279,1293,1308,1322,1337,1351,1366,1380,1395,1409,1423,1438,1452,1467,1481,1496,1510,1525,1539,1554,1568,1582,1597,1611,1626,1640,1655,1669,1684,1698,1712,1727,1741,1756,1770,1785,1799,1814,1828,1843,1857,1871,1886,1900,1915,1929,1944,1958,1973,1987,2001,2016,2014,2000,1986,1971,1957,1942,1928,1913,1899,1884,1870,1856,1841,1827,1812,1798,1783,1769,1754,1740,1725,1711,1697,1682,1668,1653,1639,1624,1610,1595,1581,1567,1552,1538,1523,1509,1494,1480,1465,1451,1436,1422,1408,1393,1379,1364,1350,1335,1321,1306,1292,1278,1263,1249,1234,1220,1205,1191,1176,1162,1147,1133,1119,1104,1090,1075,1061,1046,1032,1017,1003,989,974,960,945,931,916,902,887,873,858,844,830,815,801,786,772,757,743,728,714,700,685,671,656,642,634,632,631,629,628,626,625,623,622,620,619,617,616,614,613,611,610,608,607,605,604,602,601,599,598,596,595,593,592,590,589,587,586,584,583,581,580,578,577,575,574,572,571,569,568,566,565,563,562,560,559,557,556,554,553,551,550,548,547,545,544,542,541,539,538,536,535,533,532,530,529,527,526,524,523,521,520,518,517,515,514,512,511,509,508,506,505,503,502,500,499,497,496,494,493,491,490,488,487,485,484,482,481,479,477,476,474,473,471,470,468,467,465,464,462,461,459,458,456,455,453,452,450,449,447,446,444,443,441,440,438,437,435,434,432,431,429,428,426,425,423,422,420,419,417,416,414,413,411,410,408,407,405,404,402,401,399,398,396,395,393,392,390,389,387,386,384,383,381,380,378,377,375,374,372,371,369,368,366,365,363,362,360,359,357,356,354,353,351,350,348,347,345,344,342,341,339,338,336,335,333,332,330,329,327,326,324,323,321,320,318,317,315,314,312,310,309,307,306,304,303,301,300,298,297,295,294,292,291,289,288,286,285,283,282,280,279,277,276,274,273,271,270,268,267,265,264,262,261,259,258,256,255,253,252,250,249,247,246,244,243,241,240,238,237,235,234,232,231,229,228,226,225,223,222,220,219,217,216,214,213,211,210,208,207,205,204,202,201,199,198,196,195,193,192,190,189,187,186,184,183,181,180,178,177,175,174,172,171,169,168,166,165,163,162,160,159,157,156,154,153,151,150,148,147,145,143,142,140,139,137,136,134,133,131,130,128,127,125,124,122,121,119,118,116,115,113,112,110,109,107,106,104,103,101,100,98,97,95,94,92,91,89,88,86,85,83,82,80,79,77,76,74,73,71,70,68,67,65,64,62,61,59,58,56,55,53,52,50,49,47,46,44,43,41,40,38,37,35,34,32,31,29,28,26,25,23,22,20,19,17,16,14,13,11,10,8,7,5,4,2,1],
    [9,26,43,60,77,94,111,128,145,162,179,196,213,230,247,264,281,298,315,332,349,366,383,400,417,434,451,468,485,502,519,536,553,570,587,604,621,638,655,672,689,706,723,740,757,774,791,808,825,842,859,876,893,910,927,944,961,978,995,1012,1029,1046,1063,1080,1097,1114,1131,1148,1165,1182,1199,1216,1233,1250,1267,1284,1301,1318,1335,1352,1369,1386,1403,1420,1437,1454,1471,1488,1505,1522,1539,1556,1573,1590,1607,1624,1641,1658,1675,1692,1709,1726,1743,1760,1777,1794,1811,1828,1845,1862,1879,1896,1913,1930,1947,1964,1981,1998,2015,2032,2049,2066,2083,2100,2117,2134,2151,2168,2185,2202,2219,2236,2253,2270,2287,2304,2321,2338,2355,2372,2389,2406,2423,2440,2457,2474,2491,2508,2525,2542,2559,2576,2593,2610,2627,2644,2661,2678,2695,2712,2729,2746,2763,2780,2797,2814,2831,2848,2865,2882,2899,2916,2933,2950,2967,2984,3001,3018,3035,3052,3069,3086,3103,3120,3137,3154,3171,3188,3205,3222,3239,3256,3273,3290,3307,3324,3339,3322,3305,3288,3271,3254,3237,3220,3203,3186,3169,3152,3135,3118,3101,3084,3067,3050,3033,3016,2999,2982,2965,2948,2931,2914,2897,2880,2863,2846,2829,2812,2795,2778,2761,2744,2727,2710,2693,2676,2659,2642,2625,2608,2591,2574,2557,2540,2523,2506,2489,2472,2455,2438,2421,2404,2387,2370,2353,2336,2319,2302,2285,2268,2251,2234,2217,2200,2183,2166,2149,2132,2115,2098,2081,2064,2047,2030,2013,1996,1979,1962,1945,1928,1911,1894,1877,1860,1843,1826,1809,1792,1775,1758,1741,1724,1707,1690,1673,1656,1639,1622,1605,1588,1571,1554,1537,1520,1503,1486,1469,1452,1435,1418,1401,1384,1367,1350,1333,1316,1299,1282,1265,1248,1231,1214,1197,1180,1163,1146,1129,1112,1095,1078,1061,1044,1027,1010,993,976,959,942,925,908,891,874,857,840,823,806,789,772,755,738,721,704,687,670,653,636,633,631,629,626,624,622,620,618,616,614,612,610,608,605,603,601,599,597,595,593,591,589,587,584,582,580,578,576,574,572,570,568,566,563,561,559,557,555,553,551,549,547,545,542,540,538,536,534,532,530,528,526,524,521,519,517,515,513,511,509,507,505,503,500,498,496,494,492,490,488,486,484,482,479,477,475,473,471,469,467,465,463,461,458,456,454,452,450,448,446,444,442,440,438,435,433,431,429,427,425,423,421,419,417,414,412,410,408,406,404,402,400,398,396,393,391,389,387,385,383,381,379,377,375,372,370,368,366,364,362,360,358,356,354,351,349,347,345,343,341,339,337,335,333,330,328,326,324,322,320,318,316,314,312,309,307,305,303,301,299,297,295,293,291,288,286,284,282,280,278,276,274,272,270,267,265,263,261,259,257,255,253,251,249,246,244,242,240,238,236,234,232,230,228,225,223,221,219,217,215,213,211,209,207,204,202,200,198,196,194,192,190,188,186,183,181,179,177,175,173,171,169,167,165,162,160,158,156,154,152,150,148,146,144,141,139,137,135,133,131,129,127,125,123,120,118,116,114,112,110,108,106,104,102,99,97,95,93,91,89,87,85,83,81,78,76,74,72,70,68,66,64,62,60,57,55,53,51,49,47,45,43,41,39,36,34,32,30,28,26,24,22,20,18,16,13,11,9,7,5,3,1],
    [10,29,48,67,86,105,125,144,163,182,201,220,239,258,278,297,316,335,354,373,392,411,431,450,469,488,507,526,545,564,584,603,622,641,660,679,698,717,737,756,775,794,813,832,851,870,890,909,928,947,966,985,1004,1023,1043,1062,1081,1100,1119,1138,1157,1176,1196,1215,1234,1253,1272,1291,1310,1329,1349,1368,1387,1406,1425,1444,1463,1482,1502,1521,1540,1559,1578,1597,1616,1635,1655,1674,1693,1712,1731,1750,1769,1788,1808,1827,1846,1865,1884,1903,1922,1941,1961,1980,1999,2018,2037,2056,2075,2094,2114,2133,2152,2171,2190,2209,2228,2247,2267,2286,2305,2324,2343,2362,2381,2400,2420,2439,2458,2477,2496,2515,2534,2553,2573,2592,2611,2630,2649,2668,2687,2706,2726,2745,2764,2783,2802,2821,2840,2859,2879,2898,2917,2936,2955,2974,2993,3012,3032,3051,3070,3089,3108,3127,3146,3165,3185,3204,3223,3242,3261,3280,3299,3318,3338,3357,3376,3395,3414,3433,3452,3471,3491,3510,3529,3548,3567,3586,3605,3624,3644,3663,3682,3701,3720,3739,3756,3737,3718,3699,3680,3661,3642,3622,3603,3584,3565,3546,3527,3508,3489,3469,3450,3431,3412,3393,3374,3355,3336,3316,3297,3278,3259,3240,3221,3202,3183,3163,3144,3125,3106,3087,3068,3049,3030,3010,2991,2972,2953,2934,2915,2896,2877,2857,2838,2819,2800,2781,2762,2743,2724,2704,2685,2666,2647,2628,2609,2590,2571,2551,2532,2513,2494,2475,2456,2437,2418,2398,2379,2360,2341,2322,2303,2284,2265,2245,2226,2207,2188,2169,2150,2131,2112,2092,2073,2054,2035,2016,1997,1978,1959,1939,1920,1901,1882,1863,1844,1825,1806,1786,1767,1748,1729,1710,1691,1672,1653,1633,1614,1595,1576,1557,1538,1519,1500,1480,1461,1442,1423,1404,1385,1366,1347,1327,1308,1289,1270,1251,1232,1213,1194,1174,1155,1136,1117,1098,1079,1060,1041,1021,1002,983,964,945,926,907,888,868,849,830,811,792,773,754,735,715,696,677,658,639,633,631,629,626,624,622,620,618,616,614,612,609,607,605,603,601,599,597,595,592,590,588,586,584,582,580,577,575,573,571,569,567,565,563,560,558,556,554,552,550,548,546,543,541,539,537,535,533,531,529,526,524,522,520,518,516,514,511,509,507,505,503,501,499,497,494,492,490,488,486,484,482,480,477,475,473,471,469,467,465,463,460,458,456,454,452,450,448,445,443,441,439,437,435,433,431,428,426,424,422,420,418,416,414,411,409,407,405,403,401,399,397,394,392,390,388,386,384,382,379,377,375,373,371,369,367,365,362,360,358,356,354,352,350,348,345,343,341,339,337,335,333,330,328,326,324,322,320,318,316,313,311,309,307,305,303,301,299,296,294,292,290,288,286,284,282,279,277,275,273,271,269,267,264,262,260,258,256,254,252,250,247,245,243,241,239,237,235,233,230,228,226,224,222,220,218,216,213,211,209,207,205,203,201,198,196,194,192,190,188,186,184,181,179,177,175,173,171,169,167,164,162,160,158,156,154,152,150,147,145,143,141,139,137,135,132,130,128,126,124,122,120,118,115,113,111,109,107,105,103,101,98,96,94,92,90,88,86,84,81,79,77,75,73,71,69,66,64,62,60,58,56,54,52,49,47,45,43,41,39,37,35,32,30,28,26,24,22,20,17,15,13,11,9,7,5,3,1],
  ],
};

CA_RULES[2024]!.eitc!.table = CALEITC_TABLE[2024];
CA_RULES[2025]!.eitc!.table = CALEITC_TABLE[2025];

export const CA: StateModule<CaYearRules> = {
  code: 'CA',
  name: 'California',
  forms: { resident: 'FTB Form 540', nonresident: 'FTB Form 540NR' },
  years: CA_RULES,
  computeResident: computeCa,
  // WP-M1: Form 540NR for a part-year resident.
  partYear: { method: 'income_ratio', form: 'FTB Form 540NR (part-year resident)', compute: computeCaPartYear },
  // WP-M2: Form 540NR for a nonresident, and Schedule S.
  nonresident: { method: 'income_ratio', form: 'FTB Form 540NR (nonresident)', compute: computeCaPartYear },
  otherStateCredit: { form: 'Schedule S', nonresidentCreditFor: CA_NONRESIDENT_CREDIT_FOR, compute: caOtherStateCredit },
  // The old table's nonresident approximation. Not used while `nonresident` is set.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = caFilingStatus(status);
    const deduction = st.joint || ['4', '5'].includes(st.code) ? rules.standardDeduction.joint : rules.standardDeduction.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: caScheduleTax(taxable, rules.schedules[st.schedule]), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Schedule CA line 8a, column C, adds the federal deduction back; the California loss is on form FTB 3805V and
    // line 9b2.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: {
        formLineName: 'Schedule CA (other additions)', amountTypedByFiler: caFederalLossInTypedAdditions,
        sentenceOnOtherAmount: 'If the loss is not in the other additions you typed, answer "No" to the question beside them, and all of it is added back.',
      },
      sentenceOnReturn: contextOfReturn => 'California adds it back (Schedule CA line 8a) and allows its own loss from form FTB 3805V.'
        + (isCaliforniaLossSuspended(contextOfReturn) && !hasCaliforniaLossEntered(contextOfReturn) ? ' That deduction is suspended for 2024 to 2026 when business income and modified AGI are both $1,000,000 or more, as on this return: do not enter a California loss, except a disaster loss.' : ''),
      ownLossOfState: {
        isEnteredByFiler: contextOfReturn => hasCaliforniaLossEntered(contextOfReturn) || isCaliforniaLossSuspended(contextOfReturn),
        sentenceAskingForLoss: 'This app does not figure form FTB 3805V: enter that loss (line 9b2) under "Other California adjustments".',
      },
    },
    excessBusinessLoss: { kind: 'own_amount', amountInStateIncome: caExcessBusinessLossInIncome },
  },
  // California has no reciprocal agreements (Schedule S credits instead).
  reciprocalWith: [],
  panels: PANELS,
};
