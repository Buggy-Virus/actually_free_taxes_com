/**
 * Oregon (WP-S3): resident Form OR-40 for tax years 2024, 2025 and 2026, line by line, with Schedule OR-A, the
 * Schedule OR-ASC items the return can figure, the federal tax liability subtraction, the kicker, the Oregon earned
 * income credit and the Oregon Kids Credit.
 *
 * Sources, read 2026-11-30 on oregon.gov/dor (forms/FormsPubs):
 * - Form OR-40 instructions 2024 (form-or-40-inst_101-040-1_2024.pdf, Rev. 12-13-24) and 2025 (_2025.pdf, Rev.
 *   01-29-26): filing status, exemptions (lines 6a-6e), lines 7-53, the federal tax liability subtraction worksheet and
 *   Table 4, Table 5 standard deductions and the age 65 / blind / dependent rules, the tax tables and rate charts, the
 *   exemption credit worksheet, the political contribution credit, the kicker (2025 line 32: 9.863% of the 2024
 *   liability; 2024 line 38 "Reserved"), the earned income credit (Table 9) and the Oregon Kids Credit worksheet.
 * - Form OR-40 2024 and 2025 (form-or-40_101-040_<year>.pdf): the line numbers (2024 lines 32-37 are withholding to
 *   Kids Credit; 2025 adds the kicker as line 32 and moves them to 33-38).
 * - Schedule OR-A 2025 and instructions (schedule-or-a_101-007_2025.pdf, schedule-or-a-inst_101-007-1_2025.pdf).
 * - Publication OR-17 2024 and 2025: the bracket amounts for 2022-2025 (back page), federal pension income
 *   (subtraction code 307), tips / overtime / vehicle loan interest (codes 390, 391, 392), retirement income credit
 *   (code 811), higher education savings plan and ABLE contributions (codes 896, 897, Table 14).
 * - 2026: Form OR-40 and its instructions are not published. The brackets ($4,550 / $11,400 single, $9,100 / $22,800
 *   joint), the standard deduction ($2,910 / $5,820), the exemption credit ($263) and the federal tax subtraction cap
 *   ($8,750 and its phase-out) are from the Oregon Withholding Tax Formulas effective January 1, 2026
 *   (withholding-tax-formulas_206-436_2026.pdf, Rev. 12-31-25); head of household ($4,650) from the 2026 Publication
 *   OR-ESTIMATE ("Estimated Oregon indexed figures for tax year 2026"); the earned income credit (14% / 17%) and the
 *   vehicle loan interest addition from SB 1507 (2026), Or Laws 2026 ch 142, sections 2, 3 and 10.
 *
 * Oregon starts from federal AGI (line 7), adds and subtracts the Oregon items (including the federal income tax
 * subtraction and Social Security), takes the larger of Oregon itemized deductions and the standard deduction, and
 * taxes the rest on Chart S (single, MFS) or Chart J (joint, head of household, surviving spouse). Below $50,000 the
 * tax is read from the tax table: the table reproduces the brackets with the tax at each bracket start in whole dollars
 * and the income at each row's midpoint (checked against every printed row of the 2024 and 2025 tables).
 *
 * Part-year residents (WP-M1): Form OR-40-P, `computeOrPartYear`. Nonresidents (WP-M2): Form OR-40-N, the same function
 * with lines 36-46 of the nonresident form. The credit for tax paid to another state (WP-M2): credit code 802 of
 * Publication OR-17, `orOtherStateCredit`, with the reverse credit for residents of Arizona, California, Indiana and
 * Virginia. Sources for WP-M2, read 2026-12-03 on oregon.gov/dor/forms/FormsPubs: Form OR-40-N 2024 and 2025
 * (form-or-40-n_101-048_<year>.pdf), Form OR-40-P 2024 and 2025 (form-or-40-p_101-055_<year>.pdf), the Form OR-40-N
 * and OR-40-P instructions (form-or-40-n_or-40-p-inst_101-048-1_<year>.pdf), Schedule OR-ASC-NP 2024 and 2025
 * (schedule-or-asc-np_101-064_<year>.pdf) and Publication OR-17 2024 and 2025 (credit code 802, pages 99-103 of 2025).
 * Oregon has no reciprocal wage agreement (none is named in Publication OR-17 or the OR-40-N instructions).
 *
 * Local taxes (WP-L3) are local returns: the Metro SHS and Multnomah County PFA personal income taxes and the other W-2
 * box 19 amounts (statewide transit tax) in src/local-rules/or-portland-area.ts. The Oregon return no longer copies box 19.
 *
 * Left to other packages: the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, StateReturnCalculation, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossDeduction } from './net-operating-loss.js';
import { lumpSumLeftOutOfFederalIncome, lumpSumTotal } from './lump-sum-distribution.js';
import { federalLossesBesideTypedAmount, federalLossesInTypedAmountField, otherFederalItemizedDeductions, sumOfOtherFederalItemizedDeductions } from './other-federal-itemized-deductions.js';
import { incomeTaxedByHomeAndSourceState } from './income-with-state-loss-rules.js';

const ORDOR = 'https://www.oregon.gov/dor/forms/FormsPubs';

type OrChart = 'S' | 'J';
type OrStatus = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qss';

export interface OrYearRules extends StateYearRulesBase {
  /** Tax rate charts: bracket starts after 0 and the rate from each start (4.75%, 6.75%, 8.75%, 9.9%). */
  brackets: Record<OrChart, { starts: [number, number, number]; rates: [number, number, number, number] }>;
  /** Table 5: standard deduction by status (married filing separately is 0 when the spouse itemizes). */
  standardDeduction: Record<OrStatus, number>;
  /** Age 65 or older / blind addition per box: single and head of household, all others. */
  agedBlind: { singleHoh: number; other: number };
  /** Dependent filer: the larger of `minimum` and earned income plus `earnedAddOn`, up to the basic amount. */
  dependentDeduction: { minimum: number; earnedAddOn: number };
  /** Line 25: exemption credit per exemption; regular exemptions are 0 above `agiLimit`, disability ones above `disabilityAgiLimit`. */
  exemptionCredit: { amount: number; agiLimit: { singleMfs: number; other: number }; disabilityAgiLimit: number };
  /** Line 10, Table 4: the cap (MFS half) and the AGI phase-out steps (20% of the cap per $5,000 / $10,000 joint). */
  federalTaxSubtraction: { cap: number; capMfs: number; phaseStart: { singleMfs: number; other: number }; step: { singleMfs: number; other: number } };
  /** Line 37 / 36: Oregon EIC as a share of the federal EITC, with a dependent under 3 and otherwise. */
  eicRate: { under3: number; other: number };
  /** Oregon Kids Credit: per child age 5 or younger (at most 5), full to `fullTo`, none at `endAt` and above. */
  kidsCredit: { perChild: number; fullTo: number; endAt: number; maxChildren: number };
  /** Kicker (Oregon surplus credit): share of the prior year's liability, or null when there is no kicker this year. */
  kicker: number | null;
  /** Political contribution credit: $50 ($100 joint) when federal AGI is not over $75,000 ($150,000 joint). */
  politicalCredit: { max: number; maxJoint: number; agi: number; agiJoint: number };
  /** Codes 896 / 897: Oregon 529 and ABLE contribution credits, maximum per return and Table 14 percentages. */
  savingsCredit: { max: number; maxJoint: number; table: { upTo: number; pct: number }[] };
  /** Schedule OR-ASC code 392: the federal passenger vehicle loan interest deduction is subtracted (from 2025). */
  vehicleInterestSubtraction: boolean;
  /** SB 1507: vehicle loan interest deducted federally is added back (2026 on). */
  vehicleInterestAddition: boolean;
  /**
   * Form OR-40-P: the tip, overtime and vehicle loan interest deductions are modifications on Schedule OR-ASC-NP
   * Section D (codes 656, 657, 658; form line 41), in full, not line 33 subtractions (Publication OR-17 2025, pp. 69-70).
   * True when the year's OR-17 has been read to say so; false for 2024 (no such deductions) and for 2026 (not published).
   */
  partYearModifications: boolean;
  /** Line numbers of the payments block (the kicker line exists from 2025). */
  lineMap: { kicker: string | null; withholding: string; priorYear: string; estimated: string; k1: string; eic: string; kids: string; ascRefundable: string };
  provisional: string[];
}

const RATES: [number, number, number, number] = [0.0475, 0.0675, 0.0875, 0.099];
const TABLE14 = [{ upTo: 30000, pct: 100 }, { upTo: 70000, pct: 50 }, { upTo: 100000, pct: 25 }, { upTo: 250000, pct: 10 }, { upTo: Infinity, pct: 5 }];
const LINES_2024: OrYearRules['lineMap'] = { kicker: null, withholding: '32', priorYear: '33', estimated: '34', k1: '35', eic: '36', kids: '37', ascRefundable: '39' };
const LINES_2025: OrYearRules['lineMap'] = { kicker: '32', withholding: '33', priorYear: '34', estimated: '35', k1: '36', eic: '37', kids: '38', ascRefundable: '39' };

