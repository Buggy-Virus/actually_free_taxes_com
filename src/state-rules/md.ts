/**
 * Maryland (WP-S2): resident Form 502 for tax years 2024, 2025 and 2026, line by line, with Forms 502B, 502SU,
 * 502CR (Parts B, M, AA, CC) and 502CG, and the booklet worksheets (13A pension exclusion, 13C exemption adjustment,
 * 13D two-income subtraction, 14A itemized phase-out, 16A standard deduction, 18A / 18A.1 / 18B / 21A credits).
 *
 * Sources, read 2026-11-30 on marylandcomptroller.gov:
 * - 2024 and 2025 resident booklets (content/dam/mdcomp/tax/instructions/2024/Resident-Booklet.pdf, 2025/resident-booklet.pdf):
 *   Instructions 1 (filing levels), 7 (filing status), 10 (exemption chart 10A), 11-16 (income, additions, subtractions,
 *   worksheets 13A-13D, itemized 14A, standard 16A), 17 (rate schedules I and II, tax table), 18 (EIC, poverty level
 *   credit, 502CR credits), 19 (local tax), 21-22 (payments, refundable credits, worksheets 21A-21C), the tax tables.
 * - Forms 502, 502CR (with instructions), 502B, 502SU, 502R for 2024 (content/dam/mdcomp/tax/forms/2024/*.pdf) and 2025
 *   (forms/2025/*.pdf), Form 502CG 2025.
 * - 2026: no Form 502 or booklet. The Tax Alert "Changes to Standard and Itemized Deductions and to State and Local
 *   Income Tax Rates from the 2025 Legislative Session" (revised Dec. 22, 2025) gives the brackets, the 2% capital gain
 *   tax, the itemized phase-out and the standard deduction "for tax years beginning after December 31, 2024", indexed
 *   later; the 2026 Withholding Guide uses a $3,400 standard deduction for withholding only and $3,200 per exemption.
 *   Amounts that are not fixed by the Act are carried from 2025 and noted on the return.
 *
 * Maryland starts from federal AGI, adds and subtracts (lines 2-15), takes the standard or itemized deduction and the
 * exemptions, and figures the State tax from the tax table (under $100,000) or rate schedule I or II.
 *
 * Left to other packages: the county / Baltimore City tax (lines 28-33, local EIC and poverty credits, 502CR Part BB)
 * is its own local return (WP-L1, src/local-rules/md-county.ts), which reads line 20, lines 22-23, Worksheet 18B, the
 * income factor and Part A from this return; interest and penalties (line 51) are not figured. Part-year residents (WP-M1): Form 502 with Instruction 26, the branch on `ctx.partYear` in computeMd.
 *
 * WP-M2, read 2026-12-03 on marylandcomptroller.gov: the 2024 and 2025 nonresident booklets
 * (instructions/2024/Nonresident-Booklet.pdf, instructions/2025/nonresident-booklet.pdf), Forms 505 and 505NR for 2024
 * and 2025, Form 502CR 2024 and 2025 with its instructions (Part A), and Administrative Release 42 (marylandtaxes.gov).
 * - Nonresidents: Form 505 with Form 505NR (`computeMdNonresident`): tax on all income (line 31), times the nonresident
 *   factor (Maryland taxable net income / line 31), plus the 2.25% special nonresident tax on Maryland taxable net income.
 * - Credit for tax paid to other states: Form 502CR Part A (`md502crPartA`), one schedule per state, for full-year and
 *   part-year residents; nonresidents are not eligible.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { addsFederalAmountBesideTyped, creditableReturns, dollars, federalAdjustedGrossIncomeOnForm, num, otherStateBase, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, sourcedWhileResident, stateWithholding } from './common.js';
import { lumpSumLineForFiler, lumpSumTotal } from './lump-sum-distribution.js';
import { canceledDebtInTypedAmountField, mainHomeDebtTaxedBecauseOfDate, studentLoanDebtTaxedFederally } from './canceled-debt.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';
import { ALLOCATION_LINES, monthsOfResidence } from './residency.js';

const COMP = 'https://www.marylandcomptroller.gov/content/dam/mdcomp/tax';

/** One row of a rate schedule: the rate on income above `over`. */
interface RateStep { over: number; rate: number }
/** Exemption Amount Chart (10A): each exemption is `amount` when federal AGI is at most `upTo`. */
interface ExemptStep { upTo: number; amount: number }

/** The form's line numbers that moved between years (2025 added lines 20a, 21b, 39 and 42). */
interface MdLineNumbers {
  total: string; withheld: string; estimated: string; refundEic: string; refundCredits: string; payments: string;
  balanceDue: string; overpayment: string; applied: string; refund: string; contributions: string[];
}

