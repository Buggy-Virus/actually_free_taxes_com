/**
 * Maryland county and Baltimore City income tax (WP-L1, regime MD.county): Form 502 lines 28-33 for tax years 2024,
 * 2025 and 2026, figured as a local return beside the Maryland state return (which keeps lines 1-27).
 *
 * Sources, read 2026-12-04 on marylandcomptroller.gov:
 * - 2024 and 2025 resident booklets (content/dam/mdcomp/tax/instructions/2024/Resident-Booklet.pdf,
 *   2025/resident-booklet.pdf), Instruction 19 (local tax rate chart, notes on Anne Arundel and Frederick counties,
 *   worksheets 19A local tax, 19B local earned income credit, 19C local poverty level credit), the Anne Arundel County
 *   tax table and Tax Computation Worksheet Schedules (19D), Instruction 26(o) (part-year residents).
 * - Forms 502 and 502CR for 2024 and 2025 with the 502CR instructions (Part A lines 11-18, Part BB).
 * - 2026: no Form 502 or booklet. Rates from the Central Payroll Bureau memo "2026 Maryland State and Local Withholding
 *   Information" (Attachment 1), checked against the Department of Legislative Services table of local income tax rates;
 *   the method (worksheets 19A-19D, Part A lines 11-18) is carried from 2025 and the return says so.
 *   Rates: src/local-rules/data/md-county-rates.ts (loaded on demand).
 *
 * Who owes it: every Maryland resident and part-year resident (Form 502), at the rate of the county or Baltimore City
 * lived in on the last day of the year (a part-year resident: the last day of Maryland residence). The county comes from
 * the residency inputs (`residentLocality`, a period's `locality`), never from W-2 box 20. Nonresidents pay the 2.25%
 * special nonresident tax on Form 505 instead (figured by the state module, src/state-rules/md.ts, line 17 of 505NR).
 *
 * Lines (the Maryland state return supplies line 20, the credits it entered on lines 22 and 23, Worksheet 18B and the
 * income factor):
 * - 28 local tax: line 20 times the county rate (Worksheet 19A); Frederick: one rate on all of line 20, chosen by its
 *   level; Anne Arundel: the tax table under $100,000 (each row the schedule at the row's midpoint), Worksheet 19D at
 *   $100,000 or more.
 * - 29 local earned income credit (19B), when line 22 has a credit: federal EIC (times the income factor for a part-year
 *   resident) times 10 times the local rate (Anne Arundel .0270).
 * - 30 local poverty level credit (19C), when line 23 has a credit: Worksheet 18B line 2 times the local rate (Anne
 *   Arundel .0270), times the income factor for a part-year resident.
 * - 31 Form 502CR Part BB line 1: for each state, Part A line 18 = line 16 - line 17, with line 11 = line 28, line 12 =
 *   the local tax on Part A line 3 (the county's rate for that income), line 13 = 11 - 12, line 14 = 10 + 13, line 16 =
 *   lesser of 15 and 14. The excess over the local tax is not refunded.
 * - 32 = 29 + 30 + 31; 33 = 28 - 32, not below zero (the engine limits the credits to the tax in that order).
 * Payments: local tax withheld in W-2 box 19 of Maryland W-2s. Box 17 usually holds the State and county withholding
 * together (Form 502 line 40 in 2024, 41 from 2025, "Maryland and local tax withheld"); the State return counts box 17
 * and this return box 19, and the combined bottom line (`combined`) shows Form 502 as filed.
 *
 * Not figured (registry gaps): spouses domiciled in different counties on a joint return ("separate jurisdictions"),
 * military filers (Instruction 29), tax paid to another state's localities on 502CR Part A line 15, Form 515.
 */
import type { TaxYear } from '../types.js';
import { dollars, pos, r2 } from '../state-rules/common.js';
import { mdScheduleTax } from '../state-rules/md.js';
import type { StateCredit, StateLine, StatePayment } from '../state-rules/types.js';
import { lastLocality } from './residence.js';
import { getLocalTable } from './tables.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';
import type { MdCountyRate, MdCountyRateData } from './data/md-county-rates.js';

export const MD_COUNTY_TABLE = 'md-county-rates';
const COMP = 'https://www.marylandcomptroller.gov/content/dam/mdcomp';

