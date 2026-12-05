/**
 * Iowa school district income surtax and emergency medical services (EMS) income surtax (WP-L3, regime IA.surtaxes):
 * IA 1040 line 19 for tax years 2024, 2025 and 2026, figured as a local return beside the Iowa state return (which keeps
 * line 19 at zero and every other line).
 *
 * Sources, read 2026-12-04 on revenue.iowa.gov:
 * - 2025 IA 1040 Expanded Instructions, "Line 19: School District Surtax / Emergency Medical Services"
 *   (taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/school-district-surtaxemergency): the district is
 *   the one lived in on the last day of the tax year; multiply line 18 by the surtax rate; residents of a district with
 *   no surtax enter zero; the EMS surtax (Appanoose, Cass, Pocahontas, Sac, Shelby and Winnebago counties) is included
 *   in the school district surtax table. "Before You Begin" (.../you-begin): nonresidents enter school district 0000 and
 *   part-year residents who moved out before December 31 enter 9999, and neither is subject to the surtax; a part-year
 *   resident who moved into Iowa enters the district lived in on December 31 and may be subject to it.
 * - 2024 IA 1040 Expanded Instructions (media/4152), the same two sections for 2024 (EMS counties Appanoose,
 *   Pocahontas, Shelby and Winnebago).
 * - Form 41-027 for 2024 (media/4094) and 2025 (media/4382): the rate of every school district in every county it
 *   reaches, EMS surtax included. Rates: src/local-rules/data/ia-surtax-rates.ts (loaded on demand).
 *
 * Who owes it: a person who lived in Iowa on December 31 (a full-year resident, or a part-year resident whose last
 * period of residence is in Iowa), from the residency inputs: the locality of the last Iowa period, or `residentLocality`.
 * The locality is the county and school district pair of Form 41-027 ("01-0018", the county number and the district
 * number the IA 1040 asks for), because a district reaching an EMS county has a higher rate there. Never from W-2 box 20.
 *
 * Lines (keys in `lines`): 18 = IA 1040 line 18 (balance after nonrefundable credits, from the state return, for a
 * part-year resident after the IA 126 credit); 19-rate-percent = the district's rate in whole percent (EMS included);
 * 19 = line 18 x the rate, to the cent as the state return keeps its lines; 20 = line 18 + line 19. No payment: the
 * surtax is paid with the Iowa tax (Iowa withholding and estimated payments are on the state return); the combined
 * bottom line is the IA 1040 as filed.
 *
 * 2026: Form 41-027 for 2026 is not published (the forms list and the Department's Tax Mapper stop at 2025), so the user
 * types the 2026 rate of the district (panel "Iowa school district surtax"); until then the return is not figured and
 * says where to find the rate. The district is still asked, for the header of the return.
 *
 * Iowa has no local tax withheld from wages: an amount in W-2 box 19 of an Iowa W-2 is not counted by this module, as
 * before WP-L3 (the Iowa state return never copied it).
 */
import type { TaxYear } from '../types.js';
import { num, pos, r2 } from '../state-rules/common.js';
import type { StateLine, StatePanelDef } from '../state-rules/types.js';
import { lastLocality } from './residence.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';
import type { IaSurtaxRateData } from './data/ia-surtax-rates.js';

export const IA_SURTAX_TABLE = 'ia-surtax-rates';
const IADOR = 'https://revenue.iowa.gov';
const LINE_19_PAGE = `${IADOR}/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/school-district-surtaxemergency`;
const BEFORE_YOU_BEGIN_PAGE = `${IADOR}/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/you-begin`;
const FORM_41_027_LIST = `${IADOR}/forms?name=41-027&field_topic_target_id=All&year=All`;

interface IaSurtaxYearRules extends LocalYearRulesBase {
  /** True when the year's Form 41-027 is in the rate table; false: the user types the district's rate. */
  hasPublishedTable: boolean;
}

const IA_SURTAX_YEARS: Partial<Record<TaxYear, IaSurtaxYearRules>> = {
  2024: { sources: [`${IADOR}/media/4152/download?inline`, `${IADOR}/media/4094/download?inline`], hasPublishedTable: true },
  2025: { sources: [LINE_19_PAGE, BEFORE_YOU_BEGIN_PAGE, `${IADOR}/media/4382/download?inline`], hasPublishedTable: true },
  // The rule (line 18 x the district rate, December 31 residence) is the 2025 rule; the rate is typed by the user.
  2026: { sources: [LINE_19_PAGE, BEFORE_YOU_BEGIN_PAGE, FORM_41_027_LIST], hasPublishedTable: false, carriedFrom: 2025 },
};

