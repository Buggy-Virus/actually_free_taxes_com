/**
 * Local module, Oregon (WP-L3): the City of Portland Business License Tax and the Multnomah County Business Income Tax of
 * an individual (regime OR.portland_business, Form SP "Business Tax Return for Individuals", filed with the Portland
 * Revenue Division).
 *
 * Sources, read 2026-12-04 (portland.gov/revenue):
 *  - Form SP-2025 (Rev. 01/21/2026) and its instructions (/revenue/sp2025instructions); SP-2024 instructions
 *    (/revenue/documents/instructions-form-sp-2024/download). Part I: line 3 the county and line 6 the city
 *    apportionment, sales in the jurisdiction over total sales, 6 decimals, at most 1. Part II: line 7 Schedule C, line 8
 *    Schedule F, line 9 less the deductible self-employment tax, retirement and health insurance deductions (Schedule 1
 *    lines 15-17) and business-related Oregon modifications, line 10 business gains and other business income, line 11
 *    Schedule E line 26 (not K-1 items), line 12 taxes on income added back, line 13 the sum. County: line 16 the owner's
 *    compensation deduction, up to 75% of line 15 but not more than $154,000 (2024) / $158,500 (2025) per owner, none on
 *    a loss, one per joint return unless both spouses own or work the business; line 18 = line 17 x line 3; line 21 the
 *    NOL (at most 75% of line 20); line 23 = line 22 x 2%, minimum $100. City: the same with $156,000 / $160,500 and
 *    2.6%, minimum $100. Gross receipts exemption: under $50,000 (city) and $100,000 (county) of gross receipts from all
 *    business (Schedule C lines 3 and 6, Schedule F, business gains, Schedule E lines 23a-23b).
 *  - Business tax page (/revenue/business-tax): rates 2.6% and 2%; the city exemption threshold is $75,000 for tax
 *    years beginning in 2026 ($100,000 from 2027); the county's $100,000. No SP-2026 is published: 2026 carries the
 *    2025 form, caps and county threshold, with the city's 2026 threshold, and the return says so.
 *
 * What is typed (panel 'or-portland-business'): that the business works in Portland or Multnomah County, the sales in
 * each and in total (default: all of it in both), whether rentals are included, other business income, modifications,
 * the number of owners for the deduction, an NOL, prepayments. Schedule C, Schedule F (line 8) and the gains and losses
 * on business property (line 10) are read from the federal return.
 *
 * Farms and property sales, read 2026-12-26: Portland City Code 7.02.400 G (H in the SP instructions) and Multnomah County
 * Code 12.400(H) exempt a "person whose only business transactions are exclusively limited to" raising and selling the
 * person's own crops and livestock, unless the person processes the products or handles products raised by others; a farm
 * beside any other business is taxed. MCC 12.610(H) / 12.611(G): gain or loss on property "must be included as ordinary
 * gain or loss", so the whole Form 4797 gain counts. Sales of a farm count in the total (lines 2 and 5) but not in Portland
 * or the county (lines 1 and 4) unless the filer types those sales.
 *
 * Not figured: the Downtown Business Incentive credit, the heavy vehicle use tax and the residential rental
 * registration fee.
 */
