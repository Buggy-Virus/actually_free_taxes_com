/**
 * MACRS depreciation of one asset for one year: which method, recovery period and convention it has, its percentage from
 * the tables of Pub. 946, and the deduction figured without the tables when they can't be used. src/form4562.ts puts the
 * assets on the form.
 *
 * Sources:
 * - Pub. 946 (2024) and (2025) chapter 4 (read 2026-12-23 and 2026-12-29): Which Property Class Applies Under GDS, Which
 *   Recovery Period Applies (GDS, ADS and Indian reservation property), Which Convention Applies, Which Depreciation
 *   Method Applies (150% and straight line elections, ADS; "farm property placed in service before 2018" at 150%),
 *   Figuring the Deduction Without Using the Tables, Figuring the Deduction for a Short Tax Year, Sale or Other
 *   Disposition Before the Recovery Period Ends.
 * - Pub. 946 Appendix A Tables A-1 to A-6 and A-7a here; the other tables are in src/macrs-percentage-tables.ts, loaded
 *   only when a return needs them.
 * - Pub. 225 (2026) chapter 7: farm recovery periods and the 200% method for 3- to 10-year farm property placed in
 *   service after 2017.
 */
import { amountNotBelowZero, isAmountEntered, roundToWholeCents } from './entered-amounts.js';
import type { MacrsPercentageTables, MacrsPercentagesByPeriod } from './macrs-percentage-tables.js';
import { getRateTable, registerRateTable } from './rate-tables.js';
import type { DepreciableAssetRow } from './types.js';

const yearOfDate = (dateFilerEntered?: string) => Number((dateFilerEntered || '').slice(0, 4)) || 0;
const monthOfDate = (dateFilerEntered?: string) => Number((dateFilerEntered || '').slice(5, 7)) || 1;
const dayOfDate = (dateFilerEntered?: string) => Number((dateFilerEntered || '').slice(8, 10)) || 1;

/** The recovery periods of property other than buildings held 27.5 or 39 years (half-year or mid-quarter convention). */
export type PersonalPropertyRecoveryPeriod = '3' | '5' | '7' | '10' | '15' | '20';
export const PERSONAL_PROPERTY_PERIODS: string[] = ['3', '5', '7', '10', '15', '20'];