export const OR_RULES: Partial<Record<TaxYear, OrYearRules>> = {
  2024: {
    sources: [`${ORDOR}/form-or-40-inst_101-040-1_2024.pdf`, `${ORDOR}/form-or-40_101-040_2024.pdf`, `${ORDOR}/publication-or-17_101-431_2024.pdf`, `${ORDOR}/schedule-or-a-inst_101-007-1_2024.pdf`],
    // OR-17 (2025) back page, 2024 column: single 4.75% first $4,300, 6.75% to $10,750, 8.75% to $125,000; joint $8,600,
    // $21,500, $250,000. Charts (instructions p. 28): $4,073 / $10,636 (S), $3,774 / $21,274 (J).
    brackets: { S: { starts: [4300, 10750, 125000], rates: RATES }, J: { starts: [8600, 21500, 250000], rates: RATES } },
    standardDeduction: { single: 2745, mfj: 5495, mfs: 2745, hoh: 4420, qss: 5495 }, // Table 5 (2024)
    agedBlind: { singleHoh: 1200, other: 1000 },
    dependentDeduction: { minimum: 1300, earnedAddOn: 450 }, // OR-17 back page "$1,300*"
    exemptionCredit: { amount: 249, agiLimit: { singleMfs: 100000, other: 200000 }, disabilityAgiLimit: 100000 }, // worksheet "x $249"
    federalTaxSubtraction: { cap: 8250, capMfs: 4125, phaseStart: { singleMfs: 125000, other: 250000 }, step: { singleMfs: 5000, other: 10000 } }, // Table 4 (2024)
    eicRate: { under3: 0.12, other: 0.09 },
    kidsCredit: { perChild: 1000, fullTo: 25750, endAt: 30750, maxChildren: 5 }, // What's new 2024
    kicker: null, // 2024 line 38 "Reserved"
    politicalCredit: { max: 50, maxJoint: 100, agi: 75000, agiJoint: 150000 },
    savingsCredit: { max: 180, maxJoint: 360, table: TABLE14 },
    vehicleInterestSubtraction: false,
    vehicleInterestAddition: false,
    partYearModifications: false, // no federal tip, overtime or vehicle interest deduction in 2024
    lineMap: LINES_2024,
    provisional: [],
  },
  2025: {
    sources: [`${ORDOR}/form-or-40-inst_101-040-1_2025.pdf`, `${ORDOR}/form-or-40_101-040_2025.pdf`, `${ORDOR}/publication-or-17_101-431_2025.pdf`,
      `${ORDOR}/schedule-or-a_101-007_2025.pdf`, `${ORDOR}/schedule-or-a-inst_101-007-1_2025.pdf`],
    // OR-17 (2025) back page: single first $4,400, to $11,100, to $125,000; joint $8,800, $22,200, $250,000. Charts
    // (instructions p. 32): $4,065 / $10,627 (S), $3,756 / $21,256 (J).
    brackets: { S: { starts: [4400, 11100, 125000], rates: RATES }, J: { starts: [8800, 22200, 250000], rates: RATES } },
    standardDeduction: { single: 2835, mfj: 5670, mfs: 2835, hoh: 4560, qss: 5670 }, // Table 5 (2025)
    agedBlind: { singleHoh: 1200, other: 1000 },
    dependentDeduction: { minimum: 1350, earnedAddOn: 450 }, // worksheet lines 2 and 4
    exemptionCredit: { amount: 256, agiLimit: { singleMfs: 100000, other: 200000 }, disabilityAgiLimit: 100000 },
    federalTaxSubtraction: { cap: 8500, capMfs: 4250, phaseStart: { singleMfs: 125000, other: 250000 }, step: { singleMfs: 5000, other: 10000 } }, // Table 4 (2025)
    eicRate: { under3: 0.12, other: 0.09 }, // Table 9
    kidsCredit: { perChild: 1050, fullTo: 26550, endAt: 31550, maxChildren: 5 },
    kicker: 0.09863, // line 32: "your kicker is 9.863 percent of your 2024 total Oregon personal income tax liability"
    politicalCredit: { max: 50, maxJoint: 100, agi: 75000, agiJoint: 150000 },
    savingsCredit: { max: 180, maxJoint: 360, table: TABLE14 },
    vehicleInterestSubtraction: true, // OR-17 (2025): subtraction code 392
    vehicleInterestAddition: false,
    // OR-17 (2025) p. 69-70: "Part-year residents. Enter the amount you're claiming on your federal return on Schedule
    // OR-ASC-NP, Section D. Use code 656" (tips; 657 overtime, 658 vehicle loan interest); OR-40-P line 41 "Total
    // modifications from Schedule OR-ASC-NP, line D7".
    partYearModifications: true,
    lineMap: LINES_2025,
    provisional: [],
  },
  2026: {
    sources: [`${ORDOR}/withholding-tax-formulas_206-436_2026.pdf`, `${ORDOR}/publication-or-estimate_101-026_2026.pdf`,
      'https://olis.oregonlegislature.gov/liz/2026R1/Downloads/MeasureDocument/SB1507/Enrolled'],
    // Withholding Tax Formulas 2026: "WH = 479 + [(BASE - 4,550) x 0.0675]", "941 + [(BASE - 11,400) x 0.0875]",
    // "10,618 + [(BASE - 125,000) x 0.099]"; married "695 + [(BASE - 9,100) ...]", "1,620 + [(BASE - 22,800) ...]",
    // "21,237 + [(BASE - 250,000) x 0.099]" (the 263 allowance is included in the lower formulas).
    brackets: { S: { starts: [4550, 11400, 125000], rates: RATES }, J: { starts: [9100, 22800, 250000], rates: RATES } },
    // "standard deduction ($2,910[S])", "($5,820[M])"; head of household from 2026 OR-ESTIMATE ($4,650, estimated).
    standardDeduction: { single: 2910, mfj: 5820, mfs: 2910, hoh: 4650, qss: 5820 },
    agedBlind: { singleHoh: 1200, other: 1000 },
    dependentDeduction: { minimum: 1350, earnedAddOn: 450 },
    exemptionCredit: { amount: 263, agiLimit: { singleMfs: 100000, other: 200000 }, disabilityAgiLimit: 100000 }, // "(263 x allowances)"
    // "federal tax withheld (not to exceed $8,750)", phase-out $7,000 / $5,250 / $3,500 / $1,750 / $0.
    federalTaxSubtraction: { cap: 8750, capMfs: 4375, phaseStart: { singleMfs: 125000, other: 250000 }, step: { singleMfs: 5000, other: 10000 } },
    eicRate: { under3: 0.17, other: 0.14 }, // SB 1507 section 3, for tax years beginning on or after January 1, 2026
    kidsCredit: { perChild: 1050, fullTo: 26550, endAt: 31550, maxChildren: 5 },
    kicker: null, // a kicker is certified only after an odd-numbered biennium year; none is claimed on 2026 returns
    politicalCredit: { max: 50, maxJoint: 100, agi: 75000, agiJoint: 150000 },
    savingsCredit: { max: 180, maxJoint: 360, table: TABLE14 },
    // The federal deduction is still subtracted (code 392, ORS 316.012 ties Oregon to federal taxable income) and SB 1507
    // section 2 adds it back, so it has no net effect from 2026.
    vehicleInterestSubtraction: true,
    vehicleInterestAddition: true, // SB 1507 section 2
    // The 2026 Form OR-40-P and OR-17 are not published (checked 2026-12-04): part-year returns keep the deductions as
    // line 33 subtractions until the 2026 form is read.
    partYearModifications: false,
    lineMap: LINES_2025,
    provisional: [
      'The 2026 Form OR-40 is not published yet: the brackets, the single and joint standard deduction, the $263 exemption credit and the $8,750 federal tax subtraction cap are from the Oregon withholding formulas for 2026; the head of household standard deduction ($4,650) is the 2026 OR-ESTIMATE estimate; the Oregon Kids Credit, the age 65 / blind additions and the dependent minimum are the 2025 figures; the tax table is generated by the 2024-2025 table rule.',
    ],
  },
};

/** The OR-40 filing status (boxes 1-5) and the chart it uses. */
export function orFilingStatus(status: FilingStatus): { code: string; label: string; key: OrStatus; chart: OrChart } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', key: 'mfj', chart: 'J' };
    case 'married_separate': return { code: '3', label: 'Married filing separately', key: 'mfs', chart: 'S' };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh', chart: 'J' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss', chart: 'J' };
    default: return { code: '1', label: 'Single', key: 'single', chart: 'S' };
  }
}

/** Tax at income `x` on a chart, with the tax at each bracket start rounded to whole dollars (the tables' rule). */
function chartBaseTax(x: number, b: OrYearRules['brackets'][OrChart]): number {
  const starts = [0, ...b.starts];
  let base = 0;
  for (let k = 0; k < starts.length; k++) {
    const end = k + 1 < starts.length ? starts[k + 1] : Infinity;
    if (x <= end) return base + (x - starts[k]) * b.rates[k];
    base = dollars(base + (end - starts[k]) * b.rates[k]);
  }
  return base;
}

/**
 * Form OR-40 line 20. Taxable income under $50,000: the tax table (rows $0-20, $20-50, $50-100, then $100 rows), the tax
 * at the row's midpoint. $50,000 or more: the tax rate chart, "$4,065 plus 8.75% of excess over $50,000" (2025 Chart S),
 * whose base amounts are the table rule at $50,000 and at the top bracket start, in whole dollars.
 */
export function orTax(taxable: number, chart: OrChart, rules: OrYearRules): number {
  const b = rules.brackets[chart];
  const x = Math.max(0, taxable);
  if (x < 50000) {
    let lo: number; let hi: number;
    if (x < 20) { lo = 0; hi = 20; } else if (x < 50) { lo = 20; hi = 50; } else if (x < 100) { lo = 50; hi = 100; } else { lo = Math.floor(x / 100) * 100; hi = lo + 100; }
    return dollars(chartBaseTax((lo + hi) / 2, b));
  }
  const top = b.starts[2];
  if (x <= top) return dollars(dollars(chartBaseTax(50000, b)) + (x - 50000) * b.rates[2]);
  return dollars(dollars(chartBaseTax(top, b)) + (x - top) * b.rates[3]);
}

/**
 * Federal tax liability subtraction worksheet line 4: "any tax recaptures or other additions to tax that include only
 * income tax, from Form 1040, Schedule 2, lines 8, 16, and 17", and for 2024 the first-time homebuyer credit repayment
 * (line 10; the federal line is empty from 2025). "Don't include any additions to tax from Schedule 2, line 17 that are
 * penalties, interest, excise tax, or other amounts that aren't income tax", so these are left out: 17i (the typed
 * amount holds interest), 17j (section 72(m)(5), "Penalties"), 17k and 17m (excise taxes), 17n (interest), 17z (unknown),
 * and the interest in line 17h.
 */
export function orOtherFederalIncomeTaxes(scheduleTwo: Record<string, number> | undefined, section409AInterest: unknown): number {
  const incomeTaxLines = ['8', '10', '16', '17a', '17b', '17c', '17d', '17e', '17f', '17g', '17l'];
  return incomeTaxLines.reduce((total, key) => total + pos(scheduleTwo?.[key]), 0) + Math.max(0, pos(scheduleTwo?.['17h']) - pos(section409AInterest));
}

