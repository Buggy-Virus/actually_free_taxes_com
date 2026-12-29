/**
 * Schedule J (Form 1040), Income Averaging for Individuals With Income From Farming or Fishing (WP-F8).
 *
 * Sources, read 2026-12-25: Schedule J and instructions 2024 and 2025 (irs-prior/f1040sj, i1040sj) and 2026 (irs-pdf/f1040sj,
 * i1040sj); the Schedule D Tax Worksheet in the 2021, 2022 and 2023 Instructions for Schedule D (same 47 lines, other
 * amounts); Instructions for Form 8615 (lines 9, 15 and 17) and Form 6251 (line 10).
 *
 * - Line 4 uses this year's Tax Table or worksheets. Lines 8, 12 and 16 use "the Tax Rate Schedules" of the base year, so no
 *   Tax Table, with the filing status of that year.
 * - With net capital gain in the elected farm income, 1/3 of lines 2b and 2c goes to each base year, and a capital loss
 *   carryover of that year does not reduce it.
 * - "Your tax may be less if you figure it using the ... Tax Table": the election is used only when it lowers the tax.
 *
 * Not modeled: base years with Form 2555 (the Foreign Earned Income Tax Worksheet) or Form 4952 line 4g.
 */
import { FilingStatus, ScheduleJBaseYear, ScheduleJFacts } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const positive = (v: unknown) => Math.max(0, Number(v) || 0);
const isBlank = (v: unknown) => v === undefined || v === null || String(v) === '';

type BracketStatus = 'single' | 'married_joint' | 'married_separate' | 'head_of_household';
/** Where the 12%, 22%, 24%, 32%, 35% and 37% brackets start, and where the 15% and 20% capital gain rates start. */
interface BaseYearRates { bracketStarts: number[]; gainRateStarts: [number, number] }

/**
 * Tax Rate Schedules and capital gain amounts of the base years before the app's own tax years. 2018 to 2020 are for refunds
 * of those years only (src/itemized-deduction-recoveries.ts); read 2026-12-29 in the Form 1040 and Schedule D instructions
 * of each year (irs-prior/i1040gi, i1040sd).
 */
export const BASE_YEAR_TAX_RATES: Record<2018 | 2019 | 2020 | 2021 | 2022 | 2023, Record<BracketStatus, BaseYearRates>> = {
  2018: {
    single: { bracketStarts: [9525, 38700, 82500, 157500, 200000, 500000], gainRateStarts: [38600, 425800] },
    married_joint: { bracketStarts: [19050, 77400, 165000, 315000, 400000, 600000], gainRateStarts: [77200, 479000] },
    married_separate: { bracketStarts: [9525, 38700, 82500, 157500, 200000, 300000], gainRateStarts: [38600, 239500] },
    head_of_household: { bracketStarts: [13600, 51800, 82500, 157500, 200000, 500000], gainRateStarts: [51700, 452400] },
  },
  2019: {
    single: { bracketStarts: [9700, 39475, 84200, 160725, 204100, 510300], gainRateStarts: [39375, 434550] },
    married_joint: { bracketStarts: [19400, 78950, 168400, 321450, 408200, 612350], gainRateStarts: [78750, 488850] },
    married_separate: { bracketStarts: [9700, 39475, 84200, 160725, 204100, 306175], gainRateStarts: [39375, 244425] },
    head_of_household: { bracketStarts: [13850, 52850, 84200, 160700, 204100, 510300], gainRateStarts: [52750, 461700] },
  },
  2020: {
    single: { bracketStarts: [9875, 40125, 85525, 163300, 207350, 518400], gainRateStarts: [40000, 441450] },
    married_joint: { bracketStarts: [19750, 80250, 171050, 326600, 414700, 622050], gainRateStarts: [80000, 496600] },
    married_separate: { bracketStarts: [9875, 40125, 85525, 163300, 207350, 311025], gainRateStarts: [40000, 248300] },
    head_of_household: { bracketStarts: [14100, 53700, 85500, 163300, 207350, 518400], gainRateStarts: [53600, 469050] },
  },
  2021: {
    single: { bracketStarts: [9950, 40525, 86375, 164925, 209425, 523600], gainRateStarts: [40400, 445850] },
    married_joint: { bracketStarts: [19900, 81050, 172750, 329850, 418850, 628300], gainRateStarts: [80800, 501600] },
    married_separate: { bracketStarts: [9950, 40525, 86375, 164925, 209425, 314150], gainRateStarts: [40400, 250800] },
    head_of_household: { bracketStarts: [14200, 54200, 86350, 164900, 209400, 523600], gainRateStarts: [54100, 473750] },
  },
  2022: {
    single: { bracketStarts: [10275, 41775, 89075, 170050, 215950, 539900], gainRateStarts: [41675, 459750] },
    married_joint: { bracketStarts: [20550, 83550, 178150, 340100, 431900, 647850], gainRateStarts: [83350, 517200] },
    married_separate: { bracketStarts: [10275, 41775, 89075, 170050, 215950, 323925], gainRateStarts: [41675, 258600] },
    head_of_household: { bracketStarts: [14650, 55900, 89050, 170050, 215950, 539900], gainRateStarts: [55800, 488500] },
  },
  2023: {
    single: { bracketStarts: [11000, 44725, 95375, 182100, 231250, 578125], gainRateStarts: [44625, 492300] },
    married_joint: { bracketStarts: [22000, 89450, 190750, 364200, 462500, 693750], gainRateStarts: [89250, 553850] },
    married_separate: { bracketStarts: [11000, 44725, 95375, 182100, 231250, 346875], gainRateStarts: [44625, 276900] },
    head_of_household: { bracketStarts: [15700, 59850, 95350, 182100, 231250, 578100], gainRateStarts: [59750, 523050] },
  },
};