/** Pub. 946 Table A-1: 200% (15 and 20 years: 150%) declining balance, half-year convention, percent by recovery year. */
const HALF_YEAR_TABLE: Record<PersonalPropertyRecoveryPeriod, number[]> = {
  '3': [33.33, 44.45, 14.81, 7.41],
  '5': [20.00, 32.00, 19.20, 11.52, 11.52, 5.76],
  '7': [14.29, 24.49, 17.49, 12.49, 8.93, 8.92, 8.93, 4.46],
  '10': [10, 18, 14.4, 11.52, 9.22, 7.37, 6.55, 6.55, 6.56, 6.55, 3.28],
  '15': [5, 9.5, 8.55, 7.7, 6.93, 6.23, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 2.95],
  '20': [3.75, 7.219, 6.677, 6.177, 5.713, 5.285, 4.888, 4.522, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 4.462, 4.461, 2.231],
};
/** Pub. 946 Tables A-2 to A-5: mid-quarter convention, by the quarter placed in service. */
const MID_QUARTER_TABLE: Record<PersonalPropertyRecoveryPeriod, number[][]> = {
  '3': [
    [58.33, 27.78, 12.35, 1.54],
    [41.67, 38.89, 14.14, 5.3],
    [25, 50, 16.67, 8.33],
    [8.33, 61.11, 20.37, 10.19],
  ],
  '5': [
    [35.00, 26.00, 15.60, 11.01, 11.01, 1.38],
    [25.00, 30.00, 18.00, 11.37, 11.37, 4.26],
    [15.00, 34.00, 20.40, 12.24, 11.30, 7.06],
    [5.00, 38.00, 22.80, 13.68, 10.94, 9.58],
  ],
  '7': [
    [25.00, 21.43, 15.31, 10.93, 8.75, 8.74, 8.75, 1.09],
    [17.85, 23.47, 16.76, 11.97, 8.87, 8.87, 8.87, 3.34],
    [10.71, 25.51, 18.22, 13.02, 9.30, 8.85, 8.86, 5.53],
    [3.57, 27.55, 19.68, 14.06, 10.04, 8.73, 8.73, 7.64],
  ],
  '10': [
    [17.5, 16.5, 13.2, 10.56, 8.45, 6.76, 6.55, 6.55, 6.56, 6.55, 0.82],
    [12.5, 17.5, 14, 11.2, 8.96, 7.17, 6.55, 6.55, 6.56, 6.55, 2.46],
    [7.5, 18.5, 14.8, 11.84, 9.47, 7.58, 6.55, 6.55, 6.56, 6.55, 4.1],
    [2.5, 19.5, 15.6, 12.48, 9.98, 7.99, 6.55, 6.55, 6.56, 6.55, 5.74],
  ],
  '15': [
    [8.75, 9.13, 8.21, 7.39, 6.65, 5.99, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 0.74],
    [6.25, 9.38, 8.44, 7.59, 6.83, 6.15, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 2.21],
    [3.75, 9.63, 8.66, 7.8, 7.02, 6.31, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 3.69],
    [1.25, 9.88, 8.89, 8, 7.2, 6.48, 5.9, 5.9, 5.9, 5.91, 5.9, 5.91, 5.9, 5.91, 5.9, 5.17],
  ],
  '20': [
    [6.563, 7, 6.482, 5.996, 5.546, 5.13, 4.746, 4.459, 4.459, 4.459, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 4.459, 4.46, 0.565],
    [4.688, 7.148, 6.612, 6.116, 5.658, 5.233, 4.841, 4.478, 4.463, 4.463, 4.463, 4.463, 4.463, 4.463, 4.462, 4.463, 4.462, 4.463, 4.462, 4.463, 1.673],
    [2.813, 7.289, 6.742, 6.237, 5.769, 5.336, 4.936, 4.566, 4.46, 4.46, 4.46, 4.46, 4.461, 4.46, 4.461, 4.46, 4.461, 4.46, 4.461, 4.46, 2.788],
    [0.938, 7.43, 6.872, 6.357, 5.88, 5.439, 5.031, 4.654, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.458, 4.459, 4.458, 4.459, 3.901],
  ],
};
/** Pub. 946 Table A-6 first and last years by month placed in service (27.5 years, mid-month). */
const RESIDENTIAL_FIRST_YEAR = [3.485, 3.182, 2.879, 2.576, 2.273, 1.970, 1.667, 1.364, 1.061, 0.758, 0.455, 0.152];
const RESIDENTIAL_PERCENT_YEAR_28 = [1.970, 2.273, 2.576, 2.879, 3.182, 3.485, 3.636, 3.636, 3.636, 3.636, 3.636, 3.636];
const RESIDENTIAL_PERCENT_YEAR_29 = [0, 0, 0, 0, 0, 0, 0.152, 0.455, 0.758, 1.061, 1.364, 1.667];
/** Pub. 946 Table A-7a first and last years by month placed in service (39 years, mid-month). */
const NONRESIDENTIAL_FIRST_YEAR = [2.461, 2.247, 2.033, 1.819, 1.605, 1.391, 1.177, 0.963, 0.749, 0.535, 0.321, 0.107];
const NONRESIDENTIAL_PERCENT_YEAR_40 = [0.107, 0.321, 0.535, 0.749, 0.963, 1.177, 1.391, 1.605, 1.819, 2.033, 2.247, 2.461];

