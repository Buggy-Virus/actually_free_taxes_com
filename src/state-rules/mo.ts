/**
 * Missouri (WP-S2): resident Form MO-1040 for tax years 2024, 2025 and 2026, line by line, with Form MO-A (Parts 1-3),
 * the federal income tax deduction, the tax chart, the Missouri Working Family Tax Credit (MO-WFTC) and the payments.
 *
 * Sources, read 2026-11-30 on dor.mo.gov:
 * - MO-1040 Instructions 2024 and 2025 (dor.mo.gov/forms/MO-1040%20Instructions_<year>.pdf): filing requirements and
 *   rounding (p. 3), filing status and line instructions (pp. 6-12), MO-A Parts 1-3 (pp. 12-17), tax chart (p. 21),
 *   MO-WFTC (pp. 43-44).
 * - Form MO-A 2024 and 2025, the 2024 and 2025 Tax Charts and the calculating MO-1040 for both years.
 * - 2026, read 2026-12-28: MO-1040 Instructions 2026 (revised 12-2026; the booklet holds the instructions, the tax chart
 *   on p. 21 and the forms MO-1040, MO-A, MO-CR, MO-NRI and MO-WFTC) and Form MO-CR 2026. Every line was compared with
 *   2025. New in 2026: the chart, the maximum Social Security benefit, the payroll tax limits, the MO-WFTC investment
 *   income limit, line 9 also less the refundable adoption credit, the Schedule 2 line numbers on line 10, and Form
 *   MO-CR line 8 rounded to one decimal. The standard deduction is the federal one, so it follows the federal return.
 *
 * Missouri starts from federal AGI split between spouses (line 1Y / 1S), applies MO-A modifications, subtracts the
 * pension / Social Security exemptions, the federal tax deduction, the standard or itemized deduction and other
 * deductions, then taxes each spouse's share of the result on the chart.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form MO-NRI (computeMoPartYear). The resident credit (line 31,
 * WP-M2) is Form MO-CR, figured per spouse (`moResidentCredit`). A part-year resident's return is figured both ways
 * (MO-NRI, and a full-year resident return with MO-CR) and the lower tax is used. The Kansas City and St. Louis earnings taxes are local
 * returns (src/local-rules/mo-earnings.ts, WP-L3); W-2 box 19 stays the earnings tax deducted on MO-A Part 2 line 10.
 * Left to other packages: the property tax credit (MO-PTS) and the MO-TC credits are typed amounts;
 * MO-2210 is not figured.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { capitalGainsFromOtherFormsByTerm } from '../income-docs.js';
import { form4797Amounts, creditableReturns, dollars, localWithholding, otherStateBase, sourcedWhileResident, num, panelItems, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding, netTaxOf, lumpSumFigure } from './common.js';
import { noteForTypedAmountsWithoutPerson, typedAmountsOfEachSpouse } from './typed-amounts-of-each-spouse.js';

const DOR = 'https://dor.mo.gov/forms';

/** One row of the tax chart: over `over`, the tax is `base` plus `rate` of the excess. */
interface ChartRow { over: number; base: number; rate: number }

export interface MoYearRules extends StateYearRulesBase {
  /** Tax chart, Section A. */
  chart: ChartRow[];
  /** Line 12: federal tax percentage by Missouri AGI (line 6): [up to, percent]; above the last, 0. */
  federalTaxPercent: [number, number][];
  /** Line 13: the deduction is at most $5,000 ($10,000 married filing combined). */
  federalTaxCap: { single: number; combined: number };
  /** Line 15: additional exemption for head of household and qualifying widow(er). */
  hohExemption: number;
  /** MO-A Part 1 line 18: 100% capital gain subtraction (2025 on). */
  capitalGainSubtraction: boolean;
  /** MO-A lines 12 and 15: 529 and ABLE contributions, $8,000 ($16,000 combined) each. */
  savingsMax: { single: number; combined: number };
  /** MO-A Part 3 Section A line 2: maximum Social Security benefit. */
  publicPensionMax: number;
  /** MO-A Part 3 Section B: income thresholds and the $6,000 private pension limit. */
  privatePension: { max: number; combined: number; single: number; separate: number };
  /** MO-A Part 3 Section C: Social Security exemption from age 62. */
  socialSecurityAge: number;
  /** MO-A Part 2 lines 2-5: Social Security tax and railroad retirement tax caps. */
  payrollTaxCaps: { socialSecurity: number; railroad: number };
  /** MO-WFTC: 20% of the federal EIC, investment income limit. */
  wftc: { rate: number; investmentIncomeLimit: number };
  /**
   * Line 9 is also less Form 1040 line 30, the refundable adoption credit. The 2026 instructions list it; those of 2024 and
   * 2025 ("line 27 and 29", "line 27a and 29") do not.
   */
  lineNineSubtractsRefundableAdoptionCredit: boolean;
  /** Form MO-CR line 8: decimals of the percentage (2026: "Round to the nearest first decimal place"; before: whole). */
  otherStateCreditPercentageDecimals: 0 | 1;
  /** Figures of this year that no published MO-1040 for the year confirms yet (shown as a note on every return). */
  provisional: string[];
}

/** Chart rows from the bracket width: base = cumulative tax rounded to the dollar (the rule the 2024 / 2025 charts use). */
function chartFromWidth(width: number, rates: number[]): ChartRow[] {
  const rows: ChartRow[] = [{ over: 0, base: 0, rate: 0 }];
  let exact = 0;
  rates.forEach((rate, i) => {
    rows.push({ over: width * (i + 1), base: Math.round(exact + 1e-9), rate });
    exact += width * rate;
  });
  return rows;
}
const RATES = [0.02, 0.025, 0.03, 0.035, 0.04, 0.045];
// 2024 Tax Chart: "$0 to $1,273 ... $0; Over $1,273 ... 2.00% ...; Over $8,911 ... $248 plus 4.80%".
const CHART_2024: ChartRow[] = [...chartFromWidth(1273, RATES), { over: 8911, base: 248, rate: 0.048 }];
// 2025 Tax Chart: "$0 to $1,313 ... $0; ... Over $9,191 ... $256 plus 4.7% of the excess over $9,191".
const CHART_2025: ChartRow[] = [...chartFromWidth(1313, RATES), { over: 9191, base: 256, rate: 0.047 }];
// 2026 Tax Chart (MO-1040 Instructions 2026, p. 21): "$0 to $1,348 ... $0; ... Over $9,436 ... $263 plus 4.7% of the
// excess over $9,436", with the base amounts 0, 27, 61, 101, 148 and 202 between.
const CHART_2026: ChartRow[] = [...chartFromWidth(1348, RATES), { over: 9436, base: 263, rate: 0.047 }];

const COMMON = {
  // Line 12 chart (2024, 2025 and 2026): 35% to $25,000, 25% to $50,000, 15% to $100,000, 5% to $125,000, 0% above.
  federalTaxPercent: [[25000, 0.35], [50000, 0.25], [100000, 0.15], [125000, 0.05]] as [number, number][],
  federalTaxCap: { single: 5000, combined: 10000 },
  hohExemption: 1400,
  savingsMax: { single: 8000, combined: 16000 },
  privatePension: { max: 6000, combined: 32000, single: 25000, separate: 16000 },
  socialSecurityAge: 62,
};

