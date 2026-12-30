/**
 * Connecticut (WP-S3): resident Form CT-1040 for tax years 2024, 2025 and 2026, line by line, with Schedule 1
 * (modifications), Schedule 3 (property tax credit), Schedule 4 (use tax), Schedule CT-EITC, the Social Security Benefit
 * Adjustment Worksheet, the Pension and Annuity Worksheet, the Tax Calculation Schedule (Tables A to E) and the tax tables.
 *
 * Sources, read 2026-11-30 on portal.ct.gov (-/media/drs/forms/<year>/income/...):
 * - Form CT-1040 instructions 2024 (Rev. 01/25), 2025 (Rev. 12/25) and 2026 (Rev. 12/26): lines 1-30 (pp. 2-5),
 *   Schedule 1 lines 31-50 (pp. 7-11), Schedule 2 (pp. 11-13), Schedule 3 (pp. 14-15), Schedule 4 and the use tax
 *   worksheet (pp. 15, 28), Schedule CT-EITC (pp. 16-17), the Tax Calculation Schedule (pp. 19-23), the Social Security
 *   Benefit Adjustment Worksheet and the Pension and Annuity Worksheet with its phase-out table (pp. 24-25), the Property
 *   Tax Credit Table (p. 27).
 * - Form CT-1040 TCS 2024 (Rev. 12/24), 2025 (Rev. 12/25), 2026 (Rev. 12/26): Tables A-E. Every figure is the same in
 *   the three years (compared number by number).
 * - Connecticut income tax tables 2024, 2025, 2026 (<year>-income-tax-tables.pdf): "ALL EXEMPTIONS AND CREDITS ARE
 *   INCLUDED", $50 rows of CT AGI from $12,000 to $102,000. Every one of the 7,200 cells of the 2026 table equals the Tax
 *   Calculation Schedule figured at the row midpoint, unrounded, then rounded half up; the 2024 and 2025 tables are
 *   images and the rows read from them match the same rule.
 * - Form CT-1040 2024, 2025, 2026 (ct-1040_<mm><yy>.pdf): the 2026 form adds lines 20e and 20f.
 * - Resident tax information page (portal.ct.gov/drs/individuals/resident-income-tax/tax-information): Who Must File,
 *   the gross income test, What's New for 2025 (the $250 EITC amount for a qualifying child, from 2025).
 *
 * Connecticut starts from federal AGI (line 1), adds and subtracts the Schedule 1 modifications to reach Connecticut AGI
 * (line 5), and figures the tax on the Tax Calculation Schedule: a personal exemption (Table A) that phases out with CT
 * AGI, the rate schedule (Table B), the add-back of the 2% bracket (Table C) and the benefit recapture (Table D), less a
 * personal tax credit (Table E). Up to $102,000 of CT AGI the instructions give the tax tables instead.
 *
 * Part-year residents (WP-M1): Form CT-1040NR/PY with Schedules CT-SI and CT-1040AW, `computeCtPartYear`.
 *
 * Nonresidents and the credit for income taxes paid to qualifying jurisdictions (WP-M2), read 2026-12-03 on portal.ct.gov:
 * - Form CT-1040NR/PY instructions 2024 (Rev. 12/24), 2025 (Rev. 12/25) and 2026 (Rev. 12/26): lines 5-12 ("Nonresidents
 *   or part-year residents must calculate the tax in the same manner as resident individuals. Then ... prorate the
 *   tax"), Schedule CT-SI for nonresidents (line 1 wages for services performed in Connecticut; interest and dividends
 *   only from a business carried on in Connecticut), the Employee Apportionment Worksheet, and Schedule 2 lines 53-61
 *   (part-year residents only: "Nonresidents may not claim a credit for income taxes paid to other jurisdictions").
 * - Form CT-1040 instructions 2024, 2025 and 2026: Schedule 2 lines 51-59 and the Schedule 2 Worksheet.
 * - Conn. Gen. Stat. 12-711(b)(2) (cga.ct.gov, chapter 229): the 15-day rule for nonresident employees and the
 *   convenience-of-the-employer test for residents of a state that uses a similar test. Neither is on the form's lines and
 *   the app has no days input, so wages are the W-2 Connecticut wages (box 16); the return says so in a note.
 * Connecticut has no reciprocal agreement: no form or page read lists one, and the nonresident return taxes all
 * Connecticut-source wages whatever the home state.
 *
 * Left to other packages: the return itself (WP-O3). Connecticut has no local income tax.
 */
