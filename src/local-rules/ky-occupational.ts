/**
 * Local module, Kentucky (WP-L2): city, county and school board occupational license taxes on wages (regime
 * KY.occupational).
 *
 * A wage earner files no occupational license tax return: the withholding is final. KRS 67.768 makes returns a duty of
 * "business entities" (KRS 67.750(1): corporations, partnerships, sole proprietorships and other legal entities through
 * which business is conducted; an employee is not one, KRS 67.750(4)); KRS 67.780 makes the employer deduct and withhold
 * the tax "imposed against the compensation by a tax district" and pay it to the district, and KRS 67.783 makes the
 * employer liable for a failure to withhold. So for each W-2 box 19 amount on a Kentucky state line the tax is the amount
 * withheld, and nothing more is owed or refunded by a return; no rate table is needed for wages.
 *
 * The one thing an employee can file is a refund application (KRS 67.788(3)): an employee whose employer withheld the
 * tax on compensation "attributable to activities performed outside the tax district, based on time spent outside",
 * may apply to the district within two years, with a schedule and computation. The days are entered per W-2 (and, when
 * the W-2 has several Kentucky districts, per district by its box 20 name); the refund claimed is the tax withheld times
 * the days worked outside the district over the workdays, in cents. The district's own refund form is used (forms of
 * every district are posted by the Secretary of State under KRS 67.766). A district with a wage ceiling or minimum
 * may refund differently: the note says so.
 *
 * Not figured: the net profits license tax of a sole proprietor or other business (KRS 67.768 returns, the standard
 * form OL-S under KRS 67.767, apportioned under KRS 67.753): the return notes it when the federal return has a
 * Schedule C or farm profit or a gain on business property. The Form OL-S instructions (web.sos.ky.gov/occupationaltax,
 * read 2026-12-26) put individuals' Schedule C on line 2, 100% of the capital gains on business property on line 3, rents
 * on line 4, Schedule F on line 5 and Form 4797 ordinary gains on line 6 (KRS 67.750(8): net profit is IRC 61 income less
 * the deductions of chapter 1).
 *
 * The tax is levied where the work is done, not where the employee lives, so no locality of residence is asked. Every
 * Kentucky box 19 amount is an occupational license tax (Kentucky has no other local tax withheld on wages), so this
 * return claims them all; W-2 box 20 only names the district on the lines and the refund rows.
 */
import { businessNetProfits } from '../state-rules/business-profit.js';
import type { TaxYear } from '../types.js';
import { num, pos, r2 } from '../state-rules/common.js';
import type { StateDocument, StateLine, StatePanelDef } from '../state-rules/types.js';
import { farmNetProfit, propertyGain } from './farm-and-property-income.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const KRS_67_768 = 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=40272';
const KRS_67_780 = 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=23793';
const KRS_67_788 = 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=23796';
const KRS_67_750 = 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=48677';
const SOS_FORMS = 'https://web.sos.ky.gov/occupationaltax/';

const SOURCES = [KRS_67_768, KRS_67_780, KRS_67_788, KRS_67_750, SOS_FORMS];
// The statutes (in effect since 2003-2012) are the rule of every year; no year's form is carried.
const KY_OCCUPATIONAL_YEARS: Partial<Record<TaxYear, LocalYearRulesBase>> = {
  2024: { sources: SOURCES },
  2025: { sources: SOURCES },
  2026: { sources: SOURCES },
};

