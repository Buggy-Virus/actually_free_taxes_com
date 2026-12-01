/**
 * Hawaii (WP-S4): resident Form N-11 for tax years 2024, 2025 and 2026, line by line, with the Hawaii itemized deduction
 * worksheets (A-1 to A-6 and the Total Itemized Deductions Worksheet), the tax table, rate schedules and Tax on Capital
 * Gains Worksheet, Form N-311 (food/excise credit), Schedule X (renters and dependent care credits), Form N-356 (earned
 * income tax credit) and the refundable-before-nonrefundable credit order of lines 28-36.
 *
 * Sources, read 2026-11-30 on files.hawaii.gov/tax/forms/<year>/:
 * - n11ins.pdf (2024, 2025): filing requirements, filing status, exemptions, lines 7-53, the worksheets on pages 31-34,
 *   the tax table (pages 36-47; 1,996 rows in 2024 and 1,980 in 2025 read, all matching the rule in hiTax) and the
 *   rate schedules (page 48); n11_i.pdf (the form); schx_i.pdf (Schedule X); n311_i.pdf; n356_i.pdf; schcr_i.pdf.
 * - 2026: Act 46, SLH 2024 (data.capitol.hawaii.gov, SLH2024_Act46.pdf): the standard deduction for taxable years after
 *   December 31, 2025 ($8,000 single / MFS, $12,000 head of household, $16,000 joint) and the rate schedules for years
 *   after December 31, 2024 (unchanged until 2027); Act 163, SLH 2023 (SLH2023_Act163.pdf): the 40% EITC, the
 *   $10,000 / $20,000 dependent care limits and the food/excise schedule apply until the Act is repealed on December
 *   31, 2027. Act 24, SLH 2026 changes the brackets from tax year 2027 (DOTAX-hosted UHERO draft report, October 2026).
 *   The 2026 N-11 is not published: the tax table, the $1,144 exemption, the military reserve exclusion and the
 *   worksheet thresholds are carried from 2025 (listed in `provisional`).
 *
 * Hawaii starts from federal AGI, adds and subtracts Hawaii modifications (lines 8-19), subtracts Hawaii itemized
 * deductions (its own worksheets, no SALT cap, with an overall limitation) or the Hawaii standard deduction, and
 * $1,144 per exemption, and reads the tax from the tax table below $100,000 or the rate schedules, or the capital gains
 * worksheet (7.25% on net capital gain). Refundable credits reduce the tax first (line 34) and nonrefundable credits
 * are limited to what is left: the shared engine applies nonrefundable credits first, so the module passes the
 * nonrefundable credits already limited to line 34.
 *
 * Left to other packages: part-year and nonresident returns (Form N-15; WP-M1, WP-M2), the credit for tax paid to
 * another state (WP-M2: Schedule CR line 12 uses the old generic formula), TDI (WP-P1) and the return itself (WP-O3).
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, num, panelRows, paymentsFromPanel, paymentsPanel, pos, stateWithholding } from './common.js';

const DOTAX = 'https://files.hawaii.gov/tax/forms';
type HiSched = 'single' | 'joint' | 'hoh';
type HiKey = 'single' | 'joint' | 'mfs' | 'hoh' | 'qss';

export interface HiYearRules extends StateYearRulesBase {
  /** Rate schedules I-III: the upper limit of each bracket (the last is open), with the 12 rates. */
  limits: Record<HiSched, number[]>;
  rates: number[];
  /** Tax table below this taxable income: $50 rows, tax at the midpoint from the printed schedule. */
  tableLimit: number;
  /** Line 23. */
  standardDeduction: { single: number; joint: number; hoh: number };
  /** Standard deduction of a dependent: the greater of this and earned income, up to the full amount. */
  dependentMinimum: number;
  /** Line 25: per exemption; disability exemption (in lieu of the others). */
  exemption: number;
  disabilityExemption: number;
  /** Tax on Capital Gains Worksheet line 12 and the 7.25% rate. */
  capitalGains: { threshold: Record<HiSched, number>; rate: number };
  /** Total Itemized Deductions Worksheet: AGI threshold (MFS half), 80% and 3%. */
  itemizedLimit: { threshold: number; mfsThreshold: number };
  /** Worksheet A-2 line 5: state income taxes deductible only below these federal AGI amounts. */
  stateTaxAgiLimit: Record<HiSched, number>;
  /** Line 15: military reserve / National Guard exclusion per person. */
  reserveExclusion: number;
  /** Line 16: individual housing account deduction (joint). */
  housingAccount: { single: number; joint: number };
  /** Form N-311: federal AGI limit (single, others) and credit per exemption by AGI (`under` limits). */
  foodExcise: { single: { under: number; credit: number }[]; other: { under: number; credit: number }[] };
  /** Schedule X Part I: AGI limit, rent minimum, credit per exemption. */
  renters: { agiLimit: number; minRent: number; perExemption: number };
  /** Schedule X Part II: expense limits and the decimal by Hawaii AGI (`upTo` inclusive). */
  dependentCare: { one: number; twoOrMore: number; decimals: { upTo: number; rate: number }[] };
  /** Form N-356: share of the federal EIC. */
  eitcShare: number;
  /** Line 31. */
  childRestraint: number;
  provisional: string[];
}

