/**
 * Pennsylvania local earned income tax under Act 32 of 2008 (WP-L2, regime PA.act32_eit) for tax years 2024, 2025 and
 * 2026: the Taxpayer Annual Local Earned Income Tax Return (DCED form CLGS-32-1), one column per spouse ("Combining
 * income is NOT permitted"), figured as a local return beside the PA-40.
 *
 * Sources, read 2026-12-04 on dced.pa.gov and apps.dced.pa.gov:
 * - CLGS-32-1 (04/2024) with its instructions (dced.pa.gov/download/gclgs-32-1-2014f-pdf/?wpdmdl=57777): lines 1-19,
 *   rounding to whole dollars, the "Local Worksheet (Moved During the Year)" (income prorated by the time at each
 *   residence), the Line 10 worksheet (withholding at a work location's nonresident rate above the home resident rate is
 *   not credited), the Line 12 credits (Philadelphia wage tax paid, taxes paid to other states above the PA rate and to
 *   political subdivisions outside Pennsylvania; never more than the tax).
 * - Rates by PSD code: src/local-rules/data/pa-eit-rates.ts (DCED official tax registers 2025 and 2026, loaded on
 *   demand). 2024, and a PSD whose rate changed after January 1 of the year, need the rate entered ("Pennsylvania local
 *   earned income tax rates" panel): the register shows only the new rate.
 *
 * Who owes it: residents of a Pennsylvania PSD (municipality and school district) other than Philadelphia, on the
 * earned income and net profits received while living there; the PSD code comes from the residency inputs
 * (`residentLocality`, each Pennsylvania residency period's `locality`), never from W-2 box 20. Philadelphia residents
 * pay the Philadelphia wage tax instead (PA.philadelphia_wage).
 *
 * Lines, per person (keys `A-` for the taxpayer, `B-` for the spouse): 1 gross compensation (PA-40 line 1a of the
 * person: W-2 box 16 of PA W-2s, box 1 plus elective deferrals of others), 2 unreimbursed employee business expenses
 * (PA-40 line 1b), 3 other earned income (0), 4 = 1 - 2 + 3, 5 net profit and 6 net loss (PA-40 line 4 of the person),
 * 7 = 5 - 6 (not below 0), 8 = 4 + 7, 9 = line 8 x the resident rate of each PSD lived in, times the share of the
 * Pennsylvania residence spent there (days), 10 local EIT withheld (W-2 box 19 not named for Philadelphia or the LST,
 * less the Line 10 worksheet disallowance), 11 estimated payments and credit from the prior year (entered), 12 credits
 * (Philadelphia wage tax withheld, plus the other credits entered; not more than line 9), 13 = 10 + 11 + 12, 14 refund,
 * 16 balance due. Totals of both columns: 9, 10, 11, 12, 13, 14, 16.
 *
 * Not figured (registry gaps): a nonresident of Pennsylvania (the nonresident EIT withheld at work is copied from box 19
 * as the tax); income of a part-year Pennsylvania resident earned in Pennsylvania while living elsewhere (the PA-40
 * amounts are taken as received while resident); low-income exemptions (noted); penalty and interest (lines 17-18);
 * credits to a spouse or the next year (line 15).
 */
import type { PersonRole, TaxYear } from '../types.js';
import { dollars, pos, r2 } from '../state-rules/common.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';
import type { PaEitData } from './data/pa-eit-rates.js';

export const PA_EIT_TABLE = 'pa-eit-rates';
export const PHILADELPHIA_PSD = '510101';
const CLGS = 'https://dced.pa.gov/download/gclgs-32-1-2014f-pdf/?wpdmdl=57777';
const REGISTER = 'https://apps.dced.pa.gov/munstats-public/ReportInformation2.aspx?report=EitWithCollector_Dyn_Excel&type=O';

interface PaEitYearRules extends LocalYearRulesBase {
  /** False when the year's register is not in the table (every rate is entered). */
  register: boolean;
}

const PA_EIT_YEARS: Partial<Record<TaxYear, PaEitYearRules>> = {
  2024: { sources: [CLGS], register: false },
  2025: { sources: [CLGS, REGISTER], register: true },
  2026: { sources: [CLGS, REGISTER], register: true },
};

/** W-2 box 20 names of the Philadelphia wage tax and of the local services tax (the rest of PA box 19 is EIT). */
export const isPhiladelphiaDoc = (d: StateDocument): boolean => /PHIL/i.test(d.localityName || '');
export const isLstDoc = (d: StateDocument): boolean => /\bLST\b|LOCAL\s*SERV|\bEMS?T\b|\bOPT\b|OCC\w*\s*PRIV/i.test(d.localityName || '');
const isEitDoc = (d: StateDocument): boolean => !isPhiladelphiaDoc(d) && !isLstDoc(d);