type PanelRow = Record<string, unknown>;
const panelRows = (ctx: LocalContext, key: string): PanelRow[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const sameName = (a: unknown, b: string): boolean => String(a || '').trim().toUpperCase() === b.trim().toUpperCase();
const money = (n: number): string => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const occupationalDocs = (ctx: LocalContext): StateDocument[] => ctx.documents.filter(d => d.localTaxWithheld > 0);

/** The refund row of a W-2's district: a row naming the district (box 20) first, else the W-2's row with no district. */
function refundRowOf(ctx: LocalContext, d: StateDocument): PanelRow | undefined {
  if (typeof d.ref !== 'number') return undefined;
  const rows = panelRows(ctx, 'ky-occupational-refund').filter(r => Number(r.w2) === (d.ref as number) + 1);
  return rows.find(r => entered(r.district) && sameName(r.district, d.localityName)) || rows.find(r => !entered(r.district));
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
    const name = d.localityName || 'district not named in box 20';
    lines[`J${n}-withheld`] = r2(d.localTaxWithheld);
    withheld += d.localTaxWithheld;
    const row = refundRowOf(ctx, d);
    const workdays = pos(row?.workdays);
    if (row && workdays > 0 && pos(row.daysOutside) > 0) {
      const share = Math.min(1, pos(row.daysOutside) / workdays);
      lines[`J${n}-share`] = Math.round(share * 10000) / 10000;
      lines[`J${n}-refund`] = r2(d.localTaxWithheld * share);
      refund += lines[`J${n}-refund`];
      steps.push({ line: `J${n}`, label: `${name}: withheld ${money(d.localTaxWithheld)}; refund for ${num(row.daysOutside)} of ${workdays} workdays outside the district`, amount: lines[`J${n}-refund`], sourceIds: [d.sourceId] });
    } else {
      steps.push({ line: `J${n}`, label: `${name}: occupational license tax withheld (final)`, amount: lines[`J${n}-withheld`], sourceIds: [d.sourceId] });
    }
  });
  withheld = r2(withheld);
  refund = r2(refund);
  lines.withheld = withheld;
  lines.refund = refund;
  lines.tax = r2(withheld - refund);
  notes.push('Kentucky occupational license tax on wages is withheld by your employer and paid to the city, county or school board where you work (KRS 67.780). Employees file no return for it (returns are for business entities, KRS 67.768): the amount withheld is the tax.');
  if (refund > 0) {
    notes.push(`Refund for work outside the district: apply to each district within two years of the return due date, on its refund form (KRS 67.788(3); forms at web.sos.ky.gov/occupationaltax), with a schedule of days worked outside it. Your employer may be asked to confirm the days. Claimed here: ${money(refund)}, the tax withheld times the share of workdays outside the district; a district with a wage ceiling or a minimum tax may refund a different amount.`);
  } else {
    notes.push('If part of your work was done outside the district that withheld the tax, you can claim a refund of the tax on that part (KRS 67.788(3)): enter the W-2 under "Kentucky occupational tax: days worked outside the district".');
  }
  const ownBusiness = businessNetProfits(ctx).some(b => b.netProfit > 0)
    || farmNetProfit(ctx) > 0 || propertyGain(ctx, 'business').wholeGain > 0 || propertyGain(ctx, 'farm').wholeGain > 0;
  if (ownBusiness) notes.push('Net profits license tax on your business or farm (Schedule C or F, and gains on business property) is not figured: if the business or farm operates in a Kentucky city or county with the tax, file the standard net profits return (Form OL-S) with each district by April 15 (KRS 67.767, 67.768).');
  const names = Array.from(new Set(docs.map(d => d.localityName).filter(Boolean)));
  return {
    locality: '',
    localityName: names.join(', '),
    residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
    formName: refund > 0 ? 'Occupational license tax refund application (each district\'s form)' : 'No return: employer withholding is final (KRS 67.780)',
    base: { label: 'Occupational license tax withheld on wages', amount: withheld },
    taxBeforeCredits: lines.tax,
    credits: [],
    otherTaxes: [],
    payments: [{ id: 'withholding', line: 'box 19', label: 'Occupational license tax withheld (W-2 box 19)', amount: withheld, sourceIds: docs.map(d => d.sourceId) }],
    lines,
    steps,
    notes,
  };
}

const KY_OCCUPATIONAL_PANELS: StatePanelDef[] = [
  {
    key: 'ky-occupational-refund', section: 'credits', title: 'Kentucky occupational tax: days worked outside the district',
    officialTitle: 'Occupational license tax refund application (KRS 67.788(3))',
    shortExplanation: 'Only to claim a refund: one row per W-2 (1 for the first W-2) whose occupational tax was withheld on work you did outside the city or county, with your workdays and the days worked outside. If the W-2 lists several districts with different days, add a row per district with its box 20 name.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a W-2',
    fields: [
      { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
      { key: 'district', label: 'District as named in box 20 (only if the W-2 has several)', kind: 'text' },
      { key: 'workdays', label: 'Workdays in the year', kind: 'number' },
      { key: 'daysOutside', label: 'Days worked outside the district', kind: 'number' },
    ],
  },
];

export const KY_OCCUPATIONAL: LocalModule = {
  regime: 'KY.occupational',
  id: 'KY-occupational',
  state: 'KY',
  name: 'Kentucky occupational license tax',
  form: 'Occupational license tax (employer withholding; refund application)',
  filedWith: 'own_return',
  localities: [],
  years: KY_OCCUPATIONAL_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    return occupationalDocs(ctx).length > 0;
  },
  compute: computeOccupational,
  panels: KY_OCCUPATIONAL_PANELS,
};