/** The table percent for a recovery year (1 = the year placed in service); 0 after the last year. */
export function macrsTablePercent(recoveryPeriodInYears: PersonalPropertyRecoveryPeriod | '27.5' | '39', numberOfRecoveryYear: number, monthPlacedInService: number, conventionForAsset: 'half_year' | 'mid_quarter'): number {
  if (numberOfRecoveryYear < 1) return 0;
  const monthOfRecoveryYear = Math.min(12, Math.max(1, monthPlacedInService)) - 1;
  if (recoveryPeriodInYears !== '27.5' && recoveryPeriodInYears !== '39') {
    const percentagesOfPeriod = conventionForAsset === 'mid_quarter' ? MID_QUARTER_TABLE[recoveryPeriodInYears][Math.floor(monthOfRecoveryYear / 3)] : HALF_YEAR_TABLE[recoveryPeriodInYears];
    return percentagesOfPeriod[numberOfRecoveryYear - 1] || 0;
  }
  if (recoveryPeriodInYears === '27.5') {
    if (numberOfRecoveryYear === 1) return RESIDENTIAL_FIRST_YEAR[monthOfRecoveryYear];
    if (numberOfRecoveryYear <= 9) return 3.636;
    if (numberOfRecoveryYear <= 27) {
      // Years 10-27 alternate 3.637 and 3.636: even years 3.637 for January-June, odd years 3.637 for July-December.
      const isEvenRecoveryYear = numberOfRecoveryYear % 2 === 0;
      return (monthOfRecoveryYear < 6) === isEvenRecoveryYear ? 3.637 : 3.636;
    }
    if (numberOfRecoveryYear === 28) return RESIDENTIAL_PERCENT_YEAR_28[monthOfRecoveryYear];
    if (numberOfRecoveryYear === 29) return RESIDENTIAL_PERCENT_YEAR_29[monthOfRecoveryYear];
    return 0;
  }
  if (numberOfRecoveryYear === 1) return NONRESIDENTIAL_FIRST_YEAR[monthOfRecoveryYear];
  if (numberOfRecoveryYear <= 39) return 2.564;
  if (numberOfRecoveryYear === 40) return NONRESIDENTIAL_PERCENT_YEAR_40[monthOfRecoveryYear];
  return 0;
}

export type DepreciationConvention = 'half_year' | 'mid_quarter' | 'mid_month';

const PERCENTAGE_TABLES_ID = 'macrs-percentage-tables';

/** True when the asset has a method, class or use that Tables A-1 to A-6 and A-7a don't cover. */
export const mayNeedOtherPercentageTables = (depreciableAssetRow: DepreciableAssetRow): boolean => !!depreciableAssetRow.propertyKindForDepreciation || !!depreciableAssetRow.depreciationMethodChosen
  || !!depreciableAssetRow.isIndianReservationProperty || ['25', '31.5', '50'].includes(depreciableAssetRow.recoveryPeriod || '')
  || ((depreciableAssetRow.usedIn || '').startsWith('farm:') && yearOfDate(depreciableAssetRow.datePlacedInService) < 2018);
registerRateTable(PERCENTAGE_TABLES_ID, () => import('./macrs-percentage-tables.js').then(percentageTablesModule => percentageTablesModule.TABLE),
  inputsOfTheReturn => (inputsOfTheReturn.otherIncome?.depreciableAssets || []).some(mayNeedOtherPercentageTables));

type PropertyKindForDepreciation = NonNullable<DepreciableAssetRow['propertyKindForDepreciation']>;

/** Listed property (IRC 280F(d)(4)): vehicles, and property used for entertainment, recreation or amusement. */
export const isPassengerAutomobile = (depreciableAssetRow: DepreciableAssetRow): boolean => depreciableAssetRow.propertyKindForDepreciation === 'passengerCar' || depreciableAssetRow.propertyKindForDepreciation === 'lightTruckOrVan';
export const isListedProperty = (depreciableAssetRow: DepreciableAssetRow): boolean => isPassengerAutomobile(depreciableAssetRow)
  || depreciableAssetRow.propertyKindForDepreciation === 'heavySportUtilityVehicle' || depreciableAssetRow.propertyKindForDepreciation === 'otherListedProperty';
/** Its depreciation isn't MACRS: the filer types it, for line 15 or 16. */
export const isDepreciationTypedForAsset = (depreciableAssetRow: DepreciableAssetRow): boolean => depreciableAssetRow.propertyKindForDepreciation === 'methodNotBasedOnYears' || depreciableAssetRow.propertyKindForDepreciation === 'otherDepreciation';

/** The kinds that have one recovery period, whatever period was chosen beside them. */
const RECOVERY_PERIOD_OF_KIND: Partial<Record<PropertyKindForDepreciation, NonNullable<DepreciableAssetRow['recoveryPeriod']>>> = {
  qualifiedImprovementProperty: '15', buildingSystemOrRoof: '39', fruitOrNutTreeOrVine: '10', passengerCar: '5', lightTruckOrVan: '5',
  heavySportUtilityVehicle: '5', qualifiedProductionProperty: '39', computerSoftware: '3',
};
export const hasOwnRecoveryPeriod = (propertyKindToCheck: string | undefined): boolean => !!RECOVERY_PERIOD_OF_KIND[(propertyKindToCheck || '') as PropertyKindForDepreciation];

