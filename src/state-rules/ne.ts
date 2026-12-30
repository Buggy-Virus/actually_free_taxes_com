/**
 * Nebraska (WP-S4): resident Form 1040N for tax years 2024, 2025 and 2026, line by line, with Schedule I (adjustments to
 * income), the Tax Calculation Schedule, Form 2441N (refundable child care credit) and the federal tax liability limit.
 *
 * Sources, read 2026-11-30 on revenue.nebraska.gov:
 * - 2024 and 2025 Nebraska Individual Income Tax Booklets (tax-forms/<year>/f_Individual_Income_Tax_Booklet.pdf):
 *   lines 1-63 and their instructions, the Nebraska Standard Deduction Chart, the Federal Tax Liability Worksheet
 *   (line 35 / 2024 line 33), the Nebraska Earned Income Worksheet, Schedule I and its instructions.
 * - 2024 and 2025 Tax Calculation Schedules (<year>_Tax_Calculation_Schedule.pdf) and Form 2441N (f_2441N.pdf).
 * - 2026: the final forms (tax-forms/2026/, "2026 Final Income Tax Forms" page for software developers; the same as the
 *   drafts dated 8/17/2026): 2026_tax_calculation_schedule.pdf (2.46%, 3.51%, 4.55%, 4.55%), Form 1040N (f_1040n.pdf:
 *   standard deduction 8,850 / 17,700 / 8,850 / 12,950, exemption credit $176, new line 52 adoption credit), Schedules
 *   (f_1040n_schs.pdf: Schedule I lines 13-14 and 47-48 for bonus depreciation and research expenses, line 25 Give to
 *   Enable) and Form 2441N (federal decimals .50 to .43). The 2026 booklet is not published: the standard deduction
 *   amounts for boxes checked on line 2a are the 2025 increments carried forward; see `provisional`.
 *
 * Nebraska starts from federal AGI (line 5), subtracts the Nebraska standard deduction or Nebraska itemized deductions
 * (federal itemized deductions less state and local income taxes), adds and subtracts the Schedule I adjustments, and
 * taxes the result on the Tax Calculation Schedule (electronic filers must use it; paper filers may use the tax table,
 * whose $100 rows can differ from the schedule by a dollar). The personal exemption credit and the other credits follow.
 * The 2024-2026 schedules are plain marginal rates: no recapture of the lower brackets at high income is printed.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form 1040N with Schedule III (computeNePartYear). The credit
 * for tax paid to another state (WP-M2) is Schedule II, full-year residents only (`neScheduleII`); a part-year resident
 * leaves resident-period income taxed by another state out of Schedule III line 1 instead. Left to other packages: the
 * underpayment penalty (Form 2210N) and the return itself (WP-O3). Nebraska has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, RulesOfStateNetOperatingLosses, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, creditableReturns, dollars, otherStateBase, sourcedWhileResident, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding, lumpSumFigure, federalAdjustedGrossIncomeOnForm } from './common.js';
import { CARRYFORWARD_YEARS_OF_LOSSES_BEFORE_2018, FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES, PART_OF_INCOME_DEDUCTIBLE_BY_LATER_LOSSES } from '../form172.js';
import { federalModifiedTaxableIncome, federalNetOperatingLossAddBack, federalNetOperatingLossDeduction } from './net-operating-loss.js';
import { areOwnLossesEntered, ownNetOperatingLossPanel, useOwnNetOperatingLosses } from './own-net-operating-losses.js';
import { formRatio } from './residency.js';

const FORMS = 'https://revenue.nebraska.gov/sites/default/files/doc/tax-forms';

type NeKey = 'single' | 'joint' | 'mfs' | 'hoh' | 'qss';
/** Tax Calculation Schedule column. */
type NeSchedule = 'single' | 'joint' | 'mfs' | 'hoh';

/** Form 1040N line numbers that move between years (credits, payments, bottom of the return). */
interface NeLineMap {
  exemption: string; otherState: string; elderly: string; childCareNonref: string; nonrefTotal: string; taxAfter: string;
  wh: string; whOther: string; whK1: string; ptet: string; estimated: string; childCareRef: string; eic: string; ptc: string;
  adoption?: string; paymentsTotal: string; penalty: string; totalTax: string; useTax: string; due: string; overpayment: string;
  applied: string; wildlife: string; refund: string;
  /** Typed nonrefundable and refundable credits: key -> line. */
  typedNonref: Record<string, string>; typedRef: Record<string, string>;
}

export interface NeYearRules extends StateYearRulesBase {
  /** Tax Calculation Schedule: rows of "over, base, rate" ("$<base> + <rate> of the excess over $<over>"). */
  schedule: Record<NeSchedule, { over: number; base: number; rate: number }[]>;
  /** Line 6 chart: the amount with no box checked and the amount added per box checked on line 2a, and the most boxes. */
  standardDeduction: Record<NeKey, { base: number; perBox: number; maxBoxes: number }>;
  /** Line 18: personal exemption credit per exemption. */
  exemptionCredit: number;
  /** Line 44 (2024 line 42): share of the federal EIC. */
  eicRate: number;
  /** Nebraska Earned Income Worksheet: earned income plus the net operating loss must be less, for 0, 1, 2, 3 or more children. */
  earnedIncomeWorksheetLimits: { joint: [number, number, number, number]; other: [number, number, number, number] };
  /** Schedule I: Nebraska College Savings Program and Enable contributions, per return (separate: half). */
  savingsCap: number;
  /** Child care: AGI limit for the refundable credit; 25% nonrefundable above it; Form 2441N decimals. */
  childCare: { agiLimit: number; nonrefRate: number; federalDecimal: { upTo: number; dec: number }[]; stateDecimal: { upTo: number; dec: number }[] };
  /** Line 16: share of federal tax on lump sums and early distributions. */
  otherTaxRate: number;
  /** Line 35 worksheet: the federal tax limit applies only when net Schedule I adjustments are under this. */
  federalLimitAdjustments: number;
  /** Line 58: state use tax rate. */
  useTaxRate: number;
  lines: NeLineMap;
  provisional: string[];
}

const sched = (rows: [number, number, number][]) => rows.map(([over, base, rate]) => ({ over, base, rate }));
// Tax Calculation Schedules (8-460-<year>).
const SCHED_2024: NeYearRules['schedule'] = {
  single: sched([[0, 0, 0.0246], [3900, 95.94, 0.0351], [23370, 779.34, 0.0501], [37670, 1495.77, 0.0584]]),
  joint: sched([[0, 0, 0.0246], [7790, 191.63, 0.0351], [46760, 1559.48, 0.0501], [75340, 2991.34, 0.0584]]),
  mfs: sched([[0, 0, 0.0246], [3900, 95.94, 0.0351], [23370, 779.34, 0.0501], [37670, 1495.77, 0.0584]]),
  hoh: sched([[0, 0, 0.0246], [7270, 178.84, 0.0351], [37400, 1236.41, 0.0501], [55850, 2160.75, 0.0584]]),
};
const SCHED_2025: NeYearRules['schedule'] = {
  single: sched([[0, 0, 0.0246], [4030, 99.14, 0.0351], [24120, 804.30, 0.0501], [38870, 1543.28, 0.0520]]),
  joint: sched([[0, 0, 0.0246], [8040, 197.78, 0.0351], [48250, 1609.15, 0.0501], [77730, 3086.10, 0.0520]]),
  mfs: sched([[0, 0, 0.0246], [4030, 99.14, 0.0351], [24120, 804.30, 0.0501], [38870, 1543.28, 0.0520]]),
  hoh: sched([[0, 0, 0.0246], [7510, 184.75, 0.0351], [38590, 1275.66, 0.0501], [57630, 2229.56, 0.0520]]),
};
// 2026 final schedule (unchanged from the draft of 8/17/2026).
const SCHED_2026: NeYearRules['schedule'] = {
  single: sched([[0, 0, 0.0246], [4130, 101.60, 0.0351], [24760, 825.71, 0.0455], [39900, 1514.58, 0.0455]]),
  joint: sched([[0, 0, 0.0246], [8250, 202.95, 0.0351], [49530, 1651.88, 0.0455], [79800, 3029.16, 0.0455]]),
  mfs: sched([[0, 0, 0.0246], [4130, 101.60, 0.0351], [24760, 825.71, 0.0455], [39900, 1514.58, 0.0455]]),
  hoh: sched([[0, 0, 0.0246], [7700, 189.42, 0.0351], [39620, 1309.81, 0.0455], [59160, 2198.88, 0.0455]]),
};

const STATE_DECIMAL = [[22000, 1.00], [23000, 0.90], [24000, 0.80], [25000, 0.70], [26000, 0.60], [27000, 0.50], [28000, 0.40], [29000, 0.30]].map(([upTo, dec]) => ({ upTo, dec }));
const fedDecimal = (start: number) => [15000, 17000, 19000, 21000, 23000, 25000, 27000, 29000].map((upTo, i) => ({ upTo, dec: Math.round((start - i * 0.01) * 100) / 100 }));

const TYPED_NONREF_2024: Record<string, string> = { cdaa: '21', f3800n: '22', nfc: '24', tanf: '25', blighted: '26', felons: '27', schoolReadiness: '28', childCareContrib: '29', opportunity: '30', chief: '31' };
const TYPED_NONREF_2025: Record<string, string> = { ...TYPED_NONREF_2024, familyCaregiver: '32', pregnancyHelp: '33' };
const TYPED_REF_2024: Record<string, string> = { f3800nRef: '39', beginningFarmer: '41', volunteer: '44', stillborn: '45', childCareParent: '46', schoolReadinessStaff: '47', reverseOsmosis: '48' };
const TYPED_REF_2025: Record<string, string> = { f3800nRef: '41', beginningFarmer: '43', volunteer: '46', stillborn: '47', childCareParent: '48', schoolReadinessStaff: '49', reverseOsmosis: '50', directSupport: '51' };

