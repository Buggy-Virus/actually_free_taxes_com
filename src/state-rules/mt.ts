/**
 * Montana (WP-S4): resident Form 2 for tax years 2024, 2025 and 2026, line by line, with the page 2 tax worksheet
 * (ordinary income tax and net long-term capital gains tax), Schedule I Part I (additions and subtractions), Part II
 * (medical savings account), the earned income tax credit (with Worksheet A for resident active-duty servicemembers)
 * and Schedule 2EC (elderly homeowner/renter credit).
 *
 * Sources, read 2026-11-30 on revenue.mt.gov (files/Forms/...):
 * - 2024 Form 2 and its instructions (2024_Montana_Individual_Income_Tax_Return_Form_2[_Instructions].pdf): page 1
 *   lines 1-26, line 2 (federal standard deduction or Worksheet A adjusted itemized deductions; "Do not include the
 *   federal qualified business income deduction"), line 6 ($5,500 per taxpayer 65 or older), the page 2 worksheet,
 *   the 2024 Ordinary Income Tax Rates (p. 14: 4.7% to $20,500 / $41,000 / $30,750, then 5.9% "Less" $246 / $492 /
 *   $369), Schedule I lines 1-27, the EITC (10%), Schedule 2EC; and the January 2025 revision of Worksheet A
 *   (SALT-Cap-Instructions.pdf: state income tax removed only after the other taxes under the SALT cap, and only down
 *   to the federal standard deduction; $0 standard deduction for a separate filer whose spouse itemizes).
 * - 2025 Form 2 and its instructions: line 2 = Form 1040 lines 12e and 13b (the Schedule 1-A deductions are allowed,
 *   the QBI deduction is not), line 6 ($5,660), the 2025 rates (p. 12: $21,100 / $42,200 / $31,700, "Less" $253 /
 *   $506 / $380), Schedule I lines 1-24 with Worksheet B (state income tax addition), the 529 cap ($4,500 / $9,000
 *   joint), the EITC (10%) and Worksheet A, Schedule 2EC ($12,600 standard exclusion, Household Income Reduction Table,
 *   Credit Multiplier Table, $1,150 cap).
 * - 2026: the 2025 instructions, "Changes Beginning in Tax Year 2026" and "2026 Tax Tables" (p. 42, HB 337): 4.7% to
 *   $47,500 / $95,000 / $71,250, then 5.65%; capital gains 3% / 4.1% on the same thresholds; EITC 20% of the federal
 *   credit; HB 129 volunteer firefighter / emergency care provider subtraction ($3,000). The 65-or-older subtraction,
 *   the 529 and MSA caps and the line numbers are the 2025 ones (see provisional).
 * - Form WMRE 2025 (V1 6/2025) and its instructions (revenuefiles.mt.gov, read 2026-12-26; the 2024 form and a 2026 form
 *   are not posted): lines 2-5 are wages, Schedule C, partnership / S corporation and farming income in Montana, as MCA
 *   15-30-2120(8) lists them, each of lines 3 to 5 not below 0. A part-year resident enters on every line only what was
 *   received or earned in Montana while a Montana resident. On a joint return "complete only one form", and the law
 *   compares with the "Montana source wage income on the return", so the form is figured for the return, not by spouse.
 * - Tax Tables and Deductions pages for 2024 and 2025 (65 and over exemption $5,500 / $5,660; MSA $4,500 / $4,600).
 *
 * Montana starts from federal AGI less the federal standard or itemized deduction (and from 2025 the Schedule 1-A
 * deductions) but not the QBI deduction, adds and subtracts Schedule I, subtracts $5,500 / $5,660 for each taxpayer 65
 * or older, and taxes ordinary income on a two-rate schedule and net long-term capital gains at 3% / 4.1%.
 *
 * Part-year residents (WP-M1): Form 2 with Schedule II, `computeMtPartYear` (2024 and 2025 Form 2 and instructions, read
 * 2026-12-02: Schedule II, Worksheet A for the EITC).
 *
 * Full-year nonresidents (WP-M2): the same Form 2 with Schedule II (`computeMtPartYear`; no Montana EITC). The credit for
 * income tax paid to another state: Schedule III Part II (`mtScheduleIIIPartII`, WP-M2), with North Dakota wages left
 * out under reciprocity.
 *
 * Left to other packages: mixed-residency returns (a resident filing jointly with a nonresident spouse), Form DE
 * apportionment, the alternative 0.5% gross receipts method and the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import { alimonyPaidAmounts } from './alimony-amounts.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { addsFederalAmountBesideTyped, bracketTax, creditableReturns, dollars, num, otherStateBase, panelItems, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { lumpSumInTypedAmountField, lumpSumTotal } from './lump-sum-distribution.js';

const MTDOR = 'https://revenue.mt.gov/files/Forms';

export type MtStatus = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qss';
type MtSchedule = 'single' | 'joint' | 'hoh';

/** Schedule I Part I line numbers (2024 has the transition lines and the federal tax recovery). */
interface MtScheduleILines {
  muni: string; recoveries: string; savingsNq: string; stateTax: string; creditExpenses: string; otherAdd: string;
  transitionAdd: string | null; federalRecovery: string | null; addTotal: string;
  refund: string; usInt: string; recoveriesNo: string; tribal: string; military: string; wmre: string; msa: string; fthb: string;
  s529: string; able: string; recycle: string; fedCredit: string; cannabis: string; misc: string; rr1: string; rr2: string;
  transitionSub: string | null; subTotal: string;
}
const SCHED_I_2024: MtScheduleILines = {
  muni: '1', recoveries: '2', savingsNq: '3', stateTax: '4', creditExpenses: '5', otherAdd: '6', transitionAdd: '7', federalRecovery: '8', addTotal: '9',
  refund: '10', usInt: '11', recoveriesNo: '12', tribal: '13', military: '14', wmre: '15', msa: '16', fthb: '17', s529: '18', able: '19',
  recycle: '20', fedCredit: '21', cannabis: '22', misc: '23', rr1: '24', rr2: '25', transitionSub: '26', subTotal: '27',
};
const SCHED_I_2025: MtScheduleILines = {
  muni: '1', recoveries: '2', savingsNq: '3', stateTax: '4', creditExpenses: '5', otherAdd: '6', transitionAdd: null, federalRecovery: null, addTotal: '7',
  refund: '8', usInt: '9', recoveriesNo: '10', tribal: '11', military: '12', wmre: '13', msa: '14', fthb: '15', s529: '16', able: '17',
  recycle: '18', fedCredit: '19', cannabis: '20', misc: '21', rr1: '22', rr2: '23', transitionSub: null, subTotal: '24',
};

export interface MtYearRules extends StateYearRulesBase {
  /** Top of the 4.7% bracket by schedule (single and separate; joint and surviving spouse; head of household). */
  bracket: Record<MtSchedule, number>;
  lowRate: number;
  highRate: number;
  /**
   * The "Less" column of the printed rate table (taxable income x high rate less this amount). The 2024 and 2025 tables
   * print it (the 2025 amounts are rounded down: $253 for $253.20). Null when the year's table prints none (2026): the
   * tax is then figured bracket by bracket.
   */
  less: Record<MtSchedule, number> | null;
  /** Net long-term capital gains rates (page 2 lines 8 and 10). */
  cgLowRate: number;
  cgHighRate: number;
  /** Line 6: subtraction for each taxpayer 65 or older. */
  over65: number;
  /** Line 15: share of the federal EITC. */
  eitcRate: number;
  /** Schedule I: 529 cap (per taxpayer in 2024; per return from 2025), ABLE cap per taxpayer, MSA contributions per taxpayer. */
  cap529: { perPerson: number | null; single: number; joint: number };
  capAble: number;
  capMsa: number;
  /** 2026 (HB 129): volunteer firefighter and emergency care provider subtraction per qualifying person. */
  volunteerSubtraction: number | null;
  /** Schedule 2EC. */
  ec: { exclusion: number; cap: number; incomeLimit: number; rentRate: number };
  schedI: MtScheduleILines;
  /** 2024 only: itemized deductions are adjusted on line 2 (Worksheet A), not added on Schedule I line 4. */
  itemizedOnLine2: boolean;
  provisional: string[];
}

const EC = { exclusion: 12600, cap: 1150, incomeLimit: 45000, rentRate: 0.15 }; // Schedule 2EC lines 19, 25, 28

