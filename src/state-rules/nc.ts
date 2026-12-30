/**
 * North Carolina (WP-S1): resident Form D-400 for tax years 2024, 2025 and 2026, line by line, with Schedule S,
 * Schedule A and Form D-400TC.
 *
 * Sources, read 2026-11-29 on ncdor.gov:
 * - Form D-401 instructions 2024 and 2025 (www.ncdor.gov/<year>-d-401-individual-income-tax-instructions/open): filing
 *   requirements chart (p. 6), rate (p. 7), rounding (p. 4), lines 6-34 (pp. 12-16), Child Deduction Worksheet and
 *   Table (p. 13), NC Standard Deduction Chart (p. 14), Schedule S (pp. 17-20), Schedule A (pp. 20-21), D-400TC
 *   (pp. 22-24), consumer use tax table and worksheet (p. 26).
 * - Form D-400, D-400 Schedule S, D-400 Schedule A and D-400TC (web-fill versions) for 2024 and 2025.
 * - 2026: the D-400 and D-401 are not published ("will be available in January 2027", 2026 Individual Income Tax
 *   Estimator Worksheet page). The rate and standard deductions are read from the 2026 NC-40 instructions ("For Tax
 *   Years Beginning on or after January 1, 2026": 3.99%, $25,500 / $19,125 / $12,750 / $12,750) and the 2026 NC-30;
 *   the child deduction table from G.S. 105-153.5(a1); the IRC reference date (July 5, 2025) from G.S. 105-228.90(b)(7)
 *   as rewritten by S.L. 2026-31 section 12.(a) and the NCDOR Important Notice of July 23, 2026 (updated October 9).
 *
 * North Carolina starts from federal AGI (line 6), adds and deducts the Schedule S items, then subtracts the child
 * deduction and the NC standard or itemized deduction. The tax is one flat rate on NC taxable income.
 *
 * Part-year residents (WP-M1): Schedule PN (`ncSchedulePn`) gives the line 13 taxable percentage; line 14 = line 12b x
 * line 13. Sources, read 2026-12-02: D-401 2024 and 2025 (Line 13, Line 14, Instructions for Form D-400 Schedule PN and
 * PN-1, p. 21), D-400 Schedule PN and PN-1 2024 and 2025 and Schedule S 2025 (web-fill versions).
 *
 * Nonresidents and the credit for tax paid to another state (WP-M2), read 2026-12-04 in the D-401 2024 and 2025 (Who Must
 * File, p. 5: a nonresident files when income from North Carolina sources plus all other gross income exceeds the chart;
 * Line 13, Line 14, Schedule PN; D-400TC Part 1, pp. 22-23, with the Out-of-State Tax Credit Worksheet) and the D-400TC
 * 2024 and 2025 (web-fill): a nonresident files the same D-400 with Schedule PN (Column B the income from North Carolina
 * sources), line 14 = line 12b x line 13. D-400TC Part 1 is for residents ("Nonresidents are not entitled to this tax
 * credit"), on income received "for a period during which you were a legal resident", one worksheet per state
 * (`ncOtherStateCredit`). North Carolina has no reciprocal agreement (no form or instruction read lists one).
 *
 * Left to other packages: the return itself (WP-O3). North Carolina has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, creditableReturns, dollars, num, otherStateBase, sourcedWhileResident, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN, mainHomeDebtLeftOutOnlyAsSuch, ofBothPeople, studentLoanDebtLeftOutFederally } from './canceled-debt.js';
import type { PartYearInfo } from './residency.js';

const NCDOR = 'https://www.ncdor.gov';

/** NC filing status groups used by the D-400 tables. */
type NcGroup = 'mfj' | 'hoh' | 'single' | 'mfs';

/** One row of the Child Deduction Table: the amount per child when AGI is at most `upTo`. */
interface ChildStep { upTo: number; amount: number }

