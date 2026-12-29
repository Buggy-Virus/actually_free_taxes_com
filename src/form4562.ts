/**
 * Form 4562, Depreciation: Part I (section 179), Part II (special depreciation allowance and other depreciation), Part III
 * (MACRS under GDS and ADS), line 22 and Part V (listed property). Part VI, amortization, is in src/amortization.ts, and
 * the MACRS method, percentage and deduction of one asset in src/macrs-depreciation.ts.
 *
 * Sources, read 2026-12-23:
 * - Instructions for Form 4562 (2024, 2025; the 2026 instructions are not out, and the draft found is the 2025 one):
 *   section 179 limits $1,220,000 / $3,050,000 (2024) and $2,500,000 / $4,000,000 (2025), the separate return half,
 *   line 11 business income limit and line 13 carryover; the special depreciation allowance: 60% for 2024; for 2025
 *   100% for property acquired after January 19, 2025 (40% by election) and 40% for property acquired before
 *   January 20, 2025; the mid-quarter convention
 *   (more than 40% of the year's depreciable bases placed in service in the last 3 months).
 * - Rev. Proc. 2026-15 section 2.02, the 2026 Instructions for Form 2106 (line 31 note) and IRC 168(k)(6)(A)(v) before
 *   P.L. 119-21 (read 2026-12-26): property acquired after September 27, 2017 and before January 20, 2025, and placed
 *   in service in 2026, gets 20%. The 2025 instructions' "placed in service before January 1, 2026" is only the limit
 *   of that year's 40% rate.
 * - Property acquired before September 28, 2017 (read 2026-12-26): the 2024 and 2025 instructions give the allowance only
 *   to "certain qualified property acquired after September 27, 2017"; P.L. 115-97 section 13201(h) applies the present
 *   IRC 168(k) only to property acquired after that day (not later than its written binding contract), and the older
 *   allowance ended for property placed in service after 2019 (2020 with a long production period). So the rate is 0.
 * - Rev. Proc. 2025-32 section 4.24: 2026 section 179 limit $2,560,000, reduced above $4,090,000.
 * - Pub. 225 (2026) Table 7-1 and chapter 7: farm recovery periods (new farm machinery 5 years, used 7, single purpose
 *   agricultural structures 10, drainage tile 15, farm buildings 20, breeding hogs 3), the 200% declining balance method
 *   for 3- to 10-year farm property placed in service after 2017 (150% for 15- and 20-year property, as Tables A-1 to A-5
 *   have it), and drainage tile among the property that can qualify for the section 179 deduction.
 * - Pub. 946 (2025) chapter 4, Sale or Other Disposition Before the Recovery Period Ends (read 2026-12-25, with Form
 *   4797): the year of sale gets half a year's depreciation (half-year convention), 12.5%, 37.5%, 62.5% or 87.5% by the
 *   quarter of sale (mid-quarter), or the months in service with half a month for the month of sale (mid-month);
 *   property placed in service and disposed of in the same year gets none and is not in the mid-quarter test.
 * - Pub. 946 (2024, 2025) Appendix A Tables A-1 (half-year), A-2 to A-5 (mid-quarter), A-6 (27.5 years, mid-month) and
 *   A-7a (39 years, mid-month); section 179 business income limit (wages count; figured without the section 179
 *   deduction and the self-employment tax deduction); property expensed under section 179 is left out of the
 *   mid-quarter test.
 *
 * Read 2026-12-29:
 * - Instructions for Form 4562 (2024) and (2025), lines 14 to 20 and Part V: long production period property and certain
 *   aircraft get 80% in 2024, and in 2025 60% when acquired before January 20, 2025 or by election; specified plants in
 *   the year planted; qualified production property placed in service after July 4, 2025; no allowance for property that
 *   must be depreciated under ADS, or for listed property used 50% or less in a qualified business use.
 * - Instructions for Form 2106 (2026), line 31, and Rev. Proc. 2026-15: 40% in 2026 for long production period property
 *   acquired before January 20, 2025.
 * - Form 4562 for 2026 (draft created 12/14/26): lines 14a to 14d, 19g to 19k and 20a to 20e.
 * - Pub. 946 (2024) and (2025) chapter 2 (qualified section 179 real property; sport utility vehicles; "Section 1231 gains
 *   (or losses)" and a partner's share of business income in the business income limit) and chapter 5 (listed property:
 *   the more-than-50% test, straight line over the ADS period below it, passenger automobile limits, deductions after the
 *   recovery period).
 * - Rev. Proc. 2019-13: after a 100% allowance held down by the automobile limit, the tables are applied to what is left.
 */
import { dollarsAndCents } from './amount-text.js';
import { isAmountEntered } from './entered-amounts.js';
import {
  conventionPointInYear, DepreciationConvention, depreciationMethodOfAsset, FiguredYearOfDepreciation, figureYearOfDepreciation, isComputerSoftware,
  isDepreciationTypedForAsset, isListedProperty, isPassengerAutomobile, monthsInShortTaxYear, monthsOfSoftwareDepreciation, nameOfDepreciationMethod,
  PERSONAL_PROPERTY_PERIODS, propertyClassOfAsset, ShortTaxYearDates, SOFTWARE_AMORTIZATION_MONTHS, usesMidMonthConvention,
} from './macrs-depreciation.js';
import { automobileLimitForYearOfUse, passengerAutomobileLimits, SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT } from './passenger-automobile-limits.js';
import { DepreciableAssetRow, Form4562Facts, TaxYear } from './types.js';

const r2 = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);

/** Form 4562 lines 1 and 3. */
export const SECTION_179_LIMITS: Record<TaxYear, { maximum: number; phaseoutThreshold: number }> = {
  2024: { maximum: 1220000, phaseoutThreshold: 3050000 },
  2025: { maximum: 2500000, phaseoutThreshold: 4000000 },
  2026: { maximum: 2560000, phaseoutThreshold: 4090000 },
};

/** The first day after which acquired property gets the 100% special allowance (P.L. 119-21 section 70301). */
export const FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2025-01-19';
/** Property acquired on or before this day gets no special allowance (P.L. 115-97 section 13201(h)). */
export const SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2017-09-27';

/**
 * The special depreciation allowance rate for property placed in service this year (0 for real property). An empty
 * acquisition date is not taken as an old one, except in 2026, where it gets no allowance.
 */
export function specialAllowanceRate(taxReturnYear: TaxYear, dateAssetAcquired: string, electFortyPercent: boolean, isLongProductionProperty = false): number {
  const afterJanuary19 = dateAssetAcquired > FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER;
  if (dateAssetAcquired && dateAssetAcquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER) return 0;
  if (taxReturnYear === 2024) return isLongProductionProperty ? 0.8 : 0.6;
  const rateBeforeFullAllowance = isLongProductionProperty ? 0.6 : 0.4;
  if (taxReturnYear === 2025) return afterJanuary19 && !electFortyPercent ? 1 : rateBeforeFullAllowance;
  // 2026: 100% for property acquired after January 19, 2025, and 20% for property acquired earlier, back to September
  // 28, 2017 (Rev. Proc. 2026-15 section 2.02).
  if (afterJanuary19) return 1;
  return dateAssetAcquired > SPECIAL_ALLOWANCE_ACQUIRED_AFTER ? (isLongProductionProperty ? 0.4 : 0.2) : 0;
}

