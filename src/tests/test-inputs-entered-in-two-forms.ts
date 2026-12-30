/**
 * Inputs the app stores in two forms: one older single amount (kept so that returns saved earlier still work) and the
 * newer rows or form that replace it. A state or local rule that reads one of the two directly gives a different tax
 * when the filer enters the same facts the other way.
 *
 * For each pair this file figures the same return twice, once with each form, for every state and for the localities
 * with an income tax, and fails when a line, the tax, or the refund of a state or local return differs. The amount for
 * the older form is read from the federal return figured with the newer form, so the federal return is the same both
 * ways; that is checked too.
 *
 * A pair that cannot be compared is in PAIRS_NOT_COMPARED with the reason. A state whose own rule needs a fact that only
 * the rows hold is in EXPECTED_DIFFERENCES with the reason; the list must stay exact (an entry that no longer differs
 * fails the test).
 */
import { cpus } from 'os';
import { fileURLToPath } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { calculateTaxes } from '../tax-engine.js';
import { loadAllRateTables } from '../rate-tables.js';
import type { FilingStatus, StateReturnCalculation, LocalReturnCalculation, TaxCalculationSummary, TaxYear } from '../types.js';
import { makeState, StateOverrides } from './helpers.js';

type OtherIncomeInput = NonNullable<StateOverrides['otherIncome']>;
type AdjustmentsInput = NonNullable<StateOverrides['adjustments']>;
type DependentsInput = NonNullable<StateOverrides['dependents']>;

interface EnteredFacts {
  otherIncome?: Record<string, unknown>;
  adjustments?: Record<string, unknown>;
  dependents?: Record<string, unknown>;
  additionalDeductions?: Record<string, unknown>;
  itemizedDeductions?: Record<string, unknown>;
  taxpayer?: Record<string, unknown>;
  /** Added to the first W-2. */
  firstW2?: Record<string, unknown>;
  /** Added to the return's income documents. */
  extraSources?: Record<string, unknown>[];
}

interface InputPair {
  name: string;
  newerForm: (year: TaxYear) => EnteredFacts;
  /** The same facts in the older form, with the amounts the federal return figured from the newer form. */
  olderForm: (figured: TaxCalculationSummary, year: TaxYear) => EnteredFacts;
  years?: TaxYear[];
  statuses?: FilingStatus[];
  residencies?: Residency[];
}

const line = (record: Record<string, number> | undefined, key: string): number => Number(record?.[key]) || 0;
const adjustmentLine = (figured: TaxCalculationSummary, key: string) => line(figured.schedule1AdjustmentLines, key);
const scheduleThreeLine = (figured: TaxCalculationSummary, key: string) => line(figured.creditsCalc.schedule3 as Record<string, number> | undefined, key);
const BUSINESS_KEY = 'business:1';
const SOME_CHILD_BORN = 2016;

const marketplaceStatement = (monthlyPremium: number, monthlySecondLowestSilver: number, monthlyAdvance: number): Record<string, unknown> => {
  const statement: Record<string, unknown> = { id: 1, policyNumber: '1' };
  for (let month = 1; month <= 12; month++) {
    statement[`enrollmentPremiumMonth${month}`] = monthlyPremium;
    statement[`secondLowestCostSilverPlanPremiumMonth${month}`] = monthlySecondLowestSilver;
    statement[`advancePremiumTaxCreditMonth${month}`] = monthlyAdvance;
  }
  return statement;
};