export interface MdYearRules extends StateYearRulesBase {
  /** Tax Rate Schedule I (single, MFS, dependent) and II (joint, HOH, QSS). */
  schedule: { single: RateStep[]; joint: RateStep[] };
  /** Standard deduction: flat amounts (2025 on) or 15% of line 16 between a minimum and maximum (2024, worksheet 16A). */
  standard: { kind: 'flat'; single: number; joint: number } | { kind: 'percent'; rate: number; single: [number, number]; joint: [number, number] };
  /** Worksheet 14A (2025 on): itemized deductions less 7.5% of federal AGI over $200,000 ($100,000 MFS). */
  itemizedPhaseout: { rate: number; threshold: number; thresholdMfs: number } | null;
  /** Exemption Amount Chart (10A) and the $1,000 age 65 / blind exemptions. */
  exemption: { single: ExemptStep[]; joint: ExemptStep[]; ageBlind: number };
  /** Line 9: child and dependent care expenses up to $3,000 ($6,000 for two or more). */
  careSubtraction: { one: number; twoOrMore: number };
  /** Worksheet 13A: maximum pension exclusion, age 65. */
  pensionExclusionMax: number;
  /** 502SU code u: military retirement, $12,500 ($20,000 at 55 or over). Code v: public safety retirement $15,000 at 55. */
  militaryRetirement: { under55: number; age55: number };
  publicSafetyMax: number;
  /** 502SU codes xa / xb / xd: $2,500 per contract / per contributor per beneficiary. */
  savingsPlanMax: number;
  /** Worksheet 13D: two-income subtraction up to $1,200. */
  twoIncomeMax: number;
  /** Line 22 / worksheets 18A, 18A.1, 21A: 50% (100% without a child, unmarried), refundable 45%. */
  eic: { rate: number; rateNoChild: number; refundableRate: number };
  /** Worksheet 18B: poverty income guidelines by persons (1-8) and the amount per additional person; credit 5%. */
  poverty: { levels: number[]; extra: number; rate: number };
  /** 502CR Part B chart: [federal AGI at least, decimal] for individual and married (joint) filers. */
  careCredit: { individual: [number, number][]; married: [number, number][] };
  /** Worksheet 21B: the refundable care credit is allowed when federal AGI is at most these amounts. */
  careRefundLimit: { individual: number; joint: number };
  /** Worksheet 21C: $500 per qualified child at federal AGI up to $15,000, less $50 per $1,000 above (2025) up to `zeroAt`. */
  childCredit: { amount: number; fullUpTo: number; stepPer1000: number; zeroAt: number };
  /** 502CR Part M: $1,000 (FAGI up to $100,000) or $1,750 joint / HOH / QSS (up to $150,000; $1,000 if one spouse 65). */
  seniorCredit: { single: number; joint: number; singleLimit: number; jointLimit: number };
  /** Form 502CG (2025 on): 2% on net capital gain when federal AGI is over $350,000. */
  capitalGainTax: { rate: number; agiOver: number } | null;
  lineNos: MdLineNumbers;
  /** WP-M2: Form 505NR line 17, the special nonresident tax rate, and the Form 505 line numbers that moved in 2025. */
  nonresident: { specialRate: number; lines: MdNrLineNumbers };
  /** Figures of this year that no published Form 502 for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

// Rate schedules I and II under $100,000 / $150,000 are the same in 2024 and 2025 (booklet Instruction 17).
const LOW: RateStep[] = [{ over: 0, rate: 0.02 }, { over: 1000, rate: 0.03 }, { over: 2000, rate: 0.04 }, { over: 3000, rate: 0.0475 }];
const SCHEDULE_2024 = {
  single: [...LOW, { over: 100000, rate: 0.05 }, { over: 125000, rate: 0.0525 }, { over: 150000, rate: 0.055 }, { over: 250000, rate: 0.0575 }],
  joint: [...LOW, { over: 150000, rate: 0.05 }, { over: 175000, rate: 0.0525 }, { over: 225000, rate: 0.055 }, { over: 300000, rate: 0.0575 }],
};
// 2025 booklet p. 13-14 and the Tax Alert (Dec. 22, 2025): 6.25% and 6.50% brackets "for tax years beginning after
// December 31, 2024".
const SCHEDULE_2025 = {
  single: [...SCHEDULE_2024.single, { over: 500000, rate: 0.0625 }, { over: 1000000, rate: 0.065 }],
  joint: [...SCHEDULE_2024.joint, { over: 600000, rate: 0.0625 }, { over: 1200000, rate: 0.065 }],
};
// Exemption Amount Chart (10A), 2024 and 2025: $3,200 each; single / MFS $1,600 over $100,000, $800 over $125,000, $0
// over $150,000; joint / HOH / QSS $1,600 over $150,000, $800 over $175,000, $0 over $200,000.
const EXEMPTION = {
  single: [{ upTo: 100000, amount: 3200 }, { upTo: 125000, amount: 1600 }, { upTo: 150000, amount: 800 }],
  joint: [{ upTo: 150000, amount: 3200 }, { upTo: 175000, amount: 1600 }, { upTo: 200000, amount: 800 }],
  ageBlind: 1000,
};
// 502CR Part B chart (2024 and 2025 instructions, "CREDIT FOR CHILD AND DEPENDENT CARE EXPENSES CHART").
const step = (from: number, every: number, count: number, first: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [from + i * every, Math.round((first - 0.0032 * i) * 10000) / 10000] as [number, number]);
const CARE_2025 = {
  individual: [[0, 0.32] as [number, number], ...step(30001, 2000, 42, 0.3168), [112101, 0] as [number, number]],
  married: [[0, 0.32] as [number, number], ...step(50001, 3000, 42, 0.3168), [174301, 0] as [number, number]],
};
const CARE_2024 = {
  individual: [[0, 0.32] as [number, number], ...step(30001, 2000, 37, 0.3168),
    [103001, 0.1984], [104001, 0.1952], [105001, 0.192], [106001, 0.1888], [107001, 0.1856], [108001, 0.1824], [109001, 0.1792], [109301, 0]] as [number, number][],
  married: [[0, 0.32] as [number, number], ...step(50001, 3000, 40, 0.3168), [169901, 0] as [number, number]],
};
const LINES_2024: MdLineNumbers = { total: '39', withheld: '40', estimated: '41', refundEic: '42', refundCredits: '43', payments: '44', balanceDue: '45', overpayment: '46', applied: '47', refund: '48', contributions: ['35', '36', '37', '38'] };
const LINES_2025: MdLineNumbers = { total: '40', withheld: '41', estimated: '43', refundEic: '44', refundCredits: '45', payments: '46', balanceDue: '47', overpayment: '48', applied: '49', refund: '50', contributions: ['35', '36', '37', '38', '39'] };
/** Form 505 page 3 line numbers (2025 added line 32d, the 2% capital gain tax, line 42 and line 45). */
interface MdNrLineNumbers {
  totalTax: string; contributions: string[]; total: string; withheld: string; estimated: string; refundable: string;
  payments: string; balanceDue: string; overpayment: string; applied: string; refund: string;
}
// Form 505 2024 page 3: 32d total tax, 38-41 contributions, 42 total, 43 withheld, 44 estimated, 45 PTE, 46 Part CC, 47-51.
const NR_LINES_2024: MdNrLineNumbers = { totalTax: '32d', contributions: ['38', '39', '40', '41'], total: '42', withheld: '43', estimated: '44', refundable: '46', payments: '47', balanceDue: '48', overpayment: '49', applied: '50', refund: '51' };
// Form 505 2025 page 3: 32e total tax, 38-42 contributions, 43 total, 44 withheld, 46 estimated, 48 Part CC, 49-53.
const NR_LINES_2025: MdNrLineNumbers = { totalTax: '32e', contributions: ['38', '39', '40', '41', '42'], total: '43', withheld: '44', estimated: '46', refundable: '48', payments: '49', balanceDue: '50', overpayment: '51', applied: '52', refund: '53' };
const COMMON = {
  exemption: EXEMPTION,
  careSubtraction: { one: 3000, twoOrMore: 6000 }, // Instruction 13, line 9
  militaryRetirement: { under55: 12500, age55: 20000 }, // 502SU code u
  publicSafetyMax: 15000, // 502SU code v
  savingsPlanMax: 2500, // 502SU codes xa, xb, xd
  twoIncomeMax: 1200, // Worksheet 13D line 7
  eic: { rate: 0.5, rateNoChild: 1, refundableRate: 0.45 }, // Worksheets 18A, 18A.1, 21A
  seniorCredit: { single: 1000, joint: 1750, singleLimit: 100000, jointLimit: 150000 }, // 502CR Part M
};

export const MD_RULES: Partial<Record<TaxYear, MdYearRules>> = {
  2024: {
    sources: [`${COMP}/instructions/2024/Resident-Booklet.pdf`, `${COMP}/forms/2024/502.pdf`, `${COMP}/forms/2024/502CR.pdf`, `${COMP}/forms/2024/502SU.pdf`, `${COMP}/forms/2024/502B.pdf`],
    schedule: SCHEDULE_2024,
    // Worksheet 16A (2024): 15% of line 16, minimum $1,800 / $3,650, maximum $2,700 / $5,450.
    standard: { kind: 'percent', rate: 0.15, single: [1800, 2700], joint: [3650, 5450] },
    itemizedPhaseout: null,
    pensionExclusionMax: 39500, // Worksheet 13A 2024: "The maximum allowable exclusion is $39,500"
    // Worksheet 18B 2024: $15,060 for one person ... $52,720 for eight, $5,380 for each additional person.
    poverty: { levels: [15060, 20440, 25820, 31200, 36580, 41960, 47340, 52720], extra: 5380, rate: 0.05 },
    careCredit: CARE_2024,
    careRefundLimit: { individual: 59400, joint: 89100 }, // Worksheet 21B 2024
    childCredit: { amount: 500, fullUpTo: 15000, stepPer1000: 0, zeroAt: 15001 }, // Worksheet 21C 2024: FAGI $15,000 or less
    capitalGainTax: null,
    lineNos: LINES_2024,
    nonresident: { specialRate: 0.0225, lines: NR_LINES_2024 }, // 2024 Form 505NR line 17: "Multiply line 13 ... by 0.0225"
    ...COMMON,
    provisional: [],
  },
  2025: {
    sources: [`${COMP}/instructions/2025/resident-booklet.pdf`, `${COMP}/forms/2025/502.pdf`, `${COMP}/forms/2025/502cr.pdf`, `${COMP}/forms/2025/502su.pdf`, `${COMP}/forms/2025/502b.pdf`, `${COMP}/forms/2025/502cg.pdf`],
    schedule: SCHEDULE_2025,
    standard: { kind: 'flat', single: 3350, joint: 6700 }, // Instruction 16 (2025): $3,350 / $6,700
    itemizedPhaseout: { rate: 0.075, threshold: 200000, thresholdMfs: 100000 }, // Worksheet 14A
    pensionExclusionMax: 41200, // Worksheet 13A 2025
    poverty: { levels: [15650, 21150, 26650, 32150, 37650, 43150, 48650, 54150], extra: 5500, rate: 0.05 }, // Worksheet 18B 2025
    careCredit: CARE_2025,
    careRefundLimit: { individual: 60900, joint: 91400 }, // Worksheet 21B 2025
    // Worksheet 21C 2025: $500 at FAGI $15,000 or less; reduced by $50 per $1,000 (or fraction) above; none at $24,001.
    childCredit: { amount: 500, fullUpTo: 15000, stepPer1000: 50, zeroAt: 24001 },
    capitalGainTax: { rate: 0.02, agiOver: 350000 }, // Form 502CG, line 21b "Multiply Line 20a by .02"
    lineNos: LINES_2025,
    nonresident: { specialRate: 0.0225, lines: NR_LINES_2025 }, // 2025 Form 505NR line 17: "Multiply Line 13 ... by 0.0225"
    ...COMMON,
    provisional: [],
  },
  2026: {
    sources: [`${COMP}/legal-publications/alerts/tax-alert-changes-to-standard-and-itemized-deductions-and-to-state-and-local-income-tax-rates-from-the-2025-legislative-session.pdf`,
      `${COMP}/instructions/withholding/2026/withholding-guide.pdf`],
    schedule: SCHEDULE_2025, // Tax Alert: brackets for tax years beginning after December 31, 2024
    standard: { kind: 'flat', single: 3350, joint: 6700 },
    itemizedPhaseout: { rate: 0.075, threshold: 200000, thresholdMfs: 100000 },
    pensionExclusionMax: 41200,
    poverty: { levels: [15650, 21150, 26650, 32150, 37650, 43150, 48650, 54150], extra: 5500, rate: 0.05 },
    careCredit: CARE_2025,
    careRefundLimit: { individual: 60900, joint: 91400 },
    childCredit: { amount: 500, fullUpTo: 15000, stepPer1000: 50, zeroAt: 24001 },
    capitalGainTax: { rate: 0.02, agiOver: 350000 },
    lineNos: LINES_2025,
    // The Comptroller's rates page (KB0010014) gives the .0225 nonresident rate for 2026; the 2026 Form 505 is not out.
    nonresident: { specialRate: 0.0225, lines: NR_LINES_2025 },
    ...COMMON,
    provisional: [
      'The 2026 Form 502 and booklet are not published yet: rates, the 2% capital gain tax and the itemized phase-out follow the 2025 Act; the standard deduction ($3,350 / $6,700, indexed from 2026; the 2026 withholding guide uses $3,400), pension exclusion maximum, poverty guidelines and credit limits are carried from 2025.',
    ],
  },
};

/** The Form 502 filing status (Instruction 7): 1 single, 2 joint, 3 separate, 4 HOH, 5 QSS, 6 dependent taxpayer. */
export function mdFilingStatus(status: FilingStatus, dependentTaxpayer: boolean): { code: string; label: string; joint: boolean } {
  if (dependentTaxpayer && status !== 'married_joint') return { code: '6', label: 'Dependent taxpayer', joint: false };
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing joint return', joint: true };
    case 'married_separate': return { code: '3', label: 'Married filing separately', joint: false };
    case 'head_of_household': return { code: '4', label: 'Head of household', joint: true };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse with dependent child', joint: true };
    default: return { code: '1', label: 'Single', joint: false };
  }
}

/** Tax from a rate schedule, in cents. */
export function mdScheduleTax(taxable: number, steps: RateStep[]): number {
  let tax = 0;
  steps.forEach((s, i) => {
    const top = i + 1 < steps.length ? steps[i + 1].over : Infinity;
    if (taxable > s.over) tax += (Math.min(taxable, top) - s.over) * s.rate;
  });
  return r2(tax);
}

/**
 * Line 21: the Maryland tax table under $100,000 (each row is the schedule at the row's midpoint, rounded to whole
 * dollars; the $0-$50 row is $0; rows are $25 wide from $50 to $100 and $50 wide above), the computation worksheet
 * (schedule I or II) at $100,000 or more.
 */
export function mdTax(taxable: number, joint: boolean, rules: MdYearRules): number {
  const steps = joint ? rules.schedule.joint : rules.schedule.single;
  if (taxable <= 0) return 0;
  if (taxable >= 100000) return dollars(mdScheduleTax(taxable, steps));
  if (taxable < 50) return 0;
  const width = taxable < 100 ? 25 : 50;
  const low = Math.floor(taxable / width) * width;
  return dollars(mdScheduleTax(low + width / 2, steps));
}

/** Exemption Amount Chart (10A): the amount of each exemption for the federal AGI. */
export function mdExemptionEach(agi: number, joint: boolean, dependentTaxpayer: boolean, rules: MdYearRules): number {
  if (dependentTaxpayer) return 0;
  const row = (joint ? rules.exemption.joint : rules.exemption.single).find(r => agi <= r.upTo);
  return row ? row.amount : 0;
}

/** Standard deduction (Instruction 16 / Worksheet 16A). */
export function mdStandardDeduction(line16: number, joint: boolean, rules: MdYearRules): number {
  const s = rules.standard;
  if (s.kind === 'flat') return joint ? s.joint : s.single;
  const [min, max] = joint ? s.joint : s.single;
  return Math.min(max, Math.max(min, dollars(Math.max(0, line16) * s.rate)));
}

