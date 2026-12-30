/**
 * Kansas (WP-S3): resident Form K-40 for tax years 2024, 2025 and 2026, line by line, with Schedule S Part A, Kansas
 * Schedule A and (2024) the food sales tax credit.
 *
 * Sources, read 2026-11-30 on ksrevenue.gov (pdf/):
 * - 2024 and 2025 Kansas Individual Income Tax booklets (ip24.pdf, ip25.pdf): who must file (p. 3), filing status,
 *   exemptions and dependents (p. 6; 2024 p. 5 with the food sales tax credit lines A-H), the standard deduction and
 *   the worksheet for people 65 or older or blind (p. 6), lines 5-43 (pp. 7-10; 2024: lines 5-44), Schedule S Part A
 *   (pp. 11-13), Kansas Schedule A (pp. 14-15), the 2025 Kansas Tax Table (pp. 27-34, $50 rows to $100,000) and the Tax
 *   Computation Worksheet (p. 34: over $100,000, 5.58% less $87 / $175).
 * - Forms K-40 (2024: k-4024.pdf; 2025: k-4025.pdf).
 * - 2026: K-40ES 2026 (k-40es26.pdf): standard deduction chart ($3,605 / $8,240 / $4,120 / $6,180) and Tax Computation
 *   Schedules (5.2% to $23,000 / $46,000 joint, $1,196 / $2,392 plus 5.58% of the excess). The exemption amounts, the
 *   65-or-blind deductions and the credit percentages are the 2025 ones (see provisional).
 *
 * Kansas starts from federal AGI (line 1), adds and subtracts the Schedule S Part A modifications (line 2: Social
 * Security in federal AGI, federal and Kansas public pensions, U.S. obligation interest, other states' bond interest,
 * 529 and ABLE contributions per beneficiary, ...), subtracts the standard or Kansas itemized deduction and the
 * exemption allowance, and taxes the rest from the tax table (the rate schedule at each $50 row's midpoint: all 2,000
 * printed rows of 2024 and 2025 match) or, over $100,000, the worksheet. Credits: other states (old formula), 50% of
 * the federal child care credit, 17% of the federal EITC (the part over the tax is refundable), and for 2024 the food
 * sales tax credit.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Schedule S Part B (computeKsPartYear). The credit for taxes paid
 * to other states (WP-M2) is the Worksheet for Residents and the Worksheet for Part-Year Residents filing as Nonresidents
 * (`ksOtherStateCredit`). Left to other packages: the local intangibles tax (WP-L3), the K-210 estimated tax penalty and
 * the return itself (WP-O3).
 */
import type { FilingStatus, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, lumpSumFigure, federalAdjustedGrossIncomeOnForm } from './common.js';
import { formRatio } from './residency.js';

const KDOR = 'https://www.ksrevenue.gov/pdf';

type KsStatus = 'single' | 'joint' | 'separate' | 'hoh';

/** Form line numbers that moved between years (2024 has the food sales tax credit on line 18). */
interface KsLineNumbers {
  food: string | null; balance: string; withheld: string; estimated: string; extension: string; eitcRefund: string;
  otherRefund: string; pte: string; totalRefundable: string; underpayment: string; owe: string; overpayment: string;
  forward: string; contributions: string; refund: string;
  /** Schedule S Part A line numbers. */
  S: { muni: string; kpers: string; otherAdd: string; addTotal: string; ss: string; kpersLump: string; usInt: string; refund: string;
    retire: string; s529: string; able: string; fthb: string; adoption: string | null; otherSub: string; subTotal: string; net: string };
}

const LINES_2024: KsLineNumbers = {
  food: '18', balance: '19', withheld: '20', estimated: '21', extension: '22', eitcRefund: '23', otherRefund: '24', pte: '26',
  totalRefundable: '28', underpayment: '29', owe: '33', overpayment: '34', forward: '35', contributions: '36-43', refund: '44',
  S: { muni: 'A1', kpers: 'A2', otherAdd: 'A7', addTotal: 'A8', ss: 'A9', kpersLump: 'A10', usInt: 'A11', refund: 'A12', retire: 'A13',
    s529: 'A15', able: 'A20', fthb: 'A22', adoption: null, otherSub: 'A23', subTotal: 'A24', net: 'A25' },
};
const LINES_2025: KsLineNumbers = {
  food: null, balance: '18', withheld: '19', estimated: '20', extension: '21', eitcRefund: '22', otherRefund: '23', pte: '25',
  totalRefundable: '27', underpayment: '28', owe: '32', overpayment: '33', forward: '34', contributions: '35-42', refund: '43',
  S: { muni: 'A1', kpers: 'A2', otherAdd: 'A8', addTotal: 'A9', ss: 'A10', kpersLump: 'A11', usInt: 'A12', refund: 'A13', retire: 'A14',
    s529: 'A16', able: 'A21', fthb: 'A23', adoption: 'A24', otherSub: 'A25', subTotal: 'A26', net: 'A27' },
};

export interface KsYearRules extends StateYearRulesBase {
  /** Rate schedule: `low` up to `bracket` (single, head of household, separate) or `bracketJoint`, `high` above. */
  rates: { low: number; high: number; bracket: number; bracketJoint: number };
  /** Tax Computation Worksheet over $100,000: line 7 x high rate less this amount. */
  worksheetSubtraction: { other: number; joint: number };
  standardDeduction: Record<KsStatus, number>;
  /** Worksheet for people 65 or older and/or blind: the deduction by number of boxes checked (index 1-4). */
  standardDeduction65: Record<KsStatus, number[]>;
  /** Exemption allowance: per filer, head of household additional, per dependent, newborn, stillbirth, disabled veteran. */
  exemption: { filer: number; hohAdditional: number; dependent: number; newborn: number | null; stillborn: number | null; disabledVeteran: number };
  childCareRate: number;
  eitcRate: number;
  /** Schedule S caps: 529 and ABLE per beneficiary (joint), first-time home buyer, adoption savings per account. */
  caps: { s529: number; s529Joint: number; fthb: number; fthbJoint: number; adoption: number | null; adoptionJoint: number | null };
  /** 2024 food sales tax credit: $ per qualifying exemption, federal AGI limit. */
  foodCredit: { perExemption: number; agiLimit: number } | null;
  lumpSumRate: number;
  lines: KsLineNumbers;
  provisional: string[];
}

