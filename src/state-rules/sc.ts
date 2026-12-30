/**
 * South Carolina (WP-S1): resident Form SC1040 for tax years 2024, 2025 and 2026, line by line, with the SC1040TC,
 * TC-60 and (2026) Schedule ADJ.
 *
 * Sources, read 2026-11-30 on dor.sc.gov:
 * - SC1040 Instructions 2024 (September 2024) and 2025 (August 2025), dor.sc.gov/sites/dor/files/forms/SC1040Instr_<year>.pdf:
 *   line 1, additions a-e (pp. 3-5, state tax addback worksheet p. 4), subtractions f-w (pp. 6-14, retirement and
 *   age 65 worksheets pp. 9-11, dependent worksheets pp. 12, 14), tax (p. 14), credits 11-13 (pp. 15-16), payments
 *   16-22 (pp. 17-18), lines 24-34 (pp. 18-21, use tax worksheet p. 20).
 * - SC1040 2024 (Rev. 7/8/24) and 2025 (Rev. 4/21/25): the line layout, identical in both years.
 * - SC1040TT 2024 and 2025: tax tables under $100,000 and the rate schedule (2024: 6.2% minus $659; 2025: 6% minus $642).
 * - SC1040TC 2025 (Rev. 3/21/25) and SC SCH.TC-60 (Rev. 5/8/23): EITC 125% of the federal credit, nonrefundable.
 * - SC Information Letter #26-4 (Revised, January 30, 2026): South Carolina conforms to the IRC as of December 31, 2024
 *   and has not adopted the One Big Beautiful Bill Act; 2025 returns adjust for the standard deduction increase, the
 *   senior, tip, overtime and car loan interest deductions and the higher SALT limit.
 * - 2026: SC Information Letter #26-20 (August 31, 2026, Act 110 of 2026), and the 2026 SC1040 (Rev. 6/22/26),
 *   Schedule ADJ (Rev. 6/24/26), SC1040 Instructions 2026 (November 2026) and SC1040TT 2026 (Revised 6/17/26) published
 *   for software developers at dor.sc.gov/sites/dor/files/SoftwareDeveloperForms/.
 *
 * 2024 and 2025 start from federal taxable income (line 1) and add and subtract South Carolina modifications. 2026
 * starts from federal AGI, subtracts the South Carolina Income Adjusted Deduction (SCIAD) and the Schedule ADJ items.
 *
 * Part-year residents (WP-M1): the SC1040 with Schedule NR, the option of filing as a nonresident (sources read
 * 2026-12-02: Schedule NR 2024 and 2025 and their instructions, dor.sc.gov/sites/dor/files/forms/SchNR_<year>.pdf and
 * SchNRInst_<year>.pdf; the 2026 Schedule NR and the 2026 SC1040 Instructions' Schedule NR pages for software
 * developers; TC-60 2025; SC1040 Instructions lines 11 and 12). The other option, a full-year resident return with
 * the credit for tax paid to the other state, is not compared.
 *
 * Nonresidents and the credit for tax paid to another state (WP-M2), read 2026-12-04: Schedule NR instructions 2024 and
 * 2025 ("Use the Schedule NR if you are a nonresident of South Carolina or you are filing as a part-year resident";
 * Column B "the total income taxed by South Carolina"; lines 36 and 37 need residence "for at least part of the year");
 * SC1040 Instructions 2024 and 2025 (line 11: 7% of the expenses prorated by line 45 for a part-year resident or
 * nonresident); SC1040TC 2024 (Rev. 7/11/24), 2025 (Rev. 3/21/25) and 2026 (Rev. 7/29/26, software developers) with
 * the Worksheet for Taxes Paid to Another State and its instructions (`scOtherStateCredit`): residents and part-year
 * residents only, one worksheet per state, Schedule NR filers included. South Carolina has no reciprocal agreement (no
 * form or instruction read lists one; Column B line 1 takes "All wages ... reported to you as South Carolina income").
 *
 * Left to other packages: the return itself (WP-O3). South Carolina has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, sourcedWhileResident, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumAveragingTax, lumpSumForms, shareOfLumpSumReceivedAsResident, taxByRateSchedule } from './lump-sum-distribution.js';
import { formRatio, type PartYearInfo } from './residency.js';

const SCDOR = 'https://dor.sc.gov/sites/dor/files';

/** SC filing status groups: the SCIAD (2026) and the 2025 standard deduction adjustment depend on them. */
type ScGroup = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qss';

/** SC1040TT: the schedule the tax tables and the rate schedule are figured from. */
export type ScTaxSchedule =
  /** 2024-2025: 0% up to `zeroTo`, 3% up to `threeTo`, then `topRate` x income minus `constant`. */
  | { kind: 'three'; zeroTo: number; threeTo: number; topRate: number; constant: number }
  /** 2026 (Act 110): `lowRate` x income below `breakAt`, then `topRate` x income minus `constant`. */
  | { kind: 'two'; lowRate: number; breakAt: number; topRate: number; constant: number };

export interface ScYearRules extends StateYearRulesBase {
  /** Line 1: federal taxable income (2024-2025) or federal AGI with Schedule ADJ (2026). */
  layout: 'taxable_income' | 'agi';
  schedule: ScTaxSchedule;
  /** Worksheet for South Carolina dependent exemption, line 1 (also the per-child amount for dependents under 6). */
  dependentExemption: number;
  /** Retirement deduction: up to $3,000 under 65, $10,000 at 65 or older (line p / Schedule ADJ line h). */
  retirement: { under65: number; age65: number };
  /** Age 65 and older deduction (line q / Schedule ADJ line i). */
  age65Deduction: number;
  /** SC EITC: 125% of the federal credit, nonrefundable; `max` from 2026 ($200). */
  eitc: { rate: number; max: number | null };
  /** Line 11: 7% of the federal expenses, at most $210 (one) / $420 (two or more). */
  childCare: { rate: number; maxOne: number; maxTwo: number };
  /** Line 12: .007 of the lower spouse's qualified earned income up to $50,000, at most $350. */
  twoWageEarner: { rate: number; incomeCap: number; max: number };
  /** Volunteer deduction per person; subsistence allowance per workday; consumer protection limits. */
  volunteer: number;
  subsistencePerDay: number;
  consumerProtection: { individual: number; jointOrDependents: number };
  /** Schedule ADJ line u (2026): poll worker pay excluded, at most this amount; null when the form has no line. */
  pollWorkerMax: number | null;
  /**
   * Line a worksheet (2024-2025): the federal SALT limit used on its line 5, as South Carolina adopts it (MFS half).
   * null when there is no state tax addback (2026).
   */
  saltLimit: number | null;
  /**
   * 2025 only (IL 26-4): One Big Beautiful Bill Act deductions South Carolina has not adopted, added back on line e.
   * `standardIncrease`: the increase of the basic standard deduction by filing status.
   */
  obbbaAddback: { standardIncrease: Record<ScGroup, number> } | null;
  /** 2026: SCIAD by filing status: the amount, the phase-out start ("numerator") and width ("denominator"). */
  sciad: Record<ScGroup, { amount: number; numerator: number; denominator: number }> | null;
  /** 2026 filing requirement (Instructions p. 2): gross income over the SCIAD plus $15,000 per filer 65 or older. */
  filingThreshold: { base: Record<ScGroup, number>; perSenior: number } | null;
  /** Figures carried or read from drafts, shown on every return of the year. */
  provisional: string[];
}

const COMMON = {
  retirement: { under65: 3000, age65: 10000 },
  age65Deduction: 15000,
  childCare: { rate: 0.07, maxOne: 210, maxTwo: 420 },
  twoWageEarner: { rate: 0.007, incomeCap: 50000, max: 350 },
  volunteer: 6000,
  subsistencePerDay: 16,
  consumerProtection: { individual: 300, jointOrDependents: 1000 },
};

