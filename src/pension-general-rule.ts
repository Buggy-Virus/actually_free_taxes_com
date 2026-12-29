/**
 * The General Rule of Pub. 939 (Form 1040 line 5b): the tax-free part of a pension or annuity that the Simplified Method
 * doesn't cover, such as an annuity bought from an insurance company.
 *
 * Sources, read 2026-12-29: Pub. 939 (Rev. December 2025; the same text applies to 2024, 2025 and 2026 payments, because
 * the tax-free part is fixed when the annuity starts); 26 CFR 1.72-5(a) and (b) (expected return for one and two lives)
 * and 1.72-9 (tables).
 *
 * - Step 3: investment in the contract divided by expected return, "round to three decimal places". Step 4: that
 *   percentage of "the first regular periodic payment". Step 5: times "the number of payments received during the year".
 * - "If your annuity starting date is after 1986, the total amount of annuity income that is tax free over the years can't
 *   exceed your net cost", figured without the refund feature.
 * - Only Tables V to VIII are here. Someone whose percentage came from Tables I to IV, or from an IRS ruling, enters the
 *   percentage or the tax-free amount: it doesn't change from year to year.
 */
import { dollarsAndCents } from './amount-text.js';
import { getLocalTable, registerTableNeededByReturn } from './local-rules/tables.js';
import type { IncomeSource } from './types.js';

/** Tables V, VI, VIA, VII and VIII (src/pension-annuity-tables.ts). Rows are ages 5 to 115. */
export interface AnnuityMultipleTables {
  /** Table V. */
  singleLifeMultiples: number[];
  /** Table VI: until the second death. Columns are the younger person's age, from 5. */
  lastSurvivorMultiples: number[][];
  /** Table VIA: until the first death. */
  bothAliveMultiples: number[][];
  /** Table VII: columns are 1 to 40 years of guaranteed payments. */
  refundFeaturePercentages: number[][];
  /** Table VIII: columns are terms of 1 to 40 years. */
  temporaryLifeMultiples: number[][];
}

const ANNUITY_TABLE_ID = 'federal_annuity_multiples';
const contractKindOf = (retirementForm1099R: IncomeSource) => String(retirementForm1099R.annuityContractKind || '');
registerTableNeededByReturn(ANNUITY_TABLE_ID, () => import('./pension-annuity-tables.js').then(tableModule => tableModule.TABLE),
  returnInputs => (returnInputs.otherIncome?.sources || []).some(incomeSource => incomeSource.type === '1099-R' && !['', 'exclusion_known'].includes(contractKindOf(incomeSource))));

const YOUNGEST_TABLE_AGE = 5;
const OLDEST_TABLE_AGE = 115;
const LONGEST_TABLE_TERM = 40;

/**
 * "Adjustments to Tables I, II, V, VI and VIA" (Pub. 939 page 14): added to the multiple when payments are not monthly, by
 * whole months from the annuity starting date to the first payment (the first figure is for 0 and 1).
 */
const ANNUITY_MULTIPLE_ADJUSTMENTS: Record<number, number[]> = {
  1: [0.5, 0.5, 0.4, 0.3, 0.2, 0.1, 0, 0, -0.1, -0.2, -0.3, -0.4, -0.5],
  2: [0.2, 0.2, 0.1, 0, 0, -0.1, -0.2],
  4: [0.1, 0.1, 0, -0.1],
};

const amountNotBelowZero = (typedDollarAmount: unknown) => Math.max(0, Number(typedDollarAmount) || 0);
/** Whole cents. The small addition keeps an exact half cent, such as 363.825, from being rounded down as 363.82499. */
const roundToCents = (unroundedDollarAmount: number) => Math.round(unroundedDollarAmount * 100 + 1e-6) / 100;
const isLeftBlank = (typedDollarAmount: unknown) => typedDollarAmount === undefined || typedDollarAmount === null || String(typedDollarAmount) === '';

export interface GeneralRuleResult {
  /** Undefined when a fact is missing: nothing is excluded and a note says what to enter. */
  taxablePensionAmount?: number;
  generalRuleAmounts: Record<string, number>;
  notes: string[];
}

