/**
 * Rhode Island (WP-S4): resident Form RI-1040 for tax years 2024, 2025 and 2026, line by line, with RI Schedule M
 * (modifications, including the Social Security and pension modifications), the Standard Deduction and Exemption
 * Worksheets (phase-out), the Tax Table / Tax Computation Worksheet, RI Schedule I (25% of the federal child and
 * dependent care credit), RI Schedule EIC (16%, refundable), Form RI-1040H (property tax relief credit) and RI Schedule
 * U (use tax).
 *
 * Sources, read 2026-11-30 on tax.ri.gov (sites/g/files/xkgbur541/files/...):
 * - 2024 and 2025 RI-1040 instructions (2024-12/2024 1040R Instructions - updated 12092024.pdf; 2025-12/2025 1040R
 *   Instructions 122025.pdf): who must file, filing status, lines 1-18, Schedules I, II, W, E, EIC (16%), Schedule M
 *   lines 1a-1y / 2a-2m (2024: 1a-1w / 2a-2l), the pension modification table ($20,000 for 2024, $50,000 for 2025;
 *   born on or before May 1, 1958 / March 1, 1959; federal AGI at most $104,200 / $130,250 / $104,225 for 2024 and
 *   $107,000 / $133,750 for 2025), the 529 modification ($500, $1,000 joint).
 * - 2024 and 2025 Forms RI-1040 (pages 1-5), RI Schedule M, the Social Security Modification Worksheets (federal AGI
 *   "less than" the same amounts), Tax Rate and Worksheets (standard deduction $10,550 / $21,150 / $10,575 / $15,850
 *   for 2024 and $10,900 / $21,800 / $10,900 / $16,350 for 2025; exemption $4,950 / $5,100; phase-out from $246,450
 *   in $7,050 steps, from $254,250 in $7,250 steps, 20% per step), the RI Tax Tables (under $100,000, $50 rows; tax at
 *   the row midpoint, the first row 0) and Tax Computation Worksheets (subtraction $774.50 / $2,957.52 for 2024,
 *   $799.00 / $3,051.46 for 2025), Form RI-1040H (maximum $675 / $700, household income limit $39,275 / $40,730,
 *   the percent-of-income table), RI Schedule U (use tax table).
 * - ADV 2025-22 (2025-11/ADV_2025_22_Inflation_Adjustments.pdf): 2026 standard deduction $11,200 / $22,400 / $11,200 /
 *   $16,800, exemption $5,250, phase-out $261,000 to $290,800 in $7,450 steps, rate schedule 3.75% to $82,050, 4.75%
 *   to $186,450, 5.99% above.
 * - 2026 drafts posted on the Software Developers page (tax.ri.gov/resources/software-developers, October and November
 *   2026): RI-1040 instructions (Schedule M relettered: 1f 529, 1q Social Security, 1r pensions, 1u military pensions,
 *   totals 1x and 2m; born on or before January 1, 1960; federal AGI $110,500 / $138,100), Tax Tables and Computation
 *   Worksheet ($820.50 / $3,132.48), Social Security Worksheet, RI-1040H ($41,425, $715), Schedule U.
 *
 * Part-year residents (WP-M1): Form RI-1040NR with RI Schedule III, `computeRiPartYear`.
 *
 * Nonresidents and the credit for income taxes paid to other states (WP-M2), read 2026-12-03 in the 2024 and 2025
 * RI-1040NR and RI-1040 instructions and the 2025 RI-1040NR vendor test scenarios (2025-11/2025_1040NR_Tests.pdf): Form
 * RI-1040NR with RI Schedule II for a nonresident (`computeRiPartYear`), RI-1040 Schedule II (lines 23-29) for a resident
 * and RI Schedule III Part 2 (lines 17-28) for a part-year resident (`riOtherStateCredit`). Rhode Island has no
 * reciprocal agreement (no exception for any home state in the RI-1040NR instructions).
 *
 * TDI (WP-P1): src/state-rules/payroll-contributions.ts. TDI is not tax withheld on the RI-1040 ("You can not claim Rhode
 * Island Temporary Disability Insurance payments (RI TDI or SDI) as income tax withheld"); an excess across employers is
 * refunded by the Department of Labor and Training on Form TX-16, which the return's notes describe.
 * Left to other packages: the individual mandate penalty worksheet (a typed amount) and the return itself.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { formRatio } from './residency.js';
import { bracketTax, creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, r2, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';

const RIDOT = 'https://tax.ri.gov/sites/g/files/xkgbur541/files';

export type RiStatus = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qw';

export interface RiYearRules extends StateYearRulesBase {
  /** Uniform rate schedule: 3.75% to `b1`, 4.75% to `b2`, 5.99% above. */
  b1: number;
  b2: number;
  /** Tax Computation Worksheet (taxable income of $100,000 or more): column (d) subtraction amounts. */
  subtraction: { b2: number; b3: number };
  standardDeduction: Record<RiStatus, number>;
  exemption: number;
  /** Standard Deduction and Exemption Worksheets: phase-out start and step (four 20% steps). */
  phaseout: { start: number; step: number };
  /** Schedule M lines 1s / 1t: born on or before this date; federal AGI limits; pension cap per person. */
  retirement: { bornOnOrBefore: string; agiLimit: Record<RiStatus, number>; pensionCap: number };
  /** RI-1040H: household income ranges (upper bounds of the 3%, 4%, 5% and 6%/5% rows), income limit, maximum credit. */
  relief: { bounds: [number, number, number, number]; incomeLimit: number; max: number };
  /** Schedule U use tax table: [at least, less than, amount]; at or over the last bound, AGI x 0.08%. */
  useTaxTable: [number, number, number][];
  /** Schedule M line letters (2024: decreasing total 1w, increasing total 2l; 2025: 1y, 2m). */
  mDecTotal: string;
  mIncTotal: string;
  /** Schedule M letters of the 529, Social Security, pension and military pension modifications. */
  mLetters: { s529: string; ss: string; pension: string; military: string };
  provisional: string[];
}
const M_LETTERS_2025 = { s529: '1g', ss: '1s', pension: '1t', military: '1v' };

const EIC_RATE = 0.16; // RI Schedule EIC line 40: "16%"
const CHILD_CARE_RATE = 0.25; // RI Schedule I line 21: "Multiply line 20 by 25%"
const CAP_529 = { single: 500, joint: 1000 }; // Schedule M line 1g: "Not to exceed $500 ($1,000 if joint return)"

const STD_2025: Record<RiStatus, number> = { single: 10900, mfj: 21800, qw: 21800, mfs: 10900, hoh: 16350 };
const RETIRE_2025: RiYearRules['retirement'] = {
  bornOnOrBefore: '1959-03-01', agiLimit: { single: 107000, hoh: 107000, mfs: 107000, mfj: 133750, qw: 133750 }, pensionCap: 50000,
};
const RELIEF_2025: RiYearRules['relief'] = { bounds: [6991, 10481, 13971, 17461], incomeLimit: 40730, max: 700 };
const USE_TAX_2025: [number, number, number][] = [[0, 8350, 5], [8350, 16700, 10], [16700, 25050, 15], [25050, 33400, 20], [33400, 41750, 25],
  [41750, 50150, 30], [50150, 58500, 35], [58500, 66850, 40], [66850, 75200, 45], [75200, 83550, 50], [83550, 91950, 55], [91950, 100300, 60]];

