/**
 * Form 8829, Expenses for Business Use of Your Home: the actual expenses of one person's businesses in one home. Part I is
 * figured in src/homes-used-for-business.ts; here are Part II (the gross income limit in three tiers), Part III
 * (depreciation of the home) and Part IV (carryover to next year).
 *
 * Sources, read 2026-12-23 and 2026-12-30: Form 8829 and its instructions (2024, 2025, 2026; the lines are the same each
 * year): columns (a) direct and (b) indirect, lines 10 and 11 only when itemizing (with the standard deduction the
 * mortgage interest and real estate taxes go on lines 16 and 17), the Line 11 Worksheet, the part of the interest over the
 * limits on line 16, no mortgage interest in column (a), lines 25 and 31 carryovers, lines 37-42 and the line 41 table. Pub. 587 (2024, 2025) gives the worked
 * examples used as cases, and the rule that a daycare's direct expenses for rooms the family also uses count only for the
 * time of business use (Daycare Facility, Example 1). Casualty losses (lines 9, 29 and 35) are not figured.
 */
import { dollarsAndCents } from './amount-text.js';
import { assetHistoryInYear, NO_ASSET_EVENTS } from './depreciable-asset-history.js';
import { amountNotBelowZero, isAmountEntered, roundToWholeCents as r2 } from './entered-amounts.js';
import { BusinessTaxesDivided, divideBusinessTaxes, HomeCostsOfYear, TaxLimitForHome } from './home-interest-and-taxes.js';
import { businessPercentLinesOfHome, homeAsDepreciableAsset, nameOfHome, periodOfBusinessUse } from './homes-used-for-business.js';
import { arePremiumsTreatedAsInterest } from './itemized.js';
import type { HomeUsedForBusinessRow, TaxYear } from './types.js';

const amountInCents = (enteredDollarAmount: unknown) => r2(amountNotBelowZero(enteredDollarAmount));

export interface Form8829Input {
  taxReturnYear: TaxYear;
  rowOfTheHome: HomeUsedForBusinessRow;
  /** The businesses of one person in this home. */
  businessIdsOfPerson: number[];
  /** Line 8 (src/businesses-in-homes.ts). */
  incomeFromHome: number;
  /** The loans linked to this home; the amounts typed with the home are added here. */
  costsOfLinkedLoansOfHome: HomeCostsOfYear;
  isReturnItemizing: boolean;
  isMarriedFilingSeparately: boolean;
  taxLimitForHome: TaxLimitForHome;
  /** The part of the premiums that Schedule A would allow (2026). */
  premiumShareAllowed: number;
  /** The person's part of the direct expenses, when both spouses have a business in the home. */
  shareOfDirectExpenses: number;
  depreciationOfImprovements: number;
  operatingExpenseCarryover: number;
  depreciationCarryover: number;
}

export interface Form8829Result {
  lines: Record<string, number>;
  /** The Line 11 Worksheet, when the state and local taxes are over $10,000. */
  line11Worksheet?: Record<string, number>;
  /** The part of the state and local tax limit on line 11. */
  stateAndLocalTaxLimitUsed: number;
  notes: string[];
}

/** The total of state and local taxes up to which line 11 needs no worksheet: $10,000, or $5,000 on a separate return. */
const TAXES_WITHOUT_WORKSHEET = 10000;

