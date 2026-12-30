/**
 * Louisiana (WP-S1): resident Form IT-540 for tax years 2024, 2025 and 2026, line by line, with Schedules C, E and J,
 * the child care credit worksheets and the 2024 tax tables.
 *
 * Act 11 of the 2024 Third Extraordinary Session changed the law between 2024 and 2025, so each year follows its own
 * booklet:
 * - 2024 (IT-540i 2024, dam.ldr.la.gov/taxforms/IT540i WEB (2024)D18 INSTRUCTIONS.pdf, and Form IT-540-WEB 2024): tax
 *   from the tax tables by filing status and number of exemptions (6A-6F), which build in the combined personal
 *   exemption-standard deduction ($4,500; $9,000 joint, qualifying surviving spouse and head of household), $1,000 per
 *   other exemption (65 or older, blind, dependents) and the graduated rates 1.85% / 3.5% / 4.25%; the 65-or-older
 *   retirement exemption (06E) is $6,000.
 * - 2025 (IT-540i 2025, dam.ldr.la.gov/taxforms/IT540i-WEB-2025-Revised-7-26.pdf, and Form IT-540-WEB 2025): line 8
 *   standard deduction $12,500 / $25,000, flat 3% (line 11), no exemptions; 06E $12,000; consumer use tax 9%.
 * - 2026: IT-540ESi (2026) gives the standard deduction ($12,875 / $25,750) and the 3% rate; the IT-540 and its booklet
 *   are not published, so every other 2025 figure is carried (partial).
 * Read 2026-11-30.
 *
 * Part-year residents (WP-M1) and nonresidents (WP-M2): Form IT-540B with the NPR Worksheet, `computeLaPartYear`.
 * The credit for taxes paid to other states (WP-M2): Form R-10606 into Schedule C line 1, `laR10606`.
 *
 * Left to other packages: the return itself (WP-O3). Louisiana has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { OtherStateCreditHome, OtherStateCreditResult, StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { creditableReturns, dollars, num, otherStateBase, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, sourcedWhileResident, stateWithholding, netTaxOf, federalAdjustedGrossIncomeOnForm } from './common.js';

const LDR = 'https://dam.ldr.la.gov/taxforms';

/** IT-540 filing statuses 1-5 (the federal ones). */
type LaGroup = 'single' | 'mfj' | 'mfs' | 'hoh' | 'qss';

export interface LaYearRules extends StateYearRulesBase {
  /**
   * 2024: tax tables. `cpesd` is the combined personal exemption-standard deduction, `baseExemptions` the exemptions it
   * covers, `perExemption` the amount of each other exemption; `top` is where the table ends ("Plus 4.25% of Tax Table
   * Income in Excess of"). The tax is the graduated schedule on the row midpoint less the schedule on the exemption total.
   * null from 2025 (flat rate).
   */
  tables: {
    rates: [number, number, number];
    brackets: { single: [number, number]; joint: [number, number] };
    cpesd: Record<LaGroup, number>;
    baseExemptions: Record<LaGroup, number>;
    perExemption: number;
    top: Record<LaGroup, number>;
    rowWidth: number;
    maxColumns: number;
  } | null;
  /** 2025 on: line 8 standard deduction and line 11 rate. */
  standardDeduction: Record<LaGroup, number> | null;
  flatRate: number | null;
  /** Line 9C (2024 8C): the federal standard deduction printed on the form, or 'federal' (the federal return's basic amount). */
  federalStandard: Record<LaGroup, number> | 'federal';
  /** Schedule E 06E: retirement income exemption per person 65 or older. */
  retirementExemption65: number;
  /** Schedule E 09E: START contributions per beneficiary. */
  start: { single: number; joint: number };
  /** LA EIC: 5% of the federal EIC, refundable. */
  eicRate: number;
  /** Refundable child care credit worksheet (federal AGI up to $25,000): decimal by federal AGI, times 50%. */
  refundableChildCare: { maxAgi: number; table: { upTo: number; rate: number }[]; share: number };
  /** Nonrefundable child care credit (federal AGI over $25,000): share of the federal credit; over $60,000 at most $25. */
  nonrefundableChildCare: { upTo35000: number; over35000: number; over60000Cap: number };
  /** Consumer use tax rate (worksheet). */
  useTaxRate: number;
  provisional: string[];
}

const COMMON = {
  start: { single: 2400, joint: 4800 },
  eicRate: 0.05, // "The refundable credit is equal to 5 percent of your Federal EIC"
  refundableChildCare: {
    maxAgi: 25000,
    table: [{ upTo: 15000, rate: 0.35 }, { upTo: 17000, rate: 0.34 }, { upTo: 19000, rate: 0.33 }, { upTo: 21000, rate: 0.32 }, { upTo: 23000, rate: 0.31 }, { upTo: 25000, rate: 0.30 }],
    share: 0.5,
  },
  nonrefundableChildCare: { upTo35000: 0.30, over35000: 0.10, over60000Cap: 25 },
};
const STD_2025: Record<LaGroup, number> = { single: 12500, mfs: 12500, mfj: 25000, hoh: 25000, qss: 25000 };

export const LA_RULES: Partial<Record<TaxYear, LaYearRules>> = {
  2024: {
    sources: [`${LDR}/IT540i%20WEB%20(2024)D18%20INSTRUCTIONS.pdf`, `${LDR}/IT-540-WEB-BC-2024-F.pdf`],
    // 2024 tax tables (booklet pp. 17-21): "The $4,500 combined personal exemption-standard deduction and $1,000 for
    // each exemption over one" (single / MFS); "$9,000 ... over two" (MFJ / QSS); "$9,000 ... over one" (HOH).
    tables: {
      rates: [0.0185, 0.035, 0.0425],
      brackets: { single: [12500, 50000], joint: [25000, 100000] },
      cpesd: { single: 4500, mfs: 4500, mfj: 9000, qss: 9000, hoh: 9000 },
      baseExemptions: { single: 1, mfs: 1, mfj: 2, qss: 2, hoh: 1 },
      perExemption: 1000,
      top: { single: 51000, mfs: 51000, hoh: 51000, mfj: 101000, qss: 101000 },
      rowWidth: 250,
      maxColumns: 8,
    },
    standardDeduction: null,
    flatRate: null,
    federalStandard: { single: 14600, mfs: 14600, mfj: 29200, qss: 29200, hoh: 21900 }, // line 8C
    retirementExemption65: 6000,
    ...COMMON,
    useTaxRate: 0.0845, // Consumer Use Tax Worksheet: "8.45 percent"
    provisional: [],
  },
  2025: {
    sources: [`${LDR}/IT540i-WEB-2025-Revised-7-26.pdf`, `${LDR}/IT540WEB-BC(2025)%20F.pdf`],
    tables: null,
    standardDeduction: STD_2025, // line 8: "$12,500 if filing status is 1 or 3; $25,000 if 2, 4, or 5"
    flatRate: 0.03, // line 11: "Multiply Line 10 by .03"
    federalStandard: { single: 15750, mfs: 15750, mfj: 31500, qss: 31500, hoh: 23625 }, // line 9C
    retirementExemption65: 12000,
    ...COMMON,
    useTaxRate: 0.09, // "9 percent"
    provisional: [],
  },
  2026: {
    sources: [`${LDR}/IT540ESi-2026.pdf`, `${LDR}/IT540i-WEB-2025-Revised-7-26.pdf`],
    tables: null,
    // IT-540ESi (2026) worksheet: single / MFS $12,875; MFJ, HOH, QSS $25,750; "computed at a tax rate of 3 percent".
    standardDeduction: { single: 12875, mfs: 12875, mfj: 25750, hoh: 25750, qss: 25750 },
    flatRate: 0.03,
    federalStandard: 'federal',
    retirementExemption65: 12000,
    ...COMMON,
    useTaxRate: 0.09,
    provisional: [
      'The 2026 IT-540 and its instructions are not published: the standard deduction and rate are from the 2026 IT-540ES; the retirement exemption, START limit, credits and use tax rate are the 2025 ones.',
    ],
  },
};