/** Line 10, Table 4: the maximum federal tax liability subtraction for the filing status and federal AGI. */
export function orFederalTaxCap(agi: number, key: OrStatus, rules: OrYearRules): number {
  const f = rules.federalTaxSubtraction;
  const cap = key === 'mfs' ? f.capMfs : f.cap;
  const singleSide = key === 'single' || key === 'mfs';
  const start = singleSide ? f.phaseStart.singleMfs : f.phaseStart.other;
  const step = singleSide ? f.step.singleMfs : f.step.other;
  if (agi < start) return cap;
  const steps = Math.floor((agi - start) / step) + 1;
  return Math.max(0, cap - dollars(cap * 0.2) * steps);
}

/** Oregon Kids Credit worksheet lines 4-10 (2025 instructions p. 23). */
export function orKidsCredit(qualifyingIncome: number, children: number, rules: OrYearRules): { line6: number; line7: number; line8: number; line9: number; line10: number } {
  const k = rules.kidsCredit;
  const n = Math.min(k.maxChildren, Math.max(0, children));
  if (n === 0 || qualifyingIncome >= k.endAt) return { line6: 0, line7: 0, line8: 0, line9: 0, line10: 0 };
  const line6 = Math.max(0, qualifyingIncome - k.fullTo);
  const line7 = Math.round(line6 / (k.endAt - k.fullTo) * 100) / 100;
  const line8 = n * k.perChild;
  const line9 = dollars(line7 * line8);
  return { line6, line7, line8, line9, line10: Math.max(0, line8 - line9) };
}

/** Retirement income credit worksheet (OR-17, credit code 811), lines 1-12. */
export function orRetirementIncomeCredit(f: { retirementIncome: number; federalPensionSubtracted: number; socialSecurity: number; householdIncome: number; joint: boolean }): Record<string, number> {
  const L: Record<string, number> = {};
  L['1'] = dollars(f.retirementIncome);
  L['2'] = dollars(f.federalPensionSubtracted);
  L['3'] = Math.max(0, L['1'] - L['2']);
  L['4'] = f.joint ? 15000 : 7500;
  L['5'] = dollars(f.socialSecurity);
  L['6'] = Math.max(0, L['4'] - L['5']);
  L['7'] = dollars(f.householdIncome);
  L['8'] = f.joint ? 30000 : 15000;
  L['9'] = Math.max(0, L['7'] - L['8']);
  L['10'] = Math.max(0, L['6'] - L['9']);
  L['11'] = Math.min(L['3'], L['10']);
  L['12'] = dollars(L['11'] * 0.09);
  return L;
}

/** Age at the end of the year (December 31). */
const ageOf = (dob: string | undefined, year: number): number | null => {
  const y = dob ? Number(dob.slice(0, 4)) : 0;
  return y ? year - y : null;
};

/** Addition code 116 as typed: the part of the federal net operating loss deduction that Oregon does not allow. */
const typedNetOperatingLossAddition = (contextOfReturn: StateContext): number =>
  panelRows(contextOfReturn, 'or-asc').filter(oregonScheduleRow => String(oregonScheduleRow.section) === 'addition' && String(oregonScheduleRow.code || '').trim() === '116').reduce((sumSoFar, oregonScheduleRow) => sumSoFar + pos(oregonScheduleRow.amount), 0);