/** Depreciation of the home itself, lines 37 to 41 and its part of line 42. */
function depreciationOfHome(linesOfForm8829: Record<string, number>, { rowOfTheHome, taxReturnYear }: Form8829Input, notes: string[]): number {
  linesOfForm8829['37'] = amountInCents(rowOfTheHome.homeBasis);
  linesOfForm8829['38'] = Math.min(linesOfForm8829['37'], amountInCents(rowOfTheHome.landValue));
  linesOfForm8829['39'] = r2(linesOfForm8829['37'] - linesOfForm8829['38']);
  linesOfForm8829['40'] = r2(linesOfForm8829['39'] * linesOfForm8829['7'] / 100);
  linesOfForm8829['41'] = 0;
  if (linesOfForm8829['40'] <= 0) return 0;
  const dateFirstUsed = rowOfTheHome.dateFirstUsedForBusiness || '';
  const homeAsAnAsset = homeAsDepreciableAsset(rowOfTheHome, linesOfForm8829['7'], taxReturnYear);
  if (!homeAsAnAsset) {
    linesOfForm8829['41'] = Math.min(100, amountNotBelowZero(rowOfTheHome.percentWhenFirstUsedBefore1987));
    if (!isAmountEntered(rowOfTheHome.percentWhenFirstUsedBefore1987)) notes.push(`Form 8829 line 41: ${nameOfHome(rowOfTheHome)} was first used for business before 1987, so its percentage is in Pub. 534. Enter it with the home; no depreciation is taken without it (none is left when the home was depreciated over 15, 18 or 19 years).`);
    return r2(linesOfForm8829['40'] * linesOfForm8829['41'] / 100);
  }
  if (Number(dateFirstUsed.slice(0, 4)) > taxReturnYear) {
    notes.push('Form 8829 line 41: the date first used for business is after this year; no depreciation is taken.');
    return 0;
  }
  if (!dateFirstUsed) notes.push('Form 8829 line 41: enter the date the home was first used for business. Until then it is taken as first used in an earlier year, after May 12, 1993.');
  const { lastDayOfUse } = periodOfBusinessUse(rowOfTheHome, taxReturnYear);
  const isUseEndedInYear = lastDayOfUse < `${taxReturnYear}-12-31`;
  const { depreciationOfYear } = assetHistoryInYear(homeAsAnAsset, taxReturnYear, { ...NO_ASSET_EVENTS, dateDisposedByAsset: isUseEndedInYear ? { [homeAsAnAsset.id]: lastDayOfUse } : {} });
  const { figuredMethodYear, depreciationThisYear } = depreciationOfYear;
  if (figuredMethodYear.isTableMissing) notes.push(`Form 8829 line 41: the percentage table for ${nameOfHome(rowOfTheHome)} is still loading, so its depreciation is not figured yet.`);
  linesOfForm8829['41'] = figuredMethodYear.percentFromTable || 0;
  const isStartedAndEndedInYear = isUseEndedInYear && dateFirstUsed.startsWith(String(taxReturnYear));
  if (isStartedAndEndedInYear) linesOfForm8829['41'] = 0;
  if (figuredMethodYear.partOfYearInService !== undefined && !isStartedAndEndedInYear) linesOfForm8829.partOfYearBeforeUseEnded = Math.round(figuredMethodYear.partOfYearInService * 1e6) / 1e6;
  if (isStartedAndEndedInYear) notes.push(`Form 8829 line 41: ${nameOfHome(rowOfTheHome)} started and stopped being used for business in the same year, so it has no depreciation (Pub. 946).`);
  else if (dateFirstUsed.startsWith(String(taxReturnYear))) notes.push(`Form 4562 line 19: ${nameOfHome(rowOfTheHome)} was first used for business this year, so enter ${dollarsAndCents(linesOfForm8829['40'])} in column (c) and ${dollarsAndCents(depreciationThisYear)} in column (g), and attach Form 4562. Don't add it to Schedule C line 13.`);
  return depreciationThisYear;
}

/** A daycare's direct expenses are for rooms the family uses too, unless the filer says otherwise. */
export const timeShareOfDirectExpenses = (rowOfTheHome: HomeUsedForBusinessRow, shareOfTimeForDaycare: number): number =>
  (rowOfTheHome.daycareRoomsUse === 'sharedWithFamily' && !rowOfTheHome.areDirectExpensesForUnsharedRooms ? shareOfTimeForDaycare : 1);

