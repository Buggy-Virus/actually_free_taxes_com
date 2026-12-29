/**
 * Refunds and other recoveries this year of itemized deductions taken in an earlier year: Schedule 1 line 1 (state and
 * local income tax refunds) and line 8z (the others).
 *
 * Sources, read 2026-11-29 and 2026-12-29: Form 1040 instructions (2024, 2025, 2026 draft), Schedule 1 line 1 and the
 * State and Local Income Tax Refund Worksheet; Pub. 525 (2024, 2025, 2026 draft), Recoveries, Itemized Deduction
 * Recoveries, Worksheets 2 and 2a, with Examples 26 to 35.
 *
 * - "If you recovered amounts from more than 1 year ... complete a separate worksheet for each year." Form 1099-G box 3
 *   says which year a refund is for.
 * - Capital gains, unused tax credits, AMT: "you'll have to refigure your tax for the earlier year". "If inclusion of the
 *   recovery doesn't change your total tax, you don't include the recovery in income. However, if your total tax increases
 *   by any amount, you must include the recovery in your income up to the amount of the deduction that reduced your tax".
 *   The first dollars added back that leave that year's tax as it was are the part that did not reduce it (agent's
 *   reading, 2026-12-29), and state and local taxes are added back first, because the AMT never allowed them (agent's
 *   reading, 2026-12-29).
 */
import { dollarsAndCents } from './amount-text.js';
import { amountNotBelowZero, isAmountEntered, roundToWholeCents } from './entered-amounts.js';
import { figureForm6251Lines4To7, MinimumTaxRules, MinimumTaxStatus } from './form6251.js';
import type { Line16Result } from './tax-engine.js';
import { EarlierYearDeductionRecovery, FilingStatus, PersonRole, PriorYearDeductions, RecoveryResult, TaxYear } from './types.js';

/** Separate returns had the single amount in every year here. */
export interface StandardDeductionAmounts { single: number; joint: number; hoh: number; boxMarried: number; boxUnmarried: number }

/**
 * The standard deduction of the years before the app's own tax years, with the amount for each box (age 65 or older, blind).
 * 2023 is printed in the State and Local Income Tax Refund Worksheet of the 2024 instructions; 2018 to 2022 are in the Form
 * 1040 instructions of those years, the standard deduction line and the Standard Deduction Chart.
 */
const STANDARD_DEDUCTION_BEFORE_2024: Record<number, StandardDeductionAmounts> = {
  2018: { single: 12000, joint: 24000, hoh: 18000, boxMarried: 1300, boxUnmarried: 1600 },
  2019: { single: 12200, joint: 24400, hoh: 18350, boxMarried: 1300, boxUnmarried: 1650 },
  2020: { single: 12400, joint: 24800, hoh: 18650, boxMarried: 1300, boxUnmarried: 1650 },
  2021: { single: 12550, joint: 25100, hoh: 18800, boxMarried: 1350, boxUnmarried: 1700 },
  2022: { single: 12950, joint: 25900, hoh: 19400, boxMarried: 1400, boxUnmarried: 1750 },
  2023: { single: 13850, joint: 27700, hoh: 20800, boxMarried: 1500, boxUnmarried: 1850 },
};
export const standardDeductionOfYearBefore2024 = (refundedTaxYear: number): StandardDeductionAmounts | undefined => STANDARD_DEDUCTION_BEFORE_2024[refundedTaxYear];

/** Form 6251 (2018 to 2023) lines 5, 7 and 18: the years before the app's own tax years. */
const MINIMUM_TAX_RULES_BEFORE_2024: Record<number, MinimumTaxRules> = {
  2018: {
    exemption: { single: 70300, married_joint: 109400, married_separate: 54700, head_of_household: 70300 },
    phaseoutStart: { single: 500000, married_joint: 1000000, married_separate: 500000, head_of_household: 500000 },
    phaseoutRate: 0.25, rate28Breakpoint: 191100, rate28BreakpointMfs: 95550,
  },
  2019: {
    exemption: { single: 71700, married_joint: 111700, married_separate: 55850, head_of_household: 71700 },
    phaseoutStart: { single: 510300, married_joint: 1020600, married_separate: 510300, head_of_household: 510300 },
    phaseoutRate: 0.25, rate28Breakpoint: 194800, rate28BreakpointMfs: 97400,
  },
  2020: {
    exemption: { single: 72900, married_joint: 113400, married_separate: 56700, head_of_household: 72900 },
    phaseoutStart: { single: 518400, married_joint: 1036800, married_separate: 518400, head_of_household: 518400 },
    phaseoutRate: 0.25, rate28Breakpoint: 197900, rate28BreakpointMfs: 98950,
  },
  2021: {
    exemption: { single: 73600, married_joint: 114600, married_separate: 57300, head_of_household: 73600 },
    phaseoutStart: { single: 523600, married_joint: 1047200, married_separate: 523600, head_of_household: 523600 },
    phaseoutRate: 0.25, rate28Breakpoint: 199900, rate28BreakpointMfs: 99950,
  },
  2022: {
    exemption: { single: 75900, married_joint: 118100, married_separate: 59050, head_of_household: 75900 },
    phaseoutStart: { single: 539900, married_joint: 1079800, married_separate: 539900, head_of_household: 539900 },
    phaseoutRate: 0.25, rate28Breakpoint: 206100, rate28BreakpointMfs: 103050,
  },
  2023: {
    exemption: { single: 81300, married_joint: 126500, married_separate: 63250, head_of_household: 81300 },
    phaseoutStart: { single: 578150, married_joint: 1156300, married_separate: 578150, head_of_household: 578150 },
    phaseoutRate: 0.25, rate28Breakpoint: 220700, rate28BreakpointMfs: 110350,
  },
};
export const minimumTaxRulesOfEarlierYear = (refundedTaxYear: number): MinimumTaxRules | undefined => MINIMUM_TAX_RULES_BEFORE_2024[refundedTaxYear];