/** The property class under GDS, before the shorter periods of Indian reservation property. */
export function propertyClassOfAsset(depreciableAssetRow: DepreciableAssetRow): string {
  // Improvements to the inside of a nonresidential building placed in service before 2018 are 39-year property here.
  if (depreciableAssetRow.propertyKindForDepreciation === 'qualifiedImprovementProperty' && yearOfDate(depreciableAssetRow.datePlacedInService) < 2018) return '39';
  return RECOVERY_PERIOD_OF_KIND[(depreciableAssetRow.propertyKindForDepreciation || '') as PropertyKindForDepreciation] || depreciableAssetRow.recoveryPeriod || '7';
}

const MID_MONTH_CLASSES = ['27.5', '31.5', '39', '50'];
/** Buildings, and railroad gradings and tunnel bores: the mid-month convention, and out of the mid-quarter test. */
export const usesMidMonthConvention = (depreciableAssetRow: DepreciableAssetRow): boolean => MID_MONTH_CLASSES.includes(propertyClassOfAsset(depreciableAssetRow));
/** Straight line over months, not MACRS. */
export const isComputerSoftware = (depreciableAssetRow: DepreciableAssetRow): boolean => depreciableAssetRow.propertyKindForDepreciation === 'computerSoftware';
export const SOFTWARE_AMORTIZATION_MONTHS = 36;

/** Pub. 946, Indian reservation property placed in service before 2022. */
const INDIAN_RESERVATION_PERIODS: Record<string, string> = { '3': '2', '5': '3', '7': '4', '10': '6', '15': '9', '20': '12', '39': '22' };
export const hasIndianReservationPeriod = (depreciableAssetRow: DepreciableAssetRow): boolean => !!depreciableAssetRow.isIndianReservationProperty
  && yearOfDate(depreciableAssetRow.datePlacedInService) < 2022 && !!INDIAN_RESERVATION_PERIODS[propertyClassOfAsset(depreciableAssetRow)];

export interface AssetDepreciationMethod {
  /** 0 when the alternative recovery period is needed and isn't entered. */
  yearsOfRecoveryPeriod: number;
  /** 2 for the 200% method, 1.5 for the 150% method, 0 for straight line. */
  decliningBalanceRate: 0 | 1.5 | 2;
  isAlternativeSystem: boolean;
}

/** Recovery period under the alternative system; 0 when it depends on the class life and isn't entered. */
export function alternativeRecoveryYearsOfAsset(depreciableAssetRow: DepreciableAssetRow): number {
  if (amountNotBelowZero(depreciableAssetRow.alternativeRecoveryYears) > 0) return amountNotBelowZero(depreciableAssetRow.alternativeRecoveryYears);
  if (isListedProperty(depreciableAssetRow) && depreciableAssetRow.propertyKindForDepreciation !== 'otherListedProperty') return 5;
  if (depreciableAssetRow.propertyKindForDepreciation === 'fruitOrNutTreeOrVine') return 20;
  if (depreciableAssetRow.propertyKindForDepreciation === 'qualifiedImprovementProperty' && propertyClassOfAsset(depreciableAssetRow) === '15') return 20;
  switch (propertyClassOfAsset(depreciableAssetRow)) {
    case '27.5': return yearOfDate(depreciableAssetRow.datePlacedInService) >= 2018 ? 30 : 40;
    case '31.5': case '39': return 40;
    case '25': case '50': return 50;
    default: return 0;
  }
}