const PAIRS: InputPair[] = [
  {
    name: 'adoption credit carryforward: single amount / by the year of the credit',
    newerForm: year => ({ dependents: { adoptionCreditCarryforwardRows: [{ id: 1, yearCreditArose: year - 1, creditAmountCarriedForward: 1500 }] } }),
    olderForm: () => ({ dependents: { adoptionCreditCarryforward: 1500 } }),
  },
  {
    name: 'Form 8839 line 5: single amount / expenses by when they were paid',
    newerForm: year => ({ dependents: { adoptionChildren: [{ id: 1, name: 'A', birthYear: 2020, adoptionFinalYear: year, expensesPaidThisYear: 4000, expensesPaidLastYear: 3000 }] } }),
    olderForm: (figured, year) => ({ dependents: { adoptionChildren: [{ id: 1, name: 'A', birthYear: 2020, adoptionFinalYear: year, qualifiedExpenses: line(figured.form8839?.children[0].partII, '5') }] } }),
  },
  {
    name: 'alimony received: single amount / one row for each agreement',
    newerForm: () => ({ otherIncome: { alimonyReceived: 0, alimonyReceivedAgreements: [{ id: 1, amount: 9000, agreementDate: '2015-03-01' }] } }),
    olderForm: () => ({ otherIncome: { alimonyReceived: 9000 } }),
  },
  {
    name: 'alimony paid: single amount / one row for each agreement',
    newerForm: () => ({ adjustments: { alimonyPaid: 0, alimonyPaidAgreements: [{ id: 1, amount: 9000, agreementDate: '2015-03-01', recipientSsn: '000-00-0000' }] } }),
    olderForm: () => ({ adjustments: { alimonyPaid: 9000 } }),
  },
  {
    name: 'IRA contributions: single amount / by person',
    newerForm: () => ({ adjustments: { ira: 0, iraContributions: [{ id: 1, owner: 'taxpayer', traditional: 3000 }] } }),
    olderForm: () => ({ adjustments: { ira: 3000 } }),
  },
  {
    name: 'HSA contributions: single amount / Form 8889 for each account holder',
    newerForm: () => ({ adjustments: { hsa: 0, hsaAccounts: [{ id: 1, owner: 'taxpayer', coverage: 'family', contributions: 3000 }] } }),
    olderForm: () => ({ adjustments: { hsa: 3000 } }),
  },
  {
    name: 'educator expenses: single amount / by person',
    newerForm: () => ({ adjustments: { educatorExpenses: 0, educatorExpensesByPerson: { taxpayer: 340 } } }),
    olderForm: figured => ({ adjustments: { educatorExpenses: adjustmentLine(figured, '11') } }),
  },
  {
    name: 'self-employed retirement plan: single amount / one row for each plan',
    newerForm: () => ({ adjustments: { seRetirement: 0, seRetirementPlans: [{ id: 1, owner: 'taxpayer', planType: 'sep', contributionRatePercent: 25, employerContribution: 3000 }] } }),
    olderForm: figured => ({ adjustments: { seRetirement: adjustmentLine(figured, '16') } }),
  },
  {
    name: 'self-employed health insurance: premiums typed / plans for Form 7206',
    newerForm: () => ({ adjustments: { seHealthInsurance: 0, selfEmployedHealthPlans: [{ id: 1, businessKey: BUSINESS_KEY, owner: 'taxpayer', premiums: 4800 }] } }),
    olderForm: () => ({ adjustments: { seHealthInsurance: 4800 } }),
  },
  {
    name: 'self-employed health insurance over the profit of the business: premiums typed / plans for Form 7206',
    newerForm: () => ({ adjustments: { seHealthInsurance: 0, selfEmployedHealthPlans: [{ id: 1, businessKey: BUSINESS_KEY, owner: 'taxpayer', premiums: 40000 }] } }),
    olderForm: () => ({ adjustments: { seHealthInsurance: 40000 } }),
  },
  {
    name: 'moving expenses: single amount / Form 3903',
    newerForm: () => ({ adjustments: { militaryMoving: 0, movingExpenseForm: { certified: true, transportationAndStorage: 3000, travel: 500, miles: 1000 } } }),
    olderForm: figured => ({ adjustments: { militaryMoving: adjustmentLine(figured, '14') } }),
  },
  {
    name: 'early withdrawal penalty: single amount / Form 1099-INT box 2',
    newerForm: () => ({ extraSources: [{ id: 71, type: '1099-INT', payer: 'Bank', amount: 0, earlyWithdrawalPenalty: 400 }] }),
    olderForm: () => ({ adjustments: { earlyWithdrawalPenalty: 400 } }),
  },
  {
    name: 'interest: single amount / Form 1099-INT',
    newerForm: () => ({ otherIncome: { interest: 0 }, extraSources: [{ id: 72, type: '1099-INT', payer: 'Bank', amount: 2500 }] }),
    olderForm: () => ({ otherIncome: { interest: 2500 } }),
  },
  {
    name: 'capital gains: totals / sales on Form 8949',
    newerForm: year => ({ otherIncome: { capitalSales: [
      { id: 1, description: 'Stock A', dateAcquired: '2015-01-05', dateSold: `${year}-03-03`, proceeds: 12000, costBasis: 5000, term: 'long', reportedOn: '1099-B', basisReported: true },
      { id: 2, description: 'Stock B', dateAcquired: `${year}-01-05`, dateSold: `${year}-06-03`, proceeds: 5000, costBasis: 4000, term: 'short', reportedOn: '1099-B', basisReported: true },
    ] } }),
    olderForm: () => ({ otherIncome: { capitalGains: { shortTerm: 1000, longTerm: 7000 } } }),
  },
  {
    name: 'capital losses over the yearly limit: totals / sales on Form 8949',
    newerForm: year => ({ otherIncome: { capitalSales: [
      { id: 1, description: 'Stock A', dateAcquired: '2015-01-05', dateSold: `${year}-03-03`, proceeds: 2000, costBasis: 11000, term: 'long', reportedOn: '1099-B', basisReported: true },
    ] } }),
    olderForm: () => ({ otherIncome: { capitalGains: { shortTerm: 0, longTerm: -9000 } } }),
  },
  {
    name: 'rental income: totals / one row for each property',
    newerForm: () => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 3000, taxes: 1000, depreciation: 4000 }] } }),
    olderForm: () => ({ otherIncome: { scheduleERental: { grossRents: 14000, expenses: 4000, depreciation: 4000, propertyState: 'HOME' } } }),
  },
  {
    name: 'rental loss: totals / one row for each property',
    newerForm: () => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 11000, taxes: 1000, depreciation: 6000 }] } }),
    olderForm: () => ({ otherIncome: { scheduleERental: { grossRents: 14000, expenses: 12000, depreciation: 6000, propertyState: 'HOME' } } }),
  },
  {
    name: 'farm profit: single amount / Schedule F by line',
    newerForm: () => ({ otherIncome: { scheduleFFarms: [{ id: 1, owner: 'taxpayer', principalCropOrActivity: 'Corn', salesOfRaisedProducts: 9000, expenses: { feed: 3000 } }] } }),
    olderForm: figured => ({ extraSources: [{ id: 73, type: 'Schedule F', payer: 'Farm', amount: line(figured.schedule1Lines, '6') }] }),
  },
  {
    name: 'unreported tips: single amount / Form 4137 by employer',
    newerForm: () => ({ otherIncome: { tipEmployers: [{ id: 1, owner: 'taxpayer', employerName: 'Cafe', tipsReceived: 3000, tipsReportedToEmployer: 1000 }] } }),
    olderForm: () => ({ otherIncome: { unreportedTips: 2000 } }),
  },
  {
    name: 'children under 17: count / Dependents section',
    newerForm: () => ({ dependents: { list: [
      { id: 1, name: 'A', dateOfBirth: `${SOME_CHILD_BORN}-05-05`, relationship: 'son_daughter', monthsLivedWithYou: 12 },
      { id: 2, name: 'B', dateOfBirth: `${SOME_CHILD_BORN}-08-05`, relationship: 'son_daughter', monthsLivedWithYou: 12 },
    ] } }),
    olderForm: () => ({ dependents: { childrenCount: 2 } }),
  },
  {
    name: 'other dependents: count / Dependents section',
    newerForm: () => ({ dependents: { list: [
      { id: 1, name: 'P', dateOfBirth: '1945-05-05', relationship: 'parent', monthsLivedWithYou: 12, youProvidedOverHalfSupport: true, grossIncome: 0 },
    ] } }),
    olderForm: () => ({ dependents: { childrenCount: 0, otherDependentsCount: 1 } }),
  },
  {
    name: 'American opportunity credit: expenses typed / one row for each student',
    newerForm: () => ({ dependents: { educationStudents: [{ id: 1, name: 'T', who: 'taxpayer', credit: 'aotc', qualifiedExpenses: 4000, aotcPriorYears: 0 }] } }),
    olderForm: () => ({ dependents: { educationExpensesAotc: 4000 } }),
  },
  {
    name: 'lifetime learning credit: expenses typed / one row for each student',
    newerForm: () => ({ dependents: { educationStudents: [{ id: 1, name: 'T', who: 'taxpayer', credit: 'llc', qualifiedExpenses: 4000 }] } }),
    olderForm: () => ({ dependents: { educationExpensesLlc: 4000 } }),
  },
  {
    name: 'foreign tax credit: single amount / Form 1116',
    newerForm: () => ({ dependents: { form1116IncomeRows: [{ id: 1, category: 'general', country: 'Canada', grossIncome: 10000, foreignTaxPaid: 900 }] } }),
    olderForm: figured => ({ dependents: { foreignTaxCredit: scheduleThreeLine(figured, '1') } }),
  },
  {
    name: 'premium tax credit with no advance payments: single amount / Forms 1095-A',
    newerForm: () => ({ dependents: { marketplaceStatements: [marketplaceStatement(900, 950, 0)] } }),
    olderForm: figured => ({ dependents: { premiumTaxCredit: scheduleThreeLine(figured, '9') } }),
  },
  {
    name: 'net premium tax credit: single amount / Forms 1095-A',
    newerForm: () => ({ dependents: { marketplaceStatements: [marketplaceStatement(900, 950, 100)] } }),
    olderForm: figured => ({ dependents: { premiumTaxCredit: scheduleThreeLine(figured, '9') } }),
  },
  {
    name: 'repayment of the advance premium tax credit: single amount / Forms 1095-A',
    newerForm: () => ({ dependents: { marketplaceStatements: [marketplaceStatement(900, 500, 880)] } }),
    olderForm: figured => ({ dependents: { excessAdvancePremiumTaxCreditRepayment: line(figured.otherTaxesCalc.scheduleTwo, '1a') } }),
  },
  {
    name: 'residential clean energy credit: single amount / Form 5695',
    years: [2024, 2025],
    newerForm: () => ({ dependents: { form5695Facts: { solarElectricCosts: 8000 } } }),
    olderForm: figured => ({ dependents: { residentialCleanEnergyCredit: scheduleThreeLine(figured, '5a') } }),
  },
  {
    name: 'energy efficient home improvement credit: single amount / Form 5695',
    years: [2024, 2025],
    newerForm: () => ({ dependents: { form5695Facts: { insulationAndAirSealingCosts: 3000 } } }),
    olderForm: figured => ({ dependents: { cleanEnergyCredit: scheduleThreeLine(figured, '5b') } }),
  },
  {
    name: 'adoption credit: single amount / Form 8839',
    newerForm: year => ({ dependents: { adoptionChildren: [{ id: 1, name: 'C', birthYear: SOME_CHILD_BORN, adoptionFinalYear: year, qualifiedExpenses: 2000 }] } }),
    olderForm: figured => ({ dependents: { adoptionCredit: scheduleThreeLine(figured, '6c') } }),
    years: [2024],
  },
  {
    name: 'credit for the elderly or the disabled: single amount / Schedule R',
    newerForm: () => ({ dependents: { scheduleRFacts: { taxpayerRetiredOnPermanentAndTotalDisability: true, taxpayerTaxableDisabilityIncome: 5000 } } }),
    olderForm: figured => ({ dependents: { elderlyDisabledCredit: scheduleThreeLine(figured, '6d') } }),
  },
  {
    name: 'household employment taxes: single amount / Schedule H',
    newerForm: () => ({ dependents: { householdEmployees: [{ id: 1, name: 'N', relationship: 'unrelated', cashWages: 9000 }] } }),
    olderForm: figured => ({ dependents: { householdEmploymentTax: line(figured.otherTaxesCalc.scheduleTwo, '9') } }),
  },
  {
    name: 'Schedule H line 17: the single state in the answers / a row for each state',
    newerForm: () => ({ dependents: { householdEmployees: [{ id: 1, name: 'N', relationship: 'unrelated', cashWages: 9000 }], scheduleHFacts: { allFutaWagesTaxableForState: false }, householdUnemploymentContributionRows: [{ id: 1, state: 'TX', stateTaxableWages: 7000, stateExperienceRate: 0.027, contributionsPaidByDueDate: 189 }] } }),
    olderForm: () => ({ dependents: { householdEmployees: [{ id: 1, name: 'N', relationship: 'unrelated', cashWages: 9000 }], scheduleHFacts: { allFutaWagesTaxableForState: false, unemploymentState: 'TX', stateTaxableWages: 7000, stateExperienceRate: 0.027, stateContributionsPaid: 189 } } }),
  },
  {
    name: 'estimated tax payments: single amount / payments with dates',
    newerForm: year => ({ dependents: { estimatedTaxPaymentRows: [{ id: 1, date: `${year}-04-15`, amount: 700 }, { id: 2, date: `${year}-06-15`, amount: 700 }] } }),
    olderForm: () => ({ dependents: { estimatedTaxPayments: 1400 } }),
  },
  {
    name: 'car loan interest: single amount / one row for each vehicle',
    years: [2025, 2026],
    newerForm: () => ({ additionalDeductions: { vehicleLoans: [{ id: 1, vin: '1HGCM82633A004352', interestPaid: 1800, loanAfter2024: true, securedByFirstLien: true, newVehicle: true, qualifyingVehicleType: true, finalAssemblyInUS: true, personalUse: true }] } }),
    olderForm: () => ({ additionalDeductions: { carLoanInterest: 1800 } }),
  },
  {
    name: 'home mortgage interest: single amount / Forms 1098',
    newerForm: () => ({ itemizedDeductions: { mortgageInterest: 0, form1098s: [{ id: 1, lender: 'Bank', mortgageInterest: 9000, outstandingPrincipal: 200000, originationDate: '2019-05-01' }] } }),
    olderForm: () => ({ itemizedDeductions: { mortgageInterest: 9000 } }),
  },
  {
    name: 'casualty loss in a disaster area: single amount / Form 4684',
    newerForm: year => ({ otherIncome: { casualtyProperties: [{ id: 1, description: 'Home', eventNumber: 1, propertyUse: 'personal', disaster: 'federal', dateAcquired: '2010-01-01', dateOfCasualty: `${year}-04-04`, costOrOtherBasis: 60000, reimbursement: 0, fairMarketValueBefore: 90000, fairMarketValueAfter: 50000 }] } }),
    olderForm: figured => ({ itemizedDeductions: { casualtyLoss: Number(((figured as unknown as { form4684?: { lines?: Record<string, number> } }).form4684?.lines || {})['18']) || 0 } }),
  },
  {
    name: 'net operating loss: line 8a item / Form 172 by year',
    newerForm: () => ({ otherIncome: { netOperatingLosses: [{ id: 1, owner: 'taxpayer', lossYear: 2022, amount: 6000 }] } }),
    olderForm: () => ({ otherIncome: { otherIncomeItems: [{ id: 1, line: '8a', amount: 6000, owner: 'taxpayer' }] } }),
  },
  {
    name: 'canceled debt: line 8c item / one row for each debt',
    newerForm: year => ({ otherIncome: { canceledDebts: [{ id: 1, creditor: 'Card', owner: 'taxpayer', dateCanceled: `${year}-05-05`, amountCanceled: 4000, kind: 'personal' }] } }),
    olderForm: () => ({ otherIncome: { otherIncomeItems: [{ id: 1, line: '8c', amount: 4000, owner: 'taxpayer' }] } }),
  },
  {
    name: 'business income: Form 1099-NEC with one expense total / Schedule C business',
    newerForm: () => ({}),
    olderForm: () => ({ otherIncome: { scheduleCBusinesses: [], scheduleCExpenses: 2000 }, extraSources: [{ id: 74, type: '1099-NEC', payer: 'Client', amount: 26000 }] }),
    residencies: ['resident', 'part_year'],
  },
  {
    name: 'home used for business: facts with one business / the list of homes',
    newerForm: () => ({ otherIncome: { homesUsedForBusiness: [{ id: 1, areaUsedOnlyForBusiness: { 1: 240 }, totalAreaOfHome: 1200, rentIndirect: 9000, utilitiesIndirect: 2000, homeBasis: 90000, dateFirstUsedForBusiness: '2019-04-01', operatingExpenseCarryover: 200 }] } }),
    olderForm: () => ({ otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Repairs', owner: 'taxpayer', otherReceipts: 26000, expenses: { supplies: 2000 }, homeOfficeFacts: { areaUsedForBusiness: 240, totalAreaOfHome: 1200, rentIndirect: 9000, utilitiesIndirect: 2000, homeBasis: 90000, dateFirstUsedForBusiness: '2019-04-01', operatingExpenseCarryover: 200 } }] } }),
  },
  {
    name: 'simplified method for a home: square feet with the business / the list of homes',
    newerForm: () => ({ otherIncome: { homesUsedForBusiness: [{ id: 1, homeExpenseMethod: 'simplifiedMethod', areaUsedOnlyForBusiness: { 1: 240 } }] } }),
    olderForm: () => ({ otherIncome: { scheduleCBusinesses: [{ id: 1, name: 'Repairs', owner: 'taxpayer', otherReceipts: 26000, expenses: { supplies: 2000 }, homeOfficeSquareFeet: 240 }] } }),
  },
  {
    name: 'home used for business: interest and taxes only with the home / also in full on Schedule A',
    newerForm: () => ({ itemizedDeductions: { mortgageInterest: 0, realEstateTax: 0 }, otherIncome: { homesUsedForBusiness: [{ id: 1, areaUsedOnlyForBusiness: { 1: 240 }, totalAreaOfHome: 1200, mortgageInterestIndirect: 21000, realEstateTaxesIndirect: 4000, placeOfInterestAndTaxes: 'onlyHere' }] } }),
    olderForm: () => ({ itemizedDeductions: { mortgageInterest: 0, realEstateTax: 4000, form1098s: [{ id: 1, lender: 'Bank', mortgageInterest: 21000 }] }, otherIncome: { homesUsedForBusiness: [{ id: 1, areaUsedOnlyForBusiness: { 1: 240 }, totalAreaOfHome: 1200, mortgageInterestIndirect: 21000, realEstateTaxesIndirect: 4000, placeOfInterestAndTaxes: 'wholeAmountOnScheduleA' }] } }),
  },
  {
    name: 'capital loss carryover: single amount / short-term and long-term',
    newerForm: () => ({ otherIncome: { capitalGains: { shortTerm: 0, longTerm: 0, shortTermCarryover: 2000 } } }),
    olderForm: () => ({ otherIncome: { capitalGains: { shortTerm: 0, longTerm: 0, carryoverLoss: 2000 } } }),
  },
  {
    name: 'rental depreciation: single amount / Form 4562 by asset',
    newerForm: () => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 3000 }],
      depreciableAssets: [{ id: 1, description: 'House', usedIn: 'rental:1', recoveryPeriod: '27.5', datePlacedInService: '2020-01-10', cost: 110000 }] } }),
    olderForm: figured => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 3000, depreciation: figured.scheduleECalc.depreciation }] } }),
  },
  {
    name: 'reforestation costs: line 24d amount / amortized costs',
    newerForm: () => ({ otherIncome: { amortizedCosts: [{ id: 1, description: 'Seedlings', usedIn: 'timber', kindOfAmortizedCost: 'reforestationCosts', costToAmortize: 18400, dateAmortizationBegins: '2023-04-10' }] } }),
    olderForm: figured => ({ adjustments: { otherAdjustmentItems: [{ id: 1, line: '24d', amount: adjustmentLine(figured, '24d') }] } }),
  },
  {
    name: 'rental amortization: other expenses / amortized costs',
    newerForm: () => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 3000 }],
      amortizedCosts: [{ id: 1, description: 'Lease', usedIn: 'rental:1', kindOfAmortizedCost: 'leaseAcquisitionCosts', costToAmortize: 6000, monthsOfAmortization: 60, dateAmortizationBegins: '2023-01-01' }] } }),
    olderForm: figured => ({ otherIncome: { rentalProperties: [{ id: 1, address: '1 Main St', propertyState: 'HOME', propertyType: '1', fairRentalDays: 365, rentsReceived: 14000, repairs: 3000, otherExpenses: figured.amortizationOfYear?.amortizationFormLines[figured.amortizationOfYear.amortizationFormLines['44'] === undefined ? '3' : '44'] }] } }),
  },
  {
    name: 'pension: taxable amount only / gross distribution on Form 1099-R',
    newerForm: () => ({ extraSources: [{ id: 75, type: '1099-R', payer: 'Plan', amount: 7000, grossDistribution: 7000, distributionCode: '7' }] }),
    olderForm: () => ({ extraSources: [{ id: 75, type: '1099-R', payer: 'Plan', amount: 7000, distributionCode: '7' }] }),
  },
  {
    name: 'early distribution: checkbox / code 1 on Form 1099-R',
    newerForm: () => ({ extraSources: [{ id: 76, type: '1099-R', payer: 'Plan', amount: 7000, grossDistribution: 7000, distributionCode: '1' }] }),
    olderForm: () => ({ extraSources: [{ id: 76, type: '1099-R', payer: 'Plan', amount: 7000, grossDistribution: 7000, earlyDistributionPenalty: true }] }),
  },
  {
    name: 'HSA distribution not used for medical expenses: line 8f and the additional tax typed / Form 8889 Part II',
    newerForm: () => ({ adjustments: { hsaDistributions: [{ id: 1, owner: 'taxpayer', distributionCode: '1', distributions: 1500, qualifiedMedicalExpenses: 500 }] } }),
    olderForm: figured => ({ otherIncome: { otherIncomeItems: [{ id: 1, line: '8f', amount: 1000, owner: 'taxpayer' }] }, dependents: { scheduleTwoOtherTaxes: { hsaDistributionAdditionalTax: line(figured.otherTaxesCalc.scheduleTwo, '17c') } } }),
  },
  {
    name: 'overtime: single amount / amount on each Form W-2',
    years: [2025],
    newerForm: () => ({ firstW2: { overtimeAmount: 2000, overtimeBasis: 'flsa_premium' } }),
    olderForm: () => ({ additionalDeductions: { qualifiedOvertime: 2000 } }),
  },
  {
    name: 'tips: single amount / occupation and amount on each Form W-2',
    years: [2025, 2026],
    newerForm: () => ({ firstW2: { box7: 3000, tippedOccupationCodes: '102', qualifiedTips: 3000 } }),
    olderForm: () => ({ firstW2: { box7: 3000 }, additionalDeductions: { qualifiedTips: 3000 } }),
  },
];