const LINES_2024: NeLineMap = {
  exemption: '18', otherState: '19', elderly: '20', childCareNonref: '23', nonrefTotal: '32', taxAfter: '33',
  wh: '34', whOther: '35', whK1: '36', ptet: '37', estimated: '38', childCareRef: '40', eic: '42', ptc: '43',
  paymentsTotal: '49', penalty: '50', totalTax: '51', useTax: '52', due: '53', overpayment: '54', applied: '55', wildlife: '56', refund: '57',
  typedNonref: TYPED_NONREF_2024, typedRef: TYPED_REF_2024,
};
const LINES_2025: NeLineMap = {
  exemption: '18', otherState: '19', elderly: '20', childCareNonref: '23', nonrefTotal: '34', taxAfter: '35',
  wh: '36', whOther: '37', whK1: '38', ptet: '39', estimated: '40', childCareRef: '42', eic: '44', ptc: '45',
  paymentsTotal: '53', penalty: '56', totalTax: '57', useTax: '58', due: '59', overpayment: '60', applied: '61', wildlife: '62', refund: '63',
  typedNonref: TYPED_NONREF_2025, typedRef: TYPED_REF_2025,
};
const LINES_2026: NeLineMap = {
  ...LINES_2025, adoption: '52', paymentsTotal: '54', penalty: '57', totalTax: '58', useTax: '59', due: '60', overpayment: '61', applied: '62', wildlife: '63', refund: '64',
};

const COMMON = {
  eicRate: 0.10, // line 44: "x .10 (10%)"
  savingsCap: 10000, // Schedule I: up to $10,000 ($5,000 married filing separately)
  otherTaxRate: 0.296, // line 16: "multiply line 16c by .296"
  federalLimitAdjustments: 5000, // Federal Tax Liability Worksheet line 1
  useTaxRate: 0.055, // line 58: "purchases x 5.5%"
};

export const NE_RULES: Partial<Record<TaxYear, NeYearRules>> = {
  2024: {
    sources: [`${FORMS}/2024/f_Individual_Income_Tax_Booklet.pdf`, `${FORMS}/2024/2024_Tax_Calculation_Schedule.pdf`, `${FORMS}/2024/f_1040N.pdf`, `${FORMS}/2024/f_2441N.pdf`],
    schedule: SCHED_2024,
    standardDeduction: { // Nebraska Standard Deduction Chart, 2024 booklet
      single: { base: 8350, perBox: 1950, maxBoxes: 2 }, joint: { base: 16700, perBox: 1600, maxBoxes: 4 },
      qss: { base: 16700, perBox: 1600, maxBoxes: 2 }, mfs: { base: 8350, perBox: 1600, maxBoxes: 4 }, hoh: { base: 12250, perBox: 1950, maxBoxes: 2 },
    },
    // Booklet, "Nebraska Earned Income Worksheet for Taxpayers Claiming a Net Operating Loss Deduction".
    earnedIncomeWorksheetLimits: { joint: [25511, 56004, 62688, 66819], other: [18591, 49084, 55768, 59899] },
    exemptionCredit: 166,
    childCare: { agiLimit: 29000, nonrefRate: 0.25, federalDecimal: fedDecimal(0.35), stateDecimal: STATE_DECIMAL },
    ...COMMON,
    lines: LINES_2024,
    provisional: [],
  },
  2025: {
    sources: [`${FORMS}/2025/f_Individual_Income_Tax_Booklet.pdf`, `${FORMS}/2025/2025_Tax_Calculation_Schedule.pdf`, `${FORMS}/2025/f_1040N.pdf`, `${FORMS}/2025/f_2441N.pdf`],
    schedule: SCHED_2025,
    standardDeduction: { // 2025 booklet chart
      single: { base: 8600, perBox: 2000, maxBoxes: 2 }, joint: { base: 17200, perBox: 1650, maxBoxes: 4 },
      qss: { base: 17200, perBox: 1650, maxBoxes: 2 }, mfs: { base: 8600, perBox: 1650, maxBoxes: 4 }, hoh: { base: 12600, perBox: 2000, maxBoxes: 2 },
    },
    earnedIncomeWorksheetLimits: { joint: [26214, 57554, 64430, 68675], other: [19104, 50434, 57310, 61555] },
    exemptionCredit: 171,
    childCare: { agiLimit: 29000, nonrefRate: 0.25, federalDecimal: fedDecimal(0.35), stateDecimal: STATE_DECIMAL },
    ...COMMON,
    lines: LINES_2025,
    provisional: [],
  },
  2026: {
    sources: [`${FORMS}/2026/2026_tax_calculation_schedule.pdf`, `${FORMS}/2026/f_1040n.pdf`, `${FORMS}/2026/f_1040n_schs.pdf`, `${FORMS}/2026/f_2441n.pdf`],
    schedule: SCHED_2026,
    standardDeduction: { // Form 1040N line 6 bases; the per-box amounts are the 2025 chart's (2026 chart not published)
      single: { base: 8850, perBox: 2000, maxBoxes: 2 }, joint: { base: 17700, perBox: 1650, maxBoxes: 4 },
      qss: { base: 17700, perBox: 1650, maxBoxes: 2 }, mfs: { base: 8850, perBox: 1650, maxBoxes: 4 }, hoh: { base: 12950, perBox: 2000, maxBoxes: 2 },
    },
    // The 2026 booklet is not published. In 2024 and 2025 the limits were the federal completed phase-out amounts, so these are
    // the federal ones of 2026 (Rev. Proc. 2025-32 sec. 4.06) (agent's reading, 2026-12-29).
    earnedIncomeWorksheetLimits: { joint: [26820, 58863, 65899, 70244], other: [19540, 51593, 58629, 62974] },
    exemptionCredit: 176,
    childCare: { agiLimit: 29000, nonrefRate: 0.25, federalDecimal: fedDecimal(0.50), stateDecimal: STATE_DECIMAL },
    ...COMMON,
    lines: LINES_2026,
    provisional: [
      'The 2026 Nebraska booklet is not yet published: the extra standard deduction for boxes checked on line 2a (65 or older, blind) uses the 2025 amounts.',
      'The limits of the 2026 Nebraska Earned Income Worksheet are not published either. The app uses the 2026 federal incomes at which the earned income credit ends, as Nebraska did in 2024 and 2025. They matter only when you deduct a loss from an earlier year.',
    ],
  },
};

/** Federal filing status on line 1 and the schedule column. */
export function neFilingStatus(status: FilingStatus): { code: string; label: string; key: NeKey; schedule: NeSchedule } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married, filing jointly', key: 'joint', schedule: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married, filing separately', key: 'mfs', schedule: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh', schedule: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss', schedule: 'joint' };
    default: return { code: '1', label: 'Single', key: 'single', schedule: 'single' };
  }
}

/** Line 15 from the Tax Calculation Schedule, rounded to whole dollars. */
export function neTax(taxable: number, schedule: NeSchedule, rules: NeYearRules): number {
  const x = Math.max(0, dollars(taxable));
  if (x <= 0) return 0;
  const rows = rules.schedule[schedule];
  let row = rows[0];
  for (const r of rows) if (x > r.over) row = r;
  return dollars(row.base + (x - row.over) * row.rate);
}

/** Line 6: Nebraska standard deduction from the chart for the number of boxes checked on line 2a. */
export function neStandardDeduction(key: NeKey, boxes: number, rules: NeYearRules): number {
  const c = rules.standardDeduction[key];
  return c.base + c.perBox * Math.min(c.maxBoxes, Math.max(0, boxes));
}