export const MO_RULES: Partial<Record<TaxYear, MoYearRules>> = {
  2024: {
    sources: [`${DOR}/MO-1040%20Instructions_2024.pdf`, `${DOR}/MO-A_2024.pdf`, `${DOR}/2024%20Tax%20Chart_2024.pdf`],
    chart: CHART_2024,
    ...COMMON,
    capitalGainSubtraction: false,
    publicPensionMax: 46381, // MO-A 2024 Part 3 Section A line 2
    payrollTaxCaps: { socialSecurity: 10453, railroad: 16583 }, // instructions 2024, MO-A Part 2 lines 2-5
    wftc: { rate: 0.2, investmentIncomeLimit: 4300 }, // MO-WFTC 2024
    lineNineSubtractsRefundableAdoptionCredit: false,
    otherStateCreditPercentageDecimals: 0,
    provisional: [],
  },
  2025: {
    sources: [`${DOR}/MO-1040%20Instructions_2025.pdf`, `${DOR}/MO-A_2025.pdf`, `${DOR}/2025%20Tax%20Chart_2025.pdf`],
    chart: CHART_2025,
    ...COMMON,
    capitalGainSubtraction: true, // MO-A 2025 line 18 "Capital Gain"
    publicPensionMax: 47633,
    payrollTaxCaps: { socialSecurity: 10918, railroad: 17327 },
    wftc: { rate: 0.2, investmentIncomeLimit: 4400 },
    lineNineSubtractsRefundableAdoptionCredit: false,
    otherStateCreditPercentageDecimals: 0,
    provisional: [],
  },
  2026: {
    sources: [`${DOR}/MO-1040%20Instructions_2026.pdf`, `${DOR}/MO-CR_2026.pdf`],
    chart: CHART_2026,
    ...COMMON,
    capitalGainSubtraction: true, // MO-A 2026 line 18
    publicPensionMax: 48967, // MO-A 2026 Part 3 Section A line 2
    payrollTaxCaps: { socialSecurity: 11439, railroad: 18157 }, // instructions 2026, MO-A Part 2 lines 2-5
    wftc: { rate: 0.2, investmentIncomeLimit: 4500 }, // MO-WFTC 2026 line 3
    lineNineSubtractsRefundableAdoptionCredit: true,
    otherStateCreditPercentageDecimals: 1,
    provisional: [],
  },
};

/** MO-1040 filing status. Someone who can be claimed as a dependent selects "Claimed as a dependent". */
export function moFilingStatus(status: FilingStatus, dependent: boolean): { code: string; label: string } {
  if (status === 'married_joint') return { code: 'MFC', label: 'Married filing combined' };
  if (dependent) return { code: 'DEP', label: 'Claimed as a dependent' };
  switch (status) {
    case 'married_separate': return { code: 'MFS', label: 'Married filing separately' };
    case 'head_of_household': return { code: 'HOH', label: 'Head of household' };
    case 'qualifying_surviving_spouse': return { code: 'QW', label: 'Qualifying widow(er)' };
    default: return { code: 'S', label: 'Single' };
  }
}

/** Tax on one person's taxable income from the chart (Section B worksheet), rounded to the dollar. */
export function moChartTax(taxable: number, chart: ChartRow[]): number {
  if (taxable <= 0) return 0;
  let row = chart[0];
  for (const r of chart) if (taxable > r.over) row = r;
  return dollars(row.base + (taxable - row.over) * row.rate);
}

/** Line 12: the federal tax percentage for Missouri AGI. */
export function moFederalTaxPercent(moAgi: number, rules: MoYearRules): number {
  const row = rules.federalTaxPercent.find(([upTo]) => moAgi <= upTo);
  return row ? row[1] : 0;
}

/** Age by December 31, or null without a date of birth. */
function ageBy(dob: string | undefined, year: number): number | null {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
  return m && Number(m[1]) <= year ? year - Number(m[1]) : null;
}

/** MO-A lines a user may enter directly. */
const TYPED_LINES: [string, string][] = [
  ['A2', 'MO-A line 2: partnership, fiduciary, S corporation, NOL or other addition'],
  ['A3', 'MO-A line 3: nonqualified 529 distribution'],
  ['A4', 'MO-A line 4: food pantry contributions on Schedule A'],
  ['A6', 'MO-A line 6: nonqualified ABLE distribution'],
  ['S11', 'MO-A line 11: partnership / fiduciary / S corporation, combat pay, other subtraction'],
  ['S13', 'MO-A line 13: qualified health insurance premiums (Form 5695)'],
  ['S14', 'MO-A line 14: depreciation adjustment'],
  ['S16', 'MO-A line 16: agriculture disaster relief'],
  ['S17', 'MO-A line 17: business income deduction (20% of Missouri-source business income)'],
  ['D16', 'MO-1040 line 16: long-term care insurance deduction (worksheet)'],
  ['D17', 'MO-1040 line 17: health care sharing ministry'],
  ['D18', 'MO-1040 line 18: active duty military income'],
  ['D19', 'MO-1040 line 19: inactive duty (National Guard / reserve) military income'],
  ['D21', 'MO-1040 line 21: farmland to a beginning farmer'],
  ['D24', 'MO-1040 line 24: foster parent deduction (Form 5870)'],
];