/** The taxable income of the refunded year and the gains in it that have their own rates. */
export interface IncomeOfRefundedYear {
  taxableIncome: number;
  qualifiedDividends: number;
  netCapitalGain: number;
  rate28Gain: number;
  unrecaptured1250Gain: number;
}

export interface TaxOfRefundedYear {
  regularTax: Line16Result;
  minimumTaxRules: MinimumTaxRules;
  minimumTaxStatus: MinimumTaxStatus;
  zeroRateTop: number;
  fifteenRateTop: number;
}

/** That year's regular tax with its own rates; undefined for a year whose rates the app doesn't have. */
export type FigureTaxOfYear = (refundedTaxYear: number, filingStatus: FilingStatus, incomeOfRefundedYear: IncomeOfRefundedYear, useTaxRateSchedules: boolean) => TaxOfRefundedYear | undefined;

export interface ItemizedDeductionRecoveriesInput {
  returnYear: TaxYear;
  isJointReturn: boolean;
  /** Forms 1099-G: box 2 and, when entered, box 3. No year means last year. */
  stateIncomeTaxRefunds: { refundedTaxYear?: number; refundAmountOfYear: number; refundReceivedBy: PersonRole }[];
  otherRecoveriesOfLastYear: number;
  lastYearDeductions?: PriorYearDeductions;
  earlierYearRecoveries?: EarlierYearDeductionRecovery[];
  figureTaxOfYear: FigureTaxOfYear;
  /** Undefined for a year whose amounts the app doesn't have. */
  standardDeductionAmountsOf: (refundedTaxYear: number) => StandardDeductionAmounts | undefined;
}

/** Undefined when that year's amounts aren't in the table and none was typed. */
function standardDeductionOfYear(amountsOfYear: StandardDeductionAmounts | undefined, deductionsOfThatYear: PriorYearDeductions): number | undefined {
  if (isAmountEntered(deductionsOfThatYear.standardDeductionOverride)) return amountNotBelowZero(deductionsOfThatYear.standardDeductionOverride);
  const filingStatusThatYear = deductionsOfThatYear.filingStatus;
  if (filingStatusThatYear === 'married_separate' && deductionsOfThatYear.spouseItemizedSeparately) return 0;
  if (!amountsOfYear) return undefined;
  const amountWithoutBoxes = filingStatusThatYear === 'married_joint' || filingStatusThatYear === 'qualifying_surviving_spouse' ? amountsOfYear.joint : filingStatusThatYear === 'head_of_household' ? amountsOfYear.hoh : amountsOfYear.single;
  const wasUnmarriedThatYear = filingStatusThatYear === 'single' || filingStatusThatYear === 'head_of_household';
  return amountWithoutBoxes + Math.min(4, amountNotBelowZero(deductionsOfThatYear.age65OrBlindBoxes)) * (wasUnmarriedThatYear ? amountsOfYear.boxUnmarried : amountsOfYear.boxMarried);
}

interface RecoveryOfOneYear { lines: Record<string, number>; stateIncomeTaxes: number; propertyTaxesIncluded: number; otherDeductions: number; recoveryNotesOfYear: string[] }