function computeNe(ctx: StateContext, rules: NeYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const L = rules.lines;
  const st = neFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const mfs = st.key === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const I: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'ne-facts')[0] || {};
  const typed = panelRows(ctx, 'ne-schedule-i');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));
  const credTyped = panelRows(ctx, 'ne-credits');
  const credSum = (key: string) => dollars(credTyped.filter(r => String(r.credit) === key).reduce((s, r) => s + pos(r.amount), 0));
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const claimable = (who: PersonRole) => !!person(who).canBeClaimedAsDependent;
  // 65 or older by the federal rule (born before January 2 of year - 64).
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const blind = (who: PersonRole) => !!person(who).blind;

  // ---- Lines 2a, 2b, 4: boxes, dependents, exemptions.
  // Spouse boxes count on a joint return, and on a separate return only when you can claim your spouse's exemption.
  const spouseBoxes = joint || (mfs && !!facts.spouseExemptionMfs);
  lines['2a'] = (is65('taxpayer') ? 1 : 0) + (blind('taxpayer') ? 1 : 0) + (spouseBoxes ? (is65('spouse') ? 1 : 0) + (blind('spouse') ? 1 : 0) : 0);
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['4a'] = claimable('taxpayer') ? 0 : 1;
  lines['4b'] = joint && !claimable('spouse') ? 1 : 0;
  lines['4c'] = dependents;
  lines['4'] = lines['4a'] + lines['4b'] + lines['4c'];

  // ---- Line 5: federal AGI.
  lines['5'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Lines 6-10: standard deduction or Nebraska itemized deductions.
  const chart = neStandardDeduction(st.key, lines['2a'], rules);
  const fedSd = pos(fed.itemizedCalc.standardDeduction);
  const dependentFiler = claimable('taxpayer') || (joint && claimable('spouse'));
  lines['6'] = dependentFiler ? Math.min(dollars(fedSd), chart) : chart;
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  if (itemized) {
    const sa = fed.itemizedCalc.scheduleALines || {};
    const salesTax = !!(ctx.input.itemizedDeductions as { salesTaxElection?: boolean } | undefined)?.salesTaxElection;
    lines['7'] = dollars(pos((fed.deductionLines || {})['12e'] ?? fed.itemizedCalc.totalItemized));
    lines['8'] = salesTax ? 0 : dollars(pos(sa['5a']));
    lines['9'] = Math.max(0, lines['7'] - lines['8']);
    lines['10'] = Math.max(lines['6'], lines['9']);
  } else {
    lines['10'] = lines['6'];
  }
  lines['11'] = lines['5'] - lines['10'];

  // ---- Schedule I, Part A: adjustments increasing federal AGI.
  I['1'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0) + pos(facts.otherExemptInterest));
  I['2'] = Math.min(I['1'], dollars(pos(facts.nebraskaBondInterest)));
  I['3'] = I['1'] - I['2'];
  I['nfc'] = credSum('nfc'); // Form NFC credit is also an addition (line 4)
  const increases = ['collegeRecapture', 'enableRecapture', 'federalNol', 'scorpLoss', 'ptet', 'relocationRecapture', 'bullionLoss', 'foodDonation', 'bonusDepreciationAddback', 'researchAddback', 'otherIncrease'];
  increases.forEach(k => { I[k] = typedSum(k); });
  // Line 7: "Enter the amount of the federal net operating loss carryforward deduction claimed on your federal return."
  I['federalNol'] = dollars(federalNetOperatingLossAddBack(ctx));
  I['increase'] = I['3'] + I['nfc'] + increases.reduce((s, k) => s + I[k], 0);
  lines['12'] = I['increase'];

  // ---- Schedule I, Part B: adjustments decreasing federal AGI.
  const savingsCap = mfs ? rules.savingsCap / 2 : rules.savingsCap;
  I['refund'] = dollars(pos(fed.recoveries?.scheduleLine1));
  I['usObligations'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + pos(facts.usObligationOther));
  I['ricDividends'] = dollars(pos(facts.usFundDividends));
  I['rrb'] = dollars(pos(facts.railroadRetirement));
  I['college'] = Math.min(savingsCap, dollars(pos(facts.nestContributions)));
  I['employerCollege'] = Math.min(savingsCap, dollars(pos(facts.employerNestContributions)));
  I['enable'] = Math.min(savingsCap, dollars(pos(facts.enableContributions)));
  // Social Security in federal AGI is subtracted in full from 2024 (Form 1040 line 6b).
  I['socialSecurity'] = dollars(pos(fed.socialSecurity?.taxable));
  // Military retirement (100%) and CSRS annuities: the taxable amounts of the 1099-Rs marked in the panel.
  const marks = panelRows(ctx, 'ne-retirement');
  const kindOf = (id: number) => String((marks.find(r => String(r.sourceId) === String(id)) || {}).kind || 'other');
  const retireSum = (kind: string) => dollars((fed.retirementDistributions || []).reduce((s, d) => s + (d.line !== 'none' && kindOf(d.id) === kind ? pos(d.taxable) : 0), 0));
  I['military'] = retireSum('military');
  I['csrs'] = retireSum('csrs');
  const typedDecreases = ['specialCapitalGains', 'giveToEnable', 'scorpIncome', 'nativeAmerican', 'claimOfRight', 'nebraskaNol', 'stateBonds', 'firefighter', 'healthPremiums',
    'teachInNebraska', 'medicalDebt', 'nationalGuard', 'relocationExclusion', 'bullionGain', 'bonusDepreciationDeduction', 'researchDeduction', 'otherDecrease'];
  typedDecreases.forEach(k => { I[k] = typedSum(k); });
  // The Nebraska net operating loss: from the losses by year, or as typed. Form NOL takes Nebraska modified taxable income
  // from the federal one with this year's Schedule I changes, except the two loss lines.
  const increasesWithoutLoss = I['increase'] - I['federalNol'];
  const decreasesWithoutLoss = ['refund', 'usObligations', 'ricDividends', 'rrb', 'college', 'employerCollege', 'enable', 'socialSecurity', 'military', 'csrs']
    .concat(typedDecreases.filter(k => k !== 'nebraskaNol')).reduce((s, k) => s + I[k], 0);
  const federalModifiedIncome = dollars(federalModifiedTaxableIncome(ctx));
  // Form NOL has no line for the special capital gains election, so it doesn't lower the income that uses a loss up.
  const decreasesOnFormNol = decreasesWithoutLoss - I['specialCapitalGains'];
  const taxableIncomeBeforeLoss: StateLine = {
    line: '14', label: 'Nebraska taxable income before the loss', amount: lines['11'] + lines['12'] - decreasesWithoutLoss,
    formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [
      { label: 'Federal AGI and increases', amount: lines['5'] + lines['12'], formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [{ label: 'Line 5', amount: lines['5'] }, { label: 'Line 12', amount: lines['12'] }] } },
      { label: 'Line 10 deduction', amount: lines['10'] }, { label: 'Other decreases on Schedule I', amount: decreasesWithoutLoss }] },
  };
  const modifiedTaxableIncome: StateLine = {
    line: '', label: 'Nebraska modified taxable income (Form NOL)', amount: federalModifiedIncome + increasesWithoutLoss - decreasesOnFormNol,
    formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [
      { label: 'Federal modified taxable income and increases', amount: federalModifiedIncome + increasesWithoutLoss, formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [{ label: 'Federal modified taxable income (Form 172)', amount: federalModifiedIncome }, { label: 'Increases on Schedule I, without the federal loss', amount: increasesWithoutLoss }] } },
      { label: 'Decreases on Schedule I that Form NOL lists', amount: decreasesOnFormNol }] },
  };
  const nebraskaLossesUsed = useOwnNetOperatingLosses(ctx, {
    nameOfFormLine: `Schedule I line ${lossLineOfScheduleI(ctx.year)}`,
    incomeBeforeLosses: taxableIncomeBeforeLoss,
    // The federal figure takes the larger federal standard deduction off, so it can be below Nebraska taxable income. The
    // larger of the two uses the loss up: a dollar deducted this year is never carried forward as well.
    incomeUsingUpLosses: {
      label: 'Nebraska income that uses losses up', amount: Math.max(modifiedTaxableIncome.amount, taxableIncomeBeforeLoss.amount),
      formulaOfAmount: { operationOnParts: 'max', partsOfFormula: [modifiedTaxableIncome, taxableIncomeBeforeLoss] },
    },
    // A nonresident or partial-year resident may subtract Nebraska source income instead.
    ...(ctx.residency === 'resident' ? {} : { otherIncomeUsingUpLosses: { label: 'Income from Nebraska sources, which uses losses up', amount: nebraskaSourceIncomeBeforeLoss(ctx, I['nfc']).incomeBeforeLoss } }),
  });
  I['nebraskaNol'] = nebraskaLossesUsed.lossDeducted;
  notes.push(...nebraskaLossesUsed.notesOfLosses);
  I['decrease'] = decreasesWithoutLoss + I['nebraskaNol'];
  lines['13'] = I['decrease'];

  // ---- Lines 14-17.
  lines['14'] = Math.max(0, lines['11'] + lines['12'] - lines['13']);
  lines['15'] = neTax(lines['14'], st.schedule, rules);
  const earlyDistTax = (fed.retirementDistributions || []).reduce((s, d) => s + pos(d.additionalTax), 0);
  lines['16a'] = dollars(lumpSumFigure(facts.lumpSumTax4972, fed, 'tax'));
  lines['16b'] = dollars(earlyDistTax);
  lines['16c'] = lines['16a'] + lines['16b'];
  lines['16'] = dollars(lines['16c'] * rules.otherTaxRate);
  lines['17'] = lines['15'] + lines['16'];

  // ---- Nonrefundable credits.
  const agi = lines['5'];
  const exemptionCredit = lines['4'] * rules.exemptionCredit;
  // Line 19: Schedule II, one per state, full-year residents only (a part-year or nonresident return uses Schedule III).
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? neScheduleII(ctx, rules, { tax: lines['17'], income: lines['5'] + lines['12'] - lines['13'] })
    : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  const sch3 = fed.creditsCalc.schedule3 || {};
  const elderly = dollars(pos(sch3['6d']));
  const fedCareCredit = pos(sch3['2']);
  const careNonref = agi > rules.childCare.agiLimit ? dollars(fedCareCredit * rules.childCare.nonrefRate) : 0;
  const nonrefCredits: { id: string; line: string; label: string; amount: number }[] = [
    { id: 'personal_exemption', line: L.exemption, label: `Personal exemption credit (${lines['4']} x $${rules.exemptionCredit})`, amount: exemptionCredit },
    { id: 'other_states', line: L.otherState, label: 'Credit for tax paid to another state (Schedule II)', amount: Math.min(dollars(osc.total), lines['17']) },
    { id: 'elderly_disabled', line: L.elderly, label: 'Credit for the elderly or disabled (federal Schedule R)', amount: elderly },
    { id: 'child_care_nonrefundable', line: L.childCareNonref, label: 'Child/dependent care nonrefundable credit (25% of the federal credit)', amount: careNonref },
  ];
  Object.entries(L.typedNonref).forEach(([key, line]) => {
    let amount = credSum(key);
    // Pregnancy Help Act credit: at most 50% of line 15.
    if (key === 'pregnancyHelp') amount = Math.min(amount, dollars(lines['15'] * 0.5));
    if (amount > 0) nonrefCredits.push({ id: key, line, label: `Nonrefundable credit (line ${line})`, amount });
  });
  nonrefCredits.sort((a, b) => Number(a.line) - Number(b.line));
  nonrefCredits.forEach(c => { lines[c.line] = (lines[c.line] || 0) + c.amount; });
  lines[L.nonrefTotal] = nonrefCredits.reduce((s, c) => s + c.amount, 0);
  const afterCredits = Math.max(0, lines['17'] - lines[L.nonrefTotal]);
  // Federal Tax Liability Worksheet: with net Schedule I adjustments under $5,000, line 35 is the smaller of the Nebraska
  // tax after credits and federal tax before credits (Form 1040 line 16, AMT, additional tax on retirement plans).
  const netAdjustments = lines['12'] - lines['13'];
  const fedTax = dollars(pos(fed.taxLines?.line16) + pos(fed.taxLines?.line17) + earlyDistTax);
  lines['W35-1'] = netAdjustments;
  lines['W35-3'] = fedTax;
  const federalLimited = netAdjustments < rules.federalLimitAdjustments && fedTax < afterCredits;
  lines[L.taxAfter] = federalLimited ? fedTax : afterCredits;
  lines['W35-box'] = federalLimited ? 1 : 0;
  const federalLimitCredit = afterCredits - lines[L.taxAfter];
  if (federalLimited) notes.push(`Nebraska tax is limited to your federal tax of $${fedTax} (Federal Tax Liability Worksheet; attach a copy of your federal return).`);

  // ---- Payments and refundable credits.
  const docs = ctx.documents;
  const wh = stateWithholding(ctx);
  lines[L.wh] = dollars(docs.filter(d => d.kind === 'W-2').reduce((s, d) => s + d.stateTaxWithheld, 0));
  lines[L.whOther] = dollars(docs.filter(d => d.kind !== 'W-2').reduce((s, d) => s + d.stateTaxWithheld, 0));
  lines[L.whK1] = credSum('k1nWithholding');
  lines[L.ptet] = credSum('ptetCredit');
  const other = paymentsFromPanel(ctx, { estimated: L.estimated, priorYearOverpayment: L.estimated, extension: L.estimated });
  lines[L.estimated] = dollars(other.reduce((s, p) => s + p.amount, 0));
  // Child care, refundable (federal AGI $29,000 or less): Form 2441N line 6 (the federal Form 2441 line 6 amount) x the
  // federal decimal x the state decimal.
  const f2441 = fed.creditsCalc.form2441 || {};
  if (agi <= rules.childCare.agiLimit && pos(f2441['6']) > 0) {
    lines['2441N-6'] = dollars(pos(f2441['6']));
    const fd = (rules.childCare.federalDecimal.find(r => agi <= r.upTo) as { dec: number }).dec;
    const sd = (rules.childCare.stateDecimal.find(r => agi <= r.upTo) as { dec: number }).dec;
    lines['2441N-8'] = Math.round(fd * 100);
    lines['2441N-9'] = Math.round(sd * 100);
    lines['2441N-10'] = dollars(lines['2441N-6'] * fd);
    lines['2441N-11'] = dollars(lines['2441N-10'] * sd);
    lines[L.childCareRef] = lines['2441N-11'];
  } else {
    lines[L.childCareRef] = 0;
  }
  // Earned income credit: 10% of the federal EIC. With a net operating loss deduction (Schedule 1 line 8a) the Nebraska
  // Earned Income Worksheet takes the whole credit away when earned income plus that deduction reaches the limit.
  const fedEic = dollars(pos(fed.creditsCalc.eitc));
  lines['98'] = fedEic;
  lines['97'] = fed.creditsCalc.eic ? fed.creditsCalc.eic.childrenColumn : 0;
  const federalLossDeduction = federalNetOperatingLossDeduction(fed);
  const earnedIncomeLimit = (joint ? rules.earnedIncomeWorksheetLimits.joint : rules.earnedIncomeWorksheetLimits.other)[Math.min(3, lines['97'])];
  lines['EIC-1'] = federalLossDeduction ? dollars(num(fed.creditsCalc.eic?.earnedIncome)) : 0;
  lines['EIC-2'] = dollars(federalLossDeduction);
  lines['EIC-3'] = lines['EIC-1'] + lines['EIC-2'];
  lines['EIC-limit'] = federalLossDeduction ? earnedIncomeLimit : 0;
  // Drafts saved before the worksheet was figured hold the filer's own answer; it counts while no loss is on line 8a.
  const isOverLimitByFiler = !federalLossDeduction && !!facts.eicNolDisqualified;
  const isOverEarnedIncomeLimit = isOverLimitByFiler || (federalLossDeduction > 0 && lines['EIC-3'] >= earnedIncomeLimit);
  lines[L.eic] = isOverEarnedIncomeLimit ? 0 : dollars(fedEic * rules.eicRate);
  const wholeDollarsText = (amountInDollars: number) => `$${amountInDollars.toLocaleString('en-US')}`;
  // A nonresident gets no earned income credit whatever the worksheet says.
  if (fedEic && ctx.residency !== 'nonresident') {
    if (isOverLimitByFiler) notes.push('There is no Nebraska earned income credit, because you checked the box for the Nebraska Earned Income Worksheet limit under "Nebraska facts". Enter your loss from earlier years on the federal return to have the worksheet figured, or clear the box if you have none.');
    else if (federalLossDeduction) notes.push(`Nebraska Earned Income Worksheet: earned income + federal net operating loss deduction = ${wholeDollarsText(lines['EIC-1'])} + ${wholeDollarsText(lines['EIC-2'])} = ${wholeDollarsText(lines['EIC-3'])}. ${isOverEarnedIncomeLimit ? `That is not less than ${wholeDollarsText(earnedIncomeLimit)}, so there is no Nebraska earned income credit.` : `That is less than ${wholeDollarsText(earnedIncomeLimit)}, so the loss does not take away the Nebraska earned income credit.`}`);
  }
  lines[L.ptc] = credSum('ptc');
  // 2026 line 52: 10% of the federal adoption credit (Schedule 3 line 6c, or the amount entered when it is figured elsewhere).
  if (L.adoption) lines[L.adoption] = dollars((pos(sch3['6c']) || pos(facts.federalAdoptionCredit)) * 0.10);
  const refundableCredits: { id: string; line: string; label: string; amount: number }[] = [
    { id: 'child_care_refundable', line: L.childCareRef, label: 'Child/dependent care refundable credit (Form 2441N)', amount: lines[L.childCareRef] },
    { id: 'eic', line: L.eic, label: 'Nebraska earned income credit (10% of the federal EIC)', amount: lines[L.eic] },
    { id: 'property_tax', line: L.ptc, label: 'Credit for community college property taxes (Form PTC)', amount: lines[L.ptc] },
  ];
  if (L.adoption) refundableCredits.push({ id: 'adoption', line: L.adoption, label: 'Adoption tax credit (10% of the federal credit)', amount: lines[L.adoption] });
  Object.entries(L.typedRef).forEach(([key, line]) => {
    const amount = credSum(key);
    lines[line] = amount;
    if (amount > 0) refundableCredits.push({ id: key, line, label: `Refundable credit (line ${line})`, amount });
  });
  lines[L.paymentsTotal] = lines[L.wh] + lines[L.whOther] + lines[L.whK1] + lines[L.ptet] + lines[L.estimated] + refundableCredits.reduce((s, c) => s + c.amount, 0);

  // ---- Use tax (line 58), bottom line.
  const ut = panelRows(ctx, 'ne-use-tax')[0] || {};
  lines['92'] = dollars(pos(ut.statePurchases) * rules.useTaxRate);
  lines['94'] = dollars(pos(ut.localPurchases) * pos(ut.localRate) / 100);
  lines[L.useTax] = lines['92'] + lines['94'];
  lines[L.penalty] = 0;
  lines[L.totalTax] = lines[L.taxAfter] + lines[L.penalty];
  const owed = lines[L.totalTax] + lines[L.useTax];
  lines[L.due] = Math.max(0, owed - lines[L.paymentsTotal]);
  lines[L.overpayment] = Math.max(0, lines[L.paymentsTotal] - owed);
  const pay = panelRows(ctx, 'ne-payments')[0] || {};
  let over = lines[L.overpayment];
  const take = (v: unknown) => { const x = Math.min(over, dollars(pos(v))); over -= x; return x; };
  lines[L.applied] = take(pay.applyToNextYear);
  lines[L.wildlife] = take(pay.wildlife);
  lines[L.refund] = lines[L.overpayment] - lines[L.applied] - lines[L.wildlife];
  if (lines[L.applied] + lines[L.wildlife] > 0) notes.push(`Of your $${lines[L.overpayment]} overpayment, $${lines[L.applied] + lines[L.wildlife]} is applied to next year's estimated tax or donated to the Wildlife Conservation Fund; $${lines[L.refund]} is refunded.`);
  if (lines['16'] > 0) notes.push('Line 16 is 29.6% of the federal tax on early distributions and lump sums.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = nonrefCredits.map(c => ({ ...c, refundable: false }));
  if (federalLimitCredit > 0) credits.push({ id: 'federal_tax_limit', line: L.taxAfter, label: 'Limit to federal tax liability (line 35 worksheet)', amount: federalLimitCredit, refundable: false });
  refundableCredits.filter(c => c.amount > 0).forEach(c => credits.push({ ...c, refundable: true }));
  const payments: StatePayment[] = [];
  if (wh.amount > 0) payments.push({ id: 'withholding', line: `${L.wh}-${L.whOther}`, label: 'Nebraska income tax withheld (W-2, W-2G, 1099)', amount: lines[L.wh] + lines[L.whOther], sourceIds: wh.sourceIds });
  if (lines[L.whK1] > 0) payments.push({ id: 'k1n_withholding', line: L.whK1, label: 'Withheld from Nebraska Schedules K-1N', amount: lines[L.whK1] });
  if (lines[L.ptet] > 0) payments.push({ id: 'ptet', line: L.ptet, label: 'Pass-through entity tax credit (Schedules K-1N)', amount: lines[L.ptet] });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: L.estimated }));
  const otherTaxes: StateLine[] = lines[L.useTax] > 0 ? [{ line: L.useTax, label: 'Nebraska and local use tax', amount: lines[L.useTax] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const earnedIncomeWorksheetSteps = ctx.residency === 'resident' ? neEarnedIncomeWorksheetSteps(lines, L.eic, rules.eicRate) : [];
  const steps: StateLine[] = [
    step('5', 'Federal adjusted gross income'), step('10', itemized ? 'Larger of the standard deduction and Nebraska itemized deductions' : 'Nebraska standard deduction'),
    step('12', 'Adjustments increasing federal AGI (Schedule I)'), ...nebraskaLossesUsed.stepsOfLosses, step('13', 'Adjustments decreasing federal AGI (Schedule I)'),
    step('14', 'Nebraska taxable income'), step('15', 'Nebraska income tax'), step('16', 'Nebraska other tax'),
    step(L.exemption, 'Personal exemption credit'), step(L.nonrefTotal, 'Total nonrefundable credits'), step(L.taxAfter, 'Nebraska tax after nonrefundable credits'),
    step(L.wh, 'Withheld (W-2)'), ...(earnedIncomeWorksheetSteps.length ? earnedIncomeWorksheetSteps : [step(L.eic, 'Earned income credit')]), step(L.paymentsTotal, 'Total payments and refundable credits'),
    step(L.useTax, 'Use tax'), step(L.due, 'Amount due'), step(L.overpayment, 'Overpayment'), step(L.refund, 'Refund'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form 1040N line 5: federal adjusted gross income', amount: lines['5'] },
    stateIncome: lines['5'] + lines['12'] - lines['13'],
    deductions: lines['10'],
    exemptions: 0,
    taxableIncome: lines['14'],
    taxBeforeCredits: lines['17'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, nebraskaLossesUsed.linesOfLosses, Object.fromEntries(Object.entries(I).map(([k, v]) => [`SchI-${k}`, v]))),
    steps, stepsOfOwnLosses: nebraskaLossesUsed.stepsOfLosses,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['5'] + lines['12'] - lines['13'], tax: Math.max(0, lines['17'] - lines[L.nonrefTotal] + num(lines[L.otherState])) },
  };
}

/**
 * Nebraska Schedule II, Credit for Tax Paid to Another State, for full-year residents (Form 1040N line 19; 2024, 2025
 * and 2026 forms, the same lines). Sources, read 2026-12-04 on revenue.nebraska.gov: the 2025 and 2024 Individual Income
 * Tax Booklets (Schedule II and its instructions, line 19) and the 2026 schedules (tax-forms/2026/f_1040n_schs.pdf).
 *
 * 1 total Nebraska tax (line 17); 2 the AGI derived from the other state, as on the return filed there (not income left
 * out of Nebraska AGI); 3 = 2 / (line 5 + line 12 - line 13), "to six decimal places, and then round to five"; 4 = 1 x 3;
 * 5 the tax due and paid to the other state (not withholding); 6 the least of 1, 4 and 5. The total cannot exceed the
 * Nebraska tax. No credit for a foreign country's tax.
 */
export function neScheduleII(ctx: StateContext, rules: NeYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency !== 'resident') return out;
  const W: Record<string, number> = {};
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const l2 = Math.max(0, dollars(Math.min(base.income > 0 ? base.income : Infinity, sourcedWhileResident(ctx, r)['11'] || 0)));
    if (l2 <= 0) return;
    const p = `II-${r.state}-`;
    const l1 = Math.max(0, dollars(home.tax));
    const den = dollars(home.income);
    const l3 = den > 0 ? formRatio(formRatio(l2, den, 6), 1, 5) : 1;
    const l4 = dollars(l1 * l3);
    const l5 = Math.max(0, dollars(base.tax));
    const l6 = Math.min(l1, l4, l5);
    Object.assign(W, { [`${p}1`]: l1, [`${p}2`]: l2, [`${p}3-x100000`]: Math.round(l3 * 100000), [`${p}4`]: l4, [`${p}5`]: l5, [`${p}6`]: l6 });
    out.total += l6;
    out.credited.push({ fromState: r.state, sourceTaxPaid: l5, homeAttributableTax: l4, creditAllowed: l6 });
  });
  if (!out.credited.length) return out;
  out.lines = W;
  out.notes.push('Schedule II (one per state): the least of your Nebraska tax, that tax times the AGI from the other state over your Nebraska AGI (line 5 + line 12 - line 13), and the other state\'s tax as this app figures that return (not the withholding). Attach a complete copy of each other state\'s return.');
  return out;
}