function computeMo(ctx: StateContext, rules: MoYearRules): StateComputation {
  const fed = ctx.federal;
  const year = ctx.year;
  const fs = ctx.input.filingStatus;
  const combined = fs === 'married_joint';
  const status = moFilingStatus(fs, !!ctx.input.taxpayer?.canBeClaimedAsDependent);
  const notes: string[] = [];
  const lines: Record<string, number> = {};
  const MA: Record<string, number> = {};
  const sources = ctx.input.otherIncome?.sources || [];
  const facts = panelRows(ctx, 'mo-facts')[0] || {};
  const typed = panelRows(ctx, 'mo-other-lines');
  const typedBy = (line: string, who: PersonRole) => dollars(typed.filter(r => String(r.line) === line && (combined && r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who).reduce((s, r) => s + pos(r.amount), 0));
  const people: PersonRole[] = combined ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const P = (who: PersonRole) => (who === 'spouse' ? 'S' : 'Y');
  const ownerOf = (o: unknown): PersonRole => (combined && o === 'spouse' ? 'spouse' : 'taxpayer');
  const dists = fed.retirementDistributions || [];
  const marks = panelRows(ctx, 'mo-retirement');
  const kindOf = (id: number) => String(marks.find(r => String(r.sourceId) === String(id))?.kind || '');
  const ssBenefit = (who: PersonRole) => sources.filter(s => s.type === 'SSA-1099' && ownerOf(s.owner) === who).reduce((t, s) => t + pos(s.amount), 0);
  const ssTotal = people.reduce((t, w) => t + ssBenefit(w), 0);
  const taxableSs = pos(fed.socialSecurity?.taxable);
  const ssShare = (who: PersonRole) => (ssTotal > 0 ? ssBenefit(who) / ssTotal : (who === 'taxpayer' ? 1 : 0));

  // ---- Line 1: federal AGI, split between spouses on a combined return (Worksheet for Line 1). Negative AGI is $0.
  const fagi = Math.max(0, dollars(num(fed.agiCalc.result)));
  if (combined) {
    const sales = ctx.input.otherIncome?.capitalSales || [];
    const typedBySpouse = typedAmountsOfEachSpouse(ctx);
    const gainsFromOtherForms = (who: PersonRole) => {
      const net = capitalGainsFromOtherFormsByTerm(ctx.input.otherIncome?.capitalGainsFromOtherForms, who);
      return net.short + net.long;
    };
    const raw = (who: PersonRole) => Math.max(0,
      pos(fed.personIncome?.[who]?.wages) + num(fed.personIncome?.[who]?.selfEmploymentProfit)
      + sources.filter(s => ownerOf(s.owner) === who && ['1099-INT', '1099-DIV', '1099-G', '1099-MISC', 'W-2G', 'Other', 'Schedule K-1'].includes(s.type)).reduce((t, s) => t + num(s.amount), 0)
      + dists.filter(d => ownerOf(d.owner) === who).reduce((t, d) => t + pos(d.taxable), 0)
      + taxableSs * ssShare(who)
      + sales.filter(s => ownerOf((s as { owner?: string }).owner) === who).reduce((t, s) => t + num((s as { proceeds?: number }).proceeds) - num((s as { costBasis?: number }).costBasis), 0)
      + gainsFromOtherForms(who)
      + form4797Amounts(ctx.input, fed, { owner: who }).ordinary + form4797Amounts(ctx.input, fed, { owner: who }).capital
      + typedBySpouse.income[who] - typedBySpouse.adjustments[who]);
    const rY = raw('taxpayer');
    const rS = raw('spouse');
    const typedS = facts.spouseFagi !== undefined && facts.spouseFagi !== '' && facts.spouseFagi !== null ? Math.min(fagi, Math.max(0, dollars(num(facts.spouseFagi)))) : null;
    lines['1S'] = typedS !== null ? typedS : (rY + rS > 0 ? dollars(fagi * rS / (rY + rS)) : 0);
    lines['1Y'] = fagi - lines['1S'];
    if (typedS === null) notes.push(...noteForTypedAmountsWithoutPerson(typedBySpouse, 'divided between lines 1Y and 1S in proportion to the other income'));
    if (typedS === null && rS > 0) notes.push('Line 1Y / 1S: federal AGI is split by each spouse\'s own income items less their own adjustments (amounts with no person chosen in proportion); enter the spouse\'s share on the Missouri facts panel to use your own split.');
  } else {
    lines['1Y'] = fagi;
    lines['1S'] = 0;
  }

  // ---- MO-A Part 1: additions (1-6) and subtractions (8-18), by person.
  const treasuryBy = (who: PersonRole) => sources.filter(s => s.type === '1099-INT' && ownerOf(s.owner) === who).reduce((t, s) => t + pos(s.treasuryInterest), 0);
  const exemptBy = (who: PersonRole) => sources.filter(s => ownerOf(s.owner) === who).reduce((t, s) => t + (s.type === '1099-INT' ? pos(s.taxExemptInterest) : 0) + (s.type === '1099-DIV' ? pos(s.exemptInterestDividends) : 0), 0);
  const savings = panelRows(ctx, 'mo-529');
  const savingsBy = (plan: string, who: PersonRole) => savings.filter(r => String(r.plan || '529') === plan && ownerOf(r.owner) === who).reduce((t, r) => t + pos(r.amount), 0);
  const legacy529 = panelItems(ctx, 'state-529-general').reduce((s, p) => s + (p.rows && p.rows.length ? 0 : pos(p.amount)), 0);
  const capCombined = (amounts: Record<PersonRole, number>, single: number, comb: number): Record<PersonRole, number> => {
    // $8,000 per person ($16,000 for a combined return in total).
    if (!combined) return { taxpayer: Math.min(amounts.taxpayer, single), spouse: 0 };
    const tp = Math.min(amounts.taxpayer, comb);
    return { taxpayer: tp, spouse: Math.min(amounts.spouse, comb - tp) };
  };
  const c529 = capCombined({ taxpayer: savingsBy('529', 'taxpayer') + legacy529, spouse: savingsBy('529', 'spouse') }, rules.savingsMax.single, rules.savingsMax.combined);
  const cAble = capCombined({ taxpayer: savingsBy('able', 'taxpayer'), spouse: savingsBy('able', 'spouse') }, rules.savingsMax.single, rules.savingsMax.combined);
  const salesAll = ctx.input.otherIncome?.capitalSales || [];
  const line7a = num(fed.incomeLines?.['7']);
  for (const who of people) {
    const p = P(who);
    MA[`1${p}`] = dollars(Math.max(0, exemptBy(who) - (who === 'taxpayer' ? pos(facts.moBondInterest) : pos(facts.spouseMoBondInterest))));
    MA[`2${p}`] = typedBy('A2', who);
    MA[`3${p}`] = typedBy('A3', who);
    MA[`4${p}`] = typedBy('A4', who);
    MA[`6${p}`] = typedBy('A6', who);
    MA[`7${p}`] = MA[`1${p}`] + MA[`2${p}`] + MA[`3${p}`] + MA[`4${p}`] + MA[`6${p}`];
    MA[`8${p}`] = dollars(treasuryBy(who) + (who === 'taxpayer' ? pos(facts.usObligationDividends) + pos(panelSum(ctx, 'state-treasury-subtraction')) : 0));
    MA[`9${p}`] = who === 'taxpayer' ? dollars(pos(fed.recoveries?.scheduleLine1)) : 0;
    MA[`10${p}`] = dollars(dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'military').reduce((t, d) => t + pos(d.taxable), 0));
    MA[`11${p}`] = dollars(dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'railroad').reduce((t, d) => t + pos(d.taxable), 0)) + typedBy('S11', who);
    MA[`12${p}`] = dollars(c529[who]);
    MA[`13${p}`] = typedBy('S13', who);
    MA[`14${p}`] = typedBy('S14', who);
    MA[`15${p}`] = dollars(cAble[who]);
    MA[`16${p}`] = typedBy('S16', who);
    MA[`17${p}`] = typedBy('S17', who);
    // Line 18 (2025 on): 100% of Form 1040 line 7a when positive, split by the owner of each sale on a combined return.
    let gain = 0;
    if (rules.capitalGainSubtraction && line7a > 0) {
      if (!combined) gain = line7a;
      else {
        const by = (w: PersonRole) => salesAll.filter(s => ownerOf((s as { owner?: string }).owner) === w).reduce((t, s) => t + num((s as { proceeds?: number }).proceeds) - num((s as { costBasis?: number }).costBasis), 0);
        const bY = Math.max(0, by('taxpayer'));
        const bS = Math.max(0, by('spouse'));
        const share = bY + bS > 0 ? (who === 'spouse' ? bS : bY) / (bY + bS) : (who === 'taxpayer' ? 1 : 0);
        gain = line7a * share;
      }
    }
    MA[`18${p}`] = dollars(gain);
    MA[`19${p}`] = ['8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18'].reduce((s, k) => s + MA[`${k}${p}`], 0);
  }
  if (!combined) ['1', '2', '3', '4', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19'].forEach(k => { MA[`${k}S`] = 0; });
  lines['2Y'] = MA['7Y'];
  lines['2S'] = MA['7S'];
  lines['3Y'] = lines['1Y'] + lines['2Y'];
  lines['3S'] = lines['1S'] + lines['2S'];
  lines['4Y'] = MA['19Y'];
  lines['4S'] = MA['19S'];
  lines['5Y'] = lines['3Y'] - lines['4Y'];
  lines['5S'] = lines['3S'] - lines['4S'];
  lines['6'] = lines['5Y'] + lines['5S'];
  // Line 7: income percentages, whole percent; a negative share is 0%.
  if (combined && lines['6'] > 0) {
    const y = Math.max(0, lines['5Y']);
    const s = Math.max(0, lines['5S']);
    lines['7Y'] = y + s > 0 ? Math.round((y / (y + s)) * 100) : 100;
    lines['7S'] = 100 - lines['7Y'];
  } else {
    lines['7Y'] = 100;
    lines['7S'] = 0;
  }

  // ---- Line 8: MO-A Part 3. Section C (Social Security, age 62, or Social Security disability), A (public pension),
  // B (private pension).
  const P3: Record<string, number> = {};
  for (const who of people) {
    const p = P(who);
    const info = who === 'spouse' ? ctx.input.spouse : ctx.input.taxpayer;
    const age = ageBy(info?.dateOfBirth, year);
    const ssdi = who === 'spouse' ? !!facts.spouseSsdi : !!facts.taxpayerSsdi;
    const share = dollars(taxableSs * ssShare(who));
    P3[`C1${p}`] = !ssdi && age !== null && age >= rules.socialSecurityAge ? share : 0;
    P3[`C2${p}`] = ssdi ? share : 0;
    P3[`C3${p}`] = P3[`C1${p}`] + P3[`C2${p}`];
    if (share > 0 && P3[`C3${p}`] === 0) notes.push('Social Security exemption (MO-A Part 3 Section C) requires age 62 by December 31 (enter a date of birth) or Social Security disability (mark it on the Missouri facts panel).');
    P3[`A1${p}`] = dollars(dists.filter(d => ownerOf(d.owner) === who && kindOf(d.id) === 'public').reduce((t, d) => t + pos(d.taxable), 0));
    P3[`A2${p}`] = Math.min(P3[`A1${p}`], rules.publicPensionMax);
    P3[`A3${p}`] = P3[`C3${p}`];
    P3[`A4${p}`] = Math.max(0, P3[`A2${p}`] - P3[`A3${p}`]);
    P3[`B6${p}`] = dollars(dists.filter(d => ownerOf(d.owner) === who && !['public', 'military', 'railroad'].includes(kindOf(d.id))).reduce((t, d) => t + pos(d.taxable), 0));
    P3[`B7${p}`] = Math.min(P3[`B6${p}`], rules.privatePension.max);
  }
  P3['A5'] = P3['A4Y'] + (P3['A4S'] || 0);
  P3['B1'] = lines['6'];
  P3['B2'] = dollars(taxableSs);
  P3['B3'] = P3['B1'] - P3['B2'];
  P3['B4'] = combined ? rules.privatePension.combined : fs === 'married_separate' ? rules.privatePension.separate : rules.privatePension.single;
  P3['B5'] = Math.max(0, P3['B3'] - P3['B4']);
  P3['B8'] = P3['B7Y'] + (P3['B7S'] || 0);
  P3['B9'] = Math.max(0, P3['B8'] - P3['B5']);
  P3['C4'] = P3['C3Y'] + (P3['C3S'] || 0);
  P3['D'] = P3['A5'] + P3['B9'] + P3['C4'];
  lines['8'] = P3['D'];

  // ---- Lines 9-13: federal income tax deduction.
  const tl = fed.taxLines;
  const eic = pos(fed.creditsCalc.eitc);
  const aotc = pos(fed.creditsCalc.educationCreditRefundable);
  // "Schedule 3, Part 2, Line 9" (each year): the net premium tax credit, figured on Form 8962 or typed.
  const ptc = pos(fed.creditsCalc.schedule3?.['9']);
  const refundableAdoptionCredit = rules.lineNineSubtractsRefundableAdoptionCredit ? pos(fed.creditsCalc.adoptionCreditRefundable) : 0;
  const sch2Line3 = pos(tl?.line17);
  lines['9'] = Math.max(0, dollars(pos(tl?.line22) - eic - aotc - refundableAdoptionCredit - sch2Line3 - ptc));
  // 2024: "Schedule 2, Part 2, Lines 8, 10, 14, and 15"; 2025: "Lines 8, 14, and 15"; 2026: "Lines 5, 7, and 8", the same
  // amounts renumbered. Each year also "any recapture taxes included on Schedule 2, Part 2, Line 21" (Forms 4255, 8611 and
  // 8828). The engine keeps the 2025 line numbers: 8, 14, 15, and 16, 17b and 19 (line 10 is empty after 2024).
  const scheduleTwo = fed.otherTaxesCalc?.scheduleTwo || {};
  const repaymentInstallmentInterestAndRecapture = ['10', '14', '15', '16', '17b', '19'].reduce((t, l) => t + pos(scheduleTwo[l]), 0);
  lines['10'] = dollars(sch2Line3 + pos(fed.otherTaxesCalc?.earlyDistributionPenaltyTax) + repaymentInstallmentInterestAndRecapture + pos(fed.creditsCalc.foreignTaxCredit));
  lines['11'] = lines['9'] + lines['10'];
  const pct = moFederalTaxPercent(lines['6'], rules);
  lines['12'] = Math.round(pct * 100);
  lines['13'] = Math.min(dollars(lines['11'] * pct), combined ? rules.federalTaxCap.combined : rules.federalTaxCap.single);

  // ---- Line 14: standard deduction (the federal one, with the 65 / blind amounts) or MO-A Part 2.
  const standard = dollars(pos(fed.itemizedCalc.standardDeduction));
  const fedItemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const P2: Record<string, number> = {};
  if (fedItemized) {
    const schA = fed.itemizedCalc.scheduleALines || {};
    P2['1'] = dollars(pos(schA['17']));
    const pi = fed.personIncome;
    P2['2'] = Math.min(dollars(pos(pi?.taxpayer?.socialSecurityTaxWithheld)), rules.payrollTaxCaps.socialSecurity);
    P2['3'] = combined ? Math.min(dollars(pos(pi?.spouse?.socialSecurityTaxWithheld)), rules.payrollTaxCaps.socialSecurity) : 0;
    P2['4'] = 0;
    P2['5'] = 0;
    P2['6'] = dollars((ctx.input.w2s || []).reduce((t, w) => t + pos((w as { box6?: number }).box6), 0));
    P2['7'] = dollars(pos(fed.otherTaxesCalc?.selfEmploymentTax) - pos(fed.otherTaxesCalc?.halfSelfEmploymentTaxDeduction));
    P2['8'] = P2['1'] + P2['2'] + P2['3'] + P2['4'] + P2['5'] + P2['6'] + P2['7'];
    const salesTax = !!ctx.input.itemizedDeductions?.salesTaxElection;
    const earnings = salesTax ? 0 : dollars(localWithholding(ctx));
    const s5a = salesTax ? 0 : pos(schA['5a']);
    const s5d = pos(schA['5d']);
    const s5e = pos(schA['5e']);
    if (s5d > s5e && s5d > 0) {
      // Part 2 Worksheet: income taxes' share of the limited state and local taxes.
      P2['11'] = dollars(s5e * Math.max(0, s5a - earnings) / s5d);
    } else {
      P2['9'] = dollars(s5a);
      P2['10'] = Math.min(earnings, P2['9']);
      P2['11'] = P2['9'] - P2['10'];
    }
    P2['12'] = Math.max(0, P2['8'] - P2['11']);
  }
  const choice = String((panelRows(ctx, 'mo-deduction')[0] || {}).choice || 'auto');
  const mustItemize = fed.itemizedCalc.standardDeductionRule === 'spouse_itemizes';
  const itemize = fedItemized && (mustItemize || choice === 'itemized' || (choice !== 'standard' && (P2['12'] || 0) > standard));
  lines['14'] = itemize ? P2['12'] : standard;
  lines['14-itemized'] = itemize ? 1 : 0;
  lines['15'] = fs === 'head_of_household' || fs === 'qualifying_surviving_spouse' ? rules.hohExemption : 0;
  const both = (line: string) => typedBy(line, 'taxpayer') + (combined ? typedBy(line, 'spouse') : 0);
  lines['16'] = both('D16');
  lines['17'] = both('D17');
  lines['18'] = both('D18');
  lines['19'] = both('D19');
  lines['21'] = both('D21');
  lines['24'] = both('D24');
  lines['25'] = lines['8'] + lines['13'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] + lines['18'] + lines['19'] + lines['21'] + lines['24'];
  lines['26'] = Math.max(0, lines['6'] - lines['25']);

  // ---- Lines 27-36: each spouse's share and tax.
  lines['27Y'] = combined ? dollars(lines['26'] * lines['7Y'] / 100) : lines['26'];
  lines['27S'] = combined ? lines['26'] - lines['27Y'] : 0;
  lines['28Y'] = 0;
  lines['28S'] = 0;
  lines['29Y'] = lines['27Y'] - lines['28Y'];
  lines['29S'] = lines['27S'] - lines['28S'];
  lines['30Y'] = moChartTax(lines['29Y'], rules.chart);
  lines['30S'] = moChartTax(lines['29S'], rules.chart);
  // Line 31: Form MO-CR, one per state, each spouse in their own column (residents only; MO-NRI is the other forms' way).
  const crLine1 = ctx.year === 2024 ? '1' : '5';
  const persons = (combined ? ['Y', 'S'] : ['Y']).map(p => ({ p: p as 'Y' | 'S', income: lines[`${crLine1}${p}`], tax: lines[`30${p}`] }));
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? moResidentCredit(ctx, rules, { tax: lines['30Y'] + lines['30S'], income: lines['6'], persons })
    : { total: 0, credited: [], lines: {}, notes: [] };
  const crSum = (p: string) => Object.entries(osc.lines).filter(([k]) => /^CR-[A-Z]{2}-11[YS]$/.test(k) && k.endsWith(p)).reduce((t, [, v]) => t + v, 0);
  lines['31Y'] = Math.min(crSum('Y'), lines['30Y']);
  lines['31S'] = Math.min(crSum('S'), lines['30S']);
  const oscTotal = lines['31Y'] + lines['31S'];
  Object.assign(lines, osc.lines);
  osc.notes.forEach(n => notes.push(n));
  lines['32Y'] = 100;
  lines['32S'] = 100;
  lines['33Y'] = lines['30Y'] - lines['31Y'];
  lines['33S'] = lines['30S'] - lines['31S'];
  const ot = panelRows(ctx, 'mo-credits')[0] || {};
  lines['34Y'] = dollars(lumpSumFigure(ot.lumpSumFederalTax, ctx.federal, 'tax') * 0.1 + pos(ot.housingRecapture));
  lines['34S'] = 0;
  lines['35Y'] = lines['33Y'] + lines['34Y'];
  lines['35S'] = lines['33S'] + lines['34S'];
  lines['36'] = lines['35Y'] + lines['35S'];

  // ---- Payments and credits, lines 37-45.
  const wh = stateWithholding(ctx);
  lines['37'] = dollars(wh.amount);
  const pays = paymentsFromPanel(ctx, { estimated: '38', priorYearOverpayment: '38', extension: '41' });
  lines['38'] = dollars(pays.filter(p => p.id !== 'extension').reduce((s, p) => s + p.amount, 0));
  lines['41'] = dollars(pays.filter(p => p.id === 'extension').reduce((s, p) => s + p.amount, 0));
  lines['42'] = dollars(pos(ot.moTc) + pos(panelSum(ctx, 'state-credit-general')));
  lines['43'] = dollars(pos(ot.propertyTaxCredit));
  // Line 44: MO-WFTC, 20% of the federal EIC, limited to tax after lines 42 and 43; not for married filing separately.
  const investment = pos(fed.incomeLines?.['2a']) + pos(fed.incomeLines?.['2b']) + pos(fed.incomeLines?.['3b']) + Math.max(0, line7a);
  const W: Record<string, number> = {};
  W['5'] = dollars(eic);
  W['6'] = dollars(eic * rules.wftc.rate);
  W['7'] = lines['36'];
  W['8'] = Math.min(lines['42'], lines['36']) + lines['43'];
  W['9'] = Math.max(0, W['7'] - W['8']);
  const wftcOk = eic > 0 && fs !== 'married_separate' && investment <= rules.wftc.investmentIncomeLimit;
  W['10'] = wftcOk ? Math.min(W['6'], W['9']) : 0;
  if (eic > 0 && investment > rules.wftc.investmentIncomeLimit) notes.push(`Missouri Working Family Tax Credit: investment income over $${rules.wftc.investmentIncomeLimit} disqualifies the credit.`);
  lines['44'] = W['10'];
  lines['45'] = lines['37'] + lines['38'] + lines['41'] + lines['42'] + lines['43'] + lines['44'];
  lines['49'] = Math.max(0, lines['45'] - lines['36']);
  const pr = panelRows(ctx, 'mo-payments')[0] || {};
  let left = lines['49'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  lines['50'] = take(pr.applyToNextYear);
  lines['51'] = take(pr.trustFunds);
  lines['52'] = take(pr.mostDeposit);
  lines['53'] = left;
  lines['56'] = Math.max(0, lines['36'] - lines['45']);
  if (lines['50'] + lines['51'] + lines['52'] > 0) notes.push(`Of your $${lines['49']} overpayment, $${lines['50'] + lines['51'] + lines['52']} goes to next year's estimated tax, trust funds or a MOST 529 deposit (lines 50-52); $${lines['53']} is refunded.`);

  // ---- Filing requirement (p. 3).
  if (lines['6'] < 1200 || lines['6'] < standard) notes.push('Missouri AGI is under $1,200 or under your standard deduction: a Missouri return is not required, but you may file to get a refund of Missouri withholding.');
  rules.provisional.forEach(n => notes.push(n));

  // The engine applies nonrefundable credits against the tax: the resident credit is already in lines 31; MO-TC and the
  // WFTC are limited to the tax; the property tax credit is refundable.
  const credits: StateCredit[] = [
    { id: 'mo_tc', line: '42', label: 'Miscellaneous tax credits (Form MO-TC)', amount: lines['42'], refundable: false },
    { id: 'wftc', line: '44', label: 'Missouri Working Family Tax Credit', amount: lines['44'], refundable: false },
    { id: 'property_tax_credit', line: '43', label: 'Property tax credit (Form MO-PTS)', amount: lines['43'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (lines['37'] > 0) payments.push({ id: 'withholding', line: '37', label: 'Missouri tax withheld', amount: lines['37'], sourceIds: wh.sourceIds });
  pays.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: p.id === 'extension' ? '41' : '38' }));
  const otherTaxes: StateLine[] = lines['34Y'] ? [{ line: '34', label: 'Lump sum distribution / low income housing recapture tax', amount: lines['34Y'] }] : [];

  const st = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  const steps: StateLine[] = [
    st('6', 'Missouri adjusted gross income'), st('8', 'Pension and Social Security exemptions'), st('13', 'Federal income tax deduction'),
    st('14', itemize ? 'Missouri itemized deductions' : 'Standard deduction'), st('25', 'Total deductions'), st('26', 'Missouri taxable income'),
    st('30Y', 'Tax (yourself)'), st('30S', 'Tax (spouse)'), st('31Y', 'Resident credit'), st('36', 'Total tax'),
    st('37', 'Missouri tax withheld'), st('44', 'Working Family Tax Credit'), st('49', 'Overpayment'), st('56', 'Amount due'),
  ];
  const pre = (p: string, m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [`${p}-${k}`, v]));
  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'MO-1040 line 1: federal adjusted gross income', amount: fagi },
    stateIncome: lines['6'],
    deductions: lines['25'] - lines['15'],
    exemptions: lines['15'],
    taxableIncome: lines['26'],
    taxBeforeCredits: lines['30Y'] + lines['30S'] - lines['31Y'] - lines['31S'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(lines, pre('MOA', MA), pre('P3', P3), pre('P2', P2), pre('WFTC', W)),
    steps,
    notes,
    creditedStates: osc.credited,
    creditBase: { income: lines['6'], tax: Math.max(0, lines['30Y'] + lines['30S'] - Math.min(lines['42'], lines['30Y'] + lines['30S']) - lines['44']) },
  };
}

