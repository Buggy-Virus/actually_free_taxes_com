/**
 * Local module, Oregon (WP-L3): the TriMet and Lane Transit District self-employment taxes (regime OR.transit, Forms
 * OR-TM and OR-LTD, filed with the Oregon Department of Revenue but not with the Oregon return).
 *
 * Sources, read 2026-12-04 (oregon.gov/dor/forms/FormsPubs):
 *  - 2025 Form OR-TM (150-555-001, Rev. 07-10-25) and its instructions (150-555-001-1): line 1 self-employment earnings
 *    from federal Schedule SE Section A or B line 3, only of businesses doing business or providing services in the
 *    district (a loss of one offsets another in the same district); line 2 the Schedule OR-TSE-AP apportionment
 *    percentage (four decimals); line 3 = line 1 x line 2; line 4 the exclusion, the lesser of line 3 or $400, one $400
 *    for all of a person's self-employment income; line 5 = line 3 - line 4; line 6 = line 5 x 0.008237; line 7
 *    prepayments; line 8 tax to pay, line 11 refund; whole dollars. "Each taxpayer having self-employment earnings must
 *    file a separate Form OR-TM", even on a joint federal return. 2024 Form OR-TM: 0.008137.
 *  - 2025 Form OR-LTD (150-560-001) and instructions (150-560-001-1): the same lines at 0.0080; 2024 Form OR-LTD 0.0079.
 *  - Publication OR-TRAN-SE (150-500-406, Rev. 10-27-25): the rate table (TriMet 2025 0.008237, 2024 0.008137; LTD 2025
 *    0.0080, 2024 0.0079), the district ZIP code lists, no estimated payments.
 *  - TriMet tax information page (trimet.org/taxinfo, "Updated February 2026"): 0.8237%. No 2026 form is published: 2026
 *    carries the 2025 forms (TriMet's own page gives the same rate; LTD's 2025 rate is carried) with a note.
 *
 * Which businesses work in a district, and the apportionment of a business working inside and outside it, are typed
 * (one row per person and district); line 1 defaults to the person's Schedule SE line 3 when no amount is typed.
 */
