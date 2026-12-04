/**
 * Yonkers (WP-L1) for tax years 2024, 2025 and 2026, figured as local returns beside the New York State return:
 * - NY.yonkers_resident: the Yonkers resident income tax surcharge, IT-201 line 55 (the Yonkers worksheet), or for a
 *   part-year Yonkers resident Form IT-360.1 Part 5 (IT-201 line 57, IT-203 line 54); Yonkers tax withheld on IT-201
 *   line 74 / IT-203 line 64.
 * - NY.yonkers_nonresident: the Yonkers nonresident earnings tax, Form Y-203 (IT-201 line 56, IT-203 line 53), on wages
 *   earned in Yonkers and net earnings from self-employment there while not a Yonkers resident.
 *
 * Sources, read 2026-12-04 on tax.ny.gov:
 * - IT-201-I 2024 and 2025 (pdf/<year>/inc/it201i_<year>.pdf): line 55 and the Yonkers worksheet (lines a-o, 16.75%),
 *   lines 56, 57, 74.
 * - IT-360.1 and IT-360.1-I 2024 and 2025: Part 1 Column C, Part 5 lines 56-77 and the income percentage worksheet.
 * - Y-203 and Y-203-I 2024 and 2025: lines 1-6, the exclusion table by months of nonresidence, Schedule A (wages
 *   allocated by days worked in Yonkers), the 0.5% rate.
 * - IT-203-I 2025: lines 53, 54, 64.
 * - 2026: IT-2105-I (2026) gives the Yonkers resident rate 16.75% and keeps Form Y-203; the 2026 IT-201, IT-360.1 and
 *   Y-203 are not published, so the worksheet, Part 5 and the Y-203 exclusion table are carried from 2025 (noted).
 *
 * Who owes it: a Yonkers resident or part-year resident from the residency inputs (`residentLocality`, a period's
 * `locality`); a nonresident of Yonkers who entered wages earned in Yonkers or Yonkers self-employment earnings (panel
 * "Yonkers nonresident earnings"). Never from W-2 box 20: box 20 only says that a box 19 amount is Yonkers tax.
 *
 * Lines:
 * - Line 55 (full-year Yonkers resident on IT-201): m = line 46 less lines b-i (Empire State child credit 63, IT-216
 *   child care credit 64, NYS EIC 65, NYC school tax credits 69 and 69a); o = m x 16.75%.
 * - IT-360.1 Part 5: full-year NYS resident, line 65 = line 46 less lines 57-63 (as above), 74 = 65 x the income
 *   percentage (line 20 Column C / Column A, four places), 77 = 74 x 16.75%; part-year NYS resident, line 72 = IT-203
 *   line 44 less IT-203-ATT line 8, plus IT-203-ATT line 33, less IT-203-ATT lines 9 and 10 and IT-203 lines 60 and 60a;
 *   75 = 72 x the income percentage; 77 = 75 x 16.75%.
 * - Y-203 (one for each spouse with Yonkers earnings): line 1 wages earned in Yonkers (Schedule A: wages x days worked
 *   in Yonkers / days worked, four places), 2 net earnings from self-employment in Yonkers (entered), 4 the exclusion
 *   ($3,000 / $2,000 / $1,000 by line 3b up to $30,000, prorated by months of nonresidence), 6 = line 5 x 0.5%.
 *
 * Not figured (registry gaps): a joint return with only one Yonkers resident spouse (special condition code Y1), spouses
 * with different Yonkers periods, IT-214, IT-209, IT-272 and IT-201-ATT line 13 credits, the STAR reconciliation
 * (IT-119) on the worksheet, START-UP NY wages, Schedule C business allocation (the Yonkers part of self-employment is
 * entered), the Y-203 limitation to the resident surcharge.
 */
