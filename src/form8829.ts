/**
 * Form 8829, Expenses for Business Use of Your Home: the actual expenses of one person's businesses in one home. Part I is
 * figured in src/homes-used-for-business.ts; here are Part II (the gross income limit in three tiers), Part III
 * (depreciation of the home) and Part IV (carryover to next year).
 *
 * Sources, read 2026-12-23 and 2026-12-30: Form 8829 and its instructions (2024, 2025, 2026; the lines are the same each
 * year): columns (a) direct and (b) indirect, lines 10 and 11 only when itemizing (with the standard deduction the
 * mortgage interest and real estate taxes go on lines 16 and 17), the Line 11 Worksheet, the part of the interest over the
 * limits on line 16, lines 25 and 31 carryovers, lines 37-42 and the line 41 table. Pub. 587 (2024, 2025) gives the worked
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
  homeRow: HomeUsedForBusinessRow;
  /** The businesses of one person in this home. */
  businessIdsOfPerson: number[];
  /** Line 8 (src/businesses-in-homes.ts). */
  incomeFromHome: number;
  /** The loans linked to this home; the amounts typed with the home are added here. */
  costsOfLinkedLoansOfHome: HomeCostsOfYear;
  itemizesDeductions: boolean;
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
function depreciationOfHome(formLines: Record<string, number>, { homeRow, taxReturnYear }: Form8829Input, notes: string[]): number {
  formLines['37'] = amountInCents(homeRow.homeBasis);
  formLines['38'] = Math.min(formLines['37'], amountInCents(homeRow.landValue));
  formLines['39'] = r2(formLines['37'] - formLines['38']);
  formLines['40'] = r2(formLines['39'] * formLines['7'] / 100);
  formLines['41'] = 0;
  if (formLines['40'] <= 0) return 0;
  const dateFirstUsed = homeRow.dateFirstUsedForBusiness || '';
  const homeAsset = homeAsDepreciableAsset(homeRow, formLines['7'], taxReturnYear);
  if (!homeAsset) {
    formLines['41'] = Math.min(100, amountNotBelowZero(homeRow.percentWhenFirstUsedBefore1987));
    if (!isAmountEntered(homeRow.percentWhenFirstUsedBefore1987)) notes.push(`Form 8829 line 41: ${nameOfHome(homeRow)} was first used for business before 1987, so its percentage is in Pub. 534. Enter it with the home; no depreciation is taken without it (none is left when the home was depreciated over 15, 18 or 19 years).`);
    return r2(formLines['40'] * formLines['41'] / 100);
  }
  if (Number(dateFirstUsed.slice(0, 4)) > taxReturnYear) {
    notes.push('Form 8829 line 41: the date first used for business is after this year; no depreciation is taken.');
    return 0;
  }
  if (!dateFirstUsed) notes.push('Form 8829 line 41: enter the date the home was first used for business. Until then it is taken as first used in an earlier year, after May 12, 1993.');
  const { lastDayOfUse } = periodOfBusinessUse(homeRow, taxReturnYear);
  const isUseEndedInYear = lastDayOfUse < `${taxReturnYear}-12-31`;
  const { depreciationOfYear } = assetHistoryInYear(homeAsset, taxReturnYear, { ...NO_ASSET_EVENTS, dateDisposedByAsset: isUseEndedInYear ? { [homeAsset.id]: lastDayOfUse } : {} });
  const { figuredMethodYear, depreciationThisYear } = depreciationOfYear;
  if (figuredMethodYear.isTableMissing) notes.push(`Form 8829 line 41: the percentage table for ${nameOfHome(homeRow)} is still loading, so its depreciation is not figured yet.`);
  formLines['41'] = figuredMethodYear.percentFromTable || 0;
  const isStartedAndEndedInYear = isUseEndedInYear && dateFirstUsed.startsWith(String(taxReturnYear));
  if (isStartedAndEndedInYear) formLines['41'] = 0;
  if (figuredMethodYear.partOfYearInService !== undefined && !isStartedAndEndedInYear) formLines.partOfYearBeforeUseEnded = Math.round(figuredMethodYear.partOfYearInService * 1e6) / 1e6;
  if (isStartedAndEndedInYear) notes.push(`Form 8829 line 41: ${nameOfHome(homeRow)} started and stopped being used for business in the same year, so it has no depreciation (Pub. 946).`);
  else if (dateFirstUsed.startsWith(String(taxReturnYear))) notes.push(`Form 4562 line 19: ${nameOfHome(homeRow)} was first used for business this year, so enter ${dollarsAndCents(formLines['40'])} in column (c) and ${dollarsAndCents(depreciationThisYear)} in column (g), and attach Form 4562. Don't add it to Schedule C line 13.`);
  return depreciationThisYear;
}

/** A daycare's direct expenses are for rooms the family uses too, unless the filer says otherwise. */
export const timeShareOfDirectExpenses = (homeRow: HomeUsedForBusinessRow, shareOfTimeForDaycare: number): number =>
  (homeRow.daycareRoomsUse === 'sharedWithFamily' && !homeRow.areDirectExpensesForUnsharedRooms ? shareOfTimeForDaycare : 1);