/** The home side of Form MO-CR: line 1 (MO-1040 5Y / 5S; 2024: 1Y / 1S) and line 2 (30Y / 30S) for each spouse. */
export interface MoCreditHome extends OtherStateCreditHome {
  persons?: { p: 'Y' | 'S'; income: number; tax: number }[];
}

/**
 * Form MO-CR, Credit for Income Taxes Paid to Other States or Political Subdivisions (MO-1040 line 31), one form per
 * state, each spouse in their own column. Sources, read 2026-12-04 on dor.mo.gov: Form MO-CR 2025 (forms/MO-CR_2025.pdf,
 * revised 12-2025) and 2024 (MO-CR_2024.pdf, revised 12-2024) with their line instructions, and the MO-1040
 * Instructions 2025 (lines 31 and 32); read 2026-12-28: Form MO-CR 2026 (MO-CR_2026.pdf, revised 12-2026).
 *
 * 2025: 1 Missouri AGI (5Y / 5S); 2 Missouri tax (30Y / 30S); 3 federal AGI derived from the other state; 4 Missouri
 * additions from the other state; 6 Missouri subtractions from it; 7 = 3 + 4 - 6; 8 = 7 / 1, a whole percent (exact
 * under 0.5%, at most 100%); 9 = 2 x 8; 10 the other state's tax after its credits (each spouse their own portion);
 * 11 the smaller of 9 and 10. 2026: the 2025 lines, but line 8 is rounded "to the nearest first decimal place (for
 * example, 0.36% becomes .4%)", with no exact percentage for a small share. 2024: line 1 is federal AGI (1Y / 1S), lines 3-4 the wages and other income from the other
 * state, line 6 the related federal adjustments.
 */
