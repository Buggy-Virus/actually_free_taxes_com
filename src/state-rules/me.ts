/**
 * Maine (WP-S4): resident Form 1040ME for tax years 2024, 2025 and 2026, line by line, with Schedules 1A and 1S (and
 * the Pension Income Deduction Worksheet), Schedule 2 (itemized deductions), the deduction and exemption phase-out
 * worksheets, the tax table and rate schedules, Schedule A (dependent exemption, child care and earned income credits)
 * and Schedule PTFC/STFC.
 *
 * Sources, read 2026-11-30 on maine.gov/revenue (revenue/sites/maine.gov.revenue/files/inline-files/):
 * - 2024: 24_1040me_book_gen_instr.pdf (instructions, quick facts, tax table, phase-out worksheets), 24_Form 1040ME_ff,
 *   Schedules 1A, 1S (pension worksheet, $45,864 cap), 2 ($35,250 cap), A (dependent exemption credit $300, phase-out
 *   $7.50 per $1,000 over $200,000 / $400,000; child care credit worksheet), PTFC/STFC, 24_1040me_tax_tables_2.pdf,
 *   ind_tax_rate_sched_2024.pdf, 24_earned_income_cred_ff_0.pdf.
 * - 2025: 25_1040me_gen_instr_w_cover_pg.pdf, 25_1040ME_fillable, Schedules 1A, 1S ($48,216 cap and the new phase-out),
 *   2 ($36,300), A, PTFC/STFC, 25_dependent_exemption_tx_cr_fillable ($305 / $610 under age 6, $20 per $500),
 *   25_child_care_tx_cr_fillable, 25_earned_income_cred_fillable, 25_tax_tables.pdf, ind_tax_rate_sched_2025.pdf.
 * - 2026: ind_tax_rate_sched_2026_rev.pdf (brackets, $5,300 exemption, standard deduction $15,700 / $23,550 / $31,400,
 *   additional $1,650 / $2,050, the 2% surcharge), 26_item_stand_ded_phaseout_wksht_0.pdf ($102,250 / $153,400 /
 *   $204,550, itemized cap $37,100), 26_1040es_pers_exempt_phaseout_wksht.pdf, 26_1040es_fillable.pdf (pension cap
 *   $49,824). Not published for 2026 (carried from 2025, listed in `provisional`): the tax table, the pension phase-out
 *   thresholds, the dependent exemption credit amounts and phase-out, the PTFC/STFC amounts.
 *
 * Maine starts from federal AGI, adds Schedule 1A and subtracts Schedule 1S, subtracts the standard deduction (or Maine
 * itemized deductions when the federal return itemized), both phased out above an income level, and the personal
 * exemption (phased out too), and reads the tax from the tax table below $100,000 or the rate schedules. Dependents get
 * a refundable credit instead of an exemption.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form 1040ME with Schedule NR, `computeMePartYear`.
 *
 * WP-M2, read 2026-12-03 on maine.gov/revenue (inline-files): the Credit for Income Tax Paid to Other Jurisdiction
 * worksheets 2024 and 2025 (24_cred_tax_pd_othr_juris_ff_1.pdf, 25_cred_tax_pd_othr_juris_fillable.pdf: lines 1-5, the
 * Worksheet to Prorate the Tax Paid to Other Jurisdiction, the special instructions for part-year residents; 2026 not
 * published), Schedule NR 2025 and its instructions (25_1040me_sch_nr_fillable.pdf: nonresidents use the same lines),
 * the 2024 and 2025 Form 1040ME instructions (Schedule A: nonresidents' personal credits prorated, the dependent
 * exemption and earned income credits nonrefundable on lines 10 and 13 (2024: 9 and 12), line 14 the credit for tax
 * paid to other jurisdictions; line A: the property and sales tax fairness credits for residents and part-year residents
 * only). Schedule A line 14 is `meOtherStateCredit`. Maine has no reciprocal agreement.
 *
 * Left to other packages: Schedule NRH (the single election of a married couple with different residency) and the
 * return itself (WP-O3). Maine has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, federalAdjustedGrossIncomeOnForm } from './common.js';
import { formRatio } from './residency.js';
import type { PartYearInfo } from './residency.js';

const MRS = 'https://www.maine.gov/revenue/sites/maine.gov.revenue/files/inline-files';

type MeKey = 'single' | 'joint' | 'mfs' | 'hoh';
type Sched = { first: number; second: number; base2: number; base3: number };

export interface MeYearRules extends StateYearRulesBase {
  /** Rate schedules: 5.8% below `first`, `base2` + 6.75% to `second`, `base3` + 7.15% above (bases as printed). */
  schedules: { single: Sched; joint: Sched; hoh: Sched };
  /** The tax table applies below this taxable income ($100 rows, tax at the row midpoint; $50 rows below $100). */
  tableLimit: number;
  /** 2026: 2% surcharge on Maine taxable income above these amounts (0 when none). */
  surcharge: { rate: number; single: number; mfs: number; joint: number };
  standardDeduction: Record<MeKey, number>;
  /** Additional standard deduction per age-65 or blind box: unmarried, married. */
  additional: { unmarried: number; married: number };
  /** Worksheet for Standard / Itemized Deductions: phase-out start and range. */
  deductionPhaseout: { start: Record<MeKey, number>; range: Record<MeKey, number> };
  exemption: number;
  exemptionPhaseout: { start: Record<MeKey, number>; range: Record<MeKey, number> };
  /** Schedule 2 line 5. */
  itemizedCap: number;
  /** Pension Income Deduction Worksheet line P2, and the 2025+ phase-out (null in 2024). */
  pensionCap: number;
  pensionPhaseout: { start: Record<MeKey, number>; range: Record<MeKey, number> } | null;
  /** Schedule 1S line 8: per beneficiary, federal AGI limit. */
  plan529: { perBeneficiary: number; agiLimit: { other: number; joint: number } };
  /** Dependent exemption tax credit: per dependent (under 6: `young`), phase-out `step` per `per` dollars over `start`. */
  dependentCredit: { amount: number; young: number; start: Record<MeKey, number>; per: number; step: number };
  /** Child care credit: shares of the federal credit (regular, Star 5), refundable cap. */
  childCare: { regular: number; star5: number; refundableCap: number };
  /** Earned income tax credit: share of the federal EIC with and without a qualifying child. */
  eitc: { withChild: number; noChild: number };
  /** Schedule PTFC/STFC. */
  ptfc: { maxBase: { single: number; hoh: number[]; joint: number[] }; maxBase65: number; incomeLimit: { single: number; hoh: number[]; joint: number[] }; incomeLimit65: number; cap: number; cap65: number };
  stfc: { single: { start: number; width: number; step: number; amounts: number[] }; joint: { start: number; width: number; step: number; amounts: number[] }; hoh: { start: number; width: number; step: number; amounts: number[] } };
  /** Line 30: use tax rate and the table rate on Maine AGI. */
  useTax: { rate: number; agiRate: number };
  provisional: string[];
}

const PTFC_2024 = { maxBase: { single: 2450, hoh: [3200, 3200, 3900], joint: [3200, 3900, 3900] }, maxBase65: 4000, incomeLimit: { single: 61250, hoh: [80000, 80000, 97500], joint: [80000, 97500, 97500] }, incomeLimit65: 100000, cap: 1000, cap65: 2000 };
const PTFC_2025 = { maxBase: { single: 2550, hoh: [3300, 3300, 4050], joint: [3300, 4050, 4050] }, maxBase65: 4100, incomeLimit: { single: 63750, hoh: [82500, 82500, 101250], joint: [82500, 101250, 101250] }, incomeLimit65: 102500, cap: 1000, cap65: 2000 };
// Sales tax fairness credit tables: the first amount up to `start`, then `step` less for each `width` of income.
// Single: one column; joint: 0, 1, 2+ dependents; head of household: 0-1, 2, 3+.
const STFC_2024 = { single: { start: 24750, width: 500, step: 10, amounts: [150] }, joint: { start: 49500, width: 1000, step: 20, amounts: [210, 240, 270] }, hoh: { start: 37100, width: 750, step: 15, amounts: [210, 240, 270] } };
const STFC_2025 = { single: { start: 25450, width: 500, step: 10, amounts: [155] }, joint: { start: 50950, width: 1000, step: 20, amounts: [215, 250, 280] }, hoh: { start: 38200, width: 750, step: 15, amounts: [215, 250, 280] } };

