/**
 * Metropolitan Commuter Transportation Mobility Tax on self-employment earnings (WP-L1, regime NY.mctmt) for tax years
 * 2024, 2025 and 2026, figured as a local return beside the New York State return: IT-201 lines 54a-54e, IT-203 lines
 * 52b-52f.
 *
 * Sources, read 2026-12-04 on tax.ny.gov:
 * - IT-201-I 2024 and 2025 (pdf/<year>/inc/it201i_<year>.pdf), lines 54a-54e: the zones (Zone 1: the five counties of
 *   New York City; Zone 2: Dutchess, Nassau, Orange, Putnam, Rockland, Suffolk, Westchester), the threshold (an
 *   individual's net earnings from self-employment allocated to a zone over $50,000, each spouse on their own), rates
 *   0.60% (Zone 1) and 0.34% (Zone 2), and the examples.
 * - IT-203-I 2025, lines 52b-52f (the same rules for part-year and nonresidents).
 * - 2026: IT-2105-I (2026): the same zones and rates, with the threshold raised to $150,000 per zone. The 2026 IT-201
 *   is not published; the line method is carried from 2025 (noted).
 *
 * Who owes it: a self-employed individual (sole proprietor, partner) with net earnings from self-employment allocated to
 * a zone over the threshold, resident or not. The allocation to each zone is entered per source in the panel "MCTMT
 * (self-employment in the MCTD)": the Schedule SE net earnings of a business wholly in a zone, the IT-203-A share of a
 * business both in and out of a zone, or a partner's IT-204-IP line 29b / 29c share. No credit offsets the MCTMT.
 *
 * Not figured (registry gaps): Form IT-203-A (the business allocation is entered), START-UP NY (IT-6-SNY), estimated
 * MCTMT payments (entered with the State estimated payments, IT-201 line 75).
 */
import type { TaxYear } from '../types.js';
import { dollars, panelRows, pos } from '../state-rules/common.js';
import type { StateLine, StatePanelDef } from '../state-rules/types.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase } from './types.js';

const PDF = 'https://www.tax.ny.gov/pdf';

interface MctmtYearRules extends LocalYearRulesBase {
  /** An individual's allocated net earnings in a zone must be more than this. */
  threshold: number;
  zone1Rate: number;
  zone2Rate: number;
  provisional?: string;
}

const MCTMT_YEARS: Partial<Record<TaxYear, MctmtYearRules>> = {
  2024: { sources: [`${PDF}/2024/inc/it201i_2024.pdf`, `${PDF}/2024/inc/it203i_2024.pdf`], threshold: 50000, zone1Rate: 0.006, zone2Rate: 0.0034 },
  2025: { sources: [`${PDF}/2025/inc/it201i_2025.pdf`, `${PDF}/2025/inc/it203i_2025.pdf`], threshold: 50000, zone1Rate: 0.006, zone2Rate: 0.0034 },
  2026: {
    sources: [`${PDF}/2026/it2105i_2026.pdf`, `${PDF}/2025/inc/it201i_2025.pdf`],
    threshold: 150000, zone1Rate: 0.006, zone2Rate: 0.0034,
    provisional: 'The 2026 IT-201 is not published yet: the MCTMT threshold ($150,000 of net earnings allocated to a zone) and the rates (0.60%, 0.34%) are from IT-2105-I (2026); the line method is carried from 2025. Check the 2026 instructions before filing.',
  },
};

interface MctmtRow { owner: 'taxpayer' | 'spouse'; zone1: number; zone2: number }

function mctmtRows(ctx: LocalContext): MctmtRow[] {
  return panelRows(ctx, 'ny-mctmt').map(r => ({
    owner: r.owner === 'spouse' ? 'spouse' as const : 'taxpayer' as const,
    zone1: pos(r.zone1),
    zone2: pos(r.zone2),
  })).filter(r => r.zone1 > 0 || r.zone2 > 0);
}

/** Each spouse's allocated net earnings by zone, and the bases of IT-201 lines 54a and 54b (only amounts over the threshold). */
export function mctmtBases(rows: MctmtRow[], threshold: number): { zone1: number; zone2: number; byOwner: Record<string, { zone1: number; zone2: number }> } {
  const byOwner: Record<string, { zone1: number; zone2: number }> = {};
  rows.forEach(r => {
    const o = byOwner[r.owner] || (byOwner[r.owner] = { zone1: 0, zone2: 0 });
    o.zone1 += r.zone1;
    o.zone2 += r.zone2;
  });
  const sum = (zone: 'zone1' | 'zone2') => Object.values(byOwner).reduce((t, o) => t + (o[zone] > threshold ? dollars(o[zone]) : 0), 0);
  return { zone1: sum('zone1'), zone2: sum('zone2'), byOwner };
}