interface RateBand { rate: number; min: number; max: number }

/** The bands of a base year in the shape the engine's worksheets read, or undefined for a year not in the table. */
export function baseYearRateBands(year: number, status: BracketStatus): { brackets: RateBand[]; ltcgBrackets: RateBand[] } | undefined {
  const rates = (BASE_YEAR_TAX_RATES as Record<number, Record<BracketStatus, BaseYearRates>>)[year]?.[status];
  if (!rates) return undefined;
  const bands = (percents: number[], starts: number[]) => percents.map((rate, i) => ({ rate, min: starts[i], max: starts[i + 1] ?? Infinity }));
  return {
    brackets: bands([0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37], [0, ...rates.bracketStarts]),
    ltcgBrackets: bands([0, 0.15, 0.20], [0, ...rates.gainRateStarts]),
  };
}

/** What a tax worksheet needs. */
export interface ScheduleJTaxAmounts {
  taxableIncome: number;
  qualifiedDividends: number;
  netCapitalGain: number;
  rate28Gain: number;
  unrecaptured1250Gain: number;
}

export interface ScheduleJInput {
  year: number;
  filingStatus: FilingStatus;
  facts: ScheduleJFacts;
  /** Line 1 and what it includes. */
  thisYear: ScheduleJTaxAmounts;
  /** Tax with this year's Tax Table and worksheets, at `filingStatus`. */
  taxThisYear: (amounts: ScheduleJTaxAmounts) => number;
  /** Tax with the Tax Rate Schedules of a base year. */
  taxInBaseYear: (baseYear: number, status: FilingStatus, amounts: ScheduleJTaxAmounts) => number;
}

export interface ScheduleJResult {
  lines: Record<string, number>;
  /** Taxable Income Worksheets for lines 5, 9 and 13, for base years with no taxable income. */
  taxableIncomeWorksheets: Record<string, Record<string, number>>;
  /** Line 23. */
  tax: number;
}

/** The lines to copy for a base year, in the order the form gives them: an earlier Schedule J comes before the return. */
export function scheduleJBaseYearSources(year: number, baseYear: number): { incomeLabel: string; taxLabel: string } {
  const from = (lines: [number, string][], fallback: string) =>
    `${lines.map(([scheduleJYear, line]) => `${scheduleJYear} Schedule J line ${line} if you used it`).join('; otherwise ')}; otherwise ${baseYear} Form 1040 line ${fallback}`;
  const yearsBefore = year - baseYear;
  const incomeLines: [number, string][] = [[year - 1, '11'], [year - 2, '15'], [year - 3, '3']];
  const taxLines: [number, string][] = [[year - 1, '12'], [year - 2, '16'], [year - 3, '4']];
  const forYear = (lines: [number, string][]) => (yearsBefore === 3 ? lines : yearsBefore === 2 ? [[year - 1, lines[1][1]], [year - 2, lines[2][1]]] as [number, string][] : [[year - 1, lines[2][1]]] as [number, string][]);
  return { incomeLabel: `Taxable income: ${from(forYear(incomeLines), '15')}`, taxLabel: `Tax: ${from(forYear(taxLines), '16')}` };
}

export function hasScheduleJFacts(facts: ScheduleJFacts | undefined): boolean {
  return positive(facts?.electedFarmIncome) > 0;
}

/** The base years for which the taxable income or the tax is not entered; the form can't be figured without them. */
export function missingScheduleJBaseYears(year: number, facts: ScheduleJFacts): number[] {
  return [year - 3, year - 2, year - 1].filter(baseYear => {
    const row = (facts.baseYears || []).find(b => Number(b.year) === baseYear);
    return !row || isBlank(row.tax) || (isBlank(row.taxableIncome) && !(positive(row.amountBelowZero) > 0));
  });
}

