/**
 * Schedule C lines 30 and 31 of all the return's businesses together, because a home can serve several businesses, a
 * business can have several homes in a year, and one person's businesses share the limits: one Form 8829 or one simplified
 * method for each person in each home.
 *
 * Sources, read 2026-12-30: Instructions for Form 8829 (2024, 2025, 2026): line 8 (the income from the home: line 29 and
 * the gains and losses of Forms 4797 and 8949; with income from another place, the home's part of the gross income less
 * all of line 28), line 36 ("allocate the amount shown on line 36 to each business using any method that is reasonable");
 * Instructions for Schedule C, line 30 (the same income limit for the simplified method, and only one home for it).
 */
import { dollarsAndCents } from './amount-text.js';
import { amountNotBelowZero as amount, isAmountEntered, roundToWholeCents as r2 } from './entered-amounts.js';
import { computeForm8829, Form8829Result, timeShareOfDirectExpenses } from './form8829.js';
import { costsOfLinkedLoans, HomeDeductionLimits, NoteOnHomes, PropertyWithBothUses } from './home-interest-and-taxes.js';
import { allowedAreaByBusiness, simplifiedMethodWorksheet } from './home-simplified-method.js';
import { areaOfBusinessInHome, businessPercentLinesOfHome, daycareTimeOfHome, isBusinessInHome, keyOfHomeActivity, nameOfHome, periodOfBusinessUse, usesSimplifiedMethod } from './homes-used-for-business.js';
import type { MortgageLoanResult } from './itemized.js';
import type { HomeUsedForBusinessRow, PersonRole, ScheduleCBusiness, ScheduleCResult, TaxYear } from './types.js';

/** One business's part of Form 8829 line 8, or line 1 of the Simplified Method Worksheet. */
export interface BusinessInHome { idOfTheBusiness: number; nameOfBusiness: string; incomeFromHomeLines: Record<string, number>; simplifiedWorksheet?: Record<string, number>; deductionOfBusiness: number; divisionOfDeduction?: Record<string, number> }

export interface FiguredHomeOfPerson {
  keyOfHome: string;
  nameOfHome: string;
  personOfBusinesses: PersonRole;
  isSimplifiedMethod: boolean;
  businessesInHome: BusinessInHome[];
  form8829?: Form8829Result;
  /** Carried to next year: Form 8829 lines 43 and 44, or lines 6a and 6b of the Simplified Method Worksheet. */
  operatingExpenseCarryover: number;
  depreciationCarryover: number;
}

export interface BusinessesInHomesInput {
  taxReturnYear: TaxYear;
  isMarriedFilingSeparately: boolean;
  rowsOfTheBusinesses: ScheduleCBusiness[];
  rowsOfTheHomes: HomeUsedForBusinessRow[];
  /** Each business's Schedule C up to line 29. */
  scheduleCsToLine29: ScheduleCResult[];
  /** Form 4797 gains and losses, by activity ('business:<id>' or 'home:<id>'). */
  propertyGainsByActivity: Record<string, { gainsOfBusiness: number; lossesOfBusiness: number }>;
  loansOfReturn: MortgageLoanResult[];
  isReturnItemizing: boolean;
  limitsOfScheduleA: HomeDeductionLimits;
  depreciationOfHomeImprovements: (keyOfHome: string) => number;
}

export interface FiguredBusinessesInHomes {
  figuredScheduleCs: ScheduleCResult[];
  figuredHomesOfPersons: FiguredHomeOfPerson[];
  stateAndLocalTaxLimitUsed: number;
  propertiesWithBothUses: PropertyWithBothUses[];
  /** Line 7 of Form 8829 for all the businesses in the home, from 0 to 1. */
  shareOfAreaInBusiness: Record<string, number>;
  notesOnHomes: NoteOnHomes[];
}

