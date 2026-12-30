/**
 * A home that also serves a business or is also rented: its interest and taxes are divided among Form 8829, Schedule E and
 * Schedule A, and no dollar is deducted twice. This file figures many returns with one home for business, one rented home
 * and other taxes, changing one fact at a time, and checks what the instructions promise for each:
 *
 * - it holds too when the rental is a part of the home used for business, and then for the expenses both forms share;
 * - the business, rental and personal parts of the interest and of the taxes add up to what was paid, never more;
 * - itemizing, lines 5e of Schedule A, 11 of Form 8829 and 2b of Worksheet 5-1 together stay within the limit;
 * - the limits that the forms used are the ones the finished return gives (none higher);
 * - a state that figures the mortgage interest itself (California) deducts the same personal part;
 * - the choice left to the app gives the better of the two returns, and exactly that return.
 */
import { loadAllRateTables } from '../rate-tables.js';
import { calculateTaxes } from '../tax-engine.js';
import type { TaxCalculationSummary } from '../types.js';
import { makeState } from './helpers.js';

const INTEREST_OF_HOME = 24000;
const TAXES_OF_HOME = 9000;
const INTEREST_OF_RENTED_HOME = 11000;
const TAXES_OF_RENTED_HOME = 5000;
const UTILITIES_OF_HOME = 6000;
const promisesThatWereBroken: string[] = [];
let checkedReturnCount = 0;
const roundedToWholeCents = (amountToBeRounded: number) => Math.round(amountToBeRounded * 100) / 100;

interface FactsVaried {
  taxReturnYear: number; filingStatus: string; wages: number; otherStateTaxes: number; grossIncome: number; rentsReceived: number; personalUseDays: number;
  placeOfInterestAndTaxes: string; homeExpenseMethod: string; isLoanLinked: boolean; ownerOfBusiness: string; hasSecondBusiness: boolean; partOfYearInBusinessUse: string; daycareRoomsUse: string;
  isRentalPartOfHome: boolean; percentOfHomeRented: number | undefined; isFirstUsedThisYear: boolean; periodOfInterestAndTaxesEntered: string; directTaxesOfHome: number;
}
const FACTS_USUALLY_ENTERED: FactsVaried = {
  taxReturnYear: 2025, filingStatus: 'married_joint', wages: 150000, otherStateTaxes: 9000, grossIncome: 60000, rentsReceived: 9000, personalUseDays: 40,
  placeOfInterestAndTaxes: 'onlyHere', homeExpenseMethod: 'actualExpenses', isLoanLinked: false, ownerOfBusiness: 'taxpayer', hasSecondBusiness: false, partOfYearInBusinessUse: '', daycareRoomsUse: '',
  isRentalPartOfHome: false, percentOfHomeRented: undefined, isFirstUsedThisYear: false, periodOfInterestAndTaxesEntered: '', directTaxesOfHome: 0,
};

/** What was paid. A rental that is a part of the home has no payments of its own; a second loan is on the same home. */
const paidInYear = ({ isRentalPartOfHome, isLoanLinked, directTaxesOfHome }: FactsVaried) => {
  const hasPaymentsOfRental = !isRentalPartOfHome || isLoanLinked;
  return { interestPaid: INTEREST_OF_HOME + (hasPaymentsOfRental ? INTEREST_OF_RENTED_HOME : 0), taxesPaid: TAXES_OF_HOME + directTaxesOfHome + (hasPaymentsOfRental ? TAXES_OF_RENTED_HOME : 0) };
};