import type { LocalReturnCalculation, TaxYear } from '../types.js';
import { dollars, num, panelRows, pos } from '../state-rules/common.js';
import { periodsLabel } from '../state-rules/residency.js';
import type { StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { cityColumn, nycMonths, nyLocalWithholding, round4, stateFigures } from './ny-nyc.js';
import { periodsIn, statusIn, unanswered } from './residence.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';

const PDF = 'https://www.tax.ny.gov/pdf';
export const YONKERS_LOCALITY: LocalityDef = { code: 'YONKERS', name: 'Yonkers', aliases: ['City of Yonkers'] };
const RATE = 0.1675;

interface YonkersYearRules extends LocalYearRulesBase {
  /** Note for a year whose forms are not published. */
  provisional?: string;
}

const PROVISIONAL_2026 = 'The 2026 IT-201, IT-360.1 and Y-203 are not published yet: the Yonkers resident rate 16.75% is the one IT-2105-I (2026) gives; the Yonkers worksheet, IT-360.1 Part 5 and the Y-203 exclusion table and 0.5% rate are carried from 2025. Check the 2026 instructions before filing.';

const RESIDENT_YEARS: Partial<Record<TaxYear, YonkersYearRules>> = {
  2024: { sources: [`${PDF}/2024/inc/it201i_2024.pdf`, `${PDF}/2024/inc/it360_1i_2024.pdf`] },
  2025: { sources: [`${PDF}/2025/inc/it201i_2025.pdf`, `${PDF}/2025/inc/it360_1i_2025.pdf`, `${PDF}/2025/inc/it203i_2025.pdf`] },
  2026: { sources: [`${PDF}/2026/it2105i_2026.pdf`, `${PDF}/2025/inc/it201i_2025.pdf`, `${PDF}/2025/inc/it360_1i_2025.pdf`], provisional: PROVISIONAL_2026 },
};
const NONRESIDENT_YEARS: Partial<Record<TaxYear, YonkersYearRules>> = {
  2024: { sources: [`${PDF}/2024/inc/y203i_2024.pdf`, `${PDF}/2024/inc/y203_2024_fill_in.pdf`] },
  2025: { sources: [`${PDF}/2025/inc/y203i_2025.pdf`, `${PDF}/2025/inc/y203_2025_fill_in.pdf`] },
  2026: { sources: [`${PDF}/2026/it2105i_2026.pdf`, `${PDF}/2025/inc/y203i_2025.pdf`], provisional: PROVISIONAL_2026 },
};

/** The NYC school tax credits on the NYC return (worksheet line h, Part 5 lines 61a and 71b). */
function nycSchoolCredits(ctx: LocalContext, it203: boolean): number {
  const nyc = ctx.localReturns.find(r => r.id === 'NY-nyc_resident' && r.supported) as LocalReturnCalculation | undefined;
  if (!nyc) return 0;
  return it203 ? pos(nyc.lines['60']) + pos(nyc.lines['60a']) : pos(nyc.lines['69']) + pos(nyc.lines['69a']);
}

function computeYonkersResident(ctx: LocalContext, rules: YonkersYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const L = sr.lines || {};
  const S = stateFigures(ctx);
  const partYear = statusIn(ctx.residence, 'YONKERS') === 'part_year';
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const st = (line: string, label: string) => steps.push({ line, label, amount: lines[line] || 0 });
  const periods = periodsIn(ctx.residence, 'YONKERS');
  const F = S.it203 ? { py: '54', wh: '64' } : { py: '57', wh: '74' };
  let tax = 0;
  let base = 0;
  if (!partYear) {
    // ---- IT-201 line 55, Yonkers worksheet.
    lines['YW-a'] = num(L['46']);
    lines['YW-b'] = pos(L['63']);
    lines['YW-d'] = pos(L['64']);
    lines['YW-e'] = pos(L['65']);
    lines['YW-h'] = nycSchoolCredits(ctx, false);
    lines['YW-j'] = lines['YW-b'] + lines['YW-d'] + lines['YW-e'] + lines['YW-h'];
    lines['YW-l'] = lines['YW-j'];
    lines['YW-m'] = Math.max(0, lines['YW-a'] - lines['YW-l']);
    lines['YW-o'] = dollars(lines['YW-m'] * RATE);
    lines['55'] = lines['YW-o'];
    tax = lines['55'];
    base = lines['YW-m'];
    st('YW-a', 'Total New York State taxes (line 46)'); st('YW-j', 'Refundable NYS credits subtracted (lines b-i)');
    st('YW-m', 'Net New York State tax'); st('55', 'Yonkers resident income tax surcharge (16.75%)');
  } else {
    // ---- IT-360.1 Part 5.
    const col = cityColumn(ctx, S, 'YONKERS');
    Object.assign(lines, col.lines);
    const pct = col.a20 > 0 ? Math.min(1, Math.max(0, round4(col.city20 / col.a20))) : (col.city20 > 0 ? 1 : 0);
    lines['360-73-x10000'] = Math.round(pct * 10000);
    if (!S.it203) {
      lines['360-56'] = num(L['46']);
      lines['360-57'] = pos(L['63']);
      lines['360-58'] = pos(L['64']);
      lines['360-59'] = pos(L['65']);
      lines['360-61a'] = nycSchoolCredits(ctx, false);
      lines['360-64'] = lines['360-57'] + lines['360-58'] + lines['360-59'] + lines['360-61a'];
      lines['360-65'] = Math.max(0, lines['360-56'] - lines['360-64']);
      lines['360-74'] = dollars(lines['360-65'] * pct);
      base = lines['360-74'];
    } else {
      lines['360-66'] = num(L['44']);
      lines['360-67'] = pos(L['47']);
      lines['360-68'] = Math.max(0, lines['360-66'] - lines['360-67']);
      lines['360-69'] = num(L['49']);
      lines['360-70'] = lines['360-68'] + lines['360-69'];
      lines['360-71'] = pos(L['ATT-9']) + pos(L['ATT-10']);
      lines['360-71b'] = nycSchoolCredits(ctx, true);
      lines['360-71c'] = lines['360-71'] + lines['360-71b'];
      lines['360-72'] = Math.max(0, lines['360-70'] - lines['360-71c']);
      lines['360-75'] = dollars(lines['360-72'] * pct);
      base = lines['360-75'];
    }
    lines['360-77'] = dollars(base * RATE);
    lines[F.py] = lines['360-77'];
    tax = lines['360-77'];
    st('360-20A', 'New York AGI, all year (IT-360.1 line 20, Column A)'); st('360-20C', 'New York AGI of the Yonkers resident period (Column C)');
    st(S.it203 ? '360-72' : '360-65', 'Net New York State tax'); st(S.it203 ? '360-75' : '360-74', `Net state tax times the income percentage (${pct.toFixed(4)})`);
    st('360-77', `Part-year Yonkers resident income tax surcharge (${S.it203 ? 'IT-203 line 54' : 'IT-201 line 57'})`);
    notes.push(`Part-year Yonkers resident (${periodsLabel(periods, ctx.year)}): Form IT-360.1 Part 5. Column C counts the income items of your Yonkers residency periods (W-2 state wages and items you assigned to a period; other items split by days); the New York modifications are split by days in Yonkers.`);
  }
  if (pos(L['71']) > 0) notes.push('Other refundable credits you entered on line 71 (IT-201-ATT) are not subtracted on the Yonkers worksheet (line i is IT-201-ATT line 13 only): check the surcharge if part of them is line 13.');
  if (S.code === '2') notes.push('Joint return: the surcharge assumes you and your spouse were both Yonkers residents for the same period. If only one of you was (special condition code Y1) or your periods differ, it is figured separately; the app does not figure that.');

  const wh = nyLocalWithholding(ctx, 'YONKERS');
  lines[F.wh] = dollars(wh.amount);
  const payments: StatePayment[] = wh.amount > 0
    ? [{ id: 'withholding', line: F.wh, label: 'Yonkers tax withheld (W-2 box 19, box 20 Yonkers)', amount: lines[F.wh], sourceIds: wh.docs.map(d => d.sourceId) }]
    : [];
  st(F.wh, 'Yonkers tax withheld');
  if (rules.provisional) notes.push(rules.provisional);
  return {
    locality: 'YONKERS',
    localityName: 'Yonkers',
    residentStatus: partYear ? 'part_year' : 'resident',
    ...(partYear ? { residencyLabel: periodsLabel(periods, ctx.year) } : {}),
    base: { label: partYear ? 'IT-360.1 Part 5: net state tax for the Yonkers resident period' : 'Yonkers worksheet line m: net New York State tax', amount: base },
    taxBeforeCredits: tax,
    credits: [],
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

export const NY_YONKERS_RESIDENT: LocalModule<YonkersYearRules> = {
  regime: 'NY.yonkers_resident',
  id: 'NY-yonkers_resident',
  state: 'NY',
  name: 'Yonkers resident income tax surcharge',
  form: 'IT-201 lines 55, 57, 74; IT-360.1 Part 5',
  filedWith: 'state_return',
  localities: [YONKERS_LOCALITY],
  years: RESIDENT_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module' || sr.residentStatus === 'non_resident') return false;
    const withheld = nyLocalWithholding(ctx, 'YONKERS').amount;
    if (unanswered(ctx.residence)) {
      // The NYC return asks for the locality; this one only names Yonkers withholding left uncounted.
      return withheld > 0 ? { notFigured: 'Did you live in Yonkers? Choose your locality (Primary State or residency panel) so the Yonkers surcharge or nonresident earnings tax can be figured.', withheld, residentStatus: sr.residentStatus === 'part_year' ? 'part_year' : 'resident' } : false;
    }
    return statusIn(ctx.residence, 'YONKERS') !== 'non_resident';
  },
  compute: computeYonkersResident,
  panels: [],
};

// ---- Form Y-203.

/** Y-203 exclusion table: by months of nonresidence (1-12), for line 3b up to $10,000, $20,000 and $30,000. */
const EXCLUSION: [number, number[]][] = [
  [10000, [250, 500, 750, 1000, 1250, 1500, 1750, 2000, 2250, 2500, 2750, 3000]],
  [20000, [167, 333, 500, 667, 833, 1000, 1167, 1333, 1500, 1667, 1833, 2000]],
  [30000, [83, 167, 250, 333, 417, 500, 583, 667, 750, 833, 917, 1000]],
];

/** Y-203 line 4: the allowable exclusion for line 3b and the months of nonresidence. */
export function yonkersExclusion(earnings: number, months: number): number {
  if (earnings <= 0 || months < 1) return 0;
  const row = EXCLUSION.find(([limit]) => earnings <= limit);
  return row ? row[1][Math.min(12, months) - 1] : 0;
}

/** The days of the year outside the given periods, as periods. */
function outside(periods: { startDay: number; endDay: number }[], yearDays: number): { startDay: number; endDay: number }[] {
  const out: { startDay: number; endDay: number }[] = [];
  let next = 1;
  periods.slice().sort((a, b) => a.startDay - b.startDay).forEach(p => {
    if (p.startDay > next) out.push({ startDay: next, endDay: p.startDay - 1 });
    next = Math.max(next, p.endDay + 1);
  });
  if (next <= yearDays) out.push({ startDay: next, endDay: yearDays });
  return out;
}

interface Y203Row { owner: 'taxpayer' | 'spouse'; employer: string; wages: number; daysWorked: number; yonkersDays: number; selfEmployment: number }

function y203Rows(ctx: LocalContext): Y203Row[] {
  return panelRows(ctx, 'ny-yonkers-nonresident').map(r => ({
    owner: r.owner === 'spouse' ? 'spouse' as const : 'taxpayer' as const,
    employer: String(r.employer || ''),
    wages: pos(r.wages),
    daysWorked: pos(r.daysWorked),
    yonkersDays: pos(r.yonkersDays),
    selfEmployment: pos(r.selfEmployment),
  })).filter(r => r.wages > 0 || r.selfEmployment > 0);
}

function computeY203(ctx: LocalContext, rules: YonkersYearRules): LocalComputation {
  const S = stateFigures(ctx);
  const lines: Record<string, number> = {};
  const steps: StateLine[] = [];
  const notes: string[] = [];
  const yonkersStatus = statusIn(ctx.residence, 'YONKERS');
  const months = yonkersStatus === 'part_year' ? nycMonths(outside(periodsIn(ctx.residence, 'YONKERS'), ctx.residence.yearDays), ctx.year) : 12;
  const F = S.it203 ? { tax: '53', wh: '64' } : { tax: '56', wh: '74' };
  let total = 0;
  let base = 0;
  (['taxpayer', 'spouse'] as const).forEach(owner => {
    const rows = y203Rows(ctx).filter(r => r.owner === owner);
    if (!rows.length) return;
    const p = owner === 'spouse' ? 'Y203-SP-' : 'Y203-';
    let wages = 0;
    rows.forEach((r, i) => {
      if (r.daysWorked > 0) {
        const ratio = Math.min(1, round4(r.yonkersDays / r.daysWorked));
        lines[`${p}A${i + 1}-20-x10000`] = Math.round(ratio * 10000);
        lines[`${p}A${i + 1}-22`] = dollars(r.wages * ratio);
        wages += lines[`${p}A${i + 1}-22`];
      } else {
        wages += dollars(r.wages);
      }
    });
    lines[`${p}1`] = wages;
    lines[`${p}2`] = dollars(rows.reduce((t, r) => t + r.selfEmployment, 0));
    lines[`${p}3`] = lines[`${p}1`] + lines[`${p}2`];
    lines[`${p}3b`] = lines[`${p}3`];
    lines[`${p}4`] = yonkersExclusion(lines[`${p}3b`], months);
    lines[`${p}5`] = Math.max(0, lines[`${p}3b`] - lines[`${p}4`]);
    lines[`${p}6`] = dollars(lines[`${p}5`] * 0.005);
    total += lines[`${p}6`];
    base += lines[`${p}5`];
    const who = owner === 'spouse' ? 'Spouse\'s Y-203' : 'Y-203';
    steps.push({ line: `${p}3b`, label: `${who}: wages and self-employment earnings in Yonkers`, amount: lines[`${p}3b`] });
    steps.push({ line: `${p}4`, label: `${who}: exclusion (${months} months of nonresidence)`, amount: lines[`${p}4`] });
    steps.push({ line: `${p}6`, label: `${who}: nonresident earnings tax (0.5%)`, amount: lines[`${p}6`] });
  });
  lines[F.tax] = total;
  steps.push({ line: F.tax, label: `Yonkers nonresident earnings tax (${S.it203 ? 'IT-203 line 53' : 'IT-201 line 56'})`, amount: total });
  // Yonkers withholding goes to the resident return when there is one (one line on the state form).
  const claim = yonkersStatus === 'non_resident';
  const wh = claim ? nyLocalWithholding(ctx, 'YONKERS') : { amount: 0, docs: [] };
  if (claim) { lines[F.wh] = dollars(wh.amount); steps.push({ line: F.wh, label: 'Yonkers tax withheld', amount: lines[F.wh] }); }
  const payments: StatePayment[] = wh.amount > 0
    ? [{ id: 'withholding', line: F.wh, label: 'Yonkers tax withheld (W-2 box 19, box 20 Yonkers)', amount: lines[F.wh], sourceIds: wh.docs.map(d => d.sourceId) }]
    : [];
  if (yonkersStatus === 'part_year') notes.push(`You were a Yonkers resident for part of the year: Form Y-203 covers only the wages and earnings of your nonresident period (enter only those), and the exclusion is prorated to ${months} months of nonresidence.`);
  notes.push('A Yonkers nonresident never pays more than the resident surcharge would be (Y-203-I, "Limitation on tax"); the app does not figure that comparison. START-UP NY wages (line 3a) and the Schedule C business allocation are not figured: enter the Yonkers part of self-employment earnings.');
  if (rules.provisional) notes.push(rules.provisional);
  return {
    locality: 'YONKERS',
    localityName: 'Yonkers',
    residentStatus: 'non_resident',
    base: { label: 'Y-203 line 5: taxable Yonkers earnings', amount: base },
    taxBeforeCredits: total,
    credits: [],
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

const Y203_PANELS: StatePanelDef[] = [
  {
    key: 'ny-yonkers-nonresident', section: 'other-income', title: 'Yonkers nonresident earnings (Form Y-203)',
    officialTitle: 'Y-203 lines 1-2, Schedule A',
    shortExplanation: 'If you worked in Yonkers (or had a business there) while not living in Yonkers: one row per job or business. Enter the days worked to allocate the wages (Schedule A); leave the days blank if all of the wages were earned in Yonkers.',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a Yonkers job or business',
    fields: [
      { key: 'owner', label: 'Whose earnings', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'employer', label: 'Employer or business', kind: 'text' },
      { key: 'wages', label: 'Wages of this job while not a Yonkers resident (Schedule A line 21)', kind: 'money' },
      { key: 'daysWorked', label: 'Days worked at this job (line 14)', kind: 'number' },
      { key: 'yonkersDays', label: 'Days worked in Yonkers (line 18)', kind: 'number' },
      { key: 'selfEmployment', label: 'Net earnings from self-employment in Yonkers (line 2)', kind: 'money' },
    ],
  },
];

export const NY_YONKERS_NONRESIDENT: LocalModule<YonkersYearRules> = {
  regime: 'NY.yonkers_nonresident',
  id: 'NY-yonkers_nonresident',
  state: 'NY',
  name: 'Yonkers nonresident earnings tax',
  form: 'Form Y-203 (IT-201 line 56, IT-203 line 53)',
  filedWith: 'state_return',
  localities: [YONKERS_LOCALITY],
  years: NONRESIDENT_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    const status = sr.residentStatus === 'non_resident' ? 'non_resident' : unanswered(ctx.residence) ? null : statusIn(ctx.residence, 'YONKERS');
    if (status === 'resident') return false;
    const rows = y203Rows(ctx).length > 0;
    const withheld = nyLocalWithholding(ctx, 'YONKERS').amount;
    if (status === null) return rows ? { notFigured: 'Choose your locality (Primary State or residency panel) so the Yonkers nonresident earnings tax can be figured.', residentStatus: 'non_resident' } : false;
    if (rows) return true;
    // Yonkers tax withheld with no Yonkers residence and no Yonkers earnings entered: the Y-203 cannot be figured.
    if (status === 'non_resident' && withheld > 0) {
      return { notFigured: 'Yonkers tax was withheld (W-2 box 19, box 20 Yonkers) but you did not live in Yonkers: if you worked there, enter the wages earned in Yonkers in "Yonkers nonresident earnings (Form Y-203)"; if you lived there, choose Yonkers as your locality.', withheld, residentStatus: 'non_resident' };
    }
    return false;
  },
  compute: computeY203,
  panels: Y203_PANELS,
};