function computeOr(ctx: StateContext, rules: OrYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = orFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'mfj';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const A: Record<string, number> = {};
  const ASC: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'or-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const agiRaw = federalAdjustedGrossIncomeOnForm(fed);
  lines['7'] = dollars(agiRaw);
  const agi = lines['7'];

  // ---- Exemptions, lines 6a-6e.
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || (person(who) as { claimedAsDependent?: boolean }).claimedAsDependent);
  const severe = (who: PersonRole) => !!facts[who === 'spouse' ? 'spouseSevereDisability' : 'severeDisability'];
  const spouseCounts = joint || (st.key === 'mfs' && !!facts.mfsSpouseNoIncome);
  const reg6a = claimable('taxpayer') ? 0 : 1;
  const reg6b = spouseCounts && !claimable('spouse') ? 1 : 0;
  lines['6a'] = reg6a + (severe('taxpayer') ? 1 : 0);
  lines['6b'] = spouseCounts ? reg6b + (severe('spouse') ? 1 : 0) : 0;
  const depCalc = fed.dependentsCalc;
  const depPeople = depCalc.fromList ? depCalc.people.filter(p => p.dependent) : [];
  lines['6c'] = depCalc.fromList ? depPeople.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['6d'] = Math.min(lines['6c'], pos(facts.disabledChildren));
  lines['6e'] = lines['6a'] + lines['6b'] + lines['6c'] + lines['6d'];

  // ---- Additions (Schedule OR-ASC Section A).
  const interest = panelRows(ctx, 'or-interest-facts');
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  ASC['A-interest'] = dollars(Math.max(0, muni - interest.reduce((s, r) => s + pos(r.oregonObligationInterest), 0)) + interest.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  const addCalc = fed.additionalDeductionsCalc;
  ASC['A-vehicle'] = rules.vehicleInterestAddition ? dollars(pos(addCalc?.carLoanInterestDeduction)) : 0;
  const typed = panelRows(ctx, 'or-asc');
  const typedSum = (section: string) => dollars(typed.filter(r => String(r.section) === section).reduce((s, r) => s + pos(r.amount), 0));
  ASC['A-116'] = dollars(typedNetOperatingLossAddition(ctx));
  ASC['A-other'] = typedSum('addition') - ASC['A-116'];
  // Code 139 (ORS 316.737): "add to Oregon income the total amount of taxable income shown on your federal Form 1099-R".
  const isLumpSumTyped = typed.some(r => String(r.section) === 'addition' && String(r.code || '').trim() === '139' && pos(r.amount) > 0);
  ASC['A-139'] = isLumpSumTyped ? 0 : dollars(lumpSumTotal(ctx, lumpSumLeftOutOfFederalIncome, 'whole'));
  lines['8'] = ASC['A-interest'] + ASC['A-vehicle'] + ASC['A-139'] + ASC['A-116'] + ASC['A-other'];
  lines['9'] = lines['7'] + lines['8'];

  // ---- Line 10: federal tax liability subtraction worksheet.
  const tl = fed.taxLines;
  const W: Record<string, number> = {};
  W['1'] = dollars(pos(tl?.line22));
  W['2'] = dollars(pos(fed.otherTaxesCalc?.scheduleTwo?.['1a'])); // excess advance premium tax credit repayment (Schedule 2 line 1a)
  W['3'] = Math.max(0, W['1'] - W['2']);
  W['4'] = dollars(orOtherFederalIncomeTaxes(fed.otherTaxesCalc.scheduleTwo, ctx.input.dependents?.scheduleTwoOtherTaxes?.section409AInterest));
  const leftOutOfFederalTax = [['17i', 'section 457A compensation, typed with its interest'], ['17j', 'section 72(m)(5) excess benefits'], ['17z', 'any other taxes']]
    .filter(([key]) => pos(fed.otherTaxesCalc.scheduleTwo?.[key]) > 0);
  if (leftOutOfFederalTax.length) notes.push(`Federal tax liability subtraction (line 10): Schedule 2 ${leftOutOfFederalTax.map(([key, label]) => `line ${key} (${label})`).join(', ')} is left out, because Oregon counts only income tax there, not penalties, interest or excise tax. If part of it is income tax, your subtraction may be too small.`);
  W['5'] = W['3'] + W['4'];
  W['6'] = dollars(pos(fed.creditsCalc.educationCreditRefundable)); // Form 1040 line 29
  W['7'] = year >= 2025 ? dollars(pos(fed.creditsCalc.adoptionCreditRefundable)) : 0; // 2025 line 7 (Form 1040 line 30)
  // Form 8962 line 24: "your allowable premium credit regardless of any excess advance payments you received or credit
  // you're claiming on your federal return", so the whole credit and not the net of line 26. An amount typed instead of
  // the Forms 1095-A is only the net, or the repayment.
  const netPremiumTaxCredit = pos(fed.creditsCalc.schedule3?.['9']);
  W['8'] = dollars(fed.form8962 ? pos(fed.form8962.lines['24']) : netPremiumTaxCredit);
  if (!fed.form8962 && (netPremiumTaxCredit > 0 || W['2'] > 0)) notes.push('Federal tax liability subtraction (line 10): Oregon takes off your whole premium tax credit (Form 8962 line 24), but only the net credit or the repayment was typed. Enter your Forms 1095-A to have the whole credit counted; without them the subtraction may be too large.');
  W['9'] = W['6'] + W['7'] + W['8'];
  W['10'] = Math.max(0, W['5'] - W['9']);
  W['11'] = orFederalTaxCap(agi, st.key, rules);
  W['12'] = Math.min(W['10'], W['11']);
  lines['10'] = W['12'];

  // ---- Lines 11-13.
  lines['11'] = dollars(pos(fed.socialSecurity?.taxable));
  lines['12'] = Math.max(0, dollars(pos(fed.recoveries?.scheduleLine1) - pos(facts.nonOregonRefund)));
  ASC['B-315'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + interest.reduce((s, r) => s + pos(r.usObligationIncomeOther), 0));
  // Code 307: federal pension income for service before October 1, 1991 (the user's percentage from the worksheet).
  const retire = panelRows(ctx, 'or-retirement');
  const distributions = fed.retirementDistributions || [];
  let fedPension = 0;
  retire.forEach(r => {
    const d = distributions.find(x => String(x.id) === String(r.sourceId));
    if (!d) return;
    if (String(r.kind) === 'federal') fedPension += pos(d.taxable) * Math.min(100, pos(r.pre1991Percent)) / 100;
  });
  ASC['B-307'] = dollars(fedPension);
  // Codes 390, 391 and 392: the federal Schedule 1-A tip, overtime and vehicle loan interest deductions (from 2025).
  // Oregon allows no Schedule 1-A senior deduction.
  ASC['B-390'] = year >= 2025 ? dollars(pos(addCalc?.tipsDeduction)) : 0;
  ASC['B-391'] = year >= 2025 ? dollars(pos(addCalc?.overtimeDeduction)) : 0;
  ASC['B-392'] = rules.vehicleInterestSubtraction ? dollars(pos(addCalc?.carLoanInterestDeduction)) : 0;
  ASC['B-other'] = typedSum('subtraction');
  lines['13'] = ASC['B-315'] + ASC['B-307'] + ASC['B-390'] + ASC['B-391'] + ASC['B-392'] + ASC['B-other'];
  lines['14'] = lines['10'] + lines['11'] + lines['12'] + lines['13'];
  lines['15'] = lines['9'] - lines['14'];

  // ---- Lines 16-18: Schedule OR-A or the standard deduction.
  const sa = fed.itemizedCalc.scheduleALines || {};
  const ded = panelRows(ctx, 'or-deduction')[0] || {};
  A['1'] = dollars(pos(sa['1']));
  A['2'] = agi;
  A['3'] = dollars(Math.max(0, agi) * 0.075);
  A['4'] = Math.max(0, A['1'] - A['3']);
  const orWithheld = stateWithholding(ctx).amount;
  A['5'] = ctx.input.itemizedDeductions?.salesTaxElection ? 0 : Math.max(0, dollars(pos(sa['5a']) - orWithheld - pos(ded.oregonIncomeTaxPaid)));
  A['6'] = dollars(pos(sa['5b']));
  A['7'] = dollars(pos(sa['5c']));
  const saltCap = num(fed.itemizedCalc.saltCap) > 0 ? num(fed.itemizedCalc.saltCap) : Infinity;
  A['9'] = Math.min(A['5'] + A['6'] + A['7'], saltCap);
  A['10'] = 0;
  A['11'] = A['9'] + A['10'];
  A['12'] = dollars(pos(sa['8a']));
  A['13'] = dollars(pos(sa['8b']));
  A['16'] = dollars(pos(sa['9']));
  A['17'] = A['12'] + A['13'] + A['16'];
  A['21'] = dollars(pos(sa['14']));
  // Line 22: "If you're deducting a casualty loss or theft related to a presidentially-declared disaster, include the amount
  // here" (federal lines 15 and 16), with the other deductions of Pub. 529 not subject to the 2% limit.
  const line22 = federalLossesBesideTypedAmount(dollars(pos(sa['15']) + sumOfOtherFederalItemizedDeductions(otherFederalItemizedDeductions(ctx))), dollars(pos(ded.otherMiscellaneous)), ded.federalLossesInTypedAmount, 'Schedule OR-A line 22');
  notes.push(...line22.notes);
  A['22'] = dollars(pos(sa['16']) + pos(ded.otherMiscellaneous)) + line22.amount;
  A['23'] = A['4'] + A['11'] + A['17'] + A['21'] + A['22'];
  // Standard deduction (Table 5, age 65 / blind boxes, dependent limit, MFS 0 when the spouse itemizes).
  const turned65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const boxes = (['taxpayer', 'spouse'] as PersonRole[]).filter(w => w === 'taxpayer' || joint || st.key === 'mfs' && !!facts.mfsSpouseNoIncome)
    .reduce((s, w) => s + (turned65(w) ? 1 : 0) + (person(w).blind ? 1 : 0), 0);
  lines['17a-d'] = boxes;
  const per = st.key === 'single' || st.key === 'hoh' ? rules.agedBlind.singleHoh : rules.agedBlind.other;
  let basic = rules.standardDeduction[st.key];
  if (claimable('taxpayer')) {
    const earned = pos(fed.personIncome?.taxpayer?.earnedIncome) + (joint ? pos(fed.personIncome?.spouse?.earnedIncome) : 0);
    basic = Math.min(basic, Math.max(rules.dependentDeduction.minimum, dollars(earned) + rules.dependentDeduction.earnedAddOn));
  }
  const spouseItemizes = st.key === 'mfs' && (fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes' || !!ded.spouseItemizes);
  const standard = spouseItemizes || !!facts.nonresidentAlien ? 0 : basic + boxes * per;
  const choice = String(ded.choice || 'auto');
  const itemize = choice === 'itemized' || (choice !== 'standard' && A['23'] > standard);
  lines['16'] = itemize ? A['23'] : 0;
  lines['17'] = standard;
  lines['18'] = itemize ? Math.max(lines['16'], 0) : lines['17'];
  lines['19'] = Math.max(0, lines['15'] - lines['18']);

  // ---- Lines 20-24.
  lines['20'] = orTax(lines['19'], st.chart, rules);
  lines['21'] = dollars(pos(facts.installmentInterest));
  lines['22'] = typedSum('recapture');
  lines['23'] = lines['21'] + lines['22'];
  lines['24'] = lines['20'] + lines['23'];

  // ---- Lines 25-31: standard and carryforward credits.
  const ex = rules.exemptionCredit;
  const regLimit = st.key === 'single' || st.key === 'mfs' ? ex.agiLimit.singleMfs : ex.agiLimit.other;
  const regCount = agi > regLimit ? 0 : reg6a + reg6b + lines['6c'];
  const disCount = agi > ex.disabilityAgiLimit ? 0 : (severe('taxpayer') ? 1 : 0) + (spouseCounts && severe('spouse') ? 1 : 0) + lines['6d'];
  lines['25'] = (regCount + disCount) * ex.amount;
  const pc = rules.politicalCredit;
  lines['26'] = agi > (joint ? pc.agiJoint : pc.agi) ? 0 : Math.min(dollars(pos(facts.politicalContributions)), joint ? pc.maxJoint : pc.max);
  // Schedule OR-ASC Section D: retirement income credit (code 811), credit for tax paid to another state (code 802),
  // typed standard credits.
  const eligible = (who: PersonRole) => (ageOf(person(who).dateOfBirth, year) ?? 0) >= 62;
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  let retirementIncome = 0;
  distributions.forEach(d => { if (d.line !== 'none' && eligible(ownerOf(d))) retirementIncome += pos(d.taxable); });
  let rc: Record<string, number> = {};
  if (retirementIncome > 0) {
    const ssGross = sources.filter(s => s.type === 'SSA-1099').reduce((s, x) => s + pos(x.amount), 0);
    const household = agiRaw - pos(fed.socialSecurity?.taxable) + muni + pos(facts.otherHouseholdIncome);
    rc = orRetirementIncomeCredit({ retirementIncome, federalPensionSubtracted: ASC['B-307'], socialSecurity: ssGross, householdIncome: household, joint });
  }
  ASC['D-811'] = rc['12'] || 0;
  ASC['D-other'] = typedSum('standard_credit');
  // Code 802 (Publication OR-17, "Income taxes paid to another state"): Formula I's modified AGI is federal AGI with the
  // Oregon additions and subtractions, but not the federal tax subtraction ("it isn't an income item"): line 15 + line
  // 10. "Oregon tax after all other credits": line 24 less the other standard credits (carryforward credits come after
  // the standard credits on the form). A part-year or nonresident return figures the credit on Form OR-40-P / OR-40-N.
  const magi = lines['15'] + lines['10'];
  const orTaxAfterOther = Math.max(0, lines['24'] - lines['25'] - lines['26'] - ASC['D-811'] - ASC['D-other']);
  const osc = ctx.residency === 'resident' ? orOtherStateCredit(ctx, rules, { tax: orTaxAfterOther, income: magi }) : { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult;
  ASC['D-802'] = dollars(osc.total);
  osc.notes.forEach(n => notes.push(n));
  lines['27'] = ASC['D-811'] + ASC['D-802'] + ASC['D-other'];
  lines['28'] = lines['25'] + lines['26'] + lines['27'];
  lines['29'] = Math.max(0, lines['24'] - lines['28']);
  lines['30'] = Math.min(lines['29'], typedSum('carryforward_credit'));
  lines['31'] = lines['29'] - lines['30'];
  if (rc['12'] && facts.otherHouseholdIncome === undefined) notes.push('Retirement income credit: household income counts nontaxable income too (veterans\' benefits, gifts, nontaxable pensions); enter it under "Oregon facts" if you had any.');

  // ---- Kicker, payments and refundable credits.
  const L = rules.lineMap;
  const kickerFacts = panelRows(ctx, 'or-kicker')[0] || {};
  let kicker = 0;
  if (rules.kicker !== null && L.kicker) {
    const priorLiability = Math.max(0, pos(kickerFacts.priorTaxBeforeCredits) - pos(kickerFacts.priorOtherStateCredit));
    kicker = kickerFacts.kickerAmount !== undefined && String(kickerFacts.kickerAmount) !== '' ? dollars(pos(kickerFacts.kickerAmount)) : dollars(priorLiability * rules.kicker);
    if (kickerFacts.donate) kicker = 0;
    lines[L.kicker] = kicker;
    if (!kickerFacts.priorTaxBeforeCredits && !kickerFacts.kickerAmount) notes.push(`Oregon kicker: enter your ${year - 1} Oregon tax before credits under "Oregon kicker" (${(rules.kicker * 100).toFixed(3)}% of it is credited on line ${L.kicker}).`);
  }
  const wh = stateWithholding(ctx);
  lines[L.withholding] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: L.estimated, priorYearOverpayment: L.priorYear, extension: L.estimated });
  lines[L.priorYear] = dollars(other.filter(p => p.id === 'prior_year_overpayment').reduce((s, p) => s + p.amount, 0));
  lines[L.estimated] = dollars(other.filter(p => p.id === 'estimated' || p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  const pay = panelRows(ctx, 'or-payments')[0] || {};
  lines[L.k1] = dollars(pos(pay.pteEstimated));
  // Earned income credit: a share of the federal EITC, larger with a dependent under 3 at the end of the year.
  const ages = depPeople.map(p => p.age).filter((a): a is number => a !== null);
  const under3 = ages.some(a => a < 3) || !!facts.dependentUnder3;
  const fedEitc = pos(fed.creditsCalc.eitc);
  lines[`${L.eic}-federal`] = dollars(fedEitc);
  lines[L.eic] = dollars(fedEitc * (under3 ? rules.eicRate.under3 : rules.eicRate.other));
  // Oregon Kids Credit worksheet.
  const kids = depCalc.fromList ? ages.filter(a => a <= 5).length : pos(facts.childrenUnder6);
  const K: Record<string, number> = {};
  if (kids > 0 && st.key !== 'mfs') {
    K['1'] = lines['15'];
    // Line 2: the tip, overtime and vehicle interest subtractions are added back (a vehicle subtraction already added
    // back on line 8 under SB 1507 is not counted twice).
    K['2'] = year >= 2025 ? ASC['B-390'] + ASC['B-391'] + (rules.vehicleInterestAddition ? 0 : ASC['B-392']) : 0;
    const inc = fed.incomeLines || {};
    const s1 = fed.schedule1Lines || {};
    const loss = (v: unknown) => Math.max(0, -num(v));
    K['11h'] = dollars(loss(inc['7']) + loss(s1['3']) + loss(s1['4']) + loss(s1['5']) + loss(s1['6']) + loss(s1['8a']));
    K['11'] = Math.max(0, K['11h'] - 20000);
    K['12'] = dollars(pos(s1['8d']));
    K['3'] = K['11'] + K['12'];
    K['4'] = K['1'] + K['2'] + K['3'];
    const kc = orKidsCredit(K['4'], kids, rules);
    K['5'] = rules.kidsCredit.fullTo; K['6'] = kc.line6; K['7'] = Math.round(kc.line7 * 100); K['8'] = kc.line8; K['9'] = kc.line9; K['10'] = kc.line10;
  }
  lines[L.kids] = K['10'] || 0;
  // Schedule OR-ASC Section F refundable credits: 529 (code 896) and ABLE (code 897) contributions, typed others
  // (WFHDC code 895, PTE-E code 900, ...).
  const sav = panelRows(ctx, 'or-savings')[0] || {};
  const sc = rules.savingsCredit;
  const pctRow = sc.table.find(r => agi <= r.upTo);
  const savPct = pctRow ? pctRow.pct : 0;
  const savMax = joint ? sc.maxJoint : sc.max;
  ASC['F-896'] = Math.min(savMax, dollars(pos(sav.plan529Contributions) * savPct / 100));
  ASC['F-897'] = Math.min(savMax, dollars(pos(sav.ableContributions) * savPct / 100));
  ASC['F-other'] = typedSum('refundable_credit');
  lines[L.ascRefundable] = ASC['F-896'] + ASC['F-897'] + ASC['F-other'];
  const payLines = [L.kicker, L.withholding, L.priorYear, L.estimated, L.k1, L.eic, L.kids, L.ascRefundable].filter((l): l is string => !!l);
  lines['40'] = payLines.reduce((s, l) => s + (lines[l] || 0), 0);
  lines['41'] = Math.max(0, lines['40'] - lines['31']);
  lines['42'] = Math.max(0, lines['31'] - lines['40']);
  lines['46'] = lines['42']; // penalties and interest (43-45) are not figured
  lines['47'] = lines['41'];
  let left = lines['47'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['48'] = take(pay.applyToNextYear);
  lines['49'] = take(pay.charitableCheckoff);
  lines['50'] = take(pay.politicalParty);
  lines['51'] = take(pay.savingsPlanDeposit);
  lines['52'] = lines['48'] + lines['49'] + lines['50'] + lines['51'];
  lines['53'] = lines['47'] - lines['52'];
  if (lines['52'] > 0) notes.push(`Of your $${lines['47']} refund, $${lines['52']} is applied to estimated tax, donations or a savings plan (lines 48-51); $${lines['53']} is refunded.`);
  if (!depCalc.fromList && pos(ctx.input.dependents?.childrenCount) > 0 && facts.childrenUnder6 === undefined) notes.push('Oregon Kids Credit and the 12% earned income credit depend on the children\'s ages: list your dependents with dates of birth, or enter the number of children age 5 or younger under "Oregon facts".');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('exemption', '25', `Exemption credit (${regCount + disCount} x $${ex.amount})`, lines['25']),
    nonref('political', '26', 'Political contribution credit', lines['26']),
    nonref('retirement_income', '27', 'Retirement income credit (OR-ASC code 811)', ASC['D-811']),
    nonref('or_asc_standard', '27', 'Other standard credits (Schedule OR-ASC Section D)', ASC['D-other']),
    nonref('other_states', '27', 'Credit for income taxes paid to another state (Schedule OR-ASC code 802)', ASC['D-802']),
    nonref('carryforward', '30', 'Carryforward credits (Schedule OR-ASC Section E)', lines['30']),
    { id: 'kicker', line: L.kicker || '', label: 'Oregon surplus credit (kicker)', amount: kicker, refundable: true },
    { id: 'eic', line: L.eic, label: `Oregon earned income credit (${((under3 ? rules.eicRate.under3 : rules.eicRate.other) * 100).toFixed(0)}% of federal)`, amount: lines[L.eic], refundable: true },
    { id: 'kids', line: L.kids, label: 'Oregon Kids Credit', amount: lines[L.kids], refundable: true },
    { id: 'or_asc_refundable', line: L.ascRefundable, label: 'Refundable credits (Schedule OR-ASC Section F: 529, ABLE, WFHDC and others)', amount: lines[L.ascRefundable], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines[L.withholding] > 0) payments.push({ id: 'withholding', line: L.withholding, label: 'Oregon income tax withheld', amount: lines[L.withholding], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'prior_year_overpayment' ? L.priorYear : L.estimated }));
  if (lines[L.k1] > 0) payments.push({ id: 'pte_estimated', line: L.k1, label: 'Estimated payments from Schedule OR-K-1', amount: lines[L.k1] });
  const otherTaxes: StateLine[] = [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('7', 'Federal adjusted gross income'), step('8', 'Additions (Schedule OR-ASC)'), step('10', 'Federal tax liability subtraction'),
    step('11', 'Social Security in federal income'), step('12', 'Oregon income tax refund'), step('13', 'Other subtractions (Schedule OR-ASC)'),
    step('15', 'Income after subtractions'), step('18', itemize ? 'Oregon itemized deductions (Schedule OR-A)' : 'Standard deduction'),
    step('19', 'Oregon taxable income'), step('20', `Tax (chart ${st.chart}${lines['19'] < 50000 ? ', tax table' : ''})`), step('24', 'Total tax before credits'),
    step('25', 'Exemption credit'), step('28', 'Total standard credits'), step('31', 'Tax after standard and carryforward credits'),
    ...(L.kicker ? [step(L.kicker, 'Kicker')] : []), step(L.withholding, 'Oregon tax withheld'), step(L.eic, 'Earned income credit'),
    step(L.kids, 'Oregon Kids Credit'), step('40', 'Total payments and refundable credits'), step('42', 'Tax to pay'), step('47', 'Refund'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'OR-40 line 7: federal adjusted gross income', amount: agi },
    stateIncome: lines['15'],
    deductions: lines['18'],
    exemptions: 0,
    taxableIncome: lines['19'],
    taxBeforeCredits: lines['24'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`FT-${k}`, v])),
      Object.fromEntries(Object.entries(ASC).map(([k, v]) => [`ASC-${k}`, v])),
      Object.fromEntries(Object.entries(K).map(([k, v]) => [`KC-${k}`, v])),
      Object.fromEntries(Object.entries(rc).map(([k, v]) => [`RC-${k}`, v])),
      osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: magi, tax: Math.max(0, lines['31'] + Math.min(ASC['D-802'], lines['24'])) },
  };
}

