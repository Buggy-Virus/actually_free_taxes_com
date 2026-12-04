/**
 * Ohio school district income tax (WP-L2, regime OH.school_district) for tax years 2024, 2025 and 2026: Form SD 100,
 * School District Income Tax Return, one return for every school district lived in during the year, on the traditional
 * tax base (MAGI less exemptions) or the earned income tax base (wages and self-employment earnings, limited by MAGI).
 *
 * Sources, read 2026-12-04 on dam.assets.ohio.gov (tax.ohio.gov):
 * - 2025 SD 100 (individual/2025/sd100-bundle.pdf): lines 1-21, the Traditional Tax Base Schedule (lines 22-28), the
 *   Earned Income Tax Base Schedule (lines 29-38), the Schedule of School District Residency (residency factor) and the
 *   Schedule of School District Withholding.
 * - 2025 and 2024 IT 1040 / SD 100 booklets (it1040-booklet.pdf): "General Information for the SD 100" (who must file:
 *   only residents of a taxing district, for income received while a resident; withholding in error refunded on the SD
 *   100), "Ohio SD 100 - School District Income Tax Return" (line instructions, senior citizen credit of $50 per
 *   district for those 65 or older at the end of the year), "Guidance for Part-Year Residents of a School District"
 *   (Example 1: $65,000 x .3342 = $21,723; Example 2: $58,000 + $89,000 x .5863 - $9,000 x .5863 = $104,904). The 2024
 *   booklet numbers the same lines one higher from line 13 on (line 13 "amount previously paid" on amended returns,
 *   traditional schedule 23-29, earned income schedule 30-39, refund line 22); the 2024 SD 100 form itself could not
 *   be fetched, so its numbering is the booklet's.
 * - Rates and bases by district and year: src/local-rules/data/oh-school-district-rates.ts (loaded on demand).
 * - 2026: the SD 100 form and booklet are not published; the 2025 form is carried (note on the return) with the 2026
 *   rates of the employer withholding list.
 *
 * Who owes it: residents of a taxing school district, for the income received while living there (residency inputs:
 * `residentSchoolDistrict` for the year-end district, `schoolDistrict` of each Ohio residency period). Working in a
 * district never makes a nonresident owe it. W-2 box 20 only says which box 19 amount is school district withholding
 * ("SD" and the four-digit number, the number alone, or a name with "SCHOOL"); the rest of Ohio box 19 is municipal
 * tax (src/local-rules/oh-municipal.ts).
 *
 * Lines (2025 numbers; keys of `lines` use the year's own numbers, a column letter after the schedule lines: 22A):
 * 1 Ohio AGI (IT 1040 line 3), 2 business income deduction add-back (MAGI less line 1), 3 MAGI, 4 exemptions (IT 1040
 * line 4), 5 = 3 - 4 (not below 0), 6 traditional tax (28), 7 earned income tax (38), 8 = 6 + 7, 9 interest penalty (0),
 * 10 = 8 + 9, 11 school district tax withheld, 12 estimated and extension payments and carryforward (entered), 13 = 11
 * + 12, 15 = 13, 16 tax due, 19 overpayment, 20 credited forward (entered), 21 refund. Traditional column: 22 the
 * portion of line 5 received while a resident (full year: line 5; part year: line 5 x the residency factor, or the
 * amount entered), 23 lesser of 5 and 22, 24 rate, 25 = 23 x 24, 26 senior citizen credit $50, 27 = 25 - 26, 28 sum.
 * Earned income column: 29 federal wages (Form 1040 line 1z) received while a resident, 30 net earnings from
 * self-employment (Schedule SE line 4c) received while a resident, 31 = 29 + 30 (not below 0), 32 the portion of MAGI
 * received while a resident, 33 lesser of 31 and 32, 34 rate, 35 = 33 x 34, 36 senior credit, 37 = 35 - 36, 38 sum.
 * Part year: residency factor = days in the district / days in the year, four decimals; lines 22, 29, 30 and 32 are the
 * full-year amounts times the factor unless the amounts received in the district are entered ("Ohio school district
 * tax" panel, one row per district).
 *
 * Not figured (registry gaps): line 9 interest penalty (IT/SD 2210) and line 17 interest; amended-return lines;
 * spouses with different school district residency dates on a joint return (both are taken to have lived in the same
 * districts); school district withholding reported only in W-2 box 14 (enter it in box 19 with the SD number in box 20).
 */
import type { PersonRole, TaxYear } from '../types.js';
import { dollars, pos, r2 } from '../state-rules/common.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { daysInDistrict, districtUnanswered } from './residence.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';
import type { OhSchoolDistrictData } from './data/oh-school-district-rates.js';