interface Psd { code: string; name: string; index: number; municipality: number; schoolDistrict: number }
let parsed: { src: string; list: LocalityDef[]; byCode: Map<string, Psd> } | null = null;

function psdTable(): { list: LocalityDef[]; byCode: Map<string, Psd> } {
  const t = getLocalTable<PaEitData>(PA_EIT_TABLE);
  if (!t) return { list: [], byCode: new Map() };
  if (!parsed || parsed.src !== t.data.psds) {
    const counties = t.data.counties.split('|');
    const muns = t.data.muns.split('|').map(m => { const [n, c] = m.split('~'); return `${n}, ${counties[Number(c)]} COUNTY`; });
    const sds = t.data.sds.split('|');
    const byCode = new Map<string, Psd>();
    const list: LocalityDef[] = t.data.psds.split('|').map((e, index) => {
      const [code, m, s] = e.split(':');
      const name = `${muns[Number(m)]} (${sds[Number(s)]})`;
      byCode.set(code, { code, name, index, municipality: Number(m), schoolDistrict: Number(s) });
      return { code, name, aliases: [`PSD ${code}`] };
    });
    parsed = { src: t.data.psds, list, byCode };
  }
  return parsed;
}

/** The PSD codes (Pennsylvania localities of residence) from the loaded table. */
export function paPsds(): LocalityDef[] {
  return psdTable().list;
}

/** A PSD code's name and the municipality and school district it lies in (indexes into the table), or null. */
export function paPsd(psd: string | null | undefined): { name: string; municipality: number; schoolDistrict: number } | null {
  const p = psd ? psdTable().byCode.get(psd) : undefined;
  return p ? { name: p.name, municipality: p.municipality, schoolDistrict: p.schoolDistrict } : null;
}

/** A PSD's register rates for the year (fractions), or null when the year or the code is not in the table. */
export function paEitRate(year: number, psd: string | null | undefined): { resident: number; nonresident: number; changed: string | null; lie: number } | null {
  const t = getLocalTable<PaEitData>(PA_EIT_TABLE);
  const y = t?.data.years[year];
  const p = psd ? psdTable().byCode.get(psd) : undefined;
  if (!y || !p) return null;
  const f = (y.rates.split('|')[p.index] || '').split('/').map(Number);
  const ch = y.changed.split('|').find(e => e.startsWith(`${psd}:`));
  return { resident: f[0] / 10000, nonresident: f[1] / 10000, changed: ch ? ch.slice(7) : null, lie: Math.max(f[2] || 0, f[3] || 0) };
}

type Row = Record<string, unknown>;
const rows = (ctx: LocalContext, key: string): Row[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const digits = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

/** The rate to use for a PSD: the entered rate (percent), else the register's, unless it changed during the year. */
function rateFor(ctx: LocalContext, rules: PaEitYearRules, psd: string): { rate: number; entered: boolean } | { missing: string } {
  const row = rows(ctx, 'pa-eit-rates').find(r => digits(r.psd) === psd && entered(r.rate));
  if (row) return { rate: num(row.rate) / 100, entered: true };
  if (!rules.register) return { missing: `the ${ctx.year} rates are not in the app` };
  const r = paEitRate(ctx.year, psd);
  if (!r) return { missing: 'it is not in the DCED register' };
  if (r.changed) return { missing: `its rate changed on ${r.changed}/${ctx.year} (the register shows only the new rate, ${(r.resident * 100).toFixed(2)}%)` };
  return { rate: r.resident, entered: false };
}

/** Local withholding of a person's documents by kind. */
function withheld(ctx: LocalContext, pick: (d: StateDocument) => boolean, who?: PersonRole): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && pick(d) && (!who || d.owner === who));
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

const people = (ctx: LocalContext): PersonRole[] => ctx.input.filingStatus === 'married_joint' ? ['taxpayer', 'spouse'] : ['taxpayer'];

/** Pennsylvania periods of residence outside Philadelphia, with their PSD codes. */
const eitPeriods = (ctx: LocalContext) => ctx.residence.periods.filter(p => p.locality !== PHILADELPHIA_PSD);

