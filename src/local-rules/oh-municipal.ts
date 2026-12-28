/**
 * Ohio municipal income tax (regime OH.municipal, WP-L2) for tax years 2024, 2025 and 2026, as two local returns:
 * - OH-municipal_work: the tax of each work city (or JEDD) on the wages a nonresident of that city earned there, against
 *   the work-city tax withheld (W-2 box 19); an overpayment is the refund for days worked outside the city (RITA Form
 *   10A, or the city's own refund form). Figured first, since the residence-city return credits it.
 * - OH-municipal: the residence city's return, figured on the lines of RITA Form 37 (RITA members) and named for the
 *   city otherwise (a CCA or self-administered city, same calculation as far as the rules agree): 1a qualifying wages,
 *   1b other taxable income, 2, 3 at the city's rate, 4a work-city tax, 5b Credit Rate Worksheet (each W-2 earned outside
 *   the city: the lesser of its wages x the city's credit rate and its work-city tax), 5c, 6 = 5c x credit factor, 7a
 *   residence-city tax withheld, 9, 13 estimated payments.
 *
 * Sources, read 2026-12-04:
 * - RITA 2025 Form 37 and its instructions (www.ritaohio.com/Media/703125/2025 FORM 37.pdf, Media/703126/2025 FORM 37
 *   INSTRUCTIONS.pdf) and the 2024 instructions (service.ritaohio.com/Individual/2024 FORM 37 INSTRUCTIONS.pdf): taxable
 *   income ("qualifying wages cannot be less than Medicare wages (Box 5)"; "municipal taxable wages are the greater of the
 *   Medicare taxable wages (Box 5) or local taxable wages (Box 18)"; self-employment, rental and partnership income on
 *   Schedule J; interest, dividends, Social Security, pensions and unemployment not taxed); lines 1-19; the Credit Rate
 *   Worksheet; Form 10A for excess withholding; balances and refunds of $10 or less are not collected or paid.
 * - Rates and credits: src/local-rules/data/oh-municipal-rates.ts (Department of Taxation rate table as of 3/7/2025 for
 *   every municipality and JEDD; RITA's tax rate table by year for its members, with credit factor and credit rate).
 *   A city outside RITA has no credit figures in an official table the app could read: its credit factor and credit rate
 *   are entered ("Ohio municipal income tax rates and credits") when the resident earned wages in another city. A
 *   Department rate that took effect after January 1 of the year is entered too (the table shows only the new rate).
 * - 2026: the RITA 2026 table is published; the Department's table is the March 2025 one, carried with a note.
 *
 * Who owes it: the residence city from the residency answers (Primary State panel and each Ohio residency period:
 * the municipality code, or 'OTHER' for a township or place with no municipal income tax); the work city of each W-2
 * from "Ohio municipal income tax: where you worked". W-2 box 20 only says whether a box 19 amount was withheld for the
 * residence city (box 20 names it) or for a work city (any other name); school district withholding (src/local-rules/
 * oh-school-district.ts) is left out.
 *
 * Other taxable income (Schedule J line 25, read 2026-12-26 in the 2024 and 2025 instructions): "farm income/loss reported
 * on Federal Schedule F ... and ordinary gains and losses reported on Federal Form 4797", and not gains "recognized as
 * capital gains or losses for federal income tax purposes"; ORC 718.01(B)(1) and (D)(1) tax a resident's net profit from
 * Schedules C, E and F wherever it is earned, so a resident's farm counts even outside the city.
 *
 * Not figured (registry gaps): net operating loss carryforwards and Schedule J allocation by place (other taxable income
 * is entered as one amount); Schedule K tax on wages earned in a RITA city that were not withheld (for a resident of
 * another place); W-2G winnings; the exemption of income of people under 18; credits for pass-through entity tax
 * (line 7b); income of a part-year resident is split by days, not by the dates it was earned.
 */
import { businessNetProfits } from '../state-rules/business-profit.js';
import type { PersonRole, TaxYear, W2Data } from '../types.js';
import { dollars, form4797Amounts, num, pos, r2 } from '../state-rules/common.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { addsFarmAndPropertyGains, farmAndGainsInTypedAmountField, farmNetProfit, typedAmountUsedNote } from './farm-and-property-income.js';
import { isSchoolDistrictDoc } from './oh-school-district.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalResidencePeriod, LocalYearRulesBase, LocalityDef } from './types.js';
import type { OhMunicipalData } from './data/oh-municipal-rates.js';

