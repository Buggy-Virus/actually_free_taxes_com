/**
 * The history of one depreciable asset: its basis, what was deducted before a year, the other changes in its basis, and
 * what is deducted in that year. Forms 4562, 4684 and 4797 all read it, so that a cost is never deducted twice and a gain
 * counts every deduction once: `assetHistoryInYear` is the only place that works out an asset's past.
 *
 * The order within a year (Pub. 946 (2025) chapter 4, "Basis adjustment due to casualty loss" and the Elm example, read
 * 2026-12-30): a casualty or another change in the basis first, then the year's deductions on what is left. The special
 * allowance comes after it too, because its depreciable basis is "reduced by the total amount of any credits and
 * deductions allocable to the property" (chapter 3); that this holds for a casualty in the year the asset is placed in
 * service is the agent's reading. The adjusted basis is never below zero.
 *
 * Other sources: Pub. 946 (2025) chapter 5 and Pub. 463 (2025) chapter 4 (listed property and automobiles); Rev. Proc.
 * 2019-13; Pub. 946 chapter 3 (plants bearing fruit and nuts: the allowance "applies only for the tax year in which the
 * plant is planted or grafted"); Instructions for Form 4797 (2025) lines 21 and 22 (depreciation on line 22, every other
 * change in the basis on line 21). The sources of the special allowance rates are listed in src/form4562.ts.
 */
import { amountNotBelowZero as amount, isAmountEntered, roundToWholeCents as r2 } from './entered-amounts.js';
import { isComputerSoftware, isDepreciationTypedForAsset, isListedAndNotMostlyBusiness, isPassengerAutomobile, percentsOfUse, rulesOfPropertyKind } from './depreciable-property-kinds.js';
import {
  conventionPointInYear, DepreciationConvention, depreciationMethodOfAsset, FiguredYearOfDepreciation, figureYearOfDepreciation, monthsInShortTaxYear,
  monthsLeftForSoftware, monthsOfSoftwareDepreciation, propertyClassOfAsset, ShortTaxYearDates, SOFTWARE_AMORTIZATION_MONTHS, usesMidMonthConvention,
} from './macrs-depreciation.js';
import { automobileLimitForYearOfUse, passengerAutomobileLimits } from './passenger-automobile-limits.js';
import { DepreciableAssetRow, Form4562Facts, TaxYear } from './types.js';

const yearOfDate = (dateFilerEntered?: string) => Number((dateFilerEntered || '').slice(0, 4)) || 0;

/** The first day after which acquired property gets the 100% special allowance (P.L. 119-21 section 70301). */
export const FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2025-01-19';
/** Property acquired on or before this day gets no special allowance (P.L. 115-97 section 13201(h)). */
export const SPECIAL_ALLOWANCE_ACQUIRED_AFTER = '2017-09-27';

/**
 * The special depreciation allowance rate for property placed in service this year (0 for real property). An empty
 * acquisition date is not taken as an old one, except in 2026, where it gets no allowance.
 */
export function specialAllowanceRate(taxReturnYear: TaxYear, dateAssetAcquired: string, electFortyPercent: boolean, isLongProductionProperty = false): number {
  const isAcquiredAfterJanuary19 = dateAssetAcquired > FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER;
  if (dateAssetAcquired && dateAssetAcquired <= SPECIAL_ALLOWANCE_ACQUIRED_AFTER) return 0;
  if (taxReturnYear === 2024) return isLongProductionProperty ? 0.8 : 0.6;
  const rateBeforeFullAllowance = isLongProductionProperty ? 0.6 : 0.4;
  if (taxReturnYear === 2025) return isAcquiredAfterJanuary19 && !electFortyPercent ? 1 : rateBeforeFullAllowance;
  // 2026: 100% for property acquired after January 19, 2025, and 20% for property acquired earlier, back to September
  // 28, 2017 (Rev. Proc. 2026-15 section 2.02).
  if (isAcquiredAfterJanuary19) return 1;
  return dateAssetAcquired > SPECIAL_ALLOWANCE_ACQUIRED_AFTER ? (isLongProductionProperty ? 0.4 : 0.2) : 0;
}

