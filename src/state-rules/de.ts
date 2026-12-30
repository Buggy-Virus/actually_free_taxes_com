/**
 * Delaware (WP-S4): resident Form PIT-RES for tax years 2024, 2025 and 2026, line by line, with filing status 4
 * (married filing combined separate: two columns on one form), the pension exclusion, the exclusion for persons 60 or
 * over or disabled, PIT-RSA itemized deductions, the tax table / schedule, personal credits, the child care credit and
 * the earned income tax credit (PIT-RSS Schedule II: 4.5% refundable or 20% nonrefundable).
 *
 * Sources, read 2026-11-30 on revenuefiles.delaware.gov:
 * - 2024 and 2025 PIT-RES instructions (2024/PIT_2024_Forms/PIT_Instructions/PIT-RES_TY24_2024-01_Instructions.pdf;
 *   2025/PITForms_Instructions/Instructions/PIT-RES_Instructions_2025-01.pdf): who must file, filing statuses 1-5
 *   ("If you use Filing Status 4, you are in fact filing two separate returns which have been combined on the same
 *   form"), lines 1-47, the line 1 worksheet (allocation between spouses), the pension exclusion ($2,000 under 60,
 *   $12,500 for a military pension under 60, pension plus eligible retirement income up to $12,500 at 60 or over;
 *   code 1 distributions excluded), line 8a (Social Security and Railroad Retirement), line 8b (529 $1,000 / $2,000
 *   joint below $100,000 / $200,000 of federal AGI; ABLE $5,000 / $10,000), the line 11 worksheet ($2,000 / $4,000),
 *   PIT-RSA (medical over 7.5%, non-Delaware state and local income taxes or sales tax, SALT cap $10,000 for 2024 and
 *   $40,000 for 2025, $5,000 / $20,000 separate), lines 14-16 (foreign tax, 26 cents a mile, union dues up to $500),
 *   standard deduction $3,250 / $6,500 and $2,500 per 65-or-blind box (at most $5,000 a person), the tax table under
 *   $60,000 and the schedule ($2,943.50 plus 6.6% over $60,000; example $67,751 -> $3,455), personal credits $110,
 *   the child care credit (50% of federal, at most $3,000), the volunteer firefighter credit ($1,000), Schedule II.
 * - 2024 and 2025 Forms PIT-RES and PIT-RSA, State Income Tax Tables (TY24_taxtable.pdf, TY25_taxtable.pdf: $1,000
 *   rows to $2,000, then $50 rows taxed at the row midpoint).
 * - 2026: PIT-EST 2026 instructions (2025/PITForms_Instructions/Instructions/PIT-EST_Instructions_2026-01.pdf): the same
 *   rate schedule, standard deductions, $2,500 additional deduction, pension exclusions and $110 personal credits. The
 *   2026 tax table and PIT-RES are not published (see provisional).
 *
 * Part-year residents (WP-M1): Form PIT-NON with the proration decimal, `computeDePartYear`.
 *
 * Nonresidents and the credit for taxes paid to other states (WP-M2), read 2026-12-03 in the 2024 and 2025 PIT-RES and
 * PIT-NON instructions: Form PIT-NON for a nonresident (the part-year computation with column B the Delaware-source
 * income only; line 1 column B the wages "reported as Delaware income on your W-2"), the PIT-RES Line 28 Worksheet
 * (lines 1-7 per state, in the column of the spouse taxed on status 4) and the PIT-NON Line 45 Worksheet (lines 1-11,
 * part-year residents only), `deOtherStateCredit`. Delaware has no reciprocal agreement (no exception for any home
 * state on PIT-NON).
 *
 * Left to other packages: the
 * Wilmington earned income tax (WP-L1 to L3; withheld city tax is not a Delaware payment), the lump sum distribution
 * tax (PIT-STC, a typed amount), underpayment penalties (PIT-UND) and the return itself.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { bracketTax, creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumAveragingTax, lumpSumTotal } from './lump-sum-distribution.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';
import { otherFederalItemizedDeductions, sumOfOtherFederalItemizedDeductions } from './other-federal-itemized-deductions.js';
import { formRatio } from './residency.js';

const DOR = 'https://revenuefiles.delaware.gov';

/** Delaware filing status: 1 single, 2 joint, 3 married filing separate forms, 4 combined separate, 5 head of household. */
export type DeStatus = '1' | '2' | '3' | '4' | '5';

export interface DeYearRules extends StateYearRulesBase {
  /** PIT-RSA line 5f: SALT cap (separate and combined separate filers: half). */
  saltCap: number;
  provisional: string[];
}

// 30 Del. C. 1102 rate schedule as printed with the tax table (unchanged 2024-2026).
const BRACKETS = [
  { rate: 0.022, min: 2000, max: 5000 }, { rate: 0.039, min: 5000, max: 10000 }, { rate: 0.048, min: 10000, max: 20000 },
  { rate: 0.052, min: 20000, max: 25000 }, { rate: 0.0555, min: 25000, max: 60000 }, { rate: 0.066, min: 60000, max: Infinity },
];
const STD = { single: 3250, joint: 6500 }; // line 20a
const ADDITIONAL_STD = 2500; // line 21, per box, at most two boxes a person
const PERSONAL_CREDIT = 110; // lines 27a and 27b
const PENSION = { under60: 2000, military: 12500, over60: 12500 }; // line 6
const LINE11 = { single: 2000, joint: 4000, earnedSingle: 2500, earnedJoint: 5000, incomeSingle: 10000, incomeJoint: 20000 };
const EDU = { s529: 1000, s529Joint: 2000, agi: 100000, agiJoint: 200000, able: 5000, ableJoint: 10000 }; // line 8b
const CHILD_CARE = { rate: 0.5, max: 3000 }; // line 31 worksheet
const EITC = { refundable: 0.045, nonrefundable: 0.20 }; // PIT-RSS lines 14 and 15
const FIREFIGHTER = 1000; // line 29
const MILEAGE = 0.26; // line 15
const UNION_DUES_MAX = 500; // line 16

export const DE_RULES: Partial<Record<TaxYear, DeYearRules>> = {
  2024: {
    sources: [`${DOR}/2024/PIT_2024_Forms/PIT_Instructions/PIT-RES_TY24_2024-01_Instructions.pdf`, `${DOR}/2024/PIT_2024_Forms/PIT-RES_2024-01_PaperInteractive.pdf`,
      `${DOR}/2024/PIT_2024_Forms/PIT-RSA_2024-01_PaperInteractive.pdf`, `${DOR}/2024/PIT_2024_Forms/TY24_taxtable.pdf`],
    saltCap: 10000, // PIT-RSA line 5f: "$10,000 ($5,000 if married filing separately)"
    provisional: [],
  },
  2025: {
    sources: [`${DOR}/2025/PITForms_Instructions/Instructions/PIT-RES_Instructions_2025-01.pdf`, `${DOR}/2025/PITForms_Instructions/PIT-RES_2025-01_PaperInteractiveIPM.pdf`,
      `${DOR}/2025/PITForms_Instructions/PIT-RSA_2025-01_PaperInteractiveIPM.pdf`, `${DOR}/2025/TY25_taxtable.pdf`],
    saltCap: 40000, // "$40,000 ($20,000 if married filing separately)"; the federal phase-down applies over $500,000
    provisional: [],
  },
  2026: {
    sources: [`${DOR}/2025/PITForms_Instructions/Instructions/PIT-EST_Instructions_2026-01.pdf`, `${DOR}/2025/PITForms_Instructions/Instructions/PIT-RES_Instructions_2025-01.pdf`],
    saltCap: 40000,
    provisional: [
      'The 2026 PIT-RES and tax table are not published yet: the rates, standard deductions, pension exclusions and personal credits are from the 2026 PIT-EST instructions (unchanged); the tax table is figured by the 2025 table\'s rule, and the other amounts and line numbers are the 2025 ones.',
    ],
  },
};

