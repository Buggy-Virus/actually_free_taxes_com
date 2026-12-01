/**
 * Washington (WP-S4, batch O): the capital gains excise tax return for tax years 2024, 2025 and 2026. Washington has no
 * tax on wages or other income; its only individual income-type tax in these years is the excise tax on the sale or
 * exchange of long-term capital assets (chapter 82.87 RCW), filed on My DOR with a copy of the federal return.
 *
 * Sources, read 2026-11-30:
 * - dor.wa.gov "Capital gains tax" (taxes-rates/other-taxes/capital-gains-tax): who files, exemptions, deductions, credits
 *   (B&O credit for 2022-2024, credit equal to B&O tax paid from 2025, credit for tax paid to other jurisdictions),
 *   prepayments from tax year 2026.
 * - dor.wa.gov "Do you owe capital gains tax?" (yearly table): standard deduction $270,000 (2024), $278,000 (2025),
 *   $290,000 (2026); charitable donation threshold the same; maximum charitable deduction $108,000 / $111,000 /
 *   $116,000; qualified family-owned small business revenue limit $10,790,000 / $11,095,000 / $11,578,000.
 * - DOR special notice "New tiered rates for Washington's capital gains tax" (June 30, 2025): from tax year 2025, 7% on
 *   the first $1,000,000 of taxable Washington capital gains and 9.9% (7% + 2.9%) above.
 * - Chapter 82.87 RCW (app.leg.wa.gov): .020 adjusted capital gain (federal net long-term capital gain, plus exempt and
 *   non-Washington long-term losses, less exempt and non-Washington long-term gains), .040 rates and no carryover of a
 *   negative amount, .050 exemptions, .060 deductions (one standard deduction for spouses or domestic partners, joint or
 *   separate), .070 family-owned small business, .080 charitable donations, .100 allocation and the other-jurisdiction
 *   credit.
 * - dor.wa.gov "Income tax" page: the 9.9% tax on adjusted gross income over $1 million (SB 6346) starts January 1, 2028;
 *   outside the supported years.
 *
 * Not figured: part-year allocation by domicile at the time of sale (WP-M1), nonresidents' gains on tangible property in
 * Washington (WP-M2), section 1256 contracts, penalties and interest, and the Working Families Tax Credit (a sales-tax
 * refund by separate application; a note points to it).
 */
import type { FilingStatus, TaxYear } from '../types.js';
import type { StateComputation, StateContext, StateCredit, StateLine, StateModule, StatePanelDef, StatePayment, StateYearRulesBase } from './types.js';
import { num, panelRows, paymentsFromPanel, paymentsPanel, pos, r2, stateWithholding } from './common.js';

const DOR = 'https://dor.wa.gov';
const CG_PAGE = `${DOR}/taxes-rates/other-taxes/capital-gains-tax`;
const TABLE = `${DOR}/taxes-rates/other-taxes/capital-gains-tax/do-you-owe-capital-gains-tax`;
const TIERS = `${DOR}/forms-publications/publications-subject/special-notices/new-tiered-rates-washingtons-capital-gains-tax`;
const RCW = 'https://app.leg.wa.gov/RCW/default.aspx?cite=82.87&full=true';

export type WaStatus = 'individual' | 'joint' | 'separate';

export interface WaYearRules extends StateYearRulesBase {
  /** RCW 82.87.060(1): one standard deduction per individual, or per couple whether they file jointly or separately. */
  standardDeduction: number;
  /** RCW 82.87.080: donations to qualified Washington organizations above `threshold`, up to `max`. */
  charitable: { threshold: number; max: number };
  /** RCW 82.87.070(2)(d)(iii): worldwide gross revenue limit of a qualified family-owned small business. */
  qfosbRevenueLimit: number;
  /** RCW 82.87.040(1)(b): the additional 2.9% on Washington capital gains over $1,000,000 (from 2025). */
  additional: { rate: number; over: number } | null;
}

const BASE_RATE = 0.07; // RCW 82.87.040(1)(a)