/**
 * Schedule III line 1 without the net operating loss: the income from Nebraska sources, with the Form NFC credit added
 * back and, for a partial-year resident, without the income of the resident period that another state taxed.
 */
function nebraskaSourceIncomeBeforeLoss(stateReturnContext: StateContext, financialInstitutionTaxCredit: number): { incomeBeforeLoss: number; taxedElsewhere: { state: string; amount: number }[] } {
  const incomeSplitOfReturn = stateReturnContext.residency === 'nonresident' ? stateReturnContext.nonresident : stateReturnContext.partYear;
  const taxedElsewhere = stateReturnContext.residency === 'nonresident' ? [] : creditableReturns(stateReturnContext).map(returnOfOtherState => {
    const incomeTaxedByOtherState = otherStateBase(returnOfOtherState).income;
    return { state: returnOfOtherState.state, amount: Math.max(0, dollars(Math.min(incomeTaxedByOtherState > 0 ? incomeTaxedByOtherState : Infinity, sourcedWhileResident(stateReturnContext, returnOfOtherState)['9'] || 0))) };
  }).filter(incomeOfOtherState => incomeOfOtherState.amount > 0);
  return { taxedElsewhere, incomeBeforeLoss: dollars(incomeSplitOfReturn?.lines['9']?.state || 0) + financialInstitutionTaxCredit - taxedElsewhere.reduce((sumSoFar, incomeOfOtherState) => sumSoFar + incomeOfOtherState.amount, 0) };
}

