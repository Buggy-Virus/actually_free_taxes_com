/**
 * District of Columbia (WP-S4, batch O): resident Form D-40 for tax years 2024, 2025 and 2026, line by line, with
 * Schedule I (additions and subtractions), Schedule S Calculations F (itemized deductions), G-1 (standard deduction),
 * I (tax over $100,000) and J (married filing separately on the same return), the DC EITC (line 27, with the worksheet
 * for filers without a qualifying child) and the refundable Schedule H credit as the user figures it.
 *
 * Sources, read 2026-11-30 on otr.cfo.dc.gov (publication attachments):
 * - 2024 D-40 booklet (2024_D40_Booklet_021925.pdf): New for 2024 (standard deduction $14,600 / $21,900 / $29,200,
 *   additional $1,550 / $1,950, childless EITC maximum $632), the D-40 form, line instructions (pp. 19-22), the
 *   Standard Deduction Worksheet for Dependent Filers, the childless EITC worksheet ($8,261 / $22,566 / $30,019) and the
 *   tax tables.
 * - 2025 D-40 booklet (2025_D40_Book_082026_v1.pdf): New for 2025 (DC's own standard deduction $15,000 / $22,500 /
 *   $30,000, additional $1,600 / $2,000 for people born before January 2, 1961 or blind, EITC 100% of federal, other
 *   states' municipal bond interest taxable, filing threshold), the D-40 form, line instructions (pp. 19-22), Calculation
 *   F (p. 20), Calculation I (p. 20), Schedule S Calculations G-1 and J, Schedule I, the childless EITC worksheet (pp.
 *   24-26: $8,484 / $23,288 / $30,941, maximum $649) and the tax tables (pp. 93-102).
 * - 2026: OTR "Notice of Oct. 1, 2026, Tax Changes" (otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes: standard
 *   deduction $15,000 / $22,500 / $30,000, EITC 85% for 2026-2028, Schedule H maximum $1,475 with income limits
 *   $67,600 / $92,100, Schedule 1-A deductions allowed from 2026, franchise tax income exclusion ended from 2026) and
 *   the 2026 D-40ES (2026_D40ES_Book_wLinks04012026.pdf: the rate table, the additional standard deduction $1,650 /
 *   $2,050). See `provisional` for what is carried.
 *
 * The tax table. Every printed row of the 2024 and 2025 tables (1,999 rows each, $50 wide to $99,999) is the rate
 * schedule at the row's midpoint rounded half up, except the first row ($0-$49: $0) and every row from $60,000 to
 * $99,999, which is $1 less than that (for example $60,000-$60,049: schedule $3,502.13, table $3,501). `dcTax` follows
 * the table as printed; line 20 says to use it up to $100,000.
 *
 * Part-year residents (WP-M1): the same D-40 with line 8, Schedule I Calculation A line 1, Schedule S Calculations C and
 * D and Form D-2441, `computeDcPartYear`.
 *
 * Nonresidents (WP-M2): DC taxes no nonresident's income (D-40 is for residents and statutory residents; a nonresident
 * with DC tax withheld files Form D-40B, Nonresident Request for Refund), `computeDcNonresident`; DC rental and business
 * income over $12,000 gross is subject to the unincorporated business franchise tax (Form D-30), still the old
 * approximation (DC.business_income.ubt). Credit for tax paid to other states (WP-M2): Schedule S Calculation K,
 * `dcCalculationK`, on Schedule U Part 1a line 2 (2024 and 2025 booklets, read 2026-12-03).
 *
 * Left to other packages: the D-30 itself, Schedule HSR (typed amount), Schedule H and Schedule ELC (typed credits), the
 * D-2210 interest and the return itself (WP-O3).
 */
import type { FilingStatus, TaxYear } from '../types.js';
import type { OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, federalAdjustedGrossIncomeOnForm, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, addsFederalAmountBesideTyped } from './common.js';
import { lumpSumInTypedAmountField, lumpSumOrdinaryAfterDeathBenefitExclusion, lumpSumTotal } from './lump-sum-distribution.js';
import { formRatio, rentalPropertyAmounts } from './residency.js';
import type { PartYearInfo } from './residency.js';

const OTR = 'https://otr.cfo.dc.gov/sites/default/files/dc/sites/otr/publication/attachments';
const BOOK_2024 = `${OTR}/2024_D40_Booklet_021925.pdf`;
const BOOK_2025 = `${OTR}/2025_D40_Book_082026_v1.pdf`;
const ES_2026 = `${OTR}/2026_D40ES_Book_wLinks04012026.pdf`;
const NOTICE_2026 = 'https://otr.cfo.dc.gov/release/notice-oct-1-2026-tax-changes';

/** DC filing statuses (D-40 front): the last two have no federal equivalent. */
export type DcStatus = 'single' | 'joint' | 'separate' | 'separate_same_return' | 'hoh' | 'qw' | 'dependent';

export interface DcYearRules extends StateYearRulesBase {
  /** Basic standard deduction: single, dependent and married filing separately; head of household; joint, QW and filing separately on the same return. */
  standardDeduction: { single: number; hoh: number; joint: number };
  /** Additional standard deduction per box (65 or older, blind): married and QW / unmarried. Age: born before January 2 of `bornBeforeYear`. */
  additional: { married: number; unmarried: number; bornBeforeYear: number };
  /** 2024 Standard Deduction Worksheet for Dependent Filers: the larger of `min` or earned income plus `plus`. Null: dependents get the basic amount. */
  dependentWorksheet: { min: number; plus: number } | null;
  /** Line 27d: the federal EIC times this rate (filers with a qualifying child). */
  eitcRate: number;
  /** DC EITC worksheet for filers without a qualifying child (Section C) and the investment income test (Section A 3d). */
  childless: { phaseInEnd: number; phaseInRate: number; max: number; phaseOutStart: number; phaseOutRate: number; limit: number; investmentLimit: number };
  /** Schedule H: maximum credit, federal AGI limit under 70 / 70 or older. */
  scheduleH: { max: number; agiLimit: number; agiLimit70: number };
  /** From 2025 interest on other states' bonds is added (Schedule I Calculation A line 7). */
  addOtherStateBondInterest: boolean;
  /** Line 11: income taxed on a DC franchise or fiduciary return is subtracted (ended for 2026). */
  franchiseIncomeSubtraction: boolean;
  /** From 2026 DC allows the federal tips, overtime, car loan interest and senior deductions (Schedule 1-A). */
  allowsSchedule1A: boolean;
  provisional: string[];
}

/** Calculation I / Tax Rate Schedule (2024 and 2025 booklets p. 20; 2026 D-40ES): one table for every status. */
export const DC_BRACKETS: { min: number; max: number; rate: number }[] = [
  { min: 0, max: 10000, rate: 0.04 },
  { min: 10000, max: 40000, rate: 0.06 },
  { min: 40000, max: 60000, rate: 0.065 },
  { min: 60000, max: 250000, rate: 0.085 },
  { min: 250000, max: 500000, rate: 0.0925 },
  { min: 500000, max: 1000000, rate: 0.0975 },
  { min: 1000000, max: Infinity, rate: 0.1075 },
];

// Childless EITC worksheet: 7.65% phase-in, 8.48% phase-out (both years' worksheets).
const CHILDLESS_RATES = { phaseInRate: 0.0765, phaseOutRate: 0.0848 };