/** The 24 local jurisdictions: 23 counties and Baltimore City. */
export const MD_COUNTIES: LocalityDef[] = [
  { code: 'ALLEGANY', name: 'Allegany County', aliases: ['Allegany'] },
  { code: 'ANNE_ARUNDEL', name: 'Anne Arundel County', aliases: ['Anne Arundel'] },
  { code: 'BALTIMORE_CITY', name: 'Baltimore City', aliases: ['City of Baltimore'] },
  { code: 'BALTIMORE_COUNTY', name: 'Baltimore County' },
  { code: 'CALVERT', name: 'Calvert County', aliases: ['Calvert'] },
  { code: 'CAROLINE', name: 'Caroline County', aliases: ['Caroline'] },
  { code: 'CARROLL', name: 'Carroll County', aliases: ['Carroll'] },
  { code: 'CECIL', name: 'Cecil County', aliases: ['Cecil'] },
  { code: 'CHARLES', name: 'Charles County', aliases: ['Charles'] },
  { code: 'DORCHESTER', name: 'Dorchester County', aliases: ['Dorchester'] },
  { code: 'FREDERICK', name: 'Frederick County', aliases: ['Frederick'] },
  { code: 'GARRETT', name: 'Garrett County', aliases: ['Garrett'] },
  { code: 'HARFORD', name: 'Harford County', aliases: ['Harford'] },
  { code: 'HOWARD', name: 'Howard County', aliases: ['Howard'] },
  { code: 'KENT', name: 'Kent County', aliases: ['Kent'] },
  { code: 'MONTGOMERY', name: 'Montgomery County', aliases: ['Montgomery'] },
  { code: 'PRINCE_GEORGES', name: 'Prince George\'s County', aliases: ['Prince Georges', 'Prince George\'s', 'PG County'] },
  { code: 'QUEEN_ANNES', name: 'Queen Anne\'s County', aliases: ['Queen Annes', 'Queen Anne\'s'] },
  { code: 'ST_MARYS', name: 'St. Mary\'s County', aliases: ['Saint Marys', 'St Marys', 'St. Mary\'s', 'Saint Mary\'s County'] },
  { code: 'SOMERSET', name: 'Somerset County', aliases: ['Somerset'] },
  { code: 'TALBOT', name: 'Talbot County', aliases: ['Talbot'] },
  { code: 'WASHINGTON', name: 'Washington County', aliases: ['Washington'] },
  { code: 'WICOMICO', name: 'Wicomico County', aliases: ['Wicomico'] },
  { code: 'WORCESTER', name: 'Worcester County', aliases: ['Worcester'] },
];

interface MdLocalYearRules extends LocalYearRulesBase {
  /** Form 502 line for "Maryland and local tax withheld". */
  withheldLine: string;
  /** Note for a year whose form is not published. */
  provisional?: string;
}

const MD_LOCAL_YEARS: Partial<Record<TaxYear, MdLocalYearRules>> = {
  2024: { sources: [`${COMP}/tax/instructions/2024/Resident-Booklet.pdf`, `${COMP}/tax/forms/2024/502.pdf`, `${COMP}/tax/forms/2024/502CR.pdf`], withheldLine: '40' },
  2025: { sources: [`${COMP}/tax/instructions/2025/resident-booklet.pdf`, `${COMP}/tax/forms/2025/502.pdf`, `${COMP}/tax/forms/2025/502cr.pdf`], withheldLine: '41' },
  2026: {
    sources: [`${COMP}/md/state-payroll/memos/2026/2026-maryland-state-and-local-withholding-information.pdf`, 'https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf'],
    withheldLine: '41',
    provisional: 'The 2026 Form 502 and booklet are not published yet: the county rates are the 2026 rates the Comptroller published for withholding (Allegany 3.20%, Kent 3.30%, Anne Arundel and Frederick as in 2025); the worksheets (19A-19D, 502CR Part A) are carried from 2025. Check the 2026 booklet before filing.',
  },
};

const isJointStatus = (code: string | undefined): boolean => code === '2' || code === '4' || code === '5';

/** Anne Arundel County tax: the tax table under $100,000 (the schedule at the row's midpoint), Worksheet 19D above. */
export function anneArundelTax(taxable: number, steps: { over: number; rate: number }[]): number {
  if (taxable <= 0) return 0;
  if (taxable >= 100000) return dollars(mdScheduleTax(taxable, steps));
  // Rows: $0-$50, $50-$75, $75-$100, then $50 wide.
  const [low, width] = taxable < 50 ? [0, 50] : taxable < 100 ? [Math.floor(taxable / 25) * 25, 25] : [Math.floor(taxable / 50) * 50, 50];
  return dollars(mdScheduleTax(low + width / 2, steps));
}