/** `mustUseAlternativeSystem`: listed property used 50% or less for business, whatever method was chosen. */
export function depreciationMethodOfAsset(depreciableAssetRow: DepreciableAssetRow, mustUseAlternativeSystem = false): AssetDepreciationMethod {
  const methodFilerChose = depreciableAssetRow.depreciationMethodChosen || '';
  if (mustUseAlternativeSystem || methodFilerChose === 'alternativeElected' || methodFilerChose === 'alternativeRequired') {
    return { yearsOfRecoveryPeriod: alternativeRecoveryYearsOfAsset(depreciableAssetRow), decliningBalanceRate: 0, isAlternativeSystem: true };
  }
  const propertyClassUnderGds = propertyClassOfAsset(depreciableAssetRow);
  const yearsOfRecoveryPeriod = Number(hasIndianReservationPeriod(depreciableAssetRow) ? INDIAN_RESERVATION_PERIODS[propertyClassUnderGds] : propertyClassUnderGds);
  const isStraightLineClass = !PERSONAL_PROPERTY_PERIODS.includes(propertyClassUnderGds) || depreciableAssetRow.propertyKindForDepreciation === 'fruitOrNutTreeOrVine'
    || depreciableAssetRow.propertyKindForDepreciation === 'qualifiedImprovementProperty' || isComputerSoftware(depreciableAssetRow);
  if (isStraightLineClass || methodFilerChose === 'straightLine') return { yearsOfRecoveryPeriod, decliningBalanceRate: 0, isAlternativeSystem: false };
  const isFarmPropertyBefore2018 = (depreciableAssetRow.usedIn || '').startsWith('farm:') && yearOfDate(depreciableAssetRow.datePlacedInService) >= 1989 && yearOfDate(depreciableAssetRow.datePlacedInService) < 2018;
  const usesLowerRate = propertyClassUnderGds === '15' || propertyClassUnderGds === '20' || methodFilerChose === 'decliningBalance150' || isFarmPropertyBefore2018;
  return { yearsOfRecoveryPeriod, decliningBalanceRate: usesLowerRate ? 1.5 : 2, isAlternativeSystem: false };
}

/** "200 DB", "150 DB" or "S/L", as Form 4562 column (f) has it. */
export const nameOfDepreciationMethod = (methodOfDepreciation: AssetDepreciationMethod): string => (methodOfDepreciation.decliningBalanceRate === 2 ? '200 DB' : methodOfDepreciation.decliningBalanceRate === 1.5 ? '150 DB' : 'S/L');

export type PercentageTableLookup = { percentOfBasis: number } | 'tableNotLoaded' | 'notInTables';

/** The percent of the basis for a recovery year (1 is the year placed in service). */
export function percentageFromTables(methodOfDepreciation: AssetDepreciationMethod, numberOfRecoveryYear: number, monthPlacedInService: number, conventionForAsset: DepreciationConvention): PercentageTableLookup {
  const periodAsText = String(methodOfDepreciation.yearsOfRecoveryPeriod);
  const { decliningBalanceRate } = methodOfDepreciation;
  if (numberOfRecoveryYear < 1) return { percentOfBasis: 0 };
  if (conventionForAsset === 'mid_month') {
    if (periodAsText === '27.5' || periodAsText === '39') return { percentOfBasis: macrsTablePercent(periodAsText, numberOfRecoveryYear, monthPlacedInService, 'half_year') };
  } else if (decliningBalanceRate === (['15', '20'].includes(periodAsText) ? 1.5 : 2) && PERSONAL_PROPERTY_PERIODS.includes(periodAsText)) {
    return { percentOfBasis: macrsTablePercent(periodAsText as PersonalPropertyRecoveryPeriod, numberOfRecoveryYear, monthPlacedInService, conventionForAsset) };
  }
  const loadedPercentageTables = getRateTable<MacrsPercentageTables>(PERCENTAGE_TABLES_ID)?.data;
  if (!loadedPercentageTables) return 'tableNotLoaded';
  let percentsByRecoveryYear: number[] | undefined;
  if (conventionForAsset === 'mid_month') percentsByRecoveryYear = loadedPercentageTables.midMonthConvention[periodAsText]?.[monthPlacedInService - 1];
  else {
    const tablesOfMethod = decliningBalanceRate === 2 ? loadedPercentageTables.decliningBalance200Percent : decliningBalanceRate === 1.5 ? loadedPercentageTables.decliningBalance150Percent : loadedPercentageTables.straightLineMethod;
    const percentsByPeriod: MacrsPercentagesByPeriod = conventionForAsset === 'mid_quarter' ? tablesOfMethod.midQuarterConvention[Math.floor((monthPlacedInService - 1) / 3)] : tablesOfMethod.halfYearConvention;
    percentsByRecoveryYear = percentsByPeriod[periodAsText];
  }
  return percentsByRecoveryYear ? { percentOfBasis: percentsByRecoveryYear[numberOfRecoveryYear - 1] || 0 } : 'notInTables';
}