export function moResidentCredit(ctx: StateContext, rules: MoYearRules, home: MoCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency === 'nonresident') return out;
  const persons = home.persons || [{ p: 'Y' as const, income: home.income, tax: home.tax }];
  const combined = persons.length > 1;
  const v2024 = ctx.year === 2024;
  const l1All = persons.reduce((t, x) => t + Math.max(0, x.income), 0);
  const W: Record<string, number> = {};
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const total = Math.max(0, dollars(Math.min(base.income > 0 ? base.income : Infinity, sourcedWhileResident(ctx, r)['11'] || 0)));
    if (total <= 0) return;
    // Each spouse's income from the other state: their own W-2 wages for that state, the rest in the line 1 proportion.
    const wagesOf = (p: 'Y' | 'S') => (ctx.input.w2s || []).reduce((t, w) => ((combined && w.owner === 'spouse' ? 'S' : 'Y') !== p ? t
      : t + (w.states || []).filter(x => x.state === r.state).reduce((u, x) => u + pos(x.stateWages), 0)), 0);
    const wAll = persons.reduce((t, x) => t + wagesOf(x.p), 0);
    const scale = wAll > total ? total / wAll : 1;
    const rest = total - wAll * scale;
    const parts = persons.map(x => {
      const wages = dollars(wagesOf(x.p) * scale);
      const other = !combined ? rest : dollars(rest * (l1All > 0 ? Math.max(0, x.income) / l1All : (x.p === 'Y' ? 1 : 0)));
      return { ...x, wages, other, l7: Math.max(0, wages + other) };
    });
    const l7All = parts.reduce((t, x) => t + x.l7, 0);
    const paid = Math.max(0, dollars(base.tax));
    let credit = 0;
    let homeShare = 0;
    let paidLeft = paid;
    parts.forEach((x, i) => {
      const k = `CR-${r.state}-`;
      const l8 = moOtherStateIncomePercentage(x.l7, x.income, rules);
      const l9 = dollars(Math.max(0, x.tax) * l8);
      const l10 = i === parts.length - 1 ? paidLeft : dollars(l7All > 0 ? paid * x.l7 / l7All : 0);
      paidLeft -= l10;
      const l11 = Math.min(l9, l10);
      if (v2024) {
        W[`${k}3${x.p}`] = x.wages; W[`${k}4${x.p}`] = Math.max(0, x.other); W[`${k}5${x.p}`] = x.wages + Math.max(0, x.other); W[`${k}6${x.p}`] = Math.max(0, -x.other);
      } else {
        W[`${k}3${x.p}`] = x.l7; W[`${k}4${x.p}`] = 0; W[`${k}5${x.p}`] = x.l7; W[`${k}6${x.p}`] = 0;
      }
      W[`${k}1${x.p}`] = x.income; W[`${k}2${x.p}`] = x.tax; W[`${k}7${x.p}`] = x.l7; W[`${k}8${x.p}`] = Math.round(l8 * 10000) / 100;
      W[`${k}9${x.p}`] = l9; W[`${k}10${x.p}`] = l10; W[`${k}11${x.p}`] = l11;
      credit += l11;
      homeShare += l9;
    });
    out.total += credit;
    out.credited.push({ fromState: r.state, sourceTaxPaid: paid, homeAttributableTax: homeShare, creditAllowed: credit });
  });
  if (!out.credited.length) return out;
  out.lines = W;
  out.notes.push(`Form MO-CR (one per state${combined ? ', each spouse in their own column' : ''}): the other state's tax after its credits, as this app figures that return, limited to your Missouri tax (line 30) times the income from that state over your ${v2024 ? 'federal' : 'Missouri'} adjusted gross income, rounded to ${rules.otherStateCreditPercentageDecimals === 1 ? 'one decimal of a percent' : 'a whole percent'}. Attach each other state's return.${combined ? ' Each spouse\'s income from the other state is their own W-2 wages there plus the rest in the line 1 proportion; the other state\'s tax is divided in the same proportion.' : ''} Missouri additions and subtractions from the other state are not separated.`);
  return out;
}