export const OH_MUNICIPAL_TABLE = 'oh-municipal-rates';
const FORM_37_2025 = 'https://www.ritaohio.com/Media/703125/2025%20FORM%2037.pdf';
const FORM_37_INSTRUCTIONS_2025 = 'https://www.ritaohio.com/Media/703126/2025%20FORM%2037%20INSTRUCTIONS.pdf';
const FORM_37_INSTRUCTIONS_2024 = 'https://service.ritaohio.com/Individual/2024%20FORM%2037%20INSTRUCTIONS.pdf';
const ODT_RATE_TABLE = 'https://dam.assets.ohio.gov/image/upload/v1741618460/tax.ohio.gov/muni-net-profit/municipal.tax.rate-3.7.25.pdf';
const RITA_RATE_TABLE = 'https://www.ritaohio.com/TaxRatesTable';

/** RITA does not bill a balance, or pay a refund, of this much or less (Form 37 lines 16 and 19). */
const SMALL_AMOUNT = 10;

const OH_MUNICIPAL_YEARS: Partial<Record<TaxYear, LocalYearRulesBase>> = {
  2024: { sources: [FORM_37_INSTRUCTIONS_2024, ODT_RATE_TABLE, RITA_RATE_TABLE] },
  2025: { sources: [FORM_37_2025, FORM_37_INSTRUCTIONS_2025, ODT_RATE_TABLE, RITA_RATE_TABLE] },
  2026: { sources: [FORM_37_2025, FORM_37_INSTRUCTIONS_2025, ODT_RATE_TABLE, RITA_RATE_TABLE], carriedFrom: 2025 },
};

// ---- Rate table.

interface RatePeriod {
  /** First day of the year (1 = January 1) the figures apply. */
  startDay: number;
  /** Fractions: tax rate, credit factor, credit rate (null when not known). */
  rate: number;
  creditFactor: number | null;
  creditRate: number | null;
}

interface City { code: string; name: string; odtRate: number; odtEffective: string; ritaCode: string }

let parsedCities: { data: OhMunicipalData; list: LocalityDef[]; byCode: Map<string, City>; rita: Map<number, Map<string, string>> } | null = null;

function cityTable() {
  const table = getLocalTable<OhMunicipalData>(OH_MUNICIPAL_TABLE);
  if (!table) return null;
  if (!parsedCities || parsedCities.data !== table.data) {
    const byCode = new Map<string, City>();
    table.data.odt.split('|').forEach(e => {
      const [code, name, rate, effective] = e.split('~');
      byCode.set(code, { code, name, odtRate: Number(rate) / 100, odtEffective: effective, ritaCode: '' });
    });
    parsedCities = { data: table.data, list: [], byCode, rita: new Map() };
    // RITA members: joined to the Department's code, else listed under "R" and RITA's own code.
    [2024, 2025, 2026].forEach(year => {
      ritaMembers(year).forEach((entry, ritaCode) => {
        const [, name, odtCode] = entry.split('~');
        const code = odtCode || `R${ritaCode}`;
        const known = byCode.get(code);
        if (known) known.ritaCode = ritaCode;
        else byCode.set(code, { code, name: `${name.toUpperCase()} (RITA)`, odtRate: NaN, odtEffective: '', ritaCode });
      });
    });
    parsedCities.list = Array.from(byCode.values()).sort((a, b) => a.name.localeCompare(b.name))
      .map(c => ({ code: c.code, name: c.name, aliases: [c.code] }));
  }
  return parsedCities;
}

/** RITA's member entries of a year, by RITA code ("code~Name~Department code~periods"). */
function ritaMembers(year: number): Map<string, string> {
  const table = getLocalTable<OhMunicipalData>(OH_MUNICIPAL_TABLE)!;
  const cache = parsedCities?.rita;
  if (cache?.has(year)) return cache.get(year)!;
  const entry = table.data.rita[year];
  let members = new Map<string, string>();
  if (entry?.members) {
    entry.members.split('|').forEach(e => members.set(e.split('~')[0], e));
  } else if (entry?.baseYear) {
    members = new Map(ritaMembers(entry.baseYear));
    (entry.changes || '').split('|').filter(Boolean).forEach(e => {
      if (e.startsWith('-')) members.delete(e.slice(1));
      else members.set(e.split('~')[0], e);
    });
  }
  cache?.set(year, members);
  return members;
}