/** 502CR Part B line 3: the decimal from the chart for the federal AGI. */
export function mdCareDecimal(agi: number, married: boolean, rules: MdYearRules): number {
  const chart = married ? rules.careCredit.married : rules.careCredit.individual;
  let d = 0;
  for (const [atLeast, dec] of chart) if (agi >= atLeast) d = dec;
  return d;
}

/** Worksheet 21C: Maryland child tax credit per qualified child for the federal AGI. */
export function mdChildCreditEach(agi: number, rules: MdYearRules): number {
  const c = rules.childCredit;
  if (agi >= c.zeroAt) return 0;
  if (agi <= c.fullUpTo) return c.amount;
  return Math.max(0, c.amount - Math.ceil((agi - c.fullUpTo) / 1000) * c.stepPer1000);
}

/** Worksheet 18B line 3: poverty income level for the persons on the federal return. */
export function mdPovertyLevel(persons: number, rules: MdYearRules): number {
  const p = rules.poverty;
  if (persons <= 0) return 0;
  if (persons <= p.levels.length) return p.levels[persons - 1];
  return p.levels[p.levels.length - 1] + (persons - p.levels.length) * p.extra;
}

/** Age on the last day of the year (Maryland's "on the last day of the tax year"), or null without a date of birth. */
export function mdAge(dateOfBirth: string | undefined, year: number): number | null {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dateOfBirth || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  return y > year ? null : year - y;
}

/** The Form 502SU / other addition lines a user may enter directly. */
const TYPED_LINES: [string, string][] = [
  ['A3', 'Line 3: state retirement pickup (W-2 box 14)'],
  ['A4', 'Line 4: lump sum distribution addition (worksheet 12A)'],
  ['A5', 'Line 5: other addition (code letters a-t, cd, da-dm)'],
  ['SU', 'Line 13 / Form 502SU: other subtraction (codes a-yf not asked elsewhere)'],
  ['L12', 'Line 10b: retired forest / park / wildlife ranger pension exclusion (worksheet 13E)'],
];

