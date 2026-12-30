/**
 * A return saved before homes had their own list holds the home's facts with each business. When it is opened, the facts
 * move to the list (moveHomeFactsToHomeList). The promise: nothing typed is lost, nothing is there twice, the return is
 * the same as before the move, and opening it again changes nothing.
 *
 * A home also keeps answers whose question is hidden after another answer changed. The promise: they have no effect.
 */
import { calculateTaxes } from '../tax-engine.js';
import { loadAllRateTables } from '../rate-tables.js';
import { moveHomeFactsToHomeList } from '../homes-used-for-business.js';
import type { Form8829Facts, HomeUsedForBusinessRow, ScheduleCBusiness, TaxAppState } from '../types.js';
import { makeState, StateOverrides } from './helpers.js';

type OtherIncomeInput = Partial<Pick<NonNullable<TaxAppState['otherIncome']>, 'scheduleCBusinesses' | 'homesUsedForBusiness'>>;

/** Every fact the older form could hold, each with its own amount, so that one read as another shows. */
const everyOldHomeFact = (amountToStartFrom: number): Required<Form8829Facts> => ({
  areaUsedForBusiness: 200 + amountToStartFrom, totalAreaOfHome: 2000,
  mortgageInterestDirect: amountToStartFrom + 1, mortgageInterestIndirect: amountToStartFrom + 1002, realEstateTaxesDirect: amountToStartFrom + 3, realEstateTaxesIndirect: amountToStartFrom + 504,
  excessMortgageInterestIndirect: amountToStartFrom + 5, insuranceDirect: amountToStartFrom + 6, insuranceIndirect: amountToStartFrom + 7, rentDirect: amountToStartFrom + 8, rentIndirect: amountToStartFrom + 9,
  repairsDirect: amountToStartFrom + 10, repairsIndirect: amountToStartFrom + 11, utilitiesDirect: amountToStartFrom + 12, utilitiesIndirect: amountToStartFrom + 13, otherExpensesDirect: amountToStartFrom + 14, otherExpensesIndirect: amountToStartFrom + 15,
  operatingExpenseCarryover: amountToStartFrom + 16, depreciationCarryover: amountToStartFrom + 17, homeBasis: 250000 + amountToStartFrom, landValue: 50000, dateFirstUsedForBusiness: '2019-03-01',
});

const promisesThatWereBroken: string[] = [];
const expectSameValue = (whatIsCompared: string, valueThatWasFound: unknown, valueThatIsExpected: unknown): void => {
  if (JSON.stringify(valueThatWasFound) !== JSON.stringify(valueThatIsExpected)) promisesThatWereBroken.push(`${whatIsCompared}: ${JSON.stringify(valueThatWasFound)}, expected ${JSON.stringify(valueThatIsExpected)}`);
};

const separateCopyOf = <T>(valueToCopy: T): T => JSON.parse(JSON.stringify(valueToCopy)) as T;
const ownerOfBusiness = (rowOfTheBusiness: ScheduleCBusiness) => (rowOfTheBusiness.owner === 'spouse' ? 'spouse' as const : 'taxpayer' as const);
const movedCopyOf = (otherIncomeInput: OtherIncomeInput): OtherIncomeInput => {
  const otherIncomeMoved = separateCopyOf(otherIncomeInput);
  moveHomeFactsToHomeList(otherIncomeMoved, ownerOfBusiness, 2025);
  return otherIncomeMoved;
};
const amountsOfReturn = (otherIncomeInput: OtherIncomeInput) => {
  const returnAsFigured = calculateTaxes(makeState({ year: 2025, filingStatus: 'married_joint', w2s: [{ box1: 80000 }], itemizedDeductions: { mortgageInterest: 30000, realEstateTax: 9000 }, otherIncome: separateCopyOf(otherIncomeInput) } as StateOverrides));
  return { line30ByBusiness: (returnAsFigured.scheduleC || []).map(({ lines: linesOfScheduleC }) => linesOfScheduleC['30']), line17OfScheduleA: returnAsFigured.itemizedCalc.scheduleALines?.['17'], refundOrAmountOwed: returnAsFigured.finalResultCalc.netDifference };
};

/** What the row of the list must hold for one business of the older form. Column (a) of line 10 joins column (b). */
function homeRowExpected(oldHomeFacts: Required<Form8829Facts>, idOfTheHome: number, idOfTheBusiness: number | undefined): Record<string, unknown> {
  const { areaUsedForBusiness, mortgageInterestDirect, ...factsKeptAsTheyWere } = oldHomeFacts;
  return {
    ...factsKeptAsTheyWere, mortgageInterestIndirect: oldHomeFacts.mortgageInterestIndirect + mortgageInterestDirect, id: idOfTheHome, homeExpenseMethod: 'actualExpenses', placeOfInterestAndTaxes: 'wholeAmountOnScheduleA',
    ...(idOfTheBusiness === undefined ? {} : { areaUsedOnlyForBusiness: { [idOfTheBusiness]: areaUsedForBusiness } }),
  };
}
const withKeysSorted = (rowOfTheHome: Record<string, unknown> | HomeUsedForBusinessRow | undefined) => Object.fromEntries(Object.entries(rowOfTheHome || {}).sort(([firstKey], [secondKey]) => (firstKey < secondKey ? -1 : 1)));