export interface NcYearRules extends StateYearRulesBase {
  /** D-400 line 15: "Multiply Line 14 by 4.25% (0.0425)". */
  rate: number;
  /** NC Standard Deduction Chart (D-401 p. 14): single, MFJ / QSS, MFS (spouse does not itemize), HOH. */
  standardDeduction: Record<NcGroup, number>;
  /** Child Deduction Table (D-401 p. 13; G.S. 105-153.5(a1)): per filing status group, by federal AGI. MFS uses single. */
  childDeduction: { mfj: ChildStep[]; hoh: ChildStep[]; single: ChildStep[] };
  /**
   * Schedule A line 2: real estate taxes allowed. A number: the limit for single, joint and HOH filers (MFS half of it),
   * as the instructions print it. 'federal': the limit of section 164 of the Code as NC follows it for the year (the
   * federal SALT cap the return figured), for a year whose instructions are not published.
   */
  realEstateTaxLimit: number | 'federal';
  /** Schedule A line 4: mortgage interest and real estate taxes together, both spouses combined. */
  mortgagePropertyCap: number;
  /** Schedule A line 7c: medical expenses above this share of federal AGI. */
  medicalFloor: number;
  /** Schedule A line 8: claim of right repayment above this amount is deducted in full; at or below, less 2% of AGI. */
  claimOfRight: { threshold: number; agiShare: number };
  /** Schedule A line 9 (2025 on, S.L. 2026-41): gambling losses allowed under section 165(d) as an itemized deduction. */
  gamblingLossesItemized: boolean;
  /**
   * Consumer use tax table (D-401 p. 26), "If Line 14, D-400 is at least / but less than": the amount for line 14 below
   * each `lessThan`; above the last row, line 14 times `overRate`. null in a year with no published table.
   */
  useTaxTable: { rows: { lessThan: number; amount: number }[]; overRate: number } | null;
  /** Figures of this year that no published D-400 or D-401 for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

const CHILD_TABLE: NcYearRules['childDeduction'] = {
  // D-401 p. 13 (2024 and 2025, identical) and G.S. 105-153.5(a1): "Up to $40,000 $3,000; Over $40,000 - Up to $60,000
  // $2,500; ... Over $140,000 $0".
  mfj: [
    { upTo: 40000, amount: 3000 }, { upTo: 60000, amount: 2500 }, { upTo: 80000, amount: 2000 },
    { upTo: 100000, amount: 1500 }, { upTo: 120000, amount: 1000 }, { upTo: 140000, amount: 500 },
  ],
  hoh: [
    { upTo: 30000, amount: 3000 }, { upTo: 45000, amount: 2500 }, { upTo: 60000, amount: 2000 },
    { upTo: 75000, amount: 1500 }, { upTo: 90000, amount: 1000 }, { upTo: 105000, amount: 500 },
  ],
  single: [
    { upTo: 20000, amount: 3000 }, { upTo: 30000, amount: 2500 }, { upTo: 40000, amount: 2000 },
    { upTo: 50000, amount: 1500 }, { upTo: 60000, amount: 1000 }, { upTo: 70000, amount: 500 },
  ],
};

/** D-401 p. 14 (2024, 2025) and NC-40 2026: the statutory amounts of G.S. 105-153.5(a)(1). */
const STANDARD: Record<NcGroup, number> = { single: 12750, mfj: 25500, mfs: 12750, hoh: 19125 };

/** D-401 p. 26, consumer use tax table, printed identically in 2024 and 2025. */
const USE_TAX_TABLE: NonNullable<NcYearRules['useTaxTable']> = {
  rows: [
    [2200, 1], [3700, 2], [5200, 3], [6700, 4], [8100, 5], [9600, 6], [11100, 7], [12600, 8], [14100, 9], [15600, 10],
    [17000, 11], [18500, 12], [20000, 13], [21500, 14], [23000, 15], [24400, 16], [25900, 17], [27400, 18], [28900, 19],
    [30400, 20], [31900, 21], [33300, 22], [34800, 23], [36300, 24], [37800, 25], [39300, 26], [40700, 27], [42200, 28],
    [43700, 29], [45200, 30],
  ].map(([lessThan, amount]) => ({ lessThan, amount })),
  overRate: 0.000675, // "45,200 and over ... Line 14 x .000675"
};

const SCHEDULE_A = { mortgagePropertyCap: 20000, medicalFloor: 0.075, claimOfRight: { threshold: 3000, agiShare: 0.02 } };

export const NC_RULES: Partial<Record<TaxYear, NcYearRules>> = {
  2024: {
    sources: [`${NCDOR}/2024-d-401-individual-income-tax-instructions/open`, `${NCDOR}/2024-d-400-web-fill-version/open`,
      `${NCDOR}/2024-d-400-schedule-s-web-fill-version/open`, `${NCDOR}/2024-d-400-schedule-web-fill-version/open`, `${NCDOR}/2024-d-400tc-web-fill-version/open`],
    rate: 0.045, // D-401 2024 p. 7: "the individual income tax rate is 4.5% ... (0.0450)"
    standardDeduction: STANDARD,
    childDeduction: CHILD_TABLE,
    // D-401 2024 p. 20, line 2: "may not deduct more than $10,000 of real estate property taxes while married individuals
    // filing separately may not deduct more than $5,000".
    realEstateTaxLimit: 10000,
    ...SCHEDULE_A,
    gamblingLossesItemized: false, // S.L. 2026-41: "For taxable years beginning on or after January 1, 2025"
    useTaxTable: USE_TAX_TABLE,
    provisional: [],
  },
  2025: {
    sources: [`${NCDOR}/2025-d-401-individual-income-tax-instructions/open`, `${NCDOR}/2025-d-400-web-filled-version/open`,
      `${NCDOR}/2025-d-400-schedule-s-web-fill-version/open`, `${NCDOR}/2025-d-400-schedule-web-fill-version/open`, `${NCDOR}/2025-d-400tc-web-fill-version/open`,
      `${NCDOR}/taxes-forms/information-tax-professionals/tax-bulletins-directives-and-other-important-notices/important-notices-and-frequently-asked-questions-personal-taxes/important-notice-impact-recently-enacted-laws-north-carolina-individual-and-corporate-income`],
    rate: 0.0425, // D-401 2025 p. 7: "the individual income tax rate is 4.25% ... (0.0425)"
    standardDeduction: STANDARD,
    childDeduction: CHILD_TABLE,
    // D-401 2025 p. 20, line 2, and the NCDOR 2025 federal-law FAQ A10 (Feb. 27, 2026): "Up to $10,000 ... Up to $5,000".
    realEstateTaxLimit: 10000,
    ...SCHEDULE_A,
    // NCDOR Important Notice (Oct. 9, 2026): gambling losses allowed under IRC 165(d) are a NC itemized deduction for
    // 2025, reported on Schedule A line 9.
    gamblingLossesItemized: true,
    useTaxTable: USE_TAX_TABLE,
    provisional: [],
  },
  // 2026: the D-400 and D-401 are not published. The rate and standard deduction are from the 2026 NC-40 and NC-30, the
  // child deduction table and the $20,000 cap from G.S. 105-153.5, the gambling loss deduction from S.L. 2026-41. With
  // the Code referenced as of July 5, 2025 (S.L. 2026-31), the real estate tax limit of section 164 is the federal one
  // for 2026; no consumer use tax table is published for 2026 (sales tax rates changed July 1, 2026).
  2026: {
    sources: [`${NCDOR}/individual-estimated-income-tax/open`, `${NCDOR}/income-tax-withholding-tables-and-instructions-employers/open`,
      'https://www.ncleg.gov/EnactedLegislation/Statutes/PDF/BySection/Chapter_105/GS_105-153.5.pdf',
      'https://www.ncleg.gov/EnactedLegislation/Statutes/PDF/BySection/Chapter_105/GS_105-153.7.pdf',
      'https://www.ncleg.gov/EnactedLegislation/Statutes/PDF/BySection/Chapter_105/GS_105-228.90.pdf'],
    rate: 0.0399, // NC-40 2026: "3.99% of North Carolina Taxable Income"; G.S. 105-153.7(a): "After 2025 3.99%"
    standardDeduction: STANDARD, // NC-40 2026 chart: $25,500, $19,125, $12,750, $12,750
    childDeduction: CHILD_TABLE, // G.S. 105-153.5(a1)
    realEstateTaxLimit: 'federal',
    ...SCHEDULE_A,
    gamblingLossesItemized: true,
    useTaxTable: null,
    provisional: [
      'The 2026 D-400 and its instructions are not published yet: the rate (3.99%) and standard deduction are from the 2026 NC-40, the child deduction table from G.S. 105-153.5(a1).',
      'Schedule A 2026: with the Internal Revenue Code referenced as of July 5, 2025 (S.L. 2026-31), real estate taxes are limited by the federal section 164 limit, not the $10,000 of the 2025 instructions; the 2026 instructions may say otherwise.',
    ],
  },
};

/** The D-400 filing status (lines 1-5) and the group its tables use. NC uses the federal status. */
export function ncFilingStatus(status: FilingStatus): { code: string; label: string; group: NcGroup } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married Filing Jointly', group: 'mfj' };
    case 'married_separate': return { code: '3', label: 'Married Filing Separately', group: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of Household', group: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying Widow(er)/Surviving Spouse', group: 'mfj' };
    default: return { code: '1', label: 'Single', group: 'single' };
  }
}

