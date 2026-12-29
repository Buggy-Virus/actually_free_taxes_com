/**
 * New York City resident personal income tax (WP-L1, regime NY.nyc_resident) for tax years 2024, 2025 and 2026, figured
 * as a local return beside the New York State return: Form IT-201 lines 47-54 and 69-70a with line 73 (a full-year New
 * York State resident), or Form IT-360.1 Part 4 with IT-203 lines 51, 52a, 60-60b and 63 (a part-year New York City
 * resident on IT-201 line 50, or a part-year New York State resident on IT-203).
 *
 * Sources, read 2026-12-04 on tax.ny.gov:
 * - IT-201-I 2024 and 2025 (pdf/<year>/inc/it201i_<year>.pdf): lines 47-54 (NYC tax rate schedule, household credit
 *   tables 4-6 and notes), 69 and 69a (NYC school tax credit tables 1 and 2, the rate reduction schedules), 70, 70a, 73.
 * - The NYC tax tables (pit/file/tax-tables/it201i-2024.htm and it201i-2025.htm), every row read: the two years are the
 *   same table, and each row is the rate schedule applied to the row's midpoint, rounded to whole dollars (rows $0-$18,
 *   $18-$25, $25-$50, $50-$100, then $50 wide up to $65,000).
 * - IT-360.1 and IT-360.1-I 2024 and 2025: Parts 1, 3 and 4, the proration chart, household credit tables 1-3 prorated
 *   by full months of city residence.
 * - IT-215-I 2024 and 2025: the NYC EIC rate worksheet and table, Worksheet C (part-year: line 5 times IT-360.1 line 20
 *   Column B / Column A, four places, at most 1).
 * - IT-270 and IT-270-I 2025: NYC income tax elimination credit (tax years beginning on or after January 1, 2025).
 * - IT-219 and IT-219-I 2024 and 2025: credit for NYC unincorporated business tax, Parts 1-4 and Worksheets A and B.
 * - IT-203-I 2025: lines 51, 52a, 60, 60a, 60b, 63 for part-year New York State residents.
 * - 2026: IT-2105-I (2026) prints the same NYC rate schedule. The 2026 IT-201, its NYC tax table and the 2026 IT-360.1,
 *   IT-215, IT-219 and IT-270 are not published: the 2025 rules are carried and the return says so.
 *
 * Who owes it: a New York City resident (the Bronx, Brooklyn, Manhattan, Queens, Staten Island), from the residency
 * inputs (`residentLocality`, a period's `locality`), never from W-2 box 20. Box 20 only says which local tax a box 19
 * amount paid: a New York W-2 whose box 20 names Yonkers is Yonkers tax (line 74, NY.yonkers_resident); any other New
 * York box 19 amount is New York City tax withheld (IT-201 line 73, IT-203 line 63).
 *
 * Lines, full-year city resident (IT-201):
 * - 47 = line 38 (New York State taxable income); 47a NYC tax: the table under $65,000 (the schedule at the row's
 *   midpoint), the schedule from $65,000; 48 household credit (tables 4, 5, 6; none if item C is Yes); 49 = 47a - 48.
 * - 52 = 49 + 50 + 51; 53 NYC nonrefundable credits: the UBT credit (IT-219 line 16, IT-201-ATT line 8); 54 = 52 - 53.
 * - IT-219: line 6 the owner's UBT from the NY.nyc_ubt return (NYC-202S line 8, or NYC-202 line 21 entered); line 5 a
 *   partner's and line 7 a beneficiary's share, entered; line 10 by line 9 (NYC taxable income): 1.000 up to $42,000,
 *   .230 from $142,000, between them Worksheet B (1 - (income - $42,000) / $100,000 rounded to three places x .770,
 *   used unrounded); line 11 = 8 x 10; line 16 the lesser of 11 and 15 (line 49). Part-year: Worksheet A (UBT times
 *   IT-360.1 line 6 Column B / Column A for the Schedule C income, four places, at most 1), the partner worksheet
 *   (days of city residence / days in the year, four places), line 11 to IT-360.1 line 54.
 * - Refundable: 69 school tax credit fixed amount ($63 / $125, income $250,000 or less); 69a rate reduction amount
 *   (0.171% / 0.228% of line 47, income $500,000 or less); 70 NYC EIC; 70a NYC income tax elimination credit (2025 on).
 * Part-year city resident (IT-360.1): line 20 Column B is the income of the city resident period (the income items of the
 * residency periods in the city: W-2 state wages and assigned items by period, the rest by days; the New York
 * modifications by the share of days in the city, this module's reading); 44 the standard deduction prorated by full
 * months (the proration chart: the deduction times months / 12, rounded) or the itemized deduction entered from line 36;
 * 46 the prorated dependent exemptions; 48 the tax on line 47 by the rate schedule (IT-360.1-I: "using the New York City
 * tax rates", no table); 49 household credit times months / 12; 55 = 53 - 54. School tax credit: table 2 by months;
 * rate reduction on IT-360.1 line 47; NYC EIC times the line 20 Column B / Column A ratio.
 *
 * Not figured (registry gaps): a joint return where only one spouse was a city resident (IT-201 line 51, separate sheet),
 * spouses with different city resident periods, the Charitable Gifts Trust Fund worksheet (lines 47 and 43), other NYC
 * taxes on IT-201-ATT Part 3 (lump-sum distributions), the accumulation distribution credit, the part-year nonrefundable
 * and the refundable NYC child and dependent care credit (IT-216), Form IT-209.
 */