function returnWith(factsOfTheReturn: FactsVaried, deductionMethod: string): TaxCalculationSummary {
  const { isLoanLinked, placeOfInterestAndTaxes } = factsOfTheReturn;
  const isOnScheduleAToo = placeOfInterestAndTaxes === 'wholeAmountOnScheduleA' && !isLoanLinked;
  const amountsTypedWithProperty = (interestPaidInYear: number, taxesPaidInYear: number, fieldForTheInterest: string, fieldForTheTaxes: string) => (isLoanLinked ? {} : { [fieldForTheInterest]: interestPaidInYear, [fieldForTheTaxes]: taxesPaidInYear });
  return calculateTaxes(makeState({
    year: factsOfTheReturn.taxReturnYear, filingStatus: factsOfTheReturn.filingStatus, residentState: 'CA', deductionMethod, w2s: [{ box1: factsOfTheReturn.wages }],
    itemizedDeductions: {
      stateLocalIncomeTaxPaid: factsOfTheReturn.otherStateTaxes, charity: 8000, ...(isOnScheduleAToo ? { mortgageInterest: paidInYear(factsOfTheReturn).interestPaid, realEstateTax: paidInYear(factsOfTheReturn).taxesPaid } : {}),
      form1098s: isLoanLinked ? [
        { id: 1, lender: 'Bank', mortgageInterest: INTEREST_OF_HOME, realEstateTaxes: TAXES_OF_HOME, averageBalance: 200000, debtCategory: 'after_dec_15_2017', propertySecuringLoan: 'home:1' },
        { id: 2, lender: 'Bank', mortgageInterest: INTEREST_OF_RENTED_HOME, realEstateTaxes: TAXES_OF_RENTED_HOME, averageBalance: 100000, debtCategory: 'after_dec_15_2017', propertySecuringLoan: 'rental:1' },
      ] : [],
    },
    otherIncome: {
      scheduleCBusinesses: [{ id: 1, name: 'First', owner: factsOfTheReturn.ownerOfBusiness, otherReceipts: factsOfTheReturn.grossIncome }, ...(factsOfTheReturn.hasSecondBusiness ? [{ id: 2, name: 'Second', owner: 'spouse', otherReceipts: 20000 }] : [])],
      homesUsedForBusiness: [{
        id: 1, homeExpenseMethod: factsOfTheReturn.homeExpenseMethod, totalAreaOfHome: 2000, areaUsedOnlyForBusiness: { 1: 250, 2: factsOfTheReturn.hasSecondBusiness ? 150 : 0 }, utilitiesIndirect: UTILITIES_OF_HOME, homeBasis: 300000, landValue: 50000, dateFirstUsedForBusiness: factsOfTheReturn.isFirstUsedThisYear ? `${factsOfTheReturn.taxReturnYear}-04-10` : '2019-01-05', periodOfInterestAndTaxesEntered: factsOfTheReturn.periodOfInterestAndTaxesEntered, realEstateTaxesDirect: factsOfTheReturn.directTaxesOfHome,
        placeOfInterestAndTaxes, partOfYearInBusinessUse: factsOfTheReturn.partOfYearInBusinessUse, lastDayOfBusinessUse: `${factsOfTheReturn.taxReturnYear}-08-20`, daycareRoomsUse: factsOfTheReturn.daycareRoomsUse, areaSharedWithFamily: { 1: 600 }, daycareHoursInYear: 2500,
        ...amountsTypedWithProperty(INTEREST_OF_HOME, TAXES_OF_HOME, 'mortgageInterestIndirect', 'realEstateTaxesIndirect'),
      }],
      rentalProperties: [{
        id: 1, address: 'Lake house', fairRentalDays: 90, personalUseDays: factsOfTheReturn.personalUseDays, rentsReceived: factsOfTheReturn.rentsReceived, utilities: 2000, depreciation: 4000, placeOfInterestAndTaxes,
        ...(factsOfTheReturn.isRentalPartOfHome ? { homeThisRentalIsPartOf: 'home:1', percentOfHomeRented: factsOfTheReturn.percentOfHomeRented } : amountsTypedWithProperty(INTEREST_OF_RENTED_HOME, TAXES_OF_RENTED_HOME, 'mortgageInterest', 'taxes')),
      }],
    },
  } as never));
}