export const OH_SD_TABLE = 'oh-school-district-rates';
const OHIO = 'https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/ohio_individual/individual/';

interface OhSdYearRules extends LocalYearRulesBase {
  /** Which year's line numbers the form uses (2024 numbers lines 13 and up one higher than 2025). */
  numbering: 2024 | 2025;
  /** Senior citizen credit per district (R.C. 5748.06). */
  seniorCredit: number;
}

const OH_SD_YEARS: Partial<Record<TaxYear, OhSdYearRules>> = {
  2024: { sources: [`${OHIO}2024/it1040-booklet.pdf`], numbering: 2024, seniorCredit: 50 },
  2025: { sources: [`${OHIO}2025/sd100-bundle.pdf`, `${OHIO}2025/it1040-booklet.pdf`], numbering: 2025, seniorCredit: 50 },
  2026: { sources: [`${OHIO}2025/sd100-bundle.pdf`, `${OHIO}2025/it1040-booklet.pdf`], numbering: 2025, seniorCredit: 50, carriedFrom: 2025 },
};

/** A district's tax for a year: rate (a fraction) and base. */
export interface OhDistrictRate { rate: number; base: 'T' | 'E' }

let parsedNames: { src: string; list: LocalityDef[] } | null = null;
const parsedRates = new Map<string, Map<string, OhDistrictRate>>();

/** The 611 school districts from the loaded table (code = four-digit SD number), or none before it loads. */
export function ohSchoolDistricts(): LocalityDef[] {
  const t = getLocalTable<OhSchoolDistrictData>(OH_SD_TABLE);
  if (!t) return [];
  if (!parsedNames || parsedNames.src !== t.data.names) {
    const list = t.data.names.split('|').map(e => {
      const [code, name] = e.split('=');
      return { code, name, aliases: [`${name} (${code})`, `SD ${code}`] };
    });
    parsedNames = { src: t.data.names, list };
  }
  return parsedNames.list;
}

/** A district's rate and base for the year, or null when it has no income tax that year (or the table is not loaded). */
export function ohDistrictRate(year: number, sd: string | null | undefined): OhDistrictRate | null {
  const t = getLocalTable<OhSchoolDistrictData>(OH_SD_TABLE);
  const src = t?.data.rates[year];
  if (!src || !sd) return null;
  let m = parsedRates.get(src);
  if (!m) {
    m = new Map();
    src.split('|').forEach(e => {
      const x = /^(\d{4}):(\d+)([TE])$/.exec(e);
      if (x) m!.set(x[1], { rate: Number(x[2]) / 10000, base: x[3] as 'T' | 'E' });
    });
    parsedRates.set(src, m);
  }
  return m.get(sd) || null;
}

const districtName = (sd: string): string => (ohSchoolDistricts().find(d => d.code === sd)?.name || 'School district') + ` (${sd})`;

/** True for a W-2 whose box 20 names school district withholding: "SD 4701", "SD#4701", "4701", or "... SCHOOL ...". */
export function isSchoolDistrictDoc(d: StateDocument): boolean {
  const n = (d.localityName || '').trim();
  return /^S\.?\s*D\.?(?![A-Z])/i.test(n) || /^\d{4}$/.test(n) || /SCHOOL/i.test(n);
}

/** School district withholding: Ohio W-2 box 19 whose box 20 names a school district. */
function sdWithheld(ctx: LocalContext): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && isSchoolDistrictDoc(d));
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

type Row = Record<string, unknown>;
const panelRows = (ctx: LocalContext, key: string): Row[] => ctx.panels.find(p => p.itemKey === key)?.rows || [];
const entered = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Age at the end of the year from an ISO date of birth (as the Ohio module reads it). */
const ageAtYearEnd = (dob: string | undefined, year: number): number | null => {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec((dob || '').trim());
  return m ? year - Number(m[1]) : null;
};

/** Line number of the year's form for a 2025 line number (2024: one higher from line 13 on). */
const lineOf = (n: number, numbering: 2024 | 2025): string => String(numbering === 2024 && n >= 13 ? n + 1 : n);

/** Residency factor: days in the district / days in the year, four decimals (Schedule of School District Residency). */
const factorOf = (days: number, yearDays: number): number => Math.round((days / yearDays) * 10000) / 10000;