export const MT_RULES: Partial<Record<TaxYear, MtYearRules>> = {
  2024: {
    sources: [`${MTDOR}/Montana-Individual-Income-Tax-Return-Form-2/2024_Montana_Individual_Income_Tax_Return_Form_2.pdf`,
      'https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2024_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf',
      `${MTDOR}/SALT-Cap-Instructions.pdf`, 'https://revenue.mt.gov/taxes/tax-tables-and-deductions/2024'],
    // 2024 Ordinary Income Tax Rates (instructions p. 14).
    bracket: { single: 20500, joint: 41000, hoh: 30750 },
    lowRate: 0.047, highRate: 0.059,
    less: { single: 246, joint: 492, hoh: 369 },
    cgLowRate: 0.03, cgHighRate: 0.041,
    over65: 5500, // line 6
    eitcRate: 0.10, // line 15
    // Schedule I line 18: "up to $3,000 ($6,000 if married filing jointly and both spouses separately make deposits)";
    // line 19 ABLE the same; Part II line 2: MSA contributions "limited to $4,500 for each taxpayer".
    cap529: { perPerson: 3000, single: 3000, joint: 6000 }, capAble: 3000, capMsa: 4500,
    volunteerSubtraction: null,
    ec: EC, schedI: SCHED_I_2024, itemizedOnLine2: true,
    provisional: [],
  },
  2025: {
    sources: [`${MTDOR}/Montana-Individual-Income-Tax-Return-Form-2/2025_Montana_Individual_Income_Tax_Return_Form_2.pdf`,
      'https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf',
      'https://revenue.mt.gov/taxes/tax-tables-and-deductions/2025'],
    // 2025 Montana Income Tax Rates (instructions p. 12).
    bracket: { single: 21100, joint: 42200, hoh: 31700 },
    lowRate: 0.047, highRate: 0.059,
    less: { single: 253, joint: 506, hoh: 380 },
    cgLowRate: 0.03, cgHighRate: 0.041,
    over65: 5660,
    eitcRate: 0.10,
    // Schedule I line 16: "up to $4,500 ($9,000 if married filing jointly)"; line 17 ABLE "$3,000 ($6,000 if married
    // filing jointly)"; Part II line 2 MSA "up to $4,600 per taxpayer".
    cap529: { perPerson: null, single: 4500, joint: 9000 }, capAble: 3000, capMsa: 4600,
    volunteerSubtraction: null,
    ec: EC, schedI: SCHED_I_2025, itemizedOnLine2: false,
    provisional: [],
  },
  2026: {
    sources: ['https://revenue.mt.gov/files/forms/Montana-Individual-Income-Tax-Return-Form-2-Instructions/2025_Montana_Individual_Income_Tax_Return_Form_2_Instructions.pdf'],
    // 2025 instructions p. 42, "2026 Tax Tables" (HB 337): no "Less" column is printed.
    bracket: { single: 47500, joint: 95000, hoh: 71250 },
    lowRate: 0.047, highRate: 0.0565,
    less: null,
    cgLowRate: 0.03, cgHighRate: 0.041,
    over65: 5660,
    eitcRate: 0.20, // "increases the Montana earned income tax credit to 20% of the federal earned income tax credit beginning in tax year 2026"
    cap529: { perPerson: null, single: 4500, joint: 9000 }, capAble: 3000, capMsa: 4600,
    volunteerSubtraction: 3000, // HB 129: "The subtraction is equal to $3,000 and is adjusted annually for inflation."
    ec: EC, schedI: SCHED_I_2025, itemizedOnLine2: false,
    provisional: [
      'The 2026 Form 2 is not published yet: the rates, capital gains brackets and EITC rate are from the 2026 Tax Tables and the 2026 changes in the 2025 instructions; the $5,660 subtraction for taxpayers 65 or older, the 529, ABLE and MSA caps, Schedule 2EC and the line numbers are the 2025 ones.',
    ],
  },
};

/** Form 2 filing status: "Taxpayers must use the same filing status used on the federal tax return". */
export function mtFilingStatus(status: FilingStatus): MtStatus {
  if (status === 'married_joint') return 'mfj';
  if (status === 'married_separate') return 'mfs';
  if (status === 'head_of_household') return 'hoh';
  if (status === 'qualifying_surviving_spouse') return 'qss';
  return 'single';
}

function scheduleOf(status: MtStatus): MtSchedule {
  if (status === 'mfj' || status === 'qss') return 'joint';
  if (status === 'hoh') return 'hoh';
  return 'single';
}

/** Page 2 line 12: the Montana Ordinary Income Tax Table (a two-rate schedule; "Less" amounts where printed). */
export function mtOrdinaryTax(income: number, status: MtStatus, rules: MtYearRules): number {
  const x = Math.max(0, income);
  const s = scheduleOf(status);
  const top = rules.bracket[s];
  if (x <= 0) return 0;
  if (rules.less && x >= top) return dollars(x * rules.highRate - rules.less[s]);
  return dollars(bracketTax(x, [{ rate: rules.lowRate, min: 0, max: top }, { rate: rules.highRate, min: top, max: Infinity }]));
}

/** Page 2 lines 1-13: ordinary income tax plus the net long-term capital gains tax. */
export function mtTaxWorksheet(taxable: number, netLtcg: number, status: MtStatus, rules: MtYearRules): Record<string, number> {
  const w: Record<string, number> = {};
  w['1'] = Math.max(0, taxable);
  w['2'] = Math.max(0, netLtcg);
  w['3'] = Math.min(w['1'], w['2']);
  w['4'] = w['1'] - w['3'];
  w['5'] = rules.bracket[scheduleOf(status)];
  w['6'] = Math.max(0, w['5'] - w['4']);
  w['7'] = Math.min(w['3'], w['6']);
  w['8'] = dollars(w['7'] * rules.cgLowRate);
  w['9'] = Math.max(0, w['3'] - w['6']);
  w['10'] = dollars(w['9'] * rules.cgHighRate);
  w['11'] = w['3'] > 0 ? w['8'] + w['10'] : 0;
  w['12'] = mtOrdinaryTax(w['4'], status, rules);
  w['13'] = w['11'] + w['12'];
  return w;
}

/** Schedule 2EC Household Income Reduction Table (line 21), by line 20. */
export function mtHouseholdMultiplier(line20: number): number {
  const table: [number, number][] = [[12000, 0.05], [11000, 0.048], [10000, 0.045], [9000, 0.042], [8000, 0.039], [7000, 0.035],
    [6000, 0.032], [5000, 0.028], [4000, 0.024], [3000, 0.016], [2000, 0.006]];
  for (const [atLeast, m] of table) if (line20 >= atLeast) return m;
  return 0;
}

/** Schedule 2EC Credit Multiplier Table (line 29), by gross household income (line 18). */
export function mtCreditMultiplier(line18: number): number {
  if (line18 < 35000) return 1;
  if (line18 <= 37500) return 0.4;
  if (line18 <= 40000) return 0.3;
  if (line18 <= 42500) return 0.2;
  if (line18 < 45000) return 0.1;
  return 0;
}

/** Age at the end of the year by the federal rule (65 on the day before the 65th birthday). */
function ageAtYearEnd(dateOfBirth: string | undefined, year: number): number | null {
  if (!dateOfBirth) return null;
  const [y, m, d] = dateOfBirth.split('-').map(Number);
  if (!y) return null;
  return year - y + ((m === 1 && d === 1) ? 1 : 0);
}

const STATUS_LABEL: Record<MtStatus, string> = {
  single: 'Single', mfj: 'Married filing jointly', mfs: 'Married filing separately', hoh: 'Head of household', qss: 'Qualifying surviving spouse',
};