function checkReturn(nameOfReturn: string, factsOfTheReturn: FactsVaried): void {
  const returnsFiguredEachWay = { standard: returnWith(factsOfTheReturn, 'standard'), itemized: returnWith(factsOfTheReturn, 'itemized'), auto: returnWith(factsOfTheReturn, 'auto') };
  (Object.keys(returnsFiguredEachWay) as (keyof typeof returnsFiguredEachWay)[]).forEach(deductionMethod => {
    checkedReturnCount++;
    const returnFiguredThisWay = returnsFiguredEachWay[deductionMethod];
    const expectPromiseKept = (isPromiseKept: boolean, promiseToTheFiler: string) => { if (!isPromiseKept) promisesThatWereBroken.push(`${nameOfReturn}, ${deductionMethod}: ${promiseToTheFiler}`); };
    const isDeductionItemized = returnFiguredThisWay.itemizedCalc.chosenMethod === 'itemized';
    const formLinesOfHomes = (returnFiguredThisWay.homesUsedForBusiness || []).flatMap(figuredHomeOfPerson => (figuredHomeOfPerson.form8829 ? [figuredHomeOfPerson.form8829.lines] : []));
    const worksheetsOfOneBusiness = (lineWithinLimits: string, lineOverLimits: string) => formLinesOfHomes.reduce((totalSoFar, linesOfForm8829) => totalSoFar + linesOfForm8829[`${lineWithinLimits}a`] + linesOfForm8829[`${lineOverLimits}a`] + (linesOfForm8829[`${lineWithinLimits}b`] + linesOfForm8829[`${lineOverLimits}b`]) * linesOfForm8829['7'] / 100, 0);
    const [figuredRentalProperty] = returnFiguredThisWay.rentalProperties!;
    const { worksheet51 } = figuredRentalProperty;
    const sumOfRentalParts = (scheduleELine: string, lineWithinLimits: string, lineOverLimits: string) => (worksheet51 ? worksheet51[lineWithinLimits] + worksheet51[lineOverLimits] : figuredRentalProperty.lines[scheduleELine]);
    const scheduleALines = returnFiguredThisWay.itemizedCalc.scheduleALines!;
    const sumOfInterestParts = worksheetsOfOneBusiness('10', '16') + sumOfRentalParts('12', '2a', '4b') + scheduleALines['8a'] + scheduleALines['8b'];
    const sumOfTaxParts = worksheetsOfOneBusiness('11', '17') + sumOfRentalParts('16', '2b', '4c') + scheduleALines['5b'];
    // The rented home is no second home when personal use is short: that part of the interest is lost.
    const personalInterestLost = figuredRentalProperty.usedAsHome || factsOfTheReturn.isRentalPartOfHome ? 0 : INTEREST_OF_RENTED_HOME * factsOfTheReturn.personalUseDays / (90 + factsOfTheReturn.personalUseDays);
    const { interestPaid, taxesPaid } = paidInYear(factsOfTheReturn);
    const interestPaidInYear = interestPaid - personalInterestLost;
    if (factsOfTheReturn.placeOfInterestAndTaxes !== 'personalPartOnScheduleA' || factsOfTheReturn.isLoanLinked) {
      expectPromiseKept(Math.abs(sumOfInterestParts - interestPaidInYear) < 0.04, `the parts of the interest add up to ${roundedToWholeCents(sumOfInterestParts)}, paid ${roundedToWholeCents(interestPaidInYear)}`);
      expectPromiseKept(Math.abs(sumOfTaxParts - taxesPaid) < 0.04, `the parts of the taxes add up to ${roundedToWholeCents(sumOfTaxParts)}, paid ${taxesPaid}`);
    }
    if (figuredRentalProperty.expensesSharedWithHome) {
      const utilitiesInBusiness = formLinesOfHomes.reduce((totalSoFar, linesOfForm8829) => totalSoFar + linesOfForm8829['21b'] * linesOfForm8829['7'] / 100, 0);
      const utilitiesInRental = (figuredRentalProperty.expensesSharedWithHome.partOfRentedArea17 || 0) * figuredRentalProperty.rentalUsePercentage;
      expectPromiseKept(utilitiesInBusiness + utilitiesInRental <= UTILITIES_OF_HOME + 0.02, `utilities deducted are ${roundedToWholeCents(utilitiesInBusiness + utilitiesInRental)}, paid ${UTILITIES_OF_HOME}`);
    }
    const limitsTheFormsUsed = returnFiguredThisWay.homeDeductionLimitsUsed!;
    const limitsTheReturnGives = returnFiguredThisWay.homeDeductionLimitsFigured!;
    const taxesWithinLimit = formLinesOfHomes.reduce((totalSoFar, linesOfForm8829) => totalSoFar + linesOfForm8829['11a'] + linesOfForm8829['11b'] * linesOfForm8829['7'] / 100, 0) + (figuredRentalProperty.usedAsHome ? worksheet51?.['2b'] || 0 : 0);
    if (isDeductionItemized) {
      expectPromiseKept(taxesWithinLimit + scheduleALines['5e'] <= limitsTheReturnGives.stateAndLocalTaxLimit + 0.02, `taxes within the limit add up to ${roundedToWholeCents(taxesWithinLimit + scheduleALines['5e'])}, limit ${limitsTheReturnGives.stateAndLocalTaxLimit}`);
      if (formLinesOfHomes.length > 0 || figuredRentalProperty.usedAsHome) expectPromiseKept(limitsTheFormsUsed.stateAndLocalTaxLimit <= limitsTheReturnGives.stateAndLocalTaxLimit + 0.01 && limitsTheFormsUsed.personalStateAndLocalTaxes >= limitsTheReturnGives.personalStateAndLocalTaxes - 0.01, `limits used ${JSON.stringify(limitsTheFormsUsed)}, figured ${JSON.stringify(limitsTheReturnGives)}`);
    } else expectPromiseKept(taxesWithinLimit === 0 && formLinesOfHomes.every(linesOfForm8829 => linesOfForm8829['10a'] + linesOfForm8829['10b'] === 0), 'with the standard deduction nothing is on lines 10, 11 or 2b');
  });
  const { standard, itemized, auto } = returnsFiguredEachWay;
  // The loans are under the federal and the California limit on home debt, so both deduct the same interest.
  const interestOnScheduleA = Math.round(itemized.itemizedCalc.scheduleALines!['8a'] + itemized.itemizedCalc.scheduleALines!['8b']);
  const interestInCalifornia = itemized.stateReturnsCalc?.[0]?.lines?.['CA-II-8'];
  if (interestInCalifornia !== interestOnScheduleA) promisesThatWereBroken.push(`${nameOfReturn}: California deducts ${interestInCalifornia} of mortgage interest, Schedule A ${interestOnScheduleA}`);
  const refundsOfReturns = [standard, itemized].map(returnFiguredThisWay => returnFiguredThisWay.finalResultCalc.netDifference);
  if (auto.finalResultCalc.netDifference !== Math.max(...refundsOfReturns)) promisesThatWereBroken.push(`${nameOfReturn}: left to the app the return gives ${auto.finalResultCalc.netDifference}, chosen ones ${refundsOfReturns.join(' and ')}`);
  const returnThatWasKept = auto.itemizedCalc.chosenMethod === 'itemized' ? itemized : standard;
  if (JSON.stringify([auto.agiCalc.result, auto.homesUsedForBusiness, auto.rentalProperties, auto.itemizedCalc.scheduleALines]) !== JSON.stringify([returnThatWasKept.agiCalc.result, returnThatWasKept.homesUsedForBusiness, returnThatWasKept.rentalProperties, returnThatWasKept.itemizedCalc.scheduleALines])) promisesThatWereBroken.push(`${nameOfReturn}: the return left to the app isn't the one with the deduction it chose`);
}