/** Delaware status from the federal one; a married couple filing jointly may also choose status 4. */
export function deFilingStatus(status: FilingStatus): DeStatus {
  if (status === 'married_joint') return '2';
  if (status === 'married_separate') return '3';
  if (status === 'head_of_household') return '5';
  return '1';
}

/** Line 24: the tax table under $60,000 ($1,000 rows to $2,000 taxed 0, then $50 rows at the midpoint) or the schedule. */
/**
 * Form PIT-STC (30 Del. C. 1102(b)): 10 times the tax on one tenth of the total taxable amount, in the share of the ordinary
 * part. No minimum distribution allowance. Shared distributions are figured on the whole, then shared, as on Form 4972.
 */
export function deLumpSumTax(ctx: StateContext, recipient: Who): number {
  if (ctx.residency === 'nonresident') return 0;
  return lumpSumTotal(ctx, form => {
    if (!form.usesTenYearOption) return 0;
    const whole = form.distributions.reduce((sum, d) => sum + d.taxableAmount, 0) / form.shareOfDistribution;
    if (!(whole > 0)) return 0;
    const ordinaryShare = Math.max(0, 1 - form.capitalGain / form.shareOfDistribution / whole);
    const tax = lumpSumAveragingTax({ taxableAmount: Math.max(0, whole - form.deathBenefitExclusion), annuityValue: num(form.lines['11']), hasMinimumDistributionAllowance: false, taxOnEqualPart: deTax });
    return tax * ordinaryShare * form.shareOfDistribution;
  }, 'whole', recipient);
}

export function deTax(taxable: number): number {
  const x = Math.max(0, taxable);
  if (x >= 60000) return dollars(bracketTax(x, BRACKETS));
  if (x < 2000) return 0;
  const lo = Math.floor(x / 50) * 50;
  return dollars(bracketTax(lo + 25, BRACKETS));
}

/** Line 6: one pension exclusion per person. */
export function dePensionExclusion(age: number | null, pension: number, militaryPension: number, eligibleRetirementIncome: number): number {
  if (age !== null && age >= 60) return Math.min(PENSION.over60, Math.max(0, pension + militaryPension + eligibleRetirementIncome));
  if (militaryPension > 0) return Math.min(PENSION.military, militaryPension);
  return Math.min(PENSION.under60, Math.max(0, pension));
}

/** Age on December 31 of the year. */
function ageAt(dateOfBirth: string | undefined, year: number): number | null {
  if (!dateOfBirth) return null;
  const y = Number(dateOfBirth.slice(0, 4));
  return y ? year - y : null;
}

type Who = PersonRole;
interface PersonFacts {
  income: number; earned: number; usInt: number; muni: number; interest: number; dividends: number; capGain: number;
  pension: number; militaryPension: number; ira: number; ss: number; rrb: number; age: number | null; boxes: number; disabled: boolean;
}

const STATUS_LABEL: Record<DeStatus, string> = {
  '1': 'Single, divorced, widow(er)', '2': 'Joint', '3': 'Married filing separate forms', '4': 'Married filing combined separate', '5': 'Head of household',
};

/** One column of the return (column B, or column A for the spouse on status 4). */
interface Column {
  lines: Record<string, number>;
  itemized: boolean;
}

/**
 * `pitNon`: the full-year figures for PIT-NON column A (part-year residents, WP-M1). PIT-NON has no filing status 4
 * (its standard deduction table lists statuses 1, 2, 3 and 5), and since the tax is prorated the deduction that gives the
 * lower line 42 tax is the better one.
 */