export const WA_RULES: Partial<Record<TaxYear, WaYearRules>> = {
  2024: {
    sources: [TABLE, CG_PAGE, RCW],
    standardDeduction: 270000,
    charitable: { threshold: 270000, max: 108000 },
    qfosbRevenueLimit: 10790000,
    additional: null,
  },
  2025: {
    sources: [TABLE, TIERS, CG_PAGE, RCW],
    standardDeduction: 278000,
    charitable: { threshold: 278000, max: 111000 },
    qfosbRevenueLimit: 11095000,
    additional: { rate: 0.029, over: 1000000 },
  },
  2026: {
    sources: [TABLE, TIERS, CG_PAGE, RCW],
    standardDeduction: 290000,
    charitable: { threshold: 290000, max: 116000 },
    qfosbRevenueLimit: 11578000,
    additional: { rate: 0.029, over: 1000000 },
  },
};

/** The capital gains return's filing status: individual, or spouses / domestic partners filing jointly or separately. */
export function waFilingStatus(status: FilingStatus): WaStatus {
  if (status === 'married_joint') return 'joint';
  if (status === 'married_separate') return 'separate';
  return 'individual';
}

/** RCW 82.87.040: 7% of Washington capital gains, plus (from 2025) 2.9% of the part over $1,000,000. */
export function waCapitalGainsTax(washingtonCapitalGains: number, rules: WaYearRules): { base: number; additional: number; total: number } {
  const g = Math.max(0, washingtonCapitalGains);
  const base = r2(g * BASE_RATE);
  const additional = rules.additional ? r2(Math.max(0, g - rules.additional.over) * rules.additional.rate) : 0;
  return { base, additional, total: r2(base + additional) };
}

/** RCW 82.87.080: donations to qualified Washington organizations over the threshold, up to the maximum. */
export function waCharitableDeduction(donations: number, rules: WaYearRules): number {
  return Math.min(rules.charitable.max, Math.max(0, r2(donations - rules.charitable.threshold)));
}

const STATUS_LABEL: Record<WaStatus, string> = { individual: 'Individual', joint: 'Spouses / domestic partners filing jointly', separate: 'Spouses / domestic partners filing separately' };

const EXEMPT_KINDS: [string, string][] = [
  ['real_estate', 'Real estate (RCW 82.87.050(1))'],
  ['entity_real_estate', 'Interest in a privately held entity, part attributable to its real estate (.050(2))'],
  ['depreciable', 'Depreciable business property or section 179 property (.050(6))'],
  ['condemnation', 'Condemnation or threat of condemnation (.050(4))'],
  ['livestock', 'Cattle, horses or breeding livestock of a farmer or rancher (.050(5))'],
  ['timber', 'Timber, timberland, timber REIT gains (.050(7))'],
  ['fishing', 'Commercial fishing privileges (.050(8))'],
  ['auto_goodwill', 'Goodwill from the sale of a licensed auto dealership (.050(9))'],
  ['retirement', 'Assets held in a 401(k), 403(b), 457(b), IRA, Roth IRA or similar plan (.050(3))'],
  ['not_allocated', 'Not allocated to Washington (intangibles sold while not domiciled in WA; tangible property outside WA) (.100)'],
  ['carryover_excluded', 'Long-term loss carryover from before 2022, or from exempt or non-Washington sales (.020(1)(c)-(e))'],
];

