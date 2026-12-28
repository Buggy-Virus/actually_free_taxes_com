/**
 * Missouri earnings taxes (WP-L3, regime MO.earnings) for tax years 2024, 2025 and 2026:
 * - City of St. Louis earnings tax on wages: Form E-1 (Individual Earnings Tax Return, balance due or a resident's
 *   overpayment), Form E-1R (a nonresident's refund for whole days worked outside the city) and Form E-1CR (a resident's
 *   credit for income tax paid to another state or political subdivision), one return per person ("Joint returns are
 *   not permitted"). Module `MO-st_louis`.
 * - City of St. Louis earnings tax on the net profit of a self-employed person: Form E-234, type E-2 (individual,
 *   Schedule C, 1099-NEC / 1099-MISC). Module `MO-st_louis_profits`.
 * - Kansas City earnings tax: not figured (registry gap): every kcmo.gov page and form (RD-109, RD-109NR, RD-110) answered
 *   HTTP 403 to every fetch on 2026-12-04, so its box 19 amounts stay a passthrough (`MO-kansas_city`), shown as the
 *   tax and the payment.
 *
 * Sources, read 2026-12-04 on stlouis-mo.gov (government/departments/collector/earnings-tax/):
 * - "Individual Earnings Tax Information" (individual-earnings-tax-info.cfm): the one percent earnings tax is collected
 *   from residents of the City of St. Louis regardless of where their employer is and from employees of businesses
 *   located or performing work in the city regardless of where they live; a permanent city address is taxed on 100% of
 *   earnings; people who move in or out during the year are liable only for wages earned while living or working in the
 *   city, by the non-residency deduction formula of Form E-1; any part of a day worked in the city is a day worked in
 *   the city; the taxpayer owes the tax whether or not the employer withheld it; nonresidents claim a refund on Form
 *   E-1R, with the days worked outside verified by the employer; no extensions.
 * - Form E-1 (documents/upload/E-1_2026.pdf): lines 1-13 and the non-residency deduction formula (standard work year 260
 *   days; whole days worked outside the city only; vacation, sick days and holidays are not days outside; a part-year
 *   resident may use the formula for wages earned outside the city).
 * - Form E-1R (documents/upload/E-1R_2026.pdf and E-1R-Form.pdf, Rev 06/24): lines 1-7, the same formula, refunds under
 *   $1.00 not issued.
 * - Form E-1CR (documents/upload/E-1CR_2026.pdf, Rev 02/16): lines 1-6.
 * - Form E-234 and its instruction sheet (documents/upload/E-234_2026.pdf, E-234-Instructions_2026.pdf): Sections A, B,
 *   C and C-1 (read again 2026-12-26 for farms and property sales: anyone who "conducts any type of business including
 *   self-employment, service or other activity"); a city resident's business is taxed on 100% of its net profit and cannot allocate; a nonresident business
 *   transacting business within and without the city allocates by Section B; a nonresident whose only place of business
 *   is the city cannot allocate; whole dollars; no tax under $1.00.
 * The forms carry no tax year ("calendar year") and the 1% rate has not changed, so the same rules serve 2024 to 2026.
 *
 * Who owes it: residence from the residency inputs (Missouri locality `ST_LOUIS`, the City of St. Louis, not St. Louis
 * County); work in the city from the panel "St. Louis earnings tax: W-2s for work in the city" (one row per W-2, with
 * the workdays and the whole days lived or worked outside the city). W-2 box 20 only says which box 19 amount is St.
 * Louis earnings tax: a name of St. Louis (not the county), or a blank box 20 on a W-2 of a city resident or a W-2 entered
 * as work in the city.
 *
 * E-1 lines, per person (keys `T-` for the taxpayer, `S-` for the spouse; totals without a prefix): W<n>-wages = box 1 of
 * the W-2 n (1 = first W-2), W<n>-deduction = its non-residency deduction (box 1 x days outside / workdays; for a
 * part-year resident's W-2 with no work row, box 1 x the share of the year not lived in the city), 2 = gross wages, 3 =
 * non-residency deduction, 4 = 2 - 3, 5 = 1% of 4, 6 = St. Louis earnings tax withheld, 7 = E-1CR credit (smaller of 1%
 * of the income taxed by the other state or subdivision and the tax paid there less the Missouri MO-CR credit for it,
 * not more than line 5), 8 = balance due, 13 = overpayment (E-1 line 13 for a resident, E-1R line 7 for a nonresident).
 * Amounts in cents.
 * E-234 lines, per person: 7 = net profit of the person's Schedule C businesses (statutory employees excluded) and
 * farms (Schedule F), with the whole gain or loss on their property (line 4, Other Income or Loss; instructions 8.B:
 * "Capital gains are taxable in full and capital losses are deductible in full where property sold constitutes a
 * business asset"); a nonresident's farm counts only when the panel says it is in the city. 8a =
 * allocation percent (nonresidents, entered; blank = 100), 9 = taxable net profit (a resident: 100%; a part-year
 * resident: the resident share by days plus the allocated nonresident share), 10 = 1% of line 9 (whole dollars, 0 under
 * $1), 11 = payroll expense tax credit (Section C-1: the lesser of 20% of the P-10 tax paid and 25% of line 10, entered
 * P-10 amount), 12, 13 = prepayments (entered), 17 amount due, 18 overpaid.
 *
 * Not figured (registry gaps): penalty and interest; stock options not on the W-2; the payroll expense tax itself
 * (employer-only); partnership and corporation returns (types E-3, E-4); Kansas City.
 */