/**
 * Form OR-40-P line 35 (2024 and 2025 instructions, Table 4): line 34S / line 34F rounded to three decimal places, not
 * more than 100% or less than 0, with the rules for zero and negative amounts.
 */
export function orPercentage(oregon: number, federal: number): number {
  if (oregon > 0 && federal <= 0) return 1;
  if (oregon < 0 && federal < 0) {
    const o = -oregon;
    const f = -federal;
    return o <= f ? 1 : Math.round((f / o) * 1000 + 1e-9) / 1000;
  }
  if (oregon <= 0) return 0;
  return Math.min(1, Math.round((oregon / federal) * 1000 + 1e-9) / 1000);
}

/**
 * Publication OR-17 (2024 and 2025), "Income taxes paid to another state on mutually-taxed income", credit code 802
 * (ORS 316.082, 316.131). Oregon, Arizona, California, Indiana and Virginia credit a nonresident for the tax paid to the
 * home state ("nonresident reciprocity"); so an Oregon resident takes no Oregon credit for tax paid to those four (the
 * credit is on that state's nonresident return), and an Oregon nonresident living in one of them takes it here.
 */
const OR_NONRESIDENT_CREDIT_FOR = ['AZ', 'CA', 'IN', 'VA'];

/**
 * Credit code 802 for each state, lines `802-<state>-`: `both` the modified AGI taxed by both states, `magi` Oregon's
 * modified AGI (Formula I's denominator), `ortax` the Oregon tax after all other credits, `paid` the tax paid to the
 * other state, `F1` = both / magi x ortax, and for a nonresident (or the nonresident part of a part-year return)
 * `otherinc` the income on the other state's return and `F2` = both / otherinc x paid; `credit` is the smallest.
 * - Full-year resident: the smallest of the Oregon tax after other credits, the tax paid and Formula I, for every state
 *   but the four (`OR_NONRESIDENT_CREDIT_FOR`); `both` is the income received while an Oregon resident sourced there.
 * - Nonresident living in one of the four: the smallest of the Oregon tax, the home state's tax, Formula I and Formula
 *   II; `both` is the Oregon column's modified AGI (all of it is taxed at home), at most the home state's income.
 * - Part-year resident: for the resident period, as a full-year resident, with the Oregon tax and modified AGI of that
 *   period and the other state's tax on that same income; for the nonresident period, as a nonresident, with the income
 *   received while a resident of one of the four sourced to Oregon. The publication does not say how to split the Oregon
 *   tax between the periods: this return splits it, and the modified AGI, by the AGI of each period in the Oregon
 *   column, and takes the other state's tax on the same income as its tax times that income over its income.
 * `home.tax` is the Oregon tax after all other credits, `home.income` the modified AGI (OR-40 line 15 + line 10;
 * OR-40-P / OR-40-N line 34S). The publication prints no rounding for the formulas: the ratios are not rounded and each
 * amount is rounded to whole dollars.
 */