/** MO-NRI Part C line 3: a whole percent, half up ("91% instead of 90.5%"), or the exact percentage under 0.5%; at most 100%. */
export function moIncomePercentage(moIncome: number, agi: number): number {
  if (moIncome <= 0) return 0;
  if (agi <= 0 || moIncome >= agi) return 1;
  const pct = (moIncome / agi) * 100;
  return pct < 0.5 ? pct / 100 : Math.floor(pct + 0.5 + 1e-9) / 100;
}

/** Form MO-CR line 8: as MO-NRI for 2024 and 2025; from 2026 to one decimal, half up, at most 100%. */
export function moOtherStateIncomePercentage(otherStateIncome: number, missouriIncome: number, rules: MoYearRules): number {
  if (rules.otherStateCreditPercentageDecimals === 0) return moIncomePercentage(otherStateIncome, missouriIncome);
  if (otherStateIncome <= 0) return 0;
  if (missouriIncome <= 0 || otherStateIncome >= missouriIncome) return 1;
  return Math.floor((otherStateIncome / missouriIncome) * 1000 + 0.5 + 1e-9) / 1000;
}

/**
 * Part-year resident (WP-M1): Form MO-1040 with Form MO-NRI (Missouri Income Percentage). Sources, read 2026-12-02 on
 * dor.mo.gov: Form MO-NRI 2024 and 2025 (forms/MO-NRI_<year>.pdf, the same lines both years), the MO-1040 Instructions
 * 2024 and 2025 (Part-year resident, p. 5; lines 31-33, p. 9; MO-WFTC), and the Nonresidents page
 * (taxation/individual/additional-resources/non-residents.html); read 2026-12-28: Form MO-NRI 2026, the same lines.
 *
 * The MO-1040 figures the tax on all income (lines 1-30, each spouse's share on a combined return). MO-NRI Part B: the
 * Missouri-source column of each federal income line (for a part-year resident, the income received while living in
 * Missouri, plus Missouri-source income while not), less the adjustments, plus or minus the Missouri-source MO-A
 * modifications (line U); Part C: Missouri income / line 5Y (5S), rounded to a whole percent, to line 32; line 33 = line
 * 30 x line 32. A part-year resident may instead file as a resident with the credit for tax paid to other states
 * (Form MO-CR), whichever is to their advantage: both are figured and the lower tax is used (the full-year return
 * with MO-CR when its tax is lower; MO-NRI on a tie).
 *
 * WP-M2: a nonresident files the same MO-1040 with MO-NRI (Part A line 1), the Missouri column holding Missouri-source
 * income only. The Working Family Tax Credit ("resident individual") and the lump sum distribution tax (a distribution
 * received while Missouri was the state of legal residence) are not allowed to a nonresident.
 */