import { businessNetProfits } from '../state-rules/business-profit.js';
import type { PersonRole, TaxYear, W2Data } from '../types.js';
import { dollars, num, pos, r2 } from '../state-rules/common.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { farmNetProfit, propertyGain, unlinkedSaleNotes } from './farm-and-property-income.js';
import { passthroughModule } from './passthrough.js';
import { daysIn, unanswered } from './residence.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';

const STL = 'https://www.stlouis-mo.gov/government/departments/collector/earnings-tax';
const SOURCES = [`${STL}/individual-earnings-tax-info.cfm`, `${STL}/documents/upload/E-1_2026.pdf`, `${STL}/documents/upload/E-1R_2026.pdf`, `${STL}/documents/upload/E-1CR_2026.pdf`];
const PROFIT_SOURCES = [`${STL}/documents/upload/E-234_2026.pdf`, `${STL}/documents/upload/E-234-Instructions_2026.pdf`];

interface StLouisYearRules extends LocalYearRulesBase {
  /** Earnings tax rate (E-1 line 5, E-234 line 10). */
  rate: number;
  /** Standard work year of the non-residency deduction formula. */
  standardWorkdays: number;
}

// The forms are not dated by tax year; the 1% rate and the formula apply to every supported year.
const ST_LOUIS_YEARS: Partial<Record<TaxYear, StLouisYearRules>> = {
  2024: { sources: SOURCES, rate: 0.01, standardWorkdays: 260 },
  2025: { sources: SOURCES, rate: 0.01, standardWorkdays: 260 },
  2026: { sources: SOURCES, rate: 0.01, standardWorkdays: 260 },
};
const ST_LOUIS_PROFIT_YEARS: Partial<Record<TaxYear, StLouisYearRules>> = {
  2024: { sources: PROFIT_SOURCES, rate: 0.01, standardWorkdays: 260 },
  2025: { sources: PROFIT_SOURCES, rate: 0.01, standardWorkdays: 260 },
  2026: { sources: PROFIT_SOURCES, rate: 0.01, standardWorkdays: 260 },
};

export const ST_LOUIS_CITY = 'ST_LOUIS';
export const KANSAS_CITY = 'KANSAS_CITY';

