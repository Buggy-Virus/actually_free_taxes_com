/**
 * Georgia (WP-S1): resident Form 500 for tax years 2024, 2025 and 2026, line by line, with Schedule 1 (adjustments,
 * the retirement income exclusion and the military retirement income exclusion worksheets) and the low income credit.
 *
 * Sources, read 2026-11-30 on dor.georgia.gov:
 * - 2024 and 2025 IT-511 Individual Income Tax Booklets (document/document/<year>-it-511-individual-income-tax-booklet):
 *   Form 500 line instructions (pp. 15-19), Schedule 1 additions and subtractions (pp. 20-25), the retirement exclusion
 *   (pp. 21, 24), the low income credit worksheet (p. 35), IND-CR 202 (child and dependent care, 30% for 2024, 50% for
 *   2025).
 * - 2024 and 2025 Form 500 (apps.dor.ga.gov/FillableForms/webpdf/examples/<year>GA500.pdf): line numbers, Schedule 1
 *   pages 1-3.
 * - "Important Tax Updates" (dor.georgia.gov/taxes/important-tax-updates): 2026 rate 4.99%, standard deduction $15,000
 *   ($30,000 married filing jointly), the 2026 exemption of up to $1,750 each of overtime and tipped wages.
 * The 2026 Form 500 and IT-511 are not published; the other 2026 figures are carried from 2025 (see GA_RULES[2026]).
 *
 * Part-year residents (WP-M1): Form 500 Schedule 3, the branch on `ctx.partYear` in computeGa (`gaSchedule3`). Sources,
 * read 2026-12-02: 2024 and 2025 IT-511 booklets (Residency status, Part-year residents, Schedule 3 instructions and its
 * worked example p. 26, the part-year retirement exclusion and its example p. 24, the low income and itemizer credits).
 *
 * Nonresidents and the other state(s) tax credit (WP-M2), read 2026-12-04 in the 2024 and 2025 IT-511 booklets (Filing
 * Requirements: "Part-year residents and nonresidents who work in Georgia or receive income from Georgia sources are
 * required to file Georgia Form 500 and complete Form 500 Schedule 3"; Schedule 3 instructions; Line 18; the Worksheet
 * for Other State(s) Tax Credit, p. 34, for full-year and part-year residents): a nonresident files Form 500 with
 * Schedule 3 (Column C the income from Georgia sources), and the credit is the worksheet (`gaOtherStateCredit`), with
 * several states' income and tax added together ("use the total of the other state's income").
 *
 * Left to other packages: the return itself (WP-O3). Georgia has no local income taxes and no reciprocity agreements.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { alimonyReceivedAmounts } from './alimony-amounts.js';
import { federalBusinessLossThreshold, federalExcessBusinessLoss, federalExcessBusinessLossIsTyped, netBusinessIncomeForLossLimit, stateExcessBusinessLoss } from './excess-business-loss.js';
import type { StateExcessBusinessLoss } from './excess-business-loss.js';
import type { PartYearInfo } from './residency.js';
import { noteForTypedAmountsWithoutPerson } from './typed-amounts-of-each-spouse.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { amountTypedOnFormLine, form4797Amounts, creditableReturns, dollars, num, otherStateBase, sourcedWhileResident, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, r2, sourceStateOf, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { lumpSumTaxedAmount, lumpSumTotal } from './lump-sum-distribution.js';

const DOR = 'https://dor.georgia.gov/document/document';
const FORMS = 'https://apps.dor.ga.gov/FillableForms/webpdf/examples';
const UPDATES = 'https://dor.georgia.gov/taxes/important-tax-updates';

export interface GaYearRules extends StateYearRulesBase {
  /** Line 16: "Multiply Line 15c by 5.19%. Round to nearest dollar." */
  rate: number;
  /** Line 11, by Form 500 filing status letter. */
  standardDeduction: { joint: number; other: number };
  /** Line 14: per dependent on line 7c. */
  dependentExemption: number;
  /** Schedule 1 page 2: maximum exclusion by age, and the earned income part. */
  retirement: { age62to64OrDisabled: number; age65: number; maxEarned: number };
  /** Schedule 1 page 3: base and total military retirement exclusion and the Georgia earned income threshold. */
  military: { base: number; total: number; earnedOver: number };
  /** Schedule 1 subtraction 15: Path2College per beneficiary. */
  path2College: { joint: number; other: number };
  organDonationMax: number;
  /** Low income credit worksheet: federal AGI below which it applies, and the credit table. */
  lowIncome: { below: number; table: { below: number; credit: number }[] };
  /** IND-CR 202: share of the federal child and dependent care credit. */
  childCareRate: number;
  /** Line 19: resident (2024) / eligible (2025) itemizer credit, per taxpayer. */
  itemizerCredit: number;
  /** 2026: overtime and tipped wages exempted, each up to this amount; null before 2026. */
  overtimeTipsMax: number | null;
  /** Line 15b: share of income before the NOL that NOLs from 2018 on may offset. */
  nolLimit: number;
  provisional: string[];
}

const LOW_INCOME_TABLE = [
  { below: 6000, credit: 26 }, { below: 8000, credit: 20 }, { below: 10000, credit: 14 }, { below: 15000, credit: 8 }, { below: 20000, credit: 5 },
];
const COMMON = {
  dependentExemption: 4000,
  retirement: { age62to64OrDisabled: 35000, age65: 65000, maxEarned: 5000 },
  military: { base: 17500, total: 35000, earnedOver: 17500 },
  path2College: { joint: 8000, other: 4000 },
  organDonationMax: 25000,
  lowIncome: { below: 20000, table: LOW_INCOME_TABLE },
  itemizerCredit: 300,
  nolLimit: 0.8,
};

export const GA_RULES: Partial<Record<TaxYear, GaYearRules>> = {
  2024: {
    sources: [`${DOR}/2024-it-511-individual-income-tax-booklet/download`, `${FORMS}/2024GA500.pdf`],
    ...COMMON,
    rate: 0.0539, // 2024 Form 500 line 16: "Multiply Line 15c by 5.39%"
    standardDeduction: { joint: 24000, other: 12000 },
    childCareRate: 0.30, // 2024 IND-CR 202 line 3: "(Line 1 x .30)"
    overtimeTipsMax: null,
    provisional: [],
  },
  2025: {
    sources: [`${DOR}/2025-it-511-individual-income-tax-booklet/download`, `${FORMS}/2025GA500.pdf`],
    ...COMMON,
    rate: 0.0519, // 2025 booklet What's New and line 16: 5.19%
    standardDeduction: { joint: 24000, other: 12000 }, // line 11: $24,000 B; $12,000 A, C, D
    childCareRate: 0.50, // 2025 IND-CR 202 line 2: "Georgia allowable rate 50%"
    overtimeTipsMax: null,
    provisional: [],
  },
  // 2026: the Form 500 and IT-511 are not published (2026GA500.pdf and the 2026 booklet returned 404 on 2026-11-30).
  // From DOR's Important Tax Updates: "flat rate of 4.99%", standard deduction "$15,000 for single taxpayers, heads of
  // households, and married taxpayers filing separately, or $30,000 for married taxpayers filing jointly", and "up to
  // $1,750 of each [overtime and tipped wages] may be exempted". Everything else is the 2025 figure.
  2026: {
    sources: [UPDATES, `${DOR}/2025-it-511-individual-income-tax-booklet/download`],
    ...COMMON,
    rate: 0.0499,
    standardDeduction: { joint: 30000, other: 15000 },
    childCareRate: 0.50,
    overtimeTipsMax: 1750,
    provisional: [
      'The 2026 Georgia Form 500 is not published yet: the rate (4.99%), standard deduction and the overtime and tips exemption are from DOR\'s 2026 tax updates; the $4,000 dependent exemption, the retirement and military exclusions, the low income credit table, the 50% child care credit, the itemizer credit and the Path2College limits are the 2025 figures, and the overtime and tips exemption is applied once per return.',
    ],
  },
};