import type { BracketDef, FilingStatus, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { bracketTax, creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';

const CTDRS = 'https://portal.ct.gov/-/media/drs/forms';
const SRC = (year: number, file: string) => `${CTDRS}/${year}/income/${file}`;

/** The four columns of every Connecticut table. Qualifying surviving spouse uses the married-joint column. */
export type CtColumn = 'single' | 'mfj' | 'mfs' | 'hoh';

/**
 * A stepped table as printed: from `start` (exclusive) the amount grows by `per` for each `width` of CT AGI or part of
 * it, for at most `count` steps (the last step is the open-ended row up to the next segment).
 */
export interface CtStepSegment { start: number; width: number; per: number; count: number }

export interface CtYearRules extends StateYearRulesBase {
  /** Table A: exemption, and CT AGI above which it falls by $1,000 for each $1,000 or part of $1,000. */
  exemption: Record<CtColumn, { amount: number; phaseStart: number }>;
  /** Table B: the rate schedule for each column. */
  brackets: Record<CtColumn, BracketDef[]>;
  /** Table C: 2% tax rate phase-out add-back. */
  addBack: Record<CtColumn, CtStepSegment[]>;
  /** Table D: tax recapture. */
  recapture: Record<CtColumn, CtStepSegment[]>;
  /**
   * Table E: personal tax credit decimals. `over` is the CT AGI the table starts above; `rows` are [upper bound (less than
   * or equal to), decimal]; above the last row the decimal is 0.
   */
  personalCredit: Record<CtColumn, { over: number; rows: [number, number][] }>;
  /** The tax tables cover CT AGI up to this amount (line 6 instructions: "less than or equal to $102,000"). */
  taxTableLimit: number;
  /** Pension and Annuity Worksheet: share of taxable IRA distributions (50% in 2024, 75% in 2025, 100% in 2026). */
  iraShare: number;
  /** Pension and Annuity Phase-Out Table: [federal AGI less than or equal to, decimal]; above the last row 0. */
  pensionPhase: { singleHoh: [number, number][]; mfj: [number, number][] };
  /** Social Security Benefit Adjustment: fully subtracted when federal AGI is less than this. */
  socialSecurityFull: Record<CtColumn, number>;
  /** Schedule CT-EITC: share of the federal credit, and the amount added with a qualifying child (from 2025). */
  eitc: { rate: number; childAmount: number };
  /** Schedule 3: maximum credit, and the Property Tax Credit Table: [CT AGI less than or equal to, decimal]. */
  propertyTax: { max: number; table: Record<CtColumn, [number, number][]> };
  /** CHET and ABLE subtractions (lines 48 and 48d): per return, single-type and joint. */
  chetLimit: { single: number; joint: number };
  /** Gross income test (Who Must File). */
  filingThreshold: Record<CtColumn, number>;
  /** 2026: lines 20e (licensed family child care home credit) and 20f (farm investment property tax credit). */
  lines20ef: boolean;
  /** Line 20e amount. */
  familyChildCareCredit: number;
}

const TCS_SOURCES = (y: number) => [SRC(y, `${y}-ct-1040-instructions_12${String(y).slice(2)}.pdf`), SRC(y, `ct-1040-tcs_12${String(y).slice(2)}.pdf`), SRC(y, `${y}-income-tax-tables.pdf`)];

const scheduleB = (b: number[]): BracketDef[] => {
  const rates = [0.02, 0.045, 0.055, 0.06, 0.065, 0.069, 0.0699];
  return rates.map((rate, i) => ({ rate, min: i === 0 ? 0 : b[i - 1], max: i < b.length ? b[i] : Infinity }));
};

/** Tables A-E and the other tables of the 2025 booklet; 2024 and 2026 print the same figures (except `iraShare`). */
const BASE: Omit<CtYearRules, 'sources' | 'iraShare' | 'eitc' | 'lines20ef'> = {
  // Table A (TCS p. 1): $15,000 to $30,000, $24,000 to $48,000, $12,000 to $24,000, $19,000 to $38,000; "$44,000 and up",
  // "$71,000 and up", "$35,000 and up", "$56,000 and up" give $0.
  exemption: {
    single: { amount: 15000, phaseStart: 30000 }, mfj: { amount: 24000, phaseStart: 48000 },
    mfs: { amount: 12000, phaseStart: 24000 }, hoh: { amount: 19000, phaseStart: 38000 },
  },
  // Table B (TCS p. 2): 2.00% / 4.5% / 5.5% / 6.0% / 6.5% / 6.9% / 6.99%.
  brackets: {
    single: scheduleB([10000, 50000, 100000, 200000, 250000, 500000]),
    mfs: scheduleB([10000, 50000, 100000, 200000, 250000, 500000]),
    mfj: scheduleB([20000, 100000, 200000, 400000, 500000, 1000000]),
    hoh: scheduleB([16000, 80000, 160000, 320000, 400000, 800000]),
  },
  // Table C (TCS p. 3): single $25 per $5,000 over $56,500 up to $250 ("$101,500 and up"); joint $50 per $5,000 over
  // $100,500 up to $500; separate $25 per $2,500 over $50,250 up to $250; head of household $40 per $4,000 over $78,500
  // up to $400.
  addBack: {
    single: [{ start: 56500, width: 5000, per: 25, count: 10 }],
    mfj: [{ start: 100500, width: 5000, per: 50, count: 10 }],
    mfs: [{ start: 50250, width: 2500, per: 25, count: 10 }],
    hoh: [{ start: 78500, width: 4000, per: 40, count: 10 }],
  },
  // Table D (TCS p. 4): single / separate $25 per $5,000 over $105,000 ($250 from $150,000 to $200,000), then $90 per
  // $5,000 over $200,000 ($2,950 from $345,000 to $500,000), then $50 per $5,000 over $500,000 ($3,400 over $540,000).
  // Joint: $50 / $180 / $100 per $10,000 over $210,000 / $400,000 / $1,000,000. Head of household: $40 / $140 / $80 per
  // $8,000 over $168,000 / $320,000 / $800,000.
  recapture: {
    single: [{ start: 105000, width: 5000, per: 25, count: 10 }, { start: 200000, width: 5000, per: 90, count: 30 }, { start: 500000, width: 5000, per: 50, count: 9 }],
    mfs: [{ start: 105000, width: 5000, per: 25, count: 10 }, { start: 200000, width: 5000, per: 90, count: 30 }, { start: 500000, width: 5000, per: 50, count: 9 }],
    mfj: [{ start: 210000, width: 10000, per: 50, count: 10 }, { start: 400000, width: 10000, per: 180, count: 30 }, { start: 1000000, width: 10000, per: 100, count: 9 }],
    hoh: [{ start: 168000, width: 8000, per: 40, count: 10 }, { start: 320000, width: 8000, per: 140, count: 30 }, { start: 800000, width: 8000, per: 80, count: 9 }],
  },
  // Table E (TCS p. 5), as printed.
  personalCredit: {
    single: { over: 15000, rows: tableE([18800, 19300, 19800, 20300, 20800, 21300, 21800, 22300, 25000, 25500, 26000, 26500, 31300, 31800, 32300, 32800, 33300, 60000, 60500, 61000, 61500, 62000, 62500, 63000, 63500, 64000, 64500]) },
    mfj: { over: 24000, rows: tableE([30000, 30500, 31000, 31500, 32000, 32500, 33000, 33500, 40000, 40500, 41000, 41500, 50000, 50500, 51000, 51500, 52000, 96000, 96500, 97000, 97500, 98000, 98500, 99000, 99500, 100000, 100500]) },
    mfs: { over: 12000, rows: tableE([15000, 15500, 16000, 16500, 17000, 17500, 18000, 18500, 20000, 20500, 21000, 21500, 25000, 25500, 26000, 26500, 27000, 48000, 48500, 49000, 49500, 50000, 50500, 51000, 51500, 52000, 52500]) },
    hoh: { over: 19000, rows: tableE([24000, 24500, 25000, 25500, 26000, 26500, 27000, 27500, 34000, 34500, 35000, 35500, 44000, 44500, 45000, 45500, 46000, 74000, 74500, 75000, 75500, 76000, 76500, 77000, 77500, 78000, 78500]) },
  },
  taxTableLimit: 102000,
  // Pension and Annuity Phase-Out Table (p. 25): "Greater Than or Equal To ... Less Than or Equal To" federal AGI.
  pensionPhase: {
    singleHoh: [[74999, 1], [77499, 0.85], [79999, 0.70], [82499, 0.55], [84999, 0.40], [87499, 0.25], [89999, 0.10], [94999, 0.05], [99999, 0.025]],
    mfj: [[99999, 1], [104999, 0.85], [109999, 0.70], [114999, 0.55], [119999, 0.40], [124999, 0.25], [129999, 0.10], [139999, 0.05], [149999, 0.025]],
  },
  // Line 41 (p. 8): "less than $75,000" single or separate; "less than $100,000" joint, surviving spouse, head of household.
  socialSecurityFull: { single: 75000, mfs: 75000, mfj: 100000, hoh: 100000 },
  // Schedule 3 (pp. 14-15) and the Property Tax Credit Table (p. 27).
  propertyTax: {
    max: 300,
    table: {
      single: [[49500, 0], [59500, 0.15], [69500, 0.30], [79500, 0.45], [89500, 0.60], [99500, 0.75], [109500, 0.90]],
      mfj: [[70500, 0], [80500, 0.15], [90500, 0.30], [100500, 0.45], [110500, 0.60], [120500, 0.75], [130500, 0.90]],
      mfs: [[35250, 0], [40250, 0.15], [45250, 0.30], [50250, 0.45], [55250, 0.60], [60250, 0.75], [65250, 0.90]],
      hoh: [[54500, 0], [64500, 0.15], [74500, 0.30], [84500, 0.45], [94500, 0.60], [104500, 0.75], [114500, 0.90]],
    },
  },
  // Lines 48 and 48d (p. 9): "$5,000 for each individual taxpayer ... $10,000 ... filing jointly or qualifying surviving spouse".
  chetLimit: { single: 5000, joint: 10000 },
  // Gross income test: "exceeds $12,000 ... separately; $15,000 ... single; $19,000 ... head of household; or $24,000".
  filingThreshold: { single: 15000, mfj: 24000, mfs: 12000, hoh: 19000 },
  familyChildCareCredit: 500,
};

function tableE(bounds: number[]): [number, number][] {
  const decimals = [0.75, 0.70, 0.65, 0.60, 0.55, 0.50, 0.45, 0.40, 0.35, 0.30, 0.25, 0.20, 0.15, 0.14, 0.13, 0.12, 0.11, 0.10, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.03, 0.02, 0.01];
  return bounds.map((b, i) => [b, decimals[i]] as [number, number]);
}

export const CT_RULES: Partial<Record<TaxYear, CtYearRules>> = {
  2024: {
    ...BASE,
    sources: [...TCS_SOURCES(2024), SRC(2024, 'ct-1040_1224.pdf')],
    iraShare: 0.50, // 2024 line 48b: "add 50% of the amount reported on federal Form 1040, Line 4b"
    eitc: { rate: 0.40, childAmount: 0 }, // 2024 Schedule CT-EITC line 9: 40%; no line 15a
    lines20ef: false,
  },
  2025: {
    ...BASE,
    sources: [...TCS_SOURCES(2025), SRC(2025, 'ct-1040_1225.pdf')],
    iraShare: 0.75, // 2025 line 48b: "add 75%"
    eitc: { rate: 0.40, childAmount: 250 }, // 2025 line 9: 40%; line 15a: "enter $250"
    lines20ef: false,
  },
  2026: {
    ...BASE,
    sources: [...TCS_SOURCES(2026), SRC(2026, 'ct-1040_1226.pdf')],
    iraShare: 1.00, // 2026 line 48b: "add 100%"
    eitc: { rate: 0.40, childAmount: 250 },
    lines20ef: true, // 2026 line 20e: "Enter $500 ..."; line 20f: Form CT-FIP
  },
};

/** The CT-1040 filing status and the table column it uses. */
export function ctFilingStatus(status: FilingStatus): { code: string; label: string; column: CtColumn; joint: boolean } {
  switch (status) {
    case 'married_joint': return { code: 'MFJ', label: 'Married filing jointly', column: 'mfj', joint: true };
    case 'qualifying_surviving_spouse': return { code: 'QSS', label: 'Qualifying surviving spouse', column: 'mfj', joint: true };
    case 'married_separate': return { code: 'MFS', label: 'Married filing separately', column: 'mfs', joint: false };
    case 'head_of_household': return { code: 'HOH', label: 'Head of household', column: 'hoh', joint: false };
    default: return { code: 'S', label: 'Single', column: 'single', joint: false };
  }
}

/** A stepped table (Tables C and D) at CT AGI `agi`. */
export function ctStepTable(agi: number, segments: CtStepSegment[]): number {
  let amount = 0;
  for (const s of segments) {
    if (agi <= s.start) break;
    amount += s.per * Math.min(s.count, Math.ceil((agi - s.start) / s.width));
  }
  return amount;
}

/** Table A: the personal exemption at CT AGI `agi`. */
export function ctExemption(agi: number, column: CtColumn, rules: CtYearRules): number {
  const e = rules.exemption[column];
  if (agi <= e.phaseStart) return e.amount;
  return Math.max(0, e.amount - 1000 * Math.ceil((agi - e.phaseStart) / 1000));
}

/** Table E: the personal tax credit decimal at CT AGI `agi`. */
export function ctPersonalCreditDecimal(agi: number, column: CtColumn, rules: CtYearRules): number {
  const t = rules.personalCredit[column];
  if (agi <= t.over) return 0;
  const row = t.rows.find(([upTo]) => agi <= upTo);
  return row ? row[1] : 0;
}

/** Tax Calculation Schedule lines 1-10 at CT AGI `agi`. `roundLine4` rounds Table B to whole dollars as the TCS examples do. */
export function ctTaxCalculation(agi: number, column: CtColumn, rules: CtYearRules, roundLine4: boolean): Record<string, number> {
  const T: Record<string, number> = {};
  T['1'] = agi;
  T['2'] = ctExemption(agi, column, rules);
  T['3'] = Math.max(0, T['1'] - T['2']);
  const b = bracketTax(T['3'], rules.brackets[column]);
  T['4'] = roundLine4 ? dollars(b) : b;
  T['5'] = ctStepTable(agi, rules.addBack[column]);
  T['6'] = ctStepTable(agi, rules.recapture[column]);
  T['7'] = T['4'] + T['5'] + T['6'];
  T['8'] = ctPersonalCreditDecimal(agi, column, rules);
  T['9'] = roundLine4 ? dollars(T['7'] * T['8']) : T['7'] * T['8'];
  T['10'] = T['7'] - T['9'];
  return T;
}

/**
 * Line 6: the tax tables for CT AGI up to $102,000 (the Tax Calculation Schedule at the midpoint of the $50 row, rounded
 * half up; nothing is due up to $12,000), the Tax Calculation Schedule above.
 */
export function ctIncomeTax(agi: number, column: CtColumn, rules: CtYearRules): number {
  const x = Math.max(0, agi);
  if (x > rules.taxTableLimit) return dollars(ctTaxCalculation(x, column, rules, true)['10']);
  if (x <= 12000) return 0;
  const hi = Math.ceil(x / 50) * 50;
  return dollars(ctTaxCalculation(hi - 25, column, rules, false)['10']);
}

/** Pension and Annuity Phase-Out Table decimal for federal AGI `agi`. */
export function ctPensionDecimal(agi: number, column: CtColumn, rules: CtYearRules): number {
  const rows = column === 'mfj' ? rules.pensionPhase.mfj : rules.pensionPhase.singleHoh;
  const row = rows.find(([upTo]) => agi <= upTo);
  return row ? row[1] : 0;
}

/** Property Tax Credit Table decimal (Schedule 3 line 66). */
export function ctPropertyDecimal(agi: number, column: CtColumn, rules: CtYearRules): number {
  const row = rules.propertyTax.table[column].find(([upTo]) => agi <= upTo);
  return row ? row[1] : 1;
}

/** 1099-R distribution codes left out of the pension and annuity subtraction (line 48b instructions). */
const NOT_PENSION_CODES = ['3', '8', 'P', 'J', 'Q', 'T'];

/** Schedule 1 lines typed as amounts: items the federal inputs do not hold. */
const TYPED_LINES: [string, string][] = [
  ['33', '33 Lump-sum distributions taxed on federal Form 4972'], ['34', '34 Beneficiary\'s share of the CT fiduciary adjustment (if more than zero)'],
  ['35', '35 Loss on sale of Connecticut state and local bonds'], ['36', '36 Section 168(k) bonus depreciation deducted this year'],
  ['36a-179', '36a Section 179 deduction taken federally (80% is added back)'], ['37', '37 Other additions'],
  ['43-other', '43 Railroad unemployment and sickness benefits in federal AGI'], ['46', '46 Beneficiary\'s share of the CT fiduciary adjustment (if less than zero, as a positive amount)'],
  ['47', '47 Gain on sale of Connecticut state and local bonds'], ['48a', '48a 25% of 168(k) bonus depreciation added back in the four preceding years'],
  ['48c', '48c Business expenses of a Chapter 420f / 420h licensee not claimed federally'], ['49', '49 Other subtractions'],
];

function computeCt(ctx: StateContext, rules: CtYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const status = ctFilingStatus(input.filingStatus);
  const col = status.column;
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];

  // ---- Line 1: federal adjusted gross income.
  L['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule 1 additions.
  const interest = panelRows(ctx, 'ct-interest')[0] || {};
  const typed = panelRows(ctx, 'ct-schedule-1');
  const typedLine = (l: string) => dollars(typed.filter(r => String(r.line) === l).reduce((s, r) => s + pos(r.amount), 0));
  const box8 = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0), 0);
  const box12 = sources.reduce((s, x) => s + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  L['31'] = dollars(Math.max(0, box8 - pos(interest.ctBondInterest)));
  L['32'] = dollars(Math.max(0, box12 - pos(interest.ctFundDividends)));
  // Line 33 (Form CT-1040NR/PY line 35): the part of a distribution taxed on federal Form 4972.
  L['33'] = typedLine('33') || dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  L['34'] = typedLine('34');
  L['35'] = typedLine('35');
  L['36'] = typedLine('36');
  L['36a'] = dollars(typedLine('36a-179') * 0.80);
  L['37'] = typedLine('37');
  L['38'] = L['31'] + L['32'] + L['33'] + L['34'] + L['35'] + L['36'] + L['36a'] + L['37'];
  L['2'] = L['38'];
  L['3'] = L['1'] + L['2'];

  // ---- Schedule 1 subtractions.
  L['39'] = dollars(sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) : 0), 0));
  L['40'] = dollars(pos(interest.usFundDividends));

  // Line 41: Social Security Benefit Adjustment Worksheet (p. 24). The federal worksheet here is Pub. 915 Worksheet 1,
  // whose lines 8 and 10 are lines 7 and 9 of the Form 1040 worksheet the CT worksheet names.
  const ss = fed.socialSecurity;
  const ssTaxable = dollars(pos(ss?.taxable));
  if (ssTaxable > 0 && L['1'] < rules.socialSecurityFull[col]) {
    L['41'] = ssTaxable;
  } else if (ssTaxable > 0 && ss) {
    const W = ss.worksheet1;
    L['SS-A'] = dollars(num(W['1']));
    const livedTogether = W['10'] === undefined && W['17'] !== undefined;
    L['SS-B'] = dollars(num(livedTogether ? W['8'] : W['10']));
    if (L['SS-A'] <= 0 || L['SS-B'] <= 0) L['41'] = 0;
    else {
      L['SS-C'] = Math.min(L['SS-A'], L['SS-B']);
      L['SS-D'] = dollars(L['SS-C'] * 0.25);
      L['SS-E'] = ssTaxable;
      L['SS-F'] = Math.max(0, L['SS-E'] - L['SS-D']);
      L['41'] = L['SS-F'];
    }
    if (ss.lumpSumElection) notes.push('Social Security: the federal lump-sum election is used; the CT worksheet uses the regular federal worksheet lines, so check line 41.');
  } else L['41'] = 0;

  L['42'] = dollars(pos(fed.schedule1Lines?.['1']));

  // Lines 43-45 and 48b: 1099-Rs the user marks (railroad, military, CT Teachers' Retirement System), and the Pension and
  // Annuity Worksheet for the rest.
  const marks = panelRows(ctx, 'ct-retirement');
  const distributions = fed.retirementDistributions || [];
  const markOf = (id: number) => String((marks.find(r => String(r.sourceId) === String(id)) || {}).kind || '');
  const sumKind = (kind: string) => distributions.filter(d => d.line === 'pension' && markOf(d.id) === kind).reduce((s, d) => s + pos(d.taxable), 0);
  if (marks.some(r => !distributions.some(d => String(d.id) === String(r.sourceId)))) notes.push('A Connecticut retirement row names a 1099-R that is not in the income list: it was ignored.');
  L['43'] = dollars(sumKind('railroad')) + typedLine('43-other');
  L['44'] = dollars(sumKind('military'));
  const teachers = dollars(sumKind('ct_teachers'));
  // Pension and Annuity Worksheet: line 2 is the IRA share of taxable IRA distributions (not Roth) plus taxable pensions
  // and annuities less the fully exempt and teachers' amounts; line 3 the phase-out decimal for federal AGI. Qualifying
  // surviving spouse is not named in the worksheet's joint column, so it uses the single column.
  const pensionColumn: CtColumn = input.filingStatus === 'married_joint' ? 'mfj' : 'single';
  const decimal = ctPensionDecimal(L['1'], pensionColumn, rules);
  const counts = (d: { codes: string[] }) => !d.codes.some(c => NOT_PENSION_CODES.includes(String(c).toUpperCase()));
  const ira = distributions.filter(d => d.line === 'ira' && counts(d)).reduce((s, d) => s + pos(d.taxable), 0);
  const pensions = distributions.filter(d => d.line === 'pension' && counts(d) && !['railroad', 'military', 'ct_teachers'].includes(markOf(d.id)))
    .reduce((s, d) => s + pos(d.taxable), 0);
  // Teachers' retirement pay: 50% on line 45, or the pension subtraction on line 48b, not both (p. 10, Examples 1 and 2):
  // the larger is taken.
  const teachersOn48b = teachers > 0 && decimal > 0.5;
  L['PA-1'] = L['1'];
  L['PA-2'] = dollars(ira * rules.iraShare + pensions + (teachersOn48b ? teachers : 0));
  L['PA-3-permille'] = Math.round(decimal * 1000);
  L['PA-4'] = dollars(L['PA-2'] * decimal);
  L['48b'] = L['PA-4'];
  L['45'] = teachersOn48b ? 0 : dollars(teachers * 0.5);

  L['46'] = typedLine('46');
  L['47'] = typedLine('47');
  // Lines 48 and 48d: CHET and ABLE contributions, per return; CHET excess carries forward five years (this year's
  // contributions are used first).
  const plans = panelRows(ctx, 'ct-chet-able')[0] || {};
  const legacyChet = panelItems(ctx, 'ct-529-deduction').reduce((s, p) => s + pos(p.amount), 0);
  const chetLimit = status.joint ? rules.chetLimit.joint : rules.chetLimit.single;
  const chetThisYear = pos(plans.chetContributions) + (plans.chetContributions === undefined ? legacyChet : 0);
  L['48'] = dollars(Math.min(chetLimit, chetThisYear + pos(plans.chetCarryforward)));
  const chetExcess = Math.max(0, chetThisYear - chetLimit);
  if (chetExcess > 0) notes.push(`CHET contributions over the $${chetLimit.toLocaleString('en-US')} limit ($${Math.round(chetExcess).toLocaleString('en-US')}) carry forward for five years.`);
  L['48a'] = typedLine('48a');
  L['48c'] = typedLine('48c');
  L['48d'] = dollars(Math.min(chetLimit, pos(plans.ableContributions)));
  L['49'] = typedLine('49');
  L['50'] = L['39'] + L['40'] + L['41'] + L['42'] + L['43'] + L['44'] + L['45'] + L['46'] + L['47'] + L['48'] + L['48a'] + L['48b'] + L['48c'] + L['48d'] + L['49'];
  L['4'] = L['50'];
  L['5'] = L['3'] - L['4'];

  // ---- Line 6: tax (tax tables up to $102,000 of CT AGI, Tax Calculation Schedule above).
  const agi = Math.max(0, L['5']);
  const tcs = ctTaxCalculation(agi, col, rules, true);
  Object.entries(tcs).forEach(([k, v]) => { L[k === '8' ? 'TCS-8-pct' : `TCS-${k}`] = k === '8' ? Math.round(v * 100) : dollars(v); });
  L['6'] = ctIncomeTax(agi, col, rules);

  // ---- Schedule 3: property tax credit (figured before Schedule 2, which uses line 6 less line 11).
  const prop = panelRows(ctx, 'ct-property-tax')[0] || {};
  const legacyProp = panelItems(ctx, 'ct-property-tax-credit').reduce((s, p) => s + pos(p.amount), 0);
  L['60'] = dollars(pos(prop.residence) + (prop.residence === undefined ? legacyProp : 0));
  L['61'] = dollars(pos(prop.auto1));
  L['62'] = status.joint ? dollars(pos(prop.auto2)) : 0;
  if (!status.joint && pos(prop.auto2) > 0) notes.push('Schedule 3: only one motor vehicle counts unless filing jointly or as qualifying surviving spouse; the second vehicle was left out.');
  L['63'] = L['60'] + L['61'] + L['62'];
  L['64'] = rules.propertyTax.max;
  L['65'] = Math.min(L['63'], L['64']);
  const propDecimal = ctPropertyDecimal(agi, col, rules);
  L['66-pct'] = Math.round(propDecimal * 100);
  L['67'] = dollars(L['65'] * propDecimal);
  L['68'] = L['65'] - L['67'];

  // ---- Line 7: Schedule 2, credit for income taxes paid to qualifying jurisdictions (residents only: a part-year or
  // nonresident return that uses this computation as its base takes its own Schedule 2, or none). Line 51 is line 5,
  // line 55 is line 6 less line 11 (the property tax credit, figured first).
  const osc = ctx.residency === 'resident'
    ? ctOtherStateCredit(ctx, rules, { tax: Math.max(0, L['6'] - Math.min(L['68'], L['6'])), income: L['5'] })
    : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  Object.assign(L, osc.lines);
  notes.push(...osc.notes);
  L['7'] = Math.min(L['6'], dollars(osc.total));
  L['8'] = Math.max(0, L['6'] - L['7']);
  // Line 9: Connecticut alternative minimum tax (Form CT-6251), not figured.
  L['9'] = 0;
  if (pos(fed.otherTaxesCalc.amt) > 0) notes.push('You owe federal alternative minimum tax, so you must file Form CT-6251 and may owe Connecticut AMT (line 9). It is not figured here.');
  L['10'] = L['8'] + L['9'];
  L['11'] = L['10'] > 0 ? Math.min(L['68'], L['10']) : 0;
  L['12'] = L['10'] - L['11'];
  const credits = panelRows(ctx, 'ct-credits')[0] || {};
  L['13'] = Math.min(L['12'], dollars(pos(credits.ctItCredits)));
  L['14'] = L['12'] - L['13'];

  // ---- Line 15, Schedule 4: individual use tax (1%, 6.35%, 7.75%, 2.99%), less sales tax paid elsewhere, per purchase.
  const useRows = panelRows(ctx, 'ct-use-tax');
  const rates: Record<string, string> = { '0.01': '69a', '0.0635': '69b', '0.0775': '69c', '0.0299': '69d' };
  ['69a', '69b', '69c', '69d'].forEach(k => { L[k] = 0; });
  const cents: Record<string, number> = { '69a': 0, '69b': 0, '69c': 0, '69d': 0 };
  useRows.forEach(r => {
    const rate = String(r.rate || '0.0635');
    const k = rates[rate] || '69b';
    cents[k] += Math.max(0, Math.round(pos(r.price) * Number(rate) * 100) / 100 - pos(r.taxPaid));
  });
  Object.keys(cents).forEach(k => { L[k] = dollars(cents[k]); });
  L['69'] = L['69a'] + L['69b'] + L['69c'] + L['69d'];
  L['15'] = L['69'];
  L['16'] = L['14'] + L['15'];
  L['17'] = L['16'];

  // ---- Payments and refundable credits, lines 18-21.
  const wh = stateWithholding(ctx);
  L['18'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '19', priorYearOverpayment: '19', extension: '20' });
  L['19'] = dollars(paid.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  L['20'] = dollars(paid.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  // Line 20a, Schedule CT-EITC: 40% of the federal earned income credit, plus $250 (2025 on) with a qualifying child.
  const eic = fed.creditsCalc.eic;
  L['EITC-8'] = dollars(pos(fed.creditsCalc.eitc));
  L['EITC-10'] = dollars(L['EITC-8'] * rules.eitc.rate);
  const kids = pos(eic?.childrenColumn ?? fed.dependentsCalc.eicChildren);
  L['EITC-15a'] = L['EITC-8'] > 0 && kids > 0 ? rules.eitc.childAmount : 0;
  L['EITC-16'] = L['EITC-10'] + L['EITC-15a'];
  L['20a'] = L['EITC-16'];
  L['20b'] = dollars(pos(credits.claimOfRight));
  L['20c'] = dollars(pos(credits.peTaxCredit));
  L['20d'] = dollars(pos(credits.historicHomes));
  L['20e'] = rules.lines20ef && credits.familyChildCareHome ? rules.familyChildCareCredit : 0;
  L['20f'] = rules.lines20ef ? dollars(pos(credits.farmInvestment)) : 0;
  L['21'] = L['18'] + L['19'] + L['20'] + L['20a'] + L['20b'] + L['20c'] + L['20d'] + L['20e'] + L['20f'];
  L['22'] = Math.max(0, L['21'] - L['17']);
  const other = panelRows(ctx, 'ct-refund-options')[0] || {};
  L['23'] = Math.min(L['22'], dollars(pos(other.applyToNextYear)));
  L['24'] = Math.min(L['22'] - L['23'], dollars(pos(other.chetContribution)));
  L['24a'] = Math.min(L['22'] - L['23'] - L['24'], dollars(pos(other.charities)));
  L['25'] = L['22'] - L['23'] - L['24'] - L['24a'];
  L['26'] = Math.max(0, L['17'] - L['21']);
  if (L['23'] + L['24'] + L['24a'] > 0) notes.push('Part of the overpayment is applied to next year, CHET or charities (lines 23-24a); the refund shown here is the whole overpayment (line 22).');

  // ---- Who must file: gross income test.
  const gross = pos(fed.grossIncomeCalc.result) + L['31'] + L['32'];
  if (gross <= rules.filingThreshold[col] && L['18'] + L['19'] + L['20'] === 0 && L['20a'] === 0 && L['20c'] === 0) {
    notes.push(`Gross income is not over $${rules.filingThreshold[col].toLocaleString('en-US')}: a Connecticut return is not required unless another rule applies (Who Must File).`);
  }

  const cr: StateCredit[] = [
    { id: 'other_states', line: '7', label: 'Credit for income taxes paid to qualifying jurisdictions (Schedule 2)', amount: L['7'], refundable: false },
    { id: 'property_tax', line: '11', label: 'Property tax credit (Schedule 3)', amount: L['68'], refundable: false },
    { id: 'ct_it', line: '13', label: 'Schedule CT-IT Credit allowable credits', amount: L['13'], refundable: false },
    { id: 'eitc', line: '20a', label: 'Connecticut earned income tax credit (Schedule CT-EITC)', amount: L['20a'], refundable: true },
    { id: 'claim_of_right', line: '20b', label: 'Claim of right credit (Form CT-1040 CRC)', amount: L['20b'], refundable: true },
    { id: 'pe_tax', line: '20c', label: 'Pass-through entity tax credit (Schedule CT-PE)', amount: L['20c'], refundable: true },
    { id: 'historic_homes', line: '20d', label: 'Historic homes rehabilitation tax credit', amount: L['20d'], refundable: true },
    { id: 'family_child_care', line: '20e', label: 'Licensed family child care home credit', amount: L['20e'], refundable: true },
    { id: 'farm_investment', line: '20f', label: 'Farm investment property tax credit (Form CT-FIP)', amount: L['20f'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['18'] > 0) payments.push({ id: 'withholding', line: '18', label: 'Connecticut income tax withheld', amount: L['18'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = L['15'] ? [{ line: '15', label: 'Individual use tax (Schedule 4)', amount: L['15'] }] : [];

  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: L[l] ?? 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule 1)'), step('4', 'Subtractions (Schedule 1)'),
    step('5', 'Connecticut adjusted gross income'), { line: '', label: 'Personal exemption (Table A)', amount: L['TCS-2'] },
    { line: '', label: 'Connecticut taxable income', amount: L['TCS-3'] }, step('6', 'Income tax (tax tables or Tax Calculation Schedule)'),
    step('7', 'Credit for taxes paid to other jurisdictions'), step('11', 'Property tax credit'), step('13', 'Schedule CT-IT credits'),
    step('14', 'Connecticut income tax'), step('15', 'Individual use tax'), step('17', 'Total tax'),
    step('21', 'Payments and refundable credits'), step('22', 'Overpayment'), step('26', 'Tax due'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form CT-1040 line 1: federal adjusted gross income', amount: L['1'] },
    stateIncome: L['5'],
    deductions: 0,
    exemptions: L['TCS-2'],
    taxableIncome: L['TCS-3'],
    taxBeforeCredits: L['6'] + L['9'],
    credits: cr,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: Connecticut AGI and the income tax after credits (line 14, without use tax).
    creditBase: { income: L['5'], tax: L['14'] },
  };
}

/**
 * Schedule 2, credit for income taxes paid to qualifying jurisdictions, one column per state (lines prefixed `S2-<state>-`).
 * Resident (Form CT-1040, lines 51-59): line 51 = `home.income` (Connecticut AGI, line 5); line 53 = the Schedule 2
 * Worksheet line 20 column 2, the income sourced to and taxed by the other state (by the income split, limited to the
 * income that state taxed); line 54 = 53 / 51, four places, at most 1.0000; line 55 = `home.tax` (line 6 less line 11);
 * line 56 = 54 x 55; line 57 the tax paid (the other return's tax after its credits); line 58 the lesser of 56 and 57;
 * line 59 the total.
 * Part-year resident (Form CT-1040NR/PY, lines 53-61): line 53 = `home.income` (Schedule CT-1040AW line 30 column B);
 * line 55 = the income of the residency period sourced to and taxed by the other state; line 56 = 55 / 53; line 57 =
 * `home.tax` (Worksheet line 30 column 1 / line 6 x line 10, figured by the caller); line 58 = 56 x 57; line 59 the tax
 * paid, prorated by the residency-period income over all the income that state taxed when its return also covers the
 * nonresident period; line 60 the lesser of 58 and 59; line 61 the total. Nonresidents get no credit.
 * The total is limited to `home.tax` (the instructions' limit "the amount on line 6" / "line 10").
 */
function ctOtherStateCredit(ctx: StateContext, _rules: CtYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const [lIncome, lDouble, lRatio, lTax, lShare, lPaid, lAllowed, lTotal] = py
    ? ['53', '55', '56', '57', '58', '59', '60', '61'] : ['51', '53', '54', '55', '56', '57', '58', '59'];
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const doubled = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income)));
    if (doubled <= 0 || home.income <= 0) return;
    const ratio = Math.min(1, Math.round((doubled / home.income) * 10000 + 1e-9) / 10000);
    const share = dollars(home.tax * ratio);
    const paid = py && base.income > doubled ? dollars(base.tax * doubled / base.income) : dollars(base.tax);
    const allowed = Math.max(0, Math.min(share, paid));
    const k = `S2-${r.state}-`;
    Object.assign(out.lines, { [`${k}${lIncome}`]: home.income, [`${k}${lDouble}`]: doubled, [`${k}${lRatio}-x10000`]: Math.round(ratio * 10000), [`${k}${lTax}`]: home.tax, [`${k}${lShare}`]: share, [`${k}${lPaid}`]: paid, [`${k}${lAllowed}`]: allowed });
    out.credited.push({ fromState: r.state, sourceTaxPaid: paid, homeAttributableTax: share, creditAllowed: allowed });
    out.total += allowed;
  });
  out.total = Math.min(out.total, home.tax);
  if (out.credited.length) {
    out.lines[`S2-${lTotal}`] = out.total;
    out.notes.push(`Schedule 2: the non-Connecticut income (line ${lDouble}) is the income ${py ? 'of your Connecticut residency period ' : ''}sourced to and taxed by the other state (wages where you worked, property where it is; interest and dividends only from a business there), and the tax paid (line ${lPaid}) is that state's tax as this app figures it. Net losses from a qualifying jurisdiction that line ${lIncome} adds back, the Connecticut modifications related to that income, local taxes and the employer compensation expense tax are not figured. Check the figures against the returns you file.`);
  }
  return out;
}

