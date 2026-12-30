/**
 * Every formula a filled-in worksheet shows with the filer's numbers gives the amount shown beside it (DESIGN.md,
 * principle 1). Each worksheet of every federal case is rendered, and each line's formula is worked out from its text. The
 * returns below reach the formulas that no case does; every formula must be reached.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { adoptionCarryforwardWorksheetLines, creditReductionWorksheetLines, formulaUsedForLine, GENERAL_RULE_LINES, LATE_CONTRIBUTION_WORKSHEET_LINES, lumpSumWorksheetLines, PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, RECOVERY_WORKSHEET_LINES, renderFiguredWorksheet, RETIREMENT_PLAN_LINES, SCHEDULE_H_LINE_17_COLUMNS, SIMPLIFIED_METHOD_LINES, WorksheetLineShown } from '../figured-worksheet-ui.js';
import { AMORTIZED_COST_LINES, amortizationTotalLines, DEPRECIABLE_ASSET_LINES, form4562WorksheetLines } from '../form-4562-ui.js';
import { WorksheetOfHomes, worksheetOfDividedInterestAndTaxes, worksheetsOfHome, worksheetsOfRental } from '../home-expenses-ui.js';
import { loadAllRateTables } from '../rate-tables.js';
import { calculateTaxes } from '../tax-engine.js';
import type { TaxCalculationSummary, TaxYear } from '../types.js';
import { makeState } from './helpers.js';

const returnWithVariableAnnuity = (otherAnnuityFacts: Record<string, unknown>) => ({ otherIncome: { sources: [{ id: 1, type: '1099-R', payer: 'Insurer', amount: 0, grossDistribution: 9000, taxableNotDetermined: true, distributionCode: '7', annuityStartDate: '2025-01-01', costInPlan: 90000, ageAtAnnuityStart: 65, ageOfSecondAnnuitant: 62, annuityPaymentIsVariable: true, firstRegularAnnuityPayment: 900, annuityPaymentAfterFirstDeath: 600, annuityPaymentsReceivedThisYear: 10, ...otherAnnuityFacts }] } });
const lumpSumOf2023 = (earlierYearStatus: string) => ({ otherIncome: { sources: [{ id: 1, type: 'SSA-1099', payer: 'SSA', amount: 20000 }, { id: 2, type: '1099-INT', payer: 'Bank', amount: 40000 }], socialSecurityLumpSums: [{ id: 1, year: 2023, lumpSumAmount: 5000, earlierYearBenefits: 12000, earlierYearAgi: 38000, earlierYearExclusions: 0, earlierYearTaxExemptInterest: 0, earlierYearTaxableBenefits: 0, earlierYearStatus }] } });
const businessWithPlans = (seRetirementPlans: Record<string, unknown>[]) => ({ taxpayer: { dateOfBirth: '1970-01-01' }, otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Shop', otherReceipts: 150000 }] }, adjustments: { seRetirementPlans } });
const carPlacedInService2023 = (otherCarFacts: Record<string, unknown>) => ({ id: 1, description: 'Car', usedIn: 'business:1', propertyKindForDepreciation: 'passengerCar', datePlacedInService: '2023-03-10', cost: 40000, businessUsePercent: 80, ...otherCarFacts });
const businessWithCar = (otherCarFacts: Record<string, unknown>, otherIncomeFacts: Record<string, unknown> = {}) => ({ otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Shop', otherReceipts: 150000 }], depreciableAssets: [carPlacedInService2023(otherCarFacts)], ...otherIncomeFacts } });
const TAX_YEAR_TO_SEPTEMBER = { form4562Facts: { shortTaxYearFirstDay: '2025-01-01', shortTaxYearLastDay: '2025-09-30' } };
const itemizedReturnWithHomes = (homesUsedForBusiness: Record<string, unknown>[], rentalProperties: Record<string, unknown>[] = []) => ({ deductionMethod: 'itemized', w2s: [{ box1: 90000 }], otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Shop', otherReceipts: 60000 }], homesUsedForBusiness, rentalProperties } });
const twoHomesWithTaxes = (taxesOfFirstHome: number, taxesOfSecondHome: number) => [1, 2].map(id => ({ id, totalAreaOfHome: 1000, areaUsedOnlyForBusiness: { 1: 200 }, realEstateTaxesIndirect: id === 1 ? taxesOfFirstHome : taxesOfSecondHome, homeBasis: 90000, dateFirstUsedForBusiness: `202${id}-05-01` }));
const RETURNS_REACHING_OTHER_FORMULAS: { id: string; year: number; input: Record<string, unknown> }[] = [
  { id: 'two homes sharing the limit on taxes, 2024', year: 2024, input: itemizedReturnWithHomes(twoHomesWithTaxes(7000, 5000)) },
  { id: 'two homes sharing the limit on taxes, 2025', year: 2025, input: itemizedReturnWithHomes(twoHomesWithTaxes(30000, 18000)) },
  { id: 'taxes partly only for the business', year: 2025, input: itemizedReturnWithHomes([{ id: 1, totalAreaOfHome: 1000, areaUsedOnlyForBusiness: { 1: 200 }, mortgageInterestIndirect: 8000, realEstateTaxesDirect: 400, realEstateTaxesIndirect: 3000 }]) },
  // Interest and taxes entered for the days of business use only, next to a Form 1098 for the whole year; the home is also rented.
  ...(['itemized', 'standard'].map(deductionMethod => ({ id: `home used from May and rented, ${deductionMethod}`, year: 2025, input: { ...itemizedReturnWithHomes([{ id: 1, totalAreaOfHome: 1000, areaUsedOnlyForBusiness: { 1: 200 }, dateFirstUsedForBusiness: '2025-05-01', periodOfInterestAndTaxesEntered: 'onlyBusinessUse', mortgageInterestIndirect: 5000, excessMortgageInterestIndirect: 900, realEstateTaxesIndirect: 2000, realEstateTaxesDirect: 300 }], [{ id: 1, address: 'The same home', homeThisRentalIsPartOf: 'home:1', fairRentalDays: 60, personalUseDays: 90, rentsReceived: 2000 }]),
    deductionMethod, itemizedDeductions: { form1098s: [{ id: 1, lender: 'Bank', mortgageInterest: 6000, realEstateTaxes: 1500, averageBalance: 900000, debtCategory: 'after_dec_15_2017', propertySecuringLoan: 'home:1' }] } } }))),
  { id: 'daycare in rooms of both kinds, simplified method', year: 2025, input: itemizedReturnWithHomes([{ id: 1, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 1: 100 }, daycareRoomsUse: 'sharedWithFamily', areaSharedWithFamily: { 1: 150 }, daycareHoursInYear: 2000 }]) },
  { id: 'home used from March to June, on part-time expenses', year: 2025, input: itemizedReturnWithHomes([{ id: 1, totalAreaOfHome: 1000, areaUsedOnlyForBusiness: { 1: 200 }, homeBasis: 90000, dateFirstUsedForBusiness: '2025-03-01', partOfYearInBusinessUse: 'partOfYear', lastDayOfBusinessUse: '2025-06-30' }]) },
  // Every kind of annuity whose return is figured from the tables, with payments that are fixed or variable, with children's annuities or none.
  ...['single_life', 'joint_and_survivor', 'changes_at_first_death', 'fixed_period', 'life_or_period'].flatMap(annuityContractKind => [true, false].flatMap(annuityPaymentIsVariable => [0, 9000].map(otherAnnuitiesExpectedReturn => (
    { id: `${annuityPaymentIsVariable ? 'variable' : 'fixed'} ${annuityContractKind} with ${otherAnnuitiesExpectedReturn} for children`, year: 2025, input: returnWithVariableAnnuity({ annuityContractKind, annuityPaymentIsVariable, otherAnnuitiesExpectedReturn, annuityPeriodYears: 15 }) })))),
  { id: 'variable annuity now paid to the survivor', year: 2025, input: returnWithVariableAnnuity({ annuityContractKind: 'joint_and_survivor', annuityPaidToSurvivorNow: true }) },
  { id: 'the same with children\'s annuities', year: 2025, input: returnWithVariableAnnuity({ annuityContractKind: 'joint_and_survivor', annuityPaidToSurvivorNow: true, otherAnnuitiesExpectedReturn: 9000 }) },
  { id: 'tax-free amount known, started before 1987', year: 2025, input: returnWithVariableAnnuity({ annuityContractKind: 'exclusion_known', taxFreeAmountPerPayment: 50, annuityStartDate: '1985-01-01' }) },
  { id: 'Simplified Method, started before 1987', year: 2025, input: { otherIncome: { sources: [{ id: 1, type: '1099-R', payer: 'Plan', amount: 0, grossDistribution: 14400, taxableNotDetermined: true, distributionCode: '7', costInPlan: 31000, annuityStartDate: '1986-07-01', ageAtAnnuityStart: 55, monthsPaid: 12 }] } } },
  { id: 'lump sum with 85% of benefits taxable', year: 2025, input: lumpSumOf2023('other') },
  { id: 'lump sum of a year married filing separately', year: 2025, input: lumpSumOf2023('mfs_lived_together') },
  { id: 'SIMPLE IRA with Roth contributions', year: 2025, input: businessWithPlans([{ id: 1, planType: 'simple_ira', electiveDeferrals: 9000, rothContributions: 2000, employerContribution: 3000, simpleEmployerKind: 'match' }]) },
  { id: 'two defined benefit plans', year: 2025, input: businessWithPlans([{ id: 1, planType: 'defined_benefit', definedBenefitDeduction: 60000 }, { id: 2, planType: 'defined_benefit', definedBenefitDeduction: 90000 }]) },
  { id: 'car whose basis changed', year: 2025, input: businessWithCar({ basisChangeThisYear: -3000 }) },
  { id: 'car whose basis changed in a short tax year', year: 2025, input: businessWithCar({ basisChangeThisYear: -3000 }, TAX_YEAR_TO_SEPTEMBER) },
  { id: 'car in a short tax year', year: 2025, input: businessWithCar({}, TAX_YEAR_TO_SEPTEMBER) },
  { id: 'car after a short tax year', year: 2025, input: businessWithCar({ adjustedBasisAtStart: 15000 }) },
  { id: 'car sold', year: 2025, input: businessWithCar({}, { form4797Sales: [{ id: 1, depreciableAssetId: 1, dateSold: '2025-05-01', grossSalesPrice: 15000 }] }) },
  { id: 'car past its recovery period, damaged', year: 2025, input: businessWithCar({ datePlacedInService: '2017-03-10', unrecoveredBasisAtStart: 9000, basisChangeThisYear: -500 }) },
  { id: 'machine damaged in the year placed in service', year: 2025, input: businessWithCar({ propertyKindForDepreciation: '', datePlacedInService: '2025-03-10', basisChangeThisYear: -3000 }) },
  { id: 'factory damaged in the year placed in service', year: 2025, input: businessWithCar({ propertyKindForDepreciation: 'qualifiedProductionProperty', datePlacedInService: '2025-08-10', designatedProductionBasis: 9000, basisChangeThisYear: -3000 }) },
  { id: 'software whose basis changed', year: 2025, input: businessWithCar({ propertyKindForDepreciation: 'computerSoftware', basisChangeThisYear: -3000 }) },
  { id: 'software whose basis changed in an earlier year', year: 2025, input: businessWithCar({ propertyKindForDepreciation: 'computerSoftware', adjustedBasisAtStart: 9000 }) },
  { id: 'machine whose basis changed in a short tax year, separate return', year: 2025, input: { filingStatus: 'married_separate', ...businessWithCar({ propertyKindForDepreciation: '', recoveryPeriod: '7', basisChangeThisYear: 2000 }, TAX_YEAR_TO_SEPTEMBER) } },
  { id: 'section 179 carryover on a car of an earlier year', year: 2025, input: businessWithCar({ priorSpecialAllowance: 5000 }, { form4562Facts: { section179Carryover: 1000 } }) },
  { id: 'household employee, state figures not entered', year: 2026, input: { dependents: { householdEmployees: [{ id: 1, name: 'N', relationship: 'unrelated', cashWages: 9000 }], scheduleHFacts: { allFutaWagesTaxableForState: false } } } },
];

type FiguredAmounts = Record<string, number> | undefined;
interface WorksheetToCheck { nameOfWorksheet: string; linesOfWorksheet: WorksheetLineShown[]; figuredLineAmounts: FiguredAmounts; largestAllowedDifference: number }

function worksheetsOfReturn(figuredCaseReturn: TaxCalculationSummary, taxReturnYear: number): WorksheetToCheck[] {
  const { recoveries, form8839, socialSecurity, retirementDistributions, form4562, amortizationOfYear: amortizationOfYear } = figuredCaseReturn;
  const householdEmploymentTaxes = figuredCaseReturn.scheduleH;
  const worksheetToCheck = (nameOfWorksheet: string, linesOfWorksheet: WorksheetLineShown[], figuredLineAmounts: FiguredAmounts, largestAllowedDifference = 0.02) => ({ nameOfWorksheet, linesOfWorksheet, figuredLineAmounts, largestAllowedDifference });
  // "Rene's home: Form 8829, line by line" is named by the worksheet alone, so that its formulas are counted together.
  const worksheetOfHome = ({ titleOfWorksheet, linesOfWorksheet, figuredLineAmounts }: WorksheetOfHomes) => worksheetToCheck(titleOfWorksheet.replace(/^.*?: /, '').replace(/(, | of ).*$/, ''), linesOfWorksheet, figuredLineAmounts, 0.04);
  return [
    ...(figuredCaseReturn.homesUsedForBusiness || []).flatMap(figuredHomeOfPerson => worksheetsOfHome(figuredHomeOfPerson, taxReturnYear as TaxYear)).map(worksheetOfHome),
    ...(figuredCaseReturn.rentalProperties || []).flatMap(worksheetsOfRental).map(worksheetOfHome),
    ...(figuredCaseReturn.interestAndTaxesOfHomes || []).map(worksheetOfDividedInterestAndTaxes).map(worksheetOfHome),
    worksheetToCheck('refunds of last year', RECOVERY_WORKSHEET_LINES, recoveries?.lines),
    ...(recoveries?.earlierYears || []).map(earlierYear => worksheetToCheck(`refunds of ${earlierYear.refundedTaxYear}`, RECOVERY_WORKSHEET_LINES, earlierYear.lines)),
    ...(retirementDistributions || []).map(distribution => worksheetToCheck('General Rule', GENERAL_RULE_LINES, distribution.generalRuleAmounts)),
    ...(retirementDistributions || []).map(distribution => worksheetToCheck('Simplified Method', SIMPLIFIED_METHOD_LINES, distribution.simplifiedMethod)),
    // The numbered steps of Pub. 560 are figured in whole dollars.
    ...(figuredCaseReturn.schedule1Adjustments?.seRetirement?.plans || []).map(figuredPlan => worksheetToCheck(`plan ${figuredPlan.planType}`, RETIREMENT_PLAN_LINES, figuredPlan.steps, ['simple_ira', 'defined_benefit'].includes(figuredPlan.planType) ? 0.02 : 1)),
    ...(householdEmploymentTaxes?.lineSeventeenRows || []).map(contributionRow => worksheetToCheck('Schedule H line 17', SCHEDULE_H_LINE_17_COLUMNS, contributionRow.lineSeventeenColumns)),
    worksheetToCheck('Schedule H Worksheet 1', LATE_CONTRIBUTION_WORKSHEET_LINES, householdEmploymentTaxes?.worksheet1),
    worksheetToCheck('Schedule H Worksheet 2', creditReductionWorksheetLines(householdEmploymentTaxes?.worksheet2), householdEmploymentTaxes?.worksheet2),
    worksheetToCheck('adoption carryforward', adoptionCarryforwardWorksheetLines(taxReturnYear), form8839?.carryforwardWorksheet),
    worksheetToCheck('adoption benefits of earlier years', PRIOR_YEAR_BENEFITS_WORKSHEET_LINES, form8839?.priorYearBenefitsWorksheet),
    worksheetToCheck('Form 4562', form4562WorksheetLines(taxReturnYear as TaxYear, figuredCaseReturn.filingStatus === 'married_separate', form4562?.lines), form4562?.lines),
    ...(form4562?.assets || []).map(figuredDepreciableAsset => worksheetToCheck('depreciable asset', DEPRECIABLE_ASSET_LINES, figuredDepreciableAsset.workingOfAsset)),
    worksheetToCheck('amortization in total', amortizationTotalLines(taxReturnYear as TaxYear), amortizationOfYear?.amortizationFormLines),
    ...(amortizationOfYear?.figuredAmortizedCosts || []).map(figuredAmortizedCost => worksheetToCheck('amortized cost', AMORTIZED_COST_LINES, figuredAmortizedCost.workingOfCost)),
    ...Object.values(socialSecurity?.worksheet2 || {}).map(worksheetAmounts => worksheetToCheck('Pub. 915 Worksheet 2', lumpSumWorksheetLines(false), worksheetAmounts)),
    ...Object.values(socialSecurity?.worksheet3 || {}).map(worksheetAmounts => worksheetToCheck('Pub. 915 Worksheet 3', lumpSumWorksheetLines(true), worksheetAmounts)),
  ];
}

/** Works out a formula as printed, such as "the smaller of $1,000.00 and $2,000.00 × 5%, not below zero". */
function valueOfShownFormula(formulaAsShown: string): number {
  let formulaStillToRead = formulaAsShown.replace(/(\d),(?=\d{3})/g, '$1').replace(/\$/g, '').replace(/([\d.]+)%/g, '($1/100)').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const neverBelowZero = formulaStillToRead.includes(', not below zero');
  const inWholeDollars = formulaStillToRead.includes(', in whole dollars');
  const atMostAll = formulaStillToRead.includes(', at most (100/100)');
  formulaStillToRead = formulaStillToRead.replace(', not below zero', '').replace(', in whole dollars', '').replace(', at most (100/100)', '');
  formulaStillToRead = formulaStillToRead.replace(/the small(?:er|est) of (.*)$/, (_, amountsToCompare: string) => `Math.min(${amountsToCompare.split(/, | and /).join(',')})`);
  if (!/^[\d\s.+*/(),-]*$/.test(formulaStillToRead.replace('Math.min', ''))) throw new Error(`can't be read: ${formulaAsShown}`);
  let valueOfFormula = Number(new Function(`return (${formulaStillToRead.replace(/--/g, '- -').replace(/- -/g, '+ ')});`)());
  if (neverBelowZero) valueOfFormula = Math.max(0, valueOfFormula);
  if (atMostAll) valueOfFormula = Math.min(1, valueOfFormula);
  return inWholeDollars ? Math.round(valueOfFormula) : valueOfFormula;
}

