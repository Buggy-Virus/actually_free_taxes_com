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
import { costsOfLinkedLoans, HomeDeductionLimits, PropertyWithBothUses } from './home-interest-and-taxes.js';
import { allowedAreaByBusiness, simplifiedMethodWorksheet } from './home-simplified-method.js';
import { areaOfBusinessInHome, businessPercentLinesOfHome, daycareTimeOfHome, isBusinessInHome, keyOfHomeActivity, nameOfHome, periodOfBusinessUse, usesSimplifiedMethod } from './homes-used-for-business.js';
import type { MortgageLoanResult } from './itemized.js';
import type { HomeUsedForBusinessRow, PersonRole, ScheduleCBusiness, ScheduleCResult, TaxYear } from './types.js';

/** One business's part of Form 8829 line 8, or line 1 of the Simplified Method Worksheet. */
export interface BusinessInHome { businessId: number; nameOfBusiness: string; incomeLines: Record<string, number>; simplifiedWorksheet?: Record<string, number>; deductionOfBusiness: number; divisionOfDeduction?: Record<string, number> }

export interface FiguredHomeOfPerson {
  homeId: number;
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
  businessRows: ScheduleCBusiness[];
  homeRows: HomeUsedForBusinessRow[];
  /** Each business's Schedule C up to line 29. */
  scheduleCsToLine29: ScheduleCResult[];
  /** Form 4797 gains and losses, by activity ('business:<id>' or 'home:<id>'). */
  propertyGainsByActivity: Record<string, { gainsOfBusiness: number; lossesOfBusiness: number }>;
  loansOfReturn: MortgageLoanResult[];
  itemizesDeductions: boolean;
  limitsOfScheduleA: HomeDeductionLimits;
  depreciationOfHomeImprovements: (keyOfHome: string) => number;
}

export interface FiguredBusinessesInHomes {
  scheduleCs: ScheduleCResult[];
  figuredHomes: FiguredHomeOfPerson[];
  stateAndLocalTaxLimitUsed: number;
  propertiesWithBothUses: PropertyWithBothUses[];
}

/** The gross income limit of one business in one home. */
function incomeOfBusinessFromHome(input: BusinessesInHomesInput, homeRow: HomeUsedForBusinessRow, businessResult: ScheduleCResult): Record<string, number> {
  const { homeRows, taxReturnYear } = input;
  const homesOfBusiness = homeRows.filter(otherHomeRow => isBusinessInHome(otherHomeRow, businessResult.id));
  const daysInHome = (homeToCount: HomeUsedForBusinessRow) => periodOfBusinessUse(homeToCount, taxReturnYear).daysOfBusinessUse;
  const daysInAllHomes = homesOfBusiness.reduce((daysSoFar, otherHomeRow) => daysSoFar + daysInHome(otherHomeRow), 0);
  // One business in several homes in the year: each home has the income and expenses of its days, unless entered.
  const percentWhenEmpty = homesOfBusiness.length > 1 && daysInAllHomes > 0 ? r2(daysInHome(homeRow) / daysInAllHomes * 100) : 100;
  const percentEntered = (percentsByBusiness: Record<string, number> | undefined) => {
    const enteredPercent = percentsByBusiness?.[String(businessResult.id)];
    return isAmountEntered(enteredPercent) ? Math.min(100, amount(enteredPercent)) : percentWhenEmpty;
  };
  const { gainsOfBusiness = 0, lossesOfBusiness = 0 } = input.propertyGainsByActivity[`business:${businessResult.id}`] || {};
  const incomeLines: Record<string, number> = {
    grossIncomeOfBusiness: businessResult.lines['7'], gainsOfBusiness, percentOfIncomeFromHome: percentEntered(homeRow.percentOfIncomeFromHome),
    otherExpensesOfBusiness: businessResult.lines['28'], lossesOfBusiness, percentOfExpensesDuringUse: percentEntered(homeRow.percentOfExpensesDuringUse),
  };
  incomeLines.incomeFromHome = r2((incomeLines.grossIncomeOfBusiness + gainsOfBusiness) * incomeLines.percentOfIncomeFromHome / 100 - (incomeLines.otherExpensesOfBusiness + lossesOfBusiness) * incomeLines.percentOfExpensesDuringUse / 100);
  return incomeLines;
}