/** Pub. 525 Worksheets 2a and 2 for one refunded year, then that year's tax refigured when Pub. 525 requires it. */
function recoveryOfOneYear(refundedTaxYear: number, incomeTaxRefund: number, otherRecoveriesOfYear: number, deductionsOfThatYear: PriorYearDeductions, recoveryFactsEntered: ItemizedDeductionRecoveriesInput): RecoveryOfOneYear {
  const worksheetTwoLines: Record<string, number> = {};
  const recoveryNotesOfYear: string[] = [];
  const nothingIncludedInIncome = { lines: worksheetTwoLines, stateIncomeTaxes: 0, propertyTaxesIncluded: 0, otherDeductions: 0, recoveryNotesOfYear };
  if (!deductionsOfThatYear.itemized) return nothingIncludedInIncome;
  // Worksheet 2a. Line 1 is limited to the income taxes deducted (State and Local Income Tax Refund Worksheet line 1).
  const refundOfDeductedTaxes = deductionsOfThatYear.deductedSalesTax ? 0 : Math.min(roundToWholeCents(incomeTaxRefund), amountNotBelowZero(deductionsOfThatYear.incomeTaxesDeducted));
  const refundOfPropertyTaxes = roundToWholeCents(amountNotBelowZero(deductionsOfThatYear.propertyTaxRefundsReceived));
  const bothTaxRefunds = roundToWholeCents(refundOfDeductedTaxes + refundOfPropertyTaxes);
  const taxesOverTheLimit = Math.max(0, roundToWholeCents(amountNotBelowZero(deductionsOfThatYear.saltPaid) - amountNotBelowZero(deductionsOfThatYear.saltDeducted)));
  const taxRefundsThatCount = Math.max(0, roundToWholeCents((amountNotBelowZero(deductionsOfThatYear.saltPaid) > 0 ? Math.min(bothTaxRefunds, amountNotBelowZero(deductionsOfThatYear.saltPaid)) : bothTaxRefunds) - taxesOverTheLimit));
  // Worksheet 2.
  worksheetTwoLines['1a'] = bothTaxRefunds > 0 ? roundToWholeCents(taxRefundsThatCount * refundOfDeductedTaxes / bothTaxRefunds) : 0;
  worksheetTwoLines['1b'] = roundToWholeCents(taxRefundsThatCount - worksheetTwoLines['1a']);
  // Footnote 1: not "more than the excess of your state and local income tax deduction over your state and local general
  // sales taxes you could have deducted".
  if (amountNotBelowZero(deductionsOfThatYear.salesTaxCouldHaveDeducted) > 0) worksheetTwoLines['1a'] = Math.min(worksheetTwoLines['1a'], Math.max(0, roundToWholeCents(amountNotBelowZero(deductionsOfThatYear.incomeTaxesDeducted) - amountNotBelowZero(deductionsOfThatYear.salesTaxCouldHaveDeducted))));
  worksheetTwoLines['2'] = roundToWholeCents(otherRecoveriesOfYear);
  worksheetTwoLines['3'] = roundToWholeCents(worksheetTwoLines['1a'] + worksheetTwoLines['1b'] + worksheetTwoLines['2']);
  if (worksheetTwoLines['3'] <= 0) return nothingIncludedInIncome;
  worksheetTwoLines['4'] = roundToWholeCents(amountNotBelowZero(deductionsOfThatYear.totalItemized));
  worksheetTwoLines['5'] = roundToWholeCents(amountNotBelowZero(deductionsOfThatYear.itemizedDeductionsRefundedBefore));
  worksheetTwoLines['6'] = roundToWholeCents(worksheetTwoLines['4'] - worksheetTwoLines['5']);
  const standardDeductionThen = standardDeductionOfYear(recoveryFactsEntered.standardDeductionAmountsOf(refundedTaxYear), deductionsOfThatYear);
  if (standardDeductionThen === undefined) {
    recoveryNotesOfYear.push(`Schedule 1 line 1: the standard deduction for ${refundedTaxYear} isn't in the app. Enter it from that year's return; until then the refund for ${refundedTaxYear} is included in full.`);
  }
  worksheetTwoLines['7'] = standardDeductionThen ?? 0;
  worksheetTwoLines['8'] = roundToWholeCents(worksheetTwoLines['6'] - worksheetTwoLines['7']);
  if (worksheetTwoLines['8'] <= 0) return nothingIncludedInIncome;
  worksheetTwoLines['9'] = Math.min(worksheetTwoLines['3'], worksheetTwoLines['8']);
  // Instructions for Schedule A: 2010 "itemized deductions are no longer limited"; 2013 "Beginning January 1, 2013".
  if (refundedTaxYear < 2010 || (refundedTaxYear > 2012 && refundedTaxYear < 2018)) recoveryNotesOfYear.push(`Schedule 1 line 1: for ${refundedTaxYear}, itemized deductions could be limited when income was high. That limit isn't figured here; if it lowered yours, see Pub. 525 for the part of the refund to include.`);
  worksheetTwoLines['10'] = roundToWholeCents(Number(deductionsOfThatYear.taxableIncome) || 0);
  if (worksheetTwoLines['10'] < 0) worksheetTwoLines.taxableIncomeBelowZero = -worksheetTwoLines['10'];
  worksheetTwoLines['11'] = worksheetTwoLines['10'] >= 0 ? worksheetTwoLines['9'] : Math.max(0, roundToWholeCents(worksheetTwoLines['9'] + worksheetTwoLines['10']));
  const recoveryThatSavedNoTax = recoveryThatChangedNoTax(refundedTaxYear, worksheetTwoLines, deductionsOfThatYear, recoveryFactsEntered.figureTaxOfYear, recoveryNotesOfYear);
  const includedRecoveryAmount = roundToWholeCents(worksheetTwoLines['11'] - recoveryThatSavedNoTax);
  if (recoveryThatSavedNoTax > 0) worksheetTwoLines.recoveryThatSavedNoTax = recoveryThatSavedNoTax;
  if (includedRecoveryAmount !== worksheetTwoLines['11']) worksheetTwoLines['includedAfterRefiguring'] = includedRecoveryAmount;
  // "If line 11 is less than line 3", the included part is divided by the shares of lines 1a, 1b and 2.
  const stateIncomeTaxes = roundToWholeCents(includedRecoveryAmount * worksheetTwoLines['1a'] / worksheetTwoLines['3']);
  const propertyTaxesIncluded = roundToWholeCents(includedRecoveryAmount * worksheetTwoLines['1b'] / worksheetTwoLines['3']);
  return { lines: worksheetTwoLines, stateIncomeTaxes, propertyTaxesIncluded, otherDeductions: roundToWholeCents(includedRecoveryAmount - stateIncomeTaxes - propertyTaxesIncluded), recoveryNotesOfYear };
}