function computeMd(ctx: StateContext, rules: MdYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const fs = ctx.input.filingStatus;
  const dependentTaxpayer = !!ctx.input.taxpayer?.canBeClaimedAsDependent;
  const status = mdFilingStatus(fs, dependentTaxpayer);
  const mfj = fs === 'married_joint';
  const mfs = fs === 'married_separate';
  const L = rules.lineNos;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const SU: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'md-facts')[0] || {};
  const typed = panelRows(ctx, 'md-other-lines');
  const typedLine = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  const people: PersonRole[] = mfj ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (o: unknown): PersonRole => (mfj && o === 'spouse' ? 'spouse' : 'taxpayer');
  const ageOf = (who: PersonRole) => mdAge((who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer)?.dateOfBirth, year);
  const incomeLines = fed.incomeLines || {};
  // WP-M1, part-year residents (Instruction 26): federal AGI for the whole year on line 1, income of the nonresident
  // period subtracted on line 12 (its losses and adjustments added on line 5), deductions, exemptions and the earned
  // income and poverty level credits prorated by the Maryland income factor (Worksheet 26A).
  const py = ctx.residency === 'part_year' ? ctx.partYear : undefined;
  const resShare = (...keys: string[]) => {
    if (!py) return 1;
    const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.resident), 0) / f)) : py.dayShare;
  };

  // ---- Lines 1-1d: federal AGI and its parts (Instruction 11), whole dollars.
  // Part-year: the nonresident period's income is subtracted from this line, so it must not stop at zero.
  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  lines['1a'] = dollars(pos(incomeLines['1z']));
  const earnedBy = (who: PersonRole) => Math.max(0, pos(fed.personIncome?.[who]?.wages) + Math.max(0, num(fed.personIncome?.[who]?.selfEmploymentProfit)));
  lines['1b'] = dollars(people.reduce((s, w) => s + earnedBy(w), 0));
  lines['1c'] = dollars(num(incomeLines['7']));
  lines['1d'] = dollars(pos(incomeLines['4b']) + pos(incomeLines['5b']));

  // ---- Additions. Line 2: tax-exempt interest from non-Maryland bonds (1099-INT box 8, 1099-DIV box 12, less the
  // Maryland part). Lines 3-5: typed.
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  lines['2'] = dollars(Math.max(0, exemptInterest - pos(facts.mdBondInterest)) * resShare('2b'));
  lines['3'] = typedLine('A3');
  // Worksheet 12A: the ordinary part and 40% of the capital gain, less the federal minimum distribution allowance. The
  // death benefit exclusion is divided between the two parts first. With the 20% election alone the ordinary part is in
  // federal adjusted gross income already.
  lines['4'] = typedLine('A4') || (ctx.residency === 'nonresident' ? 0 : dollars(lumpSumTotal(ctx, form => {
    const whole = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0);
    const exclusion = form.deathBenefitExclusion * form.shareOfDistribution;
    const capitalGain = whole > 0 ? Math.max(0, form.capitalGain - exclusion * Math.min(1, form.capitalGain / whole)) : 0;
    if (!form.usesTenYearOption) return 0.4 * capitalGain;
    return Math.max(0, Math.max(0, whole - exclusion) - 0.6 * capitalGain - lumpSumLineForFiler(form, '16'));
  }, 'receivedAsResident')));
  // Part-year: "write on Line 5 those loss or adjustment items that were realized or paid when you were not a resident".
  let nonresLoss = 0;
  let nonresIncome = 0;
  if (py) {
    ALLOCATION_LINES.forEach(l => {
      const x = num(py.lines[l.key]?.federal) - num(py.lines[l.key]?.resident);
      if (x > 0) nonresIncome += x; else nonresLoss -= x;
    });
    nonresLoss += Math.max(0, num(py.lines['adj']?.federal) - num(py.lines['adj']?.resident));
  }
  if (py) lines['PY-5'] = dollars(nonresLoss);
  lines['5'] = typedLine('A5') + dollars(nonresLoss);
  lines['6'] = lines['2'] + lines['3'] + lines['4'] + lines['5'];
  lines['7'] = lines['1'] + lines['6'];

  // ---- Subtractions. Line 8: state and local income tax refunds in federal AGI.
  lines['8'] = dollars(pos(fed.recoveries?.scheduleLine1) * resShare('s1-1'));
  // Line 9: child and dependent care expenses, Form 2441 line 6 up to $3,000 ($6,000 for two or more).
  const careLine6 = pos(fed.creditsCalc.form2441?.['6']);
  const carePersons = pos(fed.dependentsCalc.careQualifyingPersons);
  lines['9'] = careLine6 > 0 ? dollars(Math.min(careLine6, carePersons >= 2 ? rules.careSubtraction.twoOrMore : rules.careSubtraction.one)) : 0;

  // Retirement facts: each 1099-R the user marks (military, public safety, not a qualifying plan, railroad tier II).
  const retire = panelRows(ctx, 'md-retirement');
  const dists = fed.retirementDistributions || [];
  const markOf = (id: number) => retire.find(r => String(r.sourceId) === String(id));
  const kindOf = (id: number) => String(markOf(id)?.kind || '');
  const ssBy = (who: PersonRole) => sources.filter(s => s.type === 'SSA-1099' && ownerOf(s.owner) === who).reduce((t, s) => t + pos(s.amount), 0);
  const rrbBy = (who: PersonRole) => dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'railroad').reduce((t, d) => t + pos(d.gross), 0);

  // 502SU code u (military retirement) and v (public safety retirement), per person.
  const subBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let codeU = 0;
  let codeV = 0;
  for (const who of people) {
    const age = ageOf(who);
    const mil = dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'military').reduce((t, d) => t + pos(d.taxable), 0);
    const u = Math.min(mil, age !== null && age >= 55 ? rules.militaryRetirement.age55 : rules.militaryRetirement.under55);
    const ps = dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'public_safety').reduce((t, d) => t + pos(d.taxable), 0);
    const v = age !== null && age >= 55 ? Math.min(ps, rules.publicSafetyMax) : 0;
    if (ps > 0 && v === 0) notes.push('Public safety retirement subtraction (502SU code v) requires age 55 by December 31 (enter a date of birth).');
    codeU += u;
    codeV += v;
    subBy[who] += u + v;
  }

  // Line 10a: pension exclusion (Worksheet 13A), per person who is 65 or totally disabled (or whose spouse is disabled).
  const W13: Record<string, number> = {};
  let line10a = 0;
  for (const who of people) {
    const age = ageOf(who);
    const disabled = who === 'spouse' ? !!facts.spouseDisabled : !!facts.taxpayerDisabled;
    const spouseDisabled = mfj && (who === 'spouse' ? !!facts.taxpayerDisabled : !!facts.spouseDisabled);
    if (!((age !== null && age >= 65) || disabled || spouseDisabled)) continue;
    const pref = who === 'spouse' ? 'S' : 'Y';
    const qualifying = dists.filter(d => ownerOf(d.owner) === who && d.line === 'pension' && !['not_qualifying', 'railroad'].includes(kindOf(d.id)))
      .reduce((t, d) => t + pos(d.taxable), 0);
    const mine = Math.max(0, qualifying - subBy[who]);
    W13[`${pref}1`] = dollars(mine);
    W13[`${pref}2`] = rules.pensionExclusionMax;
    W13[`${pref}3`] = dollars(ssBy(who) + rrbBy(who));
    W13[`${pref}4`] = Math.max(0, W13[`${pref}2`] - W13[`${pref}3`]);
    W13[`${pref}5`] = Math.min(W13[`${pref}1`], W13[`${pref}4`]);
    // Part-year: "Prorate the amount on Line 5 by the number of months of Maryland residence divided by 12" (a month
    // counts here when the residence covers 15 days or more of it: this module's reading).
    if (py) { W13[`${pref}5-full`] = W13[`${pref}5`]; W13[`${pref}5`] = dollars(W13[`${pref}5`] * mdResidentMonths(py.periods, year) / 12); }
    line10a += W13[`${pref}5`];
    subBy[who] += W13[`${pref}5`];
  }
  lines['10a'] = line10a;
  lines['10b'] = typedLine('L12');
  // Line 11: Social Security and railroad retirement benefits in federal AGI.
  const rrbTaxable = dists.filter(d => kindOf(d.id) === 'railroad').reduce((t, d) => t + pos(d.taxable), 0);
  lines['11'] = dollars((pos(fed.socialSecurity?.taxable) + rrbTaxable) * resShare('6b', '5b'));
  // Line 12: income received when not a resident of Maryland (part-year residents).
  lines['12'] = dollars(nonresIncome);

  // Line 13: Form 502SU.
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  SU['ab'] = dollars((treasury + pos(facts.usObligationDividends) + pos(panelSum(ctx, 'state-treasury-subtraction'))) * resShare('2b', '3b'));
  SU['u'] = dollars(codeU);
  SU['v'] = dollars(codeV);
  const savings = panelRows(ctx, 'md-529');
  const legacy529 = panelItems(ctx, 'state-529-general').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : Math.min(pos(p.amount), rules.savingsPlanMax)), 0);
  const savingsBy = (code: string) => savings.filter(r => String(r.plan || 'xb') === code).reduce((s, r) => s + Math.min(pos(r.amount), rules.savingsPlanMax), 0);
  SU['xa'] = dollars(savingsBy('xa'));
  SU['xb'] = dollars(savingsBy('xb') + legacy529);
  SU['xd'] = dollars(savingsBy('xd'));
  // Code hh: exemption adjustment for U.S. obligation income (Worksheet 13C), when federal AGI is over the threshold.
  const thresholdHh = status.joint ? 150000 : 100000;
  const ex = (agi: number) => mdExemptionEach(agi, status.joint, dependentTaxpayer, rules);
  SU['other'] = typedLine('SU');
  // Exemption counts (needed for hh).
  const deps = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent)
    : [];
  const depList = ctx.input.dependents?.list || [];
  const depCount = fed.dependentsCalc.fromList ? deps.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  const dep65 = deps.filter(d => { const a = mdAge(depList.find(p => p.id === d.id)?.dateOfBirth, year); return a !== null && a >= 65; }).length;
  const filerCount = dependentTaxpayer ? 0 : (mfj ? 2 : 1);
  const regularCount = filerCount + depCount + dep65;
  SU['hh'] = 0;
  if (SU['ab'] > 0 && lines['1'] > thresholdHh) {
    SU['hh'] = Math.max(0, regularCount * ex(lines['1'] - SU['ab']) - regularCount * ex(lines['1']));
  }
  // Codes nn and qq: canceled student loans, and canceled main home debt "without regard to the date limitation", up to
  // $100,000 ($200,000), when they are in federal AGI (Tax-General 10-207(aa) and (ee)). A typed amount may hold them.
  const typedSubtractionRows = typed.filter(r => String(r.line) === 'SU');
  const subtractsCanceledDebt = addsFederalAmountBesideTyped(SU['other'], (typedSubtractionRows.find(r => r.canceledDebtInTypedAmount) || {}).canceledDebtInTypedAmount);
  const mainHomeDebtLimit = mfj || ['head_of_household', 'qualifying_surviving_spouse'].includes(ctx.input.filingStatus) ? 200000 : 100000;
  const canceledStudentLoans = studentLoanDebtTaxedFederally(ctx) * resShare('s1-8z');
  const canceledMainHomeDebt = Math.min(mainHomeDebtLimit, mainHomeDebtTaxedBecauseOfDate(ctx)) * resShare('s1-8z');
  SU['nn'] = subtractsCanceledDebt ? dollars(canceledStudentLoans) : 0;
  SU['qq'] = subtractsCanceledDebt ? dollars(canceledMainHomeDebt) : 0;
  if (canceledStudentLoans + canceledMainHomeDebt > 0) notes.push(subtractsCanceledDebt
    ? 'Form 502SU: Maryland leaves out canceled student loans (code nn; attach the notice) and canceled debt on the home you own and live in (code qq) that your federal return taxes.'
    : 'Form 502SU: your canceled student loan or main home debt (codes nn and qq) is taken to be in the subtraction you typed. If it is not, answer the question there.');
  SU['total'] = SU['nn'] + SU['qq'] + SU['ab'] + SU['u'] + SU['v'] + SU['xa'] + SU['xb'] + SU['xd'] + SU['hh'] + SU['other'];
  lines['13'] = SU['total'];

  // Line 14: two-income subtraction (Worksheet 13D): the smaller spouse's income (wages, self-employment, their own
  // 1099s, retirement and amounts typed on the federal return less their subtractions), up to $1,200.
  const W13D: Record<string, number> = {};
  if (mfj) {
    const typedBySpouse = typedAmountsOfEachSpouse(ctx);
    for (const who of people) {
      const p = who === 'spouse' ? 'b' : 'a';
      const own = pos(fed.personIncome?.[who]?.wages) + num(fed.personIncome?.[who]?.selfEmploymentProfit)
        + dists.filter(d => ownerOf(d.owner) === who).reduce((t, d) => t + pos(d.taxable), 0)
        + sources.filter(s => ownerOf(s.owner) === who && ['1099-INT', '1099-DIV', '1099-G', '1099-MISC', 'W-2G', 'Other'].includes(s.type)).reduce((t, s) => t + num(s.amount), 0)
        + typedBySpouse.income[who] - typedBySpouse.adjustments[who];
      W13D[`5${p}`] = dollars(own - subBy[who] - dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'railroad').reduce((t, d) => t + pos(d.taxable), 0));
    }
    W13D['6'] = Math.max(0, Math.min(W13D['5a'], W13D['5b']));
    W13D['7'] = Math.min(rules.twoIncomeMax, W13D['6']);
    if (W13D['7'] < rules.twoIncomeMax) notes.push(...noteForTypedAmountsWithoutPerson(typedBySpouse, 'left out of both columns of the two-income subtraction worksheet (line 14)'));
  }
  lines['14'] = W13D['7'] || 0;
  lines['15'] = lines['8'] + lines['9'] + lines['10a'] + lines['10b'] + lines['11'] + lines['12'] + lines['13'] + lines['14'];
  lines['16'] = lines['7'] - lines['15'];

  // ---- Line 17: standard or itemized deduction (Instructions 14, 16).
  const standard = mdStandardDeduction(lines['16'], status.joint, rules);
  const fedItemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const schA = fed.itemizedCalc.scheduleALines || {};
  lines['17a'] = fedItemized ? dollars(pos(schA['17'])) : 0;
  const salesTax = !!ctx.input.itemizedDeductions?.salesTaxElection;
  lines['17b'] = fedItemized && !salesTax ? dollars(Math.min(pos(schA['5a']), pos(schA['5e']))) : 0;
  const po = rules.itemizedPhaseout;
  lines['17c'] = fedItemized && po ? dollars(Math.max(0, lines['1'] - (mfs ? po.thresholdMfs : po.threshold)) * po.rate) : 0;
  const itemized = Math.max(0, lines['17a'] - lines['17b'] - lines['17c']);
  const choice = String((panelRows(ctx, 'md-deduction')[0] || {}).choice || 'auto');
  const itemize = fedItemized && (choice === 'itemized' || (choice !== 'standard' && itemized > standard));
  if (choice === 'itemized' && !fedItemized) notes.push('Maryland itemized deductions are allowed only if you itemized on your federal return: the standard deduction is used.');
  // Part-year: Worksheet 26A, line 16 / line 1 to six places, between 0 and 1 (0 when line 16 is 0 or less, 1 when line 1
  // is 0 or less and line 16 is not); deductions and exemptions are multiplied by it.
  const factor = !py ? 1 : lines['16'] <= 0 ? 0 : lines['1'] <= 0 ? 1 : Math.min(1, Math.round((lines['16'] / lines['1']) * 1e6 + 1e-9) / 1e6);
  if (py) lines['26A-3-x1000000'] = Math.round(factor * 1e6);
  lines['17'] = py ? dollars((itemize ? itemized : standard) * factor) : itemize ? itemized : standard;
  lines['17-itemized'] = itemize ? 1 : 0;
  lines['18'] = lines['16'] - lines['17'];

  // ---- Exemptions (Instruction 10, chart 10A, Form 502B).
  const each = mdExemptionEach(lines['1'], status.joint, dependentTaxpayer, rules);
  const blindBoxes = (ctx.input.taxpayer?.blind ? 1 : 0) + (mfj && ctx.input.spouse?.blind ? 1 : 0);
  const ageBoxes = people.filter(w => { const a = ageOf(w); return a !== null && a >= 65; }).length;
  lines['EX-A'] = filerCount * each;
  lines['EX-B'] = (ageBoxes + blindBoxes) * rules.exemption.ageBlind;
  lines['EX-C'] = (depCount + dep65) * each;
  lines['EX-D'] = lines['EX-A'] + lines['EX-B'] + lines['EX-C'];
  lines['19'] = py ? dollars(lines['EX-D'] * factor) : lines['EX-D'];
  lines['20'] = lines['18'] - lines['19'];
  const taxable = Math.max(0, lines['20']);

  // ---- Line 20a / 21b: Form 502CG (2025 on).
  const cr = panelRows(ctx, 'md-credits')[0] || {};
  const cg = rules.capitalGainTax;
  lines['20a'] = cg && lines['1'] > cg.agiOver && lines['1c'] > 0 ? Math.max(0, lines['1c'] - dollars(pos(cr.capitalGainExcluded))) : 0;

  // ---- Lines 21-27: State tax and credits.
  lines['21'] = mdTax(taxable, status.joint, rules);
  lines['21a'] = dollars(pos(cr.recapture));
  lines['21b'] = cg ? dollars(lines['20a'] * cg.rate) : 0;
  const mdTaxTotal = lines['21'] + lines['21a'] + lines['21b'];
  // Line 22: earned income credit, 50% of the federal credit (100% for an unmarried filer without a qualifying child).
  // Part-year: the federal earned income credit multiplied by the Maryland income factor (Instruction 26(o)).
  const fedEic = py ? r2(pos(fed.creditsCalc.eitc) * factor) : pos(fed.creditsCalc.eitc);
  const withChildOrMarried = pos(fed.dependentsCalc.eicChildren) > 0 || mfj || mfs;
  lines['22'] = fedEic > 0 ? dollars(fedEic * (withChildOrMarried ? rules.eic.rate : rules.eic.rateNoChild)) : 0;
  // Line 23: poverty level credit (Worksheet 18B), when tax is more than the state EIC.
  const persons = (mfj ? 2 : 1) + depCount;
  const B18: Record<string, number> = {};
  B18['1'] = lines['7'];
  B18['2'] = lines['1b'];
  B18['3'] = mdPovertyLevel(persons, rules);
  B18['4'] = Math.max(B18['1'], B18['2']);
  const taxOverEic = withChildOrMarried ? mdTaxTotal - lines['22'] > 0 : mdTaxTotal - lines['22'] >= 0;
  B18['5'] = !dependentTaxpayer && taxOverEic && B18['3'] > B18['4'] && B18['2'] > 0 ? dollars(B18['2'] * rules.poverty.rate) : 0;
  lines['23'] = py ? dollars(B18['5'] * factor) : B18['5'];
  // Line 24: Form 502CR Part AA. Part A (WP-M2): residents and part-year residents only ("Nonresidents (filing Form
  // 505, 515 or 504) are not eligible"); computeMd is never the nonresident return, so the residency test is the guard.
  const osc = ctx.residency === 'resident' || ctx.residency === 'part_year'
    ? md502crPartA(ctx, rules, { taxable, capitalGain: lines['20a'], tax: lines['21'] + lines['21b'], joint: status.joint, partYear: !!py })
    : { total: 0, credited: [], lines: {}, notes: [] };
  const CR: Record<string, number> = {};
  CR['AA-1'] = dollars(osc.total);
  CR['B-1'] = lines['1'];
  CR['B-2'] = dollars(pos(fed.creditsCalc.childCareCredit));
  CR['B-3'] = mdCareDecimal(Math.max(0, lines['1']), mfj, rules);
  CR['B-4'] = dollars(CR['B-2'] * CR['B-3']);
  CR['AA-2'] = CR['B-4'];
  CR['AA-5'] = dollars(pos(cr.ltcCredit));
  // Part M: senior tax credit.
  const seniors = people.filter(w => { const a = ageOf(w); return a !== null && a >= 65; }).length;
  let senior = 0;
  if (seniors > 0) {
    if (status.joint) senior = lines['1'] <= rules.seniorCredit.jointLimit ? (mfj && seniors === 1 ? rules.seniorCredit.single : rules.seniorCredit.joint) : 0;
    else senior = lines['1'] <= rules.seniorCredit.singleLimit ? rules.seniorCredit.single : 0;
  }
  CR['M-1'] = senior;
  CR['AA-13'] = senior;
  CR['AA-other'] = dollars(pos(cr.otherNonrefundable) + pos(panelSum(ctx, 'state-credit-general')));
  CR['AA-14'] = CR['AA-1'] + CR['AA-2'] + CR['AA-5'] + CR['AA-13'] + CR['AA-other'];
  lines['24'] = CR['AA-14'];
  lines['26'] = lines['22'] + lines['23'] + lines['24'];
  lines['27'] = Math.max(0, mdTaxTotal - lines['26']);

  // ---- Lines 28-33: the county tax is its own local return (WP-L1, src/local-rules/md-county.ts).

  // ---- Refundable credits: line for the refundable EIC (Worksheet 21A or 18A.1) and Part CC.
  const refundEic = fedEic <= 0 ? 0 : withChildOrMarried
    ? Math.max(0, dollars(fedEic * rules.eic.refundableRate) - mdTaxTotal)
    : Math.max(0, lines['22'] - mdTaxTotal);
  lines[L.refundEic] = refundEic;
  const careLimit = mfj ? rules.careRefundLimit.joint : rules.careRefundLimit.individual;
  CR['CC-7'] = lines['1'] <= careLimit ? Math.max(0, CR['B-4'] - mdTaxTotal) : 0;
  // Worksheet 21C: qualified children are dependents under 6 on the last day of the year, or 6-16 with a disability.
  const kidFacts = panelRows(ctx, 'md-dependents');
  const qualifiedKids = deps.filter(d => {
    const a = mdAge(depList.find(p => p.id === d.id)?.dateOfBirth, year);
    if (a === null) return false;
    const disabled = kidFacts.some(r => Number(r.dependentId) === d.id && !!r.disabledChild);
    return a < 6 || (a < 17 && disabled);
  }).length;
  CR['CC-8'] = qualifiedKids * mdChildCreditEach(Math.max(0, lines['1']), rules);
  CR['CC-1'] = dollars(pos(cr.studentLoanDebtRelief));
  CR['CC-9'] = dollars(pos(cr.pteCredit));
  CR['CC-other'] = dollars(pos(cr.otherRefundable));
  CR['CC-10'] = CR['CC-1'] + CR['CC-7'] + CR['CC-8'] + CR['CC-9'] + CR['CC-other'];
  lines[L.refundCredits] = CR['CC-10'];

  // ---- Totals, payments, refund (the State part; lines 28-33 are on the county return, WP-L1).
  const pay = panelRows(ctx, 'md-payments')[0] || {};
  const contribKeys = ['chesapeake', 'disabilities', 'cancer', 'fairCampaign', 'veterans'].slice(0, L.contributions.length);
  L.contributions.forEach((ln, i) => { lines[ln] = dollars(pos(pay[contribKeys[i]])); });
  const contributions = L.contributions.reduce((s, ln) => s + lines[ln], 0);
  lines['34'] = lines['27'];
  lines[L.total] = lines['34'] + contributions;
  const wh = stateWithholding(ctx);
  lines[L.withheld] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: L.estimated, priorYearOverpayment: L.estimated, extension: L.estimated });
  lines[L.estimated] = dollars(other.reduce((s, p) => s + p.amount, 0));
  lines[L.payments] = lines[L.withheld] + lines[L.estimated] + lines[L.refundEic] + lines[L.refundCredits];
  lines[L.balanceDue] = Math.max(0, lines[L.total] - lines[L.payments]);
  lines[L.overpayment] = Math.max(0, lines[L.payments] - lines[L.total]);
  lines[L.applied] = Math.min(dollars(pos(pay.applyToNextYear)), lines[L.overpayment]);
  lines[L.refund] = lines[L.overpayment] - lines[L.applied];
  if (contributions > 0 || lines[L.applied] > 0) notes.push(`Contributions of $${contributions} and $${lines[L.applied]} applied to next year's estimated tax are taken from the overpayment (Form 502 lines ${L.contributions[0]}-${L.contributions[L.contributions.length - 1]} and ${L.applied}).`);

  // ---- Filing level (Instruction 1): federal gross income without Social Security, plus additions.
  osc.notes.forEach(n => notes.push(n));
  if (dependentTaxpayer) notes.push('Filing status 6 (dependent taxpayer): no personal exemption and no poverty level credit.');
  rules.provisional.forEach(n => notes.push(n));
  if (py) {
    notes.unshift(`Part-year resident (Maryland ${py.label}): Form 502 subtracts the income you received while not a Maryland resident (line 12) and prorates deductions, exemptions and the earned income and poverty level credits by the Maryland income factor (${factor.toFixed(6)}).`);
    if (num(py.lines['9']?.sourced) > 0) notes.push('Maryland-source income of your nonresident period goes on a second Maryland return, Form 505 (nonresident booklet Instruction 28), which this app does not figure next to the part-year Form 502.');
    if (lines['13'] || lines['9'] || lines['14']) notes.push('Part-year: only subtractions that apply to income subject to Maryland tax are allowed (Instruction 26(j)); the child care subtraction, the two-income subtraction and the 502SU subtractions other than U.S. obligation interest are taken as entered.');
  }

  const otherTaxes: StateLine[] = contributions ? [{ line: L.total, label: 'Contributions (Chesapeake Bay, Developmental Disabilities, Cancer, Fair Campaign, Veterans funds)', amount: contributions }] : [];
  const credits: StateCredit[] = [
    { id: 'eic', line: '22', label: 'Maryland earned income credit', amount: lines['22'], refundable: false },
    { id: 'poverty', line: '23', label: 'Poverty level credit', amount: lines['23'], refundable: false },
    { id: 'other_states', line: '24', label: 'Credit for tax paid to other states (502CR Part A)', amount: CR['AA-1'], refundable: false },
    { id: 'dependent_care', line: '24', label: 'Child and dependent care credit (502CR Part B)', amount: CR['AA-2'], refundable: false },
    { id: 'ltc', line: '24', label: 'Long-term care insurance credit (502CR Part E)', amount: CR['AA-5'], refundable: false },
    { id: 'senior', line: '24', label: 'Senior tax credit (502CR Part M)', amount: CR['AA-13'], refundable: false },
    { id: 'other_502cr', line: '24', label: 'Other 502CR credits', amount: CR['AA-other'], refundable: false },
    { id: 'eic_refundable', line: L.refundEic, label: 'Refundable earned income credit', amount: refundEic, refundable: true },
    { id: 'dependent_care_refundable', line: L.refundCredits, label: 'Refundable child and dependent care credit (502CR Part CC line 7)', amount: CR['CC-7'], refundable: true },
    { id: 'child_tax_credit', line: L.refundCredits, label: 'Maryland child tax credit (502CR Part CC line 8)', amount: CR['CC-8'], refundable: true },
    { id: 'refundable_other', line: L.refundCredits, label: 'Student loan debt relief, PTE and other refundable credits (Part CC)', amount: CR['CC-1'] + CR['CC-9'] + CR['CC-other'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines[L.withheld] > 0) payments.push({ id: 'withholding', line: L.withheld, label: 'Maryland tax withheld', amount: lines[L.withheld], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: L.estimated }));

  const st = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    st('1', 'Federal adjusted gross income'), st('6', 'Maryland additions'), st('15', 'Maryland subtractions'),
    st('16', 'Maryland adjusted gross income'), st('17', itemize ? 'Itemized deductions' : 'Standard deduction'),
    st('19', 'Exemptions'), st('20', 'Taxable net income'), st('21', 'Maryland tax'), st('26', 'Credits'),
    st('27', 'Maryland tax after credits'), st(L.withheld, 'Maryland tax withheld'), st(L.refundEic, 'Refundable earned income credit'),
    st(L.refundCredits, 'Refundable credits (502CR Part CC)'), st(L.balanceDue, 'Balance due'), st(L.overpayment, 'Overpayment'),
  ];
  const pre = (p: string, m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 502 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['16'],
    deductions: lines['17'],
    exemptions: lines['19'],
    taxableIncome: taxable,
    taxBeforeCredits: mdTaxTotal,
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, pre('SU', SU), pre('13A', W13), pre('13D', W13D), pre('18B', B18), pre('CR', CR), osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Maryland AGI (line 16) and the State tax (lines 21-21b) less the credits other than
    // Part A (the county tax is on its own local return).
    creditBase: { income: Math.max(0, lines['16']), tax: Math.max(0, mdTaxTotal - lines['22'] - lines['23'] - (CR['AA-14'] - CR['AA-1'])) },
  };
}