const COMMON = {
  tableLimit: 100000,
  plan529: { perBeneficiary: 1000, agiLimit: { other: 100000, joint: 200000 } }, // Schedule 1S line 8 instructions
  childCare: { regular: 0.25, star5: 0.5, refundableCap: 500 }, // Child Care Credit Worksheet lines 3 and 5
  eitc: { withChild: 0.25, noChild: 0.5 }, // Earned Income Tax Credit Worksheet lines 2 and 3
  useTax: { rate: 0.055, agiRate: 0.0004 }, // Line 30 instructions
};
const DED_RANGE = { single: 75000, mfs: 75000, hoh: 112500, joint: 150000 };
const EX_RANGE = { single: 125000, mfs: 62500, hoh: 125000, joint: 125000 };

export const ME_RULES: Partial<Record<TaxYear, MeYearRules>> = {
  2024: {
    sources: [`${MRS}/24_1040me_book_gen_instr.pdf`, `${MRS}/ind_tax_rate_sched_2024.pdf`, `${MRS}/24_1040me_tax_tables_2.pdf`, `${MRS}/24_earned_income_cred_ff_0.pdf`],
    schedules: {
      single: { first: 26050, second: 61600, base2: 1511, base3: 3911 },
      joint: { first: 52100, second: 123250, base2: 3022, base3: 7825 },
      hoh: { first: 39050, second: 92450, base2: 2265, base3: 5870 },
    },
    surcharge: { rate: 0, single: 0, mfs: 0, joint: 0 },
    standardDeduction: { single: 14600, mfs: 14600, hoh: 21900, joint: 29200 }, // Quick Facts
    // Line 17 (2024): the federal Form 1040 line 12 amount, whose additional amounts for 2024 are $1,950 / $1,550.
    additional: { unmarried: 1950, married: 1550 },
    deductionPhaseout: { start: { single: 97150, mfs: 97150, hoh: 145750, joint: 194300 }, range: DED_RANGE },
    exemption: 5000,
    exemptionPhaseout: { start: { single: 323900, mfs: 194325, hoh: 356300, joint: 388650 }, range: EX_RANGE },
    itemizedCap: 35250,
    pensionCap: 45864,
    pensionPhaseout: null,
    dependentCredit: { amount: 300, young: 300, start: { single: 200000, mfs: 200000, hoh: 200000, joint: 400000 }, per: 1000, step: 7.5 },
    ptfc: PTFC_2024,
    stfc: STFC_2024,
    ...COMMON,
    provisional: [],
  },
  2025: {
    sources: [`${MRS}/25_1040me_gen_instr_w_cover_pg.pdf`, `${MRS}/ind_tax_rate_sched_2025.pdf`, `${MRS}/25_tax_tables.pdf`, `${MRS}/25_dependent_exemption_tx_cr_fillable.pdf`, `${MRS}/25_earned_income_cred_fillable.pdf`],
    schedules: {
      single: { first: 26800, second: 63450, base2: 1554, base3: 4028 },
      joint: { first: 53600, second: 126900, base2: 3109, base3: 8057 },
      hoh: { first: 40200, second: 95150, base2: 2332, base3: 6041 },
    },
    surcharge: { rate: 0, single: 0, mfs: 0, joint: 0 },
    standardDeduction: { single: 15000, mfs: 15000, hoh: 22500, joint: 30000 }, // Maine Standard Deduction Chart
    additional: { unmarried: 2000, married: 1600 },
    deductionPhaseout: { start: { single: 100000, mfs: 100000, hoh: 150000, joint: 200050 }, range: DED_RANGE },
    exemption: 5150,
    exemptionPhaseout: { start: { single: 333450, mfs: 200050, hoh: 366750, joint: 400100 }, range: EX_RANGE },
    itemizedCap: 36300,
    pensionCap: 48216,
    pensionPhaseout: { start: { single: 125000, mfs: 125000, hoh: 187500, joint: 250000 }, range: { single: 100000, mfs: 50000, hoh: 100000, joint: 100000 } },
    dependentCredit: { amount: 305, young: 610, start: { single: 100000, mfs: 75000, hoh: 125000, joint: 150000 }, per: 500, step: 20 },
    ptfc: PTFC_2025,
    stfc: STFC_2025,
    ...COMMON,
    provisional: [],
  },
  2026: {
    sources: ['https://www.maine.gov/revenue/sites/maine.gov.revenue/files/2026-05/ind_tax_rate_sched_2026_rev.pdf', `${MRS}/26_item_stand_%20ded_phaseout_wksht_0.pdf`, `${MRS}/26_1040es_pers_exempt_phaseout_wksht.pdf`, `${MRS}/26_1040es_fillable.pdf`],
    schedules: {
      single: { first: 27400, second: 64850, base2: 1589, base3: 4117 },
      joint: { first: 54850, second: 129750, base2: 3181, base3: 8237 },
      hoh: { first: 41100, second: 97300, base2: 2384, base3: 6178 },
    },
    surcharge: { rate: 0.02, single: 1000000, mfs: 750000, joint: 1500000 }, // Note (1): $1,500,000 for joint and head of household
    standardDeduction: { single: 15700, mfs: 15700, hoh: 23550, joint: 31400 },
    additional: { unmarried: 2050, married: 1650 },
    deductionPhaseout: { start: { single: 102250, mfs: 102250, hoh: 153400, joint: 204550 }, range: DED_RANGE },
    exemption: 5300,
    exemptionPhaseout: { start: { single: 341000, mfs: 204575, hoh: 375050, joint: 409150 }, range: EX_RANGE },
    itemizedCap: 37100,
    pensionCap: 49824,
    pensionPhaseout: { start: { single: 125000, mfs: 125000, hoh: 187500, joint: 250000 }, range: { single: 100000, mfs: 50000, hoh: 100000, joint: 100000 } },
    dependentCredit: { amount: 305, young: 610, start: { single: 100000, mfs: 75000, hoh: 125000, joint: 150000 }, per: 500, step: 20 },
    ptfc: PTFC_2025,
    stfc: STFC_2025,
    ...COMMON,
    provisional: [
      'The 2026 Maine forms are not published yet: the tax table is built as in 2024 and 2025 from the 2026 rate schedules, and the pension deduction phase-out thresholds, the dependent exemption credit, the property and sales tax fairness credits and the earned income credit percentages are the 2025 ones.',
    ],
  },
};

/** Form 1040ME status (lines 3-7) and the rate schedule. */
export function meFilingStatus(status: FilingStatus): { code: string; label: string; key: MeKey; sched: 'single' | 'joint' | 'hoh' } {
  switch (status) {
    case 'married_joint': return { code: '4', label: 'Married filing jointly', key: 'joint', sched: 'joint' };
    case 'married_separate': return { code: '5', label: 'Married filing separately', key: 'mfs', sched: 'single' };
    case 'head_of_household': return { code: '6', label: 'Head of household', key: 'hoh', sched: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '7', label: 'Qualifying surviving spouse', key: 'joint', sched: 'joint' };
    default: return { code: '3', label: 'Single', key: 'single', sched: 'single' };
  }
}

/** Tax from the rate schedule as printed (whole-dollar bases), not rounded. */
function meScheduleTax(x: number, s: Sched): number {
  if (x < s.first) return x * 0.058;
  if (x < s.second) return s.base2 + (x - s.first) * 0.0675;
  return s.base3 + (x - s.second) * 0.0715;
}