import { Form4972ForParticipant } from '../form4972.js';
import { shareOfLumpSumReceivedInPeriods } from '../state-rules/lump-sum-distribution.js';
import { nyLumpSumTaxes } from '../state-rules/ny-lump-sum-tax.js';
import { businessNetProfits } from '../state-rules/business-profit.js';
import type { LocalReturnCalculation, TaxYear } from '../types.js';
import { dollars, num, panelSum, pos, r2 } from '../state-rules/common.js';
import { allocateIncome, periodsLabel } from '../state-rules/residency.js';
import type { StateCredit, StateDocument, StateLine, StatePanelDef, StatePayment } from '../state-rules/types.js';
import { periodsIn, statusIn, unanswered } from './residence.js';
import type { LocalComputation, LocalContext, LocalModule, LocalYearRulesBase, LocalityDef } from './types.js';

const PDF = 'https://www.tax.ny.gov/pdf';

/** New York City and the names of its five boroughs (counties). */
export const NYC_LOCALITY: LocalityDef = {
  code: 'NYC',
  name: 'New York City',
  aliases: ['New York', 'City of New York', 'NY City', 'Manhattan', 'New York County', 'Brooklyn', 'Kings', 'Kings County', 'Queens', 'Queens County', 'Bronx', 'The Bronx', 'Bronx County', 'Staten Island', 'Richmond', 'Richmond County'],
};

/** Yonkers names that may appear in W-2 box 20 (box 19 then paid Yonkers tax, IT-201 line 74). */
export const YONKERS_NAMES = ['YONKERS', 'CITYOFYONKERS', 'YONK'];

const norm = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** True when a W-2 box 20 name says the box 19 amount is Yonkers tax. */
export function isYonkersBox20(name: string): boolean {
  const n = norm(name || '');
  return YONKERS_NAMES.some(y => n.includes(y));
}

/** New York box 19 amounts by the local tax they paid: Yonkers when box 20 names Yonkers, New York City otherwise. */
export function nyLocalWithholding(ctx: LocalContext, which: 'NYC' | 'YONKERS'): { amount: number; docs: StateDocument[] } {
  const docs = ctx.documents.filter(d => d.localTaxWithheld > 0 && isYonkersBox20(d.localityName) === (which === 'YONKERS'));
  return { amount: r2(docs.reduce((s, d) => s + d.localTaxWithheld, 0)), docs };
}

export type Sched = 'single' | 'mfj' | 'hoh';
/** A rate schedule row as printed: over, the tax at that amount, the rate on the excess. */
type Row = [number, number, number];

/** NYC tax rate schedule (IT-201-I 2024 and 2025 p. 30-31; IT-360.1-I; IT-2105-I 2026): the same for all three years. */
export const NYC_SCHEDULE: Record<Sched, Row[]> = {
  single: [[0, 0, 0.03078], [12000, 369, 0.03762], [25000, 858, 0.03819], [50000, 1813, 0.03876]],
  mfj: [[0, 0, 0.03078], [21600, 665, 0.03762], [45000, 1545, 0.03819], [90000, 3264, 0.03876]],
  hoh: [[0, 0, 0.03078], [14400, 443, 0.03762], [30000, 1030, 0.03819], [60000, 2176, 0.03876]],
};

/** Status codes: 1 single, 2 married filing jointly, 3 married filing separately, 4 head of household, 5 qualifying surviving spouse. */
export const schedOf = (code: string): Sched => (code === '2' || code === '5' ? 'mfj' : code === '4' ? 'hoh' : 'single');

/** The NYC rate schedule on `taxable` (not rounded). */
export function nycScheduleTax(taxable: number, sched: Sched): number {
  if (taxable <= 0) return 0;
  const rows = NYC_SCHEDULE[sched];
  const row = rows.filter(r => taxable > r[0]).pop() || rows[0];
  return row[1] + (taxable - row[0]) * row[2];
}

/**
 * IT-201 line 47a: under $65,000 the NYC tax table (rows $0-$18, $18-$25, $25-$50, $50-$100, then $50 wide; each row the
 * schedule at its midpoint), from $65,000 the schedule; whole dollars.
 */
export function nycTax(taxable: number, sched: Sched, table: boolean): number {
  if (taxable <= 0) return 0;
  if (!table || taxable >= 65000) return dollars(nycScheduleTax(taxable, sched));
  const [low, high] = taxable < 18 ? [0, 18] : taxable < 25 ? [18, 25] : taxable < 50 ? [25, 50] : taxable < 100 ? [50, 100] : [Math.floor(taxable / 50) * 50, Math.floor(taxable / 50) * 50 + 50];
  return dollars(nycScheduleTax((low + high) / 2, sched));
}

/**
 * NYC household credit (IT-201 tables 4, 5, 6; IT-360.1 tables 1, 2, 3, the same amounts): by federal AGI (married
 * filing separately: both spouses' AGI) and the number of persons (dependents plus one for each spouse on the return;
 * married filing separately: the dependents of both returns plus two).
 */