/** The line of Schedule I Part B that takes the Nebraska net operating loss, by form year. */
const lossLineOfScheduleI = (taxYearOfReturn: number): number => (taxYearOfReturn < 2025 ? 24 : taxYearOfReturn < 2026 ? 27 : 30);

/**
 * Nebraska Form NOL and its instructions (2024, 2025 and 2026 forms), Neb. Rev. Stat. 77-2716(2) and Reg-22-005. The
 * carryforward periods are the federal ones and the loss "must be applied in the same manner as the federal NOL", so the
 * federal 80% limit on losses of 2018 and later applies to Nebraska income.
 */
const RULES_OF_NEBRASKA_LOSSES: RulesOfStateNetOperatingLosses = {
  nameOfLoss: 'Nebraska net operating loss', nameOfLossForm: 'Nebraska Form NOL',
  explanationOnPanel: 'A business loss larger than that year\'s income, carried to this year. Nebraska counts its own amount of it, not the federal one. Add one row for each loss year.',
  questionsOnLossYear: {
    lossBeforeStateChanges: { label: 'Federal net operating loss of that year', title: 'Form NOL line 1, as a positive number: federal Form 172 (Form 1045 Schedule A in older years), with any excess business loss from Form 461. Without a federal loss there is no Nebraska loss.' },
    changesMakingLossLarger: { label: 'Nebraska changes that make the loss larger', title: 'The total of "Adjustments increasing the federal net operating loss" on Form NOL: what Nebraska Schedule I subtracted that year, such as U.S. bond interest, a state tax refund, Social Security, military retirement or college savings contributions.' },
    changesMakingLossSmaller: { label: 'Nebraska changes that make the loss smaller', title: 'The total of "Adjustments decreasing the federal net operating loss" on Form NOL: what Nebraska Schedule I added that year, such as interest on other states\' bonds, or an S corporation or LLC loss from outside Nebraska.' },
    lossFromStateSources: { label: 'Loss from Nebraska sources that year', title: 'Schedule III line 3 of that year\'s Form 1040N, when it was below zero, as a positive number. Your Nebraska loss is the smaller of the two.' },
  },
  lineForTypedAmount: { keyOfPanel: 'ne-schedule-i', keyOfLine: 'nebraskaNol' },
  furtherQuestionsAsked: ['lossYearReturnFiling', 'lossBeforeMarriage'],
  lastYearLossCounts: yearOfLoss => (yearOfLoss < FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES ? yearOfLoss + CARRYFORWARD_YEARS_OF_LOSSES_BEFORE_2018 : undefined),
  isLossLimitedByIncome: yearOfLoss => yearOfLoss >= FIRST_YEAR_OF_80_PERCENT_LIMIT_LOSSES,
  partOfIncomeDeductible: PART_OF_INCOME_DEDUCTIBLE_BY_LATER_LOSSES,
  sentenceOnFiling: 'Attach Nebraska Form NOL of each loss year you use to Form 1040N.',
};