/** Form 500 line 5: A single, B married filing jointly, C married filing separately, D head of household or QSS. */
export function gaFilingStatus(status: FilingStatus): { code: 'A' | 'B' | 'C' | 'D'; label: string } {
  if (status === 'married_joint') return { code: 'B', label: 'Married filing jointly' };
  if (status === 'married_separate') return { code: 'C', label: 'Married filing separately' };
  if (status === 'head_of_household' || status === 'qualifying_surviving_spouse') return { code: 'D', label: 'Head of household or qualifying surviving spouse' };
  return { code: 'A', label: 'Single' };
}

/** Low income credit worksheet line 5: the credit per exemption for a federal AGI (none at $20,000 or more). */
export function gaLowIncomeCreditPer(agi: number, t: GaYearRules['lowIncome']): number {
  const row = t.table.find(r => agi < r.below);
  return row ? row.credit : 0;
}

/** Schedule 1 page 2, lines 1-17, for one person. */
export function gaRetirementExclusion(i: { wages: number; otherEarned: number; unearned: number; max: number }, maxEarned: number): Record<string, number> {
  const L: Record<string, number> = {};
  L['1'] = dollars(i.wages);
  L['2'] = dollars(i.otherEarned);
  L['3'] = L['1'] + L['2'];
  L['4'] = maxEarned;
  L['5'] = Math.max(0, Math.min(L['3'], L['4']));
  L['14'] = Math.max(0, dollars(i.unearned));
  L['15'] = L['5'] + L['14'];
  L['16'] = i.max;
  L['17'] = Math.min(L['15'], L['16']);
  return L;
}

/** Schedule 1 page 3, lines 1-8, for one person under 62. */
export function gaMilitaryExclusion(militaryRetirement: number, gaEarned: number, m: GaYearRules['military']): Record<string, number> {
  const L: Record<string, number> = {};
  L['1'] = dollars(militaryRetirement);
  L['2'] = m.base;
  L['3'] = Math.min(L['1'], L['2']);
  L['6'] = dollars(gaEarned);
  L['7'] = m.total;
  L['8'] = L['1'] > m.base && L['6'] > m.earnedOver ? Math.min(L['1'], L['7']) : L['3'];
  return L;
}

/** The share of federal lines that is in the state's column (days of residence when the lines are zero). */
function columnShare(py: PartYearInfo, keys: string[]): number {
  const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
  return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.state), 0) / f)) : py.dayShare;
}

const round4 = (x: number) => Math.round(x * 10000 + 1e-9) / 10000;

/**
 * Form 500 Schedule 3 (IT-511 p. 26): lines 1-8 in Column A (income as if a Georgia resident) and Column C (Georgia
 * income: received while a resident or from Georgia sources, the split's state column); Column B = A - C. Line 9 =
 * line 8 C / line 8 A: 0 when Georgia AGI is zero or less, 100% when the adjusted federal AGI is zero or less, never more
 * than 100%; four places (the booklet example: 39,093 / 49,500 = 78.98%). Line 13 = (deduction + exemptions) x line 9.
 */
export function gaSchedule3(py: PartYearInfo, line7: { A: number; C: number }, deduction: number, exemptions: number): Record<string, number> {
  const L: Record<string, number> = {};
  const col = (keys: string[], f: 'federal' | 'state') => dollars(keys.reduce((t, k) => t + num(py.lines[k]?.[f]), 0));
  const other = ['s1-1', 's1-2a', '7', 's1-4', '4b', '5b', 's1-5', 's1-6', 's1-7', '6b', 's1-8a', 's1-8b', 's1-8p', 's1-8z'];
  const rows: [string, string[]][] = [['1', ['1z']], ['2', ['2b', '3b']], ['3', ['s1-3']], ['4', other]];
  rows.forEach(([l, keys]) => { L[`${l}A`] = col(keys, 'federal'); L[`${l}C`] = col(keys, 'state'); });
  L['6A'] = col(['adj'], 'federal'); L['6C'] = col(['adj'], 'state');
  L['7A'] = line7.A; L['7C'] = line7.C;
  ['A', 'C'].forEach(c => {
    L[`5${c}`] = L[`1${c}`] + L[`2${c}`] + L[`3${c}`] + L[`4${c}`];
    L[`8${c}`] = L[`5${c}`] - L[`6${c}`] + L[`7${c}`];
  });
  ['1', '2', '3', '4', '5', '6', '7', '8'].forEach(l => { L[`${l}B`] = L[`${l}A`] - L[`${l}C`]; });
  const ratio = L['8C'] <= 0 ? 0 : L['8A'] <= 0 ? 1 : Math.min(1, round4(L['8C'] / L['8A']));
  L['9-x10000'] = Math.round(ratio * 10000);
  L['10'] = deduction;
  L['11'] = exemptions;
  L['12'] = L['10'] + L['11'];
  L['13'] = dollars(L['12'] * ratio);
  L['14'] = L['8C'] - L['13'];
  return L;
}

/**
 * IRC 461(l) under Georgia law (IT-511 2024 and 2025, Schedule 4 Part I line 7): "compute the business income and deductions
 * pursuant to the I.R.C. as defined for Georgia purposes (with the I.R.C. Section 168(k) disallowance, etc.)", then apply the
 * limit "in the same manner as was required before the CARES Act", so wages count as business income. It is figured on
 * income from everywhere (Schedule 3 Column A, "as if you were a Georgia resident").
 */
function gaBusinessLossLimit(stateReturnContext: StateContext): { georgiaBusinessLoss: StateExcessBusinessLoss; excessLossDifference: number } {
  const depreciationAddedBack = dollars(panelRows(stateReturnContext, 'ga-additions').filter(typedAdditionRow => String(typedAdditionRow.line) === '3').reduce((sumSoFar, typedAdditionRow) => sumSoFar + pos(typedAdditionRow.amount), 0));
  const georgiaDepreciationDifference = depreciationAddedBack - dollars(panelSum(stateReturnContext, 'ga-depreciation'));
  const georgiaBusinessLoss = stateExcessBusinessLoss(netBusinessIncomeForLossLimit(stateReturnContext) + georgiaDepreciationDifference, pos(stateReturnContext.federal.incomeLines?.['1z']), federalBusinessLossThreshold(stateReturnContext));
  return { georgiaBusinessLoss, excessLossDifference: federalExcessBusinessLossIsTyped(stateReturnContext) ? 0 : georgiaBusinessLoss.excessBusinessLoss - dollars(federalExcessBusinessLoss(stateReturnContext)) };
}

/**
 * Schedule 3 Column C: the Georgia part of the difference follows the federal adjustment, or the business losses without
 * one. "Column A must equal Column B plus Column C", so one limit is divided between the columns.
 */
const gaColumnCExcessLossDifference = (georgiaIncomeSplit: PartYearInfo, excessLossDifference: number): number =>
  dollars(excessLossDifference * columnShare(georgiaIncomeSplit, num(georgiaIncomeSplit.lines['s1-8p']?.federal) ? ['s1-8p'] : ['s1-3', 's1-4', 's1-5', 's1-6']));

/** The excess business loss in Georgia income: the federal adjustment with the Georgia difference. */
function gaExcessBusinessLossInIncome(stateReturnContext: StateContext): number {
  const { excessLossDifference } = gaBusinessLossLimit(stateReturnContext);
  const georgiaIncomeSplit = stateReturnContext.partYear || stateReturnContext.nonresident;
  return georgiaIncomeSplit ? num(georgiaIncomeSplit.lines['s1-8p']?.state) + gaColumnCExcessLossDifference(georgiaIncomeSplit, excessLossDifference) : federalExcessBusinessLoss(stateReturnContext) + excessLossDifference;
}

