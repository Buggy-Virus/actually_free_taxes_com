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

export const usesSimplifiedMethod = (homeRow: HomeUsedForBusinessRow): boolean => homeRow.homeExpenseMethod === 'simplifiedMethod';
export const nameOfHome = (homeRow: { id: number; description?: string }): string => (homeRow.description || '').trim() || `Home ${homeRow.id}`;

type HomeField = keyof HomeUsedForBusinessRow;
const usesActualExpenses = (homeRow: HomeUsedForBusinessRow) => !usesSimplifiedMethod(homeRow);
const isInPartOfYear = (homeRow: HomeUsedForBusinessRow) => homeRow.partOfYearInBusinessUse === 'partOfYear';
const hasRoomsSharedWithFamily = (homeRow: HomeUsedForBusinessRow) => homeRow.daycareRoomsUse === 'sharedWithFamily';
const ACTUAL_EXPENSE_FIELDS: HomeField[] = ['totalAreaOfHome', 'mortgageInterestDirect', 'realEstateTaxesDirect', 'insuranceDirect', 'insuranceIndirect', 'rentDirect', 'rentIndirect', 'repairsDirect', 'repairsIndirect',
  'utilitiesDirect', 'utilitiesIndirect', 'otherExpensesDirect', 'otherExpensesIndirect', 'excessMortgageInterestIndirect', 'homeBasis', 'landValue'];
/** When a fact of a home applies. The screen shows it only then, and the engine reads it only then. */
const WHEN_HOME_FIELD_APPLIES: Partial<Record<HomeField, (homeRow: HomeUsedForBusinessRow) => boolean>> = {
  ...Object.fromEntries(ACTUAL_EXPENSE_FIELDS.map(homeField => [homeField, usesActualExpenses])),
  areaSharedWithFamily: hasRoomsSharedWithFamily, daycareHoursInYear: hasRoomsSharedWithFamily,
  areDirectExpensesForUnsharedRooms: homeRow => hasRoomsSharedWithFamily(homeRow) && usesActualExpenses(homeRow),
  firstDayOfBusinessUse: isInPartOfYear, lastDayOfBusinessUse: isInPartOfYear, percentOfExpensesDuringUse: isInPartOfYear,
  firstDayHomeOwned: homeRow => isInPartOfYear(homeRow) && usesActualExpenses(homeRow), lastDayHomeOwned: homeRow => isInPartOfYear(homeRow) && usesActualExpenses(homeRow),
  dateAreaChanged: homeRow => isInPartOfYear(homeRow) && usesSimplifiedMethod(homeRow), areaAfterTheChange: homeRow => isInPartOfYear(homeRow) && usesSimplifiedMethod(homeRow) && !!homeRow.dateAreaChanged,
  hadContractBeforeMay13Of1993: homeRow => usesActualExpenses(homeRow) && (homeRow.dateFirstUsedForBusiness || '') >= FIRST_DAY_OF_39_YEARS && (homeRow.dateFirstUsedForBusiness || '') < '1994-01-01',
  percentWhenFirstUsedBefore1987: homeRow => usesActualExpenses(homeRow) && isDateEntered(homeRow.dateFirstUsedForBusiness) && homeRow.dateFirstUsedForBusiness < '1987-01-01',
};
export const isHomeFieldUsed = (homeField: string, homeRow: HomeUsedForBusinessRow): boolean => WHEN_HOME_FIELD_APPLIES[homeField as HomeField]?.(homeRow) ?? true;
/** The home without the facts whose question is hidden, so that an old answer has no effect. */
const homeWithItsOwnFacts = (homeRow: HomeUsedForBusinessRow): HomeUsedForBusinessRow =>
  Object.fromEntries(Object.entries(homeRow).filter(([homeField]) => isHomeFieldUsed(homeField, homeRow))) as unknown as HomeUsedForBusinessRow;

export interface AreaOfBusinessInHome { usedOnlyForBusiness: number; sharedWithFamily: number }

export function areaOfBusinessInHome(homeRow: HomeUsedForBusinessRow, businessId: number): AreaOfBusinessInHome {
  const keyOfBusiness = String(businessId);
  return {
    usedOnlyForBusiness: amount(homeRow.areaUsedOnlyForBusiness?.[keyOfBusiness]),
    sharedWithFamily: amount(homeRow.areaSharedWithFamily?.[keyOfBusiness]),
  };
}
export const isBusinessInHome = (homeRow: HomeUsedForBusinessRow, businessId: number): boolean => {
  const { usedOnlyForBusiness, sharedWithFamily } = areaOfBusinessInHome(homeRow, businessId);
  return usedOnlyForBusiness + sharedWithFamily + amount(homeRow.areaAfterTheChange?.[String(businessId)]) > 0;
};