/** Maryland's reciprocal states (Form 502CR Group II): the agreement covers wages, salaries, tips and commissions only. */
export const MD_RECIPROCAL = ['DC', 'PA', 'VA', 'WV'];

/**
 * WP-M2: Form 502CR Part A, credit for income taxes paid to other states (2024 and 2025 forms and instructions), one
 * Part A per state. Line 1 is Form 502 line 20; line 2 the net income taxable in both states: the income of the
 * Maryland resident period the income split sources to that state (without wages of a Group II reciprocal state), at
 * most the income that state's return taxes; line 4 the Maryland tax on line 3 (tax table or worksheet); lines 5-8 the
 * 2% capital gain tax (2025 on); line 9 Form 502 lines 21 + 21b; line 10 the tentative State credit; line 15 the other
 * state's tax (a part-year resident: the share of it on line 2 income, a reading of "do not claim a credit for tax paid
 * on nonresident income included on Line 12"); line 17 = lesser of lines 10 and 16. The local lines 11-13 and 18 (Part
 * BB) are on the county return (WP-L1, src/local-rules/md-county.ts), which reads these lines; line 17 does not depend
 * on them, and lines 14 and 16 here leave out line 13. Lines: `A-<ST>-1` to `A-<ST>-17`.
 */
export function md502crPartA(ctx: StateContext, rules: MdYearRules, o: { taxable: number; capitalGain: number; tax: number; joint: boolean; partYear: boolean }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  let recip = false;
  for (const r of creditableReturns(ctx)) {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && MD_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recip = true; }
    const A: Record<string, number> = {};
    A['1'] = dollars(o.taxable);
    A['2'] = dollars(Math.max(0, Math.min(inc, base.income)));
    if (A['2'] <= 0) continue;
    A['3'] = Math.max(0, A['1'] - A['2']);
    A['4'] = mdTax(A['3'], o.joint, rules);
    A['5'] = dollars(o.capitalGain);
    A['6'] = A['5'] > 0 ? dollars(Math.min(A['5'], Math.max(0, num(by['7'])))) : 0;
    A['7'] = Math.max(0, A['5'] - A['6']);
    A['8'] = rules.capitalGainTax ? dollars(A['7'] * rules.capitalGainTax.rate) : 0;
    A['9'] = dollars(o.tax);
    A['10'] = Math.max(0, A['9'] - A['4'] - A['8']);
    A['14'] = A['10'];
    A['15'] = dollars(o.partYear && base.income > 0 ? base.tax * Math.min(1, A['2'] / base.income) : base.tax);
    A['16'] = Math.min(A['15'], A['14']);
    A['17'] = Math.min(A['10'], A['16']);
    Object.entries(A).forEach(([k, v]) => { out.lines[`A-${r.state}-${k}`] = v; });
    out.total += A['17'];
    out.credited.push({ fromState: r.state, sourceTaxPaid: base.tax, homeAttributableTax: A['10'], creditAllowed: A['17'] });
    out.notes.push(`Credit for tax paid to ${r.state} (Form 502CR Part A): income taxed by both states ${A['2']}; Maryland tax ${A['9']} less the tax without it ${A['4'] + A['8']} = ${A['10']}; ${r.state} tax ${A['15']}; credit ${A['17']}.`);
  }
  if (out.credited.length) out.notes.push('502CR Part A takes the other state\'s tax and income from its return as figured here (its tax after its own credits, its income as its return defines it); the local tax credit (Part A line 18, Part BB) is on the county return.');
  if (recip) out.notes.push('502CR Part A leaves out wages earned in the District of Columbia, Pennsylvania, Virginia or West Virginia: the reciprocal agreements exempt them there (Group II).');
  return out;
}