export const RI_RULES: Partial<Record<TaxYear, RiYearRules>> = {
  2024: {
    sources: [`${RIDOT}/2024-12/2024%201040R%20Instructions%20-%20updated%2012092024.pdf`, `${RIDOT}/2024-12/2024_1040WE_w.pdf`,
      `${RIDOT}/2024-12/2024%20Tax%20Rate%20and%20Worksheets.pdf`, `${RIDOT}/2024-12/2024%20RI%20Tax%20Tables_Complete.pdf`,
      `${RIDOT}/2024-12/2024%20RI%20Schedule%20M_w.pdf`, `${RIDOT}/2024-12/Social%20Security%20Worksheet_w.pdf`,
      `${RIDOT}/2024-12/2024%201040H_w.pdf`, `${RIDOT}/2024-12/2024%20RI%20Schedule%20U_w.pdf`],
    b1: 77450, b2: 176050,
    subtraction: { b2: 774.50, b3: 2957.52 },
    standardDeduction: { single: 10550, mfj: 21150, qw: 21150, mfs: 10575, hoh: 15850 },
    exemption: 4950,
    phaseout: { start: 246450, step: 7050 },
    retirement: { bornOnOrBefore: '1958-05-01', agiLimit: { single: 104200, hoh: 104200, mfs: 104225, mfj: 130250, qw: 130250 }, pensionCap: 20000 },
    relief: { bounds: [6741, 10106, 13471, 16836], incomeLimit: 39275, max: 675 },
    useTaxTable: [[0, 8100, 5], [8100, 16250, 10], [16250, 24400, 15], [24400, 32550, 20], [32550, 40700, 25], [40700, 48850, 30],
      [48850, 57000, 35], [57000, 65100, 40], [65100, 73250, 45], [73250, 81400, 50], [81400, 89550, 55], [89550, 97700, 60]],
    mDecTotal: '1w', mIncTotal: '2l', mLetters: M_LETTERS_2025,
    provisional: [],
  },
  2025: {
    sources: [`${RIDOT}/2025-12/2025%201040R%20Instructions%20122025.pdf`, `${RIDOT}/2026-01/2025_1040WE_w.pdf`,
      `${RIDOT}/2026-01/2025%20Tax%20Rate%20and%20Worksheets.pdf`, `${RIDOT}/2026-01/2025%20RI%20Tax%20Tables_Full.pdf`,
      `${RIDOT}/2026-01/2025%20RI%20Schedule%20M_w.pdf`, `${RIDOT}/2026-01/Social%20Security%20Worksheet_b.pdf`,
      `${RIDOT}/2026-01/2025%201040H_w.pdf`, `${RIDOT}/2026-01/2025%20RI%20Schedule%20U_w.pdf`],
    b1: 79900, b2: 181650,
    subtraction: { b2: 799.00, b3: 3051.46 },
    standardDeduction: STD_2025,
    exemption: 5100,
    phaseout: { start: 254250, step: 7250 },
    retirement: RETIRE_2025,
    relief: RELIEF_2025,
    useTaxTable: USE_TAX_2025,
    mDecTotal: '1y', mIncTotal: '2m', mLetters: M_LETTERS_2025,
    provisional: [],
  },
  2026: {
    sources: [`${RIDOT}/2025-11/ADV_2025_22_Inflation_Adjustments.pdf`, `${RIDOT}/2026-11/2026%201040R%20Instructions_112026_b.pdf`,
      `${RIDOT}/2026-10/2026%20RI%20Tax%20Tables_Multi_d.pdf`, `${RIDOT}/2026-11/Social%20Security%20Worksheet_d.pdf`,
      `${RIDOT}/2026-11/2026%201040H_bd.pdf`, `${RIDOT}/2026-11/2026%20RI%20Schedule%20U_bd.pdf`, `${RIDOT}/2026-11/2026%20RI%20Schedule%20M_v3_bd.pdf`],
    // ADV 2025-22, Tax Year 2026 tables; draft 2026 Tax Computation Worksheet: subtractions $820.50 / $3,132.48.
    b1: 82050, b2: 186450,
    subtraction: { b2: 820.50, b3: 3132.48 },
    standardDeduction: { single: 11200, mfj: 22400, qw: 22400, mfs: 11200, hoh: 16800 },
    exemption: 5250,
    phaseout: { start: 261000, step: 7450 },
    // Draft 2026 instructions (Schedule M lines 1q / 1r: born on or before January 1, 1960; federal AGI $110,500 /
    // $138,100), draft Social Security Worksheet, draft RI-1040H ($41,425, $715; rows from 7,106 / 10,656 / 14,206 /
    // 17,756), draft Schedule U table.
    retirement: { bornOnOrBefore: '1960-01-01', agiLimit: { single: 110500, hoh: 110500, mfs: 110500, mfj: 138100, qw: 138100 }, pensionCap: 50000 },
    relief: { bounds: [7106, 10656, 14206, 17756], incomeLimit: 41425, max: 715 },
    useTaxTable: [[0, 8806, 5], [8806, 17611, 10], [17611, 26416, 15], [26416, 35221, 20], [35221, 44021, 25], [44021, 52826, 30],
      [52826, 61631, 35], [61631, 70436, 40], [70436, 79236, 45], [79236, 88041, 50], [88041, 96846, 55], [96846, 105651, 60]],
    mDecTotal: '1x', mIncTotal: '2m', mLetters: { s529: '1f', ss: '1q', pension: '1r', military: '1u' },
    provisional: [
      'The 2026 RI-1040 and its schedules are drafts (posted for software developers in October and November 2026): the figures may change before the final forms.',
    ],
  },
};

/** RI-1040 filing status: as on the federal return; a qualifying surviving spouse checks qualifying widow(er). */
export function riFilingStatus(status: FilingStatus): RiStatus {
  if (status === 'married_joint') return 'mfj';
  if (status === 'married_separate') return 'mfs';
  if (status === 'head_of_household') return 'hoh';
  if (status === 'qualifying_surviving_spouse') return 'qw';
  return 'single';
}

/** The uniform rate schedule. */
export function riScheduleTax(taxable: number, rules: RiYearRules): number {
  return bracketTax(taxable, [{ rate: 0.0375, min: 0, max: rules.b1 }, { rate: 0.0475, min: rules.b1, max: rules.b2 }, { rate: 0.0599, min: rules.b2, max: Infinity }]);
}

/**
 * Line 8: the RI Tax Table under $100,000 ($50 rows, the tax at the row midpoint rounded to whole dollars, the first row
 * 0-50 taxed 0), or the Tax Computation Worksheet ((a) x (b) - (d), in cents).
 */
export function riTax(taxable: number, rules: RiYearRules): number {
  const x = Math.max(0, taxable);
  if (x >= 100000) {
    if (x > rules.b2) return r2(x * 0.0599 - rules.subtraction.b3);
    if (x > rules.b1) return r2(x * 0.0475 - rules.subtraction.b2);
    return r2(x * 0.0375);
  }
  if (x < 50) return 0;
  const lo = Math.floor(x / 50) * 50;
  return dollars(riScheduleTax(lo + 25, rules));
}

/** Standard Deduction and Exemption Worksheets: the share kept (1, 0.8, 0.6, 0.4, 0.2 or 0) by modified federal AGI. */
export function riPhaseoutShare(modifiedAgi: number, rules: RiYearRules): number {
  const over = modifiedAgi - rules.phaseout.start;
  if (over <= 0) return 1;
  if (over > 4 * rules.phaseout.step) return 0;
  const steps = Math.ceil(over / rules.phaseout.step - 1e-9);
  return Math.round((1 - 0.2 * steps) * 10000) / 10000;
}

/** RI-1040H computation table: percent of household income by household size. */
export function riReliefPercent(income: number, persons: number, rules: RiYearRules): number {
  const [a, b, c, d] = rules.relief.bounds;
  if (income < a) return 0.03;
  if (income < b) return 0.04;
  if (income < c) return 0.05;
  if (income < d) return persons <= 1 ? 0.06 : 0.05;
  return 0.06;
}

