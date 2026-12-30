/**
 * Hawaii (WP-S4): resident Form N-11 for tax years 2024, 2025 and 2026, line by line, with the Hawaii itemized deduction
 * worksheets (A-1 to A-6 and the Total Itemized Deductions Worksheet), the tax table, rate schedules and Tax on Capital
 * Gains Worksheet, Form N-311 (food/excise credit), Schedule X (renters and dependent care credits), Form N-356 (earned
 * income tax credit) and the refundable-before-nonrefundable credit order of lines 28-36.
 *
 * Sources, read 2026-11-30 on files.hawaii.gov/tax/forms/<year>/:
 * - n11ins.pdf (2024, 2025): filing requirements, filing status, exemptions, lines 7-53, the worksheets on pages 31-34,
 *   the tax table (pages 36-47; 1,996 rows in 2024 and 1,980 in 2025 read, all matching the rule in hiTax) and the
 *   rate schedules (page 48); n11_i.pdf (the form); schx_i.pdf (Schedule X); n311_i.pdf; n356_i.pdf; schcr_i.pdf.
 * - 2026: Act 46, SLH 2024 (data.capitol.hawaii.gov, SLH2024_Act46.pdf): the standard deduction for taxable years after
 *   December 31, 2025 ($8,000 single / MFS, $12,000 head of household, $16,000 joint) and the rate schedules for years
 *   after December 31, 2024 (unchanged until 2027); Act 163, SLH 2023 (SLH2023_Act163.pdf): the 40% EITC, the
 *   $10,000 / $20,000 dependent care limits and the food/excise schedule apply until the Act is repealed on December
 *   31, 2027. Act 24, SLH 2026 changes the brackets from tax year 2027.
 * - 2026, final forms read 2026-12-26: n11ins.pdf (all 1,998 tax table rows match hiTax), n11_i.pdf, n15ins.pdf, n15_i.pdf,
 *   schcr_i.pdf, schx_i.pdf, n311_i.pdf, n356_i.pdf. Act 35, SLH 2026 conforms Hawaii to the Internal Revenue Code of
 *   December 31, 2025 for tax years after 2025, except for overtime, car loan interest, the business income deduction,
 *   the state and local tax limit, home equity and mortgage limits, moving expenses and personal exemptions. New in 2026: the 0.5%
 *   floor on gifts (Worksheet A-4), only disaster casualty losses (A-5), no expenses above 2% of AGI (A-6), up to $1,000 / $2,000 of
 *   cash gifts beside the standard deduction, the qualified tips deduction, the $9,030 reserve pay exclusion, and the
 *   capital gains worksheet from $48,000 / $72,000 / $96,000. The tips line moves every later line by two: the module
 *   figures with the 2025 numbers and `hiFormLines2026` renames them.
 *
 * Hawaii starts from federal AGI, adds and subtracts Hawaii modifications (lines 8-19), subtracts Hawaii itemized
 * deductions (its own worksheets, no SALT cap, with an overall limitation) or the Hawaii standard deduction, and
 * $1,144 per exemption, and reads the tax from the tax table below $100,000 or the rate schedules, or the capital gains
 * worksheet (7.25% on net capital gain). Refundable credits reduce the tax first (line 34) and nonrefundable credits
 * are limited to what is left: the shared engine applies nonrefundable credits first, so the module passes the
 * nonrefundable credits already limited to line 34.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form N-15 with columns A and B and the line 37 ratio,
 * `computeHiPartYear`.
 *
 * Credit for income taxes paid to other states (WP-M2): Schedule CR line 12 (line 11 in 2024), figured on the Other
 * State and Foreign Tax Credit Worksheet of the N-11 and N-15 instructions, `hiOtherStateCredit`. Sources, read
 * 2026-12-03 on files.hawaii.gov/tax/forms/<year>/: schcrins.pdf and schcr_i.pdf (2024: line 11; 2025: line 12),
 * n11ins.pdf (worksheet, page 33 in 2025) and n15ins.pdf (worksheet, page 40 in 2025; nonresidents, lines 7-53, the
 * Itemized Deductions Worksheet for Nonresidents NR-1 to NR-6) and n15_i.pdf for 2024 and 2025; the 2026 worksheet (read
 * 2026-12-26) is the same.
 *
 * Hawaii has no reciprocal agreements, and nonresidents get no credit for tax paid to their home state (Schedule CR
 * instructions: "This credit may not be claimed by nonresidents", except on a joint resident or part-year return).
 *
 * Gifts to charity (WP-F8, read 2026-12-27 in n11ins.pdf and n15ins.pdf of 2024, 2025 and 2026, Gifts to Charity /
 * Contributions): the limits of federal Publication 526 apply to Hawaii AGI, not federal AGI, in all three years, and
 * Worksheet A-4 (NR-4, PY-4) adds the carryover from the prior year. `hawaiiGiftsAfterPercentageLimits`.
 *
 * Left to other packages: TDI (WP-P1) and the return itself (WP-O3).
 */
import { charityContributions, charityWorksheet2 } from '../itemized.js';
import type { CharityWorksheetResult } from '../itemized.js';
import type { CharityAmounts, FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumAveragingTax, lumpSumTotal, taxByRateSchedule } from './lump-sum-distribution.js';
import { otherFederalItemizedDeductions, personalCasualtyLossWithoutFederalLimits } from './other-federal-itemized-deductions.js';
import { ALLOCATION_LINES } from './residency.js';

const DOTAX = 'https://files.hawaii.gov/tax/forms';
type HiSched = 'single' | 'joint' | 'hoh';
type HiKey = 'single' | 'joint' | 'mfs' | 'hoh' | 'qss';

export interface HiYearRules extends StateYearRulesBase {
  /** Rate schedules I-III: the upper limit of each bracket (the last is open), with the 12 rates. */
  limits: Record<HiSched, number[]>;
  rates: number[];
  /** Tax table below this taxable income: $50 rows, tax at the midpoint from the printed schedule. */
  tableLimit: number;
  /** Line 23. */
  standardDeduction: { single: number; joint: number; hoh: number };
  /** Standard deduction of a dependent: the greater of this and earned income, up to the full amount. */
  dependentMinimum: number;
  /** Line 25: per exemption; disability exemption (in lieu of the others). */
  exemption: number;
  disabilityExemption: number;
  /** Tax on Capital Gains Worksheet line 12 and the 7.25% rate. */
  capitalGains: { threshold: Record<HiSched, number>; rate: number };
  /** Total Itemized Deductions Worksheet: AGI threshold (MFS half), 80% and 3%. */
  itemizedLimit: { threshold: number; mfsThreshold: number };
  /** Worksheet A-2 line 5: state income taxes deductible only below these federal AGI amounts. */
  stateTaxAgiLimit: Record<HiSched, number>;
  /** Line 15: military reserve / National Guard exclusion per person. */
  reserveExclusion: number;
  /** Line 16: individual housing account deduction (joint). */
  housingAccount: { single: number; joint: number };
  /** Form N-311: federal AGI limit (single, others) and credit per exemption by AGI (`under` limits). */
  foodExcise: { single: { under: number; credit: number }[]; other: { under: number; credit: number }[] };
  /** Schedule X Part I: AGI limit, rent minimum, credit per exemption. */
  renters: { agiLimit: number; minRent: number; perExemption: number };
  /** Schedule X Part II: expense limits and the decimal by Hawaii AGI (`upTo` inclusive). */
  dependentCare: { one: number; twoOrMore: number; decimals: { upTo: number; rate: number }[] };
  /** Form N-356: share of the federal EIC. */
  eitcShare: number;
  /** Line 31. */
  childRestraint: number;
  /** The federal provisions of Act 35, SLH 2026 (tax years after 2025). */
  act35?: {
    /** Worksheet A-4 line 20: gifts count above this share of Hawaii AGI. */
    giftFloorShare: number;
    /** Line 23 worksheet: cash gifts beside the standard deduction, single and joint. */
    cashGiftsBesideStandard: { single: number; joint: number };
    /** Line 26: qualified tips, less `reductionPer1000` for each whole $1,000 of Hawaii AGI over `threshold`. */
    qualifiedTips: { max: number; threshold: { single: number; joint: number }; reductionPer1000: number };
  };
  provisional: string[];
}

const RATES = [0.014, 0.032, 0.055, 0.064, 0.068, 0.072, 0.076, 0.079, 0.0825, 0.09, 0.10, 0.11];
const S24 = [2400, 4800, 9600, 14400, 19200, 24000, 36000, 48000, 150000, 175000, 200000];
const S25 = [9600, 14400, 19200, 24000, 36000, 48000, 125000, 175000, 225000, 275000, 325000];
const scale = (a: number[], m: number) => a.map(x => x * m);

const FOOD = { // Form N-311 line 7 (2024, 2025; Act 163, SLH 2023)
  single: [{ under: 15000, credit: 220 }, { under: 20000, credit: 200 }, { under: 25000, credit: 170 }, { under: 30000, credit: 140 }, { under: 40000, credit: 110 }],
  other: [{ under: 15000, credit: 220 }, { under: 20000, credit: 200 }, { under: 25000, credit: 170 }, { under: 30000, credit: 140 }, { under: 40000, credit: 110 }, { under: 50000, credit: 90 }, { under: 60000, credit: 70 }],
};

const COMMON = {
  rates: RATES,
  tableLimit: 100000, // Line 27: "If your taxable income is less than $100,000, you MUST use the Tax Table"
  dependentMinimum: 500, // Standard Deduction for Dependents, line B
  exemption: 1144, // Line 25
  disabilityExemption: 7000,
  capitalGains: { threshold: { single: 24000, hoh: 36000, joint: 48000 }, rate: 0.0725 }, // Tax on Capital Gains Worksheet
  itemizedLimit: { threshold: 166800, mfsThreshold: 83400 }, // Total Itemized Deductions Worksheet line 7
  stateTaxAgiLimit: { single: 100000, hoh: 150000, joint: 200000 }, // Worksheet A-2 line 5 note
  housingAccount: { single: 5000, joint: 10000 }, // Line 16
  foodExcise: FOOD,
  renters: { agiLimit: 30000, minRent: 1000, perExemption: 50 }, // Schedule X Part I
  dependentCare: { one: 10000, twoOrMore: 20000, decimals: [{ upTo: 25000, rate: 0.25 }, { upTo: 30000, rate: 0.24 }, { upTo: 35000, rate: 0.23 }, { upTo: 40000, rate: 0.22 }, { upTo: 45000, rate: 0.21 }, { upTo: 50000, rate: 0.20 }, { upTo: Infinity, rate: 0.15 }] },
  eitcShare: 0.4, // Form N-356 line 3
  childRestraint: 25, // Line 31
};