/** Form 505NR line 2: the nonresident tax table runs to $50,000; at $50,000 or more the computation worksheet (19A). */
export function mdNonresidentTableTax(taxable: number, joint: boolean, rules: MdYearRules): number {
  if (taxable >= 50000) return dollars(mdScheduleTax(taxable, joint ? rules.schedule.joint : rules.schedule.single));
  return mdTax(taxable, joint, rules);
}

/** Form 505 lines 1-14: the federal lines (Instruction 11) each column reads. */
const NR_INCOME: [string, string[]][] = [
  ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-1']], ['5', ['s1-2a']], ['6', ['s1-3']], ['7', ['7']], ['8', ['s1-4']],
  ['9', ['4b', '5b']], ['10', ['s1-5']], ['11', ['s1-6']], ['12', ['s1-7']], ['13', ['6b']], ['14', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
];
/** Instruction 11: refunds, pensions, annuities, IRA distributions, unemployment and Social Security are not Maryland-source for a nonresident. */
const NOT_MD_SOURCE = ['s1-1', '4b', '5b', 's1-7', '6b'];

/** 6-place factor, between 0 and 1 (Worksheet 14A, Form 505NR lines 9 and 15). */
function mdFactor6(n: number, d: number): number {
  if (n <= 0) return 0;
  if (d <= 0) return 1;
  return Math.min(1, Math.round((n / d) * 1e6 + 1e-9) / 1e6);
}

/**
 * WP-M2: the nonresident return, Form 505 with Form 505NR (2024 and 2025 forms and nonresident booklets; 2026 on the
 * 2025 form). Columns 1-3 of lines 1-17 from the income split (`ctx.nonresident`); line 18 the non-Maryland losses and
 * adjustments, line 19 typed additions, line 23 subtractions (the 505SU Part II child care and 529 subtractions
 * prorated by Maryland AGI / federal AGI, typed ones as entered); Worksheet 14A AGI factor (line 25 / line 17 column 1)
 * on the deduction and exemptions; line 31 taxable net income. 505NR: tax on line 31 (table under $50,000), Maryland
 * income factor (line 8 / line 3), Maryland taxable net income (line 13), nonresident factor (line 13 / line 1),
 * Maryland tax (line 16) and the special nonresident tax (line 17). Credits: the poverty level credit (Worksheet 20A,
 * prorated) and the 502CR credits open to nonresidents; no earned income credit, no Part A, B or M credit.
 */
export function computeMdNonresident(ctx: StateContext, rules: MdYearRules): StateComputation {
  const nr = ctx.nonresident!;
  const fed = ctx.federal;
  const year = ctx.year;
  const fs = ctx.input.filingStatus;
  const dependentTaxpayer = !!ctx.input.taxpayer?.canBeClaimedAsDependent;
  const status = mdFilingStatus(fs, dependentTaxpayer);
  const mfj = fs === 'married_joint';
  const mfs = fs === 'married_separate';
  const L = rules.nonresident.lines;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const NR: Record<string, number> = {};
  const typed = panelRows(ctx, 'md-other-lines');
  const typedLine = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  const people: PersonRole[] = mfj ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ageOf = (who: PersonRole) => mdAge((who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer)?.dateOfBirth, year);

  // ---- Lines 1-17, three columns (Instruction 11).
  let sum1 = 0;
  let sum2 = 0;
  let nonMdIncome = 0;
  let nonMdLoss = 0;
  let notSourced = false;
  for (const [ln, keys] of NR_INCOME) {
    const c1 = dollars(keys.reduce((t, k) => t + num(nr.lines[k]?.federal), 0));
    let c2 = dollars(keys.filter(k => !NOT_MD_SOURCE.includes(k)).reduce((t, k) => t + num(nr.lines[k]?.state), 0));
    if (keys.some(k => NOT_MD_SOURCE.includes(k) && num(nr.lines[k]?.state) !== 0)) notSourced = true;
    if (ln === '14') {
      lines['15-1'] = dollars(federalAdjustedGrossIncomeOnForm(fed)) + dollars(num(nr.lines['adj']?.federal));
    }
    lines[`${ln}-1`] = ln === '14' ? lines['15-1'] - sum1 : c1;
    lines[`${ln}-2`] = c2;
    lines[`${ln}-3`] = lines[`${ln}-1`] - c2;
    sum1 += lines[`${ln}-1`];
    sum2 += c2;
    if (lines[`${ln}-3`] > 0) nonMdIncome += lines[`${ln}-3`]; else nonMdLoss -= lines[`${ln}-3`];
  }
  lines['15-2'] = sum2;
  lines['15-3'] = lines['15-1'] - sum2;
  lines['16-1'] = dollars(num(nr.lines['adj']?.federal));
  lines['16-2'] = dollars(num(nr.lines['adj']?.state));
  lines['16-3'] = lines['16-1'] - lines['16-2'];
  lines['17-1'] = lines['15-1'] - lines['16-1'];
  lines['17-2'] = lines['15-2'] - lines['16-2'];
  lines['17-3'] = lines['17-1'] - lines['17-2'];

  // ---- Additions (Instruction 12): line 18 non-Maryland losses and adjustments; line 19 typed (Maryland-source part).
  lines['18'] = dollars(nonMdLoss + Math.max(0, lines['16-3']));
  lines['19'] = typedLine('A3') + typedLine('A4') + typedLine('A5');
  lines['20'] = lines['18'] + lines['19'];
  lines['21'] = lines['17-1'] + lines['20'];

  // ---- Subtractions (Instruction 13): line 22 military income of a nonresident (not asked); line 23 Form 505SU. Part
  // II items are prorated by line 17 column 2 / column 1: child care (f) and the 529 / ABLE contributions (xa, xb, xd).
  const share = lines['17-1'] > 0 ? Math.min(1, Math.max(0, lines['17-2'] / lines['17-1'])) : 0;
  const careLine6 = pos(fed.creditsCalc.form2441?.['6']);
  const care = careLine6 > 0 ? Math.min(careLine6, pos(fed.dependentsCalc.careQualifyingPersons) >= 2 ? rules.careSubtraction.twoOrMore : rules.careSubtraction.one) : 0;
  const savings = panelRows(ctx, 'md-529').reduce((s, r) => s + Math.min(pos(r.amount), rules.savingsPlanMax), 0)
    + panelItems(ctx, 'state-529-general').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : Math.min(pos(p.amount), rules.savingsPlanMax)), 0);
  lines['SU-f'] = dollars(care * share);
  lines['SU-x'] = dollars(savings * share);
  lines['22'] = 0;
  lines['23'] = lines['SU-f'] + lines['SU-x'] + typedLine('SU');
  lines['24'] = lines['22'] + lines['23'];
  lines['25'] = lines['21'] - lines['24'];

  // ---- Deduction (Instructions 14-16): standard or itemized, times the AGI factor (Worksheet 14A).
  const agiFactor = lines['25'] <= 0 ? 0 : mdFactor6(lines['25'], lines['17-1']);
  lines['14A-3-x1000000'] = Math.round(agiFactor * 1e6);
  const po = rules.itemizedPhaseout;
  const fedItemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const schA = fed.itemizedCalc.scheduleALines || {};
  const salesTax = !!ctx.input.itemizedDeductions?.salesTaxElection;
  lines['26a'] = mdStandardDeduction(lines['25'], status.joint, rules);
  lines['26b'] = fedItemized ? dollars(pos(schA['17'])) : 0;
  lines['26c'] = fedItemized && !salesTax ? dollars(Math.min(pos(schA['5a']), pos(schA['5e']))) : 0;
  const phaseout = fedItemized && po ? dollars(Math.max(0, lines['17-1'] - (mfs ? po.thresholdMfs : po.threshold)) * po.rate) : 0;
  const netItemized = Math.max(0, lines['26b'] - lines['26c'] - phaseout);
  if (po) { lines['26d'] = phaseout; lines['26e'] = netItemized; } else lines['26d'] = netItemized;
  const choice = String((panelRows(ctx, 'md-deduction')[0] || {}).choice || 'auto');
  const itemize = fedItemized && (choice === 'itemized' || (choice !== 'standard' && netItemized > lines['26a']));
  lines['26'] = dollars((itemize ? netItemized : lines['26a']) * agiFactor);
  lines['26-itemized'] = itemize ? 1 : 0;
  lines['27'] = lines['25'] - lines['26'];

  // ---- Exemptions (Instruction 10, chart 10A on federal AGI; Form 502B).
  const each = mdExemptionEach(lines['17-1'], status.joint, dependentTaxpayer, rules);
  const deps = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent) : [];
  const depList = ctx.input.dependents?.list || [];
  const depCount = fed.dependentsCalc.fromList ? deps.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  const dep65 = deps.filter(d => { const a = mdAge(depList.find(p => p.id === d.id)?.dateOfBirth, year); return a !== null && a >= 65; }).length;
  const filerCount = dependentTaxpayer ? 0 : (mfj ? 2 : 1);
  const blindBoxes = (ctx.input.taxpayer?.blind ? 1 : 0) + (mfj && ctx.input.spouse?.blind ? 1 : 0);
  const ageBoxes = people.filter(w => { const a = ageOf(w); return a !== null && a >= 65; }).length;
  lines['EX-A'] = filerCount * each;
  lines['EX-B'] = (ageBoxes + blindBoxes) * rules.exemption.ageBlind;
  lines['EX-C'] = (depCount + dep65) * each;
  lines['EX-D'] = lines['EX-A'] + lines['EX-B'] + lines['EX-C'];
  lines['28'] = lines['EX-D'];
  lines['29-x1000000'] = lines['14A-3-x1000000'];
  lines['30'] = dollars(lines['28'] * agiFactor);
  lines['31'] = lines['27'] - lines['30'];

  // ---- Form 505NR.
  NR['1'] = lines['31'];
  NR['2'] = NR['1'] > 0 ? mdNonresidentTableTax(NR['1'], status.joint, rules) : 0;
  NR['3'] = lines['17-1'];
  const earned = people.reduce((s, w) => s + Math.max(0, pos(fed.personIncome?.[w]?.wages) + Math.max(0, num(fed.personIncome?.[w]?.selfEmploymentProfit))), 0);
  NR['3a'] = dollars(earned);
  NR['4'] = lines['21'];
  NR['5'] = lines['22'];
  NR['6a'] = lines['23'];
  NR['6b'] = dollars(nonMdIncome);
  NR['7'] = NR['5'] + NR['6a'] + NR['6b'];
  NR['8'] = NR['4'] - NR['7'];
  const mdFactor = NR['8'] <= 0 ? 0 : mdFactor6(NR['8'], NR['3']);
  NR['9-x1000000'] = Math.round(mdFactor * 1e6);
  // 2024: "recalculate the standard deduction based on the income on line 8" (line 8a); 2025 on: Form 505 line 26a.
  if (rules.standard.kind === 'percent') NR['8a'] = mdStandardDeduction(NR['8'], status.joint, rules);
  if (itemize) NR['10b'] = dollars(netItemized * mdFactor);
  else NR['10a'] = dollars((NR['8a'] ?? lines['26a']) * mdFactor);
  NR['11'] = NR['8'] - (itemize ? NR['10b'] : NR['10a']);
  // The form says line 12 is Form 505 line 28 times line 9 (its instructions print "Line 29", the AGI factor line).
  NR['12'] = dollars(lines['28'] * mdFactor);
  NR['13'] = NR['11'] - NR['12'];
  NR['14'] = NR['2'];
  const nrFactor = NR['1'] > 0 && NR['13'] > 0 ? mdFactor6(NR['13'], NR['1']) : 0;
  NR['15-x1000000'] = Math.round(nrFactor * 1e6);
  NR['16'] = dollars(NR['14'] * nrFactor);
  NR['17'] = NR['13'] > 0 ? dollars(NR['13'] * rules.nonresident.specialRate) : 0;

  // ---- Lines 31a-37: tax and credits.
  const cr = panelRows(ctx, 'md-credits')[0] || {};
  const cg = rules.capitalGainTax;
  lines['32a'] = NR['16'];
  lines['32b'] = NR['17'];
  lines['32c'] = dollars(pos(cr.recapture));
  if (cg) {
    lines['31a'] = lines['17-1'] > cg.agiOver && lines['7-2'] > 0 ? Math.max(0, lines['7-2'] - dollars(pos(cr.capitalGainExcluded))) : 0;
    lines['32d'] = dollars(lines['31a'] * cg.rate);
  }
  const taxTotal = lines['32a'] + lines['32b'] + lines['32c'] + (cg ? lines['32d'] : 0);
  lines[L.totalTax] = taxTotal;
  // Line 33: poverty level credit (Worksheet 20A), 5% of earned income times the Maryland income factor.
  const persons = (mfj ? 2 : 1) + depCount;
  const P: Record<string, number> = {};
  P['1'] = lines['21'];
  P['2'] = NR['3a'];
  P['3'] = mdPovertyLevel(persons, rules);
  P['4'] = Math.max(P['1'], P['2']);
  P['5'] = !dependentTaxpayer && P['3'] >= P['4'] && P['2'] > 0 ? dollars(P['2'] * rules.poverty.rate) : 0;
  P['6'] = dollars(P['5'] * mdFactor);
  lines['33'] = P['6'];
  // Line 34: 502CR Part AA, the credits open to nonresidents (Instruction 20 c-l: not Parts A, B or M).
  lines['34'] = dollars(pos(cr.ltcCredit) + pos(cr.otherNonrefundable) + pos(panelSum(ctx, 'state-credit-general')));
  lines['36'] = lines['33'] + lines['34'];
  lines['37'] = Math.max(0, taxTotal - lines['36']);

  // ---- Contributions, payments, refund (Instructions 21-23).
  const pay = panelRows(ctx, 'md-payments')[0] || {};
  const contribKeys = ['chesapeake', 'disabilities', 'cancer', 'fairCampaign', 'veterans'].slice(0, L.contributions.length);
  L.contributions.forEach((ln, i) => { lines[ln] = dollars(pos(pay[contribKeys[i]])); });
  const contributions = L.contributions.reduce((s, ln) => s + lines[ln], 0);
  lines[L.total] = lines['37'] + contributions;
  const wh = stateWithholding(ctx);
  lines[L.withheld] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: L.estimated, priorYearOverpayment: L.estimated, extension: L.estimated });
  lines[L.estimated] = dollars(other.reduce((s, p) => s + p.amount, 0));
  // Part CC for nonresidents: lines 2-5 and 9 (not the student loan, care or child tax credits).
  const refundable = dollars(pos(cr.pteCredit) + pos(cr.otherRefundable));
  lines[L.refundable] = refundable;
  lines[L.payments] = lines[L.withheld] + lines[L.estimated] + refundable;
  lines[L.balanceDue] = Math.max(0, lines[L.total] - lines[L.payments]);
  lines[L.overpayment] = Math.max(0, lines[L.payments] - lines[L.total]);
  lines[L.applied] = Math.min(dollars(pos(pay.applyToNextYear)), lines[L.overpayment]);
  lines[L.refund] = lines[L.overpayment] - lines[L.applied];

  notes.push(`Nonresident: Form 505 figures the tax on all your income (line 31, $${lines['31']}); Form 505NR keeps the share of Maryland taxable net income ($${NR['13']}, factor ${nrFactor.toFixed(6)}) and adds the ${(rules.nonresident.specialRate * 100).toFixed(2)}% special nonresident tax on it.`);
  if (nr.reciprocalWages) notes.push('Your Maryland wages are exempt under the reciprocal agreement with your home state (Form 505 Instruction 11: they go in the non-Maryland column); other Maryland income stays taxed. A resident of DC, Pennsylvania or Virginia who kept a place of abode in Maryland for 183 days or more is a statutory resident instead (not asked).');
  if (notSourced) notes.push('Refunds, pensions, IRA distributions, unemployment and Social Security are not Maryland-source income for a nonresident (Instruction 11): left in the non-Maryland column.');
  if (lines['19'] || typedLine('SU')) notes.push('Form 505 lines 19 and 23: typed additions and subtractions are taken as entered; enter only the part that applies to Maryland-source income.');
  if (lines['SU-f'] || lines['SU-x']) notes.push('Form 505SU Part II: the child care and 529 / ABLE subtractions are prorated by Maryland AGI over federal AGI (line 17).');
  notes.push('If you live in a locality that taxes Maryland residents\' income (for example Philadelphia or Pittsburgh), you file Form 515 and pay the county rate where you work instead of the special nonresident tax; the app does not figure Form 515.');
  if (pos(fed.creditsCalc.eitc) > 0) notes.push('The Maryland earned income credit is not available to nonresidents (Instruction 20).');
  if (contributions > 0 || lines[L.applied] > 0) notes.push(`Contributions of $${contributions} and $${lines[L.applied]} applied to next year's estimated tax are taken from the overpayment.`);
  rules.provisional.forEach(n => notes.push(n));

  const otherTaxes: StateLine[] = contributions ? [{ line: L.total, label: 'Contributions (Chesapeake Bay, Developmental Disabilities, Cancer, Fair Campaign, Veterans funds)', amount: contributions }] : [];
  const credits: StateCredit[] = [
    { id: 'poverty', line: '33', label: 'Poverty level credit (Worksheet 20A, prorated)', amount: lines['33'], refundable: false },
    { id: 'other_502cr', line: '34', label: 'Form 502CR Part AA credits', amount: lines['34'], refundable: false },
    { id: 'refundable_other', line: L.refundable, label: 'PTE and other refundable credits (502CR Part CC)', amount: refundable, refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines[L.withheld] > 0) payments.push({ id: 'withholding', line: L.withheld, label: 'Maryland tax withheld', amount: lines[L.withheld], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: L.estimated }));
  const allLines = Object.assign(lines, Object.fromEntries(Object.entries(NR).map(([k, v]) => [`NR-${k}`, v])), Object.fromEntries(Object.entries(P).map(([k, v]) => [`20A-${k}`, v])));
  const st = (line: string, label: string): StateLine => ({ line, label, amount: allLines[line] });
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 505 line 17: federal adjusted gross income', amount: lines['17-1'] },
    stateIncome: NR['8'],
    deductions: itemize ? NR['10b'] : NR['10a'],
    exemptions: NR['12'],
    taxableIncome: Math.max(0, NR['13']),
    taxBeforeCredits: taxTotal,
    credits,
    otherTaxes,
    payments,
    lines: allLines,
    steps: [
      st('17-1', 'Federal adjusted gross income'), st('17-2', 'Maryland income (column 2)'), st('31', 'Taxable net income (all income)'),
      st('NR-2', 'Tax on all income'), st('NR-8', 'Maryland adjusted gross income'), st('NR-13', 'Maryland taxable net income'),
      st('NR-16', 'Maryland tax (505NR line 16)'), st('NR-17', 'Special nonresident tax'), st(L.totalTax, 'Total Maryland tax'),
      st('36', 'Credits'), st('37', 'Maryland tax after credits'), st(L.withheld, 'Maryland tax withheld'),
      st(L.balanceDue, 'Balance due'), st(L.overpayment, 'Overpayment'),
    ],
    notes,
    // For another state's credit: Maryland AGI (505NR line 8) and the tax after credits (line 37).
    creditBase: { income: Math.max(0, NR['8']), tax: lines['37'] },
  };
}