/** Schedule U option 2: use tax from the lookup table, or federal AGI x 0.08% at or above the table. */
export function riUseTaxTable(agi: number, rules: RiYearRules): number {
  const row = rules.useTaxTable.find(([lo, hi]) => agi >= lo && agi < hi);
  if (row) return row[2];
  return agi < 0 ? 0 : r2(agi * 0.0008);
}

const STATUS_LABEL: Record<RiStatus, string> = {
  single: 'Single', mfj: 'Married filing jointly', mfs: 'Married filing separately', hoh: 'Head of household', qw: 'Qualifying widow(er)',
};

function computeRi(ctx: StateContext, rules: RiYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const status = riFilingStatus(input.filingStatus);
  const joint = status === 'mfj';
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (o: unknown): PersonRole => (joint && o === 'spouse' ? 'spouse' : 'taxpayer');
  const info = (who: PersonRole) => (who === 'spouse' ? input.spouse : input.taxpayer) || {};
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const M: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const tx = panelRows(ctx, 'ri-credits')[0] || {};

  // ---- Line 1: federal AGI.
  const agi = r2(federalAdjustedGrossIncomeOnForm(fed));
  lines['1'] = agi;

  // ---- Schedule M.
  const intFacts = panelRows(ctx, 'ri-interest');
  let usInt = 0;
  let muni = 0;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
      muni += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
    }
    if (s.type === '1099-DIV') muni += pos(s.exemptInterestDividends);
  });
  intFacts.forEach(r => { muni = Math.max(0, muni - pos(r.rhodeIslandBondInterest)) + pos(r.otherStateInterestNotOn1099); usInt += pos(r.usObligationOther); });
  M['1a'] = r2(usInt);
  // 1d Railroad Retirement (1099-Rs marked; Tier I: the share of line 6b from RRB-1099s); 1t pensions; 1v military
  // service pensions.
  const retire = panelRows(ctx, 'ri-retirement');
  const kindOf = (id: number | string) => String(retire.find(r => String(r.sourceId) === String(id))?.kind || 'auto');
  let rrb = 0;
  let military = 0;
  const pensionBy: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const k = kindOf(d.id);
    if (k === 'rrb') rrb += pos(d.taxable);
    else if (k === 'military') military += pos(d.taxable);
    else if (d.line === 'pension' && k !== 'not_pension') pensionBy[ownerOf(d.owner)] += pos(d.taxable);
  });
  const ssDocs = sources.filter(s => s.type === 'SSA-1099');
  const ssTotal = ssDocs.reduce((s, d) => s + Math.max(0, num(d.amount)), 0);
  const ssTaxable = pos(fed.socialSecurity?.taxable);
  const rrbBenefits = ssDocs.filter(d => kindOf(d.id) === 'rrb').reduce((s, d) => s + Math.max(0, num(d.amount)), 0);
  const tier1 = ssTotal > 0 ? ssTaxable * Math.min(1, rrbBenefits / ssTotal) : 0;
  M['1d'] = r2(rrb + tier1);
  // 1g: contributions to Rhode Island 529 accounts, capped per return, plus qualified withdrawals in federal AGI.
  const s529 = panelItems(ctx, 'ri-529');
  const contrib529 = s529.reduce((s, p) => s + (p.rows || []).reduce((t, r) => t + pos(r.contributions), 0), 0);
  const withdraw529 = s529.reduce((s, p) => s + (p.rows || []).reduce((t, r) => t + pos(r.qualifiedWithdrawalsInAgi), 0), 0);
  const L = rules.mLetters;
  M[L.s529] = r2(Math.min(joint ? CAP_529.joint : CAP_529.single, contrib529) + withdraw529);
  // 1s: Social Security Modification Worksheet.
  const R = rules.retirement;
  const eligible = (who: PersonRole) => { const dob = info(who).dateOfBirth; return !!dob && dob <= R.bornOnOrBefore; };
  const anyEligible = people.some(eligible);
  const W: Record<string, number> = {};
  if (ssTaxable - tier1 > 0 && anyEligible && agi < R.agiLimit[status]) {
    const nonRrb = ssDocs.filter(d => kindOf(d.id) !== 'rrb');
    W['8'] = r2(nonRrb.reduce((s, d) => s + Math.max(0, num(d.amount)), 0));
    W['9'] = r2(nonRrb.filter(d => eligible(ownerOf(d.owner))).reduce((s, d) => s + Math.max(0, num(d.amount)), 0));
    W['11'] = r2(ssTaxable - tier1);
    W['12-x10000'] = people.every(eligible) ? 10000 : (W['8'] > 0 ? Math.round(W['9'] / W['8'] * 10000) : 0);
    W['13'] = r2(W['11'] * W['12-x10000'] / 10000);
    M[L.ss] = W['13'];
  } else {
    M[L.ss] = 0;
  }
  // 1t: pension and annuity modification (line 5b amounts of each person born on or before the date, capped).
  M[L.pension] = agi <= R.agiLimit[status]
    ? r2(people.reduce((s, who) => s + (eligible(who) ? Math.min(R.pensionCap, pensionBy[who]) : 0), 0)) : 0;
  M[L.military] = r2(military);
  const mods = panelRows(ctx, 'ri-modifications');
  const modSum = (kind: string) => r2(mods.filter(r => String(r.kind) === kind).reduce((s, r) => s + pos(r.amount), 0));
  M['1-other'] = modSum('other_dec');
  M[rules.mDecTotal] = -r2(M['1a'] + M['1d'] + M[L.s529] + M[L.ss] + M[L.pension] + M[L.military] + M['1-other']);
  M['2a'] = r2(muni);
  M['2e'] = modSum('recapture_529');
  M['2h'] = r2(pos(tx.pteTaxPaid));
  M['2-other'] = modSum('other_inc');
  M[rules.mIncTotal] = r2(M['2a'] + M['2e'] + M['2h'] + M['2-other']);
  M['3'] = r2(M[rules.mDecTotal] + M[rules.mIncTotal]);
  lines['2'] = M['3'];
  lines['3'] = r2(lines['1'] + lines['2']);

  // ---- Lines 4-7: standard deduction and exemptions (worksheets above the phase-out start).
  const share = riPhaseoutShare(lines['3'], rules);
  lines['4-share-x10000'] = Math.round(share * 10000);
  lines['4'] = r2(rules.standardDeduction[status] * share);
  lines['5'] = Math.max(0, r2(lines['3'] - lines['4']));
  const dependentFiler = !!input.taxpayer?.canBeClaimedAsDependent;
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  lines['E-5'] = (joint ? 2 : 1) + dependents;
  lines['6'] = dependentFiler ? 0 : r2(lines['E-5'] * rules.exemption * share);
  if (dependentFiler) notes.push('Someone else can claim you as a dependent: your exemption amount is zero (line 6).');
  lines['7'] = Math.max(0, r2(lines['5'] - lines['6']));
  lines['8'] = riTax(lines['7'], rules);

  // ---- Lines 9-13: credits and other taxes.
  lines['20'] = r2(pos((fed.creditsCalc.form2441 || {})['11']));
  lines['21'] = r2(lines['20'] * CHILD_CARE_RATE);
  lines['22'] = Math.min(lines['8'], lines['21']);
  lines['9a'] = lines['22'];
  lines['23'] = r2(lines['8'] - lines['9a']);
  // RI Schedule II (line 9b), for a resident only: a part-year or nonresident return that uses this computation as its
  // base takes Schedule III Part 2, or none.
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? riOtherStateCredit(ctx, rules, { tax: lines['23'], income: Math.max(0, lines['3']) })
    : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(lines, osc.lines);
  notes.push(...osc.notes);
  lines['9b'] = Math.min(lines['23'], r2(osc.total));
  lines['9c'] = r2(pos(tx.otherCredits));
  lines['9d'] = r2(lines['9a'] + lines['9b'] + lines['9c']);
  lines['10a'] = Math.max(0, r2(lines['8'] - lines['9d']));
  lines['10b'] = r2(pos(tx.recapture));
  lines['11'] = r2(pos(tx.checkoffs));
  // Schedule U.
  const use = panelRows(ctx, 'ri-use-tax')[0] || {};
  const method = String(use.method || 'none');
  const U: Record<string, number> = {};
  if (method === 'actual') {
    U['1'] = r2(pos(use.purchases));
    U['2'] = r2(U['1'] * 0.07);
    U['3'] = r2(pos(use.otherStateTax));
    U['4'] = Math.max(0, r2(U['2'] - U['3']));
    lines['12a'] = U['4'];
  } else if (method === 'table') {
    U['5'] = agi;
    U['6'] = riUseTaxTable(agi, rules);
    U['7e'] = Math.max(0, r2(pos(use.largePurchases) * 0.07 - pos(use.otherStateTax)));
    U['8'] = r2(U['6'] + U['7e']);
    lines['12a'] = U['8'];
  } else {
    lines['12a'] = 0;
  }
  lines['12b'] = r2(pos(tx.mandatePenalty));
  lines['13a'] = r2(lines['10a'] + lines['10b'] + lines['11'] + lines['12a'] + lines['12b']);

  // ---- Lines 14a-18: payments and refundable credits.
  const wh = stateWithholding(ctx);
  lines['14a'] = r2(wh.amount + pos(tx.pteCredit));
  const paid = paymentsFromPanel(ctx, { estimated: '14b', priorYearOverpayment: '14b', extension: '14f' });
  lines['14b'] = r2(paid.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  // RI-1040H.
  const H: Record<string, number> = {};
  const reliefItems = panelItems(ctx, 'ri-property-relief-credit');
  const reliefRow = reliefItems.reduce((acc, p) => acc.concat(p.rows || []), [] as Record<string, unknown>[])[0];
  if (reliefRow) {
    const age65 = people.some(who => { const d = info(who).dateOfBirth; return !!d && d <= `${ctx.year - 65}-12-31`; });
    const ok = !!reliefRow.domiciled && !!reliefRow.subjectToTax && !!reliefRow.current && (age65 || !!reliefRow.disabled);
    H['1b'] = r2(pos(reliefRow.householdIncome));
    H['1f'] = Math.max(1, Math.floor(pos(reliefRow.persons)));
    const pct = riReliefPercent(H['1b'], H['1f'], rules);
    const renter = String(reliefRow.type || 'owner') === 'renter';
    if (!renter) {
      H['2'] = r2(pos(reliefRow.propertyTax));
      H['3-pct'] = Math.round(pct * 100);
      H['4'] = r2(H['1b'] * pct);
      H['5'] = Math.max(0, r2(H['2'] - H['4']));
      H['6'] = Math.min(H['5'], rules.relief.max);
    } else {
      H['7'] = r2(pos(reliefRow.rent));
      H['8'] = r2(H['7'] * 0.2);
      H['9-pct'] = Math.round(pct * 100);
      H['10'] = r2(H['1b'] * pct);
      H['11'] = Math.max(0, r2(H['8'] - H['10']));
      H['12'] = Math.min(H['11'], rules.relief.max);
    }
    H['13'] = ok && H['1b'] <= rules.relief.incomeLimit ? (renter ? H['12'] : H['6']) : 0;
    if (!(ok && H['1b'] <= rules.relief.incomeLimit)) notes.push(`Property tax relief credit: you (or your spouse) must be 65 or older or disabled, domiciled in Rhode Island all year, current on property tax or rent, with household income of $${rules.relief.incomeLimit.toLocaleString('en-US')} or less (Form RI-1040H Part 1).`);
    lines['14c'] = H['13'];
  } else {
    lines['14c'] = Math.min(rules.relief.max, r2(pos(reliefItems.reduce((s, p) => s + num(p.amount), 0))));
  }
  // Schedule EIC.
  lines['39'] = r2(pos(fed.creditsCalc.eitc));
  lines['41'] = r2(lines['39'] * EIC_RATE);
  lines['14d'] = lines['41'];
  lines['14e'] = r2(pos(tx.leadPaintCredit));
  lines['14f'] = r2(paid.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0) + pos(tx.otherPayments));
  lines['14g'] = r2(lines['14a'] + lines['14b'] + lines['14c'] + lines['14d'] + lines['14e'] + lines['14f']);
  lines['14i'] = lines['14g'];
  lines['13b'] = lines['13a'];
  lines['15a'] = Math.max(0, r2(lines['13a'] - lines['14i']));
  lines['16'] = Math.max(0, r2(lines['14i'] - lines['13a']));
  lines['18'] = Math.min(lines['16'], r2(pos(tx.applyToNextYear)));
  lines['17'] = r2(lines['16'] - lines['18']);

  // ---- Notes.
  if (lines['3'] <= rules.standardDeduction[status] + rules.exemption * lines['E-5'] && lines['14a'] === 0) notes.push('A resident must file if required to file federally, or if income is more than the Rhode Island standard deduction and exemptions (instructions p. I-1); file anyway to claim the earned income credit or property tax relief.');
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('A qualifying surviving spouse files as qualifying widow(er) in Rhode Island.');
  if (lines['15a'] > 250) notes.push('If you owe more than $250 after withholding and credits, underestimating interest may apply (Form RI-2210 / RI-2210A), not figured here.');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('child_care', '9a', 'RI percentage of the federal child and dependent care credit (25%)', lines['9a']),
    nonref('other_states', '9b', 'Credit for income taxes paid to other states (RI Schedule II)', lines['9b']),
    nonref('other_credits', '9c', 'Other Rhode Island credits (Schedule CR)', lines['9c']),
    { id: 'property_tax_relief', line: '14c', label: 'Property tax relief credit (RI-1040H)', amount: lines['14c'], refundable: true },
    { id: 'eitc', line: '14d', label: 'Rhode Island earned income credit (16% of federal)', amount: lines['14d'], refundable: true },
    { id: 'lead_paint', line: '14e', label: 'Residential lead paint credit (RI-6238)', amount: lines['14e'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['14a'] > 0) payments.push({ id: 'withholding', line: '14a', label: 'Rhode Island income tax withheld (Schedule W)', amount: lines['14a'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push(p));
  if (pos(tx.otherPayments) > 0) payments.push({ id: 'other_payments', line: '14f', label: 'Other payments', amount: r2(pos(tx.otherPayments)) });
  const otherTaxes: StateLine[] = [
    { line: '10b', label: 'Recapture of prior year Rhode Island credits', amount: lines['10b'] },
    { line: '11', label: 'Checkoff contributions', amount: lines['11'] },
    { line: '12a', label: 'Use/sales tax (Schedule U)', amount: lines['12a'] },
    { line: '12b', label: 'Individual mandate penalty', amount: lines['12b'] },
  ].filter(l => l.amount > 0);

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal AGI'), step('2', 'Net modifications (Schedule M)'), step('3', 'Modified federal AGI'), step('4', 'Rhode Island standard deduction'),
    step('6', 'Exemptions'), step('7', 'Rhode Island taxable income'), step('8', 'Rhode Island income tax'), step('9d', 'Total Rhode Island credits'),
    step('10a', 'Tax after credits'), step('12a', 'Use/sales tax'), step('13a', 'Total tax and checkoff contributions'),
    step('14a', 'Rhode Island tax withheld'), step('14c', 'Property tax relief credit'), step('14d', 'Earned income credit'),
    step('14g', 'Total payments and credits'), step('15a', 'Amount due'), step('16', 'Overpayment'), step('17', 'Refund'),
  ];

  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'RI-1040 line 1: federal AGI', amount: lines['1'] },
    stateIncome: lines['3'],
    deductions: lines['4'],
    exemptions: lines['6'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['8'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(M).map(([k, v]) => [`M-${k}`, v])),
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`SS-${k}`, v])),
      Object.fromEntries(Object.entries(H).map(([k, v]) => [`H-${k}`, v])),
      Object.fromEntries(Object.entries(U).map(([k, v]) => [`U-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: modified federal AGI (line 3) and the tax after credits (line 10a).
    creditBase: { income: lines['3'], tax: lines['10a'] },
  };
}

/**
 * The credit for income taxes paid to other states.
 * Resident, RI-1040 Schedule II (lines 23-29): line 23 = `home.tax` (line 8 less Schedule I); per state (RI-1040MU when
 * there are several, lines prefixed `II-<state>-`) the income derived from the other state (the income on that state's
 * return) and the tentative credit line 23 x income / line 25 (four places, at most 1.0000), limited to the tax due and
 * paid there; line 24 the total income, line 25 = `home.income` (modified federal AGI, line 3), line 26 = 24 / 25, line 27
 * = 23 x 26, line 28 the tax paid (one state) or the total of the per-state credits (RI-1040MU line 30, this session's
 * reading: RI-1040MU itself was not read), line 29 the smallest of 23, 27 and 28. In cents, as the rest of RI-1040 here.
 * Part-year resident, RI Schedule III Part 2 (lines 17-28, lines prefixed `III-<state>-`, one calculation per state as
 * RI-1040NR-MU asks): line 17 = `home.tax` (Schedule III line 16), line 18 the income of the resident period taxed by the
 * other state (included in line 10 column B), line 19 = `home.income` (line 13), line 20 = 18 / 19, line 21 = 17 x 20,
 * line 22 the tax due and paid there, line 23 = line 18, line 24 the other state's adjusted gross income (the income on
 * its return), line 25 = 23 / 24, line 26 = 22 x 25, line 27 the smallest of 17, 21 and 26. Ratios four places, at most
 * 1.0000 (the vendor test 3 prints .8305 for line 20). Nonresidents get none.
 */
function riOtherStateCredit(ctx: StateContext, _rules: RiYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const ratio = (n: number, d: number) => (n <= 0 ? 0 : d <= 0 || n >= d ? 1 : Math.round((n / d) * 10000 + 1e-9) / 10000);
  const returns = creditableReturns(ctx);
  if (ctx.residency === 'part_year') {
    returns.forEach(r => {
      const base = otherStateBase(r);
      const otherAgi = Math.max(0, dollars(base.income));
      const l18 = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), otherAgi, home.income));
      if (l18 <= 0) return;
      const l20 = ratio(l18, home.income);
      const l21 = dollars(home.tax * l20);
      const l22 = Math.max(0, dollars(base.tax));
      const l25 = ratio(l18, otherAgi);
      const l26 = dollars(l22 * l25);
      const l27 = Math.max(0, Math.min(home.tax, l21, l26));
      const k = `III-${r.state}-`;
      Object.assign(out.lines, { [`${k}17`]: home.tax, [`${k}18`]: l18, [`${k}19`]: home.income, [`${k}20-x10000`]: Math.round(l20 * 10000), [`${k}21`]: l21, [`${k}22`]: l22, [`${k}23`]: l18, [`${k}24`]: otherAgi, [`${k}25-x10000`]: Math.round(l25 * 10000), [`${k}26`]: l26, [`${k}27`]: l27 });
      out.credited.push({ fromState: r.state, sourceTaxPaid: l22, homeAttributableTax: l21, creditAllowed: l27 });
      out.total += l27;
    });
    out.total = Math.min(out.total, home.tax);
    if (out.credited.length) out.notes.push('RI Schedule III Part 2: line 18 is the income of your Rhode Island resident period sourced to and taxed by the other state, and lines 22 and 24 are that state\'s tax and income as this app figures them (not your W-2 withholding).' + (out.credited.length > 1 ? ' With two or more states, attach Form RI-1040NR-MU; each state is figured separately here.' : ''));
    return out;
  }
  let income = 0;
  returns.forEach(r => {
    const base = otherStateBase(r);
    const inc = Math.max(0, dollars(base.income));
    if (inc <= 0) return;
    const tax = Math.max(0, r2(base.tax));
    const tentative = r2(home.tax * ratio(inc, home.income));
    const credit = Math.min(tentative, tax);
    const k = `II-${r.state}-`;
    Object.assign(out.lines, { [`${k}24`]: inc, [`${k}27`]: tentative, [`${k}28`]: tax, [`${k}30`]: credit });
    out.credited.push({ fromState: r.state, sourceTaxPaid: tax, homeAttributableTax: tentative, creditAllowed: credit });
    income += inc;
  });
  if (!out.credited.length) return out;
  const r26 = ratio(income, home.income);
  out.lines['23'] = home.tax;
  out.lines['24'] = income;
  out.lines['25'] = home.income;
  out.lines['26-x10000'] = Math.round(r26 * 10000);
  out.lines['27'] = r2(home.tax * r26);
  out.lines['28'] = out.credited.length > 1 ? out.credited.reduce((t, c) => t + c.creditAllowed, 0) : out.credited[0].sourceTaxPaid;
  out.lines['29'] = Math.max(0, Math.min(home.tax, out.lines['27'], out.lines['28']));
  out.total = out.lines['29'];
  out.notes.push('RI Schedule II: line 24 is the income on the other state\'s return and line 28 that state\'s tax as this app figures them (not your W-2 withholding); attach a signed copy of the other return.' + (out.credited.length > 1 ? ' With two or more states, Form RI-1040MU figures each state separately (lines II-<state>-24 to -30 here) and Schedule II takes the totals.' : ''));
  return out;
}

/**
 * RI Schedule III Part 1 lines 1-7: the federal lines each row takes (2024 and 2025 Schedule III and RI-1040NR
 * instructions p. I-8: line 2 = 1040 lines 2b and 3b; line 4 = line 7 and Schedule 1 line 4; line 5 = lines 4b and 5b and
 * Schedule 1 line 5; line 7 = line 6b and Schedule 1 lines 1, 2a, 7 and 9).
 */
const RI_S3_ROWS: [string, string[]][] = [
  ['1', ['1z']], ['2', ['2b', '3b']], ['3', ['s1-3']], ['4', ['7', 's1-4']], ['5', ['4b', '5b', 's1-5']], ['6', ['s1-6']],
  ['7', ['6b', 's1-1', 's1-2a', 's1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
];

/**
 * Part-year resident (WP-M1): Form RI-1040NR with RI Schedule III, an income ratio. Lines 1-10 are figured as on the
 * resident return (standard deduction, exemptions and the Schedule I credit in full); line 11 is line 10 times the
 * Schedule III allocation (line 13, the modified AGI of the resident period plus Rhode Island-source modified AGI of the
 * nonresident period, over line 12 column A, four places, between 0 and 1). The earned income credit is 16% of the
 * federal credit times the same allocation (Schedule EIC lines 35-39). Sources: 2024 and 2025 RI-1040NR instructions
 * (pp. I-4 to I-9), 2025 RI-1040NR, 2025 RI Schedule III, 2025 RI-1040NR vendor test scenarios.
 *
 * WP-M2: the same form for a nonresident with RI Schedule II Part 1 (lines 1-15: column A Rhode Island-source income,
 * the residency split with nothing received as a resident; column B the federal amounts; line 13 = 12A / 12B, four
 * places, between 0 and 1; line 15 = line 14 (line 10) x line 13 in whole dollars, as vendor test 1 prints 6,672 x .8511 =
 * 5,679), and RI Schedule III Part 2 (lines 17-28) for a part-year resident.
 */
function computeRiPartYear(ctx: StateContext, rules: RiYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeRi(ctx, rules);
  const F = full.lines;
  const L: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const sum = (keys: string[], f: 'federal' | 'resident' | 'sourced') => keys.reduce((t, k) => t + col(k)[f], 0);

  // ---- Schedule III Part 1, lines 1-10: column A federal, B resident period, C nonresident period, D Rhode Island
  // sources of the nonresident period.
  let a8 = 0; let b8 = 0; let d8 = 0;
  RI_S3_ROWS.forEach(([line, keys]) => {
    const a = r2(sum(keys, 'federal'));
    const b = r2(sum(keys, 'resident'));
    const d = r2(sum(keys, 'sourced'));
    L[`S3-${line}A`] = a; L[`S3-${line}B`] = b; L[`S3-${line}C`] = r2(a - b); L[`S3-${line}D`] = d;
    a8 += a; b8 += b; d8 += d;
  });
  L['S3-8A'] = r2(a8); L['S3-8B'] = r2(b8); L['S3-8C'] = r2(a8 - b8); L['S3-8D'] = r2(d8);
  const adj = col('adj');
  L['S3-9A'] = r2(adj.federal); L['S3-9B'] = r2(adj.resident); L['S3-9C'] = r2(adj.federal - adj.resident); L['S3-9D'] = r2(adj.sourced);
  (['A', 'B', 'C', 'D'] as const).forEach(c => { L[`S3-10${c}`] = r2(L[`S3-8${c}`] - L[`S3-9${c}`]); });

  // ---- Line 11: Schedule M modifications "attributable to the income reported in" each column. Entered amounts win;
  // otherwise each modification follows the income line it relates to, and the rest goes by days of residence.
  const M = (k: string) => num(F[`M-${k}`]);
  const ML = rules.mLetters;
  const shareOf = (keys: string[], f: 'resident' | 'sourced') => {
    const fed = sum(keys, 'federal');
    return fed ? Math.min(1, Math.max(0, sum(keys, f) / fed)) : (f === 'resident' ? py.dayShare : 0);
  };
  const related: [number, string[]][] = [
    [-M('1a'), ['2b']], [-M('1d'), ['5b', '6b']], [-M(ML.ss), ['6b']], [-M(ML.pension), ['5b']], [-M(ML.military), ['5b']], [M('2a'), ['2b', '3b']],
  ];
  const byDays = r2(num(F['2']) - related.reduce((t, [v]) => t + v, 0));
  let modB = r2(related.reduce((t, [v, keys]) => t + v * shareOf(keys, 'resident'), 0) + byDays * py.dayShare);
  let modD = r2(related.reduce((t, [v, keys]) => t + v * shareOf(keys, 'sourced'), 0));
  const entered = panelRows(ctx, 'ri-part-year')[0] || {};
  const enteredB = !nr && String(entered.modsMethod || 'auto') === 'entered';
  if (enteredB) { modB = r2(num(entered.modsResidentPeriod)); modD = r2(num(entered.modsNonresidentRiSource)); }
  L['S3-11A'] = r2(num(F['2']));
  L['S3-11B'] = modB;
  L['S3-11C'] = r2(L['S3-11A'] - modB);
  L['S3-11D'] = modD;
  (['A', 'B', 'C', 'D'] as const).forEach(c => { L[`S3-12${c}`] = r2(L[`S3-10${c}`] + L[`S3-11${c}`]); });
  // Lines 13-16. "If line 13 is greater than line 12, Column A, enter 1.0000. If zero or less, enter 0.0000."
  L['S3-13'] = r2(L['S3-12B'] + L['S3-12D']);
  let pct = L['S3-12A'] > 0 ? formRatio(L['S3-13'], L['S3-12A'], 4) : (L['S3-13'] > 0 ? 1 : 0);
  L['S3-14-x10000'] = Math.round(pct * 10000);
  if (nr) {
    // RI Schedule II Part 1: column A is Schedule III's column D (Rhode Island sources), column B its column A (federal).
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].forEach(k => { L[`II-${k}A`] = L[`S3-${k}D`]; L[`II-${k}B`] = L[`S3-${k}A`]; });
    pct = L['II-12B'] > 0 ? formRatio(L['II-12A'], L['II-12B'], 4) : (L['II-12A'] > 0 ? 1 : 0);
    L['II-13-x10000'] = Math.round(pct * 10000);
    Object.keys(L).filter(k => k.startsWith('S3-')).forEach(k => { delete L[k]; });
  }

  // ---- RI-1040NR lines 1-10, as on the resident return; Schedule I (lines 22-25) the same as RI-1040 lines 20-22.
  ['1', '2', '3', '4', '5', '6', '7', '8'].forEach(k => { L[k] = num(F[k]); });
  L['22'] = L['8'];
  L['23'] = num(F['20']);
  L['24'] = num(F['21']);
  L['25'] = num(F['22']);
  L['9'] = L['25'];
  L['10'] = Math.max(0, r2(L['8'] - L['9']));
  let osc: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (nr) {
    L['II-14'] = L['10'];
    L['II-15'] = dollars(L['II-14'] * pct);
    L['11'] = L['II-15'];
  } else {
    L['S3-15'] = L['10'];
    // Line 16 in whole dollars, as the 2025 vendor test scenarios print it (Test 2: 4,361 x 0.8105 = 3,535; Test 3:
    // 1,728 x 0.6787 = 1,173).
    L['S3-16'] = dollars(L['S3-15'] * pct);
    // Part 2 (lines 17-28): the credit for income taxes paid to another state on income of the resident period.
    osc = riOtherStateCredit(ctx, rules, { tax: L['S3-16'], income: Math.max(0, L['S3-13']) });
    if (osc.credited.length) {
      Object.assign(L, osc.lines);
      L['S3-17'] = L['S3-16'];
      L['S3-27'] = Math.min(L['S3-17'], dollars(osc.total));
      L['S3-28'] = L['S3-17'] - L['S3-27'];
      L['11'] = L['S3-28'];
    } else {
      L['11'] = L['S3-16'];
    }
  }
  L['12'] = num(F['9c']);
  L['13a'] = Math.max(0, r2(L['11'] - L['12']));
  L['13b'] = num(F['10b']);
  L['14'] = num(F['11']);
  L['15a'] = num(F['12a']);
  L['15b'] = num(F['12b']);
  L['16a'] = r2(L['13a'] + L['13b'] + L['14'] + L['15a'] + L['15b']);
  L['16b'] = L['16a'];

  // ---- Payments: Schedule W withholding, estimated payments, Schedule EIC with the Schedule III allocation.
  L['17a'] = num(F['14a']);
  L['17b'] = num(F['14b']);
  L['17c'] = 0;
  L['35'] = num(F['39']);
  L['37'] = r2(L['35'] * EIC_RATE);
  L['38-x10000'] = L['S3-14-x10000'];
  L['39'] = r2(L['37'] * pct);
  L['17d'] = L['39'];
  L['17e'] = num(F['14f']);
  L['17f'] = r2(L['17a'] + L['17b'] + L['17c'] + L['17d'] + L['17e']);
  L['17h'] = L['17f'];
  L['18a'] = Math.max(0, r2(L['16b'] - L['17h']));
  L['19'] = Math.max(0, r2(L['17h'] - L['16b']));
  L['21'] = Math.min(L['19'], num(F['18']));
  L['20'] = r2(L['19'] - L['21']);

  // ---- Notes.
  const notes: string[] = [];
  if (nr) {
    notes.push(`Nonresident: Form RI-1040NR figures the tax on all your income as a resident would (line 10, ${L['10'].toLocaleString('en-US')}) and keeps the RI Schedule II allocation (line 13, ${pct.toFixed(4)}): your Rhode Island-source modified income over your whole modified AGI.`);
    notes.push('RI Schedule II line 1 is your W-2 Rhode Island wages (box 16). If you worked in and outside Rhode Island and your employer does not report the Rhode Island part, allocate the wages by days worked in Rhode Island over all working days (RI Schedule II Part 2, not figured here) and enter the result on the W-2 state line. Interest and dividends count only when they come from Rhode Island sources (assign them to Rhode Island).');
    if (ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) notes.push('A nonresident gets no Rhode Island credit for tax paid to another state: Schedule III Part 2 is for part-year residents.');
  } else {
    notes.push(`Part-year resident (Rhode Island ${py.label}): Form RI-1040NR figures the tax on all your income as a resident would (line 10, ${L['10'].toLocaleString('en-US')}) and keeps the Schedule III allocation (line 14, ${pct.toFixed(4)}): your modified AGI of the resident period plus Rhode Island-source income of the nonresident period, over your whole modified AGI.`);
  }
  notes.push(...osc.notes);
  if (!nr) notes.push('Rhode Island taxes the income you received while a resident plus income from Rhode Island sources while a nonresident (RI-1040NR instructions, "Total Rhode Island income of a part-year resident"). Income not assigned on the "Moved during the year?" panel is split by days of residence, which is only an approximation: assign each item to the period you received it in, and mark income earned in Rhode Island while living elsewhere with the state RI.');
  if (nr) { if (L['II-11B']) notes.push('RI Schedule II line 11: the Schedule M modifications of column A follow the Rhode Island-source share of the income line they relate to; the others are left out of column A.'); }
  else if (enteredB) notes.push('Schedule III line 11: the modifications of columns B and D are the amounts you entered.');
  else if (L['S3-11A']) notes.push('Schedule III line 11: each Schedule M modification is split between the columns in the proportion of the income line it relates to (others by days of residence). Enter the amounts attributable to each period on the "Rhode Island part-year resident (Schedule III)" panel if they differ.');
  if (num(F['14c'])) notes.push('Property tax relief credit (RI-1040H): it requires domicile in Rhode Island for the whole year and has no line on Form RI-1040NR, so it is not claimed.');
  if (num(F['14e'])) notes.push('Residential lead paint credit: Form RI-1040NR has no line for it (RI-1040 line 14e), so it is not counted here.');
  if (L['15b']) notes.push('Individual mandate penalty (line 15b): only the months you and your household lived in Rhode Island count.');
  if (L['18a'] > 250) notes.push('If you owe more than $250 after withholding and credits, underestimating interest may apply (Form RI-2210 / RI-2210A), not figured here.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [
    { id: 'other_states', line: 'S3-27', label: 'Credit for income taxes paid to another state (RI Schedule III Part 2)', amount: num(L['S3-27']), refundable: false },
    { id: 'other_credits', line: '12', label: 'Other Rhode Island credits (Schedule CR)', amount: L['12'], refundable: false },
    { id: 'eitc', line: '17d', label: 'Rhode Island earned income credit (16% of federal, times the Schedule III allocation)', amount: L['17d'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: p.line === '14a' ? '17a' : p.line === '14b' ? '17b' : p.line === '14f' ? '17e' : p.line }));
  const otherTaxes: StateLine[] = [
    { line: '13b', label: 'Recapture of prior year Rhode Island credits', amount: L['13b'] },
    { line: '14', label: 'Checkoff contributions', amount: L['14'] },
    { line: '15a', label: 'Use/sales tax (Schedule U)', amount: L['15a'] },
    { line: '15b', label: 'Individual mandate penalty', amount: L['15b'] },
  ].filter(l => l.amount > 0);
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal AGI'), step('2', 'Net modifications (Schedule M)'), step('3', 'Modified federal AGI'), step('4', 'Rhode Island standard deduction'),
    step('6', 'Exemptions'), step('7', 'Rhode Island taxable income'), step('8', 'Rhode Island income tax'), step('9', 'Allowable federal credit (Schedule I)'),
    step('10', 'Tax before allocation'),
    ...(nr ? [step('II-12A', 'Modified Rhode Island source income (Schedule II column A)'), step('II-12B', 'Modified federal AGI (column B)'), step('II-13-x10000', 'Allocation (x 10,000)')]
      : [step('S3-12B', 'Modified AGI, resident period (Schedule III column B)'), step('S3-12D', 'Rhode Island-source modified AGI, nonresident period (column D)'),
        step('S3-13', 'Total Rhode Island income'), step('S3-14-x10000', 'Allocation (x 10,000)'), step('S3-16', 'Tax after allocation'), step('S3-27', 'Credit for tax paid to another state (Part 2)')]),
    step('11', 'Rhode Island allocated income tax'), step('12', 'Other Rhode Island credits'),
    step('16a', 'Total tax and checkoff contributions'), step('17a', 'Rhode Island tax withheld'), step('17d', 'Earned income credit'),
    step('17f', 'Total payments and credits'), step('18a', 'Amount due'), step('19', 'Overpayment'), step('20', 'Refund'),
  ];
  Object.keys(F).filter(k => k.startsWith('M-') || k.startsWith('SS-') || k.startsWith('U-')).forEach(k => { L[k] = F[k]; });
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'RI-1040NR line 1: federal AGI', amount: L['1'] },
    stateIncome: nr ? L['II-12A'] : L['S3-13'],
    creditedStates: osc.credited,
    // What another state's credit reads: the Rhode Island income (Schedule II line 12A / Schedule III line 13) and the
    // tax after credits (line 13a).
    creditBase: { income: nr ? L['II-12A'] : L['S3-13'], tax: L['13a'] },
    deductions: L['4'],
    exemptions: L['6'],
    taxableIncome: L['7'],
    // Before the Part 2 credit, which is listed in `credits` (line 11 is after it).
    taxBeforeCredits: nr ? L['11'] : L['S3-16'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ri-retirement', section: 'adjustments', title: 'Rhode Island retirement income (Schedule M)',
    officialTitle: 'Schedule M lines 1d, 1s, 1t, 1v',
    shortExplanation: 'Taxable Social Security and up to $20,000 (2024) / $50,000 (2025) of pension and annuity income per person are subtracted for people born on or before May 1, 1958 (2024) / March 1, 1959 (2025) when federal AGI is under the limit; this is figured from your dates of birth and 1099-Rs. Railroad Retirement and military service pensions are fully subtracted: mark those forms here. IRAs do not qualify.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R or RRB-1099',
    fields: [
      { key: 'sourceId', label: '1099-R or SSA/RRB-1099 (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Rhode Island treatment', kind: 'select', options: [['auto', 'By the form (pension line 5b: pension modification)'], ['military', 'Military service pension (line 1v)'], ['rrb', 'Railroad Retirement Board benefit (line 1d)'], ['not_pension', 'Line 5b amount that is not a pension or annuity']] },
    ],
  },
  {
    key: 'ri-interest', section: 'adjustments', title: 'Rhode Island interest facts (Schedule M)',
    officialTitle: 'Schedule M lines 1a and 2a',
    shortExplanation: 'U.S. government interest (1099-INT box 3) is subtracted and other states\' bond interest (1099-INT box 8, 1099-DIV box 12) is added for you.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'rhodeIslandBondInterest', label: 'Part of box 8 / box 12 interest from Rhode Island bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. government interest in federal AGI (net of related investment interest deducted)', kind: 'money' },
    ],
  },
  {
    key: 'ri-529', section: 'adjustments', title: 'Rhode Island 529 tuition savings (Schedule M)',
    officialTitle: 'Schedule M line 1g',
    shortExplanation: 'Contributions to a Rhode Island 529 account are subtracted up to $500 ($1,000 joint) a year, regardless of the number of accounts.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'contributions', label: 'Contributions to Rhode Island 529 accounts this year', kind: 'money' },
      { key: 'qualifiedWithdrawalsInAgi', label: 'Qualified withdrawals included in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'ri-modifications', section: 'adjustments', title: 'Other Rhode Island modifications (Schedule M)',
    officialTitle: 'Schedule M lines 1b-1x, 2b-2l',
    shortExplanation: 'Other Schedule M modifications: bonus depreciation add-back and later deductions, fiduciary adjustments, the H.R.1 add-back (Schedule HR1), recapture of 529 modifications, organ donation expenses, cannabis 280E expenses and others.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add modification',
    fields: [
      { key: 'kind', label: 'Modification', kind: 'select', options: [['other_dec', 'Decreasing federal AGI (lines 1b-1x)'], ['recapture_529', 'Increasing: recapture of 529 modifications (line 2e)'], ['other_inc', 'Increasing federal AGI (lines 2b-2l)']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ri-property-relief-credit', section: 'credits', title: 'Rhode Island property tax relief credit (RI-1040H)',
    officialTitle: 'Form RI-1040H • RI-1040 line 14c',
    shortExplanation: 'A refundable credit for people 65 or older or disabled with household income up to $39,275 (2024) / $40,730 (2025). Household income is RI-1040H line 32: all income of everyone in the household, taxable or not, plus public assistance and other nontaxable income.',
    ratingKey: 'itemized-salt', size: 'lg',
    fields: [
      { key: 'domiciled', label: 'Domiciled in Rhode Island all year', kind: 'check' },
      { key: 'subjectToTax', label: 'Lived in a household or rented a dwelling subject to property tax', kind: 'check' },
      { key: 'current', label: 'Current on property tax or rent for this and prior years', kind: 'check' },
      { key: 'disabled', label: 'You or your spouse received Social Security disability', kind: 'check' },
      { key: 'householdIncome', label: 'Total household income (RI-1040H line 32)', kind: 'money' },
      { key: 'persons', label: 'Persons in the household', kind: 'number' },
      { key: 'type', label: 'Homeowner or renter', kind: 'select', options: [['owner', 'Homeowner'], ['renter', 'Renter']] },
      { key: 'propertyTax', label: 'Homeowners: property tax paid or due for the year', kind: 'money' },
      { key: 'rent', label: 'Renters: rent paid for the year', kind: 'money' },
    ],
  },
  {
    key: 'ri-use-tax', section: 'credits', title: 'Rhode Island use tax (Schedule U)',
    officialTitle: 'RI Schedule U • RI-1040 line 12a',
    shortExplanation: 'Use tax (7%) on purchases from out-of-state sellers that did not charge Rhode Island sales tax: the actual amount, or the lookup table by federal AGI plus each purchase of $1,000 or more.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'method', label: 'Method', kind: 'select', options: [['none', 'No use tax due'], ['actual', 'Option 1: actual purchases'], ['table', 'Option 2: lookup table']] },
      { key: 'purchases', label: 'Option 1: total price of purchases subject to use tax', kind: 'money' },
      { key: 'largePurchases', label: 'Option 2: total of single purchases of $1,000 or more', kind: 'money' },
      { key: 'otherStateTax', label: 'Sales tax paid to other states on those purchases', kind: 'money' },
    ],
  },
  {
    key: 'ri-credits', section: 'credits', title: 'Rhode Island other credits, taxes and payments',
    officialTitle: 'RI-1040 lines 9c, 10b, 11, 12b, 14a, 14e, 14f, 18; Schedule M line 2h',
    shortExplanation: 'The child care credit (25% of federal), the earned income credit (16%) and the property tax relief credit are figured for you. Enter Schedule CR credits, pass-through entity tax, checkoff contributions, the individual mandate penalty and how to use an overpayment.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'otherCredits', label: 'Line 9c: other Rhode Island credits (Schedule CR line 9)', kind: 'money' },
      { key: 'recapture', label: 'Line 10b: recapture of prior year credits (Schedule CR line 12)', kind: 'money' },
      { key: 'checkoffs', label: 'Line 11: checkoff contributions (lines 30-37)', kind: 'money' },
      { key: 'mandatePenalty', label: 'Line 12b: individual mandate penalty (Shared Responsibility Worksheet line 15)', kind: 'money' },
      { key: 'pteTaxPaid', label: 'Schedule M line 2h: Rhode Island tax paid for you by an electing pass-through entity', kind: 'money' },
      { key: 'pteCredit', label: 'Schedule W code E: your pass-through entity credit (90% of that tax) and K-1 withholding', kind: 'money' },
      { key: 'leadPaintCredit', label: 'Line 14e: residential lead paint credit (RI-6238 line 7)', kind: 'money' },
      { key: 'otherPayments', label: 'Line 14f: other payments', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 18: overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
  { ...paymentsPanel('RI'), title: 'Rhode Island estimated and other payments', officialTitle: 'RI-1040 lines 14b and 14f' },
  {
    key: 'ri-part-year', section: 'adjustments', title: 'Rhode Island part-year resident (Schedule III)',
    officialTitle: 'RI-1040NR Schedule III line 11, columns B and D',
    shortExplanation: 'Only for a part-year resident. Schedule III asks for the Schedule M modifications attributable to the income of your Rhode Island resident period (column B) and to Rhode Island-source income of your nonresident period (column D). By default each modification follows the income it relates to; choose "Amounts entered below" to give them yourself.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'modsMethod', label: 'Modifications by period', kind: 'select', options: [['auto', 'Split with the income they relate to'], ['entered', 'Amounts entered below']] },
      { key: 'modsResidentPeriod', label: 'Column B line 11: net modifications of the resident period (decreases negative)', kind: 'signed' },
      { key: 'modsNonresidentRiSource', label: 'Column D line 11: net modifications of Rhode Island-source income while a nonresident', kind: 'signed' },
    ],
  },
];

/** The old table's deduction for the pre-M2 nonresident approximation. */
const LEGACY_DEDUCTION: Record<RiStatus, number> = { single: 10550, mfj: 21150, qw: 21150, mfs: 10575, hoh: 15850 };

export const RI: StateModule<RiYearRules> = {
  code: 'RI',
  name: 'Rhode Island',
  forms: { resident: 'Form RI-1040', nonresident: 'Form RI-1040NR' },
  years: RI_RULES,
  computeResident: computeRi,
  partYear: { method: 'income_ratio', form: 'Form RI-1040NR with RI Schedule III (part-year resident)', compute: computeRiPartYear },
  // WP-M2: Form RI-1040NR with RI Schedule II for a nonresident; RI-1040 Schedule II and Schedule III Part 2.
  nonresident: { method: 'income_ratio', form: 'Form RI-1040NR with RI Schedule II (nonresident)', compute: computeRiPartYear },
  otherStateCredit: { form: 'RI-1040 Schedule II (RI-1040MU); RI-1040NR Schedule III Part 2 (RI-1040NR-MU)', compute: riOtherStateCredit },
  // The old table's nonresident approximation. Not used while `nonresident` is set: Rhode Island-source income less the
  // old table's standard deduction (no exemptions), on the year's schedule.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = LEGACY_DEDUCTION[riFilingStatus(status)];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: r2(riScheduleTax(taxable, rules)), deduction };
  },
  // Rhode Island has no reciprocal agreements.
  treatmentOfFederalLossAmounts: {
    // R.I. Gen. Laws 44-30-87.1: no carryback, and a carryforward as it is used on the federal return.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: [],
  panels: PANELS,
};
