/**
 * The homes in which Schedule C businesses are carried on: which part of a home, and which part of the year, is for
 * business. Form 8829 (src/form8829.ts) and the simplified method (src/home-simplified-method.ts) both read it here.
 *
 * Sources, read 2026-12-30: Instructions for Form 8829 (2024, 2025, 2026), lines 1 to 7 (a daycare whose rooms are also
 * used by the family: hours used over 8,760, or 8,784 in 2024; 24 times the days available when daycare started or
 * stopped in the year; rooms of both kinds: the percentages are added); Pub. 587 (2024, 2025) Daycare Facility, Examples
 * 1 to 3. Example 1 (50% times 3,000 of 8,760 hours is 17.12%) shows that the share of time is not rounded before line 7.
 */
import { amountNotBelowZero as amount, isAmountEntered, roundToWholeCents as r2 } from './entered-amounts.js';
import type { DepreciableAssetRow, HomeUsedForBusinessRow, OtherIncome, PersonRole, ScheduleCBusiness, TaxYear } from './types.js';

const MILLISECONDS_IN_DAY = 86400000;
const FIRST_DAY_OF_39_YEARS = '1993-05-13';
const isDateEntered = (dateFilerEntered: string | undefined): dateFilerEntered is string => /^\d{4}-\d{2}-\d{2}$/.test(dateFilerEntered || '');
const dayNumberOf = (dateFilerEntered: string) => Date.parse(`${dateFilerEntered}T00:00:00Z`) / MILLISECONDS_IN_DAY;
const daysFromTo = (firstDayCounted: string, lastDayCounted: string) => Math.max(0, dayNumberOf(lastDayCounted) - dayNumberOf(firstDayCounted) + 1);

export const usesSimplifiedMethod = (rowOfTheHome: HomeUsedForBusinessRow): boolean => rowOfTheHome.homeExpenseMethod === 'simplifiedMethod';
export const nameOfHome = (rowOfTheHome: { id: number; description?: string }): string => (rowOfTheHome.description || '').trim() || `Home ${rowOfTheHome.id}`;

type HomeField = keyof HomeUsedForBusinessRow;
const usesActualExpenses = (rowOfTheHome: HomeUsedForBusinessRow) => !usesSimplifiedMethod(rowOfTheHome);
const isInPartOfYear = (rowOfTheHome: HomeUsedForBusinessRow) => rowOfTheHome.partOfYearInBusinessUse === 'partOfYear';
const hasRoomsSharedWithFamily = (rowOfTheHome: HomeUsedForBusinessRow) => rowOfTheHome.daycareRoomsUse === 'sharedWithFamily';
const ACTUAL_EXPENSE_FIELDS: HomeField[] = ['totalAreaOfHome', 'insuranceDirect', 'insuranceIndirect', 'rentDirect', 'rentIndirect', 'repairsDirect', 'repairsIndirect',
  'utilitiesDirect', 'utilitiesIndirect', 'otherExpensesDirect', 'otherExpensesIndirect', 'excessMortgageInterestIndirect', 'homeBasis', 'landValue'];
const isStartedOrInPartOfYear = (rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear) => isInPartOfYear(rowOfTheHome) || (rowOfTheHome.dateFirstUsedForBusiness || '').startsWith(`${taxReturnYear}-`);
const isDividedByDays = (rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear) => usesActualExpenses(rowOfTheHome) && isStartedOrInPartOfYear(rowOfTheHome, taxReturnYear);
/** When a fact of a home applies. The screen shows it only then, and the engine reads it only then. */
const WHEN_HOME_FIELD_APPLIES: Partial<Record<HomeField, (rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear) => boolean>> = {
  ...Object.fromEntries(ACTUAL_EXPENSE_FIELDS.map(fieldOfTheHome => [fieldOfTheHome, usesActualExpenses])),
  areaSharedWithFamily: hasRoomsSharedWithFamily, daycareHoursInYear: hasRoomsSharedWithFamily,
  areDirectExpensesForUnsharedRooms: rowOfTheHome => hasRoomsSharedWithFamily(rowOfTheHome) && usesActualExpenses(rowOfTheHome),
  firstDayOfBusinessUse: isInPartOfYear, lastDayOfBusinessUse: isInPartOfYear, percentOfExpensesDuringUse: isInPartOfYear,
  periodOfInterestAndTaxesEntered: isDividedByDays, firstDayHomeOwned: isDividedByDays, lastDayHomeOwned: isDividedByDays,
  dateAreaChanged: rowOfTheHome => isInPartOfYear(rowOfTheHome) && usesSimplifiedMethod(rowOfTheHome), areaAfterTheChange: rowOfTheHome => isInPartOfYear(rowOfTheHome) && usesSimplifiedMethod(rowOfTheHome) && !!rowOfTheHome.dateAreaChanged,
  hadContractBeforeMay13Of1993: rowOfTheHome => usesActualExpenses(rowOfTheHome) && (rowOfTheHome.dateFirstUsedForBusiness || '') >= FIRST_DAY_OF_39_YEARS && (rowOfTheHome.dateFirstUsedForBusiness || '') < '1994-01-01',
  percentWhenFirstUsedBefore1987: rowOfTheHome => usesActualExpenses(rowOfTheHome) && isDateEntered(rowOfTheHome.dateFirstUsedForBusiness) && rowOfTheHome.dateFirstUsedForBusiness < '1987-01-01',
};
export const isHomeFieldUsed = (fieldOfTheHome: string, rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear): boolean => WHEN_HOME_FIELD_APPLIES[fieldOfTheHome as HomeField]?.(rowOfTheHome, taxReturnYear) ?? true;
/** The home without the facts whose question is hidden, so that an old answer has no effect. */
const homeWithItsOwnFacts = (rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear): HomeUsedForBusinessRow =>
  Object.fromEntries(Object.entries(rowOfTheHome).filter(([fieldOfTheHome]) => isHomeFieldUsed(fieldOfTheHome, rowOfTheHome, taxReturnYear))) as unknown as HomeUsedForBusinessRow;

