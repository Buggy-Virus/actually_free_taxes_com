/**
 * Local module, Alabama (WP-L3): municipal and county occupational license taxes (fees) on wages (regime
 * AL.occupational).
 *
 * About 25 Alabama cities (Birmingham, Bessemer, Gadsden, Auburn, Opelika, ...) and Macon County levy a license fee of
 * 0.5% to 2% on the gross compensation of everyone who works inside them, residents or not. The employer deducts it and
 * pays it to the city; ALDOR does not administer it. Read 2026-12-04:
 *  - City of Auburn, "Individual Occupation License Fee Return" (Ordinance 416 as amended by 1676): "This return must be
 *    filed by each individual whose earnings within the City of Auburn are from salaries, wages, commissions ... on which
 *    the City of Auburn Occupation License Fee was NOT deducted by the employer(s)", quarterly; line 1 gross
 *    compensation "before any deductions (i.e. federal/state taxes, retirement, benefits)", line 2 less wages earned
 *    outside the city, line 4 = line 3 times 1%.
 *  - City of Auburn, "Occupation License Fee Refund Request Form": W-2 attached, "% of time worked in Auburn" certified
 *    by the employer, line 3 fee due = 1% of Auburn earnings, line 5 refund = fee withheld minus fee due.
 *  - City of Leeds (Avenu), "Occupational Withholding Tax Annual Reconciliation Report": the employer's annual report
 *    for Attalla, Beaverton, Birmingham, Guin, Hackleburg, Hamilton, Leeds, Macon County, Midfield, Mosses, Shorter,
 *    Southside, Sulligent and Tarrant.
 *  - City of Birmingham, Tax and License Division: occupational tax returns are filed online by employers.
 * So an employee whose employer withheld files nothing: the withholding is the tax, as in Kentucky (ky-occupational.ts).
 * Each Alabama W-2 box 19 amount is shown as the tax and its payment. Two things an employee can file are figured:
 *  - a refund request for the share of the year worked outside the city (Auburn's form: the tax withheld times the
 *    percent of time worked outside, which equals withheld minus rate times city earnings when the employer withheld
 *    the city's rate on the whole W-2);
 *  - the individual return of an employee whose employer did not withhold: gross compensation times the percent worked
 *    in the city times the city's rate, typed by the filer (no official statewide table of the rates exists; the one
 *    list, the Alabama League of Municipalities survey, is not a government source).
 * Birmingham's ordinance (municode) could not be fetched (403): reading Birmingham and the other cities by Auburn's
 * forms is this module's interpretation, said in a note.
 *
 * Not figured: the self-employed. The Auburn individual return is for employees; a business in these cities pays the
 * city's business license tax on gross receipts, which is out of scope. The return notes it when the federal return has
 * a Schedule C or farm profit. Farm profit and gains on business property are not "salaries, wages, commissions" (Auburn
 * return), so they are not in the base figured here.
 */
import { businessNetProfits } from '../state-rules/business-profit.js';
import type { TaxYear, W2Data } from '../types.js';
import { num, pos, r2 } from '../state-rules/common.js';
import type { StateDocument, StateLine, StatePanelDef } from '../state-rules/types.js';
import { farmNetProfit } from './farm-and-property-income.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const AUBURN_INDIVIDUAL_RETURN = 'https://static.auburnalabama.org/media/apps/www/finance/business-and-licensing-forms/individual%20return%20of%20occupation%20license%20fee.pdf';
const AUBURN_REFUND_REQUEST = 'https://static.auburnalabama.org/media/apps/www/finance/business-and-licensing-forms/OCC-Refund-Request-Form.pdf';
const LEEDS_RECONCILIATION = 'https://www.leedsalabama.gov/DocumentCenter/View/1033/Annual-Occupational-Reconciliation-Withholding-Form';
const BIRMINGHAM_TAX_DIVISION = 'https://www.birminghamal.gov/government/city-departments/finance/tax-license-division';

const SOURCES = [AUBURN_INDIVIDUAL_RETURN, AUBURN_REFUND_REQUEST, LEEDS_RECONCILIATION, BIRMINGHAM_TAX_DIVISION];
// The city ordinances, not a yearly form, are the rule; the same reading holds for every year.
const AL_OCCUPATIONAL_YEARS: Partial<Record<TaxYear, LocalYearRulesBase>> = {
  2024: { sources: SOURCES },
  2025: { sources: SOURCES },
  2026: { sources: SOURCES },
};