/** A tax year of less than 12 full months. */
export interface ShortTaxYearDates { firstDayOfYear: string; lastDayOfYear: string }

/** Months counted in a short tax year: a part of a month counts as a whole one. */
export const monthsInShortTaxYear = (shortTaxYear: ShortTaxYearDates): number => monthOfDate(shortTaxYear.lastDayOfYear) - monthOfDate(shortTaxYear.firstDayOfYear) + 1;

const MILLISECONDS_IN_DAY = 86400000;
const dayNumberOfDate = (dateFilerEntered: string) => Date.UTC(yearOfDate(dateFilerEntered), monthOfDate(dateFilerEntered) - 1, dayOfDate(dateFilerEntered)) / MILLISECONDS_IN_DAY;
/** "The nearest preceding first day or midpoint" of a month, in months from January 1 of its year. */
function nearestPrecedingMonthPoint(numberOfTheDay: number): number {
  const dateOfDay = new Date(numberOfTheDay * MILLISECONDS_IN_DAY);
  return dateOfDay.getUTCMonth() + (dateOfDay.getUTCDate() >= 15 ? 0.5 : 0);
}

/**
 * The day on which the convention puts an asset placed in service or disposed of, as a part of the calendar year: 0.5 is
 * July 1. With a short tax year, the middle of that year or of its quarter.
 */
export function conventionPointInYear(conventionForAsset: DepreciationConvention, dateOfEvent: string, shortTaxYear?: ShortTaxYearDates): number {
  const monthOfTheEvent = monthOfDate(dateOfEvent);
  if (conventionForAsset === 'mid_month') return (monthOfTheEvent - 0.5) / 12;
  if (!shortTaxYear) return conventionForAsset === 'half_year' ? 0.5 : (Math.floor((monthOfTheEvent - 1) / 3) + 0.5) / 4;
  const monthsBeforeYear = monthOfDate(shortTaxYear.firstDayOfYear) - 1;
  const monthsInYear = monthsInShortTaxYear(shortTaxYear);
  const firstDayNumber = dayNumberOfDate(shortTaxYear.firstDayOfYear);
  const daysInYear = dayNumberOfDate(shortTaxYear.lastDayOfYear) - firstDayNumber + 1;
  const isOnMonthEdge = dayOfDate(shortTaxYear.firstDayOfYear) === 1 || new Date((firstDayNumber + daysInYear) * MILLISECONDS_IN_DAY).getUTCDate() === 1;
  if (conventionForAsset === 'half_year') return (isOnMonthEdge ? monthsBeforeYear + monthsInYear / 2 : nearestPrecedingMonthPoint(firstDayNumber + Math.floor(daysInYear / 2))) / 12;
  const isWholeMonths = dayOfDate(shortTaxYear.firstDayOfYear) === 1 && new Date((firstDayNumber + daysInYear) * MILLISECONDS_IN_DAY).getUTCDate() === 1;
  if (isWholeMonths && (monthsInYear === 4 || monthsInYear === 8)) {
    const quarterOfYear = Math.min(3, Math.floor((monthOfTheEvent - 1 - monthsBeforeYear) / (monthsInYear / 4)));
    return (monthsBeforeYear + (quarterOfYear + 0.5) * monthsInYear / 4) / 12;
  }
  const quarterOfYear = Math.min(3, Math.max(0, Math.floor((dayNumberOfDate(dateOfEvent) - firstDayNumber) / (daysInYear / 4))));
  return nearestPrecedingMonthPoint(firstDayNumber + Math.floor((quarterOfYear + 0.5) * daysInYear / 4)) / 12;
}

/** The part of the year's table depreciation allowed in the year of sale. */
function partOfYearBeforeSale(yearsOfRecoveryPeriod: number, conventionForAsset: DepreciationConvention, dateAssetPlaced: string, dateAssetSold: string): number {
  const yearOfSale = yearOfDate(dateAssetSold);
  const endOfRecovery = yearOfDate(dateAssetPlaced) + conventionPointInYear(conventionForAsset, dateAssetPlaced) + yearsOfRecoveryPeriod;
  if (endOfRecovery <= yearOfSale) return 0;
  const saleOrEnd = Math.min(yearOfSale + conventionPointInYear(conventionForAsset, dateAssetSold), endOfRecovery);
  return (saleOrEnd - yearOfSale) / (Math.min(yearOfSale + 1, endOfRecovery) - yearOfSale);
}