export interface DepreciationThroughSale {
  businessBasis: number;
  section179: number;
  /** Every deduction to the date of sale: section 179, special allowance and MACRS, the year of sale's part included. */
  total: number;
  /** Form 4797 line 26a (line 28a in 2026): special allowance and MACRS over straight line; 0 for 27.5 and 39 years. */
  additionalDepreciation: number;
}

const yearOf = (d?: string) => Number((d || '').slice(0, 4)) || 0;
const monthOf = (d?: string) => Number((d || '').slice(5, 7)) || 1;

/** The parts of an asset's use, in percent. `ofBusinessOrIncome` is what depreciation is figured on. */
function percentsOfUse(depreciableAssetRow: DepreciableAssetRow): { percentInBusiness: number; ofBusinessOrIncome: number } {
  const percentOfInvestmentUse = isListedProperty(depreciableAssetRow) ? Math.min(100, amount(depreciableAssetRow.investmentUsePercent)) : 0;
  const percentInBusiness = isAmountEntered(depreciableAssetRow.businessUsePercent) ? Math.min(100, amount(depreciableAssetRow.businessUsePercent)) : 100 - percentOfInvestmentUse;
  return { percentInBusiness, ofBusinessOrIncome: Math.min(100, percentInBusiness + percentOfInvestmentUse) };
}
/** Listed property used 50% or less in a business: straight line over the ADS period, no section 179 and no allowance. */
const isListedAndNotMostlyBusiness = (depreciableAssetRow: DepreciableAssetRow) => isListedProperty(depreciableAssetRow) && percentsOfUse(depreciableAssetRow).percentInBusiness <= 50;

/** The tax year when it is shorter than the calendar year; undefined without both dates, in that year and in order. */
export function shortTaxYearEntered(factsOfYear: Form4562Facts | undefined, taxReturnYear: TaxYear): ShortTaxYearDates | undefined {
  const firstDayOfYear = factsOfYear?.shortTaxYearFirstDay || `${taxReturnYear}-01-01`;
  const lastDayOfYear = factsOfYear?.shortTaxYearLastDay || `${taxReturnYear}-12-31`;
  if (yearOf(firstDayOfYear) !== taxReturnYear || yearOf(lastDayOfYear) !== taxReturnYear || firstDayOfYear >= lastDayOfYear) return undefined;
  return firstDayOfYear === `${taxReturnYear}-01-01` && lastDayOfYear === `${taxReturnYear}-12-31` ? undefined : { firstDayOfYear, lastDayOfYear };
}

const conventionOfEarlierAsset = (depreciableAssetRow: DepreciableAssetRow): DepreciationConvention => (usesMidMonthConvention(depreciableAssetRow) ? 'mid_month' : depreciableAssetRow.convention === 'mid_quarter' ? 'mid_quarter' : 'half_year');

/** An automobile's first-year limit is the higher one only when it took the special allowance. */
const automobileLimitOfYear = (depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number, takesSpecialAllowance: boolean): number | undefined => {
  const limitsByYearOfUse = passengerAutomobileLimits(yearOf(depreciableAssetRow.datePlacedInService), depreciableAssetRow.propertyKindForDepreciation === 'lightTruckOrVan', depreciableAssetRow.dateAcquired);
  return limitsByYearOfUse && automobileLimitForYearOfUse(limitsByYearOfUse, taxReturnYear - yearOf(depreciableAssetRow.datePlacedInService) + 1, takesSpecialAllowance);
};

/** A 100% allowance and a section 179 deduction together: what the limit left waits for the end of the recovery period
 * (Rev. Proc. 2019-13, sections 3.01(4) and 4.01; Example 2). */
function waitsForEndOfRecoveryPeriod(depreciableAssetRow: DepreciableAssetRow): boolean {
  const yearAssetPlaced = yearOf(depreciableAssetRow.datePlacedInService);
  const dateAssetAcquired = depreciableAssetRow.dateAcquired || depreciableAssetRow.datePlacedInService || '';
  const hadFullAllowance = (dateAssetAcquired > SPECIAL_ALLOWANCE_ACQUIRED_AFTER && yearAssetPlaced >= 2018 && yearAssetPlaced <= 2022)
    || (dateAssetAcquired > FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER && !(yearAssetPlaced === 2025 && depreciableAssetRow.electFortyPercentSpecialAllowance));
  return isPassengerAutomobile(depreciableAssetRow) && hadFullAllowance && !depreciableAssetRow.electOutOfSpecialAllowance && amount(depreciableAssetRow.priorSection179) > 0;
}

/**
 * What the yearly limits left of an automobile's cost on January 1 of `year`, figured as if all its use had been business
 * and investment use (Pub. 463, Unrecovered basis). Undefined when it can't be figured and has to be entered: the
 * section 179 deduction or allowance of a car with other use, or a car placed in service before the limits listed here.
 */
export function unrecoveredBasisOfAutomobile(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number): number | undefined {
  if (isAmountEntered(depreciableAssetRow.unrecoveredBasisAtStart)) return amount(depreciableAssetRow.unrecoveredBasisAtStart);
  const takenAtOnce = amount(depreciableAssetRow.priorSection179) + amount(depreciableAssetRow.priorSpecialAllowance);
  if (takenAtOnce > 0 && percentsOfUse(depreciableAssetRow).ofBusinessOrIncome < 100) return undefined;
  if (automobileLimitOfYear(depreciableAssetRow, taxReturnYear, false) === undefined) return undefined;
  const methodOfDepreciation = depreciationMethodOfAsset(depreciableAssetRow, isListedAndNotMostlyBusiness(depreciableAssetRow));
  const yearAssetPlaced = yearOf(depreciableAssetRow.datePlacedInService);
  const waitsForLaterYears = waitsForEndOfRecoveryPeriod(depreciableAssetRow);
  let unrecoveredAutomobileBasis = amount(depreciableAssetRow.cost);
  for (let yearBeforeThis = yearAssetPlaced; yearBeforeThis < taxReturnYear; yearBeforeThis++) {
    const isInRecoveryPeriod = yearBeforeThis - yearAssetPlaced <= methodOfDepreciation.yearsOfRecoveryPeriod;
    const figuredMethodYear = figureYearOfDepreciation({
      methodOfDepreciation, conventionForAsset: conventionOfEarlierAsset(depreciableAssetRow), basisForDepreciation: Math.max(0, amount(depreciableAssetRow.cost) - takenAtOnce), dateAssetPlaced: depreciableAssetRow.datePlacedInService || '',
    }, yearBeforeThis);
    if (figuredMethodYear.isTableMissing) return undefined;
    if (waitsForLaterYears && yearBeforeThis > yearAssetPlaced && isInRecoveryPeriod) continue;
    const deductionBeforeYearlyLimit = isInRecoveryPeriod ? figuredMethodYear.depreciationForYear + (yearBeforeThis === yearAssetPlaced ? takenAtOnce : 0) : unrecoveredAutomobileBasis;
    unrecoveredAutomobileBasis = r2(unrecoveredAutomobileBasis - Math.min(unrecoveredAutomobileBasis, deductionBeforeYearlyLimit, automobileLimitOfYear(depreciableAssetRow, yearBeforeThis, waitsForLaterYears || amount(depreciableAssetRow.priorSpecialAllowance) > 0)!));
  }
  return unrecoveredAutomobileBasis;
}