const RATES = [0.014, 0.032, 0.055, 0.064, 0.068, 0.072, 0.076, 0.079, 0.0825, 0.09, 0.10, 0.11];
const S24 = [2400, 4800, 9600, 14400, 19200, 24000, 36000, 48000, 150000, 175000, 200000];
const S25 = [9600, 14400, 19200, 24000, 36000, 48000, 125000, 175000, 225000, 275000, 325000];
const scale = (a: number[], m: number) => a.map(x => x * m);

const FOOD = { // Form N-311 line 7 (2024, 2025; Act 163, SLH 2023)
  single: [{ under: 15000, credit: 220 }, { under: 20000, credit: 200 }, { under: 25000, credit: 170 }, { under: 30000, credit: 140 }, { under: 40000, credit: 110 }],
  other: [{ under: 15000, credit: 220 }, { under: 20000, credit: 200 }, { under: 25000, credit: 170 }, { under: 30000, credit: 140 }, { under: 40000, credit: 110 }, { under: 50000, credit: 90 }, { under: 60000, credit: 70 }],
};

const COMMON = {
  rates: RATES,
  tableLimit: 100000, // Line 27: "If your taxable income is less than $100,000, you MUST use the Tax Table"
  dependentMinimum: 500, // Standard Deduction for Dependents, line B
  exemption: 1144, // Line 25
  disabilityExemption: 7000,
  capitalGains: { threshold: { single: 24000, hoh: 36000, joint: 48000 }, rate: 0.0725 }, // Tax on Capital Gains Worksheet
  itemizedLimit: { threshold: 166800, mfsThreshold: 83400 }, // Total Itemized Deductions Worksheet line 7
  stateTaxAgiLimit: { single: 100000, hoh: 150000, joint: 200000 }, // Worksheet A-2 line 5 note
  housingAccount: { single: 5000, joint: 10000 }, // Line 16
  foodExcise: FOOD,
  renters: { agiLimit: 30000, minRent: 1000, perExemption: 50 }, // Schedule X Part I
  dependentCare: { one: 10000, twoOrMore: 20000, decimals: [{ upTo: 25000, rate: 0.25 }, { upTo: 30000, rate: 0.24 }, { upTo: 35000, rate: 0.23 }, { upTo: 40000, rate: 0.22 }, { upTo: 45000, rate: 0.21 }, { upTo: 50000, rate: 0.20 }, { upTo: Infinity, rate: 0.15 }] },
  eitcShare: 0.4, // Form N-356 line 3
  childRestraint: 25, // Line 31
};

export const HI_RULES: Partial<Record<TaxYear, HiYearRules>> = {
  2024: {
    sources: [`${DOTAX}/2024/n11ins.pdf`, `${DOTAX}/2024/n11_i.pdf`, `${DOTAX}/2024/schx_i.pdf`, `${DOTAX}/2024/n311_i.pdf`, `${DOTAX}/2024/n356_i.pdf`],
    limits: { single: S24, joint: scale(S24, 2), hoh: scale(S24, 1.5) }, // 2024 Tax Rate Schedules I-III (page 48)
    standardDeduction: { single: 4400, joint: 8800, hoh: 6424 },
    reserveExclusion: 8082, // Line 15 (2024)
    ...COMMON,
    provisional: [],
  },
  2025: {
    sources: [`${DOTAX}/2025/n11ins.pdf`, `${DOTAX}/2025/n11_i.pdf`, `${DOTAX}/2025/schx_i.pdf`, `${DOTAX}/2025/n311_i.pdf`, `${DOTAX}/2025/n356_i.pdf`],
    limits: { single: S25, joint: scale(S25, 2), hoh: scale(S25, 1.5) }, // 2025 Tax Rate Schedules (Act 46)
    standardDeduction: { single: 4400, joint: 8800, hoh: 6424 },
    reserveExclusion: 8636, // Line 15 (2025)
    ...COMMON,
    provisional: [],
  },
  2026: {
    sources: ['https://data.capitol.hawaii.gov/sessions/sessionlaws/Years/SLH2024/SLH2024_Act46.pdf', 'https://data.capitol.hawaii.gov/sessions/sessionlaws/Years/SLH2023/SLH2023_Act163.pdf', `${DOTAX}/2025/n11ins.pdf`],
    limits: { single: S25, joint: scale(S25, 2), hoh: scale(S25, 1.5) }, // Act 46: the 2025 schedules apply until 2027
    standardDeduction: { single: 8000, joint: 16000, hoh: 12000 }, // Act 46 section 1, (F)
    reserveExclusion: 8636,
    ...COMMON,
    provisional: [
      'The 2026 Hawaii Form N-11 is not published yet: the tax table is built as in 2024 and 2025 from the rate schedules Act 46 sets for 2026, and the $1,144 exemption, the military reserve exclusion and the worksheet thresholds are the 2025 ones.',
    ],
  },
};