export function orOtherStateCredit(ctx: StateContext, _rules: OrYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  let room = Math.max(0, dollars(home.tax));
  const add = (state: string, f: { both: number; magi: number; ortax: number; paid: number; otherinc?: number; period?: string }) => {
    const p = `802-${state}${f.period ? `-${f.period}` : ''}-`;
    const F1 = f.magi > 0 ? dollars(f.both / f.magi * f.ortax) : f.ortax;
    const F2 = f.otherinc === undefined ? undefined : f.otherinc > 0 ? dollars(f.both / f.otherinc * f.paid) : f.paid;
    const credit = Math.min(room, Math.max(0, Math.min(f.ortax, f.paid, F1, F2 ?? Infinity)));
    Object.assign(out.lines, { [`${p}both`]: f.both, [`${p}magi`]: f.magi, [`${p}ortax`]: f.ortax, [`${p}paid`]: f.paid, [`${p}F1`]: F1, [`${p}credit`]: credit });
    if (f.otherinc !== undefined) Object.assign(out.lines, { [`${p}otherinc`]: f.otherinc, [`${p}F2`]: F2 as number });
    if (credit <= 0) return;
    room -= credit;
    const prior = out.credited.find(c => c.fromState === state);
    if (prior) { prior.sourceTaxPaid += f.paid; prior.homeAttributableTax += F1; prior.creditAllowed += credit; }
    else out.credited.push({ fromState: state, sourceTaxPaid: f.paid, homeAttributableTax: F1, creditAllowed: credit });
    out.total += credit;
  };
  const others = ctx.otherStateReturns as StateReturnCalculation[];
  const skipped: string[] = [];
  const resident = (magi: number, ortax: number, period?: string) => creditableReturns(ctx).forEach(r => {
    if (OR_NONRESIDENT_CREDIT_FOR.includes(r.state)) { if (!skipped.includes(r.state)) skipped.push(r.state); return; }
    const base = otherStateBase(r);
    const both = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), dollars(base.income), magi));
    if (both <= 0) return;
    const paid = period ? dollars(base.tax * (base.income > 0 ? Math.min(1, both / base.income) : 1)) : dollars(base.tax);
    add(r.state, { both, magi, ortax, paid, period });
  });

  if (ctx.residency === 'nonresident') {
    const homes = ctx.nonresident?.homeStates || [];
    others.filter(r => homes.includes(r.state) && OR_NONRESIDENT_CREDIT_FOR.includes(r.state)).forEach(r => {
      const base = otherStateBase(r);
      const both = Math.max(0, Math.min(dollars(home.income), dollars(base.income)));
      if (base.tax > 0 && both > 0) add(r.state, { both, magi: dollars(home.income), ortax: room, paid: dollars(base.tax), otherinc: dollars(base.income) });
    });
    if (out.total > 0) out.notes.push(`Credit code 802: as a resident of ${out.credited.map(c => c.fromState).join(', ')}, you take the credit for the tax your home state charges on your Oregon income here (Publication OR-17, "Nonresident reciprocity"); your home state gives no credit for Oregon tax. The tax paid is your home state's tax as this return figures it: check it against your filed home return.`);
    return out;
  }
  if (ctx.residency === 'part_year' && ctx.partYear) {
    const agi = ctx.partYear.lines['11'] || { resident: 0, state: 0 };
    const r = agi.state > 0 ? Math.min(1, Math.max(0, agi.resident / agi.state)) : 1;
    const resMagi = dollars(home.income * r);
    const resTax = dollars(home.tax * r);
    resident(resMagi, resTax, 'R');
    // Nonresident period: a state of the four lived in during the year, on its income sourced to Oregon.
    if (ctx.allocation) {
      others.filter(o => o.residentStatus === 'part_year' && OR_NONRESIDENT_CREDIT_FOR.includes(o.state) && o.reverseCreditFor !== ctx.code).forEach(o => {
        const base = otherStateBase(o);
        const both = Math.max(0, Math.min(dollars(incomeTaxedByHomeAndSourceState(ctx, o.state, ctx.code)['11'] || 0), dollars(base.income)));
        if (base.tax <= 0 || both <= 0) return;
        add(o.state, { both, magi: dollars(home.income) - resMagi, ortax: Math.max(0, dollars(home.tax) - resTax), paid: dollars(base.tax), otherinc: dollars(base.income), period: 'NR' });
      });
      if (Object.keys(out.lines).some(k => k.includes('-NR-'))) out.notes.push('Credit code 802, nonresident part of the year: income received while a resident of Arizona, California, Indiana or Virginia and sourced to Oregon is credited here for the tax that state charged on it (lines 802-<state>-NR-); the Oregon tax and modified AGI of each period are split by the AGI of each period in the Oregon column.');
    }
  } else {
    resident(dollars(home.income), dollars(home.tax));
  }
  skipped.forEach(st => out.notes.push(`No Oregon credit for tax paid to ${st} on income received while an Oregon resident: ${st} gives the credit for Oregon tax on its nonresident return (Publication OR-17, credit code 802).`));
  if (out.credited.length) out.notes.push('Credit code 802: the mutually-taxed income is the income received while an Oregon resident that the other state also taxes, at most the income that state taxed; the credit is the smallest of the Oregon tax after other credits, the tax paid to that state and Formula I.');
  return out;
}

/**
 * Part-year residents (WP-M1): Form OR-40-P, 2024 and 2025 (form-or-40-p_101-055_<year>.pdf; Form OR-40-N and OR-40-P
 * instructions form-or-40-n_or-40-p-inst_101-048-1_<year>.pdf; Schedule OR-ASC-NP instructions; Publication OR-CODES).
 *
 * Lines 7-34 have a federal (F) and an Oregon (S) column: income from all sources while a resident plus Oregon-source
 * income while a nonresident. Line 35, the Oregon percentage (34S / 34F, three places, at most 100%). Lines 36-44 are
 * a full-year resident's figures (line 36 = 34F, the deduction and the federal tax subtraction in full, line 44 the tax
 * on all taxable income, from the rate chart formula); line 45 = line 44 x line 35. The exemption credit (line 50), the political contribution and
 * retirement income credits (codes 809, 811, "PR" in OR-CODES), the earned income credit (line 61; 2024 line 60), the
 * Kids Credit (line 62; 2024 line 61) and the 529 / ABLE credits (codes 896, 897) are multiplied by line 35. The kicker
 * (2025 line 56) is not.
 */