interface EarlierAssetYear {
  figuredMethodYear: FiguredYearOfDepreciation;
  depreciationBeforeLimit: number;
  /** For an automobile: the limit, and the part of it for the business and investment use. */
  yearlyLimitForAutomobile?: number;
  limitForBusinessUse?: number;
  /** After the recovery period of an automobile. */
  unrecoveredAutomobileBasis?: number;
  isUnrecoveredBasisNeeded?: boolean;
  depreciationThisYear: number;
}

/** One year's depreciation of an asset, with the automobile limit. */
function assetDepreciationForYear(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number, factsOfYear: {
  convention: DepreciationConvention;
  basisForDepreciation: number;
  /** Section 179 deduction and special allowance of this same year: they use up the automobile limit first. */
  takenAtOnceThisYear?: number;
  takesSpecialAllowance?: boolean;
  dateAssetSold?: string;
  shortTaxYear?: ShortTaxYearDates;
  basisChangeInYear?: number;
  /** The adjusted basis entered is for this year. */
  usesAdjustedBasisEntered?: boolean;
}): EarlierAssetYear {
  const methodOfDepreciation = depreciationMethodOfAsset(depreciableAssetRow, isListedAndNotMostlyBusiness(depreciableAssetRow));
  const dateAssetPlaced = depreciableAssetRow.datePlacedInService || '';
  const yearOfUse = taxReturnYear - yearOf(dateAssetPlaced) + 1;
  const shareOfBusinessUse = percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100;
  const shareOfTwelveMonths = factsOfYear.shortTaxYear ? monthsInShortTaxYear(factsOfYear.shortTaxYear) / 12 : 1;
  const yearlyLimitForAutomobile = isPassengerAutomobile(depreciableAssetRow) ? automobileLimitOfYear(depreciableAssetRow, taxReturnYear, !!factsOfYear.takesSpecialAllowance) : undefined;
  const limitForBusinessUse = yearlyLimitForAutomobile === undefined ? undefined : r2(yearlyLimitForAutomobile * shareOfBusinessUse * shareOfTwelveMonths);
  const limitsForTheWorking = yearlyLimitForAutomobile === undefined ? {} : { yearlyLimitForAutomobile, limitForBusinessUse };
  if (isPassengerAutomobile(depreciableAssetRow) && yearOfUse > methodOfDepreciation.yearsOfRecoveryPeriod + 1) {
    const unrecoveredAutomobileBasis = unrecoveredBasisOfAutomobile(depreciableAssetRow, taxReturnYear);
    if (unrecoveredAutomobileBasis === undefined || limitForBusinessUse === undefined) return { figuredMethodYear: { depreciationForYear: 0 }, depreciationBeforeLimit: 0, isUnrecoveredBasisNeeded: true, depreciationThisYear: 0 };
    const depreciationBeforeLimit = r2(unrecoveredAutomobileBasis * shareOfBusinessUse);
    return { figuredMethodYear: { depreciationForYear: 0 }, ...limitsForTheWorking, unrecoveredAutomobileBasis, depreciationBeforeLimit, depreciationThisYear: Math.min(depreciationBeforeLimit, limitForBusinessUse) };
  }
  let figuredMethodYear: FiguredYearOfDepreciation;
  if (yearOfUse > 1 && waitsForEndOfRecoveryPeriod(depreciableAssetRow)) figuredMethodYear = { depreciationForYear: 0, percentFromTable: 0 };
  else if (isComputerSoftware(depreciableAssetRow)) {
    const monthsInYear = monthsOfSoftwareDepreciation(dateAssetPlaced, taxReturnYear, factsOfYear.dateAssetSold, factsOfYear.shortTaxYear);
    figuredMethodYear = { depreciationForYear: r2(factsOfYear.basisForDepreciation / SOFTWARE_AMORTIZATION_MONTHS * monthsInYear) };
  } else {
    figuredMethodYear = figureYearOfDepreciation({
      methodOfDepreciation, conventionForAsset: factsOfYear.convention, basisForDepreciation: factsOfYear.basisForDepreciation, dateAssetPlaced, dateSoldInYear: factsOfYear.dateAssetSold, shortTaxYear: factsOfYear.shortTaxYear,
      ...(factsOfYear.usesAdjustedBasisEntered ? { adjustedBasisEntered: depreciableAssetRow.adjustedBasisAtStart, recoveryYearsLeftEntered: depreciableAssetRow.recoveryYearsLeftAtStart } : {}),
      basisChangeInYear: factsOfYear.basisChangeInYear,
    }, taxReturnYear);
  }
  const depreciationBeforeLimit = figuredMethodYear.depreciationForYear;
  const depreciationThisYear = limitForBusinessUse === undefined ? depreciationBeforeLimit : Math.min(depreciationBeforeLimit, r2(Math.max(0, limitForBusinessUse - (factsOfYear.takenAtOnceThisYear || 0))));
  return { figuredMethodYear, ...limitsForTheWorking, depreciationBeforeLimit, depreciationThisYear };
}

/** The basis of an asset placed in service in an earlier year, and what was taken on it before January 1 of `year`. */
function assetBeforeYear(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number): { businessBasis: number; section179: number; special: number; macrsBasis: number; macrsBeforeThisYear: number } {
  const businessBasis = r2(amount(depreciableAssetRow.cost) * percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100);
  const placed = depreciableAssetRow.datePlacedInService || '';
  if (!placed || yearOf(placed) >= taxReturnYear) return { businessBasis, section179: 0, special: 0, macrsBasis: businessBasis, macrsBeforeThisYear: 0 };
  const section179 = Math.min(businessBasis, amount(depreciableAssetRow.priorSection179));
  const special = Math.min(r2(businessBasis - section179), amount(depreciableAssetRow.priorSpecialAllowance));
  const macrsBasis = r2(businessBasis - section179 - special);
  if (isAmountEntered(depreciableAssetRow.adjustedBasisAtStart)) return { businessBasis, section179, special, macrsBasis, macrsBeforeThisYear: r2(Math.max(0, macrsBasis - amount(depreciableAssetRow.adjustedBasisAtStart))) };
  let macrsBeforeThisYear = 0;
  for (let y = yearOf(placed); y < taxReturnYear; y++) {
    macrsBeforeThisYear += assetDepreciationForYear(depreciableAssetRow, y, {
      convention: conventionOfEarlierAsset(depreciableAssetRow), basisForDepreciation: macrsBasis, takenAtOnceThisYear: y === yearOf(placed) ? section179 + special : 0, takesSpecialAllowance: special > 0 || waitsForEndOfRecoveryPeriod(depreciableAssetRow),
    }).depreciationThisYear;
  }
  return { businessBasis, section179, special, macrsBasis, macrsBeforeThisYear: Math.min(r2(macrsBeforeThisYear), macrsBasis) };
}