/** Missouri localities of residence: the two cities with an earnings tax. */
export const MO_EARNINGS_LOCALITIES: LocalityDef[] = [
  { code: KANSAS_CITY, name: 'Kansas City', aliases: ['KCMO', 'Kansas City MO', 'Kansas City, Missouri'] },
  { code: ST_LOUIS_CITY, name: 'City of St. Louis (not St. Louis County)', aliases: ['St. Louis', 'Saint Louis', 'St Louis', 'St. Louis City', 'STL'] },
];

type PanelRow = Record<string, unknown>;
const panelRows = (ctx: LocalContext, key: string): PanelRow[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const isEntered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const personOf = (w: { owner?: PersonRole }): PersonRole => (w.owner === 'spouse' ? 'spouse' : 'taxpayer');
const prefixOf = (who: PersonRole): string => (who === 'spouse' ? 'S' : 'T');
const nameOf = (who: PersonRole): string => (who === 'spouse' ? 'Spouse' : 'You');
const money = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The "work in the city" row of a W-2 (1 = the first W-2), if the user entered one. */
const workRowOf = (ctx: LocalContext, w2Index: number): PanelRow | undefined =>
  panelRows(ctx, 'mo-st-louis-work').find(r => Number(r.w2) === w2Index + 1);

/** True when box 20 names the City of St. Louis (not St. Louis County, which has no earnings tax). */
export function namesStLouis(localityName: string): boolean {
  const name = String(localityName || '').toUpperCase();
  return /\b(ST\.?|SAINT)\s*LOUIS\b|\bSTL\b/.test(name) && !/\bCOUNTY\b|\bCO\.?$/.test(name);
}

/** Days the filer lived in the City of St. Louis during the year. */
const stLouisResidentDays = (ctx: LocalContext): number => daysIn(ctx.residence, ST_LOUIS_CITY);

/**
 * True when a box 19 amount is St. Louis earnings tax: box 20 names the city, or box 20 is blank on a W-2 entered as work
 * in the city or of a city resident.
 */
export function isStLouisWithholding(ctx: LocalContext, d: StateDocument): boolean {
  if (namesStLouis(d.localityName)) return true;
  if (String(d.localityName || '').trim()) return false;
  if (d.kind !== 'W-2' || typeof d.ref !== 'number') return false;
  return !!workRowOf(ctx, d.ref) || stLouisResidentDays(ctx) > 0;
}

function stLouisWithheld(ctx: LocalContext, who?: PersonRole): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && isStLouisWithholding(ctx, d) && (!who || d.owner === who));
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

/** The share of a W-2's box 1 that is outside the tax (E-1 non-residency deduction), with how it was found. */
function outsideShareOf(ctx: LocalContext, rules: StLouisYearRules, index: number): { share: number; how: string } | null {
  const residentDays = stLouisResidentDays(ctx);
  const yearDays = ctx.residence.yearDays;
  const row = workRowOf(ctx, index);
  if (residentDays >= yearDays) return { share: 0, how: 'city resident all year: all wages are taxed' };
  if (row) {
    const workdays = pos(row.workdays) || rules.standardWorkdays;
    const outside = Math.min(workdays, pos(row.daysOutside));
    return { share: outside / workdays, how: `${outside} of ${workdays} workdays lived or worked outside the city` };
  }
  if (residentDays > 0) {
    // A part-year resident's W-2 for work outside the city: taxed for the time lived in the city (calendar days).
    return { share: 1 - residentDays / yearDays, how: `lived in the city ${residentDays} of ${yearDays} days` };
  }
  return null;
}

function peopleWithWages(ctx: LocalContext): PersonRole[] {
  const set = new Set<PersonRole>();
  (ctx.input.w2s || []).forEach(w => set.add(personOf(w)));
  const order: PersonRole[] = ['taxpayer', 'spouse'];
  return order.filter(p => set.has(p));
}