const hasActualExpenses = ({ homeOfficeFacts }: ScheduleCBusiness) => amount(homeOfficeFacts?.areaUsedForBusiness) > 0 && amount(homeOfficeFacts?.totalAreaOfHome) > 0;
const nextIdAfter = (homeRows: HomeUsedForBusinessRow[]) => homeRows.reduce((highestIdSoFar, homeRow) => Math.max(highestIdSoFar, Number(homeRow.id) || 0), 0) + 1;

type InputWithHomes = Pick<OtherIncome, 'scheduleCBusinesses' | 'homesUsedForBusiness'>;

/**
 * The homes of the return, with those that a return saved earlier holds on its businesses. There, each Form 8829 was for
 * one business, and the interest and taxes were also on Schedule A in full; the square feet of the simplified method
 * become one home for each person, because 300 square feet is the most for all of a person's businesses together.
 */
export function homesUsedForBusinessOf(otherIncomeInput: InputWithHomes | undefined, ownerOfBusiness: (businessRow: ScheduleCBusiness) => PersonRole): HomeUsedForBusinessRow[] {
  const enteredHomeRows = (otherIncomeInput?.homesUsedForBusiness || []).map(homeWithItsOwnFacts);
  const allHomeRows = [...enteredHomeRows];
  const businessesNotInHomes = (otherIncomeInput?.scheduleCBusinesses || []).filter(businessRow => !enteredHomeRows.some(homeRow => isBusinessInHome(homeRow, businessRow.id)));
  const nextHomeId = () => nextIdAfter(allHomeRows);
  businessesNotInHomes.filter(hasActualExpenses).forEach(businessRow => {
    const { areaUsedForBusiness, ...otherHomeFacts } = businessRow.homeOfficeFacts!;
    allHomeRows.push({ ...otherHomeFacts, id: nextHomeId(), homeExpenseMethod: 'actualExpenses', areaUsedOnlyForBusiness: { [businessRow.id]: amount(areaUsedForBusiness) }, placeOfInterestAndTaxes: 'wholeAmountOnScheduleA' });
  });
  (['taxpayer', 'spouse'] as PersonRole[]).forEach(personOfBusiness => {
    const businessesWithSquareFeet = businessesNotInHomes.filter(businessRow => !hasActualExpenses(businessRow) && amount(businessRow.homeOfficeSquareFeet) > 0 && ownerOfBusiness(businessRow) === personOfBusiness);
    if (businessesWithSquareFeet.length === 0) return;
    const squareFeetByBusiness: Record<string, number> = {};
    businessesWithSquareFeet.forEach(businessRow => { squareFeetByBusiness[businessRow.id] = amount(businessRow.homeOfficeSquareFeet); });
    allHomeRows.push({ id: nextHomeId(), homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: squareFeetByBusiness });
  });
  return allHomeRows;
}

/** Moves the home facts that a saved return holds on its businesses to the list of homes, for the screen. */
export function moveHomeFactsToHomeList(otherIncomeInput: InputWithHomes | undefined, ownerOfBusiness: (businessRow: ScheduleCBusiness) => PersonRole): void {
  const businessRows = otherIncomeInput?.scheduleCBusinesses || [];
  if (!otherIncomeInput || !businessRows.some(businessRow => businessRow.homeOfficeFacts || businessRow.homeOfficeSquareFeet)) return;
  const enteredHomeRows = otherIncomeInput.homesUsedForBusiness || [];
  // Expenses typed before both areas were known had no effect; they become a home whose area is still to be entered.
  const homesWithoutArea = businessRows.filter(businessRow => !hasActualExpenses(businessRow) && Object.values(businessRow.homeOfficeFacts || {}).some(enteredFact => !!enteredFact));
  otherIncomeInput.homesUsedForBusiness = [...enteredHomeRows, ...homesUsedForBusinessOf(otherIncomeInput, ownerOfBusiness).slice(enteredHomeRows.length)];
  homesWithoutArea.forEach(({ homeOfficeFacts }) => {
    const { areaUsedForBusiness, ...otherHomeFacts } = homeOfficeFacts!;
    otherIncomeInput.homesUsedForBusiness!.push({ ...otherHomeFacts, id: nextIdAfter(otherIncomeInput.homesUsedForBusiness!), homeExpenseMethod: 'actualExpenses', placeOfInterestAndTaxes: 'wholeAmountOnScheduleA' });
  });
  businessRows.forEach(businessRow => { delete businessRow.homeOfficeFacts; delete businessRow.homeOfficeSquareFeet; });
}

