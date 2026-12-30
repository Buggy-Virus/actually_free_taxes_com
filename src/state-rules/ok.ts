/**
 * Oklahoma (WP-S3): resident Form 511 for tax years 2024, 2025 and 2026, line by line, with Schedules 511-A to 511-G,
 * the tax table, Form 511-EIC and Form 538-S.
 *
 * Sources, read 2026-11-30 on oklahoma.gov/tax:
 * - 2024 Form 511 packet (forms/individuals/past-year/2024/511-Pkt-2024.pdf) and 2025 Form 511 packet
 *   (forms/individuals/current/511-Pkt.pdf): who must file and Charts A and B, rounding, filing status, exemptions
 *   (regular, special 65 or older with the AGI limits, blind, dependents), lines 1-42, Schedules 511-A (subtractions,
 *   including the retirement exclusions A3-A7), 511-B (additions), 511-C (adjustments), 511-D (itemized deductions and
 *   the $17,000 limit), 511-E (proration), 511-F (child care / child tax credit), 511-G (earned income credit), the use
 *   tax table, the sales tax relief credit (Form 538-S) and the tax tables (2,000 rows each, checked row by row).
 * - Form 511-EIC 2024, 2025 (forms/individuals/current/511-EIC.pdf) and 2026 (developer draft): the Oklahoma EIC is 5%
 *   of the federal EIC computed under the 2020 rules, looked up in the printed 2020 EIC Table for this year's or the prior
 *   year's earned income, whichever gives more.
 * - 2026: the developer packet (forms/software-developers/Dev511-Pkt-26.pdf, "2026 Oklahoma Resident Individual Income
 *   Tax Forms and Instructions"): "The top individual income tax rate decreased to 4.5%. The tax tables have been
 *   revised"; standard deductions, exemptions and credits as in 2025; tax table to $95,000 and the computation above it.
 *
 * Oklahoma starts from federal AGI, subtracts Schedule 511-A, removes out-of-state business and property income, adds
 * Schedule 511-B, subtracts Schedule 511-C adjustments, then the standard deduction (or Oklahoma itemized deductions when
 * the federal return itemized) and $1,000 per exemption, and reads the tax from the tax table (two columns: single or
 * married filing separately, and married filing jointly, head of household or qualifying surviving spouse).
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2) file Form 511-NR (computeOkPartYear below). The credit for tax
 * paid to another state (WP-M2) is Form 511-TX, `okOtherStateCredit`. Left to other packages: the return itself (WP-O3).
 * Oklahoma has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { amountTypedOnFormLine, bracketTax, creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { federalNetOperatingLossAddBack } from './net-operating-loss.js';
import { lumpSumForms, lumpSumTaxedAmount, lumpSumTotal, shareOfLumpSumReceivedAsResident } from './lump-sum-distribution.js';
import { Form4972ForParticipant } from '../form4972.js';
import { eicFromTable, eicParams } from '../family-credits.js';

const OTC = 'https://oklahoma.gov/content/dam/ok/en/tax/documents/forms';

type OkColumn = 'S' | 'J';

export interface OkYearRules extends StateYearRulesBase {
  /**
   * Tax: the brackets of each column, the tax table below `tableLimit` ($50 rows, tax at the row midpoint), and at or
   * above it "$<base> plus <topRate> over $<tableLimit>".
   */
  brackets: Record<OkColumn, { min: number; max: number; rate: number }[]>;
  tableLimit: number;
  chartBase: Record<OkColumn, number>;
  topRate: number;
  /** Line 10: standard deduction, single / MFS, joint / QSS, head of household. */
  standardDeduction: { single: number; joint: number; hoh: number };
  /** Line 11: amount per exemption. */
  exemption: number;
  /** Special exemption (65 or older): federal AGI limit by status. */
  specialExemptionAgi: { single: number; joint: number; mfs: number; hoh: number };
  /** Schedule 511-D: itemized deductions other than medical and charity are limited to this. */
  itemizedLimit: number;
  /** Schedule 511-A lines 5 and 6: retirement exclusion per person. */
  retirementExclusion: number;
  /** Schedule 511-C line 3: Oklahoma 529 deduction per return (joint). */
  plan529: { single: number; joint: number };
  /** Schedule 511-F: federal AGI limit, 20% of the child care credit or 5% of the child tax credit. */
  childCredit: { agiLimit: number; careShare: number; ctcShare: number };
  /** Form 538-S: $40 per exemption, household income limits. */
  salesTaxRelief: { perExemption: number; limit: number; limitQualified: number };
  /** Line 19: Use Tax Table rows (federal AGI below `lessThan` -> amount), then AGI x overRate. */
  useTaxTable: { lessThan: number[]; overRate: number };
  provisional: string[];
}

const OLD_S = [
  { min: 0, max: 1000, rate: 0.0025 }, { min: 1000, max: 2500, rate: 0.0075 }, { min: 2500, max: 3750, rate: 0.0175 },
  { min: 3750, max: 4900, rate: 0.0275 }, { min: 4900, max: 7200, rate: 0.0375 }, { min: 7200, max: Infinity, rate: 0.0475 },
];
const OLD_J = [
  { min: 0, max: 2000, rate: 0.0025 }, { min: 2000, max: 5000, rate: 0.0075 }, { min: 5000, max: 7500, rate: 0.0175 },
  { min: 7500, max: 9800, rate: 0.0275 }, { min: 9800, max: 14400, rate: 0.0375 }, { min: 14400, max: Infinity, rate: 0.0475 },
];
// 2026 (HB 2764 rates as the 2026 tables apply them): 0% to $3,750, 2.5% to $4,900, 3.5% to $7,200, 4.5% above; the
// joint column doubled.
const NEW_S = [{ min: 0, max: 3750, rate: 0 }, { min: 3750, max: 4900, rate: 0.025 }, { min: 4900, max: 7200, rate: 0.035 }, { min: 7200, max: Infinity, rate: 0.045 }];
const NEW_J = [{ min: 0, max: 7500, rate: 0 }, { min: 7500, max: 9800, rate: 0.025 }, { min: 9800, max: 14400, rate: 0.035 }, { min: 14400, max: Infinity, rate: 0.045 }];

/** Use Tax Table (2024, 2025 and 2026 packets): rows "At least / But less than", $1 to $30, then AGI x 0.00056. */
const USE_TAX: OkYearRules['useTaxTable'] = {
  lessThan: [2090, 4670, 6420, 8170, 9920, 11795, 13545, 15295, 17170, 18920, 20670, 22420, 24295, 26045, 27795, 29670, 31420,
    33170, 34920, 36795, 38545, 40295, 42170, 43920, 45670, 47420, 49295, 51045, 52795, 54670],
  overRate: 0.00056,
};

const COMMON = {
  standardDeduction: { single: 6350, joint: 12700, hoh: 9350 }, // line 10
  exemption: 1000, // line 11: "X $1,000"
  specialExemptionAgi: { single: 15000, joint: 25000, mfs: 12500, hoh: 19000 }, // Exemptions, Special (1)-(4)
  itemizedLimit: 17000, // Schedule 511-D line 8
  retirementExclusion: 10000, // Schedule 511-A lines A5, A6
  plan529: { single: 10000, joint: 20000 }, // Schedule 511-C line C3
  childCredit: { agiLimit: 100000, careShare: 0.20, ctcShare: 0.05 }, // line 15 / Schedule 511-F
  salesTaxRelief: { perExemption: 40, limit: 20000, limitQualified: 50000 }, // Form 538-S line 15 and Steps 2-3
  useTaxTable: USE_TAX,
};