/** Child Deduction Worksheet line 4: the deduction per qualifying child for the filing status and federal AGI. */
export function ncChildDeductionPerChild(agi: number, group: NcGroup, t: NcYearRules['childDeduction']): number {
  const steps = group === 'mfj' ? t.mfj : group === 'hoh' ? t.hoh : t.single;
  const row = steps.find(s => agi <= s.upTo);
  return row ? row.amount : 0;
}

/** Consumer use tax table (D-401 p. 26) for D-400 line 14, or null when the year has no table. */
export function ncUseTaxFromTable(line14: number, rules: NcYearRules): number | null {
  const t = rules.useTaxTable;
  if (!t) return null;
  const row = t.rows.find(r => line14 < r.lessThan);
  return row ? row.amount : dollars(line14 * t.overRate);
}

/**
 * Schedule A line 8, Repayment of Claim of Right Worksheet: a repayment over $3,000 is deducted in full; one of $3,000
 * or less is reduced by 2% of federal AGI (not below zero).
 */
export function ncClaimOfRight(repaid: number, agi: number, c: NcYearRules['claimOfRight']): number {
  const r = dollars(pos(repaid));
  if (r > c.threshold) return r;
  return Math.max(0, r - Math.max(0, dollars(agi * c.agiShare)));
}

/** The Schedule S lines a user may enter directly (business and rare items the federal inputs do not hold). */
const SCHEDULE_S_TYPED: [string, string][] = [
  ['2', 'A2 Deferred gains reinvested into an Opportunity Fund'], ['3', 'A3 Bonus depreciation (85%)'],
  ['4', 'A4 IRC section 179 expense (85% of the difference)'], ['5', 'A5 S corporation built-in gains tax'],
  ['6', 'A6 Federal basis over state basis of property disposed of'], ['7', 'A7 Federal net operating loss deduction'],
  ['8', 'A8 Income taxes deducted by an S corporation, partnership, estate or trust'],
  ['9', 'A9 NC 529 withdrawal not used for a permitted purpose (amount deducted before 2014)'],
  ['10', 'A10 Discharge of qualified principal residence debt (through 2025; blank: from Form 982)'], ['11', 'A11 Employer payments of qualified education loans'],
  ['12', 'A12 Expenses allocable to income not taxed by NC'], ['13', 'A13 Discharge of certain student loan debt (through 2025; blank: from the canceled debts)'],
  ['14', 'A14 Taxed pass-through entity loss'], ['15', 'A15 Other addition (e.g. "Domestic R&E", NCDOR notice)'],
  ['22', 'B22 Bonus asset basis'], ['23f', 'B23 Bonus depreciation (20% of 2020-2024 add-backs)'],
  ['24f', 'B24 IRC section 179 expense (20% of 2020-2024 add-backs)'], ['25', 'B25 Recognized IRC 1400Z-2 gain'],
  ['26', 'B26 Gain on exempt NC obligations issued before July 1, 1995'], ['27', 'B27 Exempt income of a member of a federally recognized Indian tribe'],
  ['28', 'B28 State basis over federal basis of property disposed of'], ['29', 'B29 Business expense not deducted because of a federal credit'],
  ['30', 'B30 Personal education student account deposits'], ['31', 'B31 State Emergency Response and Disaster Relief Reserve Fund payments'],
  ['32', 'B32 Certain economic incentive payments'], ['33', 'B33 Certain NC grant payments'],
  ['34', 'B34 NOL carrybacks (20% of 2013-2019 add-backs)'], ['35', 'B35 Excess NOL carryforward (20%)'],
  ['36', 'B36 Excess business loss (20%)'], ['37', 'B37 Business interest limitation (20%)'],
  ['38a', 'B38a Taxed pass-through entity income, NC sourced'], ['38b', 'B38b Taxed pass-through entity income, non-NC sourced'],
  ['39', 'B39 NC net operating loss (Form NC-NOL)'], ['40', 'B40 Other deduction (e.g. "Timber Casualty Loss", "Domestic R&E", NCDOR notice)'],
];
/**
 * D-400 Schedule PN, Parts B and C (D-401 p. 21): Column A the income from all sources (federal lines, no adjustments to
 * income), Column B "the amount of Column A received from North Carolina sources or income received while a resident"
 * (the split's state column); lines 17-20 the Schedule S additions and deductions "that relate to gross income" (every
 * Schedule S line is on PN or PN-1) with the North Carolina part in Column B; line 24 = line 22 / line 23, "may be greater
 * than 100%", four places.
 */