/** Form N-11 filing status (ovals 1-5) and its rate schedule. */
export function hiFilingStatus(status: FilingStatus): { code: string; label: string; key: HiKey; sched: HiSched } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing joint return', key: 'joint', sched: 'joint' };
    case 'married_separate': return { code: '3', label: 'Married filing separate return', key: 'mfs', sched: 'single' };
    case 'head_of_household': return { code: '4', label: 'Head of household', key: 'hoh', sched: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', key: 'qss', sched: 'joint' };
    default: return { code: '1', label: 'Single', key: 'single', sched: 'single' };
  }
}

/**
 * Tax from a rate schedule as printed: each bracket's base is the cumulative tax rounded to whole dollars (this
 * reproduces every base printed on page 48 of the 2024 and 2025 booklets), plus the bracket rate on the excess. Not rounded.
 */
export function hiScheduleTax(x: number, sched: HiSched, rules: HiYearRules): number {
  const lim = rules.limits[sched];
  let exact = 0;
  let lo = 0;
  for (let i = 0; i < rules.rates.length; i++) {
    const hi = i < lim.length ? lim[i] : Infinity;
    if (x <= hi) return dollars(exact) + (x - lo) * rules.rates[i];
    exact += (hi - lo) * rules.rates[i];
    lo = hi;
  }
  return 0;
}

/** Tax table ($50 rows, tax at the row midpoint, whole dollars) below $100,000; the rate schedule above. */
export function hiTax(taxable: number, sched: HiSched, rules: HiYearRules): number {
  const x = Math.max(0, taxable);
  if (x < rules.tableLimit) return dollars(hiScheduleTax(Math.floor(x / 50) * 50 + 25, sched, rules));
  return dollars(hiScheduleTax(x, sched, rules));
}

type RetireKind = 'taxable' | 'pension';