export function computeForm8829(factsOfForm8829: Form8829Input): Form8829Result {
  const { taxReturnYear, rowOfTheHome, isReturnItemizing, costsOfLinkedLoansOfHome, taxLimitForHome, premiumShareAllowed, shareOfDirectExpenses } = factsOfForm8829;
  const notes: string[] = [];
  const linesOfForm8829 = businessPercentLinesOfHome(rowOfTheHome, factsOfForm8829.businessIdsOfPerson, taxReturnYear);
  const businessPercentShare = linesOfForm8829['7'] / 100;
  const { shareOfWholeYearAmounts, shareOfTypedAmounts, daysOfBusinessUse, daysHomeOwned } = periodOfBusinessUse(rowOfTheHome, taxReturnYear);
  const timeShareOfDirect = linesOfForm8829['6'] === undefined ? 1 : timeShareOfDirectExpenses(rowOfTheHome, linesOfForm8829['6']);
  const shareOfDirectCounted = Math.round(shareOfDirectExpenses * timeShareOfDirect * 1e6) / 1e6;
  const directAmountThatCounts = (enteredDollarAmount: unknown) => r2(amountNotBelowZero(enteredDollarAmount) * shareOfDirectCounted);
  if (shareOfDirectCounted !== 1) linesOfForm8829.shareOfDirectCounted = shareOfDirectCounted;
  const forPeriodOfUse = (wholeYearAmount: number) => r2(wholeYearAmount * shareOfWholeYearAmounts);
  if (shareOfWholeYearAmounts < 1 || linesOfForm8829['5'] !== undefined) Object.assign(linesOfForm8829, { daysOfBusinessUse, daysHomeOwned });
  linesOfForm8829['8'] = r2(Math.max(0, factsOfForm8829.incomeFromHome));

  // Premiums count as mortgage interest only from 2026 (Instructions for Form 8829, 2026); the earlier ones don't name them.
  const premiumsOfYear = arePremiumsTreatedAsInterest(taxReturnYear) ? costsOfLinkedLoansOfHome.mortgageInsurancePremiums : 0;
  if (premiumsOfYear < costsOfLinkedLoansOfHome.mortgageInsurancePremiums) notes.push(`Form 8829: the mortgage insurance premiums of ${nameOfHome(rowOfTheHome)} are not counted; they are treated as mortgage interest only from 2026.`);
  const premiumsWithinLimit = premiumsOfYear * premiumShareAllowed;
  // Interest and taxes of a linked loan are always for the whole year; those typed with the home may be for these days only.
  const areTypedForPeriod = shareOfTypedAmounts !== shareOfWholeYearAmounts;
  const interestTypedWithHome = amountInCents(rowOfTheHome.mortgageInterestIndirect);
  const typedInterestOverLimits = amountInCents(rowOfTheHome.excessMortgageInterestIndirect);
  const taxesTypedWithHome = amountInCents(rowOfTheHome.realEstateTaxesIndirect);
  const interestOfYearWithinLimits = r2((areTypedForPeriod ? 0 : interestTypedWithHome) + costsOfLinkedLoansOfHome.interestWithinLimits + premiumsWithinLimit);
  const interestOfYearOverLimits = r2((areTypedForPeriod ? 0 : typedInterestOverLimits) + costsOfLinkedLoansOfHome.interestOverLimits + premiumsOfYear - premiumsWithinLimit);
  const taxesOfYear = r2((areTypedForPeriod ? 0 : taxesTypedWithHome) + costsOfLinkedLoansOfHome.realEstateTaxes);
  const interestWithinLimits = r2(forPeriodOfUse(interestOfYearWithinLimits) + (areTypedForPeriod ? interestTypedWithHome : 0));
  const interestOverLimits = r2(forPeriodOfUse(interestOfYearOverLimits) + (areTypedForPeriod ? typedInterestOverLimits : 0));
  const indirectRealEstateTaxes = r2(forPeriodOfUse(taxesOfYear) + (areTypedForPeriod ? taxesTypedWithHome : 0));
  const directRealEstateTaxes = directAmountThatCounts(rowOfTheHome.realEstateTaxesDirect);
  const businessPartOfTaxes = r2(directRealEstateTaxes + indirectRealEstateTaxes * businessPercentShare);

  let line11Worksheet: Record<string, number> | undefined;
  let taxesOnLine11 = { taxesWithinLimit: 0, taxesOverLimit: 0 } as Pick<BusinessTaxesDivided, 'taxesWithinLimit' | 'taxesOverLimit'>;
  let isWorksheetNeeded = false;
  if (isReturnItemizing && businessPartOfTaxes > 0) {
    const taxesDividedByLimit = divideBusinessTaxes(businessPartOfTaxes, taxLimitForHome, taxReturnYear !== 2024);
    taxesOnLine11 = taxesDividedByLimit;
    // "Not more than $10,000": the limit is never below that, so the test only decides how line 11 is filled in.
    isWorksheetNeeded = taxesDividedByLimit.taxesOverLimit > 0 || taxesDividedByLimit.taxLimitWorksheet['5'] > TAXES_WITHOUT_WORKSHEET / (factsOfForm8829.isMarriedFilingSeparately ? 2 : 1);
    if (isWorksheetNeeded) line11Worksheet = { taxesOnHome: indirectRealEstateTaxes, businessPercentOfHome: linesOfForm8829['7'], directTaxesOnHome: directRealEstateTaxes, ...taxesDividedByLimit.taxLimitWorksheet };
  }
  const isWithoutWorksheet = isReturnItemizing && !isWorksheetNeeded;
  // The whole-year amounts behind lines 10, 11, 16 and 17, for the shown working: each line has its own.
  Object.assign(linesOfForm8829, isReturnItemizing ? { interestOfYearWithinLimits, interestOfYearOverLimits, ...(isWithoutWorksheet ? { taxesOfYearForLine11: taxesOfYear } : {}) }
    : { interestOfYear: r2(interestOfYearWithinLimits + interestOfYearOverLimits), taxesOfYearForLine17: taxesOfYear });
  if (areTypedForPeriod) Object.assign(linesOfForm8829, { interestTypedForPeriod: isReturnItemizing ? interestTypedWithHome : r2(interestTypedWithHome + typedInterestOverLimits), ...(isReturnItemizing ? { interestOverLimitsTypedForPeriod: typedInterestOverLimits } : {}), taxesTypedForPeriod: taxesTypedWithHome });
  // Lines 9, 29 and 35: casualty losses are not figured. Interest is never in column (a) (instructions, line 10).
  linesOfForm8829['10a'] = 0;
  linesOfForm8829['10b'] = isReturnItemizing ? interestWithinLimits : 0;
  linesOfForm8829['11a'] = isWithoutWorksheet ? directRealEstateTaxes : taxesOnLine11.taxesWithinLimit;
  linesOfForm8829['11b'] = isWithoutWorksheet ? indirectRealEstateTaxes : 0;
  linesOfForm8829['12a'] = r2(linesOfForm8829['10a'] + linesOfForm8829['11a']);
  linesOfForm8829['12b'] = r2(linesOfForm8829['10b'] + linesOfForm8829['11b']);
  linesOfForm8829['13'] = r2(linesOfForm8829['12b'] * businessPercentShare);
  linesOfForm8829['14'] = r2(linesOfForm8829['12a'] + linesOfForm8829['13']);
  linesOfForm8829['15'] = r2(Math.max(0, linesOfForm8829['8'] - linesOfForm8829['14']));
  linesOfForm8829['16a'] = 0;
  linesOfForm8829['16b'] = isReturnItemizing ? interestOverLimits : r2(interestWithinLimits + interestOverLimits);
  linesOfForm8829['17a'] = isReturnItemizing ? taxesOnLine11.taxesOverLimit : directRealEstateTaxes;
  linesOfForm8829['17b'] = isReturnItemizing ? 0 : indirectRealEstateTaxes;
  linesOfForm8829['18a'] = directAmountThatCounts(rowOfTheHome.insuranceDirect); linesOfForm8829['18b'] = amountInCents(rowOfTheHome.insuranceIndirect);
  linesOfForm8829['19a'] = directAmountThatCounts(rowOfTheHome.rentDirect); linesOfForm8829['19b'] = amountInCents(rowOfTheHome.rentIndirect);
  linesOfForm8829['20a'] = directAmountThatCounts(rowOfTheHome.repairsDirect); linesOfForm8829['20b'] = amountInCents(rowOfTheHome.repairsIndirect);
  linesOfForm8829['21a'] = directAmountThatCounts(rowOfTheHome.utilitiesDirect); linesOfForm8829['21b'] = amountInCents(rowOfTheHome.utilitiesIndirect);
  linesOfForm8829['22a'] = directAmountThatCounts(rowOfTheHome.otherExpensesDirect); linesOfForm8829['22b'] = amountInCents(rowOfTheHome.otherExpensesIndirect);
  const totalOfColumn = (letterOfTheColumn: string) => r2(['16', '17', '18', '19', '20', '21', '22'].reduce((totalSoFar, numberOfTheLine) => totalSoFar + linesOfForm8829[numberOfTheLine + letterOfTheColumn], 0));
  linesOfForm8829['23a'] = totalOfColumn('a');
  linesOfForm8829['23b'] = totalOfColumn('b');
  if (shareOfDirectCounted !== 1) linesOfForm8829.otherDirectExpensesEntered = r2(['insurance', 'rent', 'repairs', 'utilities', 'otherExpenses'].reduce((totalSoFar, nameOfExpense) => totalSoFar + amountNotBelowZero(rowOfTheHome[`${nameOfExpense}Direct` as keyof HomeUsedForBusinessRow]), 0));
  linesOfForm8829['24'] = r2(linesOfForm8829['23b'] * businessPercentShare);
  linesOfForm8829['25'] = r2(factsOfForm8829.operatingExpenseCarryover);
  linesOfForm8829['26'] = r2(linesOfForm8829['23a'] + linesOfForm8829['24'] + linesOfForm8829['25']);
  linesOfForm8829['27'] = Math.min(linesOfForm8829['15'], linesOfForm8829['26']);
  linesOfForm8829['28'] = r2(linesOfForm8829['15'] - linesOfForm8829['27']);
  const depreciationOfHomeItself = depreciationOfHome(linesOfForm8829, factsOfForm8829, notes);
  linesOfForm8829.depreciationOfHomeItself = depreciationOfHomeItself;
  if (factsOfForm8829.depreciationOfImprovements > 0) Object.assign(linesOfForm8829, { depreciationOfImprovements: factsOfForm8829.depreciationOfImprovements });
  linesOfForm8829['42'] = r2(depreciationOfHomeItself + factsOfForm8829.depreciationOfImprovements);
  linesOfForm8829['29'] = 0;
  linesOfForm8829['30'] = linesOfForm8829['42'];
  linesOfForm8829['31'] = r2(factsOfForm8829.depreciationCarryover);
  linesOfForm8829['32'] = r2(linesOfForm8829['29'] + linesOfForm8829['30'] + linesOfForm8829['31']);
  linesOfForm8829['33'] = Math.min(linesOfForm8829['28'], linesOfForm8829['32']);
  linesOfForm8829['34'] = r2(linesOfForm8829['14'] + linesOfForm8829['27'] + linesOfForm8829['33']);
  linesOfForm8829['35'] = 0;
  linesOfForm8829['36'] = r2(linesOfForm8829['34'] - linesOfForm8829['35']);
  linesOfForm8829['43'] = r2(Math.max(0, linesOfForm8829['26'] - linesOfForm8829['27']));
  linesOfForm8829['44'] = r2(Math.max(0, linesOfForm8829['32'] - linesOfForm8829['33']));
  if (linesOfForm8829['43'] > 0 || linesOfForm8829['44'] > 0) {
    notes.push(`Form 8829: the gross income limit carries ${dollarsAndCents(linesOfForm8829['43'])} of operating expenses (line 43) and ${dollarsAndCents(linesOfForm8829['44'])} of depreciation (line 44) to next year.`);
  }
  if (linesOfForm8829['6'] === 0) notes.push(`Form 8829 line 4: enter the hours ${nameOfHome(rowOfTheHome)} was used for daycare this year. Without them, the rooms the family also uses count for nothing.`);
  return { lines: linesOfForm8829, ...(line11Worksheet ? { line11Worksheet } : {}), stateAndLocalTaxLimitUsed: taxesOnLine11.taxesWithinLimit, notes };
}