export interface AreaOfBusinessInHome { usedOnlyForBusiness: number; sharedWithFamily: number }

export function areaOfBusinessInHome(rowOfTheHome: HomeUsedForBusinessRow, idOfTheBusiness: number): AreaOfBusinessInHome {
  const keyOfBusiness = String(idOfTheBusiness);
  return {
    usedOnlyForBusiness: amount(rowOfTheHome.areaUsedOnlyForBusiness?.[keyOfBusiness]),
    sharedWithFamily: amount(rowOfTheHome.areaSharedWithFamily?.[keyOfBusiness]),
  };
}
export const isBusinessInHome = (rowOfTheHome: HomeUsedForBusinessRow, idOfTheBusiness: number): boolean => {
  const { usedOnlyForBusiness, sharedWithFamily } = areaOfBusinessInHome(rowOfTheHome, idOfTheBusiness);
  return usedOnlyForBusiness + sharedWithFamily + amount(rowOfTheHome.areaAfterTheChange?.[String(idOfTheBusiness)]) > 0;
};

const hasActualExpenses = ({ homeOfficeFacts }: ScheduleCBusiness) => amount(homeOfficeFacts?.areaUsedForBusiness) > 0 && amount(homeOfficeFacts?.totalAreaOfHome) > 0;
const nextIdAfter = (rowsOfTheHomes: HomeUsedForBusinessRow[]) => rowsOfTheHomes.reduce((highestIdSoFar, rowOfTheHome) => Math.max(highestIdSoFar, Number(rowOfTheHome.id) || 0), 0) + 1;

/**
 * The facts of a home that a return saved earlier holds on a business. Its interest "only for the business part" is read with
 * the interest of the whole home: "do not claim mortgage interest in column (a) as a direct expense, even if you use a
 * separate structure" (Instructions for Form 8829, 2024, 2025 and 2026, line 10).
 */
function homeFromFactsOfBusiness({ homeOfficeFacts }: ScheduleCBusiness): Omit<HomeUsedForBusinessRow, 'id'> {
  const { areaUsedForBusiness, mortgageInterestDirect, ...otherHomeFacts } = homeOfficeFacts || {};
  const interestOfWholeHome = r2(amount(otherHomeFacts.mortgageInterestIndirect) + amount(mortgageInterestDirect));
  return { ...otherHomeFacts, ...(interestOfWholeHome > 0 ? { mortgageInterestIndirect: interestOfWholeHome } : {}), homeExpenseMethod: 'actualExpenses', placeOfInterestAndTaxes: 'wholeAmountOnScheduleA' };
}

type InputWithHomes = Pick<OtherIncome, 'scheduleCBusinesses' | 'homesUsedForBusiness'>;

/**
 * The homes of the return, with those that a return saved earlier holds on its businesses. There, each Form 8829 was for
 * one business, and the interest and taxes were also on Schedule A in full; the square feet of the simplified method
 * become one home for each person, because 300 square feet is the most for all of a person's businesses together.
 */