/** True when the filer chose the General Rule on this Form 1099-R. */
export const usesGeneralRule = (retirementForm1099R: IncomeSource): boolean => contractKindOf(retirementForm1099R) !== '';

export function figureGeneralRule(retirementForm1099R: IncomeSource, grossDistributionReceived: number): GeneralRuleResult {
  const generalRuleAmounts: Record<string, number> = {};
  const factsStillMissing: string[] = [];
  const annuityContractKind = contractKindOf(retirementForm1099R);
  const netCostOfContract = amountNotBelowZero(retirementForm1099R.costInPlan);
  const firstRegularPayment = amountNotBelowZero(retirementForm1099R.firstRegularAnnuityPayment);
  const paymentsReceivedThisYear = amountNotBelowZero(retirementForm1099R.annuityPaymentsReceivedThisYear);
  const survivorPaymentTyped = !isLeftBlank(retirementForm1099R.annuityPaymentAfterFirstDeath);
  // Left blank, a joint and survivor annuity pays the survivor the same; one that changes at the first death stops.
  const paymentAfterFirstDeath = survivorPaymentTyped ? amountNotBelowZero(retirementForm1099R.annuityPaymentAfterFirstDeath) : annuityContractKind === 'changes_at_first_death' ? 0 : firstRegularPayment;
  // The limit of net cost is for annuities that started after 1986.
  const annuityStartedBefore1987 = String(retirementForm1099R.annuityStartDate || '') !== '' && String(retirementForm1099R.annuityStartDate) < '1987-01-01';
  if (netCostOfContract <= 0 && !(annuityStartedBefore1987 && annuityContractKind === 'exclusion_known')) factsStillMissing.push('your net cost');
  if (paymentsReceivedThisYear <= 0) factsStillMissing.push('the number of payments received this year');

  let taxFreePerPayment = 0;
  if (annuityContractKind === 'exclusion_known') {
    taxFreePerPayment = amountNotBelowZero(retirementForm1099R.taxFreeAmountPerPayment);
    if (taxFreePerPayment <= 0) {
      generalRuleAmounts.exclusionPercentage = Math.min(100, amountNotBelowZero(retirementForm1099R.exclusionPercentageFiguredBefore));
      taxFreePerPayment = generalRuleAmounts.exclusionPercentage / 100 * firstRegularPayment;
      if (taxFreePerPayment <= 0) factsStillMissing.push('the tax-free part of each payment, or the exclusion percentage and the first regular payment');
    }
  } else {
    const paymentIsVariable = Boolean(retirementForm1099R.annuityPaymentIsVariable);
    if (firstRegularPayment <= 0 && !paymentIsVariable) factsStillMissing.push('the first regular payment');
    // A variable annuity's payments are counted, not added up: one unit a payment.
    const amountOfOnePayment = firstRegularPayment > 0 ? firstRegularPayment : 1;
    const amountOfSurvivorPayment = firstRegularPayment > 0 || survivorPaymentTyped ? paymentAfterFirstDeath : annuityContractKind === 'changes_at_first_death' ? 0 : 1;
    const expectedReturnOfContract = figureExpectedReturn(retirementForm1099R, annuityContractKind, amountOfOnePayment, amountOfSurvivorPayment, generalRuleAmounts, factsStillMissing);
    const refundFeatureValue = factsStillMissing.length > 0 ? 0 : figureRefundFeature(retirementForm1099R, annuityContractKind, netCostOfContract, amountOfOnePayment, amountOfSurvivorPayment, generalRuleAmounts, factsStillMissing);
    if (factsStillMissing.length === 0 && expectedReturnOfContract > 0) {
      generalRuleAmounts.investmentInContract = roundToCents(Math.max(0, netCostOfContract - refundFeatureValue));
      const paidToSurvivorNow = Boolean(retirementForm1099R.annuityPaidToSurvivorNow);
      if (paymentIsVariable) {
        generalRuleAmounts.expectedPayments = Math.round(expectedReturnOfContract / amountOfOnePayment * 1000) / 1000;
        taxFreePerPayment = roundToCents(generalRuleAmounts.investmentInContract / generalRuleAmounts.expectedPayments) * (paidToSurvivorNow ? amountOfSurvivorPayment / amountOfOnePayment : 1);
      } else {
        generalRuleAmounts.expectedReturnOfContract = roundToCents(expectedReturnOfContract);
        const exclusionPercentageAsRatio = Math.min(1, Math.round(generalRuleAmounts.investmentInContract / expectedReturnOfContract * 1000) / 1000);
        generalRuleAmounts.exclusionPercentage = Math.round(exclusionPercentageAsRatio * 1000) / 10;
        // "Each annuitant applies the same exclusion percentage to their initial payment called for in the contract."
        taxFreePerPayment = exclusionPercentageAsRatio * (paidToSurvivorNow ? paymentAfterFirstDeath : firstRegularPayment);
      }
    }
  }
  if (factsStillMissing.length > 0) {
    return { generalRuleAmounts, notes: [`General Rule (Pub. 939): enter ${factsStillMissing.join('; ')}. Until then none of this pension or annuity is treated as tax free.`] };
  }
  generalRuleAmounts.taxFreePerPayment = roundToCents(taxFreePerPayment);
  generalRuleAmounts.taxFreeThisYear = Math.min(grossDistributionReceived, roundToCents(taxFreePerPayment * paymentsReceivedThisYear));
  if (!annuityStartedBefore1987) {
    const costNotYetRecovered = roundToCents(Math.max(0, netCostOfContract - amountNotBelowZero(retirementForm1099R.previouslyRecovered)));
    generalRuleAmounts.taxFreeThisYear = Math.min(generalRuleAmounts.taxFreeThisYear, costNotYetRecovered);
    generalRuleAmounts.costLeftForNextYear = roundToCents(costNotYetRecovered - generalRuleAmounts.taxFreeThisYear);
  }
  const taxablePensionAmount = roundToCents(grossDistributionReceived - generalRuleAmounts.taxFreeThisYear);
  return { taxablePensionAmount, generalRuleAmounts, notes: [`General Rule (Pub. 939): ${generalRuleAmounts.expectedReturnOfContract !== undefined ? `${dollarsAndCents(generalRuleAmounts.investmentInContract)} invested ÷ ${dollarsAndCents(generalRuleAmounts.expectedReturnOfContract)} expected return = ${generalRuleAmounts.exclusionPercentage}%. ` : ''}${generalRuleAmounts.exclusionPercentage !== undefined ? `${generalRuleAmounts.exclusionPercentage}% of the first regular payment, ` : ''}${dollarsAndCents(generalRuleAmounts.taxFreePerPayment)} of each payment, is tax free: ${dollarsAndCents(generalRuleAmounts.taxFreeThisYear)} this year and ${dollarsAndCents(taxablePensionAmount)} taxable. Keep the same percentage in later years.`] };
}