/** Divides an amount by weight, in cents; the last one takes what rounding leaves. */
function divideByWeight(amountToDivide: number, weightsOfParts: number[]): number[] {
  const totalWeight = weightsOfParts.reduce((weightSoFar, weightOfPart) => weightSoFar + weightOfPart, 0);
  const dividedAmounts = weightsOfParts.map(weightOfPart => (totalWeight > 0 ? r2(amountToDivide * weightOfPart / totalWeight) : 0));
  const indexOfLastPart = totalWeight > 0 ? weightsOfParts.reduce((lastIndex, weightOfPart, i) => (weightOfPart > 0 ? i : lastIndex), 0) : 0;
  dividedAmounts[indexOfLastPart] = r2(dividedAmounts[indexOfLastPart] + amountToDivide - dividedAmounts.reduce((totalSoFar, dividedAmount) => totalSoFar + dividedAmount, 0));
  return dividedAmounts;
}

export function figureBusinessesInHomes(input: BusinessesInHomesInput): FiguredBusinessesInHomes {
  const { taxReturnYear, homeRows, businessRows, scheduleCsToLine29, itemizesDeductions, limitsOfScheduleA, loansOfReturn } = input;
  const figuredHomes: FiguredHomeOfPerson[] = [];
  const propertiesWithBothUses: PropertyWithBothUses[] = [];
  const notesByBusiness: Record<string, string[]> = {};
  const addNote = (businessId: number, noteForFiler: string) => { (notesByBusiness[businessId] ??= []).push(noteForFiler); };
  const personsWithSimplifiedHome: PersonRole[] = [];
  let stateAndLocalTaxLimitUsed = 0;

  homeRows.forEach(homeRow => {
    const keyOfHome = keyOfHomeActivity(homeRow);
    const linkedLoanCosts = costsOfLinkedLoans(loansOfReturn, keyOfHome);
    const daycareTimeShare = daycareTimeOfHome(homeRow, taxReturnYear).shareOfTimeForDaycare;
    const businessesOfHome = scheduleCsToLine29.filter(businessResult => isBusinessInHome(homeRow, businessResult.id));
    const personsInHome = (['taxpayer', 'spouse'] as PersonRole[]).filter(personToCheck => businessesOfHome.some(businessResult => businessResult.owner === personToCheck));
    const weightOfBusiness = (businessResult: ScheduleCResult) => { const { usedOnlyForBusiness, sharedWithFamily } = areaOfBusinessInHome(homeRow, businessResult.id); return usedOnlyForBusiness + sharedWithFamily * daycareTimeShare; };
    const weightOfAllBusinesses = businessesOfHome.reduce((weightSoFar, businessResult) => weightSoFar + weightOfBusiness(businessResult), 0);
    let percentOfHomeInBusiness = 0;
    const percentOfPerson = (personInHome: PersonRole) => businessPercentLinesOfHome(homeRow, businessesOfHome.filter(businessResult => businessResult.owner === personInHome).map(businessResult => businessResult.id), taxReturnYear)['7'];
    const percentOfAllPersons = personsInHome.reduce((percentSoFar, personInHome) => percentSoFar + percentOfPerson(personInHome), 0);
    if (!usesSimplifiedMethod(homeRow) && businessesOfHome.length > 0 && amount(homeRow.totalAreaOfHome) <= 0) addNote(businessesOfHome[0].id, `Form 8829 line 2: enter the total area of ${nameOfHome(homeRow)}. Nothing but its direct expenses is deducted without it.`);

    personsInHome.forEach(personInHome => {
      const businessesOfPerson = businessesOfHome.filter(businessResult => businessResult.owner === personInHome);
      const businessIdsOfPerson = businessesOfPerson.map(businessResult => businessResult.id);
      const isSpouseSecond = personInHome === 'spouse' && personsInHome.length > 1;
      const operatingExpenseCarryover = amount(isSpouseSecond ? homeRow.operatingExpenseCarryoverOfSpouse : homeRow.operatingExpenseCarryover);
      const depreciationCarryover = amount(isSpouseSecond ? homeRow.depreciationCarryoverOfSpouse : homeRow.depreciationCarryover);
      const weightOfPerson = businessesOfPerson.reduce((weightSoFar, businessResult) => weightSoFar + weightOfBusiness(businessResult), 0);
      const shareOfPerson = weightOfAllBusinesses > 0 ? weightOfPerson / weightOfAllBusinesses : 1 / personsInHome.length;
      const businessesInHome: BusinessInHome[] = businessesOfPerson.map(businessResult => ({ businessId: businessResult.id, nameOfBusiness: businessResult.name, incomeLines: incomeOfBusinessFromHome(input, homeRow, businessResult), deductionOfBusiness: 0 }));
      const { gainsOfBusiness: gainsOfHome = 0 } = input.propertyGainsByActivity[keyOfHome] || {};
      const capitalGainsOfPerson = r2((amount(homeRow.capitalGainsOfHomeBusiness) - amount(homeRow.capitalLossesOfHomeBusiness) + gainsOfHome) * shareOfPerson);
      if (capitalGainsOfPerson !== 0) {
        const { incomeLines } = businessesInHome[0];
        incomeLines.gainsLessLossesOfHome = capitalGainsOfPerson;
        incomeLines.incomeFromHome = r2(incomeLines.incomeFromHome + capitalGainsOfPerson);
      }
      const figuredHome: FiguredHomeOfPerson = { homeId: homeRow.id, nameOfHome: nameOfHome(homeRow), personOfBusinesses: personInHome, isSimplifiedMethod: usesSimplifiedMethod(homeRow), businessesInHome, operatingExpenseCarryover, depreciationCarryover };
      figuredHomes.push(figuredHome);
      if (usesSimplifiedMethod(homeRow)) {
        if (personsWithSimplifiedHome.includes(personInHome)) {
          addNote(businessIdsOfPerson[0], `Line 30: only one home can use the simplified method, so nothing is deducted for ${nameOfHome(homeRow)}. Choose actual expenses for it (Form 8829).`);
          return;
        }
        personsWithSimplifiedHome.push(personInHome);
        const allowedAreas = allowedAreaByBusiness(homeRow, businessIdsOfPerson, taxReturnYear);
        businessesInHome.forEach(businessInHome => {
          businessInHome.simplifiedWorksheet = simplifiedMethodWorksheet(homeRow, allowedAreas[businessInHome.businessId], businessInHome.incomeLines.incomeFromHome, taxReturnYear);
          businessInHome.deductionOfBusiness = businessInHome.simplifiedWorksheet['5'];
        });
        Object.assign(businessesInHome[0].simplifiedWorksheet!, { '6a': operatingExpenseCarryover, '6b': depreciationCarryover });
        if (operatingExpenseCarryover + depreciationCarryover > 0) addNote(businessIdsOfPerson[0], `Simplified Method Worksheet lines 6a and 6b: ${dollarsAndCents(operatingExpenseCarryover)} of operating expenses and ${dollarsAndCents(depreciationCarryover)} of depreciation from earlier years are not deducted this year. Keep them for the next year you use actual expenses.`);
        return;
      }
      const percentOfThisPerson = percentOfPerson(personInHome);
      percentOfHomeInBusiness += percentOfThisPerson;
      const form8829 = computeForm8829({
        taxReturnYear, homeRow, businessIdsOfPerson, itemizesDeductions, isMarriedFilingSeparately: input.isMarriedFilingSeparately,
        incomeFromHome: r2(businessesInHome.reduce((incomeSoFar, businessInHome) => incomeSoFar + businessInHome.incomeLines.incomeFromHome, 0)),
        costsOfLinkedLoansOfHome: linkedLoanCosts, taxLimitForHome: { limitsOfScheduleA, limitUsedByOtherHomes: stateAndLocalTaxLimitUsed },
        premiumShareAllowed: limitsOfScheduleA.premiumShareByProperty[keyOfHome] || 0, shareOfDirectExpenses: shareOfPerson,
        depreciationOfImprovements: percentOfAllPersons > 0 ? r2(input.depreciationOfHomeImprovements(keyOfHome) * percentOfThisPerson / percentOfAllPersons) : 0,
        operatingExpenseCarryover, depreciationCarryover,
      });
      stateAndLocalTaxLimitUsed = r2(stateAndLocalTaxLimitUsed + form8829.stateAndLocalTaxLimitUsed);
      figuredHome.form8829 = form8829;
      figuredHome.operatingExpenseCarryover = form8829.lines['43'];
      figuredHome.depreciationCarryover = form8829.lines['44'];
      divideByWeight(form8829.lines['36'], businessesOfPerson.map(weightOfBusiness)).forEach((dividedAmount, i) => {
        businessesInHome[i].deductionOfBusiness = dividedAmount;
        if (businessesInHome.length > 1) businessesInHome[i].divisionOfDeduction = { deductionOfAllBusinesses: form8829.lines['36'], areaOfBusiness: r2(weightOfBusiness(businessesOfPerson[i])), areaOfAllBusinesses: r2(weightOfPerson), deductionOfBusiness: dividedAmount };
      });
      if (businessesInHome.length > 1) addNote(businessIdsOfPerson[0], `Form 8829 line 36: ${dollarsAndCents(form8829.lines['36'])} for ${nameOfHome(homeRow)} is divided among its businesses by area: ${businessesInHome.map(businessInHome => `${businessInHome.nameOfBusiness} ${dollarsAndCents(businessInHome.deductionOfBusiness)}`).join(', ')}.`);
      form8829.notes.forEach(noteForFiler => addNote(businessIdsOfPerson[0], noteForFiler));
    });

    const isActualMethod = !usesSimplifiedMethod(homeRow);
    const shareOfDirectInBusiness = personsInHome.length > 0 ? timeShareOfDirectExpenses(homeRow, daycareTimeShare) : 0;
    propertiesWithBothUses.push({
      keyOfProperty: keyOfHome, nameOfProperty: nameOfHome(homeRow), isQualifiedHome: true, placeOfInterestAndTaxes: homeRow.placeOfInterestAndTaxes || 'onlyHere',
      shareInBusinessOrRental: isActualMethod ? Math.min(1, percentOfHomeInBusiness / 100) * periodOfBusinessUse(homeRow, taxReturnYear).shareOfWholeYearAmounts : 0,
      interestTyped: amount(homeRow.mortgageInterestIndirect), directInterestTyped: r2(amount(homeRow.mortgageInterestDirect) * shareOfDirectInBusiness),
      taxesTyped: amount(homeRow.realEstateTaxesIndirect), directTaxesTyped: r2(amount(homeRow.realEstateTaxesDirect) * shareOfDirectInBusiness),
    });
  });

  const scheduleCs = scheduleCsToLine29.map(businessResult => {
    const businessRow = businessRows.find(rowToMatch => rowToMatch.id === businessResult.id)!;
    const homesOfBusiness = figuredHomes.filter(figuredHome => figuredHome.businessesInHome.some(businessInHome => businessInHome.businessId === businessResult.id));
    const typedDeduction = r2(amount(businessRow.homeOfficeForm8829));
    const notes = [...businessResult.notes, ...(notesByBusiness[businessResult.id] || [])];
    let deductionForHomes = typedDeduction;
    if (homesOfBusiness.length > 0) {
      deductionForHomes = r2(homesOfBusiness.reduce((totalSoFar, figuredHome) => totalSoFar + figuredHome.businessesInHome.find(businessInHome => businessInHome.businessId === businessResult.id)!.deductionOfBusiness, 0));
      if (typedDeduction > 0) notes.push(`Line 30: the Form 8829 amount typed (${dollarsAndCents(typedDeduction)}) is ignored; the home entered gives ${dollarsAndCents(deductionForHomes)}.`);
    } else if (typedDeduction > 0) notes.push('Line 30: the Form 8829 amount is the one typed; add the home under Homes used for business to have it figured.');
    const lineThirtyOne = r2(businessResult.lines['29'] - deductionForHomes);
    if (lineThirtyOne < 0 && businessRow.notAtRisk) notes.push('Some investment is not at risk: Form 6198 may limit the loss, which is not figured.');
    const firstForm8829 = homesOfBusiness.find(figuredHome => figuredHome.form8829)?.form8829;
    return { ...businessResult, lines: { ...businessResult.lines, '30': deductionForHomes, '31': lineThirtyOne }, netProfit: lineThirtyOne, notes, ...(firstForm8829 ? { form8829: firstForm8829 } : {}) };
  });
  return { scheduleCs, figuredHomes, stateAndLocalTaxLimitUsed, propertiesWithBothUses };
}