// Booklets (2024 p. 5-6, 2025 p. 6): standard deduction $3,605 / $8,240 / $6,180 / $4,120; 65-or-blind worksheet:
// single $4,455 / $5,305, joint $8,940 / $9,640 / $10,340 / $11,040, separate $4,820 / $5,520 / $6,220 / $6,920, head of
// household $7,030 / $7,880.
const STD = { single: 3605, joint: 8240, separate: 4120, hoh: 6180 };
const STD65: KsYearRules['standardDeduction65'] = {
  single: [3605, 4455, 5305], joint: [8240, 8940, 9640, 10340, 11040], separate: [4120, 4820, 5520, 6220, 6920], hoh: [6180, 7030, 7880],
};
const RATES = { low: 0.052, high: 0.0558, bracket: 23000, bracketJoint: 46000 };
const BASE = {
  rates: RATES,
  worksheetSubtraction: { other: 87, joint: 175 }, // 2025 Tax Computation Worksheet, p. 34
  standardDeduction: STD,
  standardDeduction65: STD65,
  childCareRate: 0.50, // line 14: "Multiply amount of credit allowed on (federal Form 2441) by 50%"
  eitcRate: 0.17, // EITC worksheet line 2: "multiply line 1 by 17%"
  lumpSumRate: 0.13, // line 11: "enter 13% of the federal tax on your lump sum distribution"
};

export const KS_RULES: Partial<Record<TaxYear, KsYearRules>> = {
  2024: {
    ...BASE,
    sources: [`${KDOR}/ip24.pdf`, `${KDOR}/k-4024.pdf`],
    // 2024 booklet p. 5: $9,160 / $18,320, head of household additional $2,320, $2,320 per dependent, disabled veteran
    // $2,250; no newborn or stillbirth exemption.
    exemption: { filer: 9160, hohAdditional: 2320, dependent: 2320, newborn: null, stillborn: null, disabledVeteran: 2250 },
    caps: { s529: 3000, s529Joint: 6000, fthb: 3000, fthbJoint: 6000, adoption: null, adoptionJoint: null },
    foodCredit: { perExemption: 125, agiLimit: 30615 }, // 2024 booklet: "$125 for each qualified exemption", AGI $30,615
    lines: LINES_2024,
    provisional: [],
  },
  2025: {
    ...BASE,
    sources: [`${KDOR}/ip25.pdf`, `${KDOR}/k-4025.pdf`],
    // 2025 booklet p. 6: $9,160 / $18,320, head of household $2,320, dependents, newborns, stillbirths and disabled
    // veterans $2,320 each.
    exemption: { filer: 9160, hohAdditional: 2320, dependent: 2320, newborn: 2320, stillborn: 2320, disabledVeteran: 2320 },
    caps: { s529: 3000, s529Joint: 6000, fthb: 3000, fthbJoint: 6000, adoption: 6000, adoptionJoint: 12000 },
    foodCredit: null,
    lines: LINES_2025,
    provisional: [],
  },
  2026: {
    ...BASE,
    sources: [`${KDOR}/k-40es26.pdf`, `${KDOR}/ip25.pdf`],
    exemption: { filer: 9160, hohAdditional: 2320, dependent: 2320, newborn: 2320, stillborn: 2320, disabledVeteran: 2320 },
    caps: { s529: 3000, s529Joint: 6000, fthb: 3000, fthbJoint: 6000, adoption: 6000, adoptionJoint: 12000 },
    foodCredit: null,
    lines: LINES_2025,
    provisional: [
      'The 2026 Form K-40 is not published yet: the rates and standard deductions are from the 2026 K-40ES; the exemption allowance, the deductions for people 65 or older or blind, the Schedule S caps and the line numbers are the 2025 ones.',
    ],
  },
};

/** The K-40 status: Kansas status must match the federal one; a qualifying surviving spouse checks head of household. */
export function ksFilingStatus(status: FilingStatus): KsStatus {
  if (status === 'married_joint') return 'joint';
  if (status === 'married_separate') return 'separate';
  if (status === 'head_of_household' || status === 'qualifying_surviving_spouse') return 'hoh';
  return 'single';
}

/** The rate schedule (K-40ES Tax Computation Schedules). */
export function ksScheduleTax(taxable: number, status: KsStatus, rules: KsYearRules): number {
  const r = rules.rates;
  const brk = status === 'joint' ? r.bracketJoint : r.bracket;
  if (taxable <= 0) return 0;
  return taxable <= brk ? taxable * r.low : brk * r.low + (taxable - brk) * r.high;
}

/**
 * Line 8: the Kansas Tax Table to $100,000 ($50 rows: 26-50, 51-100, ...; tax at the row midpoint) or the Tax Computation
 * Worksheet above.
 */
export function ksTax(taxable: number, status: KsStatus, rules: KsYearRules): number {
  const x = Math.max(0, Math.round(taxable));
  if (x > 100000) return dollars(x * rules.rates.high - (status === 'joint' ? rules.worksheetSubtraction.joint : rules.worksheetSubtraction.other));
  if (x <= 25) return 0;
  const lo = x <= 50 ? 26 : Math.floor((x - 1) / 50) * 50 + 1;
  const hi = x <= 50 ? 50 : lo + 49;
  return dollars(ksScheduleTax((lo + hi) / 2, status, rules));
}

/** Age 65 by the end of the year (the IRS rule: born before January 2 of year - 64). */
function is65(dateOfBirth: string | undefined, year: number): boolean {
  return !!dateOfBirth && dateOfBirth <= `${year - 64}-01-01`;
}

const STATUS_LABEL: Record<KsStatus, string> = { single: 'Single', joint: 'Married filing joint', separate: 'Married filing separate', hoh: 'Head of household' };