/**
 * Line 20: the tax table below $100,000 ($50 rows to $100 taxed at the row start, then $100 rows taxed at the midpoint,
 * from the printed schedule) and the rate schedule from $100,000, plus the 2026 surcharge. Every printed row of the 2024
 * table and of the 2025 table checked matches this rule.
 */
export function meTax(taxable: number, sched: 'single' | 'joint' | 'hoh', rules: MeYearRules): number {
  const x = Math.max(0, taxable);
  const s = rules.schedules[sched];
  if (x < 100) return dollars(Math.floor(x / 50) * 50 * 0.058);
  if (x < rules.tableLimit) return dollars(meScheduleTax(Math.floor(x / 100) * 100 + 50, s));
  return dollars(meScheduleTax(x, s));
}

/** 2026 surcharge: 2% of Maine taxable income above the threshold for the status. */
export function meSurcharge(taxable: number, key: MeKey, rules: MeYearRules): number {
  if (!rules.surcharge.rate) return 0;
  const t = key === 'mfs' ? rules.surcharge.mfs : key === 'single' ? rules.surcharge.single : rules.surcharge.joint;
  return dollars(Math.max(0, taxable - t) * rules.surcharge.rate);
}

/** Phase-out ratio of a worksheet (line 3 / line 4, at most 1, four decimals). */
function phaseRatio(income: number, start: number, range: number): number {
  const over = income - start;
  if (over <= 0) return 0;
  return Math.min(1, Math.round(over / range * 10000) / 10000);
}

/** Sales tax fairness credit from the line 17 table. */
export function meStfc(income: number, key: MeKey, dependents: number, rules: MeYearRules): number {
  if (key === 'mfs') return 0;
  const t = key === 'single' ? rules.stfc.single : key === 'hoh' ? rules.stfc.hoh : rules.stfc.joint;
  const col = key === 'single' ? 0 : key === 'hoh' ? (dependents <= 1 ? 0 : dependents === 2 ? 1 : 2) : Math.min(2, dependents);
  const base = t.amounts[col];
  if (income <= t.start) return base;
  return Math.max(0, base - t.step * Math.ceil((income - t.start) / t.width - 1e-9));
}

type RetireKind = 'pension' | 'military' | 'notEligible' | 'mainePersPickup';