import type { TaxYear } from '../types.js';
import { num, pos } from '../state-rules/common.js';
import type { StateLine, StatePanelDef } from '../state-rules/types.js';
import { addsFarmAndPropertyGains, farmAndGainsInTypedAmountField, farmGrossIncome, farmNetProfit, propertyGain, typedAmountUsedNote, unlinkedSaleNotes } from './farm-and-property-income.js';
import { MULTNOMAH_LOCALITIES } from './or-portland-area.js';
import { PORTLAND_LOCALITIES } from './or-arts-tax.js';
import type { LocalApplies, LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const SP_2025 = 'https://www.portland.gov/revenue/sp2025instructions';
const SP_2024 = 'https://www.portland.gov/revenue/documents/instructions-form-sp-2024/download';
const BUSINESS_TAX_PAGE = 'https://www.portland.gov/revenue/business-tax';

interface JurisdictionRule { rate: number; minimumTax: number; ownerCompensationCap: number; grossReceiptsExemption: number }
interface BusinessTaxYearRules extends LocalYearRulesBase { county: JurisdictionRule; city: JurisdictionRule }
const BUSINESS_TAX_YEARS: Partial<Record<TaxYear, BusinessTaxYearRules>> = {
  2024: { sources: [SP_2024, BUSINESS_TAX_PAGE], county: { rate: 0.02, minimumTax: 100, ownerCompensationCap: 154000, grossReceiptsExemption: 100000 }, city: { rate: 0.026, minimumTax: 100, ownerCompensationCap: 156000, grossReceiptsExemption: 50000 } },
  2025: { sources: [SP_2025, BUSINESS_TAX_PAGE], county: { rate: 0.02, minimumTax: 100, ownerCompensationCap: 158500, grossReceiptsExemption: 100000 }, city: { rate: 0.026, minimumTax: 100, ownerCompensationCap: 160500, grossReceiptsExemption: 50000 } },
  2026: { sources: [SP_2025, BUSINESS_TAX_PAGE], county: { rate: 0.02, minimumTax: 100, ownerCompensationCap: 158500, grossReceiptsExemption: 100000 }, city: { rate: 0.026, minimumTax: 100, ownerCompensationCap: 160500, grossReceiptsExemption: 75000 }, carriedFrom: 2025 },
};

type PanelRow = Record<string, unknown>;
const panelRow = (ctx: LocalContext): PanelRow | undefined => (ctx.panels.find(p => p.itemKey === 'or-portland-business')?.rows || [])[0];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const yes = (v: unknown): boolean => /^(y|yes|true|1|x)$/i.test(String(v ?? '').trim());
const no = (v: unknown): boolean => /^(n|no|none|false|0)$/i.test(String(v ?? '').trim());
const whole = (n: number): number => Math.round(n);
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const ratio = (part: number, total: number): number => total > 0 ? Math.min(1, Math.round(part / total * 1e6) / 1e6) : 0;

function scheduleCTotals(ctx: LocalContext): { net: number; grossReceipts: number } {
  const list = (ctx.federal.scheduleC || []).filter(b => !b.statutoryEmployee);
  return {
    net: list.reduce((s, b) => s + num(b.netProfit), 0),
    grossReceipts: list.reduce((s, b) => s + Math.max(0, num(b.lines['3'])) + Math.max(0, num(b.lines['6'])), 0),
  };
}

function appliesTo(ctx: LocalContext): LocalApplies {
  const sr = ctx.stateReturn;
  if (!sr || sr.supported === false || sr.engine !== 'module') return false;
  if (!(BUSINESS_TAX_YEARS as Record<number, BusinessTaxYearRules | undefined>)[ctx.year]) return false;
  const row = panelRow(ctx);
  if (row) return !no(row.doesBusinessThere);
  // A Portland or Multnomah County resident with a Schedule C business: say the business taxes may apply.
  const local = ctx.residence.periods.some(p => p.locality && (PORTLAND_LOCALITIES.includes(p.locality) || MULTNOMAH_LOCALITIES.includes(p.locality)));
  if (local && (ctx.federal.scheduleC || []).some(b => !b.statutoryEmployee && num(b.netProfit) !== 0)) {
    return { notFigured: 'You have a Schedule C business and live in Portland or Multnomah County: if the business works there (a home office counts), you file Form SP for the Portland Business License Tax and the Multnomah County Business Income Tax, even when exempt. Answer under "Portland / Multnomah County business taxes" to figure it ("no" if the business does not work there).', residentStatus: 'resident' };
  }
  return false;
}

function compute(ctx: LocalContext): LocalComputation {
  const rules = (BUSINESS_TAX_YEARS as Record<number, BusinessTaxYearRules>)[ctx.year];
  const row = panelRow(ctx) || {};
  const fed = ctx.federal;
  const L: Record<string, number> = {};
  const notes: string[] = [];
  const sc = scheduleCTotals(ctx);
  const includeRentals = yes(row.includeRentals);
  const rentals = includeRentals ? num(fed.scheduleECalc?.allowableNet) : 0;
  const rentalReceipts = includeRentals ? (entered(row.rentalGrossReceipts) ? pos(row.rentalGrossReceipts) : pos(fed.scheduleECalc?.grossRents)) : 0;
  // Line 8 (Schedule F) and the property gains of line 10. A person whose only business is farming is exempt.
  const typedOtherIncome = num(row.otherBusinessIncome);
  const hasOtherBusiness = (fed.scheduleC || []).some(b => !b.statutoryEmployee) || includeRentals || typedOtherIncome !== 0;
  const hasFarm = farmNetProfit(ctx) !== 0 || farmGrossIncome(ctx) > 0;
  const isFarmOnlyExempt = hasFarm && !hasOtherBusiness && !yes(row.farmProcessesProducts);
  const addsFederalAmounts = addsFarmAndPropertyGains(typedOtherIncome, row.farmAndGainsInTypedAmount);
  const farmProfit = addsFederalAmounts ? farmNetProfit(ctx) : 0;
  const farmReceipts = addsFederalAmounts ? farmGrossIncome(ctx) : 0;
  const activities: ('business' | 'farm' | 'rental')[] = includeRentals ? ['business', 'farm', 'rental'] : ['business', 'farm'];
  const gains = activities.map(activity => propertyGain(ctx, activity));
  const wholeGain = gains.reduce((sum, g) => sum + g.wholeGain, 0);
  const propertyGains = addsFederalAmounts ? wholeGain : 0;
  const capitalGainReceipts = addsFederalAmounts ? Math.max(0, gains.reduce((sum, g) => sum + g.capital, 0)) : 0;
  // Gross receipts for the exemptions, as the SP instructions add them: Schedule C lines 3 and 6, Schedule F, capital gains.
  const gross = entered(row.totalSales) ? pos(row.totalSales) : sc.grossReceipts + rentalReceipts + farmReceipts + capitalGainReceipts;
  const salesTakenAsLocal = Math.max(0, gross - farmReceipts);

  // Part I: apportionment.
  L['1'] = whole(entered(row.countySales) ? pos(row.countySales) : salesTakenAsLocal);
  L['2'] = whole(gross);
  L['3-x1000000'] = Math.round(ratio(L['1'], L['2']) * 1e6);
  L['4'] = whole(entered(row.citySales) ? pos(row.citySales) : salesTakenAsLocal);
  L['5'] = L['2'];
  L['6-x1000000'] = Math.round(ratio(L['4'], L['5']) * 1e6);
  // Part II: net income.
  L['7'] = whole(sc.net);
  L['8'] = whole(farmProfit);
  L['9'] = -whole(num(fed.otherTaxesCalc.halfSelfEmploymentTaxDeduction)) + whole(num(row.otherAdjustments));
  L['10'] = whole(typedOtherIncome + propertyGains);
  L['11'] = whole(rentals);
  L['12'] = whole(pos(row.incomeTaxAddBack));
  L['13'] = L['7'] + L['8'] + L['9'] + L['10'] + L['11'] + L['12'];
  const owners = Math.max(1, Math.min(2, Math.round(num(row.owners) || 1)));

  const part = (base: number, mods: number, pctTimesMillion: number, j: JurisdictionRule, first: number) => {
    const n = (k: number) => String(first + k);
    L[n(0)] = whole(mods);
    L[n(1)] = base + L[n(0)];
    L[n(2)] = L[n(1)] > 0 ? -whole(Math.min(L[n(1)] * 0.75, j.ownerCompensationCap * owners)) : 0;
    L[n(3)] = L[n(1)] + L[n(2)];
    L[n(4)] = whole(L[n(3)] * pctTimesMillion / 1e6);
    L[n(5)] = 0;
    L[n(6)] = L[n(4)] + L[n(5)];
    L[n(7)] = -Math.min(whole(pos(row.netOperatingLoss)), Math.max(0, whole(L[n(6)] * 0.75)));
    L[n(8)] = Math.max(0, L[n(6)] + L[n(7)]);
    const exempt = isFarmOnlyExempt || gross < j.grossReceiptsExemption;
    L[n(9)] = exempt ? 0 : Math.max(j.minimumTax, whole(L[n(8)] * j.rate));
    return exempt;
  };
  // A jurisdiction with no sales in it (apportionment 0) owes nothing and claims no exemption.
  const countyExempt = L['3-x1000000'] > 0 ? part(L['13'], num(row.countyModifications), L['3-x1000000'], rules.county, 14) : false;
  if (!(L['3-x1000000'] > 0)) L['23'] = 0;
  const cityExempt = L['6-x1000000'] > 0 ? part(L['13'], num(row.cityModifications), L['6-x1000000'], rules.city, 24) : false;
  if (!(L['6-x1000000'] > 0)) L['33'] = 0;
  L['37'] = L['33'];
  L['38'] = L['23'] + L['37'];
  L['42'] = -whole(pos(row.prepayments));
  const balance = L['38'] + L['42'];
  L['43'] = Math.max(0, -balance);
  L['45'] = Math.max(0, balance);

  const steps: StateLine[] = [];
  const step = (line: string, label: string) => { if (L[line] !== undefined) steps.push({ line, label, amount: L[line] }); };
  step('13', 'Adjusted net income (Schedules C and F, less deductible SE tax, plus other business income)');
  step('16', `County owner's compensation deduction (75%, at most ${money(rules.county.ownerCompensationCap)} per owner)`);
  step('22', 'Multnomah County income subject to tax');
  step('23', countyExempt ? 'Multnomah County Business Income Tax: exempt' : 'Multnomah County Business Income Tax (2%, minimum $100)');
  step('26', `City owner's compensation deduction (75%, at most ${money(rules.city.ownerCompensationCap)} per owner)`);
  step('32', 'City of Portland income subject to tax');
  step('33', cityExempt ? 'Portland Business License Tax: exempt' : 'Portland Business License Tax (2.6%, minimum $100)');
  step('38', 'Total business taxes');

  notes.push('Portland Business License Tax and Multnomah County Business Income Tax: Form SP, filed with the City of Portland Revenue Division (pro.portland.gov) by April 15, even when exempt (an exempt business files to claim the exemption).');
  if (isFarmOnlyExempt) notes.push('Your only business is raising and selling your own crops or livestock: you are exempt from both taxes (Portland City Code 7.02.400, Multnomah County Code 12.400; exemption code "Farm/Ag only" on Form SP). The exemption is lost if you process the products or handle products raised by others: answer that question if so.');
  else if (countyExempt || cityExempt) notes.push(`Gross receipts from all business: ${money(gross)}. Exempt under ${money(rules.city.grossReceiptsExemption)} (city) and ${money(rules.county.grossReceiptsExemption)} (county): ${[cityExempt ? 'City of Portland' : '', countyExempt ? 'Multnomah County' : ''].filter(Boolean).join(' and ')}.`);
  if (!entered(row.countySales) || !entered(row.citySales)) notes.push(`Apportionment: all sales are taken as made in Multnomah County and in Portland${farmReceipts ? `, except the farm's (${money(farmReceipts)}), which are taken as made elsewhere` : ''}. Enter the sales in each if ${farmReceipts ? 'that is not so' : 'the business also works elsewhere'}.`);
  if (propertyGains) notes.push(`Line 10 has the gains and losses on business property from Form 4797 (${money(propertyGains)}), the part taxed federally as capital gain included.`);
  if (!addsFederalAmounts && row.farmAndGainsInTypedAmount !== 'yes' && (farmNetProfit(ctx) || wholeGain)) notes.push(typedAmountUsedNote(typedOtherIncome, whole(farmNetProfit(ctx) + wholeGain)));
  notes.push(...unlinkedSaleNotes(ctx));
  if (includeRentals) notes.push('Line 11 is the whole of Schedule E line 26 (rentals and royalties, not K-1 items). Owners of nine or fewer residential units with no other business are exempt from the county tax; Portland rentals also owe the residential rental registration fee (Schedule R), not figured.');
  notes.push('Not figured: installment interest and gains (enter them as other business income), the Downtown Business Incentive credit, the heavy vehicle use tax, the residential rental registration fee, and penalties and quarterly underpayment interest. Quarterly estimated payments are required when the tax is over $1,000.');
  if (rules.carriedFrom) notes.push(`Form SP-${ctx.year} is not published yet: the ${rules.carriedFrom} form and owner's compensation caps are used, with the city's ${money(rules.city.grossReceiptsExemption)} exemption threshold for ${ctx.year} from the business tax page.`);

  return {
    locality: '',
    localityName: 'City of Portland and Multnomah County',
    residentStatus: 'resident',
    formName: 'Form SP (Business Tax Return for Individuals)',
    base: { label: 'Adjusted net income (line 13)', amount: L['13'] },
    taxBeforeCredits: L['38'],
    credits: [],
    otherTaxes: [],
    payments: L['42'] ? [{ id: 'prepayments', line: '42', label: 'Quarterly estimated payments and other prepayments', amount: -L['42'] }] : [],
    lines: L,
    steps,
    notes,
  };
}

export const OR_PORTLAND_BUSINESS: LocalModule<BusinessTaxYearRules> = {
  regime: 'OR.portland_business',
  id: 'OR-portland_business',
  state: 'OR',
  name: 'Portland Business License Tax and Multnomah County Business Income Tax',
  form: 'Form SP',
  filedWith: 'own_return',
  localities: [],
  years: BUSINESS_TAX_YEARS,
  applies: appliesTo,
  compute,
  panels: [{
    key: 'or-portland-business', section: 'credits', title: 'Portland / Multnomah County business taxes (Form SP)',
    officialTitle: 'Form SP, Business Tax Return for Individuals',
    shortExplanation: 'For a sole proprietor (Schedule C or F), and rentals if you include them, doing business in Portland or Multnomah County. Leave the sales blank if all your business is there. Enter 2 owners only if both spouses own or work the business. Answer "no" to the first field if your business does not work there.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'doesBusinessThere', label: 'Does the business work in Portland or Multnomah County? (yes / no)', kind: 'text' },
      { key: 'countySales', label: 'Sales in Multnomah County (line 1)', kind: 'number' },
      { key: 'citySales', label: 'Sales in the City of Portland (line 4)', kind: 'number' },
      { key: 'totalSales', label: 'Total gross receipts everywhere (line 2; blank = Schedule C lines 3 and 6, Schedule F line 9 and capital gains on business property)', kind: 'number' },
      { key: 'includeRentals', label: 'Include Schedule E rentals (yes / no)', kind: 'text' },
      { key: 'rentalGrossReceipts', label: 'Rental gross receipts (Schedule E lines 23a and 23b; blank = the rents on Schedule E)', kind: 'number' },
      { key: 'otherBusinessIncome', label: 'Other business income: installment gains and interest (line 10)', kind: 'number' },
      farmAndGainsInTypedAmountField('other business income above'),
      { key: 'farmProcessesProducts', label: 'Farm (Schedule F): do you process its products, or handle products raised by others? (yes / no)', kind: 'text' },
      { key: 'otherAdjustments', label: 'Other line 9 amounts: SE retirement and health insurance (negative), Oregon business modifications', kind: 'number' },
      { key: 'incomeTaxAddBack', label: 'Taxes on income deducted on Schedule C (line 12)', kind: 'number' },
      { key: 'countyModifications', label: 'Multnomah County modifications (line 14)', kind: 'number' },
      { key: 'cityModifications', label: 'City of Portland modifications, e.g. broker income (line 24)', kind: 'number' },
      { key: 'owners', label: 'Owners for the owner\'s compensation deduction (1 or 2)', kind: 'number' },
      { key: 'netOperatingLoss', label: 'Net operating loss from prior Form SP returns', kind: 'number' },
      { key: 'prepayments', label: 'Quarterly estimated payments and other prepayments', kind: 'number' },
    ],
  }],
};