/** Pub. 939, Expected Return: what the contract is expected to pay in all. */
function figureExpectedReturn(retirementForm1099R: IncomeSource, annuityContractKind: string, amountOfOnePayment: number, amountOfSurvivorPayment: number, generalRuleAmounts: Record<string, number>, factsStillMissing: string[]): number {
  const annuityMultipleTables = getLocalTable<AnnuityMultipleTables>(ANNUITY_TABLE_ID)?.data;
  const paymentsPerYear = Number(retirementForm1099R.annuityPaymentsPerYear) || 12;
  const yearsOfContract = amountNotBelowZero(retirementForm1099R.annuityPeriodYears);
  // Children's temporary annuities under the same contract (Pub. 939, Different payments to survivor, Example 2).
  const returnOfOtherAnnuities = amountNotBelowZero(retirementForm1099R.otherAnnuitiesExpectedReturn);
  if (annuityContractKind === 'fixed_period') {
    if (yearsOfContract <= 0) factsStillMissing.push('the number of years of payments');
    return amountOfOnePayment * paymentsPerYear * yearsOfContract + returnOfOtherAnnuities;
  }
  const ageAtStart = Math.round(amountNotBelowZero(retirementForm1099R.ageAtAnnuityStart));
  if (ageAtStart < YOUNGEST_TABLE_AGE || ageAtStart > OLDEST_TABLE_AGE) factsStillMissing.push('the age (5 to 115) at the birthday nearest the annuity starting date');
  if (!annuityMultipleTables) factsStillMissing.push('nothing yet, the annuity tables are still loading');
  if (annuityContractKind === 'life_or_period') {
    const nearestWholeTerm = Math.round(yearsOfContract);
    if (nearestWholeTerm < 1 || nearestWholeTerm > LONGEST_TABLE_TERM) factsStillMissing.push('the longest time payments can last (1 to 40 years)');
    if (factsStillMissing.length > 0 || !annuityMultipleTables) return 0;
    generalRuleAmounts.multiple = annuityMultipleTables.temporaryLifeMultiples[ageAtStart - YOUNGEST_TABLE_AGE][nearestWholeTerm - 1];
    return amountOfOnePayment * paymentsPerYear * generalRuleAmounts.multiple + returnOfOtherAnnuities;
  }
  const monthsToFirstPayment = Math.round(amountNotBelowZero(retirementForm1099R.monthsToFirstAnnuityPayment));
  const adjustmentsForFrequency = ANNUITY_MULTIPLE_ADJUSTMENTS[paymentsPerYear];
  if (adjustmentsForFrequency && (isLeftBlank(retirementForm1099R.monthsToFirstAnnuityPayment) || monthsToFirstPayment >= adjustmentsForFrequency.length)) {
    factsStillMissing.push(`the whole months from the annuity starting date to the first payment (0 to ${adjustmentsForFrequency.length - 1})`);
  }
  const adjustmentToTableMultiple = adjustmentsForFrequency?.[monthsToFirstPayment] || 0;
  const multipleAdjustedForFrequency = (multipleFromTable: number) => Math.round((multipleFromTable + adjustmentToTableMultiple) * 10) / 10;
  if (annuityContractKind === 'single_life') {
    if (factsStillMissing.length > 0 || !annuityMultipleTables) return 0;
    generalRuleAmounts.multiple = multipleAdjustedForFrequency(annuityMultipleTables.singleLifeMultiples[ageAtStart - YOUNGEST_TABLE_AGE]);
    return amountOfOnePayment * paymentsPerYear * generalRuleAmounts.multiple + returnOfOtherAnnuities;
  }
  const ageOfSecondPerson = Math.round(amountNotBelowZero(retirementForm1099R.ageOfSecondAnnuitant));
  if (ageOfSecondPerson < YOUNGEST_TABLE_AGE || ageOfSecondPerson > OLDEST_TABLE_AGE) factsStillMissing.push('the other person\'s age (5 to 115) at the birthday nearest the annuity starting date');
  if (factsStillMissing.length > 0 || !annuityMultipleTables) return 0;
  const olderPersonRow = Math.max(ageAtStart, ageOfSecondPerson) - YOUNGEST_TABLE_AGE;
  const youngerPersonColumn = Math.min(ageAtStart, ageOfSecondPerson) - YOUNGEST_TABLE_AGE;
  generalRuleAmounts.lastSurvivorMultiple = multipleAdjustedForFrequency(annuityMultipleTables.lastSurvivorMultiples[olderPersonRow][youngerPersonColumn]);
  if (annuityContractKind === 'changes_at_first_death') {
    // 26 CFR 1.72-5(b)(4) and (5): the later payment for both lives, and the difference while both are alive.
    generalRuleAmounts.bothAliveMultiple = multipleAdjustedForFrequency(annuityMultipleTables.bothAliveMultiples[olderPersonRow][youngerPersonColumn]);
    return paymentsPerYear * (amountOfSurvivorPayment * generalRuleAmounts.lastSurvivorMultiple + (amountOfOnePayment - amountOfSurvivorPayment) * generalRuleAmounts.bothAliveMultiple) + returnOfOtherAnnuities;
  }
  // Joint and survivor: the first person's payments for life, then the survivor's for the rest of both lives.
  generalRuleAmounts.multiple = multipleAdjustedForFrequency(annuityMultipleTables.singleLifeMultiples[ageAtStart - YOUNGEST_TABLE_AGE]);
  const multipleOfSurvivorYears = Math.round((generalRuleAmounts.lastSurvivorMultiple - generalRuleAmounts.multiple) * 10) / 10;
  return paymentsPerYear * (amountOfOnePayment * generalRuleAmounts.multiple + amountOfSurvivorPayment * multipleOfSurvivorYears) + returnOfOtherAnnuities;
}