export function nycHouseholdCredit(agi: number, code: string, persons: number): number {
  if (code === '1') return agi <= 10000 ? 15 : agi <= 12500 ? 10 : 0;
  const n = Math.max(1, persons);
  const pick = (rows: number[][]): number => {
    const limits = [15000, 17500, 20000, 22500];
    const i = limits.findIndex(l => agi <= l);
    if (i < 0) return 0;
    const row = rows[i];
    return n <= 7 ? row[n - 1] : row[6] + (n - 7) * row[7];
  };
  if (code === '3') {
    return pick([
      [15, 30, 45, 60, 75, 90, 105, 15],
      [13, 25, 38, 50, 63, 75, 88, 13],
      [8, 15, 23, 30, 38, 45, 53, 8],
      [5, 10, 15, 20, 25, 30, 35, 5],
    ]);
  }
  return pick([
    [30, 60, 90, 120, 150, 180, 210, 30],
    [25, 50, 75, 100, 125, 150, 175, 25],
    [15, 30, 45, 60, 75, 90, 105, 15],
    [10, 20, 30, 40, 50, 60, 70, 10],
  ]);
}

export const round4 = (x: number): number => Math.round(x * 10000 + 1e-9) / 10000;

/** IT-215-I NYC EIC rate worksheet: the decimal for New York AGI. */
export function nycEicRate(nyagi: number): number {
  const slope = (base: number, start: number) => round4(base - round4((nyagi - start) * 0.00002));
  if (nyagi < 5000) return 0.30;
  if (nyagi < 7500) return slope(0.30, 4999);
  if (nyagi < 15000) return 0.25;
  if (nyagi < 17500) return slope(0.25, 14999);
  if (nyagi < 20000) return 0.20;
  if (nyagi < 22500) return slope(0.20, 19999);
  if (nyagi < 40000) return 0.15;
  if (nyagi < 42500) return slope(0.15, 39999);
  return 0.10;
}

/** IT-201 line 69a / IT-203 line 60a: NYC school tax credit, rate reduction amount, on NYC taxable income. */
export function nycSchoolRateReduction(taxable: number, sched: Sched): number {
  const t = Math.max(0, taxable);
  const [limit, base] = sched === 'mfj' ? [21600, 37] : sched === 'hoh' ? [14400, 25] : [12000, 21];
  return dollars(t <= limit ? t * 0.00171 : base + (t - limit) * 0.00228);
}

/** IT-201 table 2: NYC school tax credit (fixed amount) for a part-year city resident, by months. */
const SCHOOL_TABLE_2: Record<'one' | 'two', number[]> = {
  one: [5, 10, 16, 21, 26, 31, 36, 42, 47, 52, 57, 63],
  two: [10, 21, 31, 42, 52, 63, 73, 83, 94, 104, 115, 125],
};

/** IT-270-I line 2: income thresholds by filing status and number of dependents. */
interface EliminationRules {
  joint: number[];
  other: number[];
}

interface NycYearRules extends LocalYearRulesBase {
  /** The NYC tax table is used under $65,000 (its rows are the schedule at the midpoint). */
  table: boolean;
  /** NYC income tax elimination credit (IT-270), from 2025; null before. */
  elimination: EliminationRules | null;
  /** Note for a year whose forms are not published. */
  provisional?: string;
}

// IT-270-I (2025) line 2: dependents 1..7 or more (joint), 1..8 or more (others).
const ELIM_2025: EliminationRules = {
  joint: [36789, 46350, 54545, 61071, 68403, 75204, 91902],
  other: [31503, 36824, 46512, 53711, 59928, 65712, 74565, 88361],
};

const NYC_YEARS: Partial<Record<TaxYear, NycYearRules>> = {
  2024: {
    sources: [`${PDF}/2024/inc/it201i_2024.pdf`, 'https://www.tax.ny.gov/pit/file/tax-tables/it201i-2024.htm', `${PDF}/2024/inc/it360_1i_2024.pdf`, `${PDF}/2024/inc/it215i_2024.pdf`],
    table: true,
    elimination: null,
  },
  2025: {
    sources: [`${PDF}/2025/inc/it201i_2025.pdf`, 'https://www.tax.ny.gov/pit/file/tax-tables/it201i-2025.htm', `${PDF}/2025/inc/it360_1i_2025.pdf`, `${PDF}/2025/inc/it215i_2025.pdf`, `${PDF}/2025/inc/it270i_2025.pdf`],
    table: true,
    elimination: ELIM_2025,
  },
  2026: {
    sources: [`${PDF}/2026/it2105i_2026.pdf`, `${PDF}/2025/inc/it201i_2025.pdf`, `${PDF}/2025/inc/it270i_2025.pdf`],
    table: true,
    elimination: ELIM_2025,
    provisional: 'The 2026 IT-201, its NYC tax table, IT-360.1, IT-215, IT-219 and IT-270 are not published yet: the NYC rate schedule is the one in IT-2105-I (2026), unchanged; the tax table rule, household credit, school tax credits, NYC EIC rates, the IT-219 credit percentages and the IT-270 income thresholds are carried from 2025. Check the 2026 instructions before filing.',
  },
};