export function computeForm8829(form8829Input: Form8829Input): Form8829Result {
  const { taxReturnYear, homeRow, itemizesDeductions, costsOfLinkedLoansOfHome, taxLimitForHome, premiumShareAllowed, shareOfDirectExpenses } = form8829Input;
  const notes: string[] = [];
  const formLines = businessPercentLinesOfHome(homeRow, form8829Input.businessIdsOfPerson, taxReturnYear);
  const businessPercentShare = formLines['7'] / 100;
  const { shareOfWholeYearAmounts, isWholeYear, daysOfBusinessUse, daysHomeOwned } = periodOfBusinessUse(homeRow, taxReturnYear);
  const timeShareOfDirect = formLines['6'] === undefined ? 1 : timeShareOfDirectExpenses(homeRow, formLines['6']);
  const shareOfDirectCounted = Math.round(shareOfDirectExpenses * timeShareOfDirect * 1e6) / 1e6;
  const directAmount = (enteredDollarAmount: unknown) => r2(amountNotBelowZero(enteredDollarAmount) * shareOfDirectCounted);
  if (shareOfDirectCounted !== 1) formLines.shareOfDirectCounted = shareOfDirectCounted;
  const forPeriodOfUse = (wholeYearAmount: number) => r2(wholeYearAmount * shareOfWholeYearAmounts);
  if (shareOfWholeYearAmounts < 1 || formLines['5'] !== undefined) Object.assign(formLines, { daysOfBusinessUse, daysHomeOwned });
  formLines['8'] = r2(Math.max(0, form8829Input.incomeFromHome));

  // Premiums count as mortgage interest only from 2026 (Instructions for Form 8829, 2026); the earlier ones don't name them.
  const premiumsOfYear = arePremiumsTreatedAsInterest(taxReturnYear) ? costsOfLinkedLoansOfHome.mortgageInsurancePremiums : 0;
  if (premiumsOfYear < costsOfLinkedLoansOfHome.mortgageInsurancePremiums) notes.push(`Form 8829: the mortgage insurance premiums of ${nameOfHome(homeRow)} are not counted; they are treated as mortgage interest only from 2026.`);
  const premiumsWithinLimit = premiumsOfYear * premiumShareAllowed;
  const interestOfYearWithinLimits = r2(amountNotBelowZero(homeRow.mortgageInterestIndirect) + costsOfLinkedLoansOfHome.interestWithinLimits + premiumsWithinLimit);
  const interestOfYearOverLimits = r2(amountNotBelowZero(homeRow.excessMortgageInterestIndirect) + costsOfLinkedLoansOfHome.interestOverLimits + premiumsOfYear - premiumsWithinLimit);
  const interestWithinLimits = forPeriodOfUse(interestOfYearWithinLimits);
  const interestOverLimits = forPeriodOfUse(interestOfYearOverLimits);
  const directInterest = directAmount(homeRow.mortgageInterestDirect);
  const taxesOfYear = r2(amountNotBelowZero(homeRow.realEstateTaxesIndirect) + costsOfLinkedLoansOfHome.realEstateTaxes);
  const indirectTaxes = forPeriodOfUse(taxesOfYear);
  const directTaxes = directAmount(homeRow.realEstateTaxesDirect);
  const businessPartOfTaxes = r2(directTaxes + indirectTaxes * businessPercentShare);

  let line11Worksheet: Record<string, number> | undefined;
  let taxesOnLine11 = { taxesWithinLimit: 0, taxesOverLimit: 0 } as Pick<BusinessTaxesDivided, 'taxesWithinLimit' | 'taxesOverLimit'>;
  let isWorksheetNeeded = false;
  if (itemizesDeductions && businessPartOfTaxes > 0) {
    const dividedTaxes = divideBusinessTaxes(businessPartOfTaxes, taxLimitForHome, taxReturnYear !== 2024);
    taxesOnLine11 = dividedTaxes;
    // "Not more than $10,000": the limit is never below that, so the test only decides how line 11 is filled in.
    isWorksheetNeeded = dividedTaxes.taxesOverLimit > 0 || dividedTaxes.taxLimitWorksheet['5'] > TAXES_WITHOUT_WORKSHEET / (form8829Input.isMarriedFilingSeparately ? 2 : 1);
    if (isWorksheetNeeded) line11Worksheet = { taxesOnHome: indirectTaxes, businessPercentOfHome: formLines['7'], directTaxesOnHome: directTaxes, ...dividedTaxes.taxLimitWorksheet };
  }
  const isWithoutWorksheet = itemizesDeductions && !isWorksheetNeeded;
  // The whole-year amounts behind lines 10, 11, 16 and 17, for the shown working: each line has its own.
  Object.assign(formLines, itemizesDeductions ? { interestOfYearWithinLimits, interestOfYearOverLimits, ...(isWithoutWorksheet ? { taxesOfYearForLine11: taxesOfYear } : {}) }
    : { interestOfYear: r2(interestOfYearWithinLimits + interestOfYearOverLimits), taxesOfYearForLine17: taxesOfYear });
  // Lines 9, 29 and 35: casualty losses are not figured.
  formLines['10a'] = itemizesDeductions ? directInterest : 0;
  formLines['10b'] = itemizesDeductions ? interestWithinLimits : 0;
  formLines['11a'] = isWithoutWorksheet ? directTaxes : taxesOnLine11.taxesWithinLimit;
  formLines['11b'] = isWithoutWorksheet ? indirectTaxes : 0;
  formLines['12a'] = r2(formLines['10a'] + formLines['11a']);
  formLines['12b'] = r2(formLines['10b'] + formLines['11b']);
  formLines['13'] = r2(formLines['12b'] * businessPercentShare);
  formLines['14'] = r2(formLines['12a'] + formLines['13']);
  formLines['15'] = r2(Math.max(0, formLines['8'] - formLines['14']));
  formLines['16a'] = itemizesDeductions ? 0 : directInterest;
  formLines['16b'] = itemizesDeductions ? interestOverLimits : r2(interestWithinLimits + interestOverLimits);
  formLines['17a'] = itemizesDeductions ? taxesOnLine11.taxesOverLimit : directTaxes;
  formLines['17b'] = itemizesDeductions ? 0 : indirectTaxes;
  formLines['18a'] = directAmount(homeRow.insuranceDirect); formLines['18b'] = amountInCents(homeRow.insuranceIndirect);
  formLines['19a'] = directAmount(homeRow.rentDirect); formLines['19b'] = amountInCents(homeRow.rentIndirect);
  formLines['20a'] = directAmount(homeRow.repairsDirect); formLines['20b'] = amountInCents(homeRow.repairsIndirect);
  formLines['21a'] = directAmount(homeRow.utilitiesDirect); formLines['21b'] = amountInCents(homeRow.utilitiesIndirect);
  formLines['22a'] = directAmount(homeRow.otherExpensesDirect); formLines['22b'] = amountInCents(homeRow.otherExpensesIndirect);
  const totalOfColumn = (columnLetter: string) => r2(['16', '17', '18', '19', '20', '21', '22'].reduce((totalSoFar, lineNumber) => totalSoFar + formLines[lineNumber + columnLetter], 0));
  formLines['23a'] = totalOfColumn('a');
  formLines['23b'] = totalOfColumn('b');
  if (shareOfDirectCounted !== 1) formLines.otherDirectExpensesEntered = r2(['insurance', 'rent', 'repairs', 'utilities', 'otherExpenses'].reduce((totalSoFar, nameOfExpense) => totalSoFar + amountNotBelowZero(homeRow[`${nameOfExpense}Direct` as keyof HomeUsedForBusinessRow]), 0));
  formLines['24'] = r2(formLines['23b'] * businessPercentShare);
  formLines['25'] = r2(form8829Input.operatingExpenseCarryover);
  formLines['26'] = r2(formLines['23a'] + formLines['24'] + formLines['25']);
  formLines['27'] = Math.min(formLines['15'], formLines['26']);
  formLines['28'] = r2(formLines['15'] - formLines['27']);
  const depreciationOfHomeItself = depreciationOfHome(formLines, form8829Input, notes);
  formLines.depreciationOfHomeItself = depreciationOfHomeItself;
  if (form8829Input.depreciationOfImprovements > 0) Object.assign(formLines, { depreciationOfImprovements: form8829Input.depreciationOfImprovements });
  formLines['42'] = r2(depreciationOfHomeItself + form8829Input.depreciationOfImprovements);
  formLines['29'] = 0;
  formLines['30'] = formLines['42'];
  formLines['31'] = r2(form8829Input.depreciationCarryover);
  formLines['32'] = r2(formLines['29'] + formLines['30'] + formLines['31']);
  formLines['33'] = Math.min(formLines['28'], formLines['32']);
  formLines['34'] = r2(formLines['14'] + formLines['27'] + formLines['33']);
  formLines['35'] = 0;
  formLines['36'] = r2(formLines['34'] - formLines['35']);
  formLines['43'] = r2(Math.max(0, formLines['26'] - formLines['27']));
  formLines['44'] = r2(Math.max(0, formLines['32'] - formLines['33']));
  if (formLines['43'] > 0 || formLines['44'] > 0) {
    notes.push(`Form 8829: the gross income limit carries ${dollarsAndCents(formLines['43'])} of operating expenses (line 43) and ${dollarsAndCents(formLines['44'])} of depreciation (line 44) to next year.`);
  }
  if (formLines['6'] === 0) notes.push(`Form 8829 line 4: enter the hours ${nameOfHome(homeRow)} was used for daycare this year. Without them, the rooms the family also uses count for nothing.`);
  if (!isWholeYear && homeRow.partOfYearInBusinessUse !== 'partOfYear' && interestWithinLimits + interestOverLimits + indirectTaxes > 0) {
    notes.push(`Form 8829 lines 10 and 11: ${nameOfHome(homeRow)} was first used for business this year. If its interest and taxes are for the whole year, choose "Only part of this year", so that only the days of business use count.`);
  }
  return { lines: formLines, ...(line11Worksheet ? { line11Worksheet } : {}), stateAndLocalTaxLimitUsed: taxesOnLine11.taxesWithinLimit, notes };
}