function checkMove(nameOfReturn: string, otherIncomeInput: OtherIncomeInput, homeRowsExpected: Record<string, unknown>[]): void {
  const otherIncomeMoved = movedCopyOf(otherIncomeInput);
  expectSameValue(`${nameOfReturn}, the list of homes`, (otherIncomeMoved.homesUsedForBusiness || []).map(withKeysSorted), homeRowsExpected.map(withKeysSorted));
  const hasOldFactsLeft = (otherIncomeMoved.scheduleCBusinesses || []).some(rowOfTheBusiness => 'homeOfficeFacts' in rowOfTheBusiness || 'homeOfficeSquareFeet' in rowOfTheBusiness);
  expectSameValue(`${nameOfReturn}, old facts left with a business`, hasOldFactsLeft, false);
  expectSameValue(`${nameOfReturn}, opened a second time`, movedCopyOf(otherIncomeMoved), otherIncomeMoved);
  expectSameValue(`${nameOfReturn}, amounts after the move`, amountsOfReturn(otherIncomeMoved), amountsOfReturn(otherIncomeInput));
}

const businessWithHomeFacts = (idOfTheBusiness: number, oldHomeInput: Partial<ScheduleCBusiness>): ScheduleCBusiness => ({ id: idOfTheBusiness, name: `Business ${idOfTheBusiness}`, otherReceipts: 40000, ...oldHomeInput } as ScheduleCBusiness);
const firstOldFacts = everyOldHomeFact(20);
const secondOldFacts = everyOldHomeFact(60);

async function runChecks(): Promise<void> {
  await loadAllRateTables();
  checkMove('one business', { scheduleCBusinesses: [businessWithHomeFacts(1, { homeOfficeFacts: firstOldFacts })] }, [homeRowExpected(firstOldFacts, 1, 1)]);
  checkMove('two businesses, each with a home', { scheduleCBusinesses: [businessWithHomeFacts(1, { homeOfficeFacts: firstOldFacts }), businessWithHomeFacts(2, { homeOfficeFacts: secondOldFacts })] }, [homeRowExpected(firstOldFacts, 1, 1), homeRowExpected(secondOldFacts, 2, 2)]);
  checkMove('two businesses of one person with square feet, one of the spouse',
    { scheduleCBusinesses: [businessWithHomeFacts(1, { homeOfficeSquareFeet: 120 }), businessWithHomeFacts(2, { homeOfficeSquareFeet: 80 }), businessWithHomeFacts(3, { homeOfficeSquareFeet: 150, owner: 'spouse' })] },
    [{ id: 1, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 1: 120, 2: 80 } }, { id: 2, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 3: 150 } }]);
  checkMove('one of each method', { scheduleCBusinesses: [businessWithHomeFacts(1, { homeOfficeSquareFeet: 120 }), businessWithHomeFacts(2, { homeOfficeFacts: secondOldFacts })] },
    [homeRowExpected(secondOldFacts, 1, 2), { id: 2, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 1: 120 } }]);
  const homeAlreadyEntered = { id: 4, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 1: 90 } } as HomeUsedForBusinessRow;
  checkMove('a home already in the list', { homesUsedForBusiness: [homeAlreadyEntered], scheduleCBusinesses: [businessWithHomeFacts(1, {}), businessWithHomeFacts(2, { homeOfficeFacts: secondOldFacts })] },
    [homeAlreadyEntered as unknown as Record<string, unknown>, homeRowExpected(secondOldFacts, 5, 2)]);
  const oldFactsWithoutArea = { ...firstOldFacts, areaUsedForBusiness: 0 };
  checkMove('expenses without an area', { scheduleCBusinesses: [businessWithHomeFacts(1, { homeOfficeFacts: oldFactsWithoutArea })] }, [homeRowExpected(oldFactsWithoutArea, 1, undefined)]);
  checkMove('no home', { scheduleCBusinesses: [businessWithHomeFacts(1, {})] }, []);
  // 200 of 2,000 square feet, used all year and not for daycare: line 7 is 10%, whatever was answered before.
  const homeWithoutHiddenAnswers: HomeUsedForBusinessRow = { id: 1, totalAreaOfHome: 2000, areaUsedOnlyForBusiness: { 1: 200 }, rentIndirect: 20000 };
  const homeWithHiddenAnswers: HomeUsedForBusinessRow = { ...homeWithoutHiddenAnswers, areaSharedWithFamily: { 1: 1000 }, daycareHoursInYear: 3000, firstDayOfBusinessUse: '2025-07-01', lastDayOfBusinessUse: '2025-08-01', percentOfExpensesDuringUse: { 1: 20 }, dateAreaChanged: '2025-06-01', areaAfterTheChange: { 1: 290 }, percentWhenFirstUsedBefore1987: 4 };
  const amountsWithHome = (rowOfTheHome: HomeUsedForBusinessRow) => amountsOfReturn({ homesUsedForBusiness: [rowOfTheHome], scheduleCBusinesses: [businessWithHomeFacts(1, {})] });
  expectSameValue('line 30 without hidden answers', amountsWithHome(homeWithoutHiddenAnswers).line30ByBusiness, [2000]);
  expectSameValue('amounts with hidden answers', amountsWithHome(homeWithHiddenAnswers), amountsWithHome(homeWithoutHiddenAnswers));
  if (promisesThatWereBroken.length > 0) {
    console.error(`${promisesThatWereBroken.length} promise(s) about the facts of a home saved earlier are broken:\n  ${promisesThatWereBroken.join('\n  ')}`);
    process.exit(1);
  }
  console.log('✓ Facts of a home saved with a business move to the list of homes once, with nothing lost and the same return; answers no longer asked have no effect.');
}
void runChecks();