export function homesUsedForBusinessOf(otherIncomeInput: InputWithHomes | undefined, ownerOfBusiness: (rowOfTheBusiness: ScheduleCBusiness) => PersonRole, taxReturnYear: TaxYear): HomeUsedForBusinessRow[] {
  const enteredHomeRows = (otherIncomeInput?.homesUsedForBusiness || []).map(rowOfTheHome => homeWithItsOwnFacts(rowOfTheHome, taxReturnYear));
  const allHomeRows = [...enteredHomeRows];
  const businessesNotInHomes = (otherIncomeInput?.scheduleCBusinesses || []).filter(rowOfTheBusiness => !enteredHomeRows.some(rowOfTheHome => isBusinessInHome(rowOfTheHome, rowOfTheBusiness.id)));
  const nextHomeId = () => nextIdAfter(allHomeRows);
  businessesNotInHomes.filter(hasActualExpenses).forEach(rowOfTheBusiness => {
    allHomeRows.push({ ...homeFromFactsOfBusiness(rowOfTheBusiness), id: nextHomeId(), areaUsedOnlyForBusiness: { [rowOfTheBusiness.id]: amount(rowOfTheBusiness.homeOfficeFacts!.areaUsedForBusiness) } });
  });
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(personOfBusiness => {
    const businessesWithSquareFeet = businessesNotInHomes.filter(rowOfTheBusiness => !hasActualExpenses(rowOfTheBusiness) && amount(rowOfTheBusiness.homeOfficeSquareFeet) > 0 && ownerOfBusiness(rowOfTheBusiness) === personOfBusiness);
    if (businessesWithSquareFeet.length === 0) return;
    const squareFeetByBusiness: Record<string, number> = {};
    businessesWithSquareFeet.forEach(rowOfTheBusiness => { squareFeetByBusiness[rowOfTheBusiness.id] = amount(rowOfTheBusiness.homeOfficeSquareFeet); });
    allHomeRows.push({ id: nextHomeId(), homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: squareFeetByBusiness });
  });
  return allHomeRows;
}

/** Moves the home facts that a saved return holds on its businesses to the list of homes, for the screen. */
export function moveHomeFactsToHomeList(otherIncomeInput: InputWithHomes | undefined, ownerOfBusiness: (rowOfTheBusiness: ScheduleCBusiness) => PersonRole, taxReturnYear: TaxYear): void {
  const rowsOfTheBusinesses = otherIncomeInput?.scheduleCBusinesses || [];
  if (!otherIncomeInput || !rowsOfTheBusinesses.some(rowOfTheBusiness => rowOfTheBusiness.homeOfficeFacts || rowOfTheBusiness.homeOfficeSquareFeet)) return;
  const enteredHomeRows = otherIncomeInput.homesUsedForBusiness || [];
  // Expenses typed before both areas were known had no effect; they become a home whose area is still to be entered.
  const homesWithoutArea = rowsOfTheBusinesses.filter(rowOfTheBusiness => !hasActualExpenses(rowOfTheBusiness) && Object.values(rowOfTheBusiness.homeOfficeFacts || {}).some(enteredFact => !!enteredFact));
  otherIncomeInput.homesUsedForBusiness = [...enteredHomeRows, ...homesUsedForBusinessOf(otherIncomeInput, ownerOfBusiness, taxReturnYear).slice(enteredHomeRows.length)];
  homesWithoutArea.forEach(rowOfTheBusiness => {
    otherIncomeInput.homesUsedForBusiness!.push({ ...homeFromFactsOfBusiness(rowOfTheBusiness), id: nextIdAfter(otherIncomeInput.homesUsedForBusiness!) });
  });
  rowsOfTheBusinesses.forEach(rowOfTheBusiness => { delete rowOfTheBusiness.homeOfficeFacts; delete rowOfTheBusiness.homeOfficeSquareFeet; });
}

/** The days of the year on which the home was used for business. */
export interface PeriodOfBusinessUse {
  firstDayOfUse: string;
  lastDayOfUse: string;
  daysOfBusinessUse: number;
  daysHomeOwned: number;
  /** The part of whole-year interest and taxes that is for these days. */
  shareOfWholeYearAmounts: number;
  /** The same for the interest and taxes typed with the home: 1 when they are only for these days. */
  shareOfTypedAmounts: number;
  isWholeYear: boolean;
}