/** The Ohio municipalities and JEDDs (residence answers), from the loaded table. */
export function ohMunicipalities(): LocalityDef[] {
  return cityTable()?.list || [];
}

const dayOfYear = (year: number, month: number, day: number): number =>
  Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;

type PanelRow = Record<string, unknown>;
const panelRows = (ctx: LocalContext, key: string): PanelRow[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const percentText = (fraction: number): string => `${r2(fraction * 100 * 1000) / 1000}%`;
const money = (amount: number): string => `$${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** A city's code from what the user typed: the code, "Name (code)" or the name. */
function cityCodeOf(text: unknown): string | null {
  const t = String(text ?? '').trim();
  if (!t) return null;
  const table = cityTable();
  if (!table) return null;
  const inParens = /\(([^()]+)\)\s*$/.exec(t);
  const code = (inParens ? inParens[1] : t).toUpperCase();
  if (table.byCode.has(code)) return code;
  const key = comparableName(t);
  const found = table.list.find(l => comparableName(l.name) === key);
  return found ? found.code : null;
}

/** A city name as box 20 might print it: no "CITY OF", county suffix or punctuation. */
function comparableName(name: string): string {
  return name.toUpperCase().replace(/\(RITA\)/, '').replace(/\s+-\s+.*$/, '').replace(/\b(CITY|VILLAGE|TOWN)\s+OF\b|\b(CITY|VILLAGE)\b/g, '')
    .replace(/\bMT\b\.?/g, 'MOUNT').replace(/\bST\b\.?/g, 'SAINT').replace(/[^A-Z0-9]/g, '');
}

const cityName = (code: string): string => cityTable()?.byCode.get(code)?.name || code;

/**
 * The rate periods of a city for the year: an entered row, else RITA's table for a member, else the Department's rate
 * when it took effect by January 1 of the year. `missing` says why there is none.
 */
function cityRates(ctx: LocalContext, code: string): { periods: RatePeriod[]; rita: boolean; carried: boolean } | { missing: string } {
  const row = panelRows(ctx, 'oh-municipal-rates').find(r => cityCodeOf(r.city) === code && entered(r.rate));
  const fraction = (v: unknown): number | null => entered(v) ? num(v) / 100 : null;
  const table = cityTable();
  const city = table?.byCode.get(code);
  if (row) {
    return { periods: [{ startDay: 1, rate: num(row.rate) / 100, creditFactor: fraction(row.creditFactor), creditRate: fraction(row.creditRate) }], rita: !!city?.ritaCode, carried: false };
  }
  if (!city) return { missing: 'it is not in the Ohio Department of Taxation or RITA rate tables' };
  if (city.ritaCode) {
    const member = ritaMembers(ctx.year).get(city.ritaCode);
    if (member) {
      const periods = member.split('~')[3].split(';').map(p => {
        const [mmdd, rate, factor, creditRate] = p.split('/');
        return { startDay: dayOfYear(ctx.year, Number(mmdd.slice(0, 2)), Number(mmdd.slice(2))), rate: Number(rate) / 100, creditFactor: Number(factor) / 100, creditRate: Number(creditRate) / 100 };
      });
      return { periods, rita: true, carried: false };
    }
  }
  if (!Number.isFinite(city.odtRate)) return { missing: `it is not in RITA's ${ctx.year} table` };
  if (city.odtEffective > `${ctx.year}0101`) {
    const e = city.odtEffective;
    return { missing: `its rate changed on ${Number(e.slice(4, 6))}/${Number(e.slice(6))}/${e.slice(0, 4)} (the Department's table shows only the new rate, ${percentText(city.odtRate)})` };
  }
  return { periods: [{ startDay: 1, rate: city.odtRate, creditFactor: null, creditRate: null }], rita: false, carried: ctx.year > 2025 };
}