/** The days of the year on which the home was used for business. */
export interface PeriodOfBusinessUse {
  firstDayOfUse: string;
  lastDayOfUse: string;
  daysOfBusinessUse: number;
  daysHomeOwned: number;
  /** The part of whole-year interest and taxes that is for these days; 1 unless the filer chose "part of the year". */
  shareOfWholeYearAmounts: number;
  isWholeYear: boolean;
}

export function periodOfBusinessUse(homeRow: HomeUsedForBusinessRow, taxReturnYear: TaxYear): PeriodOfBusinessUse {
  const firstDayOfYear = `${taxReturnYear}-01-01`;
  const lastDayOfYear = `${taxReturnYear}-12-31`;
  const withinTheYear = (dateFilerEntered: string | undefined, dateWhenEmpty: string) => (!isDateEntered(dateFilerEntered) ? dateWhenEmpty
    : dateFilerEntered < firstDayOfYear ? firstDayOfYear : dateFilerEntered > lastDayOfYear ? lastDayOfYear : dateFilerEntered);
  const isPartOfYear = isInPartOfYear(homeRow);
  const dateStartedThisYear = withinTheYear(homeRow.dateFirstUsedForBusiness, firstDayOfYear);
  const firstDayOfUse = isPartOfYear ? withinTheYear(homeRow.firstDayOfBusinessUse, dateStartedThisYear) : dateStartedThisYear;
  const lastDayOfUse = isPartOfYear ? withinTheYear(homeRow.lastDayOfBusinessUse, lastDayOfYear) : lastDayOfYear;
  const daysOfBusinessUse = daysFromTo(firstDayOfUse, lastDayOfUse);
  const daysHomeOwned = isPartOfYear ? daysFromTo(withinTheYear(homeRow.firstDayHomeOwned, firstDayOfYear), withinTheYear(homeRow.lastDayHomeOwned, lastDayOfYear)) : daysFromTo(firstDayOfYear, lastDayOfYear);
  return {
    firstDayOfUse, lastDayOfUse, daysOfBusinessUse, daysHomeOwned,
    shareOfWholeYearAmounts: !isPartOfYear || daysHomeOwned === 0 ? 1 : Math.min(1, daysOfBusinessUse / daysHomeOwned),
    isWholeYear: firstDayOfUse === firstDayOfYear && lastDayOfUse === lastDayOfYear,
  };
}

/** Form 8829 lines 4 to 6, and the Daycare Facility Worksheet of the simplified method. */
export function daycareTimeOfHome(homeRow: HomeUsedForBusinessRow, taxReturnYear: TaxYear): { hoursUsedForDaycare: number; hoursAvailableInYear: number; shareOfTimeForDaycare: number } {
  const hoursAvailableInYear = 24 * periodOfBusinessUse(homeRow, taxReturnYear).daysOfBusinessUse;
  const hoursUsedForDaycare = amount(homeRow.daycareHoursInYear);
  return { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare: hoursAvailableInYear > 0 ? Math.round(Math.min(1, hoursUsedForDaycare / hoursAvailableInYear) * 1e6) / 1e6 : 0 };
}

/** Form 8829 Part I for some of the businesses in a home. Percentages have two decimals. */
export function businessPercentLinesOfHome(homeRow: HomeUsedForBusinessRow, businessIds: number[], taxReturnYear: TaxYear): Record<string, number> {
  const areasOfBusinesses = businessIds.map(businessId => areaOfBusinessInHome(homeRow, businessId));
  const areaOnlyForBusiness = r2(areasOfBusinesses.reduce((areaSoFar, areaOfBusiness) => areaSoFar + areaOfBusiness.usedOnlyForBusiness, 0));
  const areaSharedWithFamily = r2(areasOfBusinesses.reduce((areaSoFar, areaOfBusiness) => areaSoFar + areaOfBusiness.sharedWithFamily, 0));
  const totalAreaOfHome = amount(homeRow.totalAreaOfHome);
  const percentOfTotalArea = (partOfTheArea: number) => (totalAreaOfHome > 0 ? r2(Math.min(1, partOfTheArea / totalAreaOfHome) * 100) : 0);
  const percentLines: Record<string, number> = { '1': r2(areaOnlyForBusiness + areaSharedWithFamily), '2': totalAreaOfHome };
  percentLines['3'] = percentOfTotalArea(percentLines['1']);
  if (areaSharedWithFamily <= 0) return { ...percentLines, '7': percentLines['3'] };
  const { hoursUsedForDaycare, hoursAvailableInYear, shareOfTimeForDaycare } = daycareTimeOfHome(homeRow, taxReturnYear);
  Object.assign(percentLines, { '4': hoursUsedForDaycare, '5': hoursAvailableInYear, '6': shareOfTimeForDaycare });
  if (areaOnlyForBusiness <= 0) return { ...percentLines, '7': r2(percentLines['3'] * shareOfTimeForDaycare) };
  // Rooms of both kinds: each has its own percentage, and line 7 is their total.
  const percentOnlyForBusiness = percentOfTotalArea(areaOnlyForBusiness);
  const percentSharedWithFamily = r2(percentLines['3'] - percentOnlyForBusiness);
  return { ...percentLines, areaOnlyForBusiness, areaSharedWithFamily, percentOnlyForBusiness, percentSharedWithFamily, '7': r2(percentOnlyForBusiness + percentSharedWithFamily * shareOfTimeForDaycare) };
}