function computeMe(ctx: StateContext, rules: MeYearRules, py?: PartYearInfo): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const st = meFilingStatus(ctx.input.filingStatus);
  const joint = st.key === 'joint' && ctx.input.filingStatus === 'married_joint';
  const nr = !!py && ctx.residency === 'nonresident';
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const A1: Record<string, number> = {};
  const S1: Record<string, number> = {};
  const P: Record<string, number> = {};
  const S2: Record<string, number> = {};
  const SA: Record<string, number> = {};
  const PT: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'me-facts')[0] || {};
  const person = (who: PersonRole) => (who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer) || {};
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: unknown }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const claimable = (who: PersonRole) => !!(person(who).canBeClaimedAsDependent || person(who).claimedAsDependent);
  const is65 = (who: PersonRole) => { const dob = person(who).dateOfBirth; return !!dob && dob <= `${year - 64}-01-01`; };
  const typed = panelRows(ctx, 'me-modifications');
  const typedSum = (key: string) => dollars(typed.filter(r => String(r.line) === key).reduce((s, r) => s + pos(r.amount), 0));

  // ---- Lines 13 and 13a: exemptions, qualifying children and dependents (federal CTC / ODC dependents).
  const tpEx = claimable('taxpayer') ? 0 : 1;
  const spEx = joint ? (claimable('spouse') ? 0 : 1) : (st.key === 'mfs' && facts.spouseExemption ? 1 : 0);
  lines['13'] = tpEx + spEx;
  const depCalc = fed.dependentsCalc;
  const depPeople = depCalc.fromList ? depCalc.people.filter(p => p.childTaxCredit || p.otherDependentCredit) : [];
  lines['13a'] = depCalc.fromList ? depPeople.length : pos(ctx.input.dependents?.childrenCount) + pos(ctx.input.dependents?.otherDependentsCount);
  const young = depPeople.filter(p => p.age !== null && p.age < 6).length;

  lines['14'] = dollars(federalAdjustedGrossIncomeOnForm(fed));

  // ---- Schedule 1A: additions.
  const interestFacts = panelRows(ctx, 'me-interest-facts');
  const muni = sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.taxExemptInterest) - pos(src.taxExemptBondPremium) : 0) + (src.type === '1099-DIV' ? pos(src.exemptInterestDividends) : 0), 0);
  A1['1'] = dollars(Math.max(0, muni - interestFacts.reduce((s, r) => s + pos(r.maineBondInterest), 0)) + interestFacts.reduce((s, r) => s + pos(r.otherStateInterestNotOn1099), 0));
  A1['3'] = dollars(pos(facts.mainePersContributions));
  ['2', '4', '5', '6', '7', '8', '9', '10'].forEach(l => { A1[l] = typedSum(`1A-${l}`); });
  A1['11'] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].reduce((s, l) => s + A1[l], 0);
  lines['15a'] = A1['11'];

  // ---- Schedule 1S: subtractions.
  S1['1'] = dollars(sources.reduce((s, src) => s + (src.type === '1099-INT' ? pos(src.treasuryInterest) - pos(src.treasuryBondPremium) : 0), 0) + interestFacts.reduce((s, r) => s + pos(r.usObligationOther), 0));
  S1['2'] = dollars(pos(fed.recoveries?.scheduleLine1));
  const railroadTaxable = (fed.retirementDistributions || []).filter(d => d.line !== 'none' && String((panelRows(ctx, 'me-retirement').find(r => String(r.sourceId) === String(d.id)) || {}).kind) === 'railroad').reduce((s, d) => s + pos(d.taxable), 0);
  S1['3'] = dollars(pos(fed.socialSecurity?.taxable) + railroadTaxable);
  // Pension Income Deduction Worksheet, per person: eligible pensions (1099-R marked eligible, not code 1 before 55),
  // capped and reduced by Social Security and railroad benefits received, phased out from 2025; military retirement in full.
  const retire = panelRows(ctx, 'me-retirement');
  const elig: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const mil: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  const pickup = { amount: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none') return;
    const kind = String((retire.find(r => String(r.sourceId) === String(d.id)) || {}).kind || 'pension') as RetireKind | 'railroad';
    const w = ownerOf(d);
    if (kind === 'military') mil[w] += pos(d.taxable);
    else if (kind === 'pension') elig[w] += pos(d.taxable);
    else if (kind === 'mainePersPickup') pickup.amount += pos(d.taxable);
  });
  const ssReceived = (w: PersonRole) => sources.reduce((s, src) => s + (src.type === 'SSA-1099' && ownerOf(src) === w ? pos(src.amount) : 0), 0)
    + pos((panelRows(ctx, 'me-person-facts').find(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === w) || {}).railroadBenefits);
  const phase = rules.pensionPhaseout ? phaseRatio(lines['14'], rules.pensionPhaseout.start[st.key], rules.pensionPhaseout.range[st.key]) : 0;
  let pensionTotal = 0;
  people.forEach(w => {
    const c = w === 'spouse' ? 'B' : 'A';
    P[`1${c}`] = dollars(elig[w]);
    P[`2${c}`] = rules.pensionCap;
    P[`3${c}`] = dollars(ssReceived(w));
    P[`4${c}`] = Math.max(0, P[`2${c}`] - P[`3${c}`]);
    P[`5${c}`] = Math.min(P[`1${c}`], P[`4${c}`]);
    P[`6${c}`] = Math.round(phase * 10000);
    P[`7${c}`] = dollars(P[`5${c}`] * phase);
    P[`8${c}`] = P[`5${c}`] - P[`7${c}`];
    P[`9${c}`] = dollars(mil[w]);
    P[`10${c}`] = P[`8${c}`] + P[`9${c}`];
    pensionTotal += P[`10${c}`];
  });
  S1['4'] = pensionTotal;
  S1['5'] = dollars(panelRows(ctx, 'me-person-facts').filter(r => joint || r.owner !== 'spouse').reduce((s, r) => s + pos(r.militaryPay), 0));
  S1['7'] = dollars(pickup.amount > 0 ? pos(facts.mainePersPickupTaxed) || pickup.amount : pos(facts.mainePersPickupTaxed));
  // Line 8: 529 contributions, up to $1,000 per beneficiary, when federal AGI is within the limit.
  const plan529 = panelRows(ctx, 'me-529');
  const agiOk529 = lines['14'] <= (st.key === 'joint' || st.key === 'hoh' ? rules.plan529.agiLimit.joint : rules.plan529.agiLimit.other);
  S1['8'] = agiOk529 ? dollars(plan529.reduce((s, r) => s + Math.min(rules.plan529.perBeneficiary, pos(r.contributions)), 0)) : 0;
  ['6', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26'].forEach(l => { S1[l] = typedSum(`1S-${l}`); });
  S1['27'] = Object.keys(S1).filter(k => k !== '27').reduce((s, k) => s + S1[k], 0);
  lines['15b'] = S1['27'];
  lines['16'] = lines['14'] + lines['15a'] - lines['15b'];

  // ---- Line 17: standard deduction, or Schedule 2 when the federal return itemized; then the phase-out worksheet.
  const boxes = Math.max(0, Math.floor(num(fed.itemizedCalc.standardDeductionBoxes)));
  const married = st.key === 'joint' || st.key === 'mfs';
  let standard = rules.standardDeduction[st.key] + boxes * (married ? rules.additional.married : rules.additional.unmarried);
  if (fed.itemizedCalc.standardDeductionRule === 'dependent') {
    // Our reading: a filer who can be claimed as a dependent gets the federal dependent limit, capped at the Maine amount.
    standard = Math.min(standard, dollars(pos(fed.itemizedCalc.standardDeduction)));
    notes.push('You can be claimed as a dependent: the Maine standard deduction is limited like the federal one (our reading; the Maine booklet gives no separate worksheet).');
  }
  lines['17a'] = fed.itemizedCalc.chosenMethod === 'itemized' ? 1 : 0;
  let deduction = standard;
  if (lines['17a']) {
    const sa = fed.itemizedCalc.scheduleALines || {};
    S2['1'] = dollars(pos(sa['17']));
    S2['2a'] = dollars(pos(sa['5e']));
    S2['2b'] = typedSum('2-2b');
    S2['2c'] = typedSum('2-2c');
    S2['2d'] = dollars(pos(sa['4']));
    S2['2f'] = S2['2a'] + S2['2b'] + S2['2c'] + S2['2d'];
    S2['3a'] = typedSum('2-3a');
    S2['3b'] = dollars(pos(sa['5b']));
    S2['3c'] = dollars(pos(sa['5c']));
    S2['3e'] = S2['3a'] + S2['3b'] + S2['3c'];
    S2['4'] = S2['1'] - S2['2f'] + S2['3e'];
    S2['5'] = rules.itemizedCap;
    S2['6'] = Math.min(S2['4'], S2['5']);
    S2['7'] = S2['2d'] + S2['6'];
    if (S2['7'] > standard || st.key === 'mfs' && facts.spouseItemizes) deduction = S2['7'];
  }
  const dRatio = phaseRatio(lines['16'], rules.deductionPhaseout.start[st.key], rules.deductionPhaseout.range[st.key]);
  lines['17-ratio'] = Math.round(dRatio * 10000);
  lines['17'] = deduction - dollars(deduction * dRatio);
  // ---- Line 18: exemptions and their phase-out.
  const exBase = lines['13'] * rules.exemption;
  const eRatio = phaseRatio(lines['16'], rules.exemptionPhaseout.start[st.key], rules.exemptionPhaseout.range[st.key]);
  lines['18'] = exBase - dollars(exBase * eRatio);
  lines['19'] = Math.max(0, lines['16'] - lines['17'] - lines['18']);
  lines['20-schedule'] = meTax(lines['19'], st.sched, rules);
  lines['20-surcharge'] = meSurcharge(lines['19'], st.key, rules);
  lines['20'] = lines['20-schedule'] + lines['20-surcharge'];
  lines['20a'] = typedSum('20a');
  // ---- Line 21: Schedule NR nonresident credit (part-year residents and nonresidents). Lines 1-20 are figured as if a
  // full-year resident; the credit is the tax times the non-Maine share of Maine AGI.
  const NR: Record<string, number> = {};
  let share = 1; // Maine-source share (1.0000 minus Schedule NR line 7): the credit worksheets prorate by it
  lines['21'] = 0;
  if (py) {
    const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
    const away = 1 - py.dayShare;
    // Non-Maine share of a federal line (the period of nonresidence, less Maine-source income); by days with no amount.
    const nonMaine = (...keys: string[]) => {
      const fedSum = keys.reduce((t, k) => t + col(k).federal, 0);
      return fedSum > 0 ? Math.min(1, Math.max(0, (fedSum - keys.reduce((t, k) => t + col(k).state, 0)) / fedSum)) : away;
    };
    NR['1a'] = dollars(col('9').federal);
    NR['1b'] = dollars(col('9').state);
    NR['1c'] = NR['1a'] - NR['1b'];
    const r2 = NR['1c'] < 0 ? 0 : NR['1c'] > 0 && NR['1b'] < 0 ? 1 : formRatio(NR['1c'], NR['1a'], 4);
    NR['2-x10000'] = Math.round(r2 * 10000);
    NR['3'] = dollars(col('adj').federal * r2);
    NR['4'] = NR['1c'] - NR['3'];
    // Line 5: modifications of the nonresident period. Each follows the income it comes from; the pension deduction
    // by the share of pension income received as a nonresident; state tax refunds are left out; the rest by line 2.
    const addRest = ['2', '4', '5', '6', '7', '8', '9', '10'].reduce((t, l) => t + A1[l], 0);
    NR['5a'] = dollars(A1['1'] * nonMaine('2b') + A1['3'] * nonMaine('1z') + addRest * r2);
    const subRest = Object.keys(S1).filter(k => !['1', '2', '3', '4', '5', '7', '27'].includes(k)).reduce((t, k) => t + S1[k], 0);
    NR['5b'] = dollars(S1['1'] * nonMaine('2b') + S1['3'] * nonMaine('6b') + (S1['4'] + S1['7']) * nonMaine('4b', '5b') + S1['5'] * nonMaine('1z') + subRest * r2);
    NR['5c'] = NR['5a'] - NR['5b'];
    NR['6'] = NR['4'] + NR['5c'];
    const r7 = NR['6'] < 0 ? 0 : NR['6'] > lines['16'] ? 1 : formRatio(NR['6'], lines['16'], 4);
    NR['7-x10000'] = Math.round(r7 * 10000);
    NR['8'] = lines['20'];
    NR['9'] = dollars(NR['8'] * r7);
    lines['21'] = NR['9'];
    share = (10000 - NR['7-x10000']) / 10000;
    NR['share-x10000'] = 10000 - NR['7-x10000'];
    if (nr) {
      notes.push(`Nonresident: Form 1040ME with Schedule NR. Lines 1-20 are figured as if you lived in Maine all year; the nonresident credit on line 21 is that tax times the non-Maine share of your Maine adjusted gross income (Schedule NR line 7, ${(r7).toFixed(4)}). The dependent exemption, child care and earned income credits are multiplied by the Maine share (${share.toFixed(4)}) and are nonrefundable for a nonresident (Schedule A lines 10, 11 and 13).`);
      notes.push('Maine taxes a nonresident on income from Maine sources (Worksheet B column E): wages for work done in Maine, including telework from Maine (W-2 box 16 for ME), Maine business, rental and real estate income; interest, dividends and pensions are generally not Maine income for a nonresident (36 M.R.S. § 5142, MRS Rule 806). Enter the Maine wages on each W-2 state line. A nonresident employee working in Maine 12 days or less with no more than $3,000 of Maine-source income owes no Maine tax on that pay (36 M.R.S. § 5142(8-B)); days worked are not asked for here.');
      notes.push('Schedule NR line 5: each modification is split like the income it comes from and the other modifications by the line 2 ratio (our reading). The property tax and sales tax fairness credits are for Maine residents and part-year residents only, and a nonresident takes no credit for tax paid to other jurisdictions.');
      if (joint) notes.push('Married filing jointly: if only one of you has Maine-source income, Maine lets you elect to file single on Schedule NRH; that election is not figured here.');
    } else {
    notes.push(`Part-year Maine resident (${py.label}): Form 1040ME with Schedule NR. Lines 1-20 are figured as if you lived in Maine all year; the nonresident credit on line 21 is that tax times the non-Maine share of your Maine adjusted gross income (Schedule NR line 7, ${(r7).toFixed(4)}). The dependent exemption, child care and earned income credits and the sales tax fairness credit are multiplied by the Maine share (${share.toFixed(4)}).`);
    notes.push('Maine taxes all income received while you were a resident and Maine-source income of the rest of the year (Worksheet B): assign each income item to the period it was received; an amount not assigned is split by days of residence. Maine also allows a month-based split (total / 12 x months of residence) for interest, dividends, pensions and other intangible income when the exact amount is not known.');
    notes.push('Schedule NR line 5: each modification is split like the income it comes from, the pension deduction by the share of pension income received as a nonresident, state tax refunds are not included, and the other modifications by the line 2 ratio (our reading: the instructions ask for the amounts of the nonresident period). Enter typed Schedule A credits (adult dependent care, student loan and other personal credits) already prorated.');
    if (joint) notes.push('Married filing jointly: if your spouse\'s residency differs from yours, Maine lets you elect to file single on Schedule NRH; that election is not figured here.');
    if (panelRows(ctx, 'me-ptfc')[0]) notes.push('Property tax fairness credit: enter only the property tax and rent paid on your Maine home while you were a Maine resident.');
    }
  }
  lines['22'] = lines['20'] + lines['20a'] - lines['21'];

  // ---- Schedule A, section 2: nonrefundable credits.
  const fedCare = pos(fed.creditsCalc.childCareCredit);
  const star5Share = Math.min(1, pos(facts.star5Share));
  const careCredit = dollars(fedCare * (1 - star5Share) * rules.childCare.regular + fedCare * star5Share * rules.childCare.star5);
  SA['2'] = Math.min(rules.childCare.refundableCap, careCredit);
  SA['11'] = Math.max(0, careCredit - SA['2']);
  if (py && careCredit > 0) { SA['CC-5'] = SA['2']; SA['CC-6'] = SA['11']; SA['2'] = dollars(SA['2'] * share); SA['11'] = dollars(SA['11'] * share); }
  SA['12'] = typedSum('A-12');
  // Line 14: one Credit for Income Tax Paid to Other Jurisdiction worksheet per state (residents; part-year residents on the
  // income of the resident period, worksheet line 1 = line 16 - Schedule NR line 6, line 4a on line 20 - line 21).
  const osc = nr ? { total: 0, credited: [], lines: {}, notes: [] } as OtherStateCreditResult
    : meOtherStateCredit(ctx, rules, py ? { income: lines['16'] - NR['6'], tax: lines['20'] - lines['21'] } : { income: lines['16'], tax: lines['20'] });
  SA['14'] = osc.total;
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  ['15', '16', '17', '18', '19', '20'].forEach(l => { SA[l] = typedSum(`A-${l}`); });
  SA['21'] = ['11', '12', '14', '15', '16', '17', '18', '19', '20'].reduce((s, l) => s + SA[l], 0);
  SA['22'] = lines['22'];
  SA['23'] = Math.min(SA['21'], Math.max(0, SA['22']));
  lines['23'] = SA['23'];
  lines['24'] = lines['22'] - lines['23'];

  // ---- Schedule A, section 1: refundable credits.
  // Line 1: dependent exemption tax credit, phased out above the Maine AGI threshold (round the excess up to the next step).
  const dc = rules.dependentCredit;
  SA['DE-5'] = (lines['13a'] - young) * dc.amount + young * dc.young;
  const over = lines['16'] - dc.start[st.key];
  SA['DE-8'] = over > 0 ? Math.ceil(over / dc.per) * dc.per : 0;
  SA['DE-10'] = dollars(SA['DE-8'] / dc.per * dc.step);
  SA['1'] = Math.max(0, SA['DE-5'] - SA['DE-10']);
  if (py && SA['1'] > 0) { SA['DE-11'] = SA['1']; SA['1'] = dollars(SA['1'] * share); }
  SA['3'] = typedSum('A-3');
  // Line 4: earned income tax credit, 25% of the federal EIC (50% with no qualifying child).
  const eic = fed.creditsCalc.eic;
  const fedEic = pos(fed.creditsCalc.eitc);
  SA['EIC-1'] = dollars(fedEic);
  SA['4'] = dollars(fedEic * (eic && eic.childrenColumn > 0 ? rules.eitc.withChild : rules.eitc.noChild));
  if (py && SA['4'] > 0) { SA['EIC-2-3'] = SA['4']; SA['4'] = dollars(SA['4'] * share); }
  ['5', '6', '7', '8'].forEach(l => { SA[l] = typedSum(`A-${l}`); });
  SA['9'] = ['1', '2', '3', '4', '5', '6', '7', '8'].reduce((s, l) => s + SA[l], 0);
  // Nonresidents: the dependent exemption and earned income credits are nonrefundable (lines 10 and 13; 2024: 9 and
  // 12), and the child care credit has no refundable part (line 2 is for residents and part-year residents), all
  // prorated; Schedule A line 23 is figured again with them.
  if (nr) {
    SA['10'] = SA['1']; SA['1'] = 0;
    SA['13'] = SA['4']; SA['4'] = 0;
    SA['11'] += SA['2']; SA['2'] = 0;
    SA['9'] = ['1', '2', '3', '4', '5', '6', '7', '8'].reduce((s, l) => s + SA[l], 0);
    SA['21'] = ['10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'].reduce((s, l) => s + (SA[l] || 0), 0);
    SA['23'] = Math.min(SA['21'], Math.max(0, SA['22']));
    lines['23'] = SA['23'];
    lines['24'] = lines['22'] - lines['23'];
  }

  // ---- Schedule PTFC/STFC.
  const il = fed.incomeLines || {};
  const s1 = fed.schedule1Lines || {};
  PT['2a'] = dollars(num(il['9'] ?? fed.grossIncomeCalc.result));
  PT['2b'] = dollars(Math.max(0, num(il['6a']) - num(il['6b'])) + pos(facts.railroadNotInAgi));
  PT['2c'] = dollars(num(il['2a']));
  PT['2d'] = dollars([num(il['7']), num(s1['3']), num(s1['4']), num(s1['5']), num(s1['6']), num(s1['8b']), num(s1['8d']), num(s1['8z'])].reduce((s, v) => s + Math.max(0, -v), 0));
  PT['3'] = PT['2a'] + PT['2b'] + PT['2c'] + PT['2d'];
  const home = panelRows(ctx, 'me-ptfc')[0];
  const senior = is65('taxpayer') || (joint && is65('spouse'));
  const depCol = Math.min(2, lines['13a']);
  if (home && st.key !== 'mfs') {
    const pt = rules.ptfc;
    const limit = senior ? pt.incomeLimit65 : st.key === 'single' ? pt.incomeLimit.single : st.key === 'hoh' ? pt.incomeLimit.hoh[depCol] : pt.incomeLimit.joint[depCol];
    PT['4'] = dollars(pos(home.propertyTax));
    PT['5a'] = dollars(pos(home.rent));
    PT['5c'] = home.rentIncludesUtilities ? (pos(home.utilitiesInRent) > 0 ? dollars(pos(home.utilitiesInRent)) : dollars(PT['5a'] * 0.15)) : 0;
    PT['5d'] = PT['5a'] - PT['5c'];
    PT['5e'] = dollars(PT['5d'] * 0.15);
    PT['6'] = PT['4'] + PT['5e'];
    PT['8'] = senior ? pt.maxBase65 : st.key === 'single' ? pt.maxBase.single : st.key === 'hoh' ? pt.maxBase.hoh[depCol] : pt.maxBase.joint[depCol];
    PT['9'] = Math.min(PT['6'], PT['8']);
    PT['10'] = dollars(PT['3'] * 0.04);
    if (PT['3'] < limit && PT['9'] > PT['10']) {
      PT['11'] = PT['9'] - PT['10'];
      PT['12'] = senior ? pt.cap65 : pt.cap;
      PT['13'] = Math.min(PT['11'], PT['12']);
      PT['14a'] = home.disabledVeteran ? PT['13'] : 0;
      PT['15'] = PT['13'] + PT['14a'];
      PT['16'] = Math.min(PT['15'], PT['6']);
    } else if (PT['3'] >= limit) {
      notes.push(`Property tax fairness credit: total income $${PT['3']} is not less than the $${limit} limit.`);
    }
  }
  PT['17'] = nr || facts.notMaineResident || claimable('taxpayer') ? 0 : meStfc(PT['3'], st.key, lines['13a'], rules);
  if (nr) delete PT['16']; // the property tax fairness credit: Maine residents and part-year residents only
  lines['25a'] = dollars(stateWithholding(ctx).amount);
  const other = paymentsFromPanel(ctx, { estimated: '25b', priorYearOverpayment: '25b', extension: '25b' });
  lines['25b'] = dollars(other.reduce((s, p) => s + p.amount, 0));
  lines['25c'] = SA['9'];
  lines['25d'] = PT['16'] || 0;
  if (py && PT['17'] > 0) PT['17a'] = dollars(PT['17'] * share);
  lines['25e'] = py ? PT['17a'] || 0 : PT['17'];
  lines['25f'] = lines['25a'] + lines['25b'] + lines['25c'] + lines['25d'] + lines['25e'];
  lines['26'] = 0; // amended returns only
  lines['27'] = lines['25f'] - lines['26'];
  const net = Math.max(0, lines['24']);
  lines['28'] = Math.max(0, lines['27'] - net);
  lines['29'] = Math.max(0, net - lines['27']);
  // ---- Line 30: use tax (records, or 0.04% of Maine AGI plus tax on items of $1,000 or more).
  const ut = panelRows(ctx, 'me-use-tax')[0];
  lines['30'] = 0;
  if (ut) {
    const method = String(ut.method || 'none');
    if (method === 'records') lines['30'] = dollars(Math.max(0, pos(ut.purchases) * rules.useTax.rate - pos(ut.otherStateTax)));
    else if (method === 'table') lines['30'] = dollars(Math.max(0, Math.max(0, lines['16']) * rules.useTax.agiRate + pos(ut.purchases1000OrMore) * rules.useTax.rate - pos(ut.otherStateTax)));
  }
  const pay = panelRows(ctx, 'me-payments')[0] || {};
  lines['31'] = dollars(pos(pay.contributions));
  lines['32'] = 0; // Form 2210ME penalty: not figured
  const extra = lines['30'] + lines['31'] + lines['32'];
  lines['33'] = Math.max(0, lines['28'] - extra);
  lines['34a'] = Math.min(lines['33'], dollars(pos(pay.applyToNextYear)));
  lines['34b'] = lines['33'] - lines['34a'];
  lines['35'] = lines['29'] + Math.max(0, extra - lines['28']);
  if (lines['34a'] > 0) notes.push(`$${lines['34a']} of your overpayment is credited to next year's estimated tax (line 34a).`);

  // ---- Filing requirement.
  if (lines['15a'] === 0 && lines['16'] < standard + exBase && lines['25f'] === 0) notes.push('Income subject to Maine tax is less than your standard deduction plus exemptions and you have no addition modifications: a Maine return is not required unless you are due a refund.');
  rules.provisional.forEach(n => notes.push(n));

  const nonref = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: false });
  const refund = (id: string, line: string, label: string, amount: number): StateCredit => ({ id, line, label, amount, refundable: true });
  // Schedule A line 23 already limits the nonrefundable credits to line 22; the engine applies them in this order.
  const credits: StateCredit[] = [
    nonref('child_care_nonrefundable', 'A-11', 'Child care credit, nonrefundable part', SA['11']),
    nonref('adult_dependent_care_nonrefundable', 'A-12', 'Adult dependent care credit, nonrefundable part', SA['12']),
    nonref('dependent_exemption_nonrefundable', 'A-10', 'Dependent exemption tax credit, nonrefundable (nonresidents)', SA['10'] || 0),
    nonref('eitc_nonrefundable', 'A-13', 'Earned income tax credit, nonrefundable (nonresidents)', SA['13'] || 0),
    nonref('other_states', 'A-14', 'Credit for income tax paid to other jurisdictions (worksheet, Schedule A line 14)', SA['14']),
    nonref('business_credits', 'A-15', 'Other nonrefundable credits (Schedule A lines 15-20)', ['15', '16', '17', '18', '19', '20'].reduce((s, l) => s + SA[l], 0)),
    refund('dependent_exemption', 'A-1', 'Dependent exemption tax credit', SA['1']),
    refund('child_care', 'A-2', 'Child care credit, refundable part (up to $500)', SA['2']),
    refund('adult_dependent_care', 'A-3', 'Adult dependent care credit, refundable part', SA['3']),
    refund('eitc', 'A-4', `Maine earned income tax credit (${eic && eic.childrenColumn > 0 ? '25' : '50'}% of the federal EIC)`, SA['4']),
    refund('other_refundable', 'A-5', 'Other refundable credits (Schedule A lines 5-8)', SA['5'] + SA['6'] + SA['7'] + SA['8']),
    refund('ptfc', '25d', 'Property tax fairness credit', lines['25d']),
    refund('stfc', '25e', 'Sales tax fairness credit', lines['25e']),
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  const wh = stateWithholding(ctx);
  if (lines['25a'] > 0) payments.push({ id: 'withholding', line: '25a', label: 'Maine income tax withheld', amount: lines['25a'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: '25b' }));
  const otherTaxes: StateLine[] = [];
  if (lines['30']) otherTaxes.push({ line: '30', label: 'Maine use tax', amount: lines['30'] });
  if (lines['31']) otherTaxes.push({ line: '31', label: 'Charitable contributions and park passes (Schedule CP)', amount: lines['31'] });

  const step = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('14', 'Federal adjusted gross income'), step('15a', 'Income addition modifications (Schedule 1A)'),
    step('15b', 'Income subtraction modifications (Schedule 1S)'), step('16', 'Maine adjusted gross income'),
    step('17', `Deduction (${lines['17a'] && deduction !== standard ? 'itemized, Schedule 2' : 'standard'})`),
    step('18', `Exemptions (${lines['13']} x $${rules.exemption})`), step('19', 'Taxable income'), step('20', 'Income tax'), ...(py ? [step('21', 'Nonresident credit (Schedule NR)')] : []),
    step('23', 'Nonrefundable credits (Schedule A)'), step('24', 'Net tax'), step('25a', 'Maine income tax withheld'),
    step('25c', 'Refundable credits (Schedule A)'), step('25d', 'Property tax fairness credit'), step('25e', 'Sales tax fairness credit'),
    step('25f', 'Total payments and refundable credits'), step('28', 'Overpaid'), step('29', 'Underpaid'), step('34b', 'Refund'), step('35', 'Amount due'),
  ];

  return {
    filingStatus: st.code,
    filingStatusLabel: st.label,
    startingPoint: { label: 'Form 1040ME line 14: federal adjusted gross income', amount: lines['14'] },
    stateIncome: lines['16'],
    deductions: lines['17'],
    exemptions: lines['18'],
    taxableIncome: lines['19'],
    taxBeforeCredits: lines['22'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines,
      Object.fromEntries(Object.entries(A1).map(([k, v]) => [`1A-${k}`, v])),
      Object.fromEntries(Object.entries(S1).map(([k, v]) => [`1S-${k}`, v])),
      Object.fromEntries(Object.entries(P).map(([k, v]) => [`P-${k}`, v])),
      Object.fromEntries(Object.entries(S2).map(([k, v]) => [`2-${k}`, v])),
      Object.fromEntries(Object.entries(SA).map(([k, v]) => [`A-${k}`, v])),
      Object.fromEntries(Object.entries(PT).map(([k, v]) => [`PT-${k}`, v])),
      Object.fromEntries(Object.entries(NR).map(([k, v]) => [`NR-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
    // The income Maine taxes (Maine AGI less the Schedule NR non-Maine AGI) and the tax after credits.
    creditBase: { income: py ? lines['16'] - (NR['6'] || 0) : lines['16'], tax: lines['24'] },
  };
}

/** Part-year resident or nonresident: Form 1040ME with Schedule NR (the nonresident credit on line 21). */
function computeMePartYear(ctx: StateContext, rules: MeYearRules): StateComputation {
  return computeMe(ctx, rules, (ctx.residency === 'nonresident' ? ctx.nonresident : ctx.partYear)!);
}

/**
 * WP-M2: Credit for Income Tax Paid to Other Jurisdiction worksheet (2024 and 2025, 36 M.R.S. 5217-A), one per state, for
 * residents and part-year residents (nonresidents none). Line 1 Maine AGI (`home.income`; part-year: line 16 less
 * Schedule NR line 6); line 2a the income sourced to and taxed by the other state (part-year: received while a Maine
 * resident), at most Form 1040ME line 14; lines 2b and 2c (modifications attributable to it) 0; line 3 = 2d / 1, four
 * places, at most 1.0000; line 4a = Form 1040ME line 20 (part-year: line 20 - line 21; `home.tax`) x line 3; line 4b the
 * other state's tax, prorated by the Worksheet to Prorate the Tax Paid (line 4 = 2d / the other state's adjusted gross
 * income, four places) when that state taxed more than line 2d; line 5 the lesser. Whole dollars.
 */
function meOtherStateCredit(ctx: StateContext, _rules: MeYearRules, home: OtherStateCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const py = ctx.residency === 'part_year';
  const line14 = dollars(num(ctx.federal.agiCalc.result));
  const r4 = (n: number) => Math.round(n * 10000 + 1e-9) / 10000;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const L2a = Math.max(0, Math.min(dollars(sourcedWhileResident(ctx, r)['11'] || 0), line14));
    const L2d = L2a;
    if (L2d <= 0 || home.income <= 0) return;
    const L3 = L2d >= home.income ? 1 : r4(L2d / home.income);
    const L4a = dollars(Math.max(0, home.tax) * L3);
    const P4 = base.income > L2d ? r4(L2d / base.income) : 1;
    const L4b = dollars(base.tax * P4);
    const L5 = Math.max(0, Math.min(L4a, L4b));
    const k = `OJ-${r.state}-`;
    Object.assign(out.lines, { [`${k}1`]: home.income, [`${k}2a`]: L2a, [`${k}2d`]: L2d, [`${k}3-x10000`]: Math.round(L3 * 10000), [`${k}4a`]: L4a, [`${k}4b`]: L4b, [`${k}5`]: L5 });
    if (P4 < 1) Object.assign(out.lines, { [`${k}P3`]: dollars(base.income), [`${k}P4-x10000`]: Math.round(P4 * 10000), [`${k}P5`]: dollars(base.tax) });
    out.credited.push({ fromState: r.state, sourceTaxPaid: L4b, homeAttributableTax: L4a, creditAllowed: L5 });
    out.total += L5;
  });
  if (out.credited.length) {
    out.lines['OJ-total'] = out.total;
    out.notes.push(`Credit for income tax paid to other jurisdictions (Schedule A line 14): line 2a is the income ${py ? 'you received while a Maine resident that is ' : ''}sourced to and taxed by the other state (wages for work done there; not income from work in Maine, including telework from Maine), and line 4b is that state's tax as this app figures it, prorated when it taxed more than line 2d. Modifications attributable to that income (lines 2b and 2c), local taxes and Canadian provinces are not figured. Enclose a copy of the other state's return.`);
  }
  return out;
}

const TYPED_LINES: [string, string][] = [
  ['1A-2', 'Schedule 1A line 2: net operating loss recovery adjustment'], ['1A-4', 'Schedule 1A line 4: bonus depreciation add-back'],
  ['1A-5', 'Schedule 1A line 5: fiduciary adjustment (additions)'], ['1A-6', 'Schedule 1A line 6: nonresident installment gain election'],
  ['1A-7', 'Schedule 1A line 7: pass-through financial institution losses'], ['1A-8', 'Schedule 1A line 8: wellness programs credit adjustment'],
  ['1A-9', 'Schedule 1A line 9: enrolled tribal members (Schedule ETM)'], ['1A-10', 'Schedule 1A line 10: other additions'],
  ['1S-6', 'Schedule 1S line 6: military survivor benefit plan annuities'], ['1S-9', 'Schedule 1S line 9: fiduciary adjustment (subtractions)'],
  ['1S-10', 'Schedule 1S line 10: bonus depreciation and section 179 recapture'], ['1S-11', 'Schedule 1S line 11: medical cannabis business expenses'],
  ['1S-12', 'Schedule 1S line 12: adult use cannabis business expenses'], ['1S-13', 'Schedule 1S line 13: net operating loss recapture'],
  ['1S-14', 'Schedule 1S line 14: FAME nonprofit student loan repayment'], ['1S-15', 'Schedule 1S line 15: qualified health care student loan payments'],
  ['1S-16', 'Schedule 1S line 16: municipal property tax benefits for seniors'], ['1S-17', 'Schedule 1S line 17: family development account'],
  ['1S-18', 'Schedule 1S line 18: Maine municipal / airport bond interest in federal AGI'], ['1S-19', 'Schedule 1S line 19: work opportunity credit wage reduction'],
  ['1S-20', 'Schedule 1S line 20: capital construction fund'], ['1S-21', 'Schedule 1S line 21: pass-through financial institution income'],
  ['1S-22', 'Schedule 1S line 22: affordable housing depreciation recapture'], ['1S-23', 'Schedule 1S line 23: eligible timberlands gain'],
  ['1S-24', 'Schedule 1S line 24: business interest deduction recapture'], ['1S-25', 'Schedule 1S line 25: enrolled tribal members (Schedule ETM)'],
  ['1S-26', 'Schedule 1S line 26: other subtractions'],
  ['2-2b', 'Schedule 2 line 2b: costs of producing Maine-exempt income'], ['2-2c', 'Schedule 2 line 2c: pass-through financial institution items'],
  ['2-3a', 'Schedule 2 line 3a: costs of producing income taxable only by Maine'],
  ['20a', 'Form 1040ME line 20a: tax credit recapture'],
  ['A-3', 'Schedule A line 3: adult dependent care credit, refundable part'], ['A-12', 'Schedule A line 12: adult dependent care credit, nonrefundable part'],
  ['A-5', 'Schedule A line 5: student loan repayment tax credit'], ['A-6', 'Schedule A line 6: historic rehabilitation credit'],
  ['A-7', 'Schedule A line 7: Dirigo business incentives credit (refundable)'], ['A-8', 'Schedule A line 8: other refundable credits'],
  ['A-15', 'Schedule A line 15: seed capital credit'], ['A-16', 'Schedule A line 16: research expense credit'],
  ['A-17', 'Schedule A line 17: carryforward of certain credits'], ['A-18', 'Schedule A line 18: Pine Tree Development Zone credit'],
  ['A-19', 'Schedule A line 19: Dirigo credit (nonrefundable)'], ['A-20', 'Schedule A line 20: other nonrefundable credits'],
];

const PANELS: StatePanelDef[] = [
  {
    key: 'me-retirement', section: 'adjustments', title: 'Maine pension income deduction (Schedule 1S line 4)',
    officialTitle: 'Pension Income Deduction Worksheet',
    shortExplanation: 'Military retirement pay is subtracted in full. Other pensions, 401(k), 403(b), 457(b) and IRA distributions are deductible up to the yearly cap per person, less Social Security and railroad benefits received. Mark each 1099-R; unmarked ones count as eligible pensions. Not eligible: distributions before 55 that are not equal periodic payments, 457(f), excess contributions, Form 4972 lump sums.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Kind', kind: 'select', options: [['pension', 'Eligible pension, 401(k), 403(b), 457(b) or IRA'], ['military', 'U.S. military retirement pay'], ['railroad', 'Railroad retirement (RRB-1099-R, tier 2)'], ['mainePersPickup', 'MainePERS (pick-up contributions on Schedule 1S line 7)'], ['notEligible', 'Not eligible (early, 457(f), excess contributions, lump sum)']] },
    ],
  },
  {
    key: 'me-person-facts', section: 'adjustments', title: 'Maine facts per person',
    officialTitle: 'Schedule 1S lines 4-5',
    shortExplanation: 'Railroad retirement benefits received (they reduce the pension deduction cap) and non-Maine active duty military pay.',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add person',
    fields: [
      { key: 'owner', label: 'Who', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'railroadBenefits', label: 'Railroad retirement benefits received (whether taxable or not)', kind: 'money' },
      { key: 'militaryPay', label: 'Schedule 1S line 5: active duty military pay for service outside Maine', kind: 'money' },
    ],
  },
  {
    key: 'me-facts', section: 'adjustments', title: 'Maine facts',
    officialTitle: 'Form 1040ME lines 13, 17; Schedules 1A, 1S; child care credit',
    shortExplanation: 'Facts the federal return does not hold.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'spouseExemption', label: 'Married filing separately: you could claim a federal exemption for your spouse', kind: 'check' },
      { key: 'spouseItemizes', label: 'Married filing separately: your spouse itemizes on the Maine return', kind: 'check' },
      { key: 'mainePersContributions', label: 'Schedule 1A line 3: MainePERS contributions (Maine state or municipal W-2)', kind: 'money' },
      { key: 'mainePersPickupTaxed', label: 'Schedule 1S line 7: MainePERS pick-up contributions previously taxed by Maine', kind: 'money' },
      { key: 'star5Share', label: 'Child care credit: share of child care expenses paid to a Star 5 provider (0 to 1)', kind: 'number' },
      { key: 'railroadNotInAgi', label: 'Schedule PTFC/STFC line 2b: railroad retirement benefits not in federal income', kind: 'money' },
      { key: 'notMaineResident', label: 'Not eligible for the sales tax fairness credit', kind: 'check' },
    ],
  },
  {
    key: 'me-interest-facts', section: 'adjustments', title: 'Maine interest facts',
    officialTitle: 'Schedule 1A line 1 and Schedule 1S line 1',
    shortExplanation: 'Maine taxes other states\' bond interest (1099-INT box 8 and 1099-DIV box 12 are added for you) and exempts U.S. government interest (1099-INT box 3 is subtracted for you). Enter what your forms do not show.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add',
    fields: [
      { key: 'maineBondInterest', label: 'Part of box 8 / box 12 interest from Maine bonds', kind: 'money' },
      { key: 'otherStateInterestNotOn1099', label: 'Other states\' bond interest not on a 1099', kind: 'money' },
      { key: 'usObligationOther', label: 'Other U.S. obligation interest in federal AGI', kind: 'money' },
    ],
  },
  {
    key: 'me-529', section: 'adjustments', title: 'Maine 529 contributions (Schedule 1S line 8)',
    officialTitle: 'Contributions to qualified tuition programs',
    shortExplanation: 'Up to $1,000 per beneficiary of contributions to any state\'s 529 plan, if federal AGI is not over $100,000 ($200,000 joint, head of household or surviving spouse).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [
      { key: 'beneficiary', label: 'Beneficiary', kind: 'text' },
      { key: 'contributions', label: 'Contributions this year', kind: 'money' },
    ],
  },
  {
    key: 'me-modifications', section: 'adjustments', title: 'Other Maine modifications and credits',
    officialTitle: 'Schedules 1A, 1S, 2 and A; Form 1040ME line 20a',
    shortExplanation: 'Items the federal return does not hold, one row per line with its amount.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'me-ptfc', section: 'credits', title: 'Maine property tax fairness credit',
    officialTitle: 'Schedule PTFC/STFC lines 4-14',
    shortExplanation: 'A refundable credit when property tax or rent on your Maine home is high compared with income.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'propertyTax', label: 'Line 4: property tax paid on your Maine home this year', kind: 'money' },
      { key: 'rent', label: 'Line 5a: rent paid for your Maine home', kind: 'money' },
      { key: 'rentIncludesUtilities', label: 'Line 5b: the rent includes heat, utilities or furniture', kind: 'check' },
      { key: 'utilitiesInRent', label: 'Line 5c: the amount for heat, utilities or furniture, if known (otherwise 15% of rent)', kind: 'money' },
      { key: 'disabledVeteran', label: 'Line 14: you or your spouse are rated 100% permanently and totally disabled by the VA', kind: 'check' },
    ],
  },
  {
    key: 'me-use-tax', section: 'credits', title: 'Maine use tax',
    officialTitle: 'Form 1040ME line 30',
    shortExplanation: 'Use tax on purchases from sellers who did not collect Maine sales tax: 5.5% of the purchases, or 0.04% of Maine AGI plus the tax on items of $1,000 or more.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'method', label: 'How', kind: 'select', options: [['none', 'No use tax is due'], ['records', 'I know my purchases'], ['table', '0.04% of Maine AGI plus items of $1,000 or more']] },
      { key: 'purchases', label: 'Purchases subject to use tax', kind: 'money' },
      { key: 'purchases1000OrMore', label: 'Items costing $1,000 or more', kind: 'money' },
      { key: 'otherStateTax', label: 'Sales tax paid to another state on those purchases', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('ME'),
    title: 'Maine estimated and other payments',
    officialTitle: 'Form 1040ME lines 25b, 31 and 34a',
    fields: [
      ...(paymentsPanel('ME').fields || []),
      { key: 'contributions', label: 'Line 31: charitable contributions and park passes (Schedule CP)', kind: 'money' },
      { key: 'applyToNextYear', label: 'Line 34a: overpayment to credit to next year\'s estimated tax', kind: 'money' },
    ],
  },
];

export const ME: StateModule<MeYearRules> = {
  code: 'ME',
  name: 'Maine',
  forms: { resident: 'Form 1040ME', nonresident: 'Form 1040ME with Schedule NR (nonresident)' },
  years: ME_RULES,
  computeResident: computeMe,
  partYear: { method: 'income_ratio', form: 'Form 1040ME with Schedule NR (part-year resident)', compute: computeMePartYear },
  nonresident: { method: 'income_ratio', form: 'Form 1040ME with Schedule NR (nonresident)', compute: computeMePartYear },
  otherStateCredit: { form: 'Credit for Income Tax Paid to Other Jurisdiction worksheet (Form 1040ME Schedule A line 14)', compute: meOtherStateCredit },
  // Pre-M2: Maine-source income less the base standard deduction, from the year's table (the old table used the 2024
  // single brackets for every status, doubled for joint filers).
  legacyNonresidentTax: (sourced, status, rules) => {
    const st = meFilingStatus(status);
    const deduction = rules.standardDeduction[st.key];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: meTax(taxable, st.sched, rules), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // 36 M.R.S. 5122(1)(H), (1)(DD): Maine adds back only losses carried back, and carryovers used in 2009 to 2011.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  reciprocalWith: [], // Maine has no reciprocal agreements
  panels: PANELS,
};