/** The business basis of an asset and every deduction taken on it before `year`, for a casualty that leaves it in use. */
export function depreciationBeforeYear(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number): { businessBasis: number; total: number } {
  const { businessBasis, section179, special, macrsBeforeThisYear } = assetBeforeYear(depreciableAssetRow, taxReturnYear);
  return { businessBasis, total: r2(section179 + special + macrsBeforeThisYear) };
}

/** Depreciation allowed on an asset from the year placed in service to the date of sale in `year` (Form 4797 line 22). */
export function depreciationThroughSale(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: TaxYear, dateAssetSold: string, shortTaxYear?: ShortTaxYearDates): DepreciationThroughSale {
  const { businessBasis, section179, special, macrsBasis, macrsBeforeThisYear } = assetBeforeYear(depreciableAssetRow, taxReturnYear);
  const placed = depreciableAssetRow.datePlacedInService || '';
  if (!placed || yearOf(placed) >= taxReturnYear) return { businessBasis, section179: 0, total: 0, additionalDepreciation: 0 };
  const convention = conventionOfEarlierAsset(depreciableAssetRow);
  const inYearOfSale = assetDepreciationForYear(depreciableAssetRow, taxReturnYear, {
    convention, basisForDepreciation: macrsBasis, takesSpecialAllowance: special > 0, dateAssetSold, shortTaxYear, usesAdjustedBasisEntered: true,
  }).depreciationThisYear;
  const macrs = Math.min(r2(macrsBeforeThisYear + inYearOfSale), macrsBasis);
  const yearsOfRecoveryPeriod = isComputerSoftware(depreciableAssetRow) ? SOFTWARE_AMORTIZATION_MONTHS / 12 : depreciationMethodOfAsset(depreciableAssetRow, isListedAndNotMostlyBusiness(depreciableAssetRow)).yearsOfRecoveryPeriod;
  const start = yearOf(placed) + conventionPointInYear(convention, placed);
  const straightLineShare = yearsOfRecoveryPeriod <= 0 ? 0 : Math.min(1, (taxReturnYear + conventionPointInYear(convention, dateAssetSold, shortTaxYear) - start) / yearsOfRecoveryPeriod);
  const isBuildingWithoutAllowance = usesMidMonthConvention(depreciableAssetRow) && special === 0;
  const additionalDepreciation = isBuildingWithoutAllowance ? 0 : r2(Math.max(0, special + macrs - (businessBasis - section179) * straightLineShare));
  return { businessBasis, section179, total: r2(section179 + special + macrs), additionalDepreciation };
}

export interface Form4562AssetResult {
  id: number;
  description: string;
  usedIn: string;
  placedInServiceThisYear: boolean;
  businessBasis: number;
  section179Elected: number;
  section179Deduction: number; // share of line 12
  specialAllowance: number; // line 14, or line 25 for listed property
  macrsBasis: number; // basis for depreciation (column (c))
  convention: DepreciationConvention;
  tablePercent: number;
  macrsDepreciation: number; // line 15, 16, 17, 19, 20, 26 or 27
  total: number;
  /** The form line the depreciation is on: '17', '19c', '20a', '26', '27', '15' or '16'. */
  formLineOfAsset: string;
  /** "200 DB", "150 DB" or "S/L", and the recovery period, for column (f) and (d) and for the alternative minimum tax. */
  nameOfMethod: string;
  yearsOfRecoveryPeriod: number;
  /** The numbers behind the depreciation, for the working. */
  workingOfAsset: Record<string, number>;
}

export interface Form4562Result {
  /** Parts I to V by line: 1-13, 14 (and 14a, 14b, 14d in 2026), 15-17, 19 and 20 in total and by letter, 21, 22, 25-29. */
  lines: Record<string, number>;
  midQuarterConvention: boolean;
  assets: Form4562AssetResult[];
  /** Line 22 by activity ('business:<id>' or 'rental:<id>'). */
  byActivity: Record<string, number>;
  notes: string[];
}

export interface Form4562Input {
  year: TaxYear;
  assets: DepreciableAssetRow[];
  section179Carryover: number;
  marriedFilingSeparately: boolean;
  /**
   * Line 11 income: wages plus the net profit of the trades or businesses actively conducted, figured without the
   * section 179 deduction. Undefined: not limited (a first pass to find that income).
   */
  businessIncome?: number;
  /** Date of sale (Form 4797) or total loss (Form 4684) of each asset disposed of this year, by asset id. */
  datesSold?: Record<string, string>;
  shortTaxYear?: ShortTaxYearDates;
  /** Changes in basis by asset id from casualties on Form 4684, minus for a decrease. */
  casualtyBasisChanges?: Record<string, number>;
}

/** The letter of lines 19 and 20 for property placed in service this year. */
function lineOfNewAsset(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: TaxYear, isAlternativeSystem: boolean, yearsOfRecoveryPeriod: number): string {
  const propertyClassUnderGds = propertyClassOfAsset(depreciableAssetRow);
  const isMidMonth = usesMidMonthConvention(depreciableAssetRow);
  if (isAlternativeSystem) {
    if (yearsOfRecoveryPeriod === 50 && taxReturnYear >= 2025) return '20e';
    if (isMidMonth && yearsOfRecoveryPeriod === 30) return '20c';
    if (isMidMonth && yearsOfRecoveryPeriod === 40) return '20d';
    return yearsOfRecoveryPeriod === 12 ? '20b' : '20a';
  }
  if (depreciableAssetRow.propertyKindForDepreciation === 'qualifiedProductionProperty' && taxReturnYear >= 2026) return '19k';
  const letterOfClass: Record<string, string> = { '3': 'a', '5': 'b', '7': 'c', '10': 'd', '15': 'e', '20': 'f', '25': 'g' };
  if (letterOfClass[propertyClassUnderGds]) return `19${letterOfClass[propertyClassUnderGds]}`;
  if (taxReturnYear === 2024) return propertyClassUnderGds === '27.5' ? '19h' : propertyClassUnderGds === '50' ? '19' : '19i';
  return propertyClassUnderGds === '50' ? '19h' : propertyClassUnderGds === '27.5' ? '19i' : '19j';
}