export function periodOfBusinessUse(rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear): PeriodOfBusinessUse {
  const firstDayOfYear = `${taxReturnYear}-01-01`;
  const lastDayOfYear = `${taxReturnYear}-12-31`;
  const withinTheYear = (dateFilerEntered: string | undefined, dateWhenEmpty: string) => (!isDateEntered(dateFilerEntered) ? dateWhenEmpty
    : dateFilerEntered < firstDayOfYear ? firstDayOfYear : dateFilerEntered > lastDayOfYear ? lastDayOfYear : dateFilerEntered);
  const isPartOfYear = isInPartOfYear(rowOfTheHome);
  const dateStartedThisYear = withinTheYear(rowOfTheHome.dateFirstUsedForBusiness, firstDayOfYear);
  const firstDayOfUse = isPartOfYear ? withinTheYear(rowOfTheHome.firstDayOfBusinessUse, dateStartedThisYear) : dateStartedThisYear;
  const lastDayOfUse = isPartOfYear ? withinTheYear(rowOfTheHome.lastDayOfBusinessUse, lastDayOfYear) : lastDayOfYear;
  const daysOfBusinessUse = daysFromTo(firstDayOfUse, lastDayOfUse);
  const daysHomeOwned = daysFromTo(withinTheYear(rowOfTheHome.firstDayHomeOwned, firstDayOfYear), withinTheYear(rowOfTheHome.lastDayHomeOwned, lastDayOfYear));
  const shareOfWholeYearAmounts = daysHomeOwned === 0 ? 1 : Math.min(1, daysOfBusinessUse / daysHomeOwned);
  return {
    firstDayOfUse, lastDayOfUse, daysOfBusinessUse, daysHomeOwned, shareOfWholeYearAmounts,
    shareOfTypedAmounts: rowOfTheHome.periodOfInterestAndTaxesEntered === 'onlyBusinessUse' ? 1 : shareOfWholeYearAmounts,
    isWholeYear: firstDayOfUse === firstDayOfYear && lastDayOfUse === lastDayOfYear,
  };
}

/** Form 8829 lines 4 to 6, and the Daycare Facility Worksheet of the simplified method. */
export function daycareTimeOfHome(rowOfTheHome: HomeUsedForBusinessRow, taxReturnYear: TaxYear): { hoursUsedForDaycare: number; hoursAvailableInYear: number; shareOfTimeForDaycare: number } {
  const hoursAvailableInYear = 24 * periodOfBusinessUse(rowOfTheHome, taxReturnYear).daysOfBusinessUse;
  const hoursUsedForDaycare = amount(rowOfTheHome.daycareHoursInYear);
  return { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare: hoursAvailableInYear > 0 ? Math.round(Math.min(1, hoursUsedForDaycare / hoursAvailableInYear) * 1e6) / 1e6 : 0 };
}

/** Form 8829 Part I for some of the businesses in a home. Percentages have two decimals. */
export function businessPercentLinesOfHome(rowOfTheHome: HomeUsedForBusinessRow, idsOfTheBusinesses: number[], taxReturnYear: TaxYear): Record<string, number> {
  const areasOfBusinesses = idsOfTheBusinesses.map(idOfTheBusiness => areaOfBusinessInHome(rowOfTheHome, idOfTheBusiness));
  const areaOnlyForBusiness = r2(areasOfBusinesses.reduce((areaSoFar, areaOfBusiness) => areaSoFar + areaOfBusiness.usedOnlyForBusiness, 0));
  const areaSharedWithFamily = r2(areasOfBusinesses.reduce((areaSoFar, areaOfBusiness) => areaSoFar + areaOfBusiness.sharedWithFamily, 0));
  const totalAreaOfHome = amount(rowOfTheHome.totalAreaOfHome);
  const percentOfTotalArea = (partOfTheArea: number) => (totalAreaOfHome > 0 ? r2(Math.min(1, partOfTheArea / totalAreaOfHome) * 100) : 0);
  const linesOfBusinessPercent: Record<string, number> = { '1': r2(areaOnlyForBusiness + areaSharedWithFamily), '2': totalAreaOfHome };
  linesOfBusinessPercent['3'] = percentOfTotalArea(linesOfBusinessPercent['1']);
  if (areaSharedWithFamily <= 0) return { ...linesOfBusinessPercent, '7': linesOfBusinessPercent['3'] };
  const { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare } = daycareTimeOfHome(rowOfTheHome, taxReturnYear);
  Object.assign(linesOfBusinessPercent, { '4': hoursUsedForDaycare, '5': hoursAvailableInYear, '6': shareOfTimeForDaycare });
  if (areaOnlyForBusiness <= 0) return { ...linesOfBusinessPercent, '7': r2(linesOfBusinessPercent['3'] * shareOfTimeForDaycare) };
  // Rooms of both kinds: each has its own percentage, and line 7 is their total.
  const percentOnlyForBusiness = percentOfTotalArea(areaOnlyForBusiness);
  const percentSharedWithFamily = r2(linesOfBusinessPercent['3'] - percentOnlyForBusiness);
  return { ...linesOfBusinessPercent, areaOnlyForBusiness, areaSharedWithFamily, percentOnlyForBusiness, percentSharedWithFamily, '7': r2(percentOnlyForBusiness + percentSharedWithFamily * shareOfTimeForDaycare) };
}