function computeMt(ctx: StateContext, rules: MtYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const year = ctx.year;
  const status = mtFilingStatus(input.filingStatus);
  const joint = status === 'mfj';
  const SI = rules.schedI;
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const S: Record<string, number> = {};
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (o: unknown): PersonRole => (joint && o === 'spouse' ? 'spouse' : 'taxpayer');

  // ---- Lines 1-3: federal AGI less the deductions Montana allows (not the QBI deduction).
  lines['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const dl = fed.deductionLines || {};
  const allDeductions = pos(dl['14'] ?? (num(fed.deductionCalc.result) + pos(fed.qbiDeduction)));
  const qbi = pos(fed.qbiDeduction);
  const chosen = pos(dl['12e'] ?? fed.deductionCalc.result);
  // State income tax in federal itemized deductions (2024 Worksheet A as revised January 2025; 2025 Worksheet B).
  const schA = fed.itemizedCalc.scheduleALines || {};
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const tx = panelRows(ctx, 'mt-credits')[0] || {};
  let stateTaxInItemized = 0;
  if (itemized && !input.itemizedDeductions?.salesTaxElection) {
    const localWithheld = (input.w2s || []).reduce((s, w) => s + (w.states || []).reduce((t, st) => t + pos(st.localTaxWithheld), 0), 0);
    const w5 = Math.max(0, pos(schA['5e']) - localWithheld - pos(tx.localIncomeTaxPaid) - pos(schA['5b']) - pos(schA['5c']));
    const standard = status === 'mfs' && fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes' ? 0 : pos(fed.itemizedCalc.standardDeductionAmount);
    const w8 = Math.max(0, chosen - standard);
    stateTaxInItemized = dollars(Math.min(w5, w8));
    lines['WS-5'] = dollars(w5);
    lines['WS-8'] = dollars(w8);
    lines['WS-9'] = stateTaxInItemized;
  }
  const line2Base = dollars(allDeductions - qbi);
  lines['2'] = rules.itemizedOnLine2 ? line2Base - stateTaxInItemized : line2Base;
  // Form 2 line 3: "Subtract line 2 from line 1", with no zero limit (line 7 alone "cannot be less than zero").
  lines['3'] = lines['1'] - lines['2'];
  if (qbi > 0) notes.push('Montana does not allow the federal qualified business income deduction: it is left out of line 2.');

  // ---- Schedule I Part I.
  const mods = panelRows(ctx, 'mt-modifications');
  const modSum = (kind: string) => dollars(mods.filter(r => String(r.kind) === kind).reduce((s, r) => s + pos(r.amount), 0));
  const put = (line: string | null, v: number) => { if (line) S[line] = (S[line] || 0) + v; };
  // Line 1: other states' bond interest (1099-INT box 8 net of box 13, 1099-DIV box 12) less the Montana bonds part.
  // Line 9 (2024: 11): U.S. obligation interest (1099-INT box 3 net of box 12).
  const intFacts = panelRows(ctx, 'mt-interest');
  let muni = 0;
  let usInt = 0;
  sources.forEach(s => {
    if (s.type === '1099-INT') {
      muni += Math.max(0, pos(s.taxExemptInterest) - pos(s.taxExemptBondPremium));
      usInt += Math.max(0, pos(s.treasuryInterest) - pos(s.treasuryBondPremium));
    }
    if (s.type === '1099-DIV') muni += pos(s.exemptInterestDividends);
  });
  intFacts.forEach(r => { muni = Math.max(0, muni - pos(r.montanaBondInterest)) + pos(r.otherStateInterestNotOn1099); usInt += pos(r.usObligationOther); });
  put(SI.muni, dollars(muni));
  put(SI.recoveries, modSum('recoveries'));
  // Part II (MSA): contributions up to the cap per taxpayer plus earnings (line 14 / 16); nonqualified withdrawals (line 3).
  const msa = panelRows(ctx, 'mt-msa');
  const P2: Record<string, number> = {};
  const msaContrib = people.reduce((s, who) => s + Math.min(rules.capMsa, msa.filter(r => ownerOf(r.owner) === who).reduce((t, r) => t + pos(r.contributions), 0)), 0);
  P2['2'] = dollars(msaContrib);
  P2['3'] = dollars(msa.reduce((s, r) => s + pos(r.earnings), 0));
  P2['4'] = P2['2'] + P2['3'];
  P2['nq'] = dollars(msa.reduce((s, r) => s + pos(r.nonqualifiedWithdrawals), 0));
  put(SI.savingsNq, P2['nq'] + modSum('fthb_nonqualified'));
  // Line 4: state income tax deducted (itemized, from 2025) and in business income (every year).
  put(SI.stateTax, (rules.itemizedOnLine2 ? 0 : stateTaxInItemized) + modSum('business_state_tax'));
  put(SI.creditExpenses, modSum('credit_expenses'));
  put(SI.otherAdd, modSum('other_add'));
  put(SI.transitionAdd, modSum('transition_add'));
  put(SI.federalRecovery, modSum('federal_tax_recovery'));
  // Subtractions.
  put(SI.refund, dollars(pos((fed.schedule1Lines || {})['1'])));
  put(SI.usInt, dollars(usInt));
  put(SI.recoveriesNo, modSum('recoveries_no_benefit'));
  put(SI.tribal, modSum('tribal'));
  const militaryPay = modSum('military_pay');
  put(SI.military, militaryPay);
  // Line 13 (2024: 15): Form WMRE. Retirees: lesser of 50% of military retirement and Montana wages, business and farm
  // income; survivors: 50% of the survivor benefit.
  const isFullYearResident = ctx.residency === 'resident';
  // The part of an income line received while a Montana resident from Montana sources. The whole line without a split.
  const earnedInMontanaAsResident = (line: string, whole: number) => (ctx.allocation
    ? ctx.allocation.items.filter(i => i.line === line).reduce((s, i) => s + i.parts.filter(p => p.periodState === 'MT' && p.sourceState === 'MT').reduce((t, p) => t + p.amount, 0), 0)
    : isFullYearResident ? whole : 0);
  // Lines 1 of Parts II and III: "Part-year residents enter the amount ... received while a Montana resident."
  const receivedAsMontanaResident = (item: string, whole: number) => (isFullYearResident ? whole
    : (ctx.allocation?.items.find(i => i.ref === item)?.parts || []).filter(p => p.periodState === 'MT').reduce((t, p) => t + p.amount, 0));
  const retire = panelRows(ctx, 'mt-retirement');
  const dists = fed.retirementDistributions || [];
  let militaryRetirement = 0;
  let survivorBenefits = 0;
  let tier2 = 0;
  let rrbShare = 0;
  dists.forEach(d => {
    if (d.line === 'none') return;
    const row = retire.find(r => String(r.sourceId) === String(d.id));
    const kind = String(row?.kind || 'taxable');
    if (kind === 'military' && row?.wmreEligible) militaryRetirement += receivedAsMontanaResident(`source:${d.id}`, pos(d.taxable));
    if (kind === 'survivor' && row?.wmreEligible) survivorBenefits += receivedAsMontanaResident(`source:${d.id}`, pos(d.taxable));
    if (kind === 'rrb_tier2') tier2 += pos(d.taxable);
  });
  // Line 2: wages for work in Montana (the W-2 lines of Montana); lines 3 and 5: Schedule C and Schedule F, "If zero or
  // less, enter 0". Income assigned to another state is not from Montana. Gains on Form 4797 are on no line of the form
  // (line 3 is Schedule 1 line 3).
  const montanaWages = isFullYearResident ? ctx.documents.filter(d => d.kind === 'W-2').reduce((s, d) => s + Math.max(0, d.stateIncome), 0) : Math.max(0, earnedInMontanaAsResident('1z', 0));
  // ARM 42.15.1501(2): this income "does not include income from any passive activity as that term is defined in 26 USC
  // 469(c)", and line 3 is for "residents that materially participate in a business". Not answered: counted, with a note.
  const businessProfitInMontana = Math.max(0, earnedInMontanaAsResident('s1-3', num(fed.schedule1Lines?.['3'])));
  const businessParticipation = String(tx.wmreMaterialParticipationInBusiness || '');
  const montanaBusinessIncome = businessParticipation === 'no' ? 0
    : businessParticipation === 'some' ? Math.min(businessProfitInMontana, pos(tx.wmreProfitOfBusinessesWithParticipation)) : businessProfitInMontana;
  const wholeFarmProfitInMontana = earnedInMontanaAsResident('s1-6', num(fed.schedule1Lines?.['6']));
  const farmParticipation = String(tx.wmreMaterialParticipationInFarm || '');
  const farmProfitInMontana = farmParticipation === 'no' ? Math.min(0, wholeFarmProfitInMontana) : wholeFarmProfitInMontana;
  if (militaryRetirement) {
    const notAnswered = [...(businessProfitInMontana > 0 && !businessParticipation ? ['business (Schedule C)'] : []), ...(wholeFarmProfitInMontana > 0 && !farmParticipation ? ['farm (Schedule F)'] : [])];
    if (notAnswered.length) notes.push(`Form WMRE: your ${notAnswered.join(' and ')} profit is counted as income you worked for. It counts only if you materially participate, because passive income does not (ARM 42.15.1501). Answer the question under the Montana credits and other inputs.`);
    if (businessParticipation === 'some' && !pos(tx.wmreProfitOfBusinessesWithParticipation)) notes.push('Form WMRE line 3: enter the profit of the businesses in which you materially participate; until then none is counted.');
  }
  const typedWmreIncome = pos(tx.wmreOtherMontanaIncome);
  const addsFarmProfit = addsFederalAmountBesideTyped(typedWmreIncome, tx.wmreTypedIncomeIncludesFarm);
  const wmreFarmIncome = addsFarmProfit ? pos(farmProfitInMontana) : 0;
  if (militaryRetirement && !addsFarmProfit && tx.wmreTypedIncomeIncludesFarm !== 'yes' && farmProfitInMontana > 0) notes.push(`Form WMRE: farm profit on Schedule F (${dollars(farmProfitInMontana).toLocaleString('en-US')}) is not added, because you typed ${typedWmreIncome.toLocaleString('en-US')} of other Montana income, which may already include it. Answer the question beside that amount: "No" adds it.`);
  const wmreRetiree = Math.min(militaryRetirement * 0.5, montanaWages + montanaBusinessIncome + typedWmreIncome + wmreFarmIncome);
  if (militaryRetirement && ctx.residency === 'part_year') notes.push('Form WMRE: only military retirement, wages, business and farm income of the time you lived in Montana count. Give each its period in the income list under "Moved During the Year?"; until then they are divided by days.');
  put(SI.wmre, dollars(wmreRetiree + survivorBenefits * 0.5));
  put(SI.msa, P2['4']);
  put(SI.fthb, modSum('fthb_earnings'));
  // Lines 16-17 (2024: 18-19): 529 and ABLE deposits.
  const savings = panelItems(ctx, 'mt-529-deduction');
  const savingsRows = savings.reduce((acc, p) => acc.concat(p.rows && p.rows.length ? p.rows : (num(p.amount) ? [{ kind: '529', owner: 'taxpayer', amount: num(p.amount) }] : [])), [] as Record<string, unknown>[]);
  const deposits = (kind: string, who?: PersonRole) => savingsRows.filter(r => String(r.kind || '529') === kind && (!who || ownerOf(r.owner) === who)).reduce((s, r) => s + pos(r.amount), 0);
  const c529 = rules.cap529;
  const s529 = c529.perPerson !== null
    ? people.reduce((s, who) => s + Math.min(c529.perPerson as number, deposits('529', who)), 0)
    : Math.min(joint ? c529.joint : c529.single, deposits('529'));
  put(SI.s529, dollars(s529));
  put(SI.able, dollars(people.reduce((s, who) => s + Math.min(rules.capAble, deposits('able', who)), 0)));
  put(SI.recycle, modSum('recycle'));
  put(SI.fedCredit, modSum('federal_credit_expenses'));
  put(SI.cannabis, modSum('cannabis'));
  const volunteers = rules.volunteerSubtraction !== null ? Math.min(people.length, Math.floor(pos(tx.volunteerResponders))) : 0;
  put(SI.misc, modSum('misc_sub') + volunteers * (rules.volunteerSubtraction || 0));
  // Lines 22-23 (2024: 24-25): Railroad Retirement. Tier I: the share of Form 1040 line 6b from RRB-1099s marked below.
  const ssDocs = sources.filter(s => s.type === 'SSA-1099');
  const ssTotal = ssDocs.reduce((s, d) => s + Math.max(0, num(d.amount)), 0);
  ssDocs.forEach(d => { if (retire.some(r => String(r.sourceId) === String(d.id) && String(r.kind) === 'rrb_tier1')) rrbShare += Math.max(0, num(d.amount)); });
  const tier1 = ssTotal > 0 ? pos(fed.socialSecurity?.taxable) * Math.min(1, rrbShare / ssTotal) : 0;
  put(SI.rr1, dollars(tier1));
  put(SI.rr2, dollars(tier2));
  put(SI.transitionSub, modSum('transition_sub'));
  if (volunteers > 0) notes.push(`2026 volunteer firefighter / emergency care provider subtraction (HB 129): $${(rules.volunteerSubtraction || 0) * volunteers} included on Schedule I line ${SI.misc}; its line on the 2026 form is not known yet.`);
  const addKeys: (keyof MtScheduleILines)[] = ['muni', 'recoveries', 'savingsNq', 'stateTax', 'creditExpenses', 'otherAdd', 'transitionAdd', 'federalRecovery'];
  const subKeys: (keyof MtScheduleILines)[] = ['refund', 'usInt', 'recoveriesNo', 'tribal', 'military', 'wmre', 'msa', 'fthb', 's529', 'able', 'recycle', 'fedCredit', 'cannabis', 'misc', 'rr1', 'rr2', 'transitionSub'];
  const sumOf = (keys: (keyof MtScheduleILines)[]) => keys.reduce((s, k) => { const ln = SI[k]; return s + (ln ? (S[ln as string] || 0) : 0); }, 0);
  S[SI.addTotal] = sumOf(addKeys);
  S[SI.subTotal] = sumOf(subKeys);
  lines['4'] = S[SI.addTotal];
  lines['5'] = S[SI.subTotal];

  // ---- Line 6: $5,500 / $5,660 for each taxpayer 65 or older.
  const info = (who: PersonRole) => (who === 'spouse' ? input.spouse : input.taxpayer) || {};
  const over65 = people.filter(who => (ageAtYearEnd(info(who).dateOfBirth, year) ?? 0) >= 65).length;
  lines['6'] = over65 * rules.over65;
  lines['7'] = Math.max(0, lines['3'] + lines['4'] - lines['5'] - lines['6']);

  // ---- Page 2: tax. Net long-term capital gains: the lesser of Schedule D lines 15 and 16, or Form 1040 line 7 when
  // there is no Schedule D.
  const sd = fed.scheduleD?.lines || {};
  const hasSchD = sd['16'] !== undefined && (num(sd['15']) !== 0 || num(sd['16']) !== 0 || (fed.scheduleD?.form8949 || []).length > 0);
  const netLtcg = hasSchD ? Math.max(0, Math.min(num(sd['15']), num(sd['16']))) : Math.max(0, num((fed.incomeLines || {})['7']));
  const W = mtTaxWorksheet(lines['7'], dollars(netLtcg), status, rules);
  lines['8'] = W['13'];

  // ---- Line 9: nonrefundable credits (Schedule III Part I lines 1-13). Line 1: Schedule III Part II for a full-year
  // resident (the part-year return calls it itself). Line 3a = Form 1040 line 9 without the net long-term capital
  // gains; line 3b = the federal adjustments related to producing income (all but IRA, HSA, student loan interest and
  // alimony paid: "Voluntary expenses ... are not considered directly related to the production of income"); line 5 =
  // page 2 line 12; line 13 = the net long-term capital gains (2024: Schedule D line 15); line 15 = page 2 line 11.
  const totalIncome = dollars(num((fed.incomeLines || {})['9']));
  const sa = fed.schedule1Adjustments;
  const personalAdj = pos(sa?.ira?.deduction) + pos(sa?.hsa?.deduction) + pos(sa?.studentLoanInterest) + alimonyPaidAmounts(ctx).onFederalReturn;
  const sd15 = num(sd['15']);
  const ltcg13 = year === 2024 && sd15 !== 0 ? Math.max(0, dollars(sd15)) : W['2'] ?? dollars(netLtcg);
  const cr3b = Math.max(0, dollars(totalIncome - lines['1'] - personalAdj));
  const crHome: MtCreditHome = { income: Math.max(0, totalIncome - ltcg13 - cr3b), tax: W['12'] ?? lines['8'], ltcg: ltcg13, ltcgTax: W['11'] ?? 0 };
  const osc: OtherStateCreditResult = ctx.residency === 'resident' ? mtScheduleIIIPartII(ctx, crHome) : { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'resident' && osc.credited.length) { osc.lines['SIII-II-3a'] = totalIncome - ltcg13; osc.lines['SIII-II-3b'] = cr3b; }
  lines['SIII-1'] = Math.min(lines['8'], dollars(osc.total));
  notes.push(...osc.notes);
  lines['SIII-2-13'] = dollars(pos(tx.nonrefundableCredits));
  lines['9'] = lines['SIII-1'] + lines['SIII-2-13'];
  lines['10'] = Math.max(0, lines['8'] - lines['9']);

  // ---- Lines 11-18: payments and refundable credits.
  const wh = stateWithholding(ctx);
  lines['11a'] = dollars(ctx.documents.filter(d => d.kind === 'W-2').reduce((s, d) => s + d.stateTaxWithheld, 0));
  lines['11b'] = dollars(wh.amount) - lines['11a'];
  lines['11c'] = dollars(pos(tx.pteCredit));
  lines['11d'] = dollars(pos(tx.k1Withholding));
  lines['11e'] = dollars(pos(tx.loanOutWithholding));
  lines['11'] = lines['11a'] + lines['11b'] + lines['11c'] + lines['11d'] + lines['11e'];
  const paid = paymentsFromPanel(ctx, { estimated: '12', priorYearOverpayment: '13', extension: '14' });
  lines['12'] = dollars(paid.filter(p => p.id === 'estimated').reduce((s, p) => s + p.amount, 0));
  lines['13'] = dollars(paid.filter(p => p.id === 'prior_year_overpayment').reduce((s, p) => s + p.amount, 0));
  lines['14'] = dollars(paid.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  // Line 15: EITC; Worksheet A for a resident active-duty servicemember (Montana earned income excludes the military
  // salary subtracted on Schedule I).
  lines['EITC-1'] = dollars(pos(fed.creditsCalc.eitc));
  lines['EITC-2'] = dollars(lines['EITC-1'] * rules.eitcRate);
  const earned = pos(fed.creditsCalc.eic?.earnedIncome);
  if (militaryPay > 0 && lines['EITC-1'] > 0 && earned > 0) {
    lines['EITC-3'] = dollars(earned);
    lines['EITC-4'] = Math.max(0, dollars(earned - militaryPay));
    lines['15'] = dollars(lines['EITC-2'] * Math.min(1, lines['EITC-4'] / lines['EITC-3']));
  } else {
    lines['15'] = lines['EITC-2'];
  }
  if (tx.tribalOrAgOrg && lines['15'] > 0) notes.push('An enrolled tribal member living on the reservation or a member of a 501(d) agricultural organization prorates the Montana EITC by Montana earned income (Worksheet A); the full credit is shown.');

  // ---- Line 16: Schedule 2EC.
  const ecItems = panelItems(ctx, 'mt-elderly-homeowner-credit');
  const ecRow = ecItems.reduce((acc, p) => acc.concat(p.rows || []), [] as Record<string, unknown>[])[0];
  const E: Record<string, number> = {};
  if (ecRow) {
    const age62 = people.some(who => (ageAtYearEnd(info(who).dateOfBirth, year) ?? 0) >= 62);
    E['18'] = dollars(pos(ecRow.grossHouseholdIncome));
    E['19'] = rules.ec.exclusion;
    E['20'] = Math.max(0, E['18'] - E['19']);
    E['21-x1000'] = Math.round(mtHouseholdMultiplier(E['20']) * 1000);
    E['22'] = dollars(E['20'] * mtHouseholdMultiplier(E['20']));
    E['23'] = dollars(pos(ecRow.propertyTaxBilled));
    E['24'] = dollars(pos(ecRow.rentPaid));
    E['25'] = dollars(E['24'] * rules.ec.rentRate);
    E['26'] = E['23'] + E['25'];
    E['27'] = Math.max(0, E['26'] - E['22']);
    E['28'] = Math.min(E['27'], rules.ec.cap);
    E['29-pct'] = Math.round(mtCreditMultiplier(E['18']) * 100);
    const eligible = age62 && !!ecRow.ninemonths && !!ecRow.sixmonths && E['18'] < rules.ec.incomeLimit;
    E['30'] = eligible ? dollars(E['28'] * mtCreditMultiplier(E['18'])) : 0;
    if (!eligible) notes.push('Elderly homeowner/renter credit: you must be 62 or older by December 31, live in Montana at least nine months, occupy a Montana residence at least six months and have gross household income under $45,000 (Schedule 2EC).');
    lines['16'] = E['30'];
  } else {
    lines['16'] = Math.min(rules.ec.cap, dollars(pos(ecItems.reduce((s, p) => s + num(p.amount), 0))));
  }
  lines['17'] = dollars(pos(tx.refundableCredits));
  // Line 19: Schedule IV (voluntary contributions, penalties, recapture and other taxes); reduces the payments.
  // Schedule IV line 7: "Your Montana tax liability on the lump-sum distribution is 10 percent of the federal tax calculated
  // on federal Form 4972", for distributions received while a resident.
  lines['SIV-7'] = addsFederalAmountBesideTyped(pos(tx.scheduleIV), tx.lumpSumInTypedAmount) ? dollars(lumpSumTotal(ctx, form => form.tax * 0.1, 'receivedAsResident')) : 0;
  lines['19'] = dollars(pos(tx.scheduleIV)) + lines['SIV-7'];
  lines['21'] = lines['11'] + lines['12'] + lines['13'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] - lines['19'];
  lines['22'] = Math.max(0, lines['10'] - lines['21']);
  lines['23'] = Math.max(0, lines['21'] - lines['10']);
  let left = lines['23'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['24'] = take(tx.applyToNextYear);
  lines['25'] = take(tx.deposit529);
  lines['26'] = lines['23'] - lines['24'] - lines['25'];

  // ---- Notes.
  if (lines['3'] + lines['4'] - lines['5'] <= 0 && lines['11'] === 0 && lines['15'] === 0 && lines['16'] === 0) notes.push('A Montana return is required if you must file a federal return, or if you have a Montana addition or subtraction (instructions p. 1).');
  if (input.filingStatus === 'qualifying_surviving_spouse') notes.push('A qualifying surviving spouse uses the married filing jointly rates in Montana.');
  if (lines['22'] >= 500) notes.push('If you owe $500 or more, interest on underpaid estimated tax may apply (Form EST-I), not figured here.');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', 'SIII-1', 'Credit for income tax paid to another state (Schedule III Part II)', lines['SIII-1']),
    nonref('other_nonrefundable', 'SIII-2-13', 'Other nonrefundable credits (Schedule III lines 2-13)', lines['SIII-2-13']),
    { id: 'eitc', line: '15', label: `Montana earned income tax credit (${Math.round(rules.eitcRate * 100)}% of federal)`, amount: lines['15'], refundable: true },
    { id: 'elderly_homeowner_renter', line: '16', label: 'Elderly homeowner/renter credit (Schedule 2EC)', amount: lines['16'], refundable: true },
    { id: 'refundable_credits', line: '17', label: 'Refundable credits (Schedule III lines 15-16)', amount: lines['17'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (wh.amount > 0) payments.push({ id: 'withholding', line: '11a', label: 'Montana income tax withheld (W-2, 1099)', amount: lines['11a'] + lines['11b'], sourceIds: wh.sourceIds });
  if (lines['11c'] > 0) payments.push({ id: 'pte_credit', line: '11c', label: 'Pass-through entity tax credit (Montana Schedule K-1)', amount: lines['11c'] });
  if (lines['11d'] + lines['11e'] > 0) payments.push({ id: 'k1_withholding', line: '11d', label: 'Withholding from Montana Schedules K-1 and Form LOWCERT', amount: lines['11d'] + lines['11e'] });
  paid.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = lines['19'] > 0 ? [{ line: '19', label: 'Contributions, penalties, interest and other taxes (Schedule IV)', amount: lines['19'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('1', 'Federal adjusted gross income'), step('2', rules.itemizedOnLine2 ? 'Federal standard deduction or adjusted itemized deductions' : 'Form 1040 lines 12e and 13b'),
    step('3', 'Federal taxable income for Montana'), step('4', 'Montana additions (Schedule I)'), step('5', 'Montana subtractions (Schedule I)'),
    step('6', 'Subtraction for taxpayers 65 and older'), step('7', 'Montana taxable income'), step('8', 'Tax (ordinary income and net long-term capital gains)'),
    step('9', 'Nonrefundable credits'), step('10', 'Tax after nonrefundable credits'), step('11', 'Montana income tax withheld'),
    step('15', 'Earned income tax credit'), step('16', 'Elderly homeowner/renter credit'), step('19', 'Contributions, penalties and other taxes'),
    step('21', 'Total payments'), step('22', 'Tax due'), step('23', 'Tax overpaid'), step('26', 'Refund'),
  ];

  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'Form 2 line 3: federal taxable income for Montana (no QBI deduction)', amount: lines['3'] },
    stateIncome: lines['3'] + lines['4'] - lines['5'],
    deductions: lines['2'],
    exemptions: lines['6'],
    taxableIncome: lines['7'],
    taxBeforeCredits: lines['8'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`P2-${k}`, v])),
      Object.fromEntries(Object.entries(S).map(([k, v]) => [`SI-${k}`, v])),
      Object.fromEntries(Object.entries(P2).map(([k, v]) => [`MSA-${k}`, v])),
      Object.fromEntries(Object.entries(E).map(([k, v]) => [`EC-${k}`, v])), osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Montana income (total income less the related adjustments) and line 8 less the other
    // nonrefundable credits.
    creditBase: { income: Math.max(0, totalIncome - cr3b), tax: Math.max(0, lines['8'] - lines['SIII-2-13']) },
  };
}

/** Schedule III Part II figures of the home return: ordinary income and tax (lines 3, 5), net long-term gains and tax (13, 15). */
export interface MtCreditHome extends OtherStateCreditHome { ltcg: number; ltcgTax: number }

const MT_RECIPROCAL = ['ND'];

/**
 * Schedule III Part II, Credit for income taxes paid to another state or country (WP-M2), one page per state. Sources,
 * read 2026-12-03 on revenue.mt.gov: 2025 and 2024 Form 2 (Schedule III Part II, lines 1-21) and the 2025 and 2024
 * Form 2 instructions ("Schedule III - Tax Credits", Part I line 1 and Part II); the same lines both years; 2026 uses
 * them. Full-year and part-year residents only, on income received while a Montana resident.
 *
 * Ordinary income tax: line 1 the income sourced and taxable to the other state, without net long-term capital gains
 * (from the residency split; North Dakota wages left out under reciprocity); line 2 all income sourced and taxable to
 * the other state (the income it taxed); line 3 (`home.income`): full year Form 1040 line 9 without the net long-term
 * gains less the related adjustments (3a - 3b), part-year Schedule II line 16; line 4 the other state's tax; line 5
 * (`home.tax`): page 2 line 12 or Schedule II line 19; line 6 = 1 / 2 and line 8 = 1 / 3 to six places, at most 1;
 * line 7 = 4 x 6; line 9 = 5 x 8; line 10 = the least of 4, 7 and 9. Net long-term capital gains tax, lines 11-20, the
 * same way: line 11 the gains sourced and taxable to the other state, 12 = line 2, 13 (`home.ltcg`), 14 the other
 * state's tax, 15 (`home.ltcgTax`), 16 = 11 / 12, 17 = 14 x 16, 18 = 11 / 13, 19 = 15 x 18, 20 = the least of 14, 17
 * and 19. Line 21 = 10 + 20 to Part I line 1. Lines are `SIII-<ST>-<n>` (ratios `-x1000000`).
 */
export function mtScheduleIIIPartII(ctx: StateContext, home: OtherStateCreditHome & Partial<MtCreditHome>): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident' || home.tax + (home.ltcgTax || 0) <= 0) return out;
  const L = out.lines;
  let recip = false;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const by = sourcedWhileResident(ctx, r);
    let inc = num(by['11']);
    if (ctx.allocation && MT_RECIPROCAL.includes(r.state) && num(by['1z']) > 0) { inc -= num(by['1z']); recip = true; }
    const l2 = dollars(Math.max(0, base.income));
    const both = dollars(Math.max(0, Math.min(inc, l2)));
    if (both <= 0) return;
    const l11 = home.ltcg ? dollars(Math.max(0, Math.min(num(by['7']), both, home.ltcg))) : 0;
    const l1 = both - l11;
    const l4 = dollars(base.tax);
    const l3 = dollars(home.income);
    const l6 = mtRatio(l1, l2);
    const l7 = dollars(l4 * l6);
    const l8 = mtRatio(l1, l3);
    const l9 = dollars(home.tax * l8);
    const l10 = l1 > 0 ? Math.min(l4, l7, l9) : 0;
    const k = `SIII-${r.state}-`;
    Object.assign(L, { [`${k}1`]: l1, [`${k}2`]: l2, [`${k}3`]: l3, [`${k}4`]: l4, [`${k}5`]: home.tax, [`${k}6-x1000000`]: Math.round(l6 * 1000000), [`${k}7`]: l7, [`${k}8-x1000000`]: Math.round(l8 * 1000000), [`${k}9`]: l9, [`${k}10`]: l10 });
    let l20 = 0;
    if (l11 > 0) {
      const l13 = dollars(home.ltcg || 0);
      const l15 = dollars(home.ltcgTax || 0);
      const l16 = mtRatio(l11, l2);
      const l17 = dollars(l4 * l16);
      const l18 = mtRatio(l11, l13);
      const l19 = dollars(l15 * l18);
      l20 = Math.min(l4, l17, l19);
      Object.assign(L, { [`${k}11`]: l11, [`${k}12`]: l2, [`${k}13`]: l13, [`${k}14`]: l4, [`${k}15`]: l15, [`${k}16-x1000000`]: Math.round(l16 * 1000000), [`${k}17`]: l17, [`${k}18-x1000000`]: Math.round(l18 * 1000000), [`${k}19`]: l19, [`${k}20`]: l20 });
    }
    L[`${k}21`] = l10 + l20;
    out.credited.push({ fromState: r.state, sourceTaxPaid: l4, homeAttributableTax: l9 + (L[`${k}19`] || 0), creditAllowed: l10 + l20 });
    out.total += l10 + l20;
  });
  if (out.credited.length) {
    out.notes.push(`Credit for income tax paid to another state (Schedule III Part II, line 21 to Part I line 1): ${out.credited.map(c => `${c.fromState} ${c.creditAllowed}`).join(', ')}. Line 1 is the income received while a Montana resident and sourced to the other state, read from the income split; lines 4 and 14 are that state's tax as this app figures it. Taxes paid by a pass-through entity and foreign taxes are not included: add them by hand if they apply.`);
  }
  if (recip) out.notes.push('Wages earned in North Dakota are not on Schedule III: under the reciprocity agreement North Dakota does not tax them. If North Dakota tax was withheld, file a North Dakota return for a refund.');
  return out;
}