export const SC_RULES: Partial<Record<TaxYear, ScYearRules>> = {
  2024: {
    sources: [`${SCDOR}/forms/SC1040Instr_2024.pdf`, `${SCDOR}/forms/SC1040_2024.pdf`, `${SCDOR}/forms/SC1040TT_2024.pdf`, `${SCDOR}/forms/SC1040TC_2024.pdf`],
    layout: 'taxable_income',
    // SC1040TT 2024 p. 4: "Multiply the amount on line 5 by 6.2%; Subtract $659"; the table rows are figured with
    // 0% to $3,460 and 3% to $17,330 (every printed row checked).
    schedule: { kind: 'three', zeroTo: 3460, threeTo: 17330, topRate: 0.062, constant: 659 },
    dependentExemption: 4790, // Instructions 2024, worksheets for lines t and w: "$4,790"
    ...COMMON,
    eitc: { rate: 1.25, max: null }, // TC-60: "Beginning with the 2023 tax year, the credit is 125%"
    pollWorkerMax: null,
    saltLimit: 10000, // Instructions 2024 p. 4, worksheet line 5: "federal limit of $10,000 ($5,000 if MFS)"
    obbbaAddback: null,
    sciad: null,
    filingThreshold: null,
    provisional: [],
  },
  2025: {
    sources: [`${SCDOR}/forms/SC1040Instr_2025.pdf`, `${SCDOR}/forms/SC1040_2025.pdf`, `${SCDOR}/forms/SC1040TT_2025.pdf`,
      `${SCDOR}/forms/SC1040TC_2025.pdf`, `${SCDOR}/forms/TC60_2025.pdf`, `${SCDOR}/policies/IL26-4(revised).pdf`],
    layout: 'taxable_income',
    // SC1040TT 2025 p. 4: "Multiply the amount on line 5 by 6%; Subtract $642"; table: 0% to $3,560, 3% to $17,830.
    schedule: { kind: 'three', zeroTo: 3560, threeTo: 17830, topRate: 0.06, constant: 642 },
    dependentExemption: 4930, // Instructions 2025 pp. 12, 14: "$4,930"
    ...COMMON,
    eitc: { rate: 1.25, max: null },
    pollWorkerMax: null,
    // Instructions 2025 print the federal $40,000 limit, but IL 26-4 (Jan. 30, 2026) says South Carolina has not
    // adopted the OBBBA's higher SALT limit: the pre-OBBBA $10,000 ($5,000 MFS) is used, the excess added back on line e.
    saltLimit: 10000,
    // IL 26-4 item 1: "increased by $750 for Single and Married Filing Separately, $1,125 for Head of Household, and
    // $1,500 for Married Filing Jointly and Qualifying Surviving Spouse".
    obbbaAddback: { standardIncrease: { single: 750, mfs: 750, hoh: 1125, mfj: 1500, qss: 1500 } },
    sciad: null,
    filingThreshold: null,
    provisional: [],
  },
  2026: {
    sources: [`${SCDOR}/policies/IL26-20.pdf`, `${SCDOR}/SoftwareDeveloperForms/SC1040.pdf`, `${SCDOR}/SoftwareDeveloperForms/SCH_ADJ.pdf`,
      `${SCDOR}/SoftwareDeveloperForms/SC1040Inst.pdf`, `${SCDOR}/SoftwareDeveloperForms/SC1040TT.pdf`],
    layout: 'agi',
    // IL 26-20 and SC1040TT 2026 p. 4: "$0 - $29,999 1.99% times taxable income; $30,000 or more (5.21% times taxable
    // income) minus $966".
    schedule: { kind: 'two', lowRate: 0.0199, breakAt: 30000, topRate: 0.0521, constant: 966 },
    dependentExemption: 5040, // Instructions 2026 p. 25, Schedule ADJ lines b and c: "$5,040"
    ...COMMON,
    eitc: { rate: 1.25, max: 200 }, // Instructions 2026 p. 14: "If the result is $200 or more, enter $200"
    pollWorkerMax: 2500, // Instructions 2026 p. 32, line u: "the maximum exclusion amount is $2,500"
    saltLimit: null,
    obbbaAddback: null,
    // Instructions 2026 p. 13, SCIAD table: standard SCIAD, phase-out numerator and denominator.
    sciad: {
      single: { amount: 15000, numerator: 40000, denominator: 55000 },
      mfs: { amount: 15000, numerator: 40000, denominator: 55000 },
      hoh: { amount: 22500, numerator: 60000, denominator: 82500 },
      mfj: { amount: 30000, numerator: 80000, denominator: 110000 },
      qss: { amount: 30000, numerator: 80000, denominator: 110000 },
    },
    // Instructions 2026 p. 2 chart: under 65 $15,000 / $30,000 / $15,000 / $22,500 / $30,000; $15,000 more per filer 65+.
    filingThreshold: { base: { single: 15000, mfj: 30000, mfs: 15000, hoh: 22500, qss: 30000 }, perSenior: 15000 },
    provisional: [
      'The 2026 SC1040, Schedule ADJ, instructions and tax tables used here are the versions SCDOR published for software developers (June to November 2026); the final forms may differ.',
    ],
  },
};

/** The SC1040 filing status: the federal one (Instructions: "Choose the same filing status that you used on your federal return"). */
export function scFilingStatus(status: FilingStatus): { code: string; label: string; group: ScGroup } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', group: 'mfj' };
    case 'married_separate': return { code: '3', label: 'Married filing separately', group: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', group: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', group: 'qss' };
    default: return { code: '1', label: 'Single', group: 'single' };
  }
}

/** The schedule's tax on an amount, unrounded (the tables and the rate schedule both start from it). */
export function scScheduleTax(x: number, s: ScTaxSchedule): number {
  if (x <= 0) return 0;
  if (s.kind === 'two') return x < s.breakAt ? x * s.lowRate : x * s.topRate - s.constant;
  if (x <= s.zeroTo) return 0;
  if (x <= s.threeTo) return (x - s.zeroTo) * 0.03;
  return x * s.topRate - s.constant;
}

/** Round half to even, to whole dollars: how the printed 2024 table rounds (2025 and 2026 rows never fall on .50). */
const halfEven = (v: number): number => {
  const f = Math.floor(v);
  const d = v - f;
  if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
  return Math.round(v);
};

/**
 * SC1040 line 6 (2026 line 8a): below $100,000 the SC1040TT tax table (rows $50 wide below $7,000 and $100 wide from
 * $7,000, each taxed at its midpoint); from $100,000 the rate schedule (rate x income, rounded, minus the constant).
 */
/** SC4972 tax schedules for lines 19 and 22: over, tax on that amount, rate on the rest (2024: 6.2% less $659 and so on). */
const LUMP_SUM_RATE_SCHEDULE: Record<string, [number, number, number][]> = {
  '2024': [[0, 0, 0], [3460, 3460 * 0.03 - 104, 0.03], [17330, 17330 * 0.062 - 659, 0.062]],
  '2025': [[0, 0, 0], [3560, 3560 * 0.03 - 107, 0.03], [17830, 17830 * 0.06 - 642, 0.06]],
  '2026': [[0, 0, 0.0199], [30000, 30000 * 0.0521 - 966, 0.0521]],
};

export function scTax(taxable: number, rules: ScYearRules): { tax: number; method: 'table' | 'schedule' } {
  const x = Math.max(0, dollars(taxable));
  if (x >= 100000) return { tax: dollars(x * rules.schedule.topRate) - rules.schedule.constant, method: 'schedule' };
  const width = x < 7000 ? 50 : 100;
  const lo = Math.floor(x / width) * width;
  return { tax: Math.max(0, halfEven(scScheduleTax(lo + width / 2, rules.schedule))), method: 'table' };
}

/**
 * 2026 SCIAD Worksheet (Instructions p. 12): the standard SCIAD, reduced by the amount times (AGI - numerator) /
 * denominator, that reduction rounded down to the nearest $10; zero once the fraction reaches 1.
 */
export function scSciad(agi: number, group: ScGroup, rules: ScYearRules): number {
  const t = rules.sciad?.[group];
  if (!t) return 0;
  const over = dollars(agi) - t.numerator;
  if (over <= 0) return t.amount;
  const ratio = over / t.denominator;
  if (ratio >= 1) return 0;
  return t.amount - Math.floor(t.amount * ratio / 10 + 1e-9) * 10;
}

/**
 * Schedule NR lines 1-16 (WP-M1, part-year resident filing as a nonresident): Column A the federal amounts, Column B
 * the South Carolina part the allocation found (income while a resident and South Carolina source income). Column B
 * leaves out the refund (line 4: "Do not enter an amount in Column B"), Social Security (line 14: "Do not enter any of
 * these amounts in Column B") and U.S. obligation interest (line 2), and adds interest on other states' obligations
 * received while a resident (line 2, exempt federally so not in Column A).
 */
export function scNrIncome(py: PartYearInfo, b: { usInterestB: number; otherStateInterestB: number; usDividendsB: number }): Record<string, number> {
  const L: Record<string, number> = {};
  const income: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-1']], ['5', ['s1-2a']], ['6', ['s1-3']], ['7', ['7']], ['8', ['s1-4']],
    ['9', ['4b']], ['10', ['5b']], ['11', ['s1-5']], ['12', ['s1-6']], ['13', ['s1-7']], ['14', ['6b']], ['15', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  const col = (keys: string[], f: 'federal' | 'state') => dollars(keys.reduce((t, k) => t + num(py.lines[k]?.[f]), 0));
  income.forEach(([l, keys]) => { L[`${l}A`] = col(keys, 'federal'); L[`${l}B`] = col(keys, 'state'); });
  L['2B'] = Math.max(0, L['2B'] - b.usInterestB) + b.otherStateInterestB;
  L['3B'] = Math.max(0, L['3B'] - b.usDividendsB);
  L['4B'] = 0;
  L['14B'] = 0;
  L['16A'] = income.reduce((t, [l]) => t + L[`${l}A`], 0);
  L['16B'] = income.reduce((t, [l]) => t + L[`${l}B`], 0);
  return L;
}

/** Schedule NR line 45: line 31 Column B / Column A, "Round to the second decimal", not over 100% (nor under 0). */
export function scProration(b31: number, a31: number): number {
  if (a31 <= 0) return b31 > 0 ? 1 : 0;
  return formRatio(b31, a31, 2);
}

/**
 * SC1040TC line 1, the Worksheet for Taxes Paid to Another State (SC1040TC 2024, 2025 and 2026 instructions), one per
 * state, for residents and part-year residents ("available for South Carolina residents and part-year residents only"):
 * line 1 `home.income`, the South Carolina gross income (the caller's worksheet A-E, or for a Schedule NR filer line 16
 * Column B less lines 33-37, and 2026 line 46); line 2 the part of line 1 taxed by the other state (income received
 * while a resident and sourced to it); line 3 = line 2 / line 1, two decimals, at most 100%; line 4 `home.tax` (SC1040
 * line 10; 2026 line 9); line 5 = line 4 x line 3; line 6 the line 6 worksheet: A the income the other state taxed, B
 * the income taxed by both, C = B / A, D its tax after credits, E = D x C; line 7 the lesser of lines 5 and 6.
 */
export function scOtherStateCredit(ctx: StateContext, _rules: ScYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const sourced = dollars(sourcedWhileResident(ctx, r)['9'] || 0);
    const doubled = Math.max(0, Math.min(sourced, home.income, base.income > 0 ? dollars(base.income) : sourced));
    if (doubled <= 0 || home.income <= 0) return;
    const ratio = formRatio(doubled, home.income, 2);
    const share = dollars(home.tax * ratio);
    const otherIncome = Math.max(doubled, dollars(base.income));
    const paid = dollars(base.tax * Math.min(1, doubled / otherIncome));
    const allowed = Math.max(0, Math.min(share, paid));
    const k = `TC-${r.state}-`;
    Object.assign(out.lines, {
      [`${k}1`]: home.income, [`${k}2`]: doubled, [`${k}3-x100`]: Math.round(ratio * 100), [`${k}4`]: home.tax, [`${k}5`]: share,
      [`${k}6A`]: otherIncome, [`${k}6B`]: doubled, [`${k}6D`]: dollars(base.tax), [`${k}6`]: paid, [`${k}7`]: allowed,
    });
    out.credited.push({ fromState: r.state, sourceTaxPaid: paid, homeAttributableTax: share, creditAllowed: allowed });
    out.total += allowed;
  });
  if (out.credited.length) out.notes.push('SC1040TC Worksheet for Taxes Paid to Another State: line 2 is the income received while a South Carolina resident that is sourced to and taxed by the other state (wages where you worked, property where it is), and line 6 D is that state\'s tax after credits as this app figures it (its own return, not your W-2 withholding). South Carolina additions and subtractions related to that income (worksheet lines e and v, Schedule NR lines 32 and 41) are not split out. Attach a copy of each other state\'s return.');
  return out;
}