const plainTextOf = (renderedWorksheetHtml: string) => renderedWorksheetHtml.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function checkFormulasShown(): void {
  let folderWithCases = path.dirname(fileURLToPath(import.meta.url));
  while (!fs.existsSync(path.join(folderWithCases, 'coverage', 'cases'))) folderWithCases = path.dirname(folderWithCases);
  const allFederalCases = JSON.parse(fs.readFileSync(path.join(folderWithCases, 'coverage', 'cases', 'federal.json'), 'utf8')).cases as { id: string; year: number; input: Record<string, unknown> }[];
  const formulasNotMatching: string[] = [];
  const formulasCheckedByWorksheet = new Map<string, number>();
  const usesOfEachFormula = new Map<string, number>();
  [...allFederalCases, ...RETURNS_REACHING_OTHER_FORMULAS].forEach(federalCase => {
    const figuredCaseReturn = calculateTaxes(makeState({ ...federalCase.input, year: federalCase.year } as never));
    worksheetsOfReturn(figuredCaseReturn, federalCase.year).forEach(({ nameOfWorksheet, linesOfWorksheet, figuredLineAmounts, largestAllowedDifference }) => {
      linesOfWorksheet.forEach(({ keyOfLine, formulaOfLine }) => {
        const formulaUsedHere = figuredLineAmounts?.[keyOfLine] === undefined ? undefined : formulaUsedForLine(formulaOfLine, figuredLineAmounts);
        ([] as string[]).concat(formulaOfLine || []).forEach(possibleFormula => {
          const formulaWithLine = `${nameOfWorksheet.replace(/ (?:sep|solo_401k|profit_sharing|sarsep|simple_ira|defined_benefit|last year|\d{4})$/, '')}, ${keyOfLine}: ${possibleFormula}`;
          usesOfEachFormula.set(formulaWithLine, (usesOfEachFormula.get(formulaWithLine) || 0) + (possibleFormula === formulaUsedHere ? 1 : 0));
        });
      });
      const renderedWorksheetLines = renderFiguredWorksheet(nameOfWorksheet, linesOfWorksheet, figuredLineAmounts).match(/<li>.*?<\/li>/g) || [];
      renderedWorksheetLines.forEach(renderedLine => {
        const [, formulaAsShown, amountShown] = /<br>(.*) = <strong>(.*)<\/strong>/.exec(renderedLine) || [];
        if (formulaAsShown === undefined) return;
        const formulaAsPlainText = plainTextOf(formulaAsShown);
        const amountAsShown = plainTextOf(amountShown);
        const differenceAllowedHere = amountAsShown.includes('%') ? 0.0006 : amountAsShown.includes('$') ? largestAllowedDifference : 0.002;
        const differenceFromAmount = Math.abs(valueOfShownFormula(formulaAsPlainText) - valueOfShownFormula(amountAsShown));
        formulasCheckedByWorksheet.set(nameOfWorksheet, (formulasCheckedByWorksheet.get(nameOfWorksheet) || 0) + 1);
        if (!(differenceFromAmount <= differenceAllowedHere)) formulasNotMatching.push(`${federalCase.id}, ${nameOfWorksheet}: ${plainTextOf(renderedLine.replace('<br>', ' | '))}`);
      });
    });
  });
  if (formulasNotMatching.length > 0) {
    console.error(`${formulasNotMatching.length} formula(s) shown don't give the amount beside them:\n  ${formulasNotMatching.slice(0, 40).join('\n  ')}`);
    process.exit(1);
  }
  // A formula that no return reaches is not checked.
  const formulasWithoutCase = Array.from(usesOfEachFormula).filter(([, usesOfFormula]) => usesOfFormula === 0).map(([formulaWithLine]) => formulaWithLine);
  if (formulasWithoutCase.length > 0) {
    console.error(`${formulasWithoutCase.length} formula(s) are not reached by any return here:\n  ${formulasWithoutCase.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`✓ Formulas shown in worksheets give the amounts beside them: ${Array.from(formulasCheckedByWorksheet, ([nameOfWorksheet, formulaCount]) => `${nameOfWorksheet} ${formulaCount}`).join(', ')}.`);
}

loadAllRateTables().then(checkFormulasShown).catch(testError => { console.error(testError); process.exit(1); });