/** The NY state return's figures the New York local modules read, by the form filed (IT-201 or IT-203). */
export function stateFigures(ctx: LocalContext) {
  const sr = ctx.stateReturn!;
  const L = sr.lines || {};
  const it203 = sr.residentStatus !== 'resident';
  const code = sr.stateFilingStatus || '1';
  const itemC = !!(ctx.input.taxpayer?.canBeClaimedAsDependent || ctx.input.taxpayer?.claimedAsDependent);
  const std = code === '1' ? (itemC ? 3100 : 8000) : code === '3' ? 8000 : code === '4' ? 11200 : 16050;
  const deduction = it203 ? num(L['33']) : num(L['34']);
  const dependents = Math.round((it203 ? num(L['35']) : num(L['36'])) / 1000);
  return {
    it203,
    code,
    itemC,
    std,
    itemized: deduction > std,
    deduction,
    dependents,
    fedAgi: num(L['19']),
    nyagi: it203 ? num(L['32']) : num(L['33']),
    nysTaxable: it203 ? num(L['37']) : num(L['38']),
  };
}

/**
 * IT-360.1 Part 1: New York AGI of the whole year (Column A) and of the residence periods in one city (Column B for New
 * York City, Column C for Yonkers). The city column is the income items of the city's residency periods as the residency
 * panel splits them (W-2 state wages and assigned items by period, the rest by days); the New York modifications (line
 * 19) by the share of days in the city (this module's reading).
 */
/** The income items (allocateIncome) of the residency periods in the locality, and all year; `only` picks the items. */
export function cityShare(ctx: LocalContext, locality: string, only?: (ref: string) => boolean): { all: number; inCity: number } {
  const periods = periodsIn(ctx.residence, locality);
  const ids = new Set(ctx.plan.periods.filter(p => p.state === ctx.state && periods.some(q => q.startDay === p.startDay && q.endDay === p.endDay)).map(p => p.id));
  const items = allocateIncome(ctx.input, ctx.federal, ctx.plan).filter(it => !only || only(it.ref));
  const sign = (line: string) => (line === 'adj' ? -1 : 1);
  return {
    all: items.reduce((t, it) => t + it.amount * sign(it.line), 0),
    inCity: items.reduce((t, it) => t + it.parts.filter(p => ids.has(p.periodId)).reduce((s, p) => s + p.amount, 0) * sign(it.line), 0),
  };
}

export function cityColumn(ctx: LocalContext, S: ReturnType<typeof stateFigures>, locality: string): { lines: Record<string, number>; a20: number; city20: number } {
  const periods = periodsIn(ctx.residence, locality);
  const inCity = cityShare(ctx, locality).inCity;
  const days = periods.reduce((t, p) => t + p.days, 0);
  const col = locality === 'NYC' ? 'B' : 'C';
  const lines: Record<string, number> = {};
  lines['360-18A'] = S.fedAgi;
  lines[`360-18${col}`] = dollars(inCity);
  lines['360-19A'] = S.nyagi - S.fedAgi;
  lines[`360-19${col}`] = dollars(lines['360-19A'] * days / ctx.residence.yearDays);
  lines['360-20A'] = S.nyagi;
  lines[`360-20${col}`] = lines[`360-18${col}`] + lines[`360-19${col}`];
  return { lines, a20: lines['360-20A'], city20: lines[`360-20${col}`] };
}

/** Full months of residence in the periods: a month counts when the days in it are more than half the month (IT-360.1-I). */
export function nycMonths(periods: { startDay: number; endDay: number }[], year: number): number {
  let months = 0;
  for (let m = 0; m < 12; m++) {
    const a = Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86400000) + 1;
    const b = Math.round((Date.UTC(year, m + 1, 1) - Date.UTC(year, 0, 1)) / 86400000);
    const days = periods.reduce((t, p) => t + Math.max(0, Math.min(b, p.endDay) - Math.max(a, p.startDay) + 1), 0);
    if (days > (b - a + 1) / 2) months++;
  }
  return months;
}

/**
 * Form IT-219, credit for New York City unincorporated business tax, lines 5-11 (and the part-year worksheets): the
 * UBT of the owner's own business from the NY.nyc_ubt return (NYC-202S line 8 or NYC-202 line 21), a partner's share of
 * a partnership's UBT and a beneficiary's share (entered in "New York City resident tax"). `ti` is NYC taxable income
 * (IT-201 line 47 or IT-360.1 line 47). Returns line 11 (the credit before the limit), or null with nothing to claim.
 */