/** Age at the end of the tax year from a YYYY-MM-DD birth date ("reaches age 65" during the year), or null. */
const ageAtYearEnd = (dob: unknown, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(String(dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** How a 1099-R is treated by South Carolina (panel `sc-retirement`). */
type ScRetirementKind = 'own' | 'military' | 'survivor' | 'survivor_military' | 'disability' | 'guard_reserve' | 'railroad' | 'not_qualified';

/** Typed additions and subtractions, with the line each goes on in 2024-2025 and on the 2026 Schedule ADJ. */
const TYPED: { key: string; label: string; old: string | null; adj: string | null }[] = [
  { key: 'out_of_state_loss', label: 'Addition: out-of-state losses (rental, business, real property in another state)', old: 'b', adj: 'ADJ1-a' },
  { key: 'guard_expenses', label: 'Addition: National Guard / Reserve expenses deducted federally', old: 'c', adj: 'ADJ1-b' },
  { key: 'other_addition', label: 'Addition: other (bonus depreciation, federal NOL over SC NOL, credits\' contributions, ...)', old: 'e', adj: 'ADJ1-d' },
  { key: 'disability', label: 'Subtraction: total and permanent disability retirement income not on a 1099-R below', old: 'g', adj: 'ADJ2-e' },
  { key: 'out_of_state_income', label: 'Subtraction: out-of-state rental, business income or gain on real property in another state', old: 'h', adj: 'ADJ2-l' },
  { key: 'college_529', label: 'Subtraction: contributions to Future Scholar or the SC Tuition Prepayment Program', old: 'k', adj: 'ADJ2-o' },
  { key: 'atbi', label: 'Subtraction: active trade or business income deduction (I-335 line 5)', old: 'l', adj: 'ADJ2-k' },
  { key: 'guard_pay', label: 'Subtraction: nontaxable National Guard or Reserve drill and training pay', old: 'n', adj: 'ADJ2-q' },
  { key: 'consumer_protection', label: 'Subtraction: identity theft protection costs (limits apply)', old: 'u', adj: 'ADJ2-s' },
  { key: 'preceptor', label: 'Subtraction: preceptor deduction (TC-62)', old: 'v', adj: 'ADJ2-t' },
  { key: 'poll_worker', label: 'Subtraction: poll worker pay (2026: up to $2,500)', old: 'v', adj: 'ADJ2-u' },
  { key: 'other_subtraction', label: 'Subtraction: other (Palmetto ABLE, SC NOL, special needs adoption $2,000, catastrophe savings, ...)', old: 'v', adj: 'ADJ2-v' },
];

/** Notes for amounts left in panels South Carolina no longer reads (the shared catalog used before this module). */
function unusedPanelNotes(ctx: StateContext, keys: string[]): string[] {
  const out: string[] = [];
  ctx.panels.forEach(p => {
    if (keys.includes(p.itemKey) || !(num(p.amount) || (p.rows || []).length)) return;
    if (p.itemKey === 'sc-two-wage-earner-credit') out.push('The two wage earner credit typed under the old South Carolina input is not used: it is now figured from each spouse\'s wages and self-employment income (line 12).');
    else out.push(`An amount entered under "${p.itemKey}" before South Carolina had its own inputs is not used: enter it again under the South Carolina input it belongs to.`);
  });
  const legacy = ctx.input.stateSpecific?.[ctx.code];
  if (legacy && (num(legacy.otherIncome) || num(legacy.adjustments) || num(legacy.credits) || num(legacy.itemizedDeductions))) {
    out.push('South Carolina amounts typed in the old one-line state fields are not used: enter them under the South Carolina inputs.');
  }
  return out;
}

function computeSc(ctx: StateContext, rules: ScYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const year = ctx.year;
  const status = scFilingStatus(input.filingStatus);
  const joint = input.filingStatus === 'married_joint';
  const agiLayout = rules.layout === 'agi';
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key));
  const L: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const ages: Record<PersonRole, number | null> = {
    taxpayer: ageAtYearEnd(input.taxpayer?.dateOfBirth, year),
    spouse: ageAtYearEnd(input.spouse?.dateOfBirth, year),
  };
  const is65 = (p: PersonRole) => (ages[p] ?? 0) >= 65;
  const facts = panelRows(ctx, 'sc-facts')[0] || {};
  const typed = panelRows(ctx, 'sc-adjustments');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.kind) === key).reduce((s, r) => s + pos(r.amount), 0));


  // ---- Shared amounts (each is a line in both layouts).
  const agi = dollars(federalAdjustedGrossIncomeOnForm(fed));
  // Interest on obligations of other states, exempt federally: 1099-INT box 8 and 1099-DIV box 12, less the SC part.
  const interestFacts = panelRows(ctx, 'sc-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  const otherStateInterest = dollars(Math.max(0, exemptInterest - pos(interestFacts.scObligationInterest)));
  const usInterest = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0) + pos(interestFacts.usObligationDividends));
  const stateRefund = dollars(pos(fed.recoveries?.scheduleLine1));
  // Net capital gain (Instructions line i): net long-term gain (Schedule D line 15) less net short-term loss (line 7).
  const sd = fed.scheduleD?.lines || {};
  const ltcg = num(sd['15']);
  const stcg = num(sd['7']);
  const netCapitalGain = Math.max(0, ltcg + Math.min(0, stcg));
  const capGain44 = dollars(netCapitalGain * 0.44);

  // Dependents: those claimed on the federal return; under 6 at December 31 from the dependent list (or typed count).
  const fromList = fed.dependentsCalc.fromList;
  const dependentPeople = fed.dependentsCalc.people.filter(p => p.dependent);
  const dependents = fromList ? dependentPeople.length : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
  const under6 = fromList ? dependentPeople.filter(p => p.age !== null && p.age < 6).length : Math.max(0, Math.min(dependents, Math.round(pos(facts.under6Count))));
  const dependentExemption = dependents * rules.dependentExemption;
  const under6Deduction = under6 * rules.dependentExemption;

  // ---- Retirement income by person (worksheets for lines p-1 to q-2; 2026 Schedule ADJ lines g to i).
  const rFacts = panelRows(ctx, 'sc-retirement');
  const factOf = (id: number) => rFacts.find(r => String(r.sourceId) === String(id));
  const own: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const military: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const survivorRows: { amount: number; military: boolean; dob: unknown }[] = [];
  let disabilityRet = 0;
  let guardReserve = 0;
  let railroad = 0;
  let penaltyExcluded = 0;
  let inheritedNoted = false;
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const f = factOf(d.id);
    const kind = (f ? String(f.kind || 'own') : 'own') as ScRetirementKind;
    const who = ownerOf(d);
    // "Any portion of qualified retirement income ... that resulted in a federal premature withdrawal penalty does not
    // qualify" (and "Income that is subject to a penalty for premature distribution does not qualify as military").
    const penalized = d.additionalTax > 0;
    if (kind === 'railroad') { railroad += d.taxable; return; }
    if (kind === 'disability') { disabilityRet += d.taxable; return; }
    if (kind === 'guard_reserve') { guardReserve += d.taxable * Math.min(100, pos(f?.excludablePercent)) / 100; return; }
    if (kind === 'not_qualified') return;
    if (penalized) { penaltyExcluded += d.taxable; return; }
    if (kind === 'survivor' || kind === 'survivor_military') { survivorRows.push({ amount: d.taxable, military: kind === 'survivor_military', dob: f?.deceasedSpouseDob }); return; }
    if (kind === 'military') { military[who] += d.taxable; return; }
    // Own plan: a death benefit (code 4) received as a beneficiary is not from the person's own plan unless marked.
    if (!f && d.codes.includes('4')) { inheritedNoted = true; return; }
    own[who] += d.taxable;
  });
  if (penaltyExcluded > 0) notes.push('A 1099-R that carries the federal 10% early withdrawal tax does not qualify for the South Carolina retirement deduction.');
  if (inheritedNoted) notes.push('A 1099-R with code 4 (death) is not counted for the retirement deduction: mark it as received as a surviving spouse under the South Carolina retirement input if it is.');
  const milDed: Record<PersonRole, number> = { taxpayer: dollars(military.taxpayer), spouse: dollars(military.spouse) };
  const retDed: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const age65Ded: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  people.forEach(p => {
    const max = is65(p) ? rules.retirement.age65 : rules.retirement.under65;
    retDed[p] = Math.min(Math.max(0, max - milDed[p]), dollars(own[p]));
    age65Ded[p] = is65(p) ? Math.max(0, rules.age65Deduction - retDed[p] - milDed[p]) : 0;
  });
  let survivorRet = 0;
  let survivorMil = 0;
  survivorRows.forEach(r => {
    if (r.military) { survivorMil += dollars(r.amount); return; }
    const age = ageAtYearEnd(r.dob, year);
    survivorRet += Math.min(age !== null && age >= 65 ? rules.retirement.age65 : rules.retirement.under65, dollars(r.amount));
  });
  if (survivorRows.some(r => !r.military && ageAtYearEnd(r.dob, year) === null)) notes.push('Surviving spouse retirement deduction: enter the deceased spouse\'s birth date; without it the $3,000 under-65 limit is used.');
  if (people.some(p => ages[p] === null) && (own.taxpayer + own.spouse + military.taxpayer + military.spouse > 0 || num(fed.socialSecurity?.taxable) > 0)) {
    notes.push('South Carolina retirement and age 65 deductions depend on age: enter each filer\'s birth date (without it the under-65 amounts are used).');
  }

  // Other subtractions.
  const volunteer = Math.max(0, Math.min(people.length, Math.round(pos(facts.volunteerCount)))) * rules.volunteer;
  const subsistence = dollars(Math.round(pos(facts.subsistenceDays)) * rules.subsistencePerDay);
  const cpLimit = joint || dependents > 0 ? rules.consumerProtection.jointOrDependents : rules.consumerProtection.individual;
  const consumerProtection = Math.min(cpLimit, typedSum('consumer_protection'));
  const pollWorkerTyped = typedSum('poll_worker');
  const pollWorker = rules.pollWorkerMax === null ? pollWorkerTyped : Math.min(rules.pollWorkerMax * people.length, pollWorkerTyped);
  const socialSecurity = dollars(pos(fed.socialSecurity?.taxable) + railroad);

  // ---- Lines 1 to 5 (2024-2025) or 1 to 7 with Schedule ADJ (2026).
  const schA = fed.itemizedCalc.scheduleALines || {};
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  let incomeSubjectToTax: number;
  let deductions = 0;
  if (!agiLayout) {
    // Line 1: federal taxable income (zero or more); line r takes a negative amount (Form 1040 line 14 over line 11).
    const fedTi = dollars(num(fed.taxableIncomeCalc.result));
    const line14 = num(fed.deductionLines?.['14'] ?? (num(fed.deductionCalc.result) + num(fed.qbiDeduction) + num(fed.additionalDeductionsCalc?.total)));
    L['1'] = Math.max(0, fedTi);
    const negativeTi = dollars(Math.max(0, line14 - federalAdjustedGrossIncomeOnForm(fed)));

    // Line e (other additions): typed items, the QBI deduction (Instructions: "Add back the qualified business income
    // deduction under IRC Section 199A") and, for 2025, the OBBBA deductions South Carolina has not adopted (IL 26-4).
    L['e-typed'] = typedSum('other_addition');
    L['e-qbi'] = dollars(pos(fed.qbiDeduction));
    let saltExcess = 0;
    if (rules.obbbaAddback) {
      const add = fed.additionalDeductionsCalc;
      // The increase is added back when the federal return took the regular standard deduction. A filer who can be
      // claimed as a dependent has a smaller standard deduction that the increase reaches only near the regular
      // amount: not figured (note).
      const rule = fed.itemizedCalc.standardDeductionRule || 'regular';
      L['e-std'] = !itemized && rule === 'regular' ? rules.obbbaAddback.standardIncrease[status.group] : 0;
      if (!itemized && rule === 'dependent') notes.push('2025 line e: if your standard deduction as a dependent is above $15,000 ($30,000 joint, $22,500 head of household), add the part above it as an other addition (SC Information Letter #26-4).');
      L['e-senior'] = dollars(pos(add?.seniorDeduction));
      L['e-tips'] = dollars(pos(add?.tipsDeduction));
      L['e-overtime'] = dollars(pos(add?.overtimeDeduction));
      L['e-carloan'] = dollars(pos(add?.carLoanInterestDeduction));
      // SALT deducted above the pre-OBBBA limit ($10,000; $5,000 married filing separately).
      const limit = (rules.saltLimit ?? 0) / (status.group === 'mfs' ? 2 : 1);
      saltExcess = itemized ? dollars(Math.max(0, pos(schA['5e']) - Math.min(pos(schA['5d']), limit))) : 0;
      L['e-salt'] = saltExcess;
    }
    L['e'] = ['e-typed', 'e-qbi', 'e-std', 'e-senior', 'e-tips', 'e-overtime', 'e-carloan', 'e-salt'].reduce((s, k) => s + (L[k] || 0), 0);

    // Line a: state tax addback worksheet (federal itemizers who deducted state income or sales tax).
    if (itemized && rules.saltLimit !== null) {
      const limit = rules.saltLimit / (status.group === 'mfs' ? 2 : 1);
      L['SA-1'] = dollars(pos(schA['17'] ?? fed.itemizedCalc.totalItemizedDeductions) - saltExcess);
      // Line 2: the standard deduction that would have been allowed (zero MFS); for 2025 without the OBBBA increase.
      const std = num(fed.itemizedCalc.standardDeduction);
      L['SA-2'] = status.group === 'mfs' ? 0 : dollars(Math.max(0, std - (rules.obbbaAddback ? rules.obbbaAddback.standardIncrease[status.group] : 0)));
      L['SA-3'] = Math.max(0, L['SA-1'] - L['SA-2']);
      L['SA-4'] = dollars(pos(schA['5a']));
      L['SA-5'] = Math.max(0, limit - dollars(pos(schA['5b']) + pos(schA['5c'])));
      L['SA-6'] = Math.min(L['SA-3'], L['SA-4'], L['SA-5']);
    }
    L['a'] = L['SA-6'] || 0;
    L['b'] = typedSum('out_of_state_loss');
    L['c'] = typedSum('guard_expenses');
    L['d'] = otherStateInterest;
    L['2'] = L['a'] + L['b'] + L['c'] + L['d'] + L['e'];
    L['3'] = L['1'] + L['2'];

    L['f'] = stateRefund;
    L['g'] = dollars(disabilityRet) + typedSum('disability');
    L['h'] = typedSum('out_of_state_income');
    L['i'] = capGain44;
    L['j'] = volunteer;
    L['k'] = typedSum('college_529');
    L['l'] = typedSum('atbi');
    L['m'] = usInterest;
    L['n'] = typedSum('guard_pay');
    L['o'] = socialSecurity;
    L['p-1'] = retDed.taxpayer;
    L['p-2'] = retDed.spouse;
    L['p-3'] = survivorRet;
    L['p-4'] = milDed.taxpayer;
    L['p-5'] = milDed.spouse;
    L['p-6'] = survivorMil;
    L['q-1'] = age65Ded.taxpayer;
    L['q-2'] = age65Ded.spouse;
    L['r'] = negativeTi;
    L['s'] = subsistence;
    L['t'] = under6Deduction;
    L['u'] = consumerProtection;
    // Line v: other subtractions, including the Reserve / National Guard retirement exclusion (Instructions p. 13).
    L['v'] = typedSum('other_subtraction') + typedSum('preceptor') + pollWorker + dollars(guardReserve);
    L['w'] = dependentExemption;
    L['4'] = ['f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'q-1', 'q-2', 'r', 's', 't', 'u', 'v', 'w']
      .reduce((s, k) => s + L[k], 0);
    L['5'] = Math.max(0, L['3'] - L['4']);
    incomeSubjectToTax = L['5'];
  } else {
    // 2026: line 1 federal AGI (a negative AGI is Schedule ADJ subtraction a).
    L['1'] = Math.max(0, agi);
    L['ADJ1-a'] = typedSum('out_of_state_loss');
    L['ADJ1-b'] = typedSum('guard_expenses');
    L['ADJ1-c'] = otherStateInterest;
    L['ADJ1-d'] = typedSum('other_addition');
    L['2'] = L['ADJ1-a'] + L['ADJ1-b'] + L['ADJ1-c'] + L['ADJ1-d'];
    L['3'] = L['1'] + L['2'];
    L['4'] = scSciad(L['1'], status.group, rules);
    L['ADJ2-a'] = Math.max(0, -agi);
    L['ADJ2-b'] = dependentExemption;
    L['ADJ2-c'] = under6Deduction;
    L['ADJ2-d'] = socialSecurity;
    L['ADJ2-e'] = dollars(disabilityRet) + typedSum('disability');
    L['ADJ2-f'] = dollars(guardReserve);
    L['ADJ2-g-1'] = milDed.taxpayer;
    L['ADJ2-g-2'] = milDed.spouse;
    L['ADJ2-g-3'] = survivorMil;
    L['ADJ2-h-1'] = retDed.taxpayer;
    L['ADJ2-h-2'] = retDed.spouse;
    L['ADJ2-h-3'] = survivorRet;
    L['ADJ2-i-1'] = age65Ded.taxpayer;
    L['ADJ2-i-2'] = age65Ded.spouse;
    L['ADJ2-j'] = stateRefund;
    L['ADJ2-k'] = typedSum('atbi');
    L['ADJ2-l'] = typedSum('out_of_state_income');
    L['ADJ2-m'] = capGain44;
    L['ADJ2-n'] = volunteer;
    L['ADJ2-o'] = typedSum('college_529');
    L['ADJ2-p'] = usInterest;
    L['ADJ2-q'] = typedSum('guard_pay');
    L['ADJ2-r'] = subsistence;
    L['ADJ2-s'] = consumerProtection;
    L['ADJ2-t'] = typedSum('preceptor');
    L['ADJ2-u'] = pollWorker;
    L['ADJ2-v'] = typedSum('other_subtraction');
    L['5'] = Object.keys(L).filter(k => k.startsWith('ADJ2-')).reduce((s, k) => s + L[k], 0);
    L['6'] = L['4'] + L['5'];
    L['7'] = Math.max(0, L['3'] - L['6']);
    incomeSubjectToTax = L['7'];
    deductions = L['4'];
  }

  // ---- WP-M1: a part-year resident filing as a nonresident (Schedule NR). The SC1040 lines above are replaced by
  // Schedule NR line 48 ("STOP! If you are a nonresident/part-year filer, you must complete the Schedule NR and go to
  // line 5"; 2026: line 7).
  // WP-M2: a nonresident files the same SC1040 with Schedule NR (Column B "the total income taxed by South Carolina").
  const nr = ctx.residency === 'nonresident';
  const py = ctx.residency === 'part_year' ? ctx.partYear : nr ? ctx.nonresident : undefined;
  let nrPct = 1;
  if (py) {
    const pyShare = (...keys: string[]) => {
      const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
      return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.state), 0) / f)) : py.dayShare;
    };
    // The South Carolina part of one item, as the allocation split it (an amount not on an item: by days).
    const itemShare = (ref: string) => {
      const it = py.items.find(i => i.ref === ref);
      return it && it.amount ? it.parts.reduce((t, x) => t + (x.periodState === ctx.code || x.sourceState === ctx.code ? x.amount : 0), 0) / it.amount : py.dayShare;
    };
    // Line 2, Column B: "Do not include in Column B interest income from US or South Carolina obligations"; interest
    // on other states' obligations is "taxable by South Carolina for the time you were a resident" (each 1099's split).
    const usB = dollars(sources.reduce((t, x, i) => t + (x.type === '1099-INT' ? pos(x.treasuryInterest) * itemShare(`source:${x.id ?? i}`) : 0), 0));
    const exemptB = sources.reduce((t, x, i) => t + ((x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0)) * itemShare(`source:${x.id ?? i}`), 0);
    const otherStateB = exemptInterest > 0 ? dollars(otherStateInterest * exemptB / exemptInterest) : 0;
    const usDivB = dollars(pos(interestFacts.usObligationDividends) * pyShare('3b'));
    const NR = scNrIncome(py, { usInterestB: usB, otherStateInterestB: otherStateB, usDividendsB: usDivB });

    // Lines 17-30: the federal adjustments, Column B by the instructions' formulas.
    const sa = fed.schedule1Adjustments;
    const adjA = dollars(num(py.lines['adj']?.federal));
    let restA = adjA;
    const takeA = (v: number) => { const x = Math.min(restA, dollars(pos(v))); restA -= x; return x; };
    const ratio16 = NR['16A'] > 0 ? Math.min(1, Math.max(0, NR['16B'] / NR['16A'])) : 0;
    const compRatio = pyShare('1z', 's1-3');
    const seRatio = pyShare('s1-3');
    // Line 19 (HSA) and line 26 (IRA): "the percentage of your federal compensation that is South Carolina compensation";
    // lines 21-23: "SC self-employment income / Total self-employment income"; line 27 (student loan) and the lines
    // without a formula of their own (17, 18, 25; 24, 20 and 28 as their own rules say, not followed item by item
    // here): "SC total income (line 16, Column B) / Federal total income (line 16, Column A)".
    const adjRows: [string, number, number][] = [
      ['19', takeA(num(sa?.hsa?.deduction)), compRatio],
      ['21', takeA(pos(fed.otherTaxesCalc?.selfEmploymentTax) / 2), seRatio],
      ['22', takeA(num(sa?.seRetirement?.deduction)), seRatio],
      ['26', takeA((sa?.ira?.persons || []).reduce((t, p) => t + pos(p?.deduction), 0)), compRatio],
      ['27', takeA(num(sa?.studentLoanInterest)), ratio16],
    ];
    adjRows.push(['28', restA, ratio16]);
    adjRows.forEach(([l, a, r]) => { NR[`${l}A`] = a; NR[`${l}B`] = Math.min(a, dollars(a * r)); });
    NR['30A'] = adjRows.reduce((t, [l]) => t + NR[`${l}A`], 0);
    NR['30B'] = adjRows.reduce((t, [l]) => t + NR[`${l}B`], 0);
    NR['31A'] = NR['16A'] - NR['30A'];
    NR['31B'] = NR['16B'] - NR['30B'];
    if (NR['28A'] > 0) notes.push('Schedule NR line 28 holds the federal adjustments without a line of their own here (educator, reservist, self-employed health insurance, early withdrawal penalty, alimony, moving): their South Carolina part is figured by the line 16 ratio. Moving expenses into South Carolina are allowed in full and a penalty only when the interest is South Carolina income: adjust if that applies.');

    // Line 32: additions (typed South Carolina amounts are taken as entered: enter the part that belongs to Column B).
    NR['32'] = typedSum('out_of_state_loss') + typedSum('guard_expenses') + typedSum('other_addition');
    // Lines 33-41: subtractions. Retirement (35) is "retirement income received while you are a resident": the
    // South Carolina part of the 1099-R lines; the age 65 (36) and under-6 (37) deductions need residence for part of
    // the year and are not prorated; the dependent exemption (33) is the worksheet's amount x the federal dependents.
    const retShare = pyShare('4b', '5b');
    const milB: Record<PersonRole, number> = { taxpayer: dollars(military.taxpayer * retShare), spouse: dollars(military.spouse * retShare) };
    const retB: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
    const age65B: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
    people.forEach(p => {
      const max = is65(p) ? rules.retirement.age65 : rules.retirement.under65;
      retB[p] = Math.min(Math.max(0, max - milB[p]), dollars(own[p] * retShare));
      // Line 36: "If you are a resident of South Carolina for at least part of the year": none for a nonresident.
      age65B[p] = is65(p) && !nr ? Math.max(0, rules.age65Deduction - retB[p] - milB[p]) : 0;
    });
    NR['33'] = dependentExemption;
    NR['34'] = dollars(netCapitalGain * pyShare('7') * 0.44);
    NR['35a'] = retB.taxpayer;
    NR['35b'] = retB.spouse;
    NR['35c'] = dollars(survivorRet * retShare);
    NR['35d'] = milB.taxpayer;
    NR['35e'] = milB.spouse;
    NR['35f'] = dollars(survivorMil * retShare);
    NR['36a'] = age65B.taxpayer;
    NR['36b'] = age65B.spouse;
    NR['37'] = nr ? 0 : under6Deduction; // "If you are a resident of South Carolina for at least part of the year"
    NR['38'] = typedSum('college_529');
    NR['39'] = typedSum('atbi');
    NR['40'] = consumerProtection;
    NR['41'] = typedSum('other_subtraction') + typedSum('preceptor') + typedSum('guard_pay') + typedSum('disability') + typedSum('out_of_state_income')
      + pollWorker + volunteer + subsistence + dollars((disabilityRet + guardReserve) * retShare);
    NR['42'] = ['33', '34', '35a', '35b', '35c', '35d', '35e', '35f', '36a', '36b', '37', '38', '39', '40', '41'].reduce((t, k) => t + NR[k], 0);
    NR['43'] = NR['32'] - NR['42'];
    NR['44'] = NR['31B'] + NR['43'];
    NR['45-x100'] = Math.round(scProration(NR['31B'], NR['31A']) * 100);
    nrPct = NR['45-x100'] / 100;

    // Line 46: 2024-2025 the deduction adjustment (Part I federal itemized or standard deduction, less Part II the state
    // tax adjustment and Part III "federal deductions resulting from IRC sections that South Carolina does not adopt":
    // for 2025 the standard deduction increase and SALT above $10,000, SC Information Letter #26-4); 2026 the SCIAD.
    if (!agiLayout) {
      NR['46-I'] = itemized ? dollars(pos(schA['17'] ?? fed.itemizedCalc.totalItemizedDeductions)) : dollars(num(fed.itemizedCalc.standardDeduction));
      NR['46-II'] = L['SA-6'] || 0;
      NR['46-III'] = (L['e-std'] || 0) + (L['e-salt'] || 0);
      NR['46'] = Math.max(0, NR['46-I'] - NR['46-II'] - NR['46-III']);
    } else {
      NR['46'] = scSciad(Math.max(0, agi), status.group, rules); // "based on your federal filing status and your federal AGI"
    }
    NR['47'] = dollars(NR['46'] * nrPct);
    NR['48'] = Math.max(0, NR['44'] - NR['47']);

    // The SC1040 carries line 48 on line 5 (2026: line 7); lines 1-4 (2026: 1-6 and Schedule ADJ) are not filled in.
    const keep = agiLayout ? ['8a', '8b', '8c', '8d', '9'] : [];
    Object.keys(L).forEach(k => { if (!keep.includes(k)) delete L[k]; });
    L[agiLayout ? '7' : '5'] = NR['48'];
    Object.entries(NR).forEach(([k, v]) => { L[`NR-${k}`] = v; });
    incomeSubjectToTax = NR['48'];
    deductions = NR['47'];
    if (nr) notes.push(`Nonresident: SC1040 with Schedule NR. Column B is your income from South Carolina sources, and the deduction is prorated by ${NR['45-x100']}% (line 45). The age 65 and under-6 deductions (lines 36, 37) need South Carolina residence for part of the year, and the credit for taxes paid to another state is for residents and part-year residents only.`);
    else notes.push(`Part-year resident: South Carolina lets you file as a nonresident with Schedule NR (used here: South Carolina income in Column B, the deduction prorated by ${NR['45-x100']}%, the credit for taxes paid to another state on income of your residence period) or as a full-year resident with the credit for tax paid to the other state (not compared here).`);
    if (typed.length) notes.push(`${nr ? 'Nonresident' : 'Part-year'} return: South Carolina additions and subtractions typed under the South Carolina inputs are taken as entered; enter only the part that belongs to the South Carolina income in Column B.`);
  }

  // ---- Tax: line 6 (2026 8a) from the table or the rate schedule; lines 7-9 (2026 8b-8d) as entered.
  const cr = panelRows(ctx, 'sc-credits')[0] || {};
  const tax = scTax(incomeSubjectToTax, rules);
  // Form SC4972: 3.92% of the capital gain part and 10-year averaging on the rest. Lines 4 and 5 take the retirement and
  // age 65 deductions that the SC1040 or Schedule NR did not use.
  let figuredLumpSumTax = 0;
  if (!pos(cr.lumpSumTax)) {
    const deductionsBeyondIncome: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
    let incomeShortfall = py ? 0 : Math.max(0, num(L[agiLayout ? '6' : '4']) - num(L['3']));
    people.forEach(p => { deductionsBeyondIncome[p] = Math.min(age65Ded[p], incomeShortfall); incomeShortfall -= deductionsBeyondIncome[p]; });
    lumpSumForms(ctx).forEach(form => {
      const person = form.recipient;
      const share = form.shareOfDistribution;
      const capitalGainTax = form.usesCapitalGainElection ? form.capitalGain * 0.0392 : 0;
      let averagedTax = 0;
      if (form.usesTenYearOption) {
        const taxable = num(form.lines['10']);
        const mostRetirement = is65(person) ? rules.retirement.age65 : rules.retirement.under65;
        const retirementLeft = form.receivedAs === 'beneficiary' ? 0 : Math.min(taxable * share, Math.max(0, mostRetirement - retDed[person] - milDed[person]));
        const ageLeft = is65(person) && !nr ? Math.max(0, deductionsBeyondIncome[person] - retirementLeft) : 0;
        averagedTax = lumpSumAveragingTax({
          taxableAmount: Math.max(0, taxable - (retirementLeft + ageLeft) / share), annuityValue: num(form.lines['11']), hasMinimumDistributionAllowance: true,
          taxOnEqualPart: taxByRateSchedule(LUMP_SUM_RATE_SCHEDULE[String(year)]),
        }) * share;
        if (form.receivedAs === 'beneficiary') notes.push('SC4972 line 4: the retirement deduction for a surviving spouse is not taken off the lump sum. If you are the surviving spouse, figure SC4972 with it and enter the tax under the South Carolina credits.');
      }
      figuredLumpSumTax += (capitalGainTax + averagedTax) * shareOfLumpSumReceivedAsResident(ctx, form);
    });
  }
  const lumpSum = dollars(pos(cr.lumpSumTax) || figuredLumpSumTax);
  const atbiTax = dollars(pos(cr.atbiTax));
  const catastrophe = dollars(pos(cr.catastropheExcess) * 0.025); // "taxed an additional 2.5%"
  const T = agiLayout ? { tax: '8a', lump: '8b', atbi: '8c', cat: '8d', total: '9' } : { tax: '6', lump: '7', atbi: '8', cat: '9', total: '10' };
  L[T.tax] = tax.tax;
  L[T.lump] = lumpSum;
  L[T.atbi] = atbiTax;
  L[T.cat] = catastrophe;
  L[T.total] = L[T.tax] + L[T.lump] + L[T.atbi] + L[T.cat];
  const totalTax = L[T.total];

  // ---- Nonrefundable credits.
  // SC EITC: 125% of the federal EIC (2024-2025 on the SC1040TC from TC-60; 2026 line 10, at most $200).
  const eitcRaw = dollars(pos(fed.creditsCalc.eitc) * rules.eitc.rate);
  // TC-60 2025: "available for full-year resident individuals"; Instructions 2026 line 10: "You cannot claim the South
  // Carolina EITC if you are a nonresident or part-year resident".
  const eitc = py ? 0 : rules.eitc.max === null ? eitcRaw : Math.min(rules.eitc.max, eitcRaw);
  if (py && eitcRaw > 0) notes.push('The South Carolina earned income tax credit is for full-year residents only (TC-60): not claimed on a part-year return.');
  // Line 11: child and dependent care, 7% of the expenses the federal credit used (Form 2441 line 6); not MFS.
  const f2441 = fed.creditsCalc.form2441 || {};
  const careMax = fed.dependentsCalc.careQualifyingPersons >= 2 ? rules.childCare.maxTwo : rules.childCare.maxOne;
  const childCare = status.group === 'mfs' || !(fed.creditsCalc.childCareCredit > 0) ? 0
    // Part-year: "7% of the prorated federal expenses using your proration percentage from the Schedule NR" (Example B:
    // $2,000 x .30 = $600 x .07 = $42).
    : Math.min(careMax, dollars((py ? dollars(pos(f2441['6']) * nrPct) : pos(f2441['6'])) * rules.childCare.rate));
  if (py && childCare > 0) notes.push('Line 11: a part-year resident or nonresident is not eligible for the child care credit if the other state does not offer a child and dependent care credit to its nonresidents: check that.');
  // Line 12: two wage earner credit (married filing jointly). Qualified earned income = wages + self-employment
  // income - the person's IRA deduction and self-employment retirement plan deduction - the deductible part of
  // self-employment tax and self-employed health insurance (shared by each spouse's self-employment income).
  let twoWage = 0;
  if (joint) {
    const pi = fed.personIncome || ({} as typeof fed.personIncome);
    const seShared = pos(fed.otherTaxesCalc?.selfEmploymentTax) / 2 + pos(input.adjustments?.seHealthInsurance);
    const sePlans = fed.schedule1Adjustments?.seRetirement?.plans || [];
    const seTotal = pos(pi.taxpayer?.selfEmploymentProfit) + pos(pi.spouse?.selfEmploymentProfit);
    const iraPersons = fed.schedule1Adjustments?.ira?.persons || [];
    const qei = (p: PersonRole, i: number) => {
      const se = pos(pi[p]?.selfEmploymentProfit);
      const seShare = seTotal > 0 ? seShared * se / seTotal : 0;
      // The older single amount, with no plan entered, is the taxpayer's (as on the federal return).
      const plan = !sePlans.length && p === 'taxpayer' ? pos(fed.schedule1Adjustments?.seRetirement?.deduction)
        : sePlans.filter(x => x.owner === p).reduce((s, x) => s + pos(x.deduction), 0);
      if (!py) return dollars(num(pi[p]?.wages) + se - seShare - plan - pos(iraPersons[i]?.deduction));
      // Part-year: "Wages, salaries, and tips taxed to South Carolina", self-employment income taxed to South Carolina,
      // less the person's part of Schedule NR Column B lines 21, 22, 23 and 26 (each W-2's own South Carolina part).
      const pyp = py;
      const scPart = (ref: string, amount: number) => {
        const it = pyp.items.find(x => x.ref === ref);
        return it && it.amount ? amount * it.parts.reduce((t, x) => t + (x.periodState === ctx.code || x.sourceState === ctx.code ? x.amount : 0), 0) / it.amount : amount * pyp.dayShare;
      };
      const wagesB = (input.w2s || []).reduce((t, w, j) => t + (ownerOf(w) === p ? scPart(`w2:${w.id ?? j}`, num(w.box1)) : 0), 0);
      const seF = num(pyp.lines['s1-3']?.federal);
      const seR = seF ? Math.min(1, Math.max(0, num(pyp.lines['s1-3']?.state) / seF)) : pyp.dayShare;
      const compF = num(pyp.lines['1z']?.federal) + seF;
      const compR = compF ? Math.min(1, Math.max(0, (num(pyp.lines['1z']?.state) + num(pyp.lines['s1-3']?.state)) / compF)) : pyp.dayShare;
      return dollars(wagesB + (se - seShare - plan) * seR - pos(iraPersons[i]?.deduction) * compR);
    };
    L['TWE-5a'] = qei('taxpayer', 0);
    L['TWE-5b'] = qei('spouse', 1);
    if (L['TWE-5a'] > 0 && L['TWE-5b'] > 0) {
      L['TWE-6'] = Math.min(rules.twoWageEarner.incomeCap, L['TWE-5a'], L['TWE-5b']);
      twoWage = Math.min(rules.twoWageEarner.max, dollars(L['TWE-6'] * rules.twoWageEarner.rate));
    }
  }
  // SC1040TC: line 1 credit for taxes paid to another state (one worksheet per state), the EITC (2024-2025), other
  // credits as entered; line 18 = lesser of the total and the SC tax. Worksheet line 1, South Carolina gross income:
  // SC1040 filers A total income + B (2024-2025 lines b and d; 2026 Schedule ADJ Part 1 lines a and c) - D (2024-2025
  // lines f-j, m-q, s, t, w; 2026 the SCIAD and Schedule ADJ Part 2 lines b-e, g-j, l-n, p-r); Schedule NR filers line
  // 16 Column B less lines 33-37 (2026 also line 46). Lines e and v, 32 and 41 are "considered individually": not taken.
  const sum = (keys: string[]) => keys.reduce((t, k) => t + (L[k] || 0), 0);
  let tc1: number;
  if (py) tc1 = (L['NR-16B'] || 0) - sum(['33', '34', '35a', '35b', '35c', '35d', '35e', '35f', '36a', '36b', '37'].map(k => `NR-${k}`)) - (agiLayout ? (L['NR-46'] || 0) : 0);
  else if (agiLayout) tc1 = dollars(num(fed.incomeLines?.['9'])) + sum(['ADJ1-a', 'ADJ1-c']) - (L['4'] || 0) - sum(['b', 'c', 'd', 'e', 'g', 'h', 'i', 'j', 'l', 'm', 'n', 'p', 'q', 'r'].map(k => `ADJ2-${k}`));
  else tc1 = dollars(num(fed.incomeLines?.['9'])) + sum(['b', 'd']) - sum(['f', 'g', 'h', 'i', 'j', 'm', 'n', 'o', 'p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'p-6', 'q-1', 'q-2', 's', 't', 'w']);
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : scOtherStateCredit(ctx, rules, { tax: totalTax, income: tc1 });
  Object.assign(L, osc.lines);
  notes.push(...osc.notes);
  L['TC-1'] = dollars(osc.total);
  L['TC-eitc'] = agiLayout ? 0 : eitc;
  L['TC-other'] = dollars(pos(cr.otherNonrefundable));
  L['TC-16'] = L['TC-1'] + L['TC-eitc'] + L['TC-other'];
  L['TC-17'] = totalTax;
  L['TC-18'] = Math.min(L['TC-16'], L['TC-17']);
  const C = agiLayout ? { eitc: '10', care: '11', two: '12', other: '13', total: '14', after: '15' } : { eitc: '', care: '11', two: '12', other: '13', total: '14', after: '15' };
  if (agiLayout) L['10'] = eitc;
  L[C.care] = childCare;
  L[C.two] = twoWage;
  L[C.other] = L['TC-18'];
  L['14'] = (agiLayout ? L['10'] : 0) + L['11'] + L['12'] + L['13'];
  L['15'] = Math.max(0, totalTax - L['14']);

  // ---- Payments and refundable credits, lines 16-23.
  const wh = stateWithholding(ctx);
  L['16'] = dollars(ctx.documents.filter(d => d.kind === 'W-2').reduce((s, d) => s + d.stateTaxWithheld, 0));
  L['20'] = dollars(ctx.documents.filter(d => d.kind !== 'W-2').reduce((s, d) => s + d.stateTaxWithheld, 0));
  const other = paymentsFromPanel(ctx, { estimated: '17', priorYearOverpayment: '17', extension: '18' });
  L['17'] = dollars(other.filter(p => p.id === 'estimated' || p.id === 'prior_year_overpayment').reduce((s, p) => s + p.amount, 0));
  L['18'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  const pay = panelRows(ctx, 'sc-payments')[0] || {};
  L['19'] = dollars(pos(pay.i290Withholding));
  L['21'] = dollars(pos(cr.tuitionCredit));
  L['22a'] = dollars(pos(cr.ammoniaCredit));
  L['22b'] = dollars(pos(cr.milkCredit));
  L['22c'] = dollars(pos(cr.teacherCredit));
  L['22d'] = dollars(pos(cr.parentalCredit));
  L['22e'] = agiLayout ? dollars(pos(cr.claimOfRightCredit)) : 0;
  L['22'] = L['22a'] + L['22b'] + L['22c'] + L['22d'] + L['22e'];
  L['23'] = L['16'] + L['17'] + L['18'] + L['19'] + L['20'] + L['21'] + L['22'];
  L['24'] = Math.max(0, L['23'] - L['15']);
  L['25'] = Math.max(0, L['15'] - L['23']);

  // ---- Line 26: use tax worksheet (Instructions p. 20): (total price - tax paid elsewhere) x county rate - tax paid
  // elsewhere; lines 27-31.
  const ut = panelRows(ctx, 'sc-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const c = pos(ut.totalPrice);
    const d = pos(ut.otherStateTax);
    const rate = Math.min(0.2, pos(ut.ratePercent) / 100);
    useTax = dollars(Math.max(0, (c - d) * rate - d));
  }
  L['26'] = useTax;
  let left = L['24'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  L['27'] = take(pay.applyToNextYear);
  L['28'] = dollars(pos(pay.checkoffs));
  L['29'] = L['26'] + L['27'] + L['28'];
  L['30'] = L['29'] <= L['24'] ? L['24'] - L['29'] : 0;
  L['31'] = L['29'] > L['24'] ? L['25'] + L['29'] - L['24'] : L['25'];
  L['34'] = L['31']; // late filing penalties, interest and SC2210 (lines 32-33) are not figured
  if (L['27'] + L['28'] > 0) notes.push(`Lines 27-28: $${L['27']} of the overpayment is credited to next year's estimated tax and $${L['28']} goes to check-off contributions (I-330); the refund on line 30 is $${L['30']}.`);

  // ---- Notes.
  if (rules.filingThreshold) {
    const seniors = people.filter(is65).length;
    const threshold = rules.filingThreshold.base[status.group] + seniors * rules.filingThreshold.perSenior;
    if (pos(fed.grossIncomeCalc.result) <= threshold && L['23'] === 0) notes.push(`Gross income is not more than $${threshold}: a ${year} SC1040 is not required, but you may file to claim a refund (Instructions p. 2).`);
  }
  if (!agiLayout && rules.obbbaAddback && L['e'] - L['e-typed'] - L['e-qbi'] > 0) {
    notes.push('Line e includes the 2025 federal deductions South Carolina has not adopted (SC Information Letter #26-4): the standard deduction increase, senior, tips, overtime and car loan interest deductions and SALT above $10,000.');
  }
  if (!fromList && dependents > 0 && !(pos(facts.under6Count) > 0)) notes.push('Dependents under 6 (line t / Schedule ADJ line c): list your dependents with birth dates, or enter the number under 6 in the South Carolina facts input.');
  rules.provisional.forEach(n => notes.push(n));

  // ---- Credits and payments for the engine, in the form's order.
  const tcCap = L['TC-18'];
  const tcOther = Math.min(L['TC-1'], tcCap);
  const tcEitc = Math.min(L['TC-eitc'], tcCap - tcOther);
  const credits: StateCredit[] = [
    ...(agiLayout ? [{ id: 'eitc', line: '10', label: 'South Carolina earned income tax credit (125% of federal, at most $200)', amount: L['10'], refundable: false }] : []),
    { id: 'child_care', line: '11', label: 'Child and dependent care credit (7% of federal expenses)', amount: L['11'], refundable: false },
    { id: 'two_wage_earner', line: '12', label: 'Two wage earner credit', amount: L['12'], refundable: false },
    { id: 'other_states', line: '13', label: 'Credit for taxes paid to another state (SC1040TC line 1)', amount: tcOther, refundable: false },
    ...(agiLayout ? [] : [{ id: 'eitc', line: '13', label: 'South Carolina earned income tax credit (TC-60, 125% of federal)', amount: tcEitc, refundable: false }]),
    { id: 'sc1040tc_other', line: '13', label: 'Other SC1040TC credits', amount: tcCap - tcOther - tcEitc, refundable: false },
    { id: 'tuition', line: '21', label: 'Tuition tax credit (I-319)', amount: L['21'], refundable: true },
    { id: 'other_refundable', line: '22', label: 'Other refundable credits (I-333, I-334, I-360, I-361' + (agiLayout ? ', IRC 1341)' : ')'), amount: L['22'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  const whW2 = wh.sourceIds.filter(id => id.startsWith('w2-'));
  if (L['16'] > 0) payments.push({ id: 'withholding', line: '16', label: 'SC income tax withheld (W-2)', amount: L['16'], sourceIds: whW2 });
  if (L['20'] > 0) payments.push({ id: 'withholding_1099', line: '20', label: 'Other SC withholding (1099)', amount: L['20'], sourceIds: wh.sourceIds.filter(id => !id.startsWith('w2-')) });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'extension' ? '18' : '17' }));
  if (L['19'] > 0) payments.push({ id: 'i290', line: '19', label: 'Nonresident sale of real estate withholding (I-290)', amount: L['19'] });
  const otherTaxes: StateLine[] = useTax ? [{ line: '26', label: 'Use tax', amount: useTax }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] });
  const steps: StateLine[] = py ? [
    step('NR-31A', 'Schedule NR line 31, Column A: federal adjusted gross income'), step('NR-31B', 'Schedule NR line 31, Column B: South Carolina adjusted gross income'),
    step('NR-43', 'South Carolina additions less subtractions'), step('NR-44', 'South Carolina modified adjusted gross income'),
    step('NR-45-x100', 'Proration percentage (line 31 B / A)'), step('NR-47', agiLayout ? 'Allowable SCIAD (prorated)' : 'Prorated deduction'),
    step(agiLayout ? '7' : '5', 'South Carolina taxable income (Schedule NR line 48)'),
    step(agiLayout ? '8a' : '6', `Tax (${tax.method === 'table' ? 'SC1040TT tax table' : 'rate schedule'})`), step(agiLayout ? '9' : '10', 'Total South Carolina tax'),
    step('14', 'Nonrefundable credits'), step('15', 'Tax after credits'), step('23', 'Payments and refundable credits'),
    step('30', 'Refund'), step('34', 'Balance due'),
  ] : agiLayout ? [
    step('1', 'Federal adjusted gross income'), step('2', 'Additions (Schedule ADJ)'), step('4', 'South Carolina Income Adjusted Deduction'),
    step('5', 'Subtractions (Schedule ADJ)'), step('7', 'South Carolina income subject to tax'),
    step('8a', `Tax (${tax.method === 'table' ? 'SC1040TT tax table' : 'rate schedule'})`), step('9', 'Total South Carolina tax'),
    step('14', 'Nonrefundable credits'), step('15', 'Tax after credits'), step('23', 'Payments and refundable credits'),
    step('26', 'Use tax'), step('30', 'Refund'), step('34', 'Balance due'),
  ] : [
    step('1', 'Federal taxable income'), step('2', 'Additions'), step('4', 'Subtractions'),
    step('5', 'South Carolina income subject to tax'), step('6', `Tax (${tax.method === 'table' ? 'SC1040TT tax table' : 'rate schedule'})`),
    step('10', 'Total South Carolina tax'), step('14', 'Nonrefundable credits'), step('15', 'Tax after credits'),
    step('23', 'Payments and refundable credits'), step('26', 'Use tax'), step('30', 'Refund'), step('34', 'Balance due'),
  ];
  const exemptions = py ? 0 : dependentExemption + under6Deduction;

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: py ? { label: 'Schedule NR line 31, Column A: federal adjusted gross income', amount: L['NR-31A'] }
      : agiLayout ? { label: 'SC1040 line 1: federal adjusted gross income', amount: L['1'] }
      : { label: 'SC1040 line 1: federal taxable income', amount: L['1'] },
    stateIncome: incomeSubjectToTax + deductions + exemptions,
    deductions,
    exemptions,
    taxableIncome: incomeSubjectToTax,
    taxBeforeCredits: totalTax,
    credits,
    otherTaxes,
    payments,
    lines: L,
    // What another state's credit reads: the income South Carolina taxed (Schedule NR line 31 Column B, or federal AGI
    // for a full-year resident) and the tax after nonrefundable credits (line 15).
    creditBase: { income: py ? (L['NR-31B'] || 0) : agi, tax: L['15'] },
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'sc-retirement', section: 'adjustments', title: 'SC retirement income (1099-R treatment)',
    officialTitle: 'SC1040 lines g, o, p-1 to p-6, v (2026 Schedule ADJ lines d to h)',
    shortExplanation: 'Every taxable 1099-R from your own IRA or plan counts for the retirement deduction ($3,000, or $10,000 at 65) unless marked here. Mark military retirement (deducted in full), income received as a surviving spouse, total and permanent disability retirement, Reserve / National Guard retirement, Tier 2 railroad retirement, or a distribution that does not qualify.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'SC treatment', kind: 'select', options: [
        ['own', 'Own retirement plan or IRA (retirement deduction)'], ['military', 'Military retirement (military retirement deduction)'],
        ['survivor', 'Received as surviving spouse (surviving spouse retirement deduction)'], ['survivor_military', 'Military retirement received as surviving spouse'],
        ['disability', 'Total and permanent disability retirement (line g)'], ['guard_reserve', 'Reserve / National Guard retirement (exclusion %)'],
        ['railroad', 'Tier 2 railroad retirement (line o)'], ['not_qualified', 'Does not qualify (for example inherited from someone other than a spouse)'],
      ] },
      { key: 'deceasedSpouseDob', label: 'Surviving spouse: deceased spouse\'s date of birth', kind: 'date' },
      { key: 'excludablePercent', label: 'Reserve / Guard: % exclusion (inactive Reserve and Guard time / total military time)', kind: 'number' },
    ],
  },
  {
    key: 'sc-interest-facts', section: 'adjustments', title: 'SC interest facts (other-state bonds, U.S. obligations)',
    officialTitle: 'SC1040 lines d and m (2026 Schedule ADJ additions c, subtractions p)',
    shortExplanation: 'South Carolina adds tax-exempt interest from other states\' bonds (1099-INT box 8, 1099-DIV box 12) and subtracts interest on U.S. obligations (1099-INT box 3). Enter the parts your forms do not show separately.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'scObligationInterest', label: 'Part of tax-exempt interest and exempt-interest dividends from South Carolina obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'sc-adjustments', section: 'adjustments', title: 'Other SC additions and subtractions',
    officialTitle: 'SC1040 lines b, c, e, g, h, k, l, n, u, v (2026 Schedule ADJ)',
    shortExplanation: 'South Carolina items the federal return does not hold, one row per item, each as its line instructions figure it.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add item',
    fields: [
      { key: 'kind', label: 'Item', kind: 'select', options: TYPED.map(t => [t.key, t.label] as [string, string]) },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'sc-facts', section: 'adjustments', title: 'SC deductions by count',
    officialTitle: 'SC1040 lines j, s, t (2026 Schedule ADJ lines c, n, r)',
    shortExplanation: 'Qualifying volunteers ($6,000 each: firefighters, rescue squad, HAZMAT, reserve police, DNR deputies, State Guard, state constables), workdays of law enforcement, firefighter or EMS subsistence ($16 a day), and dependents under 6 when your dependents are not listed with birth dates.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'volunteerCount', label: 'Number of filers who qualify for the $6,000 volunteer deduction (0-2)', kind: 'number' },
      { key: 'subsistenceDays', label: 'Regular workdays for the subsistence allowance', kind: 'number' },
      { key: 'under6Count', label: 'Dependents under 6 on December 31 (only if dependents are not listed)', kind: 'number' },
    ],
  },
  {
    key: 'sc-credits', section: 'credits', title: 'SC other taxes and credits',
    officialTitle: 'SC1040 lines 7-9, 13, 21, 22 (2026 lines 8b-8d, 13, 21, 22a-22e)',
    shortExplanation: 'Taxes and credits figured on their own SC schedules: tax on a lump-sum distribution (SC4972), active trade or business income tax (I-335), excess catastrophe savings withdrawals, SC1040TC credits other than the EITC and the other-state credit, and the refundable credits.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'lumpSumTax', label: 'Tax on lump-sum distribution (SC4972)', kind: 'money' },
      { key: 'atbiTax', label: 'Tax on active trade or business income (I-335 line 9)', kind: 'money' },
      { key: 'catastropheExcess', label: 'Excess withdrawals from a catastrophe savings account (taxed 2.5%)', kind: 'money' },
      { key: 'otherNonrefundable', label: 'Other nonrefundable credits from the SC1040TC (not EITC, not other-state credit)', kind: 'money' },
      { key: 'tuitionCredit', label: 'Tuition tax credit (I-319)', kind: 'money' },
      { key: 'ammoniaCredit', label: 'Anhydrous ammonia additive credit (I-333)', kind: 'money' },
      { key: 'milkCredit', label: 'Milk credit (I-334)', kind: 'money' },
      { key: 'teacherCredit', label: 'Classroom teacher expenses credit (I-360)', kind: 'money' },
      { key: 'parentalCredit', label: 'Parental refundable credit (I-361)', kind: 'money' },
      { key: 'claimOfRightCredit', label: '2026: credit for repayment of income taxed in earlier years (IRC 1341)', kind: 'money' },
    ],
  },
  {
    key: 'sc-use-tax', section: 'credits', title: 'SC use tax',
    officialTitle: 'SC1040 line 26 • Worksheet for South Carolina Use Tax',
    shortExplanation: 'Use tax on purchases made without South Carolina sales tax (online, out of state), at your county\'s sales and use tax rate.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'totalPrice', label: 'Column C: total price of purchases (with shipping and any tax paid)', kind: 'money' },
      { key: 'otherStateTax', label: 'Column D: sales or use tax paid to another state', kind: 'money' },
      { key: 'ratePercent', label: 'Your county\'s state and local sales and use tax rate (%)', kind: 'number' },
    ],
  },
  {
    ...paymentsPanel('SC'),
    key: 'sc-payments',
    title: 'SC estimated and other payments',
    officialTitle: 'SC1040 lines 17-19, 27, 28',
    fields: [
      ...(paymentsPanel('SC').fields || []),
      { key: 'i290Withholding', label: 'Line 19: nonresident sale of real estate withholding (I-290)', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 27: part of the overpayment to credit to next year\'s estimated tax', kind: 'money' },
      { key: 'checkoffs', label: 'Line 28: check-off contributions (I-330)', kind: 'money' },
    ],
  },
];