/** Frederick County: the one rate for the level of taxable net income. */
export function levelRate(taxable: number, levels: { upTo: number; rate: number }[]): number {
  return (levels.find(l => taxable <= l.upTo) || levels[levels.length - 1]).rate;
}

/** Local tax (Worksheet 19A, the Anne Arundel table or 19D) on `taxable` for the county, and the rate the credits use. */
export function mdLocalTax(taxable: number, rate: MdCountyRate, joint: boolean): { tax: number; creditRate: number; label: string } {
  const t = Math.max(0, taxable);
  if (rate.kind === 'flat') return { tax: dollars(t * rate.rate), creditRate: rate.rate, label: `${(rate.rate * 100).toFixed(2)}%` };
  if (rate.kind === 'level') {
    const r = levelRate(t, joint ? rate.joint : rate.single);
    return { tax: dollars(t * r), creditRate: r, label: `${(r * 100).toFixed(2)}% (Frederick County rate for this income level)` };
  }
  return { tax: anneArundelTax(t, joint ? rate.joint : rate.single), creditRate: rate.eicRate, label: `Anne Arundel County ${t >= 100000 ? 'worksheet 19D' : 'tax table'}` };
}

function computeMdCounty(ctx: LocalContext, rules: MdLocalYearRules): LocalComputation {
  const sr = ctx.stateReturn!;
  const L = sr.lines || {};
  const county = lastLocality(ctx.residence)!;
  const def = MD_COUNTIES.find(c => c.code === county)!;
  const table = getLocalTable<MdCountyRateData>(MD_COUNTY_TABLE)!.data;
  const rate = table.years[ctx.year][county];
  const joint = isJointStatus(sr.stateFilingStatus);
  const py = sr.residentStatus === 'part_year';
  const factor = py ? (L['26A-3-x1000000'] ?? 1000000) / 1e6 : 1;
  const notes: string[] = [];
  const lines: Record<string, number> = {};

  // Line 28 (Worksheet 19A).
  lines['20'] = Math.max(0, L['20'] || 0);
  const local = mdLocalTax(lines['20'], rate, joint);
  lines['19A-2-x10000'] = Math.round(local.creditRate * 10000);
  lines['28'] = local.tax;
  // Line 29 (Worksheet 19B): only with a State earned income credit on line 22.
  const fedEic = pos(ctx.federal.creditsCalc.eitc);
  lines['19B-1'] = (L['22'] || 0) > 0 ? (py ? r2(fedEic * factor) : fedEic) : 0;
  lines['19B-4-x1000'] = Math.round(local.creditRate * 10 * 1000);
  lines['29'] = lines['19B-1'] > 0 ? dollars(lines['19B-1'] * local.creditRate * 10) : 0;
  // Line 30 (Worksheet 19C): only with a State poverty level credit (18B line 3 more than line 4).
  lines['19C-A'] = (L['18B-5'] || 0) > 0 ? (L['18B-2'] || 0) : 0;
  lines['19C-C'] = lines['19C-A'] > 0 ? dollars(lines['19C-A'] * local.creditRate) : 0;
  lines['30'] = py ? dollars(lines['19C-C'] * factor) : lines['19C-C'];
  // Line 31: Form 502CR Part A lines 11-18 for each state with a Part A, summed on Part BB line 1.
  let bb = 0;
  const states = Object.keys(L).map(k => /^CR-A-([A-Z]{2})-17$/.exec(k) || /^A-([A-Z]{2})-17$/.exec(k)).filter(Boolean).map(m => m![1]);
  Array.from(new Set(states)).forEach(st => {
    const a = (n: string) => L[`A-${st}-${n}`] ?? L[`CR-A-${st}-${n}`] ?? 0;
    const A: Record<string, number> = {};
    A['11'] = lines['28'];
    A['12'] = mdLocalTax(a('3'), rate, joint).tax;
    A['13'] = Math.max(0, A['11'] - A['12']);
    A['14'] = a('10') + A['13'];
    A['15'] = a('15');
    A['16'] = Math.min(A['15'], A['14']);
    A['17'] = Math.min(a('10'), A['16']);
    A['18'] = Math.max(0, A['16'] - A['17']);
    Object.entries(A).forEach(([k, v]) => { lines[`CR-A-${st}-${k}`] = v; });
    bb += A['18'];
    if (A['18'] > 0) notes.push(`Local credit for tax paid to ${st} (Form 502CR Part A line 18): ${st} tax ${A['15']} less the State credit ${A['17']}, at most the local tax on the income taxed by both states (${A['11']} - ${A['12']} = ${A['13']}); ${A['18']}.`);
  });
  lines['CR-BB-1'] = bb;
  lines['31'] = bb;
  lines['32'] = lines['29'] + lines['30'] + lines['31'];
  lines['33'] = Math.max(0, lines['28'] - lines['32']);

  // Payments: W-2 box 19 local tax withheld on Maryland W-2s.
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0);
  const withheld = r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0));
  const payments: StatePayment[] = withheld > 0
    ? [{ id: 'withholding', line: rules.withheldLine, label: 'Local tax withheld (W-2 box 19)', amount: dollars(withheld), sourceIds: docs.map(d => d.sourceId) }]
    : [];

  if (py) notes.push(`Part-year resident: the local tax is line 20 times the rate of ${def.name}, where you lived on your last day of Maryland residence; the local earned income and poverty level credits use the federal credit and Worksheet 19C times the Maryland income factor (${factor.toFixed(6)}) (Instruction 26(o)).`);
  notes.push(`Maryland W-2 box 17 usually holds the State and ${def.name} tax withheld together (Form 502 line ${rules.withheldLine}). The app counts box 17 on the State return and box 19 here; Form 502 shows them as one, so check the combined bottom line.`);
  if (ctx.input.filingStatus === 'married_joint') notes.push('If you and your spouse lived in different Maryland counties on December 31 ("separate jurisdictions"), the local tax is split by each spouse\'s share of income at each county\'s rate (Instruction 19); the app uses the one county entered.');
  if (rules.provisional) notes.push(rules.provisional);

  const credits: StateCredit[] = [
    { id: 'local_eic', line: '29', label: 'Local earned income credit (Worksheet 19B)', amount: lines['29'], refundable: false },
    { id: 'local_poverty', line: '30', label: 'Local poverty level credit (Worksheet 19C)', amount: lines['30'], refundable: false },
    { id: 'other_states_local', line: '31', label: 'Local credit for tax paid to other states (502CR Part BB)', amount: lines['31'], refundable: false },
  ].filter(c => c.amount > 0);
  const st = (line: string, label: string): StateLine => ({ line, label, amount: lines[line] });
  return {
    locality: county,
    localityName: def.name,
    residentStatus: py ? 'part_year' : 'resident',
    ...(py && sr.residencyLabel ? { residencyLabel: sr.residencyLabel } : {}),
    base: { label: 'Form 502 line 20: Maryland taxable net income', amount: lines['20'] },
    taxBeforeCredits: lines['28'],
    credits,
    otherTaxes: [],
    payments,
    lines,
    steps: [
      st('20', 'Maryland taxable net income'),
      { line: '28', label: `Local tax, ${def.name} (${local.label})`, amount: lines['28'] },
      st('29', 'Local earned income credit'), st('30', 'Local poverty level credit'),
      st('31', 'Local credit for tax paid to other states'), st('32', 'Total local credits'), st('33', 'Local tax after credits'),
    ],
    notes,
  };
}