/**
 * WP-M1: Form CT-1040NR/PY for a part-year resident (method 'income_ratio'), read 2026-12-01 in the 2024 (Rev. 12/24) and
 * 2025 (Rev. 12/25) forms and instructions, Schedule CT-SI and Schedule CT-1040AW. Lines 1-5 are Connecticut AGI as for a
 * resident (computeCt). Line 6 is income from Connecticut sources (Schedule CT-SI line 30): Schedule CT-1040AW Column B
 * (the resident period) plus Column D (Connecticut-source income of the nonresident period), each line federal income as
 * modified by Schedule 1. Line 7 is the greater of lines 5 and 6, line 8 the tax on line 7 (tax tables or Tax Calculation
 * Schedule; nothing at or under $12,000 / $15,000 / $19,000 / $24,000), line 9 = line 6 / line 5 (four places, between 0
 * and 1; 1.0000 when line 6 is not less than line 5), line 10 = line 9 x line 8.
 *
 * WP-M2: the same form for a nonresident (Schedule CT-SI Part 1 is the Connecticut-source income only: the residency split
 * with nothing received as a resident), and line 11, Schedule 2, for a part-year resident (`ctOtherStateCredit`).
 */
function computeCtPartYear(ctx: StateContext, rules: CtYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeCt(ctx, rules);
  const F = full.lines;
  const col = ctFilingStatus(ctx.input.filingStatus).column;
  const L: Record<string, number> = {};
  const notes = full.notes.filter(n => !/Schedule 3|Gross income is not over/.test(n));
  const pl = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + pl(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + pl(k).state, 0) / f)) : py.dayShare;
  };
  // Schedule CT-1040AW Column B (the residency period), for Schedule 2 line 53 and line 57.
  const residentShare = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + pl(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + pl(k).resident, 0) / f)) : py.dayShare;
  };
  let colB30 = 0;
  // Schedule 1 lines (CT-1040 numbering in computeCt) are the CT-1040NR/PY Schedule 1 lines (33-52 on this form).
  ['31', '32', '33', '34', '35', '36', '36a', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '48a', '48b', '48c', '48d', '49', '50'].forEach(k => { if (F[k] !== undefined) L[`S1-${k}`] = F[k]; });
  ['1', '2', '3', '4', '5'].forEach(k => { L[k] = F[k]; });

  // ---- Schedule CT-1040AW Column A (federal income as modified) and Schedule CT-SI (Columns B + D), by line.
  // Modifications go to the line of the income they modify; those not tied to a line follow the days of residence.
  const siMap: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-2a']], ['5', ['s1-3']], ['6', ['7']], ['7', ['s1-4']], ['8', ['4b']],
    ['9', ['5b']], ['10', ['s1-5']], ['11', ['s1-6']], ['12', ['s1-7']], ['13', ['6b']], ['14', ['s1-1', 's1-8b', 's1-8z']],
  ];
  const mods: Record<string, number> = {
    '2': num(F['31']) - num(F['39']),
    '3': num(F['32']) - num(F['40']),
    '13': -num(F['41']),
    '14': -num(F['42']),
    '9': -(num(F['43']) + num(F['44']) + num(F['45'])),
  };
  // The pension and IRA subtraction (line 48b on CT-1040) applies to lines 8 and 9 together.
  const pensionSub = num(F['48b']);
  const fed89 = pl('4b').federal + pl('5b').federal;
  let colA15 = 0;
  let si15 = 0;
  siMap.forEach(([line, keys]) => {
    let a = keys.reduce((t, k) => t + pl(k).federal, 0) + (mods[line] || 0);
    if (line === '8' || line === '9') a -= fed89 ? pensionSub * pl(line === '8' ? '4b' : '5b').federal / fed89 : (line === '9' ? pensionSub : 0);
    // Losses carried over and the excess business loss adjustment are on line 14 with their own Connecticut parts.
    const losses = (part: 'federal' | 'state' | 'resident') => (line === '14' ? pl('s1-8a')[part] + pl('s1-8p')[part] : 0);
    L[`AW-${line}A`] = dollars(a + losses('federal'));
    L[`SI-${line}`] = dollars(a * share(...keys) + losses('state'));
    colB30 += dollars(a * residentShare(...keys) + losses('resident'));
    colA15 += L[`AW-${line}A`];
    si15 += L[`SI-${line}`];
  });
  // Other modifications (fiduciary adjustment, bonus depreciation, CHET, ABLE, other subtractions...): by days of residence.
  const otherMods = num(F['2']) - (num(F['31']) + num(F['32'])) - (num(F['4']) - num(F['39']) - num(F['40']) - num(F['41']) - num(F['42']) - num(F['43']) - num(F['44']) - num(F['45']) - pensionSub);
  // A lump sum from Form 4972 counts in the period it was received ("enter this amount on Schedule CT-1040AW ... Line 14").
  const lumpSum = panelRows(ctx, 'ct-schedule-1').some(r => String(r.line) === '33' && pos(r.amount) > 0) ? 0 : num(F['33']);
  const connecticutMods = dollars((otherMods - lumpSum) * py.dayShare + (lumpSum ? lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident') : 0));
  L['AW-14A'] += dollars(otherMods);
  L['SI-14'] += connecticutMods;
  colA15 += dollars(otherMods);
  si15 += connecticutMods;
  L['AW-15A'] = colA15;
  L['SI-15'] = si15;
  L['AW-29A'] = dollars(pl('adj').federal);
  L['SI-29'] = dollars(pl('adj').federal * share('adj'));
  colB30 += connecticutMods - dollars(pl('adj').federal * residentShare('adj'));
  if (!nr) L['AW-30B'] = colB30;
  L['AW-30A'] = L['AW-15A'] - L['AW-29A'];
  L['SI-30'] = L['SI-15'] - L['SI-29'];
  // "Line 30, Column A, must equal the amount on Form CT-1040NR/PY, Line 5": rounding by line can leave a dollar or two.
  if (Math.abs(L['AW-30A'] - L['5']) > 2) notes.push(`Schedule CT-1040AW Column A (${L['AW-30A'].toLocaleString('en-US')}) does not equal Connecticut AGI (${L['5'].toLocaleString('en-US')}): some income or modification is not tied to a federal line here; check Schedule CT-SI.`);

  // ---- Lines 6-10.
  L['6'] = L['SI-30'];
  L['7'] = Math.max(L['5'], L['6']);
  const zeroUpTo: Record<CtColumn, number> = { mfs: 12000, single: 15000, hoh: 19000, mfj: 24000 };
  L['8'] = L['7'] <= zeroUpTo[col] ? 0 : ctIncomeTax(L['7'], col, rules);
  const pct = L['6'] >= L['5'] ? 1 : L['5'] > 0 ? Math.min(1, Math.max(0, Math.round((L['6'] / L['5']) * 10000 + 1e-9) / 10000)) : 0;
  L['9-x10000'] = Math.round(pct * 10000);
  L['10'] = L['7'] <= 0 ? 0 : dollars(L['8'] * pct);
  // Line 11: Schedule 2, part-year residents only. Line 57 = Worksheet line 30 column 1 (Column B line 30) / line 6, four
  // places, at most 1.0000, times line 10.
  let osc: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (!nr && L['10'] > 0 && L['6'] > 0) {
    const r57 = Math.min(1, Math.max(0, Math.round((colB30 / L['6']) * 10000 + 1e-9) / 10000));
    osc = ctOtherStateCredit(ctx, rules, { tax: dollars(L['10'] * r57), income: Math.max(0, colB30) });
    Object.assign(L, osc.lines);
  }
  L['11'] = Math.min(L['10'], dollars(osc.total));
  L['12'] = Math.max(0, L['10'] - L['11']);
  L['13'] = 0; // Form CT-6251: not figured
  L['14'] = L['12'] + L['13'];
  L['15'] = Math.min(L['14'], dollars(pos((panelRows(ctx, 'ct-credits')[0] || {}).ctItCredits)));
  L['16'] = Math.max(0, L['14'] - L['15']);
  L['17'] = num(F['15']);
  L['18'] = L['16'] + L['17'];
  L['19'] = L['18'];
  L['20'] = num(F['18']);
  L['21'] = num(F['19']);
  L['22'] = num(F['20']);
  L['22a'] = num(F['20b']);
  L['22b'] = num(F['20c']);
  L['22c'] = num(F['20d']);
  L['23'] = L['20'] + L['21'] + L['22'] + L['22a'] + L['22b'] + L['22c'];
  L['24'] = Math.max(0, L['23'] - L['19']);
  L['28'] = Math.max(0, L['19'] - L['23']);

  notes.unshift(nr
    ? `Nonresident: Form CT-1040NR/PY taxes your income as a resident (line 7, ${L['7'].toLocaleString('en-US')}) and keeps the share from Connecticut sources (line 9, ${pct.toFixed(4)}).`
    : `Part-year resident (Connecticut ${py.label}): Form CT-1040NR/PY taxes your income as a resident (line 7, ${L['7'].toLocaleString('en-US')}) and keeps the share from Connecticut sources (line 9, ${pct.toFixed(4)}).`);
  if (num(F['68']) || num(F['20a'])) notes.push(`The property tax credit (Schedule 3) and the Connecticut earned income tax credit are claimed on Form CT-1040 only: Form CT-1040NR/PY has no line for them, so a ${nr ? 'nonresident' : 'part-year resident'} gets neither.`);
  notes.push(...osc.notes);
  if (pos(ctx.federal.otherTaxesCalc.amt) > 0) notes.push('You owe federal alternative minimum tax: Connecticut AMT (Form CT-6251, line 13) is not figured.');
  if (nr) {
    notes.push('Schedule CT-SI line 1 is your W-2 Connecticut wages (box 16). If you worked in and outside Connecticut and your W-2 does not show the Connecticut part, apportion the wages on the Employee Apportionment Worksheet (Connecticut working days over all working days) and enter that W-2 state line. Days you worked outside Connecticut for your own convenience count as Connecticut days when your home state uses a similar convenience test, and an employee present in Connecticut 15 days or fewer in the year has no Connecticut-source wages (Conn. Gen. Stat. 12-711(b)(2)). Neither rule is figured here.');
    notes.push('Nonresidents may not claim the credit for income taxes paid to other jurisdictions (Schedule 2 is for part-year residents only).');
  } else {
    notes.push('Special accrual: income you had a fixed right to before you moved (for example a bonus earned but paid later) belongs to the period before the move (Schedule CT-1040AW Column B if you moved out, Column C if you moved in). Assign such items to that period.');
  }
  if (L['S1-38'] || L['S1-50']) notes.push('Schedule CT-SI: Schedule 1 modifications are split with the income line they modify; the others (CHET, ABLE, fiduciary and other modifications) by days of residence.');

  const cr: StateCredit[] = [
    { id: 'other_states', line: '11', label: 'Credit for income taxes paid to qualifying jurisdictions (Schedule 2)', amount: L['11'], refundable: false },
    { id: 'ct_it', line: '15', label: 'Schedule CT-IT Credit allowable credits', amount: L['15'], refundable: false },
    { id: 'claim_of_right', line: '22a', label: 'Claim of right credit (Form CT-1040 CRC)', amount: L['22a'], refundable: true },
    { id: 'pe_tax', line: '22b', label: 'Pass-through entity tax credit (Schedule CT-PE)', amount: L['22b'], refundable: true },
    { id: 'historic_homes', line: '22c', label: 'Historic home rehabilitation credit', amount: L['22c'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: p.line === '18' ? '20' : p.line === '19' ? '21' : p.line === '20' ? '22' : p.line }));
  const otherTaxes: StateLine[] = L['17'] ? [{ line: '17', label: 'Individual use tax (Schedule 3)', amount: L['17'] }] : [];
  const step = (l: string, label: string): StateLine => ({ line: l, label, amount: L[l] ?? 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('5', 'Connecticut adjusted gross income'),
    step('6', 'Income from Connecticut sources (Schedule CT-SI)'), step('7', 'Greater of line 5 or line 6'),
    step('8', 'Income tax on line 7'), step('9-x10000', 'Line 6 / line 5 (x 10,000)'), step('10', 'Connecticut tax (line 8 x line 9)'),
    step('11', 'Credit for income taxes paid to qualifying jurisdictions (Schedule 2)'), step('15', 'Schedule CT-IT credits'), step('16', 'Connecticut income tax'), step('17', 'Individual use tax'), step('19', 'Total tax'),
    step('23', 'Payments and refundable credits'), step('24', 'Overpayment'), step('28', 'Tax due'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'Form CT-1040NR/PY line 1: federal adjusted gross income', amount: L['1'] },
    stateIncome: L['6'],
    creditedStates: osc.credited,
    // What another state's credit reads: income from Connecticut sources (line 6) and the income tax after credits (line 16).
    creditBase: { income: L['6'], tax: L['16'] },
    deductions: 0,
    exemptions: 0,
    taxableIncome: L['7'],
    taxBeforeCredits: L['10'] + L['13'],
    credits: cr,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ct-interest', section: 'adjustments', title: 'Connecticut interest facts (Schedule 1 lines 31, 32, 40)',
    officialTitle: 'Form CT-1040 Schedule 1 lines 31, 32, 40',
    shortExplanation: 'Connecticut taxes tax-exempt interest (1099-INT box 8) and exempt-interest dividends (1099-DIV box 12) except from Connecticut bonds, and does not tax U.S. government interest (1099-INT box 3). Enter the parts your forms do not show.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'ctBondInterest', label: 'Part of 1099-INT box 8 from Connecticut state or municipal bonds', kind: 'money' },
      { key: 'ctFundDividends', label: 'Part of 1099-DIV box 12 from Connecticut obligations', kind: 'money' },
      { key: 'usFundDividends', label: 'Line 40: dividends of a qualifying fund from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'ct-retirement', section: 'adjustments', title: 'Connecticut retirement benefits (Schedule 1 lines 43-45)',
    officialTitle: 'Form CT-1040 Schedule 1 lines 43, 44, 45',
    shortExplanation: 'Mark each 1099-R Connecticut treats specially: railroad retirement (Tier 1 and Tier 2) and military retirement pay are fully exempt; Connecticut Teachers\' Retirement System pay is 50% exempt (or fully, under the pension subtraction when income is low enough). Other pensions and IRAs are figured on the Pension and Annuity Worksheet.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Connecticut treatment', kind: 'select', options: [['railroad', 'Line 43: railroad retirement'], ['military', 'Line 44: military retirement pay'], ['ct_teachers', 'Line 45: Connecticut Teachers\' Retirement System']] },
    ],
  },
  {
    key: 'ct-chet-able', section: 'adjustments', title: 'CHET and ABLE contributions (Schedule 1 lines 48, 48d)',
    officialTitle: 'Form CT-1040 Schedule 1 lines 48, 48d',
    shortExplanation: 'Contributions to Connecticut Higher Education Trust (CHET) accounts and to ABLE accounts, up to $5,000 each ($10,000 filing jointly). CHET contributions over the limit carry forward for five years.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'chetContributions', label: 'CHET contributions this year', kind: 'money' },
      { key: 'chetCarryforward', label: 'CHET excess carried forward from the five preceding years', kind: 'money' },
      { key: 'ableContributions', label: 'ABLE account contributions this year', kind: 'money' },
    ],
  },
  {
    key: 'ct-schedule-1', section: 'adjustments', title: 'Other Connecticut modifications (Schedule 1)',
    officialTitle: 'Form CT-1040 Schedule 1',
    shortExplanation: 'Additions and subtractions the federal inputs do not hold (bonus depreciation and Section 179, fiduciary adjustments, gains and losses on Connecticut bonds, other items).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule 1 line',
    fields: [{ key: 'line', label: 'Schedule 1 line', kind: 'select', options: TYPED_LINES }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'ct-property-tax', section: 'credits', title: 'Connecticut property tax credit (Schedule 3)',
    officialTitle: 'Form CT-1040 Schedule 3 lines 60-62',
    shortExplanation: 'Property tax paid this year to a Connecticut town on your primary residence and your car (two cars on a joint return). Up to $300, reduced as income rises.',
    ratingKey: 'itemized-salt', size: 'sm',
    fields: [
      { key: 'residence', label: 'Line 60: property tax on your primary residence', kind: 'money' },
      { key: 'auto1', label: 'Line 61: property tax on motor vehicle 1', kind: 'money' },
      { key: 'auto2', label: 'Line 62: property tax on motor vehicle 2 (joint returns only)', kind: 'money' },
    ],
  },
  {
    key: 'ct-use-tax', section: 'credits', title: 'Connecticut individual use tax (Schedule 4)',
    officialTitle: 'Form CT-1040 Schedule 4 line 69',
    shortExplanation: 'Purchases used in Connecticut on which no Connecticut sales tax was charged. Enter each purchase (or the total of items under $300) with its rate and any sales tax paid to another state.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: '+ Add purchase',
    fields: [
      { key: 'rate', label: 'Rate', kind: 'select', options: [['0.0635', '6.35% general'], ['0.0775', '7.75% luxury items'], ['0.01', '1% computer and data processing services'], ['0.0299', '2.99% vessels, motors and trailers']] },
      { key: 'price', label: 'Purchase price', kind: 'money' },
      { key: 'taxPaid', label: 'Sales tax paid to another state', kind: 'money' },
    ],
  },
  {
    key: 'ct-credits', section: 'credits', title: 'Other Connecticut credits',
    officialTitle: 'Form CT-1040 lines 13, 20b-20f',
    shortExplanation: 'Credits figured on forms outside the app: Schedule CT-IT Credit (youth development, ABLE, stillborn child, angel investor and others), claim of right, pass-through entity tax credit (Schedule CT-PE), historic homes, and for 2026 the family child care home and farm investment credits.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'ctItCredits', label: 'Line 13: Schedule CT-IT Credit Part 1 line 10', kind: 'money' },
      { key: 'claimOfRight', label: 'Line 20b: claim of right credit (Form CT-1040 CRC line 6)', kind: 'money' },
      { key: 'peTaxCredit', label: 'Line 20c: pass-through entity tax credit (Schedule CT-PE line 1)', kind: 'money' },
      { key: 'historicHomes', label: 'Line 20d: historic homes rehabilitation credit voucher', kind: 'money' },
      { key: 'familyChildCareHome', label: '2026 line 20e: I own a licensed family child care home', kind: 'check' },
      { key: 'farmInvestment', label: '2026 line 20f: farm investment property tax credit (Form CT-FIP line 4)', kind: 'money' },
    ],
  },
  {
    key: 'ct-refund-options', section: 'credits', title: 'Connecticut overpayment choices',
    officialTitle: 'Form CT-1040 lines 23, 24, 24a',
    shortExplanation: 'Parts of an overpayment to apply to next year\'s estimated tax, to contribute to a CHET account (Schedule CT-CHET) or to designated charities (Schedule 5).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'applyToNextYear', label: 'Line 23: apply to next year\'s estimated tax', kind: 'money' },
      { key: 'chetContribution', label: 'Line 24: CHET contribution', kind: 'money' },
      { key: 'charities', label: 'Line 24a: contributions to designated charities', kind: 'money' },
    ],
  },
  { ...paymentsPanel('CT'), title: 'CT estimated and other payments', officialTitle: 'Form CT-1040 lines 19, 20' },
];