/** The gross income limit of one business in one home. */
function incomeOfBusinessFromHome(input: BusinessesInHomesInput, rowOfTheHome: HomeUsedForBusinessRow, figuredScheduleC: ScheduleCResult): Record<string, number> {
  const { rowsOfTheHomes, taxReturnYear } = input;
  const homesOfBusiness = rowsOfTheHomes.filter(otherHomeRow => isBusinessInHome(otherHomeRow, figuredScheduleC.id));
  const daysInHome = (homeToCount: HomeUsedForBusinessRow) => periodOfBusinessUse(homeToCount, taxReturnYear).daysOfBusinessUse;
  const daysInAllHomes = homesOfBusiness.reduce((daysSoFar, otherHomeRow) => daysSoFar + daysInHome(otherHomeRow), 0);
  // One business in several homes in the year: each home has the income and expenses of its days, unless entered.
  const percentWhenEmpty = homesOfBusiness.length > 1 && daysInAllHomes > 0 ? r2(daysInHome(rowOfTheHome) / daysInAllHomes * 100) : 100;
  const percentEnteredOrUsual = (percentsByBusiness: Record<string, number> | undefined) => {
    const percentEnteredByFiler = percentsByBusiness?.[String(figuredScheduleC.id)];
    return isAmountEntered(percentEnteredByFiler) ? Math.min(100, amount(percentEnteredByFiler)) : percentWhenEmpty;
  };
  const { gainsOfBusiness = 0, lossesOfBusiness = 0 } = input.propertyGainsByActivity[`business:${figuredScheduleC.id}`] || {};
  const incomeFromHomeLines: Record<string, number> = {
    grossIncomeOfBusiness: figuredScheduleC.lines['7'], gainsOfBusiness, percentOfIncomeFromHome: percentEnteredOrUsual(rowOfTheHome.percentOfIncomeFromHome),
    otherExpensesOfBusiness: figuredScheduleC.lines['28'], lossesOfBusiness, percentOfExpensesDuringUse: percentEnteredOrUsual(rowOfTheHome.percentOfExpensesDuringUse),
  };
  incomeFromHomeLines.incomeFromHome = r2((incomeFromHomeLines.grossIncomeOfBusiness + gainsOfBusiness) * incomeFromHomeLines.percentOfIncomeFromHome / 100 - (incomeFromHomeLines.otherExpensesOfBusiness + lossesOfBusiness) * incomeFromHomeLines.percentOfExpensesDuringUse / 100);
  return incomeFromHomeLines;
}

/** Divides an amount by weight, in cents; the last one takes what rounding leaves. */
function divideByWeight(amountToDivide: number, weightsOfParts: number[]): number[] {
  const weightOfAllParts = weightsOfParts.reduce((weightSoFar, weightOfPart) => weightSoFar + weightOfPart, 0);
  const amountsOfEachPart = weightsOfParts.map(weightOfPart => (weightOfAllParts > 0 ? r2(amountToDivide * weightOfPart / weightOfAllParts) : 0));
  const indexOfLastPart = weightOfAllParts > 0 ? weightsOfParts.reduce((indexOfLastSoFar, weightOfPart, i) => (weightOfPart > 0 ? i : indexOfLastSoFar), 0) : 0;
  amountsOfEachPart[indexOfLastPart] = r2(amountsOfEachPart[indexOfLastPart] + amountToDivide - amountsOfEachPart.reduce((totalSoFar, amountOfThisPart) => totalSoFar + amountOfThisPart, 0));
  return amountsOfEachPart;
}