export const MD_COUNTY: LocalModule<MdLocalYearRules> = {
  regime: 'MD.county',
  id: 'MD-county',
  state: 'MD',
  name: 'Maryland county income tax',
  form: 'Form 502 lines 28-33',
  filedWith: 'state_return',
  localities: MD_COUNTIES,
  years: MD_LOCAL_YEARS,
  tables: [MD_COUNTY_TABLE],
  applies(ctx) {
    const sr = ctx.stateReturn;
    // Residents and part-year residents on Form 502 only; a nonresident's special tax is on the state return.
    if (!sr || sr.residentStatus === 'non_resident' || sr.supported === false || sr.engine !== 'module') return false;
    const county = lastLocality(ctx.residence);
    const withheld = r2(ctx.documents.reduce((s, d) => s + d.localTaxWithheld, 0));
    const last = sr.residentStatus === 'part_year' ? 'your last day of Maryland residence' : 'December 31';
    if (county === null) {
      return { notFigured: `Choose the Maryland county (or Baltimore City) where you lived on ${last} (Primary State or residency panel), so the county income tax on Form 502 lines 28-33 can be figured. Until then the State refund shown is too high by the county tax.`, withheld, residentStatus: sr.residentStatus === 'part_year' ? 'part_year' : 'resident' };
    }
    if (!MD_COUNTIES.some(c => c.code === county)) {
      return { notFigured: `Every Maryland resident lives in one of the 23 counties or Baltimore City; choose the one you lived in on ${last} so the county income tax can be figured.`, withheld, residentStatus: sr.residentStatus === 'part_year' ? 'part_year' : 'resident' };
    }
    return true;
  },
  compute: computeMdCounty,
  panels: [],
};
