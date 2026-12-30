/**
 * Alabama (WP-S1): resident Form 40 for tax years 2024, 2025 and 2026, line by line, with page 2 Parts I-III,
 * Schedules A, B, D (as totals), RS, ATP and OC, and the Federal Income Tax Deduction Worksheet.
 *
 * Sources, read 2026-11-30 on revenue.alabama.gov:
 * - Form 40 Booklet 2024 (wp-content/uploads/2025/01/24f40bk.pdf) and 2025 (wp-content/uploads/2026/01/25f40bk.pdf):
 *   filing requirement (p. 5), filing status and personal exemption (pp. 6-7), income you do and do not report (p. 7),
 *   lines 5-14 (pp. 8-9), Standard Deduction Chart (p. 9), dependent exemption chart (p. 9), lines 17-26 (pp. 9-11),
 *   use tax worksheet (p. 9) and table (p. 11), Part I and Schedule RS (pp. 12-14), Part II (pp. 15-16), Schedule A
 *   (pp. 18-21), Schedule B (pp. 21-22), Schedule D (p. 23), tax table (pp. 25-30), Federal Income Tax Deduction
 *   Worksheet and Qualified Vehicle Loan Interest Worksheet (p. 31).
 * - Form 40 2024 and 2025 (wp-content/uploads/<...>/24f40.pdf, 25f40.pdf), including Schedule A and Schedule RS.
 * - 2026: no Form 40 or booklet is published. The 2025 amounts (statutory: Code of Ala. 40-18-5, -15, -19) are carried,
 *   and the overtime premium deduction of Act 2026-604 (ALDOR page "Overtime Premium Deduction (Act 2026-604)") is added.
 *
 * Alabama builds its own gross income (lines 5-8), subtracts its own adjustments (line 9), and then the standard or
 * itemized deduction, the deduction for federal income tax, and the personal and dependent exemptions.
 *
 * Part-year residents (WP-M1): Form 40 with the income of the residence period only (booklets 2024 and 2025, read
 * 2026-12-02: "Part-Year Residents" p. 5, lines 5 and 6, line 11, line 12 and line 13, Schedule A "Part-year
 * Residents"). The Form 40NR a part-year resident also files for Alabama income of the nonresident period is not
 * figured.
 *
 * Nonresidents (WP-M2, read 2026-12-04): Form 40NR (`computeAlNonresident`), from the Form 40NR booklets 2024
 * (wp-content/uploads/2025/01/24f40nrbk.pdf) and 2025 (wp-content/uploads/2026/01/25f40nrbk.pdf): lines 1-33 (pp. 6-11),
 * page 2 Parts I-V (pp. 11-14), Schedule A (pp. 16-19), the Standard Deduction Chart and dependent chart (p. 9), and the
 * Department's fillable 2025 Form 40NR (25f40nrabr.pdf), whose scripts keep line 10 to two decimals of a percent
 * (0.0001) and round each prorated amount to whole dollars. Column B is "income from all sources" as a resident would
 * report it (the Form 40 lines figured for a full year), Column C the part from Alabama sources (the engine's income
 * split): Alabama exempts a nonresident's alimony and pensions, and interest and dividends without an Alabama
 * jurisdiction (Part I lines 1-3). The deductions and exemptions are prorated by line 10.
 *
 * Credit for taxes paid to other states (WP-M2, read 2026-12-04): Schedule CR 2024 and 2025 (24schcr.pdf, 25schcr.pdf),
 * Schedule OC Section B Part A with its instructions (24/25schocinstr.pdf), and Form 40 booklet 2025 p. 10 ("Credit for
 * Taxes Paid to Other States") and p. 22 (the Schedule CR example): `alOtherStateCredit`. Only residents filing Form 40
 * claim it; a part-year resident only when the two returns cover the same periods.
 *
 * Municipal and county occupational taxes (W-2 box 19) are on their own local return (src/local-rules/al-occupational.ts,
 * WP-L3); box 19 stays an itemized deduction here (Schedule A line 8).
 *
 * Left to other packages: the return itself (WP-O3).
 *
 * Schedule A lines 19 and 25 (2024 and 2025 Form 40 booklets, "Casualty and Theft Losses" and "Line 25", read
 * 2026-12-26): disaster losses count over 10% of Alabama AGI; "Only the expenses listed below can be deducted on line 25":
 * gambling losses, bond premium, unrecovered pension investment, impairment-related work expenses. A casualty loss on
 * income-producing property is on neither line, so it is left out.
 */
import type { FilingStatus, PersonRole, TaxYear, W2Data } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { addsFederalAmountBesideTyped, retirementDistributionsWithCorrective, creditableReturns, dollars, localWithholding, num, otherStateBase, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding } from './common.js';
import { lumpSumForms, lumpSumLeftOutOfFederalIncome, shareOfLumpSumReceivedAsResident } from './lump-sum-distribution.js';
import { employeeBusinessExpensesByPerson } from './employee-business-expenses.js';
import { gamblingLossesWithoutNinetyPercentLimit, otherFederalItemizedDeductions, personalCasualtyLossWithStateFloor } from './other-federal-itemized-deductions.js';
import { alimonyPaidAmounts } from './alimony-amounts.js';
import { w2Box12Entries } from '../income-docs.js';
import { federalExcessBusinessLoss } from './excess-business-loss.js';
import { formRatio, monthsOfResidence, type PartYearInfo } from './residency.js';

const ALDOR = 'https://www.revenue.alabama.gov';

/** Alabama filing statuses (Form 40 lines 1-4). Head of Family uses the single tax schedule. */
type AlStatus = 'single' | 'mfj' | 'mfs' | 'hof';

/** One column of the Standard Deduction Chart: `max` up to `start - 1`, less `step` per `width` band, never below `min`. */
interface StdColumn { max: number; start: number; width: number; step: number; min: number }

export interface AlYearRules extends StateYearRulesBase {
  /** Code of Ala. 40-18-5: 2% / 4% / 5%; the brackets double for married filing jointly. */
  brackets: { first: number; second: number; jointFactor: number };
  /**
   * Tax table (booklet pp. 25-30): $100 rows from $100 taxed at the row midpoint, half up; the two $50 rows below $100
   * are printed as `lowRows`. Over $100,000: 5% of the excess plus `over100k` (printed constants, $2 below the schedule).
   */
  lowRows: { lessThan: number; tax: number }[];
  over100k: { joint: number; other: number };
  /** Standard Deduction Chart (booklet p. 9), by Alabama AGI (line 10). */
  standardDeduction: Record<AlStatus, StdColumn>;
  /** Line 13 personal exemption by filing status. */
  personalExemption: Record<AlStatus, number>;
  /** Line 14 dependent exemption per dependent by Alabama AGI ("0 - 50,000 1,000; 50,001 - 100,000 500; Over 100,000 300"). */
  dependentExemption: { upTo: number; amount: number }[];
  dependentExemptionOver: number;
  /** Schedule RS line 10: up to $6,000 per taxpayer 65 or older. */
  retirementExclusion65: number;
  /** Part II line 8: College Counts 529 / PACT up to $5,000 ($10,000 MFJ); line 15 ABLE up to $5,000; line 10 retrofit. */
  college529: { single: number; joint: number };
  able: number;
  retrofit: { share: number; max: number };
  /** Schedule A: medical over 4% of AL AGI, miscellaneous over 2%. */
  medicalFloor: number;
  miscFloor: number;
  /** Schedule A line 11: qualified vehicle loan interest (2025-2028), worksheet p. 31; null before 2025. */
  vehicleLoan: { cap: number; threshold: { joint: number; other: number }; per1000: number } | null;
  /** Federal Income Tax Deduction Worksheet line 4d (refundable adoption credit) exists from 2025. */
  ftdAdoptionLine: boolean;
  /** Act 2026-604: overtime premium deduction per taxpayer (W-2 box 12 code TT), 2026-2028; null otherwise. */
  overtimePremiumMax: number | null;
  /** Use tax worksheet rates (booklet p. 9): general, automotive, food (2025: by date), farm. */
  useTax: { general: number; automotive: number; foodBeforeSep2025: number | null; foodFromSep2025: number | null; farm: number };
  /** Catastrophe savings excess withdrawals: additional 2.5% (Schedule ATP Part I line 2). */
  catastropheRate: number;
  /** Filing requirement (booklet p. 5): gross income at least these amounts. */
  filingThreshold: Record<AlStatus, number>;
  provisional: string[];
}