/** What MACRS allows on one asset in one year, with the numbers that show how. */
export interface FiguredYearOfDepreciation {
  depreciationForYear: number;
  /** With the tables: the percent of the unadjusted basis. */
  percentFromTable?: number;
  /** Without them: the adjusted basis at the start of the year, the change in it, the years left and the rate used. */
  adjustedBasisBeforeYear?: number;
  basisChangeInYear?: number;
  recoveryYearsLeft?: number;
  yearlyDepreciationRate?: number;
  /** Months in service ÷ 12 (or the part of the year before a sale), when it isn't a full year. */
  partOfYearInService?: number;
  /** The tables aren't loaded yet, so nothing is figured. */
  isTableMissing?: boolean;
}

export interface YearOfDepreciationFacts {
  methodOfDepreciation: AssetDepreciationMethod;
  conventionForAsset: DepreciationConvention;
  /** The unadjusted basis after the section 179 deduction and the special allowance. */
  basisForDepreciation: number;
  dateAssetPlaced: string;
  dateSoldInYear?: string;
  shortTaxYear?: ShortTaxYearDates;
  /** The three below are for an asset whose tables can't be used: see DepreciableAssetRow. */
  adjustedBasisEntered?: number;
  recoveryYearsLeftEntered?: number;
  basisChangeInYear?: number;
}

const roundToFiveDecimals = (rateBeforeRounding: number) => Math.round(rateBeforeRounding * 100000) / 100000;

/** The rate without the tables: the declining balance rate, or straight line over the years left once it gives as much. */
export function depreciationRateWithoutTables(methodOfDepreciation: AssetDepreciationMethod, recoveryYearsLeft: number): number {
  const straightLineRate = recoveryYearsLeft <= 1 ? 1 : 1 / recoveryYearsLeft;
  return roundToFiveDecimals(Math.max(straightLineRate, methodOfDepreciation.decliningBalanceRate / methodOfDepreciation.yearsOfRecoveryPeriod));
}