export function laFilingStatus(status: FilingStatus): { code: string; label: string; group: LaGroup } {
  switch (status) {
    case 'married_joint': return { code: '2', label: 'Married filing jointly', group: 'mfj' };
    case 'married_separate': return { code: '3', label: 'Married filing separately', group: 'mfs' };
    case 'head_of_household': return { code: '4', label: 'Head of household', group: 'hoh' };
    case 'qualifying_surviving_spouse': return { code: '5', label: 'Qualifying surviving spouse', group: 'qss' };
    default: return { code: '1', label: 'Single', group: 'single' };
  }
}

/** The 2024 graduated schedule (unrounded). Joint brackets for MFJ and QSS; HOH uses the single brackets. */
export function laScheduleTax(x: number, group: LaGroup, t: NonNullable<LaYearRules['tables']>): number {
  if (x <= 0) return 0;
  const [b1, b2] = group === 'mfj' || group === 'qss' ? t.brackets.joint : t.brackets.single;
  return Math.min(x, b1) * t.rates[0] + Math.max(0, Math.min(x, b2) - b1) * t.rates[1] + Math.max(0, x - b2) * t.rates[2];
}

/**
 * 2024 line 10: the tax table for the filing status and number of exemptions. Over eight exemptions, the income is
 * reduced by $1,000 for each one over eight and column eight is used. Rows are $250 wide (midpoint); above the table,
 * 4.25% of the excess is added to the tax at its top.
 */
export function laTableTax2024(income: number, group: LaGroup, exemptions: number, t: NonNullable<LaYearRules['tables']>): number {
  let x = Math.max(0, dollars(income));
  let ex = Math.max(t.baseExemptions[group], Math.round(exemptions));
  if (ex > t.maxColumns) { x = Math.max(0, x - (ex - t.maxColumns) * t.perExemption); ex = t.maxColumns; }
  const exemptionAmount = t.cpesd[group] + (ex - t.baseExemptions[group]) * t.perExemption;
  if (x < t.cpesd[group]) return 0;
  const point = x >= t.top[group] ? x : Math.floor(x / t.rowWidth) * t.rowWidth + t.rowWidth / 2;
  return Math.max(0, dollars(laScheduleTax(point, group, t) - laScheduleTax(exemptionAmount, group, t)));
}

/** Refundable child care credit worksheet line 8: the decimal for the federal AGI. */
export function laChildCareDecimal(agi: number, r: LaYearRules['refundableChildCare']): number {
  const row = r.table.find(x => agi <= x.upTo);
  return row ? row.rate : 0;
}