/** Months of Maryland residence for the pension exclusion (Instruction 13): a month counts when the periods cover 15 days or more of it. */
export function mdResidentMonths(periods: { startDay: number; endDay: number }[], year: number): number {
  return monthsOfResidence(periods, year, 'at_least_15_days');
}

const PANELS: StatePanelDef[] = [
  {
    key: 'md-retirement', section: 'adjustments', title: 'MD retirement income (pension exclusion, military, public safety)',
    officialTitle: 'Form 502 line 10a (Worksheet 13A); Form 502SU codes u, v; Form 502R',
    shortExplanation: 'Pensions from employer plans (401(a), 403(b), 457(b)) qualify for the pension exclusion at 65 or if totally disabled; IRAs do not. Mark a 1099-R that is military retirement (up to $12,500, $20,000 at 55), public safety retirement (up to $15,000 at 55), not from a qualifying plan, or Tier II railroad retirement.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Maryland treatment', kind: 'select', options: [['military', 'Code u: military retirement'], ['public_safety', 'Code v: public safety employee retirement'], ['not_qualifying', 'Not a qualifying employee retirement plan (no pension exclusion)'], ['railroad', 'Railroad retirement Tier II (line 11)']] },
    ],
  },
  {
    key: 'md-facts', section: 'adjustments', title: 'MD additions and subtractions facts',
    officialTitle: 'Form 502 lines 2, 10a; Form 502SU code ab',
    shortExplanation: 'Facts the federal return does not hold: the part of tax-exempt interest that is from Maryland bonds (not added), fund dividends from U.S. obligations (subtracted), and total disability for the pension exclusion.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'mdBondInterest', label: 'Part of tax-exempt interest from Maryland state or local bonds', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends from U.S. government obligations', kind: 'money' },
      { key: 'taxpayerDisabled', label: 'I am totally disabled (physician certification)', kind: 'check' },
      { key: 'spouseDisabled', label: 'My spouse is totally disabled (physician certification)', kind: 'check' },
    ],
  },
  {
    key: 'md-529', section: 'adjustments', title: 'MD 529 and ABLE contributions',
    officialTitle: 'Form 502SU codes xa, xb, xd',
    shortExplanation: 'Contributions to the Maryland College Investment Plan, Maryland Prepaid College Trust or Maryland ABLE: up to $2,500 per contributor per beneficiary (per contract for the Prepaid Trust). One row per beneficiary and contributor.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add contribution',
    fields: [
      { key: 'plan', label: 'Plan', kind: 'select', options: [['xb', 'xb: Maryland College Investment Plan'], ['xa', 'xa: Maryland Prepaid College Trust (per contract)'], ['xd', 'xd: Maryland ABLE account']] },
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'amount', label: 'Amount contributed this year', kind: 'money' },
    ],
  },
  {
    key: 'md-other-lines', section: 'adjustments', title: 'Other MD additions and subtractions',
    officialTitle: 'Form 502 lines 3-5, 10b, 13 (Form 502SU)',
    shortExplanation: 'Items the federal inputs do not hold (state retirement pickup, pass-through and decoupling modifications, other 502SU codes), one row per item.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'code', label: 'Code letter', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
      canceledDebtInTypedAmountField('this subtraction (Form 502SU codes nn and qq)'),
    ],
  },
  {
    key: 'md-deduction', section: 'itemized', title: 'MD standard or itemized deduction',
    officialTitle: 'Form 502 line 17 (17a-17c)',
    shortExplanation: 'You may itemize on Maryland only if you itemized federally. Maryland removes state and local income taxes and, from 2025, reduces itemized deductions by 7.5% of federal AGI over $200,000 ($100,000 MFS).',
    ratingKey: 'itemized-mortgage', size: 'sm',
    fields: [{ key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Itemized deductions']] }],
  },
  {
    key: 'md-dependents', section: 'credits', title: 'MD child tax credit facts',
    officialTitle: 'Form 502CR Part CC line 8 (Worksheet 21C)',
    shortExplanation: 'The Maryland child tax credit is for dependents under 6, or 6 to 16 with a disability (assessment required). Mark each disabled child.',
    ratingKey: 'credits-children', size: 'sm', repeatable: true, addLabel: '+ Add child',
    fields: [
      { key: 'dependentId', label: 'Dependent (number in the Dependents list)', kind: 'number' },
      { key: 'disabledChild', label: 'Child with a disability needing special education', kind: 'check' },
    ],
  },
  {
    key: 'md-credits', section: 'credits', title: 'MD other credits and capital gain tax',
    officialTitle: 'Form 502CR Parts E, AA, CC; Form 502CG; line 21a',
    shortExplanation: 'Credits from certificates or other forms (long-term care insurance, student loan debt relief, pass-through entity tax), credit recapture, and capital gain excluded from the 2% tax on Form 502CG (primary residence, retirement plans, livestock, easement land, business property).',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'ltcCredit', label: 'Part E: long-term care insurance credit', kind: 'money' },
      { key: 'otherNonrefundable', label: 'Other 502CR nonrefundable credits (Parts C, D, F-L)', kind: 'money' },
      { key: 'studentLoanDebtRelief', label: 'Part CC line 1: student loan debt relief credit (certificate)', kind: 'money' },
      { key: 'pteCredit', label: 'Part CC line 9: PTE tax paid on your share (Schedule K-1 510/511)', kind: 'money' },
      { key: 'otherRefundable', label: 'Other Part CC refundable credits (lines 2-5)', kind: 'money' },
      { key: 'recapture', label: 'Line 21a: recaptured credit (Part DD)', kind: 'money' },
      { key: 'capitalGainExcluded', label: 'Form 502CG lines 2-7: net capital gain not subject to the 2% tax', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('MD'),
    title: 'MD estimated payments, contributions and refund choices',
    officialTitle: 'Form 502 estimated payments, contributions, overpayment applied',
    fields: [
      ...(paymentsPanel('MD').fields || []),
      { key: 'applyToNextYear', label: 'Part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'chesapeake', label: 'Chesapeake Bay and Endangered Species Fund', kind: 'money' },
      { key: 'disabilities', label: 'Developmental Disabilities Services and Support Fund', kind: 'money' },
      { key: 'cancer', label: 'Maryland Cancer Fund', kind: 'money' },
      { key: 'fairCampaign', label: 'Fair Campaign Financing Fund', kind: 'money' },
      { key: 'veterans', label: 'Maryland Veterans Trust Fund (2025 on)', kind: 'money' },
    ],
  },
];

export const MD: StateModule<MdYearRules> = {
  code: 'MD',
  name: 'Maryland',
  forms: { resident: 'Form 502', nonresident: 'Form 505' },
  years: MD_RULES,
  computeResident: computeMd,
  // WP-M1: Form 502 for a part-year resident (Instruction 26): computeMd reads ctx.partYear.
  partYear: { method: 'prorated_deductions', form: 'Form 502 (part-year resident)', compute: computeMd },
  // WP-M2: Form 505 with Form 505NR. 'income_ratio': the tax on all income times Maryland taxable net income over it.
  nonresident: { method: 'income_ratio', form: 'Form 505 with Form 505NR (nonresident)', compute: computeMdNonresident },
  // WP-M2: Form 502CR Part A; computeMd calls md502crPartA at line 24.
  otherStateCredit: {
    form: 'Form 502CR Part A',
    compute: (ctx, rules, home) => md502crPartA(ctx, rules, { taxable: home.income, capitalGain: 0, tax: home.tax, joint: mdFilingStatus(ctx.input.filingStatus, false).joint, partYear: ctx.residency === 'part_year' }),
  },
  // Not used while `nonresident` is set. Pre-M2: Maryland-source income less the year's standard deduction.
  legacyNonresidentTax: (sourced, status, rules) => {
    const joint = status === 'married_joint' || status === 'head_of_household' || status === 'qualifying_surviving_spouse';
    const s = rules.standard;
    const deduction = s.kind === 'flat' ? (joint ? s.joint : s.single) : (joint ? s.joint[1] : s.single[1]);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: mdScheduleTax(taxable, joint ? rules.schedule.joint : rules.schedule.single), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Form 502 instructions; Administrative Release 18: Maryland takes the federal deduction, and adds back only "a
    // double benefit".
    netOperatingLoss: {
      kind: 'follows_federal',
      sentenceOnReturn: () => 'If part of the loss was already deducted on an earlier Maryland return, or came from a difference between Maryland and federal rules, add that part back (Form 502 line 5) under the Maryland inputs.',
    },
  },
  reciprocalWith: ['DC', 'PA', 'VA', 'WV'],
  panels: PANELS,
};