/** Depreciation for `taxYear`, a year on or after the one placed in service. */
export function figureYearOfDepreciation(factsOfTheYear: YearOfDepreciationFacts, yearToBeFigured: number): FiguredYearOfDepreciation {
  const { methodOfDepreciation, conventionForAsset, basisForDepreciation, dateAssetPlaced, dateSoldInYear, shortTaxYear } = factsOfTheYear;
  const { yearsOfRecoveryPeriod } = methodOfDepreciation;
  const yearAssetPlaced = yearOfDate(dateAssetPlaced);
  const numberOfRecoveryYear = yearToBeFigured - yearAssetPlaced + 1;
  if (yearsOfRecoveryPeriod <= 0 || numberOfRecoveryYear < 1) return { depreciationForYear: 0 };
  const basisChangeInYear = Number(factsOfTheYear.basisChangeInYear) || 0;
  const isAdjustedBasisEntered = isAmountEntered(factsOfTheYear.adjustedBasisEntered) && numberOfRecoveryYear > 1;
  const percentThisYear = percentageFromTables(methodOfDepreciation, numberOfRecoveryYear, monthOfDate(dateAssetPlaced), conventionForAsset);
  if (percentThisYear === 'tableNotLoaded') return { depreciationForYear: 0, isTableMissing: true };

  if (percentThisYear !== 'notInTables' && basisChangeInYear === 0 && !isAdjustedBasisEntered && !shortTaxYear) {
    const { percentOfBasis } = percentThisYear;
    const depreciationOfFullYear = roundToWholeCents(basisForDepreciation * percentOfBasis / 100);
    if (!dateSoldInYear) return { depreciationForYear: depreciationOfFullYear, percentFromTable: percentOfBasis };
    const partOfYearInService = partOfYearBeforeSale(yearsOfRecoveryPeriod, conventionForAsset, dateAssetPlaced, dateSoldInYear);
    return { depreciationForYear: roundToWholeCents(depreciationOfFullYear * partOfYearInService), percentFromTable: percentOfBasis, partOfYearInService };
  }

  // Without the tables: the adjusted basis times the rate, times the part of the year in service.
  let adjustedBasisBeforeYear = basisForDepreciation;
  if (isAdjustedBasisEntered) adjustedBasisBeforeYear = amountNotBelowZero(factsOfTheYear.adjustedBasisEntered);
  else {
    for (let yearBeforeThis = yearAssetPlaced; yearBeforeThis < yearToBeFigured; yearBeforeThis++) {
      const figuredEarlierYear = figureYearOfDepreciation({ methodOfDepreciation, conventionForAsset, basisForDepreciation, dateAssetPlaced }, yearBeforeThis);
      adjustedBasisBeforeYear = roundToWholeCents(adjustedBasisBeforeYear - figuredEarlierYear.depreciationForYear);
    }
  }
  const startsThisYear = numberOfRecoveryYear === 1;
  const pointPlacedInYear = conventionPointInYear(conventionForAsset, dateAssetPlaced, startsThisYear ? shortTaxYear : undefined);
  const recoveryYearsLeft = startsThisYear ? yearsOfRecoveryPeriod
    : amountNotBelowZero(factsOfTheYear.recoveryYearsLeftEntered) > 0 ? amountNotBelowZero(factsOfTheYear.recoveryYearsLeftEntered)
      : yearsOfRecoveryPeriod - (1 - pointPlacedInYear) - (numberOfRecoveryYear - 2);
  if (recoveryYearsLeft <= 0) return { depreciationForYear: 0 };
  const startOfTaxYear = shortTaxYear ? (monthOfDate(shortTaxYear.firstDayOfYear) - 1) / 12 : 0;
  const endOfTaxYear = shortTaxYear ? monthOfDate(shortTaxYear.lastDayOfYear) / 12 : 1;
  const startOfService = startsThisYear ? pointPlacedInYear : startOfTaxYear;
  const endOfRecovery = startOfService + recoveryYearsLeft;
  const endOfService = Math.min(dateSoldInYear ? conventionPointInYear(conventionForAsset, dateSoldInYear, shortTaxYear) : endOfTaxYear, endOfRecovery);
  // In the year the recovery period ends, the rate of 100% is for the part of the year up to that end.
  const lengthOfRateYear = Math.min(1, recoveryYearsLeft);
  const partOfYearInService = Math.max(0, Math.min(1, (endOfService - startOfService) / lengthOfRateYear));
  const yearlyDepreciationRate = depreciationRateWithoutTables(methodOfDepreciation, recoveryYearsLeft);
  const basisInYear = Math.max(0, adjustedBasisBeforeYear + basisChangeInYear);
  return {
    depreciationForYear: Math.min(roundToWholeCents(basisInYear), roundToWholeCents(basisInYear * yearlyDepreciationRate * partOfYearInService)),
    adjustedBasisBeforeYear, ...(basisChangeInYear !== 0 ? { basisChangeInYear } : {}), recoveryYearsLeft: roundToFiveDecimals(recoveryYearsLeft),
    yearlyDepreciationRate, ...(partOfYearInService < 1 ? { partOfYearInService } : {}),
  };
}

/** Computer software: the basis over 36 months, from the month placed in service to the month before a sale. */
export function monthsOfSoftwareDepreciation(dateAssetPlaced: string, yearToBeFigured: number, dateSoldInYear?: string, shortTaxYear?: ShortTaxYearDates): number {
  const monthsBeforeThisYear = Math.max(0, (yearToBeFigured - yearOfDate(dateAssetPlaced)) * 12 - (monthOfDate(dateAssetPlaced) - 1));
  const firstMonthThisYear = yearOfDate(dateAssetPlaced) === yearToBeFigured ? monthOfDate(dateAssetPlaced) : shortTaxYear ? monthOfDate(shortTaxYear.firstDayOfYear) : 1;
  const lastMonthThisYear = dateSoldInYear ? monthOfDate(dateSoldInYear) - 1 : shortTaxYear ? monthOfDate(shortTaxYear.lastDayOfYear) : 12;
  return Math.max(0, Math.min(lastMonthThisYear - firstMonthThisYear + 1, SOFTWARE_AMORTIZATION_MONTHS - monthsBeforeThisYear));
}