function computeKs(ctx: StateContext, rules: KsYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const L = rules.lines;
  const status = ksFilingStatus(input.filingStatus);
  const joint = status === 'joint';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const ownerIsSpouse = (x: { owner?: unknown }) => joint && x.owner === 'spouse';

  // ---- Exemptions (front of K-40).
  const facts = panelRows(ctx, 'ks-facts')[0] || {};
  const dependentFiler = !!input.taxpayer?.canBeClaimedAsDependent;
  const depCalc = fed.dependentsCalc;
  const dependents = dependentFiler ? 0 : (depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount));
  const ex = rules.exemption;
  const newborns = ex.newborn !== null ? Math.floor(pos(facts.newborns)) : 0;
  const stillborn = ex.stillborn !== null ? Math.floor(pos(facts.stillbirths)) : 0;
  const veterans = Math.floor(pos(facts.disabledVeterans));
  lines['EX-filers'] = joint ? 2 * ex.filer : ex.filer;
  lines['EX-hoh'] = status === 'hoh' ? ex.hohAdditional : 0;
  lines['EX-dependents'] = dependents * ex.dependent;
  lines['EX-newborn'] = newborns * (ex.newborn || 0);
  lines['EX-stillborn'] = stillborn * (ex.stillborn || 0);
  lines['EX-veteran'] = veterans * ex.disabledVeteran;
  lines['EX-total'] = lines['EX-filers'] + lines['EX-hoh'] + lines['EX-dependents'] + lines['EX-newborn'] + lines['EX-stillborn'] + lines['EX-veteran'];
  lines['EX-count'] = (joint ? 2 : 1) + (status === 'hoh' ? 1 : 0) + dependents + newborns + stillborn + veterans;

  // ---- Line 1: federal AGI. Line 2: Schedule S Part A.
  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const S: Record<string, number> = {};
  const add = (key: keyof KsLineNumbers['S'], v: number) => { const ln = L.S[key]; if (ln) S[ln] = (S[ln] || 0) + v; };
  // A1: interest on other states' bonds (1099-INT box 8, 1099-DIV box 12) less the Kansas bonds part.
  const intFacts = panelRows(ctx, 'ks-interest-facts');
  let muni = 0;
  let usInt = 0;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      muni += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
      usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
    }
    if (s.type === '1099-DIV') muni += pos(s.exemptInterestDividends);
  });
  intFacts.forEach(r => { muni = Math.max(0, muni - pos(r.kansasBondInterest)) + pos(r.otherStateInterestNotOn1099); usInt += pos(r.usObligationOther); });
  add('muni', dollars(muni));
  const mods = panelRows(ctx, 'ks-modifications');
  const modSum = (kind: string) => dollars(mods.filter(r => String(r.kind) === kind).reduce((s, r) => s + pos(r.amount), 0));
  add('kpers', modSum('kpers'));
  add('otherAdd', modSum('other_add'));
  // Subtractions: Social Security in federal AGI, U.S. obligation interest, state income tax refund in federal AGI,
  // exempt retirement benefits (the 1099-Rs the user marks), 529 / ABLE per beneficiary, first-time home buyer,
  // adoption savings, other subtractions.
  add('ss', dollars(pos(fed.socialSecurity?.taxable)));
  add('usInt', dollars(usInt));
  add('refund', dollars(pos((fed.schedule1Lines || {})['1'])));
  const retire = panelRows(ctx, 'ks-retirement');
  let exemptRetire = 0;
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const row = retire.find(r => String(r.sourceId) === String(d.id));
    if (row && String(row.kind || 'taxable') === 'exempt') exemptRetire += pos(d.taxable);
  });
  add('retire', dollars(exemptRetire));
  add('kpersLump', modSum('kpers_lump'));
  const c = rules.caps;
  const perBeneficiary = (kind: string, cap: number) => dollars(mods.filter(r => String(r.kind) === kind).reduce((s, r) => s + Math.min(cap, pos(r.amount)), 0));
  add('s529', perBeneficiary('529', joint ? c.s529Joint : c.s529));
  add('able', perBeneficiary('able', joint ? c.s529Joint : c.s529));
  add('fthb', Math.min(joint ? c.fthbJoint : c.fthb, modSum('fthb')));
  if (c.adoption !== null) add('adoption', perBeneficiary('adoption', joint ? (c.adoptionJoint as number) : c.adoption));
  add('otherSub', modSum('other_sub'));
  const addLines = ['muni', 'kpers', 'otherAdd'] as const;
  const subLines = ['ss', 'kpersLump', 'usInt', 'refund', 'retire', 's529', 'able', 'fthb', 'adoption', 'otherSub'] as const;
  S[L.S.addTotal] = addLines.reduce((s, k) => s + (S[L.S[k] as string] || 0), 0);
  S[L.S.subTotal] = subLines.reduce((s, k) => s + (L.S[k] ? (S[L.S[k] as string] || 0) : 0), 0);
  S[L.S.net] = S[L.S.addTotal] - S[L.S.subTotal];
  lines['2'] = S[L.S.net];
  lines['3'] = lines['1'] + lines['2'];

  // ---- Line 4: standard deduction (65 or older / blind worksheet) or Kansas Schedule A.
  const info = (w: 'taxpayer' | 'spouse') => (w === 'spouse' ? input.spouse : input.taxpayer) || {};
  const persons: ('taxpayer' | 'spouse')[] = joint || status === 'separate' ? ['taxpayer', 'spouse'] : ['taxpayer'];
  let boxes = 0;
  persons.forEach(w => { if (w === 'spouse' && status === 'separate' && !facts.countSpouseBoxes) return; if (is65(info(w).dateOfBirth, year)) boxes += 1; if (info(w).blind) boxes += 1; });
  const table65 = rules.standardDeduction65[status];
  const standard = table65[Math.min(boxes, table65.length - 1)];
  lines['4-boxes'] = boxes;
  const sa = fed.itemizedCalc.scheduleALines || {};
  const A: Record<string, number> = {};
  A['1'] = dollars(pos(sa['1']));
  A['2'] = lines['1'];
  A['3'] = dollars(Math.max(0, lines['1']) * 0.075);
  A['4'] = Math.max(0, A['1'] - A['3']);
  A['5'] = dollars(pos(sa['5b']));
  A['6'] = dollars(pos(sa['5c']));
  A['7'] = A['5'] + A['6'];
  A['8a'] = dollars(pos(sa['8a']));
  A['8b'] = dollars(pos(sa['8b']));
  A['8c'] = Math.max(0, dollars(pos(sa['8e']) - pos(sa['8a']) - pos(sa['8b']) - pos(sa['8d'])));
  A['9'] = A['8a'] + A['8b'] + A['8c'];
  A['13'] = dollars(pos(sa['14']));
  A['14'] = A['4'] + A['7'] + A['9'] + A['13'];
  const ded = panelRows(ctx, 'ks-deduction')[0] || {};
  const choice = String(ded.choice || 'auto');
  const mustItemize = status === 'separate' && !!ded.spouseItemizes;
  const itemize = mustItemize || choice === 'itemized' || (choice !== 'standard' && A['14'] > standard);
  lines['4'] = itemize ? A['14'] : standard;
  if (mustItemize && A['14'] < standard) notes.push('Your spouse itemizes, so you must itemize too (booklet p. 6).');
  lines['5'] = lines['EX-total'];
  lines['6'] = lines['4'] + lines['5'];
  lines['7'] = Math.max(0, lines['3'] - lines['6']);

  // ---- Lines 8-12: tax.
  lines['8'] = ksTax(lines['7'], status, rules);
  const tx = panelRows(ctx, 'ks-credits')[0] || {};
  lines['11'] = dollars(lumpSumFigure(tx.federalLumpSumTax, ctx.federal, 'tax') * rules.lumpSumRate);
  lines['12'] = lines['8'] + lines['11'];

  // ---- Lines 13-18: credits.
  // Line 13: the Worksheet for Residents, one per state (a part-year or nonresident return takes its own worksheet below).
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? ksOtherStateCredit(ctx, rules, { tax: lines['12'], income: Math.max(0, lines['3']) })
    : { total: 0, credited: [], lines: {}, notes: [] };
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['13'] = Math.min(lines['12'], dollars(osc.total));
  lines['14-federal'] = dollars(pos((fed.creditsCalc.form2441 || {})['11']));
  lines['14'] = dollars(lines['14-federal'] * rules.childCareRate);
  lines['15'] = dollars(pos(tx.otherCredits));
  lines['16'] = Math.max(0, lines['12'] - lines['13'] - lines['14'] - lines['15']);
  // EITC worksheet: 17% of the federal EITC; up to line 16 on line 17, the rest refundable.
  lines['EITC-1'] = dollars(pos(fed.creditsCalc.eitc));
  lines['EITC-2'] = dollars(lines['EITC-1'] * rules.eitcRate);
  lines['17'] = Math.min(lines['EITC-2'], lines['16']);
  lines[L.eitcRefund] = lines['EITC-2'] - lines['17'];
  // 2024 food sales tax credit (lines A-H): Kansas resident all year, 55 or older all year, blind or disabled, or a
  // dependent child under 18; federal AGI not over $30,615; $125 per exemption other than dependents 18 or older.
  let food = 0;
  if (rules.foodCredit && L.food) {
    const kids = depCalc.fromList ? depCalc.people.filter(p => p.dependent && p.age !== null && p.age < 18).length : pos(input.dependents?.childrenCount);
    const age55 = (w: 'taxpayer' | 'spouse') => { const d = info(w).dateOfBirth; return !!d && d < `${year - 54}-01-01`; };
    const qualifies = persons.some(w => (w === 'taxpayer' || joint) && (age55(w) || !!info(w).blind)) || !!facts.disabled || kids > 0;
    const agi = num(fed.agiCalc.result);
    lines['FOOD-D'] = dollars(agi);
    if (qualifies && agi <= rules.foodCredit.agiLimit) {
      lines['FOOD-E'] = (joint ? 2 : 1) + dependents + veterans;
      lines['FOOD-F'] = dependents - kids;
      lines['FOOD-G'] = lines['FOOD-E'] - lines['FOOD-F'];
      lines['FOOD-H'] = lines['FOOD-G'] * rules.foodCredit.perExemption;
      food = Math.min(lines['FOOD-H'], Math.max(0, lines['16'] - lines['17']));
    }
    lines[L.food] = food;
  }
  lines[L.balance] = Math.max(0, lines['16'] - lines['17'] - food);

  // ---- Payments.
  const wh = stateWithholding(ctx);
  lines[L.withheld] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: L.estimated, priorYearOverpayment: L.estimated, extension: L.extension });
  lines[L.estimated] = dollars(paid.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines[L.extension] = dollars(paid.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  lines[L.otherRefund] = dollars(pos(tx.refundableCredits));
  lines[L.pte] = dollars(pos(tx.pteCredit));
  lines[L.totalRefundable] = lines[L.withheld] + lines[L.estimated] + lines[L.extension] + lines[L.eitcRefund] + lines[L.otherRefund] + lines[L.pte];
  lines[L.underpayment] = Math.max(0, lines[L.balance] - lines[L.totalRefundable]);
  lines[L.owe] = lines[L.underpayment];
  lines[L.overpayment] = Math.max(0, lines[L.totalRefundable] - lines[L.balance]);
  const pay = panelRows(ctx, 'ks-payments')[0] || {};
  let left = lines[L.overpayment];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines[L.forward] = take(pay.creditForward);
  lines['contributions'] = take(pay.contributions);
  lines[L.refund] = lines[L.overpayment] - lines[L.forward] - lines['contributions'];
  if (lines[L.balance] - lines[L.withheld] - lines[L.eitcRefund] - lines[L.otherRefund] >= 500 && lines[L.withheld] + lines[L.estimated] < dollars(lines[L.balance] * 0.9)) notes.push('The tax less withholding is $500 or more: an estimated tax penalty may apply unless withholding and estimated payments cover 90% of this year\'s tax or 100% of last year\'s (Schedule K-210), not figured here.');

  // ---- Notes.
  const threshold = rules.standardDeduction65[status][Math.min(boxes, rules.standardDeduction65[status].length - 1)] + lines['EX-total'];
  if (lines['3'] <= threshold && lines[L.withheld] === 0) notes.push(`Kansas adjusted gross income is not more than the standard deduction and exemption allowance ($${threshold}): a Kansas return is required only if a federal return is (booklet p. 3).`);
  if (dependentFiler) notes.push('You can be claimed as a dependent by another taxpayer: no dependents are claimed on your return (booklet p. 6).');
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('Qualifying surviving spouse files as head of household in Kansas (booklet p. 6).');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', '13', 'Credit for taxes paid to other states', lines['13']),
    nonref('child_care', '14', 'Child and dependent care credit (50% of federal)', lines['14']),
    nonref('other_credits', '15', 'Other credits (schedules K-24 to K-94)', lines['15']),
    nonref('eitc', '17', 'Earned income tax credit (17% of federal)', lines['17']),
    ...(L.food ? [nonref('food_sales', L.food, 'Food sales tax credit', food)] : []),
    { id: 'eitc_refundable', line: L.eitcRefund, label: 'Refundable part of the earned income tax credit', amount: lines[L.eitcRefund], refundable: true },
    { id: 'refundable_credits', line: L.otherRefund, label: 'Refundable part of other tax credits', amount: lines[L.otherRefund], refundable: true },
  ].filter(cr => cr.amount > 0);
  const payments: StatePayment[] = [];
  if (lines[L.withheld] > 0) payments.push({ id: 'withholding', line: L.withheld, label: 'Kansas income tax withheld', amount: lines[L.withheld], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  if (lines[L.pte] > 0) payments.push({ id: 'pte_credit', line: L.pte, label: 'Kansas tax paid by electing pass-through entities (K-9)', amount: lines[L.pte] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', 'Modifications (Schedule S)'), step('3', 'Kansas adjusted gross income'),
    step('4', itemize ? 'Kansas itemized deductions (Schedule A)' : 'Standard deduction'), step('5', 'Exemption allowance'),
    step('7', 'Taxable income'), step('8', 'Tax'), step('11', 'Tax on lump sum distributions'), step('12', 'Total income tax'),
    step('13', 'Credit for taxes paid to other states'), step('14', 'Child and dependent care credit'), step('15', 'Other credits'),
    step('17', 'Earned income tax credit'), ...(L.food ? [step(L.food, 'Food sales tax credit')] : []), step(L.balance, 'Total tax balance'),
    step(L.totalRefundable, 'Withholding, payments and refundable credits'), step(L.owe, 'Amount you owe'), step(L.refund, 'Refund'),
  ];

  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'K-40 line 1: federal adjusted gross income', amount: lines['1'] },
    stateIncome: lines['3'],
    deductions: lines['4'],
    exemptions: lines['5'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['12'],
    credits,
    otherTaxes: [],
    payments,
    lines: Object.assign(lines, Object.fromEntries(Object.entries(S).map(([k, v]) => [`S-${k}`, v])),
      Object.fromEntries(Object.entries(A).map(([k, v]) => [`SA-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: Math.max(0, lines['3']), tax: Math.max(0, lines['12'] - lines['14'] - lines['15']) },
  };
}

/** The home side of a Kansas credit worksheet: line 12 tax and Kansas AGI; a part-year return adds line B21. */
export interface KsCreditHome extends OtherStateCreditHome {
  /** Schedule S line B21 (modified Kansas source income): set on a part-year return. */
  sourceIncome?: number;
}

/** A worksheet percentage ("____ %"): no rounding is printed; kept to four decimals of a percent as line B23 (own reading), at most 100%. */
function ksPct(n: number, d: number): number {
  return d > 0 ? Math.min(1, Math.max(0, Math.round(n / d * 1000000) / 1000000)) : (n > 0 ? 1 : 0);
}

/**
 * Credit for taxes paid to other states (K-40 line 13), one worksheet per state. Sources, read 2026-12-04: the 2025 and
 * 2024 Kansas Individual Income Tax booklets (ksrevenue.gov/pdf/ip25.pdf p. 7-8, ip24.pdf p. 7-8), the same worksheets
 * both years (2026 uses the 2025 booklet).
 *
 * Worksheet for Residents: 1 the tax actually paid to the other state; 2 K-40 line 12; 3 the income derived from the
 * other state and included in KAGI; 4 KAGI (line 3); 5 = 3 / 4; 6 = 2 x 5; 7 the lesser of 1 and 6.
 *
 * Worksheet for Part-Year Residents filing as Nonresidents: 1 the tax paid to the other state; 2 K-40 line 12; 3 the
 * other state's adjusted source income; 4 Schedule S line B21; 5 the income earned in the other state while a Kansas
 * resident and included in KAGI; 6 = 5 / 3; 7 = 1 x 6; 8 = 5 / 4; 9 = 2 x 8; 10 the lesser of 7 and 9.
 *
 * Nonresidents have no credit. The tax "including political subdivisions" is the state tax only: local earnings taxes
 * (Kansas City, St. Louis) are outside this app.
 */
export function ksOtherStateCredit(ctx: StateContext, rules: KsYearRules, home: KsCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const W: Record<string, number> = {};
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const earned = Math.max(0, dollars(Math.min(base.income > 0 ? base.income : Infinity, sourcedWhileResident(ctx, r)['11'] || 0)));
    if (earned <= 0) return;
    const p = `OS-${r.state}`;
    const paid = Math.max(0, dollars(base.tax));
    const tax = Math.max(0, dollars(home.tax));
    let credit: number;
    let homeShare: number;
    if (!py) {
      const l4 = Math.max(0, dollars(home.income));
      const l5 = ksPct(earned, l4);
      const l6 = dollars(tax * l5);
      credit = Math.min(paid, l6);
      homeShare = l6;
      Object.assign(W, { [`${p}-1`]: paid, [`${p}-2`]: tax, [`${p}-3`]: earned, [`${p}-4`]: l4, [`${p}-5-x1000000`]: Math.round(l5 * 1000000), [`${p}-6`]: l6, [`${p}-7`]: credit });
    } else {
      const l3 = Math.max(0, dollars(base.income > 0 ? base.income : earned));
      const l4 = Math.max(0, dollars(home.sourceIncome ?? home.income));
      const l6 = ksPct(earned, l3);
      const l7 = dollars(paid * l6);
      const l8 = ksPct(earned, l4);
      const l9 = dollars(tax * l8);
      credit = Math.min(l7, l9);
      homeShare = l9;
      Object.assign(W, { [`${p}-1`]: paid, [`${p}-2`]: tax, [`${p}-3`]: l3, [`${p}-4`]: l4, [`${p}-5`]: earned, [`${p}-6-x1000000`]: Math.round(l6 * 1000000),
        [`${p}-7`]: l7, [`${p}-8-x1000000`]: Math.round(l8 * 1000000), [`${p}-9`]: l9, [`${p}-10`]: credit });
    }
    out.total += credit;
    out.credited.push({ fromState: r.state, sourceTaxPaid: paid, homeAttributableTax: homeShare, creditAllowed: credit });
  });
  if (!out.credited.length) return out;
  out.lines = W;
  out.notes.push(py
    ? 'Line 13 (Worksheet for Part-Year Residents filing as Nonresidents, one per state): the income earned in the other state while a Kansas resident, over the income that state taxed (its tax, as this app figures that return) and over your modified Kansas source income (line B21). Enclose a copy of each other state\'s return; W-2s alone are not accepted.'
    : 'Line 13 (Worksheet for Residents, one per state): the lesser of the other state\'s tax, as this app figures that return, and your Kansas tax times the income from that state over your Kansas AGI. Enclose a copy of each other state\'s return; W-2s alone are not accepted. A local income or earnings tax also counts but is not figured here.');
  return out;
}

/**
 * Part-year resident (WP-M1): Form K-40 with Schedule S Part B. Sources, read 2026-12-02 on ksrevenue.gov: the 2025 and
 * 2024 Kansas Individual Income Tax booklets (pdf/ip25.pdf, pdf/ip24.pdf): who must file (part-year residents complete
 * Schedule S Part B), lines 8-17 (line 9 "Nonresident percentage (from Schedule S, line B23; or if 100%, enter
 * 100.0000)", line 10 = line 8 x line 9, line 11 residents only, line 12 = line 10, line 14 child care and line 17 EITC
 * residents only), Schedule S Part B lines B1-B23 and their instructions (the same lines both years), and the 2024 food
 * sales tax credit (Kansas residents all year). 2026 uses the 2025 booklet.
 *
 * The K-40 figures the tax on all income (lines 1-8). Part B: the federal and Kansas-source columns of lines B1-B11
 * (for a part-year resident "any items of income, gain or loss, or deduction received while a Kansas resident", plus
 * Kansas-source income while not), the federal adjustments B13-B17, the Part A modifications applicable to Kansas source
 * income (B20), B21 over Kansas AGI (B22) to B23, read as a percentage to four decimal places (100.0000 at most).
 */
function computeKsPartYear(ctx: StateContext, rules: KsYearRules): StateComputation {
  // WP-M2: a nonresident files the same K-40 with Schedule S Part B, the Kansas column holding Kansas-source income only.
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const fed = ctx.federal;
  const input = ctx.input;
  const LN = rules.lines;
  const full = computeKs(ctx, rules);
  const F = full.lines;
  const lines: Record<string, number> = { ...F };
  const notes = full.notes.filter(n => !/estimated tax penalty|not more than the standard deduction/.test(n));
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const B: Record<string, number> = {};
  const income: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b', '3b']], ['3', ['4b', '5b']], ['4', ['s1-1']], ['5', ['s1-2a']], ['6', ['s1-3']], ['7', ['7']],
    ['8', ['s1-4']], ['9', ['s1-5']], ['10', ['s1-6']], ['11', ['s1-7', '6b', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  income.forEach(([l, keys]) => {
    B[`${l}F`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    B[`${l}K`] = dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  B['12F'] = income.reduce((t, [l]) => t + B[`${l}F`], 0);
  B['12K'] = income.reduce((t, [l]) => t + B[`${l}K`], 0);

  // ---- B13-B17: federal adjustments, Kansas column "only as they apply to income related to Kansas".
  const sa = fed.schedule1Adjustments;
  let restF = dollars(num(col('adj').federal));
  const takeF = (v: number) => { const x = Math.min(Math.max(0, restF), dollars(pos(v))); restF -= x; return x; };
  const earned = share('1z', 's1-3', 's1-6');
  const se = share('s1-3', 's1-6');
  const ira = takeF((sa?.ira?.persons || []).reduce((t, p) => t + pos(p?.deduction), 0));
  B['13F'] = ira;
  B['13K'] = dollars(ira * earned);
  B['14F'] = 0; B['14K'] = 0; B['15F'] = 0; B['15K'] = 0; B['16F'] = 0; B['16K'] = 0;
  // B17: half of SE tax, SE health insurance and SE retirement by the Kansas share of self-employment income; HSA by
  // earned income; student loan interest "made while a Kansas resident" (by days); the rest (educator, penalty, alimony
  // paid, moving) by the B12 ratio.
  const seTax = takeF(pos(fed.otherTaxesCalc?.selfEmploymentTax) / 2);
  const seHealth = takeF(pos(input.adjustments?.seHealthInsurance));
  const seRet = takeF(num(sa?.seRetirement?.deduction));
  const hsa = takeF(num(sa?.hsa?.deduction));
  const sli = takeF(num(sa?.studentLoanInterest));
  const rest = Math.max(0, restF);
  const ratio12 = B['12F'] > 0 ? Math.min(1, Math.max(0, B['12K'] / B['12F'])) : py.dayShare;
  B['17F'] = seTax + seHealth + seRet + hsa + sli + rest;
  B['17K'] = dollars((seTax + seHealth + seRet) * se + hsa * earned + sli * py.dayShare + rest * ratio12);
  B['18K'] = ['13', '14', '15', '16', '17'].reduce((t, l) => t + B[`${l}K`], 0);
  B['19'] = B['12K'] - B['18K'];
  // ---- B20: the Part A modifications applicable to Kansas source income, each in the share of its income line (typed
  // lines by days of residence).
  const s = (key: keyof KsLineNumbers['S']) => { const ln = LN.S[key]; return ln ? num(F[`S-${ln}`]) : 0; };
  const addK = s('muni') * share('2b', '3b') + (s('kpers') + s('otherAdd')) * py.dayShare;
  const subK = s('ss') * share('6b') + s('usInt') * share('2b', '3b') + s('refund') * share('s1-1') + s('retire') * share('4b', '5b')
    + (s('kpersLump') + s('s529') + s('able') + s('fthb') + s('adoption') + s('otherSub')) * py.dayShare;
  B['20'] = dollars(addK - subK);
  B['21'] = B['19'] + B['20'];
  B['22'] = num(F['3']);
  // B23: "Round the result to the fourth decimal place; not to exceed 100.0000" (a percentage, as K-40 line 9 shows).
  const pct = B['22'] > 0 ? formRatio(B['21'], B['22'], 6) : (B['21'] > 0 ? 1 : 0);
  B['23-x1000000'] = Math.round(pct * 1000000);

  // ---- K-40 lines 9-18.
  lines['9-x1000000'] = B['23-x1000000'];
  lines['10'] = dollars(num(F['8']) * pct);
  lines['11'] = 0;
  lines['12'] = lines['10'];
  // Line 13: the Worksheet for Part-Year Residents filing as Nonresidents (none for a nonresident).
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] }
    : ksOtherStateCredit(ctx, rules, { tax: lines['12'], income: num(F['3']), sourceIncome: B['21'] });
  Object.assign(lines, osc.lines);
  lines['13'] = Math.min(lines['12'], dollars(osc.total));
  lines['14'] = 0;
  lines['15'] = Math.min(lines['12'], num(F['15']));
  lines['16'] = Math.max(0, lines['12'] - lines['13'] - lines['14'] - lines['15']);
  lines['EITC-2'] = 0;
  lines['17'] = 0;
  lines[LN.eitcRefund] = 0;
  if (LN.food) lines[LN.food] = 0;
  lines[LN.balance] = lines['16'];
  lines[LN.totalRefundable] = num(F[LN.withheld]) + num(F[LN.estimated]) + num(F[LN.extension]) + num(F[LN.otherRefund]) + num(F[LN.pte]);
  lines[LN.underpayment] = Math.max(0, lines[LN.balance] - lines[LN.totalRefundable]);
  lines[LN.owe] = lines[LN.underpayment];
  lines[LN.overpayment] = Math.max(0, lines[LN.totalRefundable] - lines[LN.balance]);
  const pay = panelRows(ctx, 'ks-payments')[0] || {};
  let left = lines[LN.overpayment];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines[LN.forward] = take(pay.creditForward);
  lines['contributions'] = take(pay.contributions);
  lines[LN.refund] = lines[LN.overpayment] - lines[LN.forward] - lines['contributions'];
  Object.entries(B).forEach(([k, v]) => { lines[`B${k}`] = v; });

  // ---- Notes.
  if (nr) {
    notes.unshift(`Nonresident: Form K-40 figures the tax on all your income (line 8) and Schedule S Part B keeps the part from Kansas sources (line 9, ${(pct * 100).toFixed(4)}%). A nonresident with Kansas-source income must file whatever the amount.`);
    notes.push('Kansas source income of a nonresident: services performed in Kansas, Kansas gambling winnings, Kansas real or tangible property, a business carried on in Kansas, Kansas unemployment. Interest, dividends, gains on intangibles, annuities and retirement benefits are not Kansas source (booklet, Schedule S Part B). Only W-2 Kansas wages, Kansas rental property and items you assign to Kansas are counted.');
    notes.push('Military pay of a nonresident servicemember stationed in Kansas, and the Kansas pay of a nonmilitary spouse there solely because of the orders, are subtracted on Schedule S line A15 (2024: A14): not figured here, so do not tag that pay to Kansas.');
  } else {
    notes.unshift(`Part-year resident (Kansas ${py.label}): Form K-40 figures the tax on all your income (line 8) and Schedule S Part B keeps the part from Kansas sources and received while a Kansas resident (line 9, ${(pct * 100).toFixed(4)}%).`);
    notes.push('Kansas taxes items "received while a Kansas resident" (Schedule S Part B). Items without a W-2 state line were split by days of residence: assign interest, dividends, gains and other items to the period in which you received them.');
  }
  if (B['20']) notes.push('Schedule S line B20: the Part A modifications are split to Kansas source income in the share of the income they relate to (typed modifications by days of residence). Enter your own if they differ.');
  if (B['17F'] || B['13F']) notes.push('Schedule S lines B13-B17: the federal adjustments are split to Kansas by the share of the income they relate to (student loan interest by days of residence; educator expenses, the early withdrawal penalty, alimony paid and moving by the share of Kansas income). Moving expenses for a move into Kansas count in full: adjust if that applies.');
  if (num(F['14']) || num(F['EITC-2']) || num(F[LN.food || ''])) notes.push('Kansas child and dependent care credit, earned income tax credit and the 2024 food sales tax credit are for full-year residents only: a part-year resident filing Schedule S Part B has none.');
  if (num(F['11'])) notes.push('Kansas tax on lump sum distributions (line 11) is for residents only and is left out of a part-year return.');
  if (num(F['15'])) notes.push('Other credits (line 15) are taken as entered: some Kansas credits are prorated for nonresidents and part-year residents on their own schedules.');
  osc.notes.forEach(n => notes.push(n));

  const credits: StateCredit[] = [];
  if (lines['13'] > 0) credits.push({ id: 'other_states', line: '13', label: 'Credit for taxes paid to other states', amount: lines['13'], refundable: false });
  if (lines['15'] > 0) credits.push({ id: 'other_credits', line: '15', label: 'Other credits (schedules K-24 to K-94)', amount: lines['15'], refundable: false });
  if (num(F[LN.otherRefund]) > 0) credits.push({ id: 'refundable_credits', line: LN.otherRefund, label: 'Refundable part of other tax credits', amount: num(F[LN.otherRefund]), refundable: true });
  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  return {
    ...full,
    stateIncome: B['21'],
    taxBeforeCredits: lines['12'],
    credits,
    lines,
    steps: [step('1', 'Federal adjusted gross income'), step('3', 'Kansas adjusted gross income (all income)'), step('7', 'Taxable income'),
      step('8', 'Tax on all income'), step('B12K', 'Kansas-source income (B12)'), step('B21', 'Modified Kansas source income (B21)'),
      step('9-x1000000', 'Nonresident percentage (x 1,000,000)'), step('10', 'Nonresident tax'), step('13', 'Credit for taxes paid to other states'), step('15', 'Other credits'),
      step(LN.balance, 'Total tax balance'), step(LN.totalRefundable, 'Withholding and payments'), step(LN.owe, 'Amount you owe'), step(LN.refund, 'Refund')],
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    creditBase: { income: Math.max(0, B['21']), tax: Math.max(0, lines['12'] - lines['15']) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'ks-facts', section: 'adjustments', title: 'Kansas exemptions and facts',
    officialTitle: 'Form K-40 exemptions; 2024 food sales tax credit',
    shortExplanation: 'Kansas allows an extra exemption for each dependent child born this year and each stillbirth (from 2025) and for each veteran with a permanent 100% service-connected disability. Age 65 and blindness come from your personal details.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'newborns', label: 'Dependent children born this year', kind: 'number' },
      { key: 'stillbirths', label: 'Stillbirths this year', kind: 'number' },
      { key: 'disabledVeterans', label: 'Disabled veterans on the return (100% permanent service-connected disability)', kind: 'number' },
      { key: 'disabled', label: '2024 food sales tax credit: you are permanently disabled', kind: 'check' },
      { key: 'countSpouseBoxes', label: 'Married filing separate: count your spouse\'s 65 / blind boxes on the worksheet', kind: 'check' },
    ],
  },
  {
    key: 'ks-retirement', section: 'adjustments', title: 'Kansas exempt retirement benefits (Schedule S)',
    officialTitle: 'Schedule S line A14 (2024: A13)',
    shortExplanation: 'Kansas exempts federal civil service and military retirement (including the Thrift Savings Plan), Railroad Retirement, KPERS and other Kansas public pensions. Private pensions and IRAs are taxable. Mark each 1099-R from an exempt plan.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kansas treatment', kind: 'select', options: [['taxable', 'Taxable (private pension, IRA, 401(k))'], ['exempt', 'Exempt (federal, military, TSP, Railroad Retirement, KPERS, Kansas public plans)']] },
    ],
  },
  {
    key: 'ks-interest-facts', section: 'adjustments', title: 'Kansas interest facts (Schedule S)',
    officialTitle: 'Schedule S lines A1 and A12 (2024: A11)',
    shortExplanation: 'Kansas adds interest on other states\' bonds (1099-INT box 8 and 1099-DIV box 12 are added for you) and subtracts U.S. government interest (1099-INT box 3 is subtracted for you).',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'kansasBondInterest', label: 'Part of box 8 / box 12 interest from Kansas bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. government interest in federal AGI (e.g. fund dividends from Treasuries)', kind: 'money' },
    ],
  },
  {
    key: 'ks-modifications', section: 'adjustments', title: 'Other Kansas modifications (Schedule S)',
    officialTitle: 'Schedule S Part A',
    shortExplanation: '529 and ABLE contributions are subtracted up to $3,000 per beneficiary ($6,000 joint): add one row per beneficiary. First-time home buyer account contributions up to $3,000 ($6,000 joint).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add modification',
    fields: [
      { key: 'kind', label: 'Modification', kind: 'select', options: [['529', '529 contributions (one row per beneficiary)'], ['able', 'ABLE contributions (one row per beneficiary)'], ['fthb', 'First-time home buyer account contributions'], ['adoption', 'Adoption savings account contributions (2025 on, one row per account)'], ['kpers', 'KPERS contributions from W-2 box 14 (addition)'], ['kpers_lump', 'KPERS lump sum distributions (subtraction)'], ['other_add', 'Other additions (partnership adjustments, 529 nonqualified withdrawals, ...)'], ['other_sub', 'Other subtractions (partnership adjustments, organ donor expenses up to $5,000, ...)']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'ks-deduction', section: 'itemized', title: 'Kansas standard or itemized deduction (Schedule A)',
    officialTitle: 'Form K-40 line 4 • Kansas Schedule A',
    shortExplanation: 'Kansas itemized deductions are medical expenses over 7.5% of federal AGI, real estate and personal property taxes (no cap, no income or sales taxes), home mortgage interest and charitable gifts, from your federal Schedule A entries.',
    ratingKey: 'itemized-mortgage', size: 'sm',
    fields: [
      { key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Kansas itemized deductions']] },
      { key: 'spouseItemizes', label: 'Married filing separate: my spouse itemizes', kind: 'check' },
    ],
  },
  {
    key: 'ks-credits', section: 'credits', title: 'Kansas other credits and taxes',
    officialTitle: 'Form K-40 lines 11, 15, 23, 25',
    shortExplanation: 'The child care credit (50% of federal) and the earned income credit (17% of federal) are figured for you. Enter credits from Kansas credit schedules, the tax paid for you by an electing pass-through entity (K-9) and the federal tax on a lump sum distribution.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'otherCredits', label: 'Line 15: nonrefundable credits from schedules K-24 to K-94', kind: 'money' },
      { key: 'refundableCredits', label: 'Refundable part of those credits', kind: 'money' },
      { key: 'pteCredit', label: 'Kansas tax at 5.58% paid by electing pass-through entities (Form K-9 Part C)', kind: 'money' },
      { key: 'federalLumpSumTax', label: 'Federal tax on a lump sum distribution (Form 4972; blank: from the federal form)', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('KS'),
    title: 'Kansas estimated and other payments',
    officialTitle: 'Form K-40 estimated tax, extension, credit forward and contributions',
    fields: [
      ...(paymentsPanel('KS').fields || []),
      { key: 'creditForward', label: 'Part of the overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'contributions', label: 'Contributions from the overpayment (Chickadee checkoff, school district, ...)', kind: 'money' },
    ],
  },
];

export const KS: StateModule<KsYearRules> = {
  code: 'KS',
  name: 'Kansas',
  forms: { resident: 'Form K-40', nonresident: 'Form K-40 with Schedule S Part B' },
  years: KS_RULES,
  computeResident: computeKs,
  partYear: { method: 'income_ratio', form: 'Form K-40 with Schedule S Part B (part-year resident)', compute: computeKsPartYear },
  nonresident: { method: 'income_ratio', form: 'Form K-40 with Schedule S Part B (nonresident)', compute: computeKsPartYear },
  otherStateCredit: { form: 'K-40 line 13 (credit for taxes paid to other states worksheets)', compute: ksOtherStateCredit },
  // Pre-M2: Kansas-source income less the standard deduction (no exemption allowance, as the old table), on the rate
  // schedule for the status.
  legacyNonresidentTax: (sourced, status, rules) => {
    const ks = ksFilingStatus(status);
    const deduction = rules.standardDeduction[ks];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: ksScheduleTax(taxable, ks, rules), deduction };
  },
  // Kansas has no reciprocal agreements: employers withhold Kansas tax on all pay for services performed in Kansas
  // (KW-100 Withholding Tax Guide), and a nonresident with Kansas-source income must file whatever the amount (ip25 p. 3).
  treatmentOfFederalLossAmounts: {
    // K.S.A. 79-32,117(b)(iii): the add-back of the federal deduction ended with tax year 2016.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: [],
  panels: PANELS,
};