/** Day-weighted average of a rate figure over days `from` to `to` of the year (null when a period lacks it). */
function averageOver(periods: RatePeriod[], from: number, to: number, pick: (p: RatePeriod) => number | null, yearDays: number): number | null {
  let total = 0;
  for (let i = 0; i < periods.length; i++) {
    const start = Math.max(from, periods[i].startDay);
    const end = Math.min(to, i + 1 < periods.length ? periods[i + 1].startDay - 1 : yearDays);
    if (end < start) continue;
    const value = pick(periods[i]);
    if (value === null) return null;
    total += value * (end - start + 1);
  }
  return Math.round(total / (to - from + 1) * 1e7) / 1e7;
}

// ---- Documents and income.

const peopleOf = (ctx: LocalContext): PersonRole[] => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];
const ownerOf = (w: W2Data): PersonRole => w.owner === 'spouse' ? 'spouse' : 'taxpayer';

/** Municipal withholding documents: Ohio box 19 whose box 20 is not a school district. */
const municipalDocs = (ctx: LocalContext): StateDocument[] =>
  ctx.documents.filter(d => d.localTaxWithheld > 0 && !isSchoolDistrictDoc(d) && peopleOf(ctx).includes(d.owner));

/** The cities lived in this year (residence periods with a municipality code). */
const citiesLivedIn = (ctx: LocalContext): LocalResidencePeriod[] => ctx.residence.periods.filter(p => p.locality && p.locality !== 'OTHER');

/** True when box 20 names one of the cities lived in (withholding for the residence city). */
function forResidenceCity(ctx: LocalContext, d: StateDocument): string | null {
  const name = comparableName(d.localityName || '');
  if (!name) return null;
  const period = citiesLivedIn(ctx).find(p => comparableName(cityName(p.locality!)) === name || name === p.locality);
  return period ? period.locality : null;
}

/** Qualifying wages of a W-2: the greater of box 5 and the Ohio municipal box 18 amounts. */
function qualifyingWages(w: W2Data): number {
  const box18 = (w.states || []).filter(s => s.state === 'OH' && !/^S\.?\s*D|SCHOOL|^\d{4}$/i.test(String(s.localityName || '').trim()))
    .reduce((max, s) => Math.max(max, num(s.localWages)), 0);
  const box5 = entered(w.box5) ? num(w.box5) : num(w.box1);
  return dollars(Math.max(0, box5, box18));
}

const workRowOf = (ctx: LocalContext, w2Index: number): PanelRow | undefined =>
  panelRows(ctx, 'oh-municipal-work').find(r => Number(r.w2) === w2Index + 1);

interface WorkJob {
  w2Index: number;
  wages: number;
  city: string | null;
  withheld: number;
  sourceIds: string[];
  row?: PanelRow;
}

/** W-2s with wages earned in a city the filer did not live in: work-city withholding, or a work row for such a city. */
function workJobs(ctx: LocalContext): WorkJob[] {
  const lived = new Set(citiesLivedIn(ctx).map(p => p.locality!));
  const docs = municipalDocs(ctx).filter(d => d.kind === 'W-2' && !forResidenceCity(ctx, d));
  const jobs: WorkJob[] = [];
  (ctx.input.w2s || []).forEach((w, w2Index) => {
    if (!peopleOf(ctx).includes(ownerOf(w))) return;
    const row = workRowOf(ctx, w2Index);
    const city = row ? cityCodeOf(row.workCity) : null;
    const mine = docs.filter(d => d.ref === w2Index);
    if (!mine.length && !(city && !lived.has(city))) return;
    if (city && lived.has(city) && !mine.length) return;
    jobs.push({ w2Index, wages: qualifyingWages(w), city, withheld: r2(mine.reduce((s, d) => s + d.localTaxWithheld, 0)), sourceIds: mine.map(d => d.sourceId), row });
  });
  return jobs;
}

// ---- Work-city return.