export const OK_RULES: Partial<Record<TaxYear, OkYearRules>> = {
  2024: {
    sources: [`${OTC}/individuals/past-year/2024/511-Pkt-2024.pdf`, `${OTC}/individuals/past-year/2024/511-EIC-2024.pdf`],
    brackets: { S: OLD_S, J: OLD_J },
    tableLimit: 100000,
    chartBase: { S: 4562, J: 4373 }, // "$4,562 plus 0.0475 over $100,000", "$4,373 plus 0.0475 over $100,000"
    topRate: 0.0475,
    ...COMMON,
    provisional: [],
  },
  2025: {
    sources: [`${OTC}/individuals/current/511-Pkt.pdf`, `${OTC}/individuals/current/511-EIC.pdf`],
    brackets: { S: OLD_S, J: OLD_J },
    tableLimit: 100000,
    chartBase: { S: 4562, J: 4373 },
    topRate: 0.0475,
    ...COMMON,
    provisional: [],
  },
  2026: {
    sources: [`${OTC}/software-developers/Dev511-Pkt-26.pdf`, `${OTC}/software-developers/Dev511-EIC-26.pdf`, `${OTC}/software-developers/DeveloperDraftsFinals.pdf`],
    brackets: { S: NEW_S, J: NEW_J },
    tableLimit: 95000,
    chartBase: { S: 4060, J: 3845 }, // "$4,060 plus 0.045 over $95,000", "$3,845 plus 0.045 over $95,000"
    topRate: 0.045,
    ...COMMON,
    // The OTC Developer Forms list (2026 Oklahoma Income Tax Forms, 11/9/26) marks the 2026 Form 511 "Final 10/13".
    provisional: [],
  },
};

/** 2020 EIC parameters behind the 2020 EIC Table printed on Form 511-EIC (every printed cell checked); the maximum credit is the unrounded phase-in amount, as the table uses it. */
const EIC_2020 = eicParams(0, [7030, 10540, 14800, 14800], [7030 * 0.0765, 10540 * 0.34, 14800 * 0.40, 14800 * 0.45],
  [14680, 25220, 25220, 25220], [21710, 47646, 53330, 56844], [8790, 19330, 19330, 19330], [15820, 41756, 47440, 50954]);
/** Form 511-EIC line 19: below these AGI amounts (no child; one or more), the credit on earned income is used. */
const EIC_AGI_CHECK = { none: { other: 8800, joint: 14700 }, some: { other: 19350, joint: 25250 } };

/** Form 511-EIC lines 15-20 for one year: the 2020 EIC Table on earned income, and on AGI when it is larger. */
export function okEic2020(earnedIncome: number, agi: number, children: number, joint: boolean): number {
  const col = EIC_2020.byChildren[Math.min(3, Math.max(0, children)) as 0 | 1 | 2 | 3];
  const onEarned = dollars(eicFromTable(earnedIncome, col, joint));
  if (dollars(agi) === dollars(earnedIncome)) return onEarned;
  const check = children > 0 ? EIC_AGI_CHECK.some : EIC_AGI_CHECK.none;
  if (agi < (joint ? check.joint : check.other)) return onEarned;
  return Math.min(onEarned, dollars(eicFromTable(agi, col, joint)));
}

/** Form 511 status and the tax table column. */
export function okFilingStatus(status: FilingStatus): { code: string; label: string; column: OkColumn; key: 'single' | 'joint' | 'mfs' | 'hoh' | 'qss' } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing joint return', column: 'J', key: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married filing separate', column: 'S', key: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household with qualifying person', column: 'J', key: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse with dependent child', column: 'J', key: 'qss' };
    default: return { code: '1', label: 'Single', column: 'S', key: 'single' };
  }
}

/** Line 14a: the tax table ($50 rows, tax at the midpoint, whole dollars) below the table limit, the computation above. */
export function okTax(taxable: number, column: OkColumn, rules: OkYearRules): number {
  const x = Math.max(0, taxable);
  if (x < rules.tableLimit) {
    const lo = Math.floor(x / 50) * 50;
    return dollars(bracketTax(lo + 25, rules.brackets[column]));
  }
  return dollars(rules.chartBase[column] + (x - rules.tableLimit) * rules.topRate);
}

/** Line 19: the Use Tax Table amount for a federal AGI. */
export function okUseTaxFromTable(agi: number, rules: OkYearRules): number {
  const t = rules.useTaxTable;
  const i = t.lessThan.findIndex(lt => agi < lt);
  return i >= 0 ? i + 1 : dollars(agi * t.overRate);
}

/** Counts the lump sums of Form 4972 with the other pensions of the same kind (the filer's mark on the Form 1099-R). */
function addLumpSumsByKind(ctx: StateContext, marks: Record<string, unknown>[], totals: Record<string, Record<PersonRole, number>>, share: (form: Form4972ForParticipant) => number): void {
  lumpSumForms(ctx).forEach(form => {
    const kind = String((marks.find(mark => form.sourceIds.some(id => String(id) === String(mark.sourceId))) || {}).kind || 'other');
    if (totals[kind]) totals[kind][form.recipient] += lumpSumTaxedAmount(form) * share(form);
  });
}