type PanelRow = Record<string, unknown>;
const panelRows = (ctx: LocalContext, key: string): PanelRow[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const sameName = (a: unknown, b: string): boolean => String(a || '').trim().toUpperCase() === b.trim().toUpperCase();
const money = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const percentOf = (v: unknown): number => Math.min(100, pos(v));

const occupationalDocs = (ctx: LocalContext): StateDocument[] => ctx.documents.filter(d => d.localTaxWithheld > 0);
const notWithheldRows = (ctx: LocalContext): PanelRow[] =>
  panelRows(ctx, 'al-occupational-not-withheld').filter(r => pos(r.ratePercent) > 0);

/** The refund row of a W-2's city: a row naming the city (box 20) first, else the W-2's row with no city. */
function refundRowOf(ctx: LocalContext, d: StateDocument): PanelRow | undefined {
  if (typeof d.ref !== 'number') return undefined;
  const rows = panelRows(ctx, 'al-occupational-refund').filter(r => Number(r.w2) === (d.ref as number) + 1);
  return rows.find(r => entered(r.city) && sameName(r.city, d.localityName)) || rows.find(r => !entered(r.city));
}

/** Gross compensation of a not-withheld row: as typed, else the W-2's box 5 (Medicare wages), else box 1. */
function grossCompensationOf(ctx: LocalContext, row: PanelRow): { amount: number; fromBox: string } {
  if (entered(row.grossCompensation)) return { amount: pos(row.grossCompensation), fromBox: '' };
  const w2: W2Data | undefined = (ctx.input.w2s || [])[Number(row.w2) - 1];
  if (!w2) return { amount: 0, fromBox: '' };
  return pos(w2.box5) > 0 ? { amount: pos(w2.box5), fromBox: 'box 5' } : { amount: pos(w2.box1), fromBox: 'box 1' };
}

function computeOccupational(ctx: LocalContext): LocalComputation {
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const docs = occupationalDocs(ctx);
  let withheld = 0;
  let refund = 0;
  docs.forEach((d, i) => {
    const n = i + 1;
    const name = d.localityName || 'city not named in box 20';
    lines[`J${n}-withheld`] = r2(d.localTaxWithheld);
    withheld += d.localTaxWithheld;
    const row = refundRowOf(ctx, d);
    if (row && entered(row.percentInCity) && percentOf(row.percentInCity) < 100) {
      const outside = (100 - percentOf(row.percentInCity)) / 100;
      lines[`J${n}-percent-in-city`] = percentOf(row.percentInCity);
      lines[`J${n}-refund`] = r2(d.localTaxWithheld * outside);
      refund += lines[`J${n}-refund`];
      steps.push({ line: `J${n}`, label: `${name}: withheld ${money(d.localTaxWithheld)}; refund for the ${r2(100 - percentOf(row.percentInCity))}% of time worked outside the city`, amount: lines[`J${n}-refund`], sourceIds: [d.sourceId] });
    } else {
      steps.push({ line: `J${n}`, label: `${name}: occupational tax withheld (final)`, amount: lines[`J${n}-withheld`], sourceIds: [d.sourceId] });
    }
  });
  withheld = r2(withheld);
  refund = r2(refund);

  // Employees whose employer did not withhold: the city's individual return (Auburn lines 1-4).
  let owedOnReturns = 0;
  const estimatedFromW2: string[] = [];
  notWithheldRows(ctx).forEach((row, i) => {
    const n = i + 1;
    const city = String(row.city || '').trim() || 'city not named';
    const gross = grossCompensationOf(ctx, row);
    if (gross.fromBox) estimatedFromW2.push(`${city} (W-2 ${num(row.w2)} ${gross.fromBox})`);
    const percent = entered(row.percentInCity) ? percentOf(row.percentInCity) : 100;
    lines[`R${n}-1`] = r2(gross.amount);
    lines[`R${n}-3`] = r2(gross.amount * percent / 100);
    lines[`R${n}-2`] = r2(lines[`R${n}-1`] - lines[`R${n}-3`]);
    lines[`R${n}-rate-percent`] = pos(row.ratePercent);
    lines[`R${n}-4`] = r2(lines[`R${n}-3`] * pos(row.ratePercent) / 100);
    owedOnReturns += lines[`R${n}-4`];
    steps.push({ line: `R${n}`, label: `${city}: ${pos(row.ratePercent)}% of ${money(lines[`R${n}-3`])} earned in the city (not withheld by the employer)`, amount: lines[`R${n}-4`], sourceIds: [] });
  });
  owedOnReturns = r2(owedOnReturns);

  lines.withheld = withheld;
  lines.refund = refund;
  lines['not-withheld-tax'] = owedOnReturns;
  lines.tax = r2(withheld - refund + owedOnReturns);

  if (withheld > 0) notes.push('Alabama city and county occupational tax on wages is withheld by your employer and paid to the city where you work. An employee whose employer withheld it files no return: the amount withheld is the tax (City of Auburn individual return instructions; the cities\' annual reconciliation is filed by employers). This reading of Birmingham and the other cities follows Auburn\'s forms, as Birmingham\'s ordinance could not be read.');
  if (refund > 0) {
    notes.push(`Refund for work outside the city: file the city's refund request with a copy of the W-2, the percent of time you worked in the city certified by your employer (Auburn: notarized), within the city's refund period. Claimed here: ${money(refund)}, the tax withheld times the percent of time worked outside; if your employer withheld at a different rate than the city's, the city figures the fee due on the city earnings instead.`);
  } else if (withheld > 0) {
    notes.push('If part of your work was done outside the city that withheld the tax, you can ask the city for a refund of that part: enter the W-2 under "Alabama occupational tax: time worked outside the city".');
  }
  if (owedOnReturns > 0) {
    notes.push(`Occupational tax your employer did not withhold: ${money(owedOnReturns)}. File the city's individual occupation license fee return for each quarter (Auburn: due the first day after the quarter, delinquent after the last day of that month) with the wages earned in the city; late returns carry a penalty and interest. The rate is the one you entered: check it on the city's own form.`);
    if (estimatedFromW2.length) notes.push(`Gross compensation is taken from the W-2 for ${estimatedFromW2.join(', ')}: the cities tax pay before any deductions, including retirement and benefit deductions that box 1 and box 5 may leave out. Enter the gross pay if it is higher.`);
  }
  const ownBusiness = businessNetProfits(ctx).some(b => b.netProfit > 0) || farmNetProfit(ctx) > 0;
  if (ownBusiness) notes.push('Your business or farm (Schedule C or F) is not figured here: a business in an Alabama city pays that city\'s business license tax on gross receipts, which this app does not cover.');

  const names = Array.from(new Set([...docs.map(d => d.localityName), ...notWithheldRows(ctx).map(r => String(r.city || '').trim())].filter(Boolean)));
  return {
    locality: '',
    localityName: names.join(', '),
    residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
    formName: owedOnReturns > 0 ? 'Individual occupation license fee return (each city\'s form)'
      : refund > 0 ? 'Occupation license fee refund request (each city\'s form)'
        : 'No return: employer withholding is final',
    base: { label: 'Gross compensation earned in the city', amount: r2(Object.keys(lines).filter(k => /^R\d+-3$/.test(k)).reduce((s, k) => s + lines[k], 0)) },
    taxBeforeCredits: lines.tax,
    credits: [],
    otherTaxes: [],
    payments: withheld > 0 ? [{ id: 'withholding', line: 'box 19', label: 'Occupational tax withheld (W-2 box 19)', amount: withheld, sourceIds: docs.map(d => d.sourceId) }] : [],
    lines,
    steps,
    notes,
  };
}

const AL_OCCUPATIONAL_PANELS: StatePanelDef[] = [
  {
    key: 'al-occupational-refund', section: 'credits', title: 'Alabama occupational tax: time worked outside the city',
    officialTitle: 'Occupation license fee refund request',
    shortExplanation: 'Only to claim a refund: one row per W-2 (1 for the first W-2) whose city occupational tax was withheld on work you did outside the city, with the percent of your time worked in the city (your employer certifies it on the city\'s form). If the W-2 lists several cities, add a row per city with its box 20 name.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a W-2',
    fields: [
      { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
      { key: 'city', label: 'City as named in box 20 (only if the W-2 has several)', kind: 'text' },
      { key: 'percentInCity', label: 'Percent of time worked in the city', kind: 'number' },
    ],
  },
  {
    key: 'al-occupational-not-withheld', section: 'credits', title: 'Alabama occupational tax your employer did not withhold',
    officialTitle: 'Individual occupation license fee return',
    shortExplanation: 'If you worked in an Alabama city with an occupational tax (for example Birmingham, Bessemer, Gadsden, Auburn, Opelika) and your employer did not withhold it, you file the city\'s individual return. Enter the city, its rate from the city\'s own form (Auburn: 1%), and your gross pay before any deductions, or the W-2 number to start from its Medicare wages.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a city',
    fields: [
      { key: 'city', label: 'City', kind: 'text' },
      { key: 'ratePercent', label: 'City occupational tax rate (percent)', kind: 'number' },
      { key: 'w2', label: 'W-2 number (1 = first W-2), if gross pay is left blank', kind: 'number' },
      { key: 'grossCompensation', label: 'Gross pay before any deductions', kind: 'number' },
      { key: 'percentInCity', label: 'Percent of time worked in the city (blank = 100)', kind: 'number' },
    ],
  },
];

export const AL_OCCUPATIONAL: LocalModule = {
  regime: 'AL.occupational',
  id: 'AL-occupational',
  state: 'AL',
  name: 'Alabama occupational tax',
  form: 'Occupational license fee (employer withholding; refund request; individual return when not withheld)',
  filedWith: 'own_return',
  localities: [],
  years: AL_OCCUPATIONAL_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    return occupationalDocs(ctx).length > 0 || notWithheldRows(ctx).length > 0;
  },
  compute: computeOccupational,
  panels: AL_OCCUPATIONAL_PANELS,
};