/**
 * Worksheet for Other State(s) Tax Credit (IT-511 2024 and 2025, p. 34), one worksheet with the other states' income and
 * tax added together (Line 18: "If you paid tax to more than one state, use the total of the other state's income").
 * Full-year residents: line 1 the other states' adjusted gross income (the income received while a resident and sourced
 * to them, at most the income each taxed), line 2 Georgia AGI (`home.income`, Form 500 line 10), line 3 = 1 / 2, line 6
 * the deduction plus the dependent exemption (`home.deductions`, lines 4-5), line 7 = 6 x 3, line 8 = 1 - 7, line 9 the
 * tax at the Georgia rate, line 10 the tax shown on the other returns (after their credits), line 11 the lesser of 9
 * and 10. Part-year residents: line 1 the income earned in other states while a Georgia resident, line 2 Schedule 3
 * line 8 Column C, line 4 Schedule 3 line 13 (`home.deductions`), lines 5-9 as full-year lines 7-11, the other state's
 * tax prorated to the Georgia-period income when its return also covers the nonresident period. The ratio is kept to
 * four places (the worksheet prints a percentage without a rounding rule; session's reading, as Schedule 3 line 9).
 * Nonresidents get no credit. The total is limited to `home.tax` (line 16 less line 17c).
 */
export function gaOtherStateCredit(ctx: StateContext, rules: GaYearRules, home: OtherStateCreditHome & { deductions?: number }): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const per: { state: string; income: number; tax: number }[] = [];
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const sourced = dollars(sourcedWhileResident(ctx, r)['11'] || 0);
    const income = Math.max(0, Math.min(sourced, base.income > 0 ? dollars(base.income) : sourced));
    if (income <= 0) return;
    const tax = py && base.income > income ? dollars(base.tax * income / base.income) : dollars(base.tax);
    per.push({ state: r.state, income, tax });
  });
  if (!per.length || home.income <= 0) return out;
  const W: Record<string, number> = {};
  const n = py ? { r: '3', d: '4', s: '5', i: '6', t: '7', p: '8', c: '9' } : { r: '3', d: '6', s: '7', i: '8', t: '9', p: '10', c: '11' };
  W['1'] = Math.min(home.income, per.reduce((t, x) => t + x.income, 0));
  W['2'] = home.income;
  const ratio = Math.min(1, round4(W['1'] / W['2']));
  W[`${n.r}-x10000`] = Math.round(ratio * 10000);
  W[n.d] = dollars(pos(home.deductions));
  W[n.s] = dollars(W[n.d] * ratio);
  W[n.i] = Math.max(0, W['1'] - W[n.s]);
  W[n.t] = dollars(W[n.i] * rules.rate);
  W[n.p] = per.reduce((t, x) => t + x.tax, 0);
  W[n.c] = Math.min(W[n.t], W[n.p]);
  out.total = Math.min(W[n.c], Math.max(0, home.tax));
  Object.entries(W).forEach(([k, v]) => { out.lines[`OSW-${k}`] = v; });
  let left = out.total;
  per.forEach((x, i) => {
    out.lines[`OSW-${x.state}-1`] = x.income;
    out.lines[`OSW-${x.state}-${n.p}`] = x.tax;
    // The worksheet gives one total; the credit is shown per state in proportion to the tax paid there.
    const allowed = i === per.length - 1 ? left : Math.min(left, dollars(out.total * (W[n.p] ? x.tax / W[n.p] : 0)));
    left -= allowed;
    out.credited.push({ fromState: x.state, sourceTaxPaid: x.tax, homeAttributableTax: dollars(W[n.t] * (W['1'] ? x.income / W['1'] : 0)), creditAllowed: allowed });
  });
  out.notes.push(`Worksheet for Other State(s) Tax Credit (${py ? 'part-year residents' : 'full-year residents'}): line 1 is the income ${py ? 'earned in the other state(s) while a Georgia resident' : 'sourced to and taxed by the other state(s)'} (wages where you worked, property where it is), and line ${n.p} is the tax on the other state's return as this app figures it, after its credits. Include a copy of each other state's return, or the credit is not allowed.`);
  return out;
}