/** Districts lived in during the year, in order of first residence, with their days. */
function districtsLived(ctx: LocalContext): { sd: string; days: number }[] {
  const out: { sd: string; days: number }[] = [];
  ctx.residence.periods.forEach(p => {
    if (!p.schoolDistrict || out.some(o => o.sd === p.schoolDistrict)) return;
    out.push({ sd: p.schoolDistrict, days: daysInDistrict(ctx.residence, p.schoolDistrict) });
  });
  return out;
}

function computeOhSd(ctx: LocalContext, rules: OhSdYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const S = sr.lines || {};
  const N = rules.numbering;
  const ln = (n: number) => lineOf(n, N);
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const set = (n: number, v: number) => { lines[ln(n)] = v; };
  const get = (n: number) => lines[ln(n)] || 0;

  // ---- Lines 1-5.
  set(1, dollars(num(S['3'])));
  set(2, dollars(num(S['MAGI']) - num(S['3'])));
  set(3, Math.max(0, get(1) + get(2)));
  set(4, dollars(num(S['4'])));
  set(5, Math.max(0, get(3) - get(4)));

  // ---- The district columns.
  const fed = ctx.federal;
  const wages = dollars(num(fed.incomeLines?.['1z']));
  const se = fed.otherTaxesCalc.scheduleSE || {};
  const seEarnings = dollars((['taxpayer', 'spouse'] as PersonRole[]).reduce((s, w) => s + num(se[w]?.['4c']), 0));
  const ages = [ageAtYearEnd(ctx.input.taxpayer?.dateOfBirth, ctx.year)]
    .concat(ctx.input.filingStatus === 'married_joint' ? [ageAtYearEnd(ctx.input.spouse?.dateOfBirth, ctx.year)] : []);
  const senior = ages.some(a => a !== null && a >= 65);
  const overrides = panelRows(ctx, 'oh-sd-amounts');
  const yearDays = ctx.residence.yearDays;
  const columns = { T: 0, E: 0 };
  const letters = 'ABCDEFGHIJ';
  const taxed: string[] = [];
  districtsLived(ctx).forEach(({ sd, days }) => {
    const r = ohDistrictRate(ctx.year, sd);
    if (!r) return;
    const full = ctx.residence.fullYearState && days >= yearDays;
    const factor = full ? 1 : factorOf(days, yearDays);
    const row = overrides.find(o => String(o.district || '').trim().replace(/\D/g, '') === sd) || {};
    const pick = (key: string, whole: number) => entered(row[key]) ? dollars(num(row[key])) : (full ? whole : dollars(whole * factor));
    const col = letters[columns[r.base]++] || String(columns[r.base]);
    const name = districtName(sd);
    const days$ = full ? 'all year' : `${days} days, residency factor ${factor.toFixed(4)}`;
    taxed.push(name);
    if (r.base === 'T') {
      const k = (n: number) => `${ln(n)}${col}`;
      lines[k(22)] = Math.min(get(5), Math.max(0, pick('magiLessExemptions', get(5))));
      lines[k(23)] = Math.min(get(5), lines[k(22)]);
      lines[`${k(24)}x10000`] = Math.round(r.rate * 10000);
      lines[k(25)] = dollars(lines[k(23)] * r.rate);
      lines[k(26)] = senior ? Math.min(rules.seniorCredit, lines[k(25)]) : 0;
      lines[k(27)] = Math.max(0, lines[k(25)] - lines[k(26)]);
      steps.push({ line: k(22), label: `${name}, traditional base (${days$}): MAGI less exemptions received while a resident`, amount: lines[k(22)] });
      steps.push({ line: k(25), label: `${name}: tax at ${(r.rate * 100).toFixed(2)}%`, amount: lines[k(25)] });
      if (lines[k(26)]) steps.push({ line: k(26), label: 'Senior citizen credit (65 or older at the end of the year)', amount: lines[k(26)] });
    } else {
      const k = (n: number) => `${ln(n)}${col}`;
      lines[k(29)] = pick('wages', wages);
      lines[k(30)] = pick('selfEmployment', seEarnings);
      lines[k(31)] = Math.max(0, lines[k(29)] + lines[k(30)]);
      lines[k(32)] = Math.min(get(3), Math.max(0, pick('magi', get(3))));
      lines[k(33)] = Math.min(lines[k(31)], lines[k(32)]);
      lines[`${k(34)}x10000`] = Math.round(r.rate * 10000);
      lines[k(35)] = dollars(lines[k(33)] * r.rate);
      lines[k(36)] = senior ? Math.min(rules.seniorCredit, lines[k(35)]) : 0;
      lines[k(37)] = Math.max(0, lines[k(35)] - lines[k(36)]);
      steps.push({ line: k(29), label: `${name}, earned income base (${days$}): wages received while a resident`, amount: lines[k(29)] });
      steps.push({ line: k(30), label: 'Net earnings from self-employment received while a resident', amount: lines[k(30)] });
      steps.push({ line: k(32), label: 'MAGI received while a resident', amount: lines[k(32)] });
      steps.push({ line: k(33), label: 'Earned income taxed (lesser of lines 31 and 32)', amount: lines[k(33)] });
      steps.push({ line: k(35), label: `${name}: tax at ${(r.rate * 100).toFixed(2)}%`, amount: lines[k(35)] });
      if (lines[k(36)]) steps.push({ line: k(36), label: 'Senior citizen credit (65 or older at the end of the year)', amount: lines[k(36)] });
    }
    if (!full && !entered(row.magiLessExemptions) && !entered(row.wages) && !entered(row.magi)) {
      notes.push(`${name}: the amounts received while you lived there are your full-year amounts times the residency factor ${factor.toFixed(4)} (booklet, "Guidance for Part-Year Residents of a School District"). If you know the exact amounts, enter them in "Ohio school district tax".`);
    }
  });
  const sum = (n: number) => Object.keys(lines).filter(k => new RegExp(`^${ln(n)}[A-J]$`).test(k)).reduce((s, k) => s + lines[k], 0);
  set(28, sum(27));
  set(38, sum(37));
  // Gross tax (lines 25 and 35) and the senior citizen credits (26 and 36), so the return shows the credit.
  const gross = sum(25) + sum(35);
  const seniorTotal = sum(26) + sum(36);
  set(6, get(28));
  set(7, get(38));
  set(8, get(6) + get(7));
  set(9, 0);
  set(10, get(8) + get(9));

  // ---- Payments.
  const wh = sdWithheld(ctx);
  const pay = panelRows(ctx, 'oh-school-district')[0] || {};
  set(11, dollars(wh.amount));
  set(12, dollars(pos(pay.estimatedPayments)));
  set(13, get(11) + get(12));
  if (N === 2024) lines['13'] = 0;
  set(15, get(13));
  set(16, Math.max(0, get(10) - get(15)));
  set(18, get(16));
  set(19, Math.max(0, get(15) - get(10)));
  set(20, Math.min(get(19), dollars(pos(pay.creditForward))));
  set(21, get(19) - get(20));

  const payments: StatePayment[] = [];
  if (get(11) > 0) payments.push({ id: 'withholding', line: ln(11), label: 'School district income tax withheld (W-2 box 19)', amount: get(11), sourceIds: wh.docs.map(d => d.sourceId) });
  if (get(12) > 0) payments.push({ id: 'estimated', line: ln(12), label: 'Estimated and extension payments, credit carryforward', amount: get(12) });
  const credits: StateCredit[] = seniorTotal > 0 ? [{ id: 'senior', line: `${ln(26)}/${ln(36)}`, label: 'Senior citizen credit ($50 per district)', amount: seniorTotal, refundable: false }] : [];
  // The credit for the next year's tax comes out of the overpayment, so it is a charge against the refund.
  const otherTaxes: StateLine[] = get(20) > 0 ? [{ line: ln(20), label: 'Overpayment credited to next year\'s school district tax', amount: get(20) }] : [];

  steps.unshift(
    { line: ln(1), label: 'Ohio adjusted gross income (IT 1040 line 3)', amount: get(1) },
    { line: ln(2), label: 'Business income deduction add-back', amount: get(2) },
    { line: ln(3), label: 'Modified adjusted gross income', amount: get(3) },
    { line: ln(4), label: 'Exemptions (IT 1040 line 4)', amount: get(4) },
    { line: ln(5), label: 'MAGI less exemptions', amount: get(5) },
  );
  steps.push(
    { line: ln(6), label: 'Tax of traditional base districts (line 28)', amount: get(6) },
    { line: ln(7), label: 'Tax of earned income base districts (line 38)', amount: get(7) },
    { line: ln(10), label: 'School district income tax', amount: get(10) },
    { line: ln(11), label: 'School district tax withheld', amount: get(11), sourceIds: wh.docs.map(d => d.sourceId) },
  );

  const res = ctx.residence;
  const status: LocalComputation['residentStatus'] = !taxed.length ? 'non_resident' : res.fullYearState && districtsLived(ctx).length === 1 ? 'resident' : 'part_year';
  if (!taxed.length) {
    notes.push(res.periods.length
      ? 'You did not live in a school district with an income tax this year, so you owe no school district income tax. File the SD 100 to get back the school district tax withheld (booklet, "What If My Employer Withheld School District Tax in Error?"), and give your employer a new Form IT 4 with your school district.'
      : 'You did not live in Ohio this year, so you owe no school district income tax (school district number 9999). File the SD 100 to get back the school district tax withheld, and give your employer a new Form IT 4.');
  }
  if (wh.amount > 0) notes.push('School district withholding is the Ohio W-2 box 19 amounts whose box 20 names a school district (SD and the four-digit number); the other Ohio box 19 amounts are municipal income tax.');
  return {
    locality: districtsLived(ctx).map(d => d.sd).filter(sd => ohDistrictRate(ctx.year, sd)).join(','),
    localityName: taxed.join(', '),
    residentStatus: status,
    base: get(7) > 0 && get(6) === 0
      ? { label: 'SD 100: earned income received while a resident', amount: sum(33) }
      : { label: 'SD 100 line 5: MAGI less exemptions', amount: get(5) },
    taxBeforeCredits: gross,
    credits,
    otherTaxes,
    payments,
    lines,
    steps,
    notes,
  };
}