function computeStLouisWages(ctx: LocalContext, rules: StLouisYearRules): LocalComputation {
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const credits: StateCredit[] = [];
  const payments: StatePayment[] = [];
  const residentDays = stLouisResidentDays(ctx);
  const yearDays = ctx.residence.yearDays;
  const forms: string[] = [];
  const totals = { '2': 0, '3': 0, '4': 0, '5': 0, '6': 0, '7': 0, '8': 0, '13': 0 };
  peopleWithWages(ctx).forEach(who => {
    const p = prefixOf(who);
    const key = (line: string) => `${p}-${line}`;
    let gross = 0;
    let deduction = 0;
    (ctx.input.w2s || []).forEach((w: W2Data, index) => {
      if (personOf(w) !== who) return;
      const outside = outsideShareOf(ctx, rules, index);
      if (!outside) return;
      const wages = r2(pos(w.box1));
      if (wages <= 0) return;
      const n = index + 1;
      lines[key(`W${n}-wages`)] = wages;
      lines[key(`W${n}-deduction`)] = r2(wages * outside.share);
      gross += wages;
      deduction += lines[key(`W${n}-deduction`)];
      steps.push({ line: key(`W${n}`), label: `${nameOf(who)}: W-2 ${n} box 1 ${money(wages)}; non-residency deduction ${money(lines[key(`W${n}-deduction`)])} (${outside.how})`, amount: r2(wages - lines[key(`W${n}-deduction`)]) });
    });
    const withheld = stLouisWithheld(ctx, who);
    if (gross <= 0 && withheld.amount <= 0) return;
    lines[key('2')] = r2(gross);
    lines[key('3')] = r2(deduction);
    lines[key('4')] = r2(Math.max(0, gross - deduction));
    lines[key('5')] = r2(lines[key('4')] * rules.rate);
    lines[key('6')] = withheld.amount;
    // E-1CR: residents' credit for income tax paid to another state or political subdivision, one form per place.
    let credit = 0;
    if (residentDays > 0) {
      panelRows(ctx, 'mo-st-louis-credit').filter(r => (r.person === 'spouse' ? 'spouse' : 'taxpayer') === who).forEach((r, i) => {
        const line2 = r2(pos(r.income) * rules.rate);
        const line5 = r2(Math.max(0, pos(r.taxPaid) - pos(r.moCredit)));
        const line6 = Math.min(line2, line5);
        lines[key(`CR${i + 1}-6`)] = line6;
        credit += line6;
      });
    }
    lines[key('7')] = r2(Math.min(credit, lines[key('5')]));
    lines[key('8')] = r2(Math.max(0, lines[key('5')] - lines[key('6')] - lines[key('7')]));
    lines[key('13')] = r2(Math.max(0, lines[key('6')] + lines[key('7')] - lines[key('5')]));
    (Object.keys(totals) as (keyof typeof totals)[]).forEach(k => { totals[k] = r2(totals[k] + lines[key(k)]); });
    const nonresident = residentDays === 0;
    forms.push(nonresident && lines[key('13')] > 0 ? 'E-1R' : 'E-1');
    steps.push({ line: key('4'), label: `${nameOf(who)}: Form ${forms[forms.length - 1]} line 4: net taxable earnings`, amount: lines[key('4')] });
    steps.push({ line: key('5'), label: `${nameOf(who)}: earnings tax, 1% of line 4`, amount: lines[key('5')] });
    if (lines[key('7')] > 0) steps.push({ line: key('7'), label: `${nameOf(who)}: earnings tax credit (Form E-1CR)`, amount: lines[key('7')] });
    if (withheld.amount > 0) payments.push({ id: 'withholding', line: `${p}-6`, label: `${nameOf(who)}: St. Louis earnings tax withheld (W-2 box 19)`, amount: withheld.amount, sourceIds: withheld.docs.map(d => d.sourceId) });
  });
  Object.entries(totals).forEach(([k, v]) => { lines[k] = v; });
  if (lines['7'] > 0) credits.push({ id: 'e1cr', line: '7', label: 'Credit for income tax paid to other states or political subdivisions (Form E-1CR)', amount: lines['7'], refundable: false });
  const people = peopleWithWages(ctx);
  if (people.length > 1) notes.push('Joint returns are not permitted: you and your spouse each file your own Form E-1 or E-1R; the lines are shown per person (T- you, S- your spouse) and added here.');
  if (residentDays >= yearDays) notes.push('You lived in the City of St. Louis all year: all your wages are taxed at 1%, wherever you worked (Form E-1). A credit for income tax paid to another state or city on the same wages goes on Form E-1CR.');
  else if (residentDays > 0) notes.push(`You lived in the City of St. Louis part of the year (${residentDays} days): wages of a W-2 entered as work in the city are reduced by the whole days you lived or worked outside the city; other W-2s are taxed for the share of the year you lived in the city. The Collector asks for a mortgage deed or lease showing when you lived in the city.`);
  else notes.push('You did not live in the City of St. Louis: only wages for work in the city are taxed. Days worked outside the city must be whole days (a day started or finished in the city counts as a day in the city; vacation, sick days and holidays are not days outside), verified by your employer on the form.');
  if (lines['13'] > 0 && lines['13'] < 1) notes.push('Refunds under $1.00 are not issued.');
  notes.push('Form E-1 and E-1R are due April 15; St. Louis allows no extensions for individuals. A copy of each W-2 goes with the return.');
  const formLabel = Array.from(new Set(forms)).map(f => `Form ${f}`).join(' / ') || 'Form E-1';
  return {
    locality: ST_LOUIS_CITY,
    localityName: 'City of St. Louis',
    residentStatus: residentDays >= yearDays ? 'resident' : residentDays > 0 ? 'part_year' : 'non_resident',
    formName: `${formLabel} (City of St. Louis earnings tax)`,
    base: { label: 'Form E-1 line 4: net taxable earnings', amount: lines['4'] },
    taxBeforeCredits: lines['5'],
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

/** The panel row of a person's business answers. */
const businessRowOf = (ctx: LocalContext, who: PersonRole): PanelRow | undefined =>
  panelRows(ctx, 'mo-st-louis-business').find(r => (r.person === 'spouse' ? 'spouse' : 'taxpayer') === who);

/** Net profit of a person's businesses, forms linked to no Schedule C included (statutory employees file E-1 on their W-2). */
function scheduleCProfit(ctx: LocalContext, who: PersonRole): number {
  return r2(businessNetProfits(ctx, who).reduce((s, b) => s + b.netProfit, 0));
}

/** Net profit of a person's farms, with the whole gain or loss on farm property. */
const farmProfitAndGains = (ctx: LocalContext, who: PersonRole): number => r2(farmNetProfit(ctx, who) + propertyGain(ctx, 'farm', who).wholeGain);
/** The Schedule C net profit with the whole gain or loss on the businesses' property. */
const businessProfitAndGains = (ctx: LocalContext, who: PersonRole): number => r2(scheduleCProfit(ctx, who) + propertyGain(ctx, 'business', who).wholeGain);

function computeStLouisProfits(ctx: LocalContext, rules: StLouisYearRules): LocalComputation {
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const payments: StatePayment[] = [];
  const residentDays = stLouisResidentDays(ctx);
  const yearDays = ctx.residence.yearDays;
  const residentShare = Math.min(1, residentDays / yearDays);
  const totals = { '7': 0, '9': 0, '10': 0, '11': 0, '12': 0, '13': 0 };
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(who => {
    const businessProfit = businessProfitAndGains(ctx, who);
    const farmProfit = farmProfitAndGains(ctx, who);
    const row = businessRowOf(ctx, who);
    const isBusinessInCity = !!row && String(row.inCity || '') === 'yes';
    const isFarmInCity = !!row && String(row.farmInCity || '') === 'yes';
    const profitInCity = r2((isBusinessInCity ? businessProfit : 0) + (isFarmInCity ? farmProfit : 0));
    const inCity = (isBusinessInCity && businessProfit !== 0) || (isFarmInCity && farmProfit !== 0);
    if (farmProfit !== 0 && residentShare < 1 && !isFarmInCity) notes.push(`${nameOf(who)}: farm income (${money(farmProfit)}) is ${residentShare > 0 ? 'taxed only for the time you lived in the city' : 'left out'}, because the farm is not entered as in the City of St. Louis ("St. Louis earnings tax on business profit").`);
    // A nonresident's return has only what the panel puts in the city; a resident's has everything.
    const profit = residentShare > 0 ? r2(businessProfit + farmProfit) : profitInCity;
    if (profit === 0 || (residentShare === 0 && !inCity)) return;
    const p = prefixOf(who);
    const key = (line: string) => `${p}-${line}`;
    const allocation = inCity ? (isEntered(row!.allocationPercent) ? Math.min(100, pos(row!.allocationPercent)) : 100) : 0;
    lines[key('7')] = dollars(profit);
    lines[key('8a')] = residentShare >= 1 ? 100 : allocation;
    const taxable = Math.max(0, lines[key('7')] * residentShare + dollars(profitInCity) * (1 - residentShare) * allocation / 100);
    lines[key('9')] = dollars(taxable);
    const tax = dollars(lines[key('9')] * rules.rate);
    lines[key('10')] = tax < 1 ? 0 : tax;
    const p10 = pos(row?.payrollExpenseTaxPaid);
    lines[key('11')] = p10 > 0 ? dollars(Math.min(p10 * 0.2, lines[key('10')] * 0.25)) : 0;
    lines[key('12')] = Math.max(0, lines[key('10')] - lines[key('11')]);
    lines[key('13')] = dollars(pos(row?.prepaid));
    (Object.keys(totals) as (keyof typeof totals)[]).forEach(k => { totals[k] += lines[key(k)]; });
    steps.push({ line: key('7'), label: `${nameOf(who)}: Form E-234 line 7: net profit (Schedule C${farmProfit && (residentShare > 0 || isFarmInCity) ? ', Schedule F' : ''}${ctx.federal.form4797 ? ', gains on business property' : ''})`, amount: lines[key('7')] });
    if (residentShare < 1) steps.push({ line: key('8a'), label: `${nameOf(who)}: allocation percent within the city (Section B)`, amount: lines[key('8a')] });
    steps.push({ line: key('9'), label: `${nameOf(who)}: line 9: taxable net profit`, amount: lines[key('9')] });
    steps.push({ line: key('10'), label: `${nameOf(who)}: line 10: earnings tax, 1% of line 9`, amount: lines[key('10')] });
    if (lines[key('11')] > 0) steps.push({ line: key('11'), label: `${nameOf(who)}: line 11: payroll expense tax credit (Section C-1)`, amount: lines[key('11')] });
    if (lines[key('13')] > 0) payments.push({ id: 'estimated', line: `${p}-13`, label: `${nameOf(who)}: extension payment and prepayments (E-234 line 13)`, amount: lines[key('13')] });
  });
  Object.entries(totals).forEach(([k, v]) => { lines[k] = v; });
  if (residentShare >= 1) notes.push('A City of St. Louis resident\'s business is taxed on 100% of its net profit, wherever it operates, and cannot allocate (E-234 instructions 9.D).');
  else if (residentShare > 0) notes.push(`Part-year resident: the net profit is taxed for the share of the year lived in the city (${residentDays} of ${yearDays} days) and, for the rest of the year, by the allocation percent of business done in the city. Check this split with the Collector: Form E-234 has no part-year line.`);
  else notes.push('Nonresident business: the net profit is taxed by the allocation percent of business done in the city (Section B: property, gross receipts and wages within the city over everywhere, averaged over the factors used); a nonresident whose only place of business is in the city cannot allocate (100%).');
  if (ctx.federal.form4797) notes.push('Gains on business and farm property are counted in full, the part taxed federally as capital gain included, and losses are deducted in full (E-234 instructions 8.B).');
  notes.push(...unlinkedSaleNotes(ctx));
  notes.push('Form E-234 (type E-2, individual) is due April 15 (extension on Form E-8 with 100% of the tax). Partnership and corporation returns (types E-3 and E-4) are not figured.');
  return {
    locality: ST_LOUIS_CITY,
    localityName: 'City of St. Louis',
    residentStatus: residentShare >= 1 ? 'resident' : residentShare > 0 ? 'part_year' : 'non_resident',
    formName: 'Form E-234 (City of St. Louis earnings tax on net profit, type E-2)',
    base: { label: 'Form E-234 line 9: taxable net profit', amount: lines['9'] },
    taxBeforeCredits: lines['10'],
    credits: lines['11'] > 0 ? [{ id: 'payroll_expense_tax', line: '11', label: 'Payroll expense tax credit (Section C-1)', amount: lines['11'], refundable: false }] : [],
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

const PERSON_OPTIONS: [string, string][] = [['taxpayer', 'You'], ['spouse', 'Spouse']];

const ST_LOUIS_PANELS: StatePanelDef[] = [
  {
    key: 'mo-st-louis-work', section: 'credits', title: 'St. Louis earnings tax: W-2s for work in the city',
    officialTitle: 'Form E-1 / E-1R non-residency deduction formula',
    shortExplanation: 'One row per W-2 (1 = first W-2) for a job done at least partly in the City of St. Louis (not St. Louis County). Workdays: total days worked everywhere (standard work year 260). Days outside: whole days you lived or worked outside the city (not vacation, sick days or holidays; a day started or ended in the city is a day in the city). City residents all year do not need this.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a W-2',
    fields: [
      { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
      { key: 'workdays', label: 'Total workdays in the year (blank: 260)', kind: 'number' },
      { key: 'daysOutside', label: 'Whole days lived or worked outside the city', kind: 'number' },
    ],
  },
  {
    key: 'mo-st-louis-credit', section: 'credits', title: 'St. Louis earnings tax: credit for income tax paid elsewhere (Form E-1CR)',
    officialTitle: 'Form E-1CR lines 1-6',
    shortExplanation: 'City of St. Louis residents: one row per other state or political subdivision whose income tax you paid on income also taxed by the city. Part-year residents: only income earned while a city resident.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a state or city',
    fields: [
      { key: 'person', label: 'Whose return', kind: 'select', options: PERSON_OPTIONS },
      { key: 'place', label: 'State or political subdivision', kind: 'text' },
      { key: 'income', label: 'Taxable net income earned there (line 1)', kind: 'money' },
      { key: 'taxPaid', label: 'Income tax paid there (line 3)', kind: 'money' },
      { key: 'moCredit', label: 'Resident credit for it on the Missouri return, Form MO-CR (line 4)', kind: 'money' },
    ],
  },
];

const ST_LOUIS_PROFIT_PANELS: StatePanelDef[] = [
  {
    key: 'mo-st-louis-business', section: 'credits', title: 'St. Louis earnings tax on business profit (Form E-234)',
    officialTitle: 'Form E-234 Sections B, C and C-1',
    shortExplanation: 'Self-employed (Schedule C, 1099-NEC) or farming (Schedule F): a City of St. Louis resident is taxed on all net profit and on gains from selling business property. A nonresident who does business in the city: answer Yes and enter the allocation percent (Section B: property, receipts and wages in the city over everywhere, averaged); leave it blank when the city is your only place of business (100%).',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a person',
    fields: [
      { key: 'person', label: 'Whose business', kind: 'select', options: PERSON_OPTIONS },
      { key: 'inCity', label: 'Business done in the City of St. Louis (nonresidents)', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
      { key: 'farmInCity', label: 'Farm (Schedule F) in the City of St. Louis (nonresidents)', kind: 'select', options: [['', 'Not answered'], ['yes', 'Yes'], ['no', 'No']] },
      { key: 'allocationPercent', label: 'Allocation percent within the city (Section B line 2; blank: 100)', kind: 'number' },
      { key: 'payrollExpenseTaxPaid', label: 'Payroll expense tax paid on Form P-10 for the year (Section C-1)', kind: 'money' },
      { key: 'prepaid', label: 'Extension payment and prepayments (line 13)', kind: 'money' },
    ],
  },
];

const missouriReturnOk = (ctx: LocalContext): boolean => {
  const sr = ctx.stateReturn;
  return !!sr && sr.supported !== false && sr.engine === 'module';
};

export const MO_ST_LOUIS: LocalModule<StLouisYearRules> = {
  regime: 'MO.earnings',
  id: 'MO-st_louis',
  state: 'MO',
  name: 'City of St. Louis earnings tax',
  form: 'Form E-1 / E-1R',
  filedWith: 'own_return',
  localities: MO_EARNINGS_LOCALITIES,
  years: ST_LOUIS_YEARS,
  applies(ctx) {
    if (!missouriReturnOk(ctx)) return false;
    const residentDays = stLouisResidentDays(ctx);
    const rows = panelRows(ctx, 'mo-st-louis-work').filter(r => Number(r.w2) >= 1 && Number(r.w2) <= (ctx.input.w2s || []).length);
    const hasWages = (ctx.input.w2s || []).some(w => pos(w.box1) > 0);
    if ((residentDays > 0 && hasWages) || rows.length) return true;
    const withheld = stLouisWithheld(ctx).amount;
    if (withheld <= 0) return false;
    const status = ctx.stateReturn!.residentStatus === 'non_resident' ? 'non_resident' : 'resident';
    if (unanswered(ctx.residence)) {
      return { notFigured: 'A W-2 shows St. Louis earnings tax withheld: choose the Missouri city you lived in (Primary State panel or residency periods; the City of St. Louis is not St. Louis County), or, if you lived outside the city, enter the W-2 under "St. Louis earnings tax: W-2s for work in the city", so Form E-1 or E-1R can be figured.', withheld, residentStatus: status };
    }
    return { notFigured: 'A W-2 shows St. Louis earnings tax withheld but you did not live in the City of St. Louis: enter that W-2 under "St. Louis earnings tax: W-2s for work in the city" (with the days worked outside the city, 0 if none), so Form E-1 or the E-1R refund can be figured.', withheld, residentStatus: 'non_resident' };
  },
  compute: computeStLouisWages,
  panels: ST_LOUIS_PANELS,
};

export const MO_ST_LOUIS_PROFITS: LocalModule<StLouisYearRules> = {
  regime: 'MO.earnings',
  id: 'MO-st_louis_profits',
  state: 'MO',
  name: 'City of St. Louis earnings tax on net profit',
  form: 'Form E-234 (type E-2)',
  filedWith: 'own_return',
  localities: [],
  years: ST_LOUIS_PROFIT_YEARS,
  applies(ctx) {
    if (!missouriReturnOk(ctx)) return false;
    const residentDays = stLouisResidentDays(ctx);
    return (['taxpayer', 'spouse'] as PersonRole[]).some(who => {
      const businessProfit = businessProfitAndGains(ctx, who);
      const farmProfit = farmProfitAndGains(ctx, who);
      if (residentDays > 0) return businessProfit !== 0 || farmProfit !== 0;
      const row = businessRowOf(ctx, who);
      return (businessProfit !== 0 && String(row?.inCity || '') === 'yes') || (farmProfit !== 0 && String(row?.farmInCity || '') === 'yes');
    });
  },
  compute: computeStLouisProfits,
  panels: ST_LOUIS_PROFIT_PANELS,
};

/** Kansas City earnings tax: not figured (kcmo.gov could not be read); its box 19 amounts are copied as tax and payment. */
export const MO_KANSAS_CITY = passthroughModule({
  regime: 'MO.earnings',
  id: 'MO-kansas_city',
  state: 'MO',
  name: 'Kansas City earnings tax',
  form: 'Kansas City RD-109 / RD-109NR (not figured)',
  years: [2024, 2025, 2026],
  claims: (d, ctx) => !isStLouisWithholding(ctx, d),
  why: 'the Kansas City forms and instructions (RD-109, RD-109NR, RD-110 on kcmo.gov) could not be read for the app, so the 1% tax on wages and profits, the resident return when your employer did not withhold, and the nonresident refund for days worked outside the city are not figured.',
});