function computeOrPartYear(ctx: StateContext, rules: OrYearRules): StateComputation {
  // Form OR-40-N (WP-M2) has the same columns with the nonresident split; `nr` marks what differs (lines 36-46).
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeOr(ctx, rules);
  const R = full.lines;
  const RL = rules.lineMap;
  const P: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const asc = (k: string) => num(R[`ASC-${k}`]);
  // The resident return's notes; the kicker line is renumbered below.
  const notes = full.notes.slice();

  // ---- Lines 7-20: income, F and S columns.
  const incomeMap: [string, string[]][] = [
    ['7', ['1z']], ['8', ['2b']], ['9', ['3b']], ['10', ['s1-1']], ['11', ['s1-2a']], ['12', ['s1-3']], ['13', ['7']], ['14', ['s1-4']],
    ['15', ['4b']], ['16', ['5b']], ['17', ['s1-5']], ['18', ['s1-6']], ['19', ['6b', 's1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  incomeMap.forEach(([line, keys]) => {
    P[`${line}F`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    P[`${line}S`] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  P['20F'] = incomeMap.reduce((t, [l]) => t + P[`${l}F`], 0);
  P['20S'] = incomeMap.reduce((t, [l]) => t + P[`${l}S`], 0);
  // ---- Lines 21-29: adjustments. The federal column is the federal total; the Oregon column takes the residency split
  // of the adjustments (by days unless assigned), not the line 21S-26S formulas.
  P['29F'] = num(R['7']);
  P['28F'] = P['20F'] - P['29F'];
  P['28S'] = dollars(col('adj').state);
  P['29S'] = P['20S'] - P['28S'];
  // ---- Lines 30-34: additions and subtractions. Oregon column: the part tied to income in the Oregon column.
  P['30F'] = num(R['8']);
  // The Oregon column of the other income line already leaves out a loss from outside Oregon, so code 116 is not added again.
  const lossAdditionInColumn = federalNetOperatingLossDeduction(ctx.federal) ? 0 : asc('A-116');
  P['30S'] = dollars(asc('A-interest') * share('2b', '3b')) + dollars(asc('A-vehicle') * py.dayShare) + lossAdditionInColumn + asc('A-other')
    + (asc('A-139') ? dollars(lumpSumTotal(ctx, lumpSumLeftOutOfFederalIncome, 'receivedAsResident')) : 0);
  P['31F'] = P['29F'] + P['30F'];
  P['31S'] = P['29S'] + P['30S'];
  P['32F'] = num(R['11']);
  P['32S'] = dollars(P['32F'] * share('6b'));
  // Form OR-40-N: the tip, overtime and vehicle loan interest deductions are modifications (Publication OR-17 2025: code
  // 658 on line 41; codes 680 and 681, not multiplied by the Oregon percentage, on line 43), not subtractions.
  // Form OR-40-P (2025): the same three are modifications 656, 657 and 658 on Schedule OR-ASC-NP Section D, line 41,
  // in full (OR-17 2025, pp. 69-70).
  const pyMods = !nr && rules.partYearModifications;
  const nrMods = nr || pyMods ? asc('B-390') + asc('B-391') + asc('B-392') : 0;
  P['33F'] = num(R['12']) + num(R['13']) - nrMods;
  P['33S'] = dollars(num(R['12']) * share('s1-1')) + dollars(asc('B-315') * share('2b')) + dollars(asc('B-307') * share('4b', '5b'))
    + (nr || pyMods ? 0 : dollars((asc('B-390') + asc('B-391')) * share('1z')) + dollars(asc('B-392') * py.dayShare)) + asc('B-other');
  P['34F'] = P['31F'] - P['32F'] - P['33F'];
  P['34S'] = P['31S'] - P['32S'] - P['33S'];
  const pct = orPercentage(P['34S'], P['34F']);
  P['35-x1000'] = Math.round(pct * 1000);

  const chart = rules.brackets[orFilingStatus(ctx.input.filingStatus).chart];
  // Form OR-40-N lines 36-46 (2024 and 2025 forms; the line 42 worksheet in the instructions): the Oregon column less
  // the deduction, the federal tax subtraction and the modifications multiplied by the Oregon percentage, and (2025 line
  // 43) the tip and overtime modifications not multiplied, limited to the Oregon column; the chart tax on the rest.
  const N: Record<string, number> = {};
  if (nr) {
    N['36'] = P['34S'];
    N['37'] = num(R['16']);
    N['38'] = num(R['17']);
    N['39'] = num(R['18']);
    N['40'] = num(R['10']);
    N['41'] = asc('B-392');
    N['42'] = dollars((N['39'] + N['40'] + N['41']) * pct);
    N['43'] = dollars((asc('B-390') + asc('B-391')) * share('1z'));
    N['44'] = N['42'] + N['43'];
    N['45'] = Math.max(0, N['36'] - N['44']);
    P['45'] = dollars(chartBaseTax(N['45'], chart)); // Form OR-40-N line 46
  } else {
    // ---- Lines 36-45: deductions and tax as a full-year resident, then the Oregon percentage.
    P['36'] = P['34F'];
    P['37'] = num(R['16']);
    P['38'] = num(R['17']);
    P['39'] = num(R['18']);
    P['40'] = num(R['10']);
    // Line 41: Schedule OR-ASC-NP line D7. Codes 656 (tips), 657 (overtime) and 658 (vehicle loan interest) when the
    // year's OR-17 puts them there; other modifications are not figured.
    P['41'] = pyMods ? asc('B-390') + asc('B-391') + asc('B-392') : 0;
    P['42'] = P['39'] + P['40'] + P['41'];
    P['43'] = Math.max(0, P['36'] - P['42']);
    // Line 44: "Calculate your tax using the applicable formula in the tax rate chart" (Form OR-40-N / OR-40-P
    // instructions; the part-year booklet has no tax table, unlike Form OR-40 under $50,000).
    P['44'] = dollars(chartBaseTax(P['43'], chart));
    P['45'] = dollars(P['44'] * pct);
  }
  P['46'] = num(R['21']);
  P['47'] = num(R['22']);
  P['48'] = P['46'] + P['47'];
  P['49'] = P['45'] + P['48'];

  // ---- Lines 50-55 (OR-40-N 51-56): credits. Exemption credit, political contribution (809) and retirement income
  // (811) credits prorated; other standard credits typed as entered; then the credit for tax paid to another state
  // (code 802), limited by the Oregon tax after those credits, on the Oregon column's modified AGI (line 34S).
  P['50'] = dollars(num(R['25']) * pct);
  const political = dollars(num(R['26']) * pct);
  const retirement = dollars(asc('D-811') * pct);
  const before802 = political + retirement + asc('D-other');
  const osc = orOtherStateCredit(ctx, rules, { tax: Math.max(0, P['49'] - P['50'] - before802), income: P['34S'] });
  const credit802 = dollars(osc.total);
  P['51'] = before802 + credit802;
  P['52'] = P['50'] + P['51'];
  P['53'] = Math.max(0, P['49'] - P['52']);
  P['54'] = Math.min(P['53'], num(R['30']));
  P['55'] = P['53'] - P['54'];

  // ---- Payments and refundable credits (2025 lines 56-63; 2024 has no kicker line, 56-63 shifted up by one).
  const k = rules.kicker !== null && RL.kicker ? 0 : -1;
  const line = (n: number) => String(n + k);
  if (k === 0) P['56'] = num(R[RL.kicker as string]);
  P[line(57)] = num(R[RL.withholding]);
  P[line(58)] = num(R[RL.priorYear]);
  P[line(59)] = num(R[RL.estimated]);
  P[line(60)] = num(R[RL.k1]);
  P[`${line(61)}-federal`] = num(R[`${RL.eic}-federal`]);
  P[line(61)] = dollars(num(R[RL.eic]) * pct);
  P[line(62)] = dollars(num(R[RL.kids]) * pct);
  P['63'] = dollars((asc('F-896') + asc('F-897')) * pct) + asc('F-other');
  const payLines = (k === 0 ? ['56'] : []).concat([line(57), line(58), line(59), line(60), line(61), line(62), '63']);
  P['64'] = payLines.reduce((t, l) => t + (P[l] || 0), 0);
  P['65'] = Math.max(0, P['64'] - P['55']);
  P['66'] = Math.max(0, P['55'] - P['64']);
  P['70'] = P['66']; // penalties and interest (67-69) are not figured
  P['71'] = P['65'];
  const pay = panelRows(ctx, 'or-payments')[0] || {};
  let left = P['71'];
  const take = (v: unknown) => { const a = Math.min(left, dollars(pos(v))); left -= a; return a; };
  P['72'] = take(pay.applyToNextYear);
  P['73'] = take(pay.charitableCheckoff);
  P['74'] = take(pay.savingsPlanDeposit);
  P['75'] = P['72'] + P['73'] + P['74'];
  P['76'] = P['71'] - P['75'];

  if (nr) notes.unshift(`Nonresident: Form OR-40-N taxes your Oregon-source income (line 36, ${N['36'].toLocaleString('en-US')}) less your deduction, federal tax subtraction and modifications multiplied by your Oregon percentage (line 35, ${(pct * 100).toFixed(1)}%), on the rate chart (line 46, ${P['45'].toLocaleString('en-US')}).`);
  else notes.unshift(`Part-year resident (Oregon ${py.label}): Form OR-40-P figures the tax on all your taxable income as if you were a full-year resident (line 44, ${P['44'].toLocaleString('en-US')}) and multiplies it by your Oregon percentage (line 35, ${(pct * 100).toFixed(1)}%).`);
  notes.push('Adjustments in the Oregon column (lines 21S-28S) follow the residency split of the adjustments (by days unless you assign them), not the per-adjustment formulas of the instructions.');
  if (P['30S'] || P['33S'] || P['32S']) notes.push('Oregon additions and subtractions tied to income (municipal and U.S. interest, refunds, Social Security, federal pension, tips and overtime) count in the Oregon column in the proportion of that income in the Oregon column; additions, subtractions and credits you typed are taken as entered (enter credits marked PR in Publication OR-CODES already prorated).');
  osc.notes.forEach(n => notes.push(n));
  if (!nr && !rules.partYearModifications && ctx.year >= 2026 && (asc('B-390') || asc('B-391') || asc('B-392'))) notes.push(`The ${ctx.year} Form OR-40-P is not published yet: the tip, overtime and vehicle loan interest deductions are taken as line 33 subtractions in the proportion of your wages in the Oregon column. On the 2025 form they are modifications on line 41 (codes 656, 657 and 658), in full; check the ${ctx.year} form.`);
  if (nr && N['43']) notes.push('Line 43: the tip and overtime deductions are limited to the tips and overtime in the Oregon column; this return takes the federal deductions in the proportion of your wages in the Oregon column.');
  if (nr && P['46']) notes.push('Line 47: a nonresident figures installment interest only on obligations from dispositions of Oregon property; the amount entered is taken as it is.');
  if (pos(pay.politicalParty)) notes.push('Political party checkoff: Form OR-40-P has no line for it here; it is not taken from the refund.');

  // Form OR-40-N numbers every line from the tax on (OR-40-P line 45) one higher than Form OR-40-P.
  const ln = (l: string) => {
    const m = /^(\d+)(.*)$/.exec(l);
    return nr && m && Number(m[1]) >= 45 ? `${Number(m[1]) + 1}${m[2]}` : l;
  };
  if (RL.kicker) notes.forEach((n, i) => { if (n.startsWith('Oregon kicker:')) notes[i] = n.replace(`credited on line ${RL.kicker}`, `credited on line ${ln(k === 0 ? '56' : '62')}`); });
  const credits: StateCredit[] = [];
  const add = (id: string, l: string, label: string, amount: number, refundable: boolean) => { if (amount > 0) credits.push({ id, line: ln(l), label, amount, refundable }); };
  let room = P['49'];
  const nonref = (id: string, l: string, label: string, amount: number) => { const a = Math.min(room, amount); room -= a; add(id, l, label, a, false); };
  nonref('exemption', '50', 'Exemption credit, prorated', P['50']);
  nonref('political', '51', 'Political contribution credit (code 809), prorated', political);
  nonref('retirement_income', '51', 'Retirement income credit (code 811), prorated', retirement);
  nonref('or_asc_standard', '51', 'Other standard credits (Schedule OR-ASC-NP)', asc('D-other'));
  nonref('other_states', '51', 'Credit for income taxes paid to another state (Schedule OR-ASC-NP code 802)', credit802);
  nonref('carryforward', '54', 'Carryforward credits (Schedule OR-ASC-NP)', P['54']);
  if (k === 0) add('kicker', '56', 'Oregon surplus credit (kicker)', P['56'], true);
  add('eic', line(61), 'Oregon earned income credit, prorated', P[line(61)], true);
  add('kids', line(62), 'Oregon Kids Credit, prorated', P[line(62)], true);
  add('or_asc_refundable', '63', 'Refundable credits (Schedule OR-ASC-NP)', P['63'], true);
  const payments: StatePayment[] = full.payments.map(p => ({
    ...p,
    line: ln(p.line === RL.withholding ? line(57) : p.line === RL.priorYear ? line(58) : p.line === RL.estimated ? line(59) : p.line === RL.k1 ? line(60) : p.line || ''),
  }));
  const otherTaxes: StateLine[] = [];
  if (P['46']) otherTaxes.push({ line: ln('46'), label: 'Interest on certain installment sales', amount: P['46'] });
  if (P['47']) otherTaxes.push({ line: ln('47'), label: 'Tax recaptures (Schedule OR-ASC-NP)', amount: P['47'] });
  const out: Record<string, number> = nr ? { ...N } : {};
  Object.entries(P).forEach(([key, v]) => { out[ln(key)] = v; });
  Object.assign(out, osc.lines);
  const step = (l: string, label: string): StateLine => ({ line: ln(l), label, amount: P[l] || 0 });
  const nstep = (l: string, label: string): StateLine => ({ line: l, label, amount: N[l] || 0 });
  const steps: StateLine[] = [
    step('34F', 'Income after subtractions (federal column)'), step('34S', 'Income after subtractions (Oregon column)'),
    step('35-x1000', 'Oregon percentage (x 1,000)'),
    ...(nr ? [nstep('39', 'Deduction'), nstep('40', 'Federal tax liability subtraction'), nstep('42', 'Deductions and modifications x Oregon percentage'),
      nstep('45', 'Oregon taxable income'), step('45', 'Tax')]
      : [step('39', 'Deduction'), step('40', 'Federal tax liability subtraction'), step('43', 'Taxable income'), step('44', 'Tax on all taxable income'),
        step('45', 'Oregon income tax (x Oregon percentage)')]),
    step('50', 'Exemption credit'), step('51', 'Standard credits'), step('55', 'Tax after credits'), step('64', 'Payments and refundable credits'),
    step('66', 'Tax to pay'), step('76', 'Net refund'),
  ];
  return {
    ...full,
    startingPoint: nr
      ? { label: 'Form OR-40-N line 34F: income after subtractions (federal column)', amount: P['34F'] }
      : { label: 'Form OR-40-P line 34F: income after subtractions (federal column)', amount: P['34F'] },
    stateIncome: P['34S'],
    deductions: nr ? N['44'] : full.deductions,
    taxableIncome: nr ? N['45'] : P['43'],
    taxBeforeCredits: P['49'],
    credits,
    otherTaxes,
    payments,
    lines: out,
    steps,
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    creditBase: { income: P['34S'], tax: Math.max(0, P['55'] + credit802) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'or-facts', section: 'adjustments', title: 'Oregon facts',
    officialTitle: 'Form OR-40 lines 6a-6d, 12, 21, 26; Kids Credit; EIC',
    shortExplanation: 'Facts the federal return does not hold: severe disability exemptions, children with a qualifying disability, political contributions, the part of your state refund that is not from Oregon, and, if your dependents are not listed with birth dates, how many are age 5 or younger.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'severeDisability', label: 'You have a severe disability (physician\'s letter)', kind: 'check' },
      { key: 'spouseSevereDisability', label: 'Your spouse has a severe disability', kind: 'check' },
      { key: 'disabledChildren', label: 'Dependent children (21 or younger) with a qualifying disability (IEP / IFSP)', kind: 'number' },
      { key: 'mfsSpouseNoIncome', label: 'Married filing separately: your spouse had no income', kind: 'check' },
      { key: 'politicalContributions', label: 'Line 26: cash contributions to Oregon political parties, candidates or PACs', kind: 'money' },
      { key: 'nonOregonRefund', label: 'Part of your state and local tax refund (Schedule 1 line 1) that is not from Oregon', kind: 'money' },
      { key: 'installmentInterest', label: 'Line 21: interest on certain installment sales', kind: 'money' },
      { key: 'childrenUnder6', label: 'Dependents not listed with birth dates: number age 5 or younger', kind: 'number' },
      { key: 'dependentUnder3', label: 'Dependents not listed with birth dates: one is under age 3', kind: 'check' },
      { key: 'otherHouseholdIncome', label: 'Retirement income credit: household income not in federal AGI (veterans\' benefits, gifts, nontaxable pensions)', kind: 'money' },
      { key: 'nonresidentAlien', label: 'Non-U.S. citizen without permanent resident status (standard deduction $0)', kind: 'check' },
    ],
  },
  {
    key: 'or-retirement', section: 'adjustments', title: 'Oregon federal pension subtraction',
    officialTitle: 'Schedule OR-ASC subtraction code 307',
    shortExplanation: 'A federal (civil service or military) pension earned partly before October 1, 1991 is subtracted in that proportion. Mark each such 1099-R with the percentage from the OR-17 worksheet (months before October 1, 1991 / total months).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Payer', kind: 'select', options: [['federal', 'Federal pension (civil service or military)'], ['other', 'Other']] },
      { key: 'pre1991Percent', label: 'Subtraction percentage (service before October 1, 1991)', kind: 'number' },
    ],
  },
  {
    key: 'or-interest-facts', section: 'adjustments', title: 'Oregon interest facts',
    officialTitle: 'Schedule OR-ASC additions and subtraction code 315',
    shortExplanation: 'Oregon taxes other states\' bond interest (1099-INT box 8, 1099-DIV box 12 are added for you) and exempts U.S. bond interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'oregonObligationInterest', label: 'Part of box 8 / box 12 interest from Oregon bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationIncomeOther', label: 'Other U.S. bond interest in federal AGI (e.g. the Treasury part of fund dividends)', kind: 'money' },
    ],
  },
  {
    key: 'or-asc', section: 'adjustments', title: 'Other Oregon additions, subtractions and credits (Schedule OR-ASC)',
    officialTitle: 'Schedule OR-ASC Sections A-F',
    shortExplanation: 'Schedule OR-ASC items the return does not figure, one row per code with its amount (see Publication OR-CODES): military pay, Oregon 529 deposits, the working family household and dependent care credit, carryforward credits.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add OR-ASC line',
    fields: [
      { key: 'section', label: 'Section', kind: 'select', options: [['addition', 'A: addition'], ['subtraction', 'B: subtraction'], ['recapture', 'C: tax recapture'], ['standard_credit', 'D: standard credit'], ['carryforward_credit', 'E: carryforward credit used'], ['refundable_credit', 'F: refundable credit (e.g. WFHDC 895, PTE-E 900)']] },
      { key: 'code', label: 'Code', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'or-deduction', section: 'itemized', title: 'Oregon standard or itemized deduction (Schedule OR-A)',
    officialTitle: 'Form OR-40 lines 16-18 • Schedule OR-A',
    shortExplanation: 'Oregon itemized deductions follow your federal Schedule A, without Oregon income tax. Enter Oregon income tax you paid in the year other than withholding (estimated payments, last year\'s balance) so it is taken out.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Oregon itemized deductions']] },
      { key: 'oregonIncomeTaxPaid', label: 'Oregon income tax paid in the year other than withholding (included in federal state and local income taxes)', kind: 'money' },
      { key: 'otherMiscellaneous', label: 'Line 22: other miscellaneous deductions not on the federal inputs', kind: 'money' },
      federalLossesInTypedAmountField('the line 22 amount'),
      { key: 'spouseItemizes', label: 'Married filing separately: my spouse itemizes for Oregon', kind: 'check' },
    ],
  },
  {
    key: 'or-kicker', section: 'credits', title: 'Oregon kicker (surplus credit)',
    officialTitle: 'Form OR-40 line 32 (2025) • kicker worksheet',
    shortExplanation: 'For 2025 the kicker is 9.863% of your 2024 Oregon tax before credits (2024 OR-40 line 24) less any credit for tax paid to another state (codes 802, 815). Use "What\'s My Kicker" on Revenue Online, or the worksheet if your filing status changed.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'priorTaxBeforeCredits', label: 'Last year\'s Oregon tax before credits (OR-40 line 24)', kind: 'money' },
      { key: 'priorOtherStateCredit', label: 'Last year\'s credit for tax paid to another state (codes 802, 815)', kind: 'money' },
      { key: 'kickerAmount', label: 'Or: the kicker amount from Revenue Online or the prorated worksheet', kind: 'money' },
      { key: 'donate', label: 'Donate the kicker to the State School Fund (line 55)', kind: 'check' },
    ],
  },
  {
    key: 'or-savings', section: 'credits', title: 'Oregon 529 and ABLE contribution credits',
    officialTitle: 'Schedule OR-ASC credit codes 896 and 897',
    shortExplanation: 'A refundable credit for contributions to an Oregon higher education savings plan or an Oregon ABLE account: a percentage of the contributions set by your AGI (100% to $30,000 down to 5% over $250,000), at most $180 ($360 joint) for each.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'plan529Contributions', label: 'Contributions to Oregon higher education savings plan accounts this year', kind: 'money' },
      { key: 'ableContributions', label: 'Contributions to Oregon ABLE accounts this year', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('OR'),
    title: 'Oregon estimated and other payments',
    officialTitle: 'Form OR-40 payments and lines 48-51',
    fields: [
      ...(paymentsPanel('OR').fields || []),
      { key: 'pteEstimated', label: 'Estimated payments from Schedule OR-K-1 line 20', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 48: refund to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'charitableCheckoff', label: 'Line 49: charitable checkoff donations (Schedule OR-DONATE)', kind: 'money' },
      { key: 'politicalParty', label: 'Line 50: political party $3 checkoff', kind: 'money' },
      { key: 'savingsPlanDeposit', label: 'Line 51: deposit to an Oregon savings plan (Schedule OR-529)', kind: 'money' },
    ],
  },
];