const BRACKETS = { first: 500, second: 3000, jointFactor: 2 };
const LOW_ROWS = [{ lessThan: 50, tax: 0 }, { lessThan: 100, tax: 1 }];
// Booklet p. 9 chart: MFJ $8,500 to $25,999 then -$175 per $500 to $5,000 at $35,500; MFS $4,250 to $12,999 then -$88 per
// $250 to $2,500 at $17,750; HOF $5,200 then -$135 per $500 to $2,500; single $3,000 then -$25 per $500 to $2,500.
const STANDARD: Record<AlStatus, StdColumn> = {
  mfj: { max: 8500, start: 26000, width: 500, step: 175, min: 5000 },
  mfs: { max: 4250, start: 13000, width: 250, step: 88, min: 2500 },
  hof: { max: 5200, start: 26000, width: 500, step: 135, min: 2500 },
  single: { max: 3000, start: 26000, width: 500, step: 25, min: 2500 },
};
const COMMON = {
  brackets: BRACKETS,
  lowRows: LOW_ROWS,
  over100k: { joint: 4918, other: 4958 }, // booklet p. 30 worksheets: "+ 4,918.00" (MFJ), "+ 4,958.00" (others)
  standardDeduction: STANDARD,
  personalExemption: { single: 1500, mfs: 1500, mfj: 3000, hof: 3000 }, // Form 40 lines 1-4
  dependentExemption: [{ upTo: 50000, amount: 1000 }, { upTo: 100000, amount: 500 }],
  dependentExemptionOver: 300,
  retirementExclusion65: 6000, // Schedule RS line 10: "each taxpayer is eligible up to $6,000"
  college529: { single: 5000, joint: 10000 },
  able: 5000,
  retrofit: { share: 0.5, max: 3000 },
  medicalFloor: 0.04,
  miscFloor: 0.02,
  catastropheRate: 0.025,
  filingThreshold: { single: 4500, hof: 8200, mfj: 11500, mfs: 5750 },
};
const VEHICLE = { cap: 10000, threshold: { joint: 200000, other: 100000 }, per1000: 200 };

export const AL_RULES: Partial<Record<TaxYear, AlYearRules>> = {
  2024: {
    sources: [`${ALDOR}/wp-content/uploads/2025/01/24f40bk.pdf`, `${ALDOR}/wp-content/uploads/2025/01/24f40.pdf`],
    ...COMMON,
    vehicleLoan: null,
    ftdAdoptionLine: false,
    overtimePremiumMax: null,
    useTax: { general: 0.04, automotive: 0.02, foodBeforeSep2025: null, foodFromSep2025: null, farm: 0.015 },
    provisional: [],
  },
  2025: {
    sources: [`${ALDOR}/wp-content/uploads/2026/01/25f40bk.pdf`, `${ALDOR}/wp-content/uploads/2026/01/25f40.pdf`],
    ...COMMON,
    vehicleLoan: VEHICLE, // booklet p. 31 worksheet: smaller of interest or $10,000, less $200 per $1,000 over $100,000 / $200,000
    ftdAdoptionLine: true,
    overtimePremiumMax: null,
    useTax: { general: 0.04, automotive: 0.02, foodBeforeSep2025: 0.03, foodFromSep2025: 0.02, farm: 0.015 },
    provisional: [],
  },
  2026: {
    sources: [`${ALDOR}/wp-content/uploads/2026/01/25f40bk.pdf`, `${ALDOR}/individual-corporate/overtime-premium-deduction-act-2026-604/`],
    ...COMMON,
    vehicleLoan: VEHICLE,
    ftdAdoptionLine: true,
    overtimePremiumMax: 1000, // Act 2026-604: "the lesser of the actual overtime premium or ... $1,000 per taxpayer"
    useTax: { general: 0.04, automotive: 0.02, foodBeforeSep2025: null, foodFromSep2025: 0.02, farm: 0.015 },
    provisional: [
      'The 2026 Form 40 and its booklet are not published: the 2025 amounts (rates, standard deduction chart, exemptions, Schedule A limits) are used, and the Act 2026-604 overtime premium deduction is shown as an adjustment to income.',
    ],
  },
};

/** The Form 40 filing status from the federal one. A qualifying surviving spouse files as single (Head of Family excludes a surviving spouse). */
export function alFilingStatus(status: FilingStatus): { code: string; label: string; group: AlStatus } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing joint', group: 'mfj' };
    case 'married_separate': return { code: '3', label: 'Married filing separate', group: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of Family', group: 'hof' };
    default: return { code: '1', label: 'Single', group: 'single' };
  }
}

/** Standard Deduction Chart amount for an Alabama AGI. */
export function alStandardDeduction(agi: number, group: AlStatus, rules: AlYearRules): number {
  const c = rules.standardDeduction[group];
  const x = dollars(agi);
  if (x < c.start) return c.max;
  const bands = Math.floor((x - c.start) / c.width) + 1;
  return Math.max(c.min, c.max - bands * c.step);
}

/** Tax on Alabama taxable income by the schedule of Code of Ala. 40-18-5 (unrounded). */
export function alScheduleTax(x: number, joint: boolean, rules: AlYearRules): number {
  if (x <= 0) return 0;
  const f = joint ? rules.brackets.jointFactor : 1;
  const b1 = rules.brackets.first * f;
  const b2 = rules.brackets.second * f;
  return Math.min(x, b1) * 0.02 + Math.max(0, Math.min(x, b2) - b1) * 0.04 + Math.max(0, x - b2) * 0.05;
}

/** Form 40 line 17: the tax table up to $100,000, the "Over $100,000" worksheet above it. */
export function alTax(taxable: number, joint: boolean, rules: AlYearRules): { tax: number; method: 'table' | 'worksheet' } {
  const x = Math.max(0, dollars(taxable));
  if (x >= 100000) return { tax: dollars((x - 100000) * 0.05 + (joint ? rules.over100k.joint : rules.over100k.other)), method: 'worksheet' };
  const low = rules.lowRows.find(r => x < r.lessThan);
  if (low) return { tax: low.tax, method: 'table' };
  const lo = Math.floor(x / 100) * 100;
  return { tax: dollars(alScheduleTax(lo + 50, joint, rules)), method: 'table' };
}

/** Dependent exemption per dependent for an Alabama AGI. */
export function alDependentExemptionPer(agi: number, rules: AlYearRules): number {
  const row = rules.dependentExemption.find(r => dollars(agi) <= r.upTo);
  return row ? row.amount : rules.dependentExemptionOver;
}

/** Relationships that make a dependent under Alabama law (booklet p. 8): a foster child, cousin or friend does not. */
const AL_RELATIONSHIPS = ['son_daughter', 'stepchild', 'sibling', 'step_sibling', 'grandchild', 'niece_nephew', 'parent', 'grandparent', 'aunt_uncle', 'step_parent', 'in_law'];

const ageAtYearEnd = (dob: unknown, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(String(dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** Line 5b: Alabama wages of one W-2: its state wages lines (all states), not more than the larger of box 1 and one line. */
function alW2Wages(w: W2Data): number {
  const lines = (w.states || []).map(s => num(s.stateWages)).filter(v => v > 0);
  if (!lines.length) return pos(w.box1);
  const sum = lines.reduce((s, v) => s + v, 0);
  return Math.min(sum, Math.max(pos(w.box1), ...lines));
}

/** Typed adjustments to income (page 2, Part II) with no federal counterpart. */
const TYPED_ADJ: [string, string][] = [
  ['5', 'Line 5: adoption medical and legal expenses for a minor'],
  ['9', 'Line 9: health insurance premiums (small employer under 25 employees; wage and AGI limits)'],
  ['10', 'Line 10: cost to retrofit or upgrade the home against wind or flood (50%, up to $3,000)'],
  ['11', 'Line 11: deposits to a catastrophe savings account'],
  ['13', 'Line 13: deposits to an Alabama First-Time and Second Chance Home Buyer Savings Account'],
  ['14', 'Line 14: certified firefighter cancer insurance premiums'],
  ['15', 'Line 15: contributions to an Alabama ABLE account (up to $5,000)'],
];

function unusedPanelNotes(ctx: StateContext, keys: string[]): string[] {
  const out: string[] = [];
  ctx.panels.forEach(p => {
    if (keys.includes(p.itemKey) || p.itemKey === 'al-529-deduction' || !(num(p.amount) || (p.rows || []).length)) return;
    out.push(`An amount entered under "${p.itemKey}" before Alabama had its own inputs is not used: enter it again under the Alabama input it belongs to.`);
  });
  const legacy = ctx.input.stateSpecific?.[ctx.code];
  if (legacy && (num(legacy.otherIncome) || num(legacy.adjustments) || num(legacy.credits) || num(legacy.itemizedDeductions))) {
    out.push('Alabama amounts typed in the old one-line state fields are not used: enter them under the Alabama inputs.');
  }
  return out;
}

/**
 * WP-M1 part-year shares: the resident part of an item or of allocation lines (received while an Alabama resident),
 * and the months of residence (Alabama residence days / days in the year x 12, rounded). All 1 for a full-year return.
 */
export function alResidentShares(py: PartYearInfo | undefined): { item: (ref: string) => number; line: (...keys: string[]) => number; months: number } {
  if (!py) return { item: () => 1, line: () => 1, months: 12 };
  const item = (ref: string) => {
    const it = py.items.find(i => i.ref === ref);
    return it && it.amount ? it.parts.reduce((t, x) => t + (x.periodState === py.code ? x.amount : 0), 0) / it.amount : py.dayShare;
  };
  const line = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.resident), 0) / f)) : py.dayShare;
  };
  return { item, line, months: monthsOfResidence(py.periods, py.year, 'rounded_share') };
}

/** Line 12 for a part-year resident: Alabama AGI / federal AGI, 0 to 1. */
export function alFederalTaxRatio(alAgi: number, fedAgi: number): number {
  if (fedAgi <= 0) return alAgi > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, alAgi / fedAgi));
}

/** The tax the filer figured on Form NOL-85A for a loss of another year, or undefined when nothing was entered (0 counts). */
function alTaxFromLossForm(ctx: StateContext): number | undefined {
  const typed = (panelRows(ctx, 'al-credits')[0] || {}).taxFromFormNol85a;
  return typed === undefined || typed === null || typed === '' ? undefined : dollars(pos(typed));
}