/** Pub. 939, Refund feature: what the promise to pay back the cost is worth, taken off the net cost. */
function figureRefundFeature(retirementForm1099R: IncomeSource, annuityContractKind: string, netCostOfContract: number, amountOfOnePayment: number, amountOfSurvivorPayment: number, generalRuleAmounts: Record<string, number>, factsStillMissing: string[]): number {
  if (!isLeftBlank(retirementForm1099R.annuityRefundFeatureValue)) {
    generalRuleAmounts.refundFeatureValue = amountNotBelowZero(retirementForm1099R.annuityRefundFeatureValue);
    return generalRuleAmounts.refundFeatureValue;
  }
  const totalGuaranteedAmount = amountNotBelowZero(retirementForm1099R.annuityGuaranteedAmount);
  // A refund feature needs payments that depend on someone's life.
  if (totalGuaranteedAmount <= 0 || annuityContractKind === 'fixed_period') return 0;
  const yearsOfGuaranteedPayments = totalGuaranteedAmount / (amountOfOnePayment * (Number(retirementForm1099R.annuityPaymentsPerYear) || 12));
  const ageAtStart = Math.round(amountNotBelowZero(retirementForm1099R.ageAtAnnuityStart));
  if (annuityContractKind !== 'single_life') {
    // "For a joint and survivor annuity, the value of the refund feature is zero if ..."; otherwise "write to the IRS".
    const isWorthZero = annuityContractKind === 'joint_and_survivor' && ageAtStart <= 74 && amountNotBelowZero(retirementForm1099R.ageOfSecondAnnuitant) <= 74 && yearsOfGuaranteedPayments < 2.5 && amountOfSurvivorPayment >= amountOfOnePayment / 2;
    if (!isWorthZero) factsStillMissing.push('the value of the refund feature (for this kind of annuity the IRS figures it: see Requesting a Ruling on Taxation of Annuity in Pub. 939)');
    return 0;
  }
  if (yearsOfGuaranteedPayments < 2.5 && ageAtStart <= 57) return 0;
  const wholeYearsGuaranteed = Math.round(yearsOfGuaranteedPayments);
  generalRuleAmounts.yearsOfGuaranteedPayments = wholeYearsGuaranteed;
  if (wholeYearsGuaranteed < 1) return 0;
  if (wholeYearsGuaranteed > LONGEST_TABLE_TERM) {
    factsStillMissing.push('the value of the refund feature (Table VII ends at 40 years of guaranteed payments)');
    return 0;
  }
  const annuityMultipleTables = getLocalTable<AnnuityMultipleTables>(ANNUITY_TABLE_ID)?.data as AnnuityMultipleTables;
  generalRuleAmounts.refundFeaturePercentage = annuityMultipleTables.refundFeaturePercentages[ageAtStart - YOUNGEST_TABLE_AGE][wholeYearsGuaranteed - 1];
  // The percentage applies to the guaranteed amount or the net cost, whichever is less; "rounded to the nearest dollar".
  generalRuleAmounts.refundFeatureValue = Math.round(generalRuleAmounts.refundFeaturePercentage / 100 * Math.min(totalGuaranteedAmount, netCostOfContract));
  return generalRuleAmounts.refundFeatureValue;
}