export const CT: StateModule<CtYearRules> = {
  code: 'CT',
  name: 'Connecticut',
  forms: { resident: 'Form CT-1040', nonresident: 'Form CT-1040NR/PY' },
  years: CT_RULES,
  computeResident: computeCt,
  // WP-M1: Form CT-1040NR/PY for a part-year resident (tax on all income times the Connecticut-source share, line 9).
  partYear: { method: 'income_ratio', form: 'Form CT-1040NR/PY (part-year resident)', compute: computeCtPartYear },
  // WP-M2: the same form for a nonresident (Schedule CT-SI) and Schedule 2 on CT-1040 and CT-1040NR/PY.
  nonresident: { method: 'income_ratio', form: 'Form CT-1040NR/PY (nonresident)', compute: computeCtPartYear },
  otherStateCredit: { form: 'Schedule 2 (Form CT-1040, Form CT-1040NR/PY)', compute: ctOtherStateCredit },
  // The old table's nonresident approximation. Not used while `nonresident` is set: Table B on the income sourced to
  // Connecticut, no exemption.
  legacyNonresidentTax: (sourced, status, rules) => {
    const taxable = Math.max(0, sourced);
    return { taxable, tax: bracketTax(taxable, rules.brackets[ctFilingStatus(status).column]), deduction: 0 };
  },
  treatmentOfFederalLossAmounts: {
    // Conn. Gen. Stat. 12-701(a)(20) starts from federal adjusted gross income and names no change for the deduction.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: [],
  panels: PANELS,
};
