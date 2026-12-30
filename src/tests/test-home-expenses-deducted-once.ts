/**
 * A home that also serves a business or is also rented: its interest and taxes are divided among Form 8829, Schedule E and
 * Schedule A, and no dollar is deducted twice. This file figures many returns with one home for business, one rented home
 * and other taxes, changing one fact at a time, and checks what the instructions promise for each:
 *
 * - the business, rental and personal parts of the interest and of the taxes add up to what was paid, never more;
 * - itemizing, lines 5e of Schedule A, 11 of Form 8829 and 2b of Worksheet 5-1 together stay within the limit;
 * - the limits that the forms used are the ones the finished return gives (none higher);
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
const promisesBroken: string[] = [];
let checkedReturnCount = 0;
const inCents = (dollarAmount: number) => Math.round(dollarAmount * 100) / 100;

interface FactsVaried {
  taxReturnYear: number; filingStatus: string; wages: number; otherStateTaxes: number; grossIncome: number; rentsReceived: number; personalUseDays: number;
  placeOfInterestAndTaxes: string; homeExpenseMethod: string; isLoanLinked: boolean; ownerOfBusiness: string; hasSecondBusiness: boolean; partOfYearInBusinessUse: string; daycareRoomsUse: string;
}
const USUAL_FACTS: FactsVaried = {
  taxReturnYear: 2025, filingStatus: 'married_joint', wages: 150000, otherStateTaxes: 9000, grossIncome: 60000, rentsReceived: 9000, personalUseDays: 40,
  placeOfInterestAndTaxes: 'onlyHere', homeExpenseMethod: 'actualExpenses', isLoanLinked: false, ownerOfBusiness: 'taxpayer', hasSecondBusiness: false, partOfYearInBusinessUse: '', daycareRoomsUse: '',
};

function returnWith(facts: FactsVaried, deductionMethod: string): TaxCalculationSummary {
  const { isLoanLinked, placeOfInterestAndTaxes } = facts;
  const isOnScheduleAToo = placeOfInterestAndTaxes === 'wholeAmountOnScheduleA' && !isLoanLinked;
  const typedWith = (interestPaid: number, taxesPaid: number, interestKey: string, taxesKey: string) => (isLoanLinked ? {} : { [interestKey]: interestPaid, [taxesKey]: taxesPaid });
  return calculateTaxes(makeState({
    year: facts.taxReturnYear, filingStatus: facts.filingStatus, deductionMethod, w2s: [{ box1: facts.wages }],
    itemizedDeductions: {
      stateLocalIncomeTaxPaid: facts.otherStateTaxes, charity: 8000, ...(isOnScheduleAToo ? { mortgageInterest: INTEREST_OF_HOME + INTEREST_OF_RENTED_HOME, realEstateTax: TAXES_OF_HOME + TAXES_OF_RENTED_HOME } : {}),
      form1098s: isLoanLinked ? [
        { id: 1, lender: 'Bank', mortgageInterest: INTEREST_OF_HOME, realEstateTaxes: TAXES_OF_HOME, averageBalance: 200000, debtCategory: 'after_dec_15_2017', propertySecuringLoan: 'home:1' },
        { id: 2, lender: 'Bank', mortgageInterest: INTEREST_OF_RENTED_HOME, realEstateTaxes: TAXES_OF_RENTED_HOME, averageBalance: 100000, debtCategory: 'after_dec_15_2017', propertySecuringLoan: 'rental:1' },
      ] : [],
    },
    otherIncome: {
      scheduleCBusinesses: [{ id: 1, name: 'First', owner: facts.ownerOfBusiness, otherReceipts: facts.grossIncome }, ...(facts.hasSecondBusiness ? [{ id: 2, name: 'Second', owner: 'spouse', otherReceipts: 20000 }] : [])],
      homesUsedForBusiness: [{
        id: 1, homeExpenseMethod: facts.homeExpenseMethod, totalAreaOfHome: 2000, areaUsedOnlyForBusiness: { 1: 250, 2: facts.hasSecondBusiness ? 150 : 0 }, utilitiesIndirect: 6000, homeBasis: 300000, landValue: 50000, dateFirstUsedForBusiness: '2019-01-05',
        placeOfInterestAndTaxes, partOfYearInBusinessUse: facts.partOfYearInBusinessUse, lastDayOfBusinessUse: `${facts.taxReturnYear}-08-20`, daycareRoomsUse: facts.daycareRoomsUse, areaSharedWithFamily: { 1: 600 }, daycareHoursInYear: 2500,
        ...typedWith(INTEREST_OF_HOME, TAXES_OF_HOME, 'mortgageInterestIndirect', 'realEstateTaxesIndirect'),
      }],
      rentalProperties: [{
        id: 1, address: 'Lake house', fairRentalDays: 90, personalUseDays: facts.personalUseDays, rentsReceived: facts.rentsReceived, utilities: 2000, depreciation: 4000, placeOfInterestAndTaxes,
        ...typedWith(INTEREST_OF_RENTED_HOME, TAXES_OF_RENTED_HOME, 'mortgageInterest', 'taxes'),
      }],
    },
  } as never));
}

function checkReturn(nameOfReturn: string, facts: FactsVaried): void {
  const figuredReturns = { standard: returnWith(facts, 'standard'), itemized: returnWith(facts, 'itemized'), auto: returnWith(facts, 'auto') };
  (Object.keys(figuredReturns) as (keyof typeof figuredReturns)[]).forEach(deductionMethod => {
    checkedReturnCount++;
    const figuredReturn = figuredReturns[deductionMethod];
    const expectTrue = (isPromiseKept: boolean, promiseMade: string) => { if (!isPromiseKept) promisesBroken.push(`${nameOfReturn}, ${deductionMethod}: ${promiseMade}`); };
    const isItemized = figuredReturn.itemizedCalc.chosenMethod === 'itemized';
    const formLinesOfHomes = (figuredReturn.homesUsedForBusiness || []).flatMap(figuredHome => (figuredHome.form8829 ? [figuredHome.form8829.lines] : []));
    const ofBusiness = (lineWithinLimits: string, lineOverLimits: string) => formLinesOfHomes.reduce((totalSoFar, formLines) => totalSoFar + formLines[`${lineWithinLimits}a`] + formLines[`${lineOverLimits}a`] + (formLines[`${lineWithinLimits}b`] + formLines[`${lineOverLimits}b`]) * formLines['7'] / 100, 0);
    const [rentalResult] = figuredReturn.rentalProperties!;
    const { worksheet51 } = rentalResult;
    const ofRental = (scheduleELine: string, lineWithinLimits: string, lineOverLimits: string) => (worksheet51 ? worksheet51[lineWithinLimits] + worksheet51[lineOverLimits] : rentalResult.lines[scheduleELine]);
    const scheduleALines = figuredReturn.itemizedCalc.scheduleALines!;
    const interestDivided = ofBusiness('10', '16') + ofRental('12', '2a', '4b') + scheduleALines['8a'] + scheduleALines['8b'];
    const taxesDivided = ofBusiness('11', '17') + ofRental('16', '2b', '4c') + scheduleALines['5b'];
    // The rented home is no second home when personal use is short: that part of the interest is lost.
    const personalInterestLost = rentalResult.usedAsHome ? 0 : INTEREST_OF_RENTED_HOME * facts.personalUseDays / (90 + facts.personalUseDays);
    const interestPaid = INTEREST_OF_HOME + INTEREST_OF_RENTED_HOME - personalInterestLost;
    if (facts.placeOfInterestAndTaxes !== 'personalPartOnScheduleA' || facts.isLoanLinked) {
      expectTrue(Math.abs(interestDivided - interestPaid) < 0.04, `the parts of the interest add up to ${inCents(interestDivided)}, paid ${inCents(interestPaid)}`);
      expectTrue(Math.abs(taxesDivided - TAXES_OF_HOME - TAXES_OF_RENTED_HOME) < 0.04, `the parts of the taxes add up to ${inCents(taxesDivided)}, paid ${TAXES_OF_HOME + TAXES_OF_RENTED_HOME}`);
    }
    const limitUsed = figuredReturn.homeDeductionLimitsUsed!;
    const limitFigured = figuredReturn.homeDeductionLimitsFigured!;
    const taxesWithinLimit = formLinesOfHomes.reduce((totalSoFar, formLines) => totalSoFar + formLines['11a'] + formLines['11b'] * formLines['7'] / 100, 0) + (rentalResult.usedAsHome ? worksheet51?.['2b'] || 0 : 0);
    if (isItemized) {
      expectTrue(taxesWithinLimit + scheduleALines['5e'] <= limitFigured.stateAndLocalTaxLimit + 0.02, `taxes within the limit add up to ${inCents(taxesWithinLimit + scheduleALines['5e'])}, limit ${limitFigured.stateAndLocalTaxLimit}`);
      if (formLinesOfHomes.length > 0 || rentalResult.usedAsHome) expectTrue(limitUsed.stateAndLocalTaxLimit <= limitFigured.stateAndLocalTaxLimit + 0.01 && limitUsed.personalStateAndLocalTaxes >= limitFigured.personalStateAndLocalTaxes - 0.01, `limits used ${JSON.stringify(limitUsed)}, figured ${JSON.stringify(limitFigured)}`);
    } else expectTrue(taxesWithinLimit === 0 && formLinesOfHomes.every(formLines => formLines['10a'] + formLines['10b'] === 0), 'with the standard deduction nothing is on lines 10, 11 or 2b');
  });
  const { standard, itemized, auto } = figuredReturns;
  const refundsOfReturns = [standard, itemized].map(figuredReturn => figuredReturn.finalResultCalc.netDifference);
  if (auto.finalResultCalc.netDifference !== Math.max(...refundsOfReturns)) promisesBroken.push(`${nameOfReturn}: left to the app the return gives ${auto.finalResultCalc.netDifference}, chosen ones ${refundsOfReturns.join(' and ')}`);
  const returnKept = auto.itemizedCalc.chosenMethod === 'itemized' ? itemized : standard;
  if (JSON.stringify([auto.agiCalc.result, auto.homesUsedForBusiness, auto.rentalProperties, auto.itemizedCalc.scheduleALines]) !== JSON.stringify([returnKept.agiCalc.result, returnKept.homesUsedForBusiness, returnKept.rentalProperties, returnKept.itemizedCalc.scheduleALines])) promisesBroken.push(`${nameOfReturn}: the return left to the app isn't the one with the deduction it chose`);
}

const FACTS_TO_TRY: { [K in keyof FactsVaried]: FactsVaried[K][] } = {
  taxReturnYear: [2024, 2026], filingStatus: ['single', 'married_separate', 'head_of_household'], wages: [0, 30000, 249000, 430000, 470000, 520000, 620000], otherStateTaxes: [0, 2000, 30000, 38000, 60000], grossIncome: [0, 1000, 5000, 12000],
  rentsReceived: [0, 3000, 30000], personalUseDays: [0, 5, 20, 200], placeOfInterestAndTaxes: ['wholeAmountOnScheduleA', 'personalPartOnScheduleA'], homeExpenseMethod: ['simplifiedMethod'], isLoanLinked: [true], ownerOfBusiness: ['spouse'],
  hasSecondBusiness: [true], partOfYearInBusinessUse: ['partOfYear'], daycareRoomsUse: ['sharedWithFamily'],
};

loadAllRateTables().then(() => {
  const factsTogether = (Object.keys(FACTS_TO_TRY) as (keyof FactsVaried)[]).flatMap(nameOfFact => (FACTS_TO_TRY[nameOfFact] as unknown[]).map(valueToTry => [nameOfFact, valueToTry] as [keyof FactsVaried, unknown]));
  // Each fact by itself, and each pair of facts.
  checkReturn('usual facts', USUAL_FACTS);
  factsTogether.forEach(([nameOfFact, valueToTry], i) => {
    checkReturn(`${nameOfFact} ${valueToTry}`, { ...USUAL_FACTS, [nameOfFact]: valueToTry } as FactsVaried);
    factsTogether.slice(i + 1).filter(([nameOfOtherFact]) => nameOfOtherFact !== nameOfFact).forEach(([nameOfOtherFact, otherValue]) => {
      checkReturn(`${nameOfFact} ${valueToTry}, ${nameOfOtherFact} ${otherValue}`, { ...USUAL_FACTS, [nameOfFact]: valueToTry, [nameOfOtherFact]: otherValue } as FactsVaried);
    });
  });
  if (promisesBroken.length > 0) {
    console.error(`${promisesBroken.length} promise(s) about homes with two uses broken:\n  ${promisesBroken.slice(0, 40).join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ ${checkedReturnCount} returns with a home for business and a rented home deduct each dollar of interest and taxes once, within the limits, and settle on the better deduction.`);
}).catch(testError => { console.error(testError); process.exit(1); });
