/**
 * Local modules, Oregon (WP-L3): the Metro Supportive Housing Services personal income tax (regime OR.metro_shs, Forms
 * MET-40 and MET-40-NP) and the Multnomah County Preschool for All personal income tax (regime OR.multnomah_pfa, Forms
 * MC-40 and MC-40-NP), both administered by the City of Portland Revenue Division; and the other Oregon W-2 box 19
 * amounts (the statewide transit tax), which stay a passthrough under OR.transit.
 *
 * Sources, read 2026-12-04 (portland.gov/revenue):
 *  - "Personal Income Tax Filing and Payment Information" (/revenue/personal-tax): SHS 1% of Metro taxable income over
 *    $125,000 single / $200,000 joint for 2021-2025, $128,000 / $205,000 for 2026 ($132,000 / $211,000 for 2027);
 *    single = Single and Married filing separately, joint = Married filing jointly, Head of household, Qualifying
 *    surviving spouse. PFA 1.5% of county taxable income over $125,000 / $200,000 and another 1.5% over $250,000 /
 *    $400,000 (no indexing). Residents are taxed on all income while resident, nonresidents on income from Metro or
 *    county sources; employers withhold under the box 20 names "METRO" and "MULT"; quarterly estimates when the tax is
 *    $1,000 or more (2021-2025; $5,000 from 2026) in both the current and the prior year.
 *  - 2025 Form MET-40 and MC-40 (Rev. 01/21/2026) with their instructions (/revenue/2025met40-instructions,
 *    /revenue/2025mc40-instructions), 2025 Form MET-40-NP and MC-40-NP with Schedule INC
 *    (/revenue/2025met40np-instructions, /revenue/2025mc40np-instructions); the 2024 forms (/revenue/forms/personal-taxes)
 *    have the same lines (line 8/10 from Schedule WH instead of Schedule W-2). No 2026 form is published: 2026 carries
 *    the 2025 forms with the 2026 SHS thresholds from the personal tax page, and the return says so.
 *
 * Full-year residents (MET-40 / MC-40): line 1 Oregon taxable income (OR-40 line 19), line 2 exempt PERS and federal
 * retirement benefits taxed by Oregon (typed), line 3 the previously taxed pass-through income modification (Schedule
 * PTI, typed), line 4 the threshold, line 5 income subject to tax (not below 0), then the tax (PFA: line 5a = line 5,
 * line 5b = line 5 less $125,000 / $200,000, each times 1.5%), the credit for taxes paid to another state (typed: the
 * Revenue Division's policy figures it), withholding (box 19 under the tax's box 20 name), prepayments (typed), and the
 * balance or overpayment. Whole dollars, as on the forms.
 *
 * Part-year residents and nonresidents (MET-40-NP / MC-40-NP with Schedule INC): line 1 is Schedule INC line 29M, line 3
 * the allowable deduction of Schedule INC line 38 (lines 31-33, the Oregon deduction, the federal tax liability
 * subtraction and the Oregon modifications, times the line 30 percentage 29M / 29F). Line 29F is taken from the Oregon
 * return (OR-40 line 15 plus the federal tax liability subtraction of line 10, which Schedule INC moves to line 32; Form
 * OR-40-P / OR-40-N line 34F). Line 29M is the amount typed; when none is typed, the income of the days lived in the
 * jurisdiction (line 29F, or for an Oregon part-year resident the Oregon column 34S, by days) plus the income typed as
 * earned in the jurisdiction while a nonresident, or for a nonresident the W-2 box 18 wages under the tax's box 20 name
 * plus that typed income. These defaults are this module's reading; the return names them.
 *
 * Where the filer lived: the Oregon locality of residence (one list for the Portland-area taxes: Portland by county,
 * Multnomah County inside and outside Metro, Washington and Clackamas Counties inside Metro, elsewhere).
 */