/** The tax year when it is shorter than the calendar year; undefined without both dates, in that year and in order. */
export function shortTaxYearEntered(factsOfYear: Form4562Facts | undefined, taxReturnYear: TaxYear): ShortTaxYearDates | undefined {
  const firstDayOfYear = factsOfYear?.shortTaxYearFirstDay || `${taxReturnYear}-01-01`;
  const lastDayOfYear = factsOfYear?.shortTaxYearLastDay || `${taxReturnYear}-12-31`;
  if (yearOfDate(firstDayOfYear) !== taxReturnYear || yearOfDate(lastDayOfYear) !== taxReturnYear || firstDayOfYear >= lastDayOfYear) return undefined;
  return firstDayOfYear === `${taxReturnYear}-01-01` && lastDayOfYear === `${taxReturnYear}-12-31` ? undefined : { firstDayOfYear, lastDayOfYear };
}

const conventionOfEarlierAsset = (depreciableAssetRow: DepreciableAssetRow): DepreciationConvention => (usesMidMonthConvention(depreciableAssetRow) ? 'mid_month' : depreciableAssetRow.convention === 'mid_quarter' ? 'mid_quarter' : 'half_year');

/** An automobile's first-year limit is the higher one only when it took the special allowance. */
export const automobileLimitOfYear = (depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number, takesSpecialAllowance: boolean): number | undefined => {
  const limitsByYearOfUse = passengerAutomobileLimits(yearOfDate(depreciableAssetRow.datePlacedInService), depreciableAssetRow.propertyKindForDepreciation === 'lightTruckOrVan', depreciableAssetRow.dateAcquired);
  return limitsByYearOfUse && automobileLimitForYearOfUse(limitsByYearOfUse, taxReturnYear - yearOfDate(depreciableAssetRow.datePlacedInService) + 1, takesSpecialAllowance);
};

/** A 100% allowance and a section 179 deduction together: what the limit left waits for the end of the recovery period
 * (Rev. Proc. 2019-13, sections 3.01(4) and 4.01; Example 2). */