/** "01-0018": county number, dash, school district number (the IA 1040 header fields). */
const COUNTY_AND_DISTRICT_PATTERN = /^\d\d-\d{4}$/;

let cachedPairs: { source: IaSurtaxRateData; list: LocalityDef[] } | null = null;

/** Every county and school district pair of the loaded tables (each once, latest year's names), or none before loading. */
export function iaCountyDistrictPairs(): LocalityDef[] {
  const table = getLocalTable<IaSurtaxRateData>(IA_SURTAX_TABLE);
  if (!table) return [];
  if (cachedPairs && cachedPairs.source === table.data) return cachedPairs.list;
  const seen = new Set<string>();
  const list: LocalityDef[] = [];
  Object.keys(table.data.rates).map(Number).sort((a, b) => b - a).forEach(year => {
    Object.entries(table.data.rates[year]).forEach(([county, pairs]) => {
      pairs.split(' ').forEach(pair => {
        const district = pair.split(':')[0];
        const code = `${county}-${district}`;
        if (seen.has(code)) return;
        seen.add(code);
        const districtName = table.data.districts[district] || district;
        list.push({ code, name: `${districtName} school district, ${table.data.counties[county] || county} County`, aliases: [`${county}${district}`] });
      });
    });
  });
  list.sort((a, b) => a.name.localeCompare(b.name));
  cachedPairs = { source: table.data, list };
  return list;
}

/** The printed rate (whole percent, EMS included) of a county and district pair for the year; null when not listed. */
export function iaSurtaxRatePercent(year: number, code: string): number | null {
  const table = getLocalTable<IaSurtaxRateData>(IA_SURTAX_TABLE);
  const yearRates = table?.data.rates[year];
  const [county, district] = code.split('-');
  const pairs = yearRates?.[county];
  if (!pairs) return null;
  const hit = pairs.split(' ').find(p => p.startsWith(`${district}:`));
  return hit ? Number(hit.split(':')[1]) : null;
}

type PanelRow = Record<string, unknown>;
const surtaxPanelRow = (ctx: LocalContext): PanelRow => (ctx.panels.find(p => p.itemKey === 'ia-surtax')?.rows || [])[0] || {};
const isEntered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';

/** True when the filer lived in Iowa on December 31 (full-year resident, or a part-year resident who moved in). */
function livedInIowaOnDecember31(ctx: LocalContext): boolean {
  if (ctx.plan.residentState !== 'IA') return false;
  const periods = ctx.residence.periods;
  return periods.length > 0 && periods[periods.length - 1].endDay === ctx.residence.yearDays;
}

function computeIaSurtaxes(ctx: LocalContext, rules: IaSurtaxYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const stateLines = sr.lines || {};
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const code = lastLocality(ctx.residence);
  const pair = code ? iaCountyDistrictPairs().find(p => p.code === code) : undefined;
  const typedRate = surtaxPanelRow(ctx).ratePercent;
  const ratePercent = rules.hasPublishedTable ? iaSurtaxRatePercent(ctx.year, code || '') ?? 0 : pos(typedRate);
  lines['18'] = r2(Math.max(0, num(stateLines['18'])));
  lines['19-rate-percent'] = ratePercent;
  lines['19'] = r2(lines['18'] * ratePercent / 100);
  lines['20'] = r2(lines['18'] + lines['19']);
  const table = getLocalTable<IaSurtaxRateData>(IA_SURTAX_TABLE);
  const county = code ? code.split('-')[0] : '';
  const isEmsCounty = !!table && (table.data.emsCounties[ctx.year] || []).includes(county);
  steps.push({ line: '18', label: 'IA 1040 line 18: Iowa tax after nonrefundable credits', amount: lines['18'] });
  steps.push({ line: '19', label: `IA 1040 line 19: school district${isEmsCounty ? ' and EMS' : ''} surtax, ${ratePercent}% of line 18${pair ? ` (${pair.name})` : ''}`, amount: lines['19'] });
  if (isEmsCounty) notes.push(`Your county levies the emergency medical services surtax: the ${ratePercent}% rate of Form 41-027 includes 1% for it.`);
  if (!rules.hasPublishedTable) {
    notes.push(`The ${ctx.year} surtax rate is the one you entered (${ratePercent}%): the ${ctx.year} Form 41-027 table is not published yet. Check it on revenue.iowa.gov (form 41-027) or the Iowa Tax Mapper (tax-mapper.iowa.gov, School Surtax) before filing.`);
  }
  if (sr.residentStatus === 'part_year') {
    notes.push('You moved to Iowa during the year: the surtax is figured on line 18 after the nonresident / part-year resident credit (IA 126), for the school district you lived in on December 31.');
  }
  notes.push('The school district and EMS surtax is part of the IA 1040: line 19 is the surtax and line 20 adds it to the Iowa tax; Iowa withholding and estimated payments on the state return pay both. The app shows the surtax as its own return; the combined bottom line is the IA 1040 as filed.');
  return {
    locality: code || '',
    localityName: pair ? pair.name : '',
    residentStatus: sr.residentStatus === 'part_year' ? 'part_year' : 'resident',
    ...(sr.residentStatus === 'part_year' && sr.residencyLabel ? { residencyLabel: sr.residencyLabel } : {}),
    base: { label: 'IA 1040 line 18', amount: lines['18'] },
    taxBeforeCredits: lines['19'],
    credits: [],
    otherTaxes: [],
    payments: [],
    lines,
    steps,
    notes,
  };
}