/** Pairs in the input types that this file does not compare, and why. Printed with the result. */
export const PAIRS_NOT_COMPARED: { name: string; reason: string }[] = [
  { name: 'excess business loss: line 8p item / Form 461', reason: 'the loss must be over the Form 461 limit, so the two returns would not hold the same business income' },
  { name: 'boxes for age 65 and blindness: count / birth dates', reason: 'the count does not say who is 65 and who is blind, which state rules need; Illinois, Indiana, Ohio and Virginia say so on the return' },
  { name: 'clean vehicle credit: single amount / Form 8936', reason: 'the older amount is shared with the home improvement credit, which is compared' },
  { name: 'net qualified disaster loss: single amount / Form 4684', reason: 'the older amount has no matching casualty loss lines; the casualty loss itself is compared' },
  { name: 'business depreciation: expense line / Form 4562 by asset', reason: 'both reach the state rules only as the net profit of the business; the rental pair compares the asset rows' },
  { name: 'unreported tips of the spouse: single amount / Form 4137 by employer', reason: 'the same code as for the taxpayer, which is compared' },
];

interface ExpectedDifference { pair: string; returnId: string; reason: string }
/** A state or local return whose own rule needs a fact that only the rows hold. Each says so in a note on the return where tax changes. */
const expected = (pair: string, returnIds: string[], reason: string): ExpectedDifference[] => returnIds.map(returnId => ({ pair, returnId, reason }));
const EXPECTED_DIFFERENCES: ExpectedDifference[] = [
  ...expected('IRA contributions: single amount / by person', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('HSA contributions: single amount / Form 8889 for each account holder', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('educator expenses: single amount / by person', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('self-employed retirement plan: single amount / one row for each plan', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('early withdrawal penalty: single amount / Form 1099-INT box 2', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('interest: single amount / Form 1099-INT', ['MD'], "line 13D-5a is one spouse's own income, and the older amount names no person (the taxpayer's is used)"),
  ...expected('early withdrawal penalty: single amount / Form 1099-INT box 2', ['PA'], 'Pennsylvania takes a penalty only off the interest of the same account, and the older amount names no account'),
  ...expected('capital gains: totals / sales on Form 8949', ['AZ'], 'the subtraction for assets acquired after 2011 needs the date each asset was acquired'),
  ...expected('children under 17: count / Dependents section', ['CO', 'IL', 'MA', 'MN', 'NY', 'NY-yonkers_resident'], 'the credit for young children needs birth dates (Massachusetts: the older state table reads only the people)'),
  ...expected('other dependents: count / Dependents section', ['MD', 'MD-county', 'MA', 'MN'], 'the exemption for a dependent aged 65 or older needs the birth date (Massachusetts: the older state table reads only the people; Minnesota: a line that changes no tax)'),
  ...expected('net premium tax credit: single amount / Forms 1095-A', ['OR'], 'Oregon subtracts the whole credit of Form 8962 line 24, and the older amount is only the net credit or the repayment'),
  ...expected('repayment of the advance premium tax credit: single amount / Forms 1095-A', ['OR'], 'Oregon subtracts the whole credit of Form 8962 line 24, and the older amount is only the net credit or the repayment'),
  ...expected('repayment of the advance premium tax credit: single amount / Forms 1095-A', ['OR-portland_arts_tax'], 'figured from the Oregon return'),
  ...expected('home mortgage interest: single amount / Forms 1098', ['AR', 'KS', 'KY', 'OR'], 'the interest is on the line for interest reported on Form 1098 or on the line for other interest; the total is the same'),
  ...expected('casualty loss in a disaster area: single amount / Form 4684', ['AL'], 'Alabama uses 10% of its own income as the floor, and the older amount is after the federal floor'),
  ...expected('net operating loss: line 8a item / Form 172 by year', ['IA', 'IA-surtaxes'], 'Iowa adds back only losses from before 2023, and the older amount names no year'),
  ...expected('business income: Form 1099-NEC with one expense total / Schedule C business', ['MA'], 'the older Massachusetts state table takes the form without its expenses; it is replaced once its instructions can be read (owner action A1)'),
  ...expected('farm profit: single amount / Schedule F by line', ['OR-portland_business'], 'the gross receipts lines need the gross farm income, and the older amount is only the profit'),
];

const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
/** `panel`: an answer the locality asks before it figures its return. */
const LOCALITIES: { state: string; locality: string; boxTwenty: string; schoolDistrict?: string; panel?: { itemKey: string; row: Record<string, unknown> } }[] = [
  { state: 'NY', locality: 'NYC', boxTwenty: 'NYC' },
  { state: 'NY', locality: 'YONKERS', boxTwenty: 'YONKERS' },
  { state: 'MD', locality: 'MONTGOMERY', boxTwenty: '' },
  { state: 'MI', locality: 'DETROIT', boxTwenty: 'DETROIT' },
  { state: 'MI', locality: 'OTHER', boxTwenty: 'DETROIT', panel: { itemKey: 'mi-detroit-work', row: { w2: 1, workdays: 240, daysInDetroit: 180 } } },
  { state: 'MI', locality: 'OTHER', boxTwenty: 'GRAND RAPIDS' },
  { state: 'IN', locality: 'MARION', boxTwenty: '' },
  { state: 'OH', locality: '2504', boxTwenty: 'COLUMBUS', schoolDistrict: '2101' },
  { state: 'PA', locality: '700102', boxTwenty: '700102' },
  { state: 'PA', locality: '510101', boxTwenty: 'PHILADELPHIA' },
  { state: 'IA', locality: '01-0018', boxTwenty: '' },
  { state: 'MO', locality: 'ST_LOUIS', boxTwenty: 'ST LOUIS' },
  { state: 'OR', locality: 'PORTLAND_MULTNOMAH', boxTwenty: '', panel: { itemKey: 'or-portland-business', row: { doesBusinessThere: 'yes' } } },
];

type Residency = 'resident' | 'part_year' | 'nonresident';
interface Jurisdiction { state: string; locality?: string; boxTwenty?: string; schoolDistrict?: string; panel?: { itemKey: string; row: Record<string, unknown> } }

/** A return with wages, a business, some interest and itemized deductions, so that most lines of a state form are used. */
function buildReturn(jurisdiction: Jurisdiction, year: TaxYear, filingStatus: FilingStatus, residency: Residency, facts: EnteredFacts): StateOverrides {
  const { state } = jurisdiction;
  const withHomeState = (rows: unknown): unknown => JSON.parse(JSON.stringify(rows).replace(/"HOME"/g, `"${state}"`));
  const otherIncome = withHomeState({
    interest: 600,
    scheduleCBusinesses: [{ id: 1, name: 'Repairs', owner: 'taxpayer', otherReceipts: 26000, expenses: { supplies: 2000 } }],
    ...facts.otherIncome,
    sources: facts.extraSources || [],
  }) as OtherIncomeInput;
  const wages = 32000;
  const out: StateOverrides = {
    year,
    filingStatus,
    residentState: residency === 'resident' ? state : 'TX',
    taxpayer: { dateOfBirth: '1985-02-02', ...facts.taxpayer },
    w2s: [{ box1: wages, box2: 3000, owner: 'taxpayer', states: [{ state, stateWages: wages, stateTaxWithheld: 1200, localWages: jurisdiction.boxTwenty ? wages : 0, localTaxWithheld: jurisdiction.boxTwenty ? 300 : 0, localityName: jurisdiction.boxTwenty || '' }], ...facts.firstW2 }],
    otherIncome,
    adjustments: { studentLoan: 0, ira: 0, hsa: 0, ...facts.adjustments } as AdjustmentsInput,
    dependents: { childrenCount: 0, ...facts.dependents } as DependentsInput,
    itemizedDeductions: { medicalExpenses: 9000, realEstateTax: 6000, mortgageInterest: 9000, charity: 2000, ...facts.itemizedDeductions },
    additionalDeductions: facts.additionalDeductions,
  };
  if (jurisdiction.panel) out.statePanels = [{ id: 1, state, section: 'credits', itemKey: jurisdiction.panel.itemKey, amount: 0, rows: [jurisdiction.panel.row] }];
  if (filingStatus === 'married_joint') out.spouse = { dateOfBirth: '1986-03-03' };
  if (jurisdiction.locality && residency === 'resident') out.residentLocality = jurisdiction.locality;
  if (jurisdiction.schoolDistrict && residency === 'resident') out.residentSchoolDistrict = jurisdiction.schoolDistrict;
  if (residency === 'part_year') {
    out.residencyPeriods = [
      { id: 1, state, locality: jurisdiction.locality, schoolDistrict: jurisdiction.schoolDistrict, from: `${year}-01-01`, to: `${year}-06-30` },
      { id: 2, state: 'TX', from: `${year}-07-01`, to: `${year}-12-31` },
    ];
  }
  if (residency === 'nonresident') out.incomeAssignments = [{ id: 1, item: BUSINESS_KEY, state }];
  return out;
}

/** `--all` figures every year, status and residency for every state (several minutes); the usual run a chosen part of them. */
const EVERY_RETURN: [TaxYear, FilingStatus, Residency][] = ([2024, 2025, 2026] as TaxYear[]).flatMap(year => (['single', 'married_joint'] as FilingStatus[])
  .flatMap(status => (['resident', 'part_year', 'nonresident'] as Residency[]).map((residency): [TaxYear, FilingStatus, Residency] => [year, status, residency])));
const USUAL_RETURNS: [TaxYear, FilingStatus, Residency][] = [
  [2024, 'single', 'resident'], [2025, 'married_joint', 'resident'], [2026, 'single', 'resident'], [2025, 'single', 'part_year'], [2025, 'single', 'nonresident'],
];
/** Left out: no tax is figured (their income line, from the older state table, ignores expenses against a Form 1099-NEC). */
const NO_INCOME_TAX = ['AK', 'FL', 'NV', 'NH', 'SD', 'TN', 'TX', 'WY'];

const SMALLEST_DIFFERENCE = 0.02;

function numbersOf(r: StateReturnCalculation | LocalReturnCalculation): Record<string, number> {
  const out: Record<string, number> = {};
  Object.entries(r.lines || {}).forEach(([key, value]) => { if (typeof value === 'number') out[`line ${key}`] = value; });
  (['totalTax', 'totalPayments', 'refund', 'amountOwed', 'netOutcome', 'taxBeforeCredits', 'stateTaxableIncome', 'stateTaxLiability', 'stateWages'] as const)
    .forEach(key => { const value = (r as unknown as Record<string, unknown>)[key]; if (typeof value === 'number') out[key] = value; });
  (r.credits || []).forEach(credit => { out[`credit ${credit.id}`] = credit.allowed; });
  return out;
}

function differences(a: Record<string, number>, b: Record<string, number>): string[] {
  return Array.from(new Set([...Object.keys(a), ...Object.keys(b)]))
    .filter(key => Math.abs((a[key] || 0) - (b[key] || 0)) > SMALLEST_DIFFERENCE)
    .map(key => `${key}: older ${a[key] || 0}, newer ${b[key] || 0}`);
}

const federalNumbers = (r: TaxCalculationSummary): Record<string, number> => ({
  adjustedGrossIncome: r.agiCalc.result, taxableIncome: r.taxableIncomeCalc.result, overpayment: r.overpaymentLines?.line34 || 0, otherTaxes: r.otherTaxesCalc.result,
  ...Object.fromEntries(Object.entries(r.schedule1Lines || {}).map(([k, v]) => [`Schedule 1 line ${k}`, Number(v) || 0])),
  ...Object.fromEntries(Object.entries(r.schedule1AdjustmentLines || {}).map(([k, v]) => [`Schedule 1 line ${k}`, Number(v) || 0])),
});

const showAll = process.argv.includes('--all');
const onlyPair = (process.argv.find(a => a.startsWith('--pair=')) || '').slice('--pair='.length);
const pairs = PAIRS.filter(p => p.name.includes(onlyPair));

interface PairResult { failures: string[]; seen: string[]; compared: number }

/** Figures and compares every return of some of the pairs. */
function comparePairs(names: string[]): PairResult {
  const failures: string[] = [];
  const seen = new Set<string>();
  let compared = 0;
  const jurisdictions: Jurisdiction[] = [...STATES.filter(state => !NO_INCOME_TAX.includes(state)).map(state => ({ state })), ...LOCALITIES];
  for (const pair of pairs.filter(p => names.includes(p.name))) {
    const changesNothing = new Set<string>();
    for (const [year, filingStatus, residency] of (showAll ? EVERY_RETURN : USUAL_RETURNS).filter(([y, f, r]) => (!pair.years || pair.years.includes(y)) && (!pair.statuses || pair.statuses.includes(f)) && (!pair.residencies || pair.residencies.includes(r)))) {
      for (const jurisdiction of jurisdictions) {
        const figure = (facts: EnteredFacts) => calculateTaxes(makeState(buildReturn(jurisdiction, year, filingStatus, residency, facts)));
        const newer = figure(pair.newerForm(year));
        const olderFacts = pair.olderForm(newer, year);
        const older = figure(olderFacts);
        const where = `${pair.name} | ${year} ${filingStatus} ${residency} ${jurisdiction.state}${jurisdiction.locality ? ` (${jurisdiction.locality}, ${jurisdiction.boxTwenty})` : ''}`;
        const federal = differences(federalNumbers(older), federalNumbers(newer));
        if (federal.length) { changesNothing.add(`${pair.name}: the federal return differs between the two forms, so the pair is not the same facts (${where}): ${federal.join('; ')}`); continue; }
        compared++;
        const compare = (kind: string, a: (StateReturnCalculation | LocalReturnCalculation)[], b: (StateReturnCalculation | LocalReturnCalculation)[], id: (r: never) => string) => {
          const ids = Array.from(new Set([...a, ...b].map(r => id(r as never))));
          ids.forEach(returnId => {
            const one = a.find(r => id(r as never) === returnId);
            const two = b.find(r => id(r as never) === returnId);
            const different = one && two ? differences(numbersOf(one), numbersOf(two)) : ['the return is there only with one form'];
            if (!different.length) return;
            const expected = EXPECTED_DIFFERENCES.find(e => e.pair === pair.name && e.returnId === returnId);
            if (expected) { seen.add(`${expected.pair}|${expected.returnId}`); return; }
            failures.push(`${where} ${kind} ${returnId}: ${different.slice(0, showAll ? 99 : 6).join('; ')}`);
          });
        };
        compare('state return', older.stateReturnsCalc, newer.stateReturnsCalc, (r: StateReturnCalculation) => r.state);
        compare('local return', older.localReturnsCalc || [], newer.localReturnsCalc || [], (r: LocalReturnCalculation) => r.id);
      }
    }
    changesNothing.forEach(message => { if (failures.filter(f => f.startsWith(`${pair.name}: the federal`)).length < 3) failures.push(message); });
  }
  return { failures, seen: Array.from(seen), compared };
}

/**
 * Nebraska's Earned Income Worksheet: a box the filer checked in older drafts, or the federal net operating loss deduction from
 * which it is figured now. The loss also changes the federal return, so only the credit is compared: neither form allows it,
 * the figured answer wins over the box, and a return with neither has the credit.
 */
function nebraskaWorksheetFailures(): string[] {
  const nebraskaCreditOf = (isBoxChecked: boolean, lossDeductionAmount: number): number => {
    const nebraskaStateReturn = calculateTaxes(makeState({
      year: 2025, filingStatus: 'head_of_household', residentState: 'NE', w2s: [{ box1: 40000, states: [{ state: 'NE', stateWages: 40000 }] }],
      dependents: { childrenCount: 0, list: [{ id: 1, name: 'Child', dateOfBirth: `${SOME_CHILD_BORN}-01-01`, relationship: 'son_daughter', monthsLivedWithYou: 12, idType: 'ssn' }] },
      otherIncome: { otherIncomeItems: lossDeductionAmount ? [{ id: 1, line: '8a', amount: lossDeductionAmount }] : [] } as unknown as OtherIncomeInput,
      statePanels: isBoxChecked ? [{ id: 1, state: 'NE', section: 'adjustments', itemKey: 'ne-facts', amount: 0, rows: [{ id: 1, eicNolDisqualified: true }] }] : [],
    })).stateReturnsCalc.find(stateReturn => stateReturn.state === 'NE');
    return nebraskaStateReturn?.credits?.find(creditOnReturn => creditOnReturn.id === 'eic')?.allowed || 0;
  };
  const LOSS_OVER_THE_LIMIT = 12000;
  const LOSS_UNDER_THE_LIMIT = 1000;
  return ([
    ['the box alone allows a credit', nebraskaCreditOf(true, 0) !== 0], ['a loss over the limit allows a credit', nebraskaCreditOf(false, LOSS_OVER_THE_LIMIT) !== 0],
    ['the box wins over a figured loss under the limit', nebraskaCreditOf(true, LOSS_UNDER_THE_LIMIT) === 0], ['no credit without the box and without a loss', nebraskaCreditOf(false, 0) === 0],
  ] as [string, boolean][]).filter(([, isWrong]) => isWrong).map(([whatIsWrong]) => `Nebraska Earned Income Worksheet, box of older drafts / figured from line 8a: ${whatIsWrong}`);
}

/** The pairs are shared out over the processor's cores, as they take several minutes one after another. */
async function run(): Promise<void> {
  const workerCount = Math.max(1, Math.min(pairs.length, cpus().length));
  const results = await Promise.all(Array.from({ length: workerCount }, (_, i) => new Promise<PairResult>((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { argv: process.argv.slice(2), workerData: pairs.filter((_pair, k) => k % workerCount === i).map(p => p.name) });
    worker.on('message', resolve);
    worker.on('error', reject);
    worker.on('exit', code => { if (code) reject(new Error(`A comparison thread stopped with code ${code}`)); });
  })));
  await loadAllRateTables();
  const failures = results.flatMap(r => r.failures).concat(nebraskaWorksheetFailures());
  const seen = new Set(results.flatMap(r => r.seen));
  const compared = results.reduce((sum, r) => sum + r.compared, 0);
  EXPECTED_DIFFERENCES.filter(e => pairs.some(p => p.name === e.pair) && !seen.has(`${e.pair}|${e.returnId}`)).forEach(e => failures.push(`EXPECTED_DIFFERENCES has "${e.pair}" for ${e.returnId}, but the two forms now agree: remove the entry.`));
  if (failures.length) {
    console.error(`\n${failures.length} difference(s) between an older single amount and the newer rows or form:\n  ` + failures.join('\n  '));
    process.exit(1);
  }
  console.log(`✓ Inputs entered in two forms: ${pairs.length} pairs, ${compared} returns figured both ways give the same state and local returns.`);
  console.log(`  Not compared: ${PAIRS_NOT_COMPARED.map(p => p.name).join('; ')}.`);
}

const work = isMainThread ? run() : loadAllRateTables().then(() => { parentPort!.postMessage(comparePairs(workerData as string[])); });
work.catch(e => { console.error(e); process.exit(1); });