import type { TaxYear } from '../types.js';
import { num, pos } from '../state-rules/common.js';
import type { StateDocument, StateLine, StatePanelDef } from '../state-rules/types.js';
import { passthroughModule } from './passthrough.js';
import type { LocalApplies, LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';

const PERSONAL_TAX_PAGE = 'https://www.portland.gov/revenue/personal-tax';
const MET40_2025 = 'https://www.portland.gov/revenue/2025met40-instructions';
const MET40NP_2025 = 'https://www.portland.gov/revenue/2025met40np-instructions';
const MC40_2025 = 'https://www.portland.gov/revenue/2025mc40-instructions';
const MC40NP_2025 = 'https://www.portland.gov/revenue/2025mc40np-instructions';
const MET40_2024 = 'https://www.portland.gov/revenue/2024met40-instructions';
const MC40_2024 = 'https://www.portland.gov/revenue/2024mc40-instructions';

/** The Oregon localities of residence for the Portland-area taxes (Metro SHS, Multnomah County PFA, Portland Arts Tax). */
export const OR_LOCALITIES: LocalityDef[] = [
  { code: 'PORTLAND_MULTNOMAH', name: 'City of Portland, Multnomah County part', aliases: ['Portland'] },
  { code: 'PORTLAND_WASHINGTON_CLACKAMAS', name: 'City of Portland, Washington or Clackamas County part' },
  { code: 'MULTNOMAH_INSIDE_METRO', name: 'Multnomah County inside Metro, outside the City of Portland' },
  { code: 'MULTNOMAH_OUTSIDE_METRO', name: 'Multnomah County outside Metro' },
  { code: 'METRO_WASHINGTON_CLACKAMAS', name: 'Washington or Clackamas County inside Metro, outside the City of Portland' },
  { code: 'ELSEWHERE', name: 'Elsewhere in Oregon (outside Metro and Multnomah County)' },
];
export const METRO_LOCALITIES = ['PORTLAND_MULTNOMAH', 'PORTLAND_WASHINGTON_CLACKAMAS', 'MULTNOMAH_INSIDE_METRO', 'METRO_WASHINGTON_CLACKAMAS'];
export const MULTNOMAH_LOCALITIES = ['PORTLAND_MULTNOMAH', 'MULTNOMAH_INSIDE_METRO', 'MULTNOMAH_OUTSIDE_METRO'];

const isMetroBox20 = (name: string): boolean => /METRO|\bSHS\b/i.test(name || '');
const isMultnomahBox20 = (name: string): boolean => /MULT|\bPFA\b|PRESCHOOL/i.test(name || '');

interface PortlandAreaYearRules extends LocalYearRulesBase {
  /** Threshold exemption (line 4) for the single and joint filing groups. */
  threshold: { single: number; joint: number };
  /** Estimated payments are required when this year's and last year's tax are both at least this much. */
  estimatedPaymentFloor: number;
}

const SHS_YEARS: Partial<Record<TaxYear, PortlandAreaYearRules>> = {
  2024: { sources: [PERSONAL_TAX_PAGE, MET40_2024], threshold: { single: 125000, joint: 200000 }, estimatedPaymentFloor: 1000 },
  2025: { sources: [PERSONAL_TAX_PAGE, MET40_2025, MET40NP_2025], threshold: { single: 125000, joint: 200000 }, estimatedPaymentFloor: 1000 },
  2026: { sources: [PERSONAL_TAX_PAGE, MET40_2025, MET40NP_2025], threshold: { single: 128000, joint: 205000 }, estimatedPaymentFloor: 5000, carriedFrom: 2025 },
};
const PFA_YEARS: Partial<Record<TaxYear, PortlandAreaYearRules>> = {
  2024: { sources: [PERSONAL_TAX_PAGE, MC40_2024], threshold: { single: 125000, joint: 200000 }, estimatedPaymentFloor: 1000 },
  2025: { sources: [PERSONAL_TAX_PAGE, MC40_2025, MC40NP_2025], threshold: { single: 125000, joint: 200000 }, estimatedPaymentFloor: 1000 },
  2026: { sources: [PERSONAL_TAX_PAGE, MC40_2025, MC40NP_2025], threshold: { single: 125000, joint: 200000 }, estimatedPaymentFloor: 5000, carriedFrom: 2025 },
};

interface PortlandAreaTax {
  regime: string;
  id: string;
  name: string;
  /** Short name used in notes ("Metro", "Multnomah County"). */
  place: string;
  residentForm: string;
  nonresidentForm: string;
  localities: string[];
  isOwnBox20(name: string): boolean;
  panelKey: string;
  years: Partial<Record<TaxYear, PortlandAreaYearRules>>;
  /** PFA: the second tier. */
  secondTier: boolean;
}

const SHS: PortlandAreaTax = {
  regime: 'OR.metro_shs', id: 'OR-metro_shs', name: 'Metro Supportive Housing Services personal income tax', place: 'Metro',
  residentForm: 'Form MET-40 (Metro SHS, full-year resident)', nonresidentForm: 'Form MET-40-NP (Metro SHS, nonresident / part-year resident)',
  localities: METRO_LOCALITIES, isOwnBox20: isMetroBox20, panelKey: 'or-metro-shs', years: SHS_YEARS, secondTier: false,
};
const PFA: PortlandAreaTax = {
  regime: 'OR.multnomah_pfa', id: 'OR-multnomah_pfa', name: 'Multnomah County Preschool for All personal income tax', place: 'Multnomah County',
  residentForm: 'Form MC-40 (Multnomah County PFA, full-year resident)', nonresidentForm: 'Form MC-40-NP (Multnomah County PFA, nonresident / part-year resident)',
  localities: MULTNOMAH_LOCALITIES, isOwnBox20: d => isMultnomahBox20(d) && !isMetroBox20(d), panelKey: 'or-multnomah-pfa', years: PFA_YEARS, secondTier: true,
};

type PanelRow = Record<string, unknown>;
const panelRow = (ctx: LocalContext, key: string): PanelRow => (ctx.panels.find(p => p.itemKey === key)?.rows || [])[0] || {};
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const whole = (n: number): number => Math.round(n);
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

const isJoint = (ctx: LocalContext): boolean => ['married_joint', 'head_of_household', 'qualifying_surviving_spouse'].includes(ctx.input.filingStatus);
const ownDocs = (ctx: LocalContext, tax: PortlandAreaTax): StateDocument[] => ctx.documents.filter(d => d.localTaxWithheld > 0 && tax.isOwnBox20(d.localityName));

interface Residence { residentDays: number; oregonDays: number; unanswered: boolean; fullYear: boolean }
function residenceIn(ctx: LocalContext, tax: PortlandAreaTax): Residence {
  const periods = ctx.residence.periods;
  const residentDays = periods.filter(p => p.locality && tax.localities.includes(p.locality)).reduce((s, p) => s + p.days, 0);
  const oregonDays = periods.reduce((s, p) => s + p.days, 0);
  return { residentDays, oregonDays, unanswered: periods.some(p => p.locality === null), fullYear: residentDays >= ctx.residence.yearDays };
}

interface Figured {
  form: 'resident' | 'nonresident';
  status: LocalComputation['residentStatus'];
  lines: Record<string, number>;
  notes: string[];
  withheld: number;
  docs: StateDocument[];
}

/** Schedule INC line 30: the Metro (county) percentage, 6 decimals, at most 1. */
function incPercentage(m: number, f: number): number {
  if (m > 0 && (f <= 0 || m > f)) return 1;
  if (m < 0 && f < 0) {
    const am = -m, af = -f;
    return am < af ? 1 : Math.round((af / am) * 1e6) / 1e6;
  }
  if (f <= 0 || m <= 0) return 0;
  return Math.min(1, Math.round((m / f) * 1e6) / 1e6);
}

function figure(ctx: LocalContext, tax: PortlandAreaTax, rules: PortlandAreaYearRules): Figured {
  const sr = ctx.stateReturn!;
  const S = sr.lines || {};
  const row = panelRow(ctx, tax.panelKey);
  const res = residenceIn(ctx, tax);
  const oregonFullYear = sr.residentStatus === 'resident';
  const docs = ownDocs(ctx, tax);
  const withheld = docs.reduce((s, d) => s + d.localTaxWithheld, 0);
  const threshold = isJoint(ctx) ? rules.threshold.joint : rules.threshold.single;
  const lines: Record<string, number> = {};
  const notes: string[] = [];
  const resident = oregonFullYear && res.fullYear;

  if (resident) {
    lines['1'] = whole(num(S['19']));
    lines['2'] = -whole(pos(row.exemptRetirement));
    lines['3'] = whole(num(row.previouslyTaxedIncome));
    lines['4'] = -threshold;
    lines['5'] = Math.max(0, lines['1'] + lines['2'] + lines['3'] + lines['4']);
  } else {
    // Schedule INC.
    const f = oregonFullYear ? whole(num(S['15']) + num(S['10'])) : whole(num(S['34F']));
    let m: number;
    if (entered(row.jurisdictionIncome)) {
      m = whole(num(row.jurisdictionIncome));
    } else {
      const otherSource = whole(pos(row.nonresidentSourceIncome));
      if (res.residentDays > 0) {
        const base = oregonFullYear ? f : whole(num(S['34S']));
        const days = oregonFullYear ? ctx.residence.yearDays : Math.max(1, res.oregonDays);
        m = whole(base * res.residentDays / days) + otherSource;
        notes.push(`Schedule INC line 29M is figured as the income of the ${res.residentDays} days you lived in ${tax.place} (${oregonFullYear ? 'line 29F' : 'the Oregon column, line 34S of your Oregon return'} by days)${otherSource ? ` plus ${money(otherSource)} typed as earned in ${tax.place} while a nonresident` : ''}. Income received on particular dates is taxed by when it was received: enter line 29M if it differs.`);
      } else {
        const boxWages = whole(docs.reduce((s, d) => s + pos(d.localWages), 0));
        m = boxWages + otherSource;
        notes.push(`Schedule INC line 29M is figured as the wages your employers reported for ${tax.place} (W-2 box 18${boxWages ? `, ${money(boxWages)}` : ''})${otherSource ? ` plus ${money(otherSource)} typed as other ${tax.place}-source income` : ''}. A nonresident is taxed only on work done in ${tax.place} (not on telework from outside it): enter line 29M if box 18 includes other wages.`);
      }
    }
    const pct = incPercentage(m, f);
    lines['INC-29F'] = f;
    lines['INC-29M'] = m;
    lines['INC-30-x1000000'] = Math.round(pct * 1e6);
    lines['INC-31'] = -whole(oregonFullYear ? num(S['18']) : num(S['39']));
    lines['INC-32'] = -whole(oregonFullYear ? num(S['10']) : num(S['40']));
    lines['INC-33'] = whole(num(row.oregonModifications));
    lines['INC-34'] = lines['INC-31'] + lines['INC-32'] + lines['INC-33'];
    lines['INC-36'] = whole(lines['INC-34'] * pct);
    lines['INC-38'] = Math.min(0, lines['INC-36']);
    lines['1'] = m;
    lines['2'] = whole(num(row.previouslyTaxedIncome));
    lines['3'] = lines['INC-38'];
    lines['4'] = -threshold;
    lines['5'] = Math.max(0, lines['1'] + lines['2'] + lines['3'] + lines['4']);
    if (pos(row.exemptRetirement)) notes.push(`Exempt PERS and federal retirement benefits: on Form ${tax.secondTier ? 'MC' : 'MET'}-40-NP they are subtracted on Schedule INC line 27 in both columns; the typed amount is not used here: enter line 29M without them.`);
  }

  // Tax, credits and payments, with the form's line numbers (PFA numbers two lines more from the tax on).
  const n = (shs: number): string => String(tax.secondTier ? shs + 2 : shs);
  if (tax.secondTier) {
    lines['5a'] = lines['5'];
    // Line 5b: line 5 less $125,000 (single) or $200,000 (joint), the income over $250,000 / $400,000.
    lines['5b'] = Math.max(0, lines['5'] - (isJoint(ctx) ? 200000 : 125000));
    lines['6'] = whole(lines['5a'] * 0.015);
    lines['7'] = whole(lines['5b'] * 0.015);
    lines['8'] = lines['6'] + lines['7'];
  } else {
    lines['6'] = whole(lines['5'] * 0.01);
  }
  const taxAmount = lines[tax.secondTier ? '8' : '6'];
  const status: LocalComputation['residentStatus'] = resident ? 'resident' : res.residentDays > 0 ? 'part_year' : 'non_resident';
  const credit = status === 'non_resident' ? 0 : Math.min(taxAmount, whole(pos(row.otherStateCredit)));
  if (status === 'non_resident' && pos(row.otherStateCredit)) notes.push('A nonresident cannot claim the credit for taxes paid to another state (Form MET-40-NP / MC-40-NP instructions): it is left out.');
  lines[n(7)] = -credit;
  lines[n(8)] = -whole(withheld);
  lines[n(9)] = -whole(pos(row.prepayments));
  lines[n(12)] = taxAmount + lines[n(7)] + lines[n(8)] + lines[n(9)];
  lines[n(13)] = Math.max(0, -lines[n(12)]);
  lines[n(14)] = Math.max(0, lines[n(12)]);
  return { form: resident ? 'resident' : 'nonresident', status, lines, notes, withheld, docs };
}

function yearRules(tax: PortlandAreaTax, year: TaxYear): PortlandAreaYearRules | undefined {
  return (tax.years as Record<number, PortlandAreaYearRules | undefined>)[year];
}

function appliesTo(ctx: LocalContext, tax: PortlandAreaTax): LocalApplies {
  const sr = ctx.stateReturn;
  const rules = yearRules(tax, ctx.year);
  if (!sr || sr.supported === false || sr.engine !== 'module' || !rules) return false;
  const docs = ownDocs(ctx, tax);
  const withheld = docs.reduce((s, d) => s + d.localTaxWithheld, 0);
  const res = residenceIn(ctx, tax);
  const typed = ctx.panels.some(p => p.itemKey === tax.panelKey && (p.rows || []).length > 0);
  if (res.unanswered && (withheld > 0 || typed || num((sr.lines || {})['19']) > rules.threshold.single)) {
    return { notFigured: `Where you lived in Oregon is not answered: choose your area (Portland, Multnomah County, Washington or Clackamas County inside Metro, or elsewhere) to figure the ${tax.name}.`, withheld, residentStatus: 'resident' };
  }
  if (withheld > 0 || typed) return true;
  if (res.residentDays === 0) return false;
  // A resident (or part-year resident) with no withholding files only when the income subject to tax is above 0.
  const f = figure(ctx, tax, rules);
  return f.lines['5'] > 0;
}

function computeFor(ctx: LocalContext, tax: PortlandAreaTax): LocalComputation {
  const rules = yearRules(tax, ctx.year)!;
  const f = figure(ctx, tax, rules);
  const L = f.lines;
  const n = (shs: number): string => String(tax.secondTier ? shs + 2 : shs);
  const taxAmount = L[tax.secondTier ? '8' : '6'];
  const steps: StateLine[] = [];
  const step = (line: string, label: string, sourceIds?: string[]) => { if (L[line] !== undefined) steps.push({ line, label, amount: L[line], ...(sourceIds ? { sourceIds } : {}) }); };
  if (f.form === 'resident') {
    step('1', 'Oregon taxable income (Form OR-40, line 19)');
    step('2', 'Less exempt PERS and federal retirement benefits');
    step('3', 'Previously taxed income modification (Schedule PTI)');
  } else {
    step('INC-29F', 'Schedule INC line 29F: income after subtractions, federal column');
    step('INC-29M', `Schedule INC line 29M: ${tax.place} column`);
    step('INC-34', 'Schedule INC line 34: Oregon deduction, federal tax liability subtraction and modifications');
    step('INC-38', `Schedule INC line 38: deduction allowed (line 34 x the ${tax.place} percentage)`);
    step('1', `${tax.place} taxable income (Schedule INC line 29M)`);
    step('2', 'Previously taxed income modification (Schedule PTI)');
    step('3', 'Less allowable deductions (Schedule INC line 38)');
  }
  step('4', `Income threshold exemption (${isJoint(ctx) ? 'joint' : 'single'})`);
  step('5', 'Income subject to tax');
  if (tax.secondTier) {
    step('6', 'Tier 1 tax (line 5a x 1.5%)');
    step('7', 'Tier 2 tax (line 5b x 1.5%)');
    step('8', 'Total tax');
  } else {
    step('6', 'Tax (line 5 x 1%)');
  }
  step(n(7), 'Credit for taxes paid to another state');
  step(n(8), 'Employer withholding (Schedule W-2)', f.docs.map(d => d.sourceId));
  step(n(9), 'Prepayments');
  step(n(12), 'Balance due or (overpayment)');

  const notes = [...f.notes];
  notes.unshift(`${tax.name}: filed with the City of Portland Revenue Division (pro.portland.gov), not on your Oregon return, by the Oregon due date. ${f.form === 'resident' ? tax.residentForm : tax.nonresidentForm}.`);
  if (f.status !== 'resident' && f.form === 'nonresident' && f.status === 'part_year') notes.push(`Part-year resident: ${tax.place} taxes all income received while you lived there, plus income from ${tax.place} sources while you did not.`);
  if (f.withheld > 0 && taxAmount === 0) notes.push(`Your income is under the ${tax.place} threshold: you file only to get back the ${money(f.withheld)} withheld.`);
  if (taxAmount >= rules.estimatedPaymentFloor) notes.push(`Quarterly estimated payments (April 15, June 15, September 15, January 15) are required when the tax is ${money(rules.estimatedPaymentFloor)} or more this year and was ${money(rules.estimatedPaymentFloor)} or more last year, unless your employer withholds enough; otherwise underpayment interest applies. Penalties and interest (lines ${n(10)}-${n(11)}) are not figured.`);
  if (rules.carriedFrom) notes.push(`The ${ctx.year} forms are not published yet: the ${rules.carriedFrom} forms are used with the ${ctx.year} thresholds from the Revenue Division's personal tax page. Check the ${ctx.year} form.`);

  return {
    locality: '',
    localityName: tax.place,
    residentStatus: f.status,
    formName: f.form === 'resident' ? tax.residentForm : tax.nonresidentForm,
    base: { label: 'Income subject to tax (line 5)', amount: L['5'] },
    taxBeforeCredits: taxAmount,
    credits: L[n(7)] ? [{ id: 'other_state', line: n(7), label: 'Credit for taxes paid to another state', amount: -L[n(7)], refundable: false }] : [],
    otherTaxes: [],
    payments: [
      ...(f.withheld > 0 ? [{ id: 'withholding', line: n(8), label: `${tax.name} withheld (W-2 box 19)`, amount: -L[n(8)], sourceIds: f.docs.map(d => d.sourceId) }] : []),
      ...(L[n(9)] ? [{ id: 'prepayments', line: n(9), label: 'Estimated and extension payments, credit carried forward', amount: -L[n(9)] }] : []),
    ],
    lines: L,
    steps,
    notes,
  };
}

function panelFor(tax: PortlandAreaTax): StatePanelDef {
  return {
    key: tax.panelKey, section: 'credits', title: `${tax.name}: amounts the app does not have`,
    officialTitle: `${tax.residentForm}; ${tax.nonresidentForm}`,
    shortExplanation: `Choose where you lived in the Primary State panel (Portland, Multnomah County, Washington or Clackamas County inside Metro, or elsewhere). Fill in only what applies: PERS or federal retirement benefits taxed by Oregon (exempt), a previously taxed pass-through income modification (Schedule PTI), the credit for taxes paid to another state, estimated and extension payments. If you lived in ${tax.place} only part of the year or not at all, you can enter Schedule INC line 29M (${tax.place} column) yourself, or the income from ${tax.place} sources while a nonresident besides your W-2 wages.`,
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'exemptRetirement', label: 'Oregon PERS and federal retirement benefits taxed by Oregon (line 2, full-year residents)', kind: 'number' },
      { key: 'previouslyTaxedIncome', label: 'Previously taxed income modification (Schedule PTI; a gain is negative)', kind: 'number' },
      { key: 'otherStateCredit', label: 'Credit for taxes paid to another state', kind: 'number' },
      { key: 'prepayments', label: 'Estimated and extension payments, credit carried forward', kind: 'number' },
      { key: 'jurisdictionIncome', label: `Schedule INC line 29M, ${tax.place} column (part-year and nonresidents; blank = figured)`, kind: 'number' },
      { key: 'nonresidentSourceIncome', label: `Income from ${tax.place} sources while a nonresident, other than W-2 wages`, kind: 'number' },
      { key: 'oregonModifications', label: 'Oregon modifications (Schedule ASC section 4, line 4f; part-year and nonresidents)', kind: 'number' },
    ],
  };
}