function computeDe(ctx: StateContext, rules: DeYearRules, opts: { pitNon?: boolean } = {}): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const fedStatus = deFilingStatus(input.filingStatus);
  const marriedJoint = fedStatus === '2';
  const people: Who[] = marriedJoint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (o: unknown): Who => (marriedJoint && o === 'spouse' ? 'spouse' : 'taxpayer');
  const info = (who: Who) => (who === 'spouse' ? input.spouse : input.taxpayer) || {};
  const sources = input.otherIncome?.sources || [];
  const notes: string[] = [];
  const opt = panelRows(ctx, 'de-options')[0] || {};
  const tx = panelRows(ctx, 'de-credits')[0] || {};
  const retire = panelRows(ctx, 'de-retirement');
  const split = !!opt.splitJointAccounts && marriedJoint;

  // ---- Facts by person (line 1 worksheet: each spouse's own income; joint accounts split equally when marked).
  const zero = (): PersonFacts => ({ income: 0, earned: 0, usInt: 0, muni: 0, interest: 0, dividends: 0, capGain: 0, pension: 0, militaryPension: 0, ira: 0, ss: 0, rrb: 0, age: null, boxes: 0, disabled: false });
  const P: Record<Who, PersonFacts> = { taxpayer: zero(), spouse: zero() };
  const give = (who: Who, field: keyof PersonFacts, v: number) => {
    if (split) { (P.taxpayer[field] as number) += v / 2; (P.spouse[field] as number) += v / 2; } else (P[who][field] as number) += v;
  };
  people.forEach(who => {
    const pi = fed.personIncome?.[who];
    P[who].earned = Math.max(0, num(pi?.earnedIncome));
    P[who].income += pos(pi?.wages) + num(pi?.selfEmploymentProfit);
    P[who].age = ageAt(info(who).dateOfBirth, year);
    P[who].boxes = ((P[who].age ?? 0) >= 65 ? 1 : 0) + (info(who).blind ? 1 : 0);
    P[who].disabled = !!opt[who === 'spouse' ? 'spouseDisabled' : 'taxpayerDisabled'];
  });
  let capDist = 0;
  sources.forEach(s => {
    const who = ownerOf(s.owner);
    if (s.type === '1099-INT') {
      const us = Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
      give(who, 'usInt', us);
      give(who, 'interest', pos(s.amount));
      give(who, 'muni', Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium)));
    } else if (s.type === '1099-DIV') {
      give(who, 'dividends', pos(s.amount));
      give(who, 'muni', pos(s.exemptInterestDividends));
      capDist += pos(s.capitalGainDistributions);
      if (!split) P[who].capGain += pos(s.capitalGainDistributions);
    } else if (s.type === '1099-G' || s.type === 'W-2G' || s.type === '1099-MISC' || s.type === 'Other' || s.type === 'Schedule K-1') {
      P[who].income += num(s.amount);
    }
  });
  // Capital gain (Form 1040 line 7): distributions by owner, the rest (sales) to the taxpayer unless split.
  const line7 = num((fed.incomeLines || {})['7']);
  if (split) { P.taxpayer.capGain = line7 / 2; P.spouse.capGain = line7 / 2; } else P.taxpayer.capGain += line7 - capDist;
  people.forEach(who => { P[who].income += P[who].interest + P[who].usInt + P[who].dividends + P[who].capGain; });
  // 1099-R: pensions (line 5b), IRAs (4b), military; code 1 or an additional tax does not qualify for the exclusion.
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const who = ownerOf(d.owner);
    const taxable = pos(d.taxable);
    P[who].income += taxable;
    const row = retire.find(r => String(r.sourceId) === String(d.id));
    if (String(row?.kind || '') === 'rrb') { P[who].rrb += taxable; return; }
    if ((d.codes || []).includes('1') || d.additionalTax > 0) return;
    if (String(row?.kind || '') === 'military') P[who].militaryPension += taxable;
    else if (d.line === 'pension') P[who].pension += taxable;
    else P[who].ira += taxable;
  });
  // Social Security (line 8a): Form 1040 line 6b split by benefits.
  const ssDocs = sources.filter(s => s.type === 'SSA-1099');
  const ssAll = ssDocs.reduce((s, d) => s + Math.max(0, num(d.amount)), 0);
  const ss6b = pos(fed.socialSecurity?.taxable);
  people.forEach(who => {
    const mine = ssDocs.filter(d => ownerOf(d.owner) === who).reduce((s, d) => s + Math.max(0, num(d.amount)), 0);
    P[who].ss = ssAll > 0 ? ss6b * mine / ssAll : 0;
    P[who].income += P[who].ss;
  });
  const typedBySpouse = typedAmountsOfEachSpouse(ctx);
  people.forEach(who => { P[who].income += typedBySpouse.income[who] - typedBySpouse.adjustments[who]; });
  const agi = dollars(federalAdjustedGrossIncomeOnForm(fed));
  // Spouse's share of federal AGI for status 4 (PIT-RES line 1 worksheet): own income less own adjustments, and a share by
  // income of the adjustments that name no person.
  const totalIncome = P.taxpayer.income + P.spouse.income;
  const adjustments = Math.max(0, totalIncome - agi);
  const spouseAgi = marriedJoint && totalIncome > 0 ? dollars(P.spouse.income - adjustments * (P.spouse.income / totalIncome)) : 0;
  const agiOf: Record<Who, number> = { taxpayer: agi - spouseAgi, spouse: spouseAgi };

  // ---- Shared items.
  const mods = panelRows(ctx, 'de-modifications');
  const modBy = (kind: string, who?: Who) => dollars(mods.filter(r => String(r.kind) === kind && (!who || ownerOf(r.owner) === who)).reduce((s, r) => s + pos(r.amount), 0));
  const intFacts = panelRows(ctx, 'de-interest');
  const delawareBond = intFacts.reduce((s, r) => s + pos(r.delawareBondInterest), 0);
  const usOther = intFacts.reduce((s, r) => s + pos(r.usObligationOther), 0);
  const refundInAgi = dollars(pos((fed.schedule1Lines || {})['1']));
  const s529Rows = panelItems(ctx, 'de-529').reduce((acc, p) => acc.concat(p.rows || []), [] as Record<string, unknown>[]);
  const deposits = (kind: string, who?: Who) => s529Rows.filter(r => String(r.kind || '529') === kind && (!who || ownerOf(r.owner) === who)).reduce((s, r) => s + pos(r.amount), 0);
  // PIT-RSA (joint figures; prorated by income on status 4).
  const schA = fed.itemizedCalc.scheduleALines || {};
  const salesTax = !!input.itemizedDeductions?.salesTaxElection;
  const localTax = (input.w2s || []).reduce((s, w) => s + (w.states || []).reduce((t, st) => t + pos(st.localTaxWithheld), 0), 0);
  const RSA: Record<string, number> = {};
  RSA['1'] = dollars(pos(schA['1']));
  RSA['2'] = agi;
  RSA['3'] = dollars(Math.max(0, agi) * 0.075);
  RSA['4'] = Math.max(0, RSA['1'] - RSA['3']);
  RSA['5a'] = salesTax ? 0 : dollars(localTax + pos(tx.otherStateIncomeTaxNotCredited));
  RSA['5b'] = salesTax ? dollars(pos(schA['5a'])) : 0;
  RSA['5c'] = dollars(pos(schA['5b']));
  RSA['5d'] = dollars(pos(schA['5c']));
  RSA['5e'] = RSA['5a'] + RSA['5b'] + RSA['5c'] + RSA['5d'];
  const fedCap = pos(fed.itemizedCalc.saltCap) || rules.saltCap;
  RSA['5f'] = Math.min(RSA['5e'], fedStatus === '3' ? Math.min(fedCap, rules.saltCap / 2) : Math.min(fedCap, rules.saltCap));
  RSA['7'] = RSA['5f'];
  RSA['10'] = dollars(pos(schA['10']));
  RSA['14'] = dollars(pos(schA['14']));
  RSA['15'] = dollars(pos(schA['15']));
  // Line 16: "certain other itemized deductions, as permitted under federal law": all of federal line 16.
  RSA['16'] = dollars(pos(schA['16']) + sumOfOtherFederalItemizedDeductions(otherFederalItemizedDeductions(ctx)));
  RSA['17'] = RSA['4'] + RSA['7'] + RSA['10'] + RSA['14'] + RSA['15'] + RSA['16'];
  const extraItemized = dollars(pos(tx.foreignTaxPaid)) + dollars(pos(tx.charitableMiles) * MILEAGE) + Math.min(UNION_DUES_MAX, dollars(pos(tx.unionDues)));
  const crsAdjustment = dollars(pos(tx.crsAdjustment));

  // ---- One column. `whos` are the people the column is for; `share` prorates joint-only items (status 4).
  const column = (whos: Who[], colAgi: number, status: DeStatus, share: number, itemize: boolean): Column => {
    const L: Record<string, number> = {};
    const sum = (f: keyof PersonFacts) => whos.reduce((s, w) => s + (P[w][f] as number), 0);
    const all = whos.length === people.length;
    L['1'] = colAgi;
    L['2'] = dollars(Math.max(0, sum('muni') - (all ? delawareBond : delawareBond * share)));
    L['3'] = whos.reduce((s, w) => s + modBy('fiduciary_add', w), 0);
    L['4'] = L['1'] + L['2'] + L['3'];
    L['5'] = dollars(sum('usInt') + (all ? usOther : usOther * share));
    L['6'] = dollars(whos.reduce((s, w) => s + dePensionExclusion(P[w].age, P[w].pension, P[w].militaryPension,
      P[w].ira + P[w].interest + P[w].dividends + Math.max(0, P[w].capGain) + modBy('rental_income', w)), 0));
    L['7'] = dollars((all ? refundInAgi : refundInAgi * share)) + whos.reduce((s, w) => s + modBy('other_sub', w), 0);
    L['8a'] = dollars(sum('ss') + sum('rrb')) + whos.reduce((s, w) => s + modBy('higher_ed', w) + modBy('lump_sum', w), 0);
    const joint = status === '2';
    const s529Cap = joint ? (agi < EDU.agiJoint ? EDU.s529Joint : 0) : (colAgi < EDU.agi ? EDU.s529 : 0);
    const ableCap = joint ? EDU.ableJoint : EDU.able;
    const s529 = joint ? deposits('529') : whos.reduce((s, w) => s + deposits('529', w), 0);
    const able = joint ? deposits('able') : whos.reduce((s, w) => s + deposits('able', w), 0);
    L['8b'] = dollars(Math.min(s529Cap, s529) + Math.min(ableCap, able));
    L['9'] = L['5'] + L['6'] + L['7'] + L['8a'] + L['8b'];
    L['10'] = L['4'] - L['9'];
    // Line 11 worksheet.
    const qualifies = (w: Who) => (P[w].age ?? 0) >= 60 || P[w].disabled;
    if (joint) L['11'] = whos.every(qualifies) && sum('earned') < LINE11.earnedJoint && L['10'] <= LINE11.incomeJoint ? LINE11.joint : 0;
    else L['11'] = qualifies(whos[0]) && sum('earned') < LINE11.earnedSingle && L['10'] <= LINE11.incomeSingle ? LINE11.single : 0;
    L['12'] = L['10'] - L['11'];
    // Deductions.
    L['13'] = dollars(RSA['17'] * share);
    L['14-16'] = dollars(extraItemized * share);
    L['17'] = L['13'] + L['14-16'];
    L['18'] = dollars(crsAdjustment * share);
    L['19'] = Math.max(0, L['17'] - L['18']);
    const std = joint ? STD.joint : STD.single;
    L['21-boxes'] = itemize ? 0 : whos.reduce((s, w) => s + Math.min(2, P[w].boxes), 0);
    L['20'] = itemize ? L['19'] : std;
    L['21'] = L['21-boxes'] * ADDITIONAL_STD;
    L['22'] = L['20'] + L['21'];
    L['23'] = Math.max(0, L['12'] - L['22']);
    L['24'] = deTax(L['23']);
    L['25'] = whos.reduce((s, w) => s + modBy('lump_sum_tax', w), 0) || dollars(whos.reduce((s, w) => s + deLumpSumTax(ctx, w), 0));
    L['26'] = L['24'] + L['25'];
    return { lines: L, itemized: itemize };
  };

  // Personal credits, firefighter, dependents.
  const dependentFiler = !!input.taxpayer?.canBeClaimedAsDependent;
  const depCalc = fed.dependentsCalc;
  const dependents = depCalc.fromList ? depCalc.people.filter(p => p.dependent).length
    : pos(input.dependents?.childrenCount) + pos(input.dependents?.otherDependentsCount);
  const firefighters = (w: Who) => !!opt[w === 'spouse' ? 'spouseFirefighter' : 'taxpayerFirefighter'];

  /** Credits for a column, limited in form order to its line 26; EITC on Schedule II. */
  const finish = (col: Column, whos: Who[], depCount: number, cc: number, osc: number, eitc: boolean) => {
    const L = col.lines;
    L['27a'] = dependentFiler ? 0 : (whos.length + depCount) * PERSONAL_CREDIT;
    L['27b'] = whos.filter(w => (P[w].age ?? 0) >= 60).length * PERSONAL_CREDIT;
    L['28'] = osc;
    L['29'] = whos.filter(firefighters).length * FIREFIGHTER;
    L['30'] = whos.includes('taxpayer') ? dollars(pos(tx.otherCredits)) : 0;
    L['31'] = cc;
    let left = L['26'];
    ['27a', '27b', '28', '29', '30', '31'].forEach(k => { L[`${k}-allowed`] = Math.min(left, L[k]); left -= L[`${k}-allowed`]; });
    L['32'] = Math.min(L['26'], L['27a'] + L['27b'] + L['28'] + L['29'] + L['30'] + L['31']);
    L['33'] = Math.max(0, L['26'] - L['32']);
    L['RSS-12'] = L['33'];
    L['RSS-13'] = eitc ? dollars(pos(fed.creditsCalc.eitc)) : 0;
    L['RSS-14'] = dollars(L['RSS-13'] * EITC.refundable);
    L['RSS-15'] = dollars(L['RSS-13'] * EITC.nonrefundable);
    if (L['RSS-13'] > 0 && L['RSS-14'] >= L['RSS-12']) { L['RSS-16'] = L['RSS-14']; L['RSS-17'] = 0; } else { L['RSS-16'] = 0; L['RSS-17'] = Math.min(L['RSS-12'], L['RSS-15']); }
    L['34'] = L['RSS-16'] + L['RSS-17'];
    L['34-refundable'] = L['RSS-16'] > 0 ? 1 : 0;
  };

  // Line 28: the Line 28 Worksheet per state, for a resident only (PIT-NON, which uses this computation as its base,
  // takes its own line 45). On status 4 the credit goes in column B (see the note).
  const oscOf = new Map<Column, OtherStateCreditResult>();
  const lineOsc = (col: Column): number => {
    if (ctx.residency !== 'resident' || opts.pitNon) return 0;
    const r = deOtherStateCredit(ctx, rules, { tax: col.lines['24'], income: Math.max(0, col.lines['12']) });
    oscOf.set(col, r);
    Object.assign(col.lines, r.lines);
    return Math.min(col.lines['24'], dollars(r.total));
  };
  const ccFederal = dollars(pos((fed.creditsCalc.form2441 || {})['11']));
  const ccCredit = Math.min(CHILD_CARE.max, dollars(ccFederal * CHILD_CARE.rate));
  const itemChoice = String(opt.deduction || 'auto');

  // ---- Status 2 (or 1, 3, 5): one column.
  const buildSingle = (status: DeStatus, itemize: boolean): Column => {
    const col = column(people, agi, status, 1, itemize);
    finish(col, people, dependents, ccCredit, lineOsc(col), true);
    return col;
  };
  const pickItemize = (build: (itemize: boolean) => Column[]) => {
    if (itemChoice === 'itemized') return build(true);
    if (itemChoice === 'standard') return build(false);
    const a = build(false); const b = build(true);
    const tax = (cols: Column[]) => cols.reduce((s, c) => s + (opts.pitNon ? c.lines['24'] - c.lines['30'] : c.lines['33'] - (c.lines['34-refundable'] ? c.lines['34'] : 0)), 0);
    return tax(b) < tax(a) ? b : a;
  };
  // ---- Status 4: two columns, deductions prorated by income, dependents with the taxpayer, the child care credit
  // against the lower taxable income and the EITC against the higher.
  const buildCombined = (itemize: boolean): Column[] => {
    const shareSp = agi > 0 ? Math.min(1, Math.max(0, spouseAgi / agi)) : 0.5;
    const b = column(['taxpayer'], agiOf.taxpayer, '4', 1 - shareSp, itemize);
    const a = column(['spouse'], agiOf.spouse, '4', shareSp, itemize);
    const bHigher = b.lines['23'] >= a.lines['23'];
    finish(b, ['taxpayer'], dependents, bHigher ? 0 : ccCredit, lineOsc(b), bHigher);
    finish(a, ['spouse'], 0, bHigher ? ccCredit : 0, 0, !bHigher);
    return [b, a];
  };
  const netTax = (cols: Column[]) => cols.reduce((s, c) => s + c.lines['33'] - c.lines['34'], 0);

  let status: DeStatus = fedStatus;
  let cols: Column[] = pickItemize(itemize => [buildSingle(fedStatus, itemize)]);
  if (marriedJoint && !opts.pitNon) {
    const choice = String(opt.marriedStatus || 'auto');
    const combined = choice === 'joint' ? null : pickItemize(buildCombined);
    if (combined && (choice === 'combined' || netTax(combined) < netTax(cols))) { cols = combined; status = '4'; }
    if (choice !== 'joint' && P.spouse.income) notes.push(...noteForTypedAmountsWithoutPerson(typedBySpouse, 'counted as yours, and a loss divided in proportion to income, when Delaware compares filing separately on one return (filing status 4)', 'divided in proportion to income when Delaware compares filing separately on one return (filing status 4)'));
    if (status === '4') notes.push('Married filing combined separate (filing status 4) gives the lower Delaware tax: each spouse\'s income, deductions and credits are figured in their own column (column A is the spouse).');
  }
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('A qualifying surviving spouse files as filing status 1 (single, divorced, widow(er)) in Delaware.');
  const osc = oscOf.get(cols[0]);
  if (osc) notes.push(...osc.notes);
  if (status === '4' && osc && osc.credited.length) notes.push('Filing status 4: the credit for taxes paid to other states is in column B (you). Enter it in the column of the spouse who worked in or was taxed by the other state, with that spouse\'s line 12 and line 24 on the worksheet.');
  if (status === '4' && !split) notes.push('Interest, dividends and capital gains are assigned to the spouse who owns each form, and capital gains from sales to you; mark joint accounts in the Delaware options to split them equally (line 1 worksheet).');

  // ---- Lines: column B plain, column A prefixed "A-".
  const lines: Record<string, number> = {};
  const [colB, colA] = cols;
  Object.entries(colB.lines).forEach(([k, v]) => { lines[k] = v; });
  if (colA) Object.entries(colA.lines).forEach(([k, v]) => { lines[`A-${k}`] = v; });
  Object.entries(RSA).forEach(([k, v]) => { lines[`RSA-${k}`] = v; });
  const total = (k: string) => cols.reduce((s, c) => s + (c.lines[k] || 0), 0);

  // ---- Payments.
  const wh = stateWithholding(ctx);
  lines['35'] = dollars(wh.amount);
  const paid = paymentsFromPanel(ctx, { estimated: '36', priorYearOverpayment: '36', extension: '36' });
  lines['36'] = dollars(paid.reduce((s, p) => s + p.amount, 0));
  lines['37'] = dollars(pos(tx.sCorpPayments));
  lines['38'] = dollars(pos(tx.refundableBusinessCredits));
  lines['39'] = dollars(pos(tx.capitalGainsPayments));
  lines['40'] = lines['35'] + lines['36'] + lines['37'] + lines['38'] + lines['39'];
  const eitcTotal = total('34');
  const eitcRefundable = cols.some(c => c.lines['34-refundable'] === 1);
  const tax33 = total('33');
  lines['T-33'] = tax33;
  lines['41'] = Math.max(0, tax33 - lines['40'] - eitcTotal);
  lines['42'] = Math.max(0, lines['40'] + eitcTotal - tax33);
  lines['43'] = dollars(pos(tx.contributions));
  let left = Math.max(0, lines['42'] - lines['43']);
  lines['44'] = Math.min(left, dollars(pos(tx.applyToNextYear)));
  left -= lines['44'];
  lines['46'] = Math.max(0, lines['41'] + lines['43'] - lines['42']);
  lines['47'] = left;

  // ---- Notes.
  const threshold = { under60: marriedJoint ? 15450 : 9400 };
  if (agi < threshold.under60 && lines['35'] === 0 && eitcTotal === 0) notes.push('A full-year resident files when individual Delaware AGI is over the filing threshold for age and status (2025: $9,400 single under 60, $15,450 joint); file anyway to claim a refund or the earned income credit.');
  if (lines['41'] > 800) notes.push('A balance due over $800 may mean an estimated tax penalty (Form PIT-UND), not figured here.');
  if (localTax > 0) notes.push('Wilmington earned income tax withheld (W-2 box 19) is not a Delaware income tax payment; it is shown as local tax, not figured yet.');
  rules.provisional.forEach(n => notes.push(n));

  // Nonrefundable credits are passed limited per column, so the engine's limit against the total does not bind.
  const allowed = (k: string) => cols.reduce((s, c) => s + (c.lines[`${k}-allowed`] || 0), 0);
  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('personal', '27a', 'Personal credits ($110 each)', allowed('27a') + allowed('27b')),
    nonref('other_states', '28', 'Other state tax credit (Line 28 Worksheet)', allowed('28')),
    nonref('volunteer_firefighter', '29', 'Volunteer firefighter credit', allowed('29')),
    nonref('other_credits', '30', 'Other nonrefundable credits (PIT-CRS)', allowed('30')),
    nonref('child_care', '31', 'Child care credit (50% of federal)', allowed('31')),
    eitcRefundable ? { id: 'eitc', line: '34', label: 'Earned income tax credit (refundable, 4.5% of federal)', amount: eitcTotal, refundable: true }
      : nonref('eitc', '34', 'Earned income tax credit (nonrefundable, 20% of federal)', eitcTotal),
    { id: 'refundable_business', line: '38', label: 'Refundable business credits', amount: lines['38'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['35'] > 0) payments.push({ id: 'withholding', line: '35', label: 'Delaware tax withheld', amount: lines['35'], sourceIds: wh.sourceIds });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  if (lines['37'] > 0) payments.push({ id: 's_corp', line: '37', label: 'S corporation payments', amount: lines['37'] });
  if (lines['39'] > 0) payments.push({ id: 'capital_gains', line: '39', label: 'Capital gains tax payments (REW-EST)', amount: lines['39'] });
  const otherTaxes: StateLine[] = lines['43'] > 0 ? [{ line: '43', label: 'Contributions to special funds', amount: lines['43'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: line.startsWith('T-') ? lines[line] : total(line) });
  const steps: StateLine[] = [
    step('1', 'Federal AGI'), step('4', 'Total with additions'), step('9', 'Subtractions'), step('11', 'Exclusion for persons 60 or over or disabled'),
    step('12', 'Delaware adjusted gross income'), step('22', 'Total deductions'), step('23', 'Taxable income'), step('24', 'Tax'),
    step('32', 'Nonrefundable credits'), step('T-33', 'Balance'), step('34', 'Earned income tax credit'), step('40', 'Payments and refundable credits'),
  ];
  steps.push({ line: '41', label: 'Balance due', amount: lines['41'] }, { line: '47', label: 'Net refund', amount: lines['47'] });

  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'PIT-RES line 1: federal AGI', amount: agi },
    stateIncome: total('12'),
    deductions: total('22'),
    exemptions: 0,
    taxableIncome: total('23'),
    taxBeforeCredits: total('26'),
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
    creditedStates: osc?.credited,
    // What another state's credit reads: Delaware AGI and the balance after nonrefundable credits (line 33, all columns).
    creditBase: { income: total('12'), tax: tax33 },
    localTax: localTax > 0 ? { liability: localTax, withheld: localTax, label: 'Wilmington earned income tax (copied from W-2 box 19; city returns are WP-L1 to L3)' } : undefined,
  };
}