function it219(ctx: LocalContext, partYear: boolean, ti: number, lines: Record<string, number>, notes: string[]): number | null {
  const ubtReturn = ctx.localReturns.find(r => r.id === 'NY-nyc_ubt' && r.supported) as LocalReturnCalculation | undefined;
  const own = ubtReturn ? pos(ubtReturn.lines?.UBT) : 0;
  const partner = pos(panelSum(ctx, 'ny-nyc', 'it219PartnerUbt'));
  const beneficiary = pos(panelSum(ctx, 'ny-nyc', 'it219BeneficiaryUbt'));
  if (own <= 0 && partner <= 0 && beneficiary <= 0) return null;
  if (!partYear) {
    lines['IT219-5'] = dollars(partner);
    lines['IT219-6'] = dollars(own);
  } else {
    // Part-year resident UBT allocation worksheet (partner): days of city residence / days in the year, four places.
    const days = periodsIn(ctx.residence, 'NYC').reduce((t, p) => t + p.days, 0);
    const dayRatio = round4(days / ctx.residence.yearDays);
    if (partner > 0) {
      lines['IT219-PW-3'] = dollars(partner);
      lines['IT219-PW-4'] = days;
      lines['IT219-PW-5'] = ctx.residence.yearDays;
      lines['IT219-PW-6-x10000'] = Math.round(dayRatio * 10000);
    }
    lines['IT219-5'] = dollars(partner * dayRatio);
    // Worksheet A: the UBT times IT-360.1 line 6 Column B / Column A for the income on NYC-202(S) line 1 (the owners' Schedule C).
    const owners = new Set<string>();
    if (ubtReturn?.lines && 'A8' in ubtReturn.lines) owners.add('taxpayer');
    if (ubtReturn?.lines && 'SP-A8' in ubtReturn.lines) owners.add('spouse');
    const refs = new Set(businessNetProfits(ctx).filter(b => owners.has(b.owner)).map(b => b.ref));
    lines['IT219-6'] = 0;
    if (own > 0) {
      const share = cityShare(ctx, 'NYC', ref => refs.has(ref));
      lines['IT219-WA-1'] = dollars(own);
      lines['IT219-WA-2'] = dollars(share.inCity);
      lines['IT219-WA-3'] = dollars(share.all);
      const ratio = lines['IT219-WA-3'] > 0 ? Math.min(1, Math.max(0, round4(lines['IT219-WA-2'] / lines['IT219-WA-3']))) : 0;
      lines['IT219-WA-4-x10000'] = Math.round(ratio * 10000);
      lines['IT219-WA-5'] = dollars(own * ratio);
      lines['IT219-6'] = lines['IT219-WA-5'];
    }
    if (own > 0) notes.push(`IT-219 Worksheet A: your UBT (${lines['IT219-WA-1']}) times the share of your Schedule C income in your city resident period (IT-360.1 line 6, Column B ${lines['IT219-WA-2']} / Column A ${lines['IT219-WA-3']}).`);
    if (beneficiary > 0) notes.push('IT-219 line 7: as a part-year resident, enter only the share of the estate\'s or trust\'s UBT on business income that was in your NYC taxable income for your resident period.');
  }
  lines['IT219-7'] = dollars(beneficiary);
  lines['IT219-8'] = lines['IT219-5'] + lines['IT219-6'] + lines['IT219-7'];
  lines['IT219-9'] = ti;
  let pct: number;
  if (ti <= 42000) pct = 1;
  else if (ti >= 142000) pct = 0.23;
  else {
    // Worksheet B: 1.000 - (taxable income - $42,000) / $100,000 rounded to three places, times .770.
    lines['IT219-WB-4'] = ti - 42000;
    lines['IT219-WB-5-x1000'] = Math.round((ti - 42000) / 100);
    pct = 1 - (lines['IT219-WB-5-x1000'] / 1000) * 0.77;
  }
  lines['IT219-10-x100000'] = Math.round(pct * 100000);
  lines['IT219-11'] = dollars(lines['IT219-8'] * pct);
  return lines['IT219-11'];
}

/** The New York City tax on a lump sum (Form IT-230, City column), for the part of each distribution received while living there. */
function nycLumpSumTaxes(ctx: LocalContext, shareReceivedInCity: (form: Form4972ForParticipant) => number): { onCapitalGain: number; averaged: number } {
  const taxes = nyLumpSumTaxes(ctx, 'city', shareReceivedInCity);
  return { onCapitalGain: dollars(taxes.onCapitalGain), averaged: dollars(taxes.averaged) };
}