const QUALIFIED_PRODUCTION_PROPERTY_PLACED_AFTER = '2025-07-04';

/** Figures Form 4562 for every asset entered. */
export function computeForm4562(input: Form4562Input): Form4562Result {
  const { year: taxReturnYear, shortTaxYear } = input;
  const notes: string[] = [];
  const nameOfAsset = (depreciableAssetRow: DepreciableAssetRow) => depreciableAssetRow.description || `asset ${depreciableAssetRow.id}`;
  const isPlantAllowanceYear = (depreciableAssetRow: DepreciableAssetRow) => depreciableAssetRow.propertyKindForDepreciation === 'fruitOrNutTreeOrVine' && !!depreciableAssetRow.electSpecialAllowanceWhenPlanted && yearOf(depreciableAssetRow.dateAcquired) === taxReturnYear;
  const isPlacedInService = (depreciableAssetRow: DepreciableAssetRow) => yearOf(depreciableAssetRow.datePlacedInService) > 0 && yearOf(depreciableAssetRow.datePlacedInService) <= taxReturnYear;
  const rows = input.assets.filter(depreciableAssetRow => (isDepreciationTypedForAsset(depreciableAssetRow) ? amount(depreciableAssetRow.depreciationFiguredElsewhere) > 0 : amount(depreciableAssetRow.cost) > 0 && (isPlacedInService(depreciableAssetRow) || isPlantAllowanceYear(depreciableAssetRow))));
  const skipped = input.assets.length - rows.length;
  if (skipped > 0) notes.push(`Form 4562: ${skipped} asset(s) without a cost or a date placed in service on or before this year are left out.`);
  const period = propertyClassOfAsset;
  const isPersonal = (depreciableAssetRow: DepreciableAssetRow) => !usesMidMonthConvention(depreciableAssetRow) && !isComputerSoftware(depreciableAssetRow) && !isDepreciationTypedForAsset(depreciableAssetRow);
  const businessBasis = (depreciableAssetRow: DepreciableAssetRow) => r2(amount(depreciableAssetRow.cost) * percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100);
  const dateSoldThisYear = (a: DepreciableAssetRow) => { const d = input.datesSold?.[String(a.id)]; return d && yearOf(d) === taxReturnYear ? d : ''; };
  const placedAndSoldThisYear = (a: DepreciableAssetRow) => yearOf(a.datePlacedInService) === taxReturnYear && !!dateSoldThisYear(a);
  const thisYear = rows.filter(depreciableAssetRow => !isDepreciationTypedForAsset(depreciableAssetRow) && yearOf(depreciableAssetRow.datePlacedInService) === taxReturnYear && !placedAndSoldThisYear(depreciableAssetRow));

  // The special allowance rate of each asset placed in service this year; 0 without the allowance.
  const specialAllowanceRateByAsset: Record<number, number> = {};
  rows.forEach(depreciableAssetRow => {
    const isPlacedThisYear = thisYear.includes(depreciableAssetRow);
    if (isPlantAllowanceYear(depreciableAssetRow)) specialAllowanceRateByAsset[depreciableAssetRow.id] = specialAllowanceRate(taxReturnYear, depreciableAssetRow.dateAcquired || '', !!depreciableAssetRow.electFortyPercentSpecialAllowance);
    if (!isPlacedThisYear || isPlantAllowanceYear(depreciableAssetRow) || depreciableAssetRow.electOutOfSpecialAllowance) return;
    if (depreciableAssetRow.propertyKindForDepreciation === 'fruitOrNutTreeOrVine' && depreciableAssetRow.electSpecialAllowanceWhenPlanted) return; // taken in the year planted
    if (depreciableAssetRow.propertyKindForDepreciation === 'qualifiedProductionProperty') {
      if ((depreciableAssetRow.datePlacedInService || '') > QUALIFIED_PRODUCTION_PROPERTY_PLACED_AFTER) specialAllowanceRateByAsset[depreciableAssetRow.id] = 1;
      else notes.push(`Form 4562 line 14: ${nameOfAsset(depreciableAssetRow)} was placed in service before July 5, 2025, so it gets no allowance for qualified production property.`);
      return;
    }
    if (!isPersonal(depreciableAssetRow) && !isComputerSoftware(depreciableAssetRow)) return;
    if (depreciableAssetRow.depreciationMethodChosen === 'alternativeRequired' || isListedAndNotMostlyBusiness(depreciableAssetRow)) return;
    if (depreciableAssetRow.dateAcquired && depreciableAssetRow.dateAcquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER) notes.push(`Form 4562 line 14: ${nameOfAsset(depreciableAssetRow)} was acquired before September 28, 2017, so it gets no special depreciation allowance.`);
    specialAllowanceRateByAsset[depreciableAssetRow.id] = specialAllowanceRate(taxReturnYear, depreciableAssetRow.dateAcquired || depreciableAssetRow.datePlacedInService || '', !!depreciableAssetRow.electFortyPercentSpecialAllowance, !!depreciableAssetRow.isLongProductionProperty);
  });
  const specialAllowanceRateOf = (depreciableAssetRow: DepreciableAssetRow) => specialAllowanceRateByAsset[depreciableAssetRow.id] || 0;
  const monthsShareOfYear = shortTaxYear ? monthsInShortTaxYear(shortTaxYear) / 12 : 1;
  const automobileLimitForUse = (depreciableAssetRow: DepreciableAssetRow) => {
    const automobileLimitForYear = isPassengerAutomobile(depreciableAssetRow) ? automobileLimitOfYear(depreciableAssetRow, taxReturnYear, specialAllowanceRateOf(depreciableAssetRow) > 0) : undefined;
    return automobileLimitForYear === undefined ? Infinity : r2(automobileLimitForYear * percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100 * monthsShareOfYear);
  };

  // Section 179 property: this year's 3- to 10-year property of a business, farm or employee (not lodging such as a
  // residential rental, IRC 50(b)(2)), a farm's 15-year property (drainage tile, Pub. 225), qualified improvement
  // property, building systems and roofs, and software, used more than 50% for business.
  const isTradeOrBusiness = (usedIn?: string) => /^(business|farm|employee):/.test(usedIn || '');
  const hasSection179Class = (depreciableAssetRow: DepreciableAssetRow) => ['qualifiedImprovementProperty', 'buildingSystemOrRoof', 'computerSoftware'].includes(depreciableAssetRow.propertyKindForDepreciation || '')
    || (PERSONAL_PROPERTY_PERIODS.includes(period(depreciableAssetRow)) && period(depreciableAssetRow) !== '20' && (period(depreciableAssetRow) !== '15' || (depreciableAssetRow.usedIn || '').startsWith('farm:')));
  const section179Eligible = (depreciableAssetRow: DepreciableAssetRow) => hasSection179Class(depreciableAssetRow) && isTradeOrBusiness(depreciableAssetRow.usedIn) && percentsOfUse(depreciableAssetRow).percentInBusiness > 50;
  const costForSection179 = (depreciableAssetRow: DepreciableAssetRow) => r2(amount(depreciableAssetRow.cost) * percentsOfUse(depreciableAssetRow).percentInBusiness / 100);
  const lines: Record<string, number> = {};
  const limits = SECTION_179_LIMITS[taxReturnYear];
  lines['1'] = limits.maximum;
  lines['2'] = r2(thisYear.filter(section179Eligible).reduce((t, depreciableAssetRow) => t + costForSection179(depreciableAssetRow), 0));
  lines['3'] = limits.phaseoutThreshold;
  lines['4'] = r2(Math.max(0, lines['2'] - lines['3']));
  lines['5'] = r2(Math.max(0, lines['1'] - lines['4']) * (input.marriedFilingSeparately ? 0.5 : 1));
  const elected: Record<number, number> = {};
  thisYear.forEach(a => {
    const want = amount(a.section179Elected);
    if (want <= 0) return;
    if (!section179Eligible(a)) {
      notes.push(`Form 4562: ${nameOfAsset(a)} can't be expensed under section 179 (only 3- to 10-year property, software, qualified improvement property, and roofs and building systems of a nonresidential building, of a business or farm, and a farm's 15-year property, used more than 50% for business); the election is ignored.`);
      return;
    }
    const mostForVehicle = a.propertyKindForDepreciation === 'heavySportUtilityVehicle' ? SPORT_UTILITY_VEHICLE_SECTION_179_LIMIT[taxReturnYear] : automobileLimitForUse(a);
    if (Math.min(want, costForSection179(a)) > mostForVehicle) notes.push(`Form 4562 Part I: at most ${dollarsAndCents(mostForVehicle)} of the cost of ${nameOfAsset(a)} can be expensed, because of the limit for ${a.propertyKindForDepreciation === 'heavySportUtilityVehicle' ? 'sport utility vehicles' : 'passenger automobiles'}.`);
    elected[a.id] = Math.min(want, costForSection179(a), mostForVehicle);
  });
  lines['29'] = r2(thisYear.filter(isListedProperty).reduce((t, depreciableAssetRow) => t + (elected[depreciableAssetRow.id] || 0), 0));
  lines['7'] = lines['29'];
  lines['8'] = r2(Object.values(elected).reduce((t, v) => t + v, 0));
  lines['9'] = Math.min(lines['5'], lines['8']);
  lines['10'] = r2(amount(input.section179Carryover));
  if (input.businessIncome !== undefined) lines.businessIncomeForSection179 = r2(Math.max(0, input.businessIncome));
  lines['11'] = input.businessIncome === undefined ? lines['5'] : Math.min(lines['5'], lines.businessIncomeForSection179);
  lines['12'] = Math.min(r2(lines['9'] + lines['10']), lines['11']);
  lines['13'] = r2(lines['9'] + lines['10'] - lines['12']);
  if (lines['13'] > 0) notes.push(`Form 4562 line 13: ${dollarsAndCents(lines['13'])} of section 179 deduction is carried to next year (business income limit or dollar limit).`);
  // Each asset's basis is reduced by its share of line 9 (the elected cost within the dollar limit), even when the
  // business income limit carries part of it over.
  const basisReduction = (id: number) => (lines['8'] > 0 ? r2((elected[id] || 0) * lines['9'] / lines['8']) : 0);
  // Line 12 shared among this year's expensed assets by their line 9 shares (with last year's carryover); with no asset
  // expensed this year, the carryover goes to the first business asset.
  const section179DeductionByAsset: Record<number, number> = {};
  const line9Total = rows.reduce((t, depreciableAssetRow) => t + basisReduction(depreciableAssetRow.id), 0);
  if (lines['12'] > 0) {
    const holders = line9Total > 0 ? rows.filter(depreciableAssetRow => basisReduction(depreciableAssetRow.id) > 0) : rows.filter(depreciableAssetRow => isTradeOrBusiness(depreciableAssetRow.usedIn)).slice(0, 1);
    holders.forEach(depreciableAssetRow => { section179DeductionByAsset[depreciableAssetRow.id] = line9Total > 0 ? r2(lines['12'] * basisReduction(depreciableAssetRow.id) / line9Total) : lines['12']; });
    const difference = r2(lines['12'] - holders.reduce((t, depreciableAssetRow) => t + section179DeductionByAsset[depreciableAssetRow.id], 0));
    if (holders.length && difference !== 0) section179DeductionByAsset[holders[0].id] = r2(section179DeductionByAsset[holders[0].id] + difference);
    if (!holders.length) notes.push('Form 4562: the section 179 carryover has no business asset to go with; it is not deducted.');
  }

  // Mid-quarter test for this year's property other than buildings, on bases after the section 179 deduction.
  const lastMonthOfYear = shortTaxYear ? monthOf(shortTaxYear.lastDayOfYear) : 12;
  const personalThisYear = thisYear.filter(isPersonal);
  const totalBasis = personalThisYear.reduce((t, a) => t + businessBasis(a) - basisReduction(a.id), 0);
  const fourthQuarterBasis = personalThisYear.filter(depreciableAssetRow => monthOf(depreciableAssetRow.datePlacedInService) > lastMonthOfYear - 3).reduce((t, depreciableAssetRow) => t + businessBasis(depreciableAssetRow) - basisReduction(depreciableAssetRow.id), 0);
  const midQuarterConvention = totalBasis > 0 && fourthQuarterBasis > 0.4 * totalBasis;
  if (midQuarterConvention) notes.push(`Form 4562: more than 40% of this year's property other than buildings was placed in service in ${shortTaxYear ? 'the last 3 months of the short tax year' : 'October-December'}, so the mid-quarter convention applies to it.`);
  if (shortTaxYear && rows.length > 0) notes.push(`Form 4562: the tax year is ${monthsInShortTaxYear(shortTaxYear)} months, so the percentage tables are not used. Next year, enter with each asset the years of its recovery period left then.`);

  const assets: Form4562AssetResult[] = rows.map(a => {
    const placedYear = yearOf(a.datePlacedInService);
    const current = placedYear === taxReturnYear;
    const basis = businessBasis(a);
    const percentsUsedByOwner = percentsOfUse(a);
    const isNotMostlyBusiness = isListedAndNotMostlyBusiness(a);
    const isListedAsset = isListedProperty(a);
    const convention: DepreciationConvention = !current ? conventionOfEarlierAsset(a) : !isPersonal(a) ? 'mid_month' : midQuarterConvention ? 'mid_quarter' : 'half_year';
    const workingOfThisAsset: Record<string, number> = { costOfAsset: amount(a.cost), percentOfUse: percentsUsedByOwner.ofBusinessOrIncome, basisInBusiness: basis };
    const figuredAssetResult: Form4562AssetResult = {
      id: a.id, description: a.description || `Asset ${a.id}`, usedIn: a.usedIn || '', placedInServiceThisYear: current, businessBasis: basis, section179Elected: elected[a.id] || 0,
      section179Deduction: section179DeductionByAsset[a.id] || 0, specialAllowance: 0, macrsBasis: 0, convention, tablePercent: 0, macrsDepreciation: 0, total: 0, formLineOfAsset: '16', nameOfMethod: '', yearsOfRecoveryPeriod: 0, workingOfAsset: workingOfThisAsset,
    };
    if (isDepreciationTypedForAsset(a)) {
      figuredAssetResult.formLineOfAsset = a.propertyKindForDepreciation === 'methodNotBasedOnYears' ? '15' : '16';
      figuredAssetResult.macrsDepreciation = r2(amount(a.depreciationFiguredElsewhere));
      figuredAssetResult.workingOfAsset = { depreciationEntered: figuredAssetResult.macrsDepreciation };
      return figuredAssetResult;
    }
    const methodOfDepreciation = depreciationMethodOfAsset(a, isNotMostlyBusiness);
    figuredAssetResult.nameOfMethod = nameOfDepreciationMethod(methodOfDepreciation);
    figuredAssetResult.yearsOfRecoveryPeriod = methodOfDepreciation.yearsOfRecoveryPeriod;
    figuredAssetResult.formLineOfAsset = isListedAsset ? (isNotMostlyBusiness ? '27' : '26') : isComputerSoftware(a) ? '16' : current ? lineOfNewAsset(a, taxReturnYear, methodOfDepreciation.isAlternativeSystem, methodOfDepreciation.yearsOfRecoveryPeriod) : '17';
    if (placedAndSoldThisYear(a)) {
      notes.push(`Form 4562: ${nameOfAsset(a)} was placed in service and sold in the same year, so it has no depreciation.`);
      return figuredAssetResult;
    }
    const isNewThisYear = current || !isPlacedInService(a);
    const limitForUse = automobileLimitForUse(a);
    // Used 50% or less for business after an earlier year of more: straight line on the whole basis, because the
    // section 179 deduction and allowance taken before are income this year.
    const section179InBasis = isNewThisYear ? basisReduction(a.id) : isNotMostlyBusiness ? 0 : Math.min(basis, amount(a.priorSection179));
    let allowanceInBasis = isNewThisYear ? 0 : isNotMostlyBusiness ? 0 : Math.min(r2(basis - section179InBasis), amount(a.priorSpecialAllowance));
    if (specialAllowanceRateOf(a) > 0) {
      const basisForAllowance = a.propertyKindForDepreciation === 'qualifiedProductionProperty' ? Math.min(basis, amount(a.designatedProductionBasis)) : r2(basis - section179InBasis);
      if (a.propertyKindForDepreciation === 'qualifiedProductionProperty') workingOfThisAsset.designatedBasis = r2(amount(a.designatedProductionBasis));
      const allowanceBeforeLimit = r2(basisForAllowance * specialAllowanceRateOf(a));
      allowanceInBasis = Math.min(allowanceBeforeLimit, r2(Math.max(0, limitForUse - figuredAssetResult.section179Deduction)));
      figuredAssetResult.specialAllowance = allowanceInBasis;
      Object.assign(workingOfThisAsset, { basisForAllowance, percentOfAllowance: specialAllowanceRateOf(a) * 100, ...(allowanceInBasis < allowanceBeforeLimit ? { allowanceBeforeLimit } : {}) });
      if (a.propertyKindForDepreciation === 'qualifiedProductionProperty' && basisForAllowance === 0) notes.push(`Form 4562 line 14: enter the part of the basis of ${nameOfAsset(a)} that you designate as qualified production property; nothing is allowed without it.`);
    }
    figuredAssetResult.macrsBasis = r2(Math.max(0, basis - section179InBasis - allowanceInBasis));
    Object.assign(workingOfThisAsset, { section179InBasis, allowanceInBasis, basisForDepreciation: figuredAssetResult.macrsBasis });
    if (!isPlacedInService(a)) return figuredAssetResult;

    if (methodOfDepreciation.yearsOfRecoveryPeriod <= 0) {
      notes.push(`Form 4562: enter the recovery period of ${nameOfAsset(a)} under ADS (Pub. 946 Appendix B; 12 years for equipment without a class life). Its depreciation is not figured without it.`);
      return figuredAssetResult;
    }
    const basisChangeInYear = r2((Number(a.basisChangeThisYear) || 0) + (input.casualtyBasisChanges?.[String(a.id)] || 0));
    const dateAssetSold = dateSoldThisYear(a);
    const figuredAssetYear = assetDepreciationForYear(a, taxReturnYear, {
      convention, basisForDepreciation: figuredAssetResult.macrsBasis, takenAtOnceThisYear: figuredAssetResult.section179Deduction + figuredAssetResult.specialAllowance, takesSpecialAllowance: figuredAssetResult.specialAllowance > 0 || specialAllowanceRateOf(a) > 0,
      ...(dateAssetSold ? { dateAssetSold } : {}), shortTaxYear, basisChangeInYear, usesAdjustedBasisEntered: !current,
    });
    const { figuredMethodYear } = figuredAssetYear;
    if (current && !a.propertyKindForDepreciation && isPersonal(a) && percentsUsedByOwner.percentInBusiness <= 50) notes.push(`Form 4562: if ${nameOfAsset(a)} is a vehicle, a boat, an aircraft or property used for entertainment, choose that kind of property. Used 50% or less for business, it can't have the special allowance and is depreciated by the straight line method.`);
    if (figuredMethodYear.isTableMissing) notes.push(`Form 4562: the percentage table for ${nameOfAsset(a)} is still loading, so its depreciation is not figured yet.`);
    if (figuredAssetYear.isUnrecoveredBasisNeeded) notes.push(`Form 4562 Part V: the recovery period of ${nameOfAsset(a)} is over. Enter its unrecovered basis (Pub. 463, Deductions in years after the recovery period); nothing is deducted without it.`);
    if (isPassengerAutomobile(a) && figuredAssetYear.yearlyLimitForAutomobile === undefined && !figuredAssetYear.isUnrecoveredBasisNeeded) notes.push(`Form 4562 Part V: the yearly limit for ${nameOfAsset(a)}, placed in service before 2004, is not in this app, so no limit is applied.`);
    if (yearOf(a.datePlacedInService) < taxReturnYear && waitsForEndOfRecoveryPeriod(a)) notes.push(`Form 4562 Part V: ${nameOfAsset(a)} had a section 179 deduction and a 100% allowance in its first year, so what the yearly limit left is deducted only after the recovery period (Rev. Proc. 2019-13).`);
    if (!current && isNotMostlyBusiness && a.depreciationMethodChosen !== 'alternativeRequired') {
      notes.push(`Form 4562 Part V: ${nameOfAsset(a)} is used 50% or less for business this year, so straight line over ${methodOfDepreciation.yearsOfRecoveryPeriod} years is used. If it was more than 50% before, part of the depreciation, section 179 deduction and allowance of earlier years is income this year (Form 4797 Part IV), which is not figured here. From next year on, choose the required alternative system for it, even if business use goes up.`);
    }
    figuredAssetResult.tablePercent = figuredMethodYear.percentFromTable || 0;
    figuredAssetResult.macrsDepreciation = figuredAssetYear.depreciationThisYear;
    if (isComputerSoftware(a)) {
      Object.assign(workingOfThisAsset, { monthsOfPeriod: SOFTWARE_AMORTIZATION_MONTHS, monthsThisYear: monthsOfSoftwareDepreciation(a.datePlacedInService || '', taxReturnYear, dateAssetSold, shortTaxYear) });
    }
    if (figuredAssetYear.unrecoveredAutomobileBasis !== undefined) {
      delete workingOfThisAsset.basisInBusiness; delete workingOfThisAsset.section179InBasis; delete workingOfThisAsset.allowanceInBasis; delete workingOfThisAsset.basisForDepreciation;
      workingOfThisAsset.unrecoveredBasis = figuredAssetYear.unrecoveredAutomobileBasis;
    }
    if (figuredMethodYear.adjustedBasisBeforeYear !== undefined) workingOfThisAsset.adjustedBasisBeforeYear = figuredMethodYear.adjustedBasisBeforeYear;
    if (figuredMethodYear.basisChangeInYear !== undefined) workingOfThisAsset.basisChangeInYear = figuredMethodYear.basisChangeInYear;
    if (figuredMethodYear.recoveryYearsLeft !== undefined) workingOfThisAsset.recoveryYearsLeft = figuredMethodYear.recoveryYearsLeft;
    if (figuredMethodYear.yearlyDepreciationRate !== undefined) workingOfThisAsset.yearlyDepreciationRate = Math.round(figuredMethodYear.yearlyDepreciationRate * 1e5) / 1e3;
    if (figuredMethodYear.percentFromTable !== undefined) workingOfThisAsset.percentFromTable = figuredMethodYear.percentFromTable;
    if (figuredMethodYear.partOfYearInService !== undefined && figuredMethodYear.partOfYearInService < 1) workingOfThisAsset.monthsInService = Math.round(figuredMethodYear.partOfYearInService * 12 * 1e4) / 1e4;
    if (figuredAssetYear.yearlyLimitForAutomobile !== undefined) {
      Object.assign(workingOfThisAsset, { depreciationBeforeLimit: figuredAssetYear.depreciationBeforeLimit, yearlyLimitForAutomobile: figuredAssetYear.yearlyLimitForAutomobile, limitForBusinessUse: figuredAssetYear.limitForBusinessUse });
      if (shortTaxYear) workingOfThisAsset.monthsInTaxYear = monthsInShortTaxYear(shortTaxYear);
    }
    workingOfThisAsset.depreciationThisYear = figuredAssetResult.macrsDepreciation;
    if (figuredMethodYear.adjustedBasisBeforeYear !== undefined && !dateAssetSold) {
      workingOfThisAsset.adjustedBasisAfterYear = r2(figuredMethodYear.adjustedBasisBeforeYear + (figuredMethodYear.basisChangeInYear || 0) - figuredAssetResult.macrsDepreciation);
      notes.push(`Form 4562: the percentage tables can't be used for ${nameOfAsset(a)}. Next year, enter ${dollarsAndCents(workingOfThisAsset.adjustedBasisAfterYear)} as its adjusted basis on January 1.`);
    }
    return figuredAssetResult;
  });
  const byActivity: Record<string, number> = {};
  assets.forEach(a => {
    a.total = r2(a.section179Deduction + a.specialAllowance + a.macrsDepreciation);
    if (a.section179Deduction + a.specialAllowance > 0) Object.assign(a.workingOfAsset, { section179Deducted: a.section179Deduction, allowanceThisYear: a.specialAllowance, totalForAsset: a.total });
    if (!a.usedIn) {
      notes.push(`Form 4562: ${a.description} is not linked to a business or rental property, so its depreciation is not deducted.`);
      return;
    }
    byActivity[a.usedIn] = r2((byActivity[a.usedIn] || 0) + a.total);
  });
  const rowOfFiguredAsset = (idOfAsset: number) => rows.find(depreciableAssetRow => depreciableAssetRow.id === idOfAsset)!;
  const isListedResult = (depreciableAssetRow: Form4562AssetResult) => isListedProperty(rowOfFiguredAsset(depreciableAssetRow.id));
  const sumOfAllowances = (isCountedInSum: (depreciableAssetRow: Form4562AssetResult) => boolean) => r2(assets.filter(isCountedInSum).reduce((t, depreciableAssetRow) => t + depreciableAssetRow.specialAllowance, 0));
  const sumOnLine = (isOnLine: (formLineOfAsset: string) => boolean) => r2(assets.filter(depreciableAssetRow => isOnLine(depreciableAssetRow.formLineOfAsset)).reduce((t, depreciableAssetRow) => t + depreciableAssetRow.macrsDepreciation, 0));
  lines['14'] = sumOfAllowances(depreciableAssetRow => !isListedResult(depreciableAssetRow));
  if (taxReturnYear >= 2026) {
    const propertyKindOfResult = (depreciableAssetRow: Form4562AssetResult) => rowOfFiguredAsset(depreciableAssetRow.id).propertyKindForDepreciation;
    const isPlantAllowance = (depreciableAssetRow: Form4562AssetResult) => isPlantAllowanceYear(rowOfFiguredAsset(depreciableAssetRow.id));
    lines['14b'] = sumOfAllowances(isPlantAllowance);
    lines['14d'] = sumOfAllowances(depreciableAssetRow => propertyKindOfResult(depreciableAssetRow) === 'qualifiedProductionProperty');
    lines['14a'] = r2(lines['14'] - lines['14b'] - lines['14d']);
  }
  ['15', '16', '17', '26', '27'].forEach(line => { lines[line] = sumOnLine(formLineOfAsset => formLineOfAsset === line); });
  ['19', '20'].forEach(line => { lines[line] = sumOnLine(formLineOfAsset => formLineOfAsset.startsWith(line)); });
  assets.filter(depreciableAssetRow => /^(19|20)[a-k]$/.test(depreciableAssetRow.formLineOfAsset)).forEach(depreciableAssetRow => { lines[depreciableAssetRow.formLineOfAsset] = sumOnLine(formLineOfAsset => formLineOfAsset === depreciableAssetRow.formLineOfAsset); });
  lines['25'] = sumOfAllowances(isListedResult);
  lines['28'] = r2(lines['25'] + lines['26'] + lines['27']);
  lines['21'] = lines['28'];
  lines['22'] = r2(lines['12'] + lines['14'] + lines['15'] + lines['16'] + lines['17'] + lines['19'] + lines['20'] + lines['21']);
  return { lines, midQuarterConvention, assets, byActivity, notes };
}