/** Taxable Income Worksheet, lines 1 to 5: the negative amount of a base year with no taxable income. */
function taxableIncomeWorksheet(row: ScheduleJBaseYear): Record<string, number> {
  const W: Record<string, number> = {};
  W['1'] = positive(row.amountBelowZero);
  const deductedLoss = positive(row.capitalLossDeducted);
  W['2'] = deductedLoss > 0 ? r2(Math.max(0, deductedLoss + positive(row.capitalLossCarriedToNextYear) - positive(row.scheduleDLine16Loss))) : 0;
  W['3'] = positive(row.netOperatingLoss);
  W['4'] = r2(W['2'] + W['3']);
  W['5'] = r2(Math.max(0, W['1'] - W['4']));
  return W;
}

/** Lines 1 to 23. Call only when missingScheduleJBaseYears is empty. */
export function computeScheduleJ(input: ScheduleJInput): ScheduleJResult {
  const { year, facts, thisYear } = input;
  const L: Record<string, number> = {};
  const taxableIncomeWorksheets: Record<string, Record<string, number>> = {};
  L['1'] = thisYear.taxableIncome;
  L['2a'] = r2(Math.min(positive(facts.electedFarmIncome), L['1']));
  L['2b'] = r2(Math.min(positive(facts.electedNetCapitalGain), thisYear.netCapitalGain, L['2a']));
  L['2c'] = r2(Math.min(positive(facts.electedUnrecaptured1250Gain), thisYear.unrecaptured1250Gain, L['2b']));
  L['3'] = r2(L['1'] - L['2a']);
  L['4'] = L['3'] > 0 ? input.taxThisYear({
    taxableIncome: L['3'], qualifiedDividends: thisYear.qualifiedDividends,
    // The elected gain has left line 3, so it is not among the gains taxed here.
    netCapitalGain: r2(thisYear.netCapitalGain - L['2b']),
    rate28Gain: Math.min(thisYear.rate28Gain, r2(thisYear.netCapitalGain - L['2b'])),
    unrecaptured1250Gain: r2(thisYear.unrecaptured1250Gain - L['2c']),
  }) : 0;
  L['6'] = r2(L['2a'] / 3);
  const gainShare = r2(L['2b'] / 3);
  const unrecaptured1250Share = r2(L['2c'] / 3);
  // [base year, line of its taxable income, line of the amount from line 6, combined line, tax line, line of its own tax]
  const baseYearLines: [number, string, string, string, string, string][] = [
    [year - 3, '5', '6', '7', '8', '19'], [year - 2, '9', '10', '11', '12', '20'], [year - 1, '13', '14', '15', '16', '21']];
  baseYearLines.forEach(([baseYear, incomeLine, shareLine, combinedLine, taxLine, ownTaxLine]) => {
    const row = (facts.baseYears || []).find(b => Number(b.year) === baseYear) as ScheduleJBaseYear;
    const typed = Number(row.taxableIncome) || 0;
    L[incomeLine] = typed;
    if (typed === 0 && positive(row.amountBelowZero) > 0) {
      taxableIncomeWorksheets[incomeLine] = taxableIncomeWorksheet(row);
      L[incomeLine] = taxableIncomeWorksheets[incomeLine]['5'] === 0 ? 0 : -taxableIncomeWorksheets[incomeLine]['5'];
    }
    L[shareLine] = L['6'];
    const combined = r2(L[incomeLine] + L['6']);
    // Line 7: "If zero or less, enter -0-". Lines 11 and 15 stay negative.
    L[combinedLine] = combinedLine === '7' ? Math.max(0, combined) : combined;
    L[taxLine] = L[combinedLine] > 0 ? r2(input.taxInBaseYear(baseYear, row.filingStatus || input.filingStatus, {
      taxableIncome: L[combinedLine], qualifiedDividends: positive(row.qualifiedDividends),
      netCapitalGain: r2(positive(row.netCapitalGain) + gainShare), rate28Gain: positive(row.rate28Gain),
      unrecaptured1250Gain: r2(positive(row.unrecaptured1250Gain) + unrecaptured1250Share),
    })) : 0;
    L[ownTaxLine] = positive(row.tax);
  });
  L['17'] = r2(L['4'] + L['8'] + L['12'] + L['16']);
  L['18'] = L['17'];
  L['22'] = r2(L['19'] + L['20'] + L['21']);
  L['23'] = r2(Math.max(0, L['18'] - L['22']));
  return { lines: L, taxableIncomeWorksheets, tax: L['23'] };
}