export const DC_RULES: Partial<Record<TaxYear, DcYearRules>> = {
  2024: {
    sources: [BOOK_2024],
    // 2024 booklet p. 3 and p. 13: $14,600 / $21,900 / $29,200; additional $1,550 ($1,950 single or head of household)
    // if born before January 2, 1960, or blind; dependents: worksheet (larger of $1,300 or earned income + $450).
    standardDeduction: { single: 14600, hoh: 21900, joint: 29200 },
    additional: { married: 1550, unmarried: 1950, bornBeforeYear: 1960 },
    dependentWorksheet: { min: 1300, plus: 450 },
    eitcRate: 0.70, // D-40 line 27c: "X .70"
    // Childless worksheet: under $8,261 x 0.0765, else $632; phase-out from $22,566 to $30,019; investment income $11,600.
    childless: { ...CHILDLESS_RATES, phaseInEnd: 8261, max: 632, phaseOutStart: 22566, limit: 30019, investmentLimit: 11600 },
    scheduleH: { max: 1375, agiLimit: 63900, agiLimit70: 87100 }, // New for 2024, Schedule H
    addOtherStateBondInterest: false,
    franchiseIncomeSubtraction: true,
    allowsSchedule1A: false,
    provisional: [],
  },
  2025: {
    sources: [BOOK_2025],
    // 2025 booklet p. 4 and p. 13: DC's own amounts; additional $1,600 ($2,000 single, head of household or unmarried
    // dependent) if born before January 2, 1961, or blind; dependent filers $15,000.
    standardDeduction: { single: 15000, hoh: 22500, joint: 30000 },
    additional: { married: 1600, unmarried: 2000, bornBeforeYear: 1961 },
    dependentWorksheet: null,
    eitcRate: 1.00, // D-40 line 27c: "X 1.00"
    childless: { ...CHILDLESS_RATES, phaseInEnd: 8484, max: 649, phaseOutStart: 23288, limit: 30941, investmentLimit: 11950 },
    scheduleH: { max: 1425, agiLimit: 66000, agiLimit70: 90000 }, // New for 2025, Schedule H
    addOtherStateBondInterest: true,
    franchiseIncomeSubtraction: true,
    allowsSchedule1A: false,
    provisional: [],
  },
  2026: {
    sources: [NOTICE_2026, ES_2026, BOOK_2025],
    standardDeduction: { single: 15000, hoh: 22500, joint: 30000 }, // Oct. 1, 2026 notice
    additional: { married: 1650, unmarried: 2050, bornBeforeYear: 1962 }, // 2026 D-40ES worksheet line h
    dependentWorksheet: null,
    eitcRate: 0.85, // Oct. 1, 2026 notice: 85% for tax years 2026-2028
    childless: { ...CHILDLESS_RATES, phaseInEnd: 8484, max: 649, phaseOutStart: 23288, limit: 30941, investmentLimit: 11950 },
    scheduleH: { max: 1475, agiLimit: 67600, agiLimit70: 92100 }, // Oct. 1, 2026 notice
    addOtherStateBondInterest: true,
    franchiseIncomeSubtraction: false, // Oct. 1, 2026 notice: "Franchise Tax Income Exclusion" ends for 2026
    allowsSchedule1A: true, // Oct. 1, 2026 notice: tips, overtime, car loan interest, senior deduction
    provisional: [
      'The 2026 D-40 is not published yet: the standard deduction, EITC rate and Schedule H limits are from OTR\'s Oct. 1, 2026 notice and the additional standard deduction for age or blindness from the 2026 D-40ES; the childless EITC worksheet amounts, the dependent rules and the form lines are the 2025 ones, and the Schedule 1-A deductions DC allows from 2026 are subtracted on line 14 until the form shows their line.',
    ],
  },
};

/** The rate schedule (Calculation I). */
export function dcScheduleTax(taxable: number): number {
  if (taxable <= 0) return 0;
  return DC_BRACKETS.reduce((t, b) => t + (taxable > b.min ? (Math.min(taxable, b.max) - b.min) * b.rate : 0), 0);
}

/**
 * Line 20: the tax table to $99,999 ($50 rows; the schedule at the row midpoint rounded half up; $0 for $0-$49; $1 less
 * on every row from $60,000, as printed in the 2024 and 2025 booklets), Calculation I from $100,000.
 */
export function dcTax(taxable: number): number {
  const x = Math.max(0, Math.round(taxable));
  if (x >= 100000) return dollars(dcScheduleTax(x));
  if (x < 50) return 0;
  const lo = Math.floor(x / 50) * 50;
  return dollars(dcScheduleTax(lo + 25)) - (lo >= 60000 ? 1 : 0);
}

const STATUS_LABEL: Record<DcStatus, string> = {
  single: 'Single', joint: 'Married/registered domestic partners filing jointly', separate: 'Married/registered domestic partners filing separately',
  separate_same_return: 'Married/registered domestic partners filing separately on the same return', hoh: 'Head of household',
  qw: 'Qualifying widow(er) with dependent child', dependent: 'Dependent claimed by someone else',
};

/** The D-40 status: the federal one, a dependent filer's own status, or filing separately on the same return (a choice for a federal joint return). */
export function dcFilingStatus(status: FilingStatus, dependent: boolean, sameReturn: boolean): DcStatus {
  if (dependent) return 'dependent';
  if (status === 'married_joint') return sameReturn ? 'separate_same_return' : 'joint';
  if (status === 'married_separate') return 'separate';
  if (status === 'head_of_household') return 'hoh';
  if (status === 'qualifying_surviving_spouse') return 'qw';
  return 'single';
}

/** Basic standard deduction for the status (2024 dependents: the worksheet). */
export function dcBasicStandardDeduction(status: DcStatus, rules: DcYearRules, dependentEarned = 0): number {
  const s = rules.standardDeduction;
  if (status === 'hoh') return s.hoh;
  if (status === 'joint' || status === 'qw' || status === 'separate_same_return') return s.joint;
  if (status === 'dependent' && rules.dependentWorksheet) {
    return Math.min(s.single, Math.max(rules.dependentWorksheet.min, dollars(dependentEarned) + rules.dependentWorksheet.plus));
  }
  return s.single;
}

/** Calculation F: DC itemized deductions from federal Schedule A, with the 5% reduction over $200,000 ($100,000 separate). */
export function dcItemized(sa: Record<string, number>, dcAgi: number, separate: boolean): Record<string, number> {
  const F: Record<string, number> = {};
  F.a = dollars(pos(sa['17']));
  F.b = dollars(pos(sa['7']));
  F.c = F.a - F.b;
  F.d = dollars(pos(sa['5b']));
  F.e = dollars(pos(sa['6']));
  F.f = F.c + F.d + F.e;
  const threshold = separate ? 100000 : 200000;
  if (dcAgi <= threshold) { F.n = F.f; return F; }
  F.g = dollars(pos(sa['4']) + pos(sa['9']) + pos(sa['15']));
  F.h = F.f - F.g;
  F.i = dcAgi;
  F.j = threshold;
  F.k = F.i - F.j;
  F.l = dollars(F.k * 0.05);
  F.m = Math.max(0, F.h - F.l);
  F.n = F.g + F.m;
  return F;
}

/**
 * Calculation D (part-year residents): DC itemized deductions of the resident period, with the 5% reduction over
 * $200,000 ($100,000 separate). Line b ("portion of Line a that applies to the time you were a DC resident") and the
 * tax lines c, e, f and h are the Schedule A amounts times `share` (the days ratio unless the user gives the resident
 * part), since the federal return does not say when each expense was paid.
 */
export function dcPartYearItemized(sa: Record<string, number>, share: number, dcAgi: number, separate: boolean): Record<string, number> {
  const D: Record<string, number> = {};
  D.a = dollars(pos(sa['17']));
  D.b = dollars(D.a * share);
  D.c = Math.min(D.b, dollars(pos(sa['7']) * share));
  D.d = D.b - D.c;
  D.e = dollars(pos(sa['5b']) * share);
  D.f = dollars(pos(sa['6']) * share);
  D.g = D.d + D.e + D.f;
  const threshold = separate ? 100000 : 200000;
  if (dcAgi <= threshold) { D.o = D.g; return D; }
  D.h = dollars((pos(sa['4']) + pos(sa['9']) + pos(sa['15'])) * share);
  D.i = D.g - D.h;
  D.j = dcAgi;
  D.k = threshold;
  D.l = D.j - D.k;
  D.m = dollars(D.l * 0.05);
  D.n = Math.max(0, D.i - D.m);
  D.o = D.h + D.n;
  return D;
}