function computeMoPartYear(ctx: StateContext, rules: MoYearRules): StateComputation {
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const input = ctx.input;
  const full = computeMo(ctx, rules);
  const F = full.lines;
  const L: Record<string, number> = { ...F };
  const notes = full.notes.filter(n => !/resident credit|MO-CR/.test(n) && !(nr && /Missouri AGI is under/.test(n)));
  const combined = input.filingStatus === 'married_joint';
  const people: PersonRole[] = combined ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const P = (who: PersonRole) => (who === 'spouse' ? 'S' : 'Y');
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  const share = (...keys: string[]) => {
    const fedT = keys.reduce((t, k) => t + col(k).federal, 0);
    return fedT ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / fedT)) : py.dayShare;
  };

  // ---- Part B, lines A-U (both columns together, then divided between the spouses below).
  const B: Record<string, number> = {};
  const partB: [string, string[]][] = [
    ['A', ['1z']], ['B', ['2b']], ['C', ['3b']], ['D', ['s1-1']], ['E', ['s1-2a']], ['F', ['s1-3']], ['G', ['7']], ['H', ['s1-4']],
    ['I', ['4b']], ['J', ['5b']], ['K', ['s1-5']], ['L', ['s1-6']], ['M', ['s1-7']], ['N', ['6b']], ['O', ['s1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  partB.forEach(([l, keys]) => { B[l] = dollars(keys.reduce((t, k) => t + col(k).state, 0)); });
  B['P'] = partB.reduce((t, [l]) => t + B[l], 0);
  B['Q'] = dollars(col('adj').state);
  B['R'] = B['P'] - B['Q'];
  // Lines S and T: the Missouri-source part of the MO-A modifications, each in the share of the income line it relates to
  // (typed lines by days of residence).
  const ma = (k: string) => people.reduce((t, w) => t + num(F[`MOA-${k}${P(w)}`]), 0);
  B['S'] = dollars(ma('1') * py.dayShare + (ma('2') + ma('3') + ma('4') + ma('6')) * py.dayShare);
  B['T'] = dollars(ma('8') * share('2b', '3b') + ma('9') * share('s1-1') + (ma('10') + ma('11')) * share('4b', '5b') + ma('18') * share('7')
    + (ma('12') + ma('13') + ma('14') + ma('15') + ma('16') + ma('17')) * py.dayShare);
  B['U'] = B['R'] + B['S'] - B['T'];

  // ---- Part C: each spouse's Missouri income (wages by the owner of each W-2; the rest in the line 1 proportion), over
  // the spouse's line 5.
  const wagesOf = (who: PersonRole) => (input.w2s || []).reduce((t, w, i) => {
    if ((combined && w.owner === 'spouse' ? 'spouse' : 'taxpayer') !== who) return t;
    const it = py.items.find(x => x.ref === `w2:${w.id ?? i}`);
    return t + (it ? it.parts.reduce((s, p) => s + (p.periodState === ctx.code || p.sourceState === ctx.code ? p.amount : 0), 0) : 0);
  }, 0);
  const l1 = num(F['1Y']) + num(F['1S']);
  const wagesAll = people.reduce((t, w) => t + wagesOf(w), 0);
  const C: Record<string, number> = {};
  people.forEach(w => {
    const p = P(w);
    const lineShare = !combined ? 1 : l1 > 0 ? num(F[`1${p}`]) / l1 : (w === 'taxpayer' ? 1 : 0);
    C[`1${p}`] = combined ? dollars(wagesOf(w) + (B['U'] - wagesAll) * lineShare) : B['U'];
    C[`2${p}`] = num(F[`5${p}`]);
    C[`3${p}`] = moIncomePercentage(C[`1${p}`], C[`2${p}`]);
  });
  if (!combined) { C['1S'] = 0; C['2S'] = 0; C['3S'] = 0; }

  // ---- MO-1040 lines 31-36: no resident credit with MO-NRI; line 33 = line 30 x line 32.
  L['31Y'] = 0; L['31S'] = 0;
  L['32Y'] = Math.round(C['3Y'] * 10000) / 100;
  L['32S'] = combined ? Math.round(C['3S'] * 10000) / 100 : 100;
  L['33Y'] = dollars(num(F['30Y']) * C['3Y']);
  L['33S'] = combined ? dollars(num(F['30S']) * C['3S']) : 0;
  if (nr) { L['34Y'] = 0; L['34S'] = 0; }
  L['35Y'] = L['33Y'] + num(L['34Y']);
  L['35S'] = L['33S'] + num(L['34S']);
  L['36'] = L['35Y'] + L['35S'];
  // ---- Lines 42-56 with the new line 36 (MO-WFTC line 9 is the tax left after MO-TC and the property tax credit).
  const W: Record<string, number> = {};
  W['6'] = num(F['WFTC-6']);
  W['7'] = L['36'];
  W['8'] = Math.min(num(F['42']), L['36']) + num(F['43']);
  W['9'] = Math.max(0, W['7'] - W['8']);
  const fedInc = ctx.federal.incomeLines || {};
  const investment = pos(fedInc['2a']) + pos(fedInc['2b']) + pos(fedInc['3b']) + Math.max(0, num(fedInc['7']));
  const wftcOk = !nr && W['6'] > 0 && input.filingStatus !== 'married_separate' && investment <= rules.wftc.investmentIncomeLimit;
  W['10'] = wftcOk ? Math.min(W['6'], W['9']) : 0;
  L['44'] = W['10'];
  Object.entries(W).forEach(([k, v]) => { L[`WFTC-${k}`] = v; });
  L['45'] = num(F['37']) + num(F['38']) + num(F['41']) + num(F['42']) + num(F['43']) + L['44'];
  L['49'] = Math.max(0, L['45'] - L['36']);
  const pr = panelRows(ctx, 'mo-payments')[0] || {};
  let left = L['49'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  L['50'] = take(pr.applyToNextYear);
  L['51'] = take(pr.trustFunds);
  L['52'] = take(pr.mostDeposit);
  L['53'] = left;
  L['56'] = Math.max(0, L['36'] - L['45']);
  Object.entries(B).forEach(([k, v]) => { L[`NRI-B-${k}`] = v; });
  Object.entries(C).forEach(([k, v]) => { L[`NRI-C-${k}`] = k.startsWith('3') ? Math.round(v * 10000) / 100 : v; });

  // ---- Notes.
  const pctText = combined ? `${L['32Y']}% (yourself) and ${L['32S']}% (spouse)` : `${L['32Y']}%`;
  if (nr) {
    notes.unshift(`Nonresident: Form MO-1040 figures the tax on all your income and Form MO-NRI keeps the part from Missouri sources (Missouri income percentage ${pctText}, line 32).`);
    notes.push('Missouri source income of a nonresident: only W-2 Missouri wages, Missouri rental property and items you assign to Missouri are counted. Remote work for a Missouri employer done outside Missouri is not Missouri income (MO-NRI Part A). A nonresident with less than $600 of Missouri income need not file, except to get Missouri withholding back.');
    notes.push('A nonresident servicemember stationed in Missouri subtracts the military pay on Form MO-A Part 1 line 11 ("Military (nonresident)"): not figured here, so do not tag that pay to Missouri.');
    if (num(F['WFTC-10'])) notes.push('Missouri Working Family Tax Credit is for residents: a nonresident has none.');
    if (num(F['34Y'])) notes.push('Lump sum distribution tax (line 34) is owed only on a distribution received while Missouri was your state of legal residence: none for a nonresident.');
  } else {
    notes.unshift(`Part-year resident (Missouri ${py.label}): Form MO-1040 figures the tax on all your income and Form MO-NRI keeps the part earned while you lived in Missouri (Missouri income percentage ${pctText}, line 32).`);
    notes.push('Missouri taxes "all income earned while living in Missouri" (MO-NRI Part B). Items without a W-2 state line were split by days of residence: assign interest, dividends, gains and other items to the period in which you received them.');
    notes.push('A part-year resident may instead file as a full-year resident, taxed on all income, and take the credit for tax paid to other states (Form MO-CR), whichever is to your advantage (MO-1040 lines 31 and 32): that choice is not compared here.');
  }
  if (B['S'] || B['T']) notes.push('MO-NRI lines S and T: the Missouri modifications are split to the Missouri column in the share of the income they relate to (typed lines by days of residence). Enter your own if they differ.');
  if (combined) notes.push('MO-NRI Part C on a combined return: each spouse\'s Missouri income is their own W-2 wages of the Missouri period plus the rest of the Missouri income in the line 1Y / 1S proportion.');
  if (L['44'] && !nr) notes.push('Missouri Working Family Tax Credit: the form asks for a "resident individual"; it is figured here for a part-year resident, limited to the tax after the Missouri income percentage. Check that you qualify.');
  if (num(F['34Y']) && !nr) notes.push('Lump sum distribution tax (line 34): owed only on a distribution received while Missouri was your state of legal residence.');
  if (num(F['43'])) notes.push('Property tax credit (line 43) is taken as entered from Form MO-PTS.');

  const credits: StateCredit[] = full.credits.filter(c => c.id !== 'wftc');
  if (L['44'] > 0) credits.push({ id: 'wftc', line: '44', label: 'Missouri Working Family Tax Credit', amount: L['44'], refundable: false });
  const st = (line: string, label: string): StateLine => ({ line, label, amount: L[line] || 0 });
  const nri: StateComputation = {
    ...full,
    stateIncome: B['U'],
    taxBeforeCredits: L['33Y'] + L['33S'],
    credits,
    lines: L,
    steps: [st('6', 'Missouri adjusted gross income (all income)'), st('25', 'Total deductions'), st('26', 'Missouri taxable income'),
      st('30Y', 'Tax on all income (yourself)'), st('30S', 'Tax on all income (spouse)'), st('NRI-B-U', 'Missouri income (MO-NRI line U)'),
      st('32Y', 'Missouri income percentage (yourself)'), st('32S', 'Missouri income percentage (spouse)'), st('33Y', 'Missouri tax (yourself)'),
      st('33S', 'Missouri tax (spouse)'), st('36', 'Total tax'), st('37', 'Missouri tax withheld'), st('44', 'Working Family Tax Credit'),
      st('49', 'Overpayment'), st('56', 'Amount due')],
    notes,
    creditedStates: undefined,
    creditBase: { income: B['U'], tax: Math.max(0, L['33Y'] + L['33S'] - Math.min(num(F['42']), L['33Y'] + L['33S']) - L['44']) },
  };
  if (nr) return nri;
  // MO-1040 instructions (2024 and 2025), lines 31 and 32, part-year residents: "You may take either the resident credit
  // or the Missouri income percentage. Complete both Forms MO-CR and MO-NRI and use the one that is to your advantage."
  // The MO-CR way is the full-year resident return (all income) with Form MO-CR on line 31 ("A part-year resident may
  // elect to use this form to determine his or her tax as if he or she were a resident for the entire taxable year").
  const cr = computeMo({ ...ctx, residency: 'resident' }, rules);
  const nriTax = netTaxOf(nri);
  const crTax = netTaxOf(cr);
  const choice = { 'choice-MO-NRI': nriTax, 'choice-MO-CR': crTax };
  if (crTax < nriTax) {
    return {
      ...cr,
      lines: { ...cr.lines, ...choice },
      notes: [`Part-year resident (Missouri ${py.label}): filed as a full-year resident with Form MO-CR (credit for tax paid to other states, line 31), because its tax (${crTax.toLocaleString('en-US')}) is lower than with Form MO-NRI (${nriTax.toLocaleString('en-US')}). The MO-1040 instructions (lines 31 and 32) let a part-year resident complete both and use the one to their advantage. Attach Form MO-CR, not MO-NRI.`]
        .concat(cr.notes),
    };
  }
  nri.lines = { ...nri.lines, ...choice };
  nri.notes = nri.notes.filter(n => !/that choice is not compared here/.test(n))
    .concat(`Form MO-NRI is used: its tax (${nriTax.toLocaleString('en-US')}) is not more than filing as a full-year resident with the credit for tax paid to other states on Form MO-CR (${crTax.toLocaleString('en-US')}). The MO-1040 instructions (lines 31 and 32) let a part-year resident complete both and use the one to their advantage.`);
  return nri;
}

const owner: [string, string][] = [['taxpayer', 'Yourself'], ['spouse', 'Spouse']];
const PANELS: StatePanelDef[] = [
  {
    key: 'mo-retirement', section: 'adjustments', title: 'MO retirement income (public, military, railroad)',
    officialTitle: 'Form MO-A Part 1 lines 10-11; Part 3 Sections A and B',
    shortExplanation: 'Mark each 1099-R from a federal, state or local government pension (public pension exemption up to the maximum Social Security benefit), military retirement (fully subtracted) or the Railroad Retirement Board (fully subtracted). Other pensions, IRAs and 401(k)s are private (up to $6,000 each, income limited).',
    ratingKey: 'income-1099-r', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Missouri treatment', kind: 'select', options: [['public', 'Public pension (government)'], ['military', 'Military retirement (MO-A line 10)'], ['railroad', 'Railroad retirement (MO-A line 11)']] },
    ],
  },
  {
    key: 'mo-facts', section: 'adjustments', title: 'MO income facts',
    officialTitle: 'Form MO-1040 line 1; MO-A lines 1 and 8; Part 3 Section C',
    shortExplanation: 'Facts the federal return does not hold: the spouse\'s share of federal AGI on a combined return (if you split it yourself), tax-exempt interest from Missouri bonds (not added), fund dividends from U.S. obligations (subtracted), and Social Security disability.',
    ratingKey: 'adj-ira', size: 'lg',
    fields: [
      { key: 'spouseFagi', label: 'Line 1S: spouse\'s share of federal AGI (leave blank to split automatically)', kind: 'money' },
      { key: 'moBondInterest', label: 'Your tax-exempt interest from Missouri bonds', kind: 'money' },
      { key: 'spouseMoBondInterest', label: 'Spouse\'s tax-exempt interest from Missouri bonds', kind: 'money' },
      { key: 'usObligationDividends', label: 'Fund dividends from direct U.S. obligations', kind: 'money' },
      { key: 'taxpayerSsdi', label: 'My benefits are Social Security disability (no age 62 test)', kind: 'check' },
      { key: 'spouseSsdi', label: 'My spouse\'s benefits are Social Security disability', kind: 'check' },
    ],
  },
  {
    key: 'mo-529', section: 'adjustments', title: 'MO 529 and ABLE contributions',
    officialTitle: 'Form MO-A lines 12 and 15',
    shortExplanation: 'Contributions to MOST or any qualified 529 plan, and to Missouri ABLE: up to $8,000 each per person ($16,000 combined).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add contribution',
    fields: [
      { key: 'plan', label: 'Plan', kind: 'select', options: [['529', 'Qualified 529 plan (line 12)'], ['able', 'Missouri ABLE (line 15)']] },
      { key: 'owner', label: 'Contributor', kind: 'select', options: owner },
      { key: 'amount', label: 'Amount contributed this year', kind: 'money' },
    ],
  },
  {
    key: 'mo-other-lines', section: 'adjustments', title: 'Other MO modifications and deductions',
    officialTitle: 'Form MO-A Part 1; MO-1040 lines 16-24',
    shortExplanation: 'Items the federal inputs do not hold (pass-through modifications, health insurance premiums, military income, long-term care, health care sharing ministry, foster parent), one row per item and person.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add line',
    fields: [
      { key: 'line', label: 'Line', kind: 'select', options: TYPED_LINES },
      { key: 'owner', label: 'Whose', kind: 'select', options: owner },
      { key: 'amount', label: 'Amount', kind: 'money' },
    ],
  },
  {
    key: 'mo-deduction', section: 'itemized', title: 'MO standard or itemized deduction',
    officialTitle: 'Form MO-1040 line 14; MO-A Part 2',
    shortExplanation: 'Missouri itemized deductions are the federal ones plus Social Security, Medicare and self-employment taxes, less state and local income taxes; only if you itemized federally.',
    ratingKey: 'itemized-mortgage', size: 'sm',
    fields: [{ key: 'choice', label: 'Deduction', kind: 'select', options: [['auto', 'The larger one'], ['standard', 'Standard deduction'], ['itemized', 'Itemized deductions']] }],
  },
  {
    key: 'mo-credits', section: 'credits', title: 'MO credits and other taxes',
    officialTitle: 'Form MO-1040 lines 34, 42, 43',
    shortExplanation: 'Credits from Form MO-TC, the property tax credit from Form MO-PTS (seniors, 100% disabled, certain surviving spouses), and the tax on a lump sum distribution (10% of the federal Form 4972 tax).',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'moTc', label: 'Line 42: credits from Form MO-TC', kind: 'money' },
      { key: 'propertyTaxCredit', label: 'Line 43: property tax credit (Form MO-PTS)', kind: 'money' },
      { key: 'lumpSumFederalTax', label: 'Line 34: federal Form 4972 tax (blank: from the federal form)', kind: 'money' },
      { key: 'housingRecapture', label: 'Line 34: recapture of Missouri low income housing credit', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('MO'),
    title: 'MO estimated payments and refund choices',
    officialTitle: 'Form MO-1040 lines 38, 41, 50-52',
    fields: [
      ...(paymentsPanel('MO').fields || []),
      { key: 'applyToNextYear', label: 'Line 50: part of the overpayment to apply to next year', kind: 'money' },
      { key: 'trustFunds', label: 'Line 51: trust fund donations', kind: 'money' },
      { key: 'mostDeposit', label: 'Line 52: deposit to a MOST 529 account', kind: 'money' },
    ],
  },
];

export const MO: StateModule<MoYearRules> = {
  code: 'MO',
  name: 'Missouri',
  forms: { resident: 'Form MO-1040', nonresident: 'Form MO-1040 (Form MO-NRI)' },
  years: MO_RULES,
  computeResident: computeMo,
  partYear: { method: 'income_ratio', form: 'Form MO-1040 with Form MO-NRI (part-year resident)', compute: computeMoPartYear },
  nonresident: { method: 'income_ratio', form: 'Form MO-1040 with Form MO-NRI (nonresident)', compute: computeMoPartYear },
  otherStateCredit: { form: 'Form MO-CR (MO-1040 line 31)', compute: moResidentCredit },
  // Pre-M2: Missouri-source income less the year's federal-equivalent standard deduction carried by the old table (2024
  // amounts), on the year's chart.
  legacyNonresidentTax: (sourced, status, rules) => {
    const deduction = status === 'married_joint' ? 29200 : status === 'head_of_household' ? 21900 : 14600;
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: moChartTax(taxable, rules.chart), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // RSMo 143.121.2(4): only a loss carried back more than 2 years or forward more than 20 years is added back, and
    // the federal rules allow no such carryforward in 2024 to 2026.
    netOperatingLoss: { kind: 'follows_federal' },
  },
  // Missouri has no reciprocal agreements: nonresidents report all Missouri-source income on MO-NRI (MO-1040 Instructions).
  reciprocalWith: [],
  panels: PANELS,
};