export const HI_RULES: Partial<Record<TaxYear, HiYearRules>> = {
  2024: {
    sources: [`${DOTAX}/2024/n11ins.pdf`, `${DOTAX}/2024/n11_i.pdf`, `${DOTAX}/2024/schx_i.pdf`, `${DOTAX}/2024/n311_i.pdf`, `${DOTAX}/2024/n356_i.pdf`],
    limits: { single: S24, joint: scale(S24, 2), hoh: scale(S24, 1.5) }, // 2024 Tax Rate Schedules I-III (page 48)
    standardDeduction: { single: 4400, joint: 8800, hoh: 6424 },
    reserveExclusion: 8082, // Line 15 (2024)
    ...COMMON,
    provisional: [],
  },
  2025: {
    sources: [`${DOTAX}/2025/n11ins.pdf`, `${DOTAX}/2025/n11_i.pdf`, `${DOTAX}/2025/schx_i.pdf`, `${DOTAX}/2025/n311_i.pdf`, `${DOTAX}/2025/n356_i.pdf`],
    limits: { single: S25, joint: scale(S25, 2), hoh: scale(S25, 1.5) }, // 2025 Tax Rate Schedules (Act 46)
    standardDeduction: { single: 4400, joint: 8800, hoh: 6424 },
    reserveExclusion: 8636, // Line 15 (2025)
    ...COMMON,
    provisional: [],
  },
  2026: {
    sources: [`${DOTAX}/2026/n11ins.pdf`, `${DOTAX}/2026/n11_i.pdf`, `${DOTAX}/2026/n15ins.pdf`, `${DOTAX}/2026/schx_i.pdf`, `${DOTAX}/2026/n311_i.pdf`, `${DOTAX}/2026/n356_i.pdf`],
    limits: { single: S25, joint: scale(S25, 2), hoh: scale(S25, 1.5) }, // 2026 Tax Rate Schedules (page 50)
    standardDeduction: { single: 8000, joint: 16000, hoh: 12000 }, // Line 23 (Act 46, SLH 2024)
    reserveExclusion: 9030, // Line 15 (2026)
    ...COMMON,
    capitalGains: { threshold: { single: 48000, hoh: 72000, joint: 96000 }, rate: 0.0725 }, // Tax on Capital Gains Worksheet line 12
    act35: {
      giftFloorShare: 0.005,
      cashGiftsBesideStandard: { single: 1000, joint: 2000 },
      qualifiedTips: { max: 25000, threshold: { single: 150000, joint: 300000 }, reductionPer1000: 100 },
    },
    provisional: [],
  },
};

/** Where the Itemized Deductions Worksheet keeps the totals Form N-15 divides: the 2026 worksheet has its own numbers. */
const itemizedWorksheetLines = (rules: HiYearRules) => (rules.act35
  ? { gifts: 'A-18', casualty: 'A-25', expensesAbove2Percent: '', other: 'A-36', otherNotLimited: 'A-36', total: 'A-37' }
  : { gifts: 'A-18', casualty: 'A-22', expensesAbove2Percent: 'A-26', other: 'A-30', otherNotLimited: 'A-30-notLimited', total: 'A-32' });

const NOTE_ABOUT_GIFTS_START = 'Hawaii gifts to charity:';

/**
 * Gifts to charity after the percentage limits, with the carryover from earlier years (Worksheets A-4, NR-4 and PY-4 line
 * "Add lines ..."). The instructions send filers to federal Publication 526 when cash gifts are more than 30%, or capital
 * gain property more than 20%, "of your Hawaii adjusted gross income", so its Worksheet 2 is figured with Hawaii AGI (Form
 * N-11 line 20, Form N-15 line 35 column B). The Hawaii carryover differs from the federal one when an earlier year's AGI
 * did: the filer can enter it, and otherwise the federal carryover is used with a note.
 */
function hawaiiGiftsAfterPercentageLimits(ctx: StateContext, hawaiiAgi: number): { gifts: CharityWorksheetResult; notes: string[] } {
  const itemized = ctx.input.itemizedDeductions;
  const hawaiiCarryover = panelRows(ctx, 'hi-gift-carryover')[0] || {};
  const federalCarryover: Partial<CharityAmounts> = itemized?.charityCarryover || {};
  const useHawaiiCarryover = !!hawaiiCarryover.differsFromFederal;
  const carryover = useHawaiiCarryover ? hawaiiCarryover as Partial<CharityAmounts> : federalCarryover;
  const gifts = charityWorksheet2(hawaiiAgi, charityContributions(itemized), carryover);
  const notes: string[] = [];
  const federalCarryoverTotal = pos(federalCarryover.cash60) + pos(federalCarryover.noncash50) + pos(federalCarryover.capitalGain30) + pos(federalCarryover.other30) + pos(federalCarryover.capitalGain20);
  if (!useHawaiiCarryover && federalCarryoverTotal > 0) notes.push(`${NOTE_ABOUT_GIFTS_START} the carryover from earlier years is your federal one, $${dollars(federalCarryoverTotal)}. Hawaii limits gifts by Hawaii AGI, so your Hawaii carryover can be different: if it is, enter it under "Hawaii carryover of gifts to charity".`);
  if (gifts.carryoverOutTotal > 0) {
    const categories: [keyof CharityAmounts, string][] = [
      ['cash60', 'cash (60% limit)'],
      ['noncash50', 'other property (50% limit)'],
      ['capitalGain30', 'capital gain property (30% limit)'],
      ['other30', 'gifts to other organizations (30% limit)'],
      ['capitalGain20', 'capital gain property to other organizations (20% limit)'],
    ];
    const parts = categories.filter(([key]) => gifts.carryoverOut[key] > 0).map(([key, label]) => `$${dollars(gifts.carryoverOut[key])} ${label}`);
    notes.push(`${NOTE_ABOUT_GIFTS_START} the percentage limits on Hawaii AGI leave ${parts.join(', ')} that you cannot deduct this year. Gifts from this year and the four years before it carry over to next year's Hawaii return; keep this amount, because the federal carryover can be different.`);
  }
  return { gifts, notes };
}

/**
 * Hawaii Qualified Tips Deduction worksheet (Form N-11 line 26, Form N-15 line 43, from 2026): the federal qualified tips
 * up to $25,000, less $100 for each whole $1,000 of Hawaii AGI over $150,000 ($300,000 joint). Not for a married person
 * filing separately, whose federal Schedule 1-A has no tips.
 */
function hiQualifiedTipsDeduction(ctx: StateContext, rules: HiYearRules, hawaiiAgi: number): number {
  const tips = rules.act35?.qualifiedTips;
  if (!tips) return 0;
  const joint = ctx.input.filingStatus === 'married_joint';
  const lineA = Math.min(tips.max, pos(ctx.federal.additionalDeductionsCalc?.tips?.lines['6']));
  const over = Math.max(0, hawaiiAgi - (joint ? tips.threshold.joint : tips.threshold.single));
  return dollars(Math.max(0, lineA - Math.floor(over / 1000) * tips.reductionPer1000));
}

/**
 * The 2026 Forms N-11 and N-15 print the qualified tips deduction on a line of its own, which moves every later line by
 * two. `firstMovedLine` is the first line that moves: 26 on Form N-11 (taxable income), 43 on Form N-15.
 */
function hiFormLines2026(computation: StateComputation, firstMovedLine: number, exemptionsLine: string): StateComputation {
  const formLine = (line: string): string => {
    const number = /^(\d+)(a?)$/.exec(line);
    return number && Number(number[1]) >= firstMovedLine ? `${Number(number[1]) + 2}${number[2]}` : line;
  };
  const source = computation.lines;
  const lines: Record<string, number> = {};
  Object.keys(source).forEach(key => { if (key !== 'tips') lines[formLine(key)] = source[key]; });
  lines[String(firstMovedLine)] = source.tips || 0;
  lines[String(firstMovedLine + 1)] = (source[exemptionsLine] || 0) + (source.tips || 0);
  const renamed = <T extends { line?: string }>(rows: T[]): T[] => rows.map(row => (row.line ? { ...row, line: formLine(row.line) } : row));
  const steps = renamed(computation.steps || []);
  if (source.tips) steps.splice(steps.findIndex(s => s.line === exemptionsLine) + 1, 0, { line: String(firstMovedLine), label: 'Qualified tips deduction', amount: source.tips });
  return { ...computation, lines, steps, credits: renamed(computation.credits), payments: renamed(computation.payments || []), otherTaxes: renamed(computation.otherTaxes || []) };
}

/** Form N-11 filing status (ovals 1-5) and its rate schedule. */
export function hiFilingStatus(status: FilingStatus): { code: string; label: string; key: HiKey; sched: HiSched } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing joint return', key: 'joint', sched: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married filing separate return', key: 'mfs', sched: 'single' };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh', sched: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss', sched: 'joint' };
    default: return { code: '1', label: 'Single', key: 'single', sched: 'single' };
  }
}

/**
 * Tax from a rate schedule as printed: each bracket's base is the cumulative tax rounded to whole dollars (this
 * reproduces every base printed on page 48 of the 2024 and 2025 booklets), plus the bracket rate on the excess. Not rounded.
 */
export function hiScheduleTax(x: number, sched: HiSched, rules: HiYearRules): number {
  const lim = rules.limits[sched];
  let exact = 0;
  let lo = 0;
  for (let i = 0; i < rules.rates.length; i++) {
    const hi = i < lim.length ? lim[i] : Infinity;
    if (x <= hi) return dollars(exact) + (x - lo) * rules.rates[i];
    exact += (hi - lo) * rules.rates[i];
    lo = hi;
  }
  return 0;
}

/** Tax table ($50 rows, tax at the row midpoint, whole dollars) below $100,000; the rate schedule above. */
export function hiTax(taxable: number, sched: HiSched, rules: HiYearRules): number {
  const x = Math.max(0, taxable);
  if (x < rules.tableLimit) return dollars(hiScheduleTax(Math.floor(x / 50) * 50 + 25, sched, rules));
  return dollars(hiScheduleTax(x, sched, rules));
}

type RetireKind = 'taxable' | 'pension';