/** The business percentage of the whole home, for the improvements that serve all of it. */
const percentOfHomeInBusiness = (rowOfTheHome: HomeUsedForBusinessRow, idsOfTheBusinesses: number[], taxReturnYear: TaxYear) => Math.min(100, businessPercentLinesOfHome(rowOfTheHome, idsOfTheBusinesses, taxReturnYear)['7']);

export const keyOfHomeActivity = (rowOfTheHome: { id: number }): string => `home:${rowOfTheHome.id}`;

/**
 * The depreciable assets as Form 4562 reads them. An improvement to a home takes the home's business percentage unless one
 * is typed. It has no depreciation in a year of the simplified method (the depreciation of that year "is deemed to be
 * zero", Instructions for Schedule C, line 30), and it leaves business use together with the home.
 */
export function assetsWithHomeImprovements(depreciableAssetRows: DepreciableAssetRow[], rowsOfTheHomes: HomeUsedForBusinessRow[], idsOfTheBusinesses: number[], taxReturnYear: TaxYear): { assetRowsForForm4562: DepreciableAssetRow[]; lastDayByAsset: Record<string, string>; notesOnImprovements: string[] } {
  const lastDayByAsset: Record<string, string> = {};
  const notesOnImprovements: string[] = [];
  const assetRowsForForm4562 = depreciableAssetRows.flatMap(depreciableAssetRow => {
    if (!(depreciableAssetRow.usedIn || '').startsWith('home:')) return [depreciableAssetRow];
    const homeOfAsset = rowsOfTheHomes.find(rowOfTheHome => keyOfHomeActivity(rowOfTheHome) === depreciableAssetRow.usedIn);
    const nameOfImprovement = depreciableAssetRow.description || `asset ${depreciableAssetRow.id}`;
    if (!homeOfAsset || usesSimplifiedMethod(homeOfAsset)) {
      notesOnImprovements.push(homeOfAsset ? `Form 8829 line 42: ${nameOfImprovement} has no depreciation this year, because the home uses the simplified method.`
        : `Form 4562: the home that ${nameOfImprovement} belongs to is no longer entered, so it has no depreciation. Choose another "Used in" or remove it.`);
      return [];
    }
    const { lastDayOfUse, isWholeYear } = periodOfBusinessUse(homeOfAsset, taxReturnYear);
    if (!isWholeYear && lastDayOfUse < `${taxReturnYear}-12-31`) lastDayByAsset[depreciableAssetRow.id] = lastDayOfUse;
    return [{ ...depreciableAssetRow, businessUsePercent: isAmountEntered(depreciableAssetRow.businessUsePercent) ? depreciableAssetRow.businessUsePercent : percentOfHomeInBusiness(homeOfAsset, idsOfTheBusinesses, taxReturnYear) }];
  });
  return { assetRowsForForm4562, lastDayByAsset, notesOnImprovements };
}

/**
 * The home itself as a depreciable asset: 39 years, or 31.5 years when first used from 1987 to May 12, 1993, or later in
 * 1993 under an earlier contract (Instructions for Form 8829, line 41). Undefined before 1987.
 */
export function homeAsDepreciableAsset(rowOfTheHome: HomeUsedForBusinessRow, percentUsedForBusiness: number, taxReturnYear: TaxYear): DepreciableAssetRow | undefined {
  const dateFirstUsed = isDateEntered(rowOfTheHome.dateFirstUsedForBusiness) ? rowOfTheHome.dateFirstUsedForBusiness : `${taxReturnYear - 1}-01-01`;
  if (dateFirstUsed < '1987-01-01') return undefined;
  const isOlderClass = dateFirstUsed < FIRST_DAY_OF_39_YEARS || (dateFirstUsed < '1994-01-01' && !!rowOfTheHome.hadContractBeforeMay13Of1993);
  const homeBasis = r2(amount(rowOfTheHome.homeBasis));
  return { id: -1, description: nameOfHome(rowOfTheHome), usedIn: keyOfHomeActivity(rowOfTheHome), recoveryPeriod: isOlderClass ? '31.5' : '39', datePlacedInService: dateFirstUsed, cost: r2(homeBasis - Math.min(homeBasis, amount(rowOfTheHome.landValue))), businessUsePercent: percentUsedForBusiness };
}
