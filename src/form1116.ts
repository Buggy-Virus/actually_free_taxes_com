/**
 * Form 1116, Foreign Tax Credit (Individual, Estate, or Trust), for the passive and general categories (WP-F8).
 *
 * Sources, read 2026-12-23: Form 1116 for 2024 (irs-prior/f1116--2024.pdf) and 2026 (irs-pdf/f1116.pdf, created
 * 7/1/26); Instructions for Form 1116 for 2024 (irs-prior/i1116--2024.pdf) and 2025 (irs-pdf/i1116.pdf, also the HTML
 * page) and the 2026 draft (irs-dft/i1116--dft.pdf; the final 2026 instructions are not out); Schedule B (Form 1116)
 * and its instructions (Rev. December 2026); Pub. 514 for 2024 and 2025; Instructions for Form 6251 for 2024, 2025 and
 * the 2026 draft, line 8 (AMT foreign tax credit).
 *
 * Part I, for each category: line 1a is the gross foreign income of the category (qualified dividends, capital gain
 * distributions and long-term gains adjusted as below); line 2 the expenses definitely related to it; line 3a the
 * standard deduction, or the Schedule A medical expenses, general sales taxes, real estate taxes and personal property
 * taxes when itemizing (the taxes not over Schedule A line 5e); line 3b the Schedule 1 Part II adjustments other than
 * interest (student loan interest is "other interest expense", line 4b; the senior deduction of Schedule 1-A is left
 * out); 3d the gross foreign income of the category before the adjustments (with income excluded on Form 2555); 3e the
 * gross income from all sources (same on every Form 1116); 3f = 3d / 3e rounded to four places, not over 1; 3g =
 * 3c x 3f. Line 4a: home mortgage interest x (gross foreign income of the category / gross income, both without the
 * Form 2555 exclusion, rounded to four places), when the gross foreign income of all categories (with the exclusion) is
 * over $5,000; otherwise all interest is allocated to U.S. income ("you can allocate"). Line 4b, "other interest
 * expense" apportioned by the asset method, is entered. Line 5 holds foreign capital losses. Line 7 = 1a - 6.
 *
 * Foreign qualified dividends and capital gains (instructions, "Foreign Qualified Dividends and Capital Gains
 * (Losses)" and "Worksheet for Line 18"): when the Qualified Dividends and Capital Gain Tax Worksheet line 5 (Schedule D
 * Tax Worksheet line 18) is more than zero and its line 23 is less than line 24 (line 45 less than 46), the foreign
 * amounts taxed at 15% are multiplied by 0.4054 and at 20% by 0.5405, those taxed at 0% are left off line 1a, and line
 * 18 is the Worksheet for Line 18 (multipliers 0.2432, 0.3243, 0.4595, 0.5946 on the worldwide 28%, 25%, 20% and 15%
 * amounts, and the 0% amount taken off in full). The adjustment exception (line 5 not over $383,900 / $191,950 for
 * 2024, $394,600 / $197,300 for 2025, $403,550 / $201,775 for the 2026 draft, $201,750 head of household; foreign
 * qualified dividends and capital gain not over $20,000) lets the filer make neither adjustment; when it is available
 * both ways are figured and the larger credit is used unless the filer declines the exception. Which part of the
 * foreign amounts is taxed at 0%, 15% and 20% is taken pro rata from the worksheet's amounts at each rate. Worksheet A
 * (the U.S. capital loss adjustment) reduces the foreign capital gain of each category by its share of the excess of
 * foreign capital gain net income over Schedule D line 16.
 *
 * Part III: line 9 the foreign taxes of the category; line 10 the carryovers (Schedule B (Form 1116) line 3, column
 * (xiv)); line 12 reductions (entered); line 14 = 11 - 12. Line 16 allocates a foreign loss of one category to the
 * other category's income, then a U.S. loss (taxable income below the foreign income) pro rata. Line 17 = 15 + 16; 18
 * is Form 1040 line 15 for 2024, and line 11b minus line 14 plus the Schedule 1-A senior deduction (2025 line 37, 2026
 * line 43) after that; 19 = 17 / 18 (1 when 17 is more); 20 = Form 1040 line 16 plus Schedule 2 line 1z; 21 = 20 x 19;
 * 24 the smaller of 14 and 23. Part IV: 32 adds line 24 of both categories, 33 the smaller of 20 and 32, 35 = 33 to
 * Schedule 3 line 1 (no boycott reduction).
 *
 * Carryback and carryover (instructions, line 10; Pub. 514 "Carryback and Carryover"): the current year's taxes are
 * used first, then the carryovers from the earliest year; the unused tax of the year is carried back one year up to that
 * year's excess limit (entered) and the rest forward ten years. A carryover more than ten years old expires.
 *
 * AMT foreign tax credit (Form 6251 instructions, line 8): an AMT Form 1116 for each category with AMT amounts. Part I
 * keeps the regular income and deductions except those not allowed for the AMT (the standard deduction and the taxes on
 * line 3a); the qualified dividend multipliers are 0.5357 and 0.7143 when Form 6251 line 38 is less than line 39 and
 * line 17 is more than zero (not needed under the adjustment exception when line 17 is not over the 28% breakpoint);
 * with the simplified limitation election line 17 is the regular line 17. Line 18 is Form 6251 line 4, or the AMT
 * Worksheet for Line 18 (line 36 x 0.1071, line 33 x 0.2857, line 30 x 0.4643, line 23 in full); line 20 is Form 6251
 * line 7.
 */