function computeHi(ctx: StateContext, rules: HiYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = hiFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint';
  const mfs = st.key === 'mfs';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const W: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'hi-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || person(who).claimedAsDependent);
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const personFacts = (who: PersonRole) => panelRows(ctx, 'hi-person-facts').find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who) || {};
  const typed = panelRows(ctx, 'hi-modifications');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));
  const dependentFiler = claimable('taxpayer');

  // ---- Exemptions, lines 6a-6e.
  const spouseOn = joint || (mfs && !!facts.spouseNoIncome);
  lines['6a'] = dependentFiler ? 0 : 1 + (is65('taxpayer') ? 1 : 0);
  lines['6b'] = spouseOn && !(joint && claimable('spouse')) ? 1 + (is65('spouse') ? 1 : 0) : 0;
  const depCalc = fed.dependentsCalc;
  const deps = depCalc.fromList ? depCalc.people.filter(p => p.dependent) : [];
  const depCount = depCalc.fromList ? deps.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  lines['6c'] = dependentFiler ? 0 : depCount;
  lines['6e'] = lines['6a'] + lines['6b'] + lines['6c'];

  lines['7'] = dollars(num(fed.agiCalc.result));
  // ---- Additions, lines 8-11.
  lines['8'] = dollars((ctx.input.w2s || []).reduce((s, w) => s + (w.states || []).filter(x => (x.state || '').toUpperCase() === 'HI').reduce((t, x) => t + Math.max(0, num(x.stateWages) - num(w.box1)), 0), 0));
  const interestFacts = panelRows(ctx, 'hi-interest-facts');
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) - pos(src.taxExemptBondPremium) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  lines['9'] = dollars(Math.max(0, muni - interestFacts.reduce((s, r) => s + pos(r.hawaiiBondInterest), 0)) + interestFacts.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  lines['10'] = typedSum('10');
  lines['11'] = lines['8'] + lines['9'] + lines['10'];
  lines['12'] = lines['7'] + lines['11'];
  // ---- Subtractions, lines 13-19.
  const retire = panelRows(ctx, 'hi-retirement');
  lines['13'] = dollars((fed.retirementDistributions || []).reduce((s, d) => {
    if (d.line === 'none') return s;
    const kind = String((retire.find(r => String(r.sourceId) === String(d.id)) || {}).kind || 'taxable') as RetireKind;
    // Early distributions (code 1) do not qualify.
    return s + (kind === 'pension' && !d.codes.includes('1') ? pos(d.taxable) : 0);
  }, 0));
  lines['14'] = dollars(pos(fed.socialSecurity?.taxable));
  lines['15'] = dollars(people.reduce((s, w) => s + Math.min(rules.reserveExclusion, pos(personFacts(w).reservePay)), 0));
  lines['16'] = Math.min(joint ? rules.housingAccount.joint : rules.housingAccount.single, dollars(pos(facts.housingAccountPayments)));
  lines['17'] = typedSum('17');
  W['S-a'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + interestFacts.reduce((s, r) => s + pos(r.usObligationOther), 0));
  lines['18'] = W['S-a'] + typedSum('18');
  lines['19'] = lines['13'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] + lines['18'];
  lines['20'] = lines['12'] - lines['19'];
  const hiAgi = lines['20'];

  // ---- Itemized deductions (Worksheets A-1 to A-6) and the Total Itemized Deductions Worksheet.
  const sa = fed.itemizedCalc.scheduleALines || {};
  const misc = panelRows(ctx, 'hi-itemized')[0] || {};
  W['A-1'] = dollars(pos(sa['1']));
  W['A-3'] = dollars(Math.max(0, hiAgi * 0.075));
  W['A-4'] = Math.max(0, W['A-1'] - W['A-3']);
  const taxLimit = rules.stateTaxAgiLimit[st.sched];
  W['A-5'] = lines['7'] < taxLimit ? dollars(pos(sa['5a'])) : 0;
  W['A-6'] = dollars(pos(sa['5b']));
  W['A-7'] = dollars(pos(sa['5c']));
  W['A-9'] = W['A-5'] + W['A-6'] + W['A-7'];
  W['A-13'] = dollars(pos(sa['9']));
  W['A-14'] = dollars(pos(sa['8a']) + pos(sa['8b']) + pos(sa['8d'])) + W['A-13'];
  W['A-18'] = dollars(pos(fed.itemizedCalc.charity));
  W['A-22'] = 0;
  W['A-26'] = dollars(pos(misc.employeeExpenses) + pos(misc.taxPrepFees) + pos(misc.otherExpenses));
  W['A-28'] = dollars(Math.max(0, hiAgi * 0.02));
  W['A-29'] = Math.max(0, W['A-26'] - W['A-28']);
  W['A-30'] = dollars(pos(sa['16']));
  W['A-31'] = W['A-29'] + W['A-30'];
  W['A-32'] = W['A-4'] + W['A-9'] + W['A-14'] + W['A-18'] + W['A-22'] + W['A-31'];
  const threshold = mfs ? rules.itemizedLimit.mfsThreshold : rules.itemizedLimit.threshold;
  W['T-1'] = W['A-32'];
  W['T-3'] = W['A-4'] + W['A-13'] + W['A-22'] + W['A-30'];
  W['T-11'] = W['T-1'];
  if (W['T-3'] < W['T-1'] && hiAgi > threshold) {
    W['T-5'] = dollars((W['T-1'] - W['T-3']) * 0.8);
    W['T-9'] = dollars((hiAgi - threshold) * 0.03);
    W['T-10'] = Math.min(W['T-5'], W['T-9']);
    W['T-11'] = W['T-1'] - W['T-10'];
  }
  // ---- Line 23: standard deduction (limited for a dependent).
  const full = st.sched === 'joint' ? rules.standardDeduction.joint : st.sched === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.single;
  let standard = full;
  if (dependentFiler) {
    const earned = pos(fed.personIncome?.taxpayer?.wages) + Math.max(0, num(fed.personIncome?.taxpayer?.selfEmploymentProfit)) - pos((fed.schedule1Lines || {})['15']);
    standard = Math.min(full, Math.max(rules.dependentMinimum, dollars(earned)));
    lines['SD-E'] = standard;
  }
  const itemize = W['T-11'] > standard || (mfs && !!facts.spouseItemizes);
  if (itemize) { lines['21a'] = W['A-4']; lines['21b'] = W['A-9']; lines['21c'] = W['A-14']; lines['21d'] = W['A-18']; lines['21e'] = W['A-22']; lines['21f'] = W['A-31']; lines['22'] = W['T-11']; } else lines['23'] = standard;
  lines['24'] = hiAgi - (itemize ? lines['22'] : standard);
  // ---- Line 25: exemptions (disability exemption in lieu of the others).
  const disabled = (w: PersonRole) => !!personFacts(w).disabilityCertified;
  const exPeople: PersonRole[] = dependentFiler ? [] : (spouseOn ? ['taxpayer', 'spouse'] : ['taxpayer']);
  if (exPeople.some(disabled)) {
    lines['25'] = exPeople.reduce((s, w) => s + (disabled(w) ? rules.disabilityExemption : rules.exemption * (1 + (is65(w) ? 1 : 0))), 0);
    lines['25-disability'] = 1;
  } else {
    lines['25'] = lines['6e'] * rules.exemption;
  }
  lines['26'] = Math.max(0, lines['24'] - lines['25']);

  // ---- Line 27: tax table / schedule, or the Tax on Capital Gains Worksheet.
  const regular = hiTax(lines['26'], st.sched, rules);
  let tax = regular;
  const sd = fed.scheduleD?.lines || {};
  const il = fed.incomeLines || {};
  const ltcg = num(sd['15'] ?? il['7']);
  const netGain = num(sd['16'] ?? il['7']);
  if (lines['26'] > rules.capitalGains.threshold[st.sched] && ltcg > 0 && netGain > 0) {
    W['CG-1'] = lines['26'];
    W['CG-2'] = dollars(ltcg);
    W['CG-3'] = typedSum('CG-LT');
    W['CG-4'] = W['CG-2'] + W['CG-3'];
    W['CG-5'] = dollars(netGain);
    W['CG-6'] = typedSum('CG-ST');
    W['CG-7'] = W['CG-3'] + W['CG-5'] + W['CG-6'];
    W['CG-8'] = Math.min(W['CG-4'], W['CG-7']);
    W['CG-10'] = W['CG-8'];
    if (W['CG-10'] > 0) {
      W['CG-11'] = W['CG-1'] - W['CG-10'];
      W['CG-12'] = rules.capitalGains.threshold[st.sched];
      W['CG-13'] = Math.max(W['CG-11'], W['CG-12']);
      W['CG-14'] = W['CG-1'] - W['CG-13'];
      W['CG-15'] = hiTax(W['CG-13'], st.sched, rules);
      W['CG-16'] = dollars(W['CG-14'] * rules.capitalGains.rate);
      W['CG-17'] = W['CG-15'] + W['CG-16'];
      W['CG-18'] = regular;
      W['CG-19'] = Math.min(W['CG-17'], W['CG-18']);
      tax = W['CG-19'];
      if (W['CG-17'] < W['CG-18']) lines['27a'] = W['CG-14'];
    }
  }
  lines['27'] = tax;

  // ---- Refundable credits, lines 28-33.
  // Line 28: Form N-311 food/excise credit.
  const F: Record<string, number> = {};
  const qualified = lines['6a'] > 0 ? 1 + (spouseOn && !(joint && claimable('spouse')) ? 1 : 0) + depCount : 0;
  F['2'] = dependentFiler ? 0 : qualified;
  F['6'] = lines['7'] + (mfs ? dollars(pos(facts.spouseAgi)) : 0);
  const table = st.key === 'single' ? rules.foodExcise.single : rules.foodExcise.other;
  const row = table.find(r => F['6'] < r.under);
  F['7'] = row ? row.credit : 0;
  F['9'] = facts.notInHawaii9Months ? 0 : F['2'] * F['7'];
  lines['28'] = F['9'];
  // Line 29: Schedule X Part I, renters credit.
  const X: Record<string, number> = {};
  const rent = panelRows(ctx, 'hi-renters')[0];
  if (rent && !dependentFiler) {
    X['1'] = hiAgi + (mfs ? dollars(pos(facts.spouseAgi)) : 0);
    X['7'] = dollars(pos(rent.rent) - pos(rent.exclusions));
    if (X['1'] < rules.renters.agiLimit && X['7'] > rules.renters.minRent && !facts.notInHawaii9Months) {
      X['8'] = qualified;
      X['9'] = is65('taxpayer') ? 1 : 0;
      X['10'] = spouseOn && is65('spouse') ? 1 : 0;
      X['11'] = X['8'] + X['9'] + X['10'];
      X['12'] = X['11'] * rules.renters.perExemption;
    }
  }
  lines['29'] = X['12'] || 0;
  // Line 30: Schedule X Part II, dependent care credit (benefits from W-2 box 10 are not taken into account).
  const care = pos(ctx.input.dependents?.childCareExpenses);
  if (care > 0 && !dependentFiler && (!mfs || facts.mfsCareEligible)) {
    const qp = depCalc.fromList ? depCalc.people.filter(p => p.careQualifyingPerson).length : 1;
    X['22'] = dollars(Math.min(care, qp >= 2 ? rules.dependentCare.twoOrMore : rules.dependentCare.one));
    X['23'] = dollars(pos(fed.personIncome?.taxpayer?.earnedIncome));
    X['24'] = joint ? dollars(pos(fed.personIncome?.spouse?.earnedIncome)) : X['23'];
    X['25'] = Math.min(X['22'], X['23'], X['24']);
    X['26'] = hiAgi;
    const dec = rules.dependentCare.decimals.find(d => hiAgi <= d.upTo) || rules.dependentCare.decimals[rules.dependentCare.decimals.length - 1];
    X['27'] = Math.round(dec.rate * 100);
    X['28'] = qp > 0 ? dollars(X['25'] * dec.rate) : 0;
    const benefits = fed.w2Summary ? pos(fed.w2Summary.dependentCareBenefits.taxpayer) + pos(fed.w2Summary.dependentCareBenefits.spouse) : 0;
    if (benefits > 0) notes.push('Dependent care benefits (W-2 box 10) are not yet taken into Schedule X Part II; check the credit.');
  }
  lines['30'] = X['28'] || 0;
  lines['31'] = facts.childRestraint ? rules.childRestraint : 0;
  // Line 32: Schedule CR refundable credits: EITC (Form N-356, 40% of the federal EIC) and typed credits.
  const E: Record<string, number> = {};
  E['2'] = dollars(pos(fed.creditsCalc.eitc));
  E['3'] = dollars(E['2'] * rules.eitcShare);
  const crRefundTyped = typedSum('CR-refundable');
  lines['CR-8'] = E['3'];
  lines['CR-11'] = E['3'] + crRefundTyped;
  lines['32'] = lines['CR-11'];
  lines['33'] = lines['28'] + lines['29'] + lines['30'] + lines['31'] + lines['32'];
  lines['34'] = lines['27'] - lines['33'];
  // ---- Line 35: nonrefundable credits, limited to line 34 (zero when line 34 is zero or less).
  const osc = legacyOtherStateCredit(ctx, lines['27'], Math.max(0, hiAgi));
  lines['CR-12'] = dollars(osc.total);
  lines['CR-other'] = typedSum('CR-nonrefundable');
  lines['CR-33'] = lines['CR-12'] + lines['CR-other'];
  lines['35'] = Math.min(lines['CR-33'], Math.max(0, lines['34']));
  lines['36'] = lines['34'] - lines['35'];

  // ---- Payments, lines 37-49.
  const wh = stateWithholding(ctx);
  lines['37'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '38', priorYearOverpayment: '39', extension: '40' });
  ['estimated', 'prior_year_overpayment', 'extension'].forEach((id, i) => { lines[String(38 + i)] = dollars(other.filter(p => p.id === id).reduce((s, p) => s + p.amount, 0)); });
  lines['41'] = lines['37'] + lines['38'] + lines['39'] + lines['40'];
  lines['42'] = lines['36'] < 0 ? lines['41'] - lines['36'] : Math.max(0, lines['41'] - lines['36']);
  const pay = panelRows(ctx, 'hi-payments')[0] || {};
  const contrib = (pay.schools ? 2 : 0) * (joint ? 2 : 1) + (pay.libraries ? 5 : 0) * (joint ? 2 : 1) + (pay.childrenFund ? 5 : 0) * (joint ? 2 : 1);
  lines['44'] = Math.min(lines['42'], contrib);
  lines['45'] = lines['42'] - lines['44'];
  lines['46'] = Math.min(lines['45'], dollars(pos(pay.applyToNextYear)));
  lines['47a'] = lines['45'] - lines['46'];
  lines['48'] = Math.max(0, lines['36'] - lines['41']);
  if (lines['44'] + lines['46'] > 0) notes.push(`$${lines['44'] + lines['46']} of the overpayment goes to contributions or next year's estimated tax (lines 44, 46).`);

  // ---- Filing requirement (gross income thresholds).
  if (lines['7'] <= standard + lines['25'] && lines['41'] === 0 && lines['33'] === 0) notes.push('Income is below the Hawaii filing threshold for your status: a return is needed only to claim refundable credits or a refund.');
  rules.provisional.forEach(n => notes.push(n));

  // The engine adds refundable credits to payments and limits nonrefundable credits to the tax; passing the
  // nonrefundable credits already limited to line 34 gives Hawaii's order (lines 33-36).
  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  const otherStatesAllowed = Math.min(lines['CR-12'], lines['35']);
  const credits: StateCredit[] = [
    nonref('other_states', 'CR-12', 'Income tax paid to another state (generic formula until WP-M2)', otherStatesAllowed),
    nonref('schedule_cr', '35', 'Other nonrefundable credits (Schedule CR)', lines['35'] - otherStatesAllowed),
    refund('food_excise', '28', 'Refundable food/excise tax credit (Form N-311)', lines['28']),
    refund('renters', '29', 'Credit for low-income household renters (Schedule X Part I)', lines['29']),
    refund('dependent_care', '30', 'Credit for child and dependent care expenses (Schedule X Part II)', lines['30']),
    refund('child_restraint', '31', 'Credit for child passenger restraint system', lines['31']),
    refund('eitc', 'CR-8', 'Earned income tax credit (Form N-356, 40% of the federal EIC)', E['3']),
    refund('schedule_cr_refundable', '32', 'Other refundable credits (Schedule CR)', crRefundTyped),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['37'] > 0) payments.push({ id: 'withholding', line: '37', label: 'Hawaii income tax withheld', amount: lines['37'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = lines['44'] ? [{ line: '44', label: 'Contributions from the refund', amount: lines['44'] }] : [];

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('7', 'Federal adjusted gross income'), step('11', 'Hawaii additions'), step('19', 'Hawaii subtractions'),
    step('20', 'Hawaii adjusted gross income'), itemize ? step('22', 'Itemized deductions') : step('23', 'Standard deduction'),
    step('25', `Exemptions (${lines['6e']} x $${rules.exemption}${lines['25-disability'] ? ', disability exemption' : ''})`),
    step('26', 'Taxable income'), step('27', `Tax${lines['27a'] ? ' (capital gains worksheet)' : ''}`), step('33', 'Refundable credits'),
    step('34', 'Adjusted tax liability'), step('35', 'Nonrefundable credits'), step('36', 'Balance'), step('37', 'Hawaii income tax withheld'),
    step('41', 'Total payments'), step('47a', 'Refund'), step('48', 'Amount you owe'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form N-11 line 7: federal adjusted gross income', amount: lines['7'] },
    stateIncome: hiAgi,
    deductions: itemize ? lines['22'] : standard,
    exemptions: lines['25'],
    taxableIncome: lines['26'],
    taxBeforeCredits: lines['27'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(W).map(([k, v]) => [`W-${k}`, v])),
      Object.fromEntries(Object.entries(F).map(([k, v]) => [`N311-${k}`, v])),
      Object.fromEntries(Object.entries(X).map(([k, v]) => [`X-${k}`, v])),
      Object.fromEntries(Object.entries(E).map(([k, v]) => [`N356-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
  };
}

const TYPED_LINES: [string, string][] = [
  ['10', 'Line 10: other Hawaii additions (Hawaii Additions Worksheet: IHA distributions, depreciation, Form 2555 exclusion, 529 K-12 distributions, PTE tax, ...)'],
  ['17', 'Line 17: exceptional trees deduction'],
  ['18', 'Line 18: other Hawaii subtractions (Hawaii Subtractions Worksheet: IHA interest, moving expenses, bicycle reimbursements, ...)'],
  ['CG-LT', 'Capital gains worksheet line 3: Hawaii long-term gain adjustments'],
  ['CG-ST', 'Capital gains worksheet line 6: Hawaii short-term gain adjustments'],
  ['CR-refundable', 'Schedule CR: other refundable credits (lines 1-7, 9, 10)'],
  ['CR-nonrefundable', 'Schedule CR: other nonrefundable credits (lines 13-32)'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'hi-retirement', section: 'adjustments', title: 'Hawaii pension exclusion (line 13)',
    officialTitle: 'Form N-11 line 13',
    shortExplanation: 'Hawaii does not tax distributions from employer-funded pension plans and government retirement systems (federal civil service, military, state or county) paid on retirement, disability or death. 401(k), 457, TSP and IRA distributions are taxable. Mark each qualifying 1099-R.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['taxable', 'Taxable (401(k), 457, TSP, IRA, employee-funded)'], ['pension', 'Employer-funded pension or government retirement system']] },
    ],
  },
  {
    key: 'hi-person-facts', section: 'adjustments', title: 'Hawaii facts per person',
    officialTitle: 'Form N-11 lines 15 and 25',
    shortExplanation: 'Military reserve or Hawaii National Guard duty pay (excluded up to the yearly limit), and a blindness, deafness or total disability certified on Form N-172 ($7,000 exemption).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'reservePay', label: 'Reserve or National Guard duty pay (W-2 box 16)', kind: 'money' },
      { key: 'disabilityCertified', label: 'Blind, deaf or totally disabled, certified on Form N-172', kind: 'check' },
    ],
  },
  {
    key: 'hi-facts', section: 'adjustments', title: 'Hawaii facts',
    officialTitle: 'Form N-11 lines 6b, 16, 28-31; Schedule X',
    shortExplanation: 'Facts the federal return does not hold.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'spouseNoIncome', label: 'Married filing separately: your spouse had no income and files no return', kind: 'check' },
      { key: 'spouseItemizes', label: 'Married filing separately: your spouse itemizes', kind: 'check' },
      { key: 'spouseAgi', label: 'Married filing separately: your spouse\'s AGI (food/excise and renters credits)', kind: 'money' },
      { key: 'mfsCareEligible', label: 'Married filing separately: you lived apart the last 6 months and qualify for the dependent care credit', kind: 'check' },
      { key: 'housingAccountPayments', label: 'Line 16: cash paid into an individual housing account', kind: 'money' },
      { key: 'childRestraint', label: 'Line 31: you bought a new child passenger restraint system', kind: 'check' },
      { key: 'notInHawaii9Months', label: 'You were not present in Hawaii for more than nine months (no food/excise or renters credit)', kind: 'check' },
    ],
  },
  {
    key: 'hi-interest-facts', section: 'adjustments', title: 'Hawaii interest facts',
    officialTitle: 'Form N-11 lines 9 and 18',
    shortExplanation: 'Hawaii taxes other states\' bond interest (1099-INT box 8 and 1099-DIV box 12 are added for you) and exempts U.S. obligation interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'hawaiiBondInterest', label: 'Part of box 8 / box 12 interest from Hawaii (or Puerto Rico, Guam, ...) bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'hi-itemized', section: 'itemized', title: 'Hawaii miscellaneous itemized deductions',
    officialTitle: 'Worksheet A-6',
    shortExplanation: 'Hawaii still allows unreimbursed employee expenses, tax preparation fees and investment expenses above 2% of Hawaii AGI. The other itemized deductions come from your federal entries.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'employeeExpenses', label: 'Line 23: unreimbursed employee business expenses', kind: 'money' },
      { key: 'taxPrepFees', label: 'Line 24: tax preparation fees', kind: 'money' },
      { key: 'otherExpenses', label: 'Line 25: other expenses (investment, safe deposit box, ...)', kind: 'money' },
    ],
  },
  {
    key: 'hi-renters', section: 'credits', title: 'Hawaii credit for low-income household renters',
    officialTitle: 'Schedule X Part I',
    shortExplanation: '$50 per qualified exemption if Hawaii AGI is under $30,000 and you paid more than $1,000 of rent on a Hawaii home that is subject to real property tax.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'rent', label: 'Line 5: your share of rent paid this year', kind: 'money' },
      { key: 'exclusions', label: 'Line 6: utilities, parking, ground rent or rental subsidies included', kind: 'money' },
    ],
  },
  {
    key: 'hi-modifications', section: 'adjustments', title: 'Other Hawaii modifications and credits',
    officialTitle: 'Form N-11 lines 10, 17, 18; Schedule CR',
    shortExplanation: 'Items the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('HI'),
    title: 'Hawaii estimated and other payments',
    officialTitle: 'Form N-11 lines 38-40, 43 and 46',
    fields: [
      ...(paymentsPanel('HI').fields || []),
      { key: 'schools', label: 'Line 43a: $2 to the Hawaii Schools Repairs and Maintenance Fund (each spouse on a joint return)', kind: 'check' },
      { key: 'libraries', label: 'Line 43b: $5 to the Hawaii Public Libraries Fund', kind: 'check' },
      { key: 'childrenFund', label: 'Line 43c: $5 to the Domestic and Sexual Violence / Child Abuse and Neglect Funds', kind: 'check' },
      { key: 'applyToNextYear', label: 'Line 46: overpayment to apply to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

export const HI: StateModule<HiYearRules> = {
  code: 'HI',
  name: 'Hawaii',
  forms: { resident: 'Form N-11', nonresident: 'Form N-15' },
  years: HI_RULES,
  computeResident: computeHi,
  // Pre-M2: Hawaii-source income less the standard deduction, from the year's table (the old table used the 2025
  // brackets for every year and a 1.4x head of household schedule).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = hiFilingStatus(status);
    const deduction = st.sched === 'joint' ? rules.standardDeduction.joint : st.sched === 'hoh' ? rules.standardDeduction.hoh : rules.standardDeduction.single;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: hiTax(taxable, st.sched, rules), deduction };
  },
  reciprocalWith: [], // Hawaii has no reciprocal agreements
  panels: PANELS,
};