const OH_SD_PANELS: StatePanelDef[] = [
  {
    key: 'oh-school-district', section: 'credits', title: 'Ohio school district tax payments (SD 100)',
    officialTitle: 'SD 100 lines 12 and 20',
    shortExplanation: 'Your school district comes from the Primary State panel (and each Ohio residency period). Enter here any school district estimated or extension payments and last year\'s overpayment credited to this year, and the part of an overpayment to credit to next year.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'estimatedPayments', label: 'Estimated and extension payments, and credit carried forward from last year (SD 100 line 12)', kind: 'money' },
      { key: 'creditForward', label: 'Overpayment to credit to next year\'s school district tax (line 20)', kind: 'money' },
    ],
  },
  {
    key: 'oh-sd-amounts', section: 'credits', title: 'Ohio school district: amounts received while living in the district',
    officialTitle: 'SD 100 lines 22, 29, 30 and 32 (part-year residents of a district)',
    shortExplanation: 'Only if you lived in a taxing school district for part of the year and know the exact amounts received while living there. Blank amounts are your full-year amounts times the residency factor (days in the district / days in the year).',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a school district',
    fields: [
      { key: 'district', label: 'School district number (four digits)', kind: 'text' },
      { key: 'magiLessExemptions', label: 'Traditional base: MAGI less exemptions received while a resident (line 22)', kind: 'money' },
      { key: 'wages', label: 'Earned income base: wages received while a resident (line 29)', kind: 'money' },
      { key: 'selfEmployment', label: 'Earned income base: net earnings from self-employment while a resident (line 30)', kind: 'signed' },
      { key: 'magi', label: 'Earned income base: MAGI received while a resident (line 32)', kind: 'money' },
    ],
  },
];