export function ncSchedulePn(py: PartYearInfo, S: Record<string, number>): { lines: Record<string, number>; pct: number } {
  const L: Record<string, number> = {};
  const col = (keys: string[], f: 'federal' | 'state') => dollars(keys.reduce((t, k) => t + num(py.lines[k]?.[f]), 0));
  const share = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + num(py.lines[k]?.federal), 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + num(py.lines[k]?.state), 0) / f)) : py.dayShare;
  };
  const income: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-1']], ['5', ['s1-2a']], ['6', ['s1-3']], ['7', ['7']], ['8', ['s1-4']],
    ['9', ['4b']], ['10', ['5b']], ['11', ['s1-5']], ['12', ['s1-6']], ['13', ['s1-7']], ['14', ['6b']], ['15', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  income.forEach(([l, keys]) => { L[`${l}A`] = col(keys, 'federal'); L[`${l}B`] = col(keys, 'state'); });
  L['16A'] = income.reduce((t, [l]) => t + L[`${l}A`], 0);
  L['16B'] = income.reduce((t, [l]) => t + L[`${l}B`], 0);
  // The North Carolina part of an adjustment: the share of the income line it relates to; a typed amount by days.
  const adjust = (line: string, sLines: string[], part: (sLine: string) => number) => {
    L[`${line}A`] = sLines.reduce((t, x) => t + (S[x] || 0), 0);
    L[`${line}B`] = sLines.reduce((t, x) => t + dollars((S[x] || 0) * part(x)), 0);
  };
  // Line 7 adds back the federal net operating loss, which column B does not hold when it is on the federal return.
  const typedPart = (sLine?: string) => (sLine === '7' && num(py.lines['s1-8a']?.federal) ? 0 : py.dayShare);
  adjust('17a', ['1'], () => share('2b'));
  adjust('17b', ['2'], typedPart);
  adjust('17c', ['3'], typedPart);
  adjust('17d', ['4'], typedPart);
  adjust('17e', ['5', '6', '7', '8', '9', '10', '11', '12', '13', '14'], typedPart);
  adjust('19a', ['17'], () => share('s1-1'));
  adjust('19b', ['18'], () => share('2b', '3b'));
  adjust('19c', ['19'], () => share('6b', '5b'));
  adjust('19d', ['20'], () => share('5b', '4b'));
  adjust('19e', ['22'], typedPart);
  adjust('19f', ['23f'], typedPart);
  adjust('19g', ['24f'], typedPart);
  adjust('19h', ['21', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38c', '39'], x => (x === '21' ? share('5b', '4b') : typedPart()));
  ['A', 'B'].forEach(c => {
    L[`18${c}`] = ['17a', '17b', '17c', '17d', '17e'].reduce((t, l) => t + L[`${l}${c}`], 0);
    L[`20${c}`] = ['19a', '19b', '19c', '19d', '19e', '19f', '19g', '19h'].reduce((t, l) => t + L[`${l}${c}`], 0);
    L[`21${c}`] = L[`16${c}`] + L[`18${c}`] - L[`20${c}`];
  });
  L['22'] = L['21B'];
  L['23'] = L['21A'];
  // Line 24: "Divide Line 22 by Line 23 ... may be greater than 100%"; not less than 0 (D-401, Line 13).
  const pct = L['23'] > 0 ? Math.max(0, Math.round((L['22'] / L['23']) * 10000 + 1e-9) / 10000) : (L['22'] > 0 ? 1 : 0);
  L['24-x10000'] = Math.round(pct * 10000);
  return { lines: L, pct };
}

/**
 * D-400TC Part 1 and the Out-of-State Tax Credit Worksheet (D-401 2024 and 2025, pp. 22-23), one worksheet per state:
 * line 1 `home.income`, the total income from all sources while a resident modified by the Schedule S adjustments (the
 * caller's figure); line 2 the part of line 1 taxed by the other state (income received while a resident and sourced to
 * it: wages where earned, property where it is); line 3 = line 2 / line 1, four places; line 4 `home.tax` (D-400 line 15);
 * line 5 = line 4 x line 3; line 6 the net tax paid to that state on the line 2 income (its tax as this app figures it;
 * for a part-year resident whose other return also covers the nonresident period, prorated by the line 2 income over the
 * income that state taxed); line 7 the lesser of lines 5 and 6. D-400TC line 7a is the total, line 7b the number of
 * states. Nonresidents get no credit.
 */
export function ncOtherStateCredit(ctx: StateContext, _rules: NcYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const sourced = dollars(sourcedWhileResident(ctx, r)['9'] || 0);
    const doubled = Math.max(0, Math.min(sourced, home.income, base.income > 0 ? dollars(base.income) : sourced));
    if (doubled <= 0 || home.income <= 0) return;
    const ratio = Math.min(1, Math.round((doubled / home.income) * 10000 + 1e-9) / 10000);
    const share = dollars(home.tax * ratio);
    const paid = py && base.income > doubled ? dollars(base.tax * doubled / base.income) : dollars(base.tax);
    const allowed = Math.max(0, Math.min(share, paid));
    const k = `TC-${r.state}-`;
    Object.assign(out.lines, { [`${k}1`]: home.income, [`${k}2`]: doubled, [`${k}3-x10000`]: Math.round(ratio * 10000), [`${k}4`]: home.tax, [`${k}5`]: share, [`${k}6`]: paid, [`${k}7`]: allowed });
    out.credited.push({ fromState: r.state, sourceTaxPaid: paid, homeAttributableTax: share, creditAllowed: allowed });
    out.total += allowed;
  });
  if (out.credited.length) {
    out.lines['TC-7b'] = out.credited.length;
    out.notes.push(`D-400TC Part 1: line 2 is the income ${py ? 'received while a North Carolina resident ' : ''}that is sourced to and taxed by the other state (wages where you worked, property where it is), and line 6 is that state's tax as this app figures it; the North Carolina adjustments related to that income are not split out. The net tax paid is the tax after the other state's credits, less any refund; attach a copy of the other state's return.`);
  }
  return out;
}