/** DC EITC worksheet for filers without a qualifying child, Section C (lines 1-8). */
export function dcChildlessEitc(earned: number, agi: number, rules: DcYearRules): Record<string, number> {
  const c = rules.childless;
  const W: Record<string, number> = {};
  W['1'] = dollars(Math.max(0, earned));
  W['3'] = dollars(agi);
  W['4'] = Math.max(W['1'], W['3']);
  if (W['1'] <= 0 || W['4'] > c.limit) { W['2'] = 0; W.credit = 0; return W; }
  W['2'] = W['1'] < c.phaseInEnd ? dollars(W['1'] * c.phaseInRate) : c.max;
  if (W['4'] < c.phaseOutStart) { W['5'] = W['2']; W.credit = W['5']; return W; }
  W['6'] = W['4'] - c.phaseOutStart;
  W['7'] = dollars(W['6'] * c.phaseOutRate);
  W['8'] = Math.max(0, W['2'] - W['7']);
  W.credit = W['8'];
  return W;
}

/**
 * Calculation J: each spouse's DC adjusted gross income less a share of the deduction, taxed separately. The deduction
 * may be split as the couple wishes (line f); the split that gives the lowest total is found among the points where
 * either spouse's taxable income meets a rate or table edge.
 */
export function dcSeparateSameReturn(agiYou: number, agiSpouse: number, deduction: number): { you: number; spouse: number; dedYou: number; taxYou: number; taxSpouse: number } {
  const edges = [0, 10000, 40000, 60000, 100000, 250000, 500000, 1000000];
  const cands = new Set<number>([0, deduction]);
  edges.forEach(e => { cands.add(agiYou - e); cands.add(deduction - (agiSpouse - e)); });
  let best = { you: 0, spouse: 0, dedYou: 0, taxYou: 0, taxSpouse: 0 };
  let bestTotal = Infinity;
  Array.from(cands).map(a => Math.min(deduction, Math.max(0, Math.round(a)))).sort((x, y) => x - y).forEach(a => {
    const you = Math.max(0, agiYou - a);
    const spouse = Math.max(0, agiSpouse - (deduction - a));
    const taxYou = dcTax(you);
    const taxSpouse = dcTax(spouse);
    if (taxYou + taxSpouse < bestTotal) { bestTotal = taxYou + taxSpouse; best = { you, spouse, dedYou: a, taxYou, taxSpouse }; }
  });
  return best;
}

/** Born before January 2 of `year`: 65 or older at the end of the tax year (Calculation G-1). */
function bornBefore(dateOfBirth: string | undefined, year: number): boolean {
  return !!dateOfBirth && dateOfBirth < `${year}-01-02`;
}

/** Age at the end of the tax year, or null when the date of birth is not given. */
function ageAt(dateOfBirth: string | undefined, year: number): number | null {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return null;
  return year - Number(dateOfBirth.slice(0, 4));
}

/**
 * WP-M1: what a part-year D-40 needs. The days of DC domicile over 365 (366), "standard rounding to four decimal places"
 * (2024 and 2025 booklets, Part-Year Instructions), prorates the standard deduction (Calculation C), the credits and the
 * additions and subtractions "not previously prorated".
 */
interface DcPartYear {
  info: PartYearInfo;
  ratio: number;
}