const FACTS_TO_TRY: { [K in keyof FactsVaried]: FactsVaried[K][] } = {
  taxReturnYear: [2024, 2026], filingStatus: ['single', 'married_separate', 'head_of_household'], wages: [0, 30000, 249000, 430000, 470000, 520000, 620000], otherStateTaxes: [0, 2000, 30000, 38000, 60000], grossIncome: [0, 1000, 5000, 12000],
  rentsReceived: [0, 3000, 30000], personalUseDays: [0, 5, 20, 200], placeOfInterestAndTaxes: ['wholeAmountOnScheduleA', 'personalPartOnScheduleA'], homeExpenseMethod: ['simplifiedMethod'], isLoanLinked: [true], ownerOfBusiness: ['spouse'],
  hasSecondBusiness: [true], partOfYearInBusinessUse: ['partOfYear'], daycareRoomsUse: ['sharedWithFamily'],
  isRentalPartOfHome: [true], percentOfHomeRented: [35, 100], isFirstUsedThisYear: [true], periodOfInterestAndTaxesEntered: ['onlyBusinessUse'], directTaxesOfHome: [1200],
};

loadAllRateTables().then(() => {
  const factsWithEachValue = (Object.keys(FACTS_TO_TRY) as (keyof FactsVaried)[]).flatMap(nameOfFact => (FACTS_TO_TRY[nameOfFact] as unknown[]).map(valueToTry => [nameOfFact, valueToTry] as [keyof FactsVaried, unknown]));
  // Each fact by itself, and each pair of facts.
  checkReturn('usual facts', FACTS_USUALLY_ENTERED);
  factsWithEachValue.forEach(([nameOfFact, valueToTry], i) => {
    checkReturn(`${nameOfFact} ${valueToTry}`, { ...FACTS_USUALLY_ENTERED, [nameOfFact]: valueToTry } as FactsVaried);
    factsWithEachValue.slice(i + 1).filter(([nameOfOtherFact]) => nameOfOtherFact !== nameOfFact).forEach(([nameOfOtherFact, otherValue]) => {
      checkReturn(`${nameOfFact} ${valueToTry}, ${nameOfOtherFact} ${otherValue}`, { ...FACTS_USUALLY_ENTERED, [nameOfFact]: valueToTry, [nameOfOtherFact]: otherValue } as FactsVaried);
    });
  });
  // The rental as a part of the home, with each pair of the other facts.
  factsWithEachValue.forEach(([nameOfFact, valueToTry], i) => factsWithEachValue.slice(i + 1).filter(([nameOfOtherFact]) => nameOfOtherFact !== nameOfFact).forEach(([nameOfOtherFact, otherValue]) => {
    if ([nameOfFact, nameOfOtherFact].some(nameToSkip => ['isRentalPartOfHome', 'wages', 'filingStatus'].includes(nameToSkip))) return;
    checkReturn(`rental in the home, ${nameOfFact} ${valueToTry}, ${nameOfOtherFact} ${otherValue}`, { ...FACTS_USUALLY_ENTERED, isRentalPartOfHome: true, [nameOfFact]: valueToTry, [nameOfOtherFact]: otherValue } as FactsVaried);
  }));
  if (promisesThatWereBroken.length > 0) {
    console.error(`${promisesThatWereBroken.length} promise(s) about homes with two uses broken:\n  ${promisesThatWereBroken.slice(0, 40).join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ ${checkedReturnCount} returns with a home for business and a rented home deduct each dollar of interest and taxes once, within the limits, and settle on the better deduction.`);
}).catch(testError => { console.error(testError); process.exit(1); });