/** The business percentage of the whole home, for the improvements that serve all of it. */
const percentOfHomeInBusiness = (homeRow: HomeUsedForBusinessRow, businessIds: number[], taxReturnYear: TaxYear) => Math.min(100, businessPercentLinesOfHome(homeRow, businessIds, taxReturnYear)['7']);

export const keyOfHomeActivity = (homeRow: { id: number }): string => `home:${homeRow.id}`;

/**
 * The depreciable assets as Form 4562 reads them. An improvement to a home takes the home's business percentage unless one
 * is typed. It has no depreciation in a year of the simplified method (the depreciation of that year "is deemed to be
 * zero", Instructions for Schedule C, line 30), and it leaves business use together with the home.
 */
export function assetsWithHomeImprovements(depreciableAssetRows: DepreciableAssetRow[], homeRows: HomeUsedForBusinessRow[], businessIds: number[], taxReturnYear: TaxYear): { assetRowsForForm4562: DepreciableAssetRow[]; lastDayByAsset: Record<string, string>; notesOnImprovements: string[] } {
  const lastDayByAsset: Record<string, string> = {};
  const notesOnImprovements: string[] = [];
  const assetRowsForForm4562 = depreciableAssetRows.flatMap(depreciableAssetRow => {
    if (!(depreciableAssetRow.usedIn || '').startsWith('home:')) return [depreciableAssetRow];
    const homeOfAsset = homeRows.find(homeRow => keyOfHomeActivity(homeRow) === depreciableAssetRow.usedIn);
    const nameOfImprovement = depreciableAssetRow.description || `asset ${depreciableAssetRow.id}`;
    if (!homeOfAsset || usesSimplifiedMethod(homeOfAsset)) {
      notesOnImprovements.push(homeOfAsset ? `Form 8829 line 42: ${nameOfImprovement} has no depreciation this year, because the home uses the simplified method.`
        : `Form 4562: the home that ${nameOfImprovement} belongs to is no longer entered, so it has no depreciation. Choose another "Used in" or remove it.`);
      return [];
    }
    const { lastDayOfUse, isWholeYear } = periodOfBusinessUse(homeOfAsset, taxReturnYear);
    if (!isWholeYear && lastDayOfUse < `${taxReturnYear}-12-31`) lastDayByAsset[depreciableAssetRow.id] = lastDayOfUse;
    return [{ ...depreciableAssetRow, businessUsePercent: isAmountEntered(depreciableAssetRow.businessUsePercent) ? depreciableAssetRow.businessUsePercent : percentOfHomeInBusiness(homeOfAsset, businessIds, taxReturnYear) }];
  });
  return { assetRowsForForm4562, lastDayByAsset, notesOnImprovements };
}

/**
 * The home itself as a depreciable asset: 39 years, or 31.5 years when first used from 1987 to May 12, 1993, or later in
 * 1993 under an earlier contract (Instructions for Form 8829, line 41). Undefined before 1987.
 */
export function homeAsDepreciableAsset(homeRow: HomeUsedForBusinessRow, businessPercent: number, taxReturnYear: TaxYear): DepreciableAssetRow | undefined {
  const dateFirstUsed = isDateEntered(homeRow.dateFirstUsedForBusiness) ? homeRow.dateFirstUsedForBusiness : `${taxReturnYear - 1}-01-01`;
  if (dateFirstUsed < '1987-01-01') return undefined;
  const isOlderClass = dateFirstUsed < FIRST_DAY_OF_39_YEARS || (dateFirstUsed < '1994-01-01' && !!homeRow.hadContractBeforeMay13Of1993);
  const homeBasis = r2(amount(homeRow.homeBasis));
  return { id: -1, description: nameOfHome(homeRow), usedIn: keyOfHomeActivity(homeRow), recoveryPeriod: isOlderClass ? '31.5' : '39', datePlacedInService: dateFirstUsed, cost: r2(homeBasis - Math.min(homeBasis, amount(homeRow.landValue))), businessUsePercent: businessPercent };
}