const ageAtYearEnd = (dob: unknown, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(String(dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** Schedule E codes a user types (the rest are figured). */
const TYPED_E: [string, string][] = [
  ['08E', '08E Native American income (on-reservation)'], ['10E', '10E Military pay exclusion (up to $50,000)'],
  ['11E', '11E Road Home grants'], ['13E', '13E Recreation volunteer'], ['14E', '14E Volunteer firefighter'],
  ['16E', '16E Voluntary retrofit of a residential structure'], ['17E', '17E Elementary and secondary school tuition'],
  ['18E', '18E Home-schooled children educational expenses'], ['19E', '19E Quality public education expenses'],
  ['20E', '20E Capital gain from sale of a Louisiana business'], ['21E', '21E Employment of qualified disabled individuals'],
  ['22E', '22E S bank shareholder income exclusion'], ['23E', '23E Entity-level taxes paid to other states'],
  ['24E', '24E Pass-through entity exclusion'], ['28E', '28E START K12 contributions'], ['29E', '29E Digital nomad'],
  ['30E', '30E Certain adoptions'], ['31E', '31E Louisiana Fortify Homes Program grants (2025)'], ['32E', '32E Bonus depreciation (2025)'],
  ['49E', '49E Other exempt income'],
];
const TYPED_ADD: [string, string][] = [
  ['2B', '2B Recapture of START contributions'], ['2C', '2C Recapture of START K12 contributions'],
  ['2D', '2D Pass-through entity loss (Form R-6981)'], ['2E', '2E Add-back of federal depreciation fully expensed earlier (2025)'],
];

/** 2024 line numbers for the 2025 lines that kept their place one line lower (lines 10 and up, 9A-9D, 14A/B, 23A/B). */
function lineIn2024(k: string): string {
  const m = /^(\d+)([A-D]?)$/.exec(k);
  return m && Number(m[1]) >= 9 ? `${Number(m[1]) - 1}${m[2]}` : k;
}
function to2024(K: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  Object.entries(K).forEach(([k, v]) => {
    if (k === '8') return; // no line 8 standard deduction in 2024 (it is in the tax table)
    out[lineIn2024(k)] = v;
  });
  return out;
}

function computeLa(ctx: StateContext, rules: LaYearRules): StateComputation {
  const input = ctx.input;
  const fed = ctx.federal;
  const year = ctx.year;
  const status = laFilingStatus(input.filingStatus);
  const joint = status.group === 'mfj';
  const notes: string[] = [];
  const K: Record<string, number> = {}; // IT-540 lines in 2025 numbering
  const E: Record<string, number> = {}; // Schedule E
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const ages: Record<PersonRole, number | null> = { taxpayer: ageAtYearEnd(input.taxpayer?.dateOfBirth, year), spouse: ageAtYearEnd(input.spouse?.dateOfBirth, year) };
  const is65 = (p: PersonRole) => (ages[p] ?? 0) >= 65;
  const fagi = Math.max(0, dollars(num(fed.agiCalc.result)));

  // ---- Schedule E: Louisiana adjusted gross income.
  // "If the amount is less than zero, mark the box on Line 1": a loss stays below zero here; IT-540 line 7 without Schedule E is zero.
  E['1'] = dollars(federalAdjustedGrossIncomeOnForm(fed));
  const intFacts = panelRows(ctx, 'la-interest-facts')[0] || {};
  const exemptInterest = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  E['2A'] = dollars(Math.max(0, exemptInterest - pos(intFacts.louisianaObligationInterest)));
  const typedE = panelRows(ctx, 'la-schedule-e');
  const typed = (code: string) => dollars(typedE.filter(r => String(r.code) === code).reduce((s, r) => s + pos(r.amount), 0));
  TYPED_ADD.forEach(([c]) => { E[c] = typed(c); });
  E['3'] = Math.max(0, E['1'] + E['2A'] + E['2B'] + E['2C'] + E['2D'] + E['2E']);
  // 01E: interest on U.S. government obligations (1099-INT box 3, and the identified part of fund dividends).
  E['01E'] = dollars(sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) : 0), 0) + pos(intFacts.usObligationDividends));
  // 02E-05E: exempt retirement systems (marked per 1099-R); 06E: up to $6,000 (2024) / $12,000 of other retirement
  // income (Form 1040 lines 4b and 5b) for each person 65 or older.
  const rFacts = panelRows(ctx, 'la-retirement');
  const exemptBy: Record<string, number> = { '02E': 0, '03E': 0, '04E': 0, '05E': 0 };
  const otherRet: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const f = rFacts.find(r => String(r.sourceId) === String(d.id));
    const code = f ? String(f.kind || '') : '';
    if (code in exemptBy) exemptBy[code] += d.taxable;
    else otherRet[ownerOf(d)] += d.taxable;
  });
  Object.keys(exemptBy).forEach(c => { E[c] = dollars(exemptBy[c]); });
  E['06E-a'] = is65('taxpayer') ? Math.min(rules.retirementExemption65, dollars(otherRet.taxpayer)) : 0;
  E['06E-b'] = joint && is65('spouse') ? Math.min(rules.retirementExemption65, dollars(otherRet.spouse)) : 0;
  E['06E'] = E['06E-a'] + E['06E-b'];
  if (people.some(p => ages[p] === null) && otherRet.taxpayer + otherRet.spouse > 0) notes.push('Schedule E code 06E needs age 65 or older: enter each filer\'s birth date.');
  E['07E'] = dollars(pos(fed.socialSecurity?.taxable));
  // 09E: START contributions, up to $2,400 per beneficiary ($4,800 married filing jointly).
  const startCap = joint ? rules.start.joint : rules.start.single;
  E['09E'] = dollars(panelRows(ctx, 'la-start').reduce((s, r) => s + Math.min(startCap, pos(r.amount)), 0));
  TYPED_E.forEach(([c]) => { E[c] = typed(c); });
  const exemptCodes = ['01E', '02E', '03E', '04E', '05E', '06E', '07E', '09E', ...TYPED_E.map(([c]) => c)];
  E['4H'] = exemptCodes.reduce((s, c) => s + (E[c] || 0), 0);
  E['5'] = E['3'] - E['4H'];
  const scheduleE = E['5'] !== fagi;
  K['7'] = Math.max(0, scheduleE ? E['5'] : fagi);

  // ---- Lines 8-11 (2024: 8A-10).
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const schA = fed.itemizedCalc.scheduleALines || {};
  if (itemized) {
    K['9A'] = dollars(pos(schA['17']));
    K['9B'] = dollars(pos(schA['4']));
    K['9C'] = rules.federalStandard === 'federal' ? dollars(pos(fed.itemizedCalc.basicStandardDeduction ?? fed.itemizedCalc.standardDeduction)) : rules.federalStandard[status.group];
    K['9D'] = Math.max(0, K['9B'] - K['9C']);
  } else K['9D'] = 0;

  let exemptionCount = 0;
  if (rules.tables) {
    // 2024 lines 6A-6F: yourself (and spouse on a joint or surviving spouse return), 65 or older and blind boxes,
    // dependents claimed federally, less adoption dependents deducted on Schedule E.
    const t = rules.tables;
    K['6A'] = t.baseExemptions[status.group];
    const boxes = people.filter(is65).length + people.filter(p => !!(p === 'taxpayer' ? input.taxpayer?.blind : input.spouse?.blind)).length;
    K['6B'] = boxes;
    K['6C'] = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
      : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
    K['6D'] = K['6A'] + K['6B'] + K['6C'];
    K['6E'] = Math.min(K['6C'], Math.round(pos(panelRows(ctx, 'la-facts')[0]?.adoptionDependents)));
    K['6F'] = K['6D'] - K['6E'];
    exemptionCount = K['6F'];
    K['10'] = Math.max(0, K['7'] - K['9D']); // 2024 line 9: tax table income
    K['11'] = laTableTax2024(K['10'], status.group, K['6F'], t);
  } else {
    K['6A'] = people.filter(is65).length;
    K['8'] = (rules.standardDeduction as Record<LaGroup, number>)[status.group];
    K['10'] = Math.max(0, K['7'] - K['8'] - K['9D']);
    K['11'] = dollars(K['10'] * (rules.flatRate as number));
  }

  // ---- Credits by priority.
  const cr = panelRows(ctx, 'la-credits')[0] || {};
  // Schedule C (Priority 1, nonrefundable): line 1 credit for taxes paid to other states, Form R-10606 (residents only:
  // a part-year or nonresident return is IT-540B, which has no such credit).
  const osc: OtherStateCreditResult = ctx.residency === 'resident'
    ? laR10606(ctx, rules, { tax: K['11'], income: K['10'], agi: E['1'], deductions: (K['8'] || 0) + K['9D'] })
    : { total: 0, credited: [], lines: {}, notes: [] };
  const C1 = dollars(osc.total);
  const Cother = dollars(pos(cr.priority1));
  K['12'] = Math.min(K['11'], C1 + Cother);
  K['13'] = Math.max(0, K['11'] - K['12']);
  // Priority 2 (refundable): child care (federal AGI $25,000 or less), school readiness, LA EIC, Schedule F.
  const f2441 = fed.creditsCalc.form2441 || {};
  const rc = rules.refundableChildCare;
  K['14A'] = 0; K['14B'] = 0; K['14'] = 0;
  if (fagi <= rc.maxAgi && pos(f2441['3']) > 0) {
    K['14A'] = dollars(pos(f2441['3']));
    K['14B'] = dollars(Math.min(pos(f2441['3']), pos(f2441['4']), pos(f2441['5'])));
    K['14'] = dollars(K['14B'] * laChildCareDecimal(fagi, rc) * rc.share);
  }
  K['15'] = fagi <= rc.maxAgi ? dollars(pos(cr.schoolReadinessRefundable)) : 0;
  K['16'] = dollars(pos(fed.creditsCalc.eitc) * rules.eicRate);
  K['17'] = dollars(pos(cr.priority2Other));
  K['18'] = K['14'] + K['15'] + K['16'] + K['17'];
  K['19'] = Math.max(0, K['13'] - K['18']);
  K['20'] = Math.max(0, K['18'] - K['13']);
  // Schedule J (Priority 3, nonrefundable): child care credit for federal AGI over $25,000 (30% to $35,000, then 10%,
  // over $60,000 the lesser of $25 or 10%), school readiness, carryforwards and others, limited to line 19.
  const fedCare = dollars(pos(fed.creditsCalc.childCareCredit));
  const nc = rules.nonrefundableChildCare;
  const J: Record<string, number> = { '1': fedCare };
  J['2'] = fagi > rc.maxAgi ? dollars(fedCare * (fagi <= 35000 ? nc.upTo35000 : nc.over35000)) : 0;
  if (fagi > 60000) J['2'] = Math.min(nc.over60000Cap, J['2']);
  J['other'] = dollars(pos(cr.priority3Other) + (fagi > rc.maxAgi ? pos(cr.schoolReadinessNonrefundable) : 0) + pos(cr.carryforwards));
  J['16'] = J['2'] + J['other'];
  K['21'] = Math.min(K['19'], J['16']);
  K['22'] = K['19'] - K['21'];
  if (J['16'] > K['21']) notes.push(`$${J['16'] - K['21']} of Priority 3 credits (Schedule J) exceeds the tax; the child care and school readiness credits carry forward up to five years (not tracked).`);

  // ---- Lines 23-39.
  const ut = panelRows(ctx, 'la-use-tax')[0] || {};
  K['23A'] = dollars(pos(ut.purchases) * rules.useTaxRate);
  K['23B'] = dollars(pos(ut.evRoadFee));
  K['24'] = K['22'] + K['23A'] + K['23B'];
  K['25'] = K['20'];
  K['26'] = dollars(pos(cr.priority4));
  const wh = stateWithholding(ctx);
  K['27'] = dollars(wh.amount);
  const other = paymentsFromPanel(ctx, { estimated: '29', priorYearOverpayment: '28', extension: '30' });
  K['28'] = dollars(other.find(p => p.id === 'prior_year_overpayment')?.amount || 0);
  K['29'] = dollars(other.find(p => p.id === 'estimated')?.amount || 0);
  K['30'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  K['31'] = K['25'] + K['26'] + K['27'] + K['28'] + K['29'] + K['30'];
  K['32'] = Math.max(0, K['31'] - K['24']);
  K['34'] = K['32']; // the underpayment penalty (line 33, Form R-210R) is not figured
  const pay = panelRows(ctx, 'la-payments')[0] || {};
  let left = K['34'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  K['35'] = take(pay.donations);
  K['36'] = K['34'] - K['35'];
  K['37'] = take(pay.creditForward);
  K['38'] = K['36'] - K['37'];
  K['39'] = Math.max(0, K['24'] - K['31']);
  if (K['35'] + K['37'] > 0) notes.push(`Of the $${K['34']} overpayment, $${K['35']} is donated (Schedule D) and $${K['37']} credited to next year; $${K['38']} is refunded.`);

  // ---- Notes.
  if (!fed.dependentsCalc.fromList && rules.tables && K['6C'] > 0) notes.push('Line 6C counts the dependents entered as numbers; list them to check each one.');
  if (scheduleE) notes.push(`Line 7 is Louisiana adjusted gross income from Schedule E ($${E['5']}), not federal AGI ($${fagi}).`);
  osc.notes.forEach(n => notes.push(n));
  rules.provisional.forEach(n => notes.push(n));

  const p1Osc = Math.min(K['12'], C1);
  const credits: StateCredit[] = [
    { id: 'other_states', line: rules.tables ? '11' : '12', label: 'Credit for taxes paid to other states (Schedule C line 1B, Form R-10606)', amount: p1Osc, refundable: false },
    { id: 'priority1_other', line: rules.tables ? '11' : '12', label: 'Other Priority 1 credits (Schedule C)', amount: K['12'] - p1Osc, refundable: false },
    { id: 'priority3', line: rules.tables ? '20' : '21', label: 'Priority 3 credits (Schedule J: child care, school readiness, others)', amount: K['21'], refundable: false },
    { id: 'child_care_refundable', line: rules.tables ? '13' : '14', label: 'Refundable child care credit', amount: K['14'], refundable: true },
    { id: 'school_readiness_refundable', line: rules.tables ? '14' : '15', label: 'Refundable school readiness credit', amount: K['15'], refundable: true },
    { id: 'eitc', line: rules.tables ? '15' : '16', label: 'Louisiana earned income credit (5% of federal)', amount: K['16'], refundable: true },
    { id: 'priority2_other', line: rules.tables ? '16' : '17', label: 'Other refundable Priority 2 credits (Schedule F)', amount: K['17'], refundable: true },
    { id: 'priority4', line: rules.tables ? '25' : '26', label: 'Refundable Priority 4 credits (Schedule I)', amount: K['26'], refundable: true },
  ].filter(c => c.amount > 0);
  const L = rules.tables ? to2024(K) : { ...K };
  const ln = (n2025: string) => (rules.tables ? lineIn2024(n2025) : n2025);
  const payments: StatePayment[] = [];
  if (K['27'] > 0) payments.push({ id: 'withholding', line: ln('27'), label: 'Louisiana tax withheld', amount: K['27'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount), line: ln(p.id === 'prior_year_overpayment' ? '28' : p.id === 'extension' ? '30' : '29') }));
  const otherTaxes: StateLine[] = [];
  if (K['23A'] > 0) otherTaxes.push({ line: ln('23A'), label: 'Consumer use tax', amount: K['23A'] });
  if (K['23B'] > 0) otherTaxes.push({ line: ln('23B'), label: 'Electric and hybrid vehicle road usage fee', amount: K['23B'] });

  const step = (n2025: string, label: string): StateLine => ({ line: ln(n2025), label, amount: K[n2025] });
  const steps: StateLine[] = [
    step('7', scheduleE ? 'Louisiana adjusted gross income (Schedule E)' : 'Federal adjusted gross income'),
    ...(rules.tables ? [] : [step('8', 'Louisiana standard deduction')]),
    step('9D', 'Excess federal itemized deductions (medical)'),
    step('10', rules.tables ? `Tax table income (${exemptionCount} exemptions)` : 'Louisiana taxable income'),
    step('11', rules.tables ? 'Louisiana income tax (tax table)' : 'Louisiana income tax (3%)'),
    step('12', 'Priority 1 credits'), step('18', 'Refundable Priority 2 credits'), step('21', 'Priority 3 credits'),
    step('24', 'Total tax'), step('31', 'Credits and payments'), step('38', 'Refund'), step('39', 'Amount you owe'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'IT-540 line 7: federal adjusted gross income', amount: fagi },
    stateIncome: K['7'],
    deductions: (K['8'] || 0) + K['9D'] + (rules.tables ? rules.tables.cpesd[status.group] : 0),
    exemptions: rules.tables ? Math.max(0, exemptionCount - rules.tables.baseExemptions[status.group]) * rules.tables.perExemption : 0,
    taxableIncome: K['10'],
    taxBeforeCredits: K['11'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(L,
      Object.fromEntries(Object.entries(E).map(([k, v]) => [`E-${k}`, v])),
      Object.fromEntries(Object.entries(J).map(([k, v]) => [`J-${k}`, v])),
      osc.lines),
    steps,
    notes,
    creditedStates: osc.credited,
    // For another state's credit: Louisiana AGI (line 7) and the income tax after the nonrefundable credits.
    creditBase: { income: K['7'], tax: Math.max(0, K['11'] - K['12'] - K['21']) },
  };
}

/** The resident's side of Form R-10606: IT-540 line 10 and 11 (2024: 9 and 10), Schedule E line 1, lines 8 + 9D. */
export interface LaCreditHome extends OtherStateCreditHome {
  /** Column 3 denominator: Form IT-540 line 7, or Schedule E line 1 when completed (federal AGI either way). */
  agi?: number;
  /** Column 4: deductions on IT-540 line 8 and line 9D combined (2024 R-10606 (1/23): line 8D). */
  deductions?: number;
}

/** R-10606 percentages: "Round the percentage to two places after the decimal" (four places of the fraction, half up). */
function laPct(n: number, d: number): number {
  if (n <= 0 || d <= 0) return 0;
  return Math.round((n / d) * 10000 + 1e-9) / 10000;
}

/**
 * Form R-10606, Supplemental Worksheet for Credit for Taxes Paid to Other States (R-10606 (1/26) for 2025 on, (1/23)
 * for 2024, with its instructions), into IT-540 Schedule C lines 1A and 1B. La. R.S. 47:33; read 2026-12-04. One row per
 * state:
 * - Column 2: "the income taxable to the other state that is taxable to Louisiana", from the other state's return; the
 *   total is limited to IT-540 line 7 (or Schedule E line 1). Here the smaller of the other state's income and the
 *   income received while a Louisiana resident and sourced there.
 * - Column 3: Column 2 / line 7 or Schedule E line 1 (federal AGI either way), a percentage to two places.
 * - Column 4: (line 8 + line 9D; 2024 line 8D) x Column 3, to the dollar. Column 5 = Column 2 - Column 4.
 * - Column 6: Column 5 / line 10 (2024 line 9), a percentage to two places (held at 100% here, own reading).
 * - Column 7: Column 6 x line 11 (2024 line 10), to the dollar. Column 8: the other state's net tax liability.
 * - Column 9: the lesser of Columns 7 and 8; line 15 totals to Schedule C 1A (Column 8) and 1B (Column 9).
 * No credit for a state that gives a nonresident a credit for tax paid to the state of residence (R.S. 47:33(A)(6),
 * RIB 23-024): such a state's return is marked as a reverse credit and `creditableReturns` leaves it out.
 */
export function laR10606(ctx: StateContext, rules: LaYearRules, home: LaCreditHome): OtherStateCreditResult {
  const out: OtherStateCreditResult = { total: 0, credited: [], lines: {}, notes: [] };
  if (ctx.residency !== 'resident') return out;
  const agi = Math.max(0, dollars(home.agi ?? home.income));
  const deductions = Math.max(0, dollars(home.deductions ?? 0));
  let room = agi; // the total of Column 2 is limited to line 7 / Schedule E line 1
  const W: Record<string, number> = {};
  let c8 = 0;
  let c9 = 0;
  creditableReturns(ctx).forEach(r => {
    const base = otherStateBase(r);
    const c2 = Math.min(room, Math.max(0, dollars(Math.min(base.income, sourcedWhileResident(ctx, r)['11'] || 0))));
    if (c2 <= 0) return;
    room -= c2;
    const c3 = laPct(c2, agi);
    const c4 = dollars(deductions * c3);
    const c5 = Math.max(0, c2 - c4);
    const c6 = Math.min(1, laPct(c5, Math.max(0, home.income)));
    const c7 = dollars(Math.max(0, home.tax) * c6);
    const tax = dollars(base.tax);
    const credit = Math.min(c7, tax);
    const p = `R10606-${r.state}`;
    W[`${p}-2`] = c2; W[`${p}-3-x10000`] = Math.round(c3 * 10000); W[`${p}-4`] = c4; W[`${p}-5`] = c5;
    W[`${p}-6-x10000`] = Math.round(c6 * 10000); W[`${p}-7`] = c7; W[`${p}-8`] = tax; W[`${p}-9`] = credit;
    c8 += tax;
    c9 += credit;
    out.credited.push({ fromState: r.state, sourceTaxPaid: tax, homeAttributableTax: c7, creditAllowed: credit });
  });
  if (!out.credited.length) return out;
  W['R10606-15-8'] = c8;
  W['R10606-15-9'] = c9;
  W['C-1A'] = c8;
  W['C-1B'] = c9;
  out.total = c9;
  out.lines = W;
  out.notes.push('Form R-10606: Column 2 is the income the other state taxed that Louisiana also taxes (received while a Louisiana resident), and Column 8 the other state\'s net tax liability as this app figures that return. Attach Form R-10606 and a copy of each other state\'s return. No credit is allowed for tax withheld, for taxes paid to cities or foreign countries, or to a state that credits its nonresidents for Louisiana tax (La. R.S. 47:33).');
  return out;
}

/** IT-540B line 9: "Carry out to two decimal places in the percentage ... DO NOT ROUND UP. The percentage cannot exceed 100%." */
function laNprRatio(laAgi: number, fedAgi: number): number {
  if (laAgi <= 0) return 0;
  if (fedAgi <= laAgi) return 1; // "When Federal AGI is less than Louisiana income, the ratio shall be 100 percent"
  return Math.min(1, Math.floor((laAgi / fedAgi) * 10000 + 1e-9) / 10000);
}

/** 2024 IT-540B line number for a 2025 one: line 10 (standard deduction) was added in 2025, so lines 11 and up are one lower. */
function itbLineIn2024(k: string): string {
  const m = /^(\d+)([A-E]?)$/.exec(k);
  return m && Number(m[1]) >= 11 ? `${Number(m[1]) - 1}${m[2]}` : k;
}
/** 2024 NPR worksheet line for a 2025 one: line 17 (bonus depreciation add-back) was added in 2025. */
function nprLineIn2024(k: string): string {
  const m = /^(\d+)([A-F]?)$/.exec(k);
  return m && Number(m[1]) >= 18 ? `${Number(m[1]) - 1}${m[2]}` : k;
}

/**
 * WP-M1: part-year resident return, Form IT-540B with the Nonresident and Part-Year Resident (NPR) Worksheet. Read
 * 2026-12-02: IT-540Bi 2024 (dam.ldr.la.gov/taxforms/IT540Bi-2024-D10.pdf) with Form IT-540B WEB 2024, and IT-540Bi 2025
 * (dam.ldr.la.gov/taxforms/IT540Bi-2025.pdf) with Form IT-540B WEB 2025.
 *
 * - NPR Worksheet lines 1-12: Federal column from Form 1040; Louisiana column "the amount of income that was earned or
 *   sourced in Louisiana" (the residency split: received while a resident plus Louisiana-source income while not).
 *   Line 8 (Social Security) has no Louisiana column. Lines 13-17 additions, 19A-19F exempt income "included on Line 12
 *   in the Louisiana column", line 21 Louisiana AGI (2024: lines 13-16, 18A-18F, 20).
 * - Line 9: Louisiana AGI / federal AGI, two decimals in the percentage, not rounded up, at most 100%.
 * - 2025 on: line 10 the full standard deduction ($12,500 / $25,000, not prorated), line 11E the excess federal itemized
 *   deductions (medical) times line 9, line 12 = line 8 - 10 - 11E, line 13 = 3% of line 12.
 * - 2024: line 10E the excess itemized deductions times line 9, line 11 = line 8 - 10E, line 12 from the Tax Computation
 *   Worksheet ("DO NOT USE RESIDENT TAX TABLES"): the combined personal exemption-standard deduction and $1,000 for each
 *   65-or-older, blind and dependent exemption (C3) times line 9, taken out of the first bracket (then the second), the
 *   brackets 1.85% / 3.5% / 4.25% on line 11.
 * - Credits: Schedules C-NR, F-NR, J-NR and I-NR. IT-540B has no Louisiana earned income credit line and no credit for
 *   taxes paid to other states (Schedule C-NR lists neither). The child care credits are "only ... for child care expenses
 *   incurred in Louisiana during the time a person was a Louisiana resident" (Louisiana Child Care Credit Instructions):
 *   the federal Form 2441 expenses cannot be split, so they are left out with a note.
 */
function computeLaIt540b(ctx: StateContext, rules: LaYearRules): StateComputation {
  // WP-M2: the same form for a nonresident (the "Nonresident Return" box), with only Louisiana-source income in the
  // Louisiana column.
  const nr = ctx.residency === 'nonresident';
  const py = (nr ? ctx.nonresident : ctx.partYear)!;
  const input = ctx.input;
  const fed = ctx.federal;
  const year = ctx.year;
  const status = laFilingStatus(input.filingStatus);
  const joint = status.group === 'mfj';
  const notes: string[] = [];
  const K: Record<string, number> = {}; // IT-540B lines, 2025 numbering
  const N: Record<string, number> = {}; // NPR worksheet: Federal column 'F-n', Louisiana column 'n' (2025 numbering)
  const sources = input.otherIncome?.sources || [];
  const people: PersonRole[] = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const ownerOf = (x: { owner?: PersonRole }): PersonRole => (joint && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
  const ages: Record<PersonRole, number | null> = { taxpayer: ageAtYearEnd(input.taxpayer?.dateOfBirth, year), spouse: ageAtYearEnd(input.spouse?.dateOfBirth, year) };
  const is65 = (p: PersonRole) => (ages[p] ?? 0) >= 65;
  const col = (k: string) => py.lines[k] || { federal: 0, resident: 0, sourced: 0, state: 0, basis: 'days' as const };
  // Louisiana's part of a line (state column over federal), or of an item; days of residence when there is none.
  const lineShare = (...keys: string[]) => {
    const f = keys.reduce((t, k) => t + col(k).federal, 0);
    return f ? Math.min(1, Math.max(0, keys.reduce((t, k) => t + col(k).state, 0) / f)) : py.dayShare;
  };
  const residentShare = (key: string) => (col(key).federal ? Math.min(1, Math.max(0, col(key).resident / col(key).federal)) : py.dayShare);
  const itemShare = (ref: string): number | null => {
    const it = py.items.find(i => i.ref === ref);
    if (!it || !it.amount) return null;
    const la = it.parts.reduce((t, p) => t + (p.periodState === 'LA' || p.sourceState === 'LA' ? p.amount : 0), 0);
    return Math.min(1, Math.max(0, la / it.amount));
  };

  // ---- NPR Worksheet lines 1-12.
  const nprMap: [string, string[]][] = [
    ['1', ['1z']], ['2', ['2b']], ['3', ['3b']], ['4', ['s1-3', 's1-6']], ['5', ['7', 's1-4']], ['6', ['4b', '5b']],
    ['7', ['s1-5']], ['8', ['6b']], ['9', ['s1-1', 's1-2a', 's1-7', 's1-8a', 's1-8b', 's1-8p', 's1-8z']],
  ];
  nprMap.forEach(([line, keys]) => {
    N[`F-${line}`] = dollars(keys.reduce((t, k) => t + col(k).federal, 0));
    // Line 8: "Do not enter the taxable amount of your social security benefits in the Louisiana column" (La. R.S. 47:44.2).
    N[line] = line === '8' ? 0 : dollars(keys.reduce((t, k) => t + col(k).state, 0));
  });
  N['F-10'] = nprMap.reduce((t, [l]) => t + N[`F-${l}`], 0);
  N['10'] = nprMap.reduce((t, [l]) => t + N[l], 0);
  N['F-11'] = dollars(col('adj').federal);
  N['11'] = dollars(col('adj').state);
  N['F-12'] = N['F-10'] - N['F-11'];
  N['12'] = N['10'] - N['11'];

  // ---- Lines 13-17: additions (Louisiana column).
  const intFacts = panelRows(ctx, 'la-interest-facts')[0] || {};
  const typedE = panelRows(ctx, 'la-schedule-e');
  const typed = (code: string) => dollars(typedE.filter(r => String(r.code) === code).reduce((s, r) => s + pos(r.amount), 0));
  // Line 13: other states' bond interest "earned while you were domiciled in Louisiana": the resident part of interest.
  const exemptInterest = sources.reduce((s, x) => s + (x.type === '1099-INT' ? pos(x.taxExemptInterest) : 0) + (x.type === '1099-DIV' ? pos(x.exemptInterestDividends) : 0), 0);
  N['13'] = dollars(Math.max(0, exemptInterest - pos(intFacts.louisianaObligationInterest)) * residentShare('2b'));
  N['14'] = typed('2B');
  N['15'] = typed('2C');
  N['16'] = typed('2D');
  N['17'] = typed('2E');
  N['18'] = Math.max(0, N['12'] + N['13'] + N['14'] + N['15'] + N['16'] + N['17']);

  // ---- Lines 19A-19F: exempt income included in the Louisiana column.
  const X: Record<string, number> = {};
  X['01E'] = dollars(sources.reduce((s, x, i) => s + (x.type === '1099-INT' ? pos(x.treasuryInterest) * (itemShare(`source:${x.id ?? i}`) ?? lineShare('2b')) : 0), 0)
    + pos(intFacts.usObligationDividends) * lineShare('3b'));
  const rFacts = panelRows(ctx, 'la-retirement');
  const exemptBy: Record<string, number> = { '02E': 0, '03E': 0, '04E': 0, '05E': 0 };
  const otherRet: Record<PersonRole, number> = { taxpayer: 0, spouse: 0 };
  (fed.retirementDistributions || []).forEach(d => {
    if (d.line === 'none' || !(d.taxable > 0)) return;
    const laPart = d.taxable * (itemShare(`source:${d.id}`) ?? lineShare('4b', '5b'));
    const f = rFacts.find(r => String(r.sourceId) === String(d.id));
    const code = f ? String(f.kind || '') : '';
    if (code in exemptBy) exemptBy[code] += laPart;
    else otherRet[ownerOf(d)] += laPart;
  });
  Object.keys(exemptBy).forEach(c => { X[c] = dollars(exemptBy[c]); });
  // 06E: retirement income "taxable to Louisiana", up to the year's limit for each person 65 or older.
  X['06E'] = (is65('taxpayer') ? Math.min(rules.retirementExemption65, dollars(otherRet.taxpayer)) : 0)
    + (joint && is65('spouse') ? Math.min(rules.retirementExemption65, dollars(otherRet.spouse)) : 0);
  if (people.some(p => ages[p] === null) && otherRet.taxpayer + otherRet.spouse > 0) notes.push('Exempt income code 06E needs age 65 or older: enter each filer\'s birth date.');
  const startCap = joint ? rules.start.joint : rules.start.single;
  X['09E'] = dollars(panelRows(ctx, 'la-start').reduce((s, r) => s + Math.min(startCap, pos(r.amount)), 0));
  TYPED_E.forEach(([c]) => { X[c] = typed(c); });
  N['20'] = Object.values(X).reduce((s, v) => s + v, 0);
  N['21'] = Math.max(0, N['18'] - N['20']);

  // ---- IT-540B lines 7-13 (2024: 7-12).
  const fagi = Math.max(0, dollars(num(fed.agiCalc.result)));
  K['7'] = fagi;
  K['8'] = N['21'];
  const ratio = laNprRatio(K['8'], K['7']);
  K['9-x10000'] = Math.round(ratio * 10000);
  const itemized = fed.itemizedCalc.chosenMethod === 'itemized';
  const schA = fed.itemizedCalc.scheduleALines || {};
  if (itemized) {
    K['11A'] = dollars(pos(schA['17']));
    K['11B'] = dollars(pos(schA['4']));
    K['11C'] = rules.federalStandard === 'federal' ? dollars(pos(fed.itemizedCalc.basicStandardDeduction ?? fed.itemizedCalc.standardDeduction)) : rules.federalStandard[status.group];
    K['11D'] = Math.max(0, K['11B'] - K['11C']);
  } else K['11D'] = 0;
  K['11E'] = dollars(K['11D'] * ratio);
  let exemptionCount = 0;
  if (rules.tables) {
    // 2024 Tax Computation Worksheet.
    const t = rules.tables;
    const [b1, b2] = status.group === 'mfj' || status.group === 'qss' ? t.brackets.joint : t.brackets.single;
    const boxes = people.filter(is65).length + people.filter(p => !!(p === 'taxpayer' ? input.taxpayer?.blind : input.spouse?.blind)).length;
    const deps = fed.dependentsCalc.fromList ? fed.dependentsCalc.people.filter(p => p.dependent).length
      : Math.max(0, Math.round(num(input.dependents?.childrenCount) + num(input.dependents?.otherDependentsCount)));
    exemptionCount = boxes + deps;
    K['12'] = Math.max(0, K['8'] - K['11E']); // 2024 line 11, Louisiana net income
    const W: Record<string, number> = {};
    W['A'] = K['12'];
    W['B'] = Math.min(W['A'], b1);
    W['C1'] = t.cpesd[status.group];
    W['C2'] = exemptionCount * t.perExemption;
    W['C3'] = W['C1'] + W['C2'];
    W['E'] = dollars(W['C3'] * ratio);
    W['F'] = Math.round(Math.max(0, W['B'] - W['E']) * t.rates[0] * 100) / 100;
    W['G-base'] = Math.max(0, Math.min(W['A'] - W['B'], b2 - b1) - Math.max(0, W['E'] - W['B']));
    W['G'] = Math.round(W['G-base'] * t.rates[1] * 100) / 100;
    W['H-base'] = Math.max(0, W['A'] - b2);
    W['H'] = Math.round(W['H-base'] * t.rates[2] * 100) / 100;
    W['I'] = dollars(W['F'] + W['G'] + W['H']);
    K['13'] = W['I'];
    // Lines F-H are in cents ("rounding to the nearest cent"): exposed as whole numbers.
    Object.entries(W).forEach(([k, v]) => { K[['F', 'G', 'H'].includes(k) ? `TCW-${k}-x100` : `TCW-${k}`] = ['F', 'G', 'H'].includes(k) ? Math.round(v * 100) : v; });
  } else {
    K['10'] = (rules.standardDeduction as Record<LaGroup, number>)[status.group];
    K['12'] = Math.max(0, K['8'] - K['10'] - K['11E']);
    K['13'] = dollars(K['12'] * (rules.flatRate as number));
  }

  // ---- Credits by priority.
  const cr = panelRows(ctx, 'la-credits')[0] || {};
  const rc = rules.refundableChildCare;
  K['14'] = Math.min(K['13'], dollars(pos(cr.priority1))); // Schedule C-NR line 5
  K['15'] = Math.max(0, K['13'] - K['14']);
  K['16'] = 0; // refundable child care credit: see the note
  K['17'] = fagi <= rc.maxAgi ? dollars(pos(cr.schoolReadinessRefundable)) : 0;
  K['18'] = dollars(pos(cr.priority2Other)); // Schedule F-NR line 9
  K['19'] = K['16'] + K['17'] + K['18'];
  K['20'] = Math.max(0, K['15'] - K['19']);
  K['21'] = Math.max(0, K['19'] - K['15']);
  const J: Record<string, number> = { '2': 0 };
  J['other'] = dollars(pos(cr.priority3Other) + (fagi > rc.maxAgi ? pos(cr.schoolReadinessNonrefundable) : 0) + pos(cr.carryforwards));
  J['16'] = J['2'] + J['other'];
  K['22'] = Math.min(K['20'], J['16']);
  K['23'] = K['20'] - K['22'];
  if (J['16'] > K['22']) notes.push(`$${J['16'] - K['22']} of Priority 3 credits (Schedule J-NR) exceeds the tax; the school readiness credit carries forward up to five years (not tracked).`);

  // ---- Lines 24A-49.
  const ut = panelRows(ctx, 'la-use-tax')[0] || {};
  K['24A'] = dollars(pos(ut.purchases) * rules.useTaxRate);
  K['24B'] = dollars(pos(ut.evRoadFee));
  K['25'] = K['23'] + K['24A'] + K['24B'];
  K['26'] = K['21'];
  K['27'] = dollars(pos(cr.priority4)); // Schedule I-NR line 6
  const wh = stateWithholding(ctx);
  K['28'] = dollars(wh.amount);
  const ln = (k: string) => (rules.tables ? itbLineIn2024(k) : k);
  const other = paymentsFromPanel(ctx, { priorYearOverpayment: ln('29'), estimated: ln('31'), extension: ln('32') });
  K['29'] = dollars(other.find(p => p.id === 'prior_year_overpayment')?.amount || 0);
  K['30'] = 0; // composite partnership payments: not an input
  K['31'] = dollars(other.find(p => p.id === 'estimated')?.amount || 0);
  K['32'] = dollars(other.find(p => p.id === 'extension')?.amount || 0);
  K['33'] = K['26'] + K['27'] + K['28'] + K['29'] + K['30'] + K['31'] + K['32'];
  K['34'] = Math.max(0, K['33'] - K['25']);
  K['36'] = K['34']; // the underpayment penalty (line 35, Form R-210NR) is not figured
  const pay = panelRows(ctx, 'la-payments')[0] || {};
  let left = K['36'];
  const take = (v: unknown) => { const x = Math.min(left, dollars(pos(v))); left -= x; return x; };
  K['37'] = take(pay.donations);
  K['38'] = K['36'] - K['37'];
  K['39'] = take(pay.creditForward);
  K['40'] = K['38'] - K['39'];
  K['41'] = Math.max(0, K['25'] - K['33']);

  // ---- Notes.
  if (nr) notes.unshift(`Nonresident: Form IT-540B taxes your Louisiana adjusted gross income (NPR Worksheet, Louisiana column: income earned or sourced in Louisiana)${rules.tables ? `, with the personal exemption-standard deduction and exemptions multiplied by line 9 (${(ratio * 100).toFixed(2)}%)` : `, less the full standard deduction (line 10)`}. Louisiana gives a nonresident no credit for tax paid to the home state; claim it there.`);
  else notes.unshift(`Part-year resident (Louisiana ${py.label}): Form IT-540B taxes your Louisiana adjusted gross income (NPR Worksheet, Louisiana column: income earned while a Louisiana resident and Louisiana-source income while not)${rules.tables ? `, with the personal exemption-standard deduction and exemptions multiplied by line 9 (${(ratio * 100).toFixed(2)}%)` : `, less the full standard deduction (line 10)`}.`);
  if (!nr) {
    notes.push('Louisiana taxes a part-year resident on the income earned while a Louisiana resident. Income items not assigned to a residency period were split by days of residence: assign interest, dividends, gains and other income to the period in which you received them.');
  }
  if (!nr && (pos(fed.creditsCalc.childCareCredit) > 0 || pos((fed.creditsCalc.form2441 || {})['3']) > 0)) notes.push('Louisiana child care credits are allowed only for child care expenses incurred in Louisiana while you were a Louisiana resident, so they are not figured from your federal Form 2441 here. Figure them on the Louisiana Child Care Credit Worksheet with those expenses (IT-540B lines 16 and Schedule J-NR line 2).');
  if (pos(fed.creditsCalc.eitc) > 0) notes.push('Form IT-540B has no Louisiana earned income credit; it is claimed on the resident Form IT-540.');
  if (!nr && ctx.otherStateReturns.some(r => r.stateTaxLiability > 0)) notes.push('Form IT-540B has no credit for taxes paid to other states (Schedule C-NR lists none). Income taxed by another state while you lived there should not be in the Louisiana column.');
  if (N['13'] || X['01E'] || Object.keys(exemptBy).some(c => X[c]) || X['06E']) notes.push('The Louisiana-column additions and exemptions (NPR lines 13 and 19A-19F) follow the split of the income they relate to; check them against what you received while a Louisiana resident.');
  if (TYPED_E.some(([c]) => X[c]) || N['14'] + N['15'] + N['16'] + N['17'] > 0) notes.push('Schedule E items you typed are used in full on the NPR Worksheet: enter only the Louisiana-column amounts.');
  rules.provisional.forEach(n => notes.push(n));

  const credits: StateCredit[] = [
    { id: 'priority1_other', line: ln('14'), label: 'Nonrefundable Priority 1 credits (Schedule C-NR)', amount: K['14'], refundable: false },
    { id: 'priority3', line: ln('22'), label: 'Nonrefundable Priority 3 credits (Schedule J-NR)', amount: K['22'], refundable: false },
    { id: 'school_readiness_refundable', line: ln('17'), label: 'Refundable school readiness credit', amount: K['17'], refundable: true },
    { id: 'priority2_other', line: ln('18'), label: 'Other refundable Priority 2 credits (Schedule F-NR)', amount: K['18'], refundable: true },
    { id: 'priority4', line: ln('27'), label: 'Refundable Priority 4 credits (Schedule I-NR)', amount: K['27'], refundable: true },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = [];
  if (K['28'] > 0) payments.push({ id: 'withholding', line: ln('28'), label: 'Louisiana tax withheld', amount: K['28'], sourceIds: wh.sourceIds });
  other.forEach(p => payments.push({ ...p, amount: dollars(p.amount) }));
  const otherTaxes: StateLine[] = [];
  if (K['24A'] > 0) otherTaxes.push({ line: ln('24A'), label: 'Consumer use tax', amount: K['24A'] });
  if (K['24B'] > 0) otherTaxes.push({ line: ln('24B'), label: 'Electric and hybrid vehicle road usage fee', amount: K['24B'] });

  const L: Record<string, number> = {};
  Object.entries(K).forEach(([k, v]) => { if (!(rules.tables && k === '10')) L[k.startsWith('TCW-') || k.startsWith('9-') ? k : ln(k)] = v; });
  Object.entries(N).forEach(([k, v]) => {
    if (rules.tables && k === '17') return; // no bonus depreciation add-back line in 2024
    const m = /^(F-)?(.*)$/.exec(k) as RegExpExecArray;
    L[`NPR-${m[1] || ''}${rules.tables ? nprLineIn2024(m[2]) : m[2]}`] = v;
  });
  Object.entries(X).forEach(([k, v]) => { if (v) L[`NPR-${k}`] = v; });
  const step = (k: string, label: string): StateLine => ({ line: ln(k), label, amount: K[k] });
  const steps: StateLine[] = [
    step('7', 'Federal adjusted gross income'),
    step('8', 'Louisiana adjusted gross income (NPR Worksheet, Louisiana column)'),
    { line: '9', label: 'Louisiana income / federal income', amount: ratio },
    ...(rules.tables ? [] : [step('10', 'Louisiana standard deduction')]),
    step('11E', 'Allowable excess itemized deductions (x line 9)'),
    step('12', rules.tables ? 'Louisiana net income' : 'Louisiana taxable income'),
    step('13', rules.tables ? `Louisiana income tax (Tax Computation Worksheet, ${exemptionCount} exemptions x line 9)` : 'Louisiana income tax (3%)'),
    step('14', 'Priority 1 credits'), step('19', 'Refundable Priority 2 credits'), step('22', 'Priority 3 credits'),
    step('25', 'Total tax'), step('33', 'Credits and payments'), step('40', 'Refund'), step('41', 'Amount you owe'),
  ];

  return {
    filingStatus: status.code,
    filingStatusLabel: status.label,
    startingPoint: { label: 'IT-540B line 8: Louisiana adjusted gross income (NPR Worksheet)', amount: K['8'] },
    stateIncome: K['8'],
    deductions: (K['10'] || 0) + K['11E'] + (rules.tables ? K['TCW-E'] : 0),
    exemptions: 0,
    taxableIncome: K['12'],
    taxBeforeCredits: K['13'],
    credits,
    otherTaxes,
    payments,
    lines: Object.assign(L, Object.fromEntries(Object.entries(J).map(([k, v]) => [`J-NR-${k}`, v]))),
    steps,
    notes,
    creditedStates: [],
    // For another state's credit: Louisiana AGI (line 8) and the income tax after the nonrefundable credits.
    creditBase: { income: K['8'], tax: Math.max(0, K['13'] - K['14'] - K['22']) },
  };
}

/**
 * Part-year residents choose (IT-540 instructions 2025: "Part-year residents have the option to file a resident or
 * nonresident return, whichever is more beneficial. See Revenue Ruling 05-008"; RR 05-008: "To receive credit for taxes
 * paid to another state the part-year resident must file resident form (IT-540)"). Both are figured: Form IT-540B, and
 * Form IT-540 as a full-year resident (all income, the Form R-10606 credit on Schedule C line 1 for tax paid to another
 * state on income earned there while a Louisiana resident); the lower tax is used (IT-540B on a tie).
 */
function computeLaPartYear(ctx: StateContext, rules: LaYearRules): StateComputation {
  const b = computeLaIt540b(ctx, rules);
  if (ctx.residency === 'nonresident') return b;
  const r = computeLa({ ...ctx, residency: 'resident' }, rules);
  const bTax = netTaxOf(b);
  const rTax = netTaxOf(r);
  const choice = { 'choice-IT-540B': bTax, 'choice-IT-540': rTax };
  const why = 'Part-year residents may file a resident (IT-540) or a nonresident (IT-540B) return, whichever is more beneficial (IT-540 instructions; Revenue Ruling 05-008).';
  if (rTax < bTax) {
    return {
      ...r,
      lines: { ...r.lines, ...choice },
      notes: [`Part-year resident (Louisiana ${ctx.partYear?.label || ''}): filed on Form IT-540 as a full-year resident, taxed on all income with the credit for taxes paid to other states (Form R-10606), because its tax (${rTax.toLocaleString('en-US')}) is lower than on Form IT-540B (${bTax.toLocaleString('en-US')}). ${why} File Form IT-540, not IT-540B.`].concat(r.notes),
    };
  }
  return { ...b, lines: { ...b.lines, ...choice }, notes: b.notes.concat(`Form IT-540B is used: its tax (${bTax.toLocaleString('en-US')}) is not more than on Form IT-540 as a full-year resident (${rTax.toLocaleString('en-US')}). ${why}`) };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'la-retirement', section: 'adjustments', title: 'LA retirement income (Schedule E codes 02E-06E)',
    officialTitle: 'Schedule E codes 02E, 03E, 04E, 05E',
    shortExplanation: 'Mark each 1099-R from a retirement system Louisiana exempts: Louisiana State Employees\' (02E) or Teachers\' (03E) Retirement System, a federal retirement system including military (04E), or another exempt Louisiana system (05E: school employees, State Police, municipal, parochial, firefighters, sheriffs, ...). Other pensions and IRAs count for the 65-or-older exemption (06E).',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add 1099-R',
    fields: [
      { key: 'sourceId', label: '1099-R (its number in the income list)', kind: 'number' },
      { key: 'kind', label: 'Louisiana treatment', kind: 'select', options: [['02E', '02E Louisiana State Employees\' Retirement System'], ['03E', '03E Louisiana State Teachers\' Retirement System'], ['04E', '04E Federal retirement (including military)'], ['05E', '05E Other exempt Louisiana retirement system'], ['taxable', 'Taxable (counts for 06E at 65 or older)']] },
    ],
  },
  {
    key: 'la-interest-facts', section: 'adjustments', title: 'LA interest facts (Schedule E 2A and 01E)',
    officialTitle: 'Schedule E line 2A, code 01E',
    shortExplanation: 'Louisiana adds tax-exempt interest from other states\' bonds (1099-INT box 8, 1099-DIV box 12) and exempts interest on U.S. obligations (1099-INT box 3). Enter the parts your forms do not show separately.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [
      { key: 'louisianaObligationInterest', label: 'Part of tax-exempt interest and exempt-interest dividends from Louisiana obligations', kind: 'money' },
      { key: 'usObligationDividends', label: 'Part of fund dividends identified as from U.S. government obligations', kind: 'money' },
    ],
  },
  {
    key: 'la-start', section: 'adjustments', title: 'LA START Savings Program contributions (09E)',
    officialTitle: 'Schedule E code 09E',
    shortExplanation: 'Contributions to a START account, one row per beneficiary: up to $2,400 per beneficiary ($4,800 married filing jointly).',
    ratingKey: 'adj-ira', size: 'sm', repeatable: true, addLabel: '+ Add beneficiary',
    fields: [{ key: 'beneficiary', label: 'Beneficiary', kind: 'text' }, { key: 'amount', label: 'Contributions this year', kind: 'money' }],
  },
  {
    key: 'la-schedule-e', section: 'adjustments', title: 'Other LA additions and exemptions (Schedule E)',
    officialTitle: 'Schedule E lines 2B-2E and exempt income codes',
    shortExplanation: 'Schedule E items the federal return does not hold, one row per item, the amount as the code\'s instructions figure it.',
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add item',
    fields: [{ key: 'code', label: 'Line or code', kind: 'select', options: [...TYPED_ADD, ...TYPED_E] }, { key: 'amount', label: 'Amount', kind: 'money' }],
  },
  {
    key: 'la-facts', section: 'adjustments', title: 'LA exemption facts (2024)',
    officialTitle: 'IT-540 2024 line 6E',
    shortExplanation: '2024 only: the number of dependents for whom you claim the deduction for certain adoptions (Schedule E code 30E); they are not also counted as exemptions.',
    ratingKey: 'adj-ira', size: 'sm',
    fields: [{ key: 'adoptionDependents', label: 'Dependents with the certain-adoptions deduction', kind: 'number' }],
  },
  {
    key: 'la-credits', section: 'credits', title: 'LA credits (Schedules C, F, I, J)',
    officialTitle: 'IT-540 Priority 1-4 credits',
    shortExplanation: 'Credits figured on their own schedules. The child care credits and the earned income credit are figured from your federal return; enter the others here.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'priority1', label: 'Schedule C: Priority 1 credits other than taxes paid to other states', kind: 'money' },
      { key: 'schoolReadinessRefundable', label: 'Refundable school readiness credit (federal AGI $25,000 or less)', kind: 'money' },
      { key: 'priority2Other', label: 'Schedule F: other refundable Priority 2 credits', kind: 'money' },
      { key: 'schoolReadinessNonrefundable', label: 'Schedule J: nonrefundable school readiness credit (federal AGI over $25,000)', kind: 'money' },
      { key: 'carryforwards', label: 'Schedule J: child care and school readiness credits carried forward from earlier years', kind: 'money' },
      { key: 'priority3Other', label: 'Schedule J: other Priority 3 credits', kind: 'money' },
      { key: 'priority4', label: 'Schedule I: refundable Priority 4 credits', kind: 'money' },
    ],
  },
  {
    key: 'la-use-tax', section: 'credits', title: 'LA consumer use tax and EV road fee',
    officialTitle: 'IT-540 lines 23A, 23B (2024: 22A, 22B)',
    shortExplanation: 'Use tax on out-of-state purchases at the flat rate LDR collects (8.45% for 2024, 9% for 2025), and the electric or hybrid vehicle road usage fee from Form R-19000A.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'purchases', label: 'Taxable out-of-state purchases', kind: 'money' },
      { key: 'evRoadFee', label: 'Electric and hybrid vehicle road usage fee (Form R-19000A)', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('LA'),
    key: 'la-payments',
    title: 'LA estimated and other payments',
    officialTitle: 'IT-540 lines 28-30, 35, 37',
    fields: [
      ...(paymentsPanel('LA').fields || []),
      { key: 'donations', label: 'Donations from the overpayment (Schedule D)', kind: 'money' },
      { key: 'creditForward', label: 'Part of the overpayment to credit to next year', kind: 'money' },
    ],
  },
];

export const LA: StateModule<LaYearRules> = {
  code: 'LA',
  name: 'Louisiana',
  forms: { resident: 'Form IT-540', nonresident: 'Form IT-540B' },
  years: LA_RULES,
  computeResident: computeLa,
  // WP-M1: Form IT-540B with the NPR Worksheet (Louisiana column taxed; excess itemized deductions, and in 2024 the
  // exemptions, times the line 9 ratio).
  partYear: { method: 'prorated_deductions', form: 'Form IT-540B (part-year resident)', compute: computeLaPartYear },
  // WP-M2: Form IT-540B with the Nonresident Return box: the same computation, Louisiana-source income only.
  nonresident: { method: 'prorated_deductions', form: 'Form IT-540B (nonresident)', compute: computeLaPartYear },
  otherStateCredit: { form: 'Form R-10606 (Schedule C line 1)', compute: laR10606 },
  // Pre-M2 (no longer used: the nonresident hook replaces it): Louisiana-source income less the year's deduction, at the year's rates (2024: the table schedule with one
  // exemption set; 2025 on: 3%).
  legacyNonresidentTax: (sourced, status, rules) => {
    const g = laFilingStatus(status).group;
    if (rules.tables) {
      const deduction = rules.tables.cpesd[g];
      const taxable = Math.max(0, sourced - deduction);
      return { taxable, tax: Math.max(0, laScheduleTax(sourced, g, rules.tables) - laScheduleTax(deduction, g, rules.tables)), deduction };
    }
    const deduction = (rules.standardDeduction as Record<LaGroup, number>)[g];
    const taxable = Math.max(0, sourced - deduction);
    return { taxable, tax: taxable * (rules.flatRate as number), deduction };
  },
  treatmentOfFederalLossAmounts: {
    // R.S. 47:293 starts from federal adjusted gross income and names no change for the deduction; the instructions
    // ask for a schedule of the loss.
    netOperatingLoss: {
      kind: 'follows_federal',
      sentenceOnReturn: () => 'Louisiana asks for a schedule of the loss with the return. If the loss came from a year in which your pass-through entity paid Louisiana tax at its own level, add that part back on Schedule E, under the Louisiana inputs.',
    },
  },
  reciprocalWith: [],
  panels: PANELS,
};