/**
 * Part-year resident return (WP-M1): Form 1040N with Nebraska Schedule III (2024, 2025 and 2026 forms; the 2024 and 2025
 * booklets' Schedule III instructions and "Additional Schedule III Instructions"; Form 2441N line 12). Lines 1-14 of
 * Form 1040N are the full-year figures; Schedule III taxes line 14 as a resident would be taxed, subtracts the elderly,
 * child care and personal exemption credits, and multiplies by the ratio of Nebraska income (line 3) to total income
 * (Form 1040N line 5 + line 12 - line 13). The other tax, the earned income credit and the Form 2441N refundable child
 * care credit take the same ratio.
 */
function computeNePartYear(ctx: StateContext, rules: NeYearRules): StateComputation {
  // WP-M2: a nonresident files the same Schedule III with Nebraska-source income on line 1, no credits on line 6, no
  // earned income credit and no Form 2441N refundable credit (full-year and partial-year residents only).
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const fed = ctx.federal;
  const input = ctx.input;
  const full = computeNe(ctx, rules);
  const F = full.lines;
  const L = rules.lines;
  const lines: Record<string, number> = { ...F };
  const III: Record<string, number> = {};
  const notes = full.notes.filter(n => !n.startsWith('Nebraska tax is limited') && !n.startsWith('Of your $'));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };

  // ---- Line 1: income derived from Nebraska sources, "as they were stated on the federal return": all income of the
  // resident period plus Nebraska-source income of the nonresident period, and the Form NFC credit added back on
  // Schedule I ("included on line 1 of Nebraska Schedule III").
  // A partial-year resident includes the income earned while a Nebraska resident "that is not taxed by another state"
  // (booklet, Schedule III line 1): the resident-period income sourced to a state that taxed it is left out, at most the
  // income that state taxed.
  const { taxedElsewhere, incomeBeforeLoss } = nebraskaSourceIncomeBeforeLoss(ctx, num(F['SchI-nfc']));
  taxedElsewhere.forEach(x => { III[`1-less-${x.state}`] = x.amount; });
  // Line 1 also takes the "net operating loss carryforward": the Nebraska loss of Schedule I Part B.
  III['1-less-nebraskaNol'] = num(F['SchI-nebraskaNol']);
  III['1'] = incomeBeforeLoss - III['1-less-nebraskaNol'];
  // Denominator of line 4: Form 1040N line 5 + line 12 - line 13.
  III['4-den'] = F['5'] + F['12'] - F['13'];

  // ---- Line 2: adjustments as applied to Nebraska income (Additional Schedule III Instructions). Federal Schedule 1
  // Part II lines the federal return holds one by one take their own rule; the rest (educator, business expenses,
  // moving, early withdrawal penalty, alimony, other) are "directly related" items and take the line 1 share of total
  // income (the alimony rule).
  const sa = fed.schedule1Adjustments;
  let rest = dollars(num(col('adj').federal));
  const take = (v: number) => { const x = Math.min(Math.max(0, rest), dollars(pos(v))); rest -= x; return x; };
  const earnedShare = share('1z', 's1-3', 's1-6');
  const seShare = share('s1-3', 's1-6');
  const incomeShare = col('9').federal > 0 ? Math.min(1, Math.max(0, III['1'] / col('9').federal)) : py.dayShare;
  // "Nebraska AGI to federal AGI after Nebraska adjustments" (HSA, student loan interest, Archer MSA): read as line 1
  // over the line 4 denominator, before these adjustments (the ratio would otherwise depend on itself).
  const agiShare = III['4-den'] > 0 ? Math.min(1, Math.max(0, III['1'] / III['4-den'])) : py.dayShare;
  const iraDed = (sa?.ira?.persons || []).reduce((t, p) => t + pos(p?.deduction), 0);
  III['2-seRetirement'] = dollars(take(num(sa?.seRetirement?.deduction)) * seShare);
  III['2-ira'] = dollars(take(iraDed) * earnedShare);
  III['2-hsa'] = dollars(take(num(sa?.hsa?.deduction)) * agiShare);
  III['2-seTax'] = dollars(take(pos(fed.otherTaxesCalc?.selfEmploymentTax) / 2) * seShare);
  III['2-seHealth'] = dollars(take(pos(input.adjustments?.seHealthInsurance)) * seShare);
  III['2-studentLoan'] = dollars(take(num(sa?.studentLoanInterest)) * agiShare);
  III['2-other'] = dollars(Math.max(0, rest) * incomeShare);
  III['2'] = ['seRetirement', 'ira', 'hsa', 'seTax', 'seHealth', 'studentLoan', 'other'].reduce((t, k) => t + III[`2-${k}`], 0);
  III['3'] = III['1'] - III['2'];

  // ---- Line 4: "calculate to six decimal places, and round to five"; "cannot exceed 100%".
  const ratio = formRatio(formRatio(III['3'], III['4-den'], 6), 1, 5);
  III['4-x100000'] = Math.round(ratio * 100000);

  // ---- Lines 5-9: tax on Nebraska taxable income, less the partial-year credits and the personal exemption credit.
  III['5'] = F['14'];
  III['6a'] = F['15'];
  const fullCredit = (id: string) => (full.credits.find(c => c.id === id) || { amount: 0 }).amount;
  III['6b'] = nr ? 0 : fullCredit('elderly_disabled');
  III['6c'] = nr ? 0 : fullCredit('child_care_nonrefundable');
  III['6d'] = III['6b'] + III['6c'];
  III['6'] = Math.max(0, III['6a'] - III['6d']);
  III['7'] = F['4'] * rules.exemptionCredit;
  III['8'] = Math.max(0, III['6'] - III['7']);
  const unusedExemption = Math.max(0, III['7'] - III['6']);
  III['9'] = dollars(III['8'] * ratio);
  // ---- Line 10: other tax, 29.6% of the federal tax on lump sums and early distributions, less any unused exemption
  // credit, times the ratio.
  III['10a'] = F['16a'];
  III['10b'] = F['16b'];
  III['10c'] = F['16c'];
  III['10d'] = dollars(III['10c'] * rules.otherTaxRate);
  III['10e'] = Math.min(unusedExemption, III['10d']);
  III['10f'] = III['10d'] - III['10e'];
  III['10'] = dollars(III['10f'] * ratio);
  // ---- Lines 11-12: earned income credit, 10% of the federal EIC times the ratio.
  III['11a'] = F['97'];
  III['11b'] = F['98'];
  III['11'] = F[L.eic];
  III['12'] = nr ? 0 : dollars(III['11'] * ratio);

  // ---- Form 1040N lines 15-35. The exemption, elderly and child care credits were taken on Schedule III; the credit for
  // tax paid to another state is a resident's credit (Schedule II): partial-year residents use Schedule III instead.
  lines['15'] = III['9'];
  lines['16'] = III['10'];
  lines['17'] = lines['15'] + lines['16'];
  [L.exemption, L.otherState, L.elderly, L.childCareNonref].forEach(l => { lines[l] = 0; });
  const credTyped = panelRows(ctx, 'ne-credits');
  const credSum = (key: string) => dollars(credTyped.filter(r => String(r.credit) === key).reduce((s, r) => s + pos(r.amount), 0));
  const nonrefCredits: StateCredit[] = [];
  Object.entries(L.typedNonref).forEach(([key, line]) => {
    lines[line] = 0;
    let amount = credSum(key);
    if (key === 'pregnancyHelp') amount = Math.min(amount, dollars(lines['15'] * 0.5));
    if (amount > 0) nonrefCredits.push({ id: key, line, label: `Nonrefundable credit (line ${line})`, amount, refundable: false });
  });
  nonrefCredits.forEach(c => { const l = c.line as string; lines[l] = (lines[l] || 0) + c.amount; });
  lines[L.nonrefTotal] = nonrefCredits.reduce((s, c) => s + c.amount, 0);
  const afterCredits = Math.max(0, lines['17'] - lines[L.nonrefTotal]);
  // Federal Tax Liability Worksheet, as on the resident return.
  const fedTax = F['W35-3'];
  const federalLimited = F['W35-1'] < rules.federalLimitAdjustments && fedTax < afterCredits;
  lines[L.taxAfter] = federalLimited ? fedTax : afterCredits;
  lines['W35-box'] = federalLimited ? 1 : 0;
  if (federalLimited) notes.push(`Nebraska tax is limited to your federal tax of $${fedTax} (Federal Tax Liability Worksheet; attach a copy of your federal return).`);

  // ---- Payments: Form 2441N line 12 (line 11 times the ratio) and Schedule III line 12 replace the resident amounts.
  const oldRef = F[L.childCareRef] + F[L.eic];
  if (F['2441N-11']) lines['2441N-12'] = nr ? 0 : dollars(F['2441N-11'] * ratio);
  lines[L.childCareRef] = lines['2441N-12'] || 0;
  lines[L.eic] = III['12'];
  lines[L.paymentsTotal] = F[L.paymentsTotal] - oldRef + lines[L.childCareRef] + lines[L.eic];
  lines[L.totalTax] = lines[L.taxAfter] + lines[L.penalty];
  const owed = lines[L.totalTax] + lines[L.useTax];
  lines[L.due] = Math.max(0, owed - lines[L.paymentsTotal]);
  lines[L.overpayment] = Math.max(0, lines[L.paymentsTotal] - owed);
  const pay = panelRows(ctx, 'ne-payments')[0] || {};
  let over = lines[L.overpayment];
  const takeOver = (v: unknown) => { const x = Math.min(over, dollars(pos(v))); over -= x; return x; };
  lines[L.applied] = takeOver(pay.applyToNextYear);
  lines[L.wildlife] = takeOver(pay.wildlife);
  lines[L.refund] = lines[L.overpayment] - lines[L.applied] - lines[L.wildlife];
  if (lines[L.applied] + lines[L.wildlife] > 0) notes.push(`Of your $${lines[L.overpayment]} overpayment, $${lines[L.applied] + lines[L.wildlife]} is applied to next year's estimated tax or donated to the Wildlife Conservation Fund; $${lines[L.refund]} is refunded.`);

  if (nr) {
    notes.push(`Nonresident: Nebraska Schedule III taxes your Nebraska taxable income as a resident's, then multiplies the tax by ${(ratio * 100).toFixed(3)}% (line 3 Nebraska income over total income). Nonresidents must file Schedule III even if all income is from Nebraska.`);
    notes.push('Schedule III line 1 holds your income from Nebraska sources: only W-2 Nebraska wages, Nebraska rental property and items you assign to Nebraska are counted. Nonresidents get no credits on line 6 (elderly or disabled, child care), no Nebraska earned income credit and no Form 2441N refundable child care credit.');
    notes.push('Military pay of a nonresident servicemember stationed in Nebraska (Schedule I line 24) and the pay of a nonresident servicemember\'s spouse in Nebraska only in support of the servicemember are not Nebraska income: not separated here, so do not tag that pay to Nebraska.');
  } else {
    notes.push(`Part-year resident (${py.label}): Nebraska Schedule III taxes your Nebraska taxable income as a resident's, then multiplies the tax by ${(ratio * 100).toFixed(3)}% (line 3 Nebraska income over total income).`);
    notes.push('Schedule III line 1 holds all income of your Nebraska resident period and the Nebraska-source income of the rest of the year. Items are split by your entries or, failing those, by days of residence; the law counts income by when it was received, so assign each item to its period where the split differs.');
  }
  notes.push('Schedule III line 1 takes income "as stated on the federal return": Schedule I subtractions (U.S. obligation interest, Social Security, military retirement) are not taken out of line 1, only out of the total-income denominator. Check whether your software or the Department treats them otherwise.');
  if (III['2-other'] > 0) notes.push(`Schedule III line 2: $${III['2-other']} of other federal adjustments (educator, business, moving, penalty, alimony) is taken at the line 1 share of total income; the instructions allow most of them "only if directly related to Nebraska income". Adjust if yours differ.`);
  if (taxedElsewhere.length) notes.push(`Schedule III line 1 leaves out $${taxedElsewhere.reduce((t, x) => t + x.amount, 0)} earned while a Nebraska resident and taxed by ${taxedElsewhere.map(x => x.state).join(', ')} ("all income earned while a Nebraska resident that is not taxed by another state"): Schedule II, the credit for tax paid to another state, is for full-year residents only. The other state's tax is as this app figures that return.`);
  else if (!nr) notes.push('Credit for tax paid to another state: Schedule II is for full-year residents only; a partial-year resident leaves resident-period income taxed by another state out of Schedule III line 1.');
  if (input.filingStatus === 'married_joint') notes.push('Married filing jointly: if one spouse was a full-year Nebraska resident, a joint return must be a resident return (Schedule III cannot be used), or you may file separately.');
  if (L.adoption && lines[L.adoption]) notes.push('The 2026 adoption credit is shown at the full resident amount; the 2026 instructions on part-year residents are not yet published.');

  const credits: StateCredit[] = nonrefCredits.slice();
  const federalLimitCredit = afterCredits - lines[L.taxAfter];
  if (federalLimitCredit > 0) credits.push({ id: 'federal_tax_limit', line: L.taxAfter, label: 'Limit to federal tax liability (line 35 worksheet)', amount: federalLimitCredit, refundable: false });
  full.credits.filter(c => c.refundable && c.id !== 'child_care_refundable' && c.id !== 'eic').forEach(c => credits.push(c));
  if (lines[L.childCareRef] > 0) credits.push({ id: 'child_care_refundable', line: L.childCareRef, label: 'Child/dependent care refundable credit (Form 2441N line 12, times the Schedule III ratio)', amount: lines[L.childCareRef], refundable: true });
  if (lines[L.eic] > 0) credits.push({ id: 'eic', line: L.eic, label: 'Nebraska earned income credit (Schedule III line 12)', amount: lines[L.eic], refundable: true });

  Object.entries(III).forEach(([k, v]) => { lines[`III-${k}`] = v; });
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('5', 'Federal adjusted gross income'), step('10', 'Nebraska standard or itemized deduction'),
    step('12', 'Adjustments increasing federal AGI (Schedule I)'), ...(full.stepsOfOwnLosses || []), step('13', 'Adjustments decreasing federal AGI (Schedule I)'),
    step('14', 'Nebraska taxable income'), step('III-1', 'Schedule III line 1: income derived from Nebraska sources'),
    step('III-2', 'Schedule III line 2: adjustments applied to Nebraska income'), step('III-3', 'Schedule III line 3: Nebraska adjusted gross income'),
    step('III-4-x100000', 'Schedule III line 4: ratio (x 100,000)'), step('III-6', 'Schedule III line 6: tax less elderly and child care credits'),
    step('III-7', 'Schedule III line 7: personal exemption credit'), step('15', 'Nebraska income tax (Schedule III line 9)'),
    step('16', 'Nebraska other tax (Schedule III line 10)'), step(L.nonrefTotal, 'Total nonrefundable credits'), step(L.taxAfter, 'Nebraska tax after nonrefundable credits'),
    step(L.wh, 'Withheld (W-2)'), ...(nr ? [] : neEarnedIncomeWorksheetSteps(lines, 'III-11', rules.eicRate)), step(L.eic, 'Earned income credit (Schedule III line 12)'), step(L.paymentsTotal, 'Total payments and refundable credits'),
    step(L.useTax, 'Use tax'), step(L.due, 'Amount due'), step(L.overpayment, 'Overpayment'), step(L.refund, 'Refund'),
  ];

  return {
    ...full,
    stateIncome: III['3'],
    taxBeforeCredits: lines['17'],
    credits,
    lines,
    steps,
    notes,
    creditedStates: undefined,
    creditBase: { income: III['3'], tax: lines[L.taxAfter] },
  };
}