/** The part of Worksheet 2 line 11 that, added back to that year's income, leaves its total tax after credits the same. */
function recoveryThatChangedNoTax(refundedTaxYear: number, worksheetTwoLines: Record<string, number>, deductionsOfThatYear: PriorYearDeductions, figureTaxOfYear: FigureTaxOfYear, recoveryNotesOfYear: string[]): number {
  const recoveryToTest = worksheetTwoLines['11'];
  const minimumTaxPaid = amountNotBelowZero(deductionsOfThatYear.alternativeMinimumTaxThatYear);
  const creditsNotUsed = amountNotBelowZero(deductionsOfThatYear.unusedCreditsThatYear);
  const incomeAtGainRates = amountNotBelowZero(deductionsOfThatYear.qualifiedDividendsThatYear) + amountNotBelowZero(deductionsOfThatYear.netCapitalGainThatYear);
  if (recoveryToTest <= 0 || (minimumTaxPaid <= 0 && creditsNotUsed <= 0 && incomeAtGainRates <= 0)) return 0;
  const taxOfYearWithAmountAdded = (recoveryAmountAdded: number, useTaxRateSchedules: boolean) => figureTaxOfYear(refundedTaxYear, deductionsOfThatYear.filingStatus, {
    taxableIncome: Math.max(0, worksheetTwoLines['10']) + recoveryAmountAdded,
    qualifiedDividends: amountNotBelowZero(deductionsOfThatYear.qualifiedDividendsThatYear), netCapitalGain: amountNotBelowZero(deductionsOfThatYear.netCapitalGainThatYear),
    rate28Gain: amountNotBelowZero(deductionsOfThatYear.gainAt28PercentThatYear), unrecaptured1250Gain: amountNotBelowZero(deductionsOfThatYear.unrecaptured1250GainThatYear),
  }, useTaxRateSchedules);
  if (!taxOfYearWithAmountAdded(0, true)) {
    // Before 2018 the rates and exemptions followed other rules, so the filer refigures that year's tax (Pub. 525).
    if (isAmountEntered(deductionsOfThatYear.recoveryThatSavedNoTaxFiguredByFiler)) return Math.min(recoveryToTest, amountNotBelowZero(deductionsOfThatYear.recoveryThatSavedNoTaxFiguredByFiler));
    recoveryNotesOfYear.push(`Schedule 1 line 1: the app doesn't have the ${refundedTaxYear} tax rates. Figure your ${refundedTaxYear} tax again with the refund added back to income, and enter the part of the refund that leaves that tax the same. Until then all of ${dollarsAndCents(recoveryToTest)} is included (Pub. 525).`);
    return 0;
  }
  const minimumIncomeThen = amountNotBelowZero(deductionsOfThatYear.minimumTaxableIncomeThatYear);
  const taxesInRecovery = recoveryToTest * (worksheetTwoLines['1a'] + worksheetTwoLines['1b']) / worksheetTwoLines['3'];
  if (minimumTaxPaid > 0 && minimumIncomeThen <= 0 && (taxesInRecovery < recoveryToTest || incomeAtGainRates > 0)) {
    recoveryNotesOfYear.push(`Schedule 1 line 1: enter line 4 of the ${refundedTaxYear} Form 6251 as well. Without it, a recovery other than state and local taxes is included in full.`);
  }
  // Without line 4 only the state and local taxes, which the AMT never allowed, can be tested.
  const minimumTaxCanBeRefigured = minimumTaxPaid <= 0 || minimumIncomeThen > 0;
  const recoveryThatCanBeTested = minimumTaxCanBeRefigured ? recoveryToTest : Math.min(recoveryToTest, roundToWholeCents(taxesInRecovery));
  if (recoveryThatCanBeTested <= 0) return 0;
  // State and local taxes were never deducted for the AMT, so only the other recoveries are added to Form 6251 line 4.
  const minimumTaxIncrease = (recoveryAmountAdded: number): number => {
    const addedToMinimumIncome = Math.max(0, recoveryAmountAdded - taxesInRecovery);
    if (minimumIncomeThen <= 0) return 0;
    const tentativeMinimumTax = (regularIncomeAdded: number, minimumIncomeAdded: number) => {
      const taxOfYear = taxOfYearWithAmountAdded(regularIncomeAdded, true) as TaxOfRefundedYear;
      return figureForm6251Lines4To7({
        combinedLines1To3: line4BeforeSeparateReturnAddition(minimumIncomeThen, taxOfYear) + minimumIncomeAdded, filingStatus: taxOfYear.minimumTaxStatus,
        minimumTaxRules: taxOfYear.minimumTaxRules, regularTax: taxOfYear.regularTax, unrecaptured1250Gain: amountNotBelowZero(deductionsOfThatYear.unrecaptured1250GainThatYear),
        zeroRateTop: taxOfYear.zeroRateTop, fifteenRateTop: taxOfYear.fifteenRateTop,
      }).lines['7'];
    };
    return tentativeMinimumTax(recoveryAmountAdded, addedToMinimumIncome) - tentativeMinimumTax(0, 0);
  };
  const increaseBeforeCredits = (recoveryAmountAdded: number, useTaxRateSchedules: boolean): number => {
    const regularTaxIncrease = (taxOfYearWithAmountAdded(recoveryAmountAdded, useTaxRateSchedules) as TaxOfRefundedYear).regularTax.tax - (taxOfYearWithAmountAdded(0, useTaxRateSchedules) as TaxOfRefundedYear).regularTax.tax;
    return minimumTaxPaid > 0 ? Math.max(regularTaxIncrease, minimumTaxPaid + minimumTaxIncrease(recoveryAmountAdded)) - minimumTaxPaid : regularTaxIncrease;
  };
  const totalTaxIncrease = (recoveryAmountAdded: number, useTaxRateSchedules: boolean): number => roundToWholeCents(increaseBeforeCredits(recoveryAmountAdded, useTaxRateSchedules) - creditsNotUsed);
  worksheetTwoLines.recoveryThatCanBeTested = recoveryThatCanBeTested;
  worksheetTwoLines.taxOfThatYear = roundToWholeCents((taxOfYearWithAmountAdded(0, false) as TaxOfRefundedYear).regularTax.tax + minimumTaxPaid);
  worksheetTwoLines.taxWithRecoveryAdded = roundToWholeCents(worksheetTwoLines.taxOfThatYear + increaseBeforeCredits(recoveryThatCanBeTested, false));
  worksheetTwoLines.creditsNotUsedThatYear = creditsNotUsed;
  worksheetTwoLines.taxIncreaseWithRecovery = Math.max(0, totalTaxIncrease(recoveryThatCanBeTested, false));
  if (totalTaxIncrease(recoveryThatCanBeTested, false) <= 0) return recoveryThatCanBeTested;
  // The tax never falls as income is added, so halve the range until the first dollar that raises it is found. The Tax
  // Rate Schedules are used because the Tax Table moves in steps of $50 of income.
  let amountChangingNothing = 0;
  let amountRaisingTax = recoveryThatCanBeTested;
  if (totalTaxIncrease(recoveryThatCanBeTested, true) <= 0) return recoveryThatCanBeTested;
  while (amountRaisingTax - amountChangingNothing > 0.1) {
    const amountHalfwayBetween = (amountChangingNothing + amountRaisingTax) / 2;
    if (totalTaxIncrease(amountHalfwayBetween, true) <= 0) amountChangingNothing = amountHalfwayBetween; else amountRaisingTax = amountHalfwayBetween;
  }
  return Math.min(recoveryThatCanBeTested, Math.round(amountChangingNothing));
}