function computeMctmt(ctx: LocalContext, rules: MctmtYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const it203 = sr.residentStatus !== 'resident';
  const F = it203 ? { a: '52b', b: '52c', c: '52d', d: '52e', e: '52f' } : { a: '54a', b: '54b', c: '54c', d: '54d', e: '54e' };
  const bases = mctmtBases(mctmtRows(ctx), rules.threshold);
  const lines: Record<string, number> = {};
  const notes: string[] = [];
  Object.entries(bases.byOwner).forEach(([owner, o]) => {
    const p = owner === 'spouse' ? 'SP-' : '';
    lines[`${p}zone1`] = dollars(o.zone1);
    lines[`${p}zone2`] = dollars(o.zone2);
    (['zone1', 'zone2'] as const).forEach(z => {
      if (o[z] > 0 && o[z] <= rules.threshold) notes.push(`${owner === 'spouse' ? 'Your spouse\'s' : 'Your'} net earnings allocated to Zone ${z === 'zone1' ? 1 : 2} (${dollars(o[z])}) are not more than $${rules.threshold.toLocaleString('en-US')}: no MCTMT for that zone.`);
    });
  });
  lines[F.a] = bases.zone1;
  lines[F.b] = bases.zone2;
  lines[F.c] = dollars(lines[F.a] * rules.zone1Rate);
  lines[F.d] = dollars(lines[F.b] * rules.zone2Rate);
  lines[F.e] = lines[F.c] + lines[F.d];
  const lbl = (n: string) => `${it203 ? 'IT-203' : 'IT-201'} line ${n}`;
  const steps: StateLine[] = [
    { line: F.a, label: `MCTMT net earnings base, Zone 1 (${lbl(F.a)})`, amount: lines[F.a] },
    { line: F.b, label: `MCTMT net earnings base, Zone 2 (${lbl(F.b)})`, amount: lines[F.b] },
    { line: F.c, label: `MCTMT Zone 1 (${(rules.zone1Rate * 100).toFixed(2)}%)`, amount: lines[F.c] },
    { line: F.d, label: `MCTMT Zone 2 (${(rules.zone2Rate * 100).toFixed(2)}%)`, amount: lines[F.d] },
    { line: F.e, label: `Total MCTMT (${lbl(F.e)})`, amount: lines[F.e] },
  ];
  notes.push('Estimated MCTMT payments are made with your New York State estimated payments (IT-2105) and counted on the State return (IT-201 line 75, IT-203 line 65); no credit reduces the MCTMT.');
  if (rules.provisional) notes.push(rules.provisional);
  return {
    // Not tied to a place of residence: the zones are where the business is carried on.
    locality: '',
    localityName: '',
    residentStatus: sr.residentStatus === 'resident' ? 'resident' : sr.residentStatus === 'part_year' ? 'part_year' : 'non_resident',
    base: { label: 'Net earnings from self-employment allocated to the MCTD (over the threshold)', amount: lines[F.a] + lines[F.b] },
    taxBeforeCredits: lines[F.e],
    credits: [],
    otherTaxes: [],
    payments: [],
    lines,
    steps,
    notes,
  };
}

const MCTMT_PANELS: StatePanelDef[] = [
  {
    key: 'ny-mctmt', section: 'other-income', title: 'MCTMT (self-employment in the MCTD)',
    officialTitle: 'IT-201 lines 54a-54b; IT-203 lines 52b-52c',
    shortExplanation: 'Self-employed in New York City or Dutchess, Nassau, Orange, Putnam, Rockland, Suffolk or Westchester: one row per business or partnership, with the net earnings from self-employment allocated to each zone (all of it if the business is only in that zone; Form IT-203-A or the partnership\'s IT-204-IP share otherwise).',
    ratingKey: 'credits-other-dependents', size: 'lg', repeatable: true, addLabel: 'Add a business or partnership',
    fields: [
      { key: 'owner', label: 'Whose earnings', kind: 'select', options: [['taxpayer', 'You'], ['spouse', 'Spouse']] },
      { key: 'source', label: 'Business or partnership', kind: 'text' },
      { key: 'zone1', label: 'Net earnings allocated to Zone 1 (New York City)', kind: 'money' },
      { key: 'zone2', label: 'Net earnings allocated to Zone 2 (Dutchess, Nassau, Orange, Putnam, Rockland, Suffolk, Westchester)', kind: 'money' },
    ],
  },
];

export const NY_MCTMT: LocalModule<MctmtYearRules> = {
  regime: 'NY.mctmt',
  id: 'NY-mctmt',
  state: 'NY',
  name: 'Metropolitan commuter transportation mobility tax (MCTMT)',
  form: 'IT-201 lines 54a-54e; IT-203 lines 52b-52f',
  filedWith: 'state_return',
  localities: [],
  years: MCTMT_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    return mctmtRows(ctx).length > 0;
  },
  compute: computeMctmt,
  panels: MCTMT_PANELS,
};