function moduleFor(tax: PortlandAreaTax, localities: LocalityDef[]): LocalModule<PortlandAreaYearRules> {
  return {
    regime: tax.regime,
    id: tax.id,
    state: 'OR',
    name: tax.name,
    form: `${tax.residentForm} / ${tax.nonresidentForm}`,
    filedWith: 'own_return',
    localities,
    years: tax.years,
    applies: ctx => appliesTo(ctx, tax),
    compute: ctx => computeFor(ctx, tax),
    panels: [panelFor(tax)],
  };
}

export const OR_METRO_SHS = moduleFor(SHS, OR_LOCALITIES);
export const OR_MULTNOMAH_PFA = moduleFor(PFA, []);

/**
 * The other Oregon box 19 amounts: the statewide transit tax (0.1% of wages, withheld by the employer and final for an
 * employee) and anything under another box 20 name. Shown as the tax and its payment, as the Oregon return did before.
 */
export const OR_TRANSIT_WITHHOLDING = passthroughModule({
  regime: 'OR.transit',
  id: 'OR-transit_withholding',
  state: 'OR',
  name: 'Oregon statewide transit tax and other local tax withheld',
  form: 'Employer withholding (W-2 box 19)',
  years: [2024, 2025, 2026],
  claims: d => !isMetroBox20(d.localityName) && !isMultnomahBox20(d.localityName),
  why: 'the statewide transit tax is withheld by your employer at 0.1% of wages and is final for an employee; other box 19 amounts not named Metro or Multnomah County are copied as they are.',
});