export function figureBusinessesInHomes(input: BusinessesInHomesInput): FiguredBusinessesInHomes {
  const { taxReturnYear, rowsOfTheHomes, rowsOfTheBusinesses, scheduleCsToLine29, isReturnItemizing, limitsOfScheduleA, loansOfReturn } = input;
  const figuredHomesOfPersons: FiguredHomeOfPerson[] = [];
  const propertiesWithBothUses: PropertyWithBothUses[] = [];
  const shareOfAreaInBusiness: Record<string, number> = {};
  const notesOnHomes: NoteOnHomes[] = [];
  const addNoteOnHomes = (textOfNote: string) => { notesOnHomes.push({ topicOfNote: 'homeUsedForBusiness', textOfNote }); };
  const personsWithSimplifiedHome: PersonRole[] = [];
  let stateAndLocalTaxLimitUsed = 0;

  rowsOfTheHomes.forEach(rowOfTheHome => {
    const keyOfHome = keyOfHomeActivity(rowOfTheHome);
    const linkedLoanCosts = costsOfLinkedLoans(loansOfReturn, keyOfHome);
    const daycareTimeShare = daycareTimeOfHome(rowOfTheHome, taxReturnYear).shareOfTimeForDaycare;
    const businessesOfHome = scheduleCsToLine29.filter(figuredScheduleC => isBusinessInHome(rowOfTheHome, figuredScheduleC.id));
    const personsInHome = (['taxpayer', 'spouse'] as PersonRole[]).filter(personToCheck => businessesOfHome.some(figuredScheduleC => figuredScheduleC.owner === personToCheck));
    const weightOfBusiness = (figuredScheduleC: ScheduleCResult) => { const { usedOnlyForBusiness, sharedWithFamily } = areaOfBusinessInHome(rowOfTheHome, figuredScheduleC.id); return usedOnlyForBusiness + sharedWithFamily * daycareTimeShare; };
    const weightOfAllBusinesses = businessesOfHome.reduce((weightSoFar, figuredScheduleC) => weightSoFar + weightOfBusiness(figuredScheduleC), 0);
    let percentOfHomeInBusiness = 0;
    const percentOfPerson = (personInHome: PersonRole) => businessPercentLinesOfHome(rowOfTheHome, businessesOfHome.filter(figuredScheduleC => figuredScheduleC.owner === personInHome).map(figuredScheduleC => figuredScheduleC.id), taxReturnYear)['7'];
    const percentOfAllPersons = personsInHome.reduce((percentSoFar, personInHome) => percentSoFar + percentOfPerson(personInHome), 0);
    if (!usesSimplifiedMethod(rowOfTheHome) && businessesOfHome.length > 0 && amount(rowOfTheHome.totalAreaOfHome) <= 0) addNoteOnHomes(`Form 8829 line 2: enter the total area of ${nameOfHome(rowOfTheHome)}. Nothing but its direct expenses is deducted without it.`);

    personsInHome.forEach(personInHome => {
      const businessesOfPerson = businessesOfHome.filter(figuredScheduleC => figuredScheduleC.owner === personInHome);
      const businessIdsOfPerson = businessesOfPerson.map(figuredScheduleC => figuredScheduleC.id);
      const isSpouseSecond = personInHome === 'spouse' && personsInHome.length > 1;
      const operatingExpenseCarryover = amount(isSpouseSecond ? rowOfTheHome.operatingExpenseCarryoverOfSpouse : rowOfTheHome.operatingExpenseCarryover);
      const depreciationCarryover = amount(isSpouseSecond ? rowOfTheHome.depreciationCarryoverOfSpouse : rowOfTheHome.depreciationCarryover);
      const weightOfPerson = businessesOfPerson.reduce((weightSoFar, figuredScheduleC) => weightSoFar + weightOfBusiness(figuredScheduleC), 0);
      const shareOfPerson = weightOfAllBusinesses > 0 ? weightOfPerson / weightOfAllBusinesses : 1 / personsInHome.length;
      const businessesInHome: BusinessInHome[] = businessesOfPerson.map(figuredScheduleC => ({ idOfTheBusiness: figuredScheduleC.id, nameOfBusiness: figuredScheduleC.name, incomeFromHomeLines: incomeOfBusinessFromHome(input, rowOfTheHome, figuredScheduleC), deductionOfBusiness: 0 }));
      const { gainsOfBusiness: gainsOfHome = 0 } = input.propertyGainsByActivity[keyOfHome] || {};
      const capitalGainsOfPerson = r2((amount(rowOfTheHome.capitalGainsOfHomeBusiness) - amount(rowOfTheHome.capitalLossesOfHomeBusiness) + gainsOfHome) * shareOfPerson);
      if (capitalGainsOfPerson !== 0) {
        const { incomeFromHomeLines } = businessesInHome[0];
        incomeFromHomeLines.gainsLessLossesOfHome = capitalGainsOfPerson;
        incomeFromHomeLines.incomeFromHome = r2(incomeFromHomeLines.incomeFromHome + capitalGainsOfPerson);
      }
      const figuredHomeOfPerson: FiguredHomeOfPerson = { keyOfHome, nameOfHome: nameOfHome(rowOfTheHome), personOfBusinesses: personInHome, isSimplifiedMethod: usesSimplifiedMethod(rowOfTheHome), businessesInHome, operatingExpenseCarryover, depreciationCarryover };
      figuredHomesOfPersons.push(figuredHomeOfPerson);
      if (usesSimplifiedMethod(rowOfTheHome)) {
        if (personsWithSimplifiedHome.includes(personInHome)) {
          addNoteOnHomes(`Line 30: only one home can use the simplified method, so nothing is deducted for ${nameOfHome(rowOfTheHome)}. Choose actual expenses for it (Form 8829).`);
          return;
        }
        personsWithSimplifiedHome.push(personInHome);
        const allowedAreasOfBusinesses = allowedAreaByBusiness(rowOfTheHome, businessIdsOfPerson, taxReturnYear);
        businessesInHome.forEach(businessInHome => {
          businessInHome.simplifiedWorksheet = simplifiedMethodWorksheet(rowOfTheHome, allowedAreasOfBusinesses[businessInHome.idOfTheBusiness], businessInHome.incomeFromHomeLines.incomeFromHome, taxReturnYear);
          businessInHome.deductionOfBusiness = businessInHome.simplifiedWorksheet['5'];
        });
        Object.assign(businessesInHome[0].simplifiedWorksheet!, { '6a': operatingExpenseCarryover, '6b': depreciationCarryover });
        if (operatingExpenseCarryover + depreciationCarryover > 0) addNoteOnHomes(`Simplified Method Worksheet lines 6a and 6b: ${dollarsAndCents(operatingExpenseCarryover)} of operating expenses and ${dollarsAndCents(depreciationCarryover)} of depreciation from earlier years are not deducted this year. Keep them for the next year you use actual expenses.`);
        return;
      }
      const percentOfThisPerson = percentOfPerson(personInHome);
      percentOfHomeInBusiness += percentOfThisPerson;
      const form8829 = computeForm8829({
        taxReturnYear, rowOfTheHome, businessIdsOfPerson, isReturnItemizing, isMarriedFilingSeparately: input.isMarriedFilingSeparately,
        incomeFromHome: r2(businessesInHome.reduce((incomeSoFar, businessInHome) => incomeSoFar + businessInHome.incomeFromHomeLines.incomeFromHome, 0)),
        costsOfLinkedLoansOfHome: linkedLoanCosts, taxLimitForHome: { limitsOfScheduleA, limitUsedByOtherHomes: stateAndLocalTaxLimitUsed },
        premiumShareAllowed: limitsOfScheduleA.premiumShareByProperty[keyOfHome] || 0, shareOfDirectExpenses: shareOfPerson,
        depreciationOfImprovements: percentOfAllPersons > 0 ? r2(input.depreciationOfHomeImprovements(keyOfHome) * percentOfThisPerson / percentOfAllPersons) : 0,
        operatingExpenseCarryover, depreciationCarryover,
      });
      stateAndLocalTaxLimitUsed = r2(stateAndLocalTaxLimitUsed + form8829.stateAndLocalTaxLimitUsed);
      figuredHomeOfPerson.form8829 = form8829;
      figuredHomeOfPerson.operatingExpenseCarryover = form8829.lines['43'];
      figuredHomeOfPerson.depreciationCarryover = form8829.lines['44'];
      divideByWeight(form8829.lines['36'], businessesOfPerson.map(weightOfBusiness)).forEach((amountOfThisPart, i) => {
        businessesInHome[i].deductionOfBusiness = amountOfThisPart;
        if (businessesInHome.length > 1) businessesInHome[i].divisionOfDeduction = { deductionOfAllBusinesses: form8829.lines['36'], areaOfBusiness: r2(weightOfBusiness(businessesOfPerson[i])), areaOfAllBusinesses: r2(weightOfPerson), deductionOfBusiness: amountOfThisPart };
      });
      if (businessesInHome.length > 1) addNoteOnHomes(`Form 8829 line 36: ${dollarsAndCents(form8829.lines['36'])} for ${nameOfHome(rowOfTheHome)} is divided among its businesses by area: ${businessesInHome.map(businessInHome => `${businessInHome.nameOfBusiness} ${dollarsAndCents(businessInHome.deductionOfBusiness)}`).join(', ')}.`);
      form8829.notes.forEach(noteForFiler => addNoteOnHomes(noteForFiler));
    });

    // The simplified method takes no part of the interest and taxes: all of them stay personal.
    const isActualMethod = !usesSimplifiedMethod(rowOfTheHome);
    const { shareOfWholeYearAmounts, shareOfTypedAmounts } = periodOfBusinessUse(rowOfTheHome, taxReturnYear);
    shareOfAreaInBusiness[keyOfHome] = isActualMethod ? Math.min(1, percentOfHomeInBusiness / 100) : 0;
    propertiesWithBothUses.push({
      keyOfProperty: keyOfHome, nameOfProperty: nameOfHome(rowOfTheHome), keysOfRentalsInHome: [], isQualifiedHome: true, placeOfInterestAndTaxes: rowOfTheHome.placeOfInterestAndTaxes || 'onlyHere',
      shareInBusiness: shareOfAreaInBusiness[keyOfHome] * shareOfWholeYearAmounts, shareOfTypedInBusiness: shareOfAreaInBusiness[keyOfHome] * shareOfTypedAmounts, shareInRental: 0,
      mortgageInterestTyped: amount(rowOfTheHome.mortgageInterestIndirect), realEstateTaxesTyped: amount(rowOfTheHome.realEstateTaxesIndirect),
      directTaxesTyped: amount(rowOfTheHome.realEstateTaxesDirect), shareOfDirectInBusiness: isActualMethod && personsInHome.length > 0 ? timeShareOfDirectExpenses(rowOfTheHome, daycareTimeShare) : 0,
    });
  });

  const figuredScheduleCs = scheduleCsToLine29.map(figuredScheduleC => {
    const rowOfTheBusiness = rowsOfTheBusinesses.find(rowToMatch => rowToMatch.id === figuredScheduleC.id)!;
    const homesOfBusiness = figuredHomesOfPersons.filter(figuredHomeOfPerson => figuredHomeOfPerson.businessesInHome.some(businessInHome => businessInHome.idOfTheBusiness === figuredScheduleC.id));
    const deductionTypedByFiler = r2(amount(rowOfTheBusiness.homeOfficeForm8829));
    const notes = [...figuredScheduleC.notes];
    let deductionForHomes = deductionTypedByFiler;
    if (homesOfBusiness.length > 0) {
      deductionForHomes = r2(homesOfBusiness.reduce((totalSoFar, figuredHomeOfPerson) => totalSoFar + figuredHomeOfPerson.businessesInHome.find(businessInHome => businessInHome.idOfTheBusiness === figuredScheduleC.id)!.deductionOfBusiness, 0));
      if (deductionTypedByFiler > 0) addNoteOnHomes(`Line 30: the Form 8829 amount typed (${dollarsAndCents(deductionTypedByFiler)}) is ignored; the home entered gives ${dollarsAndCents(deductionForHomes)}.`);
    } else if (deductionTypedByFiler > 0) addNoteOnHomes('Line 30: the Form 8829 amount is the one typed; add the home under Homes used for business to have it figured.');
    const lineThirtyOne = r2(figuredScheduleC.lines['29'] - deductionForHomes);
    if (lineThirtyOne < 0 && rowOfTheBusiness.notAtRisk) notes.push('Some investment is not at risk: Form 6198 may limit the loss, which is not figured.');
    const firstForm8829OfBusiness = homesOfBusiness.find(figuredHomeOfPerson => figuredHomeOfPerson.form8829)?.form8829;
    return { ...figuredScheduleC, lines: { ...figuredScheduleC.lines, '30': deductionForHomes, '31': lineThirtyOne }, netProfit: lineThirtyOne, notes, ...(firstForm8829OfBusiness ? { form8829: firstForm8829OfBusiness } : {}) };
  });
  return { figuredScheduleCs, figuredHomesOfPersons, stateAndLocalTaxLimitUsed, propertiesWithBothUses, shareOfAreaInBusiness, notesOnHomes };
}