function computeWorkCities(ctx: LocalContext): LocalComputation {
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  let tax = 0;
  let withheld = 0;
  const sourceIds: string[] = [];
  const names: string[] = [];
  workJobs(ctx).forEach(job => {
    const n = job.w2Index + 1;
    const rates = job.city ? cityRates(ctx, job.city) : null;
    let owed: number;
    if (job.city && rates && 'periods' in rates) {
      const rate = averageOver(rates.periods, 1, ctx.residence.yearDays, p => p.rate, ctx.residence.yearDays)!;
      const workdays = num(job.row?.workdays);
      const outside = Math.min(workdays, Math.max(0, num(job.row?.daysOutside)));
      const share = workdays > 0 ? Math.round((1 - outside / workdays) * 10000) / 10000 : 1;
      const wagesThere = dollars(job.wages * share);
      owed = dollars(wagesThere * rate);
      lines[`W${n}-wages`] = wagesThere;
      steps.push({ line: `W${n}-wages`, label: `W-2 ${n}: wages earned in ${cityName(job.city)}${share < 1 ? ` (${workdays - outside} of ${workdays} workdays there)` : ''}`, amount: wagesThere });
      steps.push({ line: `W${n}-tax`, label: `W-2 ${n}: ${cityName(job.city)} tax at ${percentText(rate)}`, amount: owed, sourceIds: job.sourceIds });
      if (rates.carried) notes.push(`${cityName(job.city)}: the ${ctx.year} rate is the Department of Taxation's rate as of March 7, 2025 (no later table published).`);
      names.push(cityName(job.city));
    } else {
      owed = job.withheld;
      steps.push({ line: `W${n}-tax`, label: `W-2 ${n}: work-city tax withheld, taken as the tax`, amount: owed, sourceIds: job.sourceIds });
      notes.push(job.city && rates && 'missing' in rates
        ? `W-2 ${n}: enter the ${ctx.year} rate of ${cityName(job.city)} in "Ohio municipal income tax rates and credits" (${rates.missing}); until then the ${money(job.withheld)} withheld is taken as its tax.`
        : `W-2 ${n}: enter the city you worked in for this W-2 in "Ohio municipal income tax: where you worked" to check the work-city tax and any refund for days worked elsewhere; until then the ${money(job.withheld)} withheld is taken as the tax.`);
    }
    lines[`W${n}-tax`] = owed;
    lines[`W${n}-withheld`] = job.withheld;
    tax = r2(tax + owed);
    withheld = r2(withheld + job.withheld);
    sourceIds.push(...job.sourceIds);
  });
  lines['tax'] = tax;
  lines['withheld'] = withheld;
  const refund = r2(withheld - tax);
  if (refund > 0) notes.push(`Refund of ${money(refund)} of work-city tax: file RITA Form 10A (RITA cities) or the city's own refund request with your W-2s and your employer's statement of days worked outside the city.${refund <= SMALL_AMOUNT ? ' Refunds of $10 or less are not paid.' : ''}`);
  if (refund < 0) notes.push(`${money(-refund)} of work-city tax was not withheld: it is due to the work city (RITA Form 37 Schedule K, or the city's return).`);
  return {
    locality: '',
    localityName: Array.from(new Set(names)).join('; '),
    residentStatus: 'non_resident',
    base: { label: 'Wages earned in work cities', amount: Object.keys(lines).filter(k => k.endsWith('-wages')).reduce((s, k) => s + lines[k], 0) },
    taxBeforeCredits: tax,
    credits: [],
    otherTaxes: [],
    payments: withheld > 0 ? [{ id: 'withholding', line: 'box 19', label: 'Work-city tax withheld (W-2 box 19)', amount: withheld, sourceIds }] : [],
    lines,
    steps,
    notes,
  };
}

// ---- Residence-city return (RITA Form 37 lines).

/** Farm profit and the ordinary gains and losses of Form 4797 (Schedule J line 25), of the people on the return. */
function farmProfitAndOrdinaryGains(ctx: LocalContext): number {
  return r2(peopleOf(ctx).reduce((sum, who) => sum + farmNetProfit(ctx, who) + form4797Amounts(ctx.input, ctx.federal, { owner: who }).ordinary, 0));
}

function otherTaxableIncome(ctx: LocalContext): number {
  const options = panelRows(ctx, 'oh-municipal')[0] || {};
  const profits = businessNetProfits(ctx).filter(b => peopleOf(ctx).includes(b.owner))
    .reduce((s, b) => s + b.netProfit, 0);
  const farmAndGains = addsFarmAndPropertyGains(num(options.otherIncome), options.farmAndGainsInTypedAmount) ? farmProfitAndOrdinaryGains(ctx) : 0;
  return dollars(Math.max(0, profits + num(options.otherIncome) + farmAndGains));
}