function computePaEit(ctx: LocalContext, rules: PaEitYearRules): LocalComputation {
  const S = ctx.stateReturn!.lines || {};
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const res = ctx.residence;
  const paDays = res.periods.reduce((s, p) => s + p.days, 0);
  const periods = eitPeriods(ctx);
  const opts = rows(ctx, 'pa-eit')[0] || {};
  const work = rows(ctx, 'pa-eit-work');
  const totals = { tax: 0, wh: 0, est: 0, credit: 0 };
  const whDocs: string[] = [];

  // ---- A nonresident of Pennsylvania: the EIT withheld at work is the tax (not figured).
  if (!res.periods.length) {
    const wh = withheld(ctx, isEitDoc);
    lines['10'] = dollars(wh.amount);
    lines['9'] = lines['10'];
    notes.push('You did not live in Pennsylvania: the local earned income tax withheld where you work (W-2 box 19) is the nonresident tax of that place, which the app does not figure. It is shown as the tax, so this return neither refunds nor asks for anything.');
    return {
      locality: '', localityName: Array.from(new Set(wh.docs.map(d => d.localityName))).join(', '), residentStatus: 'non_resident',
      base: { label: 'Not figured: W-2 box 19 copied as the tax', amount: 0 }, taxBeforeCredits: lines['9'], credits: [], otherTaxes: [],
      payments: lines['10'] ? [{ id: 'withholding', line: '10', label: 'Local earned income tax withheld (W-2 box 19)', amount: lines['10'], sourceIds: wh.docs.map(d => d.sourceId) }] : [],
      lines, steps: [{ line: '10', label: 'Local earned income tax withheld, shown as the tax', amount: lines['10'] }], notes,
    };
  }

  const homePsd = periods.length ? periods[periods.length - 1].locality! : '';
  const homeRate = (() => { const r = homePsd ? rateFor(ctx, rules, homePsd) : null; return r && 'rate' in r ? r.rate : 0; })();
  const lie: string[] = [];
  people(ctx).forEach((who, i) => {
    const P = i === 0 ? 'A' : 'B';
    const k = (n: string) => `${P}-${n}`;
    const name = who === 'taxpayer' ? 'You' : 'Your spouse';
    lines[k('1')] = dollars(num(S[`${who}-1a`]));
    lines[k('2')] = dollars(num(S[`${who}-1b`]));
    lines[k('3')] = 0;
    lines[k('4')] = lines[k('1')] - lines[k('2')] + lines[k('3')];
    const biz = dollars(num(S[`${who}-4`]));
    lines[k('5')] = Math.max(0, biz);
    lines[k('6')] = Math.max(0, -biz);
    lines[k('7')] = Math.max(0, lines[k('5')] - lines[k('6')]);
    lines[k('8')] = lines[k('4')] + lines[k('7')];
    // Line 9: each PSD's rate on the share of the year's Pennsylvania income received while living there.
    let tax = 0;
    const seen = new Set<string>();
    periods.forEach(per => {
      const psd = per.locality!;
      if (seen.has(psd)) return;
      seen.add(psd);
      const days = periods.filter(x => x.locality === psd).reduce((s, x) => s + x.days, 0);
      const r = rateFor(ctx, rules, psd) as { rate: number; entered: boolean };
      const base = days >= paDays ? lines[k('8')] : dollars(lines[k('8')] * days / paDays);
      const t = dollars(base * r.rate);
      lines[k(`8-${psd}`)] = base;
      lines[k(`9-${psd}`)] = t;
      lines[`rate-${psd}x10000`] = Math.round(r.rate * 1000000) / 100;
      tax += t;
      const info = paEitRate(ctx.year, psd);
      if (info && info.lie > 0 && !lie.includes(psd)) lie.push(psd);
    });
    lines[k('9')] = tax;
    // Line 10: EIT withheld, less the Line 10 worksheet disallowance for a work place taxing nonresidents above the home rate.
    const wh = withheld(ctx, isEitDoc, who);
    let disallowed = 0;
    wh.docs.forEach(d => {
      const row = work.find(w => Number(w.w2) === d.ref + 1 && entered(w.workPsd));
      if (!row) return;
      const nr = paEitRate(ctx.year, digits(row.workPsd))?.nonresident || 0;
      if (nr > homeRate) disallowed += Math.min(d.localTaxWithheld, dollars(d.localWages * (nr - homeRate)));
    });
    lines[k('10')] = dollars(wh.amount - disallowed);
    if (disallowed > 0) lines[k('10-disallowed')] = dollars(disallowed);
    whDocs.push(...wh.docs.map(d => d.sourceId));
    lines[k('11')] = dollars(pos(i === 0 ? opts.estimatedPayments : opts.spouseEstimatedPayments));
    const phl = withheld(ctx, isPhiladelphiaDoc, who).amount;
    const other = pos(i === 0 ? opts.otherCredits : opts.spouseOtherCredits);
    lines[k('12')] = Math.min(lines[k('9')], dollars(phl + other));
    lines[k('13')] = lines[k('10')] + lines[k('11')] + lines[k('12')];
    lines[k('14')] = Math.max(0, lines[k('13')] - lines[k('9')]);
    lines[k('16')] = Math.max(0, lines[k('9')] - lines[k('13')]);
    totals.tax += lines[k('9')]; totals.wh += lines[k('10')]; totals.est += lines[k('11')]; totals.credit += lines[k('12')];
    steps.push(
      { line: k('4'), label: `${name}: taxable earned income (compensation less unreimbursed expenses)`, amount: lines[k('4')] },
      { line: k('7'), label: `${name}: taxable net profit`, amount: lines[k('7')] },
      { line: k('9'), label: `${name}: local earned income tax`, amount: lines[k('9')] },
      { line: k('10'), label: `${name}: local earned income tax withheld${disallowed ? ' (less the Line 10 worksheet)' : ''}`, amount: lines[k('10')], sourceIds: wh.docs.map(d => d.sourceId) },
    );
    if (lines[k('12')]) steps.push({ line: k('12'), label: `${name}: Philadelphia wage tax and other credits (not more than the tax)`, amount: lines[k('12')] });
  });
  lines['9'] = totals.tax; lines['10'] = totals.wh; lines['11'] = totals.est; lines['12'] = totals.credit;
  lines['13'] = totals.wh + totals.est + totals.credit;
  lines['14'] = people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-14`], 0);
  lines['16'] = people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-16`], 0);

  const psds = Array.from(new Set(periods.map(p => p.locality!)));
  const label = (psd: string) => `${psdTable().byCode.get(psd)?.name || 'PSD'} (${psd})`;
  psds.forEach(psd => {
    const r = rateFor(ctx, rules, psd) as { rate: number; entered: boolean };
    notes.push(`${label(psd)}: resident rate ${(r.rate * 100).toFixed(2)}%${r.entered ? ' (entered)' : ` (DCED official register ${ctx.year})`}.`);
  });
  if (psds.length > 1 || periods.some(p => p.days < paDays) || paDays < res.yearDays) {
    notes.push('You lived in more than one place: each PSD\'s tax is on the share of your earned income for the time you lived there (days), as the "Local Worksheet (Moved During the Year)" prorates it. File a return with the tax collector of each place you lived.');
  }
  if (res.periods.some(p => p.locality === PHILADELPHIA_PSD)) notes.push('No earned income tax for the time you lived in Philadelphia: Philadelphia residents pay the Philadelphia wage tax instead.');
  if (lie.length) notes.push(`${lie.map(label).join(', ')} has a low-income exemption in the DCED register; if your earned income is under it, ask the tax collector for the exemption (not figured).`);
  if (lines['12']) notes.push('Line 12: Philadelphia wage tax withheld (W-2 box 19 named for Philadelphia) is a credit against this tax, never more than the tax; no refund of Philadelphia tax comes from this return.');
  const credits: StateCredit[] = lines['12'] ? [{ id: 'line12', line: '12', label: 'Philadelphia wage tax and other credits (line 12)', amount: lines['12'], refundable: false }] : [];
  const payments: StatePayment[] = [];
  if (lines['10']) payments.push({ id: 'withholding', line: '10', label: 'Local earned income tax withheld (W-2 box 19)', amount: lines['10'], sourceIds: whDocs });
  if (lines['11']) payments.push({ id: 'estimated', line: '11', label: 'Quarterly estimated payments and credit from the prior year', amount: lines['11'] });
  const full = res.fullYearState && psds.length === 1 && !res.periods.some(p => p.locality === PHILADELPHIA_PSD);
  return {
    locality: psds.join(','),
    localityName: psds.map(label).join('; '),
    residentStatus: full ? 'resident' : 'part_year',
    base: { label: 'CLGS-32-1 line 8: taxable earned income and net profit', amount: people(ctx).reduce((s, _, i) => s + lines[`${i ? 'B' : 'A'}-8`], 0) },
    taxBeforeCredits: lines['9'],
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

const PA_EIT_PANELS: StatePanelDef[] = [
  {
    key: 'pa-eit', section: 'credits', title: 'Pennsylvania local earned income tax (CLGS-32-1)',
    officialTitle: 'Taxpayer Annual Local Earned Income Tax Return lines 11 and 12',
    shortExplanation: 'Your PSD code (municipality and school district) comes from the Primary State panel and each Pennsylvania residency period. Enter estimated payments and the credits of line 12 other than Philadelphia wage tax (tax paid to another state above the PA rate, or to a city outside Pennsylvania), each person separately.',
    ratingKey: 'credits-other-dependents', size: 'lg',
    fields: [
      { key: 'estimatedPayments', label: 'Your quarterly estimated payments and credit from the prior year (line 11)', kind: 'money' },
      { key: 'otherCredits', label: 'Your out-of-state or outside-Pennsylvania city credits (line 12, without Philadelphia wage tax)', kind: 'money' },
      { key: 'spouseEstimatedPayments', label: 'Spouse: quarterly estimated payments and prior-year credit (line 11)', kind: 'money' },
      { key: 'spouseOtherCredits', label: 'Spouse: out-of-state or outside-Pennsylvania city credits (line 12)', kind: 'money' },
    ],
  },
  {
    key: 'pa-eit-rates', section: 'credits', title: 'Pennsylvania local earned income tax rates',
    officialTitle: 'CLGS-32-1 line 9 rate',
    shortExplanation: 'Only when the app asks: the total resident rate (municipality plus school district) of a PSD code for this year, in percent, from your tax collector or DCED Municipal Statistics.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: 'Add a rate',
    fields: [
      { key: 'psd', label: 'PSD code (six digits)', kind: 'text' },
      { key: 'rate', label: 'Total resident rate (percent, e.g. 1.7)', kind: 'number' },
    ],
  },
  {
    key: 'pa-eit-work', section: 'credits', title: 'Pennsylvania local earned income tax: where you worked',
    officialTitle: 'CLGS-32-1 Line 10 worksheet',
    shortExplanation: 'Only if you work in a place whose nonresident rate is higher than your home rate: the W-2 (1 for the first W-2) and the PSD code of the work place. The withholding above your home rate is not credited.',
    ratingKey: 'credits-other-dependents', size: 'sm', repeatable: true, addLabel: 'Add a work place',
    fields: [
      { key: 'w2', label: 'W-2 number (1 = first W-2)', kind: 'number' },
      { key: 'workPsd', label: 'PSD code of the work place', kind: 'text' },
    ],
  },
];

export const PA_ACT32_EIT: LocalModule<PaEitYearRules> = {
  regime: 'PA.act32_eit',
  id: 'PA-act32_eit',
  state: 'PA',
  name: 'Pennsylvania local earned income tax',
  form: 'Taxpayer Annual Local Earned Income Tax Return (CLGS-32-1)',
  filedWith: 'own_return',
  get localities() { return paPsds(); },
  localityPattern: /^\d{6}$/,
  years: PA_EIT_YEARS,
  tables: [PA_EIT_TABLE],
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    const wh = withheld(ctx, isEitDoc).amount;
    const res = ctx.residence;
    if (!res.periods.length) return wh > 0;
    const status = sr.residentStatus === 'resident' ? 'resident' : 'part_year';
    if (res.periods.some(p => p.locality === null)) {
      return { notFigured: 'Choose the Pennsylvania municipality and school district (PSD code) you lived in (Primary State panel, and each Pennsylvania residency period), so the local earned income tax (CLGS-32-1) can be figured. Until then no local earned income tax is counted.', withheld: wh, residentStatus: status };
    }
    const known = paPsds();
    if (!known.length) return true; // table not loaded: the engine says so
    if (res.periods.some(p => !known.some(l => l.code === p.locality))) {
      return { notFigured: 'Every Pennsylvania address has a PSD code (municipality and school district): choose yours from the list, so the local earned income tax can be figured.', withheld: wh, residentStatus: status };
    }
    const periods = eitPeriods(ctx);
    if (!periods.length) return wh > 0;
    const rules = (PA_EIT_YEARS as Record<number, PaEitYearRules>)[ctx.year];
    if (rules) {
      const missing = Array.from(new Set(periods.map(p => p.locality!))).map(psd => ({ psd, r: rateFor(ctx, rules, psd) })).filter(x => 'missing' in x.r);
      if (missing.length) {
        return { notFigured: `Enter the ${ctx.year} total resident earned income tax rate of ${missing.map(m => `PSD ${m.psd}`).join(', ')} in "Pennsylvania local earned income tax rates": ${missing.map(m => (m.r as { missing: string }).missing).join('; ')}. Your tax collector or DCED Municipal Statistics lists it.`, withheld: wh, residentStatus: status };
      }
    }
    return true;
  },
  compute: computePaEit,
  panels: PA_EIT_PANELS,
};