function computeOk(ctx: StateContext, rules: OkYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = okFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const A: Record<string, number> = {};
  const B: Record<string, number> = {};
  const C: Record<string, number> = {};
  const D: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'ok-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const typed = panelRows(ctx, 'ok-schedules');
  const typedSum = (line: string) => dollars(typed.filter(r => String(r.line) === line).reduce((s, r) => s + pos(r.amount), 0));

  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule 511-A: subtractions.
  const interest = panelRows(ctx, 'ok-interest-facts');
  A['1'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + interest.reduce((s, r) => s + pos(r.usObligationIncomeOther), 0));
  A['2'] = dollars(pos(fed.socialSecurity?.taxable));
  // Retirement: each 1099-R by kind and person (A3 CSRS in lieu of Social Security, A4 military, A5 Oklahoma government or
  // federal civil service up to $10,000, A6 other qualified retirement up to $10,000 less A5, A7 railroad retirement).
  const retire = panelRows(ctx, 'ok-retirement');
  const sum = { csrs: { taxpayer: 0, spouse: 0 }, military: { taxpayer: 0, spouse: 0 }, gov: { taxpayer: 0, spouse: 0 }, other: { taxpayer: 0, spouse: 0 }, rrb: { taxpayer: 0, spouse: 0 } };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const who: PersonRole = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const kind = String((retire.find(r => String(r.sourceId) === String(d.id)) || {}).kind || 'other');
    const early = d.codes.includes('1');
    const k = (kind === 'gov' && early ? 'other' : kind) as keyof typeof sum;
    if (sum[k]) sum[k][who] += pos(d.taxable);
  });
  // "The lump-sum distribution, added back on this line [511-B line 3], may qualify for an exclusion of retirement benefits".
  if (!typedSum('B3')) addLumpSumsByKind(ctx, retire, sum, () => 1);
  const both = (f: (w: PersonRole) => number) => f('taxpayer') + f('spouse');
  A['3'] = dollars(both(w => sum.csrs[w]));
  A['4'] = dollars(both(w => sum.military[w]));
  const a5 = (w: PersonRole) => Math.min(rules.retirementExclusion, sum.gov[w]);
  A['5'] = dollars(both(a5));
  A['6'] = dollars(both(w => Math.min(Math.max(0, rules.retirementExclusion - a5(w)), sum.other[w])));
  A['7'] = dollars(both(w => sum.rrb[w]));
  ['8', '9', '10', '11', '12', '14', '15', '16', '17'].forEach(l => { A[l] = typedSum(`A${l}`); });
  // A13: the state income tax refund included in federal income (Schedule 1 line 1).
  A['13'] = dollars(pos(fed.recoveries?.scheduleLine1));
  A['18'] = Object.keys(A).filter(k => k !== '18').reduce((s, k) => s + A[k], 0);
  lines['2'] = A['18'];
  lines['3'] = lines['1'] - lines['2'];
  lines['4'] = dollars(pos(facts.outOfStateIncome));
  lines['5'] = lines['3'] - lines['4'];

  // ---- Schedule 511-B: additions.
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  B['1'] = dollars(Math.max(0, muni - interest.reduce((s, r) => s + pos(r.oklahomaObligationInterest), 0)) + interest.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  ['2', '3', '4', '5', '6', '7', '8', '9'].forEach(l => { B[l] = typedSum(`B${l}`); });
  // "Lump-sum distributions not included in the Federal AGI shall be added to the Federal AGI."
  B['3'] = B['3'] || dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'whole'));
  // "The federal NOL(s) shall be added on Schedule 511-B, line 4" (511 packet).
  B['4'] = dollars(federalNetOperatingLossAddBack(ctx));
  B['10'] = Object.keys(B).filter(k => k !== '10').reduce((s, k) => s + B[k], 0);
  lines['6'] = B['10'];
  lines['7'] = lines['5'] + lines['6'];

  // ---- Schedule 511-C: adjustments.
  const people = panelRows(ctx, 'ok-person-facts');
  C['1'] = dollars(people.reduce((s, r) => s + pos(r.militaryPay), 0));
  C['2'] = typedSum('C2');
  C['3'] = Math.min(joint ? rules.plan529.joint : rules.plan529.single, dollars(pos(facts.plan529Contributions)));
  C['4'] = typedSum('C4');
  C['5'] = typedSum('C5');
  C['6'] = typedSum('C6');
  C['7'] = C['1'] + C['2'] + C['3'] + C['4'] + C['5'] + C['6'];
  lines['8'] = C['7'];
  lines['9'] = lines['7'] - lines['8'];

  // ---- Line 10: the federal choice decides: Oklahoma itemized deductions (Schedule 511-D) or the standard deduction.
  const fedItemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const sa = fed.itemizedCalc.scheduleALines || {};
  let deduction: number;
  if (fedItemized) {
    D['1'] = dollars(pos(sa['17']));
    // Line 2: state and local income or sales taxes on Schedule A line 5a; when line 5e is limited, the part of 5a
    // inside 5e (taken in proportion to line 5d).
    const l5a = pos(sa['5a']);
    const l5d = pos(sa['5d']);
    const l5e = pos(sa['5e']);
    D['2'] = dollars(l5e < l5d && l5d > 0 ? l5a * l5e / l5d : l5a);
    D['3'] = D['1'] - D['2'];
    D['4'] = dollars(pos(sa['4']));
    D['5'] = dollars(pos(sa['14']));
    D['6'] = D['3'] - D['4'] - D['5'];
    D['11'] = D['6'] > rules.itemizedLimit ? rules.itemizedLimit + D['4'] + D['5'] : D['3'];
    deduction = D['11'];
  } else {
    deduction = st.key === 'single' || st.key === 'mfs' ? rules.standardDeduction.single : st.key === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.joint;
  }

  // ---- Exemptions (top of form): regular, special (65 or older, AGI limits), blind, dependents.
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || (person(who) as { claimedAsDependent?: boolean }).claimedAsDependent);
  const spouseOn = joint || ((st.key === 'mfs' || st.key === 'hoh') && !!facts.spouseNoIncome);
  const specialLimit = st.key === 'single' ? rules.specialExemptionAgi.single : st.key === 'mfs' ? rules.specialExemptionAgi.mfs : st.key === 'hoh' ? rules.specialExemptionAgi.hoh : rules.specialExemptionAgi.joint;
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const specialOk = lines['1'] <= specialLimit;
  const ex = (who: PersonRole) => (claimable(who) ? 0 : 1) + (specialOk && is65(who) ? 1 : 0) + (person(who).blind ? 1 : 0);
  lines['Fa'] = ex('taxpayer');
  lines['Fb'] = spouseOn ? ex('spouse') : 0;
  const depCalc = fed.dependentsCalc;
  lines['Fc'] = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  const exemptions = lines['Fa'] + lines['Fb'] + lines['Fc'];
  lines['F-total'] = exemptions;

  if (lines['4'] > 0) {
    // Schedule 511-E: deductions and exemptions prorated by Oklahoma AGI over federal AGI less 511-A subtractions.
    const E: Record<string, number> = {};
    E['1'] = deduction; E['2'] = exemptions * rules.exemption; E['3'] = E['1'] + E['2'];
    E['4'] = lines['3'] > 0 ? Math.min(100, Math.round(lines['7'] / lines['3'] * 10000) / 100) : 100;
    E['5'] = dollars(E['3'] * E['4'] / 100);
    Object.entries(E).forEach(([k, v]) => { lines[`E-${k}`] = v; });
    lines['12'] = E['5'];
  } else {
    lines['10'] = deduction;
    lines['11'] = exemptions * rules.exemption;
    lines['12'] = lines['10'] + lines['11'];
  }
  lines['10-itemized'] = fedItemized ? 1 : 0;
  lines['13'] = Math.max(0, lines['9'] - lines['12']);

  // ---- Lines 14-18.
  lines['14a'] = okTax(lines['13'], st.column, rules);
  lines['14b'] = typedSum('14b');
  lines['14'] = lines['14a'] + lines['14b'];
  // Line 15 (Schedule 511-F): with federal AGI $100,000 or less, the larger of 20% of the federal child care credit and 5%
  // of the federal child tax credit (nonrefundable and additional), prorated when Oklahoma AGI is less than federal AGI.
  const F: Record<string, number> = {};
  if (lines['1'] <= rules.childCredit.agiLimit) {
    const s8812 = fed.creditsCalc.schedule8812;
    F['1'] = dollars(pos((fed.creditsCalc.form2441 || {})['11']));
    F['2'] = F['1'] * rules.childCredit.careShare;
    F['3'] = dollars(pos(s8812?.childTaxCredit) + pos(s8812?.additionalChildTaxCredit));
    F['4'] = F['3'] * rules.childCredit.ctcShare;
    F['5'] = Math.max(F['2'], F['4']);
    F['6'] = lines['7'] < lines['1'] && lines['1'] > 0 ? Math.max(0, Math.min(100, Math.round(lines['7'] / lines['1'] * 10000) / 100)) : 100;
    F['7'] = dollars(F['5'] * F['6'] / 100);
  }
  const L15 = F['7'] || 0;
  // Line 16: Form 511-TX, residents only here (Form 511-NR line 19 takes it for a part-year resident).
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? okOtherStateCredit(ctx, rules, { tax: lines['14'], income: lines['7'] })
    : { total: 0, credited: [], lines: {}, notes: [] };
  const L16 = dollars(osc.total);
  Object.entries(osc.lines).forEach(([k, v]) => { lines[k] = v; });
  const L17 = typedSum('17');
  lines['15'] = Math.min(L15, lines['14']);
  lines['16'] = Math.min(L16, lines['14'] - lines['15']);
  lines['17'] = Math.min(L17, lines['14'] - lines['15'] - lines['16']);
  lines['18'] = Math.max(0, lines['14'] - lines['15'] - lines['16'] - lines['17']);

  // ---- Line 19: use tax.
  const ut = panelRows(ctx, 'ok-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const method = String(ut.method || 'none');
    const rate = pos(ut.rate) > 0 ? pos(ut.rate) : 0.07;
    if (method === 'records') useTax = dollars(Math.max(0, pos(ut.purchases) * rate - pos(ut.otherStateTax)));
    else if (method === 'table') useTax = dollars(Math.max(0, okUseTaxFromTable(lines['1'], rules) + pos(ut.purchases1000OrMore) * rate - pos(ut.otherStateTax)));
  }
  lines['19'] = useTax;
  lines['20'] = lines['18'] + lines['19'];

  // ---- Payments and refundable credits, lines 21-33.
  const wh = stateWithholding(ctx);
  lines['21'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '22', priorYearOverpayment: '22', extension: '23' });
  lines['22'] = dollars(other.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines['23'] = dollars(other.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  const refundable = panelRows(ctx, 'ok-refundable')[0] || {};
  lines['24'] = dollars(pos(refundable.propertyTaxRelief));
  // Line 25: sales tax relief (Form 538-S): $40 per exemption (yourself, spouse, dependents), household income $20,000
  // or less, $50,000 with a dependent, someone 65 or older, or a disability.
  const S: Record<string, number> = {};
  const fullYear = facts.notFullYearResident !== true;
  const household = pos(fed.personIncome?.taxpayer?.wages) + pos(fed.personIncome?.spouse?.wages)
    + sources.reduce((s, src) => s + (['1099-INT', '1099-DIV'].includes(src.type) ? pos(src.amount) + pos(src.taxExemptInterest) + pos(src.exemptInterestDividends) + pos(src.treasuryInterest) : 0)
      + (src.type === 'SSA-1099' ? pos(src.amount) : 0) + (src.type === '1099-G' ? pos(src.amount) : 0), 0)
    + (fed.retirementDistributions || []).reduce((s, d) => s + pos(d.gross), 0)
    + pos(ctx.input.otherIncome?.interest)
    + Math.max(0, num(fed.personIncome?.taxpayer?.selfEmploymentProfit)) + Math.max(0, num(fed.personIncome?.spouse?.selfEmploymentProfit))
    + pos(fed.creditsCalc.eitc) + pos(facts.otherHouseholdIncome);
  S['14'] = dollars(household);
  const qualified = lines['Fc'] > 0 || is65('taxpayer') || (spouseOn && is65('spouse')) || !!facts.disabled;
  S['limit'] = qualified ? rules.salesTaxRelief.limitQualified : rules.salesTaxRelief.limit;
  S['D'] = (claimable('taxpayer') ? 0 : 1) + (spouseOn && !claimable('spouse') ? 1 : 0) + lines['Fc'];
  S['15'] = fullYear && S['14'] <= S['limit'] && facts.noSalesTaxRelief !== true ? S['D'] * rules.salesTaxRelief.perExemption : 0;
  lines['25'] = S['15'];
  lines['26'] = dollars(pos(refundable.naturalDisaster));
  lines['27'] = dollars(pos(refundable.form578));
  // Line 28 (Schedule 511-G, Form 511-EIC): 5% of the 2020-rules federal EIC, the larger of this year's and last year's,
  // prorated when Oklahoma AGI is less than federal AGI.
  const eic = fed.creditsCalc.eic;
  const G: Record<string, number> = {};
  const kids = eic ? eic.childrenColumn : 0;
  const jointEic = joint;
  G['20-current'] = eic && eic.allowed ? okEic2020(pos(eic.earnedIncome), num(fed.agiCalc.result), kids, jointEic) : 0;
  const prior = panelRows(ctx, 'ok-eic-prior')[0];
  G['20-prior'] = prior && eic && eic.allowed && pos(prior.earnedIncome) > 0 ? okEic2020(pos(prior.earnedIncome), num(prior.agi), kids, jointEic) : 0;
  G['1'] = Math.max(G['20-current'], G['20-prior']);
  G['2'] = G['1'] * 0.05;
  G['3'] = lines['7'] < lines['1'] && lines['1'] > 0 ? Math.max(0, Math.min(100, Math.round(lines['7'] / lines['1'] * 10000) / 100)) : 100;
  G['4'] = dollars(G['2'] * G['3'] / 100);
  lines['28'] = G['4'];
  lines['29'] = dollars(pos(refundable.homeschool));
  lines['30'] = 0; // amended returns only
  lines['31'] = ['21', '22', '23', '24', '25', '26', '27', '28', '29', '30'].reduce((s, l) => s + lines[l], 0);
  lines['32'] = 0;
  lines['33'] = lines['31'] - lines['32'];
  lines['34'] = Math.max(0, lines['33'] - lines['20']);
  const pay = panelRows(ctx, 'ok-payments')[0] || {};
  let left = lines['34'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['35'] = take(pay.applyToNextYear);
  lines['36'] = take(pay.donations);
  lines['37'] = lines['35'] + lines['36'];
  lines['38'] = lines['34'] - lines['37'];
  lines['39'] = Math.max(0, lines['20'] - lines['33']);
  lines['42'] = lines['39']; // underpayment interest, penalty and interest (40-41b) are not figured
  if (lines['37'] > 0) notes.push(`Of your $${lines['34']} overpayment, $${lines['37']} is applied to next year's estimated tax or donated (lines 35-36); $${lines['38']} is refunded.`);

  // ---- Filing requirement (Charts A and B).
  const chartA = { single: 7350, joint: 14700, mfs: 7350, hoh: 10350, qss: 13700 }[st.key];
  const gross = pos(fed.grossIncomeCalc.result);
  if (gross <= (claimable('taxpayer') ? rules.standardDeduction.single : chartA) && lines['31'] === 0) notes.push(`Gross income is not over $${claimable('taxpayer') ? rules.standardDeduction.single : chartA} (Chart ${claimable('taxpayer') ? 'B' : 'A'}): an Oklahoma return is not required unless you want a refund.`);
  osc.notes.forEach(n => notes.push(n));
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('child_care_ctc', '15', 'Oklahoma child care / child tax credit (Schedule 511-F)', lines['15']),
    nonref('other_states', '16', 'Credit for tax paid to another state (Form 511-TX)', lines['16']),
    nonref('form_511cr', '17', 'Other credits (Form 511-CR)', lines['17']),
    refund('property_tax_relief', '24', 'Low income property tax credit (Form 538-H)', lines['24']),
    refund('sales_tax_relief', '25', `Sales tax relief credit (${S['D']} x $${rules.salesTaxRelief.perExemption})`, lines['25']),
    refund('natural_disaster', '26', 'Natural disaster tax credit (Form 576)', lines['26']),
    refund('form578', '27', 'Credit from Form 578', lines['27']),
    refund('eic', '28', 'Oklahoma earned income credit (5% of the 2020-rules federal EIC)', lines['28']),
    refund('homeschool', '29', 'Parental choice tax credit for homeschool expenses (Form 591-D)', lines['29']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['21'] > 0) payments.push({ id: 'withholding', line: '21', label: 'Oklahoma withholding', amount: lines['21'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'extension' ? '23' : '22' }));
  const otherTaxes: StateLine[] = useTax ? [{ line: '19', label: 'Oklahoma use tax', amount: useTax }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Subtractions (Schedule 511-A)'), step('4', 'Out-of-state income'),
    step('6', 'Additions (Schedule 511-B)'), step('7', 'Oklahoma adjusted gross income'), step('8', 'Adjustments (Schedule 511-C)'),
    step('12', `Deductions and exemptions (${fedItemized ? 'itemized' : 'standard'}, ${exemptions} x $${rules.exemption})`),
    step('13', 'Oklahoma taxable income'), step('14', 'Oklahoma income tax'), step('15', 'Child care / child tax credit'),
    step('18', 'Income tax'), step('19', 'Use tax'), step('20', 'Balance'), step('21', 'Oklahoma withholding'),
    step('25', 'Sales tax relief credit'), step('28', 'Earned income credit'), step('33', 'Total payments and credits'),
    step('34', 'Overpayment'), step('38', 'Refund'), step('39', 'Tax due'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form 511 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['9'],
    deductions: lines['10'] ?? lines['12'],
    exemptions: lines['11'] ?? 0,
    taxableIncome: lines['13'],
    taxBeforeCredits: lines['14'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(B).map(([k, v]) => [`B-${k}`, v])),
      Object.fromEntries(Object.entries(C).map(([k, v]) => [`C-${k}`, v])),
      Object.fromEntries(Object.entries(D).map(([k, v]) => [`D-${k}`, v])),
      Object.fromEntries(Object.entries(F).map(([k, v]) => [`F-${k}`, v])),
      Object.fromEntries(Object.entries(G).map(([k, v]) => [`G-${k}`, v])),
      Object.fromEntries(Object.entries(S).map(([k, v]) => [`S-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Oklahoma AGI (line 7) and the income tax after credits (line 18).
    creditBase: { income: Math.max(0, lines['7']), tax: lines['18'] },
  };
}

/** Form 511-TX line 3 percentage: no rounding is printed; kept to a hundredth of a percent, as this module's other percentages (own reading). */
function okPct(a: number, b: number): number {
  if (a <= 0) return 0;
  if (b <= 0) return 1;
  return Math.min(1, Math.round(a / b * 10000) / 10000);
}

/**
 * Form 511-TX, Credit for Tax Paid to Another State (2024, 2025 and 2026 forms; 68 O.S. 2357(B)(1), Rule
 * 710:50-15-72), one per state. Read 2026-12-04:
 * - Line 1: "Income for personal services taxed by both the other state and also Oklahoma": wages, salaries,
 *   commissions and other pay for personal services, and gambling winnings; for a part-year resident only what is in
 *   the "Oklahoma Amount" column. Here: wages and gambling winnings received while an Oklahoma resident and sourced to
 *   the other state.
 * - Line 2: Oklahoma AGI (Form 511 line 7, Form 511-NR line 6). Line 3 = line 1 / line 2, at most 100%.
 * - Line 4: Oklahoma income tax (Form 511 line 14, Form 511-NR line 18; 2024 line 19). Line 5 = line 4 x line 3.
 * - Line 6: the other state's tax "attributable to the income from personal services reported on line 1": line 1 / total
 *   income from the other state x the other state's total tax (worked examples: 5,000 / 20,000 x 546 = 137; 22,500 /
 *   30,000 x 754 = 566). Line 7: the lesser of lines 5 and 6. Nonresidents do not qualify.
 */
export function okOtherStateCredit(ctx: StateContext, rules: OkYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const W: Record<string, number> = {};
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const s = sourcedWhileResident(ctx, r);
    const l1 = Math.max(0, dollars(Math.min(base.income > 0 ? base.income : Infinity, (s['1z'] || 0) + (s['s1-8b'] || 0))));
    if (l1 <= 0) return;
    const p = `TX-${r.state}`;
    const l2 = Math.max(0, dollars(home.income));
    const l3 = okPct(l1, l2);
    const l4 = Math.max(0, dollars(home.tax));
    const l5 = dollars(l4 * l3);
    const otherTax = dollars(base.tax);
    const l6 = base.income > 0 ? Math.min(otherTax, dollars(l1 * base.tax / base.income)) : otherTax;
    const l7 = Math.min(l5, l6);
    W[`${p}-1`] = l1; W[`${p}-2`] = l2; W[`${p}-3-x10000`] = Math.round(l3 * 10000); W[`${p}-4`] = l4;
    W[`${p}-5`] = l5; W[`${p}-6`] = l6; W[`${p}-7`] = l7;
    out.total += l7;
    out.credited.push({ fromState: r.state, sourceTaxPaid: otherTax, homeAttributableTax: l5, creditAllowed: l7 });
  });
  if (!out.credited.length) return out;
  out.lines = W;
  out.notes.push('Form 511-TX (one per state): line 1 is the pay for personal services (wages, and gambling winnings) received while an Oklahoma resident and taxed by the other state; line 6 is the other state\'s tax, as this app figures that return, times line 1 over the income that state taxed. Interest, dividends, rents, royalties and retirement income do not qualify. Provide a complete copy of each other state\'s return with its W-2s. No credit if you claimed one for the same income on the other state\'s return.');
  return out;
}

/**
 * Part-year resident return (WP-M1): Form 511-NR with Schedules 511-NR-1 (income allocation), 511-NR-A (additions),
 * 511-NR-B (subtractions), 511-NR-C (adjustments), 511-NR-E (child care / child tax credit) and 511-NR-F (EIC).
 *
 * Sources, read 2026-12-02 on oklahoma.gov/tax: the 2024 and 2025 Form 511-NR packets
 * (forms/individuals/past-year/2024/511-NR-Pkt-2024.pdf, past-year/2025/511-NR-Pkt-2025.pdf) and the 2026 packet
 * (forms/individuals/current/511-NR-Pkt.pdf). Oklahoma figures the tax on income from all sources as if a full-year
 * resident (lines 7-16: no Schedule 511-E proration), then multiplies the tax base by the Oklahoma percentage, line 6
 * (AGI from Oklahoma sources) over line 7 (AGI from all sources), not over 100% (lines 17-18). The Oklahoma column
 * holds income received while a resident plus Oklahoma-source income received while a nonresident.
 *
 * Lines are kept in the 2025 numbering and renumbered for 2024, whose form repeats line 7 as line 8 (2025 line n, from
 * line 8 on, is 2024 line n + 1). The 2026 packet keeps the 2025 numbering.
 */
function computeOkPartYear(ctx: StateContext, rules: OkYearRules): StateComputation {
  const R = computeOk(ctx, rules);
  // WP-M2: the same form for a nonresident, with the Oklahoma Amount column holding Oklahoma-source income only.
  const nr = ctx.residency === 'nonresident';
  const py = nr ? ctx.nonresident : ctx.partYear;
  if (!py) return R;
  const r = R.lines;
  const fed = ctx.federal;
  const year = ctx.year;
  const st = okFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const notes: string[] = [];
  const K: Record<string, number> = {}; // Form 511-NR, 2025 numbering; two-column lines as 'n-F' and 'n-OK'
  const S1: Record<string, number> = {}; // Schedule 511-NR-1: 'F-n' and 'OK-n'
  const SA: Record<string, number> = {}; // Schedule 511-NR-A
  const SB: Record<string, number> = {}; // Schedule 511-NR-B
  const SE: Record<string, number> = {}; // Schedule 511-NR-E
  const SF: Record<string, number> = {}; // Schedule 511-NR-F
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  // Oklahoma's part of a line (state column over federal), or of an item; days of residence when there is none.
  const lineShare = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / f)) : py.dayShare;
  };
  const itemShare = (ref: string): number | null => {
    const it = py.items.find(i => i.ref === ref);
    if (!it || !it.amount) return null;
    const ok = it.parts.reduce((t, p) => t + (p.periodState === 'OK' || p.sourceState === 'OK' ? p.amount : 0), 0);
    return Math.min(1, Math.max(0, ok / it.amount));
  };
  // The packets state no rounding for the percentages of line 17 and Schedules 511-NR-E and F: they are kept to a
  // hundredth of a percent, as this module does for the resident Schedules 511-E, F and G (this session's own reading).
  const pct = (a: number, b: number) => (b > 0 ? Math.max(0, Math.min(1, Math.round(a / b * 10000) / 10000)) : (a > 0 ? 1 : 0));
  const typed = panelRows(ctx, 'ok-schedules');
  const typedSum = (line: string) => dollars(typed.filter(t => String(t.line) === line).reduce((s, t) => s + pos(t.amount), 0));

  // ---- Schedule 511-NR-1: income allocation (lines 1-14 as Form 1040 and Schedule 1; line 15 the rest).
  const map: [string, string][] = [['1', '1z'], ['2', '2b'], ['3', '3b'], ['4', '4b'], ['5', '5b'], ['6', '6b'], ['7', '7'], ['8', 's1-1'],
    ['9', 's1-2a'], ['10', 's1-3'], ['11', 's1-4'], ['12', 's1-5'], ['13', 's1-6'], ['14', 's1-7']];
  map.forEach(([l, k]) => { S1[`F-${l}`] = dollars(col(k).federal); S1[`OK-${l}`] = dollars(col(k).state); });
  const upTo14 = (c: 'F' | 'OK') => map.reduce((s, [l]) => s + S1[`${c}-${l}`], 0);
  S1['F-15'] = dollars(col('9').federal) - upTo14('F');
  S1['OK-15'] = dollars(col('9').state) - upTo14('OK');
  S1['F-16'] = upTo14('F') + S1['F-15'];
  S1['OK-16'] = upTo14('OK') + S1['OK-15'];
  S1['F-17'] = dollars(col('adj').federal);
  S1['OK-17'] = dollars(col('adj').state);
  S1['OK-18'] = S1['OK-16'] - S1['OK-17'];
  S1['F-19'] = S1['F-16'] - S1['F-17'];
  K['1'] = S1['OK-18'];
  K['2'] = r['1'];

  // ---- Schedule 511-NR-A: additions. Federal column as resident Schedule 511-B (its line 2, out-of-state losses, has no
  // 511-NR line: they stay in the federal column); Oklahoma column by the line's share (typed lines by total income).
  const s9 = lineShare('9');
  const aFrom: [string, string, number][] = [['1', '1', lineShare('2b')], ['2', '3', s9], ['3', '4', col('s1-8a').federal ? 0 : s9], ['4', '5', s9], ['5', '6', s9], ['6', '7', s9], ['7', '8', s9], ['8', '9', s9]];
  aFrom.forEach(([l, b, sh]) => { SA[`F-${l}`] = r[`B-${b}`] || 0; SA[`OK-${l}`] = dollars(SA[`F-${l}`] * sh); });
  // Line 2, Oklahoma column: "the lump-sum distribution received while a resident of Oklahoma".
  const isLumpSumFigured = !panelRows(ctx, 'ok-schedules').some(t => String(t.line) === 'B3' && pos(t.amount) > 0);
  if (isLumpSumFigured) SA['OK-2'] = dollars(lumpSumTotal(ctx, lumpSumTaxedAmount, 'receivedAsResident'));
  SA['F-9'] = aFrom.reduce((s, [l]) => s + SA[`F-${l}`], 0);
  SA['OK-9'] = aFrom.reduce((s, [l]) => s + SA[`OK-${l}`], 0);

  // ---- Schedule 511-NR-B: subtractions. The retirement exclusions (lines 3-7) apply to the Oklahoma amounts of each
  // person's distributions, with the same $10,000 limits ("This exclusion is not prorated").
  const retire = panelRows(ctx, 'ok-retirement');
  const sum = { csrs: { taxpayer: 0, spouse: 0 }, military: { taxpayer: 0, spouse: 0 }, gov: { taxpayer: 0, spouse: 0 }, other: { taxpayer: 0, spouse: 0 }, rrb: { taxpayer: 0, spouse: 0 } };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const who: PersonRole = joint && d.owner === 'spouse' ? 'spouse' : 'taxpayer';
    const kind = String((retire.find(x => String(x.sourceId) === String(d.id)) || {}).kind || 'other');
    const k = (kind === 'gov' && d.codes.includes('1') ? 'other' : kind) as keyof typeof sum;
    if (sum[k]) sum[k][who] += pos(d.taxable) * (itemShare(`source:${d.id}`) ?? lineShare(d.line === 'ira' ? '4b' : '5b'));
  });
  const both = (f: (w: PersonRole) => number) => f('taxpayer') + f('spouse');
  if (isLumpSumFigured) addLumpSumsByKind(ctx, retire, sum, form => shareOfLumpSumReceivedAsResident(ctx, form));
  const b5 = (w: PersonRole) => Math.min(rules.retirementExclusion, sum.gov[w]);
  const bFrom: [string, string][] = [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '9'], ['10', '10'],
    ['11', '11'], ['13', '12'], ['14', '13'], ['15', '14'], ['16', '15'], ['17', '16'], ['18', '17']];
  bFrom.forEach(([l, a]) => { SB[`F-${l}`] = r[`A-${a}`] || 0; SB[`OK-${l}`] = dollars(SB[`F-${l}`] * s9); });
  SB['F-12'] = 0; SB['OK-12'] = 0; // nonresident military wages: not for part-year residents
  SB['OK-1'] = dollars(SB['F-1'] * lineShare('2b'));
  SB['OK-2'] = S1['OK-6'];
  SB['OK-3'] = dollars(both(w => sum.csrs[w]));
  SB['OK-4'] = dollars(both(w => sum.military[w]));
  SB['OK-5'] = dollars(both(b5));
  SB['OK-6'] = dollars(both(w => Math.min(Math.max(0, rules.retirementExclusion - b5(w)), sum.other[w])));
  SB['OK-7'] = dollars(both(w => sum.rrb[w]));
  SB['OK-14'] = dollars(SB['F-14'] * lineShare('s1-1'));
  SB['F-19'] = bFrom.reduce((s, [l]) => s + SB[`F-${l}`], 0);
  SB['OK-19'] = bFrom.reduce((s, [l]) => s + SB[`OK-${l}`], 0);

  // ---- Lines 3-9.
  K['3-F'] = SA['F-9']; K['3-OK'] = SA['OK-9'];
  K['4-F'] = K['2'] + K['3-F']; K['4-OK'] = K['1'] + K['3-OK'];
  K['5-F'] = SB['F-19']; K['5-OK'] = SB['OK-19'];
  K['6'] = K['4-OK'] - K['5-OK'];
  K['7'] = K['4-F'] - K['5-F'];
  K['8'] = r['8'];
  K['9'] = K['7'] - K['8'];

  // ---- Lines 10-16: deductions and exemptions in full, tax on all income, child care / child tax credit.
  K['10'] = r['10'] ?? r['E-1'] ?? 0;
  K['11'] = r['F-total'] * rules.exemption;
  K['12'] = K['10'] + K['11'];
  K['13'] = Math.max(0, K['9'] - K['12']);
  K['14a'] = okTax(K['13'], st.column, rules);
  K['14b'] = typedSum('14b');
  K['14'] = K['14a'] + K['14b'];
  if (r['F-5'] !== undefined) {
    SE['5'] = r['F-5'];
    SE['6-x10000'] = K['7'] < K['2'] ? Math.round(pct(K['7'], K['2']) * 10000) : 10000;
    SE['7'] = dollars(SE['5'] * SE['6-x10000'] / 10000);
  }
  K['15'] = Math.min(SE['7'] || 0, K['14']);
  K['16'] = Math.max(0, K['14'] - K['15']);

  // ---- Lines 17-23: Oklahoma percentage, Oklahoma income tax, credits, use tax.
  const share = pct(K['6'], K['7']);
  K['17-x10000'] = Math.round(share * 10000);
  K['18'] = dollars(K['16'] * share);
  // Line 19: Form 511-TX for a part-year resident (personal service income in the Oklahoma Amount column taxed by
  // another state); "Nonresident taxpayers do not qualify for this credit".
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] }
    : okOtherStateCredit(ctx, rules, { tax: K['18'], income: K['6'] });
  K['19'] = Math.min(dollars(osc.total), K['18']);
  K['20'] = Math.min(typedSum('17'), K['18'] - K['19']);
  K['21'] = Math.max(0, K['18'] - K['19'] - K['20']);
  const ut = panelRows(ctx, 'ok-use-tax')[0];
  let useTax = 0;
  if (ut) {
    const method = String(ut.method || 'none');
    const rate = pos(ut.rate) > 0 ? pos(ut.rate) : 0.07;
    if (method === 'records') useTax = dollars(Math.max(0, pos(ut.purchases) * rate - pos(ut.otherStateTax)));
    // Worksheet Two line 1: the Use Tax Table amount for federal AGI, multiplied by the line 17 percentage.
    else if (method === 'table') useTax = dollars(Math.max(0, okUseTaxFromTable(K['2'], rules) * share + pos(ut.purchases1000OrMore) * rate - pos(ut.otherStateTax)));
  }
  K['22'] = useTax;
  K['23'] = K['21'] + K['22'];

  // ---- Lines 24-42: payments, refundable credits, refund or tax due. The earned income credit (Schedule 511-NR-F) is
  // 5% of the 2020-rules federal EIC times line 6 over line 2.
  K['24'] = r['21'];
  K['25'] = r['22'];
  K['26'] = r['23'];
  K['27'] = r['27'];
  SF['1'] = r['G-1'] || 0;
  SF['2-x100'] = Math.round(SF['1'] * 5);
  SF['3-x10000'] = Math.round(pct(K['6'], K['2']) * 10000);
  SF['4'] = dollars(SF['1'] * 0.05 * SF['3-x10000'] / 10000);
  K['28'] = SF['4'];
  K['29'] = r['29'];
  K['30'] = 0;
  K['31'] = ['24', '25', '26', '27', '28', '29', '30'].reduce((s, l) => s + K[l], 0);
  K['32'] = 0;
  K['33'] = K['31'] - K['32'];
  K['34'] = Math.max(0, K['33'] - K['23']);
  const pay = panelRows(ctx, 'ok-payments')[0] || {};
  let left = K['34'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  K['35'] = take(pay.applyToNextYear);
  K['36'] = take(pay.donations);
  K['37'] = K['35'] + K['36'];
  K['38'] = K['34'] - K['37'];
  K['39'] = Math.max(0, K['23'] - K['33']);
  K['42'] = K['39'];

  // 2024 repeats line 7 as line 8, so every line from 8 on is one higher.
  const ln = (k: string) => {
    const m = /^(\d+)(.*)$/.exec(k);
    return year === 2024 && m && Number(m[1]) >= 8 ? `${Number(m[1]) + 1}${m[2]}` : k;
  };
  const lines: Record<string, number> = {};
  Object.entries(K).forEach(([k, v]) => { lines[ln(k)] = v; });
  if (year === 2024) lines['8'] = K['7'];
  const prefixed = (p: string, o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`${p}-${k}`, v]));
  Object.assign(lines, prefixed('NR1', S1), prefixed('NRA', SA), prefixed('NRB', SB), prefixed('NRE', SE), prefixed('NRF', SF),
    Object.fromEntries(Object.entries(r).filter(([k]) => /^(D-|G-|F-total$|Fa$|Fb$|Fc$|10-itemized$)/.test(k))), osc.lines);

  if (nr) notes.push(`Nonresident: Form 511-NR. The tax is figured on income from all sources as if you were a full-year resident, then multiplied by Oklahoma-source AGI over AGI from all sources (line ${ln('17')}: ${(share * 100).toFixed(2)}%). Nonresidents do not qualify for the credit for tax paid to another state; claim it at home.`);
  else notes.push(`Part-year resident (${py.label}): Form 511-NR. The tax is figured on income from all sources as if you were a full-year resident, then multiplied by Oklahoma AGI over AGI from all sources (line ${ln('17')}: ${(share * 100).toFixed(2)}%).`);
  if (!nr) notes.push('Oklahoma taxes the income you received while a resident and Oklahoma-source income received while a nonresident, less income from real or tangible property, business activities and sales of real property outside Oklahoma. Income without its own state was split by days of residence, which is only an approximation: assign each income item to the period it was received in for the Oklahoma column of Schedule 511-NR-1.');
  else notes.push('The Oklahoma Amount column holds the income sourced to Oklahoma: wages on an Oklahoma W-2 state line, Oklahoma rental property and income you assigned to Oklahoma. Active duty military pay of a nonresident (Schedule 511-NR-B line 12) and income protected by the Military Spouses Residency Relief Act should not be tagged to Oklahoma.');
  if (r['4'] > 0) notes.push(`You entered $${r['4']} of out-of-state business or property income (resident Form 511 line 4). Form 511-NR has no such line: assign that income to the other state so it stays out of the Oklahoma column.`);
  osc.notes.forEach(n => notes.push(n));
  const dropped = [r['24'] ? 'the low income property tax credit (Form 538-H)' : '', r['26'] ? 'the natural disaster credit (Form 576)' : ''].filter(Boolean);
  if (dropped.length) notes.push(`Form 511-NR has no line for ${dropped.join(' or ')}: left out.`);
  notes.push('The sales tax relief credit (Form 538-S) is for full-year residents and is not on Form 511-NR.');
  if (S1['F-19'] !== K['2']) notes.push(`Schedule 511-NR-1 line 19 ($${S1['F-19']}) differs from federal AGI ($${K['2']}) by rounding; line 2 uses federal AGI.`);
  (rules.provisional || []).forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line: ln(line), label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line: ln(line), label, amount, refundable: true });
  const credits: StateCredit[] = [
    nonref('other_states', '19', 'Credit for tax paid to another state (Form 511-TX)', K['19']),
    nonref('form_511cr', '20', 'Other credits (Form 511-CR)', K['20']),
    refund('form578', '27', 'Credit from Form 578', K['27']),
    refund('eic', '28', 'Oklahoma earned income credit (Schedule 511-NR-F)', K['28']),
    refund('homeschool', '29', 'Parental choice tax credit for homeschool expenses (Form 591-D)', K['29']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = R.payments.map(p => ({ ...p, line: ln(p.id === 'withholding' ? '24' : p.id === 'extension' ? '26' : '25') }));
  const otherTaxes: StateLine[] = useTax ? [{ line: ln('22'), label: 'Oklahoma use tax', amount: useTax }] : [];
  const step = (line: string, label: string): StateLine => ({ line: ln(line), label, amount: K[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Oklahoma source income (Schedule 511-NR-1)'), step('2', 'Federal adjusted gross income'),
    step('6', 'Adjusted gross income: Oklahoma sources'), step('7', 'Adjusted gross income: all sources'),
    step('8', 'Adjustments (Schedule 511-NR-C)'), step('12', `Deductions and exemptions (${r['10-itemized'] ? 'itemized' : 'standard'}, ${r['F-total']} x $${rules.exemption})`),
    step('13', 'Taxable income (all sources)'), step('14', 'Tax on all income'), step('15', 'Child care / child tax credit'),
    step('16', 'Tax base'), { line: ln('17'), label: 'Oklahoma percentage (%)', amount: Math.round(share * 10000) / 100 },
    step('18', 'Oklahoma income tax'), step('19', 'Credit for tax paid to another state (Form 511-TX)'), step('20', 'Other credits (Form 511-CR)'), step('22', 'Use tax'), step('23', 'Balance'),
    step('24', 'Oklahoma withholding'), step('28', 'Earned income credit'), step('33', 'Total payments and credits'),
    step('34', 'Overpayment'), step('38', 'Refund'), step('39', 'Tax due'),
  ];

  return {
    filingStatus: R.filingStatus,
    filingStatusLabel: R.filingStatusLabel,
    startingPoint: { label: `Form 511-NR line 2: federal adjusted gross income`, amount: K['2'] },
    stateIncome: K['9'],
    deductions: K['10'],
    exemptions: K['11'],
    taxableIncome: K['13'],
    taxBeforeCredits: K['18'],
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Oklahoma AGI (line 6) and the Oklahoma income tax after credits (line 21).
    creditBase: { income: Math.max(0, K['6']), tax: K['21'] },
  };
}

const TYPED_LINES: [string, string][] = [
  ['A8', '511-A line 8: Oklahoma depletion'], ['A9', '511-A line 9: Oklahoma net operating loss'], ['A10', '511-A line 10: exempt tribal income'],
  ['A11', '511-A line 11: gains on exempt government obligations'], ['A12', '511-A line 12: Oklahoma capital gain deduction (Form 561)'],
  ['A14', '511-A line 14: Oklahoma income distributed by an electing PTE'], ['A15', '511-A line 15: Oklahoma bonus depreciation'],
  ['A16', '511-A line 16: Oklahoma venture capital investment'], ['A17', '511-A line 17: other subtractions'],
  ['B2', '511-B line 2: out-of-state losses'], ['B3', '511-B line 3: lump-sum distributions not in AGI'], ['B4', '511-B line 4: federal net operating loss'],
  ['B5', '511-B line 5: depletion recapture'], ['B6', '511-B line 6: Oklahoma 529 recapture'], ['B7', '511-B line 7: Oklahoma loss of an electing PTE'],
  ['B8', '511-B line 8: Oklahoma bonus depreciation add-back'], ['B9', '511-B line 9: other additions'],
  ['C2', '511-C line 2: qualifying disability deduction'], ['C4', '511-C line 4: foster care deduction'], ['C5', '511-C line 5: parental choice private school payments'],
  ['C6', '511-C line 6: other adjustments (HSA, ABLE, homebuyer savings, ...)'], ['14b', 'Form 511 line 14b: HSA 10% tax, credit recapture, IRC 965 installment'],
  ['17', 'Form 511 line 17: other credits (Form 511-CR)'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'ok-retirement', section: 'adjustments', title: 'Oklahoma retirement exclusions (Schedule 511-A lines 3-7)',
    officialTitle: 'Schedule 511-A lines A3-A7',
    shortExplanation: 'Military retirement, CSRS paid in lieu of Social Security and railroad retirement are excluded in full; Oklahoma public retirement and federal civil service retirement up to $10,000 per person; other pensions and IRAs up to $10,000 per person (less the government amount). Mark each 1099-R; unmarked ones count as other retirement.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Payer', kind: 'select', options: [['other', 'Other pension, 401(k), 403(b), 457 or IRA'], ['gov', 'Oklahoma public retirement system or federal civil service'], ['csrs', 'Federal CSRS in lieu of Social Security'], ['military', 'Military retirement'], ['rrb', 'Railroad Retirement Board benefits']] },
    ],
  },
  {
    key: 'ok-facts', section: 'adjustments', title: 'Oklahoma facts',
    officialTitle: 'Form 511 lines 4, F and Schedule 511-C line 3; Form 538-S',
    shortExplanation: 'Facts the federal return does not hold: out-of-state business or property income, Oklahoma 529 contributions, a spouse with no income on a separate return, and household facts for the sales tax relief credit.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'outOfStateIncome', label: 'Line 4: out-of-state income except wages (business, rental or property income from another state)', kind: 'money' },
      { key: 'plan529Contributions', label: 'Schedule 511-C line 3: contributions to Oklahoma 529 College Savings Plan / OklahomaDream 529 accounts', kind: 'money' },
      { key: 'spouseNoIncome', label: 'Married filing separately or head of household: your spouse had no income and files no return', kind: 'check' },
      { key: 'disabled', label: 'Sales tax relief: you or your spouse have a physical disability constituting a substantial handicap to employment', kind: 'check' },
      { key: 'otherHouseholdIncome', label: 'Sales tax relief: other household income (child support, nontaxable benefits, income of others in the household)', kind: 'money' },
      { key: 'noSalesTaxRelief', label: 'Not eligible for sales tax relief (TANF received, inmate, visa)', kind: 'check' },
    ],
  },
  {
    key: 'ok-person-facts', section: 'adjustments', title: 'Oklahoma military pay exclusion',
    officialTitle: 'Schedule 511-C line 1',
    shortExplanation: 'Active duty, Reserve and National Guard pay included in federal AGI is excluded in full.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'militaryPay', label: 'Military pay included in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'ok-interest-facts', section: 'adjustments', title: 'Oklahoma interest facts',
    officialTitle: 'Schedule 511-A line 1 and 511-B line 1',
    shortExplanation: 'Oklahoma taxes other states\' bond interest (1099-INT box 8, 1099-DIV box 12 are added for you) and exempts U.S. government interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'oklahomaObligationInterest', label: 'Part of box 8 / box 12 interest from Oklahoma bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationIncomeOther', label: 'Other U.S. government interest in federal AGI (e.g. the Treasury part of fund dividends)', kind: 'money' },
    ],
  },
  {
    key: 'ok-schedules', section: 'adjustments', title: 'Other Oklahoma subtractions, additions, adjustments and credits',
    officialTitle: 'Schedules 511-A, 511-B, 511-C; Form 511 lines 14b and 17',
    shortExplanation: 'Items the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ok-refundable', section: 'credits', title: 'Oklahoma refundable credits',
    officialTitle: 'Form 511 lines 24, 26, 27, 29',
    shortExplanation: 'Credits figured on their own forms: low income property tax credit (Form 538-H), natural disaster credit (Form 576), Form 578, and the parental choice credit for homeschool expenses (Form 591-D).',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'propertyTaxRelief', label: 'Line 24: low income property tax credit (Form 538-H)', kind: 'money' },
      { key: 'naturalDisaster', label: 'Line 26: natural disaster tax credit (Form 576)', kind: 'money' },
      { key: 'form578', label: 'Line 27: credit from Form 578', kind: 'money' },
      { key: 'homeschool', label: 'Line 29: parental choice tax credit for homeschool expenses (Form 591-D)', kind: 'money' },
    ],
  },
  {
    key: 'ok-eic-prior', section: 'credits', title: 'Oklahoma earned income credit: prior year',
    officialTitle: 'Form 511-EIC, prior-year column',
    shortExplanation: 'The Oklahoma EIC may use last year\'s earned income if that gives a larger credit. Enter last year\'s earned income and federal AGI to compare.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'earnedIncome', label: 'Last year\'s earned income (Form 511-EIC line 15)', kind: 'money' },
      { key: 'agi', label: 'Last year\'s federal AGI (Form 1040 line 11)', kind: 'money' },
    ],
  },
  {
    key: 'ok-use-tax', section: 'credits', title: 'Oklahoma use tax',
    officialTitle: 'Form 511 line 19',
    shortExplanation: 'Use tax on items bought from sellers who did not collect Oklahoma sales tax: from your records, or the table for items under $1,000 plus the tax on items of $1,000 or more.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'method', label: 'How', kind: 'select', options: [['none', 'No use tax is due'], ['records', 'Worksheet One: I have records of all purchases'], ['table', 'Worksheet Two: table for items under $1,000']] },
      { key: 'purchases', label: 'Worksheet One: total out-of-state purchases', kind: 'money' },
      { key: 'purchases1000OrMore', label: 'Worksheet Two: purchases of items costing $1,000 or more', kind: 'money' },
      { key: 'rate', label: 'Your local rate as a decimal (7% = 0.07 if left empty)', kind: 'number' },
      { key: 'otherStateTax', label: 'Sales tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('OK'),
    title: 'Oklahoma estimated and other payments',
    officialTitle: 'Form 511 lines 22-23, 35-36',
    fields: [
      ...(paymentsPanel('OK').fields || []),
      { key: 'applyToNextYear', label: 'Line 35: overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'donations', label: 'Line 36: donations from the refund (Schedule 511-H)', kind: 'money' },
    ],
  },
];

export const OK: StateModule<OkYearRules> = {
  code: 'OK',
  name: 'Oklahoma',
  forms: { resident: 'Form 511', nonresident: 'Form 511-NR' },
  years: OK_RULES,
  computeResident: computeOk,
  partYear: { method: 'income_ratio', form: 'Form 511-NR (part-year resident)', compute: computeOkPartYear },
  // WP-M2: Form 511-NR for a nonresident (Oklahoma-source income in the Oklahoma Amount column), and Form 511-TX.
  nonresident: { method: 'income_ratio', form: 'Form 511-NR (nonresident)', compute: computeOkPartYear },
  otherStateCredit: { form: 'Form 511-TX', compute: okOtherStateCredit },
  // Pre-M2: Oklahoma-source income less the standard deduction, from the year's table (the old table used the 2024
  // single brackets for every year, doubled for joint filers and x1.4 for head of household).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = okFilingStatus(status);
    const deduction = st.key === 'single' || st.key === 'mfs' ? rules.standardDeduction.single : st.key === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.joint;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: okTax(taxable, st.column, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Schedule 511-B line 4 (511-NR-A line 3) adds the federal deduction back; the Oklahoma loss is on 511-A line 9
    // (511-NR-B line 9).
    netOperatingLoss: {
      kind: 'left_out',
      addBackLine: { formLineName: 'Schedule 511-B line 4', amountTypedByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ok-schedules', 'B4') },
      sentenceOnReturn: () => 'Oklahoma adds it back (Schedule 511-B line 4, or 511-NR-A line 3) and allows its own loss (Schedule 511-A line 9, or 511-NR-B line 9).',
      ownLossOfState: { isEnteredByFiler: contextOfReturn => amountTypedOnFormLine(contextOfReturn, 'ok-schedules', 'A9') > 0, sentenceAskingForLoss: 'This app does not figure that loss: enter it under the Oklahoma inputs.' },
    },
  },
  reciprocalWith: [], // Oklahoma has no reciprocal agreements
  panels: PANELS,
};