import { dollarsAndCents } from './amount-text.js';
import { TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (v: unknown) => Math.max(0, Number(v) || 0);
const roundToFourPlaces = (n: number) => Math.round(n * 10000) / 10000;

export type ForeignIncomeCategory = 'passive' | 'general';
export const FOREIGN_INCOME_CATEGORIES: ForeignIncomeCategory[] = ['passive', 'general'];

/** The adjustment exception's limit on the worksheet's line 5 (the top of the 24% bracket), by year. */
export const FORM_1116_ADJUSTMENT_EXCEPTION_LIMITS: Record<TaxYear, { joint: number; single: number; headOfHousehold: number }> = {
  2024: { joint: 383900, single: 191950, headOfHousehold: 191950 },
  2025: { joint: 394600, single: 197300, headOfHousehold: 197300 },
  2026: { joint: 403550, single: 201775, headOfHousehold: 201750 },
};
/** Foreign qualified dividends and capital gain must be less than this for the adjustment exception. */
export const FORM_1116_ADJUSTMENT_EXCEPTION_FOREIGN_GAIN_LIMIT = 20000;
/** Gross foreign income at or below which all interest expense may be allocated to U.S. income (lines 4a and 4b). */
export const FORM_1116_INTEREST_ALLOCATION_THRESHOLD = 5000;
/** Line 1a multipliers for foreign amounts taxed at 15% and 20%: regular tax, and the AMT Form 1116. */
export const FORM_1116_RATE_DIFFERENTIAL_MULTIPLIERS = { regular: { fifteen: 0.4054, twenty: 0.5405 }, amt: { fifteen: 0.5357, twenty: 0.7143 } };
/** Carryovers may be used for ten years after the year the unused tax arose. */
export const FOREIGN_TAX_CARRYOVER_YEARS = 10;

/** One piece of foreign source income already on the return, with the foreign tax paid on it, as the engine gathers it. */
export interface ForeignIncomeItem {
  category: ForeignIncomeCategory;
  /** Where it came from, for the result (for example "1099-DIV: Fund"). */
  label: string;
  country?: string;
  /** Gross foreign income other than qualified dividends and capital gains (interest, nonqualified dividends, wages, gross business income, rents). */
  ordinaryGrossIncome: number;
  qualifiedDividends: number;
  /** Long-term gains: capital gain distributions plus net long-term capital gain (may be negative). */
  longTermCapitalGain: number;
  /** Net short-term capital gain (may be negative). */
  shortTermCapitalGain: number;
  /** Line 2: expenses definitely related to this income. */
  definitelyRelatedExpenses: number;
  /** Line 8: foreign taxes paid or accrued, in U.S. dollars. */
  foreignTaxPaid: number;
  /** Foreign earned income excluded on Form 2555 (lines 3d and 3e only). */
  excludedOnForm2555: number;
}

/** An unused foreign tax carried to this year, by the year it arose (Schedule B (Form 1116)). */
export interface ForeignTaxCarryoverIn {
  originYear: number;
  amount: number;
}

/** What each category's facts add to Part I and Part III. */
export interface Form1116CategoryFacts {
  /** Line 2: the part of state and local income taxes related to the foreign income. */
  stateIncomeTaxRelated: number;
  /** Line 4b: other interest expense apportioned to the foreign income (asset method). */
  otherInterestExpense: number;
  /** Line 12: reduction in foreign taxes (for example taxes on income excluded on Form 2555). */
  foreignTaxReduction: number;
  /** Last year's excess limit in this category, which this year's unused tax is carried back to. */
  priorYearExcessLimitation: number;
  /** Regular tax carryovers in. */
  carryovers: ForeignTaxCarryoverIn[];
  /** AMT foreign tax credit carryovers in. */
  amtCarryovers: ForeignTaxCarryoverIn[];
}

/** The worksheet the regular tax was figured on (Form 1040 line 16), for the qualified dividend and capital gain rules. */
export interface CapitalGainWorksheetLines {
  method: 'tax_table' | 'tax_computation_worksheet' | 'qdcg_worksheet' | 'schedule_d_worksheet';
  lines: Record<string, number>;
}

/** Amounts taxed at each capital gain rate (worldwide), and whether the rate differential adjustment is required. */
interface RateSplit {
  mustAdjust: boolean;
  /** The worksheet line that decides the adjustment exception (QDCG line 5 or Schedule D Tax Worksheet line 18; Form 6251 line 17 for the AMT). */
  exceptionTestAmount: number;
  zero: number;
  fifteen: number;
  twenty: number;
  twentyFive: number;
  twentyEight: number;
}

export interface Form1116Input {
  year: TaxYear;
  filingStatus: string;
  items: ForeignIncomeItem[];
  facts: Record<ForeignIncomeCategory, Form1116CategoryFacts>;
  /** Line 3a for the regular tax: the standard deduction, or the listed Schedule A deductions. */
  line3aRegular: number;
  /** Line 3a for the AMT: the Schedule A medical expenses when itemizing, otherwise zero. */
  line3aAmt: number;
  /** Line 3b: Schedule 1 Part II adjustments other than interest. */
  line3b: number;
  /** Schedule A line 8e (deductible home mortgage interest), zero when not itemizing. */
  homeMortgageInterest: number;
  /** Line 3e (gross income from all sources, with income excluded on Form 2555). */
  grossIncomeAllSources: number;
  /** Line 18 before the Worksheet for Line 18 (Form 1040 line 15 for 2024; 11b - 14 + senior deduction after). */
  taxableIncomeForLimit: number;
  /** Line 20: Form 1040 line 16 plus Schedule 2 line 1z. */
  regularTaxForLimit: number;
  /** Schedule D line 16 (net capital gain or loss), for Worksheet A line 3. */
  capitalGainNetIncome: number;
  worksheet: CapitalGainWorksheetLines;
  /** Decline the adjustment exception: always adjust when the rules require it. */
  declineAdjustmentException: boolean;
}

export interface Form1116CategoryResult {
  category: ForeignIncomeCategory;
  /** Lines 1a to 24, by line number. */
  lines: Record<string, number>;
  /** Unused foreign tax of this year carried back to last year (needs Form 1040-X for last year). */
  carrybackToPriorYear: number;
  /** Unused foreign tax carried to next year, by the year it arose (Schedule B (Form 1116)). */
  carryoversToNextYear: ForeignTaxCarryoverIn[];
  /** Carryovers that reach their tenth year unused and expire. */
  expiredCarryovers: number;
}

export interface Form1116Result {
  categories: Form1116CategoryResult[];
  /** Lines 25 to 35 (Part IV). */
  summary: Record<string, number>;
  /** Line 35: the foreign tax credit for Schedule 3 line 1. */
  credit: number;
  /** Whether foreign qualified dividends and capital gains were adjusted (line 1a and the Worksheet for Line 18). */
  adjustedForCapitalGainRates: boolean;
  /** Whether the adjustment exception was available and was used. */
  adjustmentExceptionUsed: boolean;
  /** The Worksheet for Line 18, when used. */
  line18Worksheet?: Record<string, number>;
  notes: string[];
}

export interface AmtForm1116Input {
  /** Form 6251 line 4 (AMTI), line 7 (tentative minimum tax before the credit), line 17 and Part III lines 23, 30, 33, 36, 38, 39. */
  amtLine4: number;
  amtLine7: number;
  amtPartIII?: Record<string, number>;
  /** The Form 6251 28% breakpoint ($239,100 / $119,550 for 2025). */
  rate28Breakpoint: number;
  simplifiedLimitationElection: boolean;
}

export interface AmtForm1116Result {
  categories: Form1116CategoryResult[];
  summary: Record<string, number>;
  /** Form 6251 line 8. */
  credit: number;
  line18Worksheet?: Record<string, number>;
}

/** Category totals of the items, before any adjustment. */
interface CategoryTotals {
  ordinaryGrossIncome: number;
  qualifiedDividends: number;
  longTermCapitalGain: number;
  shortTermCapitalGain: number;
  definitelyRelatedExpenses: number;
  foreignTaxPaid: number;
  excludedOnForm2555: number;
}

function totalsFor(items: ForeignIncomeItem[], category: ForeignIncomeCategory): CategoryTotals {
  const own = items.filter(i => i.category === category);
  const sum = (pick: (i: ForeignIncomeItem) => number) => r2(own.reduce((t, i) => t + (Number(pick(i)) || 0), 0));
  return {
    ordinaryGrossIncome: sum(i => pos(i.ordinaryGrossIncome)),
    qualifiedDividends: sum(i => pos(i.qualifiedDividends)),
    longTermCapitalGain: sum(i => i.longTermCapitalGain),
    shortTermCapitalGain: sum(i => i.shortTermCapitalGain),
    definitelyRelatedExpenses: sum(i => pos(i.definitelyRelatedExpenses)),
    foreignTaxPaid: sum(i => pos(i.foreignTaxPaid)),
    excludedOnForm2555: sum(i => pos(i.excludedOnForm2555)),
  };
}

export function adjustmentExceptionLimit(year: TaxYear, filingStatus: string): number {
  const limits = FORM_1116_ADJUSTMENT_EXCEPTION_LIMITS[year];
  if (filingStatus === 'married_joint' || filingStatus === 'qualifying_surviving_spouse') return limits.joint;
  if (filingStatus === 'head_of_household') return limits.headOfHousehold;
  return limits.single;
}

/** The regular tax rate split from the Form 1040 line 16 worksheet. */
function regularRateSplit(worksheet: CapitalGainWorksheetLines): RateSplit {
  const L = worksheet.lines;
  const v = (k: number) => Number(L[k]) || 0;
  if (worksheet.method === 'qdcg_worksheet') {
    return { mustAdjust: v(5) > 0 && v(23) < v(24), exceptionTestAmount: v(5), zero: v(9), fifteen: v(17), twenty: v(20), twentyFive: 0, twentyEight: 0 };
  }
  if (worksheet.method === 'schedule_d_worksheet') {
    return { mustAdjust: v(18) > 0 && v(45) < v(46), exceptionTestAmount: v(18), zero: v(22), fifteen: v(30), twenty: v(33), twentyFive: v(39), twentyEight: v(42) };
  }
  return { mustAdjust: false, exceptionTestAmount: 0, zero: 0, fifteen: 0, twenty: 0, twentyFive: 0, twentyEight: 0 };
}

/** The AMT rate split from Form 6251 Part III (lines 23, 30, 33 and 36). */
function amtRateSplit(partIII: Record<string, number> | undefined): RateSplit {
  if (!partIII) return { mustAdjust: false, exceptionTestAmount: 0, zero: 0, fifteen: 0, twenty: 0, twentyFive: 0, twentyEight: 0 };
  const v = (k: string) => Number(partIII[k]) || 0;
  return { mustAdjust: v('38') < v('39') && v('17') > 0, exceptionTestAmount: v('17'), zero: v('23'), fifteen: v('30'), twenty: v('33'), twentyFive: v('36'), twentyEight: 0 };
}

/**
 * Worksheet A: the U.S. capital loss adjustment for each category with a foreign capital gain (lines 1-8). Returns each
 * category's capital gain after the adjustment (a loss is returned unchanged).
 */
function usCapitalLossAdjustment(totals: Record<ForeignIncomeCategory, CategoryTotals>, capitalGainNetIncome: number): Record<ForeignIncomeCategory, number> {
  const line1: Record<ForeignIncomeCategory, number> = { passive: 0, general: 0 };
  FOREIGN_INCOME_CATEGORIES.forEach(c => { line1[c] = r2(totals[c].longTermCapitalGain + totals[c].shortTermCapitalGain); });
  const line2 = r2(line1.passive + line1.general);
  const out = { ...line1 };
  if (line2 <= 0) return out;
  const line3 = Math.max(0, capitalGainNetIncome);
  const line4 = r2(Math.max(0, line2 - line3));
  if (line4 <= 0) return out;
  FOREIGN_INCOME_CATEGORIES.forEach(c => {
    if (line1[c] <= 0) return;
    const line6 = roundToFourPlaces(line1[c] / line2);
    out[c] = r2(line1[c] - line4 * line6);
  });
  return out;
}

interface PartIOptions {
  line3a: number;
  multipliers: { fifteen: number; twenty: number } | null;
  split: RateSplit;
}

/** Part I of one category (lines 1a to 7). */
function figurePartI(input: Form1116Input, totals: Record<ForeignIncomeCategory, CategoryTotals>, category: ForeignIncomeCategory,
  adjustedCapitalGain: Record<ForeignIncomeCategory, number>, options: PartIOptions): Record<string, number> {
  const t = totals[category];
  const facts = input.facts[category];
  const L: Record<string, number> = {};
  // Capital gain of the category after Worksheet A, split between long-term and short-term in proportion.
  const netGain = adjustedCapitalGain[category];
  const grossNet = r2(t.longTermCapitalGain + t.shortTermCapitalGain);
  let longTermGain = 0, shortTermGain = 0, capitalLoss = 0;
  if (netGain > 0 && grossNet > 0) {
    const positiveLong = Math.max(0, t.longTermCapitalGain), positiveShort = Math.max(0, t.shortTermCapitalGain);
    const positiveTotal = positiveLong + positiveShort;
    longTermGain = positiveTotal > 0 ? r2(netGain * positiveLong / positiveTotal) : 0;
    shortTermGain = r2(netGain - longTermGain);
  } else if (netGain < 0) {
    capitalLoss = -netGain;
  }
  // Foreign amounts taxed at the capital gain rates: qualified dividends and long-term gain, split pro rata among the
  // worldwide amounts at 0%, 15% and 20%.
  const preferential = r2(t.qualifiedDividends + longTermGain);
  let preferentialOnLine1a = preferential;
  let lossOnLine5 = capitalLoss;
  if (options.multipliers) {
    const s = options.split;
    const pool = s.zero + s.fifteen + s.twenty;
    preferentialOnLine1a = pool > 0
      ? r2(preferential * (s.fifteen / pool) * options.multipliers.fifteen + preferential * (s.twenty / pool) * options.multipliers.twenty)
      : r2(preferential * options.multipliers.fifteen);
    // A long-term loss is in the 15% rate group (Pub. 514 Table 4); a short-term loss is not adjusted.
    if (capitalLoss > 0) {
      const longTermLoss = Math.min(capitalLoss, Math.max(0, -t.longTermCapitalGain));
      lossOnLine5 = r2(longTermLoss * options.multipliers.fifteen + (capitalLoss - longTermLoss));
    }
  }
  L['1a'] = r2(t.ordinaryGrossIncome + preferentialOnLine1a + shortTermGain);
  L['2'] = r2(t.definitelyRelatedExpenses + facts.stateIncomeTaxRelated);
  L['3a'] = r2(options.line3a);
  L['3b'] = r2(input.line3b);
  L['3c'] = r2(L['3a'] + L['3b']);
  // Gross income counts gains before losses and without the rate adjustments, plus income excluded on Form 2555.
  L['3d'] = r2(t.ordinaryGrossIncome + t.qualifiedDividends + Math.max(0, t.longTermCapitalGain) + Math.max(0, t.shortTermCapitalGain) + t.excludedOnForm2555);
  L['3e'] = r2(Math.max(input.grossIncomeAllSources, L['3d']));
  L['3f'] = L['3e'] > 0 ? Math.min(1, roundToFourPlaces(L['3d'] / L['3e'])) : 0;
  L['3g'] = r2(L['3c'] * L['3f']);
  const allForeignGross = r2(FOREIGN_INCOME_CATEGORIES.reduce((sum, c) => sum + totals[c].ordinaryGrossIncome + totals[c].qualifiedDividends
    + Math.max(0, totals[c].longTermCapitalGain) + Math.max(0, totals[c].shortTermCapitalGain) + totals[c].excludedOnForm2555, 0));
  if (allForeignGross > FORM_1116_INTEREST_ALLOCATION_THRESHOLD && input.homeMortgageInterest > 0) {
    // Worksheet for Home Mortgage Interest: both incomes without the Form 2555 exclusion.
    const worksheetLine1 = r2(L['3d'] - t.excludedOnForm2555);
    const worksheetLine2 = r2(L['3e'] - FOREIGN_INCOME_CATEGORIES.reduce((sum, c) => sum + totals[c].excludedOnForm2555, 0));
    const worksheetLine3 = worksheetLine2 > 0 ? roundToFourPlaces(worksheetLine1 / worksheetLine2) : 0;
    L['4a'] = r2(input.homeMortgageInterest * worksheetLine3);
  } else {
    L['4a'] = 0;
  }
  L['4b'] = r2(facts.otherInterestExpense);
  L['5'] = r2(lossOnLine5);
  L['6'] = r2(L['2'] + L['3g'] + L['4a'] + L['4b'] + L['5']);
  L['7'] = r2(L['1a'] - L['6']);
  return L;
}

/**
 * Lines 15-17 of both categories: a foreign loss in one category reduces the other category's income, then a U.S. loss
 * (the foreign income above taxable income) reduces the categories pro rata.
 */
function allocateLosses(line15: Record<ForeignIncomeCategory, number>, active: ForeignIncomeCategory[], line18: number): Record<ForeignIncomeCategory, number> {
  const line16: Record<ForeignIncomeCategory, number> = { passive: 0, general: 0 };
  const positive = active.filter(c => line15[c] > 0);
  const negative = active.filter(c => line15[c] < 0);
  const totalPositive = positive.reduce((t, c) => t + line15[c], 0);
  const totalLoss = negative.reduce((t, c) => t - line15[c], 0);
  if (totalPositive > 0 && totalLoss > 0) {
    const used = Math.min(totalPositive, totalLoss);
    positive.forEach(c => { line16[c] = r2(line16[c] - used * line15[c] / totalPositive); });
    negative.forEach(c => { line16[c] = r2(line16[c] + used * (-line15[c]) / totalLoss); });
  }
  const after = (c: ForeignIncomeCategory) => r2(line15[c] + line16[c]);
  const foreignTotal = active.reduce((t, c) => t + Math.max(0, after(c)), 0);
  const usLoss = r2(foreignTotal - Math.max(0, line18));
  if (usLoss > 0 && foreignTotal > 0) {
    active.filter(c => after(c) > 0).forEach(c => { line16[c] = r2(line16[c] - usLoss * after(c) / foreignTotal); });
  }
  return line16;
}

/**
 * Uses the year's taxes and the carryovers against the limit (lines 9-14, 23 and 24) and figures what is carried back
 * and forward. Current-year taxes are used first, then carryovers from the earliest year.
 */
export function applyForeignTaxCarryovers(year: number, currentYearTax: number, limit: number, carryoversIn: ForeignTaxCarryoverIn[], priorYearExcessLimitation: number) {
  const valid = carryoversIn
    .filter(c => c.originYear < year && c.originYear >= year - FOREIGN_TAX_CARRYOVER_YEARS && c.amount > 0)
    .map(c => ({ originYear: c.originYear, amount: r2(c.amount) }))
    .sort((a, b) => a.originYear - b.originYear);
  const carryoverTotal = r2(valid.reduce((t, c) => t + c.amount, 0));
  const usedCurrent = Math.min(currentYearTax, Math.max(0, limit));
  let room = r2(Math.max(0, limit) - usedCurrent);
  const left: ForeignTaxCarryoverIn[] = [];
  let carryoverUsed = 0;
  valid.forEach(c => {
    const use = Math.min(room, c.amount);
    room = r2(room - use);
    carryoverUsed = r2(carryoverUsed + use);
    if (c.amount - use > 0.004) left.push({ originYear: c.originYear, amount: r2(c.amount - use) });
  });
  const unusedCurrent = r2(currentYearTax - usedCurrent);
  const carrybackToPriorYear = r2(Math.min(unusedCurrent, Math.max(0, priorYearExcessLimitation)));
  const carriedForward = r2(unusedCurrent - carrybackToPriorYear);
  // A carryover from (year - 10) can't go to next year.
  const expiredCarryovers = r2(left.filter(c => c.originYear <= year - FOREIGN_TAX_CARRYOVER_YEARS).reduce((t, c) => t + c.amount, 0));
  const carryoversToNextYear = left.filter(c => c.originYear > year - FOREIGN_TAX_CARRYOVER_YEARS);
  if (carriedForward > 0) carryoversToNextYear.push({ originYear: year, amount: carriedForward });
  return { carryoverTotal, creditAllowed: r2(usedCurrent + carryoverUsed), carrybackToPriorYear, carryoversToNextYear, expiredCarryovers };
}

interface FigureOptions {
  line3a: number;
  multipliers: { fifteen: number; twenty: number } | null;
  split: RateSplit;
  line18: number;
  line20: number;
  amt: boolean;
  /** Simplified limitation election: line 17 comes from the regular form. */
  regularLine17?: Record<ForeignIncomeCategory, number>;
}

function figureForm(input: Form1116Input, options: FigureOptions) {
  const totals = { passive: totalsFor(input.items, 'passive'), general: totalsFor(input.items, 'general') };
  const active = FOREIGN_INCOME_CATEGORIES.filter(c => input.items.some(i => i.category === c)
    || input.facts[c].carryovers.length > 0 || (options.amt && input.facts[c].amtCarryovers.length > 0));
  const adjustedCapitalGain = usCapitalLossAdjustment(totals, input.capitalGainNetIncome);
  const partI: Record<ForeignIncomeCategory, Record<string, number>> = { passive: {}, general: {} };
  const line15: Record<ForeignIncomeCategory, number> = { passive: 0, general: 0 };
  active.forEach(c => {
    partI[c] = figurePartI(input, totals, c, adjustedCapitalGain, options);
    line15[c] = partI[c]['7'];
  });
  const line18 = r2(Math.max(0, options.line18));
  const line16 = options.regularLine17 ? { passive: 0, general: 0 } : allocateLosses(line15, active, line18);
  const categories: Form1116CategoryResult[] = active.map(c => {
    const L = { ...partI[c] };
    const facts = input.facts[c];
    L['8'] = totals[c].foreignTaxPaid;
    L['9'] = L['8'];
    const carryovers = options.amt ? facts.amtCarryovers : facts.carryovers;
    L['12'] = r2(Math.min(r2(L['9']), facts.foreignTaxReduction));
    const currentYearTax = r2(L['9'] - L['12']);
    L['15'] = line15[c];
    L['16'] = options.regularLine17 ? 0 : line16[c];
    L['17'] = options.regularLine17 ? options.regularLine17[c] : r2(L['15'] + L['16']);
    L['18'] = line18;
    L['19'] = L['17'] <= 0 || line18 <= 0 ? 0 : (L['17'] > line18 ? 1 : L['17'] / line18);
    L['20'] = r2(Math.max(0, options.line20));
    L['21'] = r2(L['20'] * L['19']);
    L['22'] = 0;
    L['23'] = r2(L['21'] + L['22']);
    const carry = applyForeignTaxCarryovers(input.year, currentYearTax, L['23'], carryovers, options.amt ? 0 : facts.priorYearExcessLimitation);
    L['10'] = carry.carryoverTotal;
    L['11'] = r2(L['9'] + L['10']);
    L['13'] = 0;
    L['14'] = r2(L['11'] - L['12'] + L['13']);
    L['24'] = r2(Math.min(L['14'], L['23']));
    return { category: c, lines: L, carrybackToPriorYear: carry.carrybackToPriorYear, carryoversToNextYear: carry.carryoversToNextYear, expiredCarryovers: carry.expiredCarryovers };
  });
  const summary: Record<string, number> = {};
  summary['27'] = categories.find(c => c.category === 'passive')?.lines['24'] || 0;
  summary['28'] = categories.find(c => c.category === 'general')?.lines['24'] || 0;
  summary['32'] = r2(summary['27'] + summary['28']);
  summary['33'] = r2(Math.min(Math.max(0, options.line20), summary['32']));
  summary['34'] = 0;
  summary['35'] = r2(summary['33'] - summary['34']);
  return { categories, summary, line17: Object.fromEntries(categories.map(c => [c.category, c.lines['17']])) as Record<ForeignIncomeCategory, number> };
}

/** The Worksheet for Line 18 (regular tax). */
function line18Worksheet(taxableIncome: number, split: RateSplit): Record<string, number> {
  const W: Record<string, number> = {};
  W['1'] = r2(taxableIncome);
  W['2'] = split.twentyEight; W['3'] = r2(W['2'] * 0.2432);
  W['4'] = split.twentyFive; W['5'] = r2(W['4'] * 0.3243);
  W['6'] = split.twenty; W['7'] = r2(W['6'] * 0.4595);
  W['8'] = split.fifteen; W['9'] = r2(W['8'] * 0.5946);
  W['10'] = split.zero;
  W['11'] = r2(W['3'] + W['5'] + W['7'] + W['9'] + W['10']);
  W['12'] = r2(Math.max(0, W['1'] - W['11']));
  return W;
}

/** The AMT Worksheet for Line 18 (Form 6251 instructions, Step 4). */
function amtLine18Worksheet(amti: number, split: RateSplit): Record<string, number> {
  const W: Record<string, number> = {};
  W['1'] = r2(amti);
  W['4'] = split.twentyFive; W['5'] = r2(W['4'] * 0.1071);
  W['6'] = split.twenty; W['7'] = r2(W['6'] * 0.2857);
  W['8'] = split.fifteen; W['9'] = r2(W['8'] * 0.4643);
  W['10'] = split.zero;
  W['11'] = r2(W['5'] + W['7'] + W['9'] + W['10']);
  W['12'] = r2(Math.max(0, W['1'] - W['11']));
  return W;
}

function foreignPreferentialAmount(items: ForeignIncomeItem[]): number {
  return r2(items.reduce((t, i) => t + pos(i.qualifiedDividends) + Math.max(0, i.longTermCapitalGain), 0));
}

/** Form 1116 for the regular tax, the passive and general categories, with Part IV. */
export function computeForm1116(input: Form1116Input): Form1116Result {
  const notes: string[] = [];
  const split = regularRateSplit(input.worksheet);
  const exceptionAvailable = split.mustAdjust
    && split.exceptionTestAmount <= adjustmentExceptionLimit(input.year, input.filingStatus)
    && foreignPreferentialAmount(input.items) < FORM_1116_ADJUSTMENT_EXCEPTION_FOREIGN_GAIN_LIMIT;
  const plainOptions: FigureOptions = { line3a: input.line3aRegular, multipliers: null, split, line18: input.taxableIncomeForLimit, line20: input.regularTaxForLimit, amt: false };
  const plain = figureForm(input, plainOptions);
  let chosen = plain;
  let adjusted = false;
  let worksheet: Record<string, number> | undefined;
  if (split.mustAdjust) {
    worksheet = line18Worksheet(input.taxableIncomeForLimit, split);
    const adjustedForm = figureForm(input, { ...plainOptions, multipliers: FORM_1116_RATE_DIFFERENTIAL_MULTIPLIERS.regular, line18: worksheet['12'] });
    if (!exceptionAvailable || input.declineAdjustmentException || adjustedForm.summary['35'] > plain.summary['35']) {
      chosen = adjustedForm;
      adjusted = true;
    }
  }
  if (!adjusted) worksheet = undefined;
  const adjustmentExceptionUsed = exceptionAvailable && !adjusted;
  if (adjustmentExceptionUsed) notes.push('Form 1116: the adjustment exception for qualified dividends and capital gains is used (no line 1a adjustment and no Worksheet for Line 18), which gives the larger credit.');
  else if (adjusted && exceptionAvailable) notes.push('Form 1116: the adjustment exception was available; adjusting the qualified dividends and capital gains gives the larger credit' + (input.declineAdjustmentException ? ' (and the exception was declined).' : '.'));
  chosen.categories.forEach(c => {
    const name = c.category === 'passive' ? 'passive category' : 'general category';
    if (c.carrybackToPriorYear > 0) notes.push(`Form 1116 (${name}): ${dollarsAndCents(c.carrybackToPriorYear)} of this year's unused foreign tax is carried back to ${input.year - 1}; file Form 1040-X for ${input.year - 1} with a revised Form 1116.`);
    const forward = r2(c.carryoversToNextYear.reduce((t, x) => t + x.amount, 0));
    if (forward > 0) notes.push(`Form 1116 (${name}): ${dollarsAndCents(forward)} of unused foreign tax carries over to ${input.year + 1} (Schedule B (Form 1116)): ${c.carryoversToNextYear.map(x => `${x.originYear} ${dollarsAndCents(x.amount)}`).join(', ')}.`);
    if (c.expiredCarryovers > 0) notes.push(`Form 1116 (${name}): ${dollarsAndCents(c.expiredCarryovers)} of carryover from ${input.year - FOREIGN_TAX_CARRYOVER_YEARS} expires unused.`);
  });
  return { categories: chosen.categories, summary: chosen.summary, credit: chosen.summary['35'], adjustedForCapitalGainRates: adjusted, adjustmentExceptionUsed, line18Worksheet: worksheet, notes };
}

/**
 * The AMT Form 1116 (Form 6251 line 8) for the same categories, using the regular form's adjustment exception choice.
 */
export function computeAmtForm1116(input: Form1116Input, regular: Form1116Result, amt: AmtForm1116Input): AmtForm1116Result {
  const split = amtRateSplit(amt.amtPartIII);
  // The AMT adjustment is not needed when the filer used the adjustment exception and Form 6251 line 17 is not over
  // the 28% breakpoint.
  const mustAdjust = split.mustAdjust && !(regular.adjustmentExceptionUsed && split.exceptionTestAmount <= amt.rate28Breakpoint);
  let line18 = amt.amtLine4;
  let worksheet: Record<string, number> | undefined;
  if (mustAdjust) {
    worksheet = amtLine18Worksheet(amt.amtLine4, split);
    line18 = worksheet['12'];
  }
  const regularLine17 = amt.simplifiedLimitationElection
    ? Object.fromEntries(regular.categories.map(c => [c.category, c.lines['17']])) as Record<ForeignIncomeCategory, number>
    : undefined;
  const form = figureForm(input, {
    line3a: input.line3aAmt, multipliers: mustAdjust ? FORM_1116_RATE_DIFFERENTIAL_MULTIPLIERS.amt : null, split,
    line18, line20: amt.amtLine7, amt: true, regularLine17,
  });
  return { categories: form.categories, summary: form.summary, credit: form.summary['35'], line18Worksheet: worksheet };
}