import type { PersonRole, TaxYear } from '../types.js';
import { num, pos } from '../state-rules/common.js';
import type { StateLine, StatePanelDef } from '../state-rules/types.js';
import { METRO_LOCALITIES } from './or-portland-area.js';
import type { LocalApplies, LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const FORMS = 'https://www.oregon.gov/dor/forms/FormsPubs';
const OR_TM_2025 = `${FORMS}/form-or-tm-instructions_555-001-1_2025.pdf`;
const OR_TM_2024 = `${FORMS}/form-or-tm_555-001_2024.pdf`;
const OR_LTD_2025 = `${FORMS}/form-or-ltd-instructions_560-001-1_2025.pdf`;
const OR_LTD_2024 = `${FORMS}/form-or-ltd_560-001_2024.pdf`;
const OR_TRAN_SE = `${FORMS}/publication-or-tran-se_500-406_2025.pdf`;
const TRIMET_TAX_PAGE = 'https://trimet.org/taxinfo/';

type District = 'TRIMET' | 'LTD';
const DISTRICT_FORM: Record<District, string> = { TRIMET: 'Form OR-TM', LTD: 'Form OR-LTD' };
const DISTRICT_NAME: Record<District, string> = { TRIMET: 'TriMet', LTD: 'Lane Transit District' };
const EXCLUSION_PER_PERSON = 400;

interface TransitYearRules extends LocalYearRulesBase {
  rate: Record<District, number>;
}
const TRANSIT_YEARS: Partial<Record<TaxYear, TransitYearRules>> = {
  2024: { sources: [OR_TM_2024, OR_LTD_2024, OR_TRAN_SE], rate: { TRIMET: 0.008137, LTD: 0.0079 } },
  2025: { sources: [OR_TM_2025, OR_LTD_2025, OR_TRAN_SE], rate: { TRIMET: 0.008237, LTD: 0.0080 } },
  2026: { sources: [OR_TM_2025, OR_LTD_2025, TRIMET_TAX_PAGE], rate: { TRIMET: 0.008237, LTD: 0.0080 }, carriedFrom: 2025 },
};

type PanelRow = Record<string, unknown>;
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const whole = (n: number): number => Math.round(n);
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

function districtOf(v: unknown): District | null {
  const t = String(v || '').toUpperCase();
  if (/TRI ?MET|TM\b/.test(t)) return 'TRIMET';
  if (/LTD|LANE/.test(t)) return 'LTD';
  return null;
}
const personOf = (v: unknown): PersonRole => String(v || '').toLowerCase().startsWith('s') ? 'spouse' : 'taxpayer';
const seLine3 = (ctx: LocalContext, who: PersonRole): number => num((ctx.federal.otherTaxesCalc.scheduleSE || {})[who]?.['3']);

const transitRows = (ctx: LocalContext): PanelRow[] =>
  (ctx.panels.find(p => p.itemKey === 'or-transit-self-employment')?.rows || []).filter(r => districtOf(r.district));

function appliesTo(ctx: LocalContext): LocalApplies {
  const sr = ctx.stateReturn;
  if (!sr || sr.supported === false || sr.engine !== 'module') return false;
  if (!(TRANSIT_YEARS as Record<number, TransitYearRules | undefined>)[ctx.year]) return false;
  if (transitRows(ctx).length) return true;
  // Rows that name no district ("none") answer the question: no transit tax.
  if ((ctx.panels.find(p => p.itemKey === 'or-transit-self-employment')?.rows || []).length) return false;
  // A Portland-area resident with self-employment earnings and no answer: say the tax may be owed.
  const inMetro = ctx.residence.periods.some(p => p.locality && METRO_LOCALITIES.includes(p.locality));
  const earnings = Math.max(seLine3(ctx, 'taxpayer'), seLine3(ctx, 'spouse'));
  if (inMetro && earnings > EXCLUSION_PER_PERSON) {
    return { notFigured: 'You have self-employment earnings and live inside Metro: if your business works or delivers services in the TriMet district (or the Lane Transit District), you owe its self-employment tax (Form OR-TM / OR-LTD). Enter the district under "Oregon transit self-employment tax" to figure it, or "none" if it does not apply.', residentStatus: 'resident' };
  }
  return false;
}

function compute(ctx: LocalContext): LocalComputation {
  const rules = (TRANSIT_YEARS as Record<number, TransitYearRules>)[ctx.year];
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const exclusionLeft: Record<PersonRole, number> = { taxpayer: EXCLUSION_PER_PERSON, spouse: EXCLUSION_PER_PERSON };
  let tax = 0;
  let prepaid = 0;
  const forms: string[] = [];
  transitRows(ctx).forEach(row => {
    const district = districtOf(row.district)!;
    const who = personOf(row.person);
    const k = `${district}-${who === 'spouse' ? 'S' : 'T'}`;
    const typed = entered(row.districtEarnings);
    const l1 = whole(typed ? num(row.districtEarnings) : seLine3(ctx, who));
    const pct = entered(row.apportionmentPercent) ? Math.min(100, Math.max(0, Math.round(num(row.apportionmentPercent) * 10000) / 10000)) : 100;
    const l3 = whole(l1 * pct / 100);
    const l4 = Math.max(0, Math.min(l3, exclusionLeft[who]));
    exclusionLeft[who] -= l4;
    const l5 = Math.max(0, l3 - l4);
    const l6 = whole(l5 * rules.rate[district]);
    const l7 = whole(pos(row.prepayments));
    Object.assign(lines, { [`${k}-1`]: l1, [`${k}-2-percent`]: pct, [`${k}-3`]: l3, [`${k}-4`]: l4, [`${k}-5`]: l5, [`${k}-6`]: l6, [`${k}-7`]: l7, [`${k}-8`]: Math.max(0, l6 - l7), [`${k}-11`]: Math.max(0, l7 - l6) });
    tax += l6;
    prepaid += l7;
    const person = who === 'spouse' ? 'Spouse' : 'You';
    forms.push(`${DISTRICT_FORM[district]} (${who === 'spouse' ? 'spouse' : 'taxpayer'})`);
    steps.push({ line: `${k}-6`, label: `${person}: ${DISTRICT_FORM[district]}, ${DISTRICT_NAME[district]}: ${money(l5)} x ${(rules.rate[district] * 100).toFixed(4)}%${pct < 100 ? ` (${pct}% apportioned to the district)` : ''}`, amount: l6 });
    if (!typed) notes.push(`${DISTRICT_FORM[district]} line 1 for ${who === 'spouse' ? 'your spouse' : 'you'} is the whole of federal Schedule SE line 3 (${money(l1)}): include only the businesses doing business or providing services in the ${DISTRICT_NAME[district]} district; enter the amount if some do not.`);
  });
  lines.tax = tax;
  lines.prepayments = prepaid;
  notes.unshift('TriMet and Lane Transit District self-employment taxes are filed with the Oregon Department of Revenue on their own forms (not attached to the Oregon return), one per person who has self-employment earnings, with a copy of federal Schedule SE (and Schedule OR-TSE-AP when apportioning), by the Oregon due date. No estimated payments are required.');
  if (rules.carriedFrom) notes.push(`The ${ctx.year} Forms OR-TM and OR-LTD are not published yet: the ${rules.carriedFrom} forms and rates are used (TriMet's own page gives 0.8237% for ${ctx.year}). Check the ${ctx.year} forms.`);
  return {
    locality: '',
    localityName: Array.from(new Set(transitRows(ctx).map(r => DISTRICT_NAME[districtOf(r.district)!]))).join(', '),
    residentStatus: ctx.stateReturn?.residentStatus === 'non_resident' ? 'non_resident' : ctx.stateReturn?.residentStatus === 'part_year' ? 'part_year' : 'resident',
    formName: Array.from(new Set(forms)).join(', '),
    base: { label: 'Net earnings subject to transit district tax (line 5)', amount: Object.keys(lines).filter(x => /-5$/.test(x)).reduce((s, x) => s + lines[x], 0) },
    taxBeforeCredits: tax,
    credits: [],
    otherTaxes: [],
    payments: prepaid ? [{ id: 'prepayments', line: '7', label: 'Prepayments', amount: prepaid }] : [],
    lines,
    steps,
    notes,
  };
}

export const OR_TRANSIT_SELF_EMPLOYMENT: LocalModule<TransitYearRules> = {
  regime: 'OR.transit',
  id: 'OR-transit_self_employment',
  state: 'OR',
  name: 'TriMet and Lane Transit District self-employment tax',
  form: 'Form OR-TM / Form OR-LTD',
  filedWith: 'own_return',
  localities: [],
  years: TRANSIT_YEARS,
  applies: appliesTo,
  compute,
  panels: [{
    key: 'or-transit-self-employment', section: 'credits', title: 'Oregon transit self-employment tax (TriMet, Lane Transit District)',
    officialTitle: 'Form OR-TM; Form OR-LTD; Schedule OR-TSE-AP',
    shortExplanation: 'If your business (Schedule C or F, or a partnership) works or delivers services inside the TriMet district (most of the Portland area) or the Lane Transit District (Eugene-Springfield), add a row per person and district. Earnings default to the person\'s Schedule SE line 3; enter them if only some businesses work in the district. Enter the Schedule OR-TSE-AP percentage if the business also works outside the district. Enter "none" as the district if neither applies.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a district',
    fields: [
      { key: 'person', label: 'Whose earnings (you or spouse)', kind: 'text' },
      { key: 'district', label: 'District (TriMet or LTD)', kind: 'text' },
      { key: 'districtEarnings', label: 'Self-employment earnings of businesses in the district (blank = Schedule SE line 3)', kind: 'number' },
      { key: 'apportionmentPercent', label: 'Apportionment percentage (Schedule OR-TSE-AP; blank = 100)', kind: 'number' },
      { key: 'prepayments', label: 'Prepayments', kind: 'number' },
    ],
  }],
};