function computeResidenceCity(ctx: LocalContext): LocalComputation {
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const yearDays = ctx.residence.yearDays;
  const options = panelRows(ctx, 'oh-municipal')[0] || {};
  const cities = citiesLivedIn(ctx);
  const several = cities.length > 1;
  const work = ctx.localReturns.find(l => l.id === 'OH-municipal_work');
  const jobs = workJobs(ctx);
  const homeDocs = municipalDocs(ctx).filter(d => forResidenceCity(ctx, d));
  const wagesTotal = (ctx.input.w2s || []).filter(w => peopleOf(ctx).includes(ownerOf(w))).reduce((s, w) => s + qualifyingWages(w), 0);
  const otherIncome = otherTaxableIncome(ctx);
  let tax = 0;
  let credit = 0;
  let residenceWithheld = 0;
  const forms = new Set<string>();

  cities.forEach((period, i) => {
    const code = period.locality!;
    const key = (line: string) => several ? `C${i + 1}-${line}` : line;
    const rates = cityRates(ctx, code) as { periods: RatePeriod[]; rita: boolean; carried: boolean };
    const share = period.days >= yearDays ? 1 : Math.round(period.days / yearDays * 10000) / 10000;
    const rate = averageOver(rates.periods, period.startDay, period.endDay, p => p.rate, yearDays)!;
    const creditRate = averageOver(rates.periods, period.startDay, period.endDay, p => p.creditRate, yearDays);
    const creditFactor = averageOver(rates.periods, period.startDay, period.endDay, p => p.creditFactor, yearDays);
    const name = cityName(code);
    forms.add(rates.rita ? `RITA Form 37 (${name})` : `${name} municipal income tax return`);
    lines[key('1a')] = dollars(wagesTotal * share);
    lines[key('1b')] = dollars(otherIncome * share);
    lines[key('2')] = lines[key('1a')] + lines[key('1b')];
    lines[key('3')] = dollars(lines[key('2')] * rate);
    // Credit Rate Worksheet: each W-2 earned outside this city.
    let tentative = 0;
    let workTax = 0;
    jobs.filter(j => j.city !== code).forEach(j => {
      const paid = r2(Math.min(j.withheld > 0 ? j.withheld : Infinity, num(work?.lines[`W${j.w2Index + 1}-tax`])) * share);
      const maximum = r2(j.wages * share * (creditRate || 0));
      workTax = r2(workTax + paid);
      tentative = r2(tentative + Math.min(maximum, paid));
    });
    lines[key('4a')] = dollars(workTax);
    lines[key('5a')] = lines[key('4a')];
    lines[key('5b')] = dollars(tentative);
    lines[key('5c')] = Math.min(lines[key('5a')], lines[key('5b')]);
    lines[key('6')] = dollars(lines[key('5c')] * (creditFactor || 0));
    const mine = homeDocs.filter(d => forResidenceCity(ctx, d) === code);
    lines[key('7a')] = r2(mine.reduce((s, d) => s + d.localTaxWithheld, 0));
    lines[key('9')] = r2(lines[key('3')] - lines[key('6')] - lines[key('7a')]);
    const label = several ? `${name}: ` : '';
    steps.push({ line: key('1a'), label: `${label}Qualifying wages (greater of W-2 box 5 and box 18)${share < 1 ? `, ${period.days} of ${yearDays} days lived there` : ''}`, amount: lines[key('1a')] });
    if (lines[key('1b')]) steps.push({ line: key('1b'), label: `${label}Self-employment, rental and other taxable income (Schedule J)`, amount: lines[key('1b')] });
    steps.push({ line: key('3'), label: `${label}Tax at ${name}'s rate, ${percentText(rate)}`, amount: lines[key('3')] });
    if (workTax > 0) {
      steps.push({ line: key('5b'), label: `${label}Credit Rate Worksheet: lesser of wages earned elsewhere x ${percentText(creditRate || 0)} and the work-city tax`, amount: lines[key('5b')] });
      steps.push({ line: key('6'), label: `${label}Credit for tax paid to other cities (line 5c x credit factor ${percentText(creditFactor || 0)})`, amount: lines[key('6')] });
    }
    if (rates.carried) notes.push(`${name}: the ${ctx.year} rate is the Department of Taxation's rate as of March 7, 2025 (no later table published).`);
    tax = r2(tax + lines[key('3')]);
    credit = r2(credit + lines[key('6')]);
    residenceWithheld = r2(residenceWithheld + lines[key('7a')]);
  });

  const farmAndGains = farmProfitAndOrdinaryGains(ctx);
  if (farmAndGains) {
    if (addsFarmAndPropertyGains(num(options.otherIncome), options.farmAndGainsInTypedAmount)) notes.push(`Line 1b includes ${money(farmAndGains)} of farm profit (Schedule F) and ordinary gains and losses on Form 4797. Gains taxed federally as capital gains are left out (Form 37 instructions, "What Constitutes Net Profits"). Your city taxes this income wherever the farm or property is.`);
    else if (options.farmAndGainsInTypedAmount !== 'yes') notes.push(typedAmountUsedNote(num(options.otherIncome), farmAndGains));
  }
  const estimated = Math.max(0, num(options.estimatedPayments));
  lines['13'] = estimated;
  const payments: StatePayment[] = [];
  if (residenceWithheld > 0) payments.push({ id: 'withholding', line: '7a', label: 'Residence-city tax withheld (W-2 box 19)', amount: residenceWithheld, sourceIds: homeDocs.map(d => d.sourceId) });
  if (estimated > 0) payments.push({ id: 'estimated', line: '13', label: 'Estimated payments and credit from the prior year', amount: estimated });
  const credits: StateCredit[] = credit > 0 ? [{ id: 'other_cities', line: '6', label: 'Credit for tax paid to other municipalities', amount: credit, refundable: false }] : [];
  const net = r2(tax - credit - residenceWithheld - estimated);
  if (net > 0 && net <= SMALL_AMOUNT) notes.push(`A balance of ${money(net)} is $10 or less: RITA does not collect it (Form 37 line 16).`);
  if (net < 0) notes.push(`Overpayment of ${money(-net)}: ${residenceWithheld > 0 && -net > estimated ? 'tax withheld for your city above the tax is refunded on RITA Form 10A (or the city\'s refund request), not on the return' : 'refund or credit to next year on the return'}.${-net <= SMALL_AMOUNT ? ' Refunds of $10 or less are not paid.' : ''}`);
  return {
    locality: cities.map(p => p.locality).join(','),
    localityName: cities.map(p => cityName(p.locality!)).join('; '),
    residentStatus: ctx.residence.fullYearState && cities.length && cities.reduce((s, p) => s + p.days, 0) >= yearDays ? 'resident' : 'part_year',
    formName: Array.from(forms).join('; '),
    base: { label: 'Taxable income (qualifying wages and Schedule J income)', amount: cities.reduce((s, _, i) => s + lines[several ? `C${i + 1}-2` : '2'], 0) },
    taxBeforeCredits: tax,
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

// ---- Panels and modules.

const OH_MUNICIPAL_PANELS: StatePanelDef[] = [
  {
    key: 'oh-municipal-work', section: 'credits', title: 'Ohio municipal income tax: where you worked',
    officialTitle: 'RITA Form 37 Section A, Column 4 (workplace municipality); Form 10A',
    shortExplanation: 'One row per W-2 (1 for the first W-2) worked in a city or JEDD you did not live in: the city (name or code), and, to claim a refund of work-city tax, your workdays and the days your employer required you to work outside that city.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a work city',
    fields: [
      { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
      { key: 'workCity', label: 'City or JEDD you worked in (name or code)', kind: 'text' },
      { key: 'workdays', label: 'Workdays in the year', kind: 'number' },
      { key: 'daysOutside', label: 'Days worked outside that city', kind: 'number' },
    ],
  },
  {
    key: 'oh-municipal', section: 'credits', title: 'Ohio municipal income tax: other income and payments',
    officialTitle: 'RITA Form 37 Schedule J and line 13',
    shortExplanation: 'Schedule C and farm profit and ordinary gains on business property are taken from your federal return. Add rental, partnership and other income your city taxes (not interest, dividends, pensions or Social Security), and estimated payments to your residence city.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'otherIncome', label: 'Rental, partnership and other taxable income (Schedule J, not Schedule C)', kind: 'signed' },
      farmAndGainsInTypedAmountField('amount above'),
      { key: 'estimatedPayments', label: 'Estimated payments and prior-year credit (line 13 and 14)', kind: 'money' },
    ],
  },
  {
    key: 'oh-municipal-rates', section: 'credits', title: 'Ohio municipal income tax rates and credits',
    officialTitle: 'Rate, credit factor and credit rate of a municipality',
    shortExplanation: 'Only when the app asks: the city (name or code), its tax rate for the year (percent), and for your residence city outside RITA, its credit factor (percent of the credit allowed, e.g. 100) and credit rate (the rate up to which tax paid elsewhere is credited, percent). The city\'s tax office lists them.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a city',
    fields: [
      { key: 'city', label: 'City or JEDD (name or code)', kind: 'text' },
      { key: 'rate', label: 'Tax rate (percent, e.g. 2.5)', kind: 'number' },
      { key: 'creditFactor', label: 'Credit factor (percent, e.g. 100)', kind: 'number' },
      { key: 'creditRate', label: 'Credit rate (percent, e.g. 2.5)', kind: 'number' },
    ],
  },
];

const moduleReturn = (ctx: LocalContext): boolean => {
  const sr = ctx.stateReturn;
  return !!sr && sr.supported !== false && sr.engine === 'module';
};
const municipalWithheld = (ctx: LocalContext): number => r2(municipalDocs(ctx).reduce((s, d) => s + d.localTaxWithheld, 0));

export const OH_MUNICIPAL_WORK: LocalModule = {
  regime: 'OH.municipal',
  id: 'OH-municipal_work',
  state: 'OH',
  name: 'Ohio municipal income tax, work cities',
  form: 'Work-city tax (RITA Form 10A refund, or the city\'s refund request)',
  filedWith: 'own_return',
  localities: [],
  years: OH_MUNICIPAL_YEARS,
  tables: [OH_MUNICIPAL_TABLE],
  applies(ctx) {
    if (!moduleReturn(ctx)) return false;
    // Until every residence city is answered, box 19 cannot be split between residence and work cities.
    if (ctx.residence.periods.some(p => p.locality === null)) return false;
    return workJobs(ctx).length > 0;
  },
  compute: computeWorkCities,
  panels: [],
};

export const OH_MUNICIPAL: LocalModule = {
  regime: 'OH.municipal',
  id: 'OH-municipal',
  state: 'OH',
  name: 'Ohio municipal income tax',
  form: 'Municipal income tax return of the residence city (RITA Form 37, CCA or the city)',
  filedWith: 'own_return',
  get localities() { return ohMunicipalities(); },
  localityPattern: /^(\d{4}|R\d{3,4})$/,
  years: OH_MUNICIPAL_YEARS,
  tables: [OH_MUNICIPAL_TABLE],
  applies(ctx) {
    if (!moduleReturn(ctx) || !ctx.residence.periods.length) return false;
    const status = ctx.stateReturn!.residentStatus === 'resident' ? 'resident' : 'part_year';
    if (ctx.residence.periods.some(p => p.locality === null)) {
      const withheld = municipalWithheld(ctx);
      const income = (ctx.input.w2s || []).some(w => qualifyingWages(w) > 0) || otherTaxableIncome(ctx) > 0;
      if (!withheld && !income) return false;
      return { notFigured: 'Choose the Ohio municipality (city, village or JEDD) you lived in, or "none" for a township without municipal income tax (Primary State panel, and each Ohio residency period), so the municipal income tax can be figured. Until then no municipal tax is counted.', withheld, residentStatus: status };
    }
    const cities = citiesLivedIn(ctx);
    if (!cities.length || !ohMunicipalities().length) return cities.length > 0;
    const problems: string[] = [];
    const needsCredit = workJobs(ctx).length > 0;
    Array.from(new Set(cities.map(p => p.locality!))).forEach(code => {
      const rates = cityRates(ctx, code);
      if ('missing' in rates) problems.push(`the ${ctx.year} rate of ${cityName(code)} (${rates.missing})`);
      else if (needsCredit && rates.periods.some(p => p.creditFactor === null || p.creditRate === null)) problems.push(`the credit factor and credit rate of ${cityName(code)} (not in RITA's table)`);
    });
    if (problems.length) {
      const withheld = r2(municipalDocs(ctx).filter(d => forResidenceCity(ctx, d)).reduce((s, d) => s + d.localTaxWithheld, 0));
      return { notFigured: `Enter ${problems.join(' and ')} in "Ohio municipal income tax rates and credits"; the city's tax office lists them.`, withheld, residentStatus: status };
    }
    return true;
  },
  compute: computeResidenceCity,
  panels: OH_MUNICIPAL_PANELS,
};