function computeAl(ctx: StateContext, rules: AlYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const year = ctx.year;
  const status = alFilingStatus(input.filingStatus);
  const joint = status.group === 'mfj';
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key));
  const L: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const ages: Record<PersonRole, number | null> = { taxpayer: ageAtYearEnd(input.taxpayer?.dateOfBirth, year), spouse: ageAtYearEnd(input.spouse?.dateOfBirth, year) };
  const s1 = fed.schedule1Lines || {};
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('Alabama has no qualifying surviving spouse status: the return is figured as Single (Head of Family excludes a surviving spouse).');

  // ---- WP-M1: a part-year resident files Form 40 with "only income earned while a resident of Alabama" (the split's
  // resident column; Alabama income of the nonresident period goes on Form 40NR, WP-M2).
  const py = ctx.residency === 'part_year' ? ctx.partYear : undefined;
  const R = alResidentShares(py);

  // ---- Lines 5-8: income.
  L['5b'] = dollars((input.w2s || []).reduce((s, w, i) => s + alW2Wages(w) * R.item(`w2:${w.id ?? i}`), 0));
  // Line 6 (Schedule B): federal taxable interest less interest on U.S. obligations, plus interest on obligations of
  // other states (exempt federally), plus all dividends.
  const intFacts = panelRows(ctx, 'al-interest-facts')[0] || {};
  const treasury = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) : 0), 0) + pos(intFacts.usObligationDividends);
  const exemptInterest = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  L['B-us'] = dollars(treasury);
  L['B-otherstate'] = dollars(Math.max(0, exemptInterest - pos(intFacts.alabamaObligationInterest)));
  if (py) {
    // "Part-year residents enter only the amount of interest and dividend income earned during the period of
    // residency": each 1099's own split (other interest and dividends by their line's resident share).
    const usRes = sources.reduce((s, x, i) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) * R.item(`source:${x.id ?? i}`) : 0), 0) + pos(intFacts.usObligationDividends) * R.line('3b');
    const exRes = sources.reduce((s, x, i) => s + ((x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0)) * R.item(`source:${x.id ?? i}`), 0);
    L['B-us'] = dollars(usRes);
    L['B-otherstate'] = exemptInterest > 0 ? dollars(L['B-otherstate'] * exRes / exemptInterest) : 0;
    L['6'] = Math.max(0, dollars(num(py.lines['2b']?.resident) + num(py.lines['3b']?.resident) - usRes) + L['B-otherstate']);
  } else {
    L['6'] = Math.max(0, dollars(num(fed.incomeLines?.['2b']) - treasury) + L['B-otherstate'] + dollars(num(fed.incomeLines?.['3b'])));
  }

  // Part I. Line 3: Schedule D, "the entire loss is deductible in the year in which it occurs": the year's net gain or
  // loss without the federal $3,000 limit or carryovers, plus Form 4797.
  const sd = fed.scheduleD?.lines || {};
  L['P1-1'] = dollars(num(s1['2a']) * R.line('s1-2a'));
  L['P1-2'] = dollars(num(s1['3']) * R.line('s1-3'));
  L['P1-3'] = dollars((num(sd['16']) - num(sd['6']) - num(sd['14'])) * R.line('7') + num(s1['4']) * R.line('s1-4'));
  // Line 4: Schedule RS. Taxable 1099-R amounts except those exempt in Alabama (marked), less $6,000 for each person
  // 65 or older.
  const rFacts = panelRows(ctx, 'al-retirement');
  const factOf = (id: number) => rFacts.find(r => String(r.sourceId) === String(id));
  const taxableRet: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  let exemptRet = 0;
  let unmarkedPension = false;
  retirementDistributionsWithCorrective(fed).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const f = factOf(d.id);
    const kind = f ? String(f.kind || 'taxable') : 'taxable';
    if (kind !== 'taxable') { exemptRet += d.taxable; return; }
    const amt = f && f.alabamaTaxable !== undefined && f.alabamaTaxable !== '' ? pos(f.alabamaTaxable) : d.taxable;
    const isCorrective = (fed.correctiveDistributions || []).some(c => c.id === d.id);
    taxableRet[ownerOf(d)] += amt * (isCorrective ? R.item(`source:${d.id}`) : R.line('4b', '5b'));
    if (!f && d.line === 'pension' && !isCorrective) unmarkedPension = true;
  });
  // "If you received a lump sum distribution from an Employee Benefit Plan, it should be included in gross income in the
  // year received. There is no provision in Alabama law for forward averaging" (Form 40 booklet p. 14).
  lumpSumForms(ctx).forEach(form => {
    const total = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0);
    const share = ctx.residency === 'nonresident' ? 1 : shareOfLumpSumReceivedAsResident(ctx, form);
    form.distributions.forEach(d => {
      const f = factOf(d.sourceId);
      const leftOut = total > 0 ? lumpSumLeftOutOfFederalIncome(form) * d.taxableAmount / total : 0;
      if (f && String(f.kind || 'taxable') !== 'taxable') { exemptRet += leftOut; return; }
      const typedForWholeForm = f && f.alabamaTaxable !== undefined && f.alabamaTaxable !== '';
      // With the 20% election alone the ordinary part is still on the 1099-R above, and a typed amount was used there.
      taxableRet[form.recipient] += (typedForWholeForm ? (form.usesTenYearOption ? pos(f!.alabamaTaxable) : 0) : leftOut) * share;
      if (!f) unmarkedPension = true;
    });
  });
  if (unmarkedPension) notes.push('A pension is taxed in Alabama: if it is from a defined benefit plan, an Alabama, federal or military retirement system, or an Alabama police or firefighter system, mark it exempt under the Alabama retirement input.');
  people.forEach(p => {
    const k = p === 'taxpayer' ? 'P' : 'S';
    L[`RS-${k}-9`] = dollars(taxableRet[p]);
    L[`RS-${k}-10`] = (ages[p] ?? 0) >= 65 ? Math.min(rules.retirementExclusion65, L[`RS-${k}-9`]) : 0;
    L[`RS-${k}-11`] = L[`RS-${k}-9`] - L[`RS-${k}-10`];
  });
  if (people.some(p => ages[p] === null) && (taxableRet.taxpayer + taxableRet.spouse) > 0) notes.push('Schedule RS: enter each taxpayer\'s birth date; the $6,000 exclusion needs age 65 or older.');
  L['P1-4'] = (L['RS-P-11'] || 0) + (L['RS-S-11'] || 0);
  L['P1-5'] = dollars(num(s1['5']) * R.line('s1-5'));
  L['P1-6'] = dollars(num(s1['6']) * R.line('s1-6'));
  // Line 7: other income (federal Schedule 1 line 9: gambling, prizes, ...; not unemployment or state refunds) and
  // the items typed (nonqualified 529 and ABLE withdrawals plus 10%, catastrophe savings withdrawals, ...).
  // "Net operating losses are not allowed as a deduction on line 8 (Other Income). Net operating losses can only be claimed
  // on Form NOL-85A" (Form 40NR booklet; on Form 40, line 17 takes the tax from Form NOL-85A).
  const federalLoss = num(s1['8a']);
  // Alabama is not tied to IRC 461(l), so the federal excess business loss adjustment (line 8p) is not other income.
  const excessBusinessLoss = federalExcessBusinessLoss(ctx);
  L['P1-7'] = dollars((num(s1['9']) - federalLoss - excessBusinessLoss) * R.line('s1-8b', 's1-8z') + panelSum(ctx, 'al-other-income'));
  L['P1-8'] = ['1', '2', '3', '4', '5', '6', '7'].reduce((s, k) => s + L[`P1-${k}`], 0);
  L['7'] = L['P1-8'];
  L['8'] = L['5b'] + L['6'] + L['7'];

  // ---- Line 9: Part II adjustments.
  const adjRows = panelRows(ctx, 'al-adjustments');
  const typed = (line: string) => dollars(adjRows.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  const iraPersons = fed.schedule1Adjustments?.ira?.persons || [];
  // Part-year: "only income and deductions during the period of residency": the federal adjustments by the split of
  // the adjustments (assigned to a period, or by days); typed amounts as entered.
  const adjR = R.line('adj');
  L['P2-1a'] = dollars(pos(iraPersons[0]?.deduction) * adjR);
  L['P2-1b'] = joint ? dollars(pos(iraPersons[1]?.deduction) * adjR) : 0;
  L['P2-2'] = dollars(pos(fed.schedule1Adjustments?.seRetirement?.deduction) * adjR);
  const ewp = pos(input.adjustments?.earlyWithdrawalPenalty) + sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.earlyWithdrawalPenalty) : 0), 0);
  L['P2-3'] = dollars(ewp * adjR);
  // "Alimony payments are deductible to the same extent allowed for federal income tax purposes": the federal amount.
  L['P2-4'] = dollars(alimonyPaidAmounts(ctx).onFederalReturn * adjR);
  L['P2-5'] = typed('5');
  // Line 6: "to the same extent and subject to the same limitations as currently allowed under federal rules": Schedule 1
  // line 14, from Form 3903 or the amount typed. "The new job location must be within the State of Alabama" is not asked.
  L['P2-6'] = dollars(pos(fed.schedule1AdjustmentLines?.['14']) * adjR);
  if (L['P2-6']) notes.push('Moving expenses (Part II line 6; line 3 of Form 40NR): Alabama allows them only when the new job location is in Alabama. Leave them out if it is not.');
  L['P2-7'] = dollars(pos(input.adjustments?.seHealthInsurance) * adjR);
  const legacy529 = panelItems(ctx, 'al-529-deduction').reduce((s, p) => s + pos(p.amount), 0);
  L['P2-8'] = Math.min(joint ? rules.college529.joint : rules.college529.single, dollars(panelSum(ctx, 'al-529', 'amount') + legacy529));
  L['P2-9'] = typed('9');
  L['P2-10'] = Math.min(rules.retrofit.max, dollars(typed('10') * rules.retrofit.share));
  L['P2-11'] = typed('11');
  L['P2-12'] = dollars(pos(fed.schedule1Adjustments?.hsa?.deduction) * adjR);
  L['P2-13'] = typed('13');
  L['P2-14'] = typed('14');
  L['P2-15'] = Math.min(rules.able, typed('15'));
  // 2026: Act 2026-604 overtime premium (W-2 box 12 code TT), up to $1,000 for each taxpayer.
  L['P2-OT'] = 0;
  if (rules.overtimePremiumMax !== null) {
    const ot: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
    (input.w2s || []).forEach(w => { ot[ownerOf(w)] += w2Box12Entries(w).filter(e => e.code === 'TT').reduce((s, e) => s + e.amount, 0); });
    L['P2-OT'] = people.reduce((s, p) => s + Math.min(rules.overtimePremiumMax as number, dollars(ot[p])), 0);
  }
  L['P2-16'] = ['1a', '1b', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', 'OT'].reduce((s, k) => s + L[`P2-${k}`], 0);
  L['9'] = L['P2-16'];
  L['10'] = L['8'] - L['9'];
  const agi = L['10'];

  // ---- Line 11: Schedule A or the standard deduction.
  const schA = fed.itemizedCalc.scheduleALines || {};
  const aFacts = panelRows(ctx, 'al-itemized')[0] || {};
  const A: Record<string, number> = {};
  // Part-year: "ONLY the itemized deductions that were actually paid while a resident"; the Department permits
  // prorating "based on the number of months you were a resident" when that cannot be determined (used here: the
  // amounts are yearly totals). The floors use Alabama AGI.
  const mo = (v: number) => (py ? dollars(v * R.months / 12) : dollars(v));
  if (py) L['A-months'] = R.months;
  A['1'] = mo(pos(schA['1']));
  A['2'] = agi;
  A['3'] = Math.max(0, dollars(agi * rules.medicalFloor));
  A['4'] = Math.max(0, A['1'] - A['3']);
  A['5'] = mo(pos(schA['5b']));
  // Line 6: FICA withheld (W-2 boxes 4 and 6) less social security tax claimed as excess withholding, plus federal
  // self-employment tax paid this year for earlier years.
  const fica = (input.w2s || []).reduce((s, w) => s + (joint || ownerOf(w) === 'taxpayer' ? pos(w.box4) + pos(w.box6) : 0), 0);
  A['6'] = mo(Math.max(0, fica - pos(fed.ficaCalc?.excessSSTaxCredit)) + pos(aFacts.priorYearSeTaxPaid));
  A['7'] = mo(pos(aFacts.railroadTier1));
  // Line 8: other taxes: personal property tax, city, county and occupational tax on the W-2s (box 19), others typed.
  A['8'] = mo(pos(schA['5c']) + localWithholding(ctx) + pos(aFacts.otherTaxes));
  A['9'] = A['5'] + A['6'] + A['7'] + A['8'];
  A['10'] = mo(pos(schA['8e'])); // lines 10a, 10b and 12: home mortgage interest and points as allowed federally
  // Line 11: qualified vehicle loan interest (worksheet p. 31), from the federal Schedule 1-A vehicle rows.
  A['11c'] = 0;
  if (rules.vehicleLoan) {
    const cl = fed.additionalDeductionsCalc?.carLoan;
    const interest = pos(cl?.lines?.[year >= 2026 ? '29' : '23']);
    const v = rules.vehicleLoan;
    const over = agi - (joint ? v.threshold.joint : v.threshold.other);
    const reduce = over > 0 ? Math.ceil(over / 1000) * v.per1000 : 0;
    A['11c'] = Math.max(0, mo(Math.min(interest, v.cap)) - reduce);
  }
  A['13'] = mo(pos(schA['9']));
  A['14'] = A['10'] + A['11c'] + A['13'];
  A['18'] = mo(pos(schA['14']));
  // Line 19: "the amount of loss as shown on line 15 or line 16 (Section A) of Form 4684" less 10% of Alabama AGI. The
  // lines are not for income-producing property, and line 25 is a closed list that names impairment-related work expenses.
  A['19c'] = mo(personalCasualtyLossWithStateFloor(ctx, agi));
  // Line 20: "enter the net deductible amount from Federal Form 2106" for any job expenses not reimbursed.
  const employeeExpenses = employeeBusinessExpensesByPerson(ctx);
  A['20'] = addsFederalAmountBesideTyped(pos(aFacts.miscTwoPercent), aFacts.form2106InTypedAmount)
    ? mo(employeeExpenses.taxpayer.allExpenses + (joint ? employeeExpenses.spouse.allExpenses : 0)) : 0;
  A['22'] = A['20'] + mo(pos(aFacts.miscTwoPercent));
  A['23'] = Math.max(0, dollars(agi * rules.miscFloor));
  A['24'] = Math.max(0, A['22'] - A['23']);
  // Gambling losses "to the extent of gambling winnings": the federal 90% limit of 2026 is "Tied to Federal: No" (ADOR
  // OBBBA Executive Summary, IRC 165(d)).
  A['25'] = mo(gamblingLossesWithoutNinetyPercentLimit(ctx) + otherFederalItemizedDeductions(ctx).impairmentRelatedWorkExpenses);
  A['26'] = mo(pos(aFacts.longTermCare));
  A['27'] = A['4'] + A['9'] + A['14'] + A['18'] + A['19c'] + A['24'] + A['25'] + A['26'];
  const standard = alStandardDeduction(agi, status.group, rules);
  const choice = String(aFacts.choice || 'auto');
  const itemize = choice === 'itemized' || (choice !== 'standard' && A['27'] > standard);
  L['11'] = itemize ? A['27'] : standard;
  L['11-itemized'] = itemize ? 1 : 0;
  if (status.group === 'mfs') notes.push('Married filing separately: both spouses must take the same kind of deduction (itemized or standard) unless they lived apart all year.');

  // ---- Line 12: Federal Income Tax Deduction Worksheet (p. 31).
  const F: Record<string, number> = {};
  F['1'] = dollars(pos(fed.taxLines?.line22));
  F['2'] = dollars(pos(fed.otherTaxesCalc?.niit));
  F['3'] = F['1'] + F['2'];
  F['4a'] = dollars(pos(fed.creditsCalc.eitc));
  F['4b'] = dollars(pos(fed.creditsCalc.additionalChildTaxCredit));
  F['4c'] = dollars(pos(fed.creditsCalc.educationCreditRefundable));
  F['4d'] = rules.ftdAdoptionLine ? dollars(pos(fed.creditsCalc.adoptionCreditRefundable)) : 0;
  F['4e'] = 0; // Form 2439 credits (undistributed capital gains) are not entered
  F['5'] = F['4a'] + F['4b'] + F['4c'] + F['4d'] + F['4e'];
  F['6'] = Math.max(0, F['3'] - F['5']);
  L['12'] = F['6'];
  if (py) {
    // "Federal Tax Liability must be prorated by applying a percentage of Alabama adjusted gross income to Federal
    // adjusted gross income" (no rounding of the percentage is given: unrounded, 0 to 100%).
    const fedAgi = num(fed.agiCalc.result);
    L['12-ratio-x10000'] = Math.round(alFederalTaxRatio(agi, fedAgi) * 10000);
    L['12'] = dollars(F['6'] * alFederalTaxRatio(agi, fedAgi));
  }

  // ---- Lines 13-16.
  L['13'] = rules.personalExemption[status.group];
  const list = input.dependents?.list || [];
  const deps = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent && AL_RELATIONSHIPS.includes(String(list.find(d => d.id === p.id)?.relationship || ''))).length
    : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
  if (fed.dependentsCalc.fromList && deps < fed.dependentsCalc.people.filter(p => p.dependent).length) notes.push('A foster child, cousin or friend is not a dependent under Alabama law (booklet p. 8) and is not counted on line 14.');
  L['P3-1'] = deps;
  L['P3-2'] = deps * alDependentExemptionPer(agi, rules);
  L['14'] = L['P3-2'];
  L['15'] = L['11'] + L['12'] + L['13'] + L['14'];
  L['16'] = L['10'] - L['15'];

  // ---- Lines 17-21.
  const tax = alTax(L['16'], joint, rules);
  const typedLossTax = alTaxFromLossForm(ctx);
  L['17'] = typedLossTax ?? tax.tax;
  if (typedLossTax !== undefined) notes.push('Line 17 is the tax you entered from Form NOL-85A; attach the form.');
  const cr = panelRows(ctx, 'al-credits')[0] || {};
  // Schedule OC Section B Part A (Schedule CR): only on Form 40, never on Form 40NR.
  const osc: OtherStateCreditResult = ctx.residency === 'nonresident' ? { total: 0, credited: [], lines: {}, notes: [] }
    : alOtherStateCredit(ctx, rules, { tax: L['17'], income: Math.max(0, agi) });
  Object.assign(L, osc.lines);
  notes.push(...osc.notes);
  if (py) {
    notes.push('Part-year resident: Form 40 holds only the income of the Alabama residence period, with the full standard deduction and personal and dependent exemptions; the federal income tax deduction is prorated by Alabama AGI / federal AGI (booklet p. 5).');
    notes.push('Alabama income received while a nonresident goes on a Form 40NR filed with this return (no exemptions on it); that second return is not figured here.');
    if (L['11-itemized']) notes.push(`Schedule A is prorated by ${R.months} of 12 months of residence; if you know what you actually paid while a resident, Alabama allows only that amount.`);
  }
  L['OC-cr'] = dollars(osc.total);
  L['OC-other'] = dollars(pos(cr.otherNonrefundable));
  L['OC-total'] = Math.min(L['17'], L['OC-cr'] + L['OC-other']);
  L['18'] = L['17'] - L['OC-total'];
  // Schedule ATP Part I: line 1 use tax (worksheet p. 9), line 2 catastrophe savings tax.
  const ut = panelRows(ctx, 'al-use-tax')[0] || {};
  const u = rules.useTax;
  L['ATP-1'] = dollars(pos(ut.general) * u.general + pos(ut.automotive) * u.automotive + pos(ut.farm) * u.farm
    + (u.foodBeforeSep2025 !== null ? pos(ut.foodBeforeSep2025) * u.foodBeforeSep2025 : 0) + (u.foodFromSep2025 !== null ? pos(ut.foodFromSep2025) * u.foodFromSep2025 : 0));
  L['ATP-2'] = dollars(pos(cr.catastropheExcess) * rules.catastropheRate);
  L['ATP-3'] = L['ATP-1'] + L['ATP-2'];
  L['19'] = L['ATP-3'];
  L['20a'] = Math.min(joint ? 2 : 1, Math.round(pos(cr.campaignDemocratic)));
  L['20b'] = Math.min(joint ? 2 : 1, Math.round(pos(cr.campaignRepublican)));
  L['21'] = L['18'] + L['19'] + L['20a'] + L['20b'];

  // ---- Payments, lines 22-35.
  const wh = stateWithholding(ctx);
  L['22'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '23', priorYearOverpayment: '23', extension: '23' });
  L['23'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  L['25'] = dollars(pos(cr.refundableCredits));
  L['26'] = dollars(pos(cr.pteCredit));
  L['27'] = L['22'] + L['23'] + L['25'] + L['26'];
  L['29'] = L['27'];
  L['30'] = Math.max(0, L['21'] - L['29']);
  L['32'] = Math.max(0, L['29'] - L['21']);
  const pay = panelRows(ctx, 'al-payments')[0] || {};
  let left = L['32'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  L['33'] = take(pay.applyToNextYear);
  L['34'] = take(pay.donations);
  L['35'] = L['32'] - L['33'] - L['34'];
  if (L['33'] + L['34'] > 0) notes.push(`Of the $${L['32']} overpaid, $${L['33']} is applied to next year's estimated tax and $${L['34']} donated (Schedule DC); $${L['35']} is refunded.`);

  // ---- Notes.
  const gross = pos(fed.grossIncomeCalc.result);
  if (gross < rules.filingThreshold[status.group] && L['22'] === 0) notes.push(`Gross income is under $${rules.filingThreshold[status.group]}: a Form 40 is not required unless Alabama tax was withheld (booklet p. 5).`);
  if (exemptRet > 0) notes.push(`$${dollars(exemptRet)} of retirement income marked exempt in Alabama is left out of income (Schedule RS Part I).`);
  if (localWithholding(ctx) > 0) notes.push('Municipal and county occupational tax (W-2 box 19) is on its own local return; it is an Alabama itemized deduction (Schedule A line 8).');
  if (input.filingStatus === 'head_of_household' && (fed.dependentsCalc.people || []).some(p => p.hohQualifyingPerson && list.find(d => d.id === p.id)?.relationship === 'foster_child')) {
    notes.push('Head of Family: a foster child is not a qualifying person in Alabama; file as Single if no other person qualifies.');
  }
  rules.provisional.forEach(n => notes.push(n));

  const ocOther = L['OC-total'] - Math.min(L['OC-total'], L['OC-cr']);
  const credits: StateCredit[] = [
    { id: 'other_states', line: '18', label: 'Credit for taxes paid to other states (Schedule CR, Schedule OC Part A)', amount: Math.min(L['OC-total'], L['OC-cr']), refundable: false },
    { id: 'schedule_oc', line: '18', label: 'Other Schedule OC credits', amount: ocOther, refundable: false },
    { id: 'refundable_oc', line: '25', label: 'Refundable credits (Schedule OC Section F)', amount: L['25'], refundable: true },
    { id: 'pte', line: '26', label: 'Electing pass-through entity tax (Schedule CP)', amount: L['26'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['22'] > 0) payments.push({ id: 'withholding', line: '22', label: 'Alabama income tax withheld', amount: L['22'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '23' }));
  const otherTaxes: StateLine[] = [];
  if (L['19'] > 0) otherTaxes.push({ line: '19', label: 'Additional taxes (Schedule ATP: use tax, catastrophe savings)', amount: L['19'] });
  if (L['20a'] + L['20b'] > 0) otherTaxes.push({ line: '20', label: 'Alabama Election Campaign Fund', amount: L['20a'] + L['20b'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] });
  const steps: StateLine[] = [
    step('5b', 'Wages'), step('6', 'Interest and dividends'), step('7', 'Other income (Part I)'), step('8', 'Total income'),
    step('9', 'Adjustments (Part II)'), step('10', 'Alabama adjusted gross income'),
    step('11', itemize ? 'Itemized deductions (Schedule A)' : 'Standard deduction'), step('12', 'Federal income tax deduction'),
    step('13', 'Personal exemption'), step('14', `Dependent exemption (${deps})`), step('16', 'Taxable income'),
    step('17', `Income tax (${tax.method === 'table' ? 'tax table' : 'over $100,000 worksheet'})`), step('18', 'Net tax after credits'),
    step('19', 'Additional taxes'), step('21', 'Total tax liability'), step('27', 'Total payments'), step('30', 'Amount you owe'), step('35', 'Refund'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 40 line 8: Alabama total income', amount: L['8'] },
    stateIncome: L['10'],
    deductions: L['11'] + L['12'],
    exemptions: L['13'] + L['14'],
    taxableIncome: Math.max(0, L['16']),
    taxBeforeCredits: L['17'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(L,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(F).map(([k, v]) => [`FTD-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: Alabama AGI and the tax after Schedule OC credits other than this one.
    creditBase: { income: Math.max(0, agi), tax: L['17'] - ocOther },
  };
}

/**
 * Schedule CR and Schedule OC Section B Part A: the credit for taxes paid to other states, for a resident filing Form 40.
 * One Schedule CR row per state: Column B the other state's taxable income as shown on its return, Column C the part of
 * Alabama AGI attributable to that state (income received while an Alabama resident and sourced there), Column D the tax
 * on Column B at Alabama rates (the tax table), Column E the tax due the other state on its return, Column F the
 * smaller of D and E. Part A: A1 = line 26 (sum of Column C), A2 = Alabama AGI, A3 = A1 / A2, A4 = Section A tax
 * (Form 40 line 17) x A3, A5 = line 27 (sum of Column F), A6 = the smaller of A4 and A5.
 * A part-year resident claims it "only if the returns filed with Alabama and the other state cover the same periods"
 * (Schedule OC instructions): read here as all of the other state's income falling in the Alabama residence period.
 */
export function alOtherStateCredit(ctx: StateContext, rules: AlYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const joint = alFilingStatus(ctx.input.filingStatus).group === 'mfj';
  const rows: { state: string; B: number; C: number; D: number; E: number; F: number }[] = [];
  const notCovered: string[] = [];
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const C = Math.min(Math.max(0, home.income), Math.max(0, dollars(sourcedWhileResident(ctx, r)['11'] || 0)));
    if (C <= 0) return;
    if (py && C < dollars(base.income)) { notCovered.push(r.state); return; }
    const B = Math.max(0, dollars(r.stateTaxableIncome > 0 ? r.stateTaxableIncome : base.income));
    const D = alTax(B, joint, rules).tax;
    const E = dollars(base.tax);
    rows.push({ state: r.state, B, C, D, E, F: Math.min(D, E) });
  });
  if (notCovered.length) out.notes.push(`Schedule CR: no credit for tax paid to ${notCovered.join(', ')}. A part-year resident claims it only when the Alabama return and the other state's return cover the same period (Schedule OC instructions), and part of that state's income was received while not an Alabama resident.`);
  if (!rows.length || home.income <= 0) return out;
  const W: Record<string, number> = {};
  W['CR-26'] = rows.reduce((t, x) => t + x.C, 0);
  W['CR-27'] = rows.reduce((t, x) => t + x.F, 0);
  W['OC-A1'] = W['CR-26'];
  W['OC-A2'] = dollars(home.income);
  // A3 has no rounding printed: kept to four places, as Form 40NR keeps its percentage (own reading).
  const ratio = formRatio(W['OC-A1'], W['OC-A2'], 4);
  W['OC-A3-x10000'] = Math.round(ratio * 10000);
  W['OC-A4'] = dollars(Math.max(0, home.tax) * ratio);
  W['OC-A5'] = W['CR-27'];
  W['OC-A6'] = Math.min(W['OC-A4'], W['OC-A5']);
  out.total = W['OC-A6'];
  rows.forEach(x => { (['B', 'C', 'D', 'E', 'F'] as const).forEach(k => { W[`CR-${x.state}-${k}`] = x[k]; }); });
  out.lines = W;
  let left = out.total;
  rows.forEach((x, i) => {
    // Part A gives one total; it is shown per state in proportion to Column F.
    const allowed = i === rows.length - 1 ? left : Math.min(left, dollars(out.total * (W['CR-27'] ? x.F / W['CR-27'] : 0)));
    left -= allowed;
    out.credited.push({ fromState: x.state, sourceTaxPaid: x.E, homeAttributableTax: x.D, creditAllowed: allowed });
  });
  out.notes.push('Schedule CR: Column B is the other state\'s taxable income and Column E its tax as this app figures that return; Column C is the Alabama AGI earned there while an Alabama resident. Attach a copy of each other state\'s return.');
  return out;
}

/** Shares of a nonresident's items and allocation lines sourced to Alabama (Form 40NR Column C over Column B). */
function alSourceShares(nr: PartYearInfo | undefined): { item: (ref: string) => number; line: (...keys: string[]) => number } {
  if (!nr) return { item: () => 0, line: () => 0 };
  const item = (ref: string) => {
    const it = nr.items.find(i => i.ref === ref);
    return it && it.amount ? Math.min(1, Math.max(0, it.parts.reduce((t, x) => t + (x.sourceState === nr.code ? x.amount : 0), 0) / it.amount)) : 0;
  };
  const line = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + num(nr.lines[k]?.federal), 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(nr.lines[k]?.state), 0) / f)) : 0;
  };
  return { item, line };
}

/**
 * Form 40NR, 2024 and 2025 (2026: the 2025 form until one is published). Column B, income from all sources, is the
 * Form 40 income a full-year resident would report (Alabama's own rules: Schedule B interest, Schedule RS pensions,
 * capital losses in full); Column C is the part from Alabama sources. Line 10 = 9C / 9B (0 to 100%, four places); the
 * deductions (line 13), the federal income tax deduction (line 14) and the exemptions (lines 15 and 16) are figured on
 * Column B and prorated by line 10; line 18 = 12C - 17 is taxed by the Form 40 table.
 */
export function computeAlNonresident(ctx: StateContext, rules: AlYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const status = alFilingStatus(input.filingStatus);
  const joint = status.group === 'mfj';
  // Column B: the full-year Form 40 lines (computeAl as a resident; its credit and notes are not used).
  const full = computeAl({ ...ctx, residency: 'resident', partYear: undefined, nonresident: undefined }, rules);
  const FL = full.lines;
  const S = alSourceShares(ctx.nonresident);
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key));
  const L: Record<string, number> = {};
  const s1 = fed.schedule1Lines || {};
  const sd = fed.scheduleD?.lines || {};
  const frac = (n: number, d: number) => (d > 0 ? Math.min(1, Math.max(0, n / d)) : 0);

  // ---- Line 5: wages (Schedule W-2: column B all wages, column C the Alabama wages).
  L['5B'] = FL['5b'];
  L['5C'] = dollars((input.w2s || []).reduce((s, w, i) => s + alW2Wages(w) * S.item(`w2:${w.id ?? i}`), 0));
  // ---- Part I: other income.
  L['P1-1B'] = FL['6'];
  L['P1-1C'] = dollars(L['P1-1B'] * S.line('2b', '3b')); // only interest and dividends with an Alabama jurisdiction
  L['P1-2B'] = FL['P1-1']; L['P1-2C'] = 0; // alimony received: Column B only
  L['P1-3B'] = FL['P1-4']; L['P1-3C'] = 0; // pensions and annuities (Schedule RS): Column B only
  L['P1-4B'] = FL['P1-2']; L['P1-4C'] = dollars(L['P1-4B'] * S.line('s1-3'));
  L['P1-5B'] = FL['P1-3'];
  L['P1-5C'] = dollars((num(sd['16']) - num(sd['6']) - num(sd['14'])) * S.line('7') + num(s1['4']) * S.line('s1-4'));
  L['P1-6B'] = FL['P1-5']; L['P1-6C'] = dollars(L['P1-6B'] * S.line('s1-5'));
  L['P1-7B'] = FL['P1-6']; L['P1-7C'] = dollars(L['P1-7B'] * S.line('s1-6'));
  // Line 8: other income. Items typed under the Alabama other income input (Alabama 529 and ABLE withdrawals) go in
  // both columns; a negative one (foreign income exclusion) only in Column B (own reading).
  const typedOther = panelRows(ctx, 'al-other-income').reduce((s, r) => s + num(r.amount), 0);
  const typedOtherPos = panelRows(ctx, 'al-other-income').reduce((s, r) => s + Math.max(0, num(r.amount)), 0);
  L['P1-8B'] = FL['P1-7'];
  L['P1-8C'] = dollars((num(s1['9']) - num(s1['8a']) - num(s1['8p'])) * S.line('s1-8b', 's1-8z') + typedOtherPos);
  if (typedOther !== typedOtherPos) notes.push('A negative amount typed as Alabama other income (foreign income exclusion) is taken only in Column B.');
  (['B', 'C'] as const).forEach(c => {
    L[`P1-9${c}`] = ['1', '2', '3', '4', '5', '6', '7', '8'].reduce((s, k) => s + L[`P1-${k}${c}`], 0);
    L[`6${c}`] = L[`P1-9${c}`];
    L[`7${c}`] = L[`5${c}`] + L[`6${c}`];
  });

  // ---- Part II: adjustments to income.
  // Line 1: IRA, Keogh and SEP; Column C "limited to the contributions made from income attributable to Alabama
  // sources": prorated by Alabama earned income (wages, business, farm) over earned income from all sources (own reading).
  const earnedShare = frac(L['5C'] + Math.max(0, L['P1-4C']) + Math.max(0, L['P1-7C']), L['5B'] + Math.max(0, L['P1-4B']) + Math.max(0, L['P1-7B']));
  L['P2-1B'] = FL['P2-1a'] + FL['P2-1b'] + FL['P2-2'];
  L['P2-1C'] = dollars(L['P2-1B'] * earnedShare);
  L['P2-2B'] = FL['P2-3']; L['P2-2C'] = 0; // early withdrawal penalty: Column B only
  L['P2-3B'] = FL['P2-6']; L['P2-3C'] = L['P2-3B']; // moving: the new job must be in Alabama
  // Line 4: self-employed health insurance, Column C by Alabama self-employment income over all of it.
  L['P2-4B'] = FL['P2-7']; L['P2-4C'] = dollars(L['P2-4B'] * frac(L['P1-4C'], L['P1-4B']));
  // Lines 5-7: Alabama programs (College Counts 529 / PACT, certified Alabama firefighters, Alabama ABLE): both columns.
  L['P2-5B'] = FL['P2-8']; L['P2-5C'] = L['P2-5B'];
  L['P2-6B'] = FL['P2-14']; L['P2-6C'] = L['P2-6B'];
  L['P2-7B'] = FL['P2-15']; L['P2-7C'] = L['P2-7B'];
  (['B', 'C'] as const).forEach(c => {
    L[`P2-8${c}`] = ['1', '2', '3', '4', '5', '6', '7'].reduce((s, k) => s + L[`P2-${k}${c}`], 0);
    L[`8${c}`] = L[`P2-8${c}`];
    L[`9${c}`] = L[`7${c}`] - L[`8${c}`];
  });
  const notOnNr = [['P2-10', 'the wind or flood retrofit deduction'], ['P2-11', 'catastrophe savings deposits'], ['P2-12', 'the HSA deduction'], ['P2-13', 'home buyer savings deposits'], ['P2-OT', 'the overtime premium deduction']]
    .filter(([k]) => (FL[k] || 0) > 0).map(([, l]) => l);
  if (notOnNr.length) notes.push(`Form 40NR has no line for ${notOnNr.join(', ')}: left out.`);

  // ---- Line 10: Alabama percentage of adjusted total income (not over 100%; 0% when Column C is a loss).
  const pct = L['9C'] <= 0 ? 0 : L['9B'] <= 0 ? 1 : formRatio(L['9C'], L['9B'], 4);
  L['10-x10000'] = Math.round(pct * 10000);
  const pro = (v: number) => dollars(v * pct);

  // ---- Line 11: Part III other adjustments (Column B; Column C = line 4 x line 10).
  L['P3-1'] = FL['P2-4']; // alimony paid
  L['P3-2'] = FL['P2-5']; // adoption expenses
  L['P3-3'] = FL['P2-9']; // health insurance for a small employer employee
  L['P3-4'] = L['P3-1'] + L['P3-2'] + L['P3-3'];
  L['P3-6'] = pro(L['P3-4']);
  L['11B'] = L['P3-4']; L['11C'] = L['P3-6'];
  L['12B'] = L['9B'] - L['11B']; L['12C'] = L['9C'] - L['11C'];

  // ---- Line 13: Schedule A (Form 40NR) or the standard deduction, both prorated by line 10.
  const aFacts = panelRows(ctx, 'al-itemized')[0] || {};
  const A: Record<string, number> = {};
  A['1'] = FL['A-1'];
  A['2'] = L['12B'];
  A['3'] = Math.max(0, dollars(A['2'] * rules.medicalFloor));
  A['4'] = Math.max(0, A['1'] - A['3']);
  A['9'] = FL['A-9'];
  A['14'] = FL['A-14'];
  A['18'] = FL['A-18'];
  A['19'] = FL['A-26']; // long-term care insurance premiums
  A['20'] = FL['A-25']; // other itemized deductions
  A['21'] = A['4'] + A['9'] + A['14'] + A['18'] + A['19'] + A['20'];
  A['22-x10000'] = L['10-x10000'];
  A['23'] = pro(A['21']);
  A['24c'] = FL['A-19c']; // casualty and theft loss as the federal Schedule A allows it (own reading: not prorated)
  // Line 25: Form 2106 "adjusted to include only job expenses related to your Alabama source income", by the wages.
  A['25'] = dollars(FL['A-20'] * S.line('1z'));
  A['27'] = FL['A-22'] - FL['A-20'] + A['25'];
  A['28'] = Math.max(0, dollars(L['12C'] * rules.miscFloor));
  A['29'] = Math.max(0, A['27'] - A['28']);
  A['30'] = A['23'] + A['24c'] + A['29'];
  L['13-chart'] = alStandardDeduction(L['12B'], status.group, rules);
  const standard = pro(L['13-chart']);
  const choice = String(aFacts.choice || 'auto');
  const itemize = choice === 'itemized' || (choice !== 'standard' && A['30'] > standard);
  L['13'] = itemize ? A['30'] : standard;
  L['13-itemized'] = itemize ? 1 : 0;
  if (status.group === 'mfs') notes.push('Married filing separately: both spouses must take the same kind of deduction (itemized or standard) unless they lived apart all year. If you filed a joint federal return, Part IV lines 1-3 prorate the federal tax by your share of the joint federal AGI: not figured here.');

  // ---- Line 14: Part IV, the Federal Income Tax Deduction Worksheet (p. 27) x line 10.
  L['P4-4'] = FL['FTD-6'];
  L['P4-6-x10000'] = L['10-x10000'];
  L['P4-7'] = pro(L['P4-4']);
  L['14'] = L['P4-7'];
  // ---- Line 15: personal exemption x line 10. Line 16: Part V, dependents (chart on line 12 Column B) x line 10.
  L['15'] = pro(rules.personalExemption[status.group]);
  L['P5-1'] = FL['P3-1'];
  L['P5-2'] = L['P5-1'] * alDependentExemptionPer(L['12B'], rules);
  L['P5-4'] = pro(L['P5-2']);
  L['16'] = L['P5-4'];
  L['17'] = L['13'] + L['14'] + L['15'] + L['16'];
  L['18'] = L['12C'] - L['17'];
  const tax = alTax(Math.max(0, L['18']), joint, rules);
  const typedLossTax = alTaxFromLossForm(ctx);
  L['19'] = typedLossTax ?? tax.tax;
  if (typedLossTax !== undefined) notes.push('Line 19 is the tax you entered from Form NOL-85A; attach the form.');
  // Line 20: Schedule OC credits (the credit for taxes paid to other states is not allowed on Form 40NR).
  const cr = panelRows(ctx, 'al-credits')[0] || {};
  L['OC-other'] = Math.min(L['19'], dollars(pos(cr.otherNonrefundable)));
  L['20'] = L['19'] - L['OC-other'];

  // ---- Payments, lines 21-33.
  const wh = stateWithholding(ctx);
  L['21'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '22', priorYearOverpayment: '22', extension: '22' });
  L['22'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  L['23'] = dollars(pos(cr.pteCredit));
  L['25'] = dollars(pos(cr.refundableCredits));
  L['26'] = L['21'] + L['22'] + L['23'] + L['25'];
  L['28'] = L['26'];
  L['29'] = Math.max(0, L['20'] - L['28']);
  L['31'] = Math.max(0, L['28'] - L['20']);
  const pay = panelRows(ctx, 'al-payments')[0] || {};
  L['32'] = Math.min(L['31'], dollars(pos(pay.applyToNextYear)));
  L['33'] = L['31'] - L['32'];
  if (L['32'] > 0) notes.push(`Of the $${L['31']} overpaid, $${L['32']} is applied to next year's estimated tax; $${L['33']} is refunded.`);
  const ignored = [
    [FL['19'] > 0, 'use tax and catastrophe savings tax (Schedule ATP)'], [FL['20a'] + FL['20b'] > 0, 'Election Campaign Fund contributions'],
    [pos(pay.donations) > 0, 'donation check-offs'],
  ].filter(([on]) => on).map(([, l]) => l);
  if (ignored.length) notes.push(`Form 40NR has no line for ${ignored.join(', ')}: left out.`);

  notes.push(`Nonresident: Form 40NR taxes the Alabama income (Column C) after deductions and exemptions prorated by line 10, ${(pct * 100).toFixed(2)}% (Alabama adjusted total income over adjusted total income from all sources). Alimony, pensions and annuities, and interest and dividends without an Alabama jurisdiction are not taxed to a nonresident.`);
  notes.push('No credit for taxes paid to other states on Form 40NR: a nonresident claims it on the home state\'s return.');
  if (L['5C'] > 0) notes.push('Act 2025-334 exempts the Alabama wages of a nonresident who worked in Alabama 30 or fewer days in the calendar year (ALDOR withholding booklet, January 2026). The app does not count days: if it applies, do not tag those wages to Alabama.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [
    { id: 'schedule_oc', line: '20', label: 'Schedule OC credits', amount: L['OC-other'], refundable: false },
    { id: 'refundable_oc', line: '25', label: 'Refundable credits (Schedule OC Section F)', amount: L['25'], refundable: true },
    { id: 'pte', line: '23', label: 'Composite tax payments / electing pass-through entity tax (Schedule CP)', amount: L['23'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['21'] > 0) payments.push({ id: 'withholding', line: '21', label: 'Alabama income tax withheld', amount: L['21'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '22' }));
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] });
  const steps: StateLine[] = [
    step('5B', 'Wages, all sources'), step('5C', 'Wages, Alabama'), step('6B', 'Other income, all sources (Part I)'), step('6C', 'Other income, Alabama (Part I)'),
    step('9B', 'Adjusted total income, all sources'), step('9C', 'Adjusted total income, Alabama'),
    { line: '10', label: 'Alabama percentage of adjusted total income (%)', amount: L['10-x10000'] / 100 },
    step('12C', 'Alabama adjusted gross income'), step('13', itemize ? 'Itemized deductions (Schedule A) x line 10' : 'Standard deduction x line 10'),
    step('14', 'Federal income tax deduction x line 10'), step('15', 'Personal exemption x line 10'), step('16', 'Dependent exemption x line 10'),
    step('18', 'Taxable income'), step('19', `Income tax (${tax.method === 'table' ? 'tax table' : 'over $100,000 worksheet'})`), step('20', 'Net tax due Alabama'),
    step('26', 'Total payments'), step('29', 'Amount you owe'), step('33', 'Refund'),
  ];
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 40NR line 9, column B: adjusted total income from all sources', amount: L['9B'] },
    stateIncome: L['12C'],
    deductions: L['13'] + L['14'],
    exemptions: L['15'] + L['16'],
    taxableIncome: Math.max(0, L['18']),
    taxBeforeCredits: L['19'],
    credits,
    otherTaxes: [],
    payments,
    lines: Object.assign(L,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(['1', '2', '3', '4a', '4b', '4c', '4d', '4e', '5', '6'].map(k => [`FTD-${k}`, FL[`FTD-${k}`]]))),
    steps,
    notes,
    // What another state's credit reads: Alabama-source AGI (line 12 Column C) and the net tax due Alabama.
    creditBase: { income: Math.max(0, L['12C']), tax: L['20'] },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'al-retirement', section: 'adjustments', title: 'AL retirement income (Schedule RS)',
    officialTitle: 'Schedule RS Parts I-III',
    shortExplanation: 'Every taxable 1099-R is taxed in Alabama unless marked exempt: defined benefit plans (IRC 414(j)), the Alabama Teachers\', Employees\' and Judicial retirement systems, federal civil service, military, TVA and railroad retirement, and Alabama police and firefighter systems. Each taxpayer 65 or older excludes up to $6,000 of the rest.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Alabama treatment', kind: 'select', options: [
        ['taxable', 'Taxable (IRA, 401(k), 403(b), SEP, other plans)'], ['defined_benefit', 'Exempt: defined benefit plan (IRC 414(j))'],
        ['government', 'Exempt: Alabama TRS / ERS / JRS, civil service, military, TVA, U.S. government'],
        ['police_fire', 'Exempt: Alabama police or firefighter retirement'], ['railroad', 'Exempt: railroad retirement'],
      ] },
      { key: 'alabamaTaxable', label: 'Taxable amount for Alabama, if your Alabama cost basis differs (worksheet p. 13)', kind: 'money' },
    ],
  },
  {
    key: 'al-interest-facts', section: 'adjustments', title: 'AL interest facts (Schedule B)',
    officialTitle: 'Schedule B, Form 40 line 6',
    shortExplanation: 'Alabama exempts interest on U.S. obligations (1099-INT box 3) and on Alabama state and local bonds, and taxes interest on other states\' bonds (box 8, 1099-DIV box 12). Enter the parts your forms do not show separately.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'alabamaObligationInterest', label: 'Part of tax-exempt interest and exempt-interest dividends from Alabama obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'al-other-income', section: 'other-income', title: 'AL other income (Part I line 7)',
    officialTitle: 'Form 40 page 2, Part I, line 7',
    shortExplanation: 'Income Alabama taxes that is not on your federal return: a nonqualified College Counts 529 or ABLE withdrawal (plus 10%), catastrophe savings withdrawals over expenses, nonqualified home buyer savings withdrawals (Schedule HBC). Enter a foreign income exclusion as a negative amount.',
    ratingKey: 'other-interest', size: 'sm', repeatable: true, addLabel: '+ Add item',
    fields: [
      { key: 'description', label: 'Nature and source', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'signed' },
    ],
  },
  {
    key: 'al-529', section: 'adjustments', title: 'AL College Counts 529 / PACT contributions',
    officialTitle: 'Form 40 page 2, Part II, line 8',
    shortExplanation: 'Contributions to the Alabama College Counts 529 Fund or PACT: deductible up to $5,000 ($10,000 married filing jointly).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add contribution',
    fields: [{ key: 'amount', label: 'Contribution', kind: 'money' }],
  },
  {
    key: 'al-adjustments', section: 'adjustments', title: 'Other AL adjustments to income (Part II)',
    officialTitle: 'Form 40 page 2, Part II, lines 5, 9-11, 13-15',
    shortExplanation: 'Alabama adjustments the federal return does not hold. IRA, SEP, early withdrawal penalty, alimony, military moving, self-employed health insurance and HSA come from your federal inputs.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add adjustment',
    fields: [
      { key: 'line', label: 'Part II line', kind: 'select', options: TYPED_ADJ },
      { key: 'amount', label: 'Amount (line 10: the total cost)', kind: 'money' },
    ],
  },
  {
    key: 'al-itemized', section: 'itemized', title: 'AL standard or itemized deduction (Schedule A)',
    officialTitle: 'Form 40 line 11 • Schedule A',
    shortExplanation: 'Alabama itemized deductions are figured from your federal Schedule A entries (no state income or sales tax, no $10,000 limit on other taxes), plus FICA tax withheld, occupational tax (W-2 box 19), medical over 4% and miscellaneous over 2% of Alabama AGI. Enter what the federal inputs do not hold.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Itemized deductions']] },
      { key: 'priorYearSeTaxPaid', label: 'Line 6: federal self-employment tax paid this year for earlier years', kind: 'money' },
      { key: 'railroadTier1', label: 'Line 7: railroad retirement tax (tier 1) paid', kind: 'money' },
      { key: 'otherTaxes', label: 'Line 8: other deductible taxes (S.U.I. paid to another state, gift tax, GST tax)', kind: 'money' },
      { key: 'miscTwoPercent', label: 'Lines 20-21: unreimbursed employee expenses and other expenses subject to the 2% limit', kind: 'money' },
      { key: 'form2106InTypedAmount', label: 'If you filled in Form 2106: are those expenses already in the lines 20-21 amount?', kind: 'select', options: [['', 'Not answered'], ['no', 'No: add them from my federal return'], ['yes', 'Yes: do not count them again']] },
      { key: 'longTermCare', label: 'Line 26: qualified long-term care insurance premiums', kind: 'money' },
    ],
  },
  {
    key: 'al-credits', section: 'credits', title: 'AL credits and other taxes',
    officialTitle: 'Form 40 lines 18-20, 25, 26 • Schedules OC, ATP, CP',
    shortExplanation: 'Schedule OC credits (approved in My Alabama Taxes where required), the refundable part of Schedule OC credits, the electing pass-through entity tax credit (Schedule CP), excess catastrophe savings withdrawals (taxed 2.5%) and Election Campaign Fund contributions.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'taxFromFormNol85a', label: 'If you use an Alabama net operating loss from another year: the tax from Form NOL-85A (0 if none)', kind: 'money' },
      { key: 'otherNonrefundable', label: 'Schedule OC credits other than the credit for taxes paid to other states', kind: 'money' },
      { key: 'refundableCredits', label: 'Line 25: refundable credits (Schedule OC Section F line F6)', kind: 'money' },
      { key: 'pteCredit', label: 'Line 26: payments from Schedule CP Section B line 1', kind: 'money' },
      { key: 'catastropheExcess', label: 'Excess withdrawals from a catastrophe savings account', kind: 'money' },
      { key: 'campaignDemocratic', label: 'Line 20a: Alabama Democratic Party ($1 each, $2 joint)', kind: 'number' },
      { key: 'campaignRepublican', label: 'Line 20b: Alabama Republican Party ($1 each, $2 joint)', kind: 'number' },
    ],
  },
  {
    key: 'al-use-tax', section: 'credits', title: 'AL consumer use tax',
    officialTitle: 'Schedule ATP Part I line 1 • Alabama Use Tax Worksheet',
    shortExplanation: 'Purchases for use in Alabama from out-of-state sellers that did not collect the tax, by kind (state use tax only; local use tax is reported to the city or county).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'general', label: 'All purchases except food, untitled vehicles and farm machinery (4%)', kind: 'money' },
      { key: 'automotive', label: 'ATVs, riding mowers and other untitled automotive vehicles (2%)', kind: 'money' },
      { key: 'foodBeforeSep2025', label: '2025: food / grocery purchases before September 1, 2025 (3%)', kind: 'money' },
      { key: 'foodFromSep2025', label: 'Food / grocery purchases from September 1, 2025 (2%)', kind: 'money' },
      { key: 'farm', label: 'Farm machinery, equipment and parts (1.5%)', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('AL'),
    key: 'al-payments',
    title: 'AL estimated and other payments',
    officialTitle: 'Form 40 lines 23, 33, 34',
    fields: [
      ...(paymentsPanel('AL').fields || []),
      { key: 'applyToNextYear', label: 'Line 33: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'donations', label: 'Line 34: donation check-offs (Schedule DC)', kind: 'money' },
    ],
  },
];

export const AL: StateModule<AlYearRules> = {
  code: 'AL',
  name: 'Alabama',
  forms: { resident: 'Form 40', nonresident: 'Form 40NR' },
  years: AL_RULES,
  computeResident: computeAl,
  // WP-M1: Form 40 for a part-year resident (computeAl reads ctx.partYear): only the residence period's income, the
  // standard deduction and exemptions in full, nothing on a schedule of its own.
  partYear: { method: 'separate_schedule', form: 'Form 40 (part-year resident)', compute: computeAl },
  // WP-M2: Form 40NR, income from all sources and from Alabama, deductions and exemptions prorated by line 10.
  nonresident: { method: 'income_ratio', form: 'Form 40NR', compute: computeAlNonresident },
  otherStateCredit: { form: 'Schedule CR and Schedule OC Section B Part A', compute: alOtherStateCredit },
  // Pre-M2 approximation, kept for the engine's fallback paths: Alabama-source income less the chart standard deduction.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = alFilingStatus(status);
    const deduction = alStandardDeduction(sourced, st.group, rules);
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: alScheduleTax(taxable, st.group === 'mfj', rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // The booklets for Forms 40 and 40NR (2024, 2025): "Net operating losses are not allowed as a deduction" there,
    // "only on Form NOL-85A".
    netOperatingLoss: {
      kind: 'left_out',
      sentenceOnReturn: () => 'Alabama allows a loss of an earlier year only through its own Forms NOL-85 and NOL-85A. Alabama has no limit on the business loss of a year, so an excess business loss that your federal return carried forward was already deducted in Alabama in the year it arose: do not count it again.',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => alTaxFromLossForm(contextOfReturn) !== undefined, sentenceAskingForLoss: 'This app does not figure those forms: enter the tax from Form NOL-85A under the Alabama inputs.' },
    },
    // The Department's summary of P.L. 119-21 says that IRC 461(l) is not "Tied to Federal" (2026 on). For 2024 and 2025 the
    // reading is of Code of Alabama 40-18-15(a): it names the federal rules that take a loss away, and 461(l) is not there.
    excessBusinessLoss: {
      kind: 'left_out',
      sentenceOnReturn: taxYearOfReturn => 'Alabama has not adopted the federal limit on business losses (IRC 461(l)), so the excess business loss added back on your federal return is not Alabama income.'
        + (taxYearOfReturn < 2026 ? ` For ${taxYearOfReturn} this is this app's reading of section 40-18-15 of the Code of Alabama: the Department has said it only for 2026 and later.` : ''),
    },
  },
  // No reciprocal agreements: ALDOR "NOTICE Alabama Income Tax Withholding Guidance for Nonresident Employees" (posted
  // 2026-08-25) names only the 30-day safe harbor of Act 2025-334 and the federal carrier rules as exceptions to taxing
  // wages for work in Alabama; Form 40NR line 5 Column C takes all wages earned in Alabama.
  reciprocalWith: [],
  panels: PANELS,
};