const ageAtYearEnd = (dob: string | undefined, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** Notes for amounts entered in panels Georgia no longer reads (the generic panels used before this module). */
function unusedPanelNotes(ctx: StateContext, keys: string[]): string[] {
  const out: string[] = [];
  ctx.panels.forEach(p => {
    if (keys.includes(p.itemKey) || !(num(p.amount) || (p.rows || []).length)) return;
    if (p.itemKey === 'ga-retirement-excl') out.push('The retirement exclusion typed under the old Georgia input is not used: it is now figured from your income, ages and 1099-Rs (Schedule 1 page 2).');
    else if (p.itemKey === 'ga-child-care-credit') out.push('The child care credit typed under the old Georgia input is not used: it is now figured from your federal Form 2441.');
    else out.push(`An amount entered under "${p.itemKey}" before Georgia had its own inputs is not used: enter it again under the Georgia input it belongs to.`);
  });
  const legacy = ctx.input.stateSpecific?.[ctx.code];
  if (legacy && (num(legacy.otherIncome) || num(legacy.adjustments) || num(legacy.credits) || num(legacy.itemizedDeductions))) {
    out.push('Georgia amounts typed in the old one-line state fields are not used: enter them under the Georgia inputs.');
  }
  return out;
}

const OTHER_SUBTRACTIONS: [string, string][] = [
  ['hdhp', 'High deductible health plan premiums not deducted federally (subtraction 19)'],
  ['organ', 'Organ donation expenses, up to $25,000 (subtraction 18)'],
  ['combat', 'Combat zone or border defense pay of National Guard / reserves in AGI (subtraction 17)'],
  ['entity_tax', 'Pass-through income taxed at the entity level, in Georgia (PTEDED) or another state (subtraction 11, 28)'],
  ['federal_changes', 'Adjustments due to federal tax changes (subtraction 16)'],
  ['other', 'Other Schedule 1 subtraction (specify)'],
];

function computeGa(ctx: StateContext, rules: GaYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const fedStatus = input.filingStatus;
  const joint = fedStatus === 'married_joint';
  const status = gaFilingStatus(fedStatus);
  const notes: string[] = unusedPanelNotes(ctx, PANELS.map(p => p.key).concat(['ga-529-deduction']));
  const L: Record<string, number> = {};
  const S: Record<string, number> = {}; // Schedule 1
  const agi = federalAdjustedGrossIncomeOnForm(fed);
  const fedLines = fed.incomeLines || {};
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const tp = input.taxpayer || {};
  const sp = input.spouse || {};
  const ages: Record<PersonRole, number | null> = { taxpayer: ageAtYearEnd(tp.dateOfBirth, ctx.year), spouse: ageAtYearEnd(sp.dateOfBirth, ctx.year) };

  // ---- Lines 7a-7c: dependents (federal rules) and unborn dependents (LIFE Act).
  L['7a'] = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent).length
    : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
  L['7b'] = Math.max(0, Math.round(panelSum(ctx, 'ga-unborn-dependents', 'count')));
  L['7c'] = L['7a'] + L['7b'];
  L['8'] = dollars(agi);

  // ---- Schedule 1 additions.
  const gaExempt = panelSum(ctx, 'ga-exempt-interest', 'georgiaPortion');
  S['1'] = dollars(Math.max(0, pos(fedLines['2a']) - gaExempt));
  const adds = panelRows(ctx, 'ga-additions');
  ['2', '3', '4', '5'].forEach(k => { S[k] = dollars(adds.filter(r => String(r.line || '5') === k).reduce((s, r) => s + pos(r.amount), 0)); });
  // Line 2: "Lump sum distributions from employee benefit plans reported on IRS Form 4972."
  const typedLumpSum = S['2'];
  if (!typedLumpSum) S['2'] = dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  // Line 4: "Net operating loss carryover deducted on Federal return" (IT-511 2024 and 2025).
  S['4'] = dollars(federalNetOperatingLossAddBack(ctx));
  // The Georgia excess business loss: the difference from federal line 8p is an addition (line 5) or a subtraction (line 12).
  const { georgiaBusinessLoss, excessLossDifference } = gaBusinessLossLimit(ctx);
  S['5-excess-business-loss'] = Math.max(0, excessLossDifference);
  S['12-excess-business-loss'] = Math.max(0, -excessLossDifference);
  if (federalExcessBusinessLossIsTyped(ctx)) notes.push('Your federal excess business loss is an amount you typed, so Georgia\'s is taken to be the same. Georgia figures it with its own depreciation and with wages as business income: enter any difference under the Georgia additions or subtractions.');
  else if (excessLossDifference) notes.push(`Georgia excess business loss = the net business loss with Georgia depreciation, less wages, over the limit: business income or loss ${dollars(georgiaBusinessLoss.netBusinessIncome).toLocaleString('en-US')} + wages ${dollars(georgiaBusinessLoss.wagesCountedAsBusinessIncome).toLocaleString('en-US')} + limit ${georgiaBusinessLoss.businessLossThreshold.toLocaleString('en-US')}, so ${georgiaBusinessLoss.excessBusinessLoss.toLocaleString('en-US')} is over it. The federal amount is ${dollars(federalExcessBusinessLoss(ctx)).toLocaleString('en-US')}; the difference is on Schedule 1 line ${excessLossDifference > 0 ? '5' : '12'}. Counting wages is this app's reading of Georgia's rule (the law before the CARES Act).`);
  S['5'] += S['5-excess-business-loss'];
  S['6'] = S['1'] + S['2'] + S['3'] + S['4'] + S['5'];

  // ---- Schedule 1 subtractions. 1099-R facts: military retirement (page 3, under 62).
  const rFacts = panelRows(ctx, 'ga-retirement');
  const military: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const ira: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const pensions: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const f = rFacts.find(r => String(r.sourceId) === String(d.id)) || {};
    const who = ownerOf(d);
    if (f.military) military[who] += d.taxable;
    else if (d.line === 'ira') ira[who] += d.taxable;
    else pensions[who] += d.taxable;
  });
  const earned: Record<PersonRole, { wages: number; se: number }> = {
    taxpayer: { wages: num(fed.personIncome?.taxpayer?.wages), se: num(fed.personIncome?.taxpayer?.selfEmploymentProfit) },
    spouse: { wages: num(fed.personIncome?.spouse?.wages), se: num(fed.personIncome?.spouse?.selfEmploymentProfit) },
  };
  if (!joint) { earned.taxpayer.wages += earned.spouse.wages; earned.taxpayer.se += earned.spouse.se; }
  // Lines 7b / 7e: military retirement exclusion for a person under 62 (age at the end of the year).
  const M: Record<PersonRole, Record<string, number>> = { taxpayer: {}, spouse: {} };
  const militaryExcluded: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  people.forEach(p => {
    const age = ages[p];
    if (military[p] <= 0) return;
    if (age !== null && age < 62) {
      M[p] = gaMilitaryExclusion(military[p], earned[p].wages + earned[p].se, rules.military);
      militaryExcluded[p] = M[p]['8'];
    }
    // Military retirement not excluded on page 3 is a taxable pension for the retirement exclusion.
    pensions[p] += military[p] - militaryExcluded[p];
  });
  // Lines 7a / 7d (7c / 7f for a disability): retirement income exclusion, age 62 or older or permanently disabled.
  // Unearned income by owner: taxable interest other than U.S. obligation interest (subtracted on line 10), ordinary
  // dividends, alimony, capital gains (federal line 7 split by owner), other income entered, taxable IRAs and pensions,
  // rents, royalties and passive K-1 income (booklet p. 24: income not taxable to Georgia is left out).
  const unearned: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  sources.forEach(s => {
    const who = ownerOf(s);
    if (s.type === '1099-INT') unearned[who] += Math.max(0, num(s.amount) - pos(s.accruedInterestPaid) - pos(s.nomineeAmount) - pos(s.earlyWithdrawalPenalty));
    else if (s.type === '1099-DIV') unearned[who] += Math.max(0, num(s.amount) - pos(s.nomineeAmount));
    else if (s.type === 'Schedule K-1') unearned[who] += num(s.amount);
  });
  unearned.taxpayer += pos(input.otherIncome?.interest);
  unearned[ownerOf({ owner: input.adjustments?.earlyWithdrawalPenaltyOwner || undefined })] -= pos(input.adjustments?.earlyWithdrawalPenalty);
  // Alimony on the federal return, by the person on each agreement (income not taxed by Georgia is left out).
  const alimonyReceived = alimonyReceivedAmounts(ctx);
  people.forEach(p => { unearned[p] += alimonyReceived.onFederalReturnBy[p]; });
  const capByOwner: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (input.otherIncome?.capitalSales || []).forEach(x => { capByOwner[ownerOf(x)] += num(x.proceeds) - num(x.costBasis) + num(x.adjustmentAmount); });
  sources.filter(s => s.type === '1099-DIV').forEach(s => { capByOwner[ownerOf(s)] += pos(s.capitalGainDistributions); });
  people.forEach(p => {
    const otherForms = capitalGainsFromOtherFormsByTerm(input.otherIncome?.capitalGainsFromOtherForms, joint ? p : undefined);
    capByOwner[p] += form4797Amounts(input, fed, { owner: p }).capital + (joint || p === 'taxpayer' ? otherForms.short + otherForms.long : 0);
  });
  const line7 = num(fedLines['7']);
  const capTotal = capByOwner.taxpayer + capByOwner.spouse;
  people.forEach(p => {
    const share = !joint ? 1 : capTotal !== 0 ? capByOwner[p] / capTotal : p === 'taxpayer' ? 1 : 0;
    unearned[p] += line7 * share + ira[p] + pensions[p];
  });
  const rentals = num(fed.scheduleECalc?.allowableNet);
  if (rentals) { if (joint) { unearned.taxpayer += rentals / 2; unearned.spouse += rentals / 2; } else unearned.taxpayer += rentals; }
  const rxFacts = panelRows(ctx, 'ga-retirement-exclusion');
  const R: Record<PersonRole, Record<string, number>> = { taxpayer: {}, spouse: {} };
  const disabledBy: Record<PersonRole, boolean> = { taxpayer: false, spouse: false };
  people.forEach(p => {
    const f = rxFacts.find(r => (r.person || 'taxpayer') === p) || {};
    disabledBy[p] = !!f.disabled;
    const age = ages[p];
    const max = age !== null && age >= 65 ? rules.retirement.age65 : (age !== null && age >= 62) || f.disabled ? rules.retirement.age62to64OrDisabled : 0;
    if (!max) return;
    R[p] = gaRetirementExclusion({ wages: earned[p].wages, otherEarned: earned[p].se, unearned: unearned[p] + num(f.otherIncome) + num(f.adjustment), max }, rules.retirement.maxEarned);
  });
  if (people.some(p => ages[p] === null) && (ira.taxpayer + pensions.taxpayer + ira.spouse + pensions.spouse) > 0) {
    notes.push('Georgia retirement income exclusion: enter the birth date of each spouse; it needs the age at the end of the year (62 or older, or permanently disabled).');
  }
  if (people.some(p => R[p]['17'] > 0)) notes.push(...noteForTypedAmountsWithoutPerson({ incomeWithoutPerson: alimonyReceived.withoutPerson, adjustmentsWithoutPerson: [] }, 'counted as the taxpayer\'s in the retirement income exclusion'));
  const excl = (p: PersonRole) => R[p]['17'] || 0;
  S['7a'] = ages.taxpayer !== null && ages.taxpayer >= 62 ? excl('taxpayer') : 0;
  S['7c'] = S['7a'] ? 0 : excl('taxpayer'); // the disability exclusion (under 62)
  S['7b'] = militaryExcluded.taxpayer;
  S['7d'] = joint && ages.spouse !== null && ages.spouse >= 62 ? excl('spouse') : 0;
  S['7f'] = joint && !S['7d'] ? excl('spouse') : 0;
  S['7e'] = joint ? militaryExcluded.spouse : 0;
  // Line 8: taxable Social Security and railroad retirement (Form 1040 line 6b).
  S['8'] = dollars(pos(fedLines['6b']));
  // Line 9: Path2College contributions, up to $4,000 per beneficiary ($8,000 on a joint return).
  const capP2C = joint ? rules.path2College.joint : rules.path2College.other;
  let p2c = 0;
  panelItems(ctx, 'ga-path2college').forEach(it => { (it.rows || []).forEach(r => { p2c += Math.min(capP2C, pos(r.amount)); }); });
  panelItems(ctx, 'ga-529-deduction').forEach(it => { p2c += Math.min(capP2C, pos(it.amount)); }); // one amount saved before WP-S1: one beneficiary
  S['9'] = dollars(p2c);
  // Line 10: U.S. obligation interest (1099-INT box 3 less box 12 premium, plus amounts entered).
  S['10'] = dollars(sources.filter(s => s.type === '1099-INT').reduce((s, x) => s + Math.max(0, pos(x.treasuryInterest) - pos(x.treasuryBondPremium)), 0)
    + panelSum(ctx, 'ga-us-obligations'));
  S['11'] = dollars(panelSum(ctx, 'ga-depreciation'));
  // Line 12: other subtractions: other states' refunds in Schedule 1 line 1 (subtraction 9), the entered items, and
  // for 2026 up to $1,750 each of overtime and tipped wages.
  const refunds = sources.filter(s => s.type === '1099-G' && pos(s.stateRefund) > 0);
  const totalRefunds = refunds.reduce((s, x) => s + pos(x.stateRefund), 0);
  const otherStateRefunds = refunds.filter(x => sourceStateOf(x, input.residentState || 'GA') !== 'GA').reduce((s, x) => s + pos(x.stateRefund), 0);
  const sch1Line1 = pos(fed.recoveries?.scheduleLine1);
  S['12-refunds'] = totalRefunds > 0 ? dollars(sch1Line1 * otherStateRefunds / totalRefunds) : 0;
  S['12-entered'] = dollars(panelRows(ctx, 'ga-subtractions').reduce((s, r) => s + (String(r.kind) === 'organ' ? Math.min(rules.organDonationMax, pos(r.amount)) : pos(r.amount)), 0));
  S['12-overtime-tips'] = 0;
  if (rules.overtimeTipsMax !== null) {
    const ot = panelRows(ctx, 'ga-overtime-tips')[0] || {};
    const blank = (v: unknown) => v === undefined || v === null || v === '';
    const overtime = blank(ot.overtime) ? pos(fed.additionalDeductionsCalc?.overtimeDeduction) : pos(ot.overtime);
    const tips = blank(ot.tips) ? pos(fed.additionalDeductionsCalc?.tipsDeduction) : pos(ot.tips);
    S['12-overtime-tips'] = Math.min(rules.overtimeTipsMax, dollars(overtime)) + Math.min(rules.overtimeTipsMax, dollars(tips));
  }
  S['12'] = S['12-refunds'] + S['12-entered'] + S['12-overtime-tips'] + S['12-excess-business-loss'];
  S['13'] = S['7a'] + S['7b'] + S['7c'] + S['7d'] + S['7e'] + S['7f'] + S['8'] + S['9'] + S['10'] + S['11'] + S['12'];
  S['14'] = S['6'] - S['13'];

  // ---- Part-year: the Georgia part of each Schedule 1 adjustment (Schedule 3 line 7, Column C). An adjustment tied to an
  // income line follows that line's Georgia share; typed amounts follow the days of residence. The retirement exclusion
  // is prorated as the booklet's p. 24 example does: the earned part by Georgia / everywhere earned income, the rest of
  // the maximum (up to the unearned income) by Georgia / everywhere unearned income, each ratio to four places.
  // WP-M2: a nonresident files the same Form 500 with Schedule 3 (Column C the income from Georgia sources).
  const nr = ctx.residency === 'nonresident';
  const py = ctx.residency === 'part_year' ? ctx.partYear : nr ? ctx.nonresident : undefined;
  let S3: Record<string, number> = {};
  let line7C = 0;
  if (py) {
    const sh = (...keys: string[]) => columnShare(py, keys);
    const earnedRatio = round4(sh('1z', 's1-3'));
    const unearnedRatio = round4(sh('2b', '3b', 's1-2a', '7', '4b', '5b', 's1-5', 's1-8z'));
    const rxC = (p: PersonRole) => {
      const r = R[p];
      if (!r['17']) return 0;
      const earnedPart = dollars(r['5'] * earnedRatio);
      const unearnedPart = dollars(Math.min(r['14'], r['16'] - r['5']) * unearnedRatio);
      return earnedPart + unearnedPart;
    };
    const C: Record<string, number> = {};
    C['1'] = dollars(S['1'] * sh('2b'));
    // Line 4 adds back the federal net operating loss, which Column C does not hold when it is on the federal return.
    const lossAddBack = num(py.lines['s1-8a']?.federal) ? 0 : S['4'];
    C['2-5'] = dollars((typedLumpSum + S['3'] + lossAddBack + S['5'] - S['5-excess-business-loss']) * py.dayShare + (typedLumpSum ? 0 : lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident')));
    C['7-retirement'] = rxC('taxpayer') + (joint ? rxC('spouse') : 0);
    C['7-military'] = dollars((S['7b'] + S['7e']) * sh('5b', '4b'));
    C['8'] = dollars(S['8'] * sh('6b'));
    C['9'] = dollars(S['9'] * py.dayShare);
    // Line 10 follows each 1099-INT's own split (the U.S. interest on it is Georgia income when the form is); amounts
    // entered in the panel by the share of taxable interest and dividends.
    const itemShare = (ref: string) => {
      const it = py.items.find(i => i.ref === ref);
      return it && it.amount ? it.parts.reduce((t, x) => t + (x.periodState === ctx.code || x.sourceState === ctx.code ? x.amount : 0), 0) / it.amount : py.dayShare;
    };
    C['10'] = dollars(sources.reduce((t, x, i) => t + (x.type === '1099-INT' ? Math.max(0, pos(x.treasuryInterest) - pos(x.treasuryBondPremium)) * itemShare(`source:${x.id ?? i}`) : 0), 0)
      + panelSum(ctx, 'ga-us-obligations') * sh('2b', '3b'));
    C['11'] = dollars(S['11'] * py.dayShare);
    C['12'] = dollars(S['12-refunds'] * sh('s1-1') + S['12-entered'] * py.dayShare + S['12-overtime-tips'] * sh('1z'));
    // The Georgia difference in the excess business loss follows the federal adjustment, or the business losses without one.
    C['excess-business-loss'] = gaColumnCExcessLossDifference(py, excessLossDifference);
    line7C = C['excess-business-loss'] + C['1'] + C['2-5'] - C['7-retirement'] - C['7-military'] - C['8'] - C['9'] - C['10'] - C['11'] - C['12'];
    Object.entries(C).forEach(([k, v]) => { S[`C-${k}`] = v; });
    S['C-14'] = line7C;
    if (C['7-retirement']) notes.push(`Retirement income exclusion prorated for a part-year resident (IT-511 p. 24): earned part x ${earnedRatio.toFixed(4)}, unearned part x ${unearnedRatio.toFixed(4)} (Georgia / everywhere income of each kind; this return uses both spouses' income together).`);
    if (C['2-5'] || C['9'] || C['11'] || S['12-entered']) notes.push('Schedule 3 Column C: the Schedule 1 amounts you typed are taken in proportion to your days of Georgia residence. Enter only the part that applies to your Georgia income if you know it.');
    if (nr && (typedLumpSum + S['3'] + S['4'] + S['5'] - S['5-excess-business-loss'] + S['9'] + S['11'] + S['12-entered'] > 0)) notes.push('Nonresident: the Schedule 1 amounts you typed are left out of Column C (none of them is taken as relating to income from Georgia sources); enter the part that does on your return yourself.');
  }

  // ---- Lines 9 to 15c.
  L['9'] = S['14'];
  L['10'] = L['8'] + L['9'];
  // Lines 11 / 12: itemize when the federal return itemizes (or, married filing separately, the spouse itemizes);
  // otherwise the Georgia standard deduction.
  const itemize = fed.itemizedCalc.chosenMethod === 'itemized' || (fedStatus === 'married_separate' && !!input.household?.spouseItemizes);
  if (itemize) {
    L['11'] = 0;
    L['12a'] = dollars(pos(fed.itemizedCalc.totalItemizedDeductions));
    // Line 12b: income taxes paid to other states, in the share the SALT limit allowed: other-state income taxes / Schedule A
    // line 5d x the lesser of line 5d and the limit.
    const otherStateTax = panelSum(ctx, 'ga-itemized', 'otherStateIncomeTax');
    const line5d = pos(fed.itemizedCalc.saltPaid);
    const cap = fed.itemizedCalc.saltCap ?? Infinity;
    const allowedShare = line5d > 0 ? Math.min(line5d, cap) / line5d : 0;
    L['12b'] = dollars(otherStateTax * allowedShare + panelSum(ctx, 'ga-itemized', 'exemptIncomeInterest'));
    L['12c'] = Math.max(0, L['12a'] - L['12b']);
  } else {
    L['11'] = joint ? rules.standardDeduction.joint : rules.standardDeduction.other;
    L['12a'] = 0; L['12b'] = 0; L['12c'] = 0;
  }
  L['13'] = L['10'] - (itemize ? L['12c'] : L['11']);
  L['14'] = L['7c'] * rules.dependentExemption;
  L['15a'] = L['13'] - L['14'];
  if (py) {
    // Schedule 3 replaces lines 9-14 ("DO NOT USE LINES 9 THRU 14"): line 14 is Form 500 line 15a.
    S3 = gaSchedule3(py, { A: S['14'], C: line7C }, itemize ? L['12c'] : L['11'], L['14']);
    L['15a'] = S3['14'];
    if (itemize) notes.push('Itemized deductions are prorated by the Schedule 3 ratio (IT-511, line 12: \"subject to proration using the part-year/nonresident income ratio\").');
  }
  // Line 15b: the NOL worksheet: NOLs from before 2018 in full, those from 2018 on up to 80% of line 15a.
  const nol = panelRows(ctx, 'ga-nol')[0] || {};
  const base15a = Math.max(0, L['15a']);
  const nolPre = Math.min(base15a, dollars(pos(nol.before2018)));
  const nolPost = Math.min(dollars(pos(nol.from2018)), dollars(base15a * rules.nolLimit), base15a - nolPre);
  L['15b'] = nolPre + nolPost;
  L['15c'] = Math.max(0, L['15a'] - L['15b']);
  L['16'] = dollars(L['15c'] * rules.rate);

  // ---- Credits, lines 17 to 22 (line 22 cannot exceed line 16).
  // Line 17: low income credit: federal AGI under $20,000, not someone's dependent; exemptions are self, spouse and
  // natural or legally adopted children, plus one for each spouse 65 or older.
  const claimable = !!tp.canBeClaimedAsDependent || (joint && !!sp.canBeClaimedAsDependent);
  // Part-year: "Part-year residents may only claim the credit if they were residents at the end of the tax year."
  const residentAtYearEnd = !py || py.periods.some(p => p.endDay >= py.yearDays);
  const perExemption = !claimable && residentAtYearEnd ? gaLowIncomeCreditPer(agi, rules.lowIncome) : 0;
  if (py && !residentAtYearEnd && !claimable && gaLowIncomeCreditPer(agi, rules.lowIncome)) notes.push(nr
    ? 'Low income credit: not claimed on a nonresident return (the IT-511 allows it to a part-year resident only when a Georgia resident at the end of the year; session\'s reading for nonresidents).'
    : 'Low income credit: a part-year resident may claim it only if a Georgia resident at the end of the year.');
  const list = input.dependents?.list || [];
  const children = fed.dependentsCalc.fromList
    ? fed.dependentsCalc.people.filter(p => p.dependent && list.find(d => d.id === p.id)?.relationship === 'son_daughter').length
    : Math.max(0, Math.round(num(input.dependents?.childrenCount)));
  const seniors = people.filter(p => (ages[p] ?? 0) >= 65).length;
  L['17a'] = perExemption ? (joint ? 2 : 1) + children + seniors : 0;
  L['17b'] = perExemption;
  L['17c'] = L['17a'] * L['17b'];
  if (perExemption && fedStatus === 'married_separate') notes.push('Low income credit on a separate return: Georgia allows only the credit a joint return would have had; check it against a joint figure.');
  // Line 18: other state(s) tax credit, the Worksheet for Other State(s) Tax Credit (full-year residents: Georgia AGI
  // line 10 and the deduction and dependent exemption; part-year residents: Schedule 3 line 8 Column C and line 13).
  // Nonresidents: none (the worksheets are for full-year and part-year residents).
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : gaOtherStateCredit(ctx, rules, py
      ? { tax: Math.max(0, L['16'] - L['17c']), income: S3['8C'], deductions: S3['13'] }
      : { tax: Math.max(0, L['16'] - L['17c']), income: L['10'], deductions: (itemize ? L['12c'] : L['11']) + L['14'] });
  Object.assign(L, osc.lines);
  notes.push(...osc.notes);
  L['18'] = Math.min(Math.max(0, L['16'] - L['17c']), dollars(osc.total));
  // Line 19: itemizer credit, up to $300 per taxpayer (each spouse on a joint return), limited to the tax.
  // Part-year: 2025 "A full-year or part-year resident who itemized and lived in Georgia 183 days or longer, or who is
  // living in Georgia on the last day of the year"; 2024 "a Part-Year resident living in Georgia at the end of the year".
  const itemizerOk = !py || residentAtYearEnd || (ctx.year >= 2025 && py.residentDays >= 183);
  L['19'] = itemize && itemizerOk ? rules.itemizerCredit * (joint ? 2 : 1) : 0;
  // Line 20: IND-CR credits: 202 child and dependent care (a share of the federal credit) and the others entered.
  const indcr202 = dollars(pos(fed.creditsCalc.childCareCredit) * rules.childCareRate);
  L['IND-CR-202'] = indcr202;
  L['20'] = indcr202 + dollars(panelSum(ctx, 'ga-ind-cr'));
  L['21'] = dollars(panelSum(ctx, 'ga-schedule2'));
  const raw22 = L['17c'] + L['18'] + L['19'] + L['20'] + L['21'];
  L['22'] = Math.min(L['16'], raw22);
  L['23'] = Math.max(0, L['16'] - L['22']);

  // ---- Payments, lines 24 to 28.
  const wh = stateWithholding(ctx);
  L['24'] = dollars(wh.amount);
  L['25'] = dollars(panelSum(ctx, 'ga-payments', 'g2Withholding'));
  const pay = paymentsFromPanel(ctx, { estimated: '26', priorYearOverpayment: '26', extension: '26' });
  L['26'] = dollars(pay.reduce((s, p) => s + p.amount, 0));
  L['27'] = dollars(panelSum(ctx, 'ga-refundable-credits'));
  L['28'] = L['24'] + L['25'] + L['26'] + L['27'];
  L['29'] = Math.max(0, L['23'] - L['28']);
  L['30'] = Math.max(0, L['28'] - L['23']);
  L['31'] = Math.min(L['30'], dollars(panelSum(ctx, 'ga-payments', 'creditForward')));
  L['32-41'] = dollars(panelSum(ctx, 'ga-payments', 'donations'));
  L['42'] = 0; L['43'] = 0; L['44'] = 0; // Form 500 UET penalty, late penalties and interest: not figured
  L['45'] = L['29'] > 0 ? L['29'] + L['32-41'] : Math.max(0, L['31'] + L['32-41'] - L['30']);
  L['46'] = Math.max(0, L['30'] - L['31'] - L['32-41']);

  rules.provisional.forEach(n => notes.push(n));
  if (L['10'] <= (joint ? rules.standardDeduction.joint : rules.standardDeduction.other) && L['24'] === 0) {
    notes.push('Georgia income is not more than the standard deduction: a Georgia return is needed only if you must file a federal return or have Georgia-only taxable income, or to get a refund (IT-511, filing requirements).');
  }

  // ---- For the shared engine.
  const credits: StateCredit[] = [
    { id: 'low_income', line: '17c', label: 'Low income credit', amount: L['17c'], refundable: false },
    { id: 'other_states', line: '18', label: 'Other state(s) tax credit (Worksheet for Other State(s) Tax Credit)', amount: L['18'], refundable: false },
    { id: 'itemizer', line: '19', label: ctx.year === 2024 ? 'Georgia resident itemizer tax credit' : 'Georgia eligible itemizer tax credit', amount: L['19'], refundable: false },
    { id: 'child_care', line: '20', label: `Child and dependent care expense credit (IND-CR 202, ${Math.round(rules.childCareRate * 100)}% of federal)`, amount: indcr202, refundable: false },
    { id: 'ind_cr_other', line: '20', label: 'Other IND-CR credits', amount: L['20'] - indcr202, refundable: false },
    { id: 'schedule2', line: '21', label: 'Schedule 2 tax credits', amount: L['21'], refundable: false },
    { id: 'schedule2b', line: '27', label: 'Schedule 2B refundable tax credits', amount: L['27'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (L['24']) payments.push({ id: 'withholding', line: '24', label: 'Georgia income tax withheld on wages and 1099s', amount: L['24'], sourceIds: wh.sourceIds });
  if (L['25']) payments.push({ id: 'g2_withholding', line: '25', label: 'Other Georgia income tax withheld (G2-A, G2-FL, G2-LP, G2-RP)', amount: L['25'] });
  pay.forEach(p => payments.push({ ...p, line: '26', amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (L['32-41']) otherTaxes.push({ line: '32-41', label: 'Voluntary contributions', amount: L['32-41'] });

  if (py) {
    notes.unshift(`${nr ? 'Nonresident: Schedule 3 taxes' : `Part-year resident (Georgia ${py.label}): Schedule 3 taxes`} your Georgia income (line 8, Column C, ${S3['8C'].toLocaleString('en-US')}) less your deduction and exemptions times the Georgia share of your income (line 9, ${(S3['9-x10000'] / 100).toFixed(2)}%).`);
    if (L['20']) notes.push('IND-CR credits (line 20) are taken as for a full-year resident: the IT-511 gives no part-year rule for them.');
    ['9', '10', '11', '12a', '12b', '12c', '13', '14'].forEach(k => { delete L[k]; });
  }
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] });
  const steps: StateLine[] = py ? [
    step('8', 'Federal adjusted gross income'), { line: 'S3-8A', label: 'Schedule 3 adjusted gross income (Column A)', amount: S3['8A'] },
    { line: 'S3-8C', label: 'Georgia income (Column C)', amount: S3['8C'] }, { line: 'S3-9-x10000', label: 'Ratio (x 10,000)', amount: S3['9-x10000'] },
    { line: 'S3-12', label: 'Deduction and exemptions', amount: S3['12'] }, { line: 'S3-13', label: 'Prorated deduction and exemptions', amount: S3['13'] },
    step('15c', 'Georgia taxable income'), step('16', `Tax (${(rules.rate * 100).toFixed(2)}%)`), step('22', 'Total credits used'),
    step('23', 'Balance'), step('24', 'Georgia tax withheld'), step('26', 'Estimated tax and extension payments'),
    step('28', 'Total prepayment credits'), step('29', 'Balance due'), step('30', 'Overpayment'), step('46', 'Refund'),
  ] : [
    step('8', 'Federal adjusted gross income'), step('9', 'Adjustments (Schedule 1)'), step('10', 'Georgia adjusted gross income'),
    itemize ? step('12c', 'Itemized deductions') : step('11', 'Standard deduction'), step('14', 'Dependent exemption'),
    step('15c', 'Georgia taxable income'), step('16', `Tax (${(rules.rate * 100).toFixed(2)}%)`), step('22', 'Total credits used'),
    step('23', 'Balance'), step('24', 'Georgia tax withheld'), step('26', 'Estimated tax and extension payments'),
    step('28', 'Total prepayment credits'), step('29', 'Balance due'), step('30', 'Overpayment'), step('46', 'Refund'),
  ];

  const lines: Record<string, number> = Object.assign({}, L,
    Object.fromEntries(Object.entries(S).map(([k, v]) => [`S1-${k}`, v])),
    Object.fromEntries(Object.entries(S3).map(([k, v]) => [`S3-${k}`, v])),
    ...people.map(p => Object.fromEntries(Object.entries(R[p]).map(([k, v]) => [`RX-${p}-${k}`, v]))),
    ...people.map(p => Object.fromEntries(Object.entries(M[p]).map(([k, v]) => [`MX-${p}-${k}`, v]))));
  void disabledBy; void r2;
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'Form 500 line 8: federal adjusted gross income', amount: L['8'] },
    stateIncome: py ? S3['8C'] : L['10'],
    deductions: py ? S3['13'] : itemize ? L['12c'] : L['11'],
    exemptions: py ? 0 : L['14'],
    taxableIncome: L['15c'],
    taxBeforeCredits: L['16'],
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: Georgia adjusted gross income (line 10, or Schedule 3 line 8 Column C) and the
    // tax after credits (line 23).
    creditBase: { income: py ? S3['8C'] : L['10'], tax: L['23'] },
  };
}

const person: [string, string][] = [['taxpayer', 'Taxpayer'], ['spouse', 'Spouse']];

const PANELS: StatePanelDef[] = [
  {
    key: 'ga-exempt-interest', section: 'other-income', title: 'Georgia: tax-exempt interest from Georgia bonds',
    officialTitle: 'Schedule 1 line 1',
    shortExplanation: 'Georgia adds back tax-exempt interest and exempt-interest dividends (federal line 2a) except the part from Georgia and Georgia local government bonds. Enter that Georgia part.',
    ratingKey: 'other-interest', size: 'sm',
    fields: [{ key: 'georgiaPortion', label: 'Part of federal tax-exempt interest from Georgia bonds', kind: 'money' }],
  },
  {
    key: 'ga-additions', section: 'other-income', title: 'Georgia other additions',
    officialTitle: 'Schedule 1 lines 2-5',
    shortExplanation: 'Lump sum distributions taxed with Form 4972, depreciation differences, a federal NOL carryover, and other additions (for example PTEADD, payments to unauthorized workers).',
    ratingKey: 'other-interest', size: 'lg', repeatable: true, addLabel: '+ Add addition',
    fields: [
      { key: 'line', label: 'Schedule 1 line', kind: 'select', options: [['2', 'Line 2: lump sum distributions (Form 4972)'], ['3', 'Line 3: depreciation'], ['4', 'Line 4: NOL carryover deducted on the federal return'], ['5', 'Line 5: other']] },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ga-retirement', section: 'adjustments', title: 'Georgia: military retirement on a 1099-R',
    officialTitle: 'Schedule 1 lines 7b and 7e • page 3',
    shortExplanation: 'Mark each 1099-R that is military retirement pay. Under 62, up to $17,500 is excluded, or $35,000 with more than $17,500 of Georgia earned income; from 62 it counts toward the retirement income exclusion.',
    ratingKey: 'income-1099-r', size: 'sm', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [{ key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' }, { key: 'military', label: 'Military retirement pay', kind: 'check' }],
  },
  {
    key: 'ga-retirement-exclusion', section: 'adjustments', title: 'Georgia retirement income exclusion facts',
    officialTitle: 'Schedule 1 lines 7a-7f • page 2',
    shortExplanation: 'The exclusion is figured from each person\'s age, wages, self-employment income and investment and retirement income. Mark a person under 62 who is permanently and totally disabled, and add income the federal forms do not show by owner (other income, or a correction for jointly owned accounts, which count half to each spouse).',
    ratingKey: 'credits-age-blind', size: 'lg', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'person', label: 'Person', kind: 'select', options: person },
      { key: 'disabled', label: 'Under 62 and permanently and totally disabled', kind: 'check' },
      { key: 'disabilityDate', label: 'Date of disability', kind: 'date' },
      { key: 'otherIncome', label: 'Other retirement-type income (line 10)', kind: 'signed' },
      { key: 'adjustment', label: 'Correction to this person\'s investment income (for example half of a joint account)', kind: 'signed' },
    ],
  },
  {
    key: 'ga-path2college', section: 'adjustments', title: 'Georgia Path2College 529 contributions',
    officialTitle: 'Schedule 1 line 9 • $4,000 per beneficiary ($8,000 joint)',
    shortExplanation: 'Contributions to the Path2College 529 Plan, one row per beneficiary. Up to $4,000 per beneficiary is subtracted, $8,000 on a joint return.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [{ key: 'beneficiary', label: 'Beneficiary', kind: 'text' }, { key: 'amount', label: 'Contributed this year', kind: 'money' }],
  },
  {
    key: 'ga-us-obligations', section: 'adjustments', title: 'Georgia: U.S. government interest not in 1099-INT box 3',
    officialTitle: 'Schedule 1 line 10',
    shortExplanation: 'Interest and dividends on U.S. obligations included in federal AGI that are not in 1099-INT box 3 (for example the U.S. government share of mutual fund dividends), less related interest expense. Box 3 interest is subtracted for you. Not Fannie Mae, Ginnie Mae or Freddie Mac.',
    ratingKey: 'other-interest', size: 'sm', repeatable: true, addLabel: '+ Add amount',
    fields: [{ key: 'description', label: 'Fund or obligation', kind: 'text' }, { key: 'amount', label: 'Amount included in AGI', kind: 'money' }],
  },
  {
    key: 'ga-depreciation', section: 'adjustments', title: 'Georgia depreciation subtraction',
    officialTitle: 'Schedule 1 line 11',
    shortExplanation: 'Georgia depreciation in excess of federal depreciation (from Form 4562 figured under Georgia law).',
    ratingKey: 'adj-ira', size: 'sm',
  },
  {
    key: 'ga-subtractions', section: 'adjustments', title: 'Georgia other subtractions',
    officialTitle: 'Schedule 1 line 12',
    shortExplanation: 'Other Schedule 1 subtractions: high deductible health plan premiums, organ donation expenses, combat zone pay, entity-level taxed income, federal tax change adjustments and the rest. Refunds from other states are subtracted for you.',
    ratingKey: 'adj-student-loan', size: 'lg', repeatable: true, addLabel: '+ Add subtraction',
    fields: [
      { key: 'kind', label: 'Kind', kind: 'select', options: OTHER_SUBTRACTIONS },
      { key: 'description', label: 'Description', kind: 'text' },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ga-overtime-tips', section: 'adjustments', title: 'Georgia overtime and tips exemption (2026)',
    officialTitle: 'Schedule 1 (2026) • up to $1,750 each',
    shortExplanation: 'From 2026 Georgia exempts up to $1,750 of overtime pay and up to $1,750 of tips instead of the federal deductions. Leave blank to use the federal qualified amounts.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [{ key: 'overtime', label: 'Qualified overtime pay', kind: 'money' }, { key: 'tips', label: 'Qualified tips', kind: 'money' }],
  },
  {
    key: 'ga-unborn-dependents', section: 'adjustments', title: 'Georgia unborn dependents',
    officialTitle: 'Form 500 line 7b',
    shortExplanation: 'An unborn child with a detectable human heartbeat at the end of the year is a dependent for the $4,000 exemption (not if born during the year: then list the child as a dependent).',
    ratingKey: 'credits-children', size: 'sm',
    fields: [{ key: 'count', label: 'Number of unborn dependents', kind: 'number' }],
  },
  {
    key: 'ga-itemized', section: 'itemized', title: 'Georgia itemized deduction adjustments',
    officialTitle: 'Form 500 line 12b',
    shortExplanation: 'When you itemize, Georgia removes income taxes paid to other states (in the share the federal SALT limit allowed) and interest expense to earn income Georgia does not tax.',
    ratingKey: 'itemized-salt', size: 'sm',
    fields: [
      { key: 'otherStateIncomeTax', label: 'Income taxes paid to states other than Georgia, included in Schedule A line 5a', kind: 'money' },
      { key: 'exemptIncomeInterest', label: 'Investment interest expense for income exempt from Georgia tax', kind: 'money' },
    ],
  },
  {
    key: 'ga-nol', section: 'adjustments', title: 'Georgia net operating loss',
    officialTitle: 'Form 500 line 15b • NOL worksheet',
    shortExplanation: 'Georgia NOL carryforwards. Losses from 2018 on can offset at most 80% of income before the NOL.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [{ key: 'before2018', label: 'Carryforward from years before 2018', kind: 'money' }, { key: 'from2018', label: 'Carryforward from 2018 and later', kind: 'money' }],
  },
  {
    key: 'ga-ind-cr', section: 'credits', title: 'Georgia IND-CR credits (other than child care)',
    officialTitle: 'Form 500 line 20 • IND-CR Summary Worksheet',
    shortExplanation: 'Credits used from the IND-CR forms (National Guard, caregiving, disabled person home purchase, driver education, and the rest). The child and dependent care credit (IND-CR 202) is figured from your federal Form 2441.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    key: 'ga-schedule2', section: 'credits', title: 'Georgia Schedule 2 credits',
    officialTitle: 'Form 500 line 21 • Schedule 2 (series 100)',
    shortExplanation: 'Credits used from Schedule 2 (for example qualified education expense, rural hospital, foster child adoption). These returns must be filed electronically.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    key: 'ga-refundable-credits', section: 'credits', title: 'Georgia refundable credits',
    officialTitle: 'Form 500 line 27 • Schedule 2B',
    shortExplanation: 'Refundable timber tax credits (codes 145 and 155) for the taxpayer who incurred the loss.',
    ratingKey: 'credits-other-dependents', size: 'sm',
  },
  {
    ...paymentsPanel('GA'),
    title: 'Georgia estimated and other payments',
    officialTitle: 'Form 500 lines 25, 26, 31 and 32-41',
    fields: [
      ...(paymentsPanel('GA').fields || []),
      { key: 'g2Withholding', label: 'Line 25: Georgia tax withheld on G2-A, G2-FL, G2-LP or G2-RP', kind: 'money' },
      { key: 'creditForward', label: 'Line 31: part of the overpayment to credit to next year', kind: 'money' },
      { key: 'donations', label: 'Lines 32-41: voluntary contributions', kind: 'money' },
    ],
  },
];

export const GA: StateModule<GaYearRules> = {
  code: 'GA',
  name: 'Georgia',
  forms: { resident: 'Form 500', nonresident: 'Form 500 Schedule 3' },
  years: GA_RULES,
  computeResident: computeGa,
  // WP-M1: Form 500 Schedule 3 (computeGa reads ctx.partYear).
  partYear: { method: 'prorated_deductions', form: 'Form 500 with Schedule 3 (part-year resident)', compute: computeGa },
  // WP-M2: the same Form 500 with Schedule 3 for a nonresident, and the Worksheet for Other State(s) Tax Credit (line 18).
  nonresident: { method: 'prorated_deductions', form: 'Form 500 with Schedule 3 (nonresident)', compute: computeGa },
  otherStateCredit: { form: 'Form 500 line 18 (Worksheet for Other State(s) Tax Credit)', compute: gaOtherStateCredit },
  // The old table's nonresident tax, not used while `nonresident` is set: income sourced to Georgia less $12,000
  // ($24,000 joint and qualifying surviving spouse) at the old table's 5.39%.
  legacyNonresidentTax: (sourced, status) => {
    const deduction = status === 'married_joint' || status === 'qualifying_surviving_spouse' ? 24000 : 12000;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: r2(taxable * 0.0539), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // IT-511 booklet: Schedule 1 line 4 adds the federal deduction back; the Georgia loss is on Schedule 4 and line
    // 15b.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule 1 line 4', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ga-additions', '4') },
      sentenceOnReturn: () => 'Georgia adds it back (Schedule 1 line 4) and allows its own loss (Form 500 line 15b, Schedule 4).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => panelRows(contextOfReturn, 'ga-nol').some(georgiaLossRow => pos(georgiaLossRow.before2018) + pos(georgiaLossRow.from2018) > 0), sentenceAskingForLoss: 'This app does not figure that loss: enter it under the Georgia inputs.' },
    },
    excessBusinessLoss: { kind: 'own_amount', amountInStateIncome: gaExcessBusinessLossInIncome },
  },
  // Georgia has no reciprocal agreements (residents claim the credit for taxes paid to other states).
  reciprocalWith: [],
  panels: PANELS,
};