/**
 * The credit for taxes paid to another state, one worksheet per state (lines prefixed `<form line>W-<state>-`).
 * Resident, PIT-RES Line 28 Worksheet (`28W-`): line 1 the adjusted gross income from the other state return (that
 * return's income); line 2 = `home.income` (Delaware AGI, line 12); line 3 = 1 / 2 (100% when line 1 is not less than
 * line 2); line 4 = `home.tax` (line 24); line 5 = 3 x 4; line 6 the other state's tax net of credits; line 7 the
 * smaller of 5 and 6. Part-year resident, PIT-NON Line 45 Worksheet (`45W-`): line 1 the other state's AGI, line 2 =
 * `home.income` (line 38), line 3 the income from the other state while a Delaware resident, line 4 the total income
 * from the other state, line 5 = `home.tax` (line 43), line 6 the other state's tax net of credits, line 7 = 1 / 2,
 * line 8 = 7 x 5, line 9 = 3 / 4, line 10 = 9 x 6, line 11 the lesser of 5, 8 and 10. Nonresidents get none ("Part-year
 * Residents Only"). Neither worksheet says how to round its ratios: four places, as PIT-NON rounds its proration decimal
 * and the alimony decimal. The total is limited to the Delaware tax (`home.tax`).
 */
function deOtherStateCredit(ctx: StateContext, _rules: DeYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const ratio = (n: number, d: number) => (n <= 0 ? 0 : d <= 0 || n >= d ? 1 : Math.round((n / d) * 10000 + 1e-9) / 10000);
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const otherAgi = Math.max(0, dollars(base.income));
    const otherTax = Math.max(0, dollars(base.tax));
    let allowed: number;
    let share: number;
    if (!py) {
      const k = `28W-${r.state}-`;
      const r3 = ratio(otherAgi, home.income);
      share = dollars(home.tax * r3);
      allowed = Math.min(share, otherTax);
      Object.assign(out.lines, { [`${k}1`]: otherAgi, [`${k}2`]: home.income, [`${k}3-x10000`]: Math.round(r3 * 10000), [`${k}4`]: home.tax, [`${k}5`]: share, [`${k}6`]: otherTax, [`${k}7`]: allowed });
    } else {
      const k = `45W-${r.state}-`;
      const whileResident = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), otherAgi));
      if (whileResident <= 0) return;
      const r7 = ratio(otherAgi, home.income);
      share = dollars(r7 * home.tax);
      const r9 = ratio(whileResident, otherAgi);
      const l10 = dollars(r9 * otherTax);
      allowed = Math.min(home.tax, share, l10);
      Object.assign(out.lines, { [`${k}1`]: otherAgi, [`${k}2`]: home.income, [`${k}3`]: whileResident, [`${k}4`]: otherAgi, [`${k}5`]: home.tax, [`${k}6`]: otherTax, [`${k}7-x10000`]: Math.round(r7 * 10000), [`${k}8`]: share, [`${k}9-x10000`]: Math.round(r9 * 10000), [`${k}10`]: l10, [`${k}11`]: allowed });
    }
    if (otherAgi <= 0) return;
    allowed = Math.max(0, allowed);
    out.credited.push({ fromState: r.state, sourceTaxPaid: otherTax, homeAttributableTax: share, creditAllowed: allowed });
    out.total += allowed;
  });
  out.total = Math.min(out.total, home.tax);
  if (out.credited.length) out.notes.push(`Credit for taxes paid to other states (${py ? 'PIT-NON line 45' : 'PIT-RES line 28'} worksheet): the other state's adjusted gross income and its tax net of credits are that state's return as this app figures it (not your W-2 withholding); city wage and county taxes do not count. Attach a signed copy of each other state's return${out.credited.length > 1 ? ', and list the states on Schedule I from the highest credit to the lowest' : ''}.`);
  return out;
}