/** What the Other State and Foreign Tax Credit Worksheet reads besides the tax (line 13) and taxable income (line 1). */
export interface HiCreditHome extends OtherStateCreditHome {
  /** Line 19: Form N-11 line 34 / Form N-15 line 51 (the tax after refundable credits). Defaults to `tax`. */
  cap?: number;
  /** Line 2: the long-term capital gain beside Form N-11 line 27a / Form N-15 line 44a. Defaults to 0. */
  ltcg?: number;
}

/**
 * Schedule CR line 12 (line 11 in 2024): the Other State and Foreign Tax Credit Worksheet of the 2024 and 2025 N-11 and
 * N-15 instructions, lines 1-20. `home.income` is the taxable income (line 1), `home.tax` the tax of the Tax Computation
 * Worksheet (line 13). The worksheet is one for all states: line 3 adds the income sourced to each state that taxed it
 * (received while a Hawaii resident, and no more than the income that state taxed), line 5 the tax of each state on that
 * income (a return's tax times that income over the income the state taxed, when the state taxed more). The credit is
 * the Hawaii tax on taxable income less the Hawaii tax on the Hawaii-source part (lines 10-17), no more than the other
 * states' tax (line 9) and the tax after refundable credits (line 19). Foreign tax (lines 6-8) is not asked for.
 * Nonresidents get none.
 */
export function hiOtherStateCredit(ctx: StateContext, rules: HiYearRules, home: HiCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const sched = hiFilingStatus(ctx.input.filingStatus).sched;
  const states: { r: StateReturnCalculation; income: number; tax: number; gain: number }[] = [];
  creditableReturns(ctx).forEach((r: StateReturnCalculation) => {
    const base = otherStateBase(r);
    const sourced = sourcedWhileResident(ctx, r);
    const income = Math.max(0, Math.min(dollars(sourced['11'] || 0), dollars(base.income)));
    if (income <= 0) return;
    const tax = base.income > income ? dollars(base.tax * income / base.income) : dollars(base.tax);
    states.push({ r, income, tax, gain: Math.max(0, dollars(sourced['7'] || 0)) });
  });
  if (!states.length) return out;
  const W: Record<string, number> = {};
  W['1'] = dollars(home.income);
  W['2'] = Math.max(0, dollars(home.ltcg || 0));
  W['3'] = states.reduce((t, x) => t + x.income, 0);
  W['4'] = Math.min(W['2'], states.reduce((t, x) => t + x.gain, 0));
  W['5'] = states.reduce((t, x) => t + x.tax, 0);
  W['6'] = 0; W['7'] = 0; W['8'] = 0;
  W['9'] = W['5'] + W['8'];
  W['10'] = W['1'] - W['3'];
  W['11'] = Math.max(0, W['2'] - W['4']);
  W['12'] = W['10'] - W['11'];
  W['13'] = dollars(home.tax);
  W['14'] = hiTax(Math.max(0, W['12']), sched, rules);
  W['15'] = dollars(W['11'] * rules.capitalGains.rate);
  W['16'] = W['14'] + W['15'];
  W['17'] = Math.max(0, W['13'] - W['16']);
  W['18'] = Math.min(W['9'], W['17']);
  W['19'] = Math.max(0, dollars(home.cap ?? home.tax));
  W['20'] = Math.min(W['18'], W['19']);
  Object.entries(W).forEach(([k, v]) => { out.lines[`OSC-${k}`] = v; });
  states.forEach(x => { out.lines[`OSC-3-${x.r.state}`] = x.income; out.lines[`OSC-5-${x.r.state}`] = x.tax; });
  // The worksheet gives one amount; it is set against each state's tax in turn for the credited-state list.
  let left = W['20'];
  states.forEach(x => {
    const credit = Math.min(left, x.tax);
    left -= credit;
    const share = W['3'] > 0 ? dollars(W['17'] * x.income / W['3']) : 0;
    if (credit > 0) out.credited.push({ fromState: x.r.state, sourceTaxPaid: x.tax, homeAttributableTax: share, creditAllowed: credit });
  });
  out.total = W['20'];
  if (W['20'] > 0) out.notes.push(`Schedule CR line ${ctx.year === 2024 ? 11 : 12}: credit for income tax paid to ${states.map(x => x.r.state).join(', ')} of $${W['20']} (Other State and Foreign Tax Credit Worksheet). Attach a copy of the other state's return, and do not also deduct that tax as an itemized deduction.`);
  return out;
}

/** Form N-152 (2024, 2025 and 2026): the rate schedule for lines 32 and 35, as printed. */
const N152_RATE_SCHEDULE: [number, number, number][] = [
  [0, 0, 0.0225], [500, 11.25, 0.0375], [1000, 27.50, 0.045], [1500, 50, 0.05], [2000, 75, 0.065], [3000, 140, 0.075], [5000, 290, 0.085],
  [10000, 715, 0.095], [14000, 1095, 0.10], [20000, 1695, 0.105], [30000, 2745, 0.11],
];
/** Line 12d, by filing status. */
const N152_CAPITAL_GAIN_THRESHOLD: Record<HiSched, number> = { single: 3500, joint: 7000, hoh: 5500 };

/**
 * Form N-152, Tax on Lump-Sum Distributions. "When the employer paid for the whole plan ... No part of the distribution is
 * subject to Hawaii income tax": the filer's mark on the Form 1099-R. A plan the employee paid into is taken as taxable in
 * full; Schedule J, which frees the employer's part, is not figured. Not for a distribution received as a nonresident.
 */
function hiLumpSumTax(ctx: StateContext, hawaiiTaxableIncome: number, sched: HiSched, rules: HiYearRules): number {
  const marks = panelRows(ctx, 'hi-retirement');
  return lumpSumTotal(ctx, form => {
    if (marks.some(mark => mark.kind === 'pension' && form.sourceIds.some(id => String(id) === String(mark.sourceId)))) return 0;
    const own = form.shareOfDistribution;
    let onCapitalGain = 0;
    if (form.usesCapitalGainElection) {
      const line11 = form.lines['6'] || 0;
      const line12c = Math.max(0, hawaiiTaxableIncome) + (form.lines['10'] || 0) * own;
      const maximum = line11 * rules.capitalGains.rate;
      onCapitalGain = line12c <= 0 ? Math.min(maximum, hiTax(line11, sched, rules))
        : line12c > N152_CAPITAL_GAIN_THRESHOLD[sched] ? maximum
          : Math.min(maximum, hiTax(line11 + line12c, sched, rules) - hiTax(line12c, sched, rules));
    }
    const averaged = form.usesTenYearOption ? lumpSumAveragingTax({
      taxableAmount: num(form.lines['10']), annuityValue: num(form.lines['11']), hasMinimumDistributionAllowance: true, annuityFractionPlaces: 3,
      federalEstateTax: num(form.lines['18']), taxOnEqualPart: taxByRateSchedule(N152_RATE_SCHEDULE),
    }) : 0;
    return onCapitalGain + averaged * own;
  }, 'receivedAsResident');
}