function computeWa(ctx: StateContext, rules: WaYearRules): StateComputation {
  const fed = ctx.federal;
  const input = ctx.input;
  const status = waFilingStatus(input.filingStatus);
  const lines: Record<string, number> = {};
  const notes: string[] = [];

  // ---- Federal net long-term capital gain (Schedule D line 15).
  const sd = fed.scheduleD?.lines || {};
  lines['A'] = r2(num(sd['15']));

  // ---- Adjusted capital gain (RCW 82.87.020(1)): add back long-term losses, subtract long-term gains, of exempt and
  // non-Washington sales. A row tied to a Form 8949 sale takes that sale's gain or loss; otherwise its amount.
  const rows8949 = fed.scheduleD?.form8949 || [];
  const rows = panelRows(ctx, 'wa-exempt-sales');
  let addBack = 0;
  let subtract = 0;
  rows.forEach(r => {
    const sale = r.saleId !== undefined && r.saleId !== '' ? rows8949.find(s => String(s.id) === String(r.saleId) && s.term === 'long') : undefined;
    if (String(r.kind) === 'carryover_excluded') { addBack += pos(r.amount); return; }
    const gain = sale ? sale.gain : num(r.amount);
    if (gain < 0) addBack += -gain; else subtract += gain;
  });
  lines['B-add'] = r2(addBack);
  lines['B-subtract'] = r2(subtract);
  lines['C'] = r2(lines['A'] + lines['B-add'] - lines['B-subtract']);

  // ---- Deductions (RCW 82.87.060). One standard deduction for spouses or domestic partners, joint or separate.
  const d = panelRows(ctx, 'wa-deductions')[0] || {};
  let std = rules.standardDeduction;
  if (status === 'separate') {
    const claimed = d.standardShare !== undefined && d.standardShare !== '' ? pos(d.standardShare) : rules.standardDeduction / 2;
    std = Math.min(rules.standardDeduction, claimed);
    notes.push(`Spouses and domestic partners share one standard deduction ($${rules.standardDeduction.toLocaleString('en-US')}) even on separate returns (RCW 82.87.060(1)); this return claims $${std.toLocaleString('en-US')}${d.standardShare === undefined || d.standardShare === '' ? ', half, until you enter the part you claim' : ''}.`);
  }
  const positive = Math.max(0, lines['C']);
  lines['D-standard'] = Math.min(std, positive);
  // Qualified family-owned small business (RCW 82.87.070): the gain from selling substantially all of it.
  const q = panelRows(ctx, 'wa-qfosb');
  let qfosb = 0;
  q.forEach(r => {
    if (!r.qualifies) return;
    if (pos(r.revenue) > rules.qfosbRevenueLimit) { notes.push(`Family-owned small business deduction: worldwide gross revenue over $${rules.qfosbRevenueLimit.toLocaleString('en-US')} in the 12 months before the sale; not deductible.`); return; }
    qfosb += pos(r.gain);
  });
  lines['D-qfosb'] = Math.min(r2(qfosb), Math.max(0, positive - lines['D-standard']));
  // Charitable donations to qualified organizations principally directed and managed in Washington (RCW 82.87.080).
  lines['D-donations'] = r2(pos(d.washingtonDonations));
  lines['D-charitable'] = Math.min(waCharitableDeduction(lines['D-donations'], rules), Math.max(0, positive - lines['D-standard'] - lines['D-qfosb']));
  lines['D-other'] = Math.min(r2(pos(d.otherDeductions)), Math.max(0, positive - lines['D-standard'] - lines['D-qfosb'] - lines['D-charitable']));
  lines['D'] = r2(lines['D-standard'] + lines['D-qfosb'] + lines['D-charitable'] + lines['D-other']);
  // Washington capital gains after deductions; a negative amount owes nothing and is not carried over (.040(3)).
  lines['E'] = Math.max(0, r2(lines['C'] - lines['D']));

  // ---- Tax (RCW 82.87.040).
  const tax = waCapitalGainsTax(lines['E'], rules);
  lines['F-7pct'] = tax.base;
  lines['F-additional'] = tax.additional;
  lines['F'] = tax.total;

  // ---- Credits (nonrefundable). Tax paid to another taxing jurisdiction on gains included here (.100(2)): the lesser
  // of the tax paid there and the Washington tax derived from those gains (their share of Washington capital gains
  // before deductions). B&O tax on the same sale (2022-2024 B&O credit; from 2025 a capital gains tax credit).
  const other = panelRows(ctx, 'wa-credits-other');
  let otherCredit = 0;
  other.forEach(r => {
    const share = positive > 0 ? Math.min(1, pos(r.gain) / positive) : 0;
    otherCredit += Math.min(pos(r.taxPaid), r2(tax.total * share));
  });
  lines['G-other'] = r2(otherCredit);
  lines['G-bo'] = r2(pos(d.boTaxCredit));
  lines['H'] = Math.max(0, r2(lines['F'] - lines['G-other'] - lines['G-bo']));

  // ---- Payments: estimated / prepayments (allowed from tax year 2026 up to six months early), extension payment.
  const paid = paymentsFromPanel(ctx, { estimated: 'payments', priorYearOverpayment: 'payments', extension: 'payments' });
  const wh = stateWithholding(ctx);
  if (wh.amount > 0) notes.push('Washington has no income tax withholding; state tax shown on a W-2 or 1099 for Washington is not a payment toward the capital gains tax.');
  lines['payments'] = r2(paid.reduce((s, p) => s + p.amount, 0));

  // ---- Notes.
  if (lines['F'] > 0) notes.push('File the capital gains tax return electronically on My DOR with a copy of your federal return by the federal due date; an extension must be requested on My DOR by April 15 and does not extend the payment due date. Penalties apply if less than 80% of the tax is paid by the original due date.');
  else if (lines['A'] > 0) notes.push(`No Washington capital gains tax: long-term capital gains after exemptions are not more than the deductions. Only individuals who owe the tax (or made a payment or requested an extension) must file.`);
  if (lines['A'] > 0 && !rows.length && lines['A'] > rules.standardDeduction) notes.push('Gains on real estate, depreciable business property, retirement accounts and the other exempt assets, and gains not allocated to Washington, are not taxed: mark them in the Washington capital gains exemptions panel.');
  if (pos(fed.creditsCalc.eitc) > 0) notes.push('You may qualify for Washington\'s Working Families Tax Credit, a refund of sales tax paid by separate application at workingfamiliescredit.wa.gov (not part of this return; not figured here).');

  const credits: StateCredit[] = [
    { id: 'other_states', label: 'Credit for tax paid to another taxing jurisdiction on the same capital gains (RCW 82.87.100(2))', amount: lines['G-other'], refundable: false },
    { id: 'bo_tax', label: rules.additional ? 'Credit equal to B&O tax paid on the same sale' : 'B&O tax credit for B&O tax due on the same sale', amount: lines['G-bo'], refundable: false },
  ].filter(c => c.amount > 0);
  const payments: StatePayment[] = paid.map(p => ({ ...p, line: undefined, label: p.id === 'estimated' ? 'Estimated payments and prepayments' : p.label }));

  const step = (line: string, label: string): StateLine => ({ line: '', label, amount: lines[line] || 0 });
  const steps: StateLine[] = [
    step('A', 'Federal net long-term capital gain (Schedule D line 15)'), step('B-add', 'Plus long-term losses from exempt or non-Washington sales'),
    step('B-subtract', 'Less long-term gains from exempt or non-Washington sales'), step('C', 'Adjusted capital gain'),
    step('D-standard', 'Standard deduction'), step('D-qfosb', 'Family-owned small business deduction'), step('D-charitable', 'Charitable donation deduction'),
    step('D-other', 'Other deductions'), step('E', 'Washington capital gains (taxable income)'), step('F-7pct', 'Tax at 7%'),
    step('F-additional', 'Additional 2.9% over $1,000,000'), step('F', 'Capital gains tax'), step('G-other', 'Credit for tax paid to other jurisdictions'),
    step('G-bo', 'B&O tax credit'), step('H', 'Tax after credits'), step('payments', 'Payments'),
  ];

  return {
    filingStatus: status,
    filingStatusLabel: STATUS_LABEL[status],
    startingPoint: { label: 'Federal net long-term capital gain (Schedule D line 15)', amount: lines['A'] },
    stateIncome: lines['C'],
    deductions: lines['D'],
    exemptions: 0,
    taxableIncome: lines['E'],
    taxBeforeCredits: lines['F'],
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

/**
 * Nonresident: Washington taxes no wages or other income of a nonresident. A nonresident owes the capital gains tax only
 * on gains from tangible personal property located in Washington (RCW 82.87.100(1)(a)), which the app cannot identify:
 * not figured until WP-M2.
 */
function computeWaNonresident(ctx: StateContext, rules: WaYearRules): StateComputation {
  void rules;
  const paid = paymentsFromPanel(ctx, { estimated: 'payments', priorYearOverpayment: 'payments', extension: 'payments' });
  const notes = ['Washington does not tax a nonresident\'s wages or income. A nonresident owes the capital gains tax only on long-term gains from tangible personal property located in Washington (not figured here).'];
  return {
    filingStatus: 'nonresident', filingStatusLabel: 'Nonresident', startingPoint: { label: 'No Washington income tax', amount: 0 },
    stateIncome: 0, deductions: 0, exemptions: 0, taxableIncome: 0, taxBeforeCredits: 0, credits: [], otherTaxes: [], payments: paid,
    lines: {}, steps: [], notes,
  };
}

const PANELS: StatePanelDef[] = [
  {
    key: 'wa-exempt-sales', section: 'adjustments', title: 'Washington capital gains exemptions and allocation',
    officialTitle: 'Capital gains tax return • RCW 82.87.020, .050, .100',
    shortExplanation: 'Washington taxes long-term gains only. Mark each long-term sale that is exempt (real estate, depreciable business property, retirement-account assets, ...) or not allocated to Washington; its gain is taken out and its loss is added back. Give the Form 8949 sale number, or the amount of a gain (negative for a loss) reported elsewhere on Schedule D.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add sale',
    fields: [
      { key: 'kind', label: 'Why it is not taxed in Washington', kind: 'select', options: EXEMPT_KINDS },
      { key: 'saleId', label: 'Form 8949 sale (its number in the sales list), if it is one', kind: 'number' },
      { key: 'amount', label: 'Long-term gain (negative for a loss) if not a Form 8949 sale; carryover: the loss amount', kind: 'signed' },
    ],
  },
  {
    key: 'wa-deductions', section: 'itemized', title: 'Washington capital gains deductions and credits',
    officialTitle: 'Capital gains tax return • RCW 82.87.060, .080',
    shortExplanation: 'Charitable donations to organizations principally directed and managed in Washington are deductible above the year\'s threshold, up to the maximum. Spouses share one standard deduction even on separate returns. B&O tax paid on the same sale is a credit.',
    ratingKey: 'itemized-charity', size: 'lg',
    fields: [
      { key: 'washingtonDonations', label: 'Donations this year to qualified organizations principally directed and managed in Washington', kind: 'money' },
      { key: 'standardShare', label: 'Separate returns: part of the standard deduction you claim (the rest is your spouse\'s)', kind: 'money' },
      { key: 'otherDeductions', label: 'Amounts the state is prohibited from taxing (RCW 82.87.060(2))', kind: 'money' },
      { key: 'boTaxCredit', label: 'B&O tax paid on a sale also subject to the capital gains tax', kind: 'money' },
    ],
  },
  {
    key: 'wa-qfosb', section: 'adjustments', title: 'Washington family-owned small business deduction',
    officialTitle: 'Capital gains tax return • RCW 82.87.070',
    shortExplanation: 'The long-term gain from selling at least 90% of a qualified family-owned small business (held 5 years, material participation 5 of the last 10 years, worldwide gross revenue under the year\'s limit) is deductible.',
    ratingKey: 'income-1099-misc', size: 'lg', repeatable: true, addLabel: '+ Add business sale',
    fields: [
      { key: 'gain', label: 'Long-term gain from the sale included above', kind: 'money' },
      { key: 'revenue', label: 'Worldwide gross revenue in the 12 months before the sale', kind: 'money' },
      { key: 'qualifies', label: 'Held 5 years, family material participation 5 of 10 years, at least 90% sold', kind: 'check' },
    ],
  },
  {
    key: 'wa-credits-other', section: 'credits', title: 'Washington credit for tax paid to other jurisdictions',
    officialTitle: 'Capital gains tax return • RCW 82.87.100(2)',
    shortExplanation: 'Income or excise tax paid to another state, DC, a territory or a foreign country on capital gains from assets within that jurisdiction that are also in your Washington capital gains. Nonrefundable, no carryover.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: '+ Add jurisdiction',
    fields: [
      { key: 'gain', label: 'Long-term gain taxed there and included in Washington capital gains', kind: 'money' },
      { key: 'taxPaid', label: 'Tax paid to that jurisdiction on that gain', kind: 'money' },
    ],
  },
  {
    ...paymentsPanel('WA'),
    title: 'Washington capital gains tax payments',
    officialTitle: 'Capital gains tax estimated payments, prepayments (from 2026), extension payment',
  },
];

export const WA: StateModule<WaYearRules> = {
  code: 'WA',
  name: 'Washington',
  forms: { resident: 'Capital Gains Tax Return', nonresident: 'Capital Gains Tax Return (nonresident)' },
  years: WA_RULES,
  computeResident: computeWa,
  computeNonresident: computeWaNonresident,
  // Washington taxes no wages: no reciprocal agreements.
  reciprocalWith: [],
  // No tax on wages: the return is labelled with the one tax it figures, not as an income tax return.
  noWageTax: 'Capital gains excise tax',
  panels: PANELS,
};