const IA_SURTAX_PANELS: StatePanelDef[] = [
  {
    key: 'ia-surtax', section: 'credits', title: 'Iowa school district surtax rate (only when the year\'s table is not in the app)',
    officialTitle: 'IA 1040 line 19; Form 41-027',
    shortExplanation: 'Choose your school district (with its county) where you lived on December 31 in the Primary State panel. The app has the Form 41-027 rates for 2024 and 2025. For a later year whose table is not published in the app yet, enter your district\'s rate from that year\'s Form 41-027 (revenue.iowa.gov, form 41-027) or the Iowa Tax Mapper (tax-mapper.iowa.gov, School Surtax).',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'ratePercent', label: 'Surtax rate of your school district for the year, in percent (EMS included), e.g. 8', kind: 'number' },
    ],
  },
];

export const IA_SURTAXES: LocalModule<IaSurtaxYearRules> = {
  regime: 'IA.surtaxes',
  id: 'IA-surtaxes',
  state: 'IA',
  name: 'Iowa school district and EMS surtax',
  form: 'IA 1040 line 19 (Form 41-027 rates)',
  filedWith: 'state_return',
  get localities() { return iaCountyDistrictPairs(); },
  localityPattern: COUNTY_AND_DISTRICT_PATTERN,
  years: IA_SURTAX_YEARS,
  tables: [IA_SURTAX_TABLE],
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    if (!livedInIowaOnDecember31(ctx)) return false;
    const status = sr.residentStatus === 'part_year' ? 'part_year' : 'resident';
    const rules = (IA_SURTAX_YEARS as Record<number, IaSurtaxYearRules | undefined>)[ctx.year];
    if (rules && !rules.hasPublishedTable) {
      if (isEntered(surtaxPanelRow(ctx).ratePercent)) return true;
      return { notFigured: `The ${ctx.year} school district surtax rates (Form 41-027) are not published in the app yet. Enter your district's ${ctx.year} rate in "Iowa school district surtax rate" (from revenue.iowa.gov, form 41-027, or the Iowa Tax Mapper at tax-mapper.iowa.gov, School Surtax) so IA 1040 line 19 can be figured. Until then the Iowa total leaves out the surtax.`, residentStatus: status };
    }
    const code = lastLocality(ctx.residence);
    if (code === null) {
      return { notFigured: 'Choose the Iowa school district (with its county) you lived in on December 31 in the Primary State panel (or your last residency period), so the school district and EMS surtax on IA 1040 line 19 can be figured. Until then the Iowa total leaves out the surtax.', residentStatus: status };
    }
    if (rules && iaSurtaxRatePercent(ctx.year, code) === null) {
      return { notFigured: `Every Iowa resident lives in a school district: choose yours, with its county, from the ${ctx.year} Form 41-027 list (the Iowa Tax Mapper at tax-mapper.iowa.gov finds it from your address), so IA 1040 line 19 can be figured.`, residentStatus: status };
    }
    return true;
  },
  compute: computeIaSurtaxes,
  panels: IA_SURTAX_PANELS,
};