function computeHi(ctx: StateContext, rules: HiYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = hiFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const mfs = st.key === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const W: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'hi-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || person(who).claimedAsDependent);
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const personFacts = (who: PersonRole) => panelRows(ctx, 'hi-person-facts').find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who) || {};
  const typed = panelRows(ctx, 'hi-modifications');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));
  const dependentFiler = claimable('taxpayer');

  // ---- Exemptions, lines 6a-6e.
  const spouseOn = joint || (mfs && !!facts.spouseNoIncome);
  lines['6a'] = dependentFiler ? 0 : 1 + (is65('taxpayer') ? 1 : 0);
  lines['6b'] = spouseOn && !(joint && claimable('spouse')) ? 1 + (is65('spouse') ? 1 : 0) : 0;
  const depCalc = fed.dependentsCalc;
  const deps = depCalc.fromList ? depCalc.people.filter(p => p.dependent) : [];
  const depCount = depCalc.fromList ? deps.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['6c'] = dependentFiler ? 0 : depCount;
  lines['6e'] = lines['6a'] + lines['6b'] + lines['6c'];

  lines['7'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  // ---- Additions, lines 8-11.
  lines['8'] = dollars((ctx.input.w2s || []).reduce((s, w) => s + (w.states || []).filter(x => (x.state || '').toUpperCase() === 'HI').reduce((t, x) => t + Math.max(0, num(x.stateWages) - num(w.box1)), 0), 0));
  const interestFacts = panelRows(ctx, 'hi-interest-facts');
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) - pos(src.taxExemptBondPremium) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  lines['9'] = dollars(Math.max(0, muni - interestFacts.reduce((s, r) => s + pos(r.hawaiiBondInterest), 0)) + interestFacts.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  lines['10'] = typedSum('10');
  lines['11'] = lines['8'] + lines['9'] + lines['10'];
  lines['12'] = lines['7'] + lines['11'];
  // ---- Subtractions, lines 13-19.
  const retire = panelRows(ctx, 'hi-retirement');
  lines['13'] = dollars((fed.retirementDistributions || []).reduce((s, d) => {
    if (d.line === 'none') return s;
    const kind = String((retire.find(r => String(r.sourceId) === String(d.id)) || {}).kind || 'taxable') as RetireKind;
    // Early distributions (code 1) do not qualify.
    return s + (kind === 'pension' && !d.codes.includes('1') ? pos(d.taxable) : 0);
  }, 0));
  lines['14'] = dollars(pos(fed.socialSecurity?.taxable));
  lines['15'] = dollars(people.reduce((s, w) => s + Math.min(rules.reserveExclusion, pos(personFacts(w).reservePay)), 0));
  lines['16'] = Math.min(joint ? rules.housingAccount.joint : rules.housingAccount.single, dollars(pos(facts.housingAccountPayments)));
  lines['17'] = typedSum('17');
  W['S-a'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + interestFacts.reduce((s, r) => s + pos(r.usObligationOther), 0));
  lines['18'] = W['S-a'] + typedSum('18');
  lines['19'] = lines['13'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] + lines['18'];
  lines['20'] = lines['12'] - lines['19'];
  const hiAgi = lines['20'];

  // ---- Itemized deductions (Worksheets A-1 to A-6) and the Total Itemized Deductions Worksheet.
  const sa = fed.itemizedCalc.scheduleALines || {};
  const misc = panelRows(ctx, 'hi-itemized')[0] || {};
  W['A-1'] = dollars(pos(sa['1']));
  W['A-3'] = dollars(Math.max(0, hiAgi * 0.075));
  W['A-4'] = Math.max(0, W['A-1'] - W['A-3']);
  const taxLimit = rules.stateTaxAgiLimit[st.sched];
  W['A-5'] = lines['7'] < taxLimit ? dollars(pos(sa['5a'])) : 0;
  W['A-6'] = dollars(pos(sa['5b']));
  W['A-7'] = dollars(pos(sa['5c']));
  W['A-9'] = W['A-5'] + W['A-6'] + W['A-7'];
  W['A-13'] = dollars(pos(sa['9']));
  W['A-14'] = dollars(pos(sa['8a']) + pos(sa['8b']) + pos(sa['8d'])) + W['A-13'];
  const federalOther = otherFederalItemizedDeductions(ctx);
  const K = itemizedWorksheetLines(rules);
  const giftsToCharity = hawaiiGiftsAfterPercentageLimits(ctx, hiAgi);
  giftsToCharity.notes.forEach(n => notes.push(n));
  W['A-18'] = dollars(giftsToCharity.gifts.deduction);
  if (rules.act35) {
    // Worksheet A-4 (2026): the gifts after the percentage limits, with the carryover, above 0.5% of Hawaii AGI.
    W['A-20'] = dollars(Math.max(0, hiAgi) * rules.act35.giftFloorShare);
    W['A-21'] = Math.max(0, W['A-18'] - W['A-20']);
    // Worksheet A-5 (2026): only disaster losses, Form 4684 line 16, above 10% of Hawaii AGI. A net qualified disaster loss
    // (line 15) is on Worksheet A-6 line 27 in full.
    const form4684 = fed.form4684;
    const disasterCasualtyLoss = form4684?.hasPersonalProperty ? Math.max(0, num(form4684.lines['16']) - Math.max(0, hiAgi) * 0.1) : pos(sa['15']);
    W['A-25'] = dollars(disasterCasualtyLoss);
    // Worksheet A-6 (2026): no expenses above 2% of AGI. Line 26 is the federal gambling loss, limited to 90% of the losses.
    W['A-26'] = dollars(pos(sa['16']));
    W['A-27'] = dollars(federalOther.netQualifiedDisasterLoss);
    W['A-28'] = dollars(federalOther.incomeProducingPropertyLoss);
    W['A-34'] = dollars(federalOther.impairmentRelatedWorkExpenses);
    W['A-35'] = dollars(pos(misc.educatorExpenses));
    W['A-36'] = W['A-26'] + W['A-27'] + W['A-28'] + W['A-34'] + W['A-35'];
    if (pos(misc.employeeExpenses) + pos(misc.taxPrepFees) + pos(misc.otherExpenses) > 0) notes.push('Unreimbursed employee expenses, tax preparation fees and investment expenses are not deducted: Hawaii ended them for 2026 (Act 35, SLH 2026). Educator expenses still count: enter them in their own field.');
  } else {
    // Worksheet A-5: Hawaii did not adopt the federal limit to disaster losses nor the qualified disaster rules, so all losses
    // count by the 2017 Form 4684 ($100 an event, 10% of Hawaii AGI).
    W['A-22'] = dollars(personalCasualtyLossWithoutFederalLimits(ctx, hiAgi));
    W['A-26'] = dollars(pos(misc.employeeExpenses) + pos(misc.taxPrepFees) + pos(misc.otherExpenses));
    W['A-28'] = dollars(Math.max(0, hiAgi * 0.02));
    W['A-29'] = Math.max(0, W['A-26'] - W['A-28']);
    // Line 30 lists gambling losses, casualty losses of income-producing property and impairment-related work expenses; the
    // Total Itemized Deductions Worksheet (line 2d) spares the first two from the limitation.
    W['A-30-notLimited'] = dollars(pos(sa['16']) + federalOther.incomeProducingPropertyLoss);
    W['A-30'] = W['A-30-notLimited'] + dollars(federalOther.impairmentRelatedWorkExpenses);
    W['A-31'] = W['A-29'] + W['A-30'];
  }
  const giftsAllowed = rules.act35 ? W['A-21'] : W['A-18'];
  const otherAllowed = rules.act35 ? W['A-36'] : W['A-31'];
  W[K.total] = W['A-4'] + W['A-9'] + W['A-14'] + giftsAllowed + W[K.casualty] + otherAllowed;
  const threshold = mfs ? rules.itemizedLimit.mfsThreshold : rules.itemizedLimit.threshold;
  W['T-1'] = W[K.total];
  W['T-3'] = W['A-4'] + W['A-13'] + W[K.casualty] + W[K.otherNotLimited];
  W['T-11'] = W['T-1'];
  if (W['T-3'] < W['T-1'] && hiAgi > threshold) {
    W['T-5'] = dollars((W['T-1'] - W['T-3']) * 0.8);
    W['T-9'] = dollars((hiAgi - threshold) * 0.03);
    W['T-10'] = Math.min(W['T-5'], W['T-9']);
    W['T-11'] = W['T-1'] - W['T-10'];
  }
  // ---- Line 23: standard deduction (limited for a dependent).
  const full = st.sched === 'joint' ? rules.standardDeduction.joint : st.sched === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.single;
  let standard = full;
  if (dependentFiler) {
    const earned = pos(fed.personIncome?.taxpayer?.wages) + Math.max(0, num(fed.personIncome?.taxpayer?.selfEmploymentProfit)) - pos((fed.schedule1Lines || {})['15']);
    standard = Math.min(full, Math.max(rules.dependentMinimum, dollars(earned)));
    lines['SD-E'] = standard;
  }
  if (rules.act35) {
    // Line 23 worksheet (2026): the cash gifts of the year beside the standard deduction, for people who do not itemize.
    lines['23-cashGifts'] = dollars(Math.min(joint ? rules.act35.cashGiftsBesideStandard.joint : rules.act35.cashGiftsBesideStandard.single, pos(ctx.input.itemizedDeductions?.charity)));
    standard += lines['23-cashGifts'];
  }
  const tipsWithoutItemizing = hiQualifiedTipsDeduction(ctx, rules, hiAgi);
  const itemize = W['T-11'] > standard + tipsWithoutItemizing || (mfs && !!facts.spouseItemizes);
  lines['tips'] = itemize ? 0 : tipsWithoutItemizing;
  if (itemize) { lines['21a'] = W['A-4']; lines['21b'] = W['A-9']; lines['21c'] = W['A-14']; lines['21d'] = giftsAllowed; lines['21e'] = W[K.casualty]; lines['21f'] = otherAllowed; lines['22'] = W['T-11']; } else lines['23'] = standard;
  lines['24'] = hiAgi - (itemize ? lines['22'] : standard);
  // ---- Line 25: exemptions (disability exemption in lieu of the others).
  const disabled = (w: PersonRole) => !!personFacts(w).disabilityCertified;
  const exPeople: PersonRole[] = dependentFiler ? [] : (spouseOn ? ['taxpayer', 'spouse'] : ['taxpayer']);
  if (exPeople.some(disabled)) {
    lines['25'] = exPeople.reduce((s, w) => s + (disabled(w) ? rules.disabilityExemption : rules.exemption * (1 + (is65(w) ? 1 : 0))), 0);
    lines['25-disability'] = 1;
  } else {
    lines['25'] = lines['6e'] * rules.exemption;
  }
  lines['26'] = Math.max(0, lines['24'] - lines['25'] - lines['tips']);

  // ---- Line 27: tax table / schedule, or the Tax on Capital Gains Worksheet.
  const regular = hiTax(lines['26'], st.sched, rules);
  let tax = regular;
  const sd = fed.scheduleD?.lines || {};
  const il = fed.incomeLines || {};
  const ltcg = num(sd['15'] ?? il['7']);
  const netGain = num(sd['16'] ?? il['7']);
  if (lines['26'] > rules.capitalGains.threshold[st.sched] && ltcg > 0 && netGain > 0) {
    W['CG-1'] = lines['26'];
    W['CG-2'] = dollars(ltcg);
    W['CG-3'] = typedSum('CG-LT');
    W['CG-4'] = W['CG-2'] + W['CG-3'];
    W['CG-5'] = dollars(netGain);
    W['CG-6'] = typedSum('CG-ST');
    W['CG-7'] = W['CG-3'] + W['CG-5'] + W['CG-6'];
    W['CG-8'] = Math.min(W['CG-4'], W['CG-7']);
    W['CG-10'] = W['CG-8'];
    if (W['CG-10'] > 0) {
      W['CG-11'] = W['CG-1'] - W['CG-10'];
      W['CG-12'] = rules.capitalGains.threshold[st.sched];
      W['CG-13'] = Math.max(W['CG-11'], W['CG-12']);
      W['CG-14'] = W['CG-1'] - W['CG-13'];
      W['CG-15'] = hiTax(W['CG-13'], st.sched, rules);
      W['CG-16'] = dollars(W['CG-14'] * rules.capitalGains.rate);
      W['CG-17'] = W['CG-15'] + W['CG-16'];
      W['CG-18'] = regular;
      W['CG-19'] = Math.min(W['CG-17'], W['CG-18']);
      tax = W['CG-19'];
      if (W['CG-17'] < W['CG-18']) lines['27a'] = W['CG-14'];
    }
  }
  const lumpSumTax = dollars(hiLumpSumTax(ctx, lines['26'], st.sched, rules)); // Form N-152
  if (lumpSumTax) lines['N152'] = lumpSumTax;
  lines['27'] = tax + lumpSumTax;

  // ---- Refundable credits, lines 28-33.
  // Line 28: Form N-311 food/excise credit.
  const F: Record<string, number> = {};
  const qualified = lines['6a'] > 0 ? 1 + (spouseOn && !(joint && claimable('spouse')) ? 1 : 0) + depCount : 0;
  F['2'] = dependentFiler ? 0 : qualified;
  F['6'] = lines['7'] + (mfs ? dollars(pos(facts.spouseAgi)) : 0);
  const table = st.key === 'single' ? rules.foodExcise.single : rules.foodExcise.other;
  const row = table.find(r => F['6'] < r.under);
  F['7'] = row ? row.credit : 0;
  F['9'] = facts.notInHawaii9Months ? 0 : F['2'] * F['7'];
  lines['28'] = F['9'];
  // Line 29: Schedule X Part I, renters credit.
  const X: Record<string, number> = {};
  const rent = panelRows(ctx, 'hi-renters')[0];
  if (rent && !dependentFiler) {
    X['1'] = hiAgi + (mfs ? dollars(pos(facts.spouseAgi)) : 0);
    X['7'] = dollars(pos(rent.rent) - pos(rent.exclusions));
    if (X['1'] < rules.renters.agiLimit && X['7'] > rules.renters.minRent && !facts.notInHawaii9Months) {
      X['8'] = qualified;
      X['9'] = is65('taxpayer') ? 1 : 0;
      X['10'] = spouseOn && is65('spouse') ? 1 : 0;
      X['11'] = X['8'] + X['9'] + X['10'];
      X['12'] = X['11'] * rules.renters.perExemption;
    }
  }
  lines['29'] = X['12'] || 0;
  // Line 30: Schedule X Part II, dependent care credit (benefits from W-2 box 10 are not taken into account).
  const care = pos(ctx.input.dependents?.childCareExpenses);
  if (care > 0 && !dependentFiler && (!mfs || facts.mfsCareEligible)) {
    const qp = depCalc.fromList ? depCalc.people.filter(p => p.careQualifyingPerson).length : 1;
    X['22'] = dollars(Math.min(care, qp >= 2 ? rules.dependentCare.twoOrMore : rules.dependentCare.one));
    X['23'] = dollars(pos(fed.personIncome?.taxpayer?.earnedIncome));
    X['24'] = joint ? dollars(pos(fed.personIncome?.spouse?.earnedIncome)) : X['23'];
    X['25'] = Math.min(X['22'], X['23'], X['24']);
    X['26'] = hiAgi;
    const dec = rules.dependentCare.decimals.find(d => hiAgi <= d.upTo) || rules.dependentCare.decimals[rules.dependentCare.decimals.length - 1];
    X['27'] = Math.round(dec.rate * 100);
    X['28'] = qp > 0 ? dollars(X['25'] * dec.rate) : 0;
    const benefits = fed.w2Summary ? pos(fed.w2Summary.dependentCareBenefits.taxpayer) + pos(fed.w2Summary.dependentCareBenefits.spouse) : 0;
    if (benefits > 0) notes.push('Dependent care benefits (W-2 box 10) are not yet taken into Schedule X Part II; check the credit.');
  }
  lines['30'] = X['28'] || 0;
  lines['31'] = facts.childRestraint ? rules.childRestraint : 0;
  // Line 32: Schedule CR refundable credits: EITC (Form N-356, 40% of the federal EIC) and typed credits.
  const E: Record<string, number> = {};
  E['2'] = dollars(pos(fed.creditsCalc.eitc));
  E['3'] = dollars(E['2'] * rules.eitcShare);
  const crRefundTyped = typedSum('CR-refundable');
  lines['CR-8'] = E['3'];
  lines['CR-11'] = E['3'] + crRefundTyped;
  lines['32'] = lines['CR-11'];
  lines['33'] = lines['28'] + lines['29'] + lines['30'] + lines['31'] + lines['32'];
  lines['34'] = lines['27'] - lines['33'];
  // ---- Line 35: nonrefundable credits, limited to line 34 (zero when line 34 is zero or less).
  // Schedule CR line 12 (line 11 in 2024): only on the resident return; the part-year return (which refigures this one
  // as column A) figures its own on column B, so the credit is never taken twice.
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? hiOtherStateCredit(ctx, rules, { tax: lines['27'], income: lines['26'], cap: lines['34'], ltcg: lines['27a'] || 0 })
    : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['CR-12'] = dollars(osc.total);
  lines['CR-other'] = typedSum('CR-nonrefundable');
  lines['CR-33'] = lines['CR-12'] + lines['CR-other'];
  lines['35'] = Math.min(lines['CR-33'], Math.max(0, lines['34']));
  lines['36'] = lines['34'] - lines['35'];

  // ---- Payments, lines 37-49.
  const wh = stateWithholding(ctx);
  lines['37'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '38', priorYearOverpayment: '39', extension: '40' });
  ['estimated', 'prior_year_overpayment', 'extension'].forEach((id, i) => { lines[String(38 + i)] = dollars(other.filter(p => p.id === id).reduce((s, p) => s + p.amount, 0)); });
  lines['41'] = lines['37'] + lines['38'] + lines['39'] + lines['40'];
  lines['42'] = lines['36'] < 0 ? lines['41'] - lines['36'] : Math.max(0, lines['41'] - lines['36']);
  const pay = panelRows(ctx, 'hi-payments')[0] || {};
  const contrib = (pay.schools ? 2 : 0) * (joint ? 2 : 1) + (pay.libraries ? 5 : 0) * (joint ? 2 : 1) + (pay.childrenFund ? 5 : 0) * (joint ? 2 : 1);
  lines['44'] = Math.min(lines['42'], contrib);
  lines['45'] = lines['42'] - lines['44'];
  lines['46'] = Math.min(lines['45'], dollars(pos(pay.applyToNextYear)));
  lines['47a'] = lines['45'] - lines['46'];
  lines['48'] = Math.max(0, lines['36'] - lines['41']);
  if (lines['44'] + lines['46'] > 0) notes.push(`$${lines['44'] + lines['46']} of the overpayment goes to contributions or next year's estimated tax (lines ${rules.act35 ? '46, 48' : '44, 46'}).`);

  // ---- Filing requirement (gross income thresholds).
  if (lines['7'] <= standard + lines['25'] && lines['41'] === 0 && lines['33'] === 0) notes.push('Income is below the Hawaii filing threshold for your status: a return is needed only to claim refundable credits or a refund.');
  rules.provisional.forEach(n => notes.push(n));

  // The engine adds refundable credits to payments and limits nonrefundable credits to the tax; passing the
  // nonrefundable credits already limited to line 34 gives Hawaii's order (lines 33-36).
  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const otherStatesAllowed = Math.min(lines['CR-12'], lines['35']);
  const credits: StateCredit[] = [
    nonref('other_states', 'CR-12', `Credit for income taxes paid to other states (Schedule CR line ${year === 2024 ? 11 : 12})`, otherStatesAllowed),
    nonref('schedule_cr', '35', 'Other nonrefundable credits (Schedule CR)', lines['35'] - otherStatesAllowed),
    refund('food_excise', '28', 'Refundable food/excise tax credit (Form N-311)', lines['28']),
    refund('renters', '29', 'Credit for low-income household renters (Schedule X Part I)', lines['29']),
    refund('dependent_care', '30', 'Credit for child and dependent care expenses (Schedule X Part II)', lines['30']),
    refund('child_restraint', '31', 'Credit for child passenger restraint system', lines['31']),
    refund('eitc', 'CR-8', 'Earned income tax credit (Form N-356, 40% of the federal EIC)', E['3']),
    refund('schedule_cr_refundable', '32', 'Other refundable credits (Schedule CR)', crRefundTyped),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['37'] > 0) payments.push({ id: 'withholding', line: '37', label: 'Hawaii income tax withheld', amount: lines['37'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = lines['44'] ? [{ line: '44', label: 'Contributions from the refund', amount: lines['44'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('7', 'Federal adjusted gross income'), step('11', 'Hawaii additions'), step('19', 'Hawaii subtractions'),
    step('20', 'Hawaii adjusted gross income'), itemize ? step('22', 'Itemized deductions') : step('23', 'Standard deduction'),
    step('25', `Exemptions (${lines['6e']} x $${rules.exemption}${lines['25-disability'] ? ', disability exemption' : ''})`),
    step('26', 'Taxable income'), step('27', `Tax${lines['27a'] ? ' (capital gains worksheet)' : ''}`), step('33', 'Refundable credits'),
    step('34', 'Adjusted tax liability'), step('35', 'Nonrefundable credits'), step('36', 'Balance'), step('37', 'Hawaii income tax withheld'),
    step('41', 'Total payments'), step('47a', 'Refund'), step('48', 'Amount you owe'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form N-11 line 7: federal adjusted gross income', amount: lines['7'] },
    stateIncome: hiAgi,
    deductions: itemize ? lines['22'] : standard,
    exemptions: lines['25'],
    taxableIncome: lines['26'],
    taxBeforeCredits: lines['27'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`W-${k}`, v])),
      Object.fromEntries(Object.entries(F).map(([k, v]) => [`N311-${k}`, v])),
      Object.fromEntries(Object.entries(X).map(([k, v]) => [`X-${k}`, v])),
      Object.fromEntries(Object.entries(E).map(([k, v]) => [`N356-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads as the Hawaii tax: Hawaii AGI and the balance before the other-state credit.
    creditBase: { income: hiAgi, tax: Math.max(0, lines['36']) + otherStatesAllowed },
  };
}

/**
 * N-15 line 37 and N-356 line 6: "Compute the ratio to 3 decimal places and round it to 2 decimal places" (60,000 /
 * 90,000 = 0.666 rounded to 0.67: the third place is cut, not rounded). Zero when the numerator is zero or less; 1 when
 * the denominator is zero or less, or smaller than the numerator.
 */
export function hiRatio(hawaii: number, total: number): number {
  if (hawaii <= 0) return 0;
  if (total <= 0 || hawaii > total) return 1;
  const three = Math.floor((hawaii / total) * 1000 + 1e-9) / 1000;
  return Math.round(three * 100 + 1e-9) / 100;
}

/**
 * WP-M1: Form N-15 for a part-year resident (method 'prorated_deductions'), read 2026-12-03 in the 2024 and 2025 N-15
 * instructions (n15ins.pdf: Part-Year Resident, lines 7-35 columns A and B, the part-year example, lines 37-44, the
 * Itemized Deductions Worksheet for Part-Year Residents PY-1 to PY-6, the Tax on Capital Gains Worksheet, Schedule X
 * Parts I and II), the 2024 and 2025 Forms N-15, and the 2025 Forms N-311 and N-356. Column A is the return as a
 * full-year resident (N-11 line 20); column B is all income of the period of residency and Hawaii-source income of the
 * period of nonresidency, with the Hawaii modifications in the same proportion. The standard deduction, the exemptions
 * and the itemized deductions not tied to Hawaii are multiplied by the line 37 ratio; the tax is on line 43.
 *
 * WP-M2: the same form for a nonresident (`ctx.nonresident`): column B holds Hawaii-source income only (IRA
 * distributions and pensions zero), the itemized deductions follow Worksheets NR-1 to NR-6, and the food/excise,
 * renters and dependent care credits are not allowed ("may not be claimed by nonresidents"); the EITC (Form N-356) and
 * the child passenger restraint credit are. Line 52 includes Schedule CR line 12 (line 11 in 2024), the credit for tax
 * paid to another state on column B income of the period of residency (`hiOtherStateCredit`; none for a nonresident).
 */
function computeHiPartYear(ctx: StateContext, rules: HiYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeHi(ctx, rules);
  const F = full.lines;
  const fed = ctx.federal;
  const st = hiFilingStatus(ctx.input.filingStatus);
  const facts = panelRows(ctx, 'hi-facts')[0] || {};
  const typed = panelRows(ctx, 'hi-modifications');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));
  const notes: string[] = full.notes.filter(n => !/filing threshold/.test(n) && !n.startsWith(NOTE_ABOUT_GIFTS_START));
  const L: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  // IRA distributions and pensions count only for the period of residency ("the amount that would be taxable for the
  // period of residency"); every other line also takes Hawaii-source income of the period of nonresidency.
  const part = (k: string) => (k === '4b' || k === '5b' ? col(k).resident : col(k).state);
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f > 0 ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + part(k), 0) / f)) : py.dayShare;
  };

  // ---- Lines 7-35. Column A: the full-year return (N-11 lines 7-20). Column B: the federal lines' Hawaii part, the
  // adjustments of the same part, and the Hawaii modifications in proportion to the income they relate to.
  L['A-35'] = F['20'];
  L['B-income'] = dollars(ALLOCATION_LINES.reduce((t, l) => t + part(l.key), 0));
  L['B-adjustments'] = dollars(col('adj').state);
  L['B-fedAGI'] = L['B-income'] - L['B-adjustments'];
  const rAgi = F['7'] > 0 ? Math.min(1, Math.max(0, L['B-fedAGI'] / F['7'])) : py.dayShare;
  L['B-8'] = F['8'];
  L['B-9'] = dollars(F['9'] * share('2b', '3b'));
  L['B-10'] = dollars(F['10'] * rAgi);
  L['B-11'] = L['B-8'] + L['B-9'] + L['B-10'];
  L['B-13'] = dollars(F['13'] * share('4b', '5b'));
  L['B-14'] = Math.min(F['14'], dollars(Math.max(0, col('6b').state)));
  L['B-15'] = dollars(F['15'] * share('1z'));
  L['B-16'] = dollars(F['16'] * rAgi);
  L['B-17'] = dollars(F['17'] * rAgi);
  L['B-18'] = dollars(num(F['W-S-a']) * share('2b')) + dollars((F['18'] - num(F['W-S-a'])) * rAgi);
  L['B-19'] = L['B-13'] + L['B-14'] + L['B-15'] + L['B-16'] + L['B-17'] + L['B-18'];
  L['B-35'] = L['B-fedAGI'] + L['B-11'] - L['B-19'];
  L['36'] = F['7'];
  const ratio = hiRatio(L['B-35'], L['A-35']);
  L['37-x100'] = Math.round(ratio * 100);

  // ---- Lines 38a-39: Itemized Deductions Worksheet for Part-Year Residents. The amounts the federal return cannot split
  // (taxes, interest and losses tied to Hawaii or to the period of residency, PY lines 13-14, 24-25, 36-37, 48-49, 57-58)
  // are taken as zero, so every deduction is prorated by line 37; a note says so.
  const K = itemizedWorksheetLines(rules);
  const giftsOverFloor = (gifts: number) => (rules.act35 ? Math.max(0, gifts - dollars(Math.max(0, L['B-35']) * rules.act35.giftFloorShare)) : gifts);
  const W: Record<string, number> = {};
  W['1'] = L['B-35']; W['2'] = L['A-35']; W['3-x100'] = L['37-x100'];
  // Worksheets NR-4 line 19 and PY-4 line 33: the limits take Hawaii AGI, which is column B on this form.
  const giftsToCharity = hawaiiGiftsAfterPercentageLimits(ctx, L['B-35']);
  giftsToCharity.notes.forEach(n => notes.push(n));
  const giftsAfterPercentageLimits = dollars(giftsToCharity.gifts.deduction);
  const NR: Record<string, number> = {};
  if (nr) {
    // Itemized Deductions Worksheet for Nonresidents: medical (NR-1), gifts (NR-4) and the deductions that cannot be
    // tied to an activity or property (NR-6 lines 26 and 32) are prorated by line 37. NR-2 takes Hawaii income taxes
    // only (the Hawaii withholding and estimated payments, up to the state income taxes on federal Schedule A) and
    // NR-3 home mortgage interest on Hawaii property only: the return does not say which property a real estate tax or
    // mortgage is on, so lines 9 and 11-14 are zero and a note says so. NR-5 needs a casualty in Hawaii (zero).
    NR['1'] = L['B-35']; NR['2'] = L['A-35']; NR['3-x100'] = L['37-x100'];
    NR['4'] = num(F['W-A-1']); NR['5'] = dollars(NR['4'] * ratio); NR['6'] = dollars(Math.max(0, NR['1'] * 0.075)); NR['7'] = Math.max(0, NR['5'] - NR['6']);
    NR['8'] = Math.min(num(F['W-A-5']), F['37'] + F['38']); NR['9'] = 0; NR['10'] = NR['8'] + NR['9'];
    NR['15'] = 0;
    if (rules.act35) {
      // Worksheets NR-4 to NR-6 of 2026: the gift floor is 0.5% of column B, before the ratio.
      NR['19'] = giftsAfterPercentageLimits; NR['22'] = giftsOverFloor(NR['19']); NR['21'] = dollars(Math.max(0, L['B-35']) * rules.act35.giftFloorShare); NR['23'] = dollars(NR['22'] * ratio);
      NR['26'] = 0;
      NR['37'] = dollars(num(F[`W-${K.other}`]) * ratio);
      NR['38'] = NR['7'] + NR['10'] + NR['15'] + NR['23'] + NR['26'] + NR['37'];
    } else {
      NR['19'] = giftsAfterPercentageLimits; NR['20'] = dollars(NR['19'] * ratio);
      NR['23'] = 0;
      NR['26'] = num(F['W-A-26']); NR['27'] = dollars(NR['26'] * ratio); NR['28'] = NR['27'];
      NR['29'] = dollars(Math.max(0, NR['1'] * 0.02)); NR['30'] = Math.max(0, NR['28'] - NR['29']);
      NR['32'] = num(F['W-A-30']); NR['33'] = dollars(NR['32'] * ratio); NR['34'] = NR['30'] + NR['33'];
      NR['35'] = NR['7'] + NR['10'] + NR['15'] + NR['20'] + NR['23'] + NR['34'];
    }
  }
  W['4'] = num(F['W-A-1']); W['5'] = dollars(W['4'] * ratio); W['6'] = dollars(Math.max(0, W['1'] * 0.075)); W['7'] = Math.max(0, W['5'] - W['6']);
  W['8'] = num(F['W-A-5']); W['9'] = num(F['W-A-6']); W['10'] = num(F['W-A-7']); W['11'] = 0;
  W['12'] = W['8'] + W['9'] + W['10'] + W['11']; W['15'] = 0; W['16'] = W['12']; W['17'] = dollars(W['16'] * ratio); W['18'] = W['17'];
  W['23'] = num(F['W-A-14']); W['26'] = 0; W['27'] = W['23']; W['28'] = dollars(W['27'] * ratio); W['29'] = W['28'];
  if (rules.act35) {
    // Worksheets PY-4 to PY-6 of 2026.
    W['33'] = giftsAfterPercentageLimits; W['35'] = dollars(Math.max(0, W['1']) * rules.act35.giftFloorShare); W['36'] = giftsOverFloor(W['33']); W['37'] = dollars(W['36'] * ratio);
    W['46'] = 0;
    W['57'] = num(F[`W-${K.other}`]); W['58'] = dollars(W['57'] * ratio);
    W['59'] = W['7'] + W['18'] + W['29'] + W['37'] + W['46'] + W['58'];
  } else {
    W['33'] = giftsAfterPercentageLimits; W['34'] = dollars(W['33'] * ratio);
    W['43'] = 0;
    W['47'] = num(F['W-A-26']); W['51'] = W['47']; W['52'] = dollars(W['51'] * ratio); W['53'] = W['52'];
    W['54'] = dollars(Math.max(0, W['1'] * 0.02)); W['55'] = Math.max(0, W['53'] - W['54']);
    W['56'] = num(F['W-A-30']); W['60'] = W['56']; W['61'] = dollars(W['60'] * ratio); W['62'] = W['55'] + W['61'];
    W['63'] = W['7'] + W['18'] + W['29'] + W['34'] + W['43'] + W['62'];
  }
  // Total Itemized Deductions Worksheet on line 35, column B.
  const threshold = st.key === 'mfs' ? rules.itemizedLimit.mfsThreshold : rules.itemizedLimit.threshold;
  // The gifts, casualty, other and total lines of the nonresident and part-year worksheets, which 2026 renumbers.
  const worksheet = nr ? NR : W;
  const [giftsLine, casualtyLine, otherLine, totalLine] = nr ? (rules.act35 ? ['23', '26', '37', '38'] : ['20', '23', '34', '35']) : (rules.act35 ? ['37', '46', '58', '59'] : ['34', '43', '62', '63']);
  W['T-1'] = worksheet[totalLine];
  const otherNotLimited = dollars(num(F[`W-${K.otherNotLimited}`]) * ratio);
  W['T-3'] = nr ? NR['7'] + NR[casualtyLine] + otherNotLimited : W['7'] + dollars(num(F['W-A-13']) * ratio) + W[casualtyLine] + otherNotLimited;
  W['T-11'] = W['T-1'];
  if (W['T-3'] < W['T-1'] && L['B-35'] > threshold) {
    W['T-5'] = dollars((W['T-1'] - W['T-3']) * 0.8);
    W['T-9'] = dollars((L['B-35'] - threshold) * 0.03);
    W['T-10'] = Math.min(W['T-5'], W['T-9']);
    W['T-11'] = W['T-1'] - W['T-10'];
  }
  // ---- Lines 40a-43.
  const fullStd = st.sched === 'joint' ? rules.standardDeduction.joint : st.sched === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.single;
  L['40a'] = (F['SD-E'] !== undefined ? F['SD-E'] : fullStd) + num(F['23-cashGifts']);
  L['40b'] = dollars(L['40a'] * ratio);
  const tipsWithoutItemizing = hiQualifiedTipsDeduction(ctx, rules, L['B-35']);
  const itemize = W['T-11'] > L['40b'] + tipsWithoutItemizing || (st.key === 'mfs' && !!facts.spouseItemizes);
  if (itemize && nr) {
    L['38a'] = NR['7']; L['38b'] = NR['10']; L['38c'] = NR['15']; L['38d'] = NR[giftsLine]; L['38e'] = NR[casualtyLine]; L['38f'] = NR[otherLine]; L['39'] = W['T-11'];
    notes.push('Hawaii itemized deductions for a nonresident (Worksheets NR-1 to NR-6): only Hawaii income taxes, real estate taxes and home mortgage interest on Hawaii property, and casualty losses in Hawaii count, and medical expenses and gifts are prorated by the line 37 ratio. The return cannot tell which property a real estate tax or mortgage is on, so those are left out here: add them on your N-15 if the property is in Hawaii.');
  } else if (itemize) {
    L['38a'] = W['7']; L['38b'] = W['18']; L['38c'] = W['29']; L['38d'] = W[giftsLine]; L['38e'] = W[casualtyLine]; L['38f'] = W[otherLine]; L['39'] = W['T-11'];
    notes.push('Hawaii itemized deductions (Worksheets PY-1 to PY-6): taxes, interest and other deductions tied to Hawaii or to your period of residency are allowed in full and those tied to the nonresident period not at all; the return cannot tell them apart, so all are prorated by the line 37 ratio here. Adjust them on your N-15 if that applies.');
  }
  if (num(F[`W-${K.casualty}`]) > 0) notes.push('Your personal casualty or theft loss is left out of the Hawaii itemized deductions of this Form N-15, which take only losses in Hawaii or in your period of residency: add it on Worksheet PY-5 or NR-5 if it is one.');
  L['41'] = L['B-35'] - (itemize ? L['39'] : L['40b']);
  L['42a'] = F['25'];
  L['42b'] = dollars(L['42a'] * ratio);
  L['tips'] = itemize ? 0 : tipsWithoutItemizing;
  L['43'] = Math.max(0, L['41'] - L['42b'] - L['tips']);

  // ---- Line 44: tax table / schedules, or the Tax on Capital Gains Worksheet with column B's gain.
  const regular = hiTax(L['43'], st.sched, rules);
  let tax = regular;
  const sd = fed.scheduleD?.lines || {};
  const il = fed.incomeLines || {};
  const gainShare = col('7').federal > 0 ? Math.min(1, Math.max(0, col('7').state / col('7').federal)) : 0;
  const gainB = dollars(Math.min(num(sd['15'] ?? il['7']), num(sd['16'] ?? il['7'])) * gainShare);
  if (L['43'] > rules.capitalGains.threshold[st.sched] && gainB > 0) {
    const C: Record<string, number> = {};
    C['1'] = L['43']; C['2'] = gainB; C['4'] = C['2']; C['5'] = C['1'] - C['4']; C['6'] = rules.capitalGains.threshold[st.sched];
    C['7'] = Math.max(C['5'], C['6']); C['8'] = C['1'] - C['7']; C['9'] = hiTax(C['7'], st.sched, rules);
    C['10'] = dollars(C['8'] * rules.capitalGains.rate); C['11'] = C['9'] + C['10']; C['12'] = regular; C['13'] = Math.min(C['11'], C['12']);
    tax = C['13'];
    if (C['11'] < C['12']) L['44a'] = C['8'];
    Object.entries(C).forEach(([k, v]) => { L[`CG-${k}`] = v; });
  }
  L['N152'] = dollars(hiLumpSumTax(ctx, L['43'], st.sched, rules)); // Form N-152
  L['44'] = tax + L['N152'];

  // ---- Lines 45-50: refundable credits.
  // Form N-311 and Schedule X Part I: only for people present (resident) in Hawaii more than nine months; read here from
  // the residency periods (more than three quarters of the year's days).
  const nineMonths = !nr && py.residentDays > py.yearDays * 0.75;
  L['PY-nine-months'] = nineMonths ? 1 : 0;
  L['45'] = nineMonths ? F['28'] : 0;
  L['46'] = nineMonths ? F['29'] : 0;
  if (nr && (F['28'] > 0 || F['29'] > 0 || F['30'] > 0)) notes.push('The food/excise tax credit (Form N-311) and the Schedule X credits (renters, child and dependent care) may not be claimed by nonresidents.');
  else if (!nineMonths && (F['28'] > 0 || F['29'] > 0)) notes.push('The food/excise tax credit (Form N-311) and the renters credit (Schedule X Part I) need more than nine months in Hawaii during the year, so neither is claimed.');
  // Schedule X Part II: "Part-year residents may only claim child and dependent care expenses during the period of Hawaii
  // residency" (with earned income of the period): the full-year credit prorated by days of residence, with a note.
  L['47'] = nr ? 0 : dollars(F['30'] * py.dayShare);
  if (F['30'] > 0 && !nr) notes.push('Schedule X Part II: only dependent care expenses paid while a Hawaii resident (and earned income of that period) count. The credit is the full-year credit prorated by days of residence here; refigure it on your expenses of the period.');
  L['48'] = F['31'];
  // Form N-356 lines 4-7: 40% of the federal EIC times Hawaii AGI (column B) over federal AGI (line 36).
  L['N356-3'] = num(F['N356-3']);
  L['N356-6-x100'] = Math.round(hiRatio(L['B-35'], L['36']) * 100);
  L['N356-7'] = dollars(L['N356-3'] * L['N356-6-x100'] / 100);
  const crRefundTyped = typedSum('CR-refundable');
  L['49'] = L['N356-7'] + crRefundTyped;
  L['50'] = L['45'] + L['46'] + L['47'] + L['48'] + L['49'];
  L['51'] = L['44'] - L['50'];
  // Line 52: Schedule CR nonrefundable credits: line 12 (line 11 in 2024), the credit for income taxes paid to other
  // states on column B income of the period of residency (Other State and Foreign Tax Credit Worksheet, lines 1, 13
  // and 19 from lines 43, 44 and 51), and the credits as entered.
  const osc = hiOtherStateCredit(ctx, rules, { tax: L['44'], income: L['43'], cap: L['51'], ltcg: L['44a'] || 0 });
  Object.assign(L, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  L['CR-12'] = osc.total;
  L['52'] = Math.min(L['CR-12'] + typedSum('CR-nonrefundable'), Math.max(0, L['51']));
  L['53'] = L['51'] - L['52'];
  const otherStatesAllowed = Math.min(L['CR-12'], L['52']);
  if (nr && creditableReturns(ctx).length) notes.push('Hawaii gives nonresidents no credit for income tax paid to their home state or another state (Schedule CR instructions); your home state may credit the Hawaii tax.');
  // ---- Lines 54-64: payments.
  L['54'] = F['37']; L['55'] = F['38']; L['56'] = F['39']; L['57'] = F['40'];
  L['58'] = L['54'] + L['55'] + L['56'] + L['57'];
  L['59'] = L['53'] < 0 ? L['58'] - L['53'] : Math.max(0, L['58'] - L['53']);
  L['61'] = Math.min(L['59'], F['44']);
  L['62'] = L['59'] - L['61'];
  L['63'] = Math.min(L['62'], F['46']);
  L['64a'] = L['62'] - L['63'];
  L['65'] = Math.max(0, L['53'] - L['58']);

  if (nr) notes.push(`Nonresident of Hawaii: Form N-15. Column B holds only your Hawaii-source income (IRA distributions and pensions are not taxed); the standard deduction and exemptions are multiplied by the line 37 ratio ${ratio.toFixed(2)}.`);
  else notes.push(`Part-year Hawaii resident (${py.label}): Form N-15. Column B holds all income of your period of residency and Hawaii-source income of the rest of the year; the standard deduction and exemptions are multiplied by the line 37 ratio ${ratio.toFixed(2)}.`);
  if (!nr && py.items.some(i => i.parts.some(p => p.how === 'days'))) notes.push('Hawaii taxes the income you received while a resident (and Hawaii-source income otherwise); only income that cannot be placed in either period is allocated by the time of residence. Income not assigned to a residency period is split by days of residence here: assign each item to the period in which you received it.');
  if (L['B-adjustments'] !== 0) notes.push('Adjustments to income in column B follow the residency split of the adjustments; N-15 lines 21-34 allow some of them by the share of the related income (for example the IRA deduction by Hawaii earned income). Check column B on your N-15.');

  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    { id: 'other_states', line: 'CR-12', label: `Credit for income taxes paid to other states (Schedule CR line ${ctx.year === 2024 ? 11 : 12})`, amount: otherStatesAllowed, refundable: false },
    { id: 'schedule_cr', line: '52', label: 'Nonrefundable credits (Schedule CR)', amount: L['52'] - otherStatesAllowed, refundable: false },
    refund('food_excise', '45', 'Refundable food/excise tax credit (Form N-311)', L['45']),
    refund('renters', '46', 'Credit for low-income household renters (Schedule X Part I)', L['46']),
    refund('dependent_care', '47', 'Credit for child and dependent care expenses (Schedule X Part II, prorated)', L['47']),
    refund('child_restraint', '48', 'Credit for child passenger restraint system', L['48']),
    refund('eitc', 'N356-7', 'Earned income tax credit (Form N-356, times Hawaii AGI / federal AGI)', L['N356-7']),
    refund('schedule_cr_refundable', '49', 'Other refundable credits (Schedule CR)', crRefundTyped),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: p.id === 'withholding' ? '54' : p.id === 'estimated' ? '55' : p.id === 'extension' ? '57' : '56' }));
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  const steps: StateLine[] = [
    step('A-35', 'Adjusted gross income, all sources (column A)'), step('B-35', 'Hawaii adjusted gross income (column B)'),
    step('37-x100', 'Ratio of Hawaii AGI to total AGI (x100)'), itemize ? step('39', 'Itemized deductions') : step('40b', 'Prorated standard deduction'),
    step('42b', 'Prorated exemptions'), step('43', 'Taxable income'), step('44', 'Tax'), step('50', 'Refundable credits'),
    step('52', 'Nonrefundable credits'), step('53', 'Balance'), step('58', 'Total payments'), step('64a', 'Refund'), step('65', 'Amount you owe'),
  ];
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'Form N-15 line 35, column A: adjusted gross income from all sources', amount: L['A-35'] },
    stateIncome: L['B-35'],
    deductions: itemize ? L['39'] : L['40b'],
    exemptions: L['42b'],
    taxableIncome: L['43'],
    taxBeforeCredits: L['44'],
    credits,
    otherTaxes: full.otherTaxes.map(t => ({ ...t, line: '61' })),
    payments,
    lines: Object.assign(L, Object.fromEntries(Object.entries(W).filter(([k]) => !nr || k.startsWith('T-')).map(([k, v]) => [`PY-${k}`, v])),
      Object.fromEntries(Object.entries(NR).map(([k, v]) => [`NR-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads as the Hawaii tax: Hawaii AGI (column B) and the balance before the credit.
    creditBase: { income: L['B-35'], tax: Math.max(0, L['53']) + otherStatesAllowed },
  };
}

const computeHiResidentReturn = (ctx: StateContext, rules: HiYearRules): StateComputation =>
  (rules.act35 ? hiFormLines2026(computeHi(ctx, rules), 26, '25') : withoutTipsLine(computeHi(ctx, rules)));
const computeHiPartYearReturn = (ctx: StateContext, rules: HiYearRules): StateComputation =>
  (rules.act35 ? hiFormLines2026(computeHiPartYear(ctx, rules), 43, '42b') : withoutTipsLine(computeHiPartYear(ctx, rules)));

/** The 2024 and 2025 forms have no tips line. */
function withoutTipsLine(computation: StateComputation): StateComputation {
  delete computation.lines.tips;
  return computation;
}

const TYPED_LINES: [string, string][] = [
  ['10', 'Line 10: other Hawaii additions (Hawaii Additions Worksheet: IHA distributions, depreciation, Form 2555 exclusion, 529 K-12 distributions, PTE tax, ...)'],
  ['17', 'Line 17: exceptional trees deduction'],
  ['18', 'Line 18: other Hawaii subtractions (Hawaii Subtractions Worksheet: IHA interest, moving expenses, bicycle reimbursements, ...)'],
  ['CG-LT', 'Capital gains worksheet line 3: Hawaii long-term gain adjustments'],
  ['CG-ST', 'Capital gains worksheet line 6: Hawaii short-term gain adjustments'],
  ['CR-refundable', 'Schedule CR: other refundable credits (lines 1-7, 9, 10)'],
  ['CR-nonrefundable', 'Schedule CR: other nonrefundable credits (lines 13-32)'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'hi-retirement', section: 'adjustments', title: 'Hawaii pension exclusion (line 13)',
    officialTitle: 'Form N-11 line 13',
    shortExplanation: 'Hawaii does not tax distributions from employer-funded pension plans and government retirement systems (federal civil service, military, state or county) paid on retirement, disability or death. 401(k), 457, TSP and IRA distributions are taxable. Mark each qualifying 1099-R.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['taxable', 'Taxable (401(k), 457, TSP, IRA, employee-funded)'], ['pension', 'Employer-funded pension or government retirement system']] },
    ],
  },
  {
    key: 'hi-person-facts', section: 'adjustments', title: 'Hawaii facts per person',
    officialTitle: 'Form N-11 lines 15 and 25',
    shortExplanation: 'Military reserve or Hawaii National Guard duty pay (excluded up to the yearly limit), and a blindness, deafness or total disability certified on Form N-172 ($7,000 exemption).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'reservePay', label: 'Reserve or National Guard duty pay (W-2 box 16)', kind: 'money' },
      { key: 'disabilityCertified', label: 'Blind, deaf or totally disabled, certified on Form N-172', kind: 'check' },
    ],
  },
  {
    key: 'hi-facts', section: 'adjustments', title: 'Hawaii facts',
    officialTitle: 'Form N-11 lines 6b, 16, 28-31 (2026: 30-33); Schedule X',
    shortExplanation: 'Facts the federal return does not hold.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'spouseNoIncome', label: 'Married filing separately: your spouse had no income and files no return', kind: 'check' },
      { key: 'spouseItemizes', label: 'Married filing separately: your spouse itemizes', kind: 'check' },
      { key: 'spouseAgi', label: 'Married filing separately: your spouse\'s AGI (food/excise and renters credits)', kind: 'money' },
      { key: 'mfsCareEligible', label: 'Married filing separately: you lived apart the last 6 months and qualify for the dependent care credit', kind: 'check' },
      { key: 'housingAccountPayments', label: 'Line 16: cash paid into an individual housing account', kind: 'money' },
      { key: 'childRestraint', label: 'Line 31 (2026: line 33): you bought a new child passenger restraint system', kind: 'check' },
      { key: 'notInHawaii9Months', label: 'You were not present in Hawaii for more than nine months (no food/excise or renters credit)', kind: 'check' },
    ],
  },
  {
    key: 'hi-interest-facts', section: 'adjustments', title: 'Hawaii interest facts',
    officialTitle: 'Form N-11 lines 9 and 18',
    shortExplanation: 'Hawaii taxes other states\' bond interest (1099-INT box 8 and 1099-DIV box 12 are added for you) and exempts U.S. obligation interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'hawaiiBondInterest', label: 'Part of box 8 / box 12 interest from Hawaii (or Puerto Rico, Guam, ...) bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'hi-itemized', section: 'itemized', title: 'Hawaii miscellaneous itemized deductions',
    officialTitle: 'Worksheet A-6',
    shortExplanation: 'For 2024 and 2025 Hawaii allows unreimbursed employee expenses, tax preparation fees and investment expenses above 2% of Hawaii AGI. From 2026 only educator expenses count. The other itemized deductions come from your federal entries.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'employeeExpenses', label: '2024 and 2025, line 23: unreimbursed employee business expenses', kind: 'money' },
      { key: 'taxPrepFees', label: '2024 and 2025, line 24: tax preparation fees', kind: 'money' },
      { key: 'otherExpenses', label: '2024 and 2025, line 25: other expenses (investment, safe deposit box, ...)', kind: 'money' },
      { key: 'educatorExpenses', label: '2026, line 35: educator expenses not deducted on federal Schedule 1', kind: 'money' },
    ],
  },
  {
    key: 'hi-gift-carryover', section: 'itemized', title: 'Hawaii carryover of gifts to charity',
    officialTitle: 'Worksheet A-4 line 17 (Form N-15: NR-4 line 18, PY-4 line 32)',
    shortExplanation: 'Hawaii limits gifts by your Hawaii AGI, so the part you could not deduct in the last five years can differ from the federal carryover. Leave this empty to use the federal carryover. If yours differs, check the first box and enter every Hawaii amount; an empty one counts as zero.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'differsFromFederal', label: 'My Hawaii carryover is not the same as my federal carryover: use the amounts below', kind: 'check' },
      { key: 'cash60', label: 'Hawaii carryover: cash to 50% limit organizations', kind: 'money' },
      { key: 'noncash50', label: 'Hawaii carryover: other property to 50% limit organizations', kind: 'money' },
      { key: 'capitalGain30', label: 'Hawaii carryover: capital gain property to 50% limit organizations', kind: 'money' },
      { key: 'other30', label: 'Hawaii carryover: gifts to other organizations (30%)', kind: 'money' },
      { key: 'capitalGain20', label: 'Hawaii carryover: capital gain property to other organizations (20%)', kind: 'money' },
    ],
  },
  {
    key: 'hi-renters', section: 'credits', title: 'Hawaii credit for low-income household renters',
    officialTitle: 'Schedule X Part I',
    shortExplanation: '$50 per qualified exemption if Hawaii AGI is under $30,000 and you paid more than $1,000 of rent on a Hawaii home that is subject to real property tax.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'rent', label: 'Line 5: your share of rent paid this year', kind: 'money' },
      { key: 'exclusions', label: 'Line 6: utilities, parking, ground rent or rental subsidies included', kind: 'money' },
    ],
  },
  {
    key: 'hi-modifications', section: 'adjustments', title: 'Other Hawaii modifications and credits',
    officialTitle: 'Form N-11 lines 10, 17, 18; Schedule CR',
    shortExplanation: 'Items the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('HI'),
    title: 'Hawaii estimated and other payments',
    officialTitle: 'Form N-11 lines 38-40, 43 and 46 (2026: 40-42, 45 and 48)',
    fields: [
      ...(paymentsPanel('HI').fields || []),
      { key: 'schools', label: 'Line 43a (2026: 45a): $2 to the Hawaii Schools Repairs and Maintenance Fund (each spouse on a joint return)', kind: 'check' },
      { key: 'libraries', label: 'Line 43b (2026: 45b): $5 to the Hawaii Public Libraries Fund', kind: 'check' },
      { key: 'childrenFund', label: 'Line 43c (2026: 45c): $5 to the Domestic and Sexual Violence / Child Abuse and Neglect Funds', kind: 'check' },
      { key: 'applyToNextYear', label: 'Line 46 (2026: line 48): overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

export const HI: StateModule<HiYearRules> = {
  code: 'HI',
  name: 'Hawaii',
  forms: { resident: 'Form N-11', nonresident: 'Form N-15' },
  years: HI_RULES,
  computeResident: computeHiResidentReturn,
  // WP-M1: Form N-15 with columns A and B; deductions and exemptions times the line 37 ratio.
  partYear: { method: 'prorated_deductions', form: 'Form N-15 (part-year resident)', compute: computeHiPartYearReturn },
  // WP-M2: Form N-15 for a nonresident, Hawaii-source income in column B, deductions and exemptions times line 37.
  nonresident: { method: 'prorated_deductions', form: 'Form N-15 (nonresident)', compute: computeHiPartYearReturn },
  // WP-M2: Schedule CR line 12 (line 11 in 2024), Other State and Foreign Tax Credit Worksheet; none for nonresidents.
  otherStateCredit: { form: 'Schedule CR line 12 (Other State and Foreign Tax Credit Worksheet)', compute: hiOtherStateCredit },
  // Pre-M2: Hawaii-source income less the standard deduction, from the year's table (the old table used the 2025
  // brackets for every year and a 1.4x head of household schedule).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = hiFilingStatus(status);
    const deduction = st.sched === 'joint' ? rules.standardDeduction.joint : st.sched === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: hiTax(taxable, st.sched, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // HRS 235-2.4(n) and 235-7(d): section 172 as it stood on December 31, 2019, with Hawaii's own changes to the loss
    // (Form N-109, Schedule A).
    netOperatingLoss: {
      kind: 'follows_federal',
      sentenceOnReturn: () => 'Hawaii refigures the loss with its own rules (Form N-109, Schedule A), which this app does not do: if your Hawaii loss differs, for example because of bonus depreciation, enter the difference under the Hawaii additions or subtractions.',
    },
  },
  reciprocalWith: [], // Hawaii has no reciprocal agreements
  panels: PANELS,
};