const PANELS: StatePanelDef[] = [
  {
    key: 'de-options', section: 'adjustments', title: 'Delaware filing options and facts',
    officialTitle: 'PIT-RES filing status 2 or 4; lines 11, 20, 29',
    shortExplanation: 'A married couple filing jointly may file Delaware status 4 (combined separate): each spouse is taxed on their own income in a column of the same form, which usually lowers the tax when both have income. The lower one is chosen unless you pick.',
    ratingKey: 'credits-age-blind', size: 'lg',
    fields: [
      { key: 'marriedStatus', label: 'Married filing jointly: Delaware status', kind: 'select', options: [['auto', 'The lower tax'], ['joint', 'Status 2: joint'], ['combined', 'Status 4: combined separate']] },
      { key: 'deduction', label: 'Deduction', kind: 'select', options: [['auto', 'The better one'], ['standard', 'Standard deduction'], ['itemized', 'Delaware itemized deductions (PIT-RSA)']] },
      { key: 'splitJointAccounts', label: 'Interest, dividends and capital gains are from accounts held jointly (split equally between spouses)', kind: 'check' },
      { key: 'taxpayerDisabled', label: 'You are totally and permanently disabled (line 11)', kind: 'check' },
      { key: 'spouseDisabled', label: 'Your spouse is totally and permanently disabled (line 11)', kind: 'check' },
      { key: 'taxpayerFirefighter', label: 'You are an active Delaware volunteer firefighter, auxiliary or rescue squad member (line 29)', kind: 'check' },
      { key: 'spouseFirefighter', label: 'Your spouse is an active Delaware volunteer firefighter, auxiliary or rescue squad member', kind: 'check' },
    ],
  },
  {
    key: 'de-retirement', section: 'adjustments', title: 'Delaware pension exclusion (line 6)',
    officialTitle: 'PIT-RES line 6',
    shortExplanation: 'Each person excludes pensions up to $2,000 under 60 (a U.S. military pension up to $12,500), or pensions plus interest, dividends, capital gains, rents and IRA income up to $12,500 at 60 or over. Social Security and Railroad Retirement are not taxed (line 8a). Mark a military pension here.',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Delaware treatment', kind: 'select', options: [['auto', 'By the form (pension or IRA)'], ['military', 'United States military pension'], ['rrb', 'Railroad Retirement Board benefit (Tier II, not taxed: line 8a)']] },
    ],
  },
  {
    key: 'de-interest', section: 'adjustments', title: 'Delaware interest facts (lines 2 and 5)',
    officialTitle: 'PIT-RES lines 2 and 5',
    shortExplanation: 'Other states\' bond interest (1099-INT box 8, 1099-DIV box 12) is added and U.S. obligation interest (1099-INT box 3) is subtracted for you.',
    ratingKey: 'income-1099-misc', size: 'sm', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'delawareBondInterest', label: 'Part of box 8 / box 12 interest from Delaware bonds', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest in federal AGI (fund dividends from Treasuries)', kind: 'money' },
    ],
  },
  {
    key: 'de-529', section: 'adjustments', title: 'Delaware 529 and ABLE contributions (line 8b)',
    officialTitle: 'PIT-RES line 8b',
    shortExplanation: 'Contributions to a Delaware-sponsored 529 plan up to $1,000 (federal AGI under $100,000) or $2,000 joint (under $200,000), and to an ABLE account up to $5,000 ($10,000 joint).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add contribution',
    fields: [
      { key: 'kind', label: 'Account', kind: 'select', options: [['529', 'Delaware-sponsored 529 plan (not for K-12 tuition)'], ['able', 'ABLE account']] },
      { key: 'owner', label: 'Contributed by', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'de-modifications', section: 'adjustments', title: 'Other Delaware modifications',
    officialTitle: 'PIT-RES lines 3, 6, 7, 8a, 25',
    shortExplanation: 'Fiduciary adjustments and oil depletion (line 3), work opportunity credit wages and Delaware NOL carryovers (line 7), higher education distributions and lump sums taxed on PIT-STC (line 8a), net rental income counted as eligible retirement income (line 6), and the PIT-STC tax (line 25).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add modification',
    fields: [
      { key: 'kind', label: 'Item', kind: 'select', options: [['fiduciary_add', 'Line 3: fiduciary adjustment / oil depletion (addition)'], ['other_sub', 'Line 7: fiduciary adjustment, work opportunity credit wages, NOL carryover (subtraction)'],
        ['higher_ed', 'Line 8a: retirement plan distributions used for higher education'], ['lump_sum', 'Line 8a: lump sum distribution taxed on PIT-STC'],
        ['rental_income', 'Line 6: net rental income (eligible retirement income, 60 or over)'], ['lump_sum_tax', 'Line 25: tax on lump sum distribution (PIT-STC)']] },
      { key: 'owner', label: 'Whose', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'de-credits', section: 'credits', title: 'Delaware itemized items, credits and payments',
    officialTitle: 'PIT-RES lines 14-18, 30, 37-39, 43-44; PIT-RSA line 5a',
    shortExplanation: 'Personal credits, the child care credit and the earned income credit are figured for you. Enter Delaware itemized additions, PIT-CRS credits, S corporation and capital gains payments, contributions and how to use an overpayment.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'otherStateIncomeTaxNotCredited', label: 'PIT-RSA 5a: other states\' income tax paid and not claimed as a credit', kind: 'money' },
      { key: 'foreignTaxPaid', label: 'Line 14: foreign taxes paid (federal foreign tax credit filers)', kind: 'money' },
      { key: 'charitableMiles', label: 'Line 15: miles driven for charity', kind: 'number' },
      { key: 'unionDues', label: 'Line 16: labor union dues paid', kind: 'money' },
      { key: 'crsAdjustment', label: 'Line 18: PIT-CRS land / historic credit charitable deduction', kind: 'money' },
      { key: 'otherCredits', label: 'Line 30: other nonrefundable credits (PIT-CRS)', kind: 'money' },
      { key: 'sCorpPayments', label: 'Line 37: S corporation payments', kind: 'money' },
      { key: 'refundableBusinessCredits', label: 'Line 38: refundable business credits', kind: 'money' },
      { key: 'capitalGainsPayments', label: 'Line 39: capital gains tax payments (REW-EST)', kind: 'money' },
      { key: 'contributions', label: 'Line 43: contributions to special funds (PIT-RSS)', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 44: overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
  { ...paymentsPanel('DE'), title: 'Delaware estimated and other payments', officialTitle: 'PIT-RES line 36' },
];

/**
 * WP-M1: Form PIT-NON for a part-year resident (method 'income_ratio'), read 2026-12-03 in the 2024 and 2025 PIT-NON
 * instructions (Who Must File 2, Column A and Column B, lines 1-30b, the line 23 pension exclusion example, lines 39-48)
 * and the 2024 and 2025 Forms PIT-NON (same line numbers). Column A is the federal return as a full-year resident; column
 * B is Delaware-source income plus all income of the Delaware resident period; the tax on column A's taxable income and
 * the personal credits are multiplied by the proration decimal (line 30a / line 30b, four places, 0 to 1). The volunteer
 * firefighter, child care and earned income credits "cannot be taken on the non-resident return".
 *
 * WP-M2: the same form for a nonresident (column B is the Delaware-source income only: the residency split with nothing
 * received as a resident; "Non-Residents - File a tax return if you have any gross income during the tax year from
 * sources in Delaware"), and line 45, the Line 45 Worksheet, for a part-year resident (`deOtherStateCredit`).
 */
function computeDePartYear(ctx: StateContext, rules: DeYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const full = computeDe(ctx, rules, { pitNon: true });
  const F = full.lines;
  const fed = ctx.federal;
  const notes: string[] = full.notes.filter(n => !/full-year resident files|combined separate|PIT-UND/.test(n));
  const L: Record<string, number> = {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };

  // ---- Section A, lines 1-17. Column B: Delaware-source income and all income of the resident period. Interest,
  // dividends, alimony, IRA distributions, pensions, unemployment and Social Security are Delaware's "only for the period
  // in which you were a resident" (the `resident` part); wages, business, gains, rents, farm and other income also count
  // when Delaware-source in the nonresident period (the `state` part).
  const incomeMap: [string, string[], 'state' | 'resident'][] = [
    ['1', ['1z'], 'state'], ['2', ['2b'], 'resident'], ['3', ['3b'], 'resident'], ['4', ['s1-1'], 'state'], ['5', ['s1-2a'], 'resident'],
    ['6', ['s1-3'], 'state'], ['7a', ['7'], 'state'], ['7b', ['s1-4'], 'state'], ['8', ['4b'], 'resident'], ['9', ['5b'], 'resident'],
    ['10', ['s1-5'], 'state'], ['11', ['s1-6'], 'state'], ['12', ['s1-7'], 'resident'], ['13', ['6b'], 'resident'], ['14', ['s1-8a', 's1-8b', 's1-8p', 's1-8z'], 'state'],
  ];
  incomeMap.forEach(([line, keys, part]) => {
    L[`A-${line}`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    L[`B-${line}`] = dollars(keys.reduce((t, k) => t + col(k)[part], 0));
  });
  L['A-15'] = incomeMap.reduce((t, [line]) => t + L[`A-${line}`], 0);
  L['B-15'] = incomeMap.reduce((t, [line]) => t + L[`B-${line}`], 0);
  // Line 16: column A the federal adjustments (so that line 17 is federal AGI); column B the adjustments related to
  // Delaware-source income (the residency split of the adjustments item).
  L['A-16'] = L['A-15'] - F['1'];
  L['A-17'] = F['1'];
  L['B-16'] = dollars(col('adj').state);
  L['B-17'] = L['B-15'] - L['B-16'];

  // ---- Sections B and C. Column A: the full-year figures (PIT-RES lines 2-11). Column B: "The ratio used in reporting
  // income on Lines 1 through 14 is used in determining the ratio of modifications for Lines 18 through 26": each
  // modification follows the income line it comes from; the others (and line 29, for which the instructions give no
  // column B rule) take line 15's ratio.
  const r15 = L['A-15'] > 0 ? Math.min(1, Math.max(0, L['B-15'] / L['A-15'])) : py.dayShare;
  const share = (part: 'state' | 'resident', ...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f > 0 ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k)[part], 0) / f)) : r15;
  };
  const refundA = dollars(pos((fed.schedule1Lines || {})['1']));
  L['A-18'] = F['2']; L['B-18'] = dollars(F['2'] * share('resident', '2b', '3b'));
  L['A-19'] = F['3']; L['B-19'] = dollars(F['3'] * share('state', 's1-5'));
  L['A-20'] = L['A-18'] + L['A-19']; L['B-20'] = L['B-18'] + L['B-19'];
  L['A-21'] = L['A-17'] + L['A-20']; L['B-21'] = L['B-17'] + L['B-20'];
  L['A-22'] = F['5']; L['B-22'] = dollars(F['5'] * share('resident', '2b'));
  // Line 23, column B: "the ratio of pension and eligible retirement income reported in Column B, divided by the pension
  // and eligible retirement income reported in Column A" (four places, as in the example .6557) times the exclusion.
  // Eligible retirement income counts only for a person 60 or over.
  const sixty = full.lines['27b'] > 0;
  const pensionKeys = sixty ? ['5b', '4b', '2b', '3b', '7'] : ['5b'];
  const pensionA = pensionKeys.reduce((t, k) => t + Math.max(0, col(k).federal), 0);
  const pensionB = pensionKeys.reduce((t, k) => t + Math.max(0, k === '7' ? col(k).state : col(k).resident), 0);
  L['23-x10000'] = Math.round(formRatio(pensionB, pensionA, 4) * 10000);
  L['A-23'] = F['6']; L['B-23'] = dollars(F['6'] * L['23-x10000'] / 10000);
  L['A-24'] = Math.min(F['7'], refundA); L['B-24'] = dollars(L['A-24'] * share('state', 's1-1'));
  L['A-25'] = F['7'] - L['A-24']; L['B-25'] = dollars(L['A-25'] * r15);
  L['A-26a'] = F['8a']; L['B-26a'] = dollars(F['8a'] * share('resident', '6b'));
  L['A-26b'] = F['8b']; L['B-26b'] = dollars(F['8b'] * r15);
  L['A-27'] = L['A-22'] + L['A-23'] + L['A-24'] + L['A-25'] + L['A-26a'] + L['A-26b'];
  L['B-27'] = L['B-22'] + L['B-23'] + L['B-24'] + L['B-25'] + L['B-26a'] + L['B-26b'];
  L['A-28'] = L['A-21'] - L['A-27']; L['B-28'] = L['B-21'] - L['B-27'];
  L['A-29'] = F['11']; L['B-29'] = dollars(F['11'] * r15);
  L['30a'] = L['B-28'] - L['B-29'];
  L['30b'] = L['A-28'] - L['A-29'];

  // ---- Sections D and E: deductions and tax on column A, then the proration decimal.
  L['31'] = F['13']; L['32-34'] = F['14-16']; L['35'] = F['17']; L['36'] = F['18']; L['37'] = F['19'];
  L['38'] = L['30b'];
  L['39'] = F['20']; L['40'] = F['21']; L['41'] = F['22'];
  L['42'] = Math.max(0, L['38'] - L['41']);
  L['43-tax'] = deTax(L['42']);
  const ratio = formRatio(L['30a'], L['30b'], 4);
  L['43-x10000'] = Math.round(ratio * 10000);
  L['43'] = dollars(L['43-tax'] * ratio);
  L['44a'] = dollars(F['27a'] * ratio);
  L['44b'] = dollars(F['27b'] * ratio);
  // Line 45: the Line 45 Worksheet (part-year residents only), limited to the tax left after the personal credits.
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] }
    : deOtherStateCredit(ctx, rules, { tax: L['43'], income: Math.max(0, L['38']) });
  Object.assign(L, osc.lines);
  L['45'] = Math.min(Math.max(0, L['43'] - L['44a'] - L['44b']), dollars(osc.total));
  L['46'] = F['30'];
  L['47'] = L['44a'] + L['44b'] + L['45'] + L['46'];
  L['48'] = Math.max(0, L['43'] - L['47']);
  L['49'] = F['35']; L['50'] = F['36']; L['51'] = F['37']; L['52'] = F['38']; L['53'] = F['39'];
  L['54'] = L['49'] + L['50'] + L['51'] + L['52'] + L['53'];
  L['55'] = Math.max(0, L['48'] - L['54']);
  L['56'] = Math.max(0, L['54'] - L['48']);
  L['57'] = F['43'];
  let left = Math.max(0, L['56'] - L['57']);
  L['58'] = Math.min(left, F['44']);
  left -= L['58'];
  L['60'] = Math.max(0, L['55'] + L['57'] - L['56']);
  L['61'] = left;

  // ---- Notes.
  notes.push(nr
    ? `Nonresident: Form PIT-NON. Column B holds your Delaware-source income; the tax on all your income is multiplied by the proration decimal ${ratio.toFixed(4)}.`
    : `Part-year Delaware resident (${py.label}): Form PIT-NON. Column B holds the income of your Delaware resident period and Delaware-source income of the rest of the year; the tax on all your income is multiplied by the proration decimal ${ratio.toFixed(4)}.`);
  if (nr) notes.push('Line 1, column B is the wages reported as Delaware income on your W-2 (box 16). Wages for services your Delaware employer required you to perform outside Delaware may be excluded on Form PIT-SCW (not figured here; enter the Delaware wages it gives on the W-2 state line). Working from home does not qualify for that exclusion.');
  notes.push(...osc.notes);
  if (!nr && py.items.some(i => i.parts.some(p => p.how === 'days'))) notes.push('Delaware taxes the income you received while a Delaware resident ("Part-year residents must first allocate their income by date"); only income earned evenly over the year is allocated by the share of the year. Income not assigned to a residency period is split by days of residence here: assign each item to the period in which you received it.');
  if (F['25'] > 0) notes.push('The PIT-STC tax on a lump sum distribution (PIT-RES line 25) has no line on PIT-NON and is not included.');
  if (F['29'] + F['31'] + (full.credits.find(c => c.id === 'eitc')?.amount || 0) > 0) notes.push('The volunteer firefighter, child care and earned income tax credits cannot be taken on the non-resident return (PIT-NON).');
  if (nr && ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) notes.push('Line 45, the other state tax credit, is for part-year residents only: a nonresident claims credit for Delaware tax on the home state\'s return.');
  if (L['B-26b'] > 0 || L['B-25'] > 0 || L['B-29'] > 0) notes.push('Lines 25, 26b and 29, column B, are prorated by line 15\'s ratio of Delaware income to total income; use the amounts of your Delaware period if you know them.');
  // A part-year resident "may elect to file either a resident or non-resident return ... File only the return which is
  // more advantageous for you." PIT-RES taxes all income with the credit for other states' tax, which this comparison does
  // not figure, so it is compared only when no other state taxed the income. A nonresident has no such choice.
  if (!nr && !ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) {
    const res = computeDe(ctx, rules);
    const resNet = num(res.lines['T-33']) - (res.credits.find(c => c.id === 'eitc' && c.refundable)?.amount || 0) - num(res.lines['38']);
    const nonNet = L['48'] - L['52'];
    if (resNet < nonNet) notes.push(`A part-year resident may file Form PIT-RES as a resident instead of PIT-NON. Here PIT-RES would give a lower Delaware tax ($${Math.round(resNet).toLocaleString('en-US')} against $${nonNet.toLocaleString('en-US')} before payments); file the more advantageous return.`);
  }

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('personal', '44a', 'Personal credits ($110 each, prorated)', L['44a'] + L['44b']),
    nonref('other_states', '45', 'Other state tax credit (Line 45 Worksheet)', L['45']),
    nonref('other_credits', '46', 'Other nonrefundable credits (PIT-CRS)', L['46']),
    { id: 'refundable_business', line: '52', label: 'Refundable business credits', amount: L['52'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = full.payments.map(p => ({ ...p, line: p.id === 'withholding' ? '49' : p.id === 's_corp' ? '51' : p.id === 'capital_gains' ? '53' : '50' }));
  const otherTaxes: StateLine[] = L['57'] > 0 ? [{ line: '57', label: 'Contributions to special funds', amount: L['57'] }] : [];
  const step = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  const steps: StateLine[] = [
    step('A-17', 'Federal adjusted gross income (column A)'), step('B-17', 'Delaware income (column B)'), step('30b', 'Delaware adjusted gross income (column A)'),
    step('30a', 'Modified Delaware source income (column B)'), step('41', 'Total deductions'), step('42', 'Taxable income'), step('43-tax', 'Tax on all income'),
    step('43', 'Prorated tax liability'), step('45', 'Other state tax credit'), step('47', 'Nonrefundable credits'), step('48', 'Balance'), step('54', 'Payments and refundable credits'),
    step('55', 'Balance due'), step('61', 'Net refund'),
  ];
  Object.entries(full.lines).filter(([k]) => k.startsWith('RSA-')).forEach(([k, v]) => { L[k] = v; });
  return {
    filingStatus: full.filingStatus,
    filingStatusLabel: full.filingStatusLabel,
    startingPoint: { label: 'PIT-NON line 17, column A: federal AGI', amount: L['A-17'] },
    stateIncome: L['30a'],
    deductions: L['41'],
    exemptions: 0,
    taxableIncome: L['42'],
    taxBeforeCredits: L['43'],
    credits,
    otherTaxes,
    payments,
    lines: L,
    steps,
    notes,
    creditedStates: osc.credited,
    // What another state's credit reads: the modified Delaware source income (line 30a) and the balance (line 48).
    creditBase: { income: L['30a'], tax: L['48'] },
    localTax: full.localTax,
  };
}

/** The old table's deduction for the pre-M2 nonresident approximation. */
const LEGACY_DEDUCTION: Record<DeStatus, number> = { '1': 3250, '2': 6500, '3': 3250, '4': 3250, '5': 3250 };

export const DE: StateModule<DeYearRules> = {
  code: 'DE',
  name: 'Delaware',
  forms: { resident: 'Form PIT-RES', nonresident: 'Form PIT-NON' },
  years: DE_RULES,
  computeResident: computeDe,
  // WP-M1: Form PIT-NON with the proration decimal (a part-year resident may instead file PIT-RES; a note compares them).
  partYear: { method: 'income_ratio', form: 'Form PIT-NON (part-year resident)', compute: computeDePartYear },
  // WP-M2: Form PIT-NON for a nonresident, and the Line 28 (PIT-RES) and Line 45 (PIT-NON) worksheets.
  nonresident: { method: 'income_ratio', form: 'Form PIT-NON (nonresident)', compute: computeDePartYear },
  otherStateCredit: { form: 'PIT-RES Line 28 Worksheet; PIT-NON Line 45 Worksheet (Schedule I)', compute: deOtherStateCredit },
  // The old table's nonresident approximation. Not used while `nonresident` is set: Delaware-source income less the old
  // table's standard deduction, on the rate schedule.
  legacyNonresidentTax: (sourced, status) => {
    const deduction = LEGACY_DEDUCTION[deFilingStatus(status)];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: bracketTax(taxable, BRACKETS), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // 30 Del. C. 1106: only a deduction of a loss carried back, over $30,000, is added back; a loss carried forward is
    // not.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  // Delaware has no reciprocal agreements.
  reciprocalWith: [],
  panels: PANELS,
};