function computeNyc(ctx: LocalContext, rules: NycYearRules): LocalComputation {
  const S = stateFigures(ctx);
  const sched = schedOf(S.code);
  const status = statusIn(ctx.residence, 'NYC');
  const partYear = status === 'part_year';
  const nonresident = status === 'non_resident';
  const lines: Record<string, number> = {};
  const notes: string[] = [];
  const credits: StateCredit[] = [];
  const steps: StateLine[] = [];
  const st = (line: string, label: string) => steps.push({ line, label, amount: lines[line] || 0 });
  // Line numbers of the state form: IT-201 (full-year NYS resident) or IT-203 (part-year NYS resident).
  const F = S.it203
    ? { pyTax: '51', net: '52a', school: '60', rate: '60a', elim: '60b', eic: 'ATT-11', wh: '63' }
    : { pyTax: '50', net: '54', school: '69', rate: '69a', elim: '70a', eic: '70', wh: '73' };
  const persons = S.dependents + (S.code === '2' ? 2 : 1) + (S.code === '3' ? 1 + pos(panelSum(ctx, 'ny-household', 'spouseDependents')) : 0);
  const hhAgi = S.code === '3' ? S.fedAgi + num(panelSum(ctx, 'ny-household', 'spouseFederalAgi')) : S.fedAgi;
  const fullCredit = S.itemC ? 0 : nycHouseholdCredit(hhAgi, S.code, persons);
  const nycPeriods = periodsIn(ctx.residence, 'NYC');
  const months = partYear ? nycMonths(nycPeriods, ctx.year) : nonresident ? 0 : 12;

  let tax = 0;
  let base = 0;
  let ratio = 1;
  if (nonresident) {
    // Not a city resident: no NYC tax; New York City tax withheld is still entered (and refunded).
    notes.push('You did not live in New York City in the year (residency inputs), so no NYC resident tax is figured. New York City tax was withheld (W-2 box 19): it is entered on the return and refunded. If you did live in the city, choose New York City as your locality.');
  } else if (!partYear) {
    // ---- IT-201 lines 47-49 (full-year city resident).
    lines['47'] = Math.max(0, S.nysTaxable);
    lines['47a'] = nycTax(lines['47'], sched, rules.table && lines['47'] < 65000);
    lines['48'] = fullCredit;
    lines['49'] = Math.max(0, lines['47a'] - lines['48']);
    lines['50'] = 0;
    // Line 51: the city taxes on a lump sum (IT-201-ATT lines 32 and 33; Worksheet B takes off the unused household credit).
    const lumpSumTaxes = nycLumpSumTaxes(ctx, () => 1);
    lines['ATT-32'] = lumpSumTaxes.averaged;
    lines['ATT-33'] = Math.max(0, lumpSumTaxes.onCapitalGain - Math.max(0, lines['48'] - lines['47a']));
    lines['51'] = lines['ATT-32'] + lines['ATT-33'];
    lines['52'] = lines['49'] + lines['51'];
    // IT-219 lines 12-16: the credit is at most the NYC tax less the household credit (line 49) and IT-201-ATT lines 32
    // and 33, and goes to IT-201-ATT line 8, then line 53.
    const ubtCredit = it219(ctx, false, lines['47'], lines, notes);
    if (ubtCredit !== null) {
      lines['IT219-12'] = lines['49'];
      lines['IT219-15'] = lines['IT219-12'] + lines['51'];
      lines['IT219-16'] = Math.min(ubtCredit, lines['IT219-15']);
    }
    lines['53'] = Math.min(lines['IT219-16'] || 0, lines['52']);
    lines['54'] = lines['52'] - lines['53'];
    tax = lines['47a'];
    base = lines['47'];
    if (lines['48'] > 0) credits.push({ id: 'household', line: '48', label: 'NYC household credit', amount: lines['48'], refundable: false });
    st('47', 'New York City taxable income'); st('47a', `New York City resident tax (${lines['47'] < 65000 ? 'NYC tax table' : 'NYC tax rate schedule'})`);
    st('48', 'NYC household credit'); st('49', 'NYC tax after the household credit');
    if (lines['51']) st('51', 'NYC tax on a lump-sum distribution (Form IT-230)');
  } else {
    // ---- IT-360.1 (part-year city resident): Part 1 Column B, Parts 3 and 4.
    Object.assign(lines, cityColumn(ctx, S, 'NYC').lines);
    lines['360-39'] = months;
    lines['360-40'] = dollars(1000 * months / 12);
    lines['360-41'] = S.dependents;
    lines['360-42'] = lines['360-40'] * lines['360-41'];
    lines['360-43'] = lines['360-20B'];
    const it360Itemized = pos(panelSum(ctx, 'ny-nyc', 'it360Itemized'));
    lines['360-44'] = S.itemized && it360Itemized > 0 ? dollars(it360Itemized) : dollars(S.std * months / 12);
    if (S.itemized && !(it360Itemized > 0)) notes.push('You itemize on the New York return: IT-360.1 line 44 must be the itemized deduction of your city resident period (IT-360.1 Part 2, line 36). Enter it in "New York City resident tax"; until then the prorated standard deduction is used.');
    lines['360-45'] = lines['360-43'] - lines['360-44'];
    lines['360-46'] = lines['360-42'];
    lines['360-47'] = Math.max(0, lines['360-45'] - lines['360-46']);
    lines['360-48'] = nycTax(lines['360-47'], sched, false);
    lines['360-49'] = dollars(fullCredit * months / 12);
    lines['360-50'] = Math.max(0, lines['360-48'] - lines['360-49']);
    const shareOfYear = nycPeriods.reduce((t, p) => t + p.days, 0) / ctx.residence.yearDays;
    const cityPeriods = ctx.plan.periods.filter(p => nycPeriods.some(city => city.startDay === p.startDay));
    const lumpSumTaxes = nycLumpSumTaxes(ctx, form => shareOfLumpSumReceivedInPeriods(ctx.input, form, cityPeriods, shareOfYear));
    lines['360-51'] = lumpSumTaxes.averaged;
    lines['360-52'] = Math.max(0, lumpSumTaxes.onCapitalGain - Math.max(0, lines['360-49'] - lines['360-48']));
    lines['360-53'] = lines['360-50'] + lines['360-51'] + lines['360-52'];
    // IT-219 line 11 goes to IT-360.1 line 54 (the credit cannot be more than the tax).
    const ubtCredit = it219(ctx, true, lines['360-47'], lines, notes);
    lines['360-54'] = Math.min(ubtCredit || 0, lines['360-53']);
    lines['360-55'] = lines['360-53'] - lines['360-54'];
    lines[F.pyTax] = lines['360-55'];
    lines[F.net] = lines[F.pyTax];
    if (!S.it203) { lines['52'] = lines['50']; lines['53'] = 0; }
    tax = lines['360-48'];
    base = lines['360-47'];
    ratio = lines['360-20A'] > 0 ? Math.min(1, Math.max(0, round4(lines['360-20B'] / lines['360-20A']))) : (lines['360-20B'] > 0 ? 1 : 0);
    if (lines['360-49'] > 0) credits.push({ id: 'household', line: '360-49', label: `NYC household credit, prorated ${months}/12 (IT-360.1 line 49)`, amount: lines['360-49'], refundable: false });
    st('360-20A', 'New York AGI, all year (IT-360.1 line 20, Column A)'); st('360-20B', 'New York AGI of the city resident period (Column B)');
    st('360-44', S.itemized && it360Itemized > 0 ? 'Itemized deduction, city resident period' : `Standard deduction prorated ${months}/12`);
    st('360-46', 'Dependent exemptions prorated'); st('360-47', 'New York City taxable income (IT-360.1 line 47)');
    st('360-48', 'NYC tax (rate schedule)'); st('360-49', 'NYC household credit prorated'); st('360-55', `Part-year NYC resident tax (${S.it203 ? 'IT-203 line 51' : 'IT-201 line 50'})`);
    notes.push(`Part-year New York City resident (${periodsLabel(nycPeriods, ctx.year)}; ${months} full months): Form IT-360.1. Column B counts the income items of your city residency periods (W-2 state wages and items you assigned to a period; other items split by days); the New York modifications are split by days in the city. Assign items to the period you received them in if that differs.`);
  }
  if (!nonresident && (lines['IT219-8'] || 0) > 0) {
    credits.push({ id: 'ubt', line: partYear ? '360-54' : '53', label: 'Credit for NYC unincorporated business tax (IT-219)', amount: partYear ? lines['360-54'] : lines['53'], refundable: false });
    st('IT219-8', 'IT-219 line 8: unincorporated business tax'); st('IT219-11', 'IT-219 line 11: UBT times the credit percentage');
    st(partYear ? '360-54' : '53', 'Credit for NYC unincorporated business tax (IT-219)');
  }
  if (!nonresident && !partYear) st('54', 'NYC taxes after nonrefundable credits');
  const netTax = nonresident ? 0 : lines[F.net];

  // ---- Refundable credits: school tax credit (fixed amount, rate reduction), NYC EIC, NYC income tax elimination credit.
  const income = S.fedAgi - pos(ctx.federal.incomeLines?.['4b']);
  if (!nonresident) {
    // Table 1 (full year): $63, or $125 married filing jointly / qualifying surviving spouse; table 2 by months.
    const table2 = SCHOOL_TABLE_2[sched === 'mfj' ? 'two' : 'one'];
    lines[F.school] = S.itemC || income > 250000 || months < 1 ? 0 : table2[months - 1];
    lines[F.rate] = S.itemC || income > 500000 ? 0 : nycSchoolRateReduction(partYear ? lines['360-47'] : lines['47'], sched);
    const fedEic = pos(ctx.federal.creditsCalc.eitc);
    const rate = nycEicRate(S.nyagi);
    lines['IT215-C1'] = fedEic;
    lines['IT215-C2-x10000'] = Math.round(rate * 10000);
    lines['IT215-C3'] = fedEic > 0 ? dollars(fedEic * rate) : 0;
    if (partYear) {
      lines['IT215-C8-x10000'] = Math.round(ratio * 10000);
      lines['IT215-C9'] = dollars(lines['IT215-C3'] * ratio);
    }
    lines[F.eic] = partYear ? lines['IT215-C9'] : lines['IT215-C3'];
    // IT-270 (2025 on): dependents, tax after credits, AGI within $5,000 of the threshold, investment income $10,000 or less.
    lines[F.elim] = 0;
    if (rules.elimination && S.dependents > 0) {
      const inc = ctx.federal.incomeLines || {};
      const investment = pos(inc['2a']) + pos(inc['2b']) + pos(inc['3b']) + Math.max(0, num(inc['7']));
      const list = S.code === '2' || S.code === '5' ? rules.elimination.joint : rules.elimination.other;
      const threshold = list[Math.min(S.dependents, list.length) - 1];
      const ptet = !!panelSum(ctx, 'ny-nyc', 'ptetCredit');
      lines['IT270-1'] = S.fedAgi;
      lines['IT270-2'] = threshold;
      lines['IT270-3'] = Math.max(0, S.fedAgi - threshold);
      const eligible = netTax > 0 && lines['IT270-3'] <= 5000 && investment <= 10000 && !ptet;
      if (eligible) {
        lines['IT270-4'] = 5000 - lines['IT270-3'];
        lines['IT270-5-x10000'] = Math.round(round4(lines['IT270-4'] / 5000) * 10000);
        lines['IT270-6'] = netTax;
        lines['IT270-8'] = lines[F.eic];
        lines['IT270-10'] = lines['IT270-6'] - lines['IT270-8'];
        lines['IT270-11'] = lines['IT270-10'] > 0 ? dollars(lines['IT270-10'] * lines['IT270-5-x10000'] / 10000) : 0;
        lines[F.elim] = lines['IT270-11'];
      } else if (netTax > 0 && lines['IT270-3'] <= 5000 && investment > 10000) {
        notes.push(`NYC income tax elimination credit (IT-270): not allowed, investment income ${dollars(investment)} is more than $10,000.`);
      }
      notes.push('NYC income tax elimination credit (IT-270): the refundable NYC child and dependent care credit (line 7) is not figured, and the credit assumes you claim no NYC or NYS pass-through entity tax credit (check the box in "New York City resident tax" if you do).');
    }
    const lbl = (n: string) => (S.it203 ? `IT-203 line ${n}` : `IT-201 line ${n}`);
    credits.push(
      { id: 'school_fixed', line: F.school, label: `NYC school tax credit, fixed amount (${lbl(F.school)})`, amount: lines[F.school], refundable: true },
      { id: 'school_rate', line: F.rate, label: `NYC school tax credit, rate reduction amount (${lbl(F.rate)})`, amount: lines[F.rate], refundable: true },
      { id: 'nyc_eic', line: F.eic, label: `NYC earned income credit (IT-215 line 27, ${S.it203 ? 'IT-203-ATT line 11' : 'IT-201 line 70'})`, amount: lines[F.eic], refundable: true },
      { id: 'nyc_elimination', line: F.elim, label: `NYC income tax elimination credit (IT-270, ${lbl(F.elim)})`, amount: lines[F.elim], refundable: true },
    );
    st(F.school, 'NYC school tax credit (fixed amount)'); st(F.rate, 'NYC school tax credit (rate reduction amount)');
    st(F.eic, 'NYC earned income credit'); if (rules.elimination && S.dependents > 0) st(F.elim, 'NYC income tax elimination credit');
    if (S.code === '2') notes.push('Joint return: the NYC tax assumes you and your spouse were both city residents for the same period. If only one of you was (or your periods differ), the NYC tax is figured separately for each spouse (IT-201 line 51, IT-360.1 for each); the app does not figure that.');
    if (S.itemized) notes.push('If you gave to the New York Charitable Gifts Trust Fund and itemized it on IT-196, NYC taxable income is figured on the line 47 worksheet (IT-360.1 line 43 worksheet); the app does not figure it.');
  }

  // ---- Payments: New York City tax withheld (IT-201 line 73, IT-203 line 63).
  const wh = nyLocalWithholding(ctx, 'NYC');
  lines[F.wh] = dollars(wh.amount);
  const payments: StatePayment[] = wh.amount > 0
    ? [{ id: 'withholding', line: F.wh, label: 'New York City tax withheld (W-2 box 19)', amount: lines[F.wh], sourceIds: wh.docs.map(d => d.sourceId) }]
    : [];
  st(F.wh, 'New York City tax withheld');
  if (rules.provisional) notes.push(rules.provisional);

  return {
    locality: 'NYC',
    localityName: 'New York City',
    residentStatus: nonresident ? 'non_resident' : partYear ? 'part_year' : 'resident',
    ...(partYear ? { residencyLabel: periodsLabel(nycPeriods, ctx.year) } : {}),
    base: { label: partYear ? 'IT-360.1 line 47: New York City taxable income' : 'IT-201 line 47: New York City taxable income', amount: base },
    taxBeforeCredits: tax,
    credits: credits.filter(c => c.amount > 0),
    otherTaxes: [],
    payments,
    lines,
    steps,
    notes,
  };
}