function computeDc(ctx: StateContext, rules: DcYearRules, py?: DcPartYear): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const filing = panelRows(ctx, 'dc-filing')[0] || {};
  const dependentFiler = !!input.taxpayer?.canBeClaimedAsDependent;
  const sameReturn = input.filingStatus === 'married_joint' && String(filing.status || '') === 'same_return';
  const status = dcFilingStatus(input.filingStatus, dependentFiler, sameReturn);
  const married = status === 'joint' || status === 'separate_same_return' || status === 'separate';
  const twoPeople = status === 'joint' || status === 'separate_same_return';
  const info = (w: 'taxpayer' | 'spouse') => (w === 'spouse' ? input.spouse : input.taxpayer) || {};
  const mods = panelRows(ctx, 'dc-modifications');
  const modSum = (kind: string) => dollars(mods.filter(r => String(r.kind) === kind).reduce((s, r) => s + pos(r.amount), 0));
  const modSpouse = (kind: string) => dollars(mods.filter(r => String(r.kind) === kind && r.owner === 'spouse').reduce((s, r) => s + pos(r.amount), 0));

  // ---- Lines 4-7: federal AGI, franchise tax deducted, Schedule I Calculation A.
  // Part-year: "Fill in if loss". Line 8 takes the nonresident period's income off this line, so it must not stop at zero.
  lines['4'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  lines['5'] = modSum('franchise_tax');
  // Calculation A line 7 (from 2025): interest on other states' and their localities' bonds (1099-INT box 8 less box
  // 13, 1099-DIV box 12), less the part from DC, U.S. territories, DC Water, WMATA and DCHFA bonds, which stays exempt.
  let muni = 0;
  if (rules.addOtherStateBondInterest) {
    sources.forEach(s => {
      if (s.type === '1099-INT') muni += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
      if (s.type === '1099-DIV') muni += pos(s.exemptInterestDividends);
    });
    muni = Math.max(0, dollars(muni) - modSum('dc_bond_interest'));
  }
  // Part-year: "Lines 2 - 7 below include only the amounts related to the time you resided in DC"; interest read from the
  // 1099s is prorated by the days ratio ("additions or subtractions amounts not previously prorated"). Line 1: "the
  // portion of adjustments (from Federal Form 1040 ...) that relate to the time you resided outside DC", added back
  // because line 8 takes out the whole of the nonresident period's income.
  if (py) muni = dollars(muni * py.ratio);
  lines['A-1'] = py ? dollars(num(py.info.lines['adj']?.federal) - num(py.info.lines['adj']?.resident)) : 0;
  lines['A-7-muni'] = muni;
  lines['A-7'] = muni + modSum('other_add');
  // Line 2: "Income distributions eligible for income averaging on your federal tax return (from federal Form 4972)."
  const addsLumpSum = addsFederalAmountBesideTyped(modSum('other_add'), filing.lumpSumInTypedAmount);
  lines['A-2'] = addsLumpSum ? dollars(lumpSumTotal(ctx, lumpSumOrdinaryAfterDeathBenefitExclusion, 'receivedAsResident')) : 0;
  if (addsLumpSum && lumpSumTotal(ctx, form => form.lines['6'] || 0, 'receivedAsResident') > 0) notes.push('Schedule I, Calculation A line 2 takes the part of your lump sum taxed with the 10-year option. The DC booklet does not say whether the capital gain part taxed at 20% belongs there too: ask the Office of Tax and Revenue, and enter it as another addition if it does.');
  lines['A-9'] = lines['A-1'] + lines['A-2'] + lines['A-7'];
  lines['6'] = lines['A-9'];
  lines['7'] = lines['4'] + lines['5'] + lines['6'];

  // ---- Lines 8-15: subtractions.
  const s1 = fed.schedule1Lines || {};
  // Line 8 (part-year): "For each type of income reported on your federal 1040 ... determine the amount you received when
  // you were domiciled in DC. Subtract that amount from your total income", leaving out unemployment benefits, which
  // line 13 subtracts in full. Lines 9 and 10 then subtract only the resident period's part of the refund and of Social
  // Security (the rest is already in line 8).
  const pyLine = (k: string) => (py ? py.info.lines[k] : undefined);
  lines['8'] = py ? dollars((num(pyLine('9')?.federal) - num(pyLine('9')?.resident)) - (num(pyLine('s1-7')?.federal) - num(pyLine('s1-7')?.resident))) : 0;
  lines['9'] = py ? dollars(Math.max(0, num(pyLine('s1-1')?.resident))) : dollars(pos(s1['1']));
  lines['10'] = py ? dollars(Math.min(pos(fed.socialSecurity?.taxable), Math.max(0, num(pyLine('6b')?.resident)))) : dollars(pos(fed.socialSecurity?.taxable));
  lines['11'] = rules.franchiseIncomeSubtraction ? modSum('franchise_income') : 0;
  if (!rules.franchiseIncomeSubtraction && modSum('franchise_income') > 0) notes.push('From 2026 income taxed on a DC franchise or fiduciary return is no longer subtracted on line 11; DC allows a nonrefundable credit for your share of the franchise tax paid instead (enter it as a Schedule U credit).');
  // Line 12: DC and federal government survivor benefits of an annuitant's survivor 62 or older by December 31.
  let survivor = 0;
  mods.filter(r => String(r.kind) === 'survivor').forEach(r => {
    const age = ageAt(info(r.owner === 'spouse' ? 'spouse' : 'taxpayer').dateOfBirth, year);
    if (age === null || age >= 62) survivor += pos(r.amount);
    if (age === null) notes.push('Line 12 survivor benefits are subtracted only by a survivor 62 or older at the end of the year: enter a date of birth to have this checked.');
  });
  lines['12'] = dollars(survivor);
  lines['13'] = dollars(pos(s1['7'])); // all unemployment compensation in federal AGI
  // Schedule I Calculation B.
  const B: Record<string, number> = {};
  let usInt = 0;
  sources.forEach(s => { if (s.type === '1099-INT') usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium)); });
  B['1'] = dollars(py ? dollars(usInt) * py.ratio : usInt) + modSum('us_obligation');
  // Line 6: DC College Savings Plan, up to $4,000 per account owner ($8,000 joint if each spouse is an owner). A one-amount
  // panel saved before this module is the couple's total, capped at $4,000 ($8,000 joint).
  const owners = (k: string, cap: number) => {
    const rows = mods.filter(r => String(r.kind) === k);
    const by = (w: string) => Math.min(cap, rows.filter(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === w).reduce((s, r) => s + pos(r.amount), 0));
    return dollars(by('taxpayer') + (twoPeople ? by('spouse') : 0));
  };
  const legacy529 = panelItems(ctx, 'dc-529-deduction').filter(p => !(p.rows && p.rows.length)).reduce((s, p) => s + pos(p.amount), 0);
  B['6'] = owners('529', 4000) + Math.min(twoPeople ? 8000 : 4000, dollars(legacy529));
  // Line 7a: up to $10,000 for a resident certified disabled by the Social Security Administration with household
  // adjusted gross income under $100,000 (line 7b).
  const dis = mods.filter(r => String(r.kind) === 'disability');
  const household = dis.reduce((m, r) => Math.max(m, pos(r.householdIncome)), 0);
  B['7a'] = household < 100000 ? dollars(dis.reduce((s, r) => s + Math.min(10000, pos(r.amount)), 0)) : 0;
  if (dis.length) B['7b'] = dollars(household);
  B['8'] = owners('teacher_materials', 500); // $500 per person
  B['9'] = owners('teacher_tuition', 1500); // $1,500 per person
  B['13'] = modSum('other_sub');
  // 2026: the federal Schedule 1-A deductions DC now allows (tips, overtime, car loan interest, senior deduction).
  const a1 = fed.additionalDeductionsCalc;
  B['1A'] = rules.allowsSchedule1A && a1 ? dollars((pos(a1.tipsDeduction) + pos(a1.overtimeDeduction) + pos(a1.carLoanInterestDeduction) + pos(a1.seniorDeduction)) * (py ? py.ratio : 1)) : 0;
  B['16'] = B['1'] + B['6'] + B['7a'] + B['8'] + B['9'] + B['13'] + B['1A'];
  lines['14'] = B['16'];
  lines['15'] = lines['8'] + lines['9'] + lines['10'] + lines['11'] + lines['12'] + lines['13'] + lines['14'];
  lines['16'] = lines['7'] - lines['15'];

  // ---- Lines 17-19: deduction. DC requires the same type as the federal return (D.C. Code 47-1803.04(b)).
  const fedItemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const spouseItemizes = status === 'separate' && !!filing.spouseItemizes;
  const itemize = fedItemized || spouseItemizes;
  let G: Record<string, number> = {};
  let F: Record<string, number> = {};
  const C: Record<string, number> = {};
  let D: Record<string, number> = {};
  if (itemize && py) {
    // Calculation D: the resident period's itemized deductions.
    D = dcPartYearItemized(fed.itemizedCalc.scheduleALines || {}, py.ratio, lines['16'], status === 'separate');
    lines['18'] = D.o;
    notes.push('Calculation D: DC allows only the itemized deductions paid while you were domiciled in DC (and, of state and local taxes, only the real estate and other taxes paid to DC). Your federal Schedule A amounts are prorated here by days of DC residence; replace them with the actual amounts on your D-40.');
  } else if (itemize) {
    F = dcItemized(fed.itemizedCalc.scheduleALines || {}, lines['16'], status === 'separate');
    lines['18'] = F.n;
    if (spouseItemizes && !fedItemized) notes.push('Your spouse itemizes on a separate return, so neither of you may take the DC standard deduction (D.C. Code 47-1803.04(b)).');
  } else {
    const earned = pos(fed.itemizedCalc.dependentEarnedIncome) || pos(fed.personIncome?.taxpayer?.earnedIncome);
    G.a = dcBasicStandardDeduction(status, rules, earned);
    G.b = bornBefore(info('taxpayer').dateOfBirth, rules.additional.bornBeforeYear) ? 1 : 0;
    G.c = info('taxpayer').blind ? 1 : 0;
    G.d = twoPeople && bornBefore(info('spouse').dateOfBirth, rules.additional.bornBeforeYear) ? 1 : 0;
    G.e = twoPeople && info('spouse').blind ? 1 : 0;
    // Married filing separately: the spouse's boxes count only if the spouse had no gross income, is not filing and
    // cannot be claimed as a dependent.
    if (status === 'separate' && filing.spouseNoIncome) {
      G.d = bornBefore(info('spouse').dateOfBirth, rules.additional.bornBeforeYear) ? 1 : 0;
      G.e = info('spouse').blind ? 1 : 0;
    }
    G.f = G.b + G.c + G.d + G.e;
    const unmarried = status === 'single' || status === 'hoh' || (status === 'dependent' && input.filingStatus !== 'married_separate' && input.filingStatus !== 'married_joint');
    G.g = G.f * (unmarried ? rules.additional.unmarried : rules.additional.married);
    G.h = G.a + G.g;
    lines['18'] = G.h;
    if (py) {
      // Calculation C: the standard deduction times the days in DC over 365 (366), four places.
      C.a = G.h;
      C.b = py.info.residentDays;
      C['c-x10000'] = Math.round(py.ratio * 10000);
      C.d = dollars(C.a * py.ratio);
      lines['18'] = C.d;
    }
  }
  lines['17'] = itemize ? 1 : 0; // 1 = itemized, 0 = standard
  lines['19'] = Math.max(0, lines['16'] - lines['18']);

  // ---- Line 20: tax (Calculation J for filing separately on the same return).
  const J: Record<string, number> = {};
  if (status === 'separate_same_return') {
    const spouseAgi = dollars(num(filing.spouseAgi));
    J['a-spouse'] = spouseAgi;
    J['a-you'] = lines['4'] - spouseAgi;
    J['b-spouse'] = Math.min(lines['5'] + lines['6'], dollars(pos(filing.spouseAdditions)) + modSpouse('franchise_tax') + modSpouse('other_add')
      + (addsLumpSum ? dollars(lumpSumTotal(ctx, lumpSumOrdinaryAfterDeathBenefitExclusion, 'receivedAsResident', 'spouse')) : 0));
    J['b-you'] = lines['5'] + lines['6'] - J['b-spouse'];
    J['d-spouse'] = Math.min(lines['15'], dollars(pos(filing.spouseSubtractions)));
    J['d-you'] = lines['15'] - J['d-spouse'];
    J['e-you'] = J['a-you'] + J['b-you'] - J['d-you'];
    J['e-spouse'] = J['a-spouse'] + J['b-spouse'] - J['d-spouse'];
    const best = dcSeparateSameReturn(J['e-you'], J['e-spouse'], lines['18']);
    J['f-you'] = best.dedYou;
    J['f-spouse'] = lines['18'] - best.dedYou;
    J['g-you'] = best.you;
    J['g-spouse'] = best.spouse;
    J['h-you'] = best.taxYou;
    J['h-spouse'] = best.taxSpouse;
    J.i = best.taxYou + best.taxSpouse;
    lines['20'] = J.i;
    if (!filing.spouseAgi) notes.push('Filing separately on the same return: enter your spouse\'s share of federal AGI, additions and subtractions (Calculation J); none was entered, so all income is figured as yours.');
    notes.push('Calculation J: the deduction is split between you and your spouse in the way that gives the lowest total tax (line f may be allocated as you wish).');
  } else {
    lines['20'] = dcTax(lines['19']);
  }

  // ---- Lines 21-26: nonrefundable credits, tax.
  const cr = panelRows(ctx, 'dc-credits')[0] || {};
  const f2441 = fed.creditsCalc.form2441 || {};
  const K: Record<string, number> = {};
  if (py && pos(f2441['9c']) > 0) {
    // Form D-2441 (part-year residents): the full-year credit (federal line 9c x .32) times expenses paid while a DC
    // resident over the year's expenses (federal Form 2441 line 3).
    K['1'] = dollars(pos(f2441['3']));
    const given = cr.careExpensesWhileResident !== undefined && cr.careExpensesWhileResident !== null && String(cr.careExpensesWhileResident) !== '';
    K['2'] = given ? Math.min(K['1'], dollars(pos(cr.careExpensesWhileResident))) : dollars(K['1'] * py.ratio);
    const k3 = given ? formRatio(K['2'], K['1'], 4) : py.ratio;
    K['3-x10000'] = Math.round(k3 * 10000);
    K['4'] = dollars(pos(f2441['9c']) * 0.32);
    K['5'] = dollars(K['4'] * k3);
    lines['21'] = K['5'];
    if (!given) notes.push('Form D-2441 line 2: enter the dependent care expenses you paid while a DC resident (DC credits panel). Until you do, the credit is prorated by days of DC residence.');
  } else {
    lines['21'] = dollars(pos(f2441['9c']) * 0.32);
  }
  // Schedule U Part 1a line 2 (WP-M2): Calculation K per state, for residents and part-year residents (income received
  // while a resident of DC). Limited to the tax left after the child care credit.
  const osc = dcCalculationK(ctx, { agi: lines['16'], tax: lines['20'], partYear: !!py });
  osc.notes.forEach(n => notes.push(n));
  lines['U-2'] = Math.min(dollars(osc.total), Math.max(0, lines['20'] - lines['21']));
  lines['U-other'] = dollars(pos(cr.nonrefundable));
  lines['22'] = lines['U-2'] + lines['U-other'];
  lines['23'] = lines['21'] + lines['22'];
  lines['24'] = Math.max(0, lines['20'] - lines['23']);
  lines['25'] = dollars(pos(cr.healthResponsibility));
  lines['26'] = lines['24'] + lines['25'];

  // ---- Line 27: DC EITC. With a qualifying child: the federal EIC times the year's rate. Without: the DC worksheet.
  const eic = fed.creditsCalc.eic;
  const fedEic = pos(fed.creditsCalc.eitc);
  const children = eic ? eic.childrenColumn : 0;
  lines['27a'] = fedEic > 0 ? children : 0;
  lines['27b'] = dollars(eic ? eic.earnedIncome : pos(fed.personIncome?.taxpayer?.earnedIncome) + pos(fed.personIncome?.spouse?.earnedIncome));
  lines['27c'] = 0; lines['27d'] = 0; lines['27e'] = 0;
  let W: Record<string, number> = {};
  if (status !== 'dependent') {
    if (fedEic > 0 && children > 0) {
      lines['27c'] = dollars(fedEic);
      lines['27d'] = dollars(fedEic * rules.eitcRate);
      // Part-year: "multiply by your credit ... amounts" the days ratio.
      if (py) { lines['27d-full'] = lines['27d']; lines['27d'] = dollars(lines['27d'] * py.ratio); }
    } else {
      // Section A when the federal credit was not allowed: age 25 to 64, investment income, no Schedule E.
      const fedQualified = fedEic > 0;
      const dobs = [info('taxpayer').dateOfBirth].concat(twoPeople ? [info('spouse').dateOfBirth] : []);
      const ages = dobs.map(d => ageAt(d, year)).filter((a): a is number => a !== null);
      const ageOk = ages.length === 0 || ages.some(a => a >= 25 && a < 65);
      const investment = eic ? eic.investmentIncome : 0;
      const rental = pos(fed.scheduleECalc?.grossRents) > 0;
      if (fedQualified || (ageOk && investment <= rules.childless.investmentLimit && !rental)) {
        W = dcChildlessEitc(lines['27b'], Math.max(0, lines['4']), rules);
        // Part-year: "you must prorate the credit attributable to the time of your DC residency" (worksheet lines 5 and 8;
        // booklet example: $649 x 0.1945 = $126).
        lines['27e'] = py ? dollars(W.credit * py.ratio) : W.credit;
        if (!fedQualified && ages.length === 0 && W.credit > 0) notes.push('DC EITC without a qualifying child: you (or your spouse) must be at least 25 and under 65 at the end of the year; enter dates of birth to have this checked.');
      }
    }
  }
  lines['27'] = lines['27d'] + lines['27e'];
  if (lines['27'] >= 1200) notes.push('A DC EITC of $1,200 or more may be received in 12 monthly payments instead of one (D-40 line 27 oval).');

  // ---- Line 28: Schedule H (the credit from the Schedule H worksheet), capped and tested against the income limit.
  const h = panelRows(ctx, 'dc-schedule-h')[0] || {};
  const legacyH = panelItems(ctx, 'dc-schedule-h').filter(p => !(p.rows && p.rows.length)).reduce((s, p) => s + pos(p.amount), 0);
  const hCredit = pos(h.credit) + legacyH;
  const old70 = [info('taxpayer').dateOfBirth].concat(twoPeople ? [info('spouse').dateOfBirth] : []).some(d => (ageAt(d, year) ?? 0) >= 70);
  const hLimit = old70 ? rules.scheduleH.agiLimit70 : rules.scheduleH.agiLimit;
  const hAgi = Math.max(0, lines['4']) + dollars(pos(h.otherHouseholdAgi));
  lines['28'] = hCredit > 0 && hAgi <= hLimit ? Math.min(rules.scheduleH.max, dollars(hCredit)) : 0;
  if (hCredit > 0 && hAgi > hLimit) notes.push(`Schedule H: the tax filing unit's federal AGI ($${hAgi.toLocaleString('en-US')}) is over $${hLimit.toLocaleString('en-US')}, so no property tax credit is allowed.`);
  if (hCredit > rules.scheduleH.max) notes.push(`Schedule H: the credit is limited to $${rules.scheduleH.max.toLocaleString('en-US')}.`);
  lines['29'] = dollars(pos(cr.refundable));
  lines['30'] = lines['27'] + lines['28'] + lines['29'];

  // ---- Lines 31-43: payments, tax due or refund.
  const wh = stateWithholding(ctx);
  lines['31'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '32', priorYearOverpayment: '32', extension: '33' });
  lines['32'] = dollars(paid.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines['33'] = dollars(paid.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  lines['36'] = lines['30'] + lines['31'] + lines['32'] + lines['33'];
  lines['37'] = Math.max(0, lines['26'] - lines['36']);
  lines['38'] = Math.max(0, lines['36'] - lines['26']);
  const pay = panelRows(ctx, 'dc-payments')[0] || {};
  let left = lines['38'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['39'] = take(pay.creditForward);
  lines['41'] = take(pay.contributions);
  lines['43'] = lines['38'] - lines['39'] - lines['41'];
  lines['42'] = lines['37'];

  // ---- Notes.
  const basic = dcBasicStandardDeduction(status === 'dependent' ? 'single' : status, rules);
  if (year >= 2025 && lines['4'] < basic && lines['31'] === 0 && lines['30'] === 0) notes.push(`A D-40 is required when gross income is at least the DC basic standard deduction ($${basic.toLocaleString('en-US')} for your status), even with no federal filing requirement.`);
  if (lines['25'] === 0) notes.push('Line 25: if anyone on the return lacked health coverage for any month, figure the shared responsibility payment on Schedule HSR and enter it (DC credits panel).');
  if (input.filingStatus === 'married_joint' && status === 'joint' && pos(fed.personIncome?.spouse?.earnedIncome) > 0 && pos(fed.personIncome?.taxpayer?.earnedIncome) > 0) notes.push('Both spouses have income: filing separately on the same return (Calculation J) may give a lower DC tax. Choose it in the DC filing panel.');
  if (py) {
    lines['PY-days'] = py.info.residentDays;
    lines['PY-ratio-x10000'] = Math.round(py.ratio * 10000);
    notes.push(`Part-year DC resident (${py.info.label}): ${py.info.residentDays} of ${py.info.yearDays} days, ratio ${py.ratio.toFixed(4)}. DC taxes the income you received while domiciled in DC; line 8 subtracts the rest.`);
    if (py.info.items.some(i => i.parts.some(p => p.how === 'days'))) notes.push('DC taxes income received while you were domiciled in DC. Income not assigned to a residency period is split by days of residence here: assign each item to the period in which you received it.');
    if (lines['U-other'] > 0 || lines['28'] > 0 || lines['29'] > 0) notes.push('Part-year residents prorate all credits by the time domiciled in DC: enter the Schedule U and Schedule H credits for your DC resident period (they are taken as entered).');
    if (lines['U-2'] > 0) notes.push("Calculation K for a part-year resident: line b is the income taxed by the other state that you received while domiciled in DC, and line a that state's tax in the same share; it is not prorated again by days (the app's reading).");
    if (modSum('529') + modSum('teacher_materials') + modSum('teacher_tuition') + modSum('disability') + modSum('other_sub') + modSum('other_add') + modSum('survivor') > 0) notes.push('Part-year: enter only the DC additions and subtractions of your DC resident period (for example college savings contributions made while you lived in DC); they are taken as entered.');
    if (num(py.info.lines['9']?.sourced) > 0) notes.push('Income from DC sources while you were a nonresident is not taxed on the D-40 (DC does not tax a nonresident\'s income; DC rental and business income over $12,000 gross goes on Form D-30, which this part-year return does not figure).');
  }
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refd = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('child_care', '21', 'Credit for child and dependent care expenses (32% of federal)', lines['21']),
    nonref('other_states', '22', 'Credit for income tax paid to other states (Schedule U line 2, Calculation K)', lines['U-2']),
    nonref('schedule_u', '22', 'Other nonrefundable credits (Schedule U Part 1a)', lines['U-other']),
    refd('eitc', '27', 'DC earned income tax credit', lines['27']),
    refd('property_tax', '28', 'Homeowner and renter property tax credit (Schedule H)', lines['28']),
    refd('schedule_u_refundable', '29', 'Refundable credits (Schedule U Part 1b: Keep Child Care Affordable, non-custodial parent EITC)', lines['29']),
  ].filter(c => c.amount > 0);
  const otherTaxes: StateLine[] = lines['25'] > 0 ? [{ line: '25', label: 'DC Health Care Shared Responsibility payment', amount: lines['25'] }] : [];
  const payments: StatePayment[] = [];
  if (lines['31'] > 0) payments.push({ id: 'withholding', line: '31', label: 'DC income tax withheld', amount: lines['31'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('4', 'Federal adjusted gross income'), step('5', 'Franchise tax deducted'), step('6', 'Other additions (Schedule I)'),
    ...(py ? [step('8', 'Income received while domiciled outside DC')] : []),
    step('15', 'Total subtractions'), step('16', 'DC adjusted gross income'),
    step('18', itemize ? (py ? 'DC itemized deductions (Calculation D)' : 'DC itemized deductions (Calculation F)') : (py ? 'Part-year standard deduction (Calculation C)' : 'Standard deduction')), step('19', 'DC taxable income'),
    step('20', status === 'separate_same_return' ? 'Tax (Calculation J)' : 'Tax'), step('21', 'Child and dependent care credit'),
    step('22', 'Schedule U nonrefundable credits'), step('24', 'Tax after nonrefundable credits'), step('25', 'Health care shared responsibility'),
    step('26', 'Total tax'), step('27', 'DC earned income tax credit'), step('28', 'Property tax credit'), step('29', 'Schedule U refundable credits'),
    step('36', 'Total payments and refundable credits'), step('37', 'Tax due'), step('43', 'Net refund'),
  ];

  const prefixed = (p: string, o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'D-40 line 4: federal adjusted gross income', amount: lines['4'] },
    stateIncome: lines['16'],
    deductions: lines['18'],
    exemptions: 0,
    taxableIncome: lines['19'],
    taxBeforeCredits: lines['20'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, prefixed('B', B), prefixed('C', C), prefixed('D', D), prefixed('F', F), prefixed('G', G), prefixed('J', J), prefixed('EITC', W), prefixed('D2441', K), osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    // WP-M2: what another state's credit reads: DC AGI and the tax after the nonrefundable credits other than Schedule U line 2.
    creditBase: { income: Math.max(0, lines['16']), tax: Math.max(0, lines['20'] - lines['21'] - lines['U-other']) },
  };
}

/** States whose wages a DC resident does not pay tax on (they exempt DC residents' wages): Calculation K leaves them out. */
export const DC_RECIPROCAL = ['MD', 'VA'];

/**
 * WP-M2: Schedule S Calculation K, Out-of-state individual income tax credit (2024 and 2025 D-40 booklets, p. 16 of
 * 2025; "a separate Calculation K must be completed for each state claimed"). Lines `CK-<ST>-a` to `CK-<ST>-g`: a the
 * other state's tax ("the total state tax liability shown on the state tax return", after its own credits; for a
 * part-year resident its share on line b income); b the income taxed by that state "without deductions/exemptions/
 * credits that is included in DC adjusted gross income and received while a resident of DC" (the income split, wages of
 * a Maryland or Virginia job left out, at most the income that state's return taxes); c DC AGI (line 16); d = b / c
 * (four places, `CK-<ST>-d-x10000`; the form gives no rounding); e line 20; f = e x d; g the lesser of a and f.
 * Nonresidents (D-40B) get none; a state that credits DC's tax on its nonresident return (Virginia) is skipped by
 * creditableReturns.
 */
export function dcCalculationK(ctx: StateContext, o: { agi: number; tax: number; partYear: boolean }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  let recip = false;
  for (const r of creditableReturns(ctx)) {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && DC_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recip = true; }
    const k: Record<string, number> = {};
    k['b'] = dollars(Math.max(0, Math.min(inc, base.income)));
    if (k['b'] <= 0) continue;
    k['a'] = dollars(o.partYear && base.income > k['b'] ? base.tax * k['b'] / base.income : base.tax);
    k['c'] = dollars(Math.max(0, o.agi));
    const d = k['c'] > 0 ? Math.min(1, Math.round((k['b'] / k['c']) * 10000 + 1e-9) / 10000) : 0;
    k['d-x10000'] = Math.round(d * 10000);
    k['e'] = dollars(Math.max(0, o.tax));
    k['f'] = dollars(k['e'] * d);
    k['g'] = Math.min(k['a'], k['f']);
    Object.entries(k).forEach(([key, v]) => { out.lines[`CK-${r.state}-${key}`] = v; });
    out.total += k['g'];
    out.credited.push({ fromState: r.state, sourceTaxPaid: k['a'], homeAttributableTax: k['f'], creditAllowed: k['g'] });
    out.notes.push(`Calculation K for ${r.state}: income taxed there ${k['b']} / DC AGI ${k['c']} = ${d.toFixed(4)} x DC tax ${k['e']} = ${k['f']}; ${r.state} tax ${k['a']}; credit ${k['g']}.`);
  }
  if (out.credited.length) out.notes.push('Calculation K takes the other state\'s tax and income from its return as figured here (its tax after its own credits, its income as its return defines it); the line d ratio is rounded to four places (the form gives no rounding).');
  if (recip) out.notes.push('Calculation K leaves out wages earned in Maryland or Virginia: they exempt a DC resident\'s wages (claim a refund of any tax withheld there).');
  return out;
}

/**
 * WP-M1: Form D-40 for a part-year resident (method 'prorated_deductions'), read 2026-12-03 in the 2024 and 2025 D-40
 * booklets (Part-Year Resident and Part-Year Instructions, Schedule S Calculations C and D, line 8, Schedule I
 * Calculation A line 1, the EITC worksheet's part-year lines and example) and the 2024 and 2025 Forms D-2441. Income
 * is the part received while domiciled in DC (line 8 subtracts the rest); the standard deduction and the credits are
 * prorated by days of DC domicile over 365 (366), four places.
 */
function computeDcPartYear(ctx: StateContext, rules: DcYearRules): StateComputation {
  const info = ctx.partYear!;
  return computeDc(ctx, rules, { info, ratio: formRatio(info.residentDays, info.yearDays, 4) });
}

/**
 * WP-M2 nonresident return. DC's individual income tax reaches only residents and statutory residents (2024 and 2025 D-40
 * booklets, "Who must file"; the Home Rule Act bars a tax on nonresidents' personal income, not re-read here):
 * a nonresident files Form D-40B, Nonresident Request for Refund, to get back DC tax withheld ('D40B'). DC rental and
 * business income of a nonresident is subject to the unincorporated business franchise tax (Form D-30) when gross
 * income is over $12,000: the old approximation is kept (net less a 30% salary allowance and the $5,000 exemption, at
 * 8.25%, minimum $250; DC.business_income.ubt).
 *
 * Form D-30 booklets 2024 and 2025 (otr.cfo.dc.gov 2025_D30_Book_Final_wLinks_02232026.pdf, 2024_D30_Book_121824.pdf),
 * read 2026-12-04: the unincorporated business franchise tax is 8.25% of DC taxable income (line 36), minimum $250
 * ($1,000 when DC gross receipts are over $1 million); the salary deduction for owners' services (line 32) is a
 * reasonable amount for services actually rendered, at most 30% of line 31; the exemption (line 33) is up to $5,000,
 * prorated for a business that ran part of the year; a business with gross income of $12,000 or less, or one where more
 * than 80% of gross income is from the owners' personal services and capital is not a material income-producing factor,
 * does not file. It is a franchise tax on the business, not DC's individual income tax. The return's credit base is set
 * explicitly to the D-30 net income and the D-30 tax: whether a home state credits the DC franchise tax is that state's
 * own rule (New York's IT-112-R instructions credit "income tax imposed" by the District of Columbia without naming it),
 * so the home state's credit keeps reading it, and the return says what it is.
 */
function computeDcNonresident(ctx: StateContext, rules: DcYearRules): StateComputation {
  void rules;
  const fed = ctx.federal;
  const lines: Record<string, number> = {};
  const notes: string[] = [];
  const rentalsHere = rentalPropertyAmounts(ctx.input, fed).filter(p => p.state === 'DC');
  const business = (ctx.input.otherIncome?.sources || []).filter(s => (s.state || '').toUpperCase().trim() === 'DC' && (s.type === '1099-NEC' || s.type === '1099-MISC' || s.type === '1099-K'));
  const bizGross = business.reduce((s, x) => s + pos(x.amount), 0);
  lines['W'] = dollars(ctx.documents.filter(d => d.kind === 'W-2').reduce((s, d) => s + pos(d.stateIncome), 0));
  lines['D30-gross'] = dollars(pos(rentalsHere.reduce((t, p) => t + p.grossRents, 0)) + bizGross);
  lines['D30-net'] = dollars(Math.max(0, rentalsHere.reduce((t, p) => t + p.allowableNet, 0)) + bizGross);
  lines['D30-salary'] = dollars(lines['D30-net'] * 0.30);
  lines['D30-exemption'] = 5000;
  lines['D30-taxable'] = Math.max(0, lines['D30-net'] - lines['D30-salary'] - lines['D30-exemption']);
  const raw = Math.round(lines['D30-taxable'] * 0.0825 * 100) / 100;
  const tax = lines['D30-gross'] > 12000 ? Math.max(250, raw) : 0;
  lines['D30-tax'] = tax;
  const wh = stateWithholding(ctx);
  lines['D40B'] = dollars(wh.amount);
  if (lines['W'] > 0) notes.push('DC does not tax a nonresident\'s wages: DC tax withheld is refunded on Form D-40B (Nonresident Request for Refund).');
  if (tax > 0) {
    notes.push('DC rental or business income over $12,000 gross: the unincorporated business franchise tax (Form D-30, a business tax, not the individual income tax) is an approximation here (net less a 30% salary allowance and the $5,000 exemption, at 8.25%, minimum $250); check it against Form D-30. Form D-30 allows the salary deduction only for services the owners actually rendered (at most 30%), prorates the exemption for a business that ran part of the year, sets the minimum at $1,000 when DC gross receipts are over $1 million, and does not apply when more than 80% of gross income is from your own personal services and capital is not a material income-producing factor.');
    notes.push('The D-30 tax is a franchise tax on the business, not DC income tax on you. The credit for tax paid to other states in your home state reads it as the tax paid to DC; check that your home state allows a credit for the DC unincorporated business franchise tax.');
  }
  if (ctx.input.otherIncome?.sources?.some(x => (x.state || '').toUpperCase().trim() === 'DC' && !['1099-NEC', '1099-MISC', '1099-K'].includes(x.type))) notes.push('DC does not tax a nonresident\'s interest, dividends or other non-business income.');
  const payments: StatePayment[] = wh.amount > 0 ? [{ id: 'withholding', label: 'DC income tax withheld', amount: wh.amount, sourceIds: wh.sourceIds }] : [];
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  return {
    filingStatus: 'nonresident',
    filingStatusLabel: 'Nonresident',
    startingPoint: { label: 'DC rental and business income (Form D-30)', amount: lines['D30-net'] },
    stateIncome: lines['D30-net'],
    deductions: lines['D30-salary'] + lines['D30-exemption'],
    exemptions: 0,
    taxableIncome: lines['D30-taxable'],
    taxBeforeCredits: tax,
    credits: [],
    otherTaxes: [],
    payments,
    lines,
    steps: [step('W', 'DC wages (not taxed for a nonresident)'), step('D30-gross', 'D-30 gross income'), step('D30-net', 'D-30 net income'),
      step('D30-salary', 'Salary allowance (30%)'), step('D30-exemption', 'Exemption'), step('D30-taxable', 'D-30 taxable income'), step('D30-tax', 'Unincorporated business franchise tax (Form D-30, 8.25%, minimum $250)')],
    notes,
    // DC imposes no individual income tax on a nonresident: what another state's credit can read is the D-30 franchise
    // tax on the business and the net income it is figured on.
    creditBase: { income: lines['D30-net'], tax },
  };
}

const OWNER: [string, string][] = [['taxpayer', 'You'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'dc-filing', section: 'adjustments', title: 'DC filing status and deduction facts',
    officialTitle: 'Form D-40 filing status • Schedule S Calculation J',
    shortExplanation: 'A married couple filing jointly federally may file separately on the same DC return (Calculation J): each spouse is taxed on their own DC income, which can lower the tax when both have income. Enter your spouse\'s share of the amounts.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'status', label: 'DC filing status (federal joint return)', kind: 'select', options: [['joint', 'Filing jointly'], ['same_return', 'Filing separately on the same return (Calculation J)']] },
      { key: 'spouseAgi', label: 'Calculation J: spouse\'s share of federal AGI', kind: 'signed' },
      lumpSumInTypedAmountField('the other DC additions you typed'),
      { key: 'spouseAdditions', label: 'Calculation J: spouse\'s share of DC additions', kind: 'money' },
      { key: 'spouseSubtractions', label: 'Calculation J: spouse\'s share of DC subtractions', kind: 'money' },
      { key: 'spouseItemizes', label: 'Married filing separately: my spouse itemizes', kind: 'check' },
      { key: 'spouseNoIncome', label: 'Married filing separately: my spouse had no gross income, is not filing and cannot be claimed as a dependent', kind: 'check' },
    ],
  },
  {
    key: 'dc-modifications', section: 'adjustments', title: 'DC additions and subtractions (Schedule I)',
    officialTitle: 'Form D-40 lines 5, 11, 12 • Schedule I Calculations A and B',
    shortExplanation: 'Taxable Social Security, state refunds, unemployment compensation and U.S. Treasury interest (1099-INT box 3) are subtracted for you; from 2025 other states\' bond interest (1099-INT box 8, 1099-DIV box 12) is added for you. Add one row per other item.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add item',
    fields: [
      { key: 'kind', label: 'Item', kind: 'select', options: [
        ['529', 'DC College Savings Plan contributions (up to $4,000 per account owner)'],
        ['dc_bond_interest', 'Part of box 8 / box 12 interest from DC, U.S. territory, DC Water, WMATA or DCHFA bonds (stays exempt)'],
        ['us_obligation', 'Other U.S. government interest in federal AGI (Calculation B line 1)'],
        ['disability', 'Disability income exclusion, certified by SSA (Calculation B line 7a, up to $10,000)'],
        ['teacher_materials', 'DC teacher classroom materials (up to $500 per person)'],
        ['teacher_tuition', 'DC teacher tuition and fees (up to $1,500 per person)'],
        ['survivor', 'DC or federal government survivor benefits, survivor 62 or older (line 12)'],
        ['franchise_income', 'Income taxed on a DC franchise or fiduciary return (line 11, through 2025)'],
        ['franchise_tax', 'Franchise tax deducted on a federal business return (line 5)'],
        ['other_add', 'Other additions (Calculation A: excluded QSBS gain, business interest limit, lump-sum distributions, ...)'],
        ['other_sub', 'Other subtractions (Calculation B: health-care professional loan repayment awards, poverty lawyer assistance, ...)'],
      ] },
      { key: 'owner', label: 'Whose', kind: 'select', options: OWNER },
      { key: 'amount', label: 'Amount', kind: 'money' },
      { key: 'householdIncome', label: 'Disability exclusion: household adjusted gross income (line 7b)', kind: 'money' },
    ],
  },
  {
    key: 'dc-529-deduction', section: 'adjustments', title: 'DC College Savings Plan deduction (earlier entries)',
    officialTitle: 'Schedule I Calculation B line 6',
    shortExplanation: 'Amounts entered here before DC had its own module. New contributions go in the DC additions and subtractions panel, one row per account owner.',
    ratingKey: 'adj-ira', size: 'sm',
  },
  {
    key: 'dc-schedule-h', section: 'credits', title: 'DC property tax credit (Schedule H)',
    officialTitle: 'Schedule H • Form D-40 line 28',
    shortExplanation: 'Refundable credit for DC homeowners and renters with federal AGI of the tax filing unit up to the year\'s limit. Enter the credit from the Schedule H worksheet; the maximum and the income limit are applied for you.',
    ratingKey: 'itemized-salt', size: 'sm',
    fields: [
      { key: 'credit', label: 'Property tax credit from the Schedule H worksheet', kind: 'money' },
      { key: 'otherHouseholdAgi', label: 'Federal AGI of other members of the tax filing unit not on this return', kind: 'money' },
    ],
  },
  {
    key: 'dc-credits', section: 'credits', title: 'DC other credits and taxes',
    officialTitle: 'Form D-40 lines 22, 25, 29 • Schedules U, ELC, N, HSR',
    shortExplanation: 'The child care credit (32% of federal) and the DC EITC are figured for you. Enter Schedule U credits, the Keep Child Care Affordable credit (Schedule ELC) and the health care shared responsibility payment (Schedule HSR) if anyone lacked coverage.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'nonrefundable', label: 'Line 22: other nonrefundable credits (Schedule U Part 1a, other than tax paid to other states)', kind: 'money' },
      { key: 'refundable', label: 'Line 29: refundable credits (Schedule U Part 1b: Schedule ELC, Schedule N)', kind: 'money' },
      { key: 'healthResponsibility', label: 'Line 25: health care shared responsibility payment (Schedule HSR)', kind: 'money' },
      { key: 'careExpensesWhileResident', label: 'Part-year residents (Form D-2441 line 2): dependent care expenses paid while a DC resident', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('DC'),
    title: 'DC estimated and other payments',
    officialTitle: 'Form D-40 lines 32, 33, 39, 41',
    fields: [
      ...(paymentsPanel('DC').fields || []),
      { key: 'creditForward', label: 'Part of the overpayment to apply to next year\'s estimated tax (line 39)', kind: 'money' },
      { key: 'contributions', label: 'Contributions from the overpayment (Schedule U Part II, line 41)', kind: 'money' },
    ],
  },
];

export const DC: StateModule<DcYearRules> = {
  code: 'DC',
  name: 'District of Columbia',
  forms: { resident: 'Form D-40', nonresident: 'Form D-40B / Form D-30' },
  years: DC_RULES,
  computeResident: computeDc,
  // WP-M2: no DC income tax for a nonresident (Form D-40B refund); the D-30 approximation on DC business and rental income.
  nonresident: { method: 'separate_schedule', form: 'Form D-40B (nonresident refund) / Form D-30', compute: computeDcNonresident },
  // WP-M2: Schedule S Calculation K on Schedule U line 2 (computeDc calls it). DC credits no nonresident: no reverse credit.
  otherStateCredit: { form: 'Schedule S Calculation K', compute: (ctx, _rules, home) => dcCalculationK(ctx, { agi: home.income, tax: home.tax, partYear: ctx.residency === 'part_year' }) },
  // WP-M1: Form D-40 for the period of DC domicile, deductions and credits prorated by days (computeDc's `py` branches).
  partYear: { method: 'prorated_deductions', form: 'Form D-40 (part-year resident)', compute: computeDcPartYear },
  treatmentOfFederalLossAmounts: {
    // D.C. Code 47-1803.02 and 47-1803.03(a)(14): the rules for a District loss are for businesses and corporations,
    // not individuals.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  // Maryland and Virginia list DC in their reciprocal agreements; DC taxes no nonresident's wages at all (see above).
  reciprocalWith: DC_RECIPROCAL,
  panels: PANELS,
};