/** The Nebraska Earned Income Worksheet on the screen, for a return with a federal loss from an earlier year and a federal credit. */
function neEarnedIncomeWorksheetSteps(linesOfNebraskaReturn: Record<string, number>, earnedIncomeCreditLine: string, earnedIncomeCreditRate: number): StateLine[] {
  if (!linesOfNebraskaReturn['EIC-2'] || !linesOfNebraskaReturn['98']) return [];
  const isUnderLimit = linesOfNebraskaReturn['EIC-3'] < linesOfNebraskaReturn['EIC-limit'];
  return [
    {
      line: '', label: 'Earned Income Worksheet line 3', amount: linesOfNebraskaReturn['EIC-3'],
      formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [{ label: 'Earned income', amount: linesOfNebraskaReturn['EIC-1'] }, { label: 'Federal net operating loss deduction', amount: linesOfNebraskaReturn['EIC-2'] }] },
    },
    {
      line: '', label: 'Room under the worksheet limit (no Nebraska credit unless above zero)', amount: linesOfNebraskaReturn['EIC-limit'] - linesOfNebraskaReturn['EIC-3'],
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [{ label: 'Limit for your children and filing status', amount: linesOfNebraskaReturn['EIC-limit'] }, { label: 'Earned Income Worksheet line 3', amount: linesOfNebraskaReturn['EIC-3'] }] },
    },
    isUnderLimit
      ? {
        line: earnedIncomeCreditLine, label: 'Earned income credit', amount: dollars(linesOfNebraskaReturn['98'] * earnedIncomeCreditRate),
        formulaOfAmount: { operationOnParts: 'mul', partsOfFormula: [{ label: 'Federal earned income credit', amount: linesOfNebraskaReturn['98'] }, { label: 'Nebraska rate', amount: earnedIncomeCreditRate, isRate: true }] },
      }
      : { line: earnedIncomeCreditLine, label: 'Earned income credit (none: the worksheet limit is reached)', amount: 0 },
  ];
}