/** Form 6251 line 4 without the amount that married filing separately adds above the point where the exemption is gone. */
function line4BeforeSeparateReturnAddition(form6251Line4Amount: number, taxOfYear: TaxOfRefundedYear): number {
  if (taxOfYear.minimumTaxStatus !== 'married_separate') return form6251Line4Amount;
  const { exemption, phaseoutStart, phaseoutRate } = taxOfYear.minimumTaxRules;
  const exemptionGonePoint = phaseoutStart.married_separate + exemption.married_separate / phaseoutRate;
  if (form6251Line4Amount <= exemptionGonePoint) return form6251Line4Amount;
  return roundToWholeCents(form6251Line4Amount - Math.min(exemption.married_separate, (form6251Line4Amount - exemptionGonePoint) * phaseoutRate / (1 + phaseoutRate)));
}

export function itemizedDeductionRecoveries(recoveryFactsEntered: ItemizedDeductionRecoveriesInput): RecoveryResult {
  const { returnYear, lastYearDeductions } = recoveryFactsEntered;
  const recoveriesOfAllYears: RecoveryResult = { lines: {}, scheduleLine1: 0, scheduleLine8z: 0, propertyTaxesOnLine8z: 0, refundOfTaxPaidThisYear: 0, earlierYears: [], notes: [] };
  const addRecoveryOfYear = (refundedTaxYear: number, nameOfReturn: string, recoveryOfThatYear: RecoveryOfOneYear) => {
    const worksheetTwoLines = recoveryOfThatYear.lines;
    if (worksheetTwoLines['3'] > 0) {
      const taxablePartOfYear = roundToWholeCents(recoveryOfThatYear.stateIncomeTaxes + recoveryOfThatYear.propertyTaxesIncluded + recoveryOfThatYear.otherDeductions);
      const amountAfterRefiguring = worksheetTwoLines['includedAfterRefiguring'];
      recoveriesOfAllYears.notes.push(`Refunds for ${nameOfReturn} (Pub. 525 Worksheet 2): ${dollarsAndCents(worksheetTwoLines['3'])} counts after the limit on state and local taxes, and ${dollarsAndCents(taxablePartOfYear)} of it is taxable.${amountAfterRefiguring === undefined ? '' : ` The ${refundedTaxYear} tax was figured again with the refund added back: ${dollarsAndCents(worksheetTwoLines['11'] - amountAfterRefiguring)} of it had saved no tax.`}`);
    }
    recoveriesOfAllYears.scheduleLine1 = roundToWholeCents(recoveriesOfAllYears.scheduleLine1 + recoveryOfThatYear.stateIncomeTaxes);
    recoveriesOfAllYears.scheduleLine8z = roundToWholeCents(recoveriesOfAllYears.scheduleLine8z + recoveryOfThatYear.propertyTaxesIncluded + recoveryOfThatYear.otherDeductions);
    recoveriesOfAllYears.propertyTaxesOnLine8z = roundToWholeCents(recoveriesOfAllYears.propertyTaxesOnLine8z + recoveryOfThatYear.propertyTaxesIncluded);
    recoveriesOfAllYears.notes.push(...recoveryOfThatYear.recoveryNotesOfYear);
  };
  // No year in box 3 means last year.
  const yearOfRefund = (refundOnForm1099G: { refundedTaxYear?: number }) => Math.min(refundOnForm1099G.refundedTaxYear ?? returnYear - 1, returnYear - 1);
  const totalOfRefunds = (refundsToAdd: { refundAmountOfYear: number }[]) => roundToWholeCents(refundsToAdd.reduce((refundSoFar, refundOnForm1099G) => refundSoFar + refundOnForm1099G.refundAmountOfYear, 0));
  // "Recovery for 2 or more years": the refund is divided between the years in which the tax was paid. The part for a
  // payment made this year lowers this year's deduction (Example 28).
  const recoveryOfLastYearsReturn = (refundOfLastYear: number, otherRecoveriesOfYear: number, deductionsOfLastYear: PriorYearDeductions): RecoveryOfOneYear => {
    const paidForLastYear = amountNotBelowZero(deductionsOfLastYear.stateIncomeTaxPaidForThatYear);
    if (paidForLastYear <= 0 || refundOfLastYear <= 0) return recoveryOfOneYear(returnYear - 1, refundOfLastYear, otherRecoveriesOfYear, deductionsOfLastYear, recoveryFactsEntered);
    const paidAfterLastYear = amountNotBelowZero(deductionsOfLastYear.stateIncomeTaxPaidAfterThatYear);
    const refundOfTaxPaidThisYear = roundToWholeCents(Math.min(refundOfLastYear * paidAfterLastYear / paidForLastYear, refundOfLastYear));
    const refundOfTaxPaidThatYear = roundToWholeCents(refundOfLastYear - refundOfTaxPaidThisYear);
    recoveriesOfAllYears.refundOfTaxPaidThisYear = roundToWholeCents(recoveriesOfAllYears.refundOfTaxPaidThisYear + refundOfTaxPaidThisYear);
    const recoveryOfThatReturn = recoveryOfOneYear(returnYear - 1, refundOfTaxPaidThatYear, otherRecoveriesOfYear, deductionsOfLastYear, recoveryFactsEntered);
    recoveryOfThatReturn.lines = { refundOnForms1099G: refundOfLastYear, stateTaxPaidForThatYear: paidForLastYear, stateTaxPaidAfterThatYear: paidAfterLastYear, refundOfTaxPaidThisYear, refundOfTaxPaidThatYear, ...recoveryOfThatReturn.lines };
    if (refundOfTaxPaidThisYear > 0) recoveryOfThatReturn.recoveryNotesOfYear.push(`${dollarsAndCents(refundOfTaxPaidThisYear)} of the ${dollarsAndCents(refundOfLastYear)} refund is for tax paid this year: it isn't income, and it comes out of the state income tax you can deduct this year (Schedule A line 5a), if you deduct it.`);
    return recoveryOfThatReturn;
  };
  // Refunds that no row has taken yet. A row for one spouse's separate return takes that spouse's refunds.
  let refundsWithoutRow = recoveryFactsEntered.stateIncomeTaxRefunds;
  const returnsAlreadyFigured: { refundedTaxYear: number; separateReturnFiledBy?: PersonRole }[] = [];
  const returnRowsEntered = recoveryFactsEntered.earlierYearRecoveries || [];
  // Pub. 501, no standard deduction: "Your filing status is married filing separately, and your spouse itemizes deductions
  // on their return". The spouse may have filed as head of household. The other row says whether they itemized.
  const didOtherSpouseItemize = (rowOfThisReturn: EarlierYearDeductionRecovery): boolean => Boolean(rowOfThisReturn.separateReturnFiledBy) && rowOfThisReturn.filingStatus === 'married_separate'
    && returnRowsEntered.some(otherReturnRow => Number(otherReturnRow.refundedTaxYear) === Number(rowOfThisReturn.refundedTaxYear) && otherReturnRow.separateReturnFiledBy
      && otherReturnRow.separateReturnFiledBy !== rowOfThisReturn.separateReturnFiledBy && ['married_separate', 'head_of_household'].includes(String(otherReturnRow.filingStatus)) && otherReturnRow.itemized);
  returnRowsEntered.forEach(earlierYear => {
    const refundedTaxYear = Number(earlierYear.refundedTaxYear) || 0;
    const separateReturnFiledBy = earlierYear.separateReturnFiledBy || undefined;
    // One row for each return, so that no refund is counted twice.
    const isReturnRepeated = returnsAlreadyFigured.some(returnFiguredBefore => returnFiguredBefore.refundedTaxYear === refundedTaxYear && (!returnFiguredBefore.separateReturnFiledBy || !separateReturnFiledBy || returnFiguredBefore.separateReturnFiledBy === separateReturnFiledBy));
    const reasonRowIsNotUsed = refundedTaxYear <= 0 ? 'A row for an earlier year has no tax year'
      : refundedTaxYear >= returnYear ? `The row for ${refundedTaxYear} is not for an earlier year`
      : refundedTaxYear === returnYear - 1 && !separateReturnFiledBy ? `The row for ${refundedTaxYear} is for last year: enter it with last year's Schedule A figures, or say whose separate return it was`
      : separateReturnFiledBy === 'spouse' && !recoveryFactsEntered.isJointReturn ? `The row for ${refundedTaxYear} is your spouse's return, and this return isn't a joint one: your spouse reports those refunds, so take your spouse's Forms 1099-G off this return. Its refunds are not counted here`
      : isReturnRepeated ? `There is a second row for ${refundedTaxYear}: enter each return in one row, and if you and your spouse filed separately that year, say in both rows whose return it was` : '';
    if (reasonRowIsNotUsed) {
      recoveriesOfAllYears.notes.push(`Refunds of earlier years: ${reasonRowIsNotUsed}.${separateReturnFiledBy === 'spouse' && !recoveryFactsEntered.isJointReturn ? '' : ' It is not used.'}`);
      return;
    }
    returnsAlreadyFigured.push({ refundedTaxYear, separateReturnFiledBy });
    const nameOfReturn = `${refundedTaxYear}${separateReturnFiledBy === 'spouse' ? ', your spouse\'s own return' : separateReturnFiledBy ? ', your own return' : ''}`;
    const isRefundOfThisReturn = (refundOnForm1099G: { refundedTaxYear?: number; refundReceivedBy: PersonRole }) => yearOfRefund(refundOnForm1099G) === refundedTaxYear && (!separateReturnFiledBy || refundOnForm1099G.refundReceivedBy === separateReturnFiledBy);
    const incomeTaxRefund = totalOfRefunds(refundsWithoutRow.filter(isRefundOfThisReturn));
    refundsWithoutRow = refundsWithoutRow.filter(refundOnForm1099G => !isRefundOfThisReturn(refundOnForm1099G));
    if (separateReturnFiledBy && incomeTaxRefund <= 0 && amountNotBelowZero(earlierYear.otherRecoveriesReceived) + amountNotBelowZero(earlierYear.propertyTaxRefundsReceived) <= 0) {
      recoveriesOfAllYears.notes.push(`Refunds for ${nameOfReturn}: no refund was found. Enter the Form 1099-G with that tax year in box 3 and "${separateReturnFiledBy === 'spouse' ? 'Spouse' : 'Taxpayer'}" under "Whose Form".`);
    }
    if (separateReturnFiledBy && earlierYear.filingStatus === 'married_joint') {
      recoveriesOfAllYears.notes.push(`Refunds for ${nameOfReturn}: the filing status entered for it is a joint return, which has a higher standard deduction. Choose the status on that person's own return.`);
    }
    const otherRecoveriesOfYear = amountNotBelowZero(earlierYear.otherRecoveriesReceived);
    const deductionsOfThatReturn = didOtherSpouseItemize(earlierYear) ? { ...earlierYear, spouseItemizedSeparately: true } : earlierYear;
    const recoveryOfThatYear = refundedTaxYear === returnYear - 1 ? recoveryOfLastYearsReturn(incomeTaxRefund, otherRecoveriesOfYear, deductionsOfThatReturn)
      : recoveryOfOneYear(refundedTaxYear, incomeTaxRefund, otherRecoveriesOfYear, deductionsOfThatReturn, recoveryFactsEntered);
    recoveriesOfAllYears.earlierYears.push({ refundedTaxYear, nameOfReturn, lines: recoveryOfThatYear.lines });
    addRecoveryOfYear(refundedTaxYear, nameOfReturn, recoveryOfThatYear);
  });
  // Once a row holds a separate return for last year, last year is read from the rows only, so that nothing counts twice.
  const isLastYearInRows = returnsAlreadyFigured.some(returnFiguredBefore => returnFiguredBefore.refundedTaxYear === returnYear - 1);
  const refundsNotTaxedYet = refundsWithoutRow.filter(refundOnForm1099G => isLastYearInRows || yearOfRefund(refundOnForm1099G) < returnYear - 1);
  Array.from(new Set(refundsNotTaxedYet.map(yearOfRefund))).forEach(refundedTaxYear => {
    const refundAmountOfYear = totalOfRefunds(refundsNotTaxedYet.filter(refundOnForm1099G => yearOfRefund(refundOnForm1099G) === refundedTaxYear));
    const returnFiguredThatYear = returnsAlreadyFigured.find(returnFiguredBefore => returnFiguredBefore.refundedTaxYear === refundedTaxYear);
    const personWithoutRow = !returnFiguredThatYear ? '' : returnFiguredThatYear.separateReturnFiledBy === 'spouse' ? ' on your own Forms 1099-G' : ' on your spouse\'s Forms 1099-G';
    if (refundAmountOfYear > 0) recoveriesOfAllYears.notes.push(`Schedule 1 line 1: a ${dollarsAndCents(refundAmountOfYear)} state or local refund for ${refundedTaxYear}${personWithoutRow} is not taxed until you enter that ${returnFiguredThatYear ? 'return' : 'year'}'s Schedule A figures (Refunds of Last Year's Deductions). If you didn't itemize for ${refundedTaxYear}, none of it is taxable.`);
  });

  if (isLastYearInRows) {
    if (lastYearDeductions) recoveriesOfAllYears.notes.push(`Refunds for ${returnYear - 1}: a separate return for ${returnYear - 1} is entered in the list of returns, so "Last year's Schedule A" is not used. Enter each return for ${returnYear - 1} in the list.`);
    const otherRecoveriesInRows = totalOfRefunds(returnRowsEntered.filter(rowOfLastYear => Number(rowOfLastYear.refundedTaxYear) === returnYear - 1 && rowOfLastYear.separateReturnFiledBy).map(rowOfLastYear => ({ refundAmountOfYear: amountNotBelowZero(rowOfLastYear.otherRecoveriesReceived) })));
    const otherRecoveriesWithoutRow = roundToWholeCents(recoveryFactsEntered.otherRecoveriesOfLastYear - otherRecoveriesInRows);
    if (otherRecoveriesWithoutRow > 0) recoveriesOfAllYears.notes.push(`Refunds for ${returnYear - 1}: ${dollarsAndCents(otherRecoveriesWithoutRow)} of other refunds (Form 1098 box 4 and "Other recoveries") is in no row, so it is not taxed yet. Enter it under "Other deductions of that year refunded this year" in the row of the person who deducted it. If that person didn't itemize, none of it is taxable.`);
    return recoveriesOfAllYears;
  }
  const refundForLastYear = totalOfRefunds(refundsWithoutRow.filter(refundOnForm1099G => yearOfRefund(refundOnForm1099G) === returnYear - 1));
  if (refundForLastYear <= 0 && recoveryFactsEntered.otherRecoveriesOfLastYear <= 0 && amountNotBelowZero(lastYearDeductions?.propertyTaxRefundsReceived) <= 0) return recoveriesOfAllYears;
  if (!lastYearDeductions) {
    recoveriesOfAllYears.notes.push('Last year\'s Schedule A figures are not entered: refunds are treated as not taxable, as for a filer who did not itemize. Enter them if you itemized last year.');
    return recoveriesOfAllYears;
  }
  const recoveryOfLastYear = recoveryOfLastYearsReturn(refundForLastYear, recoveryFactsEntered.otherRecoveriesOfLastYear, lastYearDeductions);
  recoveriesOfAllYears.lines = recoveryOfLastYear.lines;
  addRecoveryOfYear(returnYear - 1, String(returnYear - 1), recoveryOfLastYear);
  return recoveriesOfAllYears;
}