export const SC: StateModule<ScYearRules> = {
  code: 'SC',
  name: 'South Carolina',
  forms: { resident: 'Form SC1040', nonresident: 'Form SC1040 (Schedule NR)' },
  years: SC_RULES,
  computeResident: computeSc,
  // WP-M1: a part-year resident filing as a nonresident with Schedule NR (computeSc reads ctx.partYear).
  partYear: { method: 'prorated_deductions', form: 'SC1040 with Schedule NR (part-year resident)', compute: computeSc },
  // WP-M2: the same SC1040 with Schedule NR for a nonresident, and the SC1040TC Worksheet for Taxes Paid to Another State.
  nonresident: { method: 'prorated_deductions', form: 'SC1040 with Schedule NR (nonresident)', compute: computeSc },
  otherStateCredit: { form: 'SC1040TC line 1 (Worksheet for Taxes Paid to Another State)', compute: scOtherStateCredit },
  // The old table's approximation, not used while `nonresident` is set: SC-source income less the SCIAD (2026) or a
  // fixed deduction, at the year's tax.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = rules.sciad ? scSciad(sourced, scFilingStatus(status).group, rules)
      : ({ married_joint: 29200, qualifying_surviving_spouse: 29200, head_of_household: 21900 } as Record<string, number>)[status] ?? 14600;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: Math.max(0, scScheduleTax(taxable, rules.schedule)), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // SC1040 instructions: only the difference between the federal and the South Carolina loss is added or subtracted.
    netOperatingLoss: {
      kind: 'follows_federal',
      sentenceOnReturn: () => 'South Carolina figures the loss with its own rules. If your South Carolina loss is smaller, for example because of bonus depreciation, enter the difference as an other addition; if it is larger, as an other subtraction, under the South Carolina inputs.',
    },
    excessBusinessLoss: {
      kind: 'own_rule_not_figured', fromTaxYear: 2026,
      sentenceOnReturn: 'South Carolina follows the federal tax law as of December 31, 2024, so its 2026 limit on business losses is not the new federal one. No official amount for it was published, so your federal excess business loss is kept, and it may be too high for South Carolina.',
    },
  },
  reciprocalWith: [], // South Carolina has no reciprocal wage agreements (Schedule NR and SC1040TC instructions: none listed)
  panels: PANELS,
};