const SCHEDULE_I_TYPED: [string, string][] = [
  ['collegeRecapture', 'Increase: Nebraska College Savings Program recapture'], ['enableRecapture', 'Increase: Nebraska Enable plan recapture'],
  ['federalNol', 'Increase: federal net operating loss deduction'], ['scorpLoss', 'Increase: S corporation or LLC non-Nebraska loss'],
  ['ptet', 'Increase: Nebraska PTET deducted under IRC 164 (Schedules K-1N)'], ['relocationRecapture', 'Increase: Relocation Incentive Act recapture (2025 on)'],
  ['bullionLoss', 'Increase: loss on gold or silver bullion (2025 on)'], ['foodDonation', 'Increase: food donation deducted federally (2025 on)'],
  ['bonusDepreciationAddback', 'Increase: federal deduction for qualified property / improvement property (2026)'], ['researchAddback', 'Increase: federal deduction for research or experimental expenditures (2026)'],
  ['otherIncrease', 'Increase: other'],
  ['specialCapitalGains', 'Decrease: special capital gains / extraordinary dividend (Form 4797N)'], ['scorpIncome', 'Decrease: S corporation and LLC non-Nebraska income'],
  ['nativeAmerican', 'Decrease: income of a Native American Indian earned in Indian country'], ['claimOfRight', 'Decrease: claim of right repayment'],
  ['nebraskaNol', 'Decrease: Nebraska net operating loss, as one amount (not with the losses by year)'], ['stateBonds', 'Decrease: Nebraska agricultural revenue, NIFA, Build America and Highway bond interest'],
  ['firefighter', 'Decrease: Firefighter Cancer Benefits Act benefits'], ['healthPremiums', 'Decrease: health premiums of retired law enforcement officers and firefighters'],
  ['teachInNebraska', 'Decrease: Teach in Nebraska Today Act loan repayment (2024)'], ['medicalDebt', 'Decrease: medical debt discharged under the Medical Debt Relief Act and contributions to its fund'],
  ['nationalGuard', 'Decrease: Nebraska National Guard income exclusion (2025 on)'], ['relocationExclusion', 'Decrease: Relocation Incentive Act wage exclusion (2025 on)'],
  ['bullionGain', 'Decrease: gain on gold or silver bullion (2025 on)'], ['giveToEnable', 'Decrease: Give to Enable Support Program contributions (2026)'],
  ['bonusDepreciationDeduction', 'Decrease: Nebraska deduction for qualified property / improvement property (2026)'], ['researchDeduction', 'Decrease: Nebraska deduction for research or experimental expenditures (2026)'],
  ['otherDecrease', 'Decrease: other (Segal AmeriCorps award, foreign dividends, ...)'],
];
const CREDITS_TYPED: [string, string][] = [
  ['cdaa', 'Community Development Assistance Act credit (Form CDN)'], ['f3800n', 'Form 3800N nonrefundable credit'],
  ['nfc', 'Credit for financial institution tax (Form NFC; also added on Schedule I)'], ['tanf', 'Employer\'s credit for TANF recipients'],
  ['blighted', 'Extremely blighted area credit (Form 1040N-EB)'], ['felons', 'Employer credit for employing convicted felons (ETC-A)'],
  ['schoolReadiness', 'School Readiness Tax Credit for providers'], ['childCareContrib', 'Child Care Tax Credit for contributors'],
  ['opportunity', 'Opportunity Scholarships Act credit carryforward'], ['chief', 'CHIEF credit'], ['familyCaregiver', 'Family Caregiver Tax Credit (2025 on)'],
  ['pregnancyHelp', 'Pregnancy Help Act credit (2025 on)'], ['k1nWithholding', 'Nebraska tax withheld on Schedules K-1N'], ['ptetCredit', 'Pass-through entity tax credit (Schedules K-1N)'],
  ['f3800nRef', 'Form 3800N refundable credit'], ['beginningFarmer', 'Beginning Farmer credit (Form 1099 BFC)'], ['ptc', 'Credit for community college property taxes (Form PTC)'],
  ['volunteer', 'Volunteer Emergency Responders credit'], ['stillborn', 'Stillborn child tax credit'], ['childCareParent', 'Child Care Tax Credit for parent (Form 7203)'],
  ['schoolReadinessStaff', 'School Readiness Tax Credit for staff'], ['reverseOsmosis', 'Reverse Osmosis System Tax Credit'], ['directSupport', 'Direct Support Professional Tax Credit (2025 on)'],
];

const PANELS: StatePanelDef[] = [
  ownNetOperatingLossPanel('NE', RULES_OF_NEBRASKA_LOSSES),
  {
    key: 'ne-retirement', section: 'adjustments', title: 'Nebraska retirement exclusions (Schedule I)',
    officialTitle: 'Schedule I: military retirement benefits and Civil Service Retirement annuities',
    shortExplanation: 'Military retirement benefits and CSRS annuities (not FERS) included in federal AGI are subtracted in full; Social Security is subtracted for you. Mark each 1099-R that qualifies.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['other', 'Other pension or IRA (taxable)'], ['military', 'Military retirement (uniformed services)'], ['csrs', 'Civil Service Retirement System annuity (CSRS)']] },
    ],
  },
  {
    key: 'ne-facts', section: 'adjustments', title: 'Nebraska facts',
    officialTitle: 'Schedule I lines for interest, savings plans and railroad retirement; Form 1040N lines 2a, 16',
    shortExplanation: 'Facts the federal return does not hold. Tax-exempt interest on your 1099s (box 8, box 12) is added for you and U.S. Treasury interest (1099-INT box 3) is subtracted for you.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'nebraskaBondInterest', label: 'Part of that tax-exempt interest from Nebraska state and local bonds', kind: 'money' },
      { key: 'otherExemptInterest', label: 'Other state and local bond interest exempt federally, not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. government obligation interest in AGI', kind: 'money' },
      { key: 'usFundDividends', label: 'Mutual fund dividends from U.S. government obligations (the fund\'s percentage)', kind: 'money' },
      { key: 'railroadRetirement', label: 'Railroad Retirement Board benefits in federal AGI', kind: 'money' },
      { key: 'nestContributions', label: 'Contributions to Nebraska College Savings Program (NEST) accounts', kind: 'money' },
      { key: 'employerNestContributions', label: 'Employer contributions to your NEST account included in AGI', kind: 'money' },
      { key: 'enableContributions', label: 'Contributions to Nebraska Enable (ABLE) accounts', kind: 'money' },
      { key: 'lumpSumTax4972', label: 'Line 16a: federal tax on lump-sum distributions (Form 4972; blank: from the federal form)', kind: 'money' },
      { key: 'eicNolDisqualified', label: 'Only when no loss from an earlier year is on your federal return: earned income plus a federal loss carryforward is over the Nebraska Earned Income Worksheet limit', kind: 'check' },
      { key: 'spouseExemptionMfs', label: 'Married filing separately: you can claim a personal exemption for your spouse (spouse boxes on line 2a count)', kind: 'check' },
      { key: 'federalAdoptionCredit', label: '2026 line 52: federal adoption credit', kind: 'money' },
    ],
  },
  {
    key: 'ne-schedule-i', section: 'adjustments', title: 'Other Nebraska Schedule I adjustments',
    officialTitle: 'Nebraska Schedule I',
    shortExplanation: 'Adjustments figured on their own forms or that the federal return does not hold, one row per item with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add adjustment',
    fields: [
      { key: 'line', label: 'Adjustment', kind: 'select', options: SCHEDULE_I_TYPED },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ne-credits', section: 'credits', title: 'Nebraska credits from certificates and other forms',
    officialTitle: 'Form 1040N credits and payments figured elsewhere',
    shortExplanation: 'Credits approved by certificate or figured on their own forms, and K-1N withholding, one row per credit with its amount.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add credit',
    fields: [
      { key: 'credit', label: 'Credit', kind: 'select', options: CREDITS_TYPED },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ne-use-tax', section: 'credits', title: 'Nebraska use tax',
    officialTitle: 'Form 1040N use tax line',
    shortExplanation: 'Use tax on purchases where Nebraska and local sales tax was not collected: 5.5% state, plus your local rate.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'statePurchases', label: 'Purchases subject to state tax', kind: 'money' },
      { key: 'localPurchases', label: 'Purchases subject to local tax', kind: 'money' },
      { key: 'localRate', label: 'Local rate (percent, e.g. 1.5)', kind: 'number' },
    ],
  },
  {
    ...paymentsPanel('NE'),
    title: 'Nebraska estimated and other payments',
    officialTitle: 'Form 1040N estimated payments, applied overpayment, Wildlife Conservation Fund',
    fields: [
      ...(paymentsPanel('NE').fields || []),
      { key: 'applyToNextYear', label: 'Overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'wildlife', label: 'Wildlife Conservation Fund donation', kind: 'money' },
    ],
  },
];

export const NE: StateModule<NeYearRules> = {
  code: 'NE',
  name: 'Nebraska',
  forms: { resident: 'Form 1040N', nonresident: 'Form 1040N (Schedule III)' },
  years: NE_RULES,
  computeResident: computeNe,
  partYear: { method: 'income_ratio', form: 'Form 1040N with Nebraska Schedule III (partial-year resident)', compute: computeNePartYear },
  nonresident: { method: 'income_ratio', form: 'Form 1040N with Nebraska Schedule III (nonresident)', compute: computeNePartYear },
  otherStateCredit: { form: 'Nebraska Schedule II (Form 1040N line 19)', compute: neScheduleII },
  // Pre-M2: Nebraska-source income less the year's basic standard deduction, on the year's schedule.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = neFilingStatus(status);
    const deduction = rules.standardDeduction[st.key].base;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: neTax(taxable, st.schedule, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Schedule I line 7 adds the federal deduction back; the Nebraska loss is on line 24 (2024), 27 (2025) or 30 (2026
    // form). Neb. Rev. Stat. 77-2716(2).
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule I line 7', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ne-schedule-i', 'federalNol') },
      sentenceOnReturn: contextOfReturn => `Nebraska adds it back (Schedule I line 7) and allows its own loss (Form NOL, Schedule I line ${lossLineOfScheduleI(contextOfReturn.year)}).`,
      ownLossOfState: {
        isEnteredByFiler: contextOfReturn => areOwnLossesEntered(contextOfReturn, RULES_OF_NEBRASKA_LOSSES),
        sentenceAskingForLoss: 'To count it, add "Nebraska net operating losses of earlier years" under the Nebraska adjustments, with one row for each loss year.',
        rulesOfLosses: RULES_OF_NEBRASKA_LOSSES,
      },
    },
  },
  // Nebraska has no reciprocal agreements: nonresidents report all Nebraska-source income on Schedule III.
  reciprocalWith: [],
  panels: PANELS,
};