const NYC_PANELS: StatePanelDef[] = [
  {
    key: 'ny-nyc', section: 'credits', title: 'New York City resident tax',
    officialTitle: 'IT-360.1 line 36; IT-270 line E; IT-219 lines 5 and 7',
    shortExplanation: 'Only if you moved into or out of New York City and itemize, claim a pass-through entity tax credit, or are a partner or beneficiary of a business that paid NYC unincorporated business tax.',
    ratingKey: 'credits-other-dependents', size: 'sm',
    fields: [
      { key: 'it360Itemized', label: 'IT-360.1 line 36: itemized deduction for your city resident period (part-year city residents who itemize)', kind: 'money' },
      { key: 'ptetCredit', label: 'I claim the NYC or NYS pass-through entity tax credit (no NYC income tax elimination credit)', kind: 'check' },
      { key: 'it219PartnerUbt', label: 'IT-219 line 5: your share of your partnerships\' NYC unincorporated business tax (NYC-204 lines 20 + 23 times your distributive share, or the partnership\'s statement), for the whole year', kind: 'money' },
      { key: 'it219BeneficiaryUbt', label: 'IT-219 line 7: your share of NYC unincorporated business tax of an estate or trust', kind: 'money' },
    ],
  },
];

export const NY_NYC_RESIDENT: LocalModule<NycYearRules> = {
  regime: 'NY.nyc_resident',
  id: 'NY-nyc_resident',
  state: 'NY',
  name: 'New York City resident tax',
  form: 'IT-201 lines 47-54, 69-70a, 73; IT-360.1',
  filedWith: 'state_return',
  localities: [NYC_LOCALITY],
  years: NYC_YEARS,
  applies(ctx) {
    const sr = ctx.stateReturn;
    if (!sr || sr.supported === false || sr.engine !== 'module') return false;
    const withheld = nyLocalWithholding(ctx, 'NYC').amount;
    if (sr.residentStatus === 'non_resident') return withheld > 0;
    if (unanswered(ctx.residence)) {
      const when = sr.residentStatus === 'part_year' ? 'during each period you lived in New York' : 'during the year';
      return { notFigured: `Did you live in New York City ${when}? Choose your locality (Primary State or residency panel: New York City, Yonkers or Other) so the New York City resident tax can be figured.`, withheld, residentStatus: sr.residentStatus === 'part_year' ? 'part_year' : 'resident' };
    }
    return statusIn(ctx.residence, 'NYC') !== 'non_resident' || withheld > 0;
  },
  compute: computeNyc,
  panels: NYC_PANELS,
};