const ADDITION_LINES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15'];
const DEDUCTION_LINES = ['17', '18', '19', '20', '21', '22', '23f', '24f', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38c', '39', '40'];

function computeNc(ctx: StateContext, rules: NcYearRules): StateComputation {
  const fed = ctx.federal;
  const status = ncFilingStatus(ctx.input.filingStatus);
  const joint = ctx.input.filingStatus === 'married_joint';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const S: Record<string, number> = {};
  const A: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];

  // ---- Line 6: federal adjusted gross income, in whole dollars (D-401 p. 4: round to the nearest whole dollar).
  lines['6'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule S, Part A (additions). Line 1: interest on obligations of other states, not in federal AGI: 1099-INT
  // box 8 and 1099-DIV box 12, less the part from NC obligations (D-401 p. 17).
  const interestFacts = panelRows(ctx, 'nc-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  S['1'] = dollars(Math.max(0, exemptInterest - pos(interestFacts.ncObligationInterest)));
  const typed = panelRows(ctx, 'nc-schedule-s');
  const typedLine = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));
  ADDITION_LINES.slice(1).forEach(l => { S[l] = typedLine(l); });
  // Lines 10 and 13, for 2014 and 2021 through 2025: canceled main home debt, and student loans left out only by the
  // American Rescue Plan Act, less what insolvency would leave out (G.S. 105-153.5(c)).
  if (ctx.year <= 2025) {
    if (!S['10']) S['10'] = dollars(ofBothPeople(mainHomeDebtLeftOutOnlyAsSuch(ctx)));
    if (!S['13']) S['13'] = dollars(ofBothPeople(studentLoanDebtLeftOutFederally(ctx, STUDENT_LOAN_REASONS_OF_AMERICAN_RESCUE_PLAN)));
  }
  // Line 7: "If you utilized a federal net operating loss ... enter the amount of the loss deducted" (D-401).
  S['7'] = dollars(federalNetOperatingLossAddBack(ctx));
  S['16'] = ADDITION_LINES.reduce((s, l) => s + S[l], 0);

  // ---- Schedule S, Part B (deductions).
  // Line 17: state or local income tax refund included in federal AGI (Schedule 1 line 1).
  S['17'] = dollars(pos(fed.recoveries?.scheduleLine1));
  // Line 18: interest on obligations of the United States and its possessions: 1099-INT box 3, plus the part of
  // dividends a fund paid from U.S. obligations (the fund's statement).
  const treasury = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) : 0), 0);
  S['18'] = dollars(treasury + pos(interestFacts.usObligationDividends) + pos(panelSum(ctx, 'state-treasury-subtraction')));
  // Line 19: taxable Social Security and railroad retirement benefits (Form 1040 line 6b; Tier 2 railroad benefits on a
  // 1099-R marked below).
  const retireFacts = panelRows(ctx, 'nc-retirement');
  const distributions = fed.retirementDistributions || [];
  const taxableOf = (sourceId: unknown) => pos(distributions.find(d => String(d.id) === String(sourceId))?.taxable);
  const byKind = (kind: string) => retireFacts.filter(r => String(r.kind) === kind).reduce((s, r) => s + taxableOf(r.sourceId), 0);
  S['19'] = dollars(pos(fed.socialSecurity?.taxable) + byKind('railroad'));
  // Line 20: Bailey settlement retirement benefits; line 21: uniformed services retirement not deducted on line 20.
  S['20'] = dollars(byKind('bailey'));
  S['21'] = dollars(byKind('uniformed'));
  ['22', '23f', '24f', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '39', '40'].forEach(l => { S[l] = typedLine(l); });
  S['38a'] = typedLine('38a');
  S['38b'] = typedLine('38b');
  S['38c'] = S['38a'] + S['38b'];
  S['41'] = DEDUCTION_LINES.reduce((s, l) => s + S[l], 0);
  if (retireFacts.some(r => !distributions.some(d => String(d.id) === String(r.sourceId)))) {
    notes.push('A Schedule S retirement row names a 1099-R that is not in the income list: it was ignored.');
  }

  lines['7'] = S['16'];
  lines['8'] = lines['6'] + lines['7'];
  lines['9'] = S['41'];

  // ---- Line 10: child deduction (Child Deduction Worksheet, D-401 p. 13): each child for whom a federal child tax
  // credit is allowed, times the table amount for the filing status and federal AGI.
  const kids = pos(fed.dependentsCalc.ctcChildren);
  lines['10a'] = kids;
  lines['10b'] = kids * ncChildDeductionPerChild(lines['6'], status.group, rules.childDeduction);

  // ---- Line 11: NC standard deduction or NC itemized deductions (Schedule A).
  const dedFacts = panelRows(ctx, 'nc-deduction')[0] || {};
  const schA = fed.itemizedCalc.scheduleALines || {};
  const mfs = status.group === 'mfs';
  A['1'] = dollars(pos(schA['8e']));
  const reLimit = rules.realEstateTaxLimit === 'federal'
    ? pos(fed.itemizedCalc.saltCap ?? Infinity)
    : (mfs ? rules.realEstateTaxLimit / 2 : rules.realEstateTaxLimit);
  A['2'] = dollars(Math.min(pos(schA['5b']), reLimit));
  A['3'] = A['1'] + A['2'];
  // Line 4: $20,000 for both spouses together. Married filing separately: prorated by the share each spouse paid.
  let cap = rules.mortgagePropertyCap;
  if (mfs) {
    const spousePaid = pos(dedFacts.spouseMortgagePropertyTax);
    const both = A['3'] + spousePaid;
    if (both > rules.mortgagePropertyCap) cap = dollars(rules.mortgagePropertyCap * (both > 0 ? A['3'] / both : 0));
  }
  A['4'] = cap;
  A['5'] = Math.min(A['3'], A['4']);
  A['6'] = dollars(pos(schA['14']));
  A['7a'] = dollars(pos(schA['1']));
  A['7b'] = lines['6'];
  A['7c'] = Math.max(0, dollars(A['7b'] * rules.medicalFloor));
  A['7d'] = Math.max(0, A['7a'] - A['7c']);
  A['8'] = ncClaimOfRight(pos(dedFacts.claimOfRightRepaid), lines['6'], rules.claimOfRight);
  A['9'] = rules.gamblingLossesItemized ? dollars(pos(schA['16'])) : 0;
  A['10'] = A['5'] + A['6'] + A['7d'] + A['8'] + A['9'];
  // A one-amount "NC itemized" panel saved before this module: used as the Schedule A total when the federal Schedule A
  // inputs are empty.
  const legacyItemized = panelItems(ctx, 'nc-itemized').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  if (legacyItemized > 0 && A['10'] === 0) {
    A['10'] = dollars(legacyItemized);
    notes.push('NC itemized deductions were taken from the one amount entered under "NC Itemized Deductions"; enter the items on the federal Schedule A instead so the NC limits apply.');
  }
  // Standard deduction: zero when the filer is not eligible for the federal standard deduction (married filing
  // separately with a spouse who itemizes federally) or, married filing separately, when the spouse claims NC itemized
  // deductions (chart, D-401 p. 14).
  const spouseItemizes = mfs && (fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes' || !!dedFacts.spouseItemizesNc);
  const standard = spouseItemizes ? 0 : rules.standardDeduction[status.group];
  const choice = String(dedFacts.choice || 'auto');
  const itemize = choice === 'itemized' || (choice !== 'standard' && A['10'] > standard);
  lines['11'] = itemize ? A['10'] : standard;
  lines['11-itemized'] = itemize ? 1 : 0;
  if (spouseItemizes && !itemize) notes.push('Married filing separately and your spouse itemizes: your NC standard deduction is zero.');

  lines['12a'] = lines['9'] + lines['10b'] + lines['11'];
  lines['12b'] = lines['8'] - lines['12a'];
  // ---- Line 13 (part-year residents and nonresidents): the Schedule PN taxable percentage; line 14 = line 12b x line 13.
  const nr = ctx.residency === 'nonresident';
  const py = ctx.residency === 'part_year' ? ctx.partYear : nr ? ctx.nonresident : undefined;
  let PN: Record<string, number> = {};
  if (py) {
    const typedLines = typed.filter(r => pos(r.amount) > 0).map(r => String(r.line));
    const pn = ncSchedulePn(py, S);
    PN = pn.lines;
    lines['13-x10000'] = PN['24-x10000'];
    lines['14'] = dollars(lines['12b'] * pn.pct);
    notes.unshift(nr
      ? `Nonresident: line 14 is your North Carolina taxable income figured as if you were a resident (line 12b, ${lines['12b'].toLocaleString('en-US')}) times the Schedule PN taxable percentage (line 13, ${pn.pct.toFixed(4)}): your income from North Carolina sources over your income from all sources.`
      : `Part-year resident (North Carolina ${py.label}): line 14 is your North Carolina taxable income for the whole year (line 12b, ${lines['12b'].toLocaleString('en-US')}) times the Schedule PN taxable percentage (line 13, ${pn.pct.toFixed(4)}): the income you received while a resident or from North Carolina sources over your income from all sources.`);
    if (typedLines.length) notes.push(nr
      ? 'Schedule PN Column B: the Schedule S amounts you typed are left out of Column B (none of them is taken as relating to income from North Carolina sources); enter the part that does on your return yourself.'
      : 'Schedule PN Column B: the Schedule S amounts you typed are taken in proportion to your days of North Carolina residence; only the part that relates to income taxed by North Carolina belongs in Column B.');
    if (PN['17aA']) notes.push('Schedule PN line 17a: interest on other states\' obligations is split like your taxable interest (D-401 example: received evenly, half in Column B for a July 1 move).');
  } else {
    lines['14'] = lines['12b']; // full-year resident
  }
  lines['15'] = Math.max(0, dollars(lines['14'] * rules.rate));

  // ---- Line 16: Form D-400TC. Part 1, the credit for income tax paid to another state (residents, and part-year
  // residents for income received while a resident; nonresidents are not entitled). Worksheet line 1: the total income
  // from all sources while a resident modified by the Schedule S adjustments (Schedule PN line 21: Column A for a
  // full-year resident; for a part-year resident the same lines with only the income received while a resident).
  let tc1 = dollars(num(fed.incomeLines?.['9'])) + S['16'] - S['41'];
  if (py && !nr) {
    const residentOnly: PartYearInfo = { ...py, lines: Object.fromEntries(Object.entries(py.lines).map(([k, l]) => [k, { ...l, state: l.resident }])) };
    tc1 = ncSchedulePn(residentOnly, S).lines['21B'];
  }
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : ncOtherStateCredit(ctx, rules, { tax: lines['15'], income: tc1 });
  notes.push(...osc.notes);
  const tc = panelRows(ctx, 'nc-tax-credits')[0] || {};
  const TC: Record<string, number> = {};
  Object.assign(TC, Object.fromEntries(Object.entries(osc.lines).map(([k, v]) => [k.replace(/^TC-/, ''), v])));
  TC['7a'] = dollars(osc.total);
  TC['8'] = dollars(pos(tc.rehab3dIncome));
  TC['9'] = dollars(pos(tc.rehab3dNonincome));
  TC['10b'] = dollars(pos(tc.mill3hIncome));
  TC['11b'] = dollars(pos(tc.mill3hNonincome));
  TC['12'] = dollars(pos(tc.rehab3lIncome));
  TC['13'] = dollars(pos(tc.rehab3lNonincome));
  TC['14'] = dollars(pos(tc.carryover) + pos(panelSum(ctx, 'state-credit-general')));
  TC['16'] = ['7a', '8', '9', '10b', '11b', '12', '13', '14'].reduce((s, k) => s + TC[k], 0);
  TC['17'] = lines['15'];
  TC['18'] = Math.min(TC['16'], TC['17']);
  TC['19'] = dollars(pos(tc.nc478));
  TC['20'] = Math.min(TC['18'] + TC['19'], lines['15']);
  lines['16'] = TC['20'];
  lines['17'] = lines['15'] - lines['16'];

  // ---- Line 18: consumer use tax (D-401 p. 26).
  const ut = panelRows(ctx, 'nc-use-tax')[0];
  let useTax = 0;
  if (ut) {
    if (String(ut.method) === 'table') {
      const fromTable = ncUseTaxFromTable(lines['14'], rules);
      if (fromTable === null) notes.push(`No ${ctx.year} consumer use tax table is published: enter your purchases instead.`);
      else useTax = fromTable;
    } else if (String(ut.method) === 'worksheet') {
      const rate = [0.0675, 0.07, 0.0725, 0.075].find(r => Math.abs(r - num(ut.rate)) < 1e-9) ?? 0.0675;
      const tax = pos(ut.purchases) * rate;
      useTax = dollars(Math.max(0, tax - Math.min(tax, pos(ut.otherStateSalesTax))));
      if (ctx.year >= 2026) notes.push('Consumer use tax 2026: county rates changed during 2026 and the 2026 worksheet is not published; check the rate you chose.');
    }
  }
  lines['18'] = useTax;
  lines['19'] = lines['17'] + lines['18'];

  // ---- Payments, lines 20-25.
  const wh = stateWithholding(ctx);
  const whBy = (who: PersonRole) => ctx.documents.filter(d => d.stateTaxWithheld > 0 && (joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer') === who).reduce((s, d) => s + d.stateTaxWithheld, 0);
  lines['20a'] = dollars(whBy('taxpayer'));
  lines['20b'] = joint ? dollars(whBy('spouse')) : 0;
  const other = paymentsFromPanel(ctx, { estimated: '21a', priorYearOverpayment: '21a', extension: '21b' });
  // Line 21a: estimated tax, "including any portion of your 2024 refund that was applied to your 2025 estimated income tax".
  lines['21a'] = dollars(other.filter(p => p.id === 'estimated' || p.id === 'prior_year_overpayment').reduce((s, p) => s + p.amount, 0));
  lines['21b'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  lines['21c'] = 0; // nonresident partners only (WP-M2)
  lines['21d'] = 0; // nonresident S corporation shareholders only (WP-M2)
  lines['23'] = lines['20a'] + lines['20b'] + lines['21a'] + lines['21b'] + lines['21c'] + lines['21d'];
  lines['25'] = lines['23']; // lines 22 and 24 are for amended returns
  lines['26a'] = Math.max(0, lines['19'] - lines['25']);
  lines['27'] = lines['26a']; // penalties and interest (26b-26e) are not figured
  lines['28'] = Math.max(0, lines['25'] - lines['19']);
  const pay = panelRows(ctx, 'nc-payments')[0] || {};
  let left = lines['28'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['29'] = take(pay.applyToNextYear);
  lines['30'] = take(pay.wildlifeFund);
  lines['31'] = take(pay.educationFund);
  lines['32'] = take(pay.cancerProgram);
  lines['33'] = lines['29'] + lines['30'] + lines['31'] + lines['32'];
  lines['34'] = lines['28'] - lines['33'];
  if (lines['33'] > 0) notes.push(`Of your $${lines['28']} overpayment, $${lines['33']} is applied to next year's estimated tax or contributed (lines 29-32); $${lines['34']} is refunded.`);

  // ---- Filing requirement (D-401 p. 6): federal gross income above the NC standard deduction for the status.
  const gross = pos(fed.grossIncomeCalc.result);
  const threshold = spouseItemizes ? 0 : rules.standardDeduction[status.group];
  if (gross <= threshold && lines['23'] === 0) notes.push(`Federal gross income is not more than $${threshold}: a D-400 is not required, but you may file to claim a refund (D-401 p. 5).`);
  if (!fed.dependentsCalc.filerCtcSsnOk && kids > 0) notes.push('The child deduction counts only children for whom a federal child tax credit is allowed.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [
    { id: 'other_states', line: '16', label: 'Credit for income tax paid to another state (D-400TC Part 1)', amount: Math.min(TC['7a'], TC['18']), refundable: false },
    { id: 'd400tc_other', line: '16', label: 'Historic rehabilitation credits and carryovers (D-400TC Parts 2-3)', amount: TC['18'] - Math.min(TC['7a'], TC['18']), refundable: false },
    { id: 'nc478', line: '16', label: 'Business incentive and energy credits (Form NC-478)', amount: TC['20'] - TC['18'], refundable: false },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['20a'] + lines['20b'] > 0) payments.push({ id: 'withholding', line: '20', label: 'NC income tax withheld', amount: lines['20a'] + lines['20b'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'extension' ? '21b' : '21a' }));
  const otherTaxes: StateLine[] = useTax ? [{ line: '18', label: 'Consumer use tax', amount: useTax }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    step('6', 'Federal adjusted gross income'), step('7', 'Additions (Schedule S Part A)'), step('8', 'Lines 6 + 7'),
    step('9', 'Deductions (Schedule S Part B)'), step('10b', `Child deduction (${kids} ${kids === 1 ? 'child' : 'children'})`),
    step('11', itemize ? 'NC itemized deductions (Schedule A)' : 'NC standard deduction'),
    ...(py ? [step('12b', 'Taxable income as a full-year resident'), step('13-x10000', 'Schedule PN taxable percentage (x 10,000)')] : []),
    step('14', 'North Carolina taxable income'), step('15', `North Carolina income tax (${(rules.rate * 100).toFixed(2)}%)`),
    step('16', 'Tax credits (D-400TC)'), step('18', 'Consumer use tax'), step('19', 'Total tax'),
    step('23', 'Withholding and other payments'), step('26a', 'Tax due'), step('28', 'Overpayment'), step('34', 'Amount to be refunded'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'D-400 line 6: federal adjusted gross income', amount: lines['6'] },
    stateIncome: lines['8'] - lines['9'],
    deductions: lines['10b'] + lines['11'],
    exemptions: 0,
    taxableIncome: lines['14'],
    taxBeforeCredits: lines['15'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(S).map(([k, v]) => [`S-${k}`, v])),
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(TC).map(([k, v]) => [`TC-${k}`, v])),
      Object.fromEntries(Object.entries(PN).map(([k, v]) => [`PN-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: the income North Carolina taxed (lines 8 - 9 for a resident; Schedule PN line 22
    // for a part-year resident or nonresident) and the tax after credits (line 17).
    creditBase: { income: py ? PN['22'] : lines['8'] - lines['9'], tax: lines['17'] },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'nc-retirement', section: 'adjustments', title: 'NC retirement deductions (Schedule S lines 19-21)',
    officialTitle: 'D-400 Schedule S lines 19, 20, 21',
    shortExplanation: 'Mark each 1099-R that NC does not tax: Bailey settlement benefits (NC, NC local or federal government retirement with 5 years of creditable service by August 12, 1989), U.S. uniformed services retirement (20 years or medical retirement, or Survivor Benefit Plan), or Tier 2 railroad retirement. Its federally taxable amount is deducted.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'NC treatment', kind: 'select', options: [['bailey', 'Line 20: Bailey settlement (vested by Aug. 12, 1989)'], ['uniformed', 'Line 21: uniformed services retirement or SBP'], ['railroad', 'Line 19: railroad retirement (Tier 1 or 2)']] },
    ],
  },
  {
    key: 'nc-interest-facts', section: 'adjustments', title: 'NC interest and dividend facts (Schedule S lines 1 and 18)',
    officialTitle: 'D-400 Schedule S lines 1 and 18',
    shortExplanation: 'NC adds tax-exempt interest from other states\' bonds (1099-INT box 8, 1099-DIV box 12) and deducts interest on U.S. obligations (1099-INT box 3). Enter the parts your forms do not show separately.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'ncObligationInterest', label: 'Part of tax-exempt interest and exempt-interest dividends from NC obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends paid from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'nc-schedule-s', section: 'adjustments', title: 'Other NC additions and deductions (Schedule S)',
    officialTitle: 'D-400 Schedule S Parts A and B',
    shortExplanation: 'Schedule S items the federal return does not hold (business decoupling, pass-through entity amounts, NC net operating loss). One row per line, the amount as the line instructions figure it.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add Schedule S line',
    fields: [
      { key: 'line', label: 'Schedule S line', kind: 'select', options: SCHEDULE_S_TYPED },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'nc-deduction', section: 'itemized', title: 'NC standard or itemized deduction (Schedule A)',
    officialTitle: 'D-400 line 11 • Schedule A',
    shortExplanation: 'NC itemized deductions are figured from your federal Schedule A entries (mortgage interest and real estate taxes up to $20,000 together, charity, medical over 7.5% of AGI, gambling losses from 2025). Enter what the federal inputs do not hold.',
    ratingKey: 'itemized-mortgage', size: 'lg',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'NC standard deduction'], ['itemized', 'NC itemized deductions']] },
      { key: 'claimOfRightRepaid', label: 'Schedule A line 8: claim of right income repaid this year (not deducted in AGI)', kind: 'money' },
      { key: 'spouseItemizesNc', label: 'Married filing separately: my spouse claims NC itemized deductions', kind: 'check' },
      { key: 'spouseMortgagePropertyTax', label: 'Married filing separately: mortgage interest and real estate taxes my spouse paid', kind: 'money' },
    ],
  },
  {
    key: 'nc-tax-credits', section: 'credits', title: 'NC tax credits (D-400TC Parts 2 and 3)',
    officialTitle: 'D-400TC lines 8-14 and 19',
    shortExplanation: 'Installments of historic rehabilitation credits, credits carried over from earlier years, and business incentive and energy credits from Form NC-478. Together with the credit for tax paid to another state they cannot exceed the tax.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'rehab3dIncome', label: 'Line 8: income-producing historic structure (Article 3D)', kind: 'money' },
      { key: 'rehab3dNonincome', label: 'Line 9: nonincome-producing historic structure (Article 3D)', kind: 'money' },
      { key: 'mill3hIncome', label: 'Line 10b: income-producing historic mill (Article 3H)', kind: 'money' },
      { key: 'mill3hNonincome', label: 'Line 11b: nonincome-producing historic mill (Article 3H)', kind: 'money' },
      { key: 'rehab3lIncome', label: 'Line 12: income-producing historic structure (Article 3L, NC-Rehab)', kind: 'money' },
      { key: 'rehab3lNonincome', label: 'Line 13: nonincome-producing historic structure (Article 3L, NC-Rehab)', kind: 'money' },
      { key: 'carryover', label: 'Line 14: credits carried over from earlier years', kind: 'money' },
      { key: 'nc478', label: 'Line 19: business incentive and energy credits (Form NC-478, after its 50% limit)', kind: 'money' },
    ],
  },
  {
    key: 'nc-use-tax', section: 'credits', title: 'NC consumer use tax',
    officialTitle: 'D-400 line 18',
    shortExplanation: 'Use tax on items bought without NC sales tax (online, out of state). Use the table if you have no records, or the worksheet with your purchases.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'method', label: 'How', kind: 'select', options: [['none', 'No use tax is due'], ['table', 'Estimate from the table (no records)'], ['worksheet', 'Worksheet: my out-of-state purchases']] },
      { key: 'purchases', label: 'Worksheet line 1: out-of-state purchases, including delivery', kind: 'money' },
      { key: 'rate', label: 'Worksheet line 2: rate for your county', kind: 'select', options: [['0.0675', '6.75% (most counties)'], ['0.07', '7%'], ['0.0725', '7.25% (Mecklenburg, Wake)'], ['0.075', '7.5% (Durham, Orange)']] },
      { key: 'otherStateSalesTax', label: 'Worksheet line 3: sales tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('NC'),
    title: 'NC estimated and other payments',
    officialTitle: 'D-400 lines 21a, 21b and 29-32',
    fields: [
      ...(paymentsPanel('NC').fields || []),
      { key: 'applyToNextYear', label: 'Line 29: part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'wildlifeFund', label: 'Line 30: NC Nongame and Endangered Wildlife Fund', kind: 'money' },
      { key: 'educationFund', label: 'Line 31: NC Education Endowment Fund', kind: 'money' },
      { key: 'cancerProgram', label: 'Line 32: NC Breast and Cervical Cancer Control Program', kind: 'money' },
    ],
  },
];

export const NC: StateModule<NcYearRules> = {
  code: 'NC',
  name: 'North Carolina',
  forms: { resident: 'Form D-400', nonresident: 'Form D-400 (Schedule PN)' },
  years: NC_RULES,
  computeResident: computeNc,
  // WP-M1: Schedule PN, the D-400 line 13 taxable percentage (computeNc reads ctx.partYear).
  partYear: { method: 'income_ratio', form: 'Form D-400 with Schedule PN (part-year resident)', compute: computeNc },
  // WP-M2: the same D-400 with Schedule PN for a nonresident (Column B the income from North Carolina sources), and D-400TC
  // Part 1 with the Out-of-State Tax Credit Worksheet.
  nonresident: { method: 'income_ratio', form: 'Form D-400 with Schedule PN (nonresident)', compute: computeNc },
  otherStateCredit: { form: 'Form D-400TC Part 1 (Out-of-State Tax Credit Worksheet)', compute: ncOtherStateCredit },
  // The old table's nonresident approximation, not used while `nonresident` is set: NC-source income less the full NC
  // standard deduction, at the year's rate.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = rules.standardDeduction[ncFilingStatus(status).group];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * rules.rate, deduction };
  },
  treatmentOfFederalLossAmounts: {
    // G.S. 105-153.5(c)(6) adds the federal deduction back (Schedule S line 7); 105-153.5A allows the North Carolina
    // loss.
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule S line 7', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'nc-schedule-s', '7') },
      sentenceOnReturn: () => 'North Carolina adds it back (Schedule S line 7) and allows its own loss (line 39, Form NC-NOL).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'nc-schedule-s', '39') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under the North Carolina inputs.' },
    },
  },
  reciprocalWith: [], // North Carolina has no reciprocal wage agreements (D-401 2024 and 2025: none listed)
  panels: PANELS,
};