export function waitsForEndOfRecoveryPeriod(depreciableAssetRow: DepreciableAssetRow): boolean {
  const yearAssetPlaced = yearOfDate(depreciableAssetRow.datePlacedInService);
  const dateAssetAcquired = depreciableAssetRow.dateAcquired || depreciableAssetRow.datePlacedInService || '';
  const hadFullAllowance = (dateAssetAcquired > SPECIAL_ALLOWANCE_ACQUIRED_AFTER && yearAssetPlaced >= 2018 && yearAssetPlaced <= 2022)
    || (dateAssetAcquired > FULL_SPECIAL_ALLOWANCE_ACQUIRED_AFTER && !(yearAssetPlaced === 2025 && depreciableAssetRow.electFortyPercentSpecialAllowance));
  return isPassengerAutomobile(depreciableAssetRow) && !isListedAndNotMostlyBusiness(depreciableAssetRow) && hadFullAllowance && !depreciableAssetRow.electOutOfSpecialAllowance && amount(depreciableAssetRow.priorSection179) > 0;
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
  const yearAssetPlaced = yearOfDate(depreciableAssetRow.datePlacedInService);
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

export interface DepreciationOfAssetYear {
  figuredMethodYear: FiguredYearOfDepreciation;
  depreciationBeforeLimit: number;
  /** For an automobile: the limit, and the part of it for the business and investment use. */
  yearlyLimitForAutomobile?: number;
  limitForBusinessUse?: number;
  /** After the recovery period of an automobile. */
  unrecoveredAutomobileBasis?: number;
  isUnrecoveredBasisNeeded?: boolean;
  /** Computer software: the months counted, and the months left when the basis has changed. */
  softwareMonthsThisYear?: number;
  softwareMonthsLeft?: number;
  depreciationThisYear: number;
}
const NO_DEPRECIATION_THIS_YEAR: DepreciationOfAssetYear = { figuredMethodYear: { depreciationForYear: 0 }, depreciationBeforeLimit: 0, depreciationThisYear: 0 };

const isPastRecoveryPeriod = (depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number) => taxReturnYear - yearOfDate(depreciableAssetRow.datePlacedInService) > depreciationMethodOfAsset(depreciableAssetRow, isListedAndNotMostlyBusiness(depreciableAssetRow)).yearsOfRecoveryPeriod;

/** One year's depreciation of an asset, with the automobile limit. */
function assetDepreciationForYear(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number, factsOfYear: {
  conventionForAsset: DepreciationConvention;
  basisForDepreciation: number;
  adjustedBasisBeforeYear: number;
  /** Section 179 deduction and special allowance of this same year: they use up the automobile limit first. */
  takenAtOnceThisYear?: number;
  takesSpecialAllowance?: boolean;
  dateAssetSold?: string;
  shortTaxYear?: ShortTaxYearDates;
  basisChangeInYear?: number;
}): DepreciationOfAssetYear {
  const methodOfDepreciation = depreciationMethodOfAsset(depreciableAssetRow, isListedAndNotMostlyBusiness(depreciableAssetRow));
  const dateAssetPlaced = depreciableAssetRow.datePlacedInService || '';
  const { adjustedBasisBeforeYear, dateAssetSold, shortTaxYear, basisChangeInYear = 0 } = factsOfYear;
  const yearOfUse = taxReturnYear - yearOfDate(dateAssetPlaced) + 1;
  const shareOfBusinessUse = percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100;
  const shareOfTwelveMonths = shortTaxYear ? monthsInShortTaxYear(shortTaxYear) / 12 : 1;
  const yearlyLimitForAutomobile = isPassengerAutomobile(depreciableAssetRow) ? automobileLimitOfYear(depreciableAssetRow, taxReturnYear, !!factsOfYear.takesSpecialAllowance) : undefined;
  const limitForBusinessUse = yearlyLimitForAutomobile === undefined ? undefined : r2(yearlyLimitForAutomobile * shareOfBusinessUse * shareOfTwelveMonths);
  const limitsForTheWorking = yearlyLimitForAutomobile === undefined ? {} : { yearlyLimitForAutomobile, limitForBusinessUse };
  if (isPassengerAutomobile(depreciableAssetRow) && isPastRecoveryPeriod(depreciableAssetRow, taxReturnYear)) {
    const unrecoveredAutomobileBasis = unrecoveredBasisOfAutomobile(depreciableAssetRow, taxReturnYear);
    if (unrecoveredAutomobileBasis === undefined || limitForBusinessUse === undefined) return { ...NO_DEPRECIATION_THIS_YEAR, isUnrecoveredBasisNeeded: true };
    const depreciationBeforeLimit = r2(Math.max(0, unrecoveredAutomobileBasis * shareOfBusinessUse + basisChangeInYear));
    return { figuredMethodYear: { depreciationForYear: 0, ...(basisChangeInYear !== 0 ? { basisChangeInYear } : {}) }, ...limitsForTheWorking, unrecoveredAutomobileBasis, depreciationBeforeLimit, depreciationThisYear: Math.min(depreciationBeforeLimit, limitForBusinessUse) };
  }
  const isAdjustedBasisEntered = yearOfUse > 1 && isAmountEntered(depreciableAssetRow.adjustedBasisAtStart);
  let figuredMethodYear: FiguredYearOfDepreciation;
  let monthsOfSoftware: Pick<DepreciationOfAssetYear, 'softwareMonthsThisYear' | 'softwareMonthsLeft'> = {};
  if (yearOfUse > 1 && waitsForEndOfRecoveryPeriod(depreciableAssetRow)) figuredMethodYear = { depreciationForYear: 0, percentFromTable: 0 };
  else if (isComputerSoftware(depreciableAssetRow)) {
    const softwareMonthsThisYear = monthsOfSoftwareDepreciation(dateAssetPlaced, taxReturnYear, dateAssetSold, shortTaxYear);
    const softwareMonthsLeft = monthsLeftForSoftware(dateAssetPlaced, taxReturnYear);
    // A changed basis is spread over the months left.
    if (basisChangeInYear === 0 && !isAdjustedBasisEntered) figuredMethodYear = { depreciationForYear: r2(factsOfYear.basisForDepreciation / SOFTWARE_AMORTIZATION_MONTHS * softwareMonthsThisYear) };
    else figuredMethodYear = { depreciationForYear: softwareMonthsLeft > 0 ? r2((adjustedBasisBeforeYear + basisChangeInYear) / softwareMonthsLeft * softwareMonthsThisYear) : 0, adjustedBasisBeforeYear, ...(basisChangeInYear !== 0 ? { basisChangeInYear } : {}) };
    monthsOfSoftware = { softwareMonthsThisYear, ...(figuredMethodYear.adjustedBasisBeforeYear !== undefined ? { softwareMonthsLeft } : {}) };
  } else {
    figuredMethodYear = figureYearOfDepreciation({
      methodOfDepreciation, conventionForAsset: factsOfYear.conventionForAsset, basisForDepreciation: factsOfYear.basisForDepreciation, dateAssetPlaced, dateSoldInYear: dateAssetSold, shortTaxYear, basisChangeInYear, adjustedBasisBeforeYear,
      ...(isAdjustedBasisEntered ? { areTablesNoLongerUsed: true, recoveryYearsLeftEntered: depreciableAssetRow.recoveryYearsLeftAtStart } : {}),
    }, taxReturnYear);
  }
  const depreciationBeforeLimit = figuredMethodYear.depreciationForYear;
  const depreciationThisYear = limitForBusinessUse === undefined ? depreciationBeforeLimit : Math.min(depreciationBeforeLimit, r2(Math.max(0, limitForBusinessUse - (factsOfYear.takenAtOnceThisYear || 0))));
  return { figuredMethodYear, ...limitsForTheWorking, ...monthsOfSoftware, depreciationBeforeLimit, depreciationThisYear };
}

/** What happened to the assets this year, from Forms 4684 and 4797 and the tax year's dates. */
export interface AssetEventsOfYear {
  shortTaxYear?: ShortTaxYearDates;
  /** The day of the sale or total loss, by asset id. */
  dateDisposedByAsset: Record<string, string>;
  /** Assets lost altogether to a casualty or theft: their basis is on Form 4684, so a sale can't use it. */
  assetsDestroyed: string[];
  /** Changes in basis from casualties that left the asset in use, by asset id, minus for a decrease. */
  basisChangeByAsset: Record<string, number>;
}
export const NO_ASSET_EVENTS: AssetEventsOfYear = { dateDisposedByAsset: {}, assetsDestroyed: [], basisChangeByAsset: {} };

/** What Form 4562 takes at once on an asset placed in service this year, and the convention of the year. */
export interface DeductionsOfNewAsset {
  conventionForAsset: DepreciationConvention;
  /** The elected cost, within the dollar limit: it lowers the basis even when the income limit carries it over. */
  section179InBasis: number;
  /** The part of it deducted this year. */
  section179Deducted: number;
  specialAllowance: number;
  takesSpecialAllowance: boolean;
}

export interface DepreciableAssetHistory {
  isInService: boolean;
  /** Its depreciation is typed for the year, so what was taken before isn't known. */
  isPastNotKnown: boolean;
  /** Trees or vines whose allowance in the year planted has to be entered. */
  isPlantAllowanceNeeded: boolean;
  /** An adjusted basis was entered without saying what in it isn't depreciation. */
  isEarlierBasisChangeUnknown: boolean;
  /** The business and investment part of the cost, before every change. */
  unadjustedBusinessBasis: number;
  section179TakenBefore: number;
  specialAllowanceTakenBefore: number;
  otherDepreciationTakenBefore: number;
  /** Changes other than depreciation: casualties, insurance, repairs added to the basis. Minus for a decrease. */
  basisChangesBefore: number;
  adjustedBasisBeforeYear: number;
  basisChangeThisYear: number;
  /** Empty while the asset is still owned. */
  dateDisposedThisYear: string;
  conventionForAsset: DepreciationConvention;
  /** Section 179 deduction and allowances to date taken off the basis for depreciation. */
  section179InBasis: number;
  allowanceInBasis: number;
  basisForDepreciation: number;
  depreciationOfYear: DepreciationOfAssetYear;
  /** Every deduction through this year, or through the day it was disposed of. */
  allDepreciationTaken: number;
  /** For Form 4797 line 21: the basis with every change except depreciation. */
  basisWithoutDepreciation: number;
  adjustedBasisAfterYear: number;
  /** Form 4797 line 26a (line 28a in 2026): special allowance and MACRS over straight line; 0 for 27.5 and 39 years. */
  additionalDepreciationTaken: number;
}

export const isAllowanceElectedWhenPlanted = (depreciableAssetRow: DepreciableAssetRow): boolean => rulesOfPropertyKind(depreciableAssetRow).specialAllowanceRule === 'whenPlantedOrInService' && !!depreciableAssetRow.electSpecialAllowanceWhenPlanted;

/** The allowance of an earlier year in which trees or vines were planted; undefined when the filer has to enter it. */
function allowanceTakenWhenPlanted(depreciableAssetRow: DepreciableAssetRow, unadjustedBusinessBasis: number): number | undefined {
  if (isAmountEntered(depreciableAssetRow.priorSpecialAllowance)) return amount(depreciableAssetRow.priorSpecialAllowance);
  const yearPlantWasPlanted = yearOfDate(depreciableAssetRow.dateAcquired);
  return yearPlantWasPlanted >= 2024 ? r2(unadjustedBusinessBasis * specialAllowanceRate(yearPlantWasPlanted as TaxYear, depreciableAssetRow.dateAcquired || '', !!depreciableAssetRow.electFortyPercentSpecialAllowance)) : undefined;
}

/** Section 1250 property: a building, a land improvement or a railroad grading without a section 179 deduction. */
export const isDepreciableRealProperty = (depreciableAssetRow: DepreciableAssetRow): boolean => ['15', '20', '27.5', '31.5', '39', '50'].includes(propertyClassOfAsset(depreciableAssetRow)) && amount(depreciableAssetRow.priorSection179) === 0;

/** `assetEventsOfYear` is the same for every form; `deductionsOfNewAsset` is only for an asset placed in service this year. */
export function assetHistoryInYear(depreciableAssetRow: DepreciableAssetRow, taxReturnYear: number, assetEventsOfYear: AssetEventsOfYear = NO_ASSET_EVENTS, deductionsOfNewAsset?: DeductionsOfNewAsset): DepreciableAssetHistory {
  const { shortTaxYear } = assetEventsOfYear;
  const keyOfAsset = String(depreciableAssetRow.id);
  const dateAssetPlaced = depreciableAssetRow.datePlacedInService || '';
  const isPastNotKnown = isDepreciationTypedForAsset(depreciableAssetRow);
  const isInService = !isPastNotKnown && !!dateAssetPlaced && yearOfDate(dateAssetPlaced) <= taxReturnYear;
  const isPlacedInEarlierYear = isInService && yearOfDate(dateAssetPlaced) < taxReturnYear;
  const isNotMostlyBusiness = isListedAndNotMostlyBusiness(depreciableAssetRow);
  const shareOfBusinessUse = percentsOfUse(depreciableAssetRow).ofBusinessOrIncome / 100;
  const unadjustedBusinessBasis = isPastNotKnown ? 0 : r2(amount(depreciableAssetRow.cost) * shareOfBusinessUse);

  // Used 50% or less in a business, listed property is depreciated as if there had been no section 179 deduction or
  // allowance: what they were too much is income of the year the use fell (Pub. 946 chapter 5).
  const section179TakenBefore = isPlacedInEarlierYear && !isNotMostlyBusiness ? Math.min(unadjustedBusinessBasis, amount(depreciableAssetRow.priorSection179)) : 0;
  const isPlantedInEarlierYear = isAllowanceElectedWhenPlanted(depreciableAssetRow) && yearOfDate(depreciableAssetRow.dateAcquired) < taxReturnYear;
  const allowanceOfYearPlanted = isPlantedInEarlierYear ? allowanceTakenWhenPlanted(depreciableAssetRow, unadjustedBusinessBasis) : undefined;
  const isPlantAllowanceNeeded = isPlantedInEarlierYear && allowanceOfYearPlanted === undefined;
  const allowanceOfEarlierYears = isPlantedInEarlierYear ? allowanceOfYearPlanted || 0 : isPlacedInEarlierYear && !isNotMostlyBusiness ? amount(depreciableAssetRow.priorSpecialAllowance) : 0;
  const specialAllowanceTakenBefore = Math.min(r2(unadjustedBusinessBasis - section179TakenBefore), allowanceOfEarlierYears);
  const basisLeftAfterAllowances = r2(unadjustedBusinessBasis - section179TakenBefore - specialAllowanceTakenBefore);
  const conventionForAsset = deductionsOfNewAsset?.conventionForAsset || conventionOfEarlierAsset(depreciableAssetRow);

  let otherDepreciationTakenBefore = 0;
  let basisChangesBefore = 0;
  let adjustedBasisBeforeYear = basisLeftAfterAllowances;
  const isAdjustedBasisEntered = isPlacedInEarlierYear && isAmountEntered(depreciableAssetRow.adjustedBasisAtStart);
  if (isAdjustedBasisEntered) {
    adjustedBasisBeforeYear = amount(depreciableAssetRow.adjustedBasisAtStart);
    // What isn't a change in basis was depreciation. The basis left can't be more than the cost and the changes.
    basisChangesBefore = Math.max(Number(depreciableAssetRow.basisChangesBeforeThisYear) || 0, r2(adjustedBasisBeforeYear - basisLeftAfterAllowances));
    otherDepreciationTakenBefore = r2(basisLeftAfterAllowances + basisChangesBefore - adjustedBasisBeforeYear);
  } else if (isPlacedInEarlierYear && isPassengerAutomobile(depreciableAssetRow) && isAmountEntered(depreciableAssetRow.unrecoveredBasisAtStart) && isPastRecoveryPeriod(depreciableAssetRow, taxReturnYear)) {
    otherDepreciationTakenBefore = Math.min(basisLeftAfterAllowances, r2(Math.max(0, (amount(depreciableAssetRow.cost) - amount(depreciableAssetRow.unrecoveredBasisAtStart)) * shareOfBusinessUse - section179TakenBefore - specialAllowanceTakenBefore)));
    adjustedBasisBeforeYear = r2(basisLeftAfterAllowances - otherDepreciationTakenBefore);
  } else if (isPlacedInEarlierYear) {
    const takesSpecialAllowanceBefore = specialAllowanceTakenBefore > 0 || waitsForEndOfRecoveryPeriod(depreciableAssetRow);
    for (let yearBeforeThis = yearOfDate(dateAssetPlaced); yearBeforeThis < taxReturnYear; yearBeforeThis++) {
      const { depreciationThisYear } = assetDepreciationForYear(depreciableAssetRow, yearBeforeThis, {
        conventionForAsset, basisForDepreciation: basisLeftAfterAllowances, adjustedBasisBeforeYear, takenAtOnceThisYear: yearBeforeThis === yearOfDate(dateAssetPlaced) ? section179TakenBefore + specialAllowanceTakenBefore : 0, takesSpecialAllowance: takesSpecialAllowanceBefore,
      });
      adjustedBasisBeforeYear = r2(Math.max(0, adjustedBasisBeforeYear - depreciationThisYear));
    }
    otherDepreciationTakenBefore = r2(basisLeftAfterAllowances - adjustedBasisBeforeYear);
  }

  const basisChangeEntered = isPastNotKnown ? 0 : r2((Number(depreciableAssetRow.basisChangeThisYear) || 0) + (assetEventsOfYear.basisChangeByAsset[keyOfAsset] || 0));
  const basisChangeThisYear = Math.max(basisChangeEntered, -adjustedBasisBeforeYear);
  const dateAssetDisposed = assetEventsOfYear.dateDisposedByAsset[keyOfAsset] || '';
  const dateDisposedThisYear = yearOfDate(dateAssetDisposed) === taxReturnYear ? dateAssetDisposed : '';

  const section179InBasis = r2(section179TakenBefore + (deductionsOfNewAsset?.section179InBasis || 0));
  const allowanceInBasis = r2(specialAllowanceTakenBefore + (deductionsOfNewAsset?.specialAllowance || 0));
  const basisForDepreciation = r2(Math.max(0, unadjustedBusinessBasis - section179InBasis - allowanceInBasis));
  // Nothing in the year an asset is both placed in service and disposed of.
  const isDepreciatedThisYear = isInService && !isPlantAllowanceNeeded && (isPlacedInEarlierYear || !dateDisposedThisYear) && (isComputerSoftware(depreciableAssetRow) || depreciationMethodOfAsset(depreciableAssetRow, isNotMostlyBusiness).yearsOfRecoveryPeriod > 0);
  const depreciationOfYear = !isDepreciatedThisYear ? NO_DEPRECIATION_THIS_YEAR : assetDepreciationForYear(depreciableAssetRow, taxReturnYear, {
    conventionForAsset, basisForDepreciation, adjustedBasisBeforeYear: isPlacedInEarlierYear ? adjustedBasisBeforeYear : basisForDepreciation, shortTaxYear, basisChangeInYear: basisChangeThisYear, dateAssetSold: dateDisposedThisYear || undefined,
    takenAtOnceThisYear: (deductionsOfNewAsset?.section179Deducted || 0) + (deductionsOfNewAsset?.specialAllowance || 0), takesSpecialAllowance: !!deductionsOfNewAsset?.takesSpecialAllowance || (isPlacedInEarlierYear && specialAllowanceTakenBefore > 0),
  });
  const basisWithoutDepreciation = r2(unadjustedBusinessBasis + basisChangesBefore + basisChangeThisYear);
  const macrsDepreciationTaken = r2(otherDepreciationTakenBefore + depreciationOfYear.depreciationThisYear);
  const allDepreciationTaken = Math.min(basisWithoutDepreciation, r2(section179InBasis + allowanceInBasis + macrsDepreciationTaken));

  let additionalDepreciationTaken = 0;
  if (isPlacedInEarlierYear && !(usesMidMonthConvention(depreciableAssetRow) && allowanceInBasis === 0)) {
    const yearsOfRecoveryPeriod = isComputerSoftware(depreciableAssetRow) ? SOFTWARE_AMORTIZATION_MONTHS / 12 : depreciationMethodOfAsset(depreciableAssetRow, isNotMostlyBusiness).yearsOfRecoveryPeriod;
    const endOfUse = dateDisposedThisYear ? taxReturnYear + conventionPointInYear(conventionForAsset, dateDisposedThisYear, shortTaxYear) : taxReturnYear + 1;
    const shareByStraightLine = yearsOfRecoveryPeriod <= 0 ? 0 : Math.min(1, (endOfUse - yearOfDate(dateAssetPlaced) - conventionPointInYear(conventionForAsset, dateAssetPlaced)) / yearsOfRecoveryPeriod);
    additionalDepreciationTaken = r2(Math.max(0, allowanceInBasis + macrsDepreciationTaken - Math.max(0, basisWithoutDepreciation - section179InBasis) * shareByStraightLine));
  }
  return {
    isInService, isPastNotKnown, isPlantAllowanceNeeded, isEarlierBasisChangeUnknown: isAdjustedBasisEntered && !isAmountEntered(depreciableAssetRow.basisChangesBeforeThisYear),
    unadjustedBusinessBasis, section179TakenBefore, specialAllowanceTakenBefore, otherDepreciationTakenBefore, basisChangesBefore, adjustedBasisBeforeYear, basisChangeThisYear, dateDisposedThisYear, conventionForAsset,
    section179InBasis, allowanceInBasis, basisForDepreciation, depreciationOfYear, allDepreciationTaken, basisWithoutDepreciation, adjustedBasisAfterYear: r2(basisWithoutDepreciation - allDepreciationTaken), additionalDepreciationTaken,
  };
}