export const OR: StateModule<OrYearRules> = {
  code: 'OR',
  name: 'Oregon',
  forms: { resident: 'Form OR-40', nonresident: 'Form OR-40-N' },
  years: OR_RULES,
  computeResident: computeOr,
  partYear: { method: 'income_ratio', form: 'Form OR-40-P (part-year resident)', compute: computeOrPartYear },
  nonresident: { method: 'prorated_deductions', form: 'Form OR-40-N', compute: computeOrPartYear },
  otherStateCredit: { form: 'Schedule OR-ASC / OR-ASC-NP credit code 802', nonresidentCreditFor: OR_NONRESIDENT_CREDIT_FOR, compute: orOtherStateCredit },
  // Pre-M2: Oregon-source income less the full standard deduction, on the year's chart (the old table used the 2024
  // single brackets for every year, doubled for joint filers).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = orFilingStatus(status);
    const deduction = rules.standardDeduction[st.key];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: orTax(taxable, st.chart, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // ORS 316.028; Publication OR-17: figured as the federal one, without a loss from outside Oregon while a
    // nonresident; the difference is addition 116.
    netOperatingLoss: {
      kind: 'part_allowed',
      amountOfFederalDeductionAllowed: contextOfReturn => federalNetOperatingLossDeduction(contextOfReturn.federal) - typedNetOperatingLossAddition(contextOfReturn),
      isPartNotAllowedFromOutsideState: true,
      sentenceOnReturn: () => 'Oregon does not allow a loss from sources outside Oregon while you were a nonresident, and leaves U.S. bond interest out of the loss: enter the part that is not allowed as an Oregon addition with code 116.',
    },
  },
  reciprocalWith: [], // Oregon has no reciprocal wage agreement with any state
  panels: PANELS,
};