export const OH_SCHOOL_DISTRICT: LocalModule<OhSdYearRules> = {
  regime: 'OH.school_district',
  id: 'OH-school_district',
  state: 'OH',
  name: 'Ohio school district income tax',
  form: 'Ohio SD 100',
  filedWith: 'own_return',
  localities: [],
  schoolDistricts: { list: ohSchoolDistricts, pattern: /^\d{4}$/, label: 'Ohio school district where you lived on December 31 (name or four-digit SD number)' },
  years: OH_SD_YEARS,
  tables: [OH_SD_TABLE],
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    const withheld = sdWithheld(ctx).amount;
    const res = ctx.residence;
    if (!res.periods.length) return withheld > 0;
    const status = sr.residentStatus === 'resident' ? 'resident' : 'part_year';
    if (districtUnanswered(res)) {
      return { notFigured: 'Choose the Ohio school district you lived in (Primary State panel, and each Ohio residency period), so the school district income tax (Form SD 100) can be figured. Until then no school district tax is counted.', withheld, residentStatus: status };
    }
    const known = ohSchoolDistricts();
    if (known.length && res.periods.some(p => !known.some(d => d.code === p.schoolDistrict))) {
      return { notFigured: 'Every Ohio resident lives in one of Ohio\'s school districts: choose yours from the list (by name or four-digit SD number), so the school district income tax (Form SD 100) can be figured.', withheld, residentStatus: status };
    }
    if (!known.length) return true; // table not loaded: the engine says so
    const taxing = districtsLived(ctx).some(d => ohDistrictRate(ctx.year, d.sd));
    return taxing || withheld > 0;
  },
  compute: computeOhSd,
  panels: OH_SD_PANELS,
};