/** Schedule II ratios (lines 17 and 22): six decimal places, not more than 1, not less than 0. */
export function mtRatio(montana: number, total: number): number {
  if (total <= 0) return montana > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, Math.round((montana / total) * 1000000 + 1e-9) / 1000000));
}

/**
 * Part-year resident (WP-M1): Form 2 as a resident through page 2 (the ordinary income tax on line 12 and the net
 * long-term capital gains tax on line 11), then Schedule II: each tax times the ratio of Montana source income to income
 * from all sources (ordinary income lines 1-17, net long-term capital gains lines 20-22), the sum to page 1 line 8. The
 * Montana EITC is allowed in the proportion of Montana earned income of the resident period (Worksheet A). Schedule II
 * keys use the 2025 line numbers; 2024 prints lines 15-25 one line lower (line 15 is reserved; 16a-16c are 17a-17c).
 */
function computeMtPartYear(ctx: StateContext, rules: MtYearRules): StateComputation {
  // A full-year nonresident files the same Schedule II (Montana source income only; no resident period).
  const nr = ctx.residency === 'nonresident';
  const py = nr ? ctx.nonresident! : ctx.partYear!;
  const fed = ctx.federal;
  const year = ctx.year;
  const full = computeMt(ctx, rules);
  const R = full.lines;
  const SI = rules.schedI;
  const si = (k: keyof MtScheduleILines) => { const ln = SI[k]; return ln ? num(R[`SI-${ln}`]) : 0; };
  const tx = panelRows(ctx, 'mt-credits')[0] || {};
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };
  const st = (...keys: string[]) => dollars(keys.reduce((t, k) => t + col(k).state, 0));
  const notes = full.notes.slice();
  const S: Record<string, number> = {};

  // ---- Adjustments directly related to income that can be sourced to Montana (lines 1, 2, 6b and 16b): self-employment
  // deductions, the early withdrawal penalty and educator expenses. IRA, HSA, student loan interest and alimony paid are
  // not (the instructions: voluntary expenses "do not result in an adjustment").
  const sa = fed.schedule1Adjustments;
  const adjFed = dollars(col('adj').federal);
  const personal = pos(sa?.ira?.deduction) + pos(sa?.hsa?.deduction) + pos(sa?.studentLoanInterest) + alimonyPaidAmounts(ctx).onFederalReturn;
  const penalty = Math.min(Math.max(0, adjFed - personal), pos(ctx.input.adjustments?.earlyWithdrawalPenalty) + (ctx.input.otherIncome?.sources || []).reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.earlyWithdrawalPenalty) : 0), 0));
  const educator = Math.min(Math.max(0, adjFed - personal - penalty), pos(fed.schedule1AdjustmentLines?.['11']));
  const seAdj = Math.max(0, adjFed - personal - penalty - educator);

  // ---- Net long-term capital gains: 2025 page 2 line 2; 2024 Schedule D line 15 (lines 17c and 21).
  const p2 = num(R['P2-2']);
  const sd15 = num(fed.scheduleD?.lines?.['15']);
  const ltcg = year === 2024 && sd15 !== 0 ? Math.max(0, dollars(sd15)) : p2;
  const ltcgMt = dollars(ltcg * share('7'));

  // ---- Lines 1-15: Montana source ordinary income.
  S['1'] = st('1z') - dollars(educator * share('1z'));
  S['2'] = st('2b') - dollars(penalty * share('2b'));
  S['3'] = st('3b');
  S['4'] = 0; // local income tax refunds only; state income tax refunds are not Montana source income
  S['5'] = st('s1-2a');
  S['6a'] = st('s1-3');
  S['6b'] = dollars(seAdj * share('s1-3', 's1-5', 's1-6'));
  S['6'] = S['6a'] - S['6b'];
  S['7'] = st('7') - ltcgMt;
  S['8'] = st('s1-4');
  S['9'] = st('4b', '5b') - dollars(si('rr2') * share('4b', '5b'));
  S['10a'] = st('s1-5'); S['10b'] = 0; S['10'] = S['10a'];
  S['11a'] = st('s1-6'); S['11b'] = 0; S['11'] = S['11a'];
  S['12'] = st('6b') - dollars(si('rr1') * share('6b'));
  S['13'] = st('s1-7', 's1-8b', 's1-8z');
  // Line 14: Schedule I additions that are income: other states' bond interest of the resident period, nonqualified MSA
  // and first-time homebuyer withdrawals in full.
  S['14'] = dollars(si('muni') * share('2b', '3b')) + si('savingsNq');
  S['15'] = S['1'] + S['2'] + S['3'] + S['4'] + S['5'] + S['6'] + S['7'] + S['8'] + S['9'] + S['10'] + S['11'] + S['12'] + S['13'] + S['14'];

  // ---- Line 16: everywhere ordinary income = Form 1040 line 9 less the adjustments above and net long-term gains.
  // Net operating losses and excess business loss adjustments "are not included in the numerator or denominator" (line 13).
  S['16a'] = dollars(col('9').federal - col('s1-8a').federal - col('s1-8p').federal);
  S['16b'] = dollars(seAdj + penalty + educator);
  S['16c'] = ltcg;
  S['16'] = S['16a'] - S['16b'] - S['16c'];
  const ordRatio = mtRatio(S['15'], S['16']);
  S['17-x1000000'] = Math.round(ordRatio * 1000000);
  S['18'] = num(R['P2-12']);
  S['19'] = dollars(S['18'] * ordRatio);
  S['20'] = ltcg;
  S['21'] = ltcgMt;
  const cgRatio = S['20'] > 0 ? mtRatio(S['21'], S['20']) : 0;
  S['22-x1000000'] = Math.round(cgRatio * 1000000);
  S['23'] = num(R['P2-11']);
  S['24'] = dollars(S['23'] * cgRatio);
  S['25'] = S['19'] + S['24'];

  // ---- Page 1 from line 8.
  const L: Record<string, number> = {};
  L['8'] = S['25'];
  // Schedule III Part I line 1: Part II for a part-year resident (line 3 = Schedule II line 16, line 5 = line 19, line
  // 13 = line 21, line 15 = line 24); a nonresident may not claim it.
  const crHome: MtCreditHome = { income: S['16'], tax: S['19'], ltcg: S['21'], ltcgTax: S['24'] };
  const osc: OtherStateCreditResult = nr ? { total: 0, credited: [], lines: {}, notes: [] } : mtScheduleIIIPartII(ctx, crHome);
  L['SIII-1'] = Math.min(L['8'], dollars(osc.total));
  L['SIII-2-13'] = num(R['SIII-2-13']);
  L['9'] = L['SIII-1'] + L['SIII-2-13'];
  L['10'] = Math.max(0, L['8'] - L['9']);
  // Line 15: Worksheet A, Montana earned income of the resident period (Schedule II lines 1, 6 and 11 while a resident)
  // over federal earned income.
  const E: Record<string, number> = {};
  E['1'] = num(R['EITC-1']);
  E['2'] = num(R['EITC-2']);
  E['3'] = dollars(pos(fed.creditsCalc.eic?.earnedIncome));
  E['4'] = Math.max(0, dollars(col('1z').resident + col('s1-3').resident + col('s1-6').resident));
  E['5-x1000000'] = E['3'] > 0 ? Math.round(Math.min(1, E['4'] / E['3']) * 1000000) : 0;
  E['6'] = E['3'] > 0 ? dollars(E['2'] * Math.min(1, E['4'] / E['3'])) : 0;
  // "Nonresidents do not qualify for the Montana EITC."
  L['15'] = nr ? 0 : E['6'];
  ['11a', '11b', '11c', '11d', '11e', '11', '12', '13', '14', '16', '17', '19'].forEach(k => { L[k] = num(R[k]); });
  L['21'] = L['11'] + L['12'] + L['13'] + L['14'] + L['15'] + L['16'] + L['17'] - L['19'];
  L['22'] = Math.max(0, L['10'] - L['21']);
  L['23'] = Math.max(0, L['21'] - L['10']);
  let left = L['23'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  L['24'] = take(tx.applyToNextYear);
  L['25'] = take(tx.deposit529);
  L['26'] = L['23'] - L['24'] - L['25'];

  const sk = (k: string) => {
    if (year !== 2024) return k;
    const m = /^(\d+)(.*)$/.exec(k);
    return m && Number(m[1]) >= 15 ? `${Number(m[1]) + 1}${m[2]}` : k;
  };
  const lines: Record<string, number> = { ...R, ...L, ...osc.lines };
  Object.entries(S).forEach(([k, v]) => { lines[`SII-${sk(k)}`] = v; });
  Object.entries(E).forEach(([k, v]) => { lines[`EITC-${k}`] = v; });

  const ratioNote = `the ordinary income tax as a resident is multiplied by Montana source ordinary income over everywhere ordinary income (Schedule II, ${ordRatio.toFixed(6)})${S['20'] > 0 ? `, and the net long-term capital gains tax by the Montana share of those gains (${cgRatio.toFixed(6)})` : ''}.`;
  if (nr) {
    notes.unshift(`Nonresident: ${ratioNote}`);
    notes.push('Montana taxes a nonresident on Montana source income (Schedule II): wages for work in Montana, business, farm and rental income from Montana, gains on Montana property, Montana unemployment and lottery winnings. Interest, dividends, pensions, IRAs, alimony and Social Security of a nonresident are not Montana source income.');
    if (ctx.nonresident?.reciprocalWages) notes.push('North Dakota reciprocity: wages a North Dakota resident earned in Montana are not Montana source income (Schedule II line 1). Other Montana income, such as rent, stays taxable.');
    if (E['2'] > 0) notes.push('Nonresidents do not qualify for the Montana EITC (line 15).');
    notes.push('A nonresident may not claim the credit for income taxes paid to another state (Schedule III Part II).');
  } else {
    notes.unshift(`Part-year resident (Montana ${py.label}): ${ratioNote}`);
    if (E['2'] > 0) notes.push('Montana EITC (Worksheet A): multiplied by your Montana earned income of the resident period over your federal earned income.');
  }
  notes.push(...osc.notes);
  if (S['16b'] > 0) notes.push('Adjustments related to producing income (self-employment deductions, the early withdrawal penalty, educator expenses) reduce both the Montana source and the everywhere ordinary income (Schedule II lines 1, 2, 6b and 16b), in the Montana share of the related income.');
  if (S['20'] > 0) notes.push('Montana source net long-term capital gains (Schedule II line 21) are taken in the Montana share of your capital gain line.');
  if (si('otherAdd') || si('recoveries')) notes.push('Schedule I additions you typed are not counted as Montana source income on Schedule II line 14; recoveries are Montana source only by the ratio of the year of the deduction.');
  if (!nr && num(py.lines['9']?.sourced) > 0) notes.push('Montana source income of your nonresident period is in the Montana source amounts (W-2 state lines and assigned items).');

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const credits: StateCredit[] = [
    nonref('other_states', 'SIII-1', 'Credit for income tax paid to another state (Schedule III Part II)', L['SIII-1']),
    nonref('other_nonrefundable', 'SIII-2-13', 'Other nonrefundable credits (Schedule III lines 2-13)', L['SIII-2-13']),
    { id: 'eitc', line: '15', label: 'Montana earned income tax credit, part-year (Worksheet A)', amount: L['15'], refundable: true },
    { id: 'elderly_homeowner_renter', line: '16', label: 'Elderly homeowner/renter credit (Schedule 2EC)', amount: L['16'], refundable: true },
    { id: 'refundable_credits', line: '17', label: 'Refundable credits (Schedule III lines 15-16)', amount: L['17'], refundable: true },
  ].filter(c => c.amount > 0);
  const step = (k: string, label: string): StateLine => ({ line: `SII-${sk(k)}`, label, amount: S[k] ?? 0 });
  const steps: StateLine[] = [
    { line: '7', label: 'Montana taxable income (as a resident)', amount: num(R['7']) },
    step('15', 'Montana source ordinary income'), step('16', 'Everywhere ordinary income'), step('17-x1000000', 'Ordinary income ratio (x 1,000,000)'),
    step('19', 'Montana source ordinary income tax'), step('24', 'Montana source net long-term capital gains tax'),
    { line: '8', label: 'Tax on Montana source income', amount: L['8'] }, { line: '15', label: 'Earned income tax credit', amount: L['15'] },
    { line: '21', label: 'Total payments', amount: L['21'] }, { line: '22', label: 'Tax due', amount: L['22'] }, { line: '26', label: 'Refund', amount: L['26'] },
  ];
  return {
    ...full,
    stateIncome: S['15'],
    taxBeforeCredits: L['8'],
    credits,
    lines,
    steps,
    notes,
    creditedStates: osc.credited.length ? osc.credited : undefined,
    // For another state's credit: Montana source income (ordinary and net long-term gains) and the tax on it less the
    // other nonrefundable credits.
    creditBase: { income: S['15'] + S['21'], tax: Math.max(0, L['8'] - L['SIII-2-13']) },
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'mt-retirement', section: 'adjustments', title: 'Montana retirement and railroad benefits (Schedule I)',
    officialTitle: 'Schedule I: military retirement (Form WMRE), Railroad Retirement Tier I and Tier II',
    shortExplanation: 'Montana taxes pensions, IRAs and Social Security as on your federal return, but exempts Railroad Retirement benefits and lets eligible military retirees subtract up to 50% of military retirement (no more than their Montana wages and business income) and survivors 50% of military survivor benefits (Form WMRE). Mark each 1099-R or RRB-1099 that applies.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R or RRB-1099',
    fields: [
      { key: 'sourceId', label: '1099-R or SSA/RRB-1099 (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Montana treatment', kind: 'select', options: [['taxable', 'Taxable as on the federal return'], ['military', 'Military retirement (Form WMRE)'], ['survivor', 'Military survivor benefit plan (Form WMRE)'], ['rrb_tier2', 'Railroad Retirement Tier II (1099-R / RRB-1099-R)'], ['rrb_tier1', 'Railroad Retirement Tier I (RRB-1099 reported as Social Security)']] },
      { key: 'wmreEligible', label: 'Form WMRE: resident after June 30, 2023 or before receiving the benefit, within the five-year limit', kind: 'check' },
    ],
  },
  {
    key: 'mt-interest', section: 'adjustments', title: 'Montana interest facts (Schedule I)',
    officialTitle: 'Schedule I additions line 1, subtractions line 9 (2024: 11)',
    shortExplanation: 'Montana adds interest on other states\' bonds (1099-INT box 8 and 1099-DIV box 12 are added for you) and subtracts U.S. government interest (1099-INT box 3 is subtracted for you).',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'montanaBondInterest', label: 'Part of box 8 / box 12 interest from Montana bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. government interest in federal income (e.g. fund dividends from Treasuries)', kind: 'money' },
    ],
  },
  {
    key: 'mt-529-deduction', section: 'adjustments', title: 'Montana 529 and ABLE deposits (Schedule I)',
    officialTitle: 'Schedule I lines 16-17 (2024: 18-19)',
    shortExplanation: '529 deposits up to $3,000 per taxpayer in 2024, $4,500 ($9,000 joint) from 2025; ABLE deposits up to $3,000 per taxpayer. A deposit made from this year\'s refund counts next year.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add deposit',
    fields: [
      { key: 'kind', label: 'Account', kind: 'select', options: [['529', '529 family education savings account'], ['able', 'ABLE (529A) account']] },
      { key: 'owner', label: 'Deposited by', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] },
      { key: 'amount', label: 'Deposits this year', kind: 'money' },
    ],
  },
  {
    key: 'mt-msa', section: 'adjustments', title: 'Montana medical savings account (Schedule I Part II)',
    officialTitle: 'Schedule I Part II',
    shortExplanation: 'Contributions to a Montana medical savings account (up to $4,500 per taxpayer in 2024, $4,600 in 2025) and its earnings are subtracted; withdrawals not used for eligible medical expenses are added back.',
    ratingKey: 'adj-hsa', size: 'sm', repeatable: true, addLabel: '+ Add account',
    fields: [
      { key: 'owner', label: 'Account holder', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Your spouse']] },
      { key: 'contributions', label: 'Contributions this year', kind: 'money' },
      { key: 'earnings', label: 'Earnings (interest, dividends, gains)', kind: 'money' },
      { key: 'nonqualifiedWithdrawals', label: 'Withdrawals not used for eligible medical expenses', kind: 'money' },
    ],
  },
  {
    key: 'mt-modifications', section: 'adjustments', title: 'Other Montana additions and subtractions (Schedule I)',
    officialTitle: 'Schedule I Part I',
    shortExplanation: 'Other Schedule I items: active-duty military pay, exempt tribal income (Form ETM), state income tax deducted in business income, recoveries, credit expenses, and the coded business subtractions.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add modification',
    fields: [
      { key: 'kind', label: 'Modification', kind: 'select', options: [
        ['military_pay', 'Subtraction: active-duty military salary in federal income'], ['tribal', 'Subtraction: exempt tribal income (Form ETM)'],
        ['recoveries_no_benefit', 'Subtraction: recoveries that did not reduce Montana tax'], ['fthb_earnings', 'Subtraction: first-time homebuyer account earnings (pre-2024 deposits)'],
        ['recycle', 'Subtraction: 10% of recycled material purchases (Form RCYL)'], ['federal_credit_expenses', 'Subtraction: business expenses disallowed by a federal credit'],
        ['cannabis', 'Subtraction: cannabis business expenses (IRC 280E)'], ['misc_sub', 'Subtraction: business sales and other coded subtractions (line 21)'],
        ['transition_sub', 'Subtraction: 2024 transition adjustment'],
        ['business_state_tax', 'Addition: state income tax deducted in business income (PTE tax, royalty withholding)'], ['recoveries', 'Addition: recoveries of amounts that reduced Montana tax'],
        ['credit_expenses', 'Addition: expenses used to claim a Montana credit'], ['fthb_nonqualified', 'Addition: first-time homebuyer account nonqualified withdrawal'],
        ['other_add', 'Addition: other coded additions (line 6)'], ['transition_add', 'Addition: 2024 transition adjustment'],
        ['federal_tax_recovery', 'Addition: 2024 recovery of federal income tax deducted in 2023']] },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'mt-elderly-homeowner-credit', section: 'credits', title: 'Montana elderly homeowner/renter credit (Schedule 2EC)',
    officialTitle: 'Schedule 2EC • Form 2 line 16 • up to $1,150',
    shortExplanation: 'A refundable credit for people 62 or older with gross household income under $45,000. Gross household income is Schedule 2EC lines 1-17: all income of every household member, taxable or not (wages, interest, dividends, the gross IRA, pension and Social Security amounts, gains, refundable credits received, assistance).',
    ratingKey: 'itemized-salt', size: 'lg',
    fields: [
      { key: 'ninemonths', label: 'I lived in Montana at least nine months this year', kind: 'check' },
      { key: 'sixmonths', label: 'I occupied a Montana residence as a renter, owner or lessee at least six months', kind: 'check' },
      { key: 'grossHouseholdIncome', label: 'Gross household income (Schedule 2EC line 18)', kind: 'money' },
      { key: 'propertyTaxBilled', label: 'Property tax billed on your Montana residence and up to one acre', kind: 'money' },
      { key: 'rentPaid', label: 'Rent paid for your Montana residence', kind: 'money' },
    ],
  },
  {
    key: 'mt-credits', section: 'credits', title: 'Montana other credits, payments and contributions',
    officialTitle: 'Form 2 lines 9, 11c-11e, 17, 19, 24-25',
    shortExplanation: 'The EITC and the elderly homeowner/renter credit are figured for you. Enter credits from Schedule III, pass-through entity tax and K-1 withholding, Schedule IV contributions and taxes, and how to use an overpayment.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'nonrefundableCredits', label: 'Schedule III lines 2-13: nonrefundable credits (endowment, apprenticeship, trades education, ...)', kind: 'money' },
      { key: 'refundableCredits', label: 'Schedule III lines 15-16: adoption and unlocking public lands credits', kind: 'money' },
      { key: 'pteCredit', label: 'Line 11c: pass-through entity tax credit (Montana Schedule K-1)', kind: 'money' },
      { key: 'k1Withholding', label: 'Line 11d: withholding from Montana Schedules K-1', kind: 'money' },
      { key: 'loanOutWithholding', label: 'Line 11e: loan-out withholding (Form LOWCERT)', kind: 'money' },
      { key: 'scheduleIV', label: 'Line 19: voluntary contributions, penalties, interest and recapture taxes (Schedule IV)', kind: 'money' },
      lumpSumInTypedAmountField('the Schedule IV amount'),
      { key: 'applyToNextYear', label: 'Line 24: overpayment to apply to next year\'s estimated tax', kind: 'money' },
      { key: 'deposit529', label: 'Line 25: overpayment to deposit into a 529 or 529A account', kind: 'money' },
      { key: 'localIncomeTaxPaid', label: 'Local income tax in Schedule A line 5a not on a W-2 (itemizers)', kind: 'money' },
      { key: 'wmreOtherMontanaIncome', label: 'Form WMRE line 4: Montana partnership and S corporation income (farm profit is read from Schedule F)', kind: 'money' },
      { key: 'wmreTypedIncomeIncludesFarm', label: 'Form WMRE: does the amount above already include your farm profit (Schedule F)?', kind: 'select', options: [['', 'Not answered'], ['no', 'No: add it from my federal return'], ['yes', 'Yes: do not add it']] },
      { key: 'wmreMaterialParticipationInBusiness', label: 'Form WMRE line 3: do you materially participate in the business (Schedule C)? Passive income does not count', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes, in all of them'], ['some', 'In some of them'], ['no', 'No']] },
      { key: 'wmreProfitOfBusinessesWithParticipation', label: 'Form WMRE line 3: if in some of them, the profit of those', kind: 'money' },
      { key: 'wmreMaterialParticipationInFarm', label: 'Form WMRE line 5: do you materially participate in the farm (Schedule F)?', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
      { key: 'volunteerResponders', label: '2026: number of qualified volunteer firefighters / emergency care providers on the return', kind: 'number' },
      { key: 'tribalOrAgOrg', label: 'Enrolled tribal member on your reservation, or member of a 501(d) agricultural organization', kind: 'check' },
    ],
  },
  { ...paymentsPanel('MT'), title: 'Montana estimated and other payments', officialTitle: 'Form 2 lines 12-14' },
];

/** The old table's deduction for the pre-M2 nonresident approximation. */
const LEGACY_DEDUCTION: Record<MtSchedule, number> = { single: 14600, joint: 29200, hoh: 21900 };

export const MT: StateModule<MtYearRules> = {
  code: 'MT',
  name: 'Montana',
  forms: { resident: 'Form 2', nonresident: 'Form 2 with Schedule II' },
  years: MT_RULES,
  computeResident: computeMt,
  partYear: { method: 'income_ratio', form: 'Form 2 with Schedule II (part-year resident)', compute: computeMtPartYear },
  nonresident: { method: 'income_ratio', form: 'Form 2 with Schedule II (nonresident)', compute: computeMtPartYear },
  otherStateCredit: {
    form: 'Schedule III Part II',
    compute: (ctx, _rules, home) => mtScheduleIIIPartII(ctx, home),
  },
  // Not used while `nonresident` is set. Pre-M2: Montana-source income less the old table's deduction, on the year's
  // ordinary rates.
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = mtFilingStatus(status);
    const deduction = LEGACY_DEDUCTION[scheduleOf(st)];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: mtOrdinaryTax(taxable, st, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // Form 2 starts from federal taxable income since 2024 (its instructions). Form 2 Schedule II line 13: net operating losses
    // are not in the ratio's numerator or denominator.
    netOperatingLoss: {
      kind: 'follows_federal',
      // Schedule III Part II line 3: a part-year resident uses Schedule II line 16, a full-year resident Form 1040 line 9, which
      // holds the deduction.
      comparedIncomeWithoutDeduction: { residencyOfReturns: ['part_year', 'nonresident'], sentenceOnReturn: 'It lowers your federal taxable income, where Form 2 starts, but Montana leaves it out of the Montana source income ratio.' },
    },
  },
  // North Dakota, wages only (2024 and 2025 Form 2 instructions, "North Dakota Reciprocity").
  reciprocalWith: MT_RECIPROCAL,
  panels: PANELS,
};
