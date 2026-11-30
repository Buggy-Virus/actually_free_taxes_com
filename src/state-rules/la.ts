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
 * Left to other packages: part-year and nonresident returns (WP-M1, WP-M2: IT-540B; the nonresident tax below is the
 * old approximation), the credit for taxes paid to other states (WP-M2: Schedule C line 1 uses the old generic formula),
 * the return itself (WP-O3). Louisiana has no local income tax.
 */
import type { FilingStatus, PersonRole, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { dollars, legacyOtherStateCredit, num, panelRows, panelSum, paymentsFromPanel, paymentsPanel, pos, stateWithholding } from './common.js';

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
  E['1'] = fagi;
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
  // Schedule C (Priority 1, nonrefundable): line 1 credit for taxes paid to other states (generic formula until WP-M2).
  const osc = legacyOtherStateCredit(ctx, K['11'], Math.max(0, K['7']));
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
  if (osc.total > 0) notes.push('The credit for taxes paid to other states uses a generic formula until Form R-10606 is implemented (WP-M2).');
  rules.provisional.forEach(n => notes.push(n));

  const p1Osc = Math.min(K['12'], C1);
  const credits: StateCredit[] = [
    { id: 'other_states', line: rules.tables ? '11' : '12', label: 'Credit for taxes paid to other states (Schedule C line 1; generic formula until WP-M2)', amount: p1Osc, refundable: false },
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
      Object.fromEntries(Object.entries(J).map(([k, v]) => [`J-${k}`, v]))),
    steps,
    notes,
    creditedStates: osc.credited,
  };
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
  // Pre-M2: Louisiana-source income less the year's deduction, at the year's rates (2024: the table schedule with one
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
  reciprocalWith: [],
  panels: PANELS,
};
