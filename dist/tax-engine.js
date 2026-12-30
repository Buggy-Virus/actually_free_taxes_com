/**
 * Actually Free Taxes - Tax Calculation Engine (TypeScript)
 * Supports 2024, 2025 & 2026 IRS federal tax rules (2025+ per the One, Big, Beautiful Bill Act), brackets, and transparent formula builders.
 */
import { dollarsAndCents } from './amount-text.js';
import { inputNode, constNode, opNode, bracketsNode, compileFormulaToLines, extractSourceIds } from './formula-graph.js';
import { determineDependents, checkFilingStatus, ageAtEndOfYear, careExpensesThatCount, paidOverHalfHomeCost } from './household.js';
import { getStateModule } from './state-rules/index.js';
import { runModuleReturn, legacyModuleNonresidentReturn, rulesForYear, buildModuleStateCalcBlocks, partYearNotFiguredReturn, hasNonresidentMethod } from './state-rules/engine.js';
import { residencyPlan, allocateIncome, partYearInfo, sourcingPlan, nonresidentInfo, rentalPropertyAmounts } from './state-rules/residency.js';
import { collectStateDocuments, stateWithholding } from './state-rules/common.js';
import { computePayrollContributions } from './state-rules/payroll-contributions.js';
import { runLocalReturns } from './local-rules/engine.js';
import { localModulesFor } from './local-rules/index.js';
import { eicParams, computeEic, computeSchedule8812, eicAgeTest } from './family-credits.js';
import { IRA_LIMITS, computeIraDeduction, iraPersonFacts, computeForm8889PartI, hsaMonths, computeStudentLoanInterest, computeSelfEmployedRetirementPlans, computeQualifiedTips, w2QualifiedTips, tippedCodes, computeQualifiedOvertime, w2QualifiedOvertime, computeCarLoanInterest, computeSeniorDeduction, reached65 } from './adjustments.js';
import { computeForm8863, computeForm8880 } from './credits.js';
import { computeArcherMsaDeduction, computeForm8853PartII, computeForm8853SectionC } from './form8853.js';
import { earnedIncomeFromSelfEmployment } from './earned-income-from-self-employment.js';
import { computeScheduleSEPerson } from './schedule-se.js';
import { figureDeemedEarnedIncome, studentOrDisabledMonths } from './form2441-deemed-earned-income.js';
import { computeForm5329 } from './form5329.js';
import { computeForm5695, finishForm5695Part1, finishForm5695Part2, hasForm5695Facts } from './form5695.js';
import { computeForm8936, finishForm8936PartIII, finishForm8936PartIV, hasForm8936Facts } from './form8936.js';
import { computeForm2210, hasForm2210Facts } from './form2210.js';
import { computeForm9465, hasPaymentPlanFacts } from './form9465.js';
import { computeRefundDeposit, hasRefundDepositFacts } from './refund-deposit.js';
import { computeForm8379, hasInjuredSpouseFacts } from './form8379.js';
import { computeForm1040X, hasAmendedReturnFacts } from './form1040x.js';
import { computeForm4868, hasExtensionRequestFacts } from './form4868.js';
import { computeForm1040Es, hasNextYearEstimatedTaxFacts, ESTIMATED_TAX_FIGURES_2027 } from './form1040es.js';
import { computeForm8814 } from './form8814.js';
import { computeScheduleH, hasScheduleHFacts } from './schedule-h.js';
import { computeScheduleR, hasScheduleRFacts } from './schedule-r.js';
import { figureForm6251Lines4To7 } from './form6251.js';
import { itemizedDeductionRecoveries, minimumTaxRulesOfEarlierYear, standardDeductionOfYearBefore2024 } from './itemized-deduction-recoveries.js';
import { baseYearRateBands, computeScheduleJ, hasScheduleJFacts, missingScheduleJBaseYears } from './schedule-j.js';
import { computeForm8615, hasForm8615ParentFacts, FORM_8615_THRESHOLDS } from './form8615.js';
import { computeForm1116, computeAmtForm1116 } from './form1116.js';
import { computeForm8606 } from './form8606.js';
import { computeForm8962 } from './form8962.js';
import { computeForm8889PartsIIAndIII } from './form8889.js';
import { adoptionCarryforwardsByYear, figureAdoptionCarryforwardWorksheet, computeForm8839, form8839PartIII, FORM_8839_PHASEOUT_START } from './form8839.js';
import { excessElectiveDeferrals } from './excess-elective-deferrals.js';
import { figureCorrectiveDistributions, isCorrectiveDistribution } from './corrective-distributions.js';
import { scheduleOneOtherIncome, wageLineTotals, medicaidWaiverLines, alimonyUnderAgreements, scheduleOneOtherAdjustments, OLYMPIC_EXCLUSION_AGI_LIMIT } from './schedule1-other-lines.js';
import { computeQbiDeduction } from './qbi.js';
import { computeRentalProperty, jointVentureSharesOf, keyOfRentalProperty, nameOfRentalProperty, rentalThatIsSecondHome, rentalWithBothUses, shareOfYearRented, useOfRentalProperty } from './schedule-e-rental-properties.js';
import { figureBusinessesInHomes } from './businesses-in-homes.js';
import { areaSharesOfRentals, homeOfRental, notesOnRentalsAndHomes, rentalWithExpensesOfHome } from './rental-part-of-home.js';
import { assetsWithHomeImprovements, homesUsedForBusinessOf, keyOfHomeActivity, usesSimplifiedMethod } from './homes-used-for-business.js';
import { areSameHomeLimits, costsOfLinkedLoans, divideInterestAndTaxes, itemizedInputForStateRules, LIMITS_BEFORE_FIRST_ROUND, lowerHomeLimits, wholeTaxesOfMainHome } from './home-interest-and-taxes.js';
import { computeForm8582, form8582PartIXUnallowedLosses } from './form8582.js';
import { computeAmortizationOfYear, enteredAmortizedCosts } from './amortization.js';
import { computeForm4562 } from './form4562.js';
import { shortTaxYearEntered } from './depreciable-asset-history.js';
import { depreciableAssetWithItsOwnFacts, rulesOfPropertyKind } from './depreciable-property-kinds.js';
import { computeForm8815, hasSavingsBondFacts } from './form8815.js';
import { computeForm461, hasForm461Facts } from './form461.js';
import { computeForm7206, enteredSelfEmployedHealthPlans, marketplaceDeductionLimits, marketplacePremiums, premiumTaxCreditOverMonths } from './form7206.js';
import { adjustedGrossIncomeWithoutFloor, computeNetOperatingLossDeduction, computeNetOperatingLossOfYear, enteredNetOperatingLosses } from './form172.js';
import { canceledDebtIncomeLine, computeForm982, enteredCanceledDebts } from './form982.js';
import { enteredLumpSums, figureLumpSumDistributions } from './form4972.js';
import { computeForm2106, enteredEmployeeBusinessExpenses } from './form2106.js';
import { applyForm4684AgiFloor, computeForm4684, figureAssetEventsOfYear } from './form4684.js';
import { computeForm4797, hasForm4797Facts } from './form4797.js';
import { computeScheduleFs, hasScheduleFFacts } from './schedule-f.js';
import { saltLimitWorksheet, computeHomeMortgageInterest, figureMortgageLoans, premiumShareAllowed, charityContributions, charityWorksheet2 } from './itemized.js';
import { form1099KBusinessPart, w2Box12Entries, form1098Totals, computeScheduleCToLine29, socialSecurityWorksheet, summarizeW2s, computeForm2441PartIII, interestFromForm, buildScheduleB, dividendFromForm, retirementFromForm, QCD_LIMIT, PUBLIC_SAFETY_OFFICER_EXCLUSION_LIMIT, computeScheduleD, salesNetByTerm, capitalGainsFromOtherFormsByTerm, capitalLossCarryover } from './income-docs.js';
const SCHEDULE_1A_2025_2028 = {
    tipsMax: 25000,
    overtimeMax: { single: 12500, joint: 25000 },
    tipsOvertimePhaseoutStart: { single: 150000, joint: 300000 },
    tipsOvertimePhaseoutRate: 0.10,
    carLoanInterestMax: 10000,
    carLoanPhaseoutStart: { single: 100000, joint: 200000 },
    carLoanReductionPer1000: 200,
    seniorAmount: 6000,
    seniorPhaseoutStart: { single: 75000, joint: 150000 },
    seniorPhaseoutRate: 0.06
};
export const TAX_CONSTANTS = {
    2024: {
        standardDeduction: {
            single: 14600,
            married_joint: 29200,
            married_separate: 14600,
            head_of_household: 21900
        },
        ssWageLimit: 168600,
        ssRate: 0.062,
        medicareRate: 0.0145,
        additionalMedicareRate: 0.009,
        additionalMedicareThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        niitRate: 0.038,
        niitThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        childTaxCreditPerChild: 2000,
        childTaxCreditRefundableMax: 1700,
        childTaxCreditPhaseout: {
            single: 200000,
            married_joint: 400000,
            married_separate: 200000,
            head_of_household: 200000
        },
        brackets: {
            single: [
                { rate: 0.10, min: 0, max: 11600 },
                { rate: 0.12, min: 11600, max: 47150 },
                { rate: 0.22, min: 47150, max: 100525 },
                { rate: 0.24, min: 100525, max: 191950 },
                { rate: 0.32, min: 191950, max: 243725 },
                { rate: 0.35, min: 243725, max: 609350 },
                { rate: 0.37, min: 609350, max: Infinity }
            ],
            married_joint: [
                { rate: 0.10, min: 0, max: 23200 },
                { rate: 0.12, min: 23200, max: 94300 },
                { rate: 0.22, min: 94300, max: 201050 },
                { rate: 0.24, min: 201050, max: 383900 },
                { rate: 0.32, min: 383900, max: 487450 },
                { rate: 0.35, min: 487450, max: 731200 },
                { rate: 0.37, min: 731200, max: Infinity }
            ],
            married_separate: [
                { rate: 0.10, min: 0, max: 11600 },
                { rate: 0.12, min: 11600, max: 47150 },
                { rate: 0.22, min: 47150, max: 100525 },
                { rate: 0.24, min: 100525, max: 191950 },
                { rate: 0.32, min: 191950, max: 243725 },
                { rate: 0.35, min: 243725, max: 365600 },
                { rate: 0.37, min: 365600, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.10, min: 0, max: 16550 },
                { rate: 0.12, min: 16550, max: 63100 },
                { rate: 0.22, min: 63100, max: 100500 },
                { rate: 0.24, min: 100500, max: 191950 },
                { rate: 0.32, min: 191950, max: 243700 },
                { rate: 0.35, min: 243700, max: 609350 },
                { rate: 0.37, min: 609350, max: Infinity }
            ]
        },
        ltcgBrackets: {
            single: [
                { rate: 0.00, min: 0, max: 47025 },
                { rate: 0.15, min: 47025, max: 518900 },
                { rate: 0.20, min: 518900, max: Infinity }
            ],
            married_joint: [
                { rate: 0.00, min: 0, max: 94050 },
                { rate: 0.15, min: 94050, max: 583750 },
                { rate: 0.20, min: 583750, max: Infinity }
            ],
            married_separate: [
                { rate: 0.00, min: 0, max: 47025 },
                { rate: 0.15, min: 47025, max: 291850 },
                { rate: 0.20, min: 291850, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.00, min: 0, max: 63000 },
                { rate: 0.15, min: 63000, max: 551350 },
                { rate: 0.20, min: 551350, max: Infinity }
            ]
        },
        // Rev. Proc. 2023-34
        additionalStdDeduction: { unmarried: 1950, married: 1550 },
        // Rev. Proc. 2023-34 sec. 3.15(2); 2024 Form 1040 instructions, Standard Deduction Worksheet for Dependents
        dependentStandardDeduction: { minimum: 1300, earnedIncomeAddOn: 450 },
        salt: { cap: 10000, phaseoutStart: Infinity, phaseoutStartMfs: Infinity, phaseoutRate: 0, floor: 10000 },
        amt: {
            exemption: { single: 85700, married_joint: 133300, married_separate: 66650, head_of_household: 85700 },
            phaseoutStart: { single: 609350, married_joint: 1218700, married_separate: 609350, head_of_household: 609350 },
            phaseoutRate: 0.25,
            rate28Breakpoint: 232600,
            rate28BreakpointMfs: 116300
        },
        // Rev. Proc. 2023-34 sec. 3.06 (no child, one, two, three or more): earned income amount, maximum credit, threshold
        // and completed phaseout amounts (married filing jointly, then all others); investment income limit sec. 3.06(2).
        eitc: eicParams(11600, [8260, 12390, 17400, 17400], [632, 4213, 6960, 7830], [17250, 29640, 29640, 29640], [25511, 56004, 62688, 66819], [10330, 22720, 22720, 22720], [18591, 49084, 55768, 59899]),
        foreignEarnedIncomeExclusion: 126500,
        adoptionCreditMax: 16810,
        adoptionCreditRefundableMax: 0,
        educatorExpenseMax: 300,
        saversCreditThresholds: {
            single: [23000, 25000, 38250],
            married_joint: [46000, 50000, 76500],
            married_separate: [23000, 25000, 38250],
            head_of_household: [34500, 37500, 57375]
        },
        scheduleOneA: null,
        nonItemizerCharityMax: null,
        itemizedCharityAgiFloor: 0,
        deductibleShareOfGamblingLosses: 1,
        itemizedLimitationEnabled: false,
        dependentCareSchedule: 'tcja',
        qbiMinimum: null
    },
    // Rev. Proc. 2024-40 as amended by the One, Big, Beautiful Bill Act (P.L. 119-21) — see Rev. Proc. 2025-32 §3
    2025: {
        standardDeduction: {
            single: 15750,
            married_joint: 31500,
            married_separate: 15750,
            head_of_household: 23625
        },
        ssWageLimit: 176100,
        ssRate: 0.062,
        medicareRate: 0.0145,
        additionalMedicareRate: 0.009,
        additionalMedicareThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        niitRate: 0.038,
        niitThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        childTaxCreditPerChild: 2200,
        childTaxCreditRefundableMax: 1700,
        childTaxCreditPhaseout: {
            single: 200000,
            married_joint: 400000,
            married_separate: 200000,
            head_of_household: 200000
        },
        brackets: {
            single: [
                { rate: 0.10, min: 0, max: 11925 },
                { rate: 0.12, min: 11925, max: 48475 },
                { rate: 0.22, min: 48475, max: 103350 },
                { rate: 0.24, min: 103350, max: 197300 },
                { rate: 0.32, min: 197300, max: 250525 },
                { rate: 0.35, min: 250525, max: 626350 },
                { rate: 0.37, min: 626350, max: Infinity }
            ],
            married_joint: [
                { rate: 0.10, min: 0, max: 23850 },
                { rate: 0.12, min: 23850, max: 96950 },
                { rate: 0.22, min: 96950, max: 206700 },
                { rate: 0.24, min: 206700, max: 394600 },
                { rate: 0.32, min: 394600, max: 501050 },
                { rate: 0.35, min: 501050, max: 751600 },
                { rate: 0.37, min: 751600, max: Infinity }
            ],
            married_separate: [
                { rate: 0.10, min: 0, max: 11925 },
                { rate: 0.12, min: 11925, max: 48475 },
                { rate: 0.22, min: 48475, max: 103350 },
                { rate: 0.24, min: 103350, max: 197300 },
                { rate: 0.32, min: 197300, max: 250525 },
                { rate: 0.35, min: 250525, max: 375800 },
                { rate: 0.37, min: 375800, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.10, min: 0, max: 17000 },
                { rate: 0.12, min: 17000, max: 64850 },
                { rate: 0.22, min: 64850, max: 103350 },
                { rate: 0.24, min: 103350, max: 197300 },
                { rate: 0.32, min: 197300, max: 250500 },
                { rate: 0.35, min: 250500, max: 626350 },
                { rate: 0.37, min: 626350, max: Infinity }
            ]
        },
        ltcgBrackets: {
            single: [
                { rate: 0.00, min: 0, max: 48350 },
                { rate: 0.15, min: 48350, max: 533400 },
                { rate: 0.20, min: 533400, max: Infinity }
            ],
            married_joint: [
                { rate: 0.00, min: 0, max: 96700 },
                { rate: 0.15, min: 96700, max: 600050 },
                { rate: 0.20, min: 600050, max: Infinity }
            ],
            married_separate: [
                { rate: 0.00, min: 0, max: 48350 },
                { rate: 0.15, min: 48350, max: 300000 },
                { rate: 0.20, min: 300000, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.00, min: 0, max: 64750 },
                { rate: 0.15, min: 64750, max: 566700 },
                { rate: 0.20, min: 566700, max: Infinity }
            ]
        },
        additionalStdDeduction: { unmarried: 2000, married: 1600 },
        // Rev. Proc. 2024-40 sec. 2.15(2); 2025 Form 1040 instructions, Standard Deduction Worksheet for Dependents
        dependentStandardDeduction: { minimum: 1350, earnedIncomeAddOn: 450 },
        salt: { cap: 40000, phaseoutStart: 500000, phaseoutStartMfs: 250000, phaseoutRate: 0.30, floor: 10000 },
        amt: {
            exemption: { single: 88100, married_joint: 137000, married_separate: 68500, head_of_household: 88100 },
            phaseoutStart: { single: 626350, married_joint: 1252700, married_separate: 626350, head_of_household: 626350 },
            phaseoutRate: 0.25,
            rate28Breakpoint: 239100,
            rate28BreakpointMfs: 119550
        },
        // Rev. Proc. 2024-40 sec. 3.06 (same layout as 2024).
        eitc: eicParams(11950, [8490, 12730, 17880, 17880], [649, 4328, 7152, 8046], [17730, 30470, 30470, 30470], [26214, 57554, 64430, 68675], [10620, 23350, 23350, 23350], [19104, 50434, 57310, 61555]),
        foreignEarnedIncomeExclusion: 130000,
        adoptionCreditMax: 17280,
        adoptionCreditRefundableMax: 5000,
        educatorExpenseMax: 300,
        // Form 8880 (2025) line 9 table (the 20% ceilings differ from the 50% ceilings plus a fixed step).
        saversCreditThresholds: {
            single: [23750, 25500, 39500],
            married_joint: [47500, 51000, 79000],
            married_separate: [23750, 25500, 39500],
            head_of_household: [35625, 38250, 59250]
        },
        scheduleOneA: SCHEDULE_1A_2025_2028,
        nonItemizerCharityMax: null,
        itemizedCharityAgiFloor: 0,
        deductibleShareOfGamblingLosses: 1,
        itemizedLimitationEnabled: false,
        dependentCareSchedule: 'tcja',
        qbiMinimum: null
    },
    // Rev. Proc. 2025-32 (includes OBBBA amendments); SSA 2026 wage base
    2026: {
        standardDeduction: {
            single: 16100,
            married_joint: 32200,
            married_separate: 16100,
            head_of_household: 24150
        },
        ssWageLimit: 184500,
        ssRate: 0.062,
        medicareRate: 0.0145,
        additionalMedicareRate: 0.009,
        additionalMedicareThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        niitRate: 0.038,
        niitThreshold: {
            single: 200000,
            married_joint: 250000,
            married_separate: 125000,
            head_of_household: 200000
        },
        childTaxCreditPerChild: 2200,
        childTaxCreditRefundableMax: 1700,
        childTaxCreditPhaseout: {
            single: 200000,
            married_joint: 400000,
            married_separate: 200000,
            head_of_household: 200000
        },
        brackets: {
            single: [
                { rate: 0.10, min: 0, max: 12400 },
                { rate: 0.12, min: 12400, max: 50400 },
                { rate: 0.22, min: 50400, max: 105700 },
                { rate: 0.24, min: 105700, max: 201775 },
                { rate: 0.32, min: 201775, max: 256225 },
                { rate: 0.35, min: 256225, max: 640600 },
                { rate: 0.37, min: 640600, max: Infinity }
            ],
            married_joint: [
                { rate: 0.10, min: 0, max: 24800 },
                { rate: 0.12, min: 24800, max: 100800 },
                { rate: 0.22, min: 100800, max: 211400 },
                { rate: 0.24, min: 211400, max: 403550 },
                { rate: 0.32, min: 403550, max: 512450 },
                { rate: 0.35, min: 512450, max: 768700 },
                { rate: 0.37, min: 768700, max: Infinity }
            ],
            married_separate: [
                { rate: 0.10, min: 0, max: 12400 },
                { rate: 0.12, min: 12400, max: 50400 },
                { rate: 0.22, min: 50400, max: 105700 },
                { rate: 0.24, min: 105700, max: 201775 },
                { rate: 0.32, min: 201775, max: 256225 },
                { rate: 0.35, min: 256225, max: 384350 },
                { rate: 0.37, min: 384350, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.10, min: 0, max: 17700 },
                { rate: 0.12, min: 17700, max: 67450 },
                { rate: 0.22, min: 67450, max: 105700 },
                { rate: 0.24, min: 105700, max: 201750 },
                { rate: 0.32, min: 201750, max: 256200 },
                { rate: 0.35, min: 256200, max: 640600 },
                { rate: 0.37, min: 640600, max: Infinity }
            ]
        },
        ltcgBrackets: {
            single: [
                { rate: 0.00, min: 0, max: 49450 },
                { rate: 0.15, min: 49450, max: 545500 },
                { rate: 0.20, min: 545500, max: Infinity }
            ],
            married_joint: [
                { rate: 0.00, min: 0, max: 98900 },
                { rate: 0.15, min: 98900, max: 613700 },
                { rate: 0.20, min: 613700, max: Infinity }
            ],
            married_separate: [
                { rate: 0.00, min: 0, max: 49450 },
                { rate: 0.15, min: 49450, max: 306850 },
                { rate: 0.20, min: 306850, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.00, min: 0, max: 66200 },
                { rate: 0.15, min: 66200, max: 579600 },
                { rate: 0.20, min: 579600, max: Infinity }
            ]
        },
        additionalStdDeduction: { unmarried: 2050, married: 1650 },
        // Rev. Proc. 2025-32 sec. 4.14(2); 2026 Form 1040 instructions (draft of Nov 24, 2026), Standard Deduction
        // Worksheet for Dependents
        dependentStandardDeduction: { minimum: 1350, earnedIncomeAddOn: 450 },
        salt: { cap: 40400, phaseoutStart: 505000, phaseoutStartMfs: 252500, phaseoutRate: 0.30, floor: 10000 },
        amt: {
            exemption: { single: 90100, married_joint: 140200, married_separate: 70100, head_of_household: 90100 },
            phaseoutStart: { single: 500000, married_joint: 1000000, married_separate: 500000, head_of_household: 500000 },
            phaseoutRate: 0.50,
            rate28Breakpoint: 244500,
            rate28BreakpointMfs: 122250
        },
        // Rev. Proc. 2025-32 sec. 4.06 (same layout as 2024).
        eitc: eicParams(12200, [8680, 13020, 18290, 18290], [664, 4427, 7316, 8231], [18140, 31160, 31160, 31160], [26820, 58863, 65899, 70244], [10860, 23890, 23890, 23890], [19540, 51593, 58629, 62974]),
        foreignEarnedIncomeExclusion: 132900,
        adoptionCreditMax: 17670,
        adoptionCreditRefundableMax: 5120,
        educatorExpenseMax: 350,
        saversCreditThresholds: {
            single: [24250, 26250, 40250],
            married_joint: [48500, 52500, 80500],
            married_separate: [24250, 26250, 40250],
            head_of_household: [36375, 39375, 60375]
        },
        scheduleOneA: SCHEDULE_1A_2025_2028,
        nonItemizerCharityMax: { single: 1000, married_joint: 2000, married_separate: 1000, head_of_household: 1000 },
        itemizedCharityAgiFloor: 0.005,
        deductibleShareOfGamblingLosses: 0.9,
        itemizedLimitationEnabled: true,
        dependentCareSchedule: 'obbba',
        qbiMinimum: { minActiveQbi: 1000, minDeduction: 400 }
    }
};
export const SUPPORTED_TAX_YEARS = [2024, 2025, 2026];
/** The rates and deductions Form 1040-ES needs for the year after the return. */
function estimatedTaxYearFigures(returnYear) {
    if (returnYear === 2026)
        return ESTIMATED_TAX_FIGURES_2027;
    const nextYearRules = TAX_CONSTANTS[(returnYear + 1)];
    return {
        brackets: nextYearRules.brackets, capitalGainBrackets: nextYearRules.ltcgBrackets,
        standardDeduction: nextYearRules.standardDeduction, additionalStandardDeduction: nextYearRules.additionalStdDeduction,
        dependentStandardDeduction: nextYearRules.dependentStandardDeduction, socialSecurityWageBase: nextYearRules.ssWageLimit,
    };
}
export const NYC_LOCAL_BRACKETS = {
    single: [
        { rate: 0.03078, min: 0, max: 12000 },
        { rate: 0.03762, min: 12000, max: 25000 },
        { rate: 0.03819, min: 25000, max: 50000 },
        { rate: 0.03876, min: 50000, max: Infinity }
    ],
    married_joint: [
        { rate: 0.03078, min: 0, max: 21600 },
        { rate: 0.03762, min: 21600, max: 45000 },
        { rate: 0.03819, min: 45000, max: 90000 },
        { rate: 0.03876, min: 90000, max: Infinity }
    ],
    married_separate: [
        { rate: 0.03078, min: 0, max: 12000 },
        { rate: 0.03762, min: 12000, max: 25000 },
        { rate: 0.03819, min: 25000, max: 50000 },
        { rate: 0.03876, min: 50000, max: Infinity }
    ],
    head_of_household: [
        { rate: 0.03078, min: 0, max: 14400 },
        { rate: 0.03762, min: 14400, max: 30000 },
        { rate: 0.03819, min: 30000, max: 60000 },
        { rate: 0.03876, min: 60000, max: Infinity }
    ]
};
function makeBrackets(singleBrackets, jointMultiplier = 2) {
    const jointBrackets = singleBrackets.map(b => ({
        rate: b.rate,
        min: Math.round(b.min * jointMultiplier),
        max: b.max === Infinity ? Infinity : Math.round(b.max * jointMultiplier)
    }));
    const hohBrackets = singleBrackets.map(b => ({
        rate: b.rate,
        min: Math.round(b.min * 1.4),
        max: b.max === Infinity ? Infinity : Math.round(b.max * 1.4)
    }));
    return {
        single: singleBrackets,
        married_joint: jointBrackets,
        married_separate: singleBrackets,
        head_of_household: hohBrackets
    };
}
/**
 * LEGACY STATE TABLE (pre-WP-S0). Only the states without a module in src/state-rules/ are here: Massachusetts, figured
 * from this table by the legacy branches of calculateStateReturnsAndUnifiedSummary until its module is written (its
 * values are 2024 figures applied to every year; see the registry), and the states with no income tax, whose entries
 * give the name, form label and hasIncomeTax: false. A state listed in src/state-rules/registry.ts must not have an
 * entry here (src/tests/test-state-framework.ts checks it). makeBrackets is kept for Massachusetts only.
 */
export const STATE_TAX_RULES = {
    AK: {
        code: 'AK', name: 'Alaska', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Alaska has no state personal income tax.'
    },
    FL: {
        code: 'FL', name: 'Florida', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Florida has no state personal income tax.'
    },
    MA: {
        code: 'MA',
        name: 'Massachusetts',
        hasIncomeTax: true,
        formResident: 'Form 1',
        formNonResident: 'Form 1-NR/PY',
        standardDeduction: { single: 4400, married_joint: 8800, married_separate: 4400, head_of_household: 6800 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.05, min: 0, max: 1053750 },
            { rate: 0.09, min: 1053750, max: Infinity }
        ], 1),
        notes: 'Flat 5.0% income tax rate plus 4% Fair Share surtax (9% total) on income over $1,053,750.'
    },
    NV: {
        code: 'NV', name: 'Nevada', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Nevada has no state personal income tax.'
    },
    NH: {
        code: 'NH', name: 'New Hampshire', hasIncomeTax: false,
        formResident: 'No State Wage Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'New Hampshire has no tax on W-2 wages (and repealed its Interest & Dividends tax after 2024).'
    },
    SD: {
        code: 'SD', name: 'South Dakota', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'South Dakota has no state personal income tax.'
    },
    TN: {
        code: 'TN', name: 'Tennessee', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Tennessee has no state personal wage income tax.'
    },
    TX: {
        code: 'TX', name: 'Texas', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Texas has no state personal income tax.'
    },
    WY: {
        code: 'WY', name: 'Wyoming', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Wyoming has no state personal income tax.'
    }
};
export function getStateTaxRule(code) {
    const upper = (code || '').toUpperCase().trim();
    const mod = getStateModule(upper);
    if (mod) {
        // A migrated state: the legacy table has no rules for it. This descriptor is only for labels; nothing is figured
        // from it (the module path runs first everywhere). A state with no wage tax (Washington) reads as one.
        return { code: mod.code, name: mod.name, hasIncomeTax: !mod.noWageTax, formResident: mod.forms.resident, formNonResident: mod.forms.nonresident,
            standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 }, isFlat: true, flatRate: 0, reciprocalWith: mod.reciprocalWith,
            ...(mod.noWageTax ? { notes: `${mod.name} has no tax on wages; its return figures the ${mod.noWageTax.toLowerCase()}.` } : {}) };
    }
    if (STATE_TAX_RULES[upper])
        return STATE_TAX_RULES[upper];
    return {
        code: upper || 'OTHER',
        name: upper || 'State',
        hasIncomeTax: true,
        formResident: `${upper} Resident Return`,
        formNonResident: `${upper} Non-Resident Return`,
        standardDeduction: { single: 4000, married_joint: 8000, married_separate: 4000, head_of_household: 6000 },
        isFlat: true,
        flatRate: 0.045,
        notes: `Individual income tax return for ${upper}.`
    };
}
/** The states whose residents' wages `code` does not tax: from the state's module, or the legacy table. */
export function reciprocalListOf(code) {
    const mod = getStateModule(code);
    return mod ? mod.reciprocalWith : (getStateTaxRule(code).reciprocalWith || []);
}
/** A state's name, from its module or the legacy table. */
export function stateNameOf(code) {
    return getStateModule(code)?.name || getStateTaxRule(code).name;
}
export function computeStateTaxFromBrackets(taxable, brackets) {
    if (taxable <= 0)
        return 0;
    let tax = 0;
    for (const b of brackets) {
        if (taxable > b.min) {
            const chunk = Math.min(taxable, b.max) - b.min;
            tax += chunk * b.rate;
        }
    }
    return tax;
}
export function computeStateBracketDetails(taxable, brackets) {
    const details = [];
    let remaining = Math.max(0, taxable);
    for (let i = 0; i < brackets.length; i++) {
        const b = brackets[i];
        const bracketWidth = b.max === Infinity ? Infinity : b.max - b.min;
        const maxLabel = b.max === Infinity ? '+' : ` to ${formatCurrency(b.max)}`;
        if (taxable > b.min) {
            const taxableInBracket = Math.min(taxable, b.max) - b.min;
            const taxFromBracket = taxableInBracket * b.rate;
            const remBefore = remaining;
            remaining = Math.max(0, remaining - taxableInBracket);
            details.push({
                bracketIndex: i + 1,
                rate: b.rate,
                ratePercent: formatPercent(b.rate),
                range: `${formatCurrency(b.min)}${maxLabel}`,
                taxableAmount: taxableInBracket,
                taxAmount: taxFromBracket,
                formula: `${formatCurrency(taxableInBracket)} × ${formatPercent(b.rate)} = ${formatCurrency(taxFromBracket)}`,
                bracketWidth,
                remainingBefore: remBefore,
                remainingAfter: remaining
            });
        }
        else {
            details.push({
                bracketIndex: i + 1,
                rate: b.rate,
                ratePercent: formatPercent(b.rate),
                range: `${formatCurrency(b.min)}${maxLabel}`,
                taxableAmount: 0,
                taxAmount: 0,
                formula: `$0 × ${formatPercent(b.rate)} = $0`,
                bracketWidth,
                remainingBefore: 0,
                remainingAfter: 0
            });
        }
    }
    return details;
}
// Making a formatter takes most of the time of figuring a return, and Form 172 and Pub. 974 figure it several times.
const currencyFormatter = (fractionDigits) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits });
const WHOLE_DOLLAR_FORMATTER = currencyFormatter(0);
const CENTS_FORMATTER = currencyFormatter(2);
export function formatCurrency(num) {
    if (num === null || num === undefined || isNaN(num))
        return "$0";
    const roundedCents = Math.round(num * 100) / 100;
    const hasCents = Math.abs(roundedCents - Math.round(roundedCents)) > 0.001;
    return (hasCents ? CENTS_FORMATTER : WHOLE_DOLLAR_FORMATTER).format(roundedCents);
}
export function formatCurrencyExact(num) {
    return formatCurrency(num);
}
export function formatPercent(rate) {
    return `${(rate * 100).toFixed(1).replace(/\.0$/, '')}%`;
}
export function filingStatusLabel(status) {
    switch (status) {
        case 'single': return 'Single';
        case 'married_joint': return 'Married Filing Jointly';
        case 'married_separate': return 'Married Filing Separately';
        case 'head_of_household': return 'Head of Household';
        case 'qualifying_surviving_spouse': return 'Qualifying Surviving Spouse';
        default: return 'Single';
    }
}
export function normalizeFilingStatus(status) {
    if (status === 'qualifying_surviving_spouse')
        return 'married_joint';
    return status || 'single';
}
// ---------------------------------------------------------------------------------------------------------------------
// Form 1040 line 16 (WP-F2): the Tax Table, the Tax Computation Worksheet, the Qualified Dividends and Capital Gain Tax
// Worksheet and the Schedule D Tax Worksheet. Read in the 2024 and 2025 Form 1040 instructions, the 2026 Form 1040
// instructions (draft of Nov 24, 2026) and the 2024 and 2025 Instructions for Schedule D.
// ---------------------------------------------------------------------------------------------------------------------
/** "If your taxable income is less than $100,000, you must use the Tax Table" (Form 1040 instructions, line 16). */
export const TAX_TABLE_LIMIT = 100000;
/**
 * The Tax Table row that holds an amount under $100,000. The printed table has rows $0-$5, $5-$15 and $15-$25, then
 * $25 rows up to $3,000 and $50 rows from $3,000 to $100,000 (2024, 2025 and 2026 tables).
 */
export function taxTableRow(amount) {
    if (amount < 5)
        return { atLeast: 0, lessThan: 5 };
    if (amount < 15)
        return { atLeast: 5, lessThan: 15 };
    if (amount < 25)
        return { atLeast: 15, lessThan: 25 };
    const width = amount < 3000 ? 25 : 50;
    const atLeast = Math.floor(amount / width) * width;
    return { atLeast, lessThan: atLeast + width };
}
/** Tax on an amount by the rate schedule (the Tax Computation Worksheet is the same schedule as multiply-and-subtract). */
function rateScheduleTax(amount, brackets) {
    return brackets.reduce((t, b) => t + (amount > b.min ? (Math.min(amount, b.max) - b.min) * b.rate : 0), 0);
}
/**
 * Tax on an amount the way every worksheet line that says "Figure the tax on the amount on line N" does it: under
 * $100,000 the Tax Table, at $100,000 or more the Tax Computation Worksheet. The Tax Table is generated, not stored: each
 * entry is the tax on the row's midpoint, rounded to whole dollars. When this was written the generated table matched
 * every printed row (2,062 rows, four columns each) of the 2024, 2025 and 2026 (draft) Tax Tables.
 */
export function taxFromTableOrWorksheet(amount, brackets) {
    if (!(amount > 0))
        return 0;
    if (amount < TAX_TABLE_LIMIT) {
        const row = taxTableRow(amount);
        return Math.round(rateScheduleTax((row.atLeast + row.lessThan) / 2, brackets));
    }
    return Math.round(rateScheduleTax(amount, brackets) * 100) / 100;
}
/**
 * Form 1040 line 16, regular tax. Picks the method the line 16 instructions require and works it line by line.
 * Form 4952 line 4g (investment income election) and the Foreign Earned Income Tax Worksheet are not modeled: the
 * worksheets run as if line 4g is zero and line 1 is Form 1040 line 15.
 */
export function computeLine16Tax(i) {
    const ti = Math.max(0, i.taxableIncome);
    const tax = (x) => (i.useTaxRateSchedules ? Math.round(rateScheduleTax(Math.max(0, x), i.brackets) * 100) / 100 : taxFromTableOrWorksheet(x, i.brackets));
    const min = Math.min;
    const pos = (x) => Math.max(0, x);
    const rateStart = (rate) => i.ltcgBrackets.find(b => b.rate === rate).min;
    const zeroRateTop = rateStart(0.15); // QDCG line 6 / Schedule D Tax Worksheet line 15
    const fifteenRateTop = rateStart(0.20); // QDCG line 13 / Schedule D Tax Worksheet line 26
    const schDGains = i.scheduleDLine15 > 0 && i.scheduleDLine16 > 0;
    const qd = pos(i.qualifiedDividends);
    const plain = () => ({
        tax: tax(ti),
        method: ti < TAX_TABLE_LIMIT ? 'tax_table' : 'tax_computation_worksheet',
        lines: {}, ordinaryIncome: ti, ordinaryTax: tax(ti), capitalGainRateTax: 0, collectiblesTax: 0, unrecaptured1250Tax: 0
    });
    // Schedule D Tax Worksheet exception: use neither worksheet when Form 1040 line 15 is zero or less, or when Schedule D
    // line 15 or 16 is zero or less and there are no qualified dividends.
    if (ti <= 0 || (!schDGains && qd <= 0))
        return plain();
    if (schDGains && (i.scheduleDLine18 > 0 || i.scheduleDLine19 > 0)) {
        // Schedule D Tax Worksheet ("line 18 or line 19 of Schedule D is more than zero and lines 15 and 16 of Schedule D
        // are gains"). Lines 3, 4, 5 and 8 come from Form 4952 and are zero here.
        const L = {};
        L[1] = ti;
        L[2] = qd;
        L[3] = 0;
        L[4] = 0;
        L[5] = pos(L[3] - L[4]);
        L[6] = pos(L[2] - L[5]);
        L[7] = min(i.scheduleDLine15, i.scheduleDLine16);
        L[8] = min(L[3], L[4]);
        L[9] = pos(L[7] - L[8]);
        L[10] = L[6] + L[9];
        L[11] = pos(i.scheduleDLine18) + pos(i.scheduleDLine19);
        L[12] = min(L[9], L[11]);
        L[13] = L[10] - L[12];
        L[14] = pos(L[1] - L[13]);
        L[15] = zeroRateTop;
        L[16] = min(L[1], L[15]);
        L[17] = min(L[14], L[16]);
        L[18] = pos(L[1] - L[10]);
        // Line 19: the start of the 32% bracket, i.e. the taxable income taxed at a rate below 25%. Printed figures:
        // 2024 $191,950 single, MFS and HOH / $383,900 MFJ and QSS; 2025 $197,300 / $394,600.
        L[19] = min(L[1], i.brackets.find(b => b.rate > 0.25).min);
        L[20] = min(L[14], L[19]);
        L[21] = Math.max(L[18], L[20]);
        L[22] = L[16] - L[17]; // taxed at 0%
        let l31 = 0, l34 = 0, l40 = 0, l43 = 0;
        // "If lines 1 and 16 are the same, skip lines 23 through 43 and go to line 44."
        if (L[1] !== L[16]) {
            L[23] = min(L[1], L[13]);
            L[24] = L[22];
            L[25] = pos(L[23] - L[24]);
            L[26] = fifteenRateTop;
            L[27] = min(L[1], L[26]);
            L[28] = L[21] + L[22];
            L[29] = pos(L[27] - L[28]);
            L[30] = min(L[25], L[29]);
            L[31] = l31 = L[30] * 0.15;
            L[32] = L[24] + L[30];
            // "If lines 1 and 32 are the same, skip lines 33 through 43 and go to line 44."
            if (L[1] !== L[32]) {
                L[33] = L[23] - L[32];
                L[34] = l34 = L[33] * 0.20;
                let l39 = 0;
                // "If Schedule D, line 19, is zero or blank, skip lines 35 through 40 and go to line 41."
                if (i.scheduleDLine19 > 0) {
                    L[35] = min(L[9], i.scheduleDLine19ForLine35 ?? i.scheduleDLine19);
                    L[36] = L[10] + L[21];
                    L[37] = L[1];
                    L[38] = pos(L[36] - L[37]);
                    L[39] = l39 = pos(L[35] - L[38]);
                    L[40] = l40 = L[39] * 0.25;
                }
                // "If Schedule D, line 18, is zero or blank, skip lines 41 through 43 and go to line 44."
                if (i.scheduleDLine18 > 0) {
                    L[41] = L[21] + L[22] + L[30] + L[33] + l39;
                    L[42] = L[1] - L[41];
                    L[43] = l43 = L[42] * 0.28;
                }
            }
        }
        L[44] = tax(L[21]);
        L[45] = l31 + l34 + l40 + l43 + L[44];
        L[46] = tax(L[1]);
        L[47] = min(L[45], L[46]);
        return {
            tax: Math.round(L[47] * 100) / 100, method: 'schedule_d_worksheet', lines: L,
            ordinaryIncome: L[21], ordinaryTax: L[44], capitalGainRateTax: l31 + l34 + l40 + l43,
            collectiblesTax: l43, unrecaptured1250Tax: l40
        };
    }
    // Qualified Dividends and Capital Gain Tax Worksheet.
    const L = {};
    L[1] = ti;
    L[2] = qd;
    // Line 3: "Enter the smaller of line 15 or line 16 of Schedule D. If either line 15 or line 16 is blank or a loss,
    // enter -0-." (Capital gain distributions without Schedule D, line 7a, have no separate input.)
    L[3] = schDGains ? min(i.scheduleDLine15, i.scheduleDLine16) : 0;
    L[4] = L[2] + L[3];
    L[5] = pos(L[1] - L[4]);
    L[6] = zeroRateTop;
    L[7] = min(L[1], L[6]);
    L[8] = min(L[5], L[7]);
    L[9] = L[7] - L[8]; // taxed at 0%
    L[10] = min(L[1], L[4]);
    L[11] = L[9];
    L[12] = L[10] - L[11];
    L[13] = fifteenRateTop;
    L[14] = min(L[1], L[13]);
    L[15] = L[5] + L[9];
    L[16] = pos(L[14] - L[15]);
    L[17] = min(L[12], L[16]);
    L[18] = L[17] * 0.15;
    L[19] = L[9] + L[17];
    L[20] = L[10] - L[19];
    L[21] = L[20] * 0.20;
    L[22] = tax(L[5]);
    L[23] = L[18] + L[21] + L[22];
    L[24] = tax(L[1]);
    L[25] = min(L[23], L[24]);
    return {
        tax: Math.round(L[25] * 100) / 100, method: 'qdcg_worksheet', lines: L,
        ordinaryIncome: L[5], ordinaryTax: L[22], capitalGainRateTax: L[18] + L[21], collectiblesTax: 0, unrecaptured1250Tax: 0
    };
}
/**
 * Form 2441 line 8 decimal under the 2018-2025 schedule (and Worksheet A line 12 in 2024-2026): 0.35 for AGI up to
 * $15,000, one point less for each $2,000 or part over that, not below 0.20.
 */
function tcjaCareDecimal(agi) {
    return Math.round((agi <= 15000 ? 0.35 : Math.max(0.20, 0.35 - Math.ceil((agi - 15000) / 2000) * 0.01)) * 100) / 100;
}
/**
 * Perform complete tax calculation with fully annotated general & plugged-in equations.
 *
 * Some rules need a figure from the finished return. The dependents tiebreaker compares this return's AGI with
 * another person's (WP-F6b), and AGI can itself depend on the dependents (the Form 2441 Part III exclusion counts
 * qualifying persons), so such a return is figured once to get the AGI and again with it. The second AGI is the one
 * reported; a case where the tiebreaker outcome changes that AGI again is not iterated further.
 */
const r2Cents = (n) => Math.round(n * 100) / 100;
/** The same input with the interest excluded on Form 8815 taken out of Form 1099-INT box 3, first form first. */
function withoutExcludedSavingsBondInterest(state, exclusion) {
    if (!(exclusion > 0))
        return state;
    let left = exclusion;
    const sources = (state.otherIncome?.sources || []).map(s => {
        if (s.type !== '1099-INT')
            return s;
        const taken = Math.min(left, Math.max(0, Number(s.treasuryInterest) || 0));
        left = r2Cents(left - taken);
        return taken > 0 ? { ...s, treasuryInterest: r2Cents((Number(s.treasuryInterest) || 0) - taken) } : s;
    });
    return { ...state, otherIncome: { ...state.otherIncome, sources } };
}
/** The input with the taxable part of each canceled debt on its own line; the typed line 8c amounts leave it. */
function withTaxableCanceledDebts(state, form982, replacesTypedLine8c) {
    const otherIncome = { ...state.otherIncome };
    const scheduleOneDebts = form982.debts.filter(d => d.incomeLine === 'schedule1_8c' && d.taxable > 0);
    const ownerOf = (id) => state.otherIncome?.canceledDebts?.find(row => row.id === id)?.owner;
    otherIncome.otherIncomeItems = [
        ...(otherIncome.otherIncomeItems || []).filter(i => !replacesTypedLine8c || i.line !== '8c'),
        ...scheduleOneDebts.map((d, i) => ({ id: -1000 - i, line: '8c', amount: d.taxable, owner: ownerOf(d.id) })),
    ];
    const taxableIn = (activity) => r2Cents(form982.debts.filter(d => d.usedIn === activity).reduce((t, d) => t + d.taxable, 0));
    otherIncome.scheduleCBusinesses = otherIncome.scheduleCBusinesses?.map(b => ({ ...b, otherIncome: (Number(b.otherIncome) || 0) + taxableIn(`business:${b.id}`) }));
    otherIncome.scheduleFFarms = otherIncome.scheduleFFarms?.map(f => ({ ...f, otherFarmIncome: (Number(f.otherFarmIncome) || 0) + taxableIn(`farm:${f.id}`) }));
    otherIncome.rentalProperties = otherIncome.rentalProperties?.map(p => ({ ...p, rentsReceived: (Number(p.rentsReceived) || 0) + taxableIn(`rental:${p.id}`) }));
    return { ...state, otherIncome };
}
/** The attributes Form 982 lowers, as this return leaves them for next year; this year's net operating loss comes first. */
function taxAttributesAfterTax(state, result) {
    const facts = state.otherIncome?.form982Facts;
    const entered = (v) => Math.max(0, Number(v) || 0);
    const ofYear = result.form172?.ofYear?.carriedForward || 0;
    const capitalLoss = result.scheduleD?.carryoverToNextYear;
    return {
        netOperatingLosses: [
            ...(ofYear > 0 ? [{ lossYear: Number(state.year), amount: ofYear }] : []),
            ...(result.form172?.carriedToYear?.losses || []).filter(l => l.carriedForward > 0).map(l => ({ lossYear: l.lossYear, amount: l.carriedForward })),
        ],
        generalBusinessCredit: entered(facts?.generalBusinessCreditCarryover),
        minimumTaxCredit: entered(facts?.minimumTaxCreditCarryover),
        capitalLoss: r2Cents(entered(capitalLoss?.['8']) + entered(capitalLoss?.['13'])),
        passiveLoss: result.form8582?.totalUnallowedLoss || 0,
        passiveCredit: entered(facts?.passiveCreditCarryover),
        foreignTaxCredit: r2Cents((result.form1116?.categories || []).reduce((t, c) => t + c.carryoversToNextYear.reduce((s, x) => s + entered(x.amount), 0), 0)),
    };
}
/** Lowers the amounts the finished return carries to next year to what Form 982 leaves, and says so in the notes. */
function lowerAmountsCarriedToNextYear(result, form982) {
    const before = form982.attributesBefore;
    const after = form982.attributesAfter;
    const notes = [];
    const say = (what, from, to) => {
        if (to < from)
            notes.push(`Form 982: ${what} carried to next year goes down from ${formatCurrencyExact(from)} to ${formatCurrencyExact(to)}. Use the lower amount next year.`);
    };
    const ofYear = result.form172?.ofYear;
    const hasLossOfYear = !!ofYear && ofYear.carriedForward > 0;
    after.netOperatingLosses.forEach((loss, i) => {
        say(`the ${loss.lossYear} net operating loss`, before.netOperatingLosses[i].amount, loss.amount);
        if (i === 0 && ofYear && hasLossOfYear)
            result.form172 = { ...result.form172, ofYear: { ...ofYear, carriedForward: loss.amount } };
    });
    const carriedToYear = result.form172?.carriedToYear;
    if (carriedToYear) {
        // The attributes list the earlier losses in the order the deduction has them, without the used-up ones.
        const lowered = after.netOperatingLosses.slice(hasLossOfYear ? 1 : 0).map(loss => loss.amount);
        const losses = carriedToYear.losses.map(l => (l.carriedForward > 0 ? { ...l, carriedForward: lowered.shift() ?? 0 } : l));
        result.form172 = { ...result.form172, carriedToYear: { ...carriedToYear, losses, carriedForward: r2Cents(losses.reduce((t, l) => t + l.carriedForward, 0)) } };
    }
    const capitalLoss = result.scheduleD?.carryoverToNextYear;
    if (capitalLoss && after.capitalLoss < before.capitalLoss) {
        say('the capital loss', before.capitalLoss, after.capitalLoss);
        const shortTerm = r2Cents((Number(capitalLoss['8']) || 0) * after.capitalLoss / before.capitalLoss);
        result.scheduleD.carryoverToNextYear = { ...capitalLoss, '8': shortTerm, '13': r2Cents(after.capitalLoss - shortTerm) };
    }
    if (result.form8582 && after.passiveLoss < before.passiveLoss) {
        say('the passive activity loss', before.passiveLoss, after.passiveLoss);
        const withLoss = result.form8582.activities.filter(a => a.unallowedLoss > 0);
        let left = after.passiveLoss;
        const activities = result.form8582.activities.map(a => {
            if (!(a.unallowedLoss > 0))
                return a;
            const unallowedLoss = a === withLoss[withLoss.length - 1] ? left : r2Cents(a.unallowedLoss * after.passiveLoss / before.passiveLoss);
            left = r2Cents(left - unallowedLoss);
            return { ...a, unallowedLoss };
        });
        result.form8582 = { ...result.form8582, totalUnallowedLoss: after.passiveLoss, activities };
    }
    if (result.form1116 && after.foreignTaxCredit < before.foreignTaxCredit) {
        say('the foreign tax credit', before.foreignTaxCredit, after.foreignTaxCredit);
        let toTake = r2Cents(before.foreignTaxCredit - after.foreignTaxCredit);
        const categories = result.form1116.categories.map(c => ({ ...c, carryoversToNextYear: c.carryoversToNextYear.map(x => ({ ...x })) }));
        const carryovers = categories.reduce((all, c) => all.concat(c.carryoversToNextYear), []);
        carryovers.sort((a, b) => a.originYear - b.originYear).forEach(x => {
            const taken = Math.min(toTake, x.amount);
            x.amount = r2Cents(x.amount - taken);
            toTake = r2Cents(toTake - taken);
        });
        result.form1116 = { ...result.form1116, categories };
    }
    say('the general business credit', before.generalBusinessCredit, after.generalBusinessCredit);
    say('the minimum tax credit', before.minimumTaxCredit, after.minimumTaxCredit);
    say('the passive activity credit', before.passiveCredit, after.passiveCredit);
    (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(...notes);
}
/** The return. Care from a child's 13th birthday on leaves the care expenses, and lump-sum distributions taxed on Form 4972 leave
 * the Forms 1099-R, before anything else is figured, so the federal and state forms all read the same amounts. */
export function calculateTaxes(enteredTaxState) {
    const careExpenseTotals = careExpensesThatCount(enteredTaxState);
    return { ...figureWithDeductionSettled(enteredTaxState, careExpenseTotals), careExpenseTotals };
}
/** Form 8829 and Pub. 527 Worksheet 5-1 put the interest and taxes of a home on other lines when the return itemizes. */
function isDeductionUsedByHomeForms(enteredTaxState) {
    const { otherIncome } = enteredTaxState;
    return homesUsedForBusinessOf(otherIncome, () => 'taxpayer', enteredTaxState.year).some(rowOfTheHome => !usesSimplifiedMethod(rowOfTheHome))
        || (otherIncome?.rentalProperties || []).some(row => useOfRentalProperty(row).rentalUsePercentage < 1 || useOfRentalProperty(row).usedAsHome);
}
/**
 * The standard or itemized deduction, when a home used for business or a rented home depends on it. The deduction chosen
 * decides how much of the interest and taxes goes on Form 8829 or Schedule E, which changes adjusted gross income, which
 * changes the limits of Schedule A and so the deduction. One way settles it for every such form:
 *
 * 1. The return is figured from start to end with the standard deduction, and from start to end itemizing. Each of the two
 *    is consistent by itself.
 * 2. Itemizing, the return is figured in rounds, each with the limits that the round before gave (the Iteration
 *    Instructions of Form 8829, line 11), until they no longer change. Rounds that don't settle end with the lowest limits.
 * 3. With the choice left to the app, the return with the larger refund or the smaller amount owed is kept.
 */
function figureWithDeductionSettled(enteredTaxState, careExpenseTotals) {
    if (!isDeductionUsedByHomeForms(enteredTaxState))
        return figureWithLumpSums(enteredTaxState, careExpenseTotals, {});
    const figureItemizedReturn = () => {
        const MOST_ROUNDS_TO_FIGURE = 30;
        let homeDeductionLimits = LIMITS_BEFORE_FIRST_ROUND;
        for (let numberOfThisRound = 1;; numberOfThisRound++) {
            const returnOfThisRound = figureWithLumpSums(enteredTaxState, careExpenseTotals, { deductionToFigure: 'itemized', homeDeductionLimits });
            const limitsOfThisRound = returnOfThisRound.homeDeductionLimitsFigured;
            if (areSameHomeLimits(homeDeductionLimits, limitsOfThisRound) || numberOfThisRound > MOST_ROUNDS_TO_FIGURE + 5)
                return returnOfThisRound;
            homeDeductionLimits = numberOfThisRound > MOST_ROUNDS_TO_FIGURE ? lowerHomeLimits(homeDeductionLimits, limitsOfThisRound) : limitsOfThisRound;
        }
    };
    if (enteredTaxState.deductionMethod === 'itemized')
        return figureItemizedReturn();
    const returnWithStandardDeduction = figureWithLumpSums(enteredTaxState, careExpenseTotals, { deductionToFigure: 'standard' });
    if (enteredTaxState.deductionMethod === 'standard')
        return returnWithStandardDeduction;
    const returnWhenItemizing = figureItemizedReturn();
    const refundWithStandard = returnWithStandardDeduction.finalResultCalc.netDifference;
    const refundWithItemized = returnWhenItemizing.finalResultCalc.netDifference;
    const isItemizingBetter = refundWithItemized !== refundWithStandard ? refundWithItemized > refundWithStandard : returnWhenItemizing.agiCalc.result - returnWhenItemizing.itemizedCalc.chosenDeduction < returnWithStandardDeduction.agiCalc.result - returnWithStandardDeduction.itemizedCalc.chosenDeduction;
    const returnWithBetterRefund = isItemizingBetter ? returnWhenItemizing : returnWithStandardDeduction;
    const refundOrOwed = (netDifference) => (netDifference >= 0 ? `a refund of ${formatCurrencyExact(netDifference)}` : `${formatCurrencyExact(-netDifference)} owed`);
    (returnWithBetterRefund.notesOnHomes ?? (returnWithBetterRefund.notesOnHomes = [])).push({ topicOfNote: 'deductionOfReturn', textOfNote: `Standard or itemized deduction: it changes Form 8829 or Schedule E too, so the federal return was figured both ways. The standard deduction gives ${refundOrOwed(refundWithStandard)}; itemizing gives ${refundOrOwed(refundWithItemized)}. The ${isItemizingBetter ? 'itemized' : 'standard'} deduction is used.` });
    const { deductionCalc } = returnWithBetterRefund;
    const deductionAndResult = (nameOfDeduction, { itemizedCalc, finalResultCalc }) => `${nameOfDeduction} ${formatCurrencyExact(itemizedCalc.chosenDeduction)}: ${refundOrOwed(finalResultCalc.netDifference)}`;
    // The larger deduction isn't always the better one here, so the line shows the two results that were compared.
    returnWithBetterRefund.deductionCalc = {
        ...deductionCalc, generalFormula: 'Form 1040 Line 12 Deduction = the standard or the itemized deduction, whichever gives the larger refund or the smaller amount owed when the whole return is figured with it',
        pluggedFormula: `Line 12 Deduction: ${deductionAndResult('standard', returnWithStandardDeduction)}; ${deductionAndResult('itemized', returnWhenItemizing)}. Line 12 = ${formatCurrencyExact(deductionCalc.result)} (${isItemizingBetter ? 'Itemized' : 'Standard'} Applied)`,
    };
    return returnWithBetterRefund;
}
function figureWithLumpSums(enteredTaxState, careExpenseTotals, optionsOfEveryRound) {
    const state = careExpenseTotals.fromThirteenthBirthday > 0
        ? { ...enteredTaxState, dependents: { ...enteredTaxState.dependents, childCareExpenses: careExpenseTotals.countedCareExpenses } } : enteredTaxState;
    const rows = enteredLumpSums(state.otherIncome?.lumpSumDistributions);
    if (rows.length === 0)
        return figureWithCanceledDebts(state, optionsOfEveryRound);
    const { form4972, sources } = figureLumpSumDistributions({
        rows, sources: state.otherIncome?.sources || [], taxpayer: state.taxpayer, spouse: state.spouse, isJointReturn: state.filingStatus === 'married_joint',
    });
    return figureWithCanceledDebts({ ...state, otherIncome: { ...state.otherIncome, sources } }, { ...optionsOfEveryRound, form4972 });
}
/**
 * The return, with canceled debt (Form 982) around it: the form decides how much of each debt is income. The farm and real
 * property limits count the losses and basis left after this year's tax, and more taxable debt uses up more of a loss. So
 * the return is first figured with none of those debts in income, then again until the taxable part no longer changes.
 */
function figureWithCanceledDebts(state, optionsOfEveryRound) {
    const rows = enteredCanceledDebts(state.otherIncome?.canceledDebts);
    const typedLine8c = r2Cents((state.otherIncome?.otherIncomeItems || []).filter(i => i.line === '8c').reduce((t, i) => t + Math.max(0, Number(i.amount) || 0), 0));
    if (rows.length === 0) {
        const result = figureWithNetOperatingLosses(state, optionsOfEveryRound);
        if (typedLine8c > 0)
            (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(`Schedule 1 line 8c: the canceled debt in income is the amount typed (${formatCurrencyExact(typedLine8c)}); the Form 982 exclusions are not figured.`);
        return result;
    }
    const replacesTypedLine8c = rows.some(row => canceledDebtIncomeLine(row) === 'schedule1_8c');
    const figureForm982 = (attributes) => computeForm982({
        year: state.year, filingStatus: state.filingStatus, rows, facts: state.otherIncome?.form982Facts,
        properties: state.otherIncome?.form982Properties, attributes,
    });
    const isLimitedByAttributes = (id) => rows.some(row => row.id === id && (row.isQualifiedFarmDebt || row.electsRealPropertyDebtExclusion));
    let form982 = figureForm982();
    form982 = { ...form982, debts: form982.debts.map(d => (isLimitedByAttributes(d.id) ? { ...d, taxable: 0 } : d)) };
    let result;
    let taxableRoundBefore = [];
    for (let round = 1;; round++) {
        const taxableFigured = form982.debts.map(d => d.taxable);
        result = figureWithNetOperatingLosses(withTaxableCanceledDebts(state, form982, replacesTypedLine8c), { ...optionsOfEveryRound, form982 });
        form982 = figureForm982(taxAttributesAfterTax(state, result));
        if (round >= 60 || form982.debts.every((d, i) => Math.abs(d.taxable - taxableFigured[i]) < 0.01))
            break;
        if (round % 5 === 0) {
            // Each step is about the same share of the one before (0.8 with the 80% limit on losses), so go to where they add up.
            form982 = { ...form982, debts: form982.debts.map((d, i) => {
                    const step = d.taxable - taxableFigured[i];
                    const shareOfStepBefore = step / (taxableFigured[i] - taxableRoundBefore[i]);
                    if (Math.abs(step) < 0.01 || !(shareOfStepBefore > 0))
                        return d;
                    const most = r2Cents(d.taxable + d.excludedByBox['1c'] + d.excludedByBox['1d']);
                    return { ...d, taxable: shareOfStepBefore < 1 ? r2Cents(Math.min(most, d.taxable + step * shareOfStepBefore / (1 - shareOfStepBefore))) : most };
                }) };
        }
        taxableRoundBefore = taxableFigured;
    }
    result.form982 = form982;
    const notes = [`Form 982: ${formatCurrencyExact(form982.lines['2'])} of canceled debt is left out of income and ${formatCurrencyExact(form982.taxable)} is income${form982.taxableOnScheduleOne > 0 ? ` (${formatCurrencyExact(form982.taxableOnScheduleOne)} on Schedule 1 line 8c)` : ''}.`, ...form982.notes];
    if (typedLine8c > 0) {
        notes.push(replacesTypedLine8c
            ? `Schedule 1 line 8c: the amount typed (${formatCurrencyExact(typedLine8c)}) is ignored, because the canceled debts are entered one by one.`
            : `Schedule 1 line 8c: the amount typed (${formatCurrencyExact(typedLine8c)}) is kept, because the canceled debts entered are income of a business, farm or rental.`);
    }
    (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(...notes);
    lowerAmountsCarriedToNextYear(result, form982);
    return result;
}
/** The return with the deduction for net operating losses of earlier years (Form 172) and this year's own loss. */
function figureWithNetOperatingLosses(state, optionsOfEveryRound) {
    const enteredLosses = enteredNetOperatingLosses(state.otherIncome?.netOperatingLosses);
    const otherIncomeItems = state.otherIncome?.otherIncomeItems || [];
    const typedDeduction = r2Cents(otherIncomeItems.filter(i => i.line === '8a').reduce((t, i) => t + Math.max(0, Number(i.amount) || 0), 0));
    let result;
    let carriedToYear;
    if (enteredLosses.length === 0) {
        result = figureReturn(state, optionsOfEveryRound);
        if (typedDeduction > 0)
            (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(`Schedule 1 line 8a: the net operating loss deduction is the amount typed (${formatCurrencyExact(typedDeduction)}); the 80% limit and the carryforward are not figured.`);
    }
    else {
        // Form 172 (src/form172.ts): the 80% limit is on taxable income without the deduction, so the return is figured once
        // without it. Modified taxable income also leaves out a net capital loss, which can change items that depend on AGI.
        const withLine8a = (amount) => ({
            ...state,
            otherIncome: { ...state.otherIncome, otherIncomeItems: [...otherIncomeItems.filter(i => i.line !== '8a'), ...(amount > 0 ? [{ id: -1, line: '8a', amount }] : [])] },
        });
        const taxableIncomeWithoutFloor = (r) => r2Cents(adjustedGrossIncomeWithoutFloor(r) - r.itemizedCalc.chosenDeduction - r.additionalDeductionsCalc.total);
        const withoutDeduction = figureReturn(withLine8a(0), optionsOfEveryRound);
        const section1202Exclusion = Math.max(0, Number(state.otherIncome?.form172Facts?.section1202Exclusion) || 0);
        const forModifiedIncome = (withoutDeduction.incomeLines?.['7'] || 0) < 0 || section1202Exclusion > 0
            ? figureReturn(withLine8a(0), { ...optionsOfEveryRound, withoutNetCapitalLossDeduction: { section1202Exclusion } }) : withoutDeduction;
        carriedToYear = computeNetOperatingLossDeduction({
            year: state.year, rows: enteredLosses,
            taxableIncomeBeforeDeduction: taxableIncomeWithoutFloor(withoutDeduction),
            modifiedTaxableIncome: r2Cents(taxableIncomeWithoutFloor(forModifiedIncome) + forModifiedIncome.additionalDeductionsCalc.seniorDeduction),
        });
        result = figureReturn(withLine8a(carriedToYear.deduction), { ...optionsOfEveryRound, netOperatingLossDeduction: carriedToYear });
        const notes = [`Schedule 1 line 8a: net operating loss deduction ${formatCurrencyExact(carriedToYear.deduction)} (Form 172).`, ...carriedToYear.notes];
        if (typedDeduction > 0)
            notes.push(`Schedule 1 line 8a: the amount typed (${formatCurrencyExact(typedDeduction)}) is ignored, because the losses are entered year by year.`);
        (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(...notes);
    }
    const ofYear = computeNetOperatingLossOfYear({
        result, facts: state.otherIncome?.form172Facts, filesSeparately: state.filingStatus === 'married_separate',
        nonbusinessK1Amounts: result.nonbusinessK1Amounts || [],
    });
    if (carriedToYear || ofYear)
        result.form172 = { carriedToYear, ofYear };
    if (ofYear)
        (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(...ofYear.notes);
    return result;
}
/**
 * The return for one amount on Schedule 1 line 8a. With a Marketplace plan under a business, Pub. 974 (2025) finds the
 * self-employed health insurance deduction and the premium tax credit together: the deduction is the premiums less the
 * credit, up to Worksheet X line 30, and the credit depends on household income after the deduction. The iterative method
 * stops when both change by less than $1; the simplified method takes the first deduction figured. The whole return is
 * figured each time, so items that depend on AGI (IRA, student loan interest, passive losses) follow.
 */
function figureReturn(state, optionsOfEveryRound) {
    const plans = enteredSelfEmployedHealthPlans(state.adjustments?.selfEmployedHealthPlans, state.filingStatus === 'married_joint');
    const first = figureReturnOnce(state, optionsOfEveryRound);
    const incomeLimit = first.form7206?.marketplaceIncomeLimit;
    if (incomeLimit === undefined)
        return first;
    if (!first.form8962) {
        (first.scheduleOneNotes ?? (first.scheduleOneNotes = [])).push('Form 7206: a plan is marked as a Marketplace plan, but no Form 1095-A is entered, so its premiums are not deducted. Enter the Form 1095-A.');
        return first;
    }
    const year = state.year;
    const marketplace = marketplacePremiums(plans, first.form8962);
    const figureWith = (deduction) => figureReturnOnce(state, { ...optionsOfEveryRound, marketplaceHealthDeduction: deduction });
    // Worksheet X line 14 is household income with only the premiums paid out of pocket deducted.
    const paidByFiler = Math.min(Math.max(0, r2Cents(marketplace.premiums - marketplace.advancePayments)), incomeLimit);
    const withPaidPremiums = marketplace.advancePayments > 0 ? figureWith(paidByFiler) : first;
    const limits = marketplaceDeductionLimits({
        year, filingStatus: state.filingStatus, marketplace, incomeLimit,
        incomeWithoutRepayment: withPaidPremiums.form8962?.lines['3'] || 0, povertyLine: first.form8962.lines['4'],
    });
    const creditFor = (r) => (r.form8962 ? premiumTaxCreditOverMonths(r.form8962, marketplace.firstMonth, marketplace.lastMonth) : 0);
    const deductionAfterCredit = (credit) => r2Cents(Math.max(0, Math.min(marketplace.premiums - credit, limits.maximumDeduction)));
    let result = figureWith(limits.maximumDeduction);
    let credit = creditFor(result);
    let deduction = deductionAfterCredit(credit);
    const simplifiedDeduction = deduction;
    result = figureWith(deduction);
    let methodNote = 'the simplified calculation of Pub. 974';
    if (state.adjustments?.healthDeductionWithPremiumTaxCreditMethod !== 'simplified') {
        let settled = false;
        for (let round = 0; round < 60 && !settled; round++) {
            const nextCredit = creditFor(result);
            const nextDeduction = deductionAfterCredit(nextCredit);
            settled = Math.abs(nextDeduction - deduction) < 1 && Math.abs(nextCredit - credit) < 1;
            credit = nextCredit;
            if (nextDeduction !== deduction) {
                deduction = nextDeduction;
                result = figureWith(deduction);
            }
        }
        if (settled)
            methodNote = 'the iterative calculation of Pub. 974';
        else {
            result = figureWith(simplifiedDeduction);
            deduction = simplifiedDeduction;
            methodNote = 'the simplified calculation of Pub. 974, because the iterative one does not settle on this return';
        }
    }
    result.marketplaceDeductionLimits = limits;
    (result.scheduleOneNotes ?? (result.scheduleOneNotes = [])).push(`Schedule 1 line 17: ${formatCurrencyExact(deduction)} is deducted for Marketplace premiums of ${formatCurrencyExact(marketplace.premiums)}, with a premium tax credit of ${formatCurrencyExact(creditFor(result))} for the same months (${methodNote}).`);
    return result;
}
/** The return with every rule that needs a finished figure, for one deduction for Marketplace premiums. */
function figureReturnOnce(state, optionsOfEveryRound) {
    let opts = optionsOfEveryRound;
    let result = computeReturn(state, opts);
    // Schedule F line 34 of a farm without material participation is its income less the loss Form 8582 allows, and Form
    // 8582 needs the rest of the return. The first figuring allows no loss (Form 8582 line 6 leaves passive amounts and the
    // self-employment tax deduction out, so the allowed loss does not depend on it); the second uses the allowed loss.
    // Form 4797 losses of a passive activity work the same way: the first figuring has them in full.
    const passiveFarms = (result.scheduleF || []).filter(f => f.isPassive);
    const partIX = result.form8582PartIX || {};
    const passiveForm4797LossNotAllowed = {};
    Object.keys(partIX).forEach(key => { if (partIX[key].form4797PartI > 0 || partIX[key].form4797PartII > 0)
        passiveForm4797LossNotAllowed[key] = { partI: partIX[key].form4797PartI, partII: partIX[key].form4797PartII }; });
    const farmHasPassiveLoss = passiveFarms.some(f => f.passiveNetLoss > 0 || f.priorYearUnallowedPassiveLoss > 0);
    if (result.form8582 && (farmHasPassiveLoss || Object.keys(passiveForm4797LossNotAllowed).length)) {
        const passiveFarmLossAllowed = {};
        passiveFarms.forEach(f => { passiveFarmLossAllowed[f.id] = r2Cents(f.passiveNetLoss + f.priorYearUnallowedPassiveLoss - (partIX[`farm:${f.id}`]?.schedule || 0)); });
        opts = { ...opts, passiveFarmLossAllowed, passiveForm4797LossNotAllowed };
        result = computeReturn(state, opts);
    }
    // Form 8815 line 9 is the AGI without the exclusion and the student loan interest deduction, plus the other exclusions.
    // It comes before Form 8839, because it adds back the adoption benefits that form excludes.
    const savingsBondFacts = state.otherIncome?.savingsBondFacts;
    if (hasSavingsBondFacts(savingsBondFacts)) {
        const form8815 = computeForm8815({
            year: state.year, filingStatus: state.filingStatus, facts: savingsBondFacts,
            modifiedAgi: r2Cents((result.additionalDeductionsCalc.partI?.['3'] ?? result.agiCalc.result) + (result.schedule1AdjustmentLines?.['21'] || 0) + (result.form8839?.partIII['30'] || 0)),
            taxableInterestBeforeExclusion: result.scheduleB?.line2 || 0,
        });
        opts = { ...opts, form8815 };
        result = computeReturn(state, opts);
    }
    // Form 8839 Part III: line 1f depends on the line 25 modified AGI, which is AGI figured with every benefit included.
    // The first figuring excludes the benefits in full; when its line 25 amount is over the phase-out start, the return
    // is figured again with that amount (it does not change between the two: what moves to line 1f leaves line 30).
    const f8839 = result.form8839;
    if (f8839 && f8839.partIII['30'] > 0 && f8839.partIII['25'] > FORM_8839_PHASEOUT_START[state.year]) {
        opts = { ...opts, adoptionBenefitsMagi: f8839.partIII['25'] };
        result = computeReturn(state, opts);
    }
    if (result.form2106?.needsAgiBeforePerformingArtistExpenses) {
        opts = { ...opts, agiBeforePerformingArtistExpenses: result.agiCalc.result };
        result = computeReturn(state, opts);
    }
    if (result.dependentsCalc.usesFilerAgi) {
        opts = { ...opts, filerAgi: result.agiCalc.result };
        result = computeReturn(state, opts);
    }
    // Pub. 915, Deduction exceeds $3,000: figure the tax both ways and keep the smaller; "If both methods produce the same
    // tax, deduct the repayment". The comparison is the refund or amount owed, so a refundable credit that moves with the
    // tax (the additional child tax credit) is counted too.
    const cor = result.claimOfRight;
    if (cor && cor.eligible && cor.priorYearTaxDecrease > 0) {
        const alt = computeReturn(state, { ...opts, claimOfRightCredit: true });
        const withDeduction = result.finalResultCalc.netDifference;
        const withCredit = alt.finalResultCalc.netDifference;
        const chosen = withCredit > withDeduction ? alt : result;
        if (chosen.claimOfRight)
            chosen.claimOfRight = { ...chosen.claimOfRight, netWithDeduction: withDeduction, netWithCredit: withCredit };
        return chosen;
    }
    return result;
}
function computeReturn(state, opts) {
    const year = state.year || 2024;
    const filingStatus = state.filingStatus || 'single';
    const effectiveStatus = normalizeFilingStatus(filingStatus);
    // Qualifying surviving spouse (QSS). effectiveStatus maps QSS to married_joint, which is right where the
    // law gives the joint figure to a surviving spouse: the rate schedules, standard deduction, capital-gain
    // breakpoints, AMT exemption and NIIT threshold. Where a form gives the joint figure only to "married
    // filing jointly", QSS takes the single figure: jointOnlyStatus. Read 2026-11-24 in the 2025 Form 1040
    // instructions (Social Security Benefits Worksheet lines 8 and 10; Schedule 1 line 11; EIC Table column
    // "Single, head of household, or qualifying surviving spouse"), the 2025 Schedule 8812 instructions
    // ("Married filing jointly $400,000; All other filing statuses $200,000"), the 2025 Form 8959
    // instructions (QSS $200,000), the 2025 Form 8863 instructions ($90,000 if single, HOH or QSS), 2026
    // Form 8880 and 2025 Schedule 1-A (joint amounts "if married filing jointly").
    const isJointReturn = filingStatus === 'married_joint';
    const jointOnlyStatus = filingStatus === 'qualifying_surviving_spouse' ? 'single' : effectiveStatus;
    const rules = TAX_CONSTANTS[year] || TAX_CONSTANTS[2024];
    // Dependents section and the tests for each credit (src/household.ts), and the filing-status tests.
    const dependentsCalc = determineDependents(state, year, filingStatus, opts.filerAgi);
    const filingStatusCheck = checkFilingStatus(state, year, filingStatus, dependentsCalc);
    const r2 = (n) => Math.round(n * 100) / 100;
    const w2List = state.w2s && state.w2s.length > 0
        ? state.w2s
        : [{ id: 0, employer: '', ein: '', box1: 0, box2: 0, box3: 0, box4: 0, box5: 0, box6: 0, states: [] }];
    // 1. Total W-2 Wages (Box 1) & FICA W-2 Totals
    const box1Values = w2List.map(w => Number(w.box1) || 0);
    const totalW2Wages = box1Values.reduce((sum, val) => sum + val, 0);
    const w2WageFieldIds = w2List.map((w, idx) => `w2-${w.id || idx}-box1`);
    const box3Values = w2List.map(w => Number(w.box3) || 0);
    const box4Values = w2List.map(w => Number(w.box4) || 0);
    const box5Values = w2List.map(w => Number(w.box5) || 0);
    const box6Values = w2List.map(w => Number(w.box6) || 0);
    const totalSSWages = box3Values.reduce((s, v) => s + v, 0);
    const totalSSTax = box4Values.reduce((s, v) => s + v, 0);
    const totalMedWages = box5Values.reduce((s, v) => s + v, 0);
    const totalMedTax = box6Values.reduce((s, v) => s + v, 0);
    const totalFicaWithheld = totalSSTax + totalMedTax;
    const w2WagesCalc = {
        result: totalW2Wages,
        sourceFields: w2WageFieldIds,
        generalFormula: w2List.length === 1 ? 'Total Wages = W-2 Box 1' : 'Total Wages = ∑(W-2 Box 1)',
        pluggedFormula: w2List.length === 1
            ? `Total Wages = ${formatCurrency(box1Values[0])}`
            : `Total Wages = ${box1Values.map(v => formatCurrency(v)).join(' + ')} = ${formatCurrency(totalW2Wages)}`
    };
    // State & Local Tax Summary (Boxes 15-20 across all W-2s) - Computed early for SALT deduction
    const stateLines = w2List.flatMap(w => (w.states || []).map((s) => ({ ...s, w2Id: w.id })));
    const totalStateWages = stateLines.reduce((sum, s) => sum + (Number(s.stateWages) || 0), 0);
    const totalStateTaxWithheld = stateLines.reduce((sum, s) => sum + (Number(s.stateTaxWithheld) || 0), 0);
    const totalLocalTaxWithheld = stateLines.reduce((sum, s) => sum + (Number(s.localTaxWithheld) || 0), 0);
    // WP-P1: state payroll contributions (W-2 box 14, or box 19 named in box 20), per person, with the excess across
    // employers and the part that is state income tax on Schedule A line 5a (src/state-rules/payroll-contributions.ts).
    const payrollContributions = computePayrollContributions(year, state.w2s || [], state.residentState || '');
    const stateMap = new Map();
    stateLines.forEach(s => {
        const st = (s.state || 'OTHER').toUpperCase().trim();
        if (!stateMap.has(st)) {
            stateMap.set(st, { state: st, stateWages: 0, stateTaxWithheld: 0, localTaxWithheld: 0, sourceFieldIds: [] });
        }
        const item = stateMap.get(st);
        item.stateWages += Number(s.stateWages) || 0;
        item.stateTaxWithheld += Number(s.stateTaxWithheld) || 0;
        item.localTaxWithheld += Number(s.localTaxWithheld) || 0;
        item.sourceFieldIds.push(`w2-${s.w2Id}-state-${s.id}-box17`);
    });
    const byState = Array.from(stateMap.values());
    const stateWithheldValues = stateLines.map(s => ({
        state: (s.state || 'State').toUpperCase(),
        amount: Number(s.stateTaxWithheld) || 0
    })).filter(x => x.amount > 0);
    const stateTaxCalc = {
        result: totalStateTaxWithheld,
        totalStateWages,
        totalStateWithheld: totalStateTaxWithheld,
        totalLocalWithheld: totalLocalTaxWithheld,
        byState,
        sourceFields: stateLines.map(s => `w2-${s.w2Id}-state-${s.id}-box17`),
        generalFormula: 'Total State Withholding = ∑(W-2 Box 17)',
        pluggedFormula: stateWithheldValues.length > 0
            ? `Total State Tax = ${stateWithheldValues.map(v => `${v.state}: ${formatCurrencyExact(v.amount)}`).join(' + ')} = ${formatCurrencyExact(totalStateTaxWithheld)}`
            : 'Total State Tax = $0'
    };
    // Capital Gains / Losses (Schedule D / Line 7 + 28% Collectibles & 25% Unrecaptured Sec. 1250 Gain)
    // Form 1099-DIV box 2a capital gain distributions are long-term (Schedule D line 13, or Form 1040 line 7 directly,
    // which gives the same tax); boxes 2b and 2d are their 25% and 28% parts.
    const divForms = (state.otherIncome?.sources || []).filter(s => s.type === '1099-DIV').map(dividendFromForm);
    // Form 8814 (WP-F8): each child's interest and dividends the parents elect to report; line 10 is a capital gain
    // distribution on Schedule D line 13, line 9 qualified dividends on lines 3a and 3b, line 12 on Schedule 1 line 8z and
    // line 15 a tax added to line 16 (box 1).
    const form8814Rows = state.dependents?.form8814Children || [];
    const form8814 = form8814Rows.length > 0 ? computeForm8814(year, form8814Rows) : undefined;
    const capitalGainDistributions = Math.round((divForms.reduce((t, d) => t + d.capitalGainDistributions, 0) + (form8814?.capitalGainDistributions || 0)) * 100) / 100;
    // Form 8949 and Schedule D (src/income-docs.ts): each 1099-B / 1099-DA sale in its box, the carryovers on lines 6 and
    // 14, the 28% Rate Gain and Unrecaptured Section 1250 Gain Worksheets for lines 18 and 19.
    // Form 4797 (src/form4797.ts, WP-F8): the net section 1231 gain on Schedule D line 11, the rest on Schedule 1 line 4.
    // Form 4684 (src/form4684.ts): Section A gains to Schedule D lines 4 and 11, Section B to Form 4797.
    // Homes used for business (src/homes-used-for-business.ts): their improvements are assets with the home's percentage.
    const homesUsedForBusiness = homesUsedForBusinessOf(state.otherIncome, rowOfTheBusiness => (filingStatus === 'married_joint' && rowOfTheBusiness.owner === 'spouse' ? 'spouse' : 'taxpayer'), year);
    const { assetRowsForForm4562: depreciableAssets, lastDayByAsset, notesOnImprovements } = assetsWithHomeImprovements((state.otherIncome?.depreciableAssets || []).map(depreciableAssetWithItsOwnFacts), homesUsedForBusiness, (state.otherIncome?.scheduleCBusinesses || []).map(rowOfTheBusiness => rowOfTheBusiness.id), year);
    const shortTaxYear = shortTaxYearEntered(state.otherIncome?.form4562Facts, year);
    // One history of every asset for Forms 4562, 4684 and 4797 (src/depreciable-asset-history.ts).
    const { assetEventsOfYear, casualtyPropertyRows: casualtyProperties, notesOnDamagedAssets } = figureAssetEventsOfYear(year, state.otherIncome?.casualtyProperties || [], state.otherIncome?.form4797Sales || [], depreciableAssets, shortTaxYear);
    Object.keys(lastDayByAsset).forEach(idOfImprovement => { var _a; (_a = assetEventsOfYear.dateDisposedByAsset)[idOfImprovement] ?? (_a[idOfImprovement] = lastDayByAsset[idOfImprovement]); });
    const form4684 = casualtyProperties.length ? computeForm4684(year, casualtyProperties) : undefined;
    const form4797Sales = state.otherIncome?.form4797Sales || [];
    const form4797 = form4797Sales.length || form4684?.toForm4797 || hasForm4797Facts(state.otherIncome?.form4797Facts) ? computeForm4797({
        casualties: form4684?.toForm4797,
        year: year, sales: form4797Sales, facts: state.otherIncome?.form4797Facts, assets: depreciableAssets, assetEventsOfYear,
        passiveLossNotAllowed: opts.passiveForm4797LossNotAllowed,
    }) : undefined;
    const scheduleD = computeScheduleD({
        year,
        form4797LongTermGain: form4797?.longTermCapitalGain,
        casualtyShortTermGain: form4684?.shortTermGain,
        casualtyLongTermGain: form4684?.longTermGain,
        unrecaptured1250WorksheetLines1To9: form4797?.unrecaptured1250Worksheet,
        sales: state.otherIncome?.capitalSales || [],
        gainsFromOtherForms: state.otherIncome?.capitalGainsFromOtherForms,
        partnershipInterestUnrecaptured1250Gain: state.otherIncome?.partnershipInterestUnrecaptured1250Gain,
        legacy: state.otherIncome?.capitalGains,
        capitalGainDistributions,
        distributionUnrecaptured1250: divForms.reduce((t, d) => t + d.unrecaptured1250, 0) + (form8814?.unrecaptured1250 || 0),
        distributionCollectibles: divForms.reduce((t, d) => t + d.collectibles, 0) + (form8814?.collectibles || 0),
    });
    const stGain = scheduleD.lines['7']; // Schedule D line 7 (carryover included)
    const ltGain = scheduleD.lines['15']; // Schedule D line 15
    const collectiblesGain = scheduleD.lines['18'];
    const unrecaptured1250Gain = scheduleD.lines['19'];
    const netGainLoss = scheduleD.lines['16'];
    const maxLoss = effectiveStatus === 'married_separate' ? -1500 : -3000;
    const allowableCapitalNet = opts.withoutNetCapitalLossDeduction ? Math.max(0, netGainLoss) + opts.withoutNetCapitalLossDeduction.section1202Exclusion
        : netGainLoss < 0 ? Math.max(maxLoss, netGainLoss) : netGainLoss;
    // Schedule D line 21: a net loss is limited to $3,000 ($1,500 married filing separately).
    if (netGainLoss < 0)
        scheduleD.lines['21'] = allowableCapitalNet;
    const capitalGainsCalc = {
        result: allowableCapitalNet,
        netTotal: netGainLoss,
        allowableLoss: allowableCapitalNet,
        sourceFields: ['input-capital-gains-st', 'input-capital-gains-lt'],
        generalFormula: 'Net Capital Gain/Loss = Short-Term + Long-Term (Losses capped at -$3,000/yr)',
        pluggedFormula: netGainLoss < 0
            ? `Net = ${formatCurrency(stGain)} + ${formatCurrency(ltGain)} = ${formatCurrency(netGainLoss)} ➔ Capped at ${formatCurrency(allowableCapitalNet)}`
            : `Net = ${formatCurrency(stGain)} + ${formatCurrency(ltGain)} = ${formatCurrency(allowableCapitalNet)}`
    };
    // Schedule C Business Expenses
    const scheduleCExpenses = Math.max(0, Number(state.otherIncome?.scheduleCExpenses) || 0);
    // Additional Incomes (1099-NEC, 1099-K, Schedule F, 1099-DIV, 1099-INT, 1099-MISC, 1099-R, SSA-1099, Schedule K-1, 1099-G, W-2G)
    const interestIncome = Number(state.otherIncome?.interest) || 0;
    // Schedule 1 lines 2a and 2b: with agreement rows, only alimony under an agreement entered into before 2019 and not
    // changed to exclude it (src/schedule1-other-lines.ts); returns saved before the rows keep the one typed amount.
    const scheduleOneNotes = [];
    const countsOnThisReturn = (row) => isJointReturn || row.owner !== 'spouse';
    const alimonyReceivedRows = state.otherIncome?.alimonyReceivedAgreements?.filter(countsOnThisReturn);
    const alimonyReceivedResult = alimonyReceivedRows ? alimonyUnderAgreements(alimonyReceivedRows, false) : undefined;
    if (alimonyReceivedResult)
        scheduleOneNotes.push(...alimonyReceivedResult.notes);
    const alimonyReceived = alimonyReceivedResult ? alimonyReceivedResult.amount : Math.max(0, Number(state.otherIncome?.alimonyReceived) || 0);
    const alimonyReceivedBySpouse = alimonyUnderAgreements((alimonyReceivedRows || []).filter(row => row.owner === 'spouse'), false).amount;
    const feieLimit = rules.foreignEarnedIncomeExclusion;
    const foreignEarnedExclusion = Math.min(feieLimit, Math.max(0, Number(state.otherIncome?.foreignEarnedIncomeExclusion) || 0));
    // Form 1040 line 1c / Form 4137 line 4, for each person. Form 4137 (2024, 2025 and 2026), "Allocated tips": line 1c
    // "should include any allocated tips shown on your Form(s) W-2, box 8, unless you have adequate records to show that
    // your unreported tips are less than the amount in box 8." Without that, each person's unreported tips are at least
    // the box 8 total of that person's Forms W-2; with it, the amounts entered are used.
    const allocatedTipsBy = { taxpayer: 0, spouse: 0 };
    w2List.forEach(w => { allocatedTipsBy[isJointReturn && w.owner === 'spouse' ? 'spouse' : 'taxpayer'] += Math.max(0, Number(w.box8) || 0); });
    const tipsRecordsShowLess = !!state.otherIncome?.allocatedTipsRecordsShowLess;
    // Form 4137 line 1 rows (columns (c) and (d)), lines 2-4, and the line 5 and line 10 amounts, for each person with
    // rows; a person without rows keeps the typed line 4 amount.
    const tipEmployerRows = (state.otherIncome?.tipEmployers || []).filter(row => isJointReturn || row.owner !== 'spouse');
    const tipRowOwner = (row) => (isJointReturn && row.owner === 'spouse' ? 'spouse' : 'taxpayer');
    const form4137RowTotals = (who) => {
        const rows = tipEmployerRows.filter(row => tipRowOwner(row) === who);
        const sum = (key) => r2(rows.reduce((t, row) => t + Math.max(0, Number(row[key]) || 0), 0));
        return { hasRows: rows.length > 0, line2: sum('tipsReceived'), line3: sum('tipsReportedToEmployer'), line5: sum('tipsUnderTwentyDollarsInMonth'), medicareOnlyTips: sum('medicareOnlyGovernmentTips') };
    };
    const form4137RowsBy = { taxpayer: form4137RowTotals('taxpayer'), spouse: form4137RowTotals('spouse') };
    const typedUnreportedTipsBy = {
        taxpayer: form4137RowsBy.taxpayer.hasRows ? r2(Math.max(0, form4137RowsBy.taxpayer.line2 - form4137RowsBy.taxpayer.line3))
            : Math.max(0, Number(state.otherIncome?.unreportedTips) || 0),
        spouse: !isJointReturn ? 0 : form4137RowsBy.spouse.hasRows ? r2(Math.max(0, form4137RowsBy.spouse.line2 - form4137RowsBy.spouse.line3))
            : Math.max(0, Number(state.otherIncome?.unreportedTipsSpouse) || 0),
    };
    const unreportedTipsBy = {
        taxpayer: r2(tipsRecordsShowLess ? typedUnreportedTipsBy.taxpayer : Math.max(typedUnreportedTipsBy.taxpayer, allocatedTipsBy.taxpayer)),
        spouse: r2(tipsRecordsShowLess ? typedUnreportedTipsBy.spouse : Math.max(typedUnreportedTipsBy.spouse, allocatedTipsBy.spouse)),
    };
    const unreportedTips = r2(unreportedTipsBy.taxpayer + unreportedTipsBy.spouse);
    const extraSources = state.otherIncome?.sources || [];
    let nonSsaExtraSourcesTotal = form4797 ? form4797.scheduleOneLine4 : 0;
    let qualifiedDividendsTotal = 0;
    let net1099InterestTotal = 0;
    let taxExemptInterestTotal = 0;
    let total1099Dividends = 0;
    let netScheduleCProfit = 0;
    let k1IncomeTotal = 0;
    let ssaGrossTotal = 0;
    let gamblingWinningsTotal = 0;
    let retirement1099RTotal = 0;
    const correctiveDistributionSources = [];
    let earlyDist1099RTotal = 0;
    let extra1099WithheldTotal = 0;
    let line25cSourceWithheld = 0;
    // Where each source goes on the return (Schedule 1 lines 3, 6, 7 and 8z).
    let scheduleFProfit = 0;
    let unemployment1099G = 0;
    let otherSourcesIncome = 0;
    // 1099-INT box 2 (Schedule 1 line 18), box 6 / 1099-DIV box 7 (foreign tax), box 9 / 1099-DIV box 13 (Form 6251 2g).
    let form1099EarlyWithdrawalPenalty = 0;
    let form1099ForeignTax = 0;
    // Form 1116 (src/form1116.ts): the foreign income and tax of each 1099-INT, 1099-DIV and K-1 with foreign tax, and the
    // gross amounts of business forms and K-1s for line 3e (gross income from all sources).
    const foreignIncomeItems = [];
    let k1ForeignTaxTotal = 0;
    let businessFormGrossForForm1116 = 0;
    let k1PositiveIncomeForForm1116 = 0;
    let privateActivityBondInterest = 0;
    let section199aDividendsTotal = 0;
    // Schedule K-1: passive income or loss (EIC investment income) and box 14 code A self-employment earnings.
    let k1PassiveNet = 0;
    let k1SeEarnings = 0;
    // Form 1099-R (src/income-docs.ts): each form's line (IRA 4a/4b or pension 5a/5b), taxable amount and 10% tax.
    const retirementDistributions = [];
    const qcdUsed = { taxpayer: 0, spouse: 0 };
    const publicSafetyOfficerExcluded = { taxpayer: 0, spouse: 0 };
    // Whose document each item is. Only a joint return has two people; on any other return everything is the taxpayer's.
    const ownerOf = (x) => (isJointReturn && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
    // W-2 boxes 7, 10, 12, 13 and 14 (src/income-docs.ts). Statutory employee wages (box 13) leave line 1a for Schedule C
    // line 1; they are not self-employment income.
    const w2Summary = summarizeW2s(w2List, ownerOf);
    const statutoryWagesTotal = Math.round((w2Summary.statutoryWages.taxpayer + w2Summary.statutoryWages.spouse) * 100) / 100;
    const seProfitBy = { taxpayer: 0, spouse: 0 };
    // Schedule SE line 1a (Schedule F), the net profit of businesses exempt from self-employment tax (taken off line 2),
    // and gross nonfarm income for the Part II nonfarm optional method (Schedule C line 7, unlinked form amounts).
    const seFarmProfitBy = { taxpayer: 0, spouse: 0 };
    const seExemptProfitBy = { taxpayer: 0, spouse: 0 };
    const seExemptReasonsBy = { taxpayer: [], spouse: [] };
    const seGrossNonfarmBy = { taxpayer: 0, spouse: 0 };
    let remainingSchedCExpenses = scheduleCExpenses;
    // Schedule C businesses (src/income-docs.ts). A 1099-NEC or 1099-K linked to one is that business's line 1 income;
    // forms not linked to a business keep the older rule: the one Business Expenses amount is taken from them in entry
    // order and no form goes below zero.
    const businesses = state.otherIncome?.scheduleCBusinesses || [];
    const businessIds = new Set(businesses.map(b => Number(b.id)));
    const linkedReceipts = new Map();
    // Net of each 1099-NEC / 1099-K not linked to a business, after the pooled expenses (Schedule 1-A tips limit).
    const unlinkedFormNet = new Map();
    // Net of each Schedule F entry after the pooled expenses (Schedule 1-A tips limit).
    const scheduleFNetBySource = new Map();
    // 1099-NEC box 3: excess golden parachute payments; the 20% excise tax goes on Schedule 2 (line 17k; 13k in 2026).
    let necGoldenParachute = 0;
    // Form 1099-MISC box 15: income under a nonqualified deferred compensation plan that fails section 409A.
    let miscNonqualifiedDeferredCompensation = 0;
    // Form 1099-G box 2, and recoveries of other itemized deductions (Form 1098 box 4 refunds of interest are added later).
    const stateRefundsReceived = [];
    // Form 1098 box 4: refunds of mortgage interest deducted in an earlier year.
    // A loan can name the home or rental that secures it; one that is no longer entered leaves a loan for personal use.
    const rentalPropertyRows = state.otherIncome?.rentalProperties || [];
    const keysOfHomesAndRentals = [...homesUsedForBusiness.map(keyOfHomeActivity), ...rentalPropertyRows.map(keyOfRentalProperty)];
    const rentalsThatArePartOfHome = rentalPropertyRows.filter(rowOfTheRental => homeOfRental(rowOfTheRental, homesUsedForBusiness));
    const rentalsOfTheirOwn = rentalPropertyRows.filter(rowOfTheRental => !rentalsThatArePartOfHome.includes(rowOfTheRental));
    // A loan on a rental that is a part of a home is a loan on that home.
    const propertyOfLoan = (keyOfPropertyEntered) => rentalsThatArePartOfHome.find(rowOfTheRental => keyOfRentalProperty(rowOfTheRental) === keyOfPropertyEntered)?.homeThisRentalIsPartOf || (keysOfHomesAndRentals.includes(keyOfPropertyEntered) ? keyOfPropertyEntered : '');
    const loansOnHomesEntered = (state.itemizedDeductions?.form1098s || []).map(oneLoanOnHome => (oneLoanOnHome.propertySecuringLoan ? { ...oneLoanOnHome, propertySecuringLoan: propertyOfLoan(oneLoanOnHome.propertySecuringLoan) } : oneLoanOnHome));
    const form1098 = form1098Totals(loansOnHomesEntered);
    const otherRecoveryAmounts = form1098.refunds;
    // Forms 1099-K (2024, 2025 and 2026 instructions, Schedule 1 "Form(s) 1099-K"): payments "included in error (for
    // example, money for gifts or reimbursements) or for personal items that you sold at a loss" go in the entry space at
    // the top of Schedule 1, not in income; "The remaining amounts ... should be reported elsewhere on your return
    // depending on the nature of the transactions" (a personal item sold at a gain: Form 8949). Both parts are left out of
    // Schedule C; the rest of box 1a is business income as before.
    let form1099KNotIncomeTotal = 0;
    // Schedule F by line (src/schedule-f.ts, WP-F8): when a farm row holds anything, the typed 'Schedule F' amounts are not
    // used. The farms are figured below, after Form 4562.
    const farmRows = (state.otherIncome?.scheduleFFarms || []).filter(hasScheduleFFacts);
    const typedFarmTotal = r2(extraSources.filter(s => s.type === 'Schedule F').reduce((t, s) => t + (Number(s.amount) || 0), 0));
    if (typedFarmTotal !== 0) {
        scheduleOneNotes.push(farmRows.length
            ? `Schedule F: the ${formatCurrency(typedFarmTotal)} typed as one amount is ignored, because the farm is entered by line.`
            : 'Schedule F: farm profit is the amount typed (less any business expenses not linked to a business, and not below zero); enter the farm by line to have Schedule F figured, a loss included.');
    }
    extraSources.forEach(s => {
        let amt = Number(s.amount) || 0;
        if (s.type === 'Schedule F' && farmRows.length)
            amt = 0;
        if (s.type === '1099-K') {
            const part = form1099KBusinessPart(s);
            form1099KNotIncomeTotal = r2(form1099KNotIncomeTotal + part.notIncome);
            amt = part.business;
        }
        extra1099WithheldTotal += Math.max(0, Number(s.federalTaxWithheld) || 0);
        // Line 25c, not 25b: "Federal income tax withheld on your Form(s) W-2G" and "Federal income tax withheld that is
        // shown on a Schedule K-1".
        if (s.type === 'W-2G' || s.type === 'Schedule K-1')
            line25cSourceWithheld += Math.max(0, Number(s.federalTaxWithheld) || 0);
        if (s.type === '1099-NEC')
            necGoldenParachute += Math.max(0, Number(s.goldenParachutePayments) || 0);
        // Form 1099-MISC box 14 held the excess golden parachute payments until the 2024 revision (2024 Form 1040
        // instructions, line 17k: "the tax is 20% of the EPP shown in box 14"); box 15 is NQDC failing section 409A (17h).
        if (s.type === '1099-MISC') {
            if (year <= 2024)
                necGoldenParachute += Math.max(0, Number(s.goldenParachutePayments) || 0);
            miscNonqualifiedDeferredCompensation += Math.max(0, Number(s.nonqualifiedDeferredCompensation) || 0);
        }
        const linkedTo = s.businessId === undefined || s.businessId === '' ? NaN : Number(s.businessId);
        if ((s.type === '1099-NEC' || s.type === '1099-K') && businessIds.has(linkedTo)) {
            linkedReceipts.set(linkedTo, (linkedReceipts.get(linkedTo) || 0) + amt);
        }
        else if (s.type === '1099-NEC' || s.type === '1099-K' || s.type === 'Schedule F') {
            const expUsed = Math.min(Math.max(0, amt), remainingSchedCExpenses);
            remainingSchedCExpenses -= expUsed;
            amt = Math.max(0, amt - expUsed);
            businessFormGrossForForm1116 += Math.max(0, amt + expUsed);
            if (s.type !== 'Schedule F')
                unlinkedFormNet.set(s.id, amt);
            else
                scheduleFNetBySource.set(s.id, amt);
            netScheduleCProfit += amt;
            if (s.type === 'Schedule F') {
                scheduleFProfit += amt;
                seFarmProfitBy[ownerOf(s)] += amt;
            }
            else
                seGrossNonfarmBy[ownerOf(s)] += amt;
            seProfitBy[ownerOf(s)] += amt;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === '1099-INT') {
            // Schedule B line 1 (box 1 + box 3 + box 10) less the nominee, accrued interest and ABP subtractions; line 2a is
            // box 8 less box 13 (src/income-docs.ts).
            const f = interestFromForm(s);
            amt = f.taxable;
            net1099InterestTotal += amt;
            taxExemptInterestTotal += f.taxExempt;
            form1099EarlyWithdrawalPenalty += f.earlyWithdrawalPenalty;
            form1099ForeignTax += f.foreignTax;
            if (f.foreignTax > 0) {
                foreignIncomeItems.push({
                    category: 'passive', label: `1099-INT: ${s.payer || 'payer'}`, country: s.foreignCountry,
                    ordinaryGrossIncome: (Number(s.foreignSourceIncome) || 0) > 0 ? Math.max(0, Number(s.foreignSourceIncome) || 0) : f.taxable,
                    qualifiedDividends: 0, longTermCapitalGain: 0, shortTermCapitalGain: 0, definitelyRelatedExpenses: 0, foreignTaxPaid: f.foreignTax, excludedOnForm2555: 0,
                });
            }
            privateActivityBondInterest += f.privateActivityBond;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === '1099-DIV') {
            // Box 1a less any nominee part (line 3b), box 1b (line 3a), box 5, 7, 12 and 13 (src/income-docs.ts).
            const d = dividendFromForm(s);
            amt = d.ordinary;
            total1099Dividends += amt;
            qualifiedDividendsTotal += d.qualified;
            section199aDividendsTotal += d.section199a;
            form1099ForeignTax += d.foreignTax;
            if (d.foreignTax > 0) {
                // Without the foreign source amounts, the whole form is taken as foreign source; its qualified dividends are the
                // same share of the foreign part.
                const typedForeign = (Number(s.foreignSourceIncome) || 0) > 0;
                const foreignOrdinary = typedForeign ? Math.min(d.ordinary, Math.max(0, Number(s.foreignSourceIncome) || 0)) : d.ordinary;
                const foreignQualified = (Number(s.foreignSourceQualifiedDividends) || 0) > 0
                    ? Math.min(foreignOrdinary, Math.max(0, Number(s.foreignSourceQualifiedDividends) || 0))
                    : (d.ordinary > 0 ? r2(d.qualified * foreignOrdinary / d.ordinary) : 0);
                foreignIncomeItems.push({
                    category: 'passive', label: `1099-DIV: ${s.payer || 'payer'}`, country: s.foreignCountry,
                    ordinaryGrossIncome: r2(foreignOrdinary - foreignQualified), qualifiedDividends: foreignQualified,
                    longTermCapitalGain: Math.min(d.capitalGainDistributions, Math.max(0, Number(s.foreignSourceCapitalGainDistributions) || 0)), shortTermCapitalGain: 0,
                    definitelyRelatedExpenses: 0, foreignTaxPaid: d.foreignTax, excludedOnForm2555: 0,
                });
            }
            taxExemptInterestTotal += d.exemptInterest;
            privateActivityBondInterest += d.privateActivityBond;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === 'Schedule K-1') {
            k1IncomeTotal += amt;
            k1PositiveIncomeForForm1116 += Math.max(0, amt);
            if (s.k1Passive)
                k1PassiveNet += amt;
            // Foreign taxes on a K-1 (Schedule K-3 Part III): passive unless the K-1 says general.
            const k1ForeignTax = Math.max(0, Number(s.foreignTaxPaid) || 0);
            if (k1ForeignTax > 0) {
                k1ForeignTaxTotal += k1ForeignTax;
                const typedForeign = (Number(s.foreignSourceIncome) || 0) > 0;
                foreignIncomeItems.push({
                    category: s.foreignIncomeCategory === 'general' ? 'general' : 'passive', label: `Schedule K-1: ${s.payer || 'entity'}`, country: s.foreignCountry,
                    ordinaryGrossIncome: typedForeign ? Math.max(0, Number(s.foreignSourceIncome) || 0) : Math.max(0, amt),
                    qualifiedDividends: 0, longTermCapitalGain: 0, shortTermCapitalGain: 0, definitelyRelatedExpenses: 0, foreignTaxPaid: k1ForeignTax, excludedOnForm2555: 0,
                });
            }
            // Form 1065 K-1 box 14 code A goes on Schedule SE line 2 (Schedule SE instructions) for the K-1's owner.
            const seEarnings = Number(s.partnershipSeEarnings) || 0;
            k1SeEarnings += seEarnings;
            seProfitBy[ownerOf(s)] += seEarnings;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (isCorrectiveDistribution(s)) {
            // Line 1h, with the excess elective deferrals below.
            correctiveDistributionSources.push({ source: s, owner: ownerOf(s) });
        }
        else if (s.type === '1099-R') {
            const who = ownerOf(s);
            const ownerInfo = who === 'spouse' ? state.spouse : state.taxpayer;
            const ownerAge = ownerInfo?.dateOfBirth ? ageAtEndOfYear(ownerInfo.dateOfBirth, year) : null;
            // A QCD can be made only at age 70 1/2 or older: with a birth date, no QCD before the year the person turns 70.
            const qcdRoom = ownerAge !== null && ownerAge < 70 ? 0 : QCD_LIMIT[year] - qcdUsed[who];
            const r = retirementFromForm(s, year, who, qcdRoom, PUBLIC_SAFETY_OFFICER_EXCLUSION_LIMIT - publicSafetyOfficerExcluded[who]);
            qcdUsed[who] += r.qcd;
            publicSafetyOfficerExcluded[who] += r.publicSafetyOfficerExclusion || 0;
            retirementDistributions.push(r);
            amt = r.taxable;
            retirement1099RTotal += amt;
            earlyDist1099RTotal += r.additionalTax > 0 ? r.taxable : 0;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === 'W-2G') {
            gamblingWinningsTotal += Math.max(0, amt);
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === 'SSA-1099') {
            // Box 5 net benefits; a negative box 5 (repayments) offsets the other forms (Pub. 915).
            ssaGrossTotal += amt;
        }
        else {
            if (s.type === '1099-G') {
                unemployment1099G += amt;
                stateRefundsReceived.push({ refundedTaxYear: Number(s.refundTaxYear) || undefined, refundAmountOfYear: Math.max(0, Number(s.stateRefund) || 0), refundReceivedBy: ownerOf(s) });
            }
            else
                otherSourcesIncome += amt;
            nonSsaExtraSourcesTotal += amt;
        }
    });
    // Schedule 1 line 1 and the line 8z part of other recoveries: the State and Local Income Tax Refund Worksheet and Pub.
    // 525 Worksheet 2, once for each year that was refunded (src/itemized-deduction-recoveries.ts).
    const recoveries = itemizedDeductionRecoveries({
        returnYear: year,
        isJointReturn,
        stateIncomeTaxRefunds: stateRefundsReceived,
        otherRecoveriesOfLastYear: Math.max(0, Number(state.otherIncome?.otherItemizedRecoveries) || 0) + otherRecoveryAmounts,
        lastYearDeductions: state.otherIncome?.priorYearDeductions,
        earlierYearRecoveries: state.otherIncome?.earlierYearDeductionRecoveries,
        standardDeductionAmountsOf: refundedTaxYear => {
            const taxRulesOfYear = TAX_CONSTANTS[refundedTaxYear];
            if (!taxRulesOfYear)
                return standardDeductionOfYearBefore2024(refundedTaxYear);
            const { standardDeduction, additionalStdDeduction } = taxRulesOfYear;
            return { single: standardDeduction.single, joint: standardDeduction.married_joint, hoh: standardDeduction.head_of_household, boxMarried: additionalStdDeduction.married, boxUnmarried: additionalStdDeduction.unmarried };
        },
        figureTaxOfYear: (taxYearRefunded, filingStatusThen, incomeOfThatYear, useTaxRateSchedules) => {
            const coreFilingStatusThen = normalizeFilingStatus(filingStatusThen);
            const taxRulesOfYear = TAX_CONSTANTS[taxYearRefunded];
            const taxRatesOfYear = baseYearRateBands(taxYearRefunded, coreFilingStatusThen) || (taxRulesOfYear && { brackets: taxRulesOfYear.brackets[coreFilingStatusThen], ltcgBrackets: taxRulesOfYear.ltcgBrackets[coreFilingStatusThen] });
            const minimumTaxRules = taxRulesOfYear?.amt || minimumTaxRulesOfEarlierYear(taxYearRefunded);
            if (!taxRatesOfYear || !minimumTaxRules)
                return undefined;
            const regularTaxOfYear = computeLine16Tax({
                taxableIncome: incomeOfThatYear.taxableIncome, qualifiedDividends: incomeOfThatYear.qualifiedDividends,
                scheduleDLine15: incomeOfThatYear.netCapitalGain, scheduleDLine16: incomeOfThatYear.netCapitalGain,
                scheduleDLine18: incomeOfThatYear.rate28Gain, scheduleDLine19: incomeOfThatYear.unrecaptured1250Gain, ...taxRatesOfYear, useTaxRateSchedules,
            });
            return { regularTax: regularTaxOfYear, minimumTaxRules, minimumTaxStatus: coreFilingStatusThen, zeroRateTop: taxRatesOfYear.ltcgBrackets[0].max, fifteenRateTop: taxRatesOfYear.ltcgBrackets[1].max };
        },
    });
    scheduleOneNotes.push(...recoveries.notes);
    nonSsaExtraSourcesTotal += recoveries.scheduleLine1 + recoveries.scheduleLine8z;
    if (form8814) {
        total1099Dividends += form8814.qualifiedDividends;
        qualifiedDividendsTotal += form8814.qualifiedDividends;
        otherSourcesIncome += form8814.otherIncome;
        nonSsaExtraSourcesTotal += form8814.qualifiedDividends + form8814.otherIncome;
    }
    // Schedule 1 lines 8a-8z entered as amounts (8a, the net operating loss deduction, subtracted), Form 1040 lines 1b
    // and 1h, and the Medicaid waiver payments of each person: line 1d, and the nontaxable part on line 8s as a negative
    // amount (src/schedule1-other-lines.ts). Lines 1b, 1d and 1h are wages on line 1z.
    const scheduleOneItems = scheduleOneOtherIncome(state.otherIncome?.otherIncomeItems, isJointReturn);
    // Line 8b: the Forms W-2G and the winnings typed as on none of them. Both raise the limit on gambling losses.
    const winningsNotOnW2G = scheduleOneItems.byLine['8b'] || 0;
    if (winningsNotOnW2G > 0 && gamblingWinningsTotal > 0) {
        scheduleOneNotes.push(`Schedule 1 line 8b adds ${formatCurrency(gamblingWinningsTotal)} from your Forms W-2G and the ${formatCurrency(winningsNotOnW2G)} you typed as winnings on no Form W-2G. If the typed amount includes a Form W-2G, take that part out.`);
    }
    gamblingWinningsTotal += winningsNotOnW2G;
    // Form 8853 Part II line 8 and Section B line 12: taxable MSA distributions, added to Schedule 1 line 8e with any
    // typed line 8e item (Section C long-term care payments, line 26, have no computation).
    const form8853PartII = (state.adjustments?.msaDistributions || []).length > 0 ? computeForm8853PartII(state.adjustments?.msaDistributions, isJointReturn) : undefined;
    if (form8853PartII)
        scheduleOneNotes.push(...form8853PartII.notes);
    const form8853SectionC = (state.adjustments?.longTermCarePayments || []).length > 0 ? computeForm8853SectionC(year, state.adjustments?.longTermCarePayments) : undefined;
    if (form8853SectionC)
        scheduleOneNotes.push(...form8853SectionC.notes);
    // Schedule 1 line 8e: lines 8, 12 and 26.
    const form8853TaxableIncome = r2((form8853PartII ? form8853PartII.lines['8'] + form8853PartII.lines['12'] : 0) + (form8853SectionC?.taxable || 0));
    // Form 8889 Parts II and III for each account holder (src/form8889.ts): lines 16 and 20 go to Schedule 1 line 8f and
    // lines 17b and 21 to Schedule 2 lines 17c and 17d. With them, the typed line 8f items and the typed 17c and 17d
    // amounts of a return saved earlier are not used.
    const form8889Owners = isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const form8889PartsIIAndIII = [];
    form8889Owners.forEach(who => {
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        const part = computeForm8889PartsIIAndIII({
            year: year,
            owner: who,
            rows: (state.adjustments?.hsaDistributions || []).filter(r => (r.owner === 'spouse' ? 'spouse' : 'taxpayer') === who),
            account: (state.adjustments?.hsaAccounts || []).find(a => (a.owner === 'spouse' ? 'spouse' : 'taxpayer') === who),
            sixtyFiveBeforeYear: reached65(info, year - 1) === true,
            age55LastYear: (ageAtEndOfYear(info.dateOfBirth, year - 1) ?? 0) >= 55,
            married: filingStatus === 'married_joint' || filingStatus === 'married_separate',
        });
        if (part)
            form8889PartsIIAndIII.push(part);
    });
    const hsaFormIncome = r2(form8889PartsIIAndIII.reduce((t, f) => t + f.income, 0));
    const typedLine8f = scheduleOneItems.byLine['8f'] || 0;
    if (form8889PartsIIAndIII.length > 0 && typedLine8f !== 0) {
        scheduleOneNotes.push(`Schedule 1 line 8f: the ${formatCurrency(typedLine8f)} typed as a line 8f item is not used; Form 8889 lines 16 and 20 give ${formatCurrency(hsaFormIncome)}.`);
    }
    form8889PartsIIAndIII.forEach(f => scheduleOneNotes.push(...f.notes));
    const line8fReplacement = form8889PartsIIAndIII.length > 0 ? r2(hsaFormIncome - typedLine8f) : 0;
    const wageLines = wageLineTotals(state.otherIncome?.wageLineItems, isJointReturn);
    // Form 1040 line 1h: each person's excess elective deferral and excess Trump account contributions of the employer, from
    // W-2 box 12 (src/excess-elective-deferrals.ts). A typed line 1h item of the first kind, already in wageLines, replaces
    // the figured excess deferral of its person.
    const excessDeferrals = excessElectiveDeferrals(year, (isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer']).map(who => {
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        return {
            who,
            age: ageAtEndOfYear(info.dateOfBirth, year),
            box12: w2List.filter(w => ownerOf(w) === who).flatMap(w => w2Box12Entries(w)),
            facts: info.electiveDeferralFacts,
            typedExcess: wageLines.typedExcessDeferralsBy[who],
        };
    }));
    excessDeferrals.results.forEach(r => {
        const notInWageLinesYet = r.line1h - (wageLines.typedExcessDeferralsBy[r.who] ?? 0);
        wageLines.line1h = r2(wageLines.line1h + notInWageLinesYet);
        wageLines.by[r.who] = r2(wageLines.by[r.who] + notInWageLinesYet);
    });
    scheduleOneNotes.push(...excessDeferrals.notes);
    // Form 1099-R codes 8 and P from an employer plan (src/corrective-distributions.ts): line 1h, less the excess that is
    // there already; a loss on one is a negative amount on Schedule 1 line 8z.
    const excessDeferralOnLine1h = { taxpayer: 0, spouse: 0 };
    excessDeferrals.results.forEach(r => { excessDeferralOnLine1h[r.who] = r.excessDeferralOnLine1h; });
    const corrective = figureCorrectiveDistributions({ sources: correctiveDistributionSources, excessDeferralOnLine1h });
    corrective.distributions.forEach(d => {
        wageLines.line1h = r2(wageLines.line1h + d.line1h);
        wageLines.by[d.owner] = r2(wageLines.by[d.owner] + d.line1h);
    });
    scheduleOneNotes.push(...corrective.notes);
    const lossOnCorrectiveDistributions = r2(corrective.distributions.reduce((t, d) => t + d.loss, 0));
    nonSsaExtraSourcesTotal -= lossOnCorrectiveDistributions;
    const medicaidWaiver = medicaidWaiverLines(isJointReturn
        ? [{ who: 'taxpayer', info: state.taxpayer }, { who: 'spouse', info: state.spouse }]
        : [{ who: 'taxpayer', info: state.taxpayer }]);
    // Lines 8t and 8u amounts that a W-2 also has in box 1 leave line 1a (they are counted once, on Schedule 1).
    // Form 1040 line 1f: Form 8839 line 31, the employer-provided adoption benefits (W-2 box 12 code T) not excluded in
    // Part III. With no adopted child entered, nothing is excluded and all of box 12 code T is taxable.
    // With one child and no line 22 amount typed, line 22 is the W-2 box 12 code T total.
    const adoptionChildrenTyped = state.dependents?.adoptionChildren || [];
    const adoptionChildren = adoptionChildrenTyped.length === 1 && !(Number(adoptionChildrenTyped[0].employerBenefits) > 0)
        ? [{ ...adoptionChildrenTyped[0], employerBenefits: w2Summary.adoptionBenefits }] : adoptionChildrenTyped;
    const form8839Params = { maxPerChild: rules.adoptionCreditMax, refundableMaxPerChild: rules.adoptionCreditRefundableMax, phaseoutStart: FORM_8839_PHASEOUT_START[year] };
    const adoptionSeparateReturnRule = effectiveStatus !== 'married_separate' ? 'not_separate'
        : (state.household?.livedApartFromSpouseLast6Months && paidOverHalfHomeCost(state.household) ? 'treated_as_unmarried' : 'not_allowed');
    const adoptionPartIII = adoptionChildren && adoptionChildren.length
        ? form8839PartIII(adoptionChildren, year, form8839Params, opts.adoptionBenefitsMagi ?? 0, adoptionSeparateReturnRule) : null;
    const line1fAdoptionBenefits = adoptionPartIII ? adoptionPartIII.taxableBenefitsOnLine1f : r2(w2Summary.adoptionBenefits);
    if (adoptionPartIII && Math.abs(adoptionPartIII.benefitsReceivedThisYear - w2Summary.adoptionBenefits) >= 0.01) {
        scheduleOneNotes.push(`Form 8839: this year's benefits on line 22 (${formatCurrencyExact(adoptionPartIII.benefitsReceivedThisYear)}) are not the W-2 box 12 code T total (${formatCurrencyExact(w2Summary.adoptionBenefits)}); check the benefits entered for each adopted child.`);
    }
    if (!adoptionPartIII && w2Summary.adoptionBenefits > 0) {
        scheduleOneNotes.push('Form 1040 line 1f: W-2 box 12 code T adoption benefits are taxable until the adopted child is entered on Form 8839 (Credits, adoption).');
    }
    // Form 1040 line 1g: Form 8919 line 6, wages from each firm that treated the person as an independent contractor
    // (column (f)), for each person.
    const form8919Firms = state.otherIncome?.uncollectedTaxWageFirms || [];
    const form8919WagesBy = { taxpayer: 0, spouse: 0 };
    form8919Firms.forEach(f => { form8919WagesBy[f.owner === 'spouse' && isJointReturn ? 'spouse' : 'taxpayer'] += Math.max(0, Number(f.wages) || 0); });
    const line1gForm8919Wages = r2(form8919WagesBy.taxpayer + form8919WagesBy.spouse);
    if (form8919Firms.some(f => f.received1099 && (Number(f.wages) || 0) > 0) && (state.otherIncome?.sources || []).some(s => s.type === '1099-NEC' || s.type === '1099-MISC')) {
        scheduleOneNotes.push('Form 8919: wages from a firm that also sent a Form 1099-NEC or 1099-MISC go on line 1g only; leave that form\'s amount out of the 1099 entries so it is not counted twice.');
    }
    // Form 3903 (2024, 2025 and 2026 forms and instructions). Line 2 includes car mileage at 21 cents a mile (2024, 2025)
    // or 20.5 cents (2026; 23.5 cents after June 30, 2026). Line 4 is the government's reimbursement not in W-2 box 1, W-2
    // box 12 code P. Line 5 (Schedule 1 line 14) is line 3 less line 4 only for a filer who checks the certification
    // box; when line 4 is more than line 3 the difference goes on Form 1040 line 1h.
    const movingForm = state.adjustments?.movingExpenseForm;
    const movingFormUsed = !!movingForm && (!!movingForm.certified || ['transportationAndStorage', 'travel', 'miles', 'milesAfterJune30'].some(k => (Number(movingForm[k]) || 0) > 0));
    let form3903;
    if (movingForm && movingFormUsed) {
        const mileRate = year >= 2026 ? 0.205 : 0.21;
        const M = {};
        M['1'] = Math.max(0, Number(movingForm.transportationAndStorage) || 0);
        M['2'] = r2(Math.max(0, Number(movingForm.travel) || 0) + Math.max(0, Number(movingForm.miles) || 0) * mileRate
            + (year >= 2026 ? Math.max(0, Number(movingForm.milesAfterJune30) || 0) * 0.235 : 0));
        M['3'] = r2(M['1'] + M['2']);
        M['4'] = r2(w2Summary.box12ByCode['P'] || 0);
        M['5'] = movingForm.certified && M['3'] > M['4'] ? r2(M['3'] - M['4']) : 0;
        M.reimbursementOverExpenses = M['4'] > M['3'] ? r2(M['4'] - M['3']) : 0;
        if (!movingForm.certified && M['3'] > 0)
            scheduleOneNotes.push('Form 3903: moving expenses are deductible only after you check the box certifying an Armed Forces permanent change of station move' + (year >= 2026 ? ' or an intelligence community relocation.' : '.'));
        form3903 = M;
    }
    const movingReimbursementLine1h = form3903 ? form3903.reimbursementOverExpenses : 0;
    // Form 4562 (src/form4562.ts) for the assets entered: its line 22 for each business, farm and rental property replaces the
    // depreciation typed there, and goes to line 4 of a Form 2106. The section 179 business income limit (line 11) is wages
    // plus the net income of every business actively conducted, figured with its other depreciation: Schedules C and F with
    // their Form 4797 gains and losses (ordinary and section 1231), and Schedules K-1 that aren't passive (Pub. 946).
    // Amortization (src/amortization.ts) goes to their other expenses.
    const amortizedCostRows = enteredAmortizedCosts(state.otherIncome?.amortizedCosts);
    const amortizationOfYear = amortizedCostRows.length === 0 ? undefined : computeAmortizationOfYear({ taxReturnYear: year, amortizedCostRows, isMarriedFilingSeparately: effectiveStatus === 'married_separate', shortTaxYear });
    if (amortizationOfYear)
        scheduleOneNotes.push(...amortizationOfYear.notesOnAmortization);
    const amortizationOfActivity = (keyOfActivity) => amortizationOfYear?.amortizationByActivity[keyOfActivity] || 0;
    const notesOnHomes = notesOnImprovements.map(textOfNote => ({ topicOfNote: 'homeUsedForBusiness', textOfNote }));
    // The deduction for each business's homes (src/businesses-in-homes.ts), and what the loans on homes and rentals allow.
    const isReturnItemizing = (opts.deductionToFigure || state.deductionMethod) === 'itemized';
    const homeDeductionLimits = opts.homeDeductionLimits || LIMITS_BEFORE_FIRST_ROUND;
    const interestOfLoansOn = (keyOfProperty) => r2(loansOnHomesEntered.filter(oneLoanOnHome => oneLoanOnHome.propertySecuringLoan === keyOfProperty).reduce((totalSoFar, oneLoanOnHome) => totalSoFar + Math.max(0, Number(oneLoanOnHome.mortgageInterest) || 0), 0));
    const rentedSecondHome = rentalThatIsSecondHome(rentalsOfTheirOwn, interestOfLoansOn);
    const rentalsNotQualifiedHomes = rentalsOfTheirOwn.filter(row => row !== rentedSecondHome).map(keyOfRentalProperty);
    const loansOfReturn = figureMortgageLoans(effectiveStatus === 'married_separate', loansOnHomesEntered, rentalsNotQualifiedHomes).loans;
    const businessRowsWithOwners = businesses.map(rowOfTheBusiness => ({ rowOfTheBusiness, ownerOfBusiness: (isJointReturn && rowOfTheBusiness.owner === 'spouse' ? 'spouse' : 'taxpayer') }));
    const propertyGainsByActivity = Object.fromEntries([...businesses.map(({ id: businessId }) => `business:${businessId}`), ...homesUsedForBusiness.map(keyOfHomeActivity)].map(keyOfActivity => {
        const saleOfBusiness = form4797?.activities[keyOfActivity];
        const casualtyOfBusiness = form4797?.casualtyActivities[keyOfActivity];
        const netGainsAndLosses = [saleOfBusiness?.partIBeforeLimit || 0, saleOfBusiness?.partIIBeforeLimit || 0, casualtyOfBusiness?.ordinary || 0, casualtyOfBusiness?.capital || 0];
        return [keyOfActivity, { gainsOfBusiness: r2(netGainsAndLosses.reduce((totalSoFar, netGainOrLoss) => totalSoFar + Math.max(0, netGainOrLoss), 0)), lossesOfBusiness: r2(netGainsAndLosses.reduce((totalSoFar, netGainOrLoss) => totalSoFar + Math.max(0, -netGainOrLoss), 0)) }];
    }));
    const figureScheduleCs = (statutoryWagesOf, depreciationOfTheActivity) => figureBusinessesInHomes({
        taxReturnYear: year, isMarriedFilingSeparately: effectiveStatus === 'married_separate', rowsOfTheBusinesses: businesses, rowsOfTheHomes: homesUsedForBusiness, propertyGainsByActivity, loansOfReturn, isReturnItemizing, limitsOfScheduleA: homeDeductionLimits,
        scheduleCsToLine29: businessRowsWithOwners.map(({ rowOfTheBusiness, ownerOfBusiness }) => computeScheduleCToLine29(rowOfTheBusiness, year, ownerOfBusiness, linkedReceipts.get(Number(rowOfTheBusiness.id)) || 0, statutoryWagesOf(rowOfTheBusiness, ownerOfBusiness), depreciationOfTheActivity(`business:${rowOfTheBusiness.id}`), amortizationOfActivity(`business:${rowOfTheBusiness.id}`))),
        depreciationOfHomeImprovements: keyOfHome => depreciationOfTheActivity(keyOfHome) || 0,
    });
    let form4562;
    const activityHasAssets = (keyOfActivity) => depreciableAssets.some(figuredAssetRow => figuredAssetRow.usedIn === keyOfActivity);
    const farmOwner = (farmOfTheReturn) => ownerOf(farmOfTheReturn);
    if (depreciableAssets.length) {
        const businessPropertyGain = (keyOfActivity) => {
            const salesGainOfActivity = form4797?.activities[keyOfActivity];
            const casualtyGainOfActivity = form4797?.casualtyActivities[keyOfActivity];
            return (salesGainOfActivity ? salesGainOfActivity.partIBeforeLimit + salesGainOfActivity.partIIBeforeLimit : 0) + (casualtyGainOfActivity ? casualtyGainOfActivity.ordinary + casualtyGainOfActivity.capital : 0);
        };
        const activelyManagedFarms = farmRows.filter(farmOfTheReturn => !farmOfTheReturn.didNotMateriallyParticipate);
        const businessIncomeAfterDepreciation = (depreciationBesidesSection179) => r2(totalW2Wages + figureScheduleCs(() => 0, keyOfActivity => depreciationBesidesSection179[keyOfActivity]).figuredScheduleCs
            .reduce((totalSoFarAdded, figuredScheduleC) => totalSoFarAdded + figuredScheduleC.netProfit + businessPropertyGain(`business:${figuredScheduleC.id}`), 0) + computeScheduleFs(activelyManagedFarms, { year, ownerOf: farmOwner, depreciationFromForm4562: idOfTheFarm => depreciationBesidesSection179[`farm:${idOfTheFarm}`], amortizationOfFarm: idOfTheFarm => amortizationOfActivity(`farm:${idOfTheFarm}`) })
            .reduce((totalSoFarAdded, farmOfTheReturn) => totalSoFarAdded + farmOfTheReturn.netProfit, 0) + activelyManagedFarms.reduce((totalSoFarAdded, farmOfTheReturn) => totalSoFarAdded + businessPropertyGain(`farm:${farmOfTheReturn.id}`), 0)
            + extraSources.filter(sourceOrSaleRow => sourceOrSaleRow.type === 'Schedule K-1' && !sourceOrSaleRow.k1Passive && !sourceOrSaleRow.k1NotTradeOrBusiness).reduce((totalSoFarAdded, sourceOrSaleRow) => totalSoFarAdded + (Number(sourceOrSaleRow.amount) || 0), 0));
        form4562 = computeForm4562({
            year, assets: depreciableAssets, section179Carryover: Number(state.otherIncome?.form4562Facts?.section179Carryover) || 0, marriedFilingSeparately: effectiveStatus === 'married_separate', assetEventsOfYear, businessIncomeAfterDepreciation,
        });
        scheduleOneNotes.push(...form4562.notes);
    }
    else if (Number(state.otherIncome?.form4562Facts?.section179Carryover) > 0) {
        scheduleOneNotes.push('Form 4562 line 10: enter an asset of the business the section 179 carryover belongs to; without one it is not deducted.');
    }
    /** Line 22 for an activity with assets, undefined for one without. */
    const depreciationOfActivity = (keyOfActivity) => (form4562 && activityHasAssets(keyOfActivity) ? (form4562.byActivity[keyOfActivity] || 0) : undefined);
    // Form 2106 (src/form2106.ts): Schedule 1 line 12 and Schedule A line 16; reimbursements over the expenses are income on
    // Form 1040 line 1a.
    const employeeBusinessExpenseForms = enteredEmployeeBusinessExpenses(state.adjustments?.employeeBusinessExpenseForms);
    // Without a category, Form 2106 deducts nothing, and neither do the assets used in that job.
    (form4562?.assets || []).filter(figuredAssetResult => figuredAssetResult.usedIn.startsWith('employee:') && figuredAssetResult.total > 0 && !employeeBusinessExpenseForms.some(form => figuredAssetResult.usedIn === `employee:${form.id}`)).forEach(figuredAssetResult => {
        scheduleOneNotes.push(`Form 2106: ${dollarsAndCents(figuredAssetResult.total)} of depreciation of ${figuredAssetResult.description} is not deducted, because the job it is used in has no category yet. Only some employees can deduct expenses: choose the category in the Employee Business Expenses panel.`);
    });
    const box12CodeLOf = (who) => r2(w2List.filter(w => ownerOf(w) === who).reduce((t, w) => t + w2Box12Entries(w).filter(box => box.code === 'L').reduce((sum, box) => sum + box.amount, 0), 0));
    const form2106 = employeeBusinessExpenseForms.length === 0 ? undefined : computeForm2106({
        year, forms: employeeBusinessExpenseForms, vehicles: state.adjustments?.employeeVehicles || [], isJointReturn,
        isMarriedFilingSeparately: filingStatus === 'married_separate', livedApartFromSpouseAllYear: !!state.household?.livedApartFromSpouseAllYear,
        agiBeforePerformingArtistExpenses: opts.agiBeforePerformingArtistExpenses,
        reimbursementsInBox12CodeL: { taxpayer: box12CodeLOf('taxpayer'), spouse: box12CodeLOf('spouse') },
        depreciationFromForm4562: idOfForm2106 => {
            const assetsOfTheJob = (form4562?.assets || []).filter(figuredAssetResult => figuredAssetResult.usedIn === `employee:${idOfForm2106}`);
            const isAssetVehicle = (idOfAsset) => depreciableAssets.some(depreciableAssetRow => depreciableAssetRow.id === idOfAsset && !!rulesOfPropertyKind(depreciableAssetRow).isVehicle);
            const totalOfAssets = (isCountingVehicles) => r2(assetsOfTheJob.filter(figuredAssetResult => isAssetVehicle(figuredAssetResult.id) === isCountingVehicles).reduce((totalSoFarAdded, figuredAssetResult) => totalSoFarAdded + figuredAssetResult.total, 0));
            return { ofVehicles: totalOfAssets(true), ofOtherAssets: totalOfAssets(false) };
        },
    });
    if (form2106)
        scheduleOneNotes.push(...form2106.notes);
    const employeeExpensesLine12 = form2106?.scheduleOneLine12 || 0;
    const excessReimbursementLine1a = form2106?.excessReimbursement || 0;
    const wageLinesTotal = r2(movingReimbursementLine1h + excessReimbursementLine1a + wageLines.line1b + wageLines.line1h + medicaidWaiver.line1d - scheduleOneItems.movedFromW2Box1 + line1fAdoptionBenefits + line1gForm8919Wages);
    nonSsaExtraSourcesTotal += scheduleOneItems.total + medicaidWaiver.line8s + form8853TaxableIncome + line8fReplacement;
    // Each Schedule C: net profit or loss to Schedule 1 line 3 and, except for a statutory employee, to the owner's
    // Schedule SE. A statutory employee business takes the owner's statutory W-2 wages as its line 1 (once per person);
    // those wages are already in the wage total, so only the difference is added.
    const statutoryInBusiness = { taxpayer: false, spouse: false };
    let statutoryScheduleCAdjustment = 0;
    const statutoryWagesOfBusiness = {};
    businessRowsWithOwners.forEach(({ rowOfTheBusiness, ownerOfBusiness }) => {
        statutoryWagesOfBusiness[rowOfTheBusiness.id] = rowOfTheBusiness.statutoryEmployee && !statutoryInBusiness[ownerOfBusiness] ? w2Summary.statutoryWages[ownerOfBusiness] : 0;
        if (rowOfTheBusiness.statutoryEmployee)
            statutoryInBusiness[ownerOfBusiness] = true;
    });
    const { figuredScheduleCs: scheduleC, figuredHomesOfPersons, stateAndLocalTaxLimitUsed: taxLimitUsedByHomes, propertiesWithBothUses, shareOfAreaInBusiness, notesOnHomes: notesOnBusinessesInHomes } = figureScheduleCs(rowOfTheBusiness => statutoryWagesOfBusiness[rowOfTheBusiness.id], depreciationOfActivity);
    notesOnHomes.push(...notesOnBusinessesInHomes);
    const addNoteOnRentals = (textOfNote) => { notesOnHomes.push({ topicOfNote: 'rentalProperty', textOfNote }); };
    scheduleC.forEach((c, indexOfBusiness) => {
        const b = businesses[indexOfBusiness];
        const { owner } = c;
        const wages = statutoryWagesOfBusiness[b.id];
        if (c.statutoryEmployee) {
            statutoryScheduleCAdjustment += c.netProfit - wages;
            nonSsaExtraSourcesTotal += c.netProfit - wages;
        }
        else {
            netScheduleCProfit += c.netProfit;
            seProfitBy[owner] += c.netProfit;
            if (b.selfEmploymentTaxExemption) {
                seExemptProfitBy[owner] += c.netProfit;
                seExemptReasonsBy[owner].push(b.selfEmploymentTaxExemption);
            }
            else
                seGrossNonfarmBy[owner] += c.lines['7'] || 0;
            nonSsaExtraSourcesTotal += c.netProfit;
        }
    });
    // Schedule F: line 34 to Schedule 1 line 6 and the owner's Schedule SE line 1a, line 9 to its Part II farm optional method.
    const scheduleF = computeScheduleFs(farmRows, {
        year, ownerOf: farmOwner, passiveLossAllowed: opts.passiveFarmLossAllowed,
        depreciationFromForm4562: idOfTheFarm => depreciationOfActivity(`farm:${idOfTheFarm}`), amortizationOfFarm: idOfTheFarm => amortizationOfActivity(`farm:${idOfTheFarm}`),
    });
    const grossFarmIncomeBy = { taxpayer: 0, spouse: 0 };
    scheduleF.forEach(f => {
        netScheduleCProfit += f.netProfit;
        scheduleFProfit += f.netProfit;
        seFarmProfitBy[f.owner] += f.netProfit;
        seProfitBy[f.owner] += f.netProfit;
        nonSsaExtraSourcesTotal += f.netProfit;
        grossFarmIncomeBy[f.owner] = r2(grossFarmIncomeBy[f.owner] + Math.max(0, f.lines['9']));
        businessFormGrossForForm1116 += Math.max(0, f.lines['9']);
        scheduleOneNotes.push(...f.notes);
    });
    // Tips on a 'Schedule F' form (Schedule 1-A line 5) are limited to the profit of its owner's farms.
    if (farmRows.length)
        extraSources.filter(s => s.type === 'Schedule F').forEach(s => { scheduleFNetBySource.set(s.id, r2(seFarmProfitBy[ownerOf(s)])); });
    // Form 1099-B / 1099-DA box 4 (backup withholding) on sales entered row by row: Form 1040 line 25b.
    (state.otherIncome?.capitalSales || []).forEach(sale => { extra1099WithheldTotal += Math.max(0, Number(sale.federalTaxWithheld) || 0); });
    // Per person on a joint return (Schedule SE is figured separately for each spouse with self-employment income,
    // and the social security wage base applies to each person's own wages).
    const personWages = (who, pick) => w2List.filter(w => ownerOf(w) === who).reduce((sum, w) => sum + (Number(pick(w)) || 0), 0);
    const ssWagesBy = { taxpayer: personWages('taxpayer', w => w.box3), spouse: personWages('spouse', w => w.box3) };
    // Schedule SE line 8a: "Total social security wages and tips (total of boxes 3 and 7 on Form(s) W-2)".
    const seLine8aBy = {
        taxpayer: ssWagesBy.taxpayer + w2Summary.socialSecurityTips.taxpayer,
        spouse: ssWagesBy.spouse + w2Summary.socialSecurityTips.spouse,
    };
    // Form 4137 line 8, Form 8919 line 8 and Schedule SE line 8a add railroad retirement (tier 1) compensation, "don't
    // include an amount greater than" the wage base (Form 8919 instructions, line 8): W-2 box 14 RRTA compensation.
    const rrtaTier1CompensationBy = {
        taxpayer: Math.min(rules.ssWageLimit, w2Summary.rrtaCompensationBy.taxpayer),
        spouse: Math.min(rules.ssWageLimit, w2Summary.rrtaCompensationBy.spouse),
    };
    // Form 4137 (Schedule 2 line 5), lines 5-13, one for each person with unreported tips (line 4 above). Line 5 is the
    // tips under $20 in a month ("These tips aren't subject to social security and Medicare tax"), line 6 = 4 - 5. Line 8
    // is the person's W-2 boxes 3 and 7; line 10 the smaller of line 6 or the wage base left (line 9), where tips for
    // government work subject only to the 1.45% Medicare tax are left out of line 6 "only for the purpose of comparing
    // lines 6 and 9" (2024 and 2025 instructions, line 10).
    const form4137By = { taxpayer: {}, spouse: {} };
    ['taxpayer', 'spouse'].forEach(who => {
        const f = form4137By[who];
        if (!(unreportedTipsBy[who] > 0))
            return;
        const rows = form4137RowsBy[who];
        if (rows.hasRows) {
            f['2'] = rows.line2;
            f['3'] = rows.line3;
        }
        f['4'] = unreportedTipsBy[who];
        f['5'] = Math.min(f['4'], rows.line5);
        f['6'] = r2(f['4'] - f['5']);
        f['7'] = rules.ssWageLimit;
        f['8'] = r2(seLine8aBy[who] + rrtaTier1CompensationBy[who]);
        f['9'] = r2(Math.max(0, f['7'] - f['8']));
        f['10'] = Math.min(r2(Math.max(0, f['6'] - rows.medicareOnlyTips)), f['9']);
        f['11'] = r2(f['10'] * 0.062);
        f['12'] = r2(f['6'] * 0.0145);
        f['13'] = r2(f['11'] + f['12']);
    });
    const form4137 = form4137By.taxpayer;
    const unreportedTipsFicaTax = r2((form4137By.taxpayer['13'] || 0) + (form4137By.spouse['13'] || 0));
    // Form 8919 lines 6-13 (2024, 2025 and 2026 forms), one for each person with line 1g wages. Line 7 is the wage base
    // ($168,600 / $176,100 / $184,500); line 8 is W-2 boxes 3 and 7 plus Form 4137 line 10 (RRTA compensation is not
    // split by person and is left out); line 13 goes on Schedule 2 line 6.
    const form8919By = { taxpayer: {}, spouse: {} };
    ['taxpayer', 'spouse'].forEach(who => {
        const f = form8919By[who];
        if (!(form8919WagesBy[who] > 0))
            return;
        f['6'] = r2(form8919WagesBy[who]);
        f['7'] = rules.ssWageLimit;
        f['8'] = r2(seLine8aBy[who] + rrtaTier1CompensationBy[who] + (form4137By[who]['10'] || 0));
        f['9'] = r2(Math.max(0, f['7'] - f['8']));
        f['10'] = Math.min(f['6'], f['9']);
        f['11'] = r2(f['10'] * 0.062);
        f['12'] = r2(f['6'] * 0.0145);
        f['13'] = r2(f['11'] + f['12']);
    });
    const uncollectedWagesFicaTax = r2((form8919By.taxpayer['13'] || 0) + (form8919By.spouse['13'] || 0));
    // Schedule SE, one for each person with self-employment income (src/schedule-se.ts): lines 1a (Schedule F) and 2
    // (Schedule C, unlinked forms, K-1 box 14 code A, less the businesses marked exempt), line 1b, Part II optional
    // methods, line 5a church employee income, line 8a W-2 boxes 3 and 7 plus tier 1 RRTA compensation, 8b Form 4137 line
    // 10, 8c Form 8919 line 10; Form 4029 and the Schedule 2 line 4 boxes.
    let selfEmploymentTax = 0;
    let halfSelfEmploymentTaxDeduction = 0;
    let seTaxableEarnings = 0;
    let seSSPortion = 0;
    let seMedPortion = 0;
    const seTaxBy = { taxpayer: 0, spouse: 0 };
    const scheduleSE = {};
    const scheduleSEBy = {};
    ['taxpayer', 'spouse'].forEach(who => {
        if (who === 'spouse' && !isJointReturn)
            return;
        const typedFacts = (who === 'spouse' ? state.spouse : state.taxpayer)?.selfEmploymentTaxFacts || {};
        // Part II gross farm income: Schedule F line 9 of the person's farms plus the partnerships' part (K-1 box 14 code B); with
        // no farm entered, the typed amount.
        const ownsFarm = scheduleF.some(f => f.owner === who);
        const facts = { ...typedFacts, grossFarmIncome: r2((ownsFarm ? grossFarmIncomeBy[who] : Math.max(0, Number(typedFacts.grossFarmIncome) || 0)) + Math.max(0, Number(typedFacts.partnershipGrossFarmIncome) || 0)) };
        if (ownsFarm && typedFacts.useFarmOptionalMethod && (Number(typedFacts.grossFarmIncome) || 0) > 0) {
            scheduleOneNotes.push(`Schedule SE Part II: the gross farm income typed (${formatCurrency(Number(typedFacts.grossFarmIncome))}) is ignored; Schedule F line 9 is ${formatCurrency(grossFarmIncomeBy[who])}.`);
        }
        const hasFacts = (Number(facts.churchEmployeeIncome) || 0) > 0 || (Number(facts.ministerialEarnings) || 0) > 0 || (Number(facts.chapterElevenBankruptcyNetProfit) || 0) !== 0 || !!facts.useFarmOptionalMethod || !!facts.useNonfarmOptionalMethod;
        if (r2(seProfitBy[who]) === 0 && !hasFacts)
            return;
        const se = computeScheduleSEPerson({
            year,
            farmProfit: r2(seFarmProfitBy[who]),
            nonfarmProfit: r2(seProfitBy[who] - seFarmProfitBy[who] - seExemptProfitBy[who]),
            exemptProfit: r2(seExemptProfitBy[who]),
            exemptReasons: seExemptReasonsBy[who],
            grossNonfarmIncome: r2(seGrossNonfarmBy[who]),
            facts,
            ssWageLimit: rules.ssWageLimit,
            line8a: seLine8aBy[who] + rrtaTier1CompensationBy[who],
            line8b: form4137By[who]['10'] || 0,
            line8c: form8919By[who]['10'] || 0,
        });
        scheduleSEBy[who] = se;
        scheduleSE[who] = se.lines;
        se.notes.forEach(n => scheduleOneNotes.push(n));
        if (!(se.netEarnings > 0))
            return;
        seTaxableEarnings += se.netEarnings;
        seSSPortion += se.lines['10'];
        seMedPortion += se.lines['11'];
        seTaxBy[who] = se.tax;
    });
    seTaxableEarnings = r2(seTaxableEarnings);
    if (seTaxableEarnings > 0) {
        selfEmploymentTax = Math.round((seSSPortion + seMedPortion) * 100) / 100;
        halfSelfEmploymentTaxDeduction = Math.round(selfEmploymentTax * 0.50 * 100) / 100;
    }
    // Form 2441 Part III: dependent care benefits in W-2 box 10. Line 26 (taxable benefits) is Form 1040 line 1e, and
    // line 31 replaces the expense limit on Form 2441 line 3. Earned income (lines 18 and 19) is each person's wages
    // plus net self-employment earnings less half their SE tax, figured without line 1e itself. On a joint return a
    // spouse who can't care for themselves is treated as earning $250 a month ($500 with two or more qualifying
    // persons) for all 12 months. A separate filer who did not live apart from the spouse for the last 6 months must use
    // the spouse's earned income on line 19, which is not an input: the taxpayer's own is used.
    const dcBenefitsTotal = w2Summary.dependentCareBenefits.taxpayer + w2Summary.dependentCareBenefits.spouse;
    const careQualifying = dependentsCalc.careQualifyingPersons;
    // Earned income for Form 2441 lines 4-5 and 18-19 (the line 18 rule is "the same way as ... lines 4 and 5", without
    // the box 10 benefits): Form 1040 line 1z (W-2 box 1, the taxpayer's Form 4137 tips, less the Form 2555 exclusion),
    // Schedule SE line 3 less the line 15 deduction, and nontaxable combat pay (W-2 box 12 code Q; the election can only
    // raise the credit or exclusion). A person who was a full-time student or could not care for themselves is treated
    // as earning $250 a month ($500 with two or more qualifying persons) for those months (all 12 for a spouse marked
    // unable to care for themselves unless months are entered); without monthly figures the larger of the deemed total or
    // actual earnings is used. "If, in the same month, both you and your spouse were either students or disabled, only
    // one of you can be treated as having earned income in that month": the months that must overlap (both counts less
    // 12) go to whichever spouse gives the larger smaller-of-the-two.
    // Schedule SE amounts count in place of the wages they repeat (src/earned-income-from-self-employment.ts, WP-F8).
    const earnedFromSelfEmploymentBy = ['taxpayer', 'spouse'].reduce((out, who) => {
        out[who] = earnedIncomeFromSelfEmployment({
            scheduleSE: scheduleSEBy[who], facts: (who === 'spouse' ? state.spouse : state.taxpayer)?.selfEmploymentTaxFacts || {},
            farmProfit: r2(seFarmProfitBy[who]), nonfarmProfit: r2(seProfitBy[who] - seFarmProfitBy[who] - seExemptProfitBy[who]),
            wages: personWages(who, w => w.box1), personName: who === 'spouse' ? 'your spouse' : 'you',
        });
        return out;
    }, {});
    const careActual = (who) => personWages(who, w => w.box1) + wageLines.by[who] + medicaidWaiver.line1dBy[who]
        + unreportedTipsBy[who] + form8919WagesBy[who] - (who === 'taxpayer' ? foreignEarnedExclusion : 0) + w2Summary.combatPay[who] + earnedFromSelfEmploymentBy[who].addedToWages;
    const careMonthsOf = (who) => {
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        const entered = Math.max(0, Math.min(12, Math.floor(Number(info.monthsStudentOrDisabled) || 0)));
        return entered > 0 ? entered : (info.incapableOfSelfCare ? 12 : 0);
    };
    const deemedPerMonth = careQualifying >= 2 ? 500 : 250;
    // src/form2441-deemed-earned-income.ts: exact month by month when the calendar months and the earnings in each are
    // entered (WP-F7), otherwise from the count of months as before.
    const careDeemed = figureDeemedEarnedIncome({
        joint: isJointReturn,
        deemedPerMonth,
        actualBy: { taxpayer: careActual('taxpayer'), spouse: isJointReturn ? careActual('spouse') : 0 },
        monthsBy: {
            taxpayer: studentOrDisabledMonths(state.taxpayer, careMonthsOf('taxpayer')),
            spouse: studentOrDisabledMonths(state.spouse, careMonthsOf('spouse')),
        },
    });
    const careEarned = (who, extra) => careDeemed.earnedIncome(who, careActual(who) + extra);
    // Married filing separately: treated as unmarried for Form 2441 if you lived apart the last 6 months, your home was the
    // qualifying person's main home for over half the year and you paid over half the cost of keeping it up. Otherwise
    // line 19 is the spouse's earned income and the line 21 exclusion is halved (IRC 129(a)(2)).
    const careTreatedUnmarried = effectiveStatus === 'married_separate' && !!state.household?.livedApartFromSpouseLast6Months
        && !!paidOverHalfHomeCost(state.household) && careQualifying > 0;
    const mfsNotUnmarried = effectiveStatus === 'married_separate' && !careTreatedUnmarried;
    const careBenefitFacts = state.dependents?.dependentCareBenefitFacts || {};
    const form2441PartIII = dcBenefitsTotal > 0 || (Number(careBenefitFacts.ownBusinessBenefits) || 0) > 0 || (Number(careBenefitFacts.gracePeriodBenefitsUsed) || 0) > 0
        ? computeForm2441PartIII({
            year,
            benefits: dcBenefitsTotal,
            ownBusinessBenefits: careBenefitFacts.ownBusinessBenefits,
            gracePeriodBenefitsUsed: careBenefitFacts.gracePeriodBenefitsUsed,
            forfeitedOrCarriedForward: careBenefitFacts.forfeitedOrCarriedForward,
            planMaximumExclusion: careBenefitFacts.planMaximumExclusion,
            expensesIncurred: Math.max(0, Number(state.dependents?.childCareExpenses) || 0),
            earnedIncomeYou: careEarned('taxpayer', 0),
            earnedIncomeLine19: isJointReturn ? careEarned('spouse', 0)
                : (mfsNotUnmarried ? Math.max(0, Number(state.household?.spouseEarnedIncome) || 0) : careEarned('taxpayer', 0)),
            mfsSpouseLine19: mfsNotUnmarried,
            qualifyingPersons: careQualifying,
        })
        : undefined;
    const taxableDependentCareBenefits = form2441PartIII ? form2441PartIII.taxableBenefits : 0;
    // Wages for the income totals: every W-2 box 1 (statutory employee wages included; they are on Schedule C line 1
    // instead of line 1a) plus Form 1040 lines 1b, 1d, 1e and 1h.
    const wageIncome = Math.round((totalW2Wages + taxableDependentCareBenefits + wageLinesTotal) * 100) / 100;
    // Above-the-Line Adjustments (Schedule 1 Part II)
    // Schedule 1 line 13: Form 8889 Part I for each account holder (src/adjustments.ts). Returns saved before the
    // per-person accounts hold one contribution amount: the taxpayer's, with family coverage all year.
    const legacyHsa = Math.max(0, Number(state.adjustments?.hsa) || 0);
    const hsaAccounts = state.adjustments?.hsaAccounts
        || (legacyHsa > 0 ? [{ id: 0, owner: 'taxpayer', contributions: legacyHsa }] : []);
    const hsaRoles = isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const hasFamilyHsa = (who) => hsaAccounts.some(a => {
        if (ownerOf(a) !== who)
            return false;
        const m = hsaMonths(a);
        return m.family > 0 || m.december === 'family';
    });
    const bothFamilyHsa = isJointReturn && hasFamilyHsa('taxpayer') && hasFamilyHsa('spouse');
    const hsaForms = [];
    hsaRoles.forEach(who => {
        const account = hsaAccounts.find(a => ownerOf(a) === who);
        if (!account)
            return;
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        hsaForms.push(computeForm8889PartI(year, {
            account,
            owner: who,
            age55: (ageAtEndOfYear(info.dateOfBirth, year) ?? 0) >= 55,
            married: filingStatus === 'married_joint' || filingStatus === 'married_separate',
            dependent: !!info.canBeClaimedAsDependent,
            employerW2: w2Summary.employerHsa[who],
            defaultFamilyShare: bothFamilyHsa ? 0.5 : 1,
        }));
    });
    const hsaDeduction = Math.round(hsaForms.reduce((t, f) => t + f.deduction, 0) * 100) / 100;
    // Schedule 1 line 11: "up to $300 [2026: $350] of qualified expenses"; on a joint return with two eligible educators
    // the maximum is $600 [$700], but "neither spouse can deduct more than $300 [$350] of their qualified expenses". With
    // amounts for each educator each is limited; a return with one combined amount keeps the older limit (twice the cap
    // on a joint return).
    const educatorByPerson = state.adjustments?.educatorExpensesByPerson;
    const educatorLimited = (v) => Math.min(rules.educatorExpenseMax, Math.max(0, Number(v) || 0));
    const maxEducator = (isJointReturn ? 2 : 1) * rules.educatorExpenseMax;
    const educatorExpensesBy = educatorByPerson
        ? { taxpayer: educatorLimited(educatorByPerson.taxpayer), spouse: isJointReturn ? educatorLimited(educatorByPerson.spouse) : 0 } : undefined;
    const educatorExpenses = educatorExpensesBy
        ? r2(educatorExpensesBy.taxpayer + educatorExpensesBy.spouse)
        : Math.min(maxEducator, Math.max(0, Number(state.adjustments?.educatorExpenses) || 0));
    // Each source of a person's self-employment income, for the plans (line 16) and the health insurance (line 17) that belong
    // to one business. What no form is linked to is one more source.
    const selfEmploymentSourcesOf = (planOwnerRole) => {
        const farms = scheduleF.filter(f => f.owner === planOwnerRole).map(f => ({ key: `farm:${f.id}`, netProfit: f.netProfit, gross: Math.max(0, f.lines['9']) }));
        const nonfarm = [
            ...scheduleC.filter(c => c.owner === planOwnerRole && !c.statutoryEmployee).map(c => ({ key: `business:${c.id}`, netProfit: c.netProfit })),
            ...extraSources.filter(s => s.type === 'Schedule K-1' && ownerOf(s) === planOwnerRole && (Number(s.partnershipSeEarnings) || 0) !== 0).map(s => ({ key: `k1:${s.id}`, netProfit: Number(s.partnershipSeEarnings) || 0 })),
        ];
        const linkedNetProfit = [...farms, ...nonfarm].reduce((profitSoFar, selfEmploymentIncomeSource) => profitSoFar + selfEmploymentIncomeSource.netProfit, 0);
        nonfarm.push({ key: `unlinked:${planOwnerRole}`, netProfit: r2(seProfitBy[planOwnerRole] - linkedNetProfit) });
        return { farms, nonfarm };
    };
    // Schedule 1 line 16 (src/adjustments.ts): all of a person's self-employed plans with Pub. 560's limits, from the net profit
    // and line 15 deduction of the business that has the plan (line 15 is shared by net profit).
    const sePlanRows = state.adjustments?.seRetirementPlans;
    const seRetirementPlans = [];
    const seRetirementBy = { taxpayer: 0, spouse: 0 };
    (isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer']).forEach(planOwnerRole => {
        const { farms, nonfarm } = selfEmploymentSourcesOf(planOwnerRole);
        const sourcesWithProfit = [...farms, ...nonfarm].filter(selfEmploymentIncomeSource => selfEmploymentIncomeSource.netProfit > 0);
        const profitOfAllSources = sourcesWithProfit.reduce((profitSoFar, selfEmploymentIncomeSource) => profitSoFar + selfEmploymentIncomeSource.netProfit, 0);
        const ownPlanRows = (sePlanRows || []).filter(planRow => {
            const ownerOfBusiness = ['taxpayer', 'spouse'].find(person => planRow.businessKeyOfPlan && [...selfEmploymentSourcesOf(person).farms, ...selfEmploymentSourcesOf(person).nonfarm].some(selfEmploymentIncomeSource => selfEmploymentIncomeSource.key === planRow.businessKeyOfPlan));
            return (ownerOfBusiness || ownerOf(planRow)) === planOwnerRole;
        });
        if (!ownPlanRows.length)
            return;
        const w2Deferrals = w2List.filter(w => ownerOf(w) === planOwnerRole).reduce((t, w) => t + w2Box12Entries(w).filter(e => ['D', 'E', 'F', 'S', 'AA', 'BB'].includes(e.code)).reduce((a, e) => a + e.amount, 0), 0);
        const plansOfPerson = computeSelfEmployedRetirementPlans(year, ownPlanRows, planOwnerRole, {
            incomeSources: [...farms, ...nonfarm].map(selfEmploymentIncomeSource => ({ key: selfEmploymentIncomeSource.key, netProfit: selfEmploymentIncomeSource.netProfit, selfEmploymentTaxDeduction: selfEmploymentIncomeSource.netProfit > 0 ? seTaxBy[planOwnerRole] / 2 * selfEmploymentIncomeSource.netProfit / profitOfAllSources : 0 })),
            netProfit: seProfitBy[planOwnerRole],
            selfEmploymentTaxDeduction: seTaxBy[planOwnerRole] / 2,
            age: ageAtEndOfYear(((planOwnerRole === 'spouse' ? state.spouse : state.taxpayer) || {}).dateOfBirth, year),
            w2ElectiveDeferrals: w2Deferrals,
        });
        seRetirementPlans.push(...plansOfPerson.results);
        scheduleOneNotes.push(...plansOfPerson.notes);
        plansOfPerson.results.forEach(planResult => { seRetirementBy[planOwnerRole] += planResult.deduction; });
    });
    if (!sePlanRows) {
        // A return saved before the plan rows holds one amount, with no plan type to give a limit. No plan allows more than the net
        // earnings from self-employment (Pub. 560 chapter 4, Self-employed individual), so that is its limit.
        const typedPlanDeduction = Math.max(0, Number(state.adjustments?.seRetirement) || 0);
        const netEarningsOf = (planOwnerRole) => Math.max(0, r2(seProfitBy[planOwnerRole] - seTaxBy[planOwnerRole] / 2));
        seRetirementBy.taxpayer = Math.min(typedPlanDeduction, netEarningsOf('taxpayer'));
        if (isJointReturn)
            seRetirementBy.spouse = r2(Math.min(typedPlanDeduction - seRetirementBy.taxpayer, netEarningsOf('spouse')));
        const typedPlanDeductionNotAllowed = r2(typedPlanDeduction - seRetirementBy.taxpayer - seRetirementBy.spouse);
        if (typedPlanDeductionNotAllowed > 0)
            scheduleOneNotes.push(`Schedule 1 line 16: ${formatCurrencyExact(typedPlanDeductionNotAllowed)} of the plan deduction typed is more than the net earnings from self-employment and is not deducted.`);
        else if (typedPlanDeduction > 0)
            scheduleOneNotes.push('Schedule 1 line 16: the plan deduction is one typed amount, limited only by the net earnings from self-employment. Add the plan to apply its own limits.');
    }
    const seRetirement = Math.round((seRetirementBy.taxpayer + seRetirementBy.spouse) * 100) / 100;
    // Schedule 1 line 17, Self-Employed Health Insurance Deduction Worksheet (2024, 2025 and 2026 instructions): line 1
    // the premiums paid for coverage established under the business, not counting months eligible for an employer's
    // subsidized plan (entered); line 2 "your net profit ... from the business under which the insurance plan is
    // established, minus any deductions on Schedule 1, lines 15 and 16" (for a more-than-2% S corporation shareholder,
    // the Medicare wages from that corporation); line 3 the smaller. The owner's net profit is Schedule SE line 3 for
    // that person. With a plan row entered, Form 7206 (src/form7206.ts) takes the worksheet's place.
    const seHealthOwner = isJointReturn && state.adjustments?.seHealthInsuranceOwner === 'spouse' ? 'spouse' : 'taxpayer';
    const seHealthLine1 = r2(Math.max(0, Number(state.adjustments?.seHealthInsurance) || 0));
    const seHealthSCorpWages = Math.max(0, Number(state.adjustments?.seHealthInsuranceSCorpMedicareWages) || 0);
    const seHealthLine2 = r2(Math.max(0, seHealthSCorpWages > 0 ? seHealthSCorpWages
        : seProfitBy[seHealthOwner] - seTaxBy[seHealthOwner] / 2 - seRetirementBy[seHealthOwner]));
    const selfEmployedHealthPlans = enteredSelfEmployedHealthPlans(state.adjustments?.selfEmployedHealthPlans, isJointReturn);
    let form7206;
    if (selfEmployedHealthPlans.length > 0) {
        const sources = [];
        ['taxpayer', 'spouse'].filter(who => isJointReturn || who === 'taxpayer').forEach(who => {
            const { farms, nonfarm } = selfEmploymentSourcesOf(who);
            // "If you used either optional method ... enter the amount attributable to that business from Schedule SE, line 4b."
            const optionalFarm = scheduleSEBy[who]?.lines['15'] || 0;
            const optionalNonfarm = scheduleSEBy[who]?.lines['17'] || 0;
            const farmGross = farms.reduce((t, f) => t + f.gross, 0);
            const nonfarmProfit = nonfarm.reduce((t, s) => t + Math.max(0, s.netProfit), 0);
            farms.forEach(f => sources.push({ key: f.key, owner: who, netProfit: optionalFarm > 0 ? r2(optionalFarm * (farmGross > 0 ? f.gross / farmGross : 1 / farms.length)) : f.netProfit }));
            nonfarm.forEach((s, i) => sources.push({ key: s.key, owner: who, netProfit: optionalNonfarm > 0 ? r2(optionalNonfarm * (nonfarmProfit > 0 ? Math.max(0, s.netProfit) / nonfarmProfit : i === 0 ? 1 : 0)) : s.netProfit }));
        });
        form7206 = computeForm7206({
            year: year, isJointReturn, plans: selfEmployedHealthPlans, longTermCareInsured: state.adjustments?.longTermCareInsured || [],
            ageOf: person => ageAtEndOfYear((person === 'spouse' ? state.spouse : state.taxpayer)?.dateOfBirth, year),
            sources, deductiblePartOfSelfEmploymentTax: halfSelfEmploymentTaxDeduction, retirementPlanDeductionBy: seRetirementBy,
            marketplaceDeduction: opts.marketplaceHealthDeduction || 0,
        });
        scheduleOneNotes.push(...form7206.notes);
        if (seHealthLine1 > 0)
            scheduleOneNotes.push(`Schedule 1 line 17: the premiums typed (${formatCurrencyExact(seHealthLine1)}) are ignored, because Form 7206 is figured from the plans entered.`);
    }
    const seHealthInsurance = form7206 ? form7206.deduction : r2(Math.min(seHealthLine1, seHealthLine2));
    /** The deduction that belongs to one business (Schedule 1-A tips and qualified business income). */
    const seHealthOfBusiness = (who, shareOfOwnerProfit, businessKey) => (form7206
        ? form7206.forms.filter(f => f.businessKey === businessKey).reduce((t, f) => t + f.deduction, 0)
        : (who === seHealthOwner ? seHealthInsurance : 0) * shareOfOwnerProfit);
    const selfEmployedHealthInsuranceWorksheet = form7206 ? undefined : { owner: seHealthOwner, line1: seHealthLine1, line2: seHealthLine2, line3: seHealthInsurance,
        line2BeforeSelfEmploymentTax: r2(Math.max(0, seHealthSCorpWages > 0 ? seHealthSCorpWages : seProfitBy[seHealthOwner] - seRetirementBy[seHealthOwner])) };
    // Schedule 1 line 23: Form 8853 Part I (src/form8853.ts). Line 4 left blank is the person's W-2 box 1 wages plus the
    // business's net profit less half the self-employment tax.
    const archerAccounts = (state.adjustments?.archerMsaAccounts || []).filter(a => isJointReturn || a.owner !== 'spouse');
    let form8853PartI;
    let archerMsaDeduction = 0;
    if (archerAccounts.length) {
        const codeRBy = { taxpayer: 0, spouse: 0 };
        w2List.forEach(w => w2Box12Entries(w).forEach(({ code, amount }) => { if (code === 'R')
            codeRBy[ownerOf(w)] += amount; }));
        const compensationOf = (who) => personWages(who, w => w.box1) + Math.max(0, seProfitBy[who] - seTaxBy[who] / 2);
        const archer = computeArcherMsaDeduction({
            year, accounts: archerAccounts, marriedFilingSeparately: filingStatus === 'married_separate',
            dependentBy: { taxpayer: !!state.taxpayer?.canBeClaimedAsDependent, spouse: !!state.spouse?.canBeClaimedAsDependent },
            employerContributionsBy: codeRBy,
            compensationBy: { taxpayer: compensationOf('taxpayer'), spouse: compensationOf('spouse') },
        });
        form8853PartI = archer.parts;
        archerMsaDeduction = archer.deduction;
        archer.parts.forEach(p => scheduleOneNotes.push(...p.notes));
    }
    // Schedule 1 lines 19a-19c: the same pre-2019 rule as line 2a.
    const alimonyPaidRows = state.adjustments?.alimonyPaidAgreements?.filter(countsOnThisReturn);
    const alimonyPaidResult = alimonyPaidRows ? alimonyUnderAgreements(alimonyPaidRows, true) : undefined;
    if (alimonyPaidResult)
        scheduleOneNotes.push(...alimonyPaidResult.notes);
    const alimonyPaid = alimonyPaidResult ? alimonyPaidResult.amount : Math.max(0, Number(state.adjustments?.alimonyPaid) || 0);
    const militaryMoving = form3903 ? form3903['5'] : Math.max(0, Number(state.adjustments?.militaryMoving) || 0);
    // Schedule 1 line 18: the typed amount plus box 2 of every Form 1099-INT.
    const earlyWithdrawalPenalty = Math.round((Math.max(0, Number(state.adjustments?.earlyWithdrawalPenalty) || 0) + form1099EarlyWithdrawalPenalty) * 100) / 100;
    // Schedule 1 line 24a: jury duty pay given to the employer. With the line 8 items entered, it is limited to the jury
    // duty pay on line 8h ("Enter any jury duty pay and see the instructions for line 24a"); returns saved before the line
    // 8 items keep the typed amount (their jury pay was typed into the 1099-MISC panel).
    const juryDutyPayTyped = Math.max(0, Number(state.adjustments?.juryDutyPay) || 0);
    const juryDutyPay = state.otherIncome?.otherIncomeItems ? Math.min(juryDutyPayTyped, scheduleOneItems.byLine['8h'] || 0) : juryDutyPayTyped;
    if (juryDutyPay < juryDutyPayTyped)
        scheduleOneNotes.push('Schedule 1 line 24a is limited to the jury duty pay entered on line 8h.');
    // Lines 24b and 24d-24k (24h and 24i limited to the income from the action or award). Line 24z: "Leave line 24z
    // blank" (2024, 2025 and 2026 draft instructions).
    const otherAdjustmentLines = scheduleOneOtherAdjustments(state.adjustments?.otherAdjustmentItems?.filter(countsOnThisReturn));
    const reforestationDeductionOfTimber = amortizationOfActivity('timber');
    if (reforestationDeductionOfTimber > 0) {
        if (otherAdjustmentLines['24d'] > 0)
            scheduleOneNotes.push(`Schedule 1 line 24d: the amount typed (${dollarsAndCents(otherAdjustmentLines['24d'])}) is ignored; the reforestation costs entered under Depreciation and Amortization give ${dollarsAndCents(reforestationDeductionOfTimber)}.`);
        otherAdjustmentLines['24d'] = reforestationDeductionOfTimber;
    }
    const otherAdjustmentsTyped = r2(Object.values(otherAdjustmentLines).reduce((t, v) => t + v, 0));
    // Schedule 1 lines 11-19a, 23 and 25: every adjustment except the IRA deduction (line 20) and student loan interest
    // (line 21), whose modified AGI limits are figured from total income less these. Line 24c (the Olympic medal
    // exclusion) is added below, once AGI with the medals can be figured.
    const adjustmentsBeforeIraWithoutOlympicExclusion = Math.round((hsaDeduction + educatorExpenses + seRetirement + seHealthInsurance + alimonyPaid + militaryMoving + employeeExpensesLine12 + archerMsaDeduction + earlyWithdrawalPenalty + juryDutyPay + otherAdjustmentsTyped + halfSelfEmploymentTaxDeduction) * 100) / 100;
    // Schedule E Rental Real Estate (Schedule 1, Line 5 & Form 8582 Passive Activity Loss Rules)
    let rentalGross = Math.max(0, Number(state.otherIncome?.scheduleERental?.grossRents) || 0);
    let rentalExpenses = Math.max(0, Number(state.otherIncome?.scheduleERental?.expenses) || 0);
    let rentalDepreciation = Math.max(0, Number(state.otherIncome?.scheduleERental?.depreciation) || 0);
    let rentalPropertyState = (state.otherIncome?.scheduleERental?.propertyState || '').toUpperCase().trim();
    const hasScheduleEInput = rentalGross > 0 || rentalExpenses > 0 || rentalDepreciation > 0;
    let rentalNetBeforePal = rentalGross - rentalExpenses - rentalDepreciation;
    // Schedule E Part I by property (src/schedule-e-rental-properties.ts) and Form 8582 (src/form8582.ts), WP-F8: used when
    // a property row is entered, or a K-1 passive activity has a loss or an unallowed loss from earlier years. Otherwise
    // the typed amounts above are figured as before.
    const k1PassiveSources = extraSources.filter(s => s.type === 'Schedule K-1' && s.k1Passive);
    const passiveFarmsForForm8582 = scheduleF.filter(f => f.isPassive);
    const form4797Activity = (key) => form4797?.activities[key];
    // With the casualties of Form 4684 Section B, which are not passive items.
    const form4797OrdinaryAndCapital = (key) => {
        const sale = form4797?.activities[key];
        const casualty = form4797?.casualtyActivities[key];
        return { ordinary: r2((sale?.ordinary || 0) + (casualty?.ordinary || 0)), capital: r2((sale?.capital || 0) + (casualty?.capital || 0)) };
    };
    const hasForm4797Loss = (key) => { const a = form4797Activity(key); return !!a && (a.partIBeforeLimit < 0 || a.partIIBeforeLimit < 0); };
    const useForm8582 = rentalPropertyRows.length > 0 || passiveFarmsForForm8582.some(f => f.passiveNetLoss > 0 || f.priorYearUnallowedPassiveLoss > 0 || hasForm4797Loss(`farm:${f.id}`))
        || k1PassiveSources.some(s => (Number(s.amount) || 0) < 0 || (Number(s.k1PriorYearUnallowedLoss) || 0) > 0);
    const iraFacts = iraPersonFacts(state, year, isJointReturn, w2List, ownerOf, w2Summary, seProfitBy, seTaxBy, seRetirementBy, { taxpayer: alimonyReceived - alimonyReceivedBySpouse + unreportedTipsBy.taxpayer + wageLines.householdWagesBy.taxpayer + form8919WagesBy.taxpayer, spouse: alimonyReceivedBySpouse + unreportedTipsBy.spouse + wageLines.householdWagesBy.spouse + form8919WagesBy.spouse });
    const iraCategory = isJointReturn ? 'joint'
        : filingStatus === 'qualifying_surviving_spouse' ? 'qss'
            : (filingStatus === 'married_separate' && !state.household?.livedApartFromSpouseAllYear ? 'separate' : 'single');
    // Form 8606 (src/form8606.ts), one for each person. Lines 7, 8 and 19 come from the person's Forms 1099-R (line 'ira'):
    // traditional IRA distributions less rollovers, QCDs and conversions (the 1099-R "converted to a Roth IRA" amount);
    // nonqualified Roth IRA distributions (code J, or T before the five-year point) less rollovers. Forms coded G or H
    // (direct rollovers), R or N (recharacterizations) and 8 or P (returned contributions) keep their box 2a amounts. The
    // first pass, before the IRA deduction, puts in income the Pub. 590-B Worksheet 1-1 taxable amount (the one modified
    // AGI uses); the second pass, after it, gives the form's own line 15c, 18 and 25c amounts.
    const iraRoles = isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const iraRangeCheck = computeIraDeduction(year, iraCategory, 0, iraFacts, !!state.spouse?.coveredByRetirementPlan);
    const form8606FactsRows = state.adjustments?.form8606Facts || [];
    const form8606Rows = (who) => retirementDistributions
        .filter(d => d.owner === who && d.line === 'ira' && !d.codes.some(c => 'GHRN8P'.includes(c)))
        .map(d => {
        const source = extraSources.find(x => x.id === d.id && x.type === '1099-R');
        const rolled = Math.min(d.gross, Math.max(0, Number(source?.rolledOver) || 0));
        const rothIra = d.codes.includes('J') || d.codes.includes('Q') || d.codes.includes('T');
        if (rothIra) {
            const qualified = d.codes.includes('Q') || (d.codes.includes('T') && !!source?.rothFiveYearMet);
            return { id: d.id, traditional: 0, converted: 0, roth: qualified ? 0 : r2(d.gross - rolled) };
        }
        const left = Math.max(0, d.gross - rolled - d.qcd);
        const converted = r2(Math.min(left, Math.max(0, Number(source?.convertedToRoth) || 0)));
        return { id: d.id, traditional: r2(left - converted), converted, roth: 0 };
    });
    const form8606For = (who, i, nondeductible) => computeForm8606({
        year, owner: who,
        facts: form8606FactsRows.find(f => ownerOf(f) === who),
        nondeductibleContributions: nondeductible,
        traditionalContributionsThisYear: iraFacts[i].traditional,
        rothContributionsThisYear: iraFacts[i].roth,
        phaseoutApplies: iraRangeCheck.persons[i].phaseoutEnd !== null,
        qualifiedCharitableDistributions: retirementDistributions.filter(d => d.owner === who).reduce((t, d) => t + d.qcd, 0),
        rows: form8606Rows(who),
    });
    // Puts each figured row's taxable amount in place of its box 2a amount and returns the change in income.
    const applyForm8606RowTaxable = (results, pick) => {
        let change = 0;
        results.forEach(f => {
            if (!f.figuresTraditional && !f.figuresRoth)
                return;
            form8606Rows(f.owner).forEach(row => {
                if (row.roth > 0 ? !f.figuresRoth : !f.figuresTraditional)
                    return;
                const d = retirementDistributions.find(x => x.id === row.id);
                if (!d)
                    return;
                const taxable = r2(pick(f)[row.id] || 0);
                change += taxable - d.taxable;
                d.taxable = taxable;
                d.additionalTax = d.codes.includes('1') ? r2(taxable * 0.10) : 0;
                d.notes = d.notes.filter(n => !n.includes('Form 8606'));
            });
        });
        change = r2(change);
        nonSsaExtraSourcesTotal += change;
        retirement1099RTotal = r2(retirement1099RTotal + change);
        earlyDist1099RTotal = r2(retirementDistributions.reduce((t, d) => t + (d.additionalTax > 0 ? d.taxable : 0), 0));
        return change;
    };
    const form8606Preliminary = iraRoles.map((who, i) => form8606For(who, i, 0));
    applyForm8606RowTaxable(form8606Preliminary, f => f.modifiedAgiRowTaxable);
    // Schedule B line 3 (Form 8815): out of taxable interest, and added back below in the modified AGIs that name it.
    const savingsBondExclusion = opts.form8815?.exclusion || 0;
    nonSsaExtraSourcesTotal = r2(nonSsaExtraSourcesTotal - savingsBondExclusion);
    net1099InterestTotal = r2(net1099InterestTotal - savingsBondExclusion);
    // Form 8582 line 6 modified AGI for the $25,000 special allowance phase-out ($100k-$150k): the AGI items without the
    // passive loss, taxable social security, the IRA deduction, the deductible part of self-employment tax and the
    // student loan interest deduction (Instructions for Form 8582 (2025), line 6).
    const incomeBeforeRental = r2(wageIncome + interestIncome + nonSsaExtraSourcesTotal + allowableCapitalNet - (adjustmentsBeforeIraWithoutOlympicExclusion - halfSelfEmploymentTaxDeduction) + savingsBondExclusion);
    // Form 461 (src/form461.ts, WP-F8), after the basis, at-risk and passive limits. An amount typed on Schedule 1 line 8p
    // of a return saved earlier is kept until a Form 461 fact is entered. `withoutPassive` figures the excess with the
    // passive activities left out: the line 6 modified AGI of Form 8582 is AGI (line 8p included) without them.
    const typedExcessBusinessLoss = scheduleOneItems.byLine['8p'] || 0;
    const form461Facts = state.otherIncome?.form461Facts;
    const keepsTypedExcessBusinessLoss = typedExcessBusinessLoss !== 0 && !hasForm461Facts(form461Facts);
    const form461For = (amounts) => computeForm461({
        year: year, filingStatus,
        scheduleOneLine3: r2(netScheduleCProfit - scheduleFProfit + statutoryWagesTotal + statutoryScheduleCAdjustment),
        form1040Line7: amounts.capitalNet, scheduleOneLine4: amounts.ordinaryGains, scheduleOneLine5: r2(amounts.rentalNet + amounts.k1Net),
        scheduleOneLine6: amounts.farmNet, scheduleDLine16: amounts.scheduleDNet, form4797CapitalGain: amounts.businessCapitalGain,
        scheduleENonbusinessAmounts: amounts.nonbusinessAmounts, facts: form461Facts,
    });
    const excessBusinessLossWithoutPassive = (amounts) => (keepsTypedExcessBusinessLoss ? 0 : r2(form461For(amounts).excessBusinessLoss - typedExcessBusinessLoss));
    /** What each K-1 adds to Schedule 1 line 5, once Form 8582 is figured. */
    const k1AmountOnReturn = new Map();
    extraSources.filter(s => s.type === 'Schedule K-1').forEach(s => { k1AmountOnReturn.set(s.id, Number(s.amount) || 0); });
    const k1NonbusinessAmounts = (includePassive) => extraSources.filter(s => s.type === 'Schedule K-1' && s.k1NotTradeOrBusiness && (includePassive || !s.k1Passive)).map(s => k1AmountOnReturn.get(s.id) || 0);
    const rentalAmountOnReturn = (p) => r2(Math.max(0, p.lines['21'] || 0) + Math.min(0, p.lines['22'] || 0));
    let allowableRentalNet = rentalNetBeforePal;
    let disallowedPassiveLoss = 0;
    let rentalPropertyResults;
    let form8582;
    let form8582PartIX;
    const rentalNotes = [];
    if (useForm8582) {
        const separateReturnLivingTogether = effectiveStatus === 'married_separate' && !state.household?.livedApartFromSpouseAllYear;
        // Form 4562 line 22 for a property's assets replaces its typed line 18.
        const withForm4562 = rentalPropertyRows.map(rentalPropertyRow => {
            const amortizationOfRental = amortizationOfActivity(`rental:${rentalPropertyRow.id}`);
            const rentalWithItsAmortization = amortizationOfRental > 0 ? { ...rentalPropertyRow, otherExpenses: r2((Number(rentalPropertyRow.otherExpenses) || 0) + amortizationOfRental) } : rentalPropertyRow;
            const figuredRentalDepreciation = depreciationOfActivity(`rental:${rentalWithItsAmortization.id}`);
            if (figuredRentalDepreciation === undefined)
                return rentalWithItsAmortization;
            if ((Number(rentalWithItsAmortization.depreciation) || 0) > 0)
                addNoteOnRentals(`Schedule E line 18 for ${(rentalWithItsAmortization.address || '').trim() || `property ${rentalWithItsAmortization.id}`}: the depreciation typed (${dollarsAndCents((Number(rentalWithItsAmortization.depreciation) || 0))}) is ignored; Form 4562 figures ${dollarsAndCents(figuredRentalDepreciation)}.`);
            return { ...rentalWithItsAmortization, depreciation: figuredRentalDepreciation };
        });
        const rows = rentalPropertyRows.length ? withForm4562
            : (hasScheduleEInput ? [{ id: 1, address: 'Rental property', propertyState: rentalPropertyState, rentsReceived: rentalGross, otherExpenses: rentalExpenses, depreciation: rentalDepreciation }] : []);
        if (rentalPropertyRows.length && hasScheduleEInput) {
            addNoteOnRentals('Schedule E: the rents, expenses and depreciation typed as single amounts are ignored, because rental properties are entered.');
        }
        else if (hasScheduleEInput) {
            addNoteOnRentals('Schedule E: the typed rents, expenses and depreciation are figured as one property in which you actively participated.');
        }
        let taxLimitUsedByOtherHomes = taxLimitUsedByHomes;
        const areaShareByRental = Object.assign({}, ...homesUsedForBusiness.map(rowOfTheHome => areaSharesOfRentals(rentalsThatArePartOfHome.filter(rowOfTheRental => homeOfRental(rowOfTheRental, homesUsedForBusiness) === rowOfTheHome), shareOfAreaInBusiness[keyOfHomeActivity(rowOfTheHome)] || 0)));
        rentalPropertyResults = rows.map(row => {
            const keyOfProperty = keyOfRentalProperty(row);
            const homeOfThisRental = homeOfRental(row, homesUsedForBusiness);
            // A part of a home: its expenses are its part of the whole home's, and the home's division takes that part too.
            const partOfHome = homeOfThisRental && rentalWithExpensesOfHome(row, homeOfThisRental, areaShareByRental[keyOfProperty], costsOfLinkedLoans(loansOfReturn, keyOfHomeActivity(homeOfThisRental), true));
            if (homeOfThisRental) {
                const homeWithBothUses = propertiesWithBothUses.find(({ keyOfProperty: keyOfHome }) => keyOfHome === keyOfHomeActivity(homeOfThisRental));
                homeWithBothUses.shareInRental += areaShareByRental[keyOfProperty] * shareOfYearRented(row);
                homeWithBothUses.keysOfRentalsInHome.push(keyOfProperty);
            }
            const figuredRentalProperty = computeRentalProperty(partOfHome?.rowWithExpensesOfHome || row, {
                isReturnItemizing, separateReturnLivingTogether, costsOfLinkedLoansOfRental: partOfHome?.costsOfLoansForRental || costsOfLinkedLoans(loansOfReturn, keyOfProperty), isQualifiedHome: !!partOfHome || rentedSecondHome?.id === row.id,
                taxLimitForHome: { limitsOfScheduleA: homeDeductionLimits, limitUsedByOtherHomes: taxLimitUsedByOtherHomes },
            });
            taxLimitUsedByOtherHomes = r2(taxLimitUsedByOtherHomes + figuredRentalProperty.stateAndLocalTaxLimitUsed);
            return partOfHome ? { ...figuredRentalProperty, expensesSharedWithHome: partOfHome.expensesSharedWithHome } : figuredRentalProperty;
        });
        propertiesWithBothUses.push(...rentalsOfTheirOwn.map(row => rentalWithBothUses(row, row === rentedSecondHome)));
        notesOnRentalsAndHomes(rentalPropertyRows, homesUsedForBusiness, shareOfAreaInBusiness).forEach(addNoteOnRentals);
        if (rentalsOfTheirOwn.filter(row => useOfRentalProperty(row).usedAsHome).length > 1)
            addNoteOnRentals(`Schedule E: only one rented home counts as your second home (Pub. 936). ${rentedSecondHome?.address || `Property ${rentedSecondHome?.id}`} is used, because it has the most interest; the personal part of the interest on the others is not deductible.`);
        // Points and mortgage insurance premiums of a loan on a rental aren't added by themselves. Line 9 and line 19 take the
        // amount before the division by days, as they do for every other expense.
        rentalPropertyRows.filter(row => shareOfYearRented(row) > 0).forEach(row => {
            const keyOfPropertyWithLoan = homeOfRental(row, homesUsedForBusiness) ? row.homeThisRentalIsPartOf : keyOfRentalProperty(row);
            const areaShareOfRental = areaShareByRental[keyOfRentalProperty(row)] ?? 1;
            const whatIsDivided = shareOfYearRented(row) < 1 ? 'The division by days is done for you' : 'All of it is for the rental';
            loansOnHomesEntered.filter(oneLoanOnHome => oneLoanOnHome.propertySecuringLoan === keyOfPropertyWithLoan).forEach(({ lender, points, mortgageInsurancePremiums }) => {
                const amountForRental = (amountOfWholeLoan) => r2(Math.max(0, Number(amountOfWholeLoan) || 0) * areaShareOfRental);
                if (amountForRental(points) > 0)
                    addNoteOnRentals(`Form 1098 box 6: the points of ${lender || 'the loan'} are not deducted at once for ${nameOfRentalProperty(row)}, because it is rented. They are spread over the loan (Pub. 527 and Pub. 936): divide ${dollarsAndCents(amountForRental(points))} by the years of the loan and enter the result under Line 19. ${whatIsDivided}.`);
                if (amountForRental(mortgageInsurancePremiums) > 0)
                    addNoteOnRentals(`Form 1098 box 5: enter ${dollarsAndCents(amountForRental(mortgageInsurancePremiums))} of mortgage insurance premiums of ${lender || 'the loan'} with ${nameOfRentalProperty(row)}, under Line 9. ${whatIsDivided}. They are not added by themselves.`);
            });
        });
        const activities = [];
        // Form 8582 line 6: the AGI items without the passive activities, taxable social security, the IRA deduction, the
        // deductible part of self-employment tax, the student loan interest deduction and the adoption benefits exclusion
        // (Instructions for Form 8582, line 6). A real estate professional's rental loss is left out; other nonpassive
        // rental amounts and an overall loss on the disposition of an entire interest are in.
        let rentalAmountsInModifiedAgi = 0;
        // Form 4797 gains and losses of the activities on Form 8582 (their net on each part, with the schedule's net): they
        // are in columns (a) and (b), and out of the line 6 modified AGI.
        const activityAmounts = (key, scheduleNet) => {
            const a = form4797Activity(key);
            const nets = [scheduleNet, a?.partIBeforeLimit || 0, a?.partIIBeforeLimit || 0];
            if (a)
                passiveForm4797Activities.push(a);
            return { netIncome: r2(nets.reduce((t, n) => t + Math.max(0, n), 0)), netLoss: r2(nets.reduce((t, n) => t + Math.max(0, -n), 0)) };
        };
        const passiveForm4797Activities = [];
        rentalPropertyResults.forEach(p => {
            const saleOnForm4797 = form4797Activity(`rental:${p.id}`);
            if (saleOnForm4797) {
                const figured = r2(saleOnForm4797.partIBeforeLimit + saleOnForm4797.partIIBeforeLimit);
                if (p.disposedOfEntireInterest && p.dispositionGain !== 0 && p.dispositionGain !== figured)
                    rentalNotes.push(`${p.label}: the gain on the sale typed (${dollarsAndCents(p.dispositionGain)}) is ignored; Form 4797 figures ${dollarsAndCents(figured)}.`);
                p.dispositionGain = figured;
            }
            p.notes.forEach(addNoteOnRentals);
            const net = p.lines['21'] || 0;
            if (p.treatment === 'not_reported')
                return;
            if (p.treatment === 'used_as_home') {
                p.lines['22'] = Math.min(0, net);
                rentalAmountsInModifiedAgi += net;
                return;
            }
            const row = rows.find(r => r.id === p.id);
            const part = p.treatment === 'rental_active_participation'
                || (p.treatment === 'nonpassive' && !row?.didNotActivelyParticipate && !row?.averageStaySevenDaysOrLess && !separateReturnLivingTogether) ? 'IV' : 'V';
            if (p.treatment === 'nonpassive') {
                p.lines['22'] = Math.min(0, net);
                // A former passive activity: its unallowed losses from earlier years stay passive and may use its income.
                if (p.priorYearUnallowedLoss > 0) {
                    activities.push({ key: `rental-${p.id}`, name: p.label, part, netIncome: Math.max(0, net), netLoss: 0, priorYearUnallowedLoss: p.priorYearUnallowedLoss });
                    if (net < 0 && !p.realEstateProfessionalNonpassive)
                        rentalAmountsInModifiedAgi += net;
                }
                else if (!(p.realEstateProfessionalNonpassive && net < 0)) {
                    rentalAmountsInModifiedAgi += net;
                }
                return;
            }
            if (p.disposedOfEntireInterest) {
                const overall = r2(net + p.dispositionGain - p.priorYearUnallowedLoss);
                if (overall < 0) {
                    // Disposition of an entire interest with an overall loss: not on Form 8582; every loss is allowed.
                    p.lines['22'] = r2(Math.min(0, net) - p.priorYearUnallowedLoss);
                    rentalAmountsInModifiedAgi += r2(net - p.priorYearUnallowedLoss);
                    rentalNotes.push(`${p.label}: entire interest disposed of with an overall loss of ${dollarsAndCents(-overall)}, so its current and earlier losses are allowed in full (Instructions for Form 8582, Disposition of an Entire Interest).`);
                    return;
                }
                const amounts = saleOnForm4797 ? activityAmounts(`rental:${p.id}`, net)
                    : { netIncome: r2(Math.max(0, net) + Math.max(0, p.dispositionGain)), netLoss: r2(Math.max(0, -net) + Math.max(0, -p.dispositionGain)) };
                activities.push({ key: `rental-${p.id}`, name: p.label, part, ...amounts, priorYearUnallowedLoss: p.priorYearUnallowedLoss });
                return;
            }
            activities.push({ key: `rental-${p.id}`, name: p.label, part, ...activityAmounts(`rental:${p.id}`, net), priorYearUnallowedLoss: p.priorYearUnallowedLoss });
        });
        let k1PassiveOriginalTotal = 0;
        k1PassiveSources.forEach(s => {
            const k1Amount = Number(s.amount) || 0;
            k1PassiveOriginalTotal += k1Amount;
            activities.push({
                key: `k1-${s.id}`, name: `Schedule K-1: ${s.payer || 'entity'}`, part: s.k1RentalRealEstateActiveParticipation ? 'IV' : 'V',
                netIncome: Math.max(0, k1Amount), netLoss: Math.max(0, -k1Amount), priorYearUnallowedLoss: Math.max(0, Number(s.k1PriorYearUnallowedLoss) || 0),
            });
        });
        // Farms without material participation (Schedule F line E "No"): Part V. Line 34 already has the allowed loss.
        passiveFarmsForForm8582.forEach(f => activities.push({
            key: `farm-${f.id}`, name: `Schedule F: ${f.name}`, part: 'V', ...activityAmounts(`farm:${f.id}`, r2(f.passiveNetIncome - f.passiveNetLoss)), priorYearUnallowedLoss: f.priorYearUnallowedPassiveLoss,
        }));
        const passiveForm4797Ordinary = r2(passiveForm4797Activities.reduce((t, a) => t + a.ordinary, 0));
        const passiveForm4797Capital = r2(passiveForm4797Activities.reduce((t, a) => t + a.capital, 0));
        const capitalNetWithoutPassive = r2(netGainLoss - passiveForm4797Capital);
        const passiveForm4797InIncome = r2(passiveForm4797Ordinary + allowableCapitalNet - Math.max(maxLoss, capitalNetWithoutPassive));
        const passiveFarmNetInIncome = passiveFarmsForForm8582.reduce((t, f) => t + f.netProfit, 0);
        const adoptionBenefitsExcludedForForm8582 = adoptionPartIII ? adoptionPartIII.partIII['30'] : 0;
        const excessBusinessLossForForm8582 = excessBusinessLossWithoutPassive({
            rentalNet: rentalAmountsInModifiedAgi, k1Net: r2(k1IncomeTotal - k1PassiveOriginalTotal), farmNet: r2(scheduleFProfit - passiveFarmNetInIncome),
            ordinaryGains: r2((form4797?.scheduleOneLine4 || 0) - passiveForm4797Ordinary), capitalNet: Math.max(maxLoss, capitalNetWithoutPassive), scheduleDNet: capitalNetWithoutPassive,
            businessCapitalGain: r2((form4797?.longTermCapitalGain || 0) - passiveForm4797Capital), nonbusinessAmounts: k1NonbusinessAmounts(false),
        });
        const modifiedAgiForForm8582 = r2(wageIncome + interestIncome + nonSsaExtraSourcesTotal + excessBusinessLossForForm8582 - k1PassiveOriginalTotal - passiveFarmNetInIncome - passiveForm4797InIncome + allowableCapitalNet
            + alimonyReceived + unreportedTips - foreignEarnedExclusion - (adjustmentsBeforeIraWithoutOlympicExclusion - halfSelfEmploymentTaxDeduction)
            + adoptionBenefitsExcludedForForm8582 + savingsBondExclusion + rentalAmountsInModifiedAgi);
        if (activities.length) {
            form8582 = computeForm8582({ activities, modifiedAgi: modifiedAgiForForm8582, marriedFilingSeparately: effectiveStatus === 'married_separate', livedApartFromSpouseAllYear: !!state.household?.livedApartFromSpouseAllYear });
            rentalNotes.push(...form8582.notes);
            // Part IX: an activity with losses on its schedule and on Form 4797 shares its unallowed loss among them.
            form8582PartIX = {};
            const sharePartIX = (key, resultKey, scheduleNet, priorYearUnallowed) => {
                const a = form4797Activity(key);
                const unallowed = form8582.activities.find(x => x.key === resultKey)?.unallowedLoss || 0;
                const [schedule, form4797PartI, form4797PartII] = form8582PartIXUnallowedLosses(unallowed, [priorYearUnallowed - scheduleNet, -(a?.partIBeforeLimit || 0), -(a?.partIIBeforeLimit || 0)]);
                form8582PartIX[key] = { schedule, form4797PartI, form4797PartII };
            };
            rentalPropertyResults.forEach(p => { if (form4797Activity(`rental:${p.id}`))
                sharePartIX(`rental:${p.id}`, `rental-${p.id}`, p.lines['21'] || 0, p.priorYearUnallowedLoss); });
            passiveFarmsForForm8582.forEach(f => sharePartIX(`farm:${f.id}`, `farm-${f.id}`, r2(f.passiveNetIncome - f.passiveNetLoss), f.priorYearUnallowedPassiveLoss));
            // Schedule E line 22 of each property on Form 8582: the allowed loss, earlier years' included.
            rentalPropertyResults.forEach(p => {
                const a = form8582.activities.find(x => x.key === `rental-${p.id}`);
                if (!a)
                    return;
                if (p.treatment === 'nonpassive') {
                    // Only the earlier years' losses of a former passive activity are on Form 8582; this year's loss is allowed.
                    p.lines['22'] = r2(Math.min(0, p.lines['21'] || 0) - Math.min(p.priorYearUnallowedLoss, a.allowedLoss));
                }
                else {
                    const scheduleELosses = r2(Math.max(0, -(p.lines['21'] || 0)) + p.priorYearUnallowedLoss);
                    const shared = form8582PartIX[`rental:${p.id}`];
                    p.lines['22'] = shared ? -r2(Math.max(0, scheduleELosses - shared.schedule)) : -Math.min(scheduleELosses, a.allowedLoss);
                }
                disallowedPassiveLoss = r2(disallowedPassiveLoss + a.unallowedLoss);
            });
            // A K-1 passive activity: its Schedule E Part II amount is its income less the allowed loss.
            let k1Change = 0;
            k1PassiveSources.forEach(s => {
                const a = form8582.activities.find(x => x.key === `k1-${s.id}`);
                const k1Amount = Number(s.amount) || 0;
                const allowedAmount = r2(Math.max(0, k1Amount) - a.allowedLoss);
                k1AmountOnReturn.set(s.id, allowedAmount);
                k1Change += allowedAmount - k1Amount;
                if (a.unallowedLoss > 0)
                    rentalNotes.push(`Schedule K-1 ${s.payer || 'entity'}: ${dollarsAndCents(a.unallowedLoss)} of passive loss is not allowed this year (Form 8582) and carries to next year.`);
            });
            k1Change = r2(k1Change);
            k1IncomeTotal = r2(k1IncomeTotal + k1Change);
            k1PassiveNet = r2(k1PassiveNet + k1Change);
            nonSsaExtraSourcesTotal = r2(nonSsaExtraSourcesTotal + k1Change);
        }
        const reported = rentalPropertyResults.filter(p => p.treatment !== 'not_reported');
        rentalGross = r2(reported.reduce((t, p) => t + (p.lines['3'] || 0), 0));
        rentalDepreciation = r2(reported.reduce((t, p) => t + (p.lines['18'] || 0), 0));
        rentalExpenses = r2(reported.reduce((t, p) => t + (p.lines['20'] || 0), 0) - rentalDepreciation);
        rentalNetBeforePal = r2(reported.reduce((t, p) => t + (p.lines['21'] || 0), 0));
        rentalPropertyState = reported.find(p => p.propertyState)?.propertyState || rentalPropertyState;
        // Schedule E line 26: line 24 (income on line 21) plus line 25 (losses on line 22).
        allowableRentalNet = r2(reported.reduce((t, p) => t + Math.max(0, p.lines['21'] || 0) + Math.min(0, p.lines['22'] || 0), 0));
        rentalPropertyRows.filter(row => row.isQualifiedJointVenture).forEach(row => {
            const figuredRentalProperty = rentalPropertyResults.find(p => p.id === row.id);
            if (isJointReturn && figuredRentalProperty.treatment !== 'not_reported')
                figuredRentalProperty.jointVentureShares = jointVentureSharesOf(row, figuredRentalProperty.lines);
            else if (!isJointReturn) {
                const noteOnJointVenture = `${figuredRentalProperty.label}: the qualified joint venture box is only for a married couple filing a joint return, so it is left out.`;
                figuredRentalProperty.notes.push(noteOnJointVenture);
                rentalNotes.push(noteOnJointVenture);
            }
        });
    }
    else if (rentalNetBeforePal < 0) {
        const maxPalAllowance = effectiveStatus === 'married_separate' ? 12500 : 25000;
        const palPhaseoutStart = effectiveStatus === 'married_separate' ? 50000 : 100000;
        const excessBusinessLossBeforeRental = excessBusinessLossWithoutPassive({
            rentalNet: 0, k1Net: k1IncomeTotal, farmNet: scheduleFProfit, ordinaryGains: form4797?.scheduleOneLine4 || 0, capitalNet: allowableCapitalNet, scheduleDNet: netGainLoss,
            businessCapitalGain: form4797?.longTermCapitalGain || 0, nonbusinessAmounts: k1NonbusinessAmounts(true),
        });
        const palReduction = Math.max(0, (Math.max(0, incomeBeforeRental + excessBusinessLossBeforeRental) - palPhaseoutStart) * 0.5);
        const allowedLossCap = Math.max(0, maxPalAllowance - palReduction);
        allowableRentalNet = -Math.min(Math.abs(rentalNetBeforePal), allowedLossCap);
        disallowedPassiveLoss = Math.abs(rentalNetBeforePal) - Math.abs(allowableRentalNet);
    }
    scheduleOneNotes.push(...rentalNotes);
    // Form 461 on the amounts the return keeps: line 16 goes to Schedule 1 line 8p.
    const rentalNonbusinessAmounts = (rentalPropertyResults || []).filter(p => rentalPropertyRows.find(r => r.id === p.id)?.notTradeOrBusiness).map(rentalAmountOnReturn);
    const form461Figured = form461For({
        rentalNet: allowableRentalNet, k1Net: k1IncomeTotal, farmNet: scheduleFProfit, ordinaryGains: form4797?.scheduleOneLine4 || 0, capitalNet: allowableCapitalNet, scheduleDNet: netGainLoss,
        businessCapitalGain: form4797?.longTermCapitalGain || 0, nonbusinessAmounts: [...k1NonbusinessAmounts(true), ...rentalNonbusinessAmounts],
    });
    if (keepsTypedExcessBusinessLoss) {
        form461Figured.isUsedOnReturn = false;
        form461Figured.notes = [`Schedule 1 line 8p: the excess business loss is the amount typed (${formatCurrencyExact(typedExcessBusinessLoss)}), not figured; Form 461 on this return's amounts gives ${formatCurrencyExact(form461Figured.excessBusinessLoss)}. Remove the typed amount to use Form 461.`];
    }
    else if (typedExcessBusinessLoss !== 0) {
        form461Figured.notes.push(`Schedule 1 line 8p: the amount typed (${formatCurrencyExact(typedExcessBusinessLoss)}) is ignored, because Form 461 is figured (${formatCurrencyExact(form461Figured.excessBusinessLoss)}).`);
    }
    const form461 = form461Figured.isRequired || typedExcessBusinessLoss !== 0 || hasForm461Facts(form461Facts) ? form461Figured : undefined;
    const excessBusinessLossOnReturn = form461Figured.isUsedOnReturn ? form461Figured.excessBusinessLoss : typedExcessBusinessLoss;
    nonSsaExtraSourcesTotal = r2(nonSsaExtraSourcesTotal + excessBusinessLossOnReturn - typedExcessBusinessLoss);
    if (form461)
        scheduleOneNotes.push(...form461.notes);
    // Form 8839 line 30: employer-provided adoption benefits left out of income, which other worksheets add back.
    const adoptionBenefitsExcluded = adoptionPartIII ? adoptionPartIII.partIII['30'] : 0;
    // Social Security Benefits Worksheet (Form 1040 lines 6a and 6b; Pub. 915 Worksheets 1 to 4 for the exclusions and
    // the lump-sum election; src/income-docs.ts). Line 3 is every other income line; line 6 is all the Schedule 1
    // adjustments except student loan interest (line 21). The 1040 worksheet's line 8 base is $25,000 for a separate filer
    // who lived apart from the spouse all year, and 85% of line 7 for one who did not.
    const ssBase = jointOnlyStatus === 'married_joint'
        ? 'joint'
        : (effectiveStatus === 'married_separate' && !state.household?.livedApartFromSpouseAllYear ? 'mfs_lived_together' : 'other');
    const incomeBesidesBenefits = wageIncome + interestIncome + nonSsaExtraSourcesTotal + allowableCapitalNet + allowableRentalNet + alimonyReceived + unreportedTips - foreignEarnedExclusion;
    // Pub. 915 Worksheet 1 line 5: income left out on Forms 8839, 2555 and 4563 and as a resident of Puerto Rico; line 3 takes
    // the savings bond interest before the Form 8815 exclusion.
    const territoryIncomeExcluded = Math.max(0, Number(state.otherIncome?.puertoRicoExcludedIncome) || 0) + Math.max(0, Number(state.otherIncome?.americanSamoaExclusionForm4563) || 0);
    const ssInputs = { netBenefits: ssaGrossTotal, otherIncome: incomeBesidesBenefits, taxExemptInterest: taxExemptInterestTotal, exclusions: r2(foreignEarnedExclusion + savingsBondExclusion + adoptionBenefitsExcluded + territoryIncomeExcluded), base: ssBase };
    // Schedule 1 line 24c: "first figure your adjusted gross income, including the amount of your medals and prize money.
    // If your adjusted gross income is not more than $1,000,000 ($500,000 if married filing separately), these amounts are
    // nontaxable" and the line 8m amount is subtracted on line 24c. AGI here is total income less the other adjustments
    // before the IRA and student loan deductions (both are zero or fixed at that income unless an IRA deduction has no
    // limit: then the test can only be stricter by that deduction).
    const olympicMedals = scheduleOneItems.byLine['8m'] || 0;
    let olympicExclusion = 0;
    if (olympicMedals > 0) {
        const ssForOlympicTest = ssaGrossTotal > 0 ? socialSecurityWorksheet({ ...ssInputs, adjustments: adjustmentsBeforeIraWithoutOlympicExclusion, lumpSums: [] }).taxable : 0;
        const agiWithMedals = incomeBesidesBenefits + ssForOlympicTest - adjustmentsBeforeIraWithoutOlympicExclusion;
        const olympicLimit = effectiveStatus === 'married_separate' ? OLYMPIC_EXCLUSION_AGI_LIMIT.marriedSeparate : OLYMPIC_EXCLUSION_AGI_LIMIT.other;
        if (agiWithMedals <= olympicLimit)
            olympicExclusion = olympicMedals;
        else
            scheduleOneNotes.push(`Olympic and Paralympic medals and USOC prize money stay taxable: AGI with them is more than ${formatCurrency(olympicLimit)}.`);
    }
    const adjustmentsBeforeIra = r2(adjustmentsBeforeIraWithoutOlympicExclusion + olympicExclusion);
    // Schedule 1 line 20, the IRA deduction (src/adjustments.ts). Modified AGI is Pub. 590-A Worksheet 1-1: AGI without
    // the IRA and student loan interest deductions, plus the Form 2555 exclusion. With social security benefits the
    // taxable benefits in it are Appendix B Worksheet 1 line 17 (the benefits worksheet figured without the IRA
    // deduction and student loan interest); Appendix B Worksheet 3 is then the regular benefits worksheet below, with the
    // IRA deduction among the adjustments.
    const ssForIraMagi = ssaGrossTotal > 0 ? socialSecurityWorksheet({ ...ssInputs, adjustments: adjustmentsBeforeIra, lumpSums: [] }).taxable : 0;
    // Worksheet 1-1 line 6 adds back employer-provided adoption benefits excluded on Form 8839 (line 30).
    const iraModifiedAgi = Math.round((incomeBesidesBenefits + ssForIraMagi - adjustmentsBeforeIra + foreignEarnedExclusion + adoptionBenefitsExcluded + savingsBondExclusion) * 100) / 100;
    const iraCalc = computeIraDeduction(year, iraCategory, iraModifiedAgi, iraFacts, !!state.spouse?.coveredByRetirementPlan);
    const iraDeduction = iraCalc.deduction;
    // Form 8606, second pass: line 1 is the worksheet's nondeductible amount. A person files it with a Form 8606 panel
    // row or a nondeductible contribution; the change from the first pass (Pub. 590-B step 4) goes into income here.
    const form8606 = iraRoles.map((who, i) => form8606For(who, i, iraCalc.persons[i].nondeductible))
        .filter(f => form8606FactsRows.some(x => ownerOf(x) === f.owner) || f.lines['1'] > 0);
    const form8606IncomeChange = applyForm8606RowTaxable(form8606, f => f.rowTaxable);
    const socialSecurity = socialSecurityWorksheet({
        ...ssInputs,
        otherIncome: incomeBesidesBenefits + form8606IncomeChange,
        adjustments: adjustmentsBeforeIra + iraDeduction,
        lumpSums: state.otherIncome?.socialSecurityLumpSums || [],
    });
    const taxableSocialSecurity = socialSecurity.taxable;
    // Schedule 1 line 21 (src/adjustments.ts): worksheet line 4 is Form 1040 line 9 less Schedule 1 lines 11-20, 23 and
    // 25, plus the Form 2555 exclusion (Pub. 970 Worksheet 4-1 line 5).
    const studentLoanMagi = Math.round((incomeBesidesBenefits + form8606IncomeChange + taxableSocialSecurity - adjustmentsBeforeIra - iraDeduction + foreignEarnedExclusion) * 100) / 100;
    const studentLoanCalc = computeStudentLoanInterest(year, Number(state.adjustments?.studentLoan) || 0, studentLoanMagi, isJointReturn, filingStatus === 'married_separate', !!state.taxpayer?.canBeClaimedAsDependent || (isJointReturn && !!state.spouse?.canBeClaimedAsDependent));
    const studentLoanInterest = studentLoanCalc.deduction;
    const totalAdjustments = Math.round((adjustmentsBeforeIra + iraDeduction + studentLoanInterest) * 100) / 100;
    // Schedule 1 Part II as the form numbers it (line 12 is Form 2106, line 23 Form 8853).
    const schedule1AdjustmentLines = {
        '11': r2(educatorExpenses), '12': employeeExpensesLine12, '13': hsaDeduction, '14': r2(militaryMoving), '15': r2(halfSelfEmploymentTaxDeduction),
        '16': seRetirement, '17': r2(seHealthInsurance), '18': earlyWithdrawalPenalty, '19a': r2(alimonyPaid),
        '20': r2(iraDeduction), '21': r2(studentLoanInterest), '23': archerMsaDeduction, '24a': r2(juryDutyPay), ...otherAdjustmentLines, '24c': olympicExclusion, '24z': 0,
    };
    schedule1AdjustmentLines['25'] = r2(Object.keys(schedule1AdjustmentLines).filter(k => /^24[a-z]$/.test(k)).reduce((t, k) => t + schedule1AdjustmentLines[k], 0));
    schedule1AdjustmentLines['26'] = totalAdjustments;
    const extraSourcesTotal = Math.round((nonSsaExtraSourcesTotal + taxableSocialSecurity) * 100) / 100;
    const scheduleECalc = {
        result: allowableRentalNet,
        grossRents: rentalGross,
        expenses: rentalExpenses,
        depreciation: rentalDepreciation,
        netBeforePal: rentalNetBeforePal,
        allowableNet: allowableRentalNet,
        disallowedPassiveLoss,
        k1Income: k1IncomeTotal,
        propertyState: rentalPropertyState,
        sourceFields: ['input-rental-gross', 'input-rental-expenses', 'input-rental-depreciation'],
        generalFormula: 'Schedule E Net Rental Income = Gross Rents − Operating Expenses − MACRS Depreciation (Losses subject to Form 8582 PAL rules)',
        pluggedFormula: useForm8582 && rentalPropertyResults
            ? `Schedule E line 26 = ${rentalPropertyResults.filter(p => p.treatment !== 'not_reported').map(p => `${p.label}: ${formatCurrency(p.lines['22'] !== undefined && p.lines['22'] !== 0 ? Math.max(0, p.lines['21']) + p.lines['22'] : p.lines['21'])}`).join(' + ') || formatCurrency(0)} = ${formatCurrency(allowableRentalNet)}${disallowedPassiveLoss > 0 ? ` (${formatCurrency(disallowedPassiveLoss)} suspended by Form 8582)` : ''}`
            : hasScheduleEInput
                ? (disallowedPassiveLoss > 0
                    ? `Net Rent = ${formatCurrency(rentalGross)} − ${formatCurrency(rentalExpenses)} − ${formatCurrency(rentalDepreciation)} = ${formatCurrency(rentalNetBeforePal)} ➔ Form 8582 Allowed: ${formatCurrency(allowableRentalNet)} (${formatCurrency(disallowedPassiveLoss)} suspended)`
                    : `Net Rent = ${formatCurrency(rentalGross)} − ${formatCurrency(rentalExpenses)} − ${formatCurrency(rentalDepreciation)} = ${formatCurrency(allowableRentalNet)}`)
                : 'Schedule E Net Rental Income = $0'
    };
    const otherIncomeTotal = interestIncome + extraSourcesTotal + allowableCapitalNet + allowableRentalNet + alimonyReceived + unreportedTips - foreignEarnedExclusion;
    // Form 1040 income lines and Schedule 1 Part I, as the forms add them. Line 9 is the total income below.
    const schedule1Lines = {
        '1': recoveries.scheduleLine1,
        '2a': alimonyReceived,
        '3': r2(netScheduleCProfit - scheduleFProfit + statutoryWagesTotal + statutoryScheduleCAdjustment),
        '4': form4797 ? form4797.scheduleOneLine4 : 0,
        '5': r2(allowableRentalNet + k1IncomeTotal),
        '6': r2(scheduleFProfit),
        '7': r2(unemployment1099G),
        ...scheduleOneItems.byLine,
        '8b': r2(gamblingWinningsTotal),
        '8d': r2(-foreignEarnedExclusion),
        '8e': r2((scheduleOneItems.byLine['8e'] || 0) + form8853TaxableIncome),
        ...(form8889PartsIIAndIII.length > 0 ? { '8f': hsaFormIncome } : {}),
        ...(excessBusinessLossOnReturn > 0 || typedExcessBusinessLoss !== 0 ? { '8p': excessBusinessLossOnReturn } : {}),
        '8s': medicaidWaiver.line8s,
        '8z': r2(otherSourcesIncome + recoveries.scheduleLine8z + (scheduleOneItems.byLine['8z'] || 0) - lossOnCorrectiveDistributions),
    };
    // Line 9: lines 8a through 8z.
    schedule1Lines['9'] = r2(Object.keys(schedule1Lines).filter(k => /^8[a-z]$/.test(k)).reduce((t, k) => t + schedule1Lines[k], 0));
    schedule1Lines['10'] = r2(schedule1Lines['1'] + schedule1Lines['2a'] + schedule1Lines['3'] + schedule1Lines['4'] + schedule1Lines['5'] + schedule1Lines['6'] + schedule1Lines['7'] + schedule1Lines['9']);
    const incomeLines = {
        '1a': r2(w2Summary.line1a - scheduleOneItems.movedFromW2Box1 + excessReimbursementLine1a),
        '1b': wageLines.line1b,
        '1c': unreportedTips,
        '1d': medicaidWaiver.line1d,
        '1e': taxableDependentCareBenefits,
        '1f': line1fAdoptionBenefits,
        '1g': line1gForm8919Wages,
        '1h': r2(wageLines.line1h + movingReimbursementLine1h),
        '1i': 0,
        '2a': r2(taxExemptInterestTotal),
        '2b': r2(interestIncome + net1099InterestTotal),
        '3a': r2(qualifiedDividendsTotal),
        '3b': r2(total1099Dividends),
        '4a': r2(retirementDistributions.filter(r => r.line === 'ira').reduce((t, r) => t + r.gross, 0)),
        '4b': r2(retirementDistributions.filter(r => r.line === 'ira').reduce((t, r) => t + r.taxable, 0)),
        '5a': r2(retirementDistributions.filter(r => r.line === 'pension').reduce((t, r) => t + r.gross, 0)),
        '5b': r2(retirementDistributions.filter(r => r.line === 'pension').reduce((t, r) => t + r.taxable, 0)),
        '6a': r2(ssaGrossTotal),
        '6b': r2(taxableSocialSecurity),
        '7': r2(allowableCapitalNet),
        '8': schedule1Lines['10'],
    };
    incomeLines['1z'] = r2(incomeLines['1a'] + incomeLines['1b'] + incomeLines['1c'] + incomeLines['1d'] + incomeLines['1e'] + incomeLines['1f'] + incomeLines['1g'] + incomeLines['1h']);
    incomeLines['9'] = r2(incomeLines['1z'] + incomeLines['2b'] + incomeLines['3b'] + incomeLines['4b'] + incomeLines['5b'] + incomeLines['6b'] + incomeLines['7'] + incomeLines['8']);
    // Schedule B Parts I and II (line 4 = Form 1040 line 2b, line 6 = line 3b).
    const scheduleB = buildScheduleB(extraSources, interestIncome, dividendFromForm, savingsBondExclusion);
    // 2. Total Gross Income
    const grossIncome = Math.round(Math.max(0, wageIncome + otherIncomeTotal) * 100) / 100;
    const grossIncomeSourceFields = [
        'calc-total-w2-wages',
        ...(interestIncome > 0 ? ['input-other-interest'] : []),
        ...(allowableCapitalNet !== 0 ? ['calc-capital-gains'] : []),
        ...(allowableRentalNet !== 0 ? ['calc-schedule-e'] : []),
        ...extraSources.filter(s => (Number(s.amount) || 0) > 0).map(s => `input-income-source-${s.id}`)
    ];
    const pluggedFormulaParts = [formatCurrency(totalW2Wages)];
    if (interestIncome > 0) {
        pluggedFormulaParts.push(formatCurrency(interestIncome));
    }
    let remSchedCForDisplay = scheduleCExpenses;
    if (form4797 && form4797.scheduleOneLine4 !== 0)
        pluggedFormulaParts.push(formatCurrency(form4797.scheduleOneLine4));
    scheduleF.forEach(f => { if (f.netProfit !== 0)
        pluggedFormulaParts.push(formatCurrency(f.netProfit)); });
    extraSources.forEach(s => {
        if (s.type === 'Schedule F' && scheduleF.length)
            return;
        if ((Number(s.amount) || 0) !== 0) {
            let amt = Number(s.amount) || 0;
            if (s.type === '1099-NEC' && remSchedCForDisplay > 0) {
                const expUsed = Math.min(Math.max(0, amt), remSchedCForDisplay);
                remSchedCForDisplay -= expUsed;
                amt = Math.max(0, amt - expUsed);
            }
            else if (s.type === '1099-INT') {
                amt = interestFromForm(s).taxable;
            }
            else if (s.type === '1099-DIV') {
                amt = dividendFromForm(s).ordinary;
            }
            else if (s.type === '1099-R') {
                amt = retirementDistributions.find(r => r.id === s.id)?.taxable ?? corrective.distributions.find(d => d.id === s.id)?.line1h ?? amt;
            }
            else if (s.type === 'SSA-1099') {
                amt = taxableSocialSecurity;
            }
            pluggedFormulaParts.push(formatCurrency(amt));
        }
    });
    if (allowableRentalNet !== 0) {
        pluggedFormulaParts.push(formatCurrency(allowableRentalNet));
    }
    if (allowableCapitalNet !== 0) {
        pluggedFormulaParts.push(formatCurrency(allowableCapitalNet));
    }
    if (pluggedFormulaParts.length === 1) {
        pluggedFormulaParts.push('$0');
    }
    const grossIncomeCalc = {
        result: grossIncome,
        sourceFields: grossIncomeSourceFields,
        generalFormula: (extraSources.length > 0 || allowableRentalNet !== 0)
            ? 'Gross Income = Total W-2 Wages + Interest + Additional Incomes + Schedule E Rental + Net Capital Gains'
            : 'Gross Income = Total W-2 Wages + Other Incomes',
        pluggedFormula: `Gross Income = ${pluggedFormulaParts.join(' + ')} = ${formatCurrency(grossIncome)}`
    };
    // 3. Adjustments to Income (Above-the-line deductions)
    const extraAdjParts = [];
    if (halfSelfEmploymentTaxDeduction > 0)
        extraAdjParts.push(`${formatCurrencyExact(halfSelfEmploymentTaxDeduction)} (½ SE Tax)`);
    if (employeeExpensesLine12 > 0)
        extraAdjParts.push(`${formatCurrency(employeeExpensesLine12)} (Form 2106)`);
    if (educatorExpenses > 0)
        extraAdjParts.push(`${formatCurrency(educatorExpenses)} (Educator)`);
    if (seRetirement > 0)
        extraAdjParts.push(`${formatCurrency(seRetirement)} (SEP/SIMPLE)`);
    if (seHealthInsurance > 0)
        extraAdjParts.push(`${formatCurrency(seHealthInsurance)} (SE Health)`);
    if (alimonyPaid > 0)
        extraAdjParts.push(`${formatCurrency(alimonyPaid)} (Alimony)`);
    const adjustmentsCalc = {
        result: totalAdjustments,
        sourceFields: ['input-adj-student-loan', 'input-adj-ira', 'input-adj-hsa'],
        generalFormula: extraAdjParts.length > 0
            ? 'Adjustments = Student Loan Interest + Traditional IRA + HSA + ½ SE Tax & Schedule 1 Adjustments'
            : 'Adjustments = Student Loan Interest + Traditional IRA + HSA Deduction',
        pluggedFormula: extraAdjParts.length > 0
            ? `Adjustments = ${formatCurrency(studentLoanInterest)} + ${formatCurrency(iraDeduction)} + ${formatCurrency(hsaDeduction)} + ${extraAdjParts.join(' + ')} = ${formatCurrencyExact(totalAdjustments)}`
            : `Adjustments = ${formatCurrency(studentLoanInterest)} + ${formatCurrency(iraDeduction)} + ${formatCurrency(hsaDeduction)} = ${formatCurrency(totalAdjustments)}`
    };
    // 4. Adjusted Gross Income (AGI) - Line 11 on Form 1040
    const agi = Math.round(Math.max(0, grossIncome - totalAdjustments) * 100) / 100;
    const agiCalc = {
        result: agi,
        sourceFields: ['calc-gross-income', 'calc-total-adjustments'],
        generalFormula: 'Adjusted Gross Income (AGI) = Gross Income − Adjustments',
        pluggedFormula: `AGI = ${formatCurrency(grossIncome)} − ${formatCurrencyExact(totalAdjustments)} = ${formatCurrencyExact(agi)}`
    };
    // 5. Standard vs Itemized Deductions (Schedule A) + Age 65+/Blind Additional Standard Deduction + 20% QBI Deduction
    // Line 12d: a box each for "born before January 2, [year - 64]" and "blind", for you and for your spouse on a joint
    // return. On a separate return the spouse's boxes can be checked only if the spouse "had no income, isn't filing a
    // return, and can't be claimed as a dependent"; head of household (and QSS, whose spouse died before the year) has
    // none. With the taxpayer's date of birth the boxes come from the birth dates and the blind checkboxes; returns
    // without one keep the typed count, capped at 2 boxes, or 4 where the spouse's boxes are allowed. "If you were born on
    // January 1, [year - 64], you are considered to be age 65 at the end of [year]"; for someone who died during the year
    // the instructions send you to Pub. 501, which gives the higher standard deduction only if the person was 65 or older
    // at the time of death (a person reaches 65 on the day before the 65th birthday). Both are in reached65.
    const tpInfo = state.taxpayer || {};
    const spInfo = state.spouse || {};
    const spouseBoxesAllowed = isJointReturn
        || (effectiveStatus === 'married_separate' && !!state.household?.spouseNoIncomeNotFiling && !spInfo.canBeClaimedAsDependent);
    const boxesFor = (p) => (reached65(p, year) === true ? 1 : 0) + (p.blind ? 1 : 0);
    const age65OrBlindCount = tpInfo.dateOfBirth
        ? boxesFor(tpInfo) + (spouseBoxesAllowed ? boxesFor(spInfo) : 0)
        : Math.max(0, Math.min(spouseBoxesAllowed ? 4 : 2, parseInt(String(state.dependents?.age65OrBlindCount), 10) || 0));
    const perBoxAddStdDed = (effectiveStatus === 'single' || effectiveStatus === 'head_of_household')
        ? rules.additionalStdDeduction.unmarried
        : rules.additionalStdDeduction.married;
    const additionalStandardDeduction = age65OrBlindCount * perBoxAddStdDed;
    const regularBasicStandardDeduction = rules.standardDeduction[effectiveStatus];
    // Line 12a: someone can claim you, or your spouse if filing jointly, as a dependent. The Standard Deduction Worksheet
    // for Dependents: line 2 is the greater of $1,300 (2024) / $1,350 (2025, 2026) or earned income + $450; line 4a the
    // smaller of line 2 and the regular amount; line 4b adds the line 12d boxes. Earned income is "Form 1040 line 1z, and
    // Schedule 1, lines 3, 6, 8r, 8t, and 8u minus the amount, if any, on Schedule 1, line 15": here W-2 box 1, Form 4137
    // tips, lines 1b, 1d and 1h, Schedule C and F profit and Schedule 1 lines 8r, 8t and 8u, less half the
    // self-employment tax.
    const claimableFiler = !!tpInfo.canBeClaimedAsDependent || (isJointReturn && !!spInfo.canBeClaimedAsDependent);
    const dependentEarnedIncome = Math.round((wageIncome + unreportedTips + netScheduleCProfit
        + scheduleOneItems.dependentWorksheetEarnedBy.taxpayer + scheduleOneItems.dependentWorksheetEarnedBy.spouse - halfSelfEmploymentTaxDeduction) * 100) / 100;
    // Line 12b: married filing separately and the spouse itemizes. "Your standard deduction is zero, even if you were
    // born before January 2, 1961, or were blind" (2025 instructions, Exception 2).
    const spouseItemizesSeparately = effectiveStatus === 'married_separate' && !!state.household?.spouseItemizes;
    // Line 12c, Exception 3: "If you checked the box on line 12c, your standard deduction is zero, even if you were born
    // before January 2, [year - 64], or were blind." The box is not checked by a dual-status alien who files jointly with
    // a spouse who was a U.S. citizen or resident at the end of the year and chose to be taxed on combined worldwide
    // income (2024: the "you were a dual-status alien" box on the Spouse standard deduction line, same rule).
    const dualStatusNoStandardDeduction = !!tpInfo.dualStatusAlien && !(isJointReturn && !!state.household?.residentElection);
    let standardDeductionRule = 'regular';
    let basicStandardDeduction = regularBasicStandardDeduction;
    if (spouseItemizesSeparately) {
        standardDeductionRule = 'spouse_itemizes';
        basicStandardDeduction = 0;
    }
    else if (dualStatusNoStandardDeduction) {
        standardDeductionRule = 'dual_status_alien';
        basicStandardDeduction = 0;
    }
    else if (claimableFiler) {
        standardDeductionRule = 'dependent';
        const dependentLine2 = Math.max(rules.dependentStandardDeduction.minimum, dependentEarnedIncome + rules.dependentStandardDeduction.earnedIncomeAddOn);
        basicStandardDeduction = Math.min(dependentLine2, regularBasicStandardDeduction);
    }
    const standardDeductionBeforeDisasterLoss = spouseItemizesSeparately || dualStatusNoStandardDeduction ? 0 : Math.round((basicStandardDeduction + additionalStandardDeduction) * 100) / 100;
    // Exception 5 (Form 1040 instructions 2024-2026, line 12e): a net qualified disaster loss (Form 4684 line 15) increases
    // the standard deduction (Schedule A line 16 instructions, Increased Standard Deduction Reporting); when itemizing it
    // goes on Schedule A line 16 instead. Not available when the standard deduction is zero (spouse itemizes on a
    // separate return, dual-status alien).
    // Form 4684 (WP-F8) figures it, and the Schedule A line 15 loss, once a personal-use property row is entered.
    const personalCasualtiesEntered = !!form4684?.hasPersonalProperty;
    const typedDisasterLoss = r2(Math.max(0, Number(state.itemizedDeductions?.netQualifiedDisasterLoss) || 0));
    const typedCasualtyLoss = Math.max(0, Number(state.itemizedDeductions?.casualtyLoss) || 0);
    const netQualifiedDisasterLoss = personalCasualtiesEntered ? form4684.netQualifiedDisasterLoss : typedDisasterLoss;
    const casualtyLoss = personalCasualtiesEntered ? applyForm4684AgiFloor(form4684, agi) : typedCasualtyLoss;
    const incomeProducingPropertyLoss = r2((form4684?.incomeProducingPropertyLoss || 0) + (form4797?.incomeProducingPropertyLoss || 0));
    const casualtyNotes = [...notesOnDamagedAssets, ...(form4684?.notes || [])];
    if (incomeProducingPropertyLoss > 0)
        casualtyNotes.push('Form 4684: the loss on property held for investment is in the federal itemized deductions. The states that allow it on their own itemized deduction schedule read it from here; for New York, include it on Form IT-196.');
    if (typedCasualtyLoss > 0 || typedDisasterLoss > 0) {
        casualtyNotes.push(personalCasualtiesEntered
            ? 'Form 4684: the casualty and disaster losses typed as single amounts are ignored, because the properties are entered.'
            : 'The casualty loss was typed as one amount; the $100 reduction, the 10% floor and the disaster rules are not checked until the properties are entered on Form 4684.');
    }
    const standardDeductionBase = standardDeductionBeforeDisasterLoss > 0 ? r2(standardDeductionBeforeDisasterLoss + netQualifiedDisasterLoss) : 0;
    // Schedule A line 1: medical and dental expenses, with the Medicare premiums deducted from social security benefits
    // (Form SSA-1099; Pub. 915 "Medicare premiums deducted from your benefits").
    const itm = state.itemizedDeductions;
    const ssaMedicarePremiums = r2(extraSources.filter(s => s.type === 'SSA-1099').reduce((t, s) => t + Math.max(0, Number(s.medicarePremiums) || 0), 0));
    const medicalRaw = r2((Number(itm?.medicalExpenses) || 0) + ssaMedicarePremiums);
    const medicalThreshold = 0.075 * agi;
    const allowableMedical = Math.max(0, medicalRaw - medicalThreshold);
    // MAGI for the SALT phase-down and Schedule 1-A phaseouts: Schedule 1-A Part I (2025 and 2026) and the Schedule A State
    // and Local Tax Deduction Worksheet lines 2-4 (2025): AGI (line 1) plus income from Puerto Rico that you excluded (line
    // 2a), the Form 2555 exclusion (2b; the housing exclusion on line 2c has no input) and Form 4563 line 15 (2d).
    const scheduleOneAPartI = {
        '1': r2(agi),
        '2a': r2(Math.max(0, Number(state.otherIncome?.puertoRicoExcludedIncome) || 0)),
        '2b': r2(foreignEarnedExclusion),
        '2d': r2(Math.max(0, Number(state.otherIncome?.americanSamoaExclusionForm4563) || 0)),
    };
    scheduleOneAPartI['2e'] = r2(scheduleOneAPartI['2a'] + scheduleOneAPartI['2b'] + scheduleOneAPartI['2d']);
    scheduleOneAPartI['3'] = r2(scheduleOneAPartI['1'] + scheduleOneAPartI['2e']);
    const obbbaMagi = scheduleOneAPartI['3'];
    const isMfs = effectiveStatus === 'married_separate';
    // Schedule A lines 5a-5c. Line 5a is state and local income taxes (W-2 boxes 17 and 19 plus the other income taxes
    // paid in the year) or, when the box is checked, general sales taxes instead ("You can't deduct both"). Line 5b is
    // the typed real estate tax plus real estate taxes paid from escrow (Form 1098 box 10); line 5c personal property tax.
    const salesTaxElected = !!itm?.salesTaxElection;
    // Box 14 state payroll contributions that are state income tax (CA SDI, NJ UI/WF/SWF, DI and FLI, ...) are added once;
    // one already in box 19 is not added again, and a box 19 amount that is a contribution but not state income tax comes
    // out (WP-P1).
    // A refund of last year's tax paid this year comes out of this year's deduction (Pub. 525 Example 28).
    const incomeTaxesForLine5a = Math.max(0, r2(totalStateTaxWithheld + totalLocalTaxWithheld + Math.max(0, Number(itm?.stateLocalIncomeTaxPaid) || 0)
        + payrollContributions.scheduleALine5aAddition - payrollContributions.scheduleALine5aRemoval - recoveries.refundOfTaxPaidThisYear));
    const scheduleALine5a = salesTaxElected ? Math.max(0, Number(itm?.generalSalesTax) || 0) : incomeTaxesForLine5a;
    // A home used for business or rented: only the personal part of its interest and taxes is on Schedule A
    // (src/home-interest-and-taxes.ts).
    const interestAndTaxesOfHomes = propertiesWithBothUses.map(propertyWithBothUses => divideInterestAndTaxes(propertyWithBothUses, loansOfReturn));
    const realEstateTaxWithHomes = r2((Number(itm?.realEstateTax) || 0) + form1098.realEstateTaxes + interestAndTaxesOfHomes.reduce((totalSoFar, onePropertyDivided) => totalSoFar + onePropertyDivided.taxesAddedToScheduleA, 0));
    const realEstateTax = Math.max(0, realEstateTaxWithHomes);
    propertiesWithBothUses.filter(({ keyOfProperty, mortgageInterestTyped, realEstateTaxesTyped }) => {
        const loansOnThisProperty = loansOfReturn.filter(oneLoanOnHome => oneLoanOnHome.propertySecuringLoan === keyOfProperty);
        return (mortgageInterestTyped > 0 && loansOnThisProperty.some(oneLoanOnHome => oneLoanOnHome.interest > 0)) || (realEstateTaxesTyped > 0 && loansOnThisProperty.some(oneLoanOnHome => oneLoanOnHome.realEstateTaxes > 0));
    }).forEach(({ nameOfProperty }) => notesOnHomes.push({ topicOfNote: 'deductionOfReturn', textOfNote: `Schedule A: the business or rental part of ${nameOfProperty} comes from its Form 1098 and from the interest or taxes typed with it, added together. If they are the same payments, empty the amounts typed there.` }));
    const scheduleALine5c = Math.max(0, Number(itm?.personalPropertyTax) || 0);
    const totalSaltPaid = r2(scheduleALine5a + realEstateTax + scheduleALine5c);
    // Line 5e: $10,000 for 2024; for 2025 and 2026 the State and Local Tax Deduction Worksheet ($40,000 / $40,400 less 30%
    // of MAGI over $500,000 / $505,000, not below $10,000, halved for married filing separately) (src/itemized.ts).
    const saltWorksheet = saltLimitWorksheet(rules.salt, isMfs, obbbaMagi, totalSaltPaid);
    const saltCap = saltWorksheet.limit;
    const allowableSalt = saltWorksheet.deduction;
    // Schedule A lines 8a-8e (src/itemized.ts): Forms 1098 with the Pub. 936 Table 1 qualified loan limit, the typed
    // amount, and the 2026 mortgage insurance premiums.
    const homeMortgage = computeHomeMortgageInterest(year, isMfs, agi, loansOnHomesEntered, Number(itm?.mortgageInterest) || 0, {
        keysOfPropertiesNotQualified: rentalsNotQualifiedHomes, shareInBusinessOrRentalByKey: Object.fromEntries(propertiesWithBothUses.map(({ keyOfProperty, shareInBusiness, shareInRental }) => [keyOfProperty, shareInBusiness + shareInRental])),
    });
    const interestAddedByHomes = r2(interestAndTaxesOfHomes.reduce((totalSoFar, onePropertyDivided) => totalSoFar + Math.max(0, onePropertyDivided.interestAddedToScheduleA), 0));
    const interestTakenOffByHomes = r2(interestAndTaxesOfHomes.reduce((totalSoFar, onePropertyDivided) => totalSoFar + Math.max(0, -onePropertyDivided.interestAddedToScheduleA), 0));
    // Interest typed as one amount is on line 8b, so the business part comes off there first.
    const takenOffLine8b = Math.min(homeMortgage.line8b, interestTakenOffByHomes);
    const takenOffLine8a = Math.min(homeMortgage.line8a, r2(interestTakenOffByHomes - takenOffLine8b));
    homeMortgage.line8b = r2(homeMortgage.line8b - takenOffLine8b);
    homeMortgage.line8a = r2(homeMortgage.line8a - takenOffLine8a + interestAddedByHomes);
    homeMortgage.line8e = r2(homeMortgage.line8a + homeMortgage.line8b + homeMortgage.line8d);
    const mortgageInterest = homeMortgage.line8e;
    if (isReturnItemizing && (realEstateTaxWithHomes < 0 || r2(takenOffLine8a + takenOffLine8b) < interestTakenOffByHomes)) {
        notesOnHomes.push({ topicOfNote: 'deductionOfReturn', textOfNote: 'Schedule A: the business or rental part of a home\'s interest or taxes is more than the amounts entered for Schedule A. The home says that its whole amounts are entered there too. Enter them in the Mortgage Interest and Real Estate Taxes panels, or choose "Only here" with the home.' });
    }
    // The debt limit lowers the interest of a loan. When the same interest is also typed with a home, the typed amount isn't lowered.
    const isLoanWithoutHomeOverLimit = homeMortgage.table1 !== null && homeMortgage.loans.some(oneLoanOnHome => !oneLoanOnHome.propertySecuringLoan && oneLoanOnHome.interest > 0);
    if (isLoanWithoutHomeOverLimit) {
        propertiesWithBothUses.filter(({ mortgageInterestTyped }) => mortgageInterestTyped > 0).forEach(({ nameOfProperty }) => notesOnHomes.push({ topicOfNote: 'deductionOfReturn', textOfNote: `Schedule A: your mortgages are over the debt limit, and the interest typed with ${nameOfProperty} is not reduced for it. If that interest is on one of those mortgages, it is divided wrongly between Schedule A and the business or rental part. In the Mortgage Interest panel, choose ${nameOfProperty} under "Which home the loan is on", and empty the interest and taxes typed with it: the limit is then figured for both.` }));
    }
    // Form 8829 line 10 (2026): the premiums' limit goes by adjusted gross income without the income and deductions of the
    // home's business use.
    const netIncomeFromHome = (keyOfHome) => figuredHomesOfPersons.filter(figuredHomeOfPerson => figuredHomeOfPerson.keyOfHome === keyOfHome)
        .reduce((totalSoFar, figuredHomeOfPerson) => figuredHomeOfPerson.businessesInHome.reduce((totalOfHome, businessInHome) => totalOfHome + businessInHome.incomeFromHomeLines.incomeFromHome - businessInHome.deductionOfBusiness, totalSoFar), 0);
    const premiumShareByProperty = Object.fromEntries(interestAndTaxesOfHomes.filter(({ keyOfProperty }) => keyOfProperty.startsWith('home:') && loansOfReturn.some(oneLoanOnHome => oneLoanOnHome.propertySecuringLoan === keyOfProperty && oneLoanOnHome.mortgageInsurancePremiums > 0))
        .map(({ keyOfProperty }) => [keyOfProperty, premiumShareAllowed(year, isMfs, r2(agi - netIncomeFromHome(keyOfProperty)))]));
    // Schedule A lines 11-14: Pub. 526 Worksheet 2 by category, with carryovers from earlier years (src/itemized.ts).
    const charityCurrent = charityContributions(itm);
    const charityContributed = r2(charityCurrent.cash60 + charityCurrent.noncash50 + charityCurrent.capitalGain30 + charityCurrent.other30 + charityCurrent.capitalGain20);
    const charityWorksheet = charityWorksheet2(agi, charityCurrent, itm?.charityCarryover);
    const charity = charityWorksheet.deduction;
    // 2026+: itemized charitable contributions are deductible only above 0.5% of AGI (IRC §170(b)(1)(I))
    const charityAllowed = Math.round(Math.max(0, charity - rules.itemizedCharityAgiFloor * agi) * 100) / 100;
    const gamblingLossesRaw = Math.max(0, Number(state.itemizedDeductions?.gamblingLosses) || 0);
    // IRC 165(d): through 2025 the losses up to the winnings; from 2026 (P.L. 119-21, section 70114) "90 percent of the
    // amount" of the losses, and still not more than the winnings (2026 draft Schedule A instructions, line 17a). States
    // that keep the older rule read the losses without the 90% part.
    const gamblingLossesWithoutNinetyPercentLimit = Math.min(gamblingWinningsTotal, gamblingLossesRaw);
    const allowableGamblingLosses = Math.min(gamblingWinningsTotal, r2(gamblingLossesRaw * rules.deductibleShareOfGamblingLosses));
    // Pub. 915, Repayment of benefits received in an earlier year (2024, 2025 and 2026 editions): when box 5 of all the
    // Forms SSA-1099 and RRB-1099 totals a negative figure, the part that was benefits included in income in earlier
    // years is an itemized deduction (Schedule A line 16; the 2026 edition says line 17) if it is more than $3,000; at
    // $3,000 or less it is a miscellaneous itemized deduction and "can no longer be deducted". Over $3,000 the IRC 1341
    // credit (method 2) is figured by calculateTaxes as the alternative.
    const ssaSourcesForRepayment = extraSources.filter(s => s.type === 'SSA-1099');
    const ssaNetRepayment = ssaGrossTotal < 0 ? r2(-ssaGrossTotal) : 0;
    const ssaTaxedEarlier = Math.min(ssaNetRepayment, r2(ssaSourcesForRepayment.reduce((t, s) => t + Math.max(0, Number(s.repaymentTaxedEarlier) || 0), 0)));
    const ssaRepaymentTaxDecrease = r2(ssaSourcesForRepayment.reduce((t, s) => t + Math.max(0, Number(s.repaymentTaxDecrease) || 0), 0));
    const claimOfRightEligible = ssaTaxedEarlier > 3000;
    const claimOfRightDeduction = claimOfRightEligible && !opts.claimOfRightCredit ? ssaTaxedEarlier : 0;
    const claimOfRightCredit = claimOfRightEligible && opts.claimOfRightCredit ? ssaRepaymentTaxDecrease : 0;
    const impairmentRelatedWorkExpenses = form2106?.impairmentRelatedWorkExpenses || 0;
    const scheduleALine16 = r2(allowableGamblingLosses + claimOfRightDeduction + netQualifiedDisasterLoss + incomeProducingPropertyLoss + impairmentRelatedWorkExpenses);
    const investmentInterestRaw = Math.max(0, Number(state.itemizedDeductions?.investmentInterest) || 0);
    const netInvFor4952 = Math.max(0, interestIncome + net1099InterestTotal + Math.max(0, allowableCapitalNet));
    const allowableInvestmentInterest = Math.min(netInvFor4952, investmentInterestRaw);
    const totalItemizedBeforeLimit = allowableMedical + allowableSalt + mortgageInterest + charityAllowed + scheduleALine16 + allowableInvestmentInterest + casualtyLoss;
    // Schedule 1-A Additional Deductions (OBBBA, tax years 2025–2028; Form 1040 Line 13b). Available whether or not you itemize.
    const s1a = rules.scheduleOneA;
    const s1aInput = state.additionalDeductions || {};
    const pickThreshold = (t) => (isJointReturn ? t.joint : t.single);
    let tipsDeduction = 0;
    let overtimeDeduction = 0;
    let carLoanInterestDeduction = 0;
    let seniorDeduction = 0;
    let tipsCalc;
    // Part II rows: each W-2 and each trade or business of a person with a valid SSN (src/adjustments.ts).
    const s1aValidSsn = (who) => (((who === 'spouse' ? state.spouse : state.taxpayer) || {}).idType || 'ssn') === 'ssn';
    const scheduleOneATips = () => {
        const employee = w2List.filter(w => s1aValidSsn(ownerOf(w))).map(w => {
            const t = w2QualifiedTips(year, w);
            return { employer: w.employer || 'Employer', owner: ownerOf(w), codes: t.codes, w2Tips: t.w2Tips, form4137Tips: t.form4137Tips, qualified: Math.max(t.w2Tips, t.form4137Tips), note: t.note };
        });
        // Deductions allocable to a business: the owner's half SE tax and line 16 by its share of the owner's
        // self-employment profit, and (for the plan's owner) the line 17 self-employed health insurance deduction.
        const allocable = (who, profit, businessKey) => {
            const share = seProfitBy[who] > 0 ? Math.max(0, profit) / seProfitBy[who] : 0;
            return (seTaxBy[who] / 2 + seRetirementBy[who]) * share + seHealthOfBusiness(who, share, businessKey);
        };
        const tipForm = (src) => (src.type === '1099-NEC' || src.type === '1099-K' || src.type === '1099-MISC' || src.type === 'Schedule F' || src.type === 'Schedule K-1')
            && tippedCodes(src.tippedOccupationCode).listed ? Math.max(0, Number(src.qualifiedTips) || 0) : 0;
        const business = [];
        scheduleC.filter(c => !c.statutoryEmployee && s1aValidSsn(c.owner)).forEach(c => {
            const tips = extraSources.filter(src => Number(src.businessId) === Number(c.id) && src.businessId !== undefined && src.businessId !== '').reduce((t, src) => t + tipForm(src), 0);
            if (tips <= 0)
                return;
            const limit = Math.round(Math.max(0, c.netProfit - allocable(c.owner, c.netProfit, `business:${c.id}`)) * 100) / 100;
            business.push({ name: c.name, owner: c.owner, tips, netIncomeLimit: limit, qualified: Math.min(tips, limit) });
        });
        extraSources.filter(src => unlinkedFormNet.has(src.id) && s1aValidSsn(ownerOf(src))).forEach(src => {
            const tips = tipForm(src);
            if (tips <= 0)
                return;
            const net = unlinkedFormNet.get(src.id) || 0;
            const limit = Math.round(Math.max(0, net - allocable(ownerOf(src), net, `unlinked:${ownerOf(src)}`)) * 100) / 100;
            business.push({ name: src.payer || src.type, owner: ownerOf(src), tips, netIncomeLimit: limit, qualified: Math.min(tips, limit) });
        });
        // Tips on Form 1099-MISC (2026: box 13(a)), a Schedule F farm, or a partnership's Schedule K-1 (WP-F7). The net
        // income limitation is "the net profit (Schedule C, line 31; the total of Schedule E, line 28(g) through 28(k); or
        // Schedule F, line 34)" less the deductions allocable to it (2025 Form 1040 instructions, Schedule 1-A line 5). A
        // Form 1099-MISC amount is other income with no self-employment tax here, so its net is the amount; a K-1's
        // allocable deductions follow its self-employment earnings (box 14 code A).
        extraSources.filter(src => (src.type === '1099-MISC' || src.type === 'Schedule F' || src.type === 'Schedule K-1') && s1aValidSsn(ownerOf(src))).forEach(src => {
            const tips = tipForm(src);
            if (tips <= 0)
                return;
            const owner = ownerOf(src);
            const amount = Math.max(0, Number(src.amount) || 0);
            const limit = src.type === '1099-MISC' ? r2(amount)
                : src.type === 'Schedule F' ? r2(Math.max(0, (scheduleFNetBySource.get(src.id) || 0) - allocable(owner, scheduleFNetBySource.get(src.id) || 0, `unlinked:${owner}`)))
                    : r2(Math.max(0, amount - allocable(owner, Number(src.partnershipSeEarnings) || 0, `k1:${src.id}`)));
            business.push({ name: src.payer || src.type, owner, tips, netIncomeLimit: limit, qualified: Math.min(tips, limit) });
        });
        // A return saved before WP-F5 has one typed amount and none of the details.
        const detailed = w2List.some(w => !!w.tippedOccupationCodes || (w.qualifiedTips !== undefined && w.qualifiedTips !== null) || (Number(w.form4137Tips) || 0) > 0)
            || extraSources.some(src => (Number(src.qualifiedTips) || 0) > 0);
        const typed = Math.max(0, Number(s1aInput.qualifiedTips) || 0);
        return computeQualifiedTips(employee, business, obbbaMagi, s1a.tipsMax, pickThreshold(s1a.tipsOvertimePhaseoutStart), !detailed && typed > 0 ? typed : null);
    };
    let overtimeCalc;
    let carLoanCalc;
    let seniorCalc;
    // Part III rows: W-2s (line 14a) and Forms 1099-NEC / 1099-MISC (line 14b) of people with a valid SSN.
    const scheduleOneAOvertime = () => {
        const rows = [];
        w2List.filter(w => s1aValidSsn(ownerOf(w))).forEach(w => {
            const o = w2QualifiedOvertime(year, w);
            if (o.qualified > 0)
                rows.push({ payer: w.employer || 'Employer', owner: ownerOf(w), line: '14a', qualified: o.qualified, how: o.how });
        });
        extraSources.filter(src => (src.type === '1099-NEC' || src.type === '1099-MISC') && s1aValidSsn(ownerOf(src))).forEach(src => {
            const q = Math.max(0, Number(src.qualifiedOvertime) || 0);
            if (q > 0)
                rows.push({ payer: src.payer || src.type, owner: ownerOf(src), line: '14b', qualified: q, how: src.type });
        });
        const detailed = w2List.some(w => (Number(w.overtimeAmount) || 0) > 0 || (w.box14Items || []).some(i => i.kind === 'qualified_overtime') || w2Box12Entries(w).some(e => e.code === 'TT'))
            || extraSources.some(src => (Number(src.qualifiedOvertime) || 0) > 0);
        const typed = Math.max(0, Number(s1aInput.qualifiedOvertime) || 0);
        return computeQualifiedOvertime(rows, obbbaMagi, pickThreshold(s1a.overtimeMax), pickThreshold(s1a.tipsOvertimePhaseoutStart), !detailed && typed > 0 ? typed : null);
    };
    if (s1a) {
        // Tips, overtime and the senior deduction require a joint return if married, and a valid SSN: "You and/or your
        // spouse who received qualified tips [overtime] must have a valid social security number" (2025 Schedule 1-A).
        // Who received them is not an input, so on a joint return one valid SSN is enough here.
        const filers = isJointReturn ? [state.taxpayer || {}, state.spouse || {}] : [state.taxpayer || {}];
        const validSsnFilers = filers.filter(p => (p.idType || 'ssn') === 'ssn');
        if (!isMfs && validSsnFilers.length > 0) {
            tipsCalc = scheduleOneATips();
            tipsDeduction = tipsCalc.deduction;
            overtimeCalc = scheduleOneAOvertime();
            overtimeDeduction = overtimeCalc.deduction;
        }
        // Part V (src/adjustments.ts): lines 36a and 36b by person, from the dates of birth (and of death) and SSNs.
        seniorCalc = computeSeniorDeduction((isJointReturn ? ['taxpayer', 'spouse'] : ['taxpayer']).map(who => ({ who, info: (who === 'spouse' ? state.spouse : state.taxpayer) || {} })), year, obbbaMagi, s1a.seniorAmount, pickThreshold(s1a.seniorPhaseoutStart), s1a.seniorPhaseoutRate, isMfs, parseInt(String(s1aInput.seniorCount), 10) || 0);
        seniorDeduction = seniorCalc.deduction;
        // Part IV (src/adjustments.ts): no filing status or SSN requirement; one row per vehicle.
        carLoanCalc = computeCarLoanInterest(s1aInput.vehicleLoans, obbbaMagi, s1a.carLoanInterestMax, pickThreshold(s1a.carLoanPhaseoutStart), s1a.carLoanReductionPer1000, Number(s1aInput.carLoanInterest) || 0);
        carLoanInterestDeduction = carLoanCalc.deduction;
    }
    const scheduleOneATotal = Math.round((tipsDeduction + overtimeDeduction + carLoanInterestDeduction + seniorDeduction) * 100) / 100;
    // 2026+: IRC §68 "2/37" limitation — itemized deductions are reduced by 2/37 of the lesser of
    // (a) itemized deductions or (b) taxable income (before this limit, plus itemized deductions) above the 37% bracket start.
    let itemizedLimitationReduction = 0;
    if (rules.itemizedLimitationEnabled && totalItemizedBeforeLimit > 0) {
        const ordinaryBracketsForLimit = rules.brackets[effectiveStatus] || rules.brackets.single;
        const topBracketStart = ordinaryBracketsForLimit[ordinaryBracketsForLimit.length - 1].min;
        const incomeAboveTop = Math.max(0, agi - scheduleOneATotal - topBracketStart);
        itemizedLimitationReduction = Math.round((2 / 37) * Math.min(totalItemizedBeforeLimit, incomeAboveTop) * 100) / 100;
    }
    const totalItemized = Math.round((totalItemizedBeforeLimit - itemizedLimitationReduction) * 100) / 100;
    // 2026+: non-itemizers may deduct cash gifts to charity, "Don't enter more than $1,000 ($2,000 if married filing
    // jointly)" (2026 draft Form 1040 instructions, line 12f), so a qualifying surviving spouse has the $1,000 limit.
    // Noncash gifts and carryovers don't qualify; gifts to 509(a)(3) organizations and donor-advised funds are the user's
    // to leave out of the cash amount.
    const nonItemizerCharityPotential = rules.nonItemizerCharityMax
        ? Math.min(rules.nonItemizerCharityMax[jointOnlyStatus] || 0, charityCurrent.cash60)
        : 0;
    const method = opts.deductionToFigure || state.deductionMethod || 'auto';
    let chosenMethod = 'standard';
    let chosenDeduction = standardDeductionBase;
    if (method === 'auto') {
        if (totalItemized > standardDeductionBase + nonItemizerCharityPotential) {
            chosenMethod = 'itemized';
            chosenDeduction = totalItemized;
        }
        else {
            chosenMethod = 'standard';
            chosenDeduction = standardDeductionBase;
        }
    }
    else if (method === 'itemized') {
        chosenMethod = 'itemized';
        chosenDeduction = totalItemized;
    }
    else {
        chosenMethod = 'standard';
        chosenDeduction = standardDeductionBase;
    }
    const nonItemizerCharityDeduction = chosenMethod === 'standard' ? nonItemizerCharityPotential : 0;
    const additionalDeductionsTotal = Math.round((scheduleOneATotal + nonItemizerCharityDeduction) * 100) / 100;
    const addDedParts = [];
    if (tipsDeduction > 0)
        addDedParts.push(`${formatCurrency(tipsDeduction)} (Tips)`);
    if (overtimeDeduction > 0)
        addDedParts.push(`${formatCurrency(overtimeDeduction)} (Overtime)`);
    if (carLoanInterestDeduction > 0)
        addDedParts.push(`${formatCurrency(carLoanInterestDeduction)} (Car Loan Interest)`);
    if (seniorDeduction > 0)
        addDedParts.push(`${formatCurrency(seniorDeduction)} (Senior 65+)`);
    if (nonItemizerCharityDeduction > 0)
        addDedParts.push(`${formatCurrency(nonItemizerCharityDeduction)} (Non-Itemizer Charity)`);
    const additionalDeductionsCalc = {
        result: additionalDeductionsTotal,
        available: Boolean(s1a),
        magi: obbbaMagi,
        partI: scheduleOneAPartI,
        tipsDeduction,
        overtimeDeduction,
        carLoanInterestDeduction,
        seniorDeduction,
        nonItemizerCharityDeduction,
        total: additionalDeductionsTotal,
        scheduleOneA: scheduleOneATotal,
        tips: tipsCalc,
        overtime: overtimeCalc,
        carLoan: carLoanCalc,
        senior: seniorCalc,
        sourceFields: [
            'input-s1a-tips',
            'input-s1a-overtime',
            'input-s1a-car-loan',
            'input-s1a-seniors',
            ...(nonItemizerCharityDeduction > 0 ? ['input-itemized-charity'] : []),
            'calc-agi'
        ],
        generalFormula: s1a
            ? 'Line 13b Additional Deductions = Schedule 1-A (Tips + Overtime + Car Loan Interest + Senior 65+, each reduced by MAGI phaseouts)' + (rules.nonItemizerCharityMax ? ' + Non-Itemizer Charity' : '')
            : 'Schedule 1-A Additional Deductions are not available before tax year 2025',
        pluggedFormula: addDedParts.length > 0
            ? `Line 13b = ${addDedParts.join(' + ')} = ${formatCurrency(additionalDeductionsTotal)}`
            : 'Line 13b Additional Deductions = $0'
    };
    // Form 8995: 20% Qualified Business Income (QBI) Deduction (Form 1040 Line 13a)
    const netLtcgEligible = (allowableCapitalNet > 0 && ltGain > 0)
        ? Math.min(allowableCapitalNet, ltGain)
        : 0;
    // Form 8995 line 11: taxable income before the QBI deduction = AGI − Line 12 − Line 13b
    const taxableIncomeBeforeQbi = Math.max(0, agi - chosenDeduction - additionalDeductionsTotal);
    // Form 8995 / 8995-A (src/qbi.ts). Each trade or business is a row: every Schedule C (statutory employee wages are QBI;
    // other W-2 wages are not), the Forms 1099-NEC / 1099-K / Schedule F amounts not linked to a business (one row per
    // person), and each Schedule K-1 (its section 199A QBI, or the K-1 amount on returns entered before that field).
    // The deductions attributable to the business (half SE tax, the SE retirement plan deduction and SE health
    // insurance) reduce its QBI in proportion to its share of the owner's self-employment profit.
    const qbiAllocable = (who, part, businessKey) => {
        const share = seProfitBy[who] > 0 ? Math.max(0, part) / seProfitBy[who] : 0;
        return (seTaxBy[who] / 2 + seRetirementBy[who]) * share + seHealthOfBusiness(who, share, businessKey);
    };
    const qbiBusinesses = [];
    const pooledSe = { taxpayer: seProfitBy.taxpayer, spouse: seProfitBy.spouse };
    scheduleC.forEach(c => {
        const b = businesses.find(x => Number(x.id) === Number(c.id));
        if (!c.statutoryEmployee)
            pooledSe[c.owner] -= c.netProfit;
        qbiBusinesses.push({
            name: c.name || 'Schedule C',
            // Form 4797 ordinary gain or loss of the business is qualified business income; its capital gain is not.
            qbi: r2(c.netProfit + form4797OrdinaryAndCapital(`business:${c.id}`).ordinary - (c.statutoryEmployee ? 0 : qbiAllocable(c.owner, c.netProfit, `business:${c.id}`))),
            w2Wages: Math.max(0, Number(b?.qbiW2Wages) || 0),
            ubia: Math.max(0, Number(b?.qbiUbia) || 0),
            sstb: !!b?.sstb,
            active: !b?.notMaterialParticipation,
        });
    });
    scheduleF.forEach(f => {
        const row = farmRows.find(x => x.id === f.id);
        pooledSe[f.owner] -= f.netProfit;
        qbiBusinesses.push({
            name: `Schedule F: ${f.name}`, qbi: r2(f.netProfit + form4797OrdinaryAndCapital(`farm:${f.id}`).ordinary - qbiAllocable(f.owner, f.netProfit, `farm:${f.id}`)),
            w2Wages: Math.max(0, Number(row?.qbiW2Wages) || 0), ubia: Math.max(0, Number(row?.qbiUbia) || 0), sstb: false, active: !f.isPassive,
        });
    });
    extraSources.filter(src => src.type === 'Schedule K-1').forEach(src => {
        const who = ownerOf(src);
        const seEarnings = Number(src.partnershipSeEarnings) || 0;
        pooledSe[who] -= seEarnings;
        const qbi = src.k1Qbi !== undefined && src.k1Qbi !== null && String(src.k1Qbi) !== '' ? Number(src.k1Qbi) || 0 : Number(src.amount) || 0;
        qbiBusinesses.push({
            name: src.payer || 'Schedule K-1',
            qbi: r2(qbi - qbiAllocable(who, seEarnings, `k1:${src.id}`)),
            w2Wages: Math.max(0, Number(src.k1W2Wages) || 0),
            ubia: Math.max(0, Number(src.k1Ubia) || 0),
            sstb: !!src.sstb,
            active: !src.k1Passive,
        });
    });
    ['taxpayer', 'spouse'].forEach(who => {
        // Statutory employee wages (W-2 box 13) with no Schedule C row of their own are that person's Schedule C line 1.
        const statutory = statutoryInBusiness[who] ? 0 : w2Summary.statutoryWages[who];
        if (statutory > 0)
            qbiBusinesses.push({ name: 'Statutory employee wages', qbi: r2(statutory), w2Wages: 0, ubia: 0, sstb: false, active: true });
        const net = r2(pooledSe[who]);
        if (Math.abs(net) < 0.005)
            return;
        qbiBusinesses.push({ name: 'Self-employment not linked to a business', qbi: r2(net - qbiAllocable(who, net, `unlinked:${who}`)), w2Wages: 0, ubia: 0, sstb: false, active: true });
    });
    // Instructions for Form 8995: losses suspended by section 461(l) "are not included in your QBI for the year". The
    // excess business loss is shared among the businesses with a loss in proportion to it.
    let shareOfBusinessLossesNotAllowed = 0;
    if (form461?.isUsedOnReturn && form461.excessBusinessLoss > 0) {
        const activityNets = [
            ...scheduleC.map(c => c.netProfit + form4797OrdinaryAndCapital(`business:${c.id}`).ordinary),
            ...scheduleF.map(f => f.netProfit + form4797OrdinaryAndCapital(`farm:${f.id}`).ordinary),
            ...(rentalPropertyResults || []).filter(p => !rentalPropertyRows.find(r => r.id === p.id)?.notTradeOrBusiness).map(p => rentalAmountOnReturn(p) + form4797OrdinaryAndCapital(`rental:${p.id}`).ordinary),
            ...extraSources.filter(src => src.type === 'Schedule K-1' && !src.k1NotTradeOrBusiness).map(src => k1AmountOnReturn.get(src.id) || 0),
            form461.lines['8'],
        ];
        const businessLosses = activityNets.reduce((t, net) => t + Math.max(0, -net), 0);
        if (businessLosses > 0)
            shareOfBusinessLossesNotAllowed = Math.min(1, form461.excessBusinessLoss / businessLosses);
    }
    if (shareOfBusinessLossesNotAllowed > 0)
        qbiBusinesses.forEach(b => { if (b.qbi < 0)
            b.qbi = r2(b.qbi * (1 - shareOfBusinessLossesNotAllowed)); });
    const qbiCalc = computeQbiDeduction({
        year,
        status: isJointReturn ? 'joint' : (effectiveStatus === 'married_separate' ? 'mfs' : 'other'),
        businesses: qbiBusinesses,
        reitPtp: section199aDividendsTotal,
        // Instructions for Form 8995-A: an excess business loss of an earlier year counts in QBI in the year it is deducted.
        priorQbiLoss: r2(Math.max(0, Number(state.otherIncome?.qbiLossCarryforward) || 0) + (opts.netOperatingLossDeduction?.losses || []).reduce((t, loss) => t + loss.qualifiedBusinessLossDeducted, 0)),
        priorReitPtpLoss: Math.max(0, Number(state.otherIncome?.reitPtpLossCarryforward) || 0),
        taxableIncomeBeforeQbi,
        netCapitalGainPlusQd: qualifiedDividendsTotal + netLtcgEligible,
    });
    const qbiDeduction = qbiCalc.deduction;
    const isItemizedBetter = totalItemized > standardDeductionBase + nonItemizerCharityPotential;
    const savingsOverAlternate = Math.abs(totalItemized - standardDeductionBase - nonItemizerCharityPotential);
    const itemizedCalc = {
        result: totalItemized,
        sourceFields: [
            'input-itemized-medical',
            'input-itemized-salt',
            'input-itemized-mortgage',
            'input-itemized-charity',
            'calc-agi',
            'select-filing-status'
        ],
        generalFormula: `Schedule A Itemized Total = Medical (>7.5% AGI) + SALT (capped at ${formatCurrency(saltCap)}) + Mortgage Interest + Charity${rules.itemizedCharityAgiFloor > 0 ? ' (above 0.5% AGI floor)' : ''}${itemizedLimitationReduction > 0 ? ' − 2/37 Limitation' : ''}`,
        pluggedFormula: `Schedule A Total = ${formatCurrency(allowableMedical)} (Medical) + ${formatCurrency(allowableSalt)} (SALT) + ${formatCurrency(mortgageInterest)} (Mortgage) + ${formatCurrency(charityAllowed)} (Charity)${allowableGamblingLosses > 0 ? ` + ${formatCurrency(allowableGamblingLosses)} (Gambling Loss)` : ''}${claimOfRightDeduction > 0 ? ` + ${formatCurrency(claimOfRightDeduction)} (Social Security Repayment)` : ''}${itemizedLimitationReduction > 0 ? ` − ${formatCurrencyExact(itemizedLimitationReduction)} (2/37 Limit)` : ''} = ${formatCurrency(totalItemized)}`,
        isItemizedBetter,
        totalItemized,
        totalItemizedDeductions: totalItemized,
        allowableMedical,
        medicalDeductible: allowableMedical,
        allowableSalt,
        saltDeduction: allowableSalt,
        mortgage: r2(homeMortgage.line8a + homeMortgage.line8b),
        charity: charityContributed,
        standardDeductionAmount: standardDeductionBase,
        standardDeduction: standardDeductionBase,
        qbiDeduction,
        chosenDeduction,
        chosenMethod,
        savingsOverAlternate,
        saltCap,
        saltPaid: totalSaltPaid,
        charityAllowed,
        itemizedLimitationReduction,
        standardDeductionBoxes: age65OrBlindCount,
        standardDeductionRule,
        basicStandardDeduction,
        dependentEarnedIncome,
        netQualifiedDisasterLossInStandardDeduction: chosenMethod === 'standard' && netQualifiedDisasterLoss > 0 && standardDeductionBase > 0 ? netQualifiedDisasterLoss : undefined,
        scheduleALines: {
            '1': medicalRaw, '2': agi, '3': r2(medicalThreshold), '4': r2(allowableMedical),
            '5a': scheduleALine5a, '5b': realEstateTax, '5c': scheduleALine5c, '5d': totalSaltPaid, '5e': allowableSalt, '6': 0, '7': allowableSalt,
            '8a': homeMortgage.line8a, '8b': homeMortgage.line8b, '8d': homeMortgage.line8d, '8e': mortgageInterest,
            '9': allowableInvestmentInterest, '10': r2(mortgageInterest + allowableInvestmentInterest),
            '13': charityWorksheet.carryoverDeducted, '14': charityAllowed, '15': casualtyLoss,
            // Line 16 holds both the gambling losses and the social security repayment; '16' stays the gambling losses
            // that state modules read (NC), and 'line16_1341' is the repayment, so line 16 = '16' + 'line16_1341'.
            '16': allowableGamblingLosses, 'line16_gambling_losses_without_90_percent_limit': gamblingLossesWithoutNinetyPercentLimit, 'line16_1341': claimOfRightDeduction, 'line16_disaster': chosenMethod === 'itemized' ? netQualifiedDisasterLoss : 0, 'line16_income_producing_casualty': incomeProducingPropertyLoss,
            'line16_impairment_related_work_expenses': impairmentRelatedWorkExpenses,
            '17': totalItemized,
        },
        saltWorksheet,
        homeMortgage,
        charityWorksheet
    };
    const isLargerDeductionTaken = !opts.deductionToFigure && (state.deductionMethod || 'auto') === 'auto';
    const deductionCalc = {
        result: chosenDeduction,
        sourceFields: chosenMethod === 'itemized'
            ? ['calc-itemized-deductions', 'select-filing-status']
            : ['select-filing-status', 'select-tax-year'],
        generalFormula: `Form 1040 Line 12 Deduction = ${isLargerDeductionTaken ? 'max(Standard Deduction, Schedule A Itemized Total)' : (chosenMethod === 'itemized' ? 'Schedule A Itemized Total' : 'Standard Deduction')}${qbiDeduction > 0 ? ' (+ Line 13 20% QBI Deduction)' : ''}`,
        pluggedFormula: `Line 12 Deduction = ${isLargerDeductionTaken ? `max(Standard: ${formatCurrency(standardDeductionBase)}, Itemized: ${formatCurrency(totalItemized)}) = ` : ''}${formatCurrency(chosenDeduction)} (${chosenMethod === 'itemized' ? 'Itemized Applied' : 'Standard Applied'})${qbiDeduction > 0 ? ` + Line 13 QBI Deduction: ${formatCurrencyExact(qbiDeduction)}` : ''}`
    };
    // 6. Taxable Income - Line 15 on Form 1040 (AGI − Line 12 Deduction − Line 13a QBI Deduction − Line 13b Additional Deductions)
    const taxableIncome = Math.round(Math.max(0, agi - chosenDeduction - qbiDeduction - additionalDeductionsTotal) * 100) / 100;
    // Form 1040 lines 12e-14 as each year's form numbers them: through 2025, 12e the standard or itemized deduction, 13a QBI
    // and 13b Schedule 1-A; for 2026, 12f the non-itemizer charitable deduction, 13a Schedule 1-A and 13b
    // QBI.
    const deductionLines = year >= 2026
        ? { '12e': chosenDeduction, '12f': nonItemizerCharityDeduction, '13a': scheduleOneATotal, '13b': qbiDeduction }
        : { '12e': chosenDeduction, '13a': qbiDeduction, '13b': scheduleOneATotal };
    deductionLines['14'] = r2(chosenDeduction + qbiDeduction + additionalDeductionsTotal);
    // Capital loss carried to next year (Capital Loss Carryover Worksheet on this year's Schedule D and line 15).
    const carryoverOut = capitalLossCarryover(agi - chosenDeduction - qbiDeduction - additionalDeductionsTotal, scheduleD.lines);
    if (carryoverOut)
        scheduleD.carryoverToNextYear = carryoverOut;
    const taxableIncomeExtras = `${qbiDeduction > 0 ? ` − ${formatCurrencyExact(qbiDeduction)} QBI` : ''}${additionalDeductionsTotal > 0 ? ` − ${formatCurrency(additionalDeductionsTotal)} Line 13b` : ''}`;
    const taxableIncomeCalc = {
        result: taxableIncome,
        sourceFields: ['calc-agi', 'calc-standard-deduction', ...(additionalDeductionsTotal > 0 ? ['calc-additional-deductions'] : [])],
        generalFormula: (qbiDeduction > 0 || additionalDeductionsTotal > 0)
            ? `Taxable Income = max(0, AGI − Line 12 Deduction${qbiDeduction > 0 ? ' − Line 13a QBI Deduction' : ''}${additionalDeductionsTotal > 0 ? ' − Line 13b Additional Deductions' : ''})`
            : 'Taxable Income = max(0, AGI − Deductions)',
        pluggedFormula: `Taxable Income = max(0, ${formatCurrencyExact(agi)} − ${formatCurrency(chosenDeduction)}${taxableIncomeExtras}) = ${formatCurrencyExact(taxableIncome)}`
    };
    // 7. Federal Income Tax (Form 1040 line 16): Tax Table under $100,000, Tax Computation Worksheet, or the Qualified
    // Dividends and Capital Gain Tax Worksheet / Schedule D Tax Worksheet (25% and 28% gains), worked line by line.
    const brackets = rules.brackets[effectiveStatus] || rules.brackets.single;
    const ltcgBrackets = rules.ltcgBrackets[effectiveStatus] || rules.ltcgBrackets.single;
    // Schedule D lines 15 and 16. The one carryover input is subtracted as a short-term carryover (line 6), so line 15 is the
    // long-term total (see FED.schD.netting).
    const scheduleDLine15 = scheduleD.lines['15'];
    const scheduleDLine16 = netGainLoss;
    const line16 = computeLine16Tax({
        taxableIncome,
        qualifiedDividends: qualifiedDividendsTotal,
        scheduleDLine15,
        scheduleDLine16,
        scheduleDLine18: collectiblesGain,
        scheduleDLine19: unrecaptured1250Gain,
        brackets,
        ltcgBrackets
    });
    const ordinaryTaxableIncome = line16.ordinaryIncome;
    const preferentialIncome = Math.max(0, taxableIncome - ordinaryTaxableIncome);
    const ordinaryTax = line16.ordinaryTax;
    const collectiblesTax = line16.collectiblesTax;
    const unrecaptured1250Tax = line16.unrecaptured1250Tax;
    // Form 8615 (WP-F8): the tax of a child with unearned income over $2,600 (2024) / $2,700, figured only when the
    // parent's taxable income is entered. Who Must File: not a joint return, a parent alive at the end of the year, and
    // under 18, or 18 or a full-time student 19-23 whose earned income was not more than half of their support (the age
    // from the date of birth; a person is a year older the day before a birthday, so January 1 birthdays count the year
    // before, as the instructions' chart shows).
    const form8615Facts = state.dependents?.form8615Facts;
    let form8615;
    let form8615WithScheduleJ;
    // Schedule J (WP-F8): farm and fishing income averaged over the three years before. `scheduleJTax` figures it for an
    // amount of taxable income, because Form 8615 line 15 uses it as a worksheet on line 14.
    const scheduleJFacts = state.otherIncome?.scheduleJFacts;
    const scheduleJNotes = [];
    const taxAtStatus = (status, t) => {
        const core = normalizeFilingStatus(status);
        return computeLine16Tax({
            taxableIncome: t.taxableIncome, qualifiedDividends: t.qualifiedDividends,
            scheduleDLine15: t.netCapitalGain, scheduleDLine16: t.netCapitalGain,
            scheduleDLine18: t.rate28Gain, scheduleDLine19: t.unrecaptured1250Gain, scheduleDLine19ForLine35: t.scheduleDLine19ForLine35,
            brackets: rules.brackets[core] || rules.brackets.single, ltcgBrackets: rules.ltcgBrackets[core] || rules.ltcgBrackets.single,
        });
    };
    const scheduleJFor = (amounts) => computeScheduleJ({
        year, filingStatus, facts: scheduleJFacts || {}, thisYear: amounts,
        taxThisYear: t => taxAtStatus(filingStatus, t).tax,
        taxInBaseYear: (baseYear, status, t) => {
            const core = normalizeFilingStatus(status);
            const bands = baseYearRateBands(baseYear, core) || { brackets: TAX_CONSTANTS[baseYear].brackets[core], ltcgBrackets: TAX_CONSTANTS[baseYear].ltcgBrackets[core] };
            return computeLine16Tax({
                taxableIncome: t.taxableIncome, qualifiedDividends: t.qualifiedDividends, scheduleDLine15: t.netCapitalGain, scheduleDLine16: t.netCapitalGain,
                scheduleDLine18: t.rate28Gain, scheduleDLine19: t.unrecaptured1250Gain, ...bands, useTaxRateSchedules: true,
            }).tax;
        },
    });
    let scheduleJ;
    if (hasScheduleJFacts(scheduleJFacts) && scheduleJFacts) {
        const missing = missingScheduleJBaseYears(year, scheduleJFacts);
        if (missing.length > 0) {
            scheduleJNotes.push(`Schedule J: enter the taxable income and the tax of ${missing.join(', ')} to figure the tax with farm income averaging. Until then the tax is figured without it.`);
        }
        else {
            scheduleJ = scheduleJFor({
                taxableIncome, qualifiedDividends: qualifiedDividendsTotal,
                netCapitalGain: scheduleDLine15 > 0 && scheduleDLine16 > 0 ? Math.min(scheduleDLine15, scheduleDLine16) : 0,
                rate28Gain: Math.max(0, collectiblesGain), unrecaptured1250Gain: Math.max(0, unrecaptured1250Gain),
            });
            const elected = Number(scheduleJFacts.electedFarmIncome) || 0;
            if (elected > scheduleJ.lines['2a'])
                scheduleJNotes.push(`Schedule J line 2a: the elected farm income can't be more than taxable income, so ${formatCurrencyExact(scheduleJ.lines['2a'])} is used.`);
            const farmIncomeOnReturn = r2(scheduleF.reduce((t, f) => {
                const sales = form4797OrdinaryAndCapital(`farm:${f.id}`);
                return t + f.netProfit + sales.ordinary + sales.capital;
            }, 0));
            if (scheduleF.length > 0 && scheduleJ.lines['2a'] > farmIncomeOnReturn)
                scheduleJNotes.push(`Schedule J line 2a: the farms on this return show ${formatCurrencyExact(farmIncomeOnReturn)}, less than the elected farm income. Check that the rest is farm or fishing income reported elsewhere, less its deductions.`);
        }
    }
    const form8615Notes = [];
    {
        const dob = tpInfo.dateOfBirth;
        let ageAtYearEnd;
        if (dob && /^\d{4}-\d{2}-\d{2}$/.test(dob)) {
            const [by, bm, bd] = dob.split('-').map(Number);
            ageAtYearEnd = year - by + ((bm === 1 && bd === 1) ? 1 : 0);
        }
        const ageTestFails = ageAtYearEnd !== undefined && (ageAtYearEnd >= 24
            || (ageAtYearEnd >= 19 && tpInfo.fullTimeStudent === false)
            || (ageAtYearEnd >= 19 && ageAtYearEnd <= 23 && tpInfo.fullTimeStudent !== true)
            || (ageAtYearEnd >= 18 && tpInfo.earnedLessThanHalfSupport === false));
        const mayApply = !isJointReturn && tpInfo.parentAliveAtYearEnd !== false && !ageTestFails;
        const earnedIncome = r2(incomeLines['1z'] + Math.max(0, schedule1Lines['3'] || 0) + Math.max(0, schedule1Lines['6'] || 0));
        const childInput = {
            year: year, childFilingStatus: filingStatus, adjustedGrossIncome: agi, totalIncome: incomeLines['9'], earnedIncome,
            earlyWithdrawalPenalty,
            alternateWorksheetAddBack: r2(Math.max(0, -(schedule1Lines['3'] || 0)) + Math.max(0, -(schedule1Lines['6'] || 0)) + (opts.netOperatingLossDeduction?.deduction || 0) + foreignEarnedExclusion),
            itemizes: chosenMethod === 'itemized', deduction: chosenDeduction, taxableIncome,
            qualifiedDividends: qualifiedDividendsTotal,
            netCapitalGain: scheduleDLine15 > 0 && scheduleDLine16 > 0 ? Math.min(scheduleDLine15, scheduleDLine16) : 0,
            rate28Gain: collectiblesGain, unrecaptured1250Gain, regularTax: r2(line16.tax), regularTaxMethod: line16.method,
        };
        if (mayApply && hasForm8615ParentFacts(form8615Facts)) {
            form8615 = computeForm8615(childInput, form8615Facts || {}, (status, t) => taxAtStatus(status, t));
            // The child's own Schedule J: line 17 is its tax, and line 15 uses it as a worksheet with line 14 on line 1.
            if (scheduleJ && form8615.applies) {
                form8615WithScheduleJ = computeForm8615({ ...childInput, regularTax: scheduleJ.tax, regularTaxMethod: 'schedule_j' }, form8615Facts || {}, (status, t, line) => (line === '15' ? { tax: scheduleJFor(t).tax, method: 'schedule_j' } : taxAtStatus(status, t)));
            }
        }
        else if (hasForm8615ParentFacts(form8615Facts)) {
            form8615Notes.push(`Form 8615: the parent's facts are entered but the form does not apply (${isJointReturn ? 'a joint return' : tpInfo.parentAliveAtYearEnd === false ? 'no parent was alive at the end of the year' : 'the age, student and support test is not met'}); the tax is figured the normal way.`);
        }
        else if (mayApply && ageAtYearEnd !== undefined && ageAtYearEnd < 24) {
            // Without the parent's facts the form can't be figured; say so when line 1 is over the threshold.
            const probe = computeForm8615(childInput, {}, () => ({ tax: 0, method: 'tax_table' }));
            if (probe.lines['3'] > 0 && probe.lines['5'] > 0) {
                form8615Notes.push(`Form 8615: the unearned income (${formatCurrencyExact(probe.lines['1'])}) is over ${formatCurrency(FORM_8615_THRESHOLDS[year].threshold)}, so Form 8615 may be required; enter the parent's taxable income and tax to figure line 16 at the parent's rate. Line 16 is figured at the child's rate until then.`);
            }
        }
    }
    const taxWithoutAveraging = form8615?.applies ? form8615.tax : r2(line16.tax);
    // "Your tax may be less if you figure it using the 2025 Tax Table": the election is made only when it lowers line 16.
    const taxWithAveraging = form8615WithScheduleJ ? form8615WithScheduleJ.tax : scheduleJ?.tax;
    const usesScheduleJ = taxWithAveraging !== undefined && taxWithAveraging < taxWithoutAveraging;
    const tentativeTax = usesScheduleJ ? taxWithAveraging : taxWithoutAveraging;
    if (usesScheduleJ && form8615WithScheduleJ)
        form8615 = form8615WithScheduleJ;
    if (form8615)
        form8615Notes.push(...form8615.notes);
    if (scheduleJ) {
        scheduleJNotes.push(usesScheduleJ
            ? `Schedule J: averaging ${formatCurrencyExact(scheduleJ.lines['2a'])} of farm or fishing income gives a line 16 tax of ${formatCurrencyExact(tentativeTax)} instead of ${formatCurrencyExact(taxWithoutAveraging)}. Attach Schedule J and keep it: the next three years need its lines 3, 4, 11, 12, 15 and 16.`
            : `Schedule J: averaging gives ${formatCurrencyExact(taxWithAveraging)}, not less than the tax without it (${formatCurrencyExact(taxWithoutAveraging)}), so it is not used. Do not attach Schedule J. A smaller elected amount may still lower the tax.`);
    }
    // Shown as the part of line 16 above the tax on ordinary income (also when the worksheet's last line takes the regular
    // tax on all taxable income because it is smaller).
    const preferentialTax = Math.round(Math.max(0, taxWithoutAveraging - ordinaryTax) * 100) / 100;
    const ordinaryTableRow = ordinaryTaxableIncome > 0 && ordinaryTaxableIncome < TAX_TABLE_LIMIT ? taxTableRow(ordinaryTaxableIncome) : undefined;
    // The bracket breakdown is figured on the amount the tax is taken from: the Tax Table row midpoint under $100,000.
    const bracketBasis = ordinaryTableRow ? (ordinaryTableRow.atLeast + ordinaryTableRow.lessThan) / 2 : ordinaryTaxableIncome;
    const bracketDetails = [];
    const bracketFormulaParts = [];
    let remainingOrdinary = bracketBasis;
    for (let i = 0; i < brackets.length; i++) {
        const b = brackets[i];
        const bracketWidth = b.max === Infinity ? Infinity : b.max - b.min;
        if (bracketBasis > b.min) {
            const taxableInBracket = Math.min(bracketBasis, b.max) - b.min;
            const taxFromBracket = taxableInBracket * b.rate;
            const remBefore = remainingOrdinary;
            remainingOrdinary = Math.max(0, remainingOrdinary - taxableInBracket);
            const maxLabel = b.max === Infinity ? '+' : ` to ${formatCurrency(b.max)}`;
            bracketDetails.push({
                bracketIndex: i + 1,
                rate: b.rate,
                ratePercent: formatPercent(b.rate),
                range: `${formatCurrency(b.min)}${maxLabel}`,
                taxableAmount: taxableInBracket,
                taxAmount: taxFromBracket,
                formula: `${formatCurrency(taxableInBracket)} × ${formatPercent(b.rate)} = ${formatCurrency(taxFromBracket)}`,
                bracketWidth,
                remainingBefore: remBefore,
                remainingAfter: remainingOrdinary
            });
            bracketFormulaParts.push(`(${formatCurrency(taxableInBracket)} × ${formatPercent(b.rate)})`);
        }
        else {
            bracketDetails.push({
                bracketIndex: i + 1,
                rate: b.rate,
                ratePercent: formatPercent(b.rate),
                range: `${formatCurrency(b.min)}${b.max === Infinity ? '+' : ` to ${formatCurrency(b.max)}`}`,
                taxableAmount: 0,
                taxAmount: 0,
                formula: `$0 × ${formatPercent(b.rate)} = $0`,
                bracketWidth,
                remainingBefore: 0,
                remainingAfter: 0
            });
        }
    }
    const prefFormulaParts = [];
    const W = line16.lines;
    if (line16.method === 'qdcg_worksheet') {
        if (W[17] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[17])} × 15%)`);
        if (W[20] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[20])} × 20%)`);
    }
    else if (line16.method === 'schedule_d_worksheet') {
        if (W[30] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[30])} × 15%)`);
        if (W[33] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[33])} × 20%)`);
        if (W[39] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[39])} Sec. 1250 × 25%)`);
        if (W[42] > 0)
            prefFormulaParts.push(`(${formatCurrency(W[42])} Collectibles × 28%)`);
    }
    const regularTaxWins = (line16.method === 'qdcg_worksheet' && W[24] < W[23]) || (line16.method === 'schedule_d_worksheet' && W[46] < W[45]);
    const ordinaryLabel = ordinaryTableRow
        ? `Tax Table row ${formatCurrency(ordinaryTableRow.atLeast)}–${formatCurrency(ordinaryTableRow.lessThan)}`
        : 'Tax Computation Worksheet';
    // Line 16 also holds the Form 8814 line 15 tax (box 1) and the Form 4972 tax (box 2).
    const lumpSumTax = opts.form4972?.tax || 0;
    const taxBeforeCredits = r2(tentativeTax + (form8814?.tax || 0) + lumpSumTax);
    const taxBeforeCreditsCalc = {
        result: taxBeforeCredits,
        sourceFields: ['calc-taxable-income', 'select-filing-status'],
        generalFormula: preferentialIncome > 0
            ? `Line 16 = smaller of (${ordinaryTaxableIncome < TAX_TABLE_LIMIT ? 'Tax Table' : 'Tax Computation Worksheet'} tax on ordinary income + 0% / 15% / 20%${line16.method === 'schedule_d_worksheet' ? ' / 25% / 28%' : ''} capital gain tax) or regular tax on all taxable income (${line16.method === 'schedule_d_worksheet' ? 'Schedule D Tax Worksheet' : 'Qualified Dividends and Capital Gain Tax Worksheet'})`
            : (taxableIncome < TAX_TABLE_LIMIT
                ? 'Line 16 = Tax Table amount for the $50 row (smaller rows under $3,000) that holds taxable income'
                : 'Line 16 = Tax Computation Worksheet (∑ Taxable Income in Bracket i × Bracket Rate i)'),
        pluggedFormula: preferentialIncome > 0
            ? `${ordinaryLabel}: ${formatCurrencyExact(ordinaryTax)} on ${formatCurrency(ordinaryTaxableIncome)} + Capital Gain Rates (${prefFormulaParts.length > 0 ? prefFormulaParts.join(' + ') : '0%'})${regularTaxWins ? ` → regular tax on all taxable income is smaller: ${formatCurrencyExact(taxBeforeCredits)}` : ` = ${formatCurrencyExact(taxBeforeCredits)}`}`
            : (ordinaryTableRow
                ? `${ordinaryLabel} (tax on the ${formatCurrency(bracketBasis)} midpoint: ${bracketFormulaParts.join(' + ') || '$0'}, rounded) = ${formatCurrencyExact(taxBeforeCredits)}`
                : (bracketFormulaParts.length > 0
                    ? `Tentative Tax = ${bracketFormulaParts.join(' + ')} = ${formatCurrencyExact(taxBeforeCredits)}`
                    : `Tentative Tax = $0 × 10% = $0`)),
        brackets: bracketDetails,
        qualifiedDividendsTotal,
        preferentialIncome,
        preferentialTax,
        ordinaryTaxableIncome,
        ordinaryTax,
        collectiblesTax,
        unrecaptured1250Tax,
        method: line16.method,
        worksheetLines: line16.lines,
        taxTableRow: ordinaryTableRow,
        capitalGainRateTax: line16.capitalGainRateTax
    };
    if (usesScheduleJ && scheduleJ) {
        const J = scheduleJ.lines;
        taxBeforeCreditsCalc.generalFormula = 'Line 16 = Schedule J line 23: tax on income without the elected farm income + tax on a third of it in each of the three years before - the tax of those years';
        taxBeforeCreditsCalc.pluggedFormula = `Schedule J: line 4 ${formatCurrencyExact(J['4'])} + line 8 ${formatCurrencyExact(J['8'])} + line 12 ${formatCurrencyExact(J['12'])} + line 16 ${formatCurrencyExact(J['16'])} - line 22 ${formatCurrencyExact(J['22'])} = ${formatCurrencyExact(J['23'])}`;
    }
    if (form8615?.applies) {
        const F = form8615.lines;
        taxBeforeCreditsCalc.generalFormula = 'Line 16 = Form 8615 line 18: larger of (child\'s share of the tax at the parent\'s rate on net unearned income + tax on the rest at the child\'s rate) or the tax on all taxable income at the child\'s rate';
        taxBeforeCreditsCalc.pluggedFormula = `Form 8615: line 13 ${formatCurrencyExact(F['13'])} + line 15 ${formatCurrencyExact(F['15'])} = ${formatCurrencyExact(F['16'])}; line 17 ${formatCurrencyExact(F['17'])}; line 18 = ${formatCurrencyExact(F['18'])}`;
    }
    if (form8814 && form8814.tax > 0) {
        taxBeforeCreditsCalc.generalFormula += ' + Form 8814 line 15 (box 1)';
        taxBeforeCreditsCalc.pluggedFormula += `; + Form 8814 tax ${formatCurrencyExact(form8814.tax)} = ${formatCurrencyExact(r2(taxBeforeCredits - lumpSumTax))}`;
    }
    if (lumpSumTax > 0) {
        taxBeforeCreditsCalc.generalFormula += ' + Form 4972 tax on lump-sum distributions (box 2)';
        taxBeforeCreditsCalc.pluggedFormula += `; + Form 4972 tax ${formatCurrencyExact(lumpSumTax)} = ${formatCurrencyExact(taxBeforeCredits)}`;
    }
    // Form 1040 lines 17 and 18. Line 17 is Schedule 2 line 3: line 1z (additions to tax, lines 1a-1y) plus line 2 (AMT).
    // The 2024, 2025 and 2026 forms number Part I the same. Each addition is the amount from its form (Form 8962 line 29,
    // Schedule A (Form 8936) Part I line 4a, Form 4255 columns (l), (n)(1) and (n)(3), and the line 1y items).
    // Form 8962 (src/form8962.ts), figured from the Forms 1095-A when any is entered: line 26 goes to Schedule 3 line 9 and
    // line 29 (2026: line 27) to Schedule 2 line 1a. Without a Form 1095-A, the two typed amounts are used as before.
    // Line 2a is Worksheet 1-1: AGI, tax-exempt interest, the Form 2555 exclusion and the social security not taxed.
    const typedNetPremiumTaxCredit = Math.max(0, Number(state.dependents?.premiumTaxCredit) || 0);
    const typedExcessAdvanceRepayment = Math.max(0, Number(state.dependents?.excessAdvancePremiumTaxCreditRepayment) || 0);
    const form8962 = computeForm8962({
        year: year,
        filingStatus,
        statements: state.dependents?.marketplaceStatements || [],
        facts: state.dependents?.premiumTaxCreditFacts || {},
        filerCanBeClaimedAsDependent: !!state.taxpayer?.canBeClaimedAsDependent,
        spouseInTaxFamily: isJointReturn && !state.spouse?.canBeClaimedAsDependent,
        dependentsClaimed: dependentsCalc.fromList ? dependentsCalc.people.filter(p => p.dependent).length : dependentsCalc.ctcChildren + dependentsCalc.odcDependents,
        adjustedGrossIncome: agi,
        taxExemptInterest: taxExemptInterestTotal,
        foreignEarnedIncomeExclusion: foreignEarnedExclusion,
        socialSecurityNotTaxed: ssaGrossTotal - taxableSocialSecurity,
        residentState: state.residentState || '',
    });
    if (form8962) {
        if (typedNetPremiumTaxCredit > 0 && Math.abs(typedNetPremiumTaxCredit - form8962.netPremiumTaxCredit) >= 0.005) {
            form8962.notes.push(`Form 8962: the net premium tax credit typed earlier (${formatCurrency(typedNetPremiumTaxCredit)}) is not used; the form figures ${formatCurrency(form8962.netPremiumTaxCredit)} from the Forms 1095-A.`);
        }
        if (typedExcessAdvanceRepayment > 0 && Math.abs(typedExcessAdvanceRepayment - form8962.excessAdvancePaymentRepayment) >= 0.005) {
            form8962.notes.push(`Form 8962: the excess advance credit repayment typed earlier (${formatCurrency(typedExcessAdvanceRepayment)}) is not used; the form figures ${formatCurrency(form8962.excessAdvancePaymentRepayment)} from the Forms 1095-A.`);
        }
        if (seHealthInsurance > 0 && !form7206) {
            form8962.notes.push('Form 8962: with the self-employed health insurance deduction, Pub. 974 figures the deduction and the credit together (the iterative or simplified calculation of Rev. Proc. 2014-41); enter the plan with its business (Form 7206) to have that done. Here the deduction is taken as entered.');
        }
    }
    const form8962TypedNotes = [];
    if (!form8962 && (typedNetPremiumTaxCredit > 0 || typedExcessAdvanceRepayment > 0)) {
        form8962TypedNotes.push('Form 8962: the net premium tax credit and the excess advance credit repayment are the amounts typed, not figured; enter the Forms 1095-A to figure Form 8962.');
    }
    const scheduleTwoInput = state.dependents?.scheduleTwoOtherTaxes || {};
    const scheduleTwoAmount = (key) => r2(Math.max(0, Number(scheduleTwoInput[key]) || 0));
    // Form 8936 and its Schedules A (src/form8936.ts) when clean vehicles are entered: Part I line 2 is the Schedule 1-A
    // modified AGI (AGI plus excluded Puerto Rico income and the Form 2555 and 4563 exclusions). A credit transferred to
    // the dealer for a vehicle that does not qualify is repaid on Schedule 2 lines 1b and 1c; otherwise those lines are
    // the typed amounts of a return saved before WP-F8.
    const cleanVehicles = state.dependents?.cleanVehicles || [];
    const form8936 = hasForm8936Facts(cleanVehicles) ? computeForm8936({
        year, filingStatus: effectiveStatus, vehicles: cleanVehicles, currentModifiedAgi: scheduleOneAPartI['3'],
        priorYear: state.priorYearReturn, filerCanBeClaimedAsDependent: claimableFiler,
    }) : undefined;
    const form8936Notes = [];
    const typedVehicleRepayments = r2(scheduleTwoAmount('newCleanVehicleCreditRepayment') + scheduleTwoAmount('previouslyOwnedCleanVehicleCreditRepayment'));
    if (form8936 && typedVehicleRepayments > 0)
        form8936Notes.push(`Schedule 2 lines 1b and 1c: the repayments typed earlier (${formatCurrency(typedVehicleRepayments)}) are not used; Form 8936 figures them from the vehicles entered.`);
    if (!form8936 && typedVehicleRepayments > 0)
        form8936Notes.push('Schedule 2 lines 1b and 1c: the clean vehicle credit repayments are the amounts typed, not figured; enter the vehicles (Schedule A (Form 8936)) to figure them.');
    const scheduleTwo = {
        '1a': r2(form8962 ? form8962.excessAdvancePaymentRepayment : typedExcessAdvanceRepayment),
        '1b': form8936 ? form8936.newVehicleRepayment : scheduleTwoAmount('newCleanVehicleCreditRepayment'),
        '1c': form8936 ? form8936.previouslyOwnedVehicleRepayment : scheduleTwoAmount('previouslyOwnedCleanVehicleCreditRepayment'),
        '1d': scheduleTwoAmount('netElectivePaymentRecaptureForm4255'),
        '1e': scheduleTwoAmount('excessiveElectivePaymentsForm4255'),
        '1f': scheduleTwoAmount('twentyPercentExcessivePaymentForm4255'),
        '1y': scheduleTwoAmount('otherAdditionsToTax'),
    };
    scheduleTwo['1z'] = r2(['1a', '1b', '1c', '1d', '1e', '1f', '1y'].reduce((t, k) => t + scheduleTwo[k], 0));
    // Schedule 3 line 1, the foreign tax credit, is needed here for Form 6251 lines 8 and 10.
    // - Without Form 1116: foreign tax from 1099-INT box 6, 1099-DIV box 7 and K-1s, all passive and on payee statements,
    //   not more than $300 ($600 married filing jointly): "Enter on line 1 the smaller of (a) your total foreign taxes, or
    //   (b) the total of the amounts on Form 1040 line 16 and Schedule 2, line 1a" (Form 1040 instructions 2024, 2025, 2026
    //   draft; Form 1116 instructions, "Election To Claim the Foreign Tax Credit Without Filing Form 1116"). The 16-day
    //   holding period and the absence of a treaty refund are taken as met.
    // - Otherwise Form 1116 (src/form1116.ts), from those forms, the foreign income rows, the carryovers and the facts.
    // - A typed credit (the amount figured on a Form 1116 elsewhere) is used as before when no Form 1116 facts are entered.
    const typedForeignTaxCredit = Math.max(0, Number(state.dependents?.foreignTaxCredit) || 0);
    const foreignTaxNo1116Limit = isJointReturn ? 600 : 300;
    const form1116Rows = state.dependents?.form1116IncomeRows || [];
    const foreignCarryoverRows = state.dependents?.foreignTaxCarryovers || [];
    const form1116FactsInput = state.dependents?.form1116Facts || {};
    form1116Rows.forEach(row => {
        foreignIncomeItems.push({
            category: row.category === 'passive' ? 'passive' : 'general',
            label: row.description || row.country || 'Foreign income', country: row.country,
            ordinaryGrossIncome: Math.max(0, Number(row.grossIncome) || 0), qualifiedDividends: Math.max(0, Number(row.qualifiedDividends) || 0),
            longTermCapitalGain: Number(row.longTermCapitalGain) || 0, shortTermCapitalGain: Number(row.shortTermCapitalGain) || 0,
            definitelyRelatedExpenses: Math.max(0, Number(row.definitelyRelatedExpenses) || 0), foreignTaxPaid: Math.max(0, Number(row.foreignTaxPaid) || 0),
            excludedOnForm2555: Math.max(0, Number(row.excludedOnForm2555) || 0),
        });
    });
    const hasForm1116Facts = form1116Rows.length > 0 || foreignCarryoverRows.length > 0 || k1ForeignTaxTotal > 0
        || Object.values(form1116FactsInput).some(v => Boolean(v));
    const foreignTaxTotal = r2(foreignIncomeItems.reduce((t, i) => t + i.foreignTaxPaid, 0));
    const electionWithoutForm1116 = foreignTaxTotal > 0 && foreignTaxTotal <= foreignTaxNo1116Limit && form1116Rows.length === 0
        && foreignCarryoverRows.length === 0 && !form1116FactsInput.fileForm1116 && foreignIncomeItems.every(i => i.category === 'passive');
    const foreignTaxCreditNotes = [];
    let form1116;
    let form1116Input;
    let foreignTaxCreditRaw = 0;
    let foreignTaxCreditMethod = 'none';
    if (typedForeignTaxCredit > 0 && !hasForm1116Facts) {
        foreignTaxCreditRaw = typedForeignTaxCredit;
        foreignTaxCreditMethod = 'typed';
        foreignTaxCreditNotes.push('Foreign tax credit: the amount typed is used, not figured; enter the Form 1116 facts (foreign income rows, carryovers) to figure Form 1116.');
    }
    else if (electionWithoutForm1116) {
        foreignTaxCreditRaw = r2(Math.min(foreignTaxTotal, taxBeforeCredits + scheduleTwo['1a']));
        foreignTaxCreditMethod = 'without_form_1116';
    }
    else if (foreignTaxTotal > 0 || foreignCarryoverRows.length > 0) {
        const carryoversFor = (category, alternativeMinimumTax) => foreignCarryoverRows
            .filter(row => (row.category === 'general' ? 'general' : 'passive') === category && !!row.isAlternativeMinimumTax === alternativeMinimumTax)
            .map(row => ({ originYear: Number(row.originYear) || 0, amount: Math.max(0, Number(row.amount) || 0) }));
        const factsFor = (category) => {
            const pick = (key) => Math.max(0, Number(form1116FactsInput[key]) || 0);
            return category === 'passive'
                ? { stateIncomeTaxRelated: pick('passiveStateIncomeTax'), otherInterestExpense: pick('passiveOtherInterestExpense'), foreignTaxReduction: pick('passiveForeignTaxReduction'),
                    priorYearExcessLimitation: pick('passivePriorYearExcessLimitation'), carryovers: carryoversFor('passive', false), amtCarryovers: carryoversFor('passive', true) }
                : { stateIncomeTaxRelated: pick('generalStateIncomeTax'), otherInterestExpense: pick('generalOtherInterestExpense'), foreignTaxReduction: pick('generalForeignTaxReduction'),
                    priorYearExcessLimitation: pick('generalPriorYearExcessLimitation'), carryovers: carryoversFor('general', false), amtCarryovers: carryoversFor('general', true) };
        };
        // Line 3a: the standard deduction, or Schedule A line 4 and the general sales, real estate and personal property
        // taxes, which with line 2's state income taxes may not exceed line 5e. Line 3b: Schedule 1 Part II except student
        // loan interest (an interest expense, line 4b).
        const itemizingFor1116 = chosenMethod === 'itemized';
        const line2StateTaxes = Math.max(0, Number(form1116FactsInput.passiveStateIncomeTax) || 0) + Math.max(0, Number(form1116FactsInput.generalStateIncomeTax) || 0);
        const line3aTaxes = itemizingFor1116
            ? Math.max(0, Math.min((salesTaxElected ? scheduleALine5a : 0) + realEstateTax + scheduleALine5c, allowableSalt - line2StateTaxes))
            : 0;
        const gainsFromOtherForms = capitalGainsFromOtherFormsByTerm(state.otherIncome?.capitalGainsFromOtherForms);
        const positiveCapitalGains = r2(scheduleD.form8949.reduce((t, row) => t + Math.max(0, row.gain), 0) + capitalGainDistributions + Math.max(0, gainsFromOtherForms.short) + Math.max(0, gainsFromOtherForms.long)
            + (scheduleD.form8949.length === 0 ? Math.max(0, Number(state.otherIncome?.capitalGains?.shortTerm) || 0) + Math.max(0, Number(state.otherIncome?.capitalGains?.longTerm) || 0) : 0));
        const scheduleOnePositiveOtherIncome = r2(Object.keys(schedule1Lines).filter(k => /^8[a-z]$/.test(k) && k !== '8d' && !(k === '8p' && form461?.isUsedOnReturn)).reduce((t, k) => t + Math.max(0, schedule1Lines[k]), 0));
        const computedGrossIncomeAllSources = r2(incomeLines['1z'] + incomeLines['2b'] + incomeLines['3b'] + incomeLines['4b'] + incomeLines['5b'] + incomeLines['6b']
            + positiveCapitalGains + Math.max(0, schedule1Lines['1']) + Math.max(0, schedule1Lines['2a'])
            + scheduleC.reduce((t, c) => t + Math.max(0, c.lines['7'] || 0), 0) + businessFormGrossForForm1116 + rentalGross + k1PositiveIncomeForForm1116
            + Math.max(0, schedule1Lines['4']) + Math.max(0, schedule1Lines['7']) + scheduleOnePositiveOtherIncome + foreignEarnedExclusion);
        const typedGrossIncome = Math.max(0, Number(form1116FactsInput.grossIncomeAllSources) || 0);
        form1116Input = {
            year: year, filingStatus, items: foreignIncomeItems,
            facts: { passive: factsFor('passive'), general: factsFor('general') },
            line3aRegular: itemizingFor1116 ? r2(allowableMedical + line3aTaxes) : chosenDeduction,
            line3aAmt: itemizingFor1116 ? r2(allowableMedical) : 0,
            line3b: r2(totalAdjustments - studentLoanInterest),
            homeMortgageInterest: itemizingFor1116 ? mortgageInterest : 0,
            grossIncomeAllSources: typedGrossIncome > 0 ? typedGrossIncome : computedGrossIncomeAllSources,
            taxableIncomeForLimit: r2(agi - chosenDeduction - qbiDeduction - additionalDeductionsTotal + seniorDeduction),
            // "Less any tax included on line 16 from Form 4972" (Form 1116 instructions, line 20).
            regularTaxForLimit: r2(taxBeforeCredits - lumpSumTax + scheduleTwo['1z']),
            capitalGainNetIncome: netGainLoss,
            worksheet: { method: line16.method, lines: line16.lines },
            declineAdjustmentException: !!form1116FactsInput.declineAdjustmentException,
        };
        form1116 = computeForm1116(form1116Input);
        foreignTaxCreditRaw = form1116.credit;
        foreignTaxCreditMethod = 'form_1116';
        if (typedForeignTaxCredit > 0 && Math.abs(typedForeignTaxCredit - form1116.credit) >= 0.005) {
            foreignTaxCreditNotes.push(`Foreign tax credit: the amount typed earlier (${formatCurrency(typedForeignTaxCredit)}) is not used; Form 1116 figures ${formatCurrencyExact(form1116.credit)}.`);
        }
        if (foreignEarnedExclusion > 0 && !(Number(form1116FactsInput.generalForeignTaxReduction) > 0)) {
            foreignTaxCreditNotes.push('Form 1116: with income excluded on Form 2555, the foreign taxes on that income are not creditable; enter the reduction on line 12 (Pub. 514, "Foreign earned income exclusion").');
        }
        foreignTaxCreditNotes.push(...form1116.notes);
    }
    // Form 6251 (2024, 2025 and 2026 forms and instructions). Figured before the credits: it goes on Schedule 2 line 2 and
    // through line 3 to Form 1040 line 17, so line 18 (lines 16 + 17) is the tax the nonrefundable credits are limited to.
    // Line 1a is Form 1040 line 14 less the Schedule 1-A senior deduction (2025 line 37, 2026 line 43), so tips, overtime
    // and car loan interest stay deducted; line 1b = AGI - line 1a (may be negative). Line 2a adds back the Schedule A
    // taxes (line 7) when itemizing, or the standard deduction (line 12e) when not; line 2b subtracts the state and local
    // income tax refund included on Schedule 1 line 1; line 2g adds specified private activity bond interest (1099-INT
    // box 9, 1099-DIV box 13). The other adjustments and preferences (ISOs, depreciation, NOLs) have no inputs.
    const form6251 = {};
    form6251['1a'] = r2(chosenDeduction + qbiDeduction + additionalDeductionsTotal - seniorDeduction);
    form6251['1b'] = r2(agi - form6251['1a']);
    // Form 6251 instructions (2025), line 2a "Net qualified disaster loss": with the increased standard deduction, line 2a
    // is zero and line 3 holds the standard deduction before the increase (the loss is not added back).
    const increasedStandardDeduction = chosenMethod !== 'itemized' && netQualifiedDisasterLoss > 0 && standardDeductionBase > 0;
    form6251['2a'] = chosenMethod === 'itemized' ? allowableSalt : increasedStandardDeduction ? 0 : standardDeductionBase;
    form6251['3'] = increasedStandardDeduction ? standardDeductionBeforeDisasterLoss : 0;
    form6251['2b'] = r2(-recoveries.scheduleLine1 - recoveries.propertyTaxesOnLine8z) || 0;
    form6251['2g'] = r2(privateActivityBondInterest);
    // Line 2h: 7% of a 50%, 60% or 75% section 1202 exclusion (Schedule D instructions, "Alternative Minimum Tax").
    form6251['2h'] = r2(0.07 * scheduleD.partlyExcludedSmallBusinessStockGain);
    let amtLine4 = r2(form6251['1b'] + form6251['2a'] + form6251['2b'] + form6251['2g'] + form6251['2h'] + form6251['3']);
    if (opts.netOperatingLossDeduction) {
        // Line 1b can be negative. Line 2e adds back Schedule 1 line 8a; line 2f takes the loss figured for the AMT, at most
        // 90% of lines 1 through 3 without it.
        form6251['1b'] = r2(incomeLines['9'] - totalAdjustments - form6251['1a']);
        form6251['2e'] = opts.netOperatingLossDeduction.deduction;
        const withoutAlternativeTaxLoss = r2(form6251['1b'] + form6251['2a'] + form6251['2b'] + form6251['2e'] + form6251['2g'] + form6251['2h'] + form6251['3']);
        const alternativeTaxLosses = opts.netOperatingLossDeduction.losses.reduce((t, loss) => t + loss.alternativeTaxAmount, 0);
        form6251['2f'] = r2(-Math.min(alternativeTaxLosses, Math.max(0, withoutAlternativeTaxLoss) * 0.9)) || 0;
        amtLine4 = r2(withoutAlternativeTaxLoss + form6251['2f']);
    }
    const minimumTaxFigure = figureForm6251Lines4To7({
        combinedLines1To3: amtLine4, filingStatus: effectiveStatus, minimumTaxRules: rules.amt, regularTax: line16,
        unrecaptured1250Gain, zeroRateTop: ltcgBrackets[0].max, fifteenRateTop: ltcgBrackets[1].max,
    });
    ['4', '5', '6', '7'].forEach(lineNumber => { form6251[lineNumber] = minimumTaxFigure.lines[lineNumber]; });
    const amti = form6251['4'];
    const amtExemption = form6251['5'];
    const form6251PartIII = minimumTaxFigure.partIII;
    const amt28Breakpoint = minimumTaxFigure.rate28Breakpoint;
    // Line 10: Form 1040 line 16 less Schedule 3 line 1. Line 8: the AMT foreign tax credit, the same as Schedule 3 line 1
    // when that was claimed without Form 1116 (taken the same with a typed Form 1116 credit), used only when line 10 is
    // less than line 7.
    // Line 10 adds Schedule 2 line 1z to line 16 before subtracting Schedule 3 line 1 (Form 6251 instructions, line 10).
    // "If you file Schedule J ... you must refigure that tax (including any tax from Form 8814) without using Schedule J".
    form6251['10'] = r2(Math.max(0, taxWithoutAveraging + (form8814?.tax || 0) + scheduleTwo['1z'] - foreignTaxCreditRaw));
    let amtForm1116;
    if (form1116 && form1116Input) {
        // AMT Form 1116 (Form 6251 instructions, line 8): needed only when line 10 is less than line 7.
        amtForm1116 = computeAmtForm1116(form1116Input, form1116, {
            amtLine4: form6251['4'], amtLine7: form6251['7'], amtPartIII: form6251PartIII,
            rate28Breakpoint: amt28Breakpoint, simplifiedLimitationElection: !!form1116FactsInput.amtSimplifiedLimitationElection,
        });
        form6251['8'] = form6251['10'] < form6251['7'] ? Math.min(amtForm1116.credit, form6251['7']) : 0;
    }
    else {
        form6251['8'] = form6251['10'] < form6251['7'] ? Math.min(foreignTaxCreditRaw, form6251['7']) : 0;
    }
    form6251['9'] = r2(form6251['7'] - form6251['8']);
    const tentativeMinimumTax = form6251['9'];
    const amt = r2(Math.max(0, form6251['9'] - form6251['10']));
    form6251['11'] = amt;
    const amtAllowedDeductions = r2(agi - amti - qbiDeduction);
    // Form 1040 lines 17 and 18 (Schedule 2 lines 1a-1z are figured above, before the foreign tax credit).
    scheduleTwo['2'] = amt;
    scheduleTwo['3'] = r2(scheduleTwo['1z'] + scheduleTwo['2']);
    const form1040Line17 = scheduleTwo['3'];
    const form1040Line18 = Math.round((taxBeforeCredits + form1040Line17) * 100) / 100;
    // 8. Tax Credits. Two amounts from later in the return are figured first because Schedule 8812 Part II-B uses them:
    // Schedule 3 line 11 (excess social security tax) and Form 8959 (Additional Medicare Tax).
    // Excess Social Security Tax Credit (Schedule 3, Line 11): applies when 2+ employers withhold SS tax above the annual cap
    const maxAnnualSSTax = Math.round(rules.ssWageLimit * rules.ssRate * 100) / 100;
    // Schedule 3 line 11: per person ("Figure this amount separately for you and your spouse"), only with more than one
    // employer, and an amount one employer withheld above the maximum is not claimable on the return (2025 Form 1040
    // instructions). W-2s with the same employer EIN (box b) are one employer; a W-2 without an EIN counts as its own.
    const excessSSTaxCredit = Math.round(['taxpayer', 'spouse'].reduce((sum, who) => {
        const byEmployer = new Map();
        w2List.filter(w => ownerOf(w) === who).forEach((w, i) => {
            const ein = String(w.ein || '').replace(/[^0-9]/g, '');
            const key = ein.length > 0 && !/^0+$/.test(ein) ? `ein-${ein}` : `w2-${i}`;
            // Social security tax (box 4) and tier 1 RRTA tax (box 14) count together ("Excess Social Security and Tier 1
            // RRTA Tax Withheld"; one wage base, 6.2% each).
            const tierOneTax = (w.box14Items || []).reduce((t, item) => t + (item.kind === 'rrta_tier1' ? Math.max(0, Number(item.amount) || 0) : 0), 0);
            byEmployer.set(key, (byEmployer.get(key) || 0) + (Number(w.box4) || 0) + tierOneTax);
        });
        if (byEmployer.size < 2)
            return sum;
        const creditable = Array.from(byEmployer.values()).reduce((t, v) => t + Math.min(v, maxAnnualSSTax), 0);
        return sum + Math.max(0, creditable - maxAnnualSSTax);
    }, 0) * 100) / 100;
    // Form 8959: 0.9% Additional Medicare Tax. Part I line 4 is W-2 box 5 plus Form 4137 line 6 and Form 8919 line 6
    // (line 3); Part II (2026: Part IV) is Schedule SE line 6 over the threshold less line 4. Added together they are 0.9% of
    // the combined amount over the threshold. For 2026 the wage and RRTA part goes on Schedule 2 line 17b and the
    // self-employment part on line 11 (2026 draft instructions, What's New); the total is unchanged.
    const addMedThreshold = rules.additionalMedicareThreshold[jointOnlyStatus] || 200000;
    const form8959Line2 = r2((form4137By.taxpayer['6'] || 0) + (form4137By.spouse['6'] || 0));
    const form8959Line3 = r2((form8919By.taxpayer['6'] || 0) + (form8919By.spouse['6'] || 0));
    const form8959Line4 = r2(totalMedWages + form8959Line2 + form8959Line3);
    const combinedMedAndSeWages = r2(form8959Line4 + seTaxableEarnings);
    const excessMedWages = Math.max(0, combinedMedAndSeWages - addMedThreshold);
    // Form 8959 Part III (lines 14-17): RRTA compensation from W-2 box 14 over the same threshold, figured on its own.
    const form8959Line17 = Math.round(Math.max(0, w2Summary.rrtaCompensation - addMedThreshold) * rules.additionalMedicareRate * 100) / 100;
    const additionalMedicareTax = Math.round((excessMedWages * rules.additionalMedicareRate + form8959Line17) * 100) / 100;
    // Form 8959 parts that Schedule 8812 line 21 uses (Additional Medicare Tax and RRTA Tax Worksheet): line 7 (tax on
    // Medicare wages), line 13 (tax on self-employment income) and line 22 (Additional Medicare Tax withheld: box 6 less
    // 1.45% of box 5). Lines 7 and 13 add up to the combined figure above.
    const form8959Line7 = Math.round(Math.max(0, form8959Line4 - addMedThreshold) * rules.additionalMedicareRate * 100) / 100;
    const form8959Line13 = Math.round((additionalMedicareTax - form8959Line17 - form8959Line7) * 100) / 100;
    const form8959Line22 = Math.round(Math.max(0, totalMedTax - totalMedWages * 0.0145) * 100) / 100;
    // Form 1040 line 25c: Form 8959 line 24 (line 22, Additional Medicare Tax withheld on Medicare wages: box 6 less 1.45%
    // of box 5; plus line 23, Additional Medicare Tax withheld on RRTA compensation from W-2 box 14).
    const form8959Line24 = Math.round((form8959Line22 + w2Summary.rrtaAdditionalMedicareWithheld) * 100) / 100;
    // Nontaxable combat pay: W-2 box 12 code Q, per person (Schedule 8812 line 18b; each spouse's EIC election).
    const combatPayBy = w2Summary.combatPay;
    const nontaxableCombatPay = combatPayBy.taxpayer + combatPayBy.spouse;
    // Earned income. Form 1040 line 1z here is W-2 box 1 plus Form 4137 tips (line 1c). Self-employment, ministers and church
    // employees: EIC Worksheet B lines 1e and 2c and the Schedule 8812 Earned Income Worksheet lines 2b, 2e and 5
    // (src/earned-income-from-self-employment.ts).
    // Statutory employee wages are Schedule C line 1, which EIC Worksheet B Part 3 and the Schedule 8812 earned income
    // count as earned income; they stay in this figure.
    const line1zWages = Math.round((wageIncome + unreportedTips) * 100) / 100;
    // EIC Worksheet B line 1a/2b and the Schedule 8812 earned income include partnership SE earnings (K-1 box 14 code A).
    const earnedFromSelfEmployment = isJointReturn ? [earnedFromSelfEmploymentBy.taxpayer, earnedFromSelfEmploymentBy.spouse] : [earnedFromSelfEmploymentBy.taxpayer];
    earnedFromSelfEmployment.forEach(e => scheduleOneNotes.push(...e.notes));
    const files2555 = foreignEarnedExclusion > 0;
    const hh = state.household || {};
    // Line 27a: earned income credit (Steps 1 to 6 of the Form 1040 instructions; src/family-credits.ts).
    // Investment income (Step 2 / Pub. 596 Worksheet 1): taxable and tax-exempt interest, ordinary dividends, capital gain
    // net income, and net passive income (the rental real estate net after the passive loss limit).
    // Pub. 596 Worksheet 1 lines 11-13: net income from passive activities, the rental real estate net and K-1 amounts
    // marked passive, combined and not below zero.
    // Pub. 596 Worksheet 1 also counts Form 8814 line 1b (line 2) and line 12 less any Alaska Permanent Fund part (line 4);
    // line 9 is in line 3b and line 10 in the capital gain.
    // Lines 6 and 7: the capital gain net income is less the Form 4797 net section 1231 gain (line 7, or line 9 when lines
    // 8 and 9 are used). Line 11: ordinary Form 4797 gain or loss of a passive activity.
    const passiveForm4797OrdinaryForEitc = form4797 ? Object.keys(form4797.activities).reduce((t, key) => t + (key.startsWith('rental:') || scheduleF.some(f => f.isPassive && key === `farm:${f.id}`) ? form4797.activities[key].ordinary : 0), 0) : 0;
    const investmentIncomeForEitc = interestIncome + net1099InterestTotal + taxExemptInterestTotal + total1099Dividends + Math.max(0, Math.max(0, allowableCapitalNet) - (form4797?.longTermCapitalGain || 0)) + Math.max(0, allowableRentalNet + k1PassiveNet + passiveForm4797OrdinaryForEitc)
        + (form8814 ? form8814.taxExemptInterest + form8814.eicInvestmentIncome : 0);
    const hasEicQualifyingChild = dependentsCalc.fromList
        ? dependentsCalc.people.some(p => p.eicQualifyingChild)
        : dependentsCalc.eicChildren > 0;
    const nonresident = !!tpInfo.nonresidentAlienPartOfYear || (isJointReturn && !!spInfo.nonresidentAlienPartOfYear);
    const eicCalc = computeEic({
        year,
        joint: isJointReturn,
        marriedNotJoint: filingStatus === 'married_separate' || (filingStatus === 'head_of_household' && hh.marriedAtYearEnd === true),
        params: rules.eitc,
        agi,
        // EIC Step 5 line 3: line 1z less the line 8s Medicaid waiver payments not chosen as earned income.
        wages: r2(line1zWages - medicaidWaiver.excludedFromEarnedIncome),
        selfEmployment: r2(earnedFromSelfEmployment.reduce((t, e) => t + e.addedToWages, 0)),
        selfEmployed: netScheduleCProfit !== 0 || statutoryWagesTotal > 0 || k1SeEarnings !== 0 || earnedFromSelfEmployment.some(e => e.isMinisterOrChurchEmployee),
        combatPay: isJointReturn ? [combatPayBy.taxpayer, combatPayBy.spouse] : [combatPayBy.taxpayer],
        investmentIncome: Math.round(investmentIncomeForEitc * 100) / 100,
        hasQualifyingChild: hasEicQualifyingChild,
        childrenWithSsn: dependentsCalc.eicChildren,
        filerSsnOk: dependentsCalc.filerEicSsnOk,
        files2555,
        nonresidentAlien: nonresident && !(isJointReturn && hh.residentElection),
        separatedSpouseRule: !!hh.livedApartFromSpouseLast6Months || !!hh.separationAgreementApartAtYearEnd,
        qualifyingChildOfAnother: !!tpInfo.qualifyingChildOfAnotherPerson,
        canBeClaimedAsDependent: !!tpInfo.canBeClaimedAsDependent,
        ageTest: eicAgeTest(year, isJointReturn ? [tpInfo.dateOfBirth, spInfo.dateOfBirth] : [tpInfo.dateOfBirth]),
        mainHomeInUnitedStates: hh.mainHomeInUnitedStates !== false,
        disallowance: hh.eicDisallowance || 'none',
        declined: !!hh.declineEarnedIncomeCredit,
    });
    const eitc = eicCalc.credit;
    if (eitc > 0 && earnedFromSelfEmployment.some(e => e.isMinisterWithPayOnLine1z)) {
        eicCalc.ministerFilingScheduleSE = true;
        eicCalc.notes.push(year === 2024 ? 'EIC: write "Clergy" on the dotted line next to Form 1040 line 27.' : 'EIC: check the box on Form 1040 line 27b (clergy filing Schedule SE).');
    }
    incomeLines['1i'] = eicCalc.combatPayElected;
    // Form 2441 Part II (2024, 2025 and 2026 forms and instructions). Line 3: qualified expenses up to $3,000 / $6,000 (or
    // Part III line 31). Lines 4 and 5: each spouse's earned income on a joint return; on any other return line 5 is
    // line 4. Earned income is Form 1040 line 1z (W-2 box 1 with the person's share of line 1e; the taxpayer's Form 4137
    // tips, less the Form 2555 exclusion) plus Schedule SE line 3 less the line 15 deduction, plus nontaxable combat pay
    // (W-2 box 12 code Q; electing it can only raise the credit). A person who was a full-time student or could not care
    // for themselves is treated as earning $250 a month ($500 with two or more qualifying persons) for those months (all
    // 12 for a spouse marked unable to care for themselves unless a number of months is entered); without monthly figures
    // the larger of the deemed total or actual earnings is used. "If, in the same month, both you and your spouse were
    // either students or disabled, only one of you can be treated as having earned income in that month": the months that
    // must overlap (both counts less 12) go to whichever spouse gives the larger credit. Married filing separately: the
    // credit only when treated as unmarried (lived apart the last 6 months, paid over half the cost of the home that was
    // the qualifying person's main home for over half the year). Line 9b: Worksheet A (below).
    const rawCareExpenses = Math.max(0, Number(state.dependents?.childCareExpenses) || 0);
    const carePersons = dependentsCalc.careQualifyingPersons;
    const careCap = carePersons >= 2 ? 6000 : (carePersons === 1 ? 3000 : 0);
    const form2441 = {};
    form2441['3'] = form2441PartIII ? form2441PartIII.line31 : Math.min(careCap, rawCareExpenses);
    // Line 1e (taxable benefits) is part of line 1z, so each person's share of it counts here.
    const dcBenefitShare = (who) => dcBenefitsTotal > 0 ? taxableDependentCareBenefits * w2Summary.dependentCareBenefits[who] / dcBenefitsTotal : 0;
    form2441['4'] = careEarned('taxpayer', dcBenefitShare('taxpayer'));
    form2441['5'] = isJointReturn ? careEarned('spouse', dcBenefitShare('spouse')) : form2441['4'];
    form2441['6'] = Math.max(0, Math.min(form2441['3'], form2441['4'], form2441['5']));
    form2441['7'] = agi;
    const eligibleCareExpenses = form2441['6'];
    // TCJA schedule: 35% reduced 1 pt per $2,000 of AGI over $15,000 (not below 20%).
    // 2026 (2026 draft instructions, 2026 Phaseout Schedule): 50% reduced 1 pt per $2,000 over $15,000 (not below 35%),
    // then 1 pt per $4,000 over $150,000 if married filing jointly, or per $2,000 over $75,000 for "any other filing
    // status" (qualifying surviving spouse included), not below 20%.
    let careRate;
    if (rules.dependentCareSchedule === 'obbba') {
        const firstStep = Math.max(0.35, 0.50 - Math.ceil(Math.max(0, agi - 15000) / 2000) * 0.01);
        const careJoint = isJointReturn;
        const secondStart = careJoint ? 150000 : 75000;
        const secondStepSize = careJoint ? 4000 : 2000;
        careRate = Math.max(0.20, firstStep - Math.ceil(Math.max(0, agi - secondStart) / secondStepSize) * 0.01);
    }
    else {
        careRate = tcjaCareDecimal(agi);
    }
    careRate = Math.round(careRate * 100) / 100;
    form2441['8'] = careRate;
    const careAllowed = effectiveStatus !== 'married_separate' || careTreatedUnmarried;
    form2441['9a'] = careAllowed ? Math.round(eligibleCareExpenses * careRate * 100) / 100 : 0;
    // Line 9b, Worksheet A (2024, 2025 and 2026 instructions, the same 13 lines): last year's expenses paid this year,
    // limited by last year's dollar limit less benefits, the smaller earned income and what last year's line 6 already
    // used, times the decimal for last year's AGI. Each year's worksheet prints the 35%-20% table (last year was 2023,
    // 2024 or 2025, all under that schedule). The married-filing-separately bar on the credit applies to it too.
    const priorCare = state.dependents?.priorYearCareExpenses;
    let form2441WorksheetA;
    form2441['9b'] = 0;
    if (priorCare && (Number(priorCare.paidThisYear) || 0) > 0) {
        const n = (v) => Math.max(0, Number(v) || 0);
        const A = {};
        A['1'] = n(priorCare.priorLine3);
        A['2'] = n(priorCare.paidThisYear);
        A['3'] = r2(A['1'] + A['2']);
        A['4'] = (Number(priorCare.qualifyingPersons) || 1) >= 2 ? 6000 : 3000;
        A['5'] = n(priorCare.priorBenefits);
        A['6'] = Math.max(0, r2(A['4'] - A['5']));
        A['7'] = priorCare.priorSpouseEarnedIncome === undefined ? n(priorCare.priorEarnedIncome) : Math.min(n(priorCare.priorEarnedIncome), n(priorCare.priorSpouseEarnedIncome));
        A['8'] = Math.min(A['3'], A['6'], A['7']);
        A['9'] = n(priorCare.priorLine6);
        A['10'] = Math.max(0, r2(A['8'] - A['9']));
        A['11'] = Number(priorCare.priorAgi) || 0;
        A['12'] = A['10'] > 0 ? tcjaCareDecimal(A['11']) : 0;
        A['13'] = r2(A['10'] * A['12']);
        form2441WorksheetA = A;
        form2441['9b'] = careAllowed ? A['13'] : 0;
    }
    form2441['9c'] = r2(form2441['9a'] + form2441['9b']);
    // Line 10, Credit Limit Worksheet: Form 1040 line 18 less Schedule 3 line 1 (and line 6l, Form 8978, no input).
    form2441['10'] = r2(Math.max(0, form1040Line18 - foreignTaxCreditRaw));
    form2441['11'] = Math.min(form2441['9c'], form2441['10']);
    const childCareCreditRaw = form2441['11'];
    // Form 8863 (src/credits.ts): each student's adjusted expenses on Part III (line 30 AOTC or line 31 LLC), Parts I-II
    // with the MAGI phase-out (AGI plus the Form 2555 exclusion), line 7 (no refundable part for a filer under 24 who
    // meets the conditions), and the Credit Limit Worksheet: Form 1040 line 18 less Schedule 3 lines 1, 2 and 6d (the
    // foreign tax, child care and elderly or disabled credits come first). Who cannot claim: married filing separately,
    // claimed as a dependent on another return, a nonresident alien without the election; 2026: a valid SSN.
    // Schedule R (src/schedule-r.ts, Schedule 3 line 6d) comes after the foreign tax and child care credits and before
    // the education credit (Form 8863's worksheet subtracts lines 1, 2 and 6d); its Credit Limit Worksheet is line 18
    // less Schedule 3 lines 1, 2 and 6l (no input for 6l). It is figured when the Schedule R row holds anything; a saved
    // return with only the typed amount keeps it, limited the same way, with a note.
    const elderlyDisabledCreditTyped = Math.max(0, Number(state.dependents?.elderlyDisabledCredit) || 0);
    const scheduleRTaxLimit = Math.max(0, r2(form1040Line18 - foreignTaxCreditRaw - childCareCreditRaw));
    const scheduleRFacts = state.dependents?.scheduleRFacts;
    const scheduleRNotes = [];
    let scheduleR;
    if (hasScheduleRFacts(scheduleRFacts)) {
        const nonresidentWithoutElection = (p) => !!p.nonresidentAlienPartOfYear && !(isJointReturn && hh.residentElection);
        const person = (p, retired, mandatory, income) => ({
            age65OrOlder: reached65(p, year),
            retiredOnPermanentAndTotalDisability: !!retired,
            reachedMandatoryRetirementAgeBeforeYear: !!mandatory,
            taxableDisabilityIncome: Math.max(0, Number(income) || 0),
            nonresidentAlienWithoutElection: nonresidentWithoutElection(p),
        });
        const f = scheduleRFacts;
        scheduleR = computeScheduleR({
            filingStatus: effectiveStatus,
            livedApartFromSpouseAllYear: !!hh.livedApartFromSpouseAllYear,
            taxpayer: person(tpInfo, f.taxpayerRetiredOnPermanentAndTotalDisability, f.taxpayerReachedMandatoryRetirementAgeBeforeYear, f.taxpayerTaxableDisabilityIncome),
            spouse: isJointReturn ? person(spInfo, f.spouseRetiredOnPermanentAndTotalDisability, f.spouseReachedMandatoryRetirementAgeBeforeYear, f.spouseTaxableDisabilityIncome) : null,
            nontaxableSocialSecurity: Math.max(0, r2(ssaGrossTotal - taxableSocialSecurity)),
            facts: f,
            adjustedGrossIncome: agi,
            taxLiabilityLimit: scheduleRTaxLimit,
        });
        scheduleRNotes.push(...scheduleR.notes);
        if (elderlyDisabledCreditTyped > 0)
            scheduleRNotes.push(`Schedule 3 line 6d: the typed credit for the elderly or the disabled (${formatCurrencyExact(elderlyDisabledCreditTyped)}) is ignored; Schedule R line 22 from the facts entered is ${formatCurrencyExact(scheduleR.credit)}.`);
    }
    else if (elderlyDisabledCreditTyped > 0) {
        scheduleRNotes.push(`Schedule 3 line 6d: the credit for the elderly or the disabled (${formatCurrencyExact(elderlyDisabledCreditTyped)}) is typed as figured on a Schedule R elsewhere; enter the Schedule R facts to figure it here.`);
    }
    const elderlyDisabledCreditRaw = scheduleR ? scheduleR.credit : r2(Math.min(elderlyDisabledCreditTyped, scheduleRTaxLimit));
    const claimedBy = (p) => (p.claimedAsDependent ?? p.canBeClaimedAsDependent) === true;
    const eduBlocked = effectiveStatus === 'married_separate' ? 'Married filing separately: no education credit.'
        : (claimedBy(tpInfo) || (isJointReturn && claimedBy(spInfo))) ? 'Claimed as a dependent on another person\'s return: no education credit.'
            : ((!!tpInfo.nonresidentAlienPartOfYear || (isJointReturn && !!spInfo.nonresidentAlienPartOfYear)) && !(isJointReturn && hh.residentElection))
                ? 'A nonresident alien for part of the year (without the election to be treated as a resident): no education credit.' : null;
    const tpAgeEdu = ageAtEndOfYear(tpInfo.dateOfBirth, year);
    const eduRefundRestricted = !isJointReturn && tpAgeEdu !== null && tpAgeEdu < 24 && !!tpInfo.parentAliveAtYearEnd
        && (tpAgeEdu < 18 || (tpAgeEdu === 18 && !!tpInfo.earnedLessThanHalfSupport)
            || (tpAgeEdu > 18 && !!tpInfo.fullTimeStudent && !!tpInfo.earnedLessThanHalfSupport));
    const form8863 = computeForm8863({
        year,
        joint: jointOnlyStatus === 'married_joint',
        magi: r2(agi + foreignEarnedExclusion),
        students: state.dependents?.educationStudents,
        legacyAotc: Math.max(0, Number(state.dependents?.educationExpensesAotc) || 0),
        legacyLlc: Math.max(0, Number(state.dependents?.educationExpensesLlc) || 0),
        blockedReason: eduBlocked,
        filerSsnValid: (tpInfo.idType || 'ssn') === 'ssn' || (isJointReturn && (spInfo.idType || 'ssn') === 'ssn'),
        refundRestricted: eduRefundRestricted,
        aotcBanned: hh.aotcDisallowance === 'banned',
        form1040Line18,
        creditsBefore: r2(foreignTaxCreditRaw + childCareCreditRaw + elderlyDisabledCreditRaw),
    });
    if (hh.aotcDisallowance === 'form8862')
        form8863.notes.push('Form 8862 must be attached to claim the American opportunity credit after the earlier disallowance.');
    const educationCreditRefundable = form8863.refundable;
    const educationCreditNonRefundableRaw = form8863.nonrefundable;
    // Form 8880 (src/credits.ts). Line 1 is each person's traditional and Roth IRA contributions (IRA inputs) plus ABLE
    // contributions; line 2 W-2 box 12 elective deferrals. Line 4 is this year's Form 1099-R distributions (not
    // rollovers, loans, excess contributions returned, or a nonspouse beneficiary's inherited plan, approximated by codes
    // G, H, L, 8, P, N, R and 4) and the distributions entered for the other years of the testing period. A person born
    // after January 1 of the year minus 17, claimed as a dependent, or a student for part of 5 months, has no column.
    const excluded8880 = ['G', 'H', 'L', '8', 'P', 'N', 'R', '4'];
    const distributions8880 = (who) => retirementDistributions
        .filter(r => r.line !== 'none' && !r.codes.some(c => excluded8880.includes(c)) && r.owner === who)
        .reduce((t, r) => t + Math.max(0, r.gross - r.rolledOver), 0);
    const saverPerson = (who, k) => {
        const info = (who === 'spouse' ? spInfo : tpInfo);
        const dob = info.dateOfBirth;
        const why = dob && dob > `${year - 17}-01-01`
            ? `${who === 'spouse' ? 'Your spouse was' : 'You were'} born after January 1, ${year - 17}: no saver's credit for ${who === 'spouse' ? 'their' : 'your'} contributions.`
            : claimedBy(info) ? `${who === 'spouse' ? 'Your spouse is' : 'You are'} claimed as a dependent on another return: no saver's credit.`
                : info.fullTimeStudent ? `${who === 'spouse' ? 'Your spouse was' : 'You were'} a student: no saver's credit.` : null;
        return {
            line1: iraFacts[k].traditional + iraFacts[k].roth + Math.max(0, Number(info.ableContributions) || 0),
            line2: w2Summary.electiveDeferrals[who],
            distributionsThisYear: distributions8880(who),
            distributionsOtherYearsJoint: Math.max(0, Number(info.saversOtherYearDistributionsJoint) || 0),
            distributionsOtherYearsSeparate: Math.max(0, Number(info.saversOtherYearDistributionsSeparate) || 0),
            ineligible: why,
        };
    };
    const form8880 = computeForm8880({
        joint: isJointReturn,
        people: isJointReturn ? [saverPerson('taxpayer', 0), saverPerson('spouse', 1)] : [saverPerson('taxpayer', 0)],
        agi: r2(agi + foreignEarnedExclusion),
        thresholds: rules.saversCreditThresholds[jointOnlyStatus] || rules.saversCreditThresholds.single,
        form1040Line18,
        creditsBefore: r2(foreignTaxCreditRaw + childCareCreditRaw + educationCreditNonRefundableRaw + elderlyDisabledCreditRaw),
    });
    const saversCreditRaw = form8880.credit;
    const cleanEnergyCreditRaw = Math.max(0, Number(state.dependents?.cleanEnergyCredit) || 0);
    // Form 8839 Part II (src/form8839.ts) for each adopted child entered: line 7 modified AGI is line 11 plus the Form 2555
    // exclusions; Part III line 25 is AGI with every employer benefit included, plus student loan interest (Schedule 1
    // line 21 is not among the adjustments the MAGI worksheet subtracts) and the Form 2555 exclusions.
    let form8839;
    // Without adopted children entered: the typed credit, capped once per return, with the 2025+ refundable part
    // (IRC §23(a)(4)) taken first.
    const wholeCreditTyped = adoptionChildren.length ? 0 : Math.min(rules.adoptionCreditMax, Math.max(0, Number(state.dependents?.adoptionCredit) || 0));
    const creditTypedAsOneAmount = { wholeCreditTyped, refundableCreditTyped: r2(Math.min(wholeCreditTyped, rules.adoptionCreditRefundableMax)) };
    const adoptionCarryforwardNotes = [];
    const adoptionCarryforwardsIntoYear = adoptionCarryforwardsByYear(year, state.dependents?.adoptionCreditCarryforwardRows, Math.max(0, Number(state.dependents?.adoptionCreditCarryforward) || 0), adoptionCarryforwardNotes);
    if (adoptionChildren.length || Object.keys(adoptionCarryforwardsIntoYear).length || adoptionCarryforwardNotes.length) {
        form8839 = computeForm8839({
            year, children: adoptionChildren, params: form8839Params,
            creditMagi: r2(agi + foreignEarnedExclusion + territoryIncomeExcluded),
            benefitsMagi: r2(agi - line1fAdoptionBenefits + (adoptionPartIII ? adoptionPartIII.benefitsReceivedThisYear : 0) + studentLoanInterest + foreignEarnedExclusion + territoryIncomeExcluded),
            carryforwardsIntoYear: adoptionCarryforwardsIntoYear, creditTypedAsOneAmount, separateReturnRule: adoptionSeparateReturnRule,
        });
        form8839.notes.push(...adoptionCarryforwardNotes);
        // Line 31 as figured for line 1f (Part III uses the line 25 amount passed in; see calculateTaxes).
        if (adoptionPartIII) {
            form8839.partIII = { ...adoptionPartIII.partIII, '25': form8839.partIII['25'] };
            form8839.children.forEach((c, i) => { c.partIII = adoptionPartIII.lines[i]; });
            form8839.taxableBenefits = adoptionPartIII.taxableBenefitsOnLine1f;
            form8839.priorYearBenefitsWorksheet = adoptionPartIII.priorYearBenefitsWorksheet;
        }
    }
    const adoptionCreditRefundable = form8839 ? form8839.refundableCredit : creditTypedAsOneAmount.refundableCreditTyped;
    const adoptionCreditRaw = form8839 ? form8839.nonrefundableBeforeLimit : r2(creditTypedAsOneAmount.wholeCreditTyped - creditTypedAsOneAmount.refundableCreditTyped);
    const premiumTaxCreditRaw = form8962 ? form8962.netPremiumTaxCredit : typedNetPremiumTaxCredit;
    // Schedule 8812 (src/family-credits.ts). Children who qualify for the CTC and dependents who qualify for the ODC come
    // from the dependents list after the age, residency, citizenship and SSN tests (or the legacy typed counts).
    const numChildren = dependentsCalc.ctcChildren;
    // Schedule 3 Part I in the order the credit limit worksheets take them, each limited to the tax left on Form 1040 line
    // 18: line 1 (foreign tax), 2 (Form 2441), 6d (Schedule R), 3 (Form 8863), 4 (Form 8880), then 5b and 6f (the typed
    // Form 5695 Part II / Form 8936 amount, through 2025), which Credit Limit Worksheet A line 2 also subtracts. Worksheet B
    // line 15 (Worksheet A line 4) is Schedule 3 lines 5a (Form 5695 Part I), 6c (adoption, nonrefundable part), 6g and 6h
    // (Forms 8396 and 8859, no inputs); for 2026 all of Form 5695 is on Worksheet B (2026 draft Schedule 8812
    // instructions). The child tax credit and credit for other dependents (line 19) take what is left. Forms 5695, 8839,
    // 1116 and Schedule R themselves are typed amounts (WP-F8).
    let taxLeft = form1040Line18;
    const form5695Notes = [];
    const takeCredit = (amount) => { const t = r2(Math.min(Math.max(0, amount), taxLeft)); taxLeft = r2(taxLeft - t); return t; };
    const schedule3 = {};
    schedule3['1'] = takeCredit(foreignTaxCreditRaw);
    schedule3['2'] = takeCredit(childCareCreditRaw);
    schedule3['6d'] = takeCredit(elderlyDisabledCreditRaw);
    schedule3['3'] = takeCredit(educationCreditNonRefundableRaw);
    schedule3['4'] = takeCredit(saversCreditRaw);
    // Form 5695 (src/form5695.ts) when its facts are entered: Part II line 31 is the tax left after lines 1-4 and 6d, and
    // Part I line 14 (2026: line 2) the tax left after lines 5b, 6f and the rest of Credit Limit Worksheet A. The typed
    // amounts of a return saved before WP-F8 are used otherwise, with a note.
    const typedResidentialCleanEnergy = Math.max(0, Number(state.dependents?.residentialCleanEnergyCredit) || 0);
    const form5695Facts = state.dependents?.form5695Facts;
    const form5695 = form5695Facts && hasForm5695Facts(form5695Facts) ? computeForm5695(year, form5695Facts) : undefined;
    // Through 2025 the typed amount was Form 5695 Part II and Form 8936 together (line 5b). When one of the two forms is
    // figured, the typed amount is kept as the other one; when both are, it is not used. For 2026 it was Form 5695 only.
    const typedPartTwoAndVehicles = year <= 2025 ? cleanEnergyCreditRaw : 0;
    if (form5695)
        finishForm5695Part2(form5695, taxLeft);
    schedule3['5b'] = takeCredit(form5695 ? form5695.homeImprovementCredit : typedPartTwoAndVehicles);
    if (form8936) {
        // Form 8936 Part IV (line 16: Schedule 3 lines 1-4, 5b, 6d, 6l), then Part III (line 11 adds 6m), each to the tax left.
        finishForm8936PartIV(form8936, form1040Line18, taxLeft);
        schedule3['6m'] = takeCredit(form8936.previouslyOwnedVehicleCredit);
        finishForm8936PartIII(form8936, form1040Line18, taxLeft);
        schedule3['6f'] = takeCredit(form8936.newVehiclePersonalCredit);
        form8936Notes.push(...form8936.notes);
    }
    else if (form5695) {
        schedule3['6f'] = takeCredit(typedPartTwoAndVehicles);
    }
    if (form5695) {
        finishForm5695Part1(form5695, taxLeft);
        schedule3['5a'] = takeCredit(form5695.residentialCleanEnergyCredit);
        if (typedResidentialCleanEnergy > 0)
            form5695Notes.push(`Form 5695: the residential clean energy credit typed earlier (${formatCurrency(typedResidentialCleanEnergy)}) is not used; Form 5695 is figured from the costs entered.`);
        if (year >= 2026 && cleanEnergyCreditRaw > 0)
            form5695Notes.push(`Form 5695: the amount typed earlier (${formatCurrency(cleanEnergyCreditRaw)}) is not used; Form 5695 is figured from the carryforward entered.`);
        form5695Notes.push(...form5695.notes);
    }
    else {
        const residentialCleanEnergyRaw = typedResidentialCleanEnergy + (year >= 2026 ? cleanEnergyCreditRaw : 0);
        schedule3['5a'] = takeCredit(residentialCleanEnergyRaw);
        if (residentialCleanEnergyRaw > 0)
            form5695Notes.push('Form 5695: the residential clean energy credit (Schedule 3 line 5a) is the amount typed, not figured; enter the costs or the carryforward to figure Form 5695.');
    }
    if (typedPartTwoAndVehicles > 0) {
        const typed = formatCurrency(typedPartTwoAndVehicles);
        form5695Notes.push(form5695 && form8936 ? `Schedule 3: the clean energy amount typed earlier (${typed}) is not used; Forms 5695 and 8936 are figured from the facts entered.`
            : form5695 ? `Schedule 3: the clean energy amount typed earlier (${typed}) is now taken as the Form 8936 clean vehicle credit on line 6f, since Form 5695 Part II is figured from the costs entered.`
                : form8936 ? `Schedule 3: the clean energy amount typed earlier (${typed}) is now taken as the Form 5695 Part II credit on line 5b, since Form 8936 is figured from the vehicles entered.`
                    : 'Schedule 3 line 5b: the Form 5695 Part II and Form 8936 credit is the amount typed, not figured; enter the Form 5695 costs and the vehicles to figure them.');
    }
    const adoptionCreditLimit = taxLeft;
    schedule3['6c'] = takeCredit(adoptionCreditRaw);
    if (form8839) {
        // Credit Limit Worksheet line 5 and the credit (2025+: lines 17 and 18; 2024: lines 15 and 16), and the unused part
        // carried forward by the carryforward worksheet (five years, oldest first).
        const [limitLine, creditLine] = year >= 2025 ? ['17', '18'] : ['15', '16'];
        form8839.partII[limitLine] = r2(Math.min(adoptionCreditRaw, adoptionCreditLimit));
        form8839.partII[creditLine] = schedule3['6c'];
        const adoptionCarryforwardWorksheet = figureAdoptionCarryforwardWorksheet(year, adoptionCarryforwardsIntoYear, form8839.partII[year >= 2025 ? '14' : '12'] || 0, schedule3['6c']);
        form8839.carryforwardWorksheet = adoptionCarryforwardWorksheet.carryforwardWorksheetLines;
        form8839.carryforwardToNextYearByYear = adoptionCarryforwardWorksheet.carryforwardToNextYearByYear;
        form8839.partII.carryforwardToNextYear = adoptionCarryforwardWorksheet.carryforwardWorksheetLines['23'];
        if (adoptionCarryforwardWorksheet.carryforwardWorksheetLines['10'] > 0)
            form8839.notes.push(`Form 8839: ${formatCurrencyExact(adoptionCarryforwardWorksheet.carryforwardWorksheetLines['10'])} of the ${year - 5} credit was not used within 5 years and is lost.`);
    }
    // Lines 6g (Form 8396) and 6h (Form 8859), typed results of their forms, are on Credit Limit Worksheet B too.
    const scheduleThreeInput = state.dependents?.scheduleThreeOtherCredits || {};
    const scheduleThreeAmount = (key) => r2(Math.max(0, Number(scheduleThreeInput[key]) || 0));
    schedule3['6g'] = takeCredit(scheduleThreeAmount('mortgageInterestCreditForm8396'));
    schedule3['6h'] = takeCredit(scheduleThreeAmount('districtOfColumbiaHomebuyerCreditForm8859'));
    const creditLimitWorksheetB = r2(schedule3['5a'] + schedule3['6c'] + schedule3['6g'] + schedule3['6h']);
    const creditsBeforeCtc = r2(schedule3['1'] + schedule3['2'] + schedule3['3'] + schedule3['4'] + schedule3['5b'] + (schedule3['6f'] || 0) + (schedule3['6m'] || 0) + schedule3['6d']);
    schedule3['8'] = r2(creditsBeforeCtc + creditLimitWorksheetB);
    const schedule8812 = computeSchedule8812({
        ctcPerChild: rules.childTaxCreditPerChild,
        refundablePerChild: rules.childTaxCreditRefundableMax,
        phaseoutThreshold: rules.childTaxCreditPhaseout[jointOnlyStatus] || 200000,
        agi,
        excludedIncome: foreignEarnedExclusion,
        ctcChildren: numChildren,
        odcDependents: dependentsCalc.odcDependents,
        form1040Line18,
        creditsBeforeCtc,
        creditLimitWorksheetB,
        files2555,
        // Line 18a, Earned Income Chart. Taking the earned income credit with Worksheet B and no optional method: its line 4b
        // less a minister's housing and meals. Otherwise the Earned Income Worksheet: lines 1a-2e, less line 4 (Medicaid waiver
        // payments on line 8s not chosen as earned income) and line 5.
        earnedIncome: r2(line1zWages + nontaxableCombatPay - medicaidWaiver.excludedFromEarnedIncome + (eitc > 0 && !earnedFromSelfEmployment.some(e => e.usesOptionalMethod)
            ? earnedFromSelfEmployment.reduce((t, e) => t + e.addedToWages - e.ministerHousingAndMeals, 0)
            : earnedFromSelfEmployment.reduce((t, e) => t + e.addedToWagesOnSchedule8812Worksheet, 0))),
        nontaxableCombatPay,
        // Additional Medicare Tax and RRTA Tax Worksheet: lines 1-6 (boxes 4 and 6, Form 8959 lines 7 and 22), line 7
        // (half of Form 8959 line 13) and lines 8-10 (tier 1 and Medicare RRTA tax from W-2 box 14, Form 8959 line 17).
        // Lines 12-15 (employee representatives, Form CT-2) have no inputs.
        line21: totalSSTax + totalMedTax + form8959Line7 - form8959Line22 + form8959Line13 / 2 + w2Summary.rrtaTier1Tax + w2Summary.rrtaMedicareTax + form8959Line17,
        // Schedule 1 line 15 + Schedule 2 lines 5, 6 (Form 8919) and 13.
        line22: halfSelfEmploymentTaxDeduction + unreportedTipsFicaTax + uncollectedWagesFicaTax + w2Summary.uncollectedTax,
        line24: eitc + excessSSTaxCredit,
        disallowance: hh.ctcDisallowance || 'none',
    });
    // The other line 6 credits are not on Credit Limit Worksheet A or B, so the child tax credit and credit for other
    // dependents come first; each is the typed result of its form (which applies its own limit) and takes the tax left.
    // Line 6z is for 2024 only (2025 and 2026 instructions: "Leave line 6z blank").
    taxLeft = r2(Math.max(0, taxLeft - schedule8812.line14));
    schedule3['6a'] = takeCredit(scheduleThreeAmount('generalBusinessCreditForm3800'));
    schedule3['6b'] = takeCredit(scheduleThreeAmount('priorYearMinimumTaxCreditForm8801'));
    schedule3['6i'] = takeCredit(scheduleThreeAmount('qualifiedElectricVehicleCreditForm8834'));
    schedule3['6j'] = takeCredit(scheduleThreeAmount('alternativeFuelRefuelingPropertyCreditForm8911'));
    schedule3['6k'] = takeCredit(scheduleThreeAmount('taxCreditBondsCreditForm8912'));
    schedule3['6z'] = takeCredit(year <= 2024 ? scheduleThreeAmount('otherNonrefundableCredits') : 0);
    // Line 7 adds lines 6a-6z (6f and 6m are inside the shared typed clean energy amount on line 5b until WP-F8).
    schedule3['7'] = r2(['6a', '6b', '6c', '6d', '6f', '6g', '6h', '6i', '6j', '6k', '6m', '6z'].reduce((t, k) => t + (schedule3[k] || 0), 0));
    schedule3['8'] = r2(schedule3['1'] + schedule3['2'] + schedule3['3'] + schedule3['4'] + schedule3['5a'] + schedule3['5b'] + schedule3['7']);
    const childCreditAllowed = schedule8812.childTaxCredit;
    const otherDependentsCredit = schedule8812.otherDependentsCredit;
    const additionalChildTaxCredit = schedule8812.additionalChildTaxCredit;
    // Form 1040 line 19 (Schedule 8812 line 14) + line 20 (Schedule 3 line 8) = line 21. Each credit was limited in turn
    // above, so the total cannot pass line 18.
    const totalNonRefundableRaw = schedule8812.line14 + schedule3['8'];
    const totalNonRefundableCredits = Math.round(Math.min(form1040Line18, totalNonRefundableRaw) * 100) / 100;
    // Schedule 3 line 13z "I.R.C. 1341": the social security repayment credit (method 2), a refundable credit.
    // Schedule 3 Part II: line 9 (Form 8962), 10 (paid with an extension request), 11 (excess social security and tier 1
    // RRTA tax, added to the payments separately), 12 (Form 4136), 13a-13z and the totals on lines 14 and 15.
    schedule3['9'] = r2(premiumTaxCreditRaw);
    schedule3['10'] = scheduleThreeAmount('extensionPayment');
    schedule3['11'] = excessSSTaxCredit;
    schedule3['12'] = scheduleThreeAmount('fuelTaxCreditForm4136');
    schedule3['13a'] = scheduleThreeAmount('undistributedCapitalGainsTaxForm2439');
    schedule3['13b'] = scheduleThreeAmount('claimOfRightCreditSection1341');
    schedule3['13c'] = scheduleThreeAmount('netElectivePaymentForm3800');
    schedule3['13z'] = r2(claimOfRightCredit + scheduleThreeAmount('otherRefundableCredits'));
    schedule3['14'] = r2(schedule3['13a'] + schedule3['13b'] + schedule3['13c'] + schedule3['13z']);
    schedule3['15'] = r2(schedule3['9'] + schedule3['10'] + schedule3['11'] + schedule3['12'] + schedule3['14']);
    const totalRefundableCredits = r2(additionalChildTaxCredit + eitc + educationCreditRefundable + adoptionCreditRefundable
        + schedule3['15'] - schedule3['11']);
    const creditsCalc = {
        result: totalNonRefundableCredits,
        childTaxCredit: childCreditAllowed,
        additionalChildTaxCredit,
        otherDependentsCredit,
        eitc,
        childCareCredit: childCareCreditRaw,
        form2441,
        form2441WorksheetA,
        educationCreditNonRefundable: educationCreditNonRefundableRaw,
        educationCreditRefundable,
        form8863,
        saversCredit: saversCreditRaw,
        form8880,
        foreignTaxCredit: foreignTaxCreditRaw,
        cleanEnergyCredit: r2(schedule3['5a'] + schedule3['5b'] + (schedule3['6f'] || 0) + (schedule3['6m'] || 0)),
        schedule3,
        adoptionCreditRefundable,
        schedule8812,
        eic: eicCalc,
        totalNonRefundableCredits,
        totalRefundableCredits,
        sourceFields: ['input-children-count', 'calc-agi', 'calc-tax-before-credits'],
        generalFormula: totalRefundableCredits > 0
            ? 'Tax Credits = Nonrefundable Credits (CTC/ODC/Care/Edu/Energy) + Refundable Credits (ACTC/EITC/AOTC)'
            : `Tax Credits = min(Tax Liability, Qualifying Children × ${formatCurrency(rules.childTaxCreditPerChild)} + Other Credits − Phaseout)`,
        pluggedFormula: (totalNonRefundableCredits > 0 || totalRefundableCredits > 0)
            ? `Nonrefundable Credits = ${formatCurrencyExact(totalNonRefundableCredits)}${totalRefundableCredits > 0 ? ` (+ ${formatCurrencyExact(totalRefundableCredits)} Refundable ACTC/EITC/AOTC on Line 27–29)` : ''}`
            : `Credits = 0 qualifying children = $0`
    };
    // 8b. Other taxes (Schedule SE, Form 8959 and Form 6251 were figured above), Form 8960 NIIT, Form 5329.
    // Form 8960 (2024, 2025 and 2026 forms; Instructions for Form 8960 (2025)). Line 1 taxable interest, line 2 ordinary
    // dividends, line 4a the Schedule E rental net after the passive loss limit plus Schedule K-1 amounts marked passive
    // (non-passive K-1 trade or business income is excluded by line 4b), line 5a Form 1040 line 7 (a capital loss is
    // included as limited there). Line 3 (nonqualified annuities), royalties and lines 5b-7 have no inputs. Line 9a is the
    // Schedule A line 9 investment interest; line 9b the state and local taxes deducted on Schedule A (not sales taxes)
    // times line 8 / AGI, rounded to a whole percent: a reasonable method the instructions name, worked in their example
    // (38% of $10,000). Line 13 is AGI plus the Form 2555 exclusion (Line 13 MAGI Worksheet; the housing amounts and the
    // disallowed deductions have no inputs). QSS uses the joint threshold ("Qualifying surviving spouse $250,000").
    const itemizing = chosenMethod === 'itemized';
    const form8960 = {};
    form8960['1'] = r2(interestIncome + net1099InterestTotal);
    form8960['2'] = r2(total1099Dividends);
    form8960['4a'] = r2(allowableRentalNet + k1PassiveNet);
    form8960['5a'] = r2(allowableCapitalNet + (form4797 ? form4797.scheduleOneLine4 : 0));
    // Line 5b: gains and losses on property of a business or farm in which you materially participate are left out. A net
    // loss on line 5d is limited to the capital loss allowed (Regulations section 1.1411-4(d)(2)).
    const isActiveTradeOrBusiness = (key) => scheduleC.some(c => key === `business:${c.id}` && !businesses.find(b => Number(b.id) === Number(c.id))?.notMaterialParticipation)
        || scheduleF.some(f => key === `farm:${f.id}` && !f.isPassive);
    form8960['5b'] = form4797 ? r2(-Object.keys({ ...form4797.activities, ...form4797.casualtyActivities }).filter(isActiveTradeOrBusiness).reduce((t, key) => t + form4797OrdinaryAndCapital(key).ordinary + form4797OrdinaryAndCapital(key).capital, 0)) : 0;
    form8960['5d'] = form8960['5b'] !== 0 ? r2(Math.max(form8960['5a'] + form8960['5b'], Math.min(0, allowableCapitalNet, form8960['5a']))) : form8960['5a'];
    // Line 7: the section 1411 part of the net operating losses deducted (Instructions for Form 8960, Section 1411 NOL).
    const netInvestmentIncomeNol = r2((opts.netOperatingLossDeduction?.losses || []).reduce((t, loss) => t + loss.netInvestmentIncomeDeduction, 0));
    if (netInvestmentIncomeNol > 0)
        form8960['7'] = -netInvestmentIncomeNol;
    form8960['8'] = r2(form8960['1'] + form8960['2'] + form8960['4a'] + form8960['5d'] + (form8960['7'] || 0));
    form8960['9a'] = itemizing ? r2(allowableInvestmentInterest) : 0;
    const taxesFor9b = itemizing ? (salesTaxElected ? Math.min(allowableSalt, r2(realEstateTax + scheduleALine5c)) : allowableSalt) : 0;
    const ratio9b = agi > 0 && form8960['8'] > 0 ? Math.min(1, Math.round((form8960['8'] / agi) * 100) / 100) : 0;
    form8960['9b'] = r2(taxesFor9b * ratio9b);
    form8960['9d'] = r2(form8960['9a'] + form8960['9b']);
    form8960['11'] = form8960['9d'];
    form8960['12'] = r2(Math.max(0, form8960['8'] - form8960['11']));
    const niitThreshold = rules.niitThreshold[effectiveStatus] || 200000;
    form8960['13'] = r2(agi + foreignEarnedExclusion);
    form8960['14'] = niitThreshold;
    form8960['15'] = r2(Math.max(0, form8960['13'] - niitThreshold));
    form8960['16'] = Math.min(form8960['12'], form8960['15']);
    const netInvestmentIncome = form8960['12'];
    const magiExcessOverNiit = form8960['15'];
    const niitBase = form8960['16'];
    const niit = Math.round(niitBase * rules.niitRate * 100) / 100;
    form8960['17'] = niit;
    // Form 5329: 10% Early Retirement Distribution Penalty + Schedule H Household + Form 4137 Unreported Tips FICA
    // Form 5329 (src/form5329.ts) for each person: Part I from the Forms 1099-R with code 1, J or S and their exceptions,
    // Parts II-XI from the person's Form 5329 row. Without exceptions, code 1 alone gives the same 10% that may go on
    // Schedule 2 line 8 without the form. The exception 05 room (medical expenses over 7.5% of AGI) is shared.
    const form5329FactsRows = state.dependents?.form5329Facts || [];
    let medicalExpenseRoomFor5329 = r2(Math.max(0, medicalRaw - agi * 0.075));
    const hsaOwners = hsaRoles.filter(r => hsaAccounts.some(a => ownerOf(a) === r));
    const form5329 = [];
    iraRoles.forEach((who, i) => {
        const sourceOf = (id) => extraSources.find(x => x.id === id && x.type === '1099-R');
        const own = retirementDistributions.filter(d => d.owner === who && d.line !== 'none');
        const isRoth = (d) => d.codes.includes('J') || d.codes.includes('Q') || d.codes.includes('T');
        const f8606 = form8606.find(f => f.owner === who);
        const limits = IRA_LIMITS[year];
        const hsaForm = hsaOwners.includes(who) ? hsaForms[hsaOwners.indexOf(who)] : undefined;
        const result = computeForm5329({
            year, owner: who,
            facts: form5329FactsRows.find(f => ownerOf(f) === who),
            rows: own.map(d => {
                const source = sourceOf(d.id);
                return {
                    id: d.id, payer: d.payer, isIra: d.line === 'ira', codes: d.codes, taxable: d.taxable,
                    exceptionNumber: source?.earlyDistributionExceptionNumber, exceptionAmount: source?.earlyDistributionExceptionAmount,
                    planBalance: source?.planBalanceAtDistribution, longTermCarePremiums: source?.longTermCarePremiums,
                };
            }),
            rothFirstTimeHomebuyer: f8606?.lines['20'] || 0,
            firstHomeRoom: 10000 - Math.max(0, Number(form8606FactsRows.find(f => ownerOf(f) === who)?.priorFirstTimeHomebuyerDistributions) || 0),
            medicalExpenseRoom: medicalExpenseRoomFor5329,
            iraContributionLimit: Math.min(limits.limit + (iraFacts[i].age50 ? limits.catchUp : 0), iraCalc.persons[i].compensationLimit),
            traditionalContributions: iraFacts[i].traditional,
            rothContributions: iraFacts[i].roth,
            traditionalTaxableDistributions: r2(own.filter(d => d.line === 'ira' && !isRoth(d)).reduce((t, d) => t + d.taxable, 0)),
            rothDistributions: r2(own.filter(d => d.line === 'ira' && isRoth(d)).reduce((t, d) => t + Math.max(0, d.gross - Math.min(d.gross, Math.max(0, Number(sourceOf(d.id)?.rolledOver) || 0))), 0)),
            archerMsaDistributions: form8853PartII ? form8853PartII.lines['8'] : 0,
            hsa: hsaForm ? { contributions: hsaForm.lines['2'] || 0, limit: hsaForm.lines['12'] || 0, excess: hsaForm.excessContributions } : undefined,
            hsaTaxableDistributions: form8889PartsIIAndIII.find(f => f.owner === who)?.lines['16'] || 0,
        });
        if (!result)
            return;
        medicalExpenseRoomFor5329 = result.medicalExpenseRoomLeft;
        form5329.push(result);
    });
    const earlyDistributionPenaltyTax = r2(form5329.reduce((t, f) => t + f.total, 0));
    // Schedule H (WP-F8): figured from the household employees when any is entered; otherwise the typed total is used.
    const householdEmploymentTaxTyped = Math.max(0, Number(state.dependents?.householdEmploymentTax) || 0);
    const scheduleHNotes = [];
    let scheduleH;
    if (hasScheduleHFacts(state.dependents?.householdEmployees)) {
        scheduleH = computeScheduleH(year, state.dependents?.householdEmployees || [], state.dependents?.scheduleHFacts || {}, state.dependents?.householdUnemploymentContributionRows);
        scheduleHNotes.push(...scheduleH.notes);
        if (householdEmploymentTaxTyped > 0)
            scheduleHNotes.push(`Schedule 2 line 9: the typed household employment taxes (${formatCurrencyExact(householdEmploymentTaxTyped)}) are ignored; Schedule H line 26 from the employees entered is ${formatCurrencyExact(scheduleH.total)}.`);
    }
    else if (householdEmploymentTaxTyped > 0) {
        scheduleHNotes.push(`Schedule 2 line 9: household employment taxes of ${formatCurrencyExact(householdEmploymentTaxTyped)} are typed as figured on a Schedule H elsewhere; enter the household employees to figure Schedule H here.`);
    }
    const householdEmploymentTax = scheduleH ? scheduleH.total : householdEmploymentTaxTyped;
    // Schedule 2 line 13 (W-2 box 12 codes A, B, M, N), line 17h (20% of code Z; the section 409A interest is not
    // figured) and line 17k (code K, the excise tax itself).
    // The 20% of a 1099-NEC box 3 excess parachute payment joins line 17k.
    const w2ScheduleTwoTaxes = Math.round((w2Summary.uncollectedTax + w2Summary.section409ATax + w2Summary.goldenParachuteExcise + necGoldenParachute * 0.20) * 100) / 100;
    // Schedule 2 Part II, numbered as on the 2024 and 2025 forms (2026 renumbers the same amounts: 7-10 for 14, 15, 16
    // and 19, 13a-13z for 17a-17z, 16a-16c for 5-7, 17a for 9, 17c for 13, 18 for 8; the Additional Medicare Tax is split
    // between 11 and 17b). Line 17h is 20% of W-2 box 12 code Z and of Form 1099-MISC box 15 plus the section
    // 409A(a)(1)(B)(ii) interest; line 17k is W-2 code K plus 20% of the excess parachute payments on Forms 1099.
    scheduleTwo['4'] = r2(selfEmploymentTax);
    scheduleTwo['5'] = r2(unreportedTipsFicaTax);
    scheduleTwo['6'] = r2(uncollectedWagesFicaTax);
    scheduleTwo['7'] = r2(scheduleTwo['5'] + scheduleTwo['6']);
    scheduleTwo['8'] = r2(earlyDistributionPenaltyTax);
    scheduleTwo['9'] = r2(householdEmploymentTax);
    scheduleTwo['10'] = year <= 2024 ? scheduleTwoAmount('firstTimeHomebuyerCreditRepayment') : 0;
    scheduleTwo['11'] = r2(additionalMedicareTax);
    scheduleTwo['12'] = r2(niit);
    scheduleTwo['13'] = r2(w2Summary.uncollectedTax);
    scheduleTwo['14'] = scheduleTwoAmount('residentialLotTimeshareInstallmentInterest');
    scheduleTwo['15'] = scheduleTwoAmount('largeInstallmentSaleDeferredTaxInterest');
    scheduleTwo['16'] = scheduleTwoAmount('lowIncomeHousingCreditRecapture');
    scheduleTwo['17a'] = scheduleTwoAmount('otherCreditsRecapture');
    scheduleTwo['17b'] = scheduleTwoAmount('federalMortgageSubsidyRecapture');
    scheduleTwo['17c'] = form8889PartsIIAndIII.length > 0 ? r2(form8889PartsIIAndIII.reduce((t, f) => t + f.distributionAdditionalTax, 0)) : scheduleTwoAmount('hsaDistributionAdditionalTax');
    scheduleTwo['17d'] = form8889PartsIIAndIII.length > 0 ? r2(form8889PartsIIAndIII.reduce((t, f) => t + f.testingPeriodAdditionalTax, 0)) : scheduleTwoAmount('hsaTestingPeriodAdditionalTax');
    if (form8889PartsIIAndIII.length > 0 && (scheduleTwoAmount('hsaDistributionAdditionalTax') !== scheduleTwo['17c'] && scheduleTwoAmount('hsaDistributionAdditionalTax') > 0 || scheduleTwoAmount('hsaTestingPeriodAdditionalTax') !== scheduleTwo['17d'] && scheduleTwoAmount('hsaTestingPeriodAdditionalTax') > 0)) {
        scheduleOneNotes.push('Schedule 2 lines 17c and 17d: the amounts typed earlier are not used; Form 8889 lines 17b and 21 are figured from the HSA distributions and testing-period entries.');
    }
    scheduleTwo['17e'] = form8853PartII ? form8853PartII.lines['9b'] : 0;
    scheduleTwo['17f'] = form8853PartII ? form8853PartII.lines['13b'] : 0;
    scheduleTwo['17g'] = scheduleTwoAmount('fractionalInterestContributionRecapture');
    scheduleTwo['17h'] = r2(w2Summary.section409ATax + miscNonqualifiedDeferredCompensation * 0.20 + scheduleTwoAmount('section409AInterest'));
    scheduleTwo['17i'] = scheduleTwoAmount('section457ADeferredCompensationTax');
    scheduleTwo['17j'] = scheduleTwoAmount('excessBenefitsTaxSection72m5');
    scheduleTwo['17k'] = r2(w2Summary.goldenParachuteExcise + necGoldenParachute * 0.20);
    scheduleTwo['17l'] = scheduleTwoAmount('trustAccumulationDistributionTax');
    scheduleTwo['17m'] = scheduleTwoAmount('expatriatedCorporationInsiderStockTax');
    scheduleTwo['17n'] = scheduleTwoAmount('lookBackInterest');
    scheduleTwo['17z'] = scheduleTwoAmount('anyOtherTaxes');
    scheduleTwo['18'] = r2(['17a', '17b', '17c', '17d', '17e', '17f', '17g', '17h', '17i', '17j', '17k', '17l', '17m', '17n', '17z'].reduce((t, k) => t + scheduleTwo[k], 0));
    scheduleTwo['19'] = scheduleTwoAmount('electivePaymentRecaptureForm4255Line1d');
    // Line 21: "Add lines 4, 7 through 16, 18, and 19" (2024 and 2025; the 2026 line 21 is the same total).
    scheduleTwo['21'] = r2(['4', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '18', '19'].reduce((t, k) => t + scheduleTwo[k], 0));
    // Form 1040 line 23: Schedule 2 line 21, the Part II taxes (the AMT and line 1 additions are in Part I, on line 17).
    const scheduleTwoPartTwoTotal = scheduleTwo['21'];
    const totalOtherTaxes = r2(scheduleTwo['3'] + scheduleTwo['21']);
    const otherTaxParts = [];
    if (selfEmploymentTax > 0) {
        otherTaxParts.push(`Schedule SE (${formatCurrencyExact(selfEmploymentTax)})`);
    }
    if (additionalMedicareTax > 0 || niit > 0) {
        otherTaxParts.push(`Form 8959 (${formatCurrency(excessMedWages)} × 0.9% = ${formatCurrencyExact(additionalMedicareTax)}) + Form 8960 (min(NII ${formatCurrency(netInvestmentIncome)}, MAGI Excess ${formatCurrency(magiExcessOverNiit)}) × 3.8% = ${formatCurrencyExact(niit)})`);
    }
    if (amt > 0) {
        otherTaxParts.push(`Form 6251 AMT (${formatCurrencyExact(amt)})`);
    }
    if (earlyDistributionPenaltyTax > 0) {
        otherTaxParts.push(`Form 5329 10% Penalty (${formatCurrencyExact(earlyDistributionPenaltyTax)})`);
    }
    if (w2ScheduleTwoTaxes > 0) {
        otherTaxParts.push(`W-2 Box 12 Taxes (${formatCurrencyExact(w2ScheduleTwoTaxes)})`);
    }
    const otherTaxesCalc = {
        result: totalOtherTaxes,
        scheduleTwo,
        selfEmploymentTax,
        halfSelfEmploymentTaxDeduction,
        additionalMedicareTax,
        niit,
        amt,
        earlyDistributionPenaltyTax,
        netInvestmentIncome,
        totalOtherTaxes,
        seTaxableEarnings,
        seSSPortion,
        seMedPortion,
        combinedMedAndSeWages,
        addMedThreshold,
        excessMedWages,
        niitThreshold,
        magiExcessOverNiit,
        amti,
        amtAllowedDeductions,
        amtExemption,
        tentativeMinimumTax,
        form6251,
        form6251PartIII,
        earlyDist1099RTotal,
        scheduleTwoPartTwoTotal,
        w2ScheduleTwoTaxes,
        form8959Line24,
        scheduleSE,
        scheduleSEBy,
        form4137,
        form4137By,
        unreportedTipsFicaTax,
        form8919By,
        uncollectedWagesFicaTax,
        form8959: { '1': r2(totalMedWages), '2': form8959Line2, '4': form8959Line4, '5': addMedThreshold, '7': form8959Line7, '13': form8959Line13, '17': form8959Line17, '18': additionalMedicareTax, '22': form8959Line22, '24': form8959Line24 },
        form8960,
        sourceFields: ['calc-agi', ...w2List.map((w, idx) => `w2-${w.id || idx}-box5`)],
        generalFormula: 'Schedule 2 Other Taxes = Schedule SE (15.3%) + Form 8959 Additional Medicare (0.9% over $200k) + Form 8960 NIIT (3.8%) + Form 6251 AMT',
        pluggedFormula: totalOtherTaxes > 0
            ? `${otherTaxParts.join(' + ')} = ${formatCurrencyExact(totalOtherTaxes)}`
            : 'Schedule 2 Other Taxes (Schedule SE / Form 8959 / Form 8960 / AMT) = $0'
    };
    // 9. Total Federal Tax Liability: Form 1040 line 22 = line 18 − line 21 (not below zero); line 24 = line 22 + line 23.
    const form1040Line22 = Math.round(Math.max(0, form1040Line18 - totalNonRefundableCredits) * 100) / 100;
    const totalTaxLiability = Math.round((form1040Line22 + scheduleTwoPartTwoTotal) * 100) / 100;
    const taxLines = {
        line16: taxBeforeCredits,
        line17: form1040Line17,
        line18: form1040Line18,
        line21: totalNonRefundableCredits,
        line22: form1040Line22,
        line23: scheduleTwoPartTwoTotal,
        line24: totalTaxLiability
    };
    const totalTaxCalc = {
        result: totalTaxLiability,
        sourceFields: [
            'calc-tax-before-credits',
            'calc-total-credits',
            ...(totalOtherTaxes > 0 ? ['calc-other-taxes'] : [])
        ],
        generalFormula: totalOtherTaxes > 0
            ? 'Line 24 Total Tax = max(0, Line 16 Tax + Line 17 AMT − Line 21 Credits) + Line 23 Schedule 2 Other Taxes'
            : 'Line 24 Total Tax = max(0, Line 16 Tax − Line 21 Credits)',
        pluggedFormula: totalOtherTaxes > 0
            ? `Total Tax = max(0, ${formatCurrencyExact(taxBeforeCredits)}${form1040Line17 > 0 ? ` + ${formatCurrencyExact(form1040Line17)} AMT` : ''} − ${formatCurrencyExact(totalNonRefundableCredits)}) + ${formatCurrencyExact(scheduleTwoPartTwoTotal)} = ${formatCurrencyExact(totalTaxLiability)}`
            : `Total Tax = max(0, ${formatCurrencyExact(taxBeforeCredits)} − ${formatCurrencyExact(totalNonRefundableCredits)}) = ${formatCurrencyExact(totalTaxLiability)}`
    };
    // 10. Total Federal Income Tax Withheld & Payments (W-2 Box 2 + 1099 Box 4 Withholding + Estimated Tax Payments + Refundable Credits + Schedule 3 Line 11 Excess SS Tax Credit)
    const box2Values = w2List.map(w => Number(w.box2) || 0);
    const w2Box2Total = box2Values.reduce((sum, val) => sum + val, 0);
    // Form 1040 line 26. Dated payments (WP-F8, for Form 2210) replace the one typed amount when any is entered.
    const estimatedTaxPaymentRows = (state.dependents?.estimatedTaxPaymentRows || []).filter(p => (Number(p.amount) || 0) > 0);
    const estimatedTaxPaymentsTyped = Math.max(0, Number(state.dependents?.estimatedTaxPayments) || 0);
    const estimatedTaxPayments = estimatedTaxPaymentRows.length > 0
        ? r2(estimatedTaxPaymentRows.reduce((t, p) => t + Math.max(0, Number(p.amount) || 0), 0))
        : estimatedTaxPaymentsTyped;
    const form2210Notes = [];
    if (estimatedTaxPaymentRows.length > 0 && estimatedTaxPaymentsTyped > 0 && estimatedTaxPaymentsTyped !== estimatedTaxPayments) {
        form2210Notes.push(`Line 26: the typed estimated tax payments (${formatCurrencyExact(estimatedTaxPaymentsTyped)}) are ignored; the payments entered with dates add up to ${formatCurrencyExact(estimatedTaxPayments)}.`);
    }
    // Form 1040 line 25c (2024, 2025 and 2026 instructions): W-2G box 4, Schedule K-1 withholding, Form 8959 line 24, and
    // "Tax withheld that is shown on Form 1042-S, Form 8805, or Form 8288-A" (entered as one amount). Line 25b is the
    // Forms 1099 (and SSA-1099 / RRB-1099) withholding.
    const otherFormsWithholding = Math.max(0, Number(state.dependents?.otherFormsWithholding) || 0);
    const withholdingLines = {
        line25a: r2(w2Box2Total),
        line25b: r2(extra1099WithheldTotal - line25cSourceWithheld),
        line25c: r2(line25cSourceWithheld + form8959Line24 + otherFormsWithholding),
        line25d: r2(w2Box2Total + extra1099WithheldTotal + form8959Line24 + otherFormsWithholding),
    };
    const totalWithheld = Math.round((withholdingLines.line25d + estimatedTaxPayments + totalRefundableCredits + excessSSTaxCredit) * 100) / 100;
    const w2WithheldFieldIds = [
        ...w2List.map((w, idx) => `w2-${w.id || idx}-box2`),
        ...(excessSSTaxCredit > 0 ? ['calc-fica-breakdown'] : []),
        ...(totalRefundableCredits > 0 ? ['calc-total-credits'] : [])
    ];
    const paymentExtras = [];
    if (extra1099WithheldTotal > 0)
        paymentExtras.push(`${formatCurrencyExact(extra1099WithheldTotal)} (1099 WH)`);
    if (form8959Line24 > 0)
        paymentExtras.push(`${formatCurrencyExact(form8959Line24)} (Form 8959 Add'l Medicare WH)`);
    if (otherFormsWithholding > 0)
        paymentExtras.push(`${formatCurrencyExact(otherFormsWithholding)} (1042-S / 8805 / 8288-A WH)`);
    if (estimatedTaxPayments > 0)
        paymentExtras.push(`${formatCurrencyExact(estimatedTaxPayments)} (1040-ES)`);
    if (totalRefundableCredits > 0)
        paymentExtras.push(`${formatCurrencyExact(totalRefundableCredits)} (Refundable Credits)`);
    if (excessSSTaxCredit > 0)
        paymentExtras.push(`${formatCurrencyExact(excessSSTaxCredit)} (Excess SS Credit)`);
    const withholdingCalc = {
        result: totalWithheld,
        sourceFields: w2WithheldFieldIds,
        generalFormula: paymentExtras.length > 0
            ? 'Total Federal Payments = ∑(W-2 Box 2) + Schedule 3 Line 11 Excess Social Security Tax Credit & Refundable Payments'
            : (w2List.length === 1 ? 'Total Withholding = W-2 Box 2' : 'Total Withholding = ∑(W-2 Box 2)'),
        pluggedFormula: paymentExtras.length > 0
            ? `Total Payments = ${box2Values.map(v => formatCurrencyExact(v)).join(' + ')} + ${paymentExtras.join(' + ')} = ${formatCurrencyExact(totalWithheld)}`
            : (w2List.length === 1
                ? `Total Withholding = ${formatCurrencyExact(box2Values[0])}`
                : `Total Withholding = ${box2Values.map(v => formatCurrencyExact(v)).join(' + ')} = ${formatCurrencyExact(totalWithheld)}`)
    };
    // Form 2210 (WP-F8), figured only when its facts are entered: last year's tax, dated estimated payments or the Form 2210
    // inputs. Part I line 2 is the Schedule 2 taxes listed in the instructions (line 8 only for the additional tax on
    // distributions, Form 5329 lines 4, 8 and 63); line 3 the refundable credits; line 6 line 25d plus Schedule 3 line 11.
    const form2210Facts = state.dependents?.form2210Facts || {};
    let form2210;
    if (hasForm2210Facts(state.dependents?.form2210Facts, estimatedTaxPaymentRows, state.priorYearReturn)) {
        const partOneOtherTaxKeys = ['4', '10', '11', '12', '14', '15', '16', '17a', '17c', '17d', '17e', '17f', '17g', '17h', '17i', '17j', '17l', '17z', '19'];
        const distributionTaxes = r2(form5329.reduce((t, f) => t + f.scheduleTwoLine5For2026, 0));
        form2210 = computeForm2210({
            year,
            filingStatus: effectiveStatus,
            taxAfterCredits: form1040Line22,
            otherTaxes: r2(partOneOtherTaxKeys.reduce((t, k) => t + (scheduleTwo[k] || 0), 0) + distributionTaxes),
            householdEmploymentTax: scheduleTwo['9'] || 0,
            // The payment with an extension request (Schedule 3 line 10) is a payment, not a credit.
            refundableCredits: r2(totalRefundableCredits - schedule3['10']),
            withholding: r2(withholdingLines.line25d + excessSSTaxCredit),
            prior: state.priorYearReturn,
            facts: form2210Facts,
            payments: estimatedTaxPaymentRows,
            standardDeduction: standardDeductionBase,
            itemizes: chosenMethod === 'itemized',
            taxOnTaxableIncome: t => computeLine16Tax({
                taxableIncome: t.taxableIncome, qualifiedDividends: t.qualifiedDividends,
                scheduleDLine15: t.netCapitalGain, scheduleDLine16: t.netCapitalGain, scheduleDLine18: 0, scheduleDLine19: 0,
                brackets, ltcgBrackets,
            }).tax,
        });
        form2210Notes.push(...form2210.notes);
        if (form2210.penalty > 0)
            form2210Notes.push(`Line 38: estimated tax penalty of ${formatCurrencyExact(form2210.penalty)} from Form 2210 line 19.`);
    }
    else if (r2(totalTaxLiability - totalWithheld) >= 1000) {
        form2210Notes.push('Line 38: $1,000 or more is owed; enter last year\'s tax and the dates of any estimated payments to see whether Form 2210 gives an estimated tax penalty.');
    }
    // Form 1040 line 38: "If you are due a refund, subtract the penalty from the overpayment you show on line 34"; when tax
    // is owed it is added to line 37.
    const form1040Line38 = form2210 ? form2210.penalty : 0;
    // 11. Final Refund or Amount You Owe
    const netDifference = Math.round((totalWithheld - totalTaxLiability - form1040Line38) * 100) / 100;
    const isRefund = netDifference >= 0;
    const finalAmount = Math.abs(netDifference);
    const finalResultCalc = {
        result: finalAmount,
        isRefund: isRefund,
        netDifference: netDifference,
        sourceFields: ['calc-total-withholding', 'calc-total-tax-liability'],
        generalFormula: isRefund
            ? `Refund = Total Payments (Withholding) − Total Tax Liability${form1040Line38 > 0 ? ' − Line 38 Estimated Tax Penalty' : ''}`
            : `Amount Owed = Total Tax Liability − Total Payments (Withholding)${form1040Line38 > 0 ? ' + Line 38 Estimated Tax Penalty' : ''}`,
        pluggedFormula: isRefund
            ? `Refund = ${formatCurrencyExact(totalWithheld)} − ${formatCurrencyExact(totalTaxLiability)}${form1040Line38 > 0 ? ` − ${formatCurrencyExact(form1040Line38)}` : ''} = ${formatCurrencyExact(finalAmount)}`
            : `Amount Owed = ${formatCurrencyExact(totalTaxLiability)} − ${formatCurrencyExact(totalWithheld)}${form1040Line38 > 0 ? ` + ${formatCurrencyExact(form1040Line38)}` : ''} = ${formatCurrencyExact(finalAmount)}`
    };
    // Form 1040 lines 34 to 36: "Enter on line 36 the amount, if any, of the overpayment on line 34 you want applied to
    // your [next year] estimated tax"; line 35a is the rest of line 34 ("Lines 35a, 36, and 38 must equal line 34").
    const overpaymentLine34 = r2(Math.max(0, totalWithheld - totalTaxLiability));
    const overpaymentAfterPenalty = isRefund ? finalAmount : 0;
    const overpaymentLine36Typed = Math.max(0, Number(state.dependents?.overpaymentAppliedToNextYearEstimatedTax) || 0);
    const overpaymentLine36 = r2(Math.min(overpaymentAfterPenalty, overpaymentLine36Typed));
    const overpaymentLines = { line34: overpaymentLine34, line35a: r2(overpaymentAfterPenalty - overpaymentLine36), line36: overpaymentLine36, line38: form1040Line38 };
    const form1040Notes = [...form8962TypedNotes, ...foreignTaxCreditNotes, ...form5695Notes, ...form8936Notes];
    form5329.forEach(f => f.notes.forEach(n => form1040Notes.push((iraRoles.length > 1 ? (f.owner === 'spouse' ? 'Spouse, Form 5329: ' : 'Taxpayer, Form 5329: ') : 'Form 5329: ') + n)));
    form8606.forEach(f => f.notes.forEach(n => form1040Notes.push((iraRoles.length > 1 ? (f.owner === 'spouse' ? 'Spouse: ' : 'Taxpayer: ') : '') + n)));
    if (overpaymentLine36Typed > overpaymentLine36) {
        form1040Notes.push(overpaymentLine34 > 0
            ? `Line 36 is limited to the overpayment on line 34 (${formatCurrencyExact(overpaymentLine34)}).`
            : 'Line 36: there is no overpayment on line 34 to apply to next year\'s estimated tax.');
    }
    // Form 1040-ES for next year (WP-F8), from what the filer expects and this return. Nothing on this return depends on it.
    const nextYearEstimatedTaxFacts = state.dependents?.nextYearEstimatedTaxFacts;
    const creditLinesThatEnded = year >= 2025 ? ['5a', '5b', '6f', '6m', ...(year >= 2026 ? ['6j'] : [])] : [];
    const creditsThatEnded = r2(creditLinesThatEnded.reduce((t, k) => t + (schedule3[k] || 0), 0));
    const taxesDueOnlyWithTheReturn = ['13', '17b', '17k', '17m', '17n'];
    const estimatedOtherTaxes = r2(['8', '10', '11', '12', '14', '15', '16', '18', '19'].reduce((t, k) => t + (scheduleTwo[k] || 0), 0)
        - ['17b', '17k', '17m', '17n'].reduce((t, k) => t + (scheduleTwo[k] || 0), 0));
    const form1040Es = hasNextYearEstimatedTaxFacts(nextYearEstimatedTaxFacts) ? computeForm1040Es({
        returnYear: year,
        facts: nextYearEstimatedTaxFacts || {},
        figures: estimatedTaxYearFigures(year),
        taxOnTaxableIncome: t => computeLine16Tax({ ...t, useTaxRateSchedules: true }).tax,
        thisYear: {
            filingStatus: state.filingStatus || effectiveStatus,
            adjustedGrossIncome: agi,
            itemizes: chosenMethod === 'itemized',
            itemizedDeductions: totalItemized,
            charitableDeductionWithoutItemizing: nonItemizerCharityDeduction,
            ageOrBlindnessBoxes: age65OrBlindCount,
            claimedAsDependent: claimableFiler,
            earnedIncome: dependentEarnedIncome,
            standardDeductionIsZero: spouseItemizesSeparately || dualStatusNoStandardDeduction,
            qualifiedBusinessIncomeDeduction: qbiDeduction,
            scheduleOneADeductions: scheduleOneATotal,
            qualifiedDividends: qualifiedDividendsTotal,
            scheduleDLine15, scheduleDLine16, scheduleDLine18: collectiblesGain, scheduleDLine19: unrecaptured1250Gain,
            alternativeMinimumTax: scheduleTwo['2'],
            childInterestAndDividendTaxForm8814: form8814?.tax || 0,
            creditsAllowedAgainNextYear: r2(totalNonRefundableCredits - creditsThatEnded),
            creditsThatEnded,
            selfEmploymentTax: scheduleTwo['4'],
            householdEmploymentTax: scheduleTwo['9'],
            otherTaxesWithoutHousehold: estimatedOtherTaxes,
            refundableCredits: r2(totalRefundableCredits - schedule3['10']),
            incomeTaxWithheld: withholdingLines.line25d,
            // Line 24 less Schedule 2 lines 5 and 6, the line 8 taxes on excess contributions and accumulations, the Exception 2
            // taxes, and the refundable credits of lines 27a to 30 and Schedule 3 lines 9 and 12.
            taxForPriorYearRule: r2(Math.max(0, totalTaxLiability - scheduleTwo['7'] - scheduleTwo['8']
                + r2(form5329.reduce((t, f) => t + f.scheduleTwoLine5For2026, 0))
                - taxesDueOnlyWithTheReturn.reduce((t, k) => t + (scheduleTwo[k] || 0), 0)
                - (totalRefundableCredits - schedule3['10'] - schedule3['14']))),
            overpaymentAppliedToNextYear: overpaymentLine36,
            usesSpecialTaxMethod: !!form8615 || usesScheduleJ || foreignEarnedExclusion > 0,
        },
    }) : undefined;
    const extensionRequestFacts = state.dependents?.extensionRequestFacts;
    const form4868 = hasExtensionRequestFacts(extensionRequestFacts) ? computeForm4868({
        year, facts: extensionRequestFacts || {}, totalTax: totalTaxLiability,
        paymentsWithoutExtensionPayment: r2(totalWithheld - schedule3['10']), extensionPayment: schedule3['10'],
    }) : undefined;
    // Form 1040-X (WP-F8): this return in the lines of the form, and the form when the return is an amended one.
    const returnAmountsForForm1040X = {
        adjustedGrossIncome: agi,
        deduction: r2(chosenDeduction + nonItemizerCharityDeduction),
        charityInDeduction: nonItemizerCharityDeduction,
        qualifiedBusinessIncomeDeduction: qbiDeduction,
        scheduleOneADeductions: scheduleOneATotal,
        taxIncludingScheduleTwoPartOne: form1040Line18,
        nonrefundableCredits: totalNonRefundableCredits,
        otherTaxes: scheduleTwoPartTwoTotal,
        taxWithheld: r2(withholdingLines.line25d + excessSSTaxCredit),
        estimatedTaxPayments,
        earnedIncomeCredit: eitc,
        otherRefundableCredits: r2(totalRefundableCredits - eitc - schedule3['10']),
        overpaymentOnReturn: overpaymentLine34,
        extensionPayment: schedule3['10'],
        taxMethod: form8615 ? 'F8615' : usesScheduleJ ? 'Sch J' : foreignEarnedExclusion > 0 ? 'FEITW'
            : { tax_table: 'Table', tax_computation_worksheet: 'TCW', qdcg_worksheet: 'QDCGTW', schedule_d_worksheet: 'Sch D' }[line16.method],
    };
    const amendedReturnFacts = state.dependents?.amendedReturnFacts;
    const form1040X = hasAmendedReturnFacts(amendedReturnFacts)
        ? computeForm1040X({ year, facts: amendedReturnFacts || {}, corrected: returnAmountsForForm1040X }) : undefined;
    // Form 8379 (WP-F8): the items of the joint return, and those the return itself shows for one spouse.
    const injuredSpouseFacts = state.dependents?.injuredSpouseFacts;
    let form8379;
    if (hasInjuredSpouseFacts(injuredSpouseFacts)) {
        const lineOneA = w2Summary.line1a - scheduleOneItems.movedFromW2Box1 + excessReimbursementLine1a;
        const onJointReturn = {
            '13a': r2(lineOneA), '13b': r2(agi + totalAdjustments - lineOneA), '14': totalAdjustments, '15': chosenDeduction,
            '16': totalNonRefundableCredits, '17': returnAmountsForForm1040X.otherRefundableCredits,
            '18': r2(scheduleTwo['1z'] + scheduleTwoPartTwoTotal), '19': returnAmountsForForm1040X.taxWithheld,
            '20': r2(estimatedTaxPayments + schedule3['10']),
        };
        const ofW2s = (person, box) => r2(w2List.filter(w => (w.owner === 'spouse' ? 'spouse' : 'taxpayer') === person)
            .reduce((t, w) => t + (Number(w[box]) || 0), 0));
        const knownBySpouse = {};
        // Only when the Forms W-2 make up the whole line; otherwise the couple divides it.
        const wagesOf = { taxpayer: ofW2s('taxpayer', 'box1'), spouse: ofW2s('spouse', 'box1') };
        if (Math.abs(wagesOf.taxpayer + wagesOf.spouse - onJointReturn['13a']) < 0.01)
            knownBySpouse['13a'] = wagesOf;
        const withheldOf = { taxpayer: ofW2s('taxpayer', 'box2'), spouse: ofW2s('spouse', 'box2') };
        if (Math.abs(withheldOf.taxpayer + withheldOf.spouse - onJointReturn['19']) < 0.01)
            knownBySpouse['19'] = withheldOf;
        // Line 15: half of the basic standard deduction, and each spouse's own boxes for age and blindness.
        if (chosenMethod === 'standard' && netQualifiedDisasterLoss === 0 && (age65OrBlindCount === 0 || tpInfo.dateOfBirth)) {
            knownBySpouse['15'] = {
                taxpayer: r2(basicStandardDeduction / 2 + (age65OrBlindCount ? boxesFor(tpInfo) * perBoxAddStdDed : 0)),
                spouse: r2(basicStandardDeduction / 2 + (age65OrBlindCount ? boxesFor(spInfo) * perBoxAddStdDed : 0)),
            };
        }
        // Line 18: self-employment tax belongs to the spouse who earned the income.
        const selfEmploymentTaxOf = { taxpayer: r2(scheduleSEBy.taxpayer?.tax || 0), spouse: r2(scheduleSEBy.spouse?.tax || 0) };
        if (onJointReturn['18'] > 0 && Math.abs(selfEmploymentTaxOf.taxpayer + selfEmploymentTaxOf.spouse - onJointReturn['18']) < 0.01)
            knownBySpouse['18'] = selfEmploymentTaxOf;
        const periodStates = (state.residencyPeriods || []).map(p => p.state);
        form8379 = computeForm8379({
            facts: injuredSpouseFacts || {}, isJointReturn, onJointReturn, knownBySpouse,
            statesOfResidence: periodStates.length ? periodStates : [state.residentState || ''],
            claimsEarnedIncomeOrAdditionalChildCredit: eitc > 0 || additionalChildTaxCredit > 0,
            hasRefundableCredits: r2(onJointReturn['17'] - additionalChildTaxCredit) > 0,
            overpayment: overpaymentLine34,
        });
    }
    // Lines 35b to 35d and Form 8888 (WP-F8).
    const refundDepositFacts = state.dependents?.refundDepositFacts;
    const refundDeposit = hasRefundDepositFacts(refundDepositFacts) ? computeRefundDeposit({
        year, facts: refundDepositFacts || {}, refund: form1040X ? form1040X.lines['22'] || 0 : overpaymentLines.line35a,
        isAmendedReturn: !!form1040X, filesForm8379: form8379?.outcome === 'file_form', isJointReturn,
    }) : undefined;
    // Form 9465 (WP-F8): line 5 is line 37, or line 20 of Form 1040-X.
    const paymentPlanFacts = state.dependents?.paymentPlanFacts;
    const form9465 = hasPaymentPlanFacts(paymentPlanFacts) ? computeForm9465({
        facts: paymentPlanFacts || {}, amountOwedOnReturn: form1040X ? form1040X.lines['20'] || 0 : isRefund ? 0 : finalAmount,
    }) : undefined;
    // The digital assets question. "Check the 'Yes' box ... if at any time during [year], you (a) received (as a reward,
    // award, or payment for property or services); or (b) sold, exchanged, or otherwise disposed of a digital asset (or
    // any financial interest in any digital asset)." A sale reported on Form 1099-DA or marked as a digital asset, or an
    // amount on Schedule 1 line 8v (digital assets received as ordinary income), means the answer is Yes.
    const digitalAssetsAnswer = hh.digitalAssetsAnswer === 'yes' || hh.digitalAssetsAnswer === 'no' ? hh.digitalAssetsAnswer : null;
    const digitalAssetEntries = (state.otherIncome?.capitalSales || []).some(sale => sale.reportedOn === '1099-DA' || !!sale.digitalAsset)
        || (schedule1Lines['8v'] || 0) !== 0;
    if (digitalAssetEntries && digitalAssetsAnswer !== 'yes') {
        form1040Notes.push(digitalAssetsAnswer === 'no'
            ? 'Digital assets question: you answered No, but a digital asset sale (Form 1099-DA or marked as a digital asset) or a Schedule 1 line 8v amount is entered, so the answer should be Yes.'
            : 'Digital assets question: a digital asset sale or a Schedule 1 line 8v amount is entered, so answer Yes.');
    }
    // Form 2210 and line 26 notes last, so the notes above keep their places for returns that had them.
    form1040Notes.push(...form2210Notes);
    form1040Notes.push(...scheduleHNotes);
    form1040Notes.push(...scheduleRNotes);
    form1040Notes.push(...form8615Notes);
    form1040Notes.push(...scheduleJNotes);
    if (form8814) {
        form1040Notes.push(...form8814.notes);
        if (form8814.tax > 0)
            form1040Notes.push(`Line 16: includes ${formatCurrencyExact(form8814.tax)} of tax from Form 8814 line 15 (box 1 checked).`);
    }
    form1040Notes.push(...(opts.form4972?.notes || []));
    // 12. FICA Breakdown (Social Security & Medicare from W2 boxes 3, 4, 5, 6 + Excess SS Tax Credit)
    const ficaCalc = {
        result: totalFicaWithheld,
        ssWages: totalSSWages,
        ssTax: totalSSTax,
        medWages: totalMedWages,
        medTax: totalMedTax,
        totalFica: totalFicaWithheld,
        excessSSTaxCredit,
        sourceFields: [
            ...w2List.map((w, idx) => `w2-${w.id || idx}-box4`),
            ...w2List.map((w, idx) => `w2-${w.id || idx}-box6`)
        ],
        generalFormula: excessSSTaxCredit > 0
            ? `Total FICA Withheld = Box 4 SS + Box 6 Medicare (Excess SS over ${formatCurrencyExact(maxAnnualSSTax)} cap = ${formatCurrencyExact(excessSSTaxCredit)} credited on Schedule 3 Line 11)`
            : 'Total FICA Taxes = Social Security Tax (Box 4) + Medicare Tax (Box 6)',
        pluggedFormula: excessSSTaxCredit > 0
            ? `Total FICA = ${formatCurrencyExact(totalSSTax)} (SS) + ${formatCurrencyExact(totalMedTax)} (Medicare) = ${formatCurrencyExact(totalFicaWithheld)} ➔ Schedule 3 Excess SS Credit = ${formatCurrencyExact(excessSSTaxCredit)}`
            : `Total FICA = ${formatCurrencyExact(totalSSTax)} + ${formatCurrencyExact(totalMedTax)} = ${formatCurrencyExact(totalFicaWithheld)}`
    };
    // Effective Tax Rate
    const effectiveRate = grossIncome > 0 ? (totalTaxLiability / grossIncome) : 0;
    const effectiveRateCalc = {
        rate: effectiveRate,
        sourceFields: ['calc-total-tax-liability', 'calc-gross-income'],
        generalFormula: 'Effective Tax Rate = Total Tax Liability ÷ Gross Income',
        pluggedFormula: `Effective Rate = ${formatCurrencyExact(totalTaxLiability)} ÷ ${formatCurrency(grossIncome)} = ${formatPercent(effectiveRate)}`
    };
    // The federal return as figured; every state module reads its starting point and credits from it (WP-S0).
    const federalResult = {
        year,
        filingStatus,
        w2Count: w2List.length,
        w2WagesCalc,
        grossIncomeCalc,
        adjustmentsCalc,
        agiCalc,
        deductionCalc,
        deductionLines,
        qbiDeduction,
        qbi: qbiCalc,
        itemizedCalc,
        additionalDeductionsCalc,
        capitalGainsCalc,
        scheduleECalc,
        taxableIncomeCalc,
        taxBeforeCreditsCalc,
        creditsCalc,
        otherTaxesCalc,
        totalTaxCalc,
        taxLines,
        withholdingCalc,
        finalResultCalc,
        ficaCalc,
        stateTaxCalc,
        effectiveRateCalc,
        dependentsCalc,
        claimOfRight: ssaNetRepayment > 0 ? {
            netRepayment: ssaNetRepayment, taxedEarlier: ssaTaxedEarlier, priorYearTaxDecrease: ssaRepaymentTaxDecrease,
            eligible: claimOfRightEligible,
            method: !claimOfRightEligible ? 'none' : (opts.claimOfRightCredit ? 'credit' : 'deduction'),
            deduction: claimOfRightDeduction, credit: claimOfRightCredit,
        } : undefined,
        filingStatusCheck,
        personIncome: ['taxpayer', 'spouse'].reduce((acc, who) => {
            const wages = personWages(who, w => w.box1);
            acc[who] = {
                wages,
                socialSecurityWages: ssWagesBy[who],
                socialSecurityTaxWithheld: personWages(who, w => w.box4),
                medicareWages: personWages(who, w => w.box5),
                selfEmploymentProfit: seProfitBy[who],
                earnedIncome: wages + Math.max(0, seProfitBy[who])
            };
            return acc;
        }, {}),
        incomeLines,
        schedule1Lines,
        typedScheduleOneOtherIncome: { gamblingWinningsNotOnW2G: winningsNotOnW2G, otherIncomeLine8z: scheduleOneItems.byLine['8z'] || 0 },
        scheduleB,
        scheduleD,
        scheduleC,
        recoveries,
        socialSecurity,
        schedule1AdjustmentLines,
        alimonyDetails: {
            receivedAgreementMonth: alimonyReceivedResult?.agreementMonth || '',
            paidAgreementMonth: alimonyPaidResult?.agreementMonth || '',
            paidRecipientSsn: alimonyPaidResult?.recipientSsn || '',
        },
        scheduleOneNotes: form8839 ? [...scheduleOneNotes, ...form8839.notes] : scheduleOneNotes,
        form8839,
        form8962: form8962 || undefined,
        form8606: form8606.length > 0 ? form8606 : undefined,
        form5329: form5329.some(f => f.total > 0 || f.notes.length > 0) ? form5329 : undefined,
        form1116,
        form5695,
        form8936,
        form2210,
        form1040Es,
        form4868,
        returnAmountsForForm1040X,
        form1040X,
        form8379,
        refundDeposit,
        form9465,
        form8615,
        scheduleJ: scheduleJ ? { ...scheduleJ, used: usesScheduleJ, taxWithoutAveraging } : undefined,
        form8814,
        scheduleH,
        scheduleR,
        amtForm1116,
        rentalProperties: rentalPropertyResults,
        homesUsedForBusiness: figuredHomesOfPersons.length > 0 ? figuredHomesOfPersons : undefined,
        notesOnHomes: notesOnHomes.length > 0 ? notesOnHomes : undefined,
        wholeTaxesOfMainHome: wholeTaxesOfMainHome(state.itemizedDeductions, interestAndTaxesOfHomes),
        interestAndTaxesOfHomes: interestAndTaxesOfHomes.length > 0 ? interestAndTaxesOfHomes : undefined,
        homeDeductionLimitsUsed: homeDeductionLimits,
        homeDeductionLimitsFigured: { stateAndLocalTaxLimit: saltCap, personalStateAndLocalTaxes: totalSaltPaid, premiumShareByProperty },
        form8582,
        form4562,
        amortizationOfYear,
        scheduleF: scheduleF.length > 0 ? scheduleF : undefined,
        form4797,
        form4684,
        form8815: opts.form8815,
        // The losses behind the line 8a deduction, for state returns; this year's own loss is added after the return is figured.
        ...(opts.netOperatingLossDeduction ? { form172: { carriedToYear: opts.netOperatingLossDeduction } } : {}),
        form461,
        businessLossLimitAsFigured: form461Figured,
        form7206,
        form982: opts.form982,
        form4972: opts.form4972,
        form2106,
        nonbusinessK1Amounts: k1NonbusinessAmounts(true),
        casualtyNotes: casualtyNotes.length ? casualtyNotes : undefined,
        form8582PartIX,
        form8889PartsIIAndIII: form8889PartsIIAndIII.length > 0 ? form8889PartsIIAndIII : undefined,
        form3903,
        excessElectiveDeferrals: excessDeferrals.results,
        form8853PartI,
        form8853PartII: form8853PartII?.lines,
        form8853SectionC,
        withholdingLines,
        form1099KNotIncomeTotal,
        selfEmployedHealthInsuranceWorksheet,
        overpaymentLines,
        digitalAssetsAnswer,
        form1040Notes,
        schedule1Adjustments: { beforeIraAndStudentLoan: adjustmentsBeforeIra, educatorExpensesBy, ira: iraCalc, studentLoanInterest, studentLoan: studentLoanCalc, seRetirement: { deduction: seRetirement, plans: seRetirementPlans }, hsa: { deduction: hsaDeduction, forms: hsaForms } },
        retirementDistributions,
        correctiveDistributions: corrective.distributions.length > 0 ? corrective.distributions : undefined,
        w2Summary,
        form2441PartIII,
        payrollContributions
    };
    // 14. State returns (modules in src/state-rules/, the legacy table for Massachusetts and the no-income-tax states) and the unified summary
    const { stateReturnsCalc, localReturnsCalc, unifiedSummaryCalc } = calculateStateReturnsAndUnifiedSummary(
    // State and local modules read self-employed health insurance from the input. They get the federal deduction (Schedule 1
    // line 17, limited to the profit of the business), which is what their forms ask for, not the premiums typed. Arkansas
    // has its own limit and reads the premiums from the federal worksheet or Form 7206 (src/state-rules/ar.ts).
    { ...state, adjustments: { ...state.adjustments, seHealthInsurance } }, w2List, totalW2Wages, grossIncome, agi, filingStatus, totalTaxLiability, totalWithheld, netDifference, isRefund, scheduleECalc, itemizedCalc, creditsCalc.eitc, { ira: iraDeduction, hsa: hsaDeduction, studentLoan: studentLoanInterest }, federalResult);
    return { ...federalResult, stateReturnsCalc, localReturnsCalc, unifiedSummaryCalc };
}
/**
 * Multi-pass state returns and the unified tax ledger.
 * Pass 1 figures the nonresident returns, pass 2 the resident return (which may credit them), pass 3 the summary.
 * A state with a module in src/state-rules/ is figured by it. The legacy branches below serve only the states without a
 * module: Massachusetts, New Hampshire's 2024 interest and dividends tax, the states with no income tax, and a state
 * code the app does not know.
 */
export function calculateStateReturnsAndUnifiedSummary(state, w2List, totalFederalWages, grossIncome, agi, filingStatus, totalFederalLiability, totalFederalWithholding, federalNetDifference, federalIsRefund, scheduleECalc, itemizedCalc, federalEitc = 0, 
/** The federal Schedule 1 lines 20, 13 and 21 as allowed (states that add them back). Default: the typed amounts. */
federalAdjustments, 
/** The federal return as figured (WP-S0): state modules read their starting point and credits from it. */
federal) {
    const effectiveStatus = normalizeFilingStatus(filingStatus);
    const year = state.year || 2024;
    // 1. Determine resident state:
    let residentState = 'CA';
    if (state.residentState && state.residentState.trim().length > 0) {
        residentState = state.residentState.toUpperCase().trim();
    }
    else if (w2List[0]?.states?.[0]?.state && w2List[0].states[0].state.trim().length > 0) {
        residentState = w2List[0].states[0].state.toUpperCase().trim();
    }
    // WP-M1: residency periods. With none (or one state for the whole year) this is a full-year resident return as
    // before; otherwise every state with a period gets a part-year return and residentState is the year-end state.
    const plan = residencyPlan(state, residentState);
    residentState = plan.residentState;
    const partYearStates = new Set(plan.partYearStates);
    // 2. Discover all relevant states from W-2s, 1099s, and Schedule E Rental Property:
    const stateCodesSet = new Set();
    stateCodesSet.add(residentState);
    plan.partYearStates.forEach(c => stateCodesSet.add(c));
    w2List.forEach(w => {
        (w.states || []).forEach(s => {
            const code = (s.state || '').toUpperCase().trim();
            if (code)
                stateCodesSet.add(code);
        });
    });
    (state.otherIncome?.sources || []).forEach(src => {
        if (src.state) {
            const code = src.state.toUpperCase().trim();
            if (code)
                stateCodesSet.add(code);
        }
    });
    const rentals = rentalPropertyAmounts(state, federal || { scheduleECalc: scheduleECalc }).filter(p => p.state);
    rentals.filter(p => p.grossRents > 0 || p.allowableNet !== 0).forEach(p => stateCodesSet.add(p.state));
    const stateCodes = Array.from(stateCodesSet);
    // A state with a module in src/state-rules/ is figured by it, and never by the legacy table below (WP-S0).
    const residentModule = getStateModule(residentState);
    const residentRule = getStateTaxRule(residentState);
    // WP-M2: every income item split between the states lived in and the states it is sourced to (W-2 state lines, a
    // rental's property state, a business form's state, the user's assignment rows). Nonresident returns read their
    // state's part; credits for tax paid to other states read the income taxed by both.
    // Interest excluded on Form 8815 is not in federal AGI, so the state modules must not subtract it again as interest on
    // U.S. obligations (1099-INT box 3). Pennsylvania and New Jersey start from their own income and read the whole box.
    // Interest and taxes of a home that also serves a business or is also rented reach the state rules without what those forms deduct.
    const inputWithDividedHomes = federal?.interestAndTaxesOfHomes ? { ...state, itemizedDeductions: itemizedInputForStateRules(state.itemizedDeductions, federal.interestAndTaxesOfHomes) } : state;
    const stateInput = withoutExcludedSavingsBondInterest(inputWithDividedHomes, federal?.form8815?.exclusion || 0);
    const sPlan = federal ? sourcingPlan(state, residentState) : null;
    const sItems = federal && sPlan ? allocateIncome(stateInput, federal, sPlan) : [];
    const homeStates = sPlan ? sPlan.periods.map(p => p.state).filter((c, i, a) => a.indexOf(c) === i) : [residentState];
    if (!homeStates.includes(residentState))
        homeStates.push(residentState);
    /** The home state whose residents' wages `code` does not tax (a reciprocal agreement on either state's list), if any. */
    const reciprocalHome = (code) => homeStates.find(h => reciprocalListOf(code).includes(h) || reciprocalListOf(h).includes(code));
    const moduleContext = (code, residency, others) => {
        if (!federal)
            throw new Error(`calculateStateReturnsAndUnifiedSummary: the federal result is needed for ${code}`);
        return {
            code,
            year: (state.year || year),
            residency,
            input: code === 'PA' || code === 'NJ' ? inputWithDividedHomes : stateInput,
            federal,
            documents: collectStateDocuments(state, code, residentState),
            panels: (state.statePanels || []).filter(p => (p.state || '').toUpperCase() === code),
            otherStateReturns: others,
            ...(sPlan ? { allocation: { plan: sPlan, items: sItems } } : {}),
        };
    };
    const rawMap = new Map();
    stateCodes.forEach(c => {
        rawMap.set(c, {
            code: c,
            w2Wages: 0,
            w2Withheld: 0,
            localWages: 0,
            localWithheld: 0,
            other1099: 0,
            rentalNet: 0,
            rentalGross: 0,
            sourceFieldIds: []
        });
    });
    w2List.forEach((w, wIdx) => {
        (w.states || []).forEach((s, sIdx) => {
            const code = (s.state || residentState).toUpperCase().trim();
            if (!rawMap.has(code)) {
                rawMap.set(code, {
                    code, w2Wages: 0, w2Withheld: 0, localWages: 0, localWithheld: 0,
                    other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
                });
            }
            const item = rawMap.get(code);
            item.w2Wages += Number(s.stateWages) || 0;
            item.w2Withheld += Number(s.stateTaxWithheld) || 0;
            item.localWages += Number(s.localWages) || 0;
            item.localWithheld += Number(s.localTaxWithheld) || 0;
            item.sourceFieldIds.push(`w2-${w.id || wIdx}-state-${s.id || sIdx}-box16`);
            item.sourceFieldIds.push(`w2-${w.id || wIdx}-state-${s.id || sIdx}-box17`);
        });
    });
    let totalDivAndIntForStates = Number(state.otherIncome?.interest) || 0;
    (state.otherIncome?.sources || []).forEach((src, srcIdx) => {
        const code = (src.state || residentState).toUpperCase().trim();
        if (!rawMap.has(code)) {
            rawMap.set(code, {
                code, w2Wages: 0, w2Withheld: 0, localWages: 0, localWithheld: 0,
                other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
            });
        }
        const item = rawMap.get(code);
        let amt = Number(src.amount) || 0;
        if (src.type === '1099-INT' && (Number(src.accruedInterestPaid) || 0) > 0) {
            amt = Math.max(0, amt - (Number(src.accruedInterestPaid) || 0));
        }
        // A corrective distribution counts only as far as Form 1040 line 1h adds it this year.
        if (isCorrectiveDistribution(src))
            amt = federal?.correctiveDistributions?.find(d => d.id === src.id)?.line1h ?? amt;
        if (src.type === '1099-INT' || src.type === '1099-DIV') {
            totalDivAndIntForStates += amt;
        }
        item.other1099 += amt;
        item.sourceFieldIds.push(`input-source-${src.id || srcIdx}-amount`);
    });
    rentals.forEach(property => {
        const pCode = property.state;
        if (!rawMap.has(pCode)) {
            rawMap.set(pCode, {
                code: pCode, w2Wages: 0, w2Withheld: 0, localWages: 0, localWithheld: 0,
                other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
            });
        }
        const item = rawMap.get(pCode);
        item.rentalNet += property.allowableNet;
        item.rentalGross += property.grossRents;
        if (!item.sourceFieldIds.includes('calc-schedule-e'))
            item.sourceFieldIds.push('calc-schedule-e');
    });
    // PASS 1: Calculate all Non-Resident States first!
    const nonResidentReturns = [];
    const nonResidentCodes = stateCodes.filter(c => c !== residentState && !partYearStates.has(c));
    for (const code of nonResidentCodes) {
        const rule = getStateTaxRule(code);
        const raw = rawMap.get(code);
        const stateWages = raw.w2Wages + raw.other1099 + Math.max(0, raw.rentalNet);
        const withholding = raw.w2Withheld;
        const localTax = raw.localWithheld;
        const nrModule = getStateModule(code);
        if (nrModule) {
            const ctx = moduleContext(code, 'nonresident', []);
            const docWithholding = stateWithholding(ctx).amount;
            const recipHome = reciprocalHome(code);
            const reciprocityReturn = (taxedWages) => ({
                result: 0, state: code, stateName: nrModule.name, residentStatus: 'non_resident', formName: nrModule.nonresident?.form || nrModule.forms.nonresident,
                hasIncomeTax: true, stateWages: taxedWages, stateStandardDeduction: 0, stateTaxableIncome: 0, stateTaxBeforeCredit: 0,
                creditForOtherStates: 0, creditedStates: [], reciprocityExemption: true,
                reciprocityNote: `Reciprocal agreement active between ${stateNameOf(recipHome)} (${recipHome}) and ${nrModule.name} (${code}). Your compensation is legally exempt from ${code} state tax and taxable only in your home state of ${recipHome}.`,
                stateTaxLiability: 0, localTaxLiability: 0, stateWithholding: docWithholding, localTaxWithheld: localTax,
                netOutcome: docWithholding, isRefund: true, engine: 'module', supported: true, sourceFields: raw.sourceFieldIds,
                notes: [`The agreement covers wages only (salaries, tips, commissions), and some agreements have conditions (days present, a daily commute, a home in the state). Other ${code}-source income, such as rent from property in ${code} or business income earned there, is still taxed by ${code}.`],
                generalFormula: `Tax = $0 (Reciprocal Agreement: ${recipHome} & ${code})`,
                pluggedFormula: `State Wages: ${formatCurrency(taxedWages)} ➔ State Tax Liability = $0 (Exempt via ${recipHome}/${code} Reciprocity)`
            });
            if (nrModule.nonresident && federal && sPlan && rulesForYear(nrModule, ctx.year)) {
                // WP-M2: the state's own nonresident method on its sourced income. Reciprocity takes out the wages only.
                const info = nonresidentInfo(code, sPlan, sItems, federal, year, !!recipHome);
                const other = Object.entries(info.lines).filter(([k]) => !['9', '11', 'adj', '1z'].includes(k)).some(([, l]) => Math.abs(l.state) >= 0.5);
                if (recipHome && !other)
                    nonResidentReturns.push(reciprocityReturn(stateWages));
                else
                    nonResidentReturns.push(runModuleReturn(nrModule, { ...ctx, nonresident: info }));
                // The exempt wages, for the home state's credit (the module was handed them as ctx.nonresident.reciprocalExemptWages).
                if (info.reciprocalExemptWages > 0)
                    nonResidentReturns[nonResidentReturns.length - 1].reciprocalExemptWages = info.reciprocalExemptWages;
            }
            else if (recipHome && raw.rentalNet <= 0 && raw.other1099 <= 0 && rulesForYear(nrModule, ctx.year)) {
                nonResidentReturns.push(reciprocityReturn(stateWages));
            }
            else if (hasNonresidentMethod(nrModule) && !nrModule.nonresident) {
                nonResidentReturns.push(runModuleReturn(nrModule, ctx));
            }
            else {
                // The old approximation. Reciprocity covers wages only: with rent from property in the state or other income
                // tagged to it (1099s), only that income is taxed.
                const sourced = recipHome ? Math.max(0, raw.rentalNet) + Math.max(0, raw.other1099) : stateWages;
                nonResidentReturns.push(legacyModuleNonresidentReturn(nrModule, ctx, filingStatus, sourced, docWithholding, localTax, raw.sourceFieldIds));
            }
            // WP-M2: a state that credits the home state's tax on its nonresident return (reverse credit). The home state gives
            // no credit for it; the return is figured again with the home return once that exists (below).
            const nrRet = nonResidentReturns[nonResidentReturns.length - 1];
            const revHome = homeStates.find(h => (nrModule.otherStateCredit?.nonresidentCreditFor || []).includes(h));
            if (revHome && !nrRet.reciprocityExemption && nrRet.supported !== false)
                nrRet.reverseCreditFor = revHome;
            continue;
        }
        // Check Reciprocity (applies to W-2 wage compensation)
        const isReciprocal = !!reciprocalHome(code) && raw.rentalNet <= 0;
        if (isReciprocal) {
            const netOutcome = withholding; // 100% refund of any tax withheld in error
            nonResidentReturns.push({
                result: 0,
                state: code,
                stateName: rule.name,
                residentStatus: 'non_resident',
                formName: rule.formNonResident,
                hasIncomeTax: rule.hasIncomeTax,
                stateWages,
                stateStandardDeduction: 0,
                stateTaxableIncome: 0,
                stateTaxBeforeCredit: 0,
                creditForOtherStates: 0,
                creditedStates: [],
                reciprocityExemption: true,
                reciprocityNote: `Reciprocal agreement active between ${stateNameOf(residentState)} (${residentState}) and ${rule.name} (${code}). Your compensation is legally exempt from ${code} state tax and taxable only in your home state of ${residentState}.`,
                stateTaxLiability: 0,
                localTaxLiability: 0,
                stateWithholding: withholding,
                localTaxWithheld: localTax,
                netOutcome,
                isRefund: true,
                sourceFields: raw.sourceFieldIds,
                generalFormula: `Tax = $0 (Reciprocal Agreement: ${residentState} & ${code})`,
                pluggedFormula: `State Wages: ${formatCurrency(stateWages)} ➔ State Tax Liability = $0 (Exempt via ${residentState}/${code} Reciprocity)`
            });
            continue;
        }
        if (!rule.hasIncomeTax) {
            nonResidentReturns.push({
                result: 0,
                state: code,
                stateName: rule.name,
                residentStatus: 'non_resident',
                formName: rule.formNonResident,
                hasIncomeTax: false,
                stateWages,
                stateStandardDeduction: 0,
                stateTaxableIncome: 0,
                stateTaxBeforeCredit: 0,
                creditForOtherStates: 0,
                creditedStates: [],
                reciprocityExemption: false,
                stateTaxLiability: 0,
                localTaxLiability: 0,
                stateWithholding: withholding,
                localTaxWithheld: localTax,
                netOutcome: withholding,
                isRefund: true,
                sourceFields: raw.sourceFieldIds,
                generalFormula: `${rule.name} imposes 0% personal income tax on wage compensation`,
                pluggedFormula: `State Tax = $0 (No ${rule.name} State Return Required)`
            });
            continue;
        }
        // Standard Non-Resident Calculation
        const spList = (state.statePanels || []).filter(p => p.state.toUpperCase() === code);
        const spOther = spList.filter(p => p.section === 'other-income').reduce((s, p) => s + (Number(p.amount) || 0), 0)
            + (Number(state.stateSpecific?.[code]?.otherIncome) || 0);
        const spAdj = spList.filter(p => p.section === 'adjustments').reduce((s, p) => s + (Number(p.amount) || 0), 0)
            + (Number(state.stateSpecific?.[code]?.adjustments) || 0);
        const spCred = spList.filter(p => p.section === 'credits').reduce((s, p) => s + (Number(p.amount) || 0), 0)
            + (Number(state.stateSpecific?.[code]?.credits) || 0);
        const spItem = spList.filter(p => p.section === 'itemized').reduce((s, p) => s + (Number(p.amount) || 0), 0)
            + (Number(state.stateSpecific?.[code]?.itemizedDeductions) || 0);
        const baseStdDed = rule.standardDeduction[effectiveStatus] || 0;
        const stdDed = baseStdDed + spItem;
        const adjStateWages = Math.max(0, stateWages + spOther - spAdj);
        const taxable = Math.max(0, adjStateWages - stdDed);
        let tax = 0;
        let nrBrackets = [];
        if (rule.isFlat) {
            tax = taxable * (rule.flatRate || 0);
        }
        else {
            const bList = rule.brackets?.[effectiveStatus] || rule.brackets?.['single'] || [];
            tax = computeStateTaxFromBrackets(taxable, bList);
            nrBrackets = computeStateBracketDetails(taxable, bList);
        }
        const stateTaxLiability = Math.max(0, Math.round((tax - spCred) * 100) / 100);
        const netDiff = withholding - stateTaxLiability;
        const isRefund = netDiff >= 0;
        const netOutcome = Math.abs(netDiff);
        nonResidentReturns.push({
            result: stateTaxLiability,
            state: code,
            stateName: rule.name,
            residentStatus: 'non_resident',
            formName: rule.formNonResident,
            hasIncomeTax: true,
            stateWages,
            stateStandardDeduction: stdDed,
            stateTaxableIncome: taxable,
            stateTaxBeforeCredit: Math.round(tax * 100) / 100,
            creditForOtherStates: 0,
            creditedStates: [],
            reciprocityExemption: false,
            stateTaxLiability,
            localTaxLiability: 0,
            stateWithholding: withholding,
            localTaxWithheld: localTax,
            netOutcome,
            isRefund,
            isFlat: rule.isFlat,
            flatRate: rule.flatRate,
            brackets: nrBrackets,
            baseStdDeduction: baseStdDed,
            statePanelOtherIncome: spOther,
            statePanelAdjustments: spAdj,
            statePanelItemized: spItem,
            statePanelCredits: spCred,
            sourceFields: raw.sourceFieldIds,
            generalFormula: `${rule.formNonResident}: State Tax = max(0, State Sourced Wages − State Standard Deduction) × Rates`,
            pluggedFormula: `Taxable Income = ${formatCurrency(stateWages)} − ${formatCurrency(stdDed)} = ${formatCurrency(taxable)} ➔ State Tax Liability = ${formatCurrencyExact(stateTaxLiability)}`
        });
    }
    // PASS 2: Calculate Resident State Return (with OSTC, State Itemized Deductions, Local Taxes, WA 7% LTCG, NH 3% I&D, & State Modifications)
    const resRaw = rawMap.get(residentState);
    let residentTotalWages = Math.max(resRaw.w2Wages + resRaw.other1099, agi > 0 ? agi : grossIncome, totalFederalWages);
    const resWithholding = resRaw.w2Withheld;
    const resLocalTax = resRaw.localWithheld;
    // Sales entered row by row (Form 8949) count with the totals typed as one figure.
    const salesNet = salesNetByTerm(state.otherIncome?.capitalSales);
    const otherFormsNet = capitalGainsFromOtherFormsByTerm(state.otherIncome?.capitalGainsFromOtherForms);
    const stGain = (Number(state.otherIncome?.capitalGains?.shortTerm) || 0) + salesNet.short + otherFormsNet.short;
    const ltGain = (Number(state.otherIncome?.capitalGains?.longTerm) || 0) + salesNet.long + otherFormsNet.long;
    const netLtcg = Math.max(0, ltGain + Math.min(0, stGain));
    let residentReturn = null;
    let partYearReturns = [];
    if (plan.partYear) {
        // WP-M1: one part-year return for each state of residence. A state without a part-year method says so.
        if (!federal)
            throw new Error('calculateStateReturnsAndUnifiedSummary: the federal result is needed for part-year returns');
        const allocated = allocateIncome(state, federal, plan);
        partYearReturns = plan.partYearStates.map(code => {
            const info = partYearInfo(code, plan, allocated, federal, year);
            const mod = getStateModule(code);
            if (mod)
                return runModuleReturn(mod, { ...moduleContext(code, 'part_year', nonResidentReturns), partYear: info });
            const rule = getStateTaxRule(code);
            const raw = rawMap.get(code);
            if (!rule.hasIncomeTax && !(code === 'NH' && year === 2024)) {
                return {
                    result: 0, state: code, stateName: rule.name, residentStatus: 'part_year', residencyLabel: info.label, formName: rule.formResident,
                    hasIncomeTax: false, stateWages: info.lines['11'].state, stateStandardDeduction: 0, stateTaxableIncome: 0, stateTaxBeforeCredit: 0,
                    creditForOtherStates: 0, creditedStates: [], reciprocityExemption: false, stateTaxLiability: 0, localTaxLiability: 0,
                    stateWithholding: raw.w2Withheld, localTaxWithheld: raw.localWithheld, netOutcome: raw.w2Withheld, isRefund: true,
                    stateExemptionCredit: 0, sourceFields: raw.sourceFieldIds, notes: info.notes,
                    generalFormula: `${rule.name} imposes 0% personal income tax on wage compensation`,
                    pluggedFormula: `Tax = $0 (No ${rule.name} State Return Required)`,
                };
            }
            return partYearNotFiguredReturn(code, rule.name, rule.formNonResident, { year: year, partYear: info }, raw.w2Withheld);
        });
        // WP-M2: a part-year state with its own credit schedule is figured again with the other part-year returns, so its
        // credit sees the tax paid to a state it moved from or to (on income sourced there while living here).
        const firstPass = partYearReturns;
        partYearReturns = firstPass.map((r, i) => {
            const code = plan.partYearStates[i];
            const mod = getStateModule(code);
            if (!mod || !mod.otherStateCredit || !mod.partYear || r.supported === false)
                return r;
            const info = partYearInfo(code, plan, allocated, federal, year);
            return runModuleReturn(mod, { ...moduleContext(code, 'part_year', nonResidentReturns.concat(firstPass.filter(x => x.state !== code))), partYear: info });
        });
    }
    else if (residentModule) {
        residentReturn = runModuleReturn(residentModule, moduleContext(residentState, 'resident', nonResidentReturns));
    }
    else if (residentState === 'NH' && year === 2024 && totalDivAndIntForStates > (effectiveStatus === 'married_joint' ? 4800 : 2400)) {
        // New Hampshire Form DP-10 (3% Interest & Dividends Tax in 2024 over $2,400 Single / $4,800 MFJ)
        const nhExemption = effectiveStatus === 'married_joint' ? 4800 : 2400;
        const nhTaxableID = totalDivAndIntForStates - nhExemption;
        const nhIdTax = Math.round(nhTaxableID * 0.03 * 100) / 100;
        const nhNetDiff = resWithholding - nhIdTax;
        residentReturn = {
            result: nhIdTax,
            state: 'NH',
            stateName: 'New Hampshire',
            residentStatus: 'resident',
            formName: 'Form DP-10 (3% Interest & Dividends Tax)',
            hasIncomeTax: true,
            stateWages: totalDivAndIntForStates,
            stateStandardDeduction: nhExemption,
            stateTaxableIncome: nhTaxableID,
            stateTaxBeforeCredit: nhIdTax,
            creditForOtherStates: 0,
            creditedStates: [],
            reciprocityExemption: false,
            stateTaxLiability: nhIdTax,
            localTaxLiability: 0,
            stateWithholding: resWithholding,
            localTaxWithheld: resLocalTax,
            netOutcome: Math.abs(nhNetDiff),
            isRefund: nhNetDiff >= 0,
            isFlat: true,
            flatRate: 0.03,
            baseStdDeduction: nhExemption,
            sourceFields: resRaw.sourceFieldIds,
            generalFormula: `NH Form DP-10 = max(0, Interest & Dividends − ${formatCurrency(nhExemption)}) × 3.0%`,
            pluggedFormula: `Taxable I&D = ${formatCurrency(totalDivAndIntForStates)} − ${formatCurrency(nhExemption)} = ${formatCurrency(nhTaxableID)} × 3.0% = ${formatCurrencyExact(nhIdTax)}`
        };
    }
    else if (!residentRule.hasIncomeTax) {
        residentReturn = {
            result: 0,
            state: residentState,
            stateName: residentRule.name,
            residentStatus: 'resident',
            formName: residentRule.formResident,
            hasIncomeTax: false,
            stateWages: residentTotalWages,
            stateStandardDeduction: 0,
            stateTaxableIncome: 0,
            stateTaxBeforeCredit: 0,
            creditForOtherStates: 0,
            creditedStates: [],
            reciprocityExemption: false,
            stateTaxLiability: 0,
            localTaxLiability: 0,
            stateWithholding: resWithholding,
            localTaxWithheld: resLocalTax,
            netOutcome: resWithholding,
            isRefund: true,
            stateExemptionCredit: 0,
            sourceFields: resRaw.sourceFieldIds,
            generalFormula: `${residentRule.name} imposes 0% personal income tax on wage compensation`,
            pluggedFormula: `Tax = $0 (No ${residentRule.name} State Return Required)`
        };
    }
    else {
        // The legacy table's income-tax return. Since every other income-tax state has a module, only Massachusetts (until
        // its module is written) and a state code the app does not know reach this branch; the per-state rules of the
        // migrated states that used to sit here were removed once their modules made them unreachable.
        const isMfj = effectiveStatus === 'married_joint';
        const baseStdDed = residentRule.standardDeduction[effectiveStatus] || 0;
        const resSpList = (state.statePanels || []).filter(p => p.state.toUpperCase() === residentState);
        const evalStatePanelAmt = (p) => {
            const amt = Math.max(0, Number(p.amount) || 0);
            switch (p.itemKey) {
                case 'ma-rent-deduction': return Math.min(4000, Math.round(amt * 0.5 * 100) / 100);
                case 'ma-commuter-deduction': return Math.min(750, Math.max(0, amt - 150));
                default: return amt;
            }
        };
        const resSpOther = resSpList.filter(p => p.section === 'other-income').reduce((s, p) => s + evalStatePanelAmt(p), 0)
            + (Number(state.stateSpecific?.[residentState]?.otherIncome) || 0);
        const resSpAdj = resSpList.filter(p => p.section === 'adjustments').reduce((s, p) => s + evalStatePanelAmt(p), 0)
            + (Number(state.stateSpecific?.[residentState]?.adjustments) || 0);
        const resSpCred = resSpList.filter(p => p.section === 'credits').reduce((s, p) => s + evalStatePanelAmt(p), 0)
            + (Number(state.stateSpecific?.[residentState]?.credits) || 0);
        const resSpItem = resSpList.filter(p => p.section === 'itemized').reduce((s, p) => s + evalStatePanelAmt(p), 0)
            + (Number(state.stateSpecific?.[residentState]?.itemizedDeductions) || 0);
        const isMa = residentState === 'MA';
        const numChildrenDep = Number(state.dependents?.childrenCount) || 0;
        const totalDependents = numChildrenDep + (Number(state.dependents?.otherDependentsCount) || 0);
        // Massachusetts $1,000 dependent exemption (legacy figure; see the MA registry entries).
        const stateExemptionAmount = isMa ? totalDependents * 1000 : 0;
        const resStdDed = baseStdDed + resSpItem;
        const resAdjustedIncome = Math.max(0, residentTotalWages + resSpOther - resSpAdj);
        const resTaxable = Math.max(0, resAdjustedIncome - resStdDed - stateExemptionAmount);
        let resTentativeTax = 0;
        let resBrackets = [];
        if (residentRule.isFlat) {
            resTentativeTax = resTaxable * (residentRule.flatRate || 0);
        }
        else {
            const bList = residentRule.brackets?.[effectiveStatus] || residentRule.brackets?.['single'] || [];
            resTentativeTax = computeStateTaxFromBrackets(resTaxable, bList);
            resBrackets = computeStateBracketDetails(resTaxable, bList);
        }
        let surchargeAmount = 0;
        let surchargeLabel = '';
        // Massachusetts 8.5% Short-Term Capital Gains Surcharge (+3.5% above 5.0% base) & 4% Millionaire Surtax (>$1,053,750):
        if (isMa && stGain > 0 && resTaxable > 0) {
            const stcgSur = Math.round(Math.min(stGain, resTaxable) * 0.035 * 100) / 100;
            surchargeAmount += stcgSur;
            surchargeLabel = 'MA +3.5% Short-Term Capital Gains Surcharge';
            resTentativeTax += stcgSur;
        }
        if (isMa && resTaxable > 1053750) {
            const mhSur = Math.round((resTaxable - 1053750) * 0.04 * 100) / 100;
            surchargeAmount += mhSur;
            surchargeLabel = surchargeLabel ? `${surchargeLabel} + 4% Millionaire Surtax` : 'MA 4% Fair Share Millionaire Surtax';
            resTentativeTax += mhSur;
        }
        resTentativeTax = Math.round(resTentativeTax * 100) / 100;
        // Compute OSTC: Credit for taxes paid to non-resident states
        const creditedStates = [];
        let totalOtherStateCredit = 0;
        for (const nr of nonResidentReturns) {
            if (nr.stateTaxLiability > 0 && !nr.reciprocityExemption && nr.hasIncomeTax) {
                const ratio = residentTotalWages > 0 ? Math.min(1.0, nr.stateWages / residentTotalWages) : 0;
                const homeAttributable = Math.round(resTentativeTax * ratio * 100) / 100;
                const creditAllowed = Math.min(nr.stateTaxLiability, homeAttributable);
                if (creditAllowed > 0) {
                    creditedStates.push({
                        fromState: nr.state,
                        sourceTaxPaid: nr.stateTaxLiability,
                        homeAttributableTax: homeAttributable,
                        creditAllowed
                    });
                    totalOtherStateCredit += creditAllowed;
                }
            }
        }
        // Massachusetts EITC (40% of the federal credit) and $440 dependent credit (legacy figures).
        const stateEitcRate = isMa ? 0.40 : 0;
        const stateEitcAmount = federalEitc > 0 && stateEitcRate > 0 ? Math.round(federalEitc * stateEitcRate * 100) / 100 : 0;
        const stateExemptionCredit = isMa && totalDependents > 0 ? totalDependents * 440 : 0;
        const finalResLiability = Math.max(0, Math.round((resTentativeTax - totalOtherStateCredit - resSpCred - stateEitcAmount - stateExemptionCredit) * 100) / 100);
        const resNetDiff = Math.round((resWithholding - finalResLiability) * 100) / 100;
        const resIsRefund = resNetDiff >= 0;
        const resNetOutcome = Math.abs(resNetDiff);
        const pluggedStr = creditedStates.length > 0
            ? `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)} = ${formatCurrency(resTaxable)} ➔ Tentative Tax: ${formatCurrencyExact(resTentativeTax)} − ${creditedStates.map(c => c.fromState).join('/')} Credit: ${formatCurrencyExact(totalOtherStateCredit)} = ${formatCurrencyExact(finalResLiability)}`
            : `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)} = ${formatCurrency(resTaxable)} ➔ State Tax Liability = ${formatCurrencyExact(finalResLiability)}`;
        residentReturn = {
            result: finalResLiability,
            state: residentState,
            stateName: residentRule.name,
            residentStatus: 'resident',
            formName: residentRule.formResident,
            hasIncomeTax: true,
            stateWages: residentTotalWages,
            stateStandardDeduction: resStdDed,
            stateTaxableIncome: resTaxable,
            stateTaxBeforeCredit: resTentativeTax,
            creditForOtherStates: totalOtherStateCredit,
            creditedStates,
            reciprocityExemption: false,
            stateTaxLiability: finalResLiability,
            localTaxLiability: 0,
            stateWithholding: resWithholding,
            localTaxWithheld: resLocalTax,
            netOutcome: resNetOutcome,
            isRefund: resIsRefund,
            isFlat: residentRule.isFlat,
            flatRate: residentRule.flatRate,
            brackets: resBrackets,
            localBrackets: [],
            localRuleLabel: '',
            modifications: [],
            baseStdDeduction: baseStdDed,
            stateItemizedAmount: 0,
            stateItemizedUsed: false,
            statePanelOtherIncome: resSpOther,
            statePanelAdjustments: resSpAdj,
            statePanelItemized: resSpItem,
            statePanelCredits: resSpCred,
            surchargeAmount,
            surchargeLabel,
            stateCreditAmount: 0,
            stateCreditLabel: '',
            stateExemptionAmount,
            stateExemptionCredit,
            stateEitcAmount,
            stateEitcRate,
            sourceFields: [
                ...resRaw.sourceFieldIds,
                ...creditedStates.map(c => `calc-state-${c.fromState.toLowerCase()}-liability`)
            ],
            generalFormula: `${residentRule.formResident}: Net State Tax = max(0, (State Wages − Standard Deduction) × Rates − Other State Tax Credit)`,
            pluggedFormula: pluggedStr
        };
    }
    // WP-M2, reverse credits: a nonresident return whose state credits the home state's tax is figured again with the
    // home state's return in hand.
    nonResidentReturns.forEach((nr, i) => {
        if (!nr.reverseCreditFor || !federal || !sPlan)
            return;
        const home = [residentReturn, ...partYearReturns].find(r => r && r.state === nr.reverseCreditFor);
        const mod = getStateModule(nr.state);
        if (!home || !mod || !mod.nonresident)
            return;
        const info = nonresidentInfo(nr.state, sPlan, sItems, federal, year, false);
        const again = runModuleReturn(mod, { ...moduleContext(nr.state, 'nonresident', [home]), nonresident: info });
        again.reverseCreditFor = nr.reverseCreditFor;
        nonResidentReturns[i] = again;
    });
    // Combined list of all state returns: resident state first, then non-resident states
    const allStateReturns = [...(residentReturn ? [residentReturn] : []), ...partYearReturns, ...nonResidentReturns];
    // WP-P1: the payroll contribution notes (what was withheld, an employer over the maximum, the excess across employers
    // and how it is recovered) go on the return of the state that charges the contribution, once per state.
    Object.entries(federal?.payrollContributions?.notesByState || {}).forEach(([code, list]) => {
        const sr = allStateReturns.find(r => r.state === code);
        if (!sr)
            return;
        sr.notes = (sr.notes || []).concat(list.filter(n => !(sr.notes || []).includes(n)));
    });
    // WP-L1: local returns (src/local-rules/), after every state return, each counted once in the summary.
    const localReturns = federal
        ? runLocalReturns({ input: state, federal, year: year, plan, residentState, stateReturns: allStateReturns })
        : [];
    // A state with local modules: they account for its W-2 box 19 amounts, so the state return keeps no passthrough copy.
    allStateReturns.forEach(sr => {
        if (localModulesFor(sr.state).length && (sr.localTaxLiability || sr.localTaxWithheld)) {
            sr.localTaxLiability = 0;
            sr.localTaxWithheld = 0;
            delete sr.localRuleLabel;
        }
    });
    // PASS 3: Compute Unified Tax Summary (Federal + All States = Grand Total)
    const lines = [];
    // Federal Line
    lines.push({
        jurisdiction: 'United States (Federal)',
        formName: 'IRS Form 1040',
        taxLiability: totalFederalLiability,
        withholding: totalFederalWithholding,
        netOutcome: federalNetDifference,
        isRefund: federalIsRefund,
        badge: federalIsRefund ? 'Federal Refund (Line 35a)' : 'Federal Tax Owed (Line 37)'
    });
    // State Lines
    let totalStateWithholding = 0;
    let totalStateLiability = 0;
    let totalStateNet = 0;
    for (const sr of allStateReturns) {
        totalStateWithholding += sr.stateWithholding;
        totalStateLiability += sr.stateTaxLiability;
        const signedNet = sr.isRefund ? sr.netOutcome : -sr.netOutcome;
        totalStateNet += signedNet;
        let badge = undefined;
        if (sr.partYearNotFigured) {
            badge = 'Part-year return not figured yet';
        }
        else if (sr.supported === false) {
            badge = `Not supported for ${year}`;
        }
        else if (sr.creditForOtherStates > 0) {
            badge = `🛡️ OSTC Credit (-${formatCurrency(sr.creditForOtherStates)})`;
        }
        else if (sr.reciprocityExemption) {
            badge = `🤝 Reciprocity Active (100% Refund)`;
        }
        else if (!sr.hasIncomeTax) {
            badge = `🌴 0% Wage Tax State`;
        }
        else if (sr.noWageTaxLabel) {
            badge = `🌴 No wage tax • ${sr.noWageTaxLabel}`;
        }
        lines.push({
            jurisdiction: `${sr.stateName} (${sr.residentStatus === 'resident' ? 'Resident' : sr.residentStatus === 'part_year' ? 'Part-year resident' : 'Nonresident'})`,
            formName: sr.formName,
            taxLiability: sr.stateTaxLiability,
            withholding: sr.stateWithholding,
            netOutcome: signedNet,
            isRefund: sr.isRefund,
            badge
        });
        // Module returns keep local tax out of the state refund; it is shown on its own line (copied from W-2 box 19
        // until the local packages figure it, so it nets to zero).
        if (sr.engine === 'module' && sr.localTaxLiability > 0) {
            totalStateLiability += sr.localTaxLiability;
            totalStateWithholding += sr.localTaxWithheld;
            lines.push({
                jurisdiction: `${sr.stateName} local (W-2 box 19, not figured)`,
                formName: sr.localRuleLabel || 'Local tax',
                taxLiability: sr.localTaxLiability,
                withholding: sr.localTaxWithheld,
                netOutcome: Math.round((sr.localTaxWithheld - sr.localTaxLiability) * 100) / 100,
                isRefund: sr.localTaxWithheld >= sr.localTaxLiability
            });
        }
    }
    totalStateNet = Math.round(totalStateNet * 100) / 100;
    // WP-L1: one line per local return. A return not figured counts nothing (its reason is on the line).
    let totalLocalLiability = 0;
    let totalLocalWithholding = 0;
    let totalLocalNet = 0;
    for (const lr of localReturns) {
        const signedNet = lr.isRefund ? lr.netOutcome : -lr.netOutcome;
        totalLocalLiability += lr.totalTax;
        totalLocalWithholding += lr.totalPayments;
        totalLocalNet += signedNet;
        lines.push({
            jurisdiction: `${lr.name}${lr.localityName && !lr.name.includes(lr.localityName) ? ` (${lr.localityName})` : ''} (${lr.residentStatus === 'resident' ? 'Resident' : lr.residentStatus === 'part_year' ? 'Part-year resident' : 'Nonresident'})`,
            formName: lr.formName,
            taxLiability: lr.totalTax,
            withholding: lr.totalPayments,
            netOutcome: signedNet,
            isRefund: lr.isRefund,
            badge: lr.supported ? (lr.filedWith === 'state_return' ? 'Local tax on the state return' : 'Local return') : 'Not figured',
        });
    }
    totalLocalLiability = Math.round(totalLocalLiability * 100) / 100;
    totalLocalWithholding = Math.round(totalLocalWithholding * 100) / 100;
    totalLocalNet = Math.round(totalLocalNet * 100) / 100;
    const grandTotalNet = Math.round((federalNetDifference + totalStateNet + totalLocalNet) * 100) / 100;
    const isGrandTotalRefund = grandTotalNet >= 0;
    const unifiedSummaryCalc = {
        result: Math.abs(grandTotalNet),
        lines,
        federalNet: federalNetDifference,
        federalIsRefund,
        totalStateWithholding,
        totalStateLiability,
        totalStateNet,
        totalLocalLiability,
        totalLocalWithholding,
        totalLocalNet,
        grandTotalNet,
        isGrandTotalRefund,
        sourceFields: [
            'calc-final-verdict',
            ...allStateReturns.map(s => `calc-state-${s.state.toLowerCase()}-outcome`),
            ...localReturns.map(l => `calc-local-${l.id.toLowerCase()}-card`)
        ],
        generalFormula: localReturns.length
            ? 'Grand Total Net Outcome = Federal Net (Withholding − Tax) + ∑ State Nets (Withholding − Tax) + ∑ Local Nets (Payments − Tax)'
            : 'Grand Total Net Outcome = Federal Net (Withholding − Tax) + ∑ State Nets (Withholding − Tax)',
        pluggedFormula: `Grand Total = ${federalNetDifference >= 0 ? `+${formatCurrencyExact(federalNetDifference)}` : `-${formatCurrencyExact(Math.abs(federalNetDifference))}`} (Federal) + ${totalStateNet >= 0 ? `+${formatCurrencyExact(totalStateNet)}` : `-${formatCurrencyExact(Math.abs(totalStateNet))}`} (States)${localReturns.length ? ` + ${totalLocalNet >= 0 ? `+${formatCurrencyExact(totalLocalNet)}` : `-${formatCurrencyExact(Math.abs(totalLocalNet))}`} (Local)` : ''} = ${grandTotalNet >= 0 ? `+${formatCurrencyExact(grandTotalNet)}` : `-${formatCurrencyExact(Math.abs(grandTotalNet))}`}`
    };
    return { stateReturnsCalc: allStateReturns, localReturnsCalc: localReturns, unifiedSummaryCalc };
}
/**
 * Pure, UI-independent clustered calculation block builder.
 * Produces structured calculation blocks, form-line tags, intermediate math lines,
 * and clickable variable contributor breakdowns without touching any DOM element.
 */
export function buildCalculationBlocks(state, summary) {
    const year = state.year || 2024;
    const effectiveStatus = normalizeFilingStatus(state.filingStatus || 'single');
    const rules = TAX_CONSTANTS[year] || TAX_CONSTANTS[2024];
    const w2s = state.w2s || [];
    const sources = state.otherIncome?.sources || [];
    const t = (text) => ({ type: 'text', text });
    const v = (varId, label, value, isEmpty, exact = false) => ({
        type: 'var',
        varId,
        label,
        valueFormatted: exact ? formatCurrencyExact(value) : formatCurrency(value),
        isEmpty
    });
    // Helper to build a variable breakdown
    const makeVar = (varId, label, totalValue, contributors, exact = false) => {
        const hasAnySetup = contributors.some(c => c.isSetUp && c.amount !== 0);
        return {
            varId,
            label,
            totalValue,
            totalFormatted: exact ? formatCurrencyExact(totalValue) : formatCurrency(totalValue),
            isEmpty: !hasAnySetup && totalValue === 0,
            contributors
        };
    };
    // Precompute key values from state
    const totalW2Wages = summary.w2WagesCalc.result;
    const interestDirect = Number(state.otherIncome?.interest) || 0;
    const interest1099 = sources.filter(s => s.type === '1099-INT').reduce((s, x) => s + Math.max(0, (Number(x.amount) || 0) - Math.max(0, Number(x.accruedInterestPaid) || 0)), 0);
    const totalInterest = interestDirect + interest1099;
    const totalDiv = sources.filter(s => s.type === '1099-DIV').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const totalNecOnly = sources.filter(s => s.type === '1099-NEC').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const total1099K = sources.filter(s => s.type === '1099-K').reduce((s, x) => s + form1099KBusinessPart(x).business, 0);
    // With farms entered by line the typed amounts are not used: their Schedule F line 34 total is shown instead.
    const totalSchedF = summary.scheduleF ? summary.scheduleF.reduce((t, f) => t + f.netProfit, 0)
        : sources.filter(s => s.type === 'Schedule F').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const totalNecGross = totalNecOnly + total1099K + totalSchedF;
    const schedCExp = Math.max(0, Number(state.otherIncome?.scheduleCExpenses) || 0);
    const netNec = summary.scheduleF ? Math.max(0, totalNecOnly + total1099K - schedCExp) + totalSchedF : Math.max(0, totalNecGross - schedCExp);
    const totalOther1099 = sources
        .filter(s => !['1099-INT', '1099-DIV', '1099-NEC', '1099-K', 'Schedule F', 'SSA-1099', 'Schedule K-1'].includes(s.type))
        .reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const k1Total = sources.filter(s => s.type === 'Schedule K-1').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const ssaGross = sources.filter(s => s.type === 'SSA-1099').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    // Schedule 1 lines 2a and 19a as figured from the agreements (or the older single amounts); the panel counts as set up when an agreement is entered.
    const alimonyRec = summary.schedule1Lines?.['2a'] ?? Math.max(0, Number(state.otherIncome?.alimonyReceived) || 0);
    const alimonyRecEntered = alimonyRec !== 0 || (state.otherIncome?.alimonyReceivedAgreements || []).some(row => (Number(row.amount) || 0) !== 0);
    // Form 1040 line 1c as figured (with W-2 box 8 allocated tips and the spouse's amount).
    const unreportedTips = summary.incomeLines?.['1c'] ?? Math.max(0, Number(state.otherIncome?.unreportedTips) || 0);
    const feieLimit = rules.foreignEarnedIncomeExclusion;
    const foreignEarnedExcl = Math.min(feieLimit, Math.max(0, Number(state.otherIncome?.foreignEarnedIncomeExclusion) || 0));
    const stGain = Number(state.otherIncome?.capitalGains?.shortTerm) || 0;
    const ltGain = Number(state.otherIncome?.capitalGains?.longTerm) || 0;
    const collectiblesGain = Math.max(0, Number(state.otherIncome?.capitalGains?.collectiblesGain) || 0);
    const sec1250Gain = Math.max(0, Number(state.otherIncome?.capitalGains?.unrecaptured1250Gain) || 0);
    const capLossLimit = effectiveStatus === 'married_separate' ? -1500 : -3000;
    const grossRents = Math.max(0, Number(state.otherIncome?.scheduleERental?.grossRents) || 0);
    const rentalExp = Math.max(0, Number(state.otherIncome?.scheduleERental?.expenses) || 0);
    const rentalDepr = Math.max(0, Number(state.otherIncome?.scheduleERental?.depreciation) || 0);
    // Line 21 as allowed by the worksheet; the panel counts as set up when interest is entered.
    const adjStudentLoanEntered = (Number(state.adjustments?.studentLoan) || 0) !== 0;
    const adjStudentLoan = summary.schedule1Adjustments?.studentLoanInterest ?? Math.max(0, Number(state.adjustments?.studentLoan) || 0);
    // Line 20 as allowed by the IRA worksheet; the panel counts as set up when contributions are entered.
    const adjIra = summary.schedule1Adjustments?.ira.deduction ?? Math.max(0, Number(state.adjustments?.ira) || 0);
    const adjIraEntered = (Number(state.adjustments?.ira) || 0) !== 0 || (state.adjustments?.iraContributions || []).some(r => (Number(r.traditional) || 0) !== 0);
    // Line 13 as allowed by Form 8889; the panel counts as set up when contributions are entered.
    const adjHsa = summary.schedule1Adjustments?.hsa.deduction ?? Math.max(0, Number(state.adjustments?.hsa) || 0);
    const adjHsaEntered = (Number(state.adjustments?.hsa) || 0) !== 0 || (state.adjustments?.hsaAccounts || []).some(a => (Number(a.contributions) || 0) !== 0);
    const adjEducator = Math.max(0, Number(state.adjustments?.educatorExpenses) || 0);
    // Line 16 as allowed; the panel counts as set up when a plan or the older amount is entered.
    const adjSeRet = summary.schedule1Adjustments?.seRetirement.deduction ?? Math.max(0, Number(state.adjustments?.seRetirement) || 0);
    const adjSeRetEntered = (Number(state.adjustments?.seRetirement) || 0) !== 0 || (state.adjustments?.seRetirementPlans || []).length > 0;
    // Line 17 as allowed by the worksheet or Form 7206; the panel counts as set up when premiums or a plan are entered.
    const adjSeHealth = summary.schedule1AdjustmentLines?.['17'] ?? Math.max(0, Number(state.adjustments?.seHealthInsurance) || 0);
    const adjSeHealthEntered = (Number(state.adjustments?.seHealthInsurance) || 0) !== 0 || (state.adjustments?.selfEmployedHealthPlans || []).length > 0;
    const adjAlimony = summary.schedule1AdjustmentLines?.['19a'] ?? Math.max(0, Number(state.adjustments?.alimonyPaid) || 0);
    const adjAlimonyEntered = adjAlimony !== 0 || (state.adjustments?.alimonyPaidAgreements || []).some(row => (Number(row.amount) || 0) !== 0);
    const adjMilitary = summary.schedule1AdjustmentLines?.['14'] ?? Math.max(0, Number(state.adjustments?.militaryMoving) || 0);
    const adjEmployeeExpenses = summary.schedule1AdjustmentLines?.['12'] ?? 0;
    const adjEarlyWithdr = Math.max(0, Number(state.adjustments?.earlyWithdrawalPenalty) || 0);
    const adjJury = Math.max(0, Number(state.adjustments?.juryDutyPay) || 0);
    const halfSeTax = summary.otherTaxesCalc.halfSelfEmploymentTaxDeduction;
    // Schedule A lines as the engine figured them (line 1 includes SSA-1099 Medicare premiums; line 5b Form 1098 box 10;
    // lines 8a-8e the Forms 1098 after the Pub. 936 limit; the charity amount is Pub. 526 Worksheet 2 line 52).
    const schedA = summary.itemizedCalc.scheduleALines || {};
    const medRaw = schedA['1'] ?? Math.max(0, Number(state.itemizedDeductions?.medicalExpenses) || 0);
    const realEstateRaw = schedA['5b'] !== undefined ? schedA['5b'] + (schedA['5c'] || 0) : Math.max(0, Number(state.itemizedDeductions?.realEstateTax) || 0);
    const mortgageRaw = schedA['8e'] ?? Math.max(0, Number(state.itemizedDeductions?.mortgageInterest) || 0);
    const charityRaw = summary.itemizedCalc.charityWorksheet?.deduction ?? Math.max(0, Number(state.itemizedDeductions?.charity) || 0);
    const gamblingLossesRaw = Math.max(0, Number(state.itemizedDeductions?.gamblingLosses) || 0);
    const agi = summary.agiCalc.result;
    const medFloor = Math.round(agi * 0.075 * 100) / 100;
    const stateLocalTaxesForSalt = schedA['5a'] ?? summary.stateTaxCalc.totalStateWithheld + summary.stateTaxCalc.totalLocalWithheld;
    const rawSalt = stateLocalTaxesForSalt + realEstateRaw;
    const hasAnyW2Activity = w2s.some(w => (Number(w.box1) || 0) !== 0 || (Number(w.box2) || 0) !== 0 || (Number(w.box4) || 0) !== 0 || (Number(w.box6) || 0) !== 0);
    const hasAnyCapGains = stGain !== 0 || ltGain !== 0 || collectiblesGain !== 0 || sec1250Gain !== 0;
    const hasAnySchedE = grossRents !== 0 || rentalExp !== 0 || rentalDepr !== 0 || k1Total !== 0;
    const hasAnyOtherIncome = totalInterest !== 0 || totalDiv !== 0 || totalNecGross !== 0 || schedCExp !== 0 || totalOther1099 !== 0 || ssaGross !== 0 || alimonyRec !== 0 || unreportedTips !== 0 || foreignEarnedExcl !== 0 || hasAnyCapGains || hasAnySchedE;
    const hasAnyAdjustments = summary.adjustmentsCalc.result !== 0;
    const hasAnyItemized = medRaw !== 0 || realEstateRaw !== 0 || mortgageRaw !== 0 || charityRaw !== 0 || gamblingLossesRaw !== 0 || state.deductionMethod === 'itemized';
    const hasAnyCreditsInput = (Number(state.dependents?.childrenCount) || 0) > 0 ||
        (Number(state.dependents?.otherDependentsCount) || 0) > 0 ||
        (Number(state.dependents?.childCareExpenses) || 0) > 0 ||
        (Number(state.dependents?.educationExpensesAotc) || 0) > 0 ||
        (Number(state.dependents?.educationExpensesLlc) || 0) > 0 ||
        (Number(state.dependents?.foreignTaxCredit) || 0) > 0 ||
        (Number(state.dependents?.cleanEnergyCredit) || 0) > 0 ||
        (Number(state.dependents?.adoptionCredit) || 0) > 0 || (state.dependents?.adoptionChildren || []).length > 0 ||
        (Number(state.dependents?.elderlyDisabledCredit) || 0) > 0 || !!summary.scheduleR ||
        (Number(state.dependents?.premiumTaxCredit) || 0) > 0 ||
        summary.creditsCalc.totalNonRefundableCredits > 0 ||
        summary.creditsCalc.totalRefundableCredits > 0;
    const hasAnyOtherTaxes = summary.otherTaxesCalc.totalOtherTaxes > 0 || summary.ficaCalc.excessSSTaxCredit > 0;
    const hasAnyOverallImpact = hasAnyW2Activity || hasAnyOtherIncome || hasAnyAdjustments || hasAnyCreditsInput || (Number(state.dependents?.estimatedTaxPayments) || 0) > 0;
    const blocks = [];
    const sumPluggedTokens = (prefix, varId, contribs, total, isEmpty, exact = false) => {
        const active = contribs.filter(c => c.isSetUp && c.amount !== 0);
        const totalStr = exact ? formatCurrencyExact(total) : formatCurrency(total);
        if (active.length <= 1) {
            return [t(prefix), v(varId, totalStr, total, isEmpty, exact)];
        }
        const tokens = [t(prefix)];
        active.forEach((c, i) => {
            if (i > 0)
                tokens.push(t(' + '));
            tokens.push(v(varId, c.amountFormatted, c.amount, false, exact));
        });
        tokens.push(t(` = ${totalStr}`));
        return tokens;
    };
    // BLOCK 1: W-2 Wage & Payroll Summary (Clustered: Box 1 Wages + FICA Payroll)
    {
        const w2WageContribs = w2s.map((w, idx) => ({
            label: `W-2 #${idx + 1} (${w.employer || 'Employer'}) Box 1`,
            sign: '+',
            amount: Number(w.box1) || 0,
            amountFormatted: formatCurrencyExact(Number(w.box1) || 0),
            isSetUp: (Number(w.box1) || 0) !== 0,
            targetElementId: `w2-${w.id}-box1`
        }));
        const w2FedWhContribs = w2s.map((w, idx) => ({
            label: `W-2 #${idx + 1} (${w.employer || 'Employer'}) Box 2`,
            sign: '+',
            amount: Number(w.box2) || 0,
            amountFormatted: formatCurrencyExact(Number(w.box2) || 0),
            isSetUp: (Number(w.box2) || 0) !== 0,
            targetElementId: `w2-${w.id}-box2`
        }));
        const totalW2FedWh = w2s.reduce((s, w) => s + (Number(w.box2) || 0), 0);
        const vars = {
            w2_wages: makeVar('w2_wages', 'W-2 Box 1 Wages', totalW2Wages, w2WageContribs),
            w2_withholding: makeVar('w2_withholding', 'W-2 Box 2 Federal Withholding', totalW2FedWh, w2FedWhContribs, true),
            ss_tax: makeVar('ss_tax', 'Social Security Tax (Box 4)', summary.ficaCalc.ssTax, w2s.map((w, idx) => ({
                label: `W-2 #${idx + 1} Box 4`,
                sign: '+',
                amount: Number(w.box4) || 0,
                amountFormatted: formatCurrencyExact(Number(w.box4) || 0),
                isSetUp: (Number(w.box4) || 0) !== 0,
                targetElementId: `w2-${w.id}-box4`
            })), true),
            med_tax: makeVar('med_tax', 'Medicare Tax (Box 6)', summary.ficaCalc.medTax, w2s.map((w, idx) => ({
                label: `W-2 #${idx + 1} Box 6`,
                sign: '+',
                amount: Number(w.box6) || 0,
                amountFormatted: formatCurrencyExact(Number(w.box6) || 0),
                isSetUp: (Number(w.box6) || 0) !== 0,
                targetElementId: `w2-${w.id}-box6`
            })), true)
        };
        const w2WagesNode = opNode('line-w2-wages', 'Total W-2 Wages', 'add', [
            inputNode('w2_wages', 'w2-list', '∑ W-2 Box 1', totalW2Wages, { exact: false, varId: 'w2_wages' })
        ], { value: totalW2Wages, formLineLabel: 'Form 1040 Line 1a', exact: false });
        const w2WhNode = opNode('line-w2-withholding', 'W-2 Federal Tax Withheld', 'add', [
            inputNode('w2_withholding', 'w2-list', '∑ W-2 Box 2', totalW2FedWh, { exact: true, varId: 'w2_withholding' })
        ], { value: totalW2FedWh, formLineLabel: 'Form 1040 Line 25a', exact: true });
        const ficaNode = opNode('line-fica-total', 'FICA Payroll Taxes (SS + Medicare)', 'add', [
            inputNode('ss_tax', 'w2-list', 'SS Tax (6.2%)', summary.ficaCalc.ssTax, { exact: true, varId: 'ss_tax' }),
            inputNode('med_tax', 'w2-list', 'Medicare Tax (1.45%)', summary.ficaCalc.medTax, { exact: true, varId: 'med_tax' })
        ], { value: summary.ficaCalc.totalFica, formLineLabel: null, exact: true });
        const lines = [
            ...compileFormulaToLines(w2WagesNode, vars),
            ...compileFormulaToLines(w2WhNode, vars),
            ...compileFormulaToLines(ficaNode, vars)
        ];
        blocks.push({
            id: 'calc-total-w2-wages',
            stepLabel: 'Step 1 • Wage & Payroll Aggregation',
            title: 'W-2 Wages, Withholding & FICA',
            hasImpact: hasAnyW2Activity,
            lines,
            variables: vars,
            sourceIds: w2s.flatMap(w => [`w2-${w.id}-box1`, `w2-${w.id}-box2`, `w2-${w.id}-box4`, `w2-${w.id}-box6`])
        });
    }
    // BLOCK 2: Capital Gains & Losses (Schedule D)
    {
        const vars = {
            st_gain: makeVar('st_gain', 'Short-Term Capital Gains/Losses', stGain, [{
                    label: 'Short-Term Net (Schedule D Part I)',
                    sign: stGain < 0 ? '-' : '+',
                    amount: Math.abs(stGain),
                    amountFormatted: formatCurrency(stGain),
                    isSetUp: stGain !== 0,
                    targetElementId: 'input-capital-gains-st',
                    panelKey: 'capital-gains',
                    panelSection: 'other-income'
                }]),
            lt_gain: makeVar('lt_gain', 'Long-Term Capital Gains/Losses', ltGain, [{
                    label: 'Long-Term Net (Schedule D Part II)',
                    sign: ltGain < 0 ? '-' : '+',
                    amount: Math.abs(ltGain),
                    amountFormatted: formatCurrency(ltGain),
                    isSetUp: ltGain !== 0,
                    targetElementId: 'input-capital-gains-lt',
                    panelKey: 'capital-gains',
                    panelSection: 'other-income'
                }])
        };
        const rawNet = stGain + ltGain;
        const stGainNode = inputNode('st_gain', 'input-capital-gains-st', 'Short-Term', stGain, { exact: false, varId: 'st_gain' });
        const ltGainNode = inputNode('lt_gain', 'input-capital-gains-lt', 'Long-Term', ltGain, { exact: false, varId: 'lt_gain' });
        const rawCapNode = opNode('line-cap-raw', 'Combined Capital Gain / (Loss)', 'add', [stGainNode, ltGainNode], {
            value: rawNet,
            formLineLabel: null,
            expandIntermediate: true,
            exact: false
        });
        const allowableCapNode = opNode('line-cap-allowable', 'Allowable Capital Gain / (Loss)', 'max', [
            constNode('cap_loss_limit', formatCurrency(capLossLimit), capLossLimit),
            rawCapNode
        ], {
            value: summary.capitalGainsCalc.result,
            formLineLabel: 'Form 1040 Line 7',
            exact: false
        });
        const lines = compileFormulaToLines(allowableCapNode, vars);
        blocks.push({
            id: 'calc-capital-gains',
            stepLabel: 'Step 2a • Schedule D / Form 8949',
            title: 'Capital Gains & Loss Limitation',
            hasImpact: hasAnyCapGains,
            lines,
            variables: vars,
            sourceIds: ['input-capital-gains-st', 'input-capital-gains-lt']
        });
    }
    // BLOCK 3: Schedule E Rental & K-1
    {
        const vars = {
            sched_e_rents: makeVar('sched_e_rents', 'Gross Rental Income', grossRents, [{
                    label: 'Schedule E Gross Rents',
                    sign: '+',
                    amount: grossRents,
                    amountFormatted: formatCurrency(grossRents),
                    isSetUp: grossRents !== 0,
                    targetElementId: 'input-sched-e-rents',
                    panelKey: 'schedule-e-rental',
                    panelSection: 'other-income'
                }]),
            sched_e_exp: makeVar('sched_e_exp', 'Rental Operating Expenses', rentalExp, [{
                    label: 'Schedule E Operating Expenses',
                    sign: '-',
                    amount: rentalExp,
                    amountFormatted: formatCurrency(rentalExp),
                    isSetUp: rentalExp !== 0,
                    targetElementId: 'input-sched-e-expenses',
                    panelKey: 'schedule-e-rental',
                    panelSection: 'other-income'
                }]),
            sched_e_depr: makeVar('sched_e_depr', 'MACRS Depreciation', rentalDepr, [{
                    label: 'Form 4562 Depreciation',
                    sign: '-',
                    amount: rentalDepr,
                    amountFormatted: formatCurrency(rentalDepr),
                    isSetUp: rentalDepr !== 0,
                    targetElementId: 'input-sched-e-depreciation',
                    panelKey: 'schedule-e-rental',
                    panelSection: 'other-income'
                }])
        };
        const rentsNode = inputNode('sched_e_rents', 'input-sched-e-rents', 'Gross Rents', grossRents, { exact: false, varId: 'sched_e_rents' });
        const expNode = inputNode('sched_e_exp', 'input-sched-e-expenses', 'Expenses', rentalExp, { exact: false, varId: 'sched_e_exp' });
        const deprNode = inputNode('sched_e_depr', 'input-sched-e-depreciation', 'Depreciation', rentalDepr, { exact: false, varId: 'sched_e_depr' });
        const schedENetNode = opNode('line-sched-e-net', 'Net Rental Income Before PAL', 'sub', [
            rentsNode,
            opNode('sched-e-costs', 'Expenses + Depreciation', 'add', [expNode, deprNode], { exact: false })
        ], {
            value: summary.scheduleECalc.netBeforePal,
            formLineLabel: null,
            exact: false
        });
        const schedEAllowableArgs = [
            inputNode('sched-e-pal', 'line-sched-e-net', 'Allowable Rental (After Form 8582 PAL)', summary.scheduleECalc.allowableNet - k1Total, { exact: false }),
            ...(k1Total !== 0 ? [inputNode('sched-e-k1', 'section-federal-other-income', 'Schedule K-1', k1Total, { exact: false })] : [])
        ];
        const schedEAllowableNode = opNode('line-sched-e-allowable', 'Allowable Schedule E Income / (Loss)', 'add', schedEAllowableArgs, {
            value: summary.scheduleECalc.allowableNet,
            formLineLabel: 'Schedule 1 Line 5',
            exact: false
        });
        const lines = [
            ...compileFormulaToLines(schedENetNode, vars),
            ...compileFormulaToLines(schedEAllowableNode, vars)
        ];
        blocks.push({
            id: 'calc-schedule-e',
            stepLabel: 'Step 2b • Schedule E / Form 4562',
            title: 'Rental Real Estate & K-1 Income',
            hasImpact: hasAnySchedE,
            lines,
            variables: vars,
            sourceIds: ['input-sched-e-rents', 'input-sched-e-expenses', 'input-sched-e-depreciation']
        });
    }
    // BLOCK 4: Gross Income, Adjustments & AGI (Clustered Core Pipeline)
    {
        const interestContribs = [
            {
                label: '1099-INT Taxable Interest',
                sign: '+',
                amount: interestDirect,
                amountFormatted: formatCurrency(interestDirect),
                isSetUp: interestDirect !== 0,
                targetElementId: 'input-other-interest',
                panelKey: '1099-int',
                panelSection: 'other-income'
            },
            ...sources.filter(s => s.type === '1099-INT').map(s => ({
                label: `1099-INT (${s.payer || 'Bank'})`,
                sign: '+',
                amount: Math.max(0, (Number(s.amount) || 0) - Math.max(0, Number(s.accruedInterestPaid) || 0)),
                amountFormatted: formatCurrency(Math.max(0, (Number(s.amount) || 0) - Math.max(0, Number(s.accruedInterestPaid) || 0))),
                isSetUp: (Number(s.amount) || 0) !== 0,
                targetElementId: `input-source-${s.id}-amount`,
                panelKey: '1099-int',
                panelSection: 'other-income'
            }))
        ];
        const other1099Contribs = [
            {
                label: '1099-DIV Dividends',
                sign: '+',
                amount: totalDiv,
                amountFormatted: formatCurrency(totalDiv),
                isSetUp: totalDiv !== 0,
                targetElementId: 'section-federal-other-income',
                panelKey: '1099-div',
                panelSection: 'other-income'
            },
            {
                label: '1099-NEC Self-Employment',
                sign: '+',
                amount: totalNecOnly,
                amountFormatted: formatCurrency(totalNecOnly),
                isSetUp: totalNecOnly !== 0,
                targetElementId: 'section-federal-other-income',
                panelKey: '1099-nec',
                panelSection: 'other-income'
            },
            {
                label: '1099-K Payment Card / Marketplace',
                sign: '+',
                amount: total1099K,
                amountFormatted: formatCurrency(total1099K),
                isSetUp: total1099K !== 0,
                targetElementId: 'section-federal-other-income',
                panelKey: '1099-k',
                panelSection: 'other-income'
            },
            {
                label: 'Schedule F Farm Profit',
                sign: '+',
                amount: totalSchedF,
                amountFormatted: formatCurrency(totalSchedF),
                isSetUp: totalSchedF !== 0,
                targetElementId: 'section-federal-other-income',
                panelKey: 'sched-f-farm',
                panelSection: 'other-income'
            },
            {
                label: 'Schedule C Business Expenses',
                sign: '-',
                amount: schedCExp,
                amountFormatted: formatCurrency(schedCExp),
                isSetUp: schedCExp !== 0,
                targetElementId: 'input-sched-c-expenses',
                panelKey: 'schedule-c-expenses',
                panelSection: 'other-income'
            },
            {
                label: 'Other 1099s (1099-R, 1099-G, W-2G, Misc)',
                sign: '+',
                amount: totalOther1099,
                amountFormatted: formatCurrency(totalOther1099),
                isSetUp: totalOther1099 !== 0,
                targetElementId: 'section-federal-other-income',
                panelKey: '1099-r',
                panelSection: 'other-income'
            },
            {
                label: 'Alimony Received (Pre-2019)',
                sign: '+',
                amount: alimonyRec,
                amountFormatted: formatCurrency(alimonyRec),
                isSetUp: alimonyRecEntered,
                targetElementId: 'input-alimony-received',
                panelKey: 'alimony-received',
                panelSection: 'other-income'
            },
            {
                label: 'Unreported Tip Income (Form 4137)',
                sign: '+',
                amount: unreportedTips,
                amountFormatted: formatCurrency(unreportedTips),
                isSetUp: unreportedTips !== 0,
                targetElementId: 'input-unreported-tips',
                panelKey: 'unreported-tips-4137',
                panelSection: 'other-income'
            },
            {
                label: 'Foreign Earned Income Excl. (Form 2555)',
                sign: '-',
                amount: foreignEarnedExcl,
                amountFormatted: formatCurrency(foreignEarnedExcl),
                isSetUp: foreignEarnedExcl !== 0,
                targetElementId: 'input-foreign-earned-excl',
                panelKey: 'foreign-earned-income-2555',
                panelSection: 'other-income'
            }
        ];
        const otherIncomeCombined = totalDiv + netNec + totalOther1099 + alimonyRec + unreportedTips - foreignEarnedExcl;
        const adjContribs = [
            { label: 'Student Loan Interest', sign: '+', amount: adjStudentLoan, amountFormatted: formatCurrency(adjStudentLoan), isSetUp: adjStudentLoanEntered, targetElementId: 'input-adj-student-loan', panelKey: 'adj-student-loan', panelSection: 'adjustments' },
            { label: 'Traditional IRA', sign: '+', amount: adjIra, amountFormatted: formatCurrency(adjIra), isSetUp: adjIraEntered, targetElementId: 'input-adj-ira', panelKey: 'adj-ira', panelSection: 'adjustments' },
            { label: 'HSA Contributions', sign: '+', amount: adjHsa, amountFormatted: formatCurrency(adjHsa), isSetUp: adjHsaEntered, targetElementId: 'input-adj-hsa', panelKey: 'adj-hsa', panelSection: 'adjustments' },
            { label: 'Educator Expenses', sign: '+', amount: adjEducator, amountFormatted: formatCurrency(adjEducator), isSetUp: adjEducator !== 0, targetElementId: 'input-adj-educator', panelKey: 'adj-educator', panelSection: 'adjustments' },
            { label: 'SEP / Solo 401(k)', sign: '+', amount: adjSeRet, amountFormatted: formatCurrency(adjSeRet), isSetUp: adjSeRetEntered, targetElementId: 'input-adj-se-retirement', panelKey: 'adj-se-retirement', panelSection: 'adjustments' },
            { label: 'SE Health Insurance', sign: '+', amount: adjSeHealth, amountFormatted: formatCurrency(adjSeHealth), isSetUp: adjSeHealthEntered, targetElementId: 'input-adj-se-health', panelKey: 'adj-se-health', panelSection: 'adjustments' },
            { label: 'Alimony Paid', sign: '+', amount: adjAlimony, amountFormatted: formatCurrency(adjAlimony), isSetUp: adjAlimonyEntered, targetElementId: 'input-adj-alimony', panelKey: 'adj-alimony', panelSection: 'adjustments' },
            { label: 'Military Moving Expenses (Form 3903)', sign: '+', amount: adjMilitary, amountFormatted: formatCurrency(adjMilitary), isSetUp: adjMilitary !== 0, targetElementId: 'input-adj-military-moving', panelKey: 'adj-military-moving', panelSection: 'adjustments' },
            { label: 'Employee Business Expenses (Form 2106)', sign: '+', amount: adjEmployeeExpenses, amountFormatted: formatCurrency(adjEmployeeExpenses), isSetUp: !!summary.form2106, targetElementId: 'panel-adj-employee-business-expenses', panelKey: 'adj-employee-business-expenses', panelSection: 'adjustments' },
            { label: 'Early Savings Withdrawal Penalty', sign: '+', amount: adjEarlyWithdr, amountFormatted: formatCurrency(adjEarlyWithdr), isSetUp: adjEarlyWithdr !== 0, targetElementId: 'input-adj-early-withdrawal', panelKey: 'adj-early-withdrawal-penalty', panelSection: 'adjustments' },
            { label: 'Jury Duty Pay Remitted', sign: '+', amount: adjJury, amountFormatted: formatCurrency(adjJury), isSetUp: adjJury !== 0, targetElementId: 'input-adj-jury-duty', panelKey: 'adj-jury-duty', panelSection: 'adjustments' },
            { label: '½ Self-Employment Tax (Auto)', sign: '+', amount: halfSeTax, amountFormatted: formatCurrencyExact(halfSeTax), isSetUp: halfSeTax !== 0, targetElementId: 'auto-fed-half-se' }
        ];
        const vars = {
            w2_wages: makeVar('w2_wages', 'W-2 Wages', totalW2Wages, w2s.map((w, idx) => ({
                label: `W-2 #${idx + 1} Box 1`,
                sign: '+',
                amount: Number(w.box1) || 0,
                amountFormatted: formatCurrency(Number(w.box1) || 0),
                isSetUp: (Number(w.box1) || 0) !== 0,
                targetElementId: `w2-${w.id}-box1`
            }))),
            interest_inc: makeVar('interest_inc', 'Taxable Interest', totalInterest, interestContribs),
            other_1099: makeVar('other_1099', '1099 & Business Income', otherIncomeCombined, other1099Contribs),
            cap_gains: makeVar('cap_gains', 'Net Capital Gains', summary.capitalGainsCalc.result, [
                { label: 'Short-Term Cap Gains', sign: stGain < 0 ? '-' : '+', amount: Math.abs(stGain), amountFormatted: formatCurrency(stGain), isSetUp: stGain !== 0, targetElementId: 'input-capital-gains-st', panelKey: 'capital-gains', panelSection: 'other-income' },
                { label: 'Long-Term Cap Gains', sign: ltGain < 0 ? '-' : '+', amount: Math.abs(ltGain), amountFormatted: formatCurrency(ltGain), isSetUp: ltGain !== 0, targetElementId: 'input-capital-gains-lt', panelKey: 'capital-gains', panelSection: 'other-income' }
            ]),
            sched_e: makeVar('sched_e', 'Schedule E / K-1', summary.scheduleECalc.allowableNet, [
                { label: 'Gross Rents', sign: '+', amount: grossRents, amountFormatted: formatCurrency(grossRents), isSetUp: grossRents !== 0, targetElementId: 'input-sched-e-rents', panelKey: 'schedule-e-rental', panelSection: 'other-income' },
                { label: 'Rental Expenses & Depr', sign: '-', amount: rentalExp + rentalDepr, amountFormatted: formatCurrency(rentalExp + rentalDepr), isSetUp: (rentalExp + rentalDepr) !== 0, targetElementId: 'input-sched-e-expenses', panelKey: 'schedule-e-rental', panelSection: 'other-income' },
                { label: 'Schedule K-1 Income', sign: '+', amount: k1Total, amountFormatted: formatCurrency(k1Total), isSetUp: k1Total !== 0, targetElementId: 'section-federal-other-income', panelKey: 'schedule-k1', panelSection: 'other-income' }
            ]),
            adjustments_total: makeVar('adjustments_total', 'Adjustments to Income', summary.adjustmentsCalc.result, adjContribs, true),
            gross_income: makeVar('gross_income', 'Total Gross Income', summary.grossIncomeCalc.result, [
                { label: 'W-2 Wages', sign: '+', amount: totalW2Wages, amountFormatted: formatCurrency(totalW2Wages), isSetUp: totalW2Wages !== 0, targetElementId: 'w2-0-box1' },
                { label: 'Taxable Interest', sign: '+', amount: totalInterest, amountFormatted: formatCurrency(totalInterest), isSetUp: totalInterest !== 0, targetElementId: 'input-other-interest', panelKey: '1099-int', panelSection: 'other-income' },
                { label: '1099 / Business Net', sign: '+', amount: otherIncomeCombined, amountFormatted: formatCurrency(otherIncomeCombined), isSetUp: otherIncomeCombined !== 0, targetElementId: 'section-federal-other-income' },
                { label: 'Capital Gains / Losses', sign: summary.capitalGainsCalc.result < 0 ? '-' : '+', amount: Math.abs(summary.capitalGainsCalc.result), amountFormatted: formatCurrency(summary.capitalGainsCalc.result), isSetUp: summary.capitalGainsCalc.result !== 0, targetElementId: 'input-capital-gains-st', panelKey: 'capital-gains', panelSection: 'other-income' },
                { label: 'Schedule E / K-1', sign: summary.scheduleECalc.allowableNet < 0 ? '-' : '+', amount: Math.abs(summary.scheduleECalc.allowableNet), amountFormatted: formatCurrency(summary.scheduleECalc.allowableNet), isSetUp: summary.scheduleECalc.allowableNet !== 0, targetElementId: 'input-sched-e-rents', panelKey: 'schedule-e-rental', panelSection: 'other-income' }
            ])
        };
        const w2Node = inputNode('w2_wages', 'calc-total-w2-wages', 'W-2 Wages', totalW2Wages, { exact: false, varId: 'w2_wages' });
        const intNode = inputNode('interest_inc', 'input-other-interest', 'Interest', totalInterest, { exact: false, varId: 'interest_inc' });
        const otherNode = inputNode('other_1099', 'section-federal-other-income', '1099/Business', otherIncomeCombined, { exact: false, varId: 'other_1099' });
        const capNode = inputNode('cap_gains', 'calc-capital-gains', 'Cap Gains', summary.capitalGainsCalc.result, { exact: false, varId: 'cap_gains' });
        const schedENode = inputNode('sched_e', 'calc-schedule-e', 'Sched E', summary.scheduleECalc.allowableNet, { exact: false, varId: 'sched_e' });
        const grossIncomeNode = opNode('line-gross-income', 'Total Gross Income', 'add', [w2Node, intNode, otherNode, capNode, schedENode], {
            value: summary.grossIncomeCalc.result,
            formLineLabel: 'Form 1040 Line 9',
            exact: true
        });
        const adjTotalNode = inputNode('adjustments_total', 'section-federal-adjustments', 'Adjustments', summary.adjustmentsCalc.result, { exact: true, varId: 'adjustments_total' });
        const adjustmentsLineNode = opNode('line-adjustments', 'Total Adjustments (Above-the-Line)', 'add', [adjTotalNode], {
            value: summary.adjustmentsCalc.result,
            formLineLabel: 'Form 1040 Line 10',
            exact: true
        });
        const grossRefNode = inputNode('gross_income', 'line-gross-income', 'Gross Income', summary.grossIncomeCalc.result, { exact: true, varId: 'gross_income' });
        const agiNode = opNode('line-agi', 'Adjusted Gross Income (AGI)', 'sub', [grossRefNode, adjTotalNode], {
            value: agi,
            formLineLabel: 'Form 1040 Line 11',
            exact: true
        });
        const lines = [
            ...compileFormulaToLines(grossIncomeNode, vars),
            ...compileFormulaToLines(adjustmentsLineNode, vars),
            ...compileFormulaToLines(agiNode, vars)
        ];
        blocks.push({
            id: 'calc-agi',
            stepLabel: 'Step 3 • Gross Income, Adjustments & AGI',
            title: 'Gross Income & Adjusted Gross Income (AGI)',
            hasImpact: hasAnyOverallImpact,
            isOutput: true,
            lines,
            variables: vars,
            sourceIds: [
                'calc-total-w2-wages',
                'calc-capital-gains',
                'calc-schedule-e',
                'input-other-interest',
                'input-adj-student-loan',
                'input-adj-ira',
                'input-adj-hsa',
                ...(alimonyRec > 0 ? ['input-alimony-received'] : []),
                ...(unreportedTips > 0 ? ['input-unreported-tips'] : []),
                ...(foreignEarnedExcl > 0 ? ['input-foreign-earned-excl'] : []),
                ...(adjMilitary > 0 ? ['input-adj-military-moving'] : []),
                ...(adjEarlyWithdr > 0 ? ['input-adj-early-withdrawal'] : []),
                ...(adjJury > 0 ? ['input-adj-jury-duty'] : []),
                ...(halfSeTax > 0 ? ['auto-fed-half-se'] : [])
            ]
        });
    }
    // BLOCK 5: Schedule A Itemized Deductions (with full Medical 7.5% AGI floor math & SALT $10k cap math)
    {
        const vars = {
            agi_val: makeVar('agi_val', 'Adjusted Gross Income (AGI)', agi, [
                { label: 'Form 1040 Line 11 AGI', sign: 'info', amount: agi, amountFormatted: formatCurrencyExact(agi), isSetUp: agi !== 0, targetElementId: 'calc-agi' }
            ], true),
            med_expenses: makeVar('med_expenses', 'Medical & Dental Expenses', medRaw, [{
                    label: 'Medical & Dental Expenses Paid',
                    sign: '+',
                    amount: medRaw,
                    amountFormatted: formatCurrency(medRaw),
                    isSetUp: medRaw !== 0,
                    targetElementId: 'input-itemized-medical',
                    panelKey: 'itemized-medical',
                    panelSection: 'itemized'
                }]),
            state_local_tax: makeVar('state_local_tax', 'State & Local Income Taxes', stateLocalTaxesForSalt, w2s.flatMap(w => (w.states || []).map(st => ({
                label: `W-2 ${st.state} Box 17 + Box 19`,
                sign: '+',
                amount: (Number(st.stateTaxWithheld) || 0) + (Number(st.localTaxWithheld) || 0),
                amountFormatted: formatCurrency((Number(st.stateTaxWithheld) || 0) + (Number(st.localTaxWithheld) || 0)),
                isSetUp: ((Number(st.stateTaxWithheld) || 0) + (Number(st.localTaxWithheld) || 0)) !== 0,
                targetElementId: `w2-${w.id}-state-${st.id}-box17`
            })))),
            real_estate_tax: makeVar('real_estate_tax', 'Real Estate / Property Taxes', realEstateRaw, [{
                    label: 'Real Estate Taxes Paid',
                    sign: '+',
                    amount: realEstateRaw,
                    amountFormatted: formatCurrency(realEstateRaw),
                    isSetUp: realEstateRaw !== 0,
                    targetElementId: 'input-itemized-real-estate',
                    panelKey: 'itemized-real-estate',
                    panelSection: 'itemized'
                }]),
            mortgage_int: makeVar('mortgage_int', 'Mortgage Interest', mortgageRaw, [{
                    label: 'Form 1098 Mortgage Interest',
                    sign: '+',
                    amount: mortgageRaw,
                    amountFormatted: formatCurrency(mortgageRaw),
                    isSetUp: mortgageRaw !== 0,
                    targetElementId: 'input-itemized-mortgage',
                    panelKey: 'itemized-mortgage',
                    panelSection: 'itemized'
                }]),
            charity_contrib: makeVar('charity_contrib', 'Charitable Contributions', charityRaw, [{
                    label: 'Charitable Donations',
                    sign: '+',
                    amount: charityRaw,
                    amountFormatted: formatCurrency(charityRaw),
                    isSetUp: charityRaw !== 0,
                    targetElementId: 'input-itemized-charity',
                    panelKey: 'itemized-charity',
                    panelSection: 'itemized'
                }])
        };
        const agiNode = inputNode('agi_val', 'calc-agi', 'AGI', agi, { exact: true, varId: 'agi_val' });
        const medExpNode = inputNode('med_expenses', 'input-itemized-medical', 'Medical Expenses', medRaw, { exact: false, varId: 'med_expenses' });
        const medFloorNode = opNode('line-med-floor', 'Medical 7.5% AGI Floor', 'mul', [
            agiNode,
            constNode('med_pct', '7.5%', 0.075, 'percent')
        ], { value: medFloor, formLineLabel: null, expandIntermediate: true, exact: false });
        const medDeductibleNode = opNode('line-med-deductible', 'Deductible Medical Expenses', 'max', [
            constNode('zero', '$0', 0),
            opNode('med-over-floor', 'Medical − Floor', 'sub', [medExpNode, medFloorNode], { exact: false })
        ], { value: summary.itemizedCalc.allowableMedical, formLineLabel: 'Schedule A Line 4', exact: false });
        const saltTaxNode = inputNode('state_local_tax', 'w2-list', 'State/Local Tax', stateLocalTaxesForSalt, { exact: false, varId: 'state_local_tax' });
        const realEstateNode = inputNode('real_estate_tax', 'input-itemized-real-estate', 'Property Tax', realEstateRaw, { exact: false, varId: 'real_estate_tax' });
        const saltCapValue = summary.itemizedCalc.saltCap ?? 10000;
        const saltCapLabel = saltCapValue < rules.salt.cap && Number.isFinite(rules.salt.phaseoutStart)
            ? `${formatCurrency(saltCapValue)} (Phased Down for MAGI)`
            : formatCurrency(saltCapValue);
        const saltCapNode = opNode('line-salt-cap', `SALT Deduction (Capped at ${formatCurrency(saltCapValue)})`, 'min', [
            constNode('salt_cap', saltCapLabel, saltCapValue),
            opNode('salt-raw', 'State/Local + Property Tax', 'add', [saltTaxNode, realEstateNode], { exact: false })
        ], { value: summary.itemizedCalc.allowableSalt, formLineLabel: 'Schedule A Line 5e', exact: false });
        const invIntRaw = Math.max(0, Number(state.itemizedDeductions?.investmentInterest) || 0);
        const casualtyRaw = summary.form4684?.hasPersonalProperty ? summary.itemizedCalc.scheduleALines?.['15'] || 0 : Math.max(0, Number(state.itemizedDeductions?.casualtyLoss) || 0);
        if (invIntRaw > 0) {
            vars.inv_interest = makeVar('inv_interest', 'Investment Interest (Form 4952)', invIntRaw, [{
                    label: 'Margin / Investment Interest',
                    sign: '+',
                    amount: invIntRaw,
                    amountFormatted: formatCurrency(invIntRaw),
                    isSetUp: true,
                    targetElementId: 'input-itemized-investment-interest',
                    panelKey: 'itemized-investment-interest',
                    panelSection: 'itemized'
                }]);
        }
        if (casualtyRaw > 0) {
            vars.casualty_loss = makeVar('casualty_loss', 'Disaster Casualty Loss (Form 4684)', casualtyRaw, [{
                    label: 'Federally Declared Disaster Loss',
                    sign: '+',
                    amount: casualtyRaw,
                    amountFormatted: formatCurrency(casualtyRaw),
                    isSetUp: true,
                    targetElementId: 'input-itemized-casualty',
                    panelKey: 'itemized-casualty',
                    panelSection: 'itemized'
                }]);
        }
        const mortgageNode = inputNode('mortgage_int', 'input-itemized-mortgage', 'Mortgage Interest', mortgageRaw, { exact: false, varId: 'mortgage_int' });
        const charityAllowedValue = summary.itemizedCalc.charityAllowed ?? charityRaw;
        const charityNode = charityAllowedValue !== charityRaw
            ? opNode('line-charity-floor', 'Charity Above 0.5% AGI Floor', 'max', [
                constNode('charity-zero', '$0', 0),
                opNode('charity-minus-floor', 'Charity − 0.5% AGI', 'sub', [
                    inputNode('charity_contrib', 'input-itemized-charity', 'Charity', charityRaw, { exact: false, varId: 'charity_contrib' }),
                    constNode('charity-floor', '0.5% × AGI', Math.round(rules.itemizedCharityAgiFloor * agi * 100) / 100)
                ], { exact: true })
            ], { value: charityAllowedValue, exact: true })
            : inputNode('charity_contrib', 'input-itemized-charity', 'Charity', charityRaw, { exact: false, varId: 'charity_contrib' });
        const schedATotalArgs = [
            inputNode('med_ded', 'line-med-deductible', 'Deductible Medical', summary.itemizedCalc.allowableMedical, { exact: true }),
            inputNode('salt_ded', 'line-salt-cap', 'SALT', summary.itemizedCalc.allowableSalt, { exact: false }),
            mortgageNode,
            charityNode,
            ...(invIntRaw > 0 ? [inputNode('inv_interest', 'input-itemized-investment-interest', 'Inv. Interest', invIntRaw, { exact: false, varId: 'inv_interest' })] : []),
            ...(casualtyRaw > 0 ? [inputNode('casualty_loss', 'input-itemized-casualty', 'Casualty Loss', casualtyRaw, { exact: false, varId: 'casualty_loss' })] : []),
            ...((schedA['16'] || 0) > 0 ? [constNode('gambling-losses-allowed', rules.deductibleShareOfGamblingLosses < 1 ? 'Gambling Losses (90%, Up to Winnings)' : 'Gambling Losses (Up to Winnings)', schedA['16'])] : [])
        ];
        const limitReduction = summary.itemizedCalc.itemizedLimitationReduction || 0;
        const schedATotalNode = limitReduction > 0
            ? opNode('line-sched-a-total', 'Total Itemized Deductions', 'sub', [
                opNode('sched-a-before-limit', 'Itemized Before 2/37 Limit', 'add', schedATotalArgs, { exact: true }),
                constNode('itemized-limit-237', '2/37 Limitation (37% Bracket)', limitReduction)
            ], { value: summary.itemizedCalc.totalItemized, formLineLabel: 'Schedule A Line 17', exact: true })
            : opNode('line-sched-a-total', 'Total Itemized Deductions', 'add', schedATotalArgs, { value: summary.itemizedCalc.totalItemized, formLineLabel: 'Schedule A Line 17', exact: true });
        const lines = [
            ...compileFormulaToLines(medDeductibleNode, vars),
            ...compileFormulaToLines(saltCapNode, vars),
            ...compileFormulaToLines(schedATotalNode, vars)
        ];
        blocks.push({
            id: 'calc-itemized-deductions',
            stepLabel: 'Step 4a • Schedule A Itemized Deductions',
            title: 'Itemized Deductions (Medical 7.5% Floor & SALT Cap)',
            hasImpact: hasAnyItemized,
            lines,
            variables: vars,
            sourceIds: [
                'calc-agi',
                'input-itemized-medical',
                'input-itemized-real-estate',
                'input-itemized-mortgage',
                'input-itemized-charity',
                ...(invIntRaw > 0 ? ['input-itemized-investment-interest'] : []),
                ...(casualtyRaw > 0 ? ['input-itemized-casualty'] : [])
            ]
        });
    }
    // BLOCK 6: Standard vs Itemized Deduction & Taxable Income (Clustered)
    {
        const stdRule = summary.itemizedCalc.standardDeductionRule || 'regular';
        const stdBasic = summary.itemizedCalc.basicStandardDeduction ?? rules.standardDeduction[effectiveStatus];
        const vars = {
            agi_val: makeVar('agi_val', 'Adjusted Gross Income (AGI)', agi, [
                { label: 'Form 1040 Line 11 AGI', sign: '+', amount: agi, amountFormatted: formatCurrencyExact(agi), isSetUp: agi !== 0, targetElementId: 'calc-agi' }
            ], true),
            std_ded: makeVar('std_ded', 'Standard Deduction', summary.itemizedCalc.standardDeduction, [
                {
                    label: stdRule === 'dependent'
                        ? `Dependent Limit (greater of ${formatCurrency(rules.dependentStandardDeduction.minimum)} or earned income + ${formatCurrency(rules.dependentStandardDeduction.earnedIncomeAddOn)})`
                        : (stdRule === 'spouse_itemizes' ? 'Spouse Itemizes on a Separate Return ($0)' : stdRule === 'dual_status_alien' ? 'Dual-Status Alien, Line 12c ($0)' : `Filing Status (${filingStatusLabel(state.filingStatus)})`),
                    sign: '+', amount: stdBasic, amountFormatted: formatCurrency(stdBasic), isSetUp: true,
                    targetElementId: stdRule === 'regular' ? 'select-filing-status' : (stdRule === 'dependent' ? 'check-taxpayer-claimable' : stdRule === 'dual_status_alien' ? 'check-taxpayer-dual-status' : 'check-spouse-itemizes')
                },
                { label: 'Age 65+ / Blind Extra', sign: '+', amount: summary.itemizedCalc.standardDeduction - stdBasic, amountFormatted: formatCurrency(summary.itemizedCalc.standardDeduction - stdBasic), isSetUp: (summary.itemizedCalc.standardDeductionBoxes || 0) > 0, targetElementId: 'input-age65-blind', panelKey: 'cred-age-blind', panelSection: 'credits' }
            ].map((c) => ({ ...c, targetElementId: summary.itemizedCalc.chosenMethod === 'standard' ? 'auto-fed-std-deduction' : c.targetElementId }))),
            item_ded: makeVar('item_ded', 'Itemized Deductions', summary.itemizedCalc.totalItemized, [
                { label: 'Medical (Over 7.5% AGI)', sign: '+', amount: summary.itemizedCalc.allowableMedical, amountFormatted: formatCurrencyExact(summary.itemizedCalc.allowableMedical), isSetUp: medRaw > 0, targetElementId: 'input-itemized-medical', panelKey: 'itemized-medical', panelSection: 'itemized' },
                { label: `SALT (Capped ${formatCurrency(summary.itemizedCalc.saltCap ?? 10000)})`, sign: '+', amount: summary.itemizedCalc.allowableSalt, amountFormatted: formatCurrency(summary.itemizedCalc.allowableSalt), isSetUp: rawSalt > 0, targetElementId: 'input-itemized-real-estate', panelKey: 'itemized-real-estate', panelSection: 'itemized' },
                { label: 'Mortgage Interest', sign: '+', amount: mortgageRaw, amountFormatted: formatCurrency(mortgageRaw), isSetUp: mortgageRaw > 0, targetElementId: 'input-itemized-mortgage', panelKey: 'itemized-mortgage', panelSection: 'itemized' },
                { label: 'Charity', sign: '+', amount: summary.itemizedCalc.charityAllowed ?? charityRaw, amountFormatted: formatCurrency(summary.itemizedCalc.charityAllowed ?? charityRaw), isSetUp: charityRaw > 0, targetElementId: 'input-itemized-charity', panelKey: 'itemized-charity', panelSection: 'itemized' }
            ], true),
            add_ded: makeVar('add_ded', 'Line 13b Additional Deductions (Schedule 1-A)', summary.additionalDeductionsCalc.total, [
                { label: 'No Tax on Tips', sign: '+', amount: summary.additionalDeductionsCalc.tipsDeduction, amountFormatted: formatCurrency(summary.additionalDeductionsCalc.tipsDeduction), isSetUp: summary.additionalDeductionsCalc.tipsDeduction > 0, targetElementId: 'input-s1a-tips', panelKey: 's1a-tips', panelSection: 'adjustments' },
                { label: 'No Tax on Overtime', sign: '+', amount: summary.additionalDeductionsCalc.overtimeDeduction, amountFormatted: formatCurrency(summary.additionalDeductionsCalc.overtimeDeduction), isSetUp: summary.additionalDeductionsCalc.overtimeDeduction > 0, targetElementId: 'input-s1a-overtime', panelKey: 's1a-overtime', panelSection: 'adjustments' },
                { label: 'Car Loan Interest', sign: '+', amount: summary.additionalDeductionsCalc.carLoanInterestDeduction, amountFormatted: formatCurrency(summary.additionalDeductionsCalc.carLoanInterestDeduction), isSetUp: summary.additionalDeductionsCalc.carLoanInterestDeduction > 0, targetElementId: 'input-s1a-car-loan', panelKey: 's1a-car-loan', panelSection: 'adjustments' },
                { label: 'Senior Deduction (65+)', sign: '+', amount: summary.additionalDeductionsCalc.seniorDeduction, amountFormatted: formatCurrency(summary.additionalDeductionsCalc.seniorDeduction), isSetUp: summary.additionalDeductionsCalc.seniorDeduction > 0, targetElementId: 'input-s1a-seniors', panelKey: 's1a-seniors', panelSection: 'adjustments' },
                { label: 'Non-Itemizer Charity (2026+)', sign: '+', amount: summary.additionalDeductionsCalc.nonItemizerCharityDeduction, amountFormatted: formatCurrency(summary.additionalDeductionsCalc.nonItemizerCharityDeduction), isSetUp: summary.additionalDeductionsCalc.nonItemizerCharityDeduction > 0, targetElementId: 'input-itemized-charity', panelKey: 'itemized-charity', panelSection: 'itemized' }
            ], true),
            qbi_ded: makeVar('qbi_ded', 'QBI Deduction (20% Sec. 199A)', summary.qbiDeduction, [
                { label: 'Net Schedule C + K-1 QBI × 20%', sign: '+', amount: summary.qbiDeduction, amountFormatted: formatCurrencyExact(summary.qbiDeduction), isSetUp: summary.qbiDeduction > 0, targetElementId: summary.qbiDeduction > 0 ? 'auto-fed-qbi' : 'section-federal-other-income', panelKey: '1099-nec', panelSection: 'other-income' }
            ], true)
        };
        const stdDedNode = inputNode('std_ded', 'select-filing-status', 'Standard', summary.itemizedCalc.standardDeduction, { exact: false, varId: 'std_ded' });
        const itemDedNode = inputNode('item_ded', 'calc-itemized-deductions', 'Itemized', summary.itemizedCalc.totalItemized, { exact: true, varId: 'item_ded' });
        const dedChosenNode = opNode('line-deduction', `Applied Deduction (${summary.itemizedCalc.chosenMethod === 'itemized' ? 'Itemized' : 'Standard'})`, 'max', [stdDedNode, itemDedNode], { value: summary.deductionCalc.result, formLineLabel: 'Form 1040 Line 12', exact: true });
        const qbiDedNode = inputNode('qbi_ded', 'auto-fed-qbi', 'QBI', summary.qbiDeduction, { exact: true, varId: 'qbi_ded' });
        const qbiLineNode = opNode('line-qbi', 'Qualified Business Income Deduction', 'add', [qbiDedNode], {
            value: summary.qbiDeduction,
            formLineLabel: 'Form 1040 Line 13a',
            exact: true
        });
        const addDedTotal = summary.additionalDeductionsCalc.total;
        const addDedNode = inputNode('add_ded', 'calc-additional-deductions', 'Line 13b', addDedTotal, { exact: false, varId: 'add_ded' });
        const addDedLineNode = opNode('line-additional-deductions', 'Additional Deductions (Schedule 1-A)', 'add', [addDedNode], {
            value: addDedTotal,
            formLineLabel: 'Form 1040 Line 13b',
            exact: false
        });
        const agiNode = inputNode('agi_val', 'calc-agi', 'AGI', agi, { exact: true, varId: 'agi_val' });
        const dedUsedNode = inputNode('ded_used', 'line-deduction', 'Deduction', summary.deductionCalc.result, { exact: true });
        const dedSubArgs = [
            dedUsedNode,
            ...(summary.qbiDeduction > 0 ? [qbiDedNode] : []),
            ...(addDedTotal > 0 ? [addDedNode] : [])
        ];
        const totalDedSubNode = dedSubArgs.length > 1
            ? opNode('total-ded-qbi', `Deduction${summary.qbiDeduction > 0 ? ' + QBI' : ''}${addDedTotal > 0 ? ' + Line 13b' : ''}`, 'add', dedSubArgs, { exact: true })
            : dedUsedNode;
        const taxableIncomeNode = opNode('line-taxable-income', 'Taxable Income', 'max', [
            constNode('zero', '$0.00', 0),
            opNode('agi-minus-ded', 'AGI − Deduction', 'sub', [agiNode, totalDedSubNode], { exact: true })
        ], { value: summary.taxableIncomeCalc.result, formLineLabel: 'Form 1040 Line 15', exact: true });
        const lines = [
            ...compileFormulaToLines(dedChosenNode, vars),
            ...(summary.qbiDeduction > 0 ? compileFormulaToLines(qbiLineNode, vars) : []),
            ...(addDedTotal > 0 ? compileFormulaToLines(addDedLineNode, vars) : []),
            ...compileFormulaToLines(taxableIncomeNode, vars)
        ];
        blocks.push({
            id: 'calc-taxable-income',
            stepLabel: 'Step 4 • Deductions & Taxable Income',
            title: 'Deduction & Taxable Income',
            hasImpact: hasAnyOverallImpact,
            lines,
            variables: vars,
            sourceIds: [
                'calc-agi',
                'select-filing-status',
                ...(hasAnyItemized ? ['calc-itemized-deductions'] : []),
                ...(summary.itemizedCalc.chosenMethod === 'standard' ? ['auto-fed-std-deduction'] : []),
                ...(summary.qbiDeduction > 0 ? ['auto-fed-qbi'] : []),
                ...(summary.additionalDeductionsCalc.tipsDeduction > 0 ? ['input-s1a-tips'] : []),
                ...(summary.additionalDeductionsCalc.overtimeDeduction > 0 ? ['input-s1a-overtime'] : []),
                ...(summary.additionalDeductionsCalc.carLoanInterestDeduction > 0 ? ['input-s1a-car-loan'] : []),
                ...(summary.additionalDeductionsCalc.seniorDeduction > 0 ? ['input-s1a-seniors'] : []),
                ...(summary.additionalDeductionsCalc.nonItemizerCharityDeduction > 0 ? ['input-itemized-charity'] : [])
            ]
        });
    }
    // BLOCK 7: Tax Before Credits (Brackets)
    {
        const vars = {
            taxable_inc: makeVar('taxable_inc', 'Taxable Income', summary.taxableIncomeCalc.result, [
                { label: 'Form 1040 Line 15 Taxable Income', sign: '+', amount: summary.taxableIncomeCalc.result, amountFormatted: formatCurrencyExact(summary.taxableIncomeCalc.result), isSetUp: summary.taxableIncomeCalc.result > 0, targetElementId: 'calc-taxable-income' }
            ], true)
        };
        const ordInc = summary.taxBeforeCreditsCalc.ordinaryTaxableIncome;
        const prefIncome = summary.taxBeforeCreditsCalc.preferentialIncome;
        const prefTax = summary.taxBeforeCreditsCalc.preferentialTax;
        const ordTax = Math.max(0, summary.taxBeforeCreditsCalc.result - prefTax);
        const taxableIncNode = inputNode('taxable_inc', 'calc-taxable-income', 'Taxable Ordinary Income', ordInc, { exact: true, varId: 'taxable_inc' });
        const bracketSlices = summary.taxBeforeCreditsCalc.brackets.map(b => ({
            index: b.bracketIndex,
            rate: b.rate,
            ratePercent: b.ratePercent,
            range: b.range,
            bracketWidth: b.bracketWidth ?? Infinity,
            taxableAmount: b.taxableAmount,
            taxAmount: b.taxAmount,
            remainingBefore: b.remainingBefore ?? 0,
            remainingAfter: b.remainingAfter ?? 0
        }));
        const bracketNode = bracketsNode('line-tax-bracket', 'Federal Ordinary Income Brackets', taxableIncNode, bracketSlices, ordTax, {
            formLineLabel: null,
            expandIntermediate: true
        });
        const prefNode = opNode('line-tax-preferential', 'Preferential LTCG & Qualified Dividends Tax', 'add', [
            inputNode('pref-inc-tax', 'calc-taxable-income', 'LTCG & Qualified Dividends Tax', prefTax, { exact: true })
        ], { value: prefTax, formLineLabel: null, expandIntermediate: true, exact: true });
        const taxBeforeCredNode = opNode('line-tax-before-credits', 'Tax from Brackets & Preferential Rates', 'add', prefIncome > 0 ? [bracketNode, prefNode] : [bracketNode], { value: summary.taxBeforeCreditsCalc.result, formLineLabel: 'Form 1040 Line 16', exact: true });
        const lines = compileFormulaToLines(taxBeforeCredNode, vars);
        blocks.push({
            id: 'calc-tax-before-credits',
            stepLabel: 'Step 5 • Tax Brackets',
            title: 'Federal Income Tax (Before Credits)',
            hasImpact: hasAnyOverallImpact && summary.taxableIncomeCalc.result > 0,
            lines,
            variables: vars,
            sourceIds: ['calc-taxable-income', 'select-filing-status']
        });
    }
    // BLOCK 8: Tax Credits (Nonrefundable & Refundable) via FormulaNode Graph
    {
        const cr = summary.creditsCalc;
        // Children and dependents who passed the tests (or the legacy typed counts).
        const kids = summary.dependentsCalc.ctcChildren;
        const otherDeps = summary.dependentsCalc.odcDependents;
        const care = Number(state.dependents?.childCareExpenses) || 0;
        const aotc = Number(state.dependents?.educationExpensesAotc) || 0;
        const llc = Number(state.dependents?.educationExpensesLlc) || 0;
        const ftc = Number(state.dependents?.foreignTaxCredit) || 0;
        const clean = Number(state.dependents?.cleanEnergyCredit) || 0;
        const adoptionRefundable = cr.adoptionCreditRefundable || 0;
        const adoption = summary.form8839 ? summary.form8839.nonrefundableBeforeLimit
            : Math.round((Math.min(rules.adoptionCreditMax, Math.max(0, Number(state.dependents?.adoptionCredit) || 0)) - adoptionRefundable) * 100) / 100;
        const adoptionTotal = Math.round((adoption + adoptionRefundable) * 100) / 100;
        const elderly = summary.scheduleR ? summary.scheduleR.credit : Math.max(0, Number(state.dependents?.elderlyDisabledCredit) || 0);
        const ptc = Math.max(0, Number(state.dependents?.premiumTaxCredit) || 0);
        const vars = {
            nonref_credits: makeVar('nonref_credits', 'Nonrefundable Credits', cr.totalNonRefundableCredits, [
                { label: `Child Tax Credit (${kids} kids)`, sign: '+', amount: cr.childTaxCredit, amountFormatted: formatCurrencyExact(cr.childTaxCredit), isSetUp: kids > 0, targetElementId: 'input-children-count', panelKey: 'cred-children', panelSection: 'credits' },
                { label: `Other Dependents ($500 × ${otherDeps})`, sign: '+', amount: cr.otherDependentsCredit, amountFormatted: formatCurrencyExact(cr.otherDependentsCredit), isSetUp: otherDeps > 0, targetElementId: 'input-other-dependents', panelKey: 'cred-other-dependents', panelSection: 'credits' },
                { label: 'Child & Dependent Care (Form 2441)', sign: '+', amount: cr.childCareCredit, amountFormatted: formatCurrencyExact(cr.childCareCredit), isSetUp: care > 0, targetElementId: 'input-child-care', panelKey: 'cred-child-care', panelSection: 'credits' },
                { label: 'Education Credits (Nonrefundable)', sign: '+', amount: cr.educationCreditNonRefundable, amountFormatted: formatCurrencyExact(cr.educationCreditNonRefundable), isSetUp: aotc > 0 || llc > 0, targetElementId: 'input-edu-aotc', panelKey: 'cred-aotc', panelSection: 'credits' },
                { label: "Saver's Credit (Form 8880)", sign: '+', amount: cr.saversCredit, amountFormatted: formatCurrencyExact(cr.saversCredit), isSetUp: cr.saversCredit > 0, targetElementId: 'auto-fed-savers-credit', panelKey: 'adj-ira', panelSection: 'adjustments' },
                { label: 'Foreign Tax Credit (Form 1116)', sign: '+', amount: cr.foreignTaxCredit, amountFormatted: formatCurrencyExact(cr.foreignTaxCredit), isSetUp: ftc > 0, targetElementId: 'input-foreign-tax-credit', panelKey: 'cred-foreign-tax', panelSection: 'credits' },
                { label: 'Clean Energy Credit (Form 5695)', sign: '+', amount: cr.cleanEnergyCredit, amountFormatted: formatCurrencyExact(cr.cleanEnergyCredit), isSetUp: clean > 0, targetElementId: 'input-clean-energy-credit', panelKey: 'cred-clean-energy', panelSection: 'credits' },
                { label: adoptionRefundable > 0 ? 'Adoption Credit (Form 8839, Nonrefundable Part)' : 'Adoption Credit (Form 8839)', sign: '+', amount: adoption, amountFormatted: formatCurrencyExact(adoption), isSetUp: adoptionTotal > 0, targetElementId: 'input-adoption-credit', panelKey: 'cred-adoption', panelSection: 'credits' },
                { label: 'Elderly or Disabled Credit (Sched R)', sign: '+', amount: elderly, amountFormatted: formatCurrencyExact(elderly), isSetUp: elderly > 0, targetElementId: 'input-elderly-credit', panelKey: 'cred-elderly-sched-r', panelSection: 'credits' }
            ], true),
            ref_credits: makeVar('ref_credits', 'Refundable Credits', cr.totalRefundableCredits, [
                { label: 'Additional Child Tax Credit (Sched 8812)', sign: '+', amount: cr.additionalChildTaxCredit, amountFormatted: formatCurrencyExact(cr.additionalChildTaxCredit), isSetUp: cr.additionalChildTaxCredit > 0, targetElementId: 'auto-fed-actc', panelKey: 'cred-children', panelSection: 'credits' },
                { label: 'Earned Income Tax Credit (EITC)', sign: '+', amount: cr.eitc, amountFormatted: formatCurrencyExact(cr.eitc), isSetUp: cr.eitc > 0, targetElementId: 'auto-fed-eitc', panelKey: 'cred-children', panelSection: 'credits' },
                { label: 'Refundable AOTC (40%, Form 8863)', sign: '+', amount: cr.educationCreditRefundable, amountFormatted: formatCurrencyExact(cr.educationCreditRefundable), isSetUp: cr.educationCreditRefundable > 0, targetElementId: 'input-edu-aotc', panelKey: 'cred-aotc', panelSection: 'credits' },
                { label: 'Premium Tax Credit (Form 8962)', sign: '+', amount: ptc, amountFormatted: formatCurrencyExact(ptc), isSetUp: ptc > 0, targetElementId: 'input-ptc-credit', panelKey: 'cred-ptc-8962', panelSection: 'credits' },
                { label: 'Refundable Adoption Credit (Form 8839)', sign: '+', amount: adoptionRefundable, amountFormatted: formatCurrencyExact(adoptionRefundable), isSetUp: adoptionRefundable > 0, targetElementId: 'input-adoption-credit', panelKey: 'cred-adoption', panelSection: 'credits' }
            ], true)
        };
        const nonrefArgs = [];
        if (kids > 0) {
            nonrefArgs.push(opNode('line-cred-ctc', `Child Tax Credit (${kids} × ${formatCurrency(rules.childTaxCreditPerChild)} − Phaseout)`, 'min', [
                inputNode('cred-ctc-raw', 'input-children-count', 'CTC Allowed', cr.childTaxCredit),
                inputNode('cred-ctc-taxcap', 'calc-tax-before-credits', 'Credit Limit Worksheet A', cr.schedule8812?.lines['13'] ?? summary.taxBeforeCreditsCalc.result)
            ], { value: cr.childTaxCredit, expandIntermediate: true }));
        }
        if (otherDeps > 0) {
            nonrefArgs.push(opNode('line-cred-odc', 'Other Dependents Credit', 'mul', [
                inputNode('cred-odc-cnt', 'input-other-dependents', 'Other Dependents', otherDeps, { exact: false }),
                constNode('cred-odc-rate', '$500/Dependent', 500)
            ], { value: cr.otherDependentsCredit, expandIntermediate: true }));
        }
        if (care > 0) {
            nonrefArgs.push(inputNode('line-cred-care', 'input-child-care', 'Child & Dependent Care (Form 2441)', cr.childCareCredit));
        }
        if (cr.educationCreditNonRefundable > 0) {
            nonrefArgs.push(inputNode('line-cred-edu-nonref', 'input-edu-aotc', 'Nonrefundable Education Credits (Form 8863)', cr.educationCreditNonRefundable));
        }
        if (cr.saversCredit > 0) {
            nonrefArgs.push(inputNode('line-cred-savers', 'auto-fed-savers-credit', "Saver's Credit (Form 8880)", cr.saversCredit));
        }
        if (cr.foreignTaxCredit > 0) {
            nonrefArgs.push(inputNode('line-cred-ftc', 'input-foreign-tax-credit', 'Foreign Tax Credit (Form 1116)', cr.foreignTaxCredit));
        }
        if (cr.cleanEnergyCredit > 0) {
            nonrefArgs.push(inputNode('line-cred-clean', 'input-clean-energy-credit', 'Clean Energy Credit (Form 5695)', cr.cleanEnergyCredit));
        }
        if (adoption > 0) {
            nonrefArgs.push(inputNode('line-cred-adoption', 'input-adoption-credit', 'Adoption Credit (Form 8839)', adoption));
        }
        if (elderly > 0) {
            nonrefArgs.push(inputNode('line-cred-elderly', 'input-elderly-credit', 'Elderly or Disabled Credit (Schedule R)', elderly));
        }
        const rawNonrefSum = nonrefArgs.length > 0
            ? opNode('line-nonref-raw', 'Raw Nonrefundable Credits', 'add', nonrefArgs, { expandIntermediate: nonrefArgs.length > 1 })
            : constNode('nonref-zero', '$0 Credits', 0);
        const nonrefRoot = opNode('line-nonref-credits', 'Nonrefundable Credits', 'min', [
            inputNode('tax-cap-ref', 'calc-tax-before-credits', 'Line 16 Tax', summary.taxBeforeCreditsCalc.result),
            rawNonrefSum
        ], {
            value: cr.totalNonRefundableCredits,
            formLineLabel: 'Form 1040 Line 19–20'
        });
        const refArgs = [];
        if (cr.additionalChildTaxCredit > 0) {
            refArgs.push(inputNode('ref-actc', 'auto-fed-actc', 'ACTC (Schedule 8812)', cr.additionalChildTaxCredit));
        }
        if (cr.eitc > 0) {
            refArgs.push(inputNode('ref-eitc', 'auto-fed-eitc', 'EITC (Schedule EIC)', cr.eitc));
        }
        if (cr.educationCreditRefundable > 0) {
            refArgs.push(inputNode('ref-aotc', 'input-edu-aotc', 'Refundable AOTC (40% Form 8863)', cr.educationCreditRefundable));
        }
        if (ptc > 0) {
            refArgs.push(inputNode('ref-ptc', 'input-ptc-credit', 'Premium Tax Credit (Form 8962)', ptc));
        }
        if (adoptionRefundable > 0) {
            refArgs.push(inputNode('ref-adoption', 'input-adoption-credit', 'Refundable Adoption Credit (Form 8839)', adoptionRefundable));
        }
        const refRoot = opNode('line-ref-credits', 'Refundable Credits', 'add', refArgs.length > 0 ? refArgs : [constNode('ref-zero', '$0 Refundable Credits', 0)], { value: cr.totalRefundableCredits, formLineLabel: 'Form 1040 Line 27–29' });
        const lines = [
            ...compileFormulaToLines(nonrefRoot, vars),
            ...compileFormulaToLines(refRoot, vars)
        ];
        blocks.push({
            id: 'calc-total-credits',
            stepLabel: 'Step 6 • Tax Credits',
            title: 'Nonrefundable & Refundable Credits',
            hasImpact: hasAnyCreditsInput,
            lines,
            variables: vars,
            sourceIds: Array.from(new Set([
                'calc-tax-before-credits',
                ...extractSourceIds(nonrefRoot),
                ...extractSourceIds(refRoot),
                ...(cr.saversCredit > 0 ? ['auto-fed-savers-credit'] : []),
                ...(cr.additionalChildTaxCredit > 0 ? ['auto-fed-actc'] : []),
                ...(cr.eitc > 0 ? ['auto-fed-eitc'] : [])
            ]))
        });
    }
    // BLOCK 9: Other Taxes (SE Tax, Form 8959 Add'l Medicare, Form 8960 NIIT, Form 6251 AMT, Form 5329, Form 4137, Sched H) via FormulaNode Graph
    {
        const ot = summary.otherTaxesCalc;
        // Form 4137 line 13 (6.2% of line 10, up to the wage base left, plus 1.45% of line 6).
        const unreportedTipsFica = ot.unreportedTipsFicaTax ?? ot.form4137?.['13'] ?? Math.round(unreportedTips * 0.0765 * 100) / 100;
        const householdTax = summary.scheduleH ? summary.scheduleH.total : Math.max(0, Number(state.dependents?.householdEmploymentTax) || 0);
        const vars = {
            se_tax: makeVar('se_tax', 'Self-Employment Tax (Sched SE)', ot.selfEmploymentTax, [
                { label: 'SE Social Security (12.4%)', sign: '+', amount: ot.seSSPortion ?? 0, amountFormatted: formatCurrencyExact(ot.seSSPortion ?? 0), isSetUp: (ot.seSSPortion ?? 0) > 0, targetElementId: 'section-federal-other-income', panelKey: '1099-nec', panelSection: 'other-income' },
                { label: 'SE Medicare (2.9%)', sign: '+', amount: ot.seMedPortion ?? 0, amountFormatted: formatCurrencyExact(ot.seMedPortion ?? 0), isSetUp: (ot.seMedPortion ?? 0) > 0, targetElementId: 'section-federal-other-income', panelKey: '1099-nec', panelSection: 'other-income' }
            ], true),
            addl_med_tax: makeVar('addl_med_tax', 'Additional Medicare Tax (Form 8959)', ot.additionalMedicareTax, [
                { label: '0.9% on Medicare/SE Wages Over Threshold', sign: '+', amount: ot.additionalMedicareTax, amountFormatted: formatCurrencyExact(ot.additionalMedicareTax), isSetUp: ot.additionalMedicareTax > 0, targetElementId: 'calc-total-w2-wages' }
            ], true),
            niit_tax: makeVar('niit_tax', 'Net Investment Income Tax (Form 8960)', ot.niit, [
                { label: '3.8% on min(NII, MAGI Over Threshold)', sign: '+', amount: ot.niit, amountFormatted: formatCurrencyExact(ot.niit), isSetUp: ot.niit > 0, targetElementId: 'calc-agi' }
            ], true),
            amt_tax: makeVar('amt_tax', 'Alternative Minimum Tax (Form 6251)', ot.amt, [
                { label: 'Excess Tentative Minimum Tax over Regular Tax', sign: '+', amount: ot.amt, amountFormatted: formatCurrencyExact(ot.amt), isSetUp: ot.amt > 0, targetElementId: 'calc-tax-before-credits' }
            ], true),
            early_dist_tax: makeVar('early_dist_tax', 'Early Distribution Penalty (Form 5329)', ot.earlyDistributionPenaltyTax, [
                { label: '10% Penalty on Early 1099-R Distributions', sign: '+', amount: ot.earlyDistributionPenaltyTax, amountFormatted: formatCurrencyExact(ot.earlyDistributionPenaltyTax), isSetUp: ot.earlyDistributionPenaltyTax > 0, targetElementId: 'section-federal-other-income', panelKey: '1099-r', panelSection: 'other-income' }
            ], true),
            unreported_tips_tax: makeVar('unreported_tips_tax', 'Unreported Tips FICA (Form 4137)', unreportedTipsFica, [
                { label: 'Form 4137: 6.2% (to the wage base) + 1.45% on Unreported Tips', sign: '+', amount: unreportedTipsFica, amountFormatted: formatCurrencyExact(unreportedTipsFica), isSetUp: unreportedTipsFica > 0, targetElementId: 'input-unreported-tips', panelKey: 'unreported-tips-4137', panelSection: 'other-income' }
            ], true),
            uncollected_wages_tax: makeVar('uncollected_wages_tax', 'Uncollected Social Security and Medicare Tax on Wages (Form 8919)', ot.uncollectedWagesFicaTax || 0, [
                { label: 'Form 8919: 6.2% (to the wage base) + 1.45% on Line 1g Wages', sign: '+', amount: ot.uncollectedWagesFicaTax || 0, amountFormatted: formatCurrencyExact(ot.uncollectedWagesFicaTax || 0), isSetUp: (ot.uncollectedWagesFicaTax || 0) > 0, targetElementId: 'section-federal-other-income', panelKey: 'wages-form-8919', panelSection: 'other-income' }
            ], true),
            household_tax: makeVar('household_tax', 'Household Employment Tax (Sched H)', householdTax, [
                { label: 'Schedule H Nanny / Household FICA & FUTA', sign: '+', amount: householdTax, amountFormatted: formatCurrencyExact(householdTax), isSetUp: householdTax > 0, targetElementId: 'input-household-tax', panelKey: 'sched-h-household', panelSection: 'credits' }
            ], true)
        };
        const otherTaxNodes = [];
        if (ot.selfEmploymentTax > 0) {
            const seEarnings = opNode('line-se-earnings', 'SE Taxable Earnings', 'mul', [
                inputNode('se-net-c', 'section-federal-other-income', 'Net 1099-NEC Profit', ot.seTaxableEarnings ? Math.round(ot.seTaxableEarnings / 0.9235 * 100) / 100 : 0),
                constNode('se-factor', '92.35% SE Factor', 0.9235, 'number')
            ], { value: ot.seTaxableEarnings ?? 0, expandIntermediate: true });
            const seSS = opNode('line-se-ss', 'SE Social Security Tax', 'mul', [
                seEarnings,
                constNode('se-ss-rate', '12.4% SS Rate', 0.124, 'percent')
            ], { value: ot.seSSPortion ?? 0, expandIntermediate: true });
            const seMed = opNode('line-se-med', 'SE Medicare Tax', 'mul', [
                seEarnings,
                constNode('se-med-rate', '2.9% Med Rate', 0.029, 'percent')
            ], { value: ot.seMedPortion ?? 0, expandIntermediate: true });
            otherTaxNodes.push(opNode('line-se-total', 'Schedule SE Tax', 'add', [seSS, seMed], {
                value: ot.selfEmploymentTax,
                expandIntermediate: true
            }));
        }
        if (ot.additionalMedicareTax > 0) {
            const excessMed = opNode('line-addl-med-excess', 'Excess Medicare Wages', 'max', [
                constNode('zero-med', '$0', 0),
                opNode('addl-med-diff', 'Wages − Threshold', 'sub', [
                    inputNode('med-wages', 'calc-total-w2-wages', 'Medicare + SE Wages', ot.combinedMedAndSeWages ?? 0),
                    constNode('med-thresh', 'Addl Medicare Threshold', ot.addMedThreshold ?? 200000)
                ])
            ], { value: ot.excessMedWages ?? 0, expandIntermediate: true });
            otherTaxNodes.push(opNode('line-addl-med-tax', 'Form 8959 Additional Medicare Tax', 'mul', [
                excessMed,
                constNode('addl-med-rate', '0.9% Rate', 0.009, 'percent')
            ], { value: ot.additionalMedicareTax, expandIntermediate: true }));
        }
        if (ot.niit > 0) {
            const magiExcess = opNode('line-niit-magi-excess', 'MAGI Over NIIT Threshold', 'max', [
                constNode('zero-niit', '$0', 0),
                opNode('niit-diff', 'AGI − Threshold', 'sub', [
                    inputNode('niit-agi', 'calc-agi', 'AGI', summary.agiCalc.result),
                    constNode('niit-thresh', 'NIIT Threshold', ot.niitThreshold ?? 200000)
                ])
            ], { value: ot.magiExcessOverNiit ?? 0, expandIntermediate: true });
            const niitBase = opNode('line-niit-base', 'NIIT Taxable Base', 'min', [
                inputNode('niit-nii', 'calc-agi', 'Net Investment Income', ot.netInvestmentIncome),
                magiExcess
            ], { expandIntermediate: true });
            otherTaxNodes.push(opNode('line-niit-tax', 'Form 8960 NIIT', 'mul', [
                niitBase,
                constNode('niit-rate', '3.8% NIIT Rate', 0.038, 'percent')
            ], { value: ot.niit, expandIntermediate: true }));
        }
        if (ot.amt > 0) {
            const amtiNode = opNode('line-amt-amti', 'AMTI (Form 6251)', 'sub', [
                inputNode('amt-agi', 'calc-agi', 'AGI', summary.agiCalc.result),
                constNode('amt-ded', 'AMT-Allowed Deductions + QBI', (ot.amtAllowedDeductions ?? 0) + summary.qbiDeduction)
            ], { value: ot.amti ?? 0, expandIntermediate: true });
            const tmtNode = opNode('line-amt-tmt', 'Tentative Minimum Tax', 'sub', [
                amtiNode,
                constNode('amt-exemp', 'AMT Exemption', ot.amtExemption ?? 0)
            ], { value: ot.tentativeMinimumTax ?? 0, expandIntermediate: true });
            otherTaxNodes.push(opNode('line-amt-tax', 'Form 6251 AMT', 'max', [
                constNode('zero-amt', '$0', 0),
                opNode('amt-net', 'TMT − Regular Tax', 'sub', [
                    tmtNode,
                    inputNode('amt-reg-tax', 'calc-tax-before-credits', 'Line 16 Regular Tax', summary.taxBeforeCreditsCalc.result)
                ])
            ], { value: ot.amt, expandIntermediate: true }));
        }
        if (ot.earlyDistributionPenaltyTax > 0) {
            // Only code 1 with no exception is a plain 10% of the early distributions; otherwise the Form 5329 total.
            otherTaxNodes.push(ot.earlyDistributionPenaltyTax === Math.round((ot.earlyDist1099RTotal ?? 0) * 0.10 * 100) / 100
                ? opNode('line-early-dist-tax', 'Form 5329 Early Distribution Penalty', 'mul', [
                    inputNode('early-dist-amt', 'section-federal-other-income', 'Early 1099-R Distribution', ot.earlyDist1099RTotal ?? 0),
                    constNode('early-dist-rate', '10% Penalty Rate', 0.10, 'percent')
                ], { value: ot.earlyDistributionPenaltyTax, expandIntermediate: true })
                : inputNode('line-early-dist-tax', 'section-federal-other-income', 'Form 5329 additional taxes', ot.earlyDistributionPenaltyTax, { exact: true }));
        }
        if (unreportedTipsFica > 0) {
            otherTaxNodes.push(opNode('line-unreported-tips-tax', 'Form 4137 Unreported Tips FICA', 'mul', [
                inputNode('tips-amt', 'input-unreported-tips', 'Unreported Tips', unreportedTips, { varId: 'unreported_tips_tax' }),
                constNode('tips-fica-rate', '7.65% FICA Rate', 0.0765, 'percent')
            ], { value: unreportedTipsFica, expandIntermediate: true }));
        }
        if ((ot.uncollectedWagesFicaTax || 0) > 0) {
            otherTaxNodes.push(opNode('line-uncollected-wages-tax', 'Form 8919 Uncollected Social Security and Medicare Tax', 'add', [
                inputNode('uncollected-wages-tax-val', 'section-federal-other-income', 'Form 8919 Line 13', ot.uncollectedWagesFicaTax || 0, { varId: 'uncollected_wages_tax' })
            ], { value: ot.uncollectedWagesFicaTax || 0, expandIntermediate: true }));
        }
        if (householdTax > 0) {
            otherTaxNodes.push(opNode('line-household-tax', 'Schedule H Household Employment Tax', 'add', [
                inputNode('household-tax-val', 'input-household-tax', 'Schedule H Tax', householdTax, { varId: 'household_tax' })
            ], { value: householdTax, expandIntermediate: true }));
        }
        const otherTaxesRoot = opNode('line-other-taxes', 'Other Taxes', 'add', otherTaxNodes.length > 0 ? otherTaxNodes : [constNode('other-zero', '$0 Other Taxes', 0)], { value: ot.totalOtherTaxes, formLineLabel: 'Form 1040 Line 23' });
        blocks.push({
            id: 'calc-other-taxes',
            stepLabel: 'Step 7 • Schedule 2 & 3 Other Taxes',
            title: 'Self-Employment Tax, NIIT & Other Taxes',
            hasImpact: hasAnyOtherTaxes,
            lines: compileFormulaToLines(otherTaxesRoot, vars),
            variables: vars,
            sourceIds: Array.from(new Set(['calc-agi', 'calc-total-w2-wages', ...extractSourceIds(otherTaxesRoot)]))
        });
    }
    // BLOCK 10: Final Federal Tax, Payments & Refund/Owed Verdict (Clustered Output)
    {
        const estPay = Math.max(0, Number(state.dependents?.estimatedTaxPayments) || 0);
        const vars = {
            tax_before_cred: makeVar('tax_before_cred', 'Tax Before Credits', summary.taxBeforeCreditsCalc.result, [
                { label: 'Form 1040 Line 16 Tax', sign: '+', amount: summary.taxBeforeCreditsCalc.result, amountFormatted: formatCurrencyExact(summary.taxBeforeCreditsCalc.result), isSetUp: summary.taxBeforeCreditsCalc.result > 0, targetElementId: 'calc-tax-before-credits' }
            ], true),
            nonref_cred: makeVar('nonref_cred', 'Nonrefundable Credits', summary.creditsCalc.totalNonRefundableCredits, [
                { label: 'Form 1040 Line 19–20 Credits', sign: '-', amount: summary.creditsCalc.totalNonRefundableCredits, amountFormatted: formatCurrencyExact(summary.creditsCalc.totalNonRefundableCredits), isSetUp: summary.creditsCalc.totalNonRefundableCredits > 0, targetElementId: 'calc-total-credits' }
            ], true),
            other_taxes: makeVar('other_taxes', 'Other Taxes', summary.taxLines ? summary.taxLines.line23 : summary.otherTaxesCalc.totalOtherTaxes, [
                { label: 'Form 1040 Line 23 Other Taxes', sign: '+', amount: summary.taxLines ? summary.taxLines.line23 : summary.otherTaxesCalc.totalOtherTaxes, amountFormatted: formatCurrencyExact(summary.taxLines ? summary.taxLines.line23 : summary.otherTaxesCalc.totalOtherTaxes), isSetUp: (summary.taxLines ? summary.taxLines.line23 : summary.otherTaxesCalc.totalOtherTaxes) > 0, targetElementId: 'calc-other-taxes' }
            ], true),
            payments_total: makeVar('payments_total', 'Total Payments & Refundable Credits', summary.withholdingCalc.result, [
                ...w2s.map((w, idx) => ({
                    label: `W-2 #${idx + 1} Box 2 Federal Withholding`,
                    sign: '+',
                    amount: Number(w.box2) || 0,
                    amountFormatted: formatCurrencyExact(Number(w.box2) || 0),
                    isSetUp: (Number(w.box2) || 0) !== 0,
                    targetElementId: `w2-${w.id}-box2`
                })),
                { label: 'Estimated Tax Payments (1040-ES)', sign: '+', amount: estPay, amountFormatted: formatCurrencyExact(estPay), isSetUp: estPay > 0, targetElementId: 'input-estimated-payments', panelKey: 'cred-estimated-payments', panelSection: 'credits' },
                { label: 'Excess SS Tax Credit (Sched 3 Line 11)', sign: '+', amount: summary.ficaCalc.excessSSTaxCredit, amountFormatted: formatCurrencyExact(summary.ficaCalc.excessSSTaxCredit), isSetUp: summary.ficaCalc.excessSSTaxCredit > 0, targetElementId: summary.ficaCalc.excessSSTaxCredit > 0 ? 'auto-fed-excess-ss' : 'calc-total-w2-wages' },
                { label: 'Refundable Credits (ACTC/EITC/AOTC)', sign: '+', amount: summary.creditsCalc.totalRefundableCredits, amountFormatted: formatCurrencyExact(summary.creditsCalc.totalRefundableCredits), isSetUp: summary.creditsCalc.totalRefundableCredits > 0, targetElementId: 'calc-total-credits' }
            ], true)
        };
        const tl = summary.taxLines;
        const line17 = tl ? tl.line17 : 0;
        const line23 = tl ? tl.line23 : summary.otherTaxesCalc.totalOtherTaxes;
        const line16Node = inputNode('tax_before_cred', 'calc-tax-before-credits', 'Line 16 Tax', summary.taxBeforeCreditsCalc.result, { exact: true, varId: 'tax_before_cred' });
        // Line 18 = line 16 + line 17 (the AMT, from Schedule 2 line 3). Nonrefundable credits are limited to line 18.
        const taxBeforeCredNode = line17 > 0
            ? opNode('line-18-tax', 'Line 16 Tax + Line 17 AMT', 'add', [
                line16Node,
                inputNode('line17_amt', 'calc-other-taxes', 'Line 17 AMT', line17, { exact: true })
            ], { value: tl ? tl.line18 : summary.taxBeforeCreditsCalc.result, formLineLabel: 'Form 1040 Line 18', exact: true })
            : line16Node;
        const nonrefCredNode = inputNode('nonref_cred', 'calc-total-credits', 'Nonref Credits', summary.creditsCalc.totalNonRefundableCredits, { exact: true, varId: 'nonref_cred' });
        const otherTaxesNode = inputNode('other_taxes', 'calc-other-taxes', 'Other Taxes (Line 23)', line23, { exact: true, varId: 'other_taxes' });
        const netTaxAfterCredNode = opNode('net-tax-after-cred', 'Tax After Nonref Credits', 'max', [
            constNode('zero', '$0.00', 0),
            opNode('tax-minus-cred', 'Tax − Nonref Credits', 'sub', [taxBeforeCredNode, nonrefCredNode], { exact: true })
        ], { value: tl ? tl.line22 : Math.max(0, summary.taxBeforeCreditsCalc.result - summary.creditsCalc.totalNonRefundableCredits), formLineLabel: 'Form 1040 Line 22', exact: true });
        const totalTaxNode = opNode('line-total-tax', 'Total Federal Tax Liability', 'add', [netTaxAfterCredNode, otherTaxesNode], {
            value: summary.totalTaxCalc.result,
            formLineLabel: 'Form 1040 Line 24',
            exact: true
        });
        const paymentsNode = inputNode('payments_total', 'calc-total-w2-wages', 'Withholding + Est. Payments + Refundable Credits', summary.withholdingCalc.result, { exact: true, varId: 'payments_total' });
        const totalPaymentsNode = opNode('line-total-payments', 'Total Payments & Refundable Credits', 'add', [paymentsNode], {
            value: summary.withholdingCalc.result,
            formLineLabel: 'Form 1040 Line 33',
            exact: true
        });
        const lines = [
            ...compileFormulaToLines(totalTaxNode, vars),
            ...compileFormulaToLines(totalPaymentsNode, vars),
            {
                id: 'line-final-outcome',
                label: summary.finalResultCalc.isRefund ? 'Federal Tax Refund' : 'Federal Tax Balance Owed',
                formLineLabel: summary.finalResultCalc.isRefund ? 'Form 1040 Line 34 / 35a' : 'Form 1040 Line 37',
                generalTokens: [t('Net Outcome = Total Payments − Total Tax')],
                pluggedTokens: [t(`Net Outcome = ${formatCurrencyExact(summary.withholdingCalc.result)} − ${formatCurrencyExact(summary.totalTaxCalc.result)} = ${summary.finalResultCalc.isRefund ? '+' : '-'}${formatCurrencyExact(summary.finalResultCalc.result)}`)],
                resultFormatted: `${summary.finalResultCalc.isRefund ? '+' : '-'}${formatCurrencyExact(summary.finalResultCalc.result)}`
            }
        ];
        blocks.push({
            id: 'calc-final-verdict',
            stepLabel: 'Step 8 • Federal Bottom Line',
            title: 'Total Tax, Payments & Federal Refund / Owed',
            hasImpact: hasAnyOverallImpact,
            isOutput: true,
            lines,
            variables: vars,
            sourceIds: [
                'calc-tax-before-credits',
                'calc-total-w2-wages',
                ...(hasAnyCreditsInput ? ['calc-total-credits'] : []),
                ...(hasAnyOtherTaxes ? ['calc-other-taxes'] : []),
                ...(summary.ficaCalc.excessSSTaxCredit > 0 ? ['auto-fed-excess-ss'] : [])
            ]
        });
    }
    return blocks;
}
export function buildStateCalcBlocks(sr, allStateReturns) {
    if (sr.engine === 'module' && (sr.steps || sr.supported === false))
        return buildModuleStateCalcBlocks(sr);
    const makeVar = (varId, label, totalValue, contributors, exact = true) => {
        const hasAnySetup = contributors.some(c => c.isSetUp && c.amount !== 0);
        return {
            varId,
            label,
            totalValue,
            totalFormatted: exact ? formatCurrencyExact(totalValue) : formatCurrency(totalValue),
            isEmpty: !hasAnySetup && totalValue === 0,
            contributors
        };
    };
    const stateKey = sr.state.toLowerCase();
    const cardId = `calc-state-${stateKey}-card`;
    const taxableId = `calc-state-${stateKey}-taxable`;
    const tentativeId = `calc-state-${stateKey}-tentative`;
    const localId = `calc-state-${stateKey}-local`;
    const vars = {
        state_wages: makeVar('state_wages', `${sr.state} Sourced Income`, sr.stateWages, [
            { label: `${sr.state} Wages & Sourced Income`, sign: '+', amount: sr.stateWages, amountFormatted: formatCurrencyExact(sr.stateWages), isSetUp: sr.stateWages > 0, targetElementId: `state-group-${stateKey}` }
        ]),
        state_ded: makeVar('state_ded', `${sr.state} Deduction`, sr.stateStandardDeduction, [
            { label: `${sr.state} Standard Deduction`, sign: '+', amount: sr.baseStdDeduction ?? sr.stateStandardDeduction, amountFormatted: formatCurrencyExact(sr.baseStdDeduction ?? sr.stateStandardDeduction), isSetUp: (sr.baseStdDeduction ?? sr.stateStandardDeduction) > 0, targetElementId: `auto-state-${stateKey}-std-ded` },
            ...(sr.stateItemizedUsed ? [{ label: `${sr.state} Itemized Deduction (Carryover)`, sign: 'info', amount: sr.stateItemizedAmount ?? 0, amountFormatted: formatCurrencyExact(sr.stateItemizedAmount ?? 0), isSetUp: (sr.stateItemizedAmount ?? 0) > 0, targetElementId: `auto-state-${stateKey}-itemized` }] : []),
            ...((sr.statePanelItemized ?? 0) > 0 ? [{ label: `${sr.state} Additional Itemized Panels`, sign: '+', amount: sr.statePanelItemized ?? 0, amountFormatted: formatCurrencyExact(sr.statePanelItemized ?? 0), isSetUp: true, targetElementId: `state-${stateKey}-itemized` }] : [])
        ]),
        ostc_credit: makeVar('ostc_credit', 'Other State Tax Credit (OSTC)', sr.creditForOtherStates, sr.creditedStates.map(c => ({
            label: `Credit for ${c.fromState} Tax (min(${formatCurrencyExact(c.sourceTaxPaid)}, ${formatCurrencyExact(c.homeAttributableTax)}))`,
            sign: '+',
            amount: c.creditAllowed,
            amountFormatted: formatCurrencyExact(c.creditAllowed),
            isSetUp: c.creditAllowed > 0,
            targetElementId: `auto-state-${stateKey}-ostc-${c.fromState.toLowerCase()}`
        })), true),
        state_withholding: makeVar('state_withholding', `${sr.state} Tax Withheld`, sr.stateWithholding, [
            { label: `${sr.state} State & Local Withholding`, sign: '+', amount: sr.stateWithholding, amountFormatted: formatCurrencyExact(sr.stateWithholding), isSetUp: sr.stateWithholding > 0, targetElementId: `state-group-${stateKey}` }
        ])
    };
    if (!sr.hasIncomeTax) {
        const noTaxNode = opNode(`line-state-${stateKey}-notax`, `${sr.state} Tax`, 'mul', [
            inputNode(`st-w-${stateKey}`, `state-group-${stateKey}`, `${sr.state} Wages`, sr.stateWages),
            constNode(`st-zero-rate-${stateKey}`, '0% Wage Tax', 0, 'percent')
        ], { value: 0, formLineLabel: sr.formName });
        return [{
                id: cardId,
                stepLabel: `${sr.stateName} • ${sr.residentStatus === 'resident' ? 'Resident Return' : sr.residentStatus === 'part_year' ? 'Part-Year Resident Return' : 'Nonresident Return'}`,
                title: sr.formName,
                hasImpact: true,
                isOutput: true,
                lines: compileFormulaToLines(noTaxNode, vars),
                variables: vars,
                sourceIds: [`state-group-${stateKey}`]
            }];
    }
    if (sr.reciprocityExemption) {
        const recipNode = opNode(`line-state-${stateKey}-reciprocity`, 'Nonresident Refund (Reciprocal)', 'sub', [
            inputNode(`st-wh-${stateKey}`, `state-group-${stateKey}`, `${sr.state} Withholding`, sr.stateWithholding, { varId: 'state_withholding' }),
            constNode(`st-recip-zero-${stateKey}`, 'Reciprocal Exempt Tax', 0)
        ], { value: sr.netOutcome, formLineLabel: sr.formName });
        return [{
                id: cardId,
                stepLabel: `${sr.stateName} • Nonresident Return`,
                title: `${sr.formName} (Reciprocal Exemption)`,
                hasImpact: true,
                isOutput: true,
                lines: compileFormulaToLines(recipNode, vars),
                variables: vars,
                sourceIds: [`state-group-${stateKey}`]
            }];
    }
    const blocks = [];
    // PANEL 1: State Deductions & Taxable Income
    const p1Lines = [];
    (sr.modifications || []).forEach((mod, mIdx) => {
        const modNode = opNode(`line-state-${stateKey}-mod-${mIdx}`, mod.label, 'add', [
            inputNode(`st-mod-val-${stateKey}-${mIdx}`, mod.sourceId || `state-group-${stateKey}`, mod.label, mod.amount)
        ], { value: mod.amount });
        p1Lines.push(...compileFormulaToLines(modNode, vars));
    });
    const baseDed = sr.baseStdDeduction ?? sr.stateStandardDeduction;
    if ((sr.stateItemizedAmount ?? 0) > 0 || (sr.statePanelItemized ?? 0) > 0) {
        const dedNode = opNode(`line-state-${stateKey}-ded-calc`, `${sr.state} Deduction`, 'add', [
            (sr.stateItemizedAmount ?? 0) > 0
                ? opNode(`line-state-${stateKey}-ded-choice`, `max(${sr.state} Standard, ${sr.state} Itemized)`, 'max', [
                    inputNode(`st-std-${stateKey}`, `auto-state-${stateKey}-std-ded`, `${sr.state} Standard`, baseDed),
                    inputNode(`st-itm-${stateKey}`, `auto-state-${stateKey}-itemized`, `${sr.state} Itemized`, sr.stateItemizedAmount ?? 0)
                ])
                : inputNode(`st-std-${stateKey}`, `auto-state-${stateKey}-std-ded`, `${sr.state} Standard`, baseDed),
            ...((sr.statePanelItemized ?? 0) > 0 ? [inputNode(`st-sp-itm-${stateKey}`, `state-${stateKey}-itemized`, `${sr.state} Extra Itemized`, sr.statePanelItemized ?? 0)] : [])
        ], { value: sr.stateStandardDeduction, formLineLabel: null });
        p1Lines.push(...compileFormulaToLines(dedNode, vars));
    }
    const hasExempDed = (sr.stateExemptionAmount ?? 0) > 0;
    const taxableNode = opNode(`line-state-${stateKey}-taxable`, `${sr.state} Taxable Income`, 'max', [
        constNode(`st-zero-${stateKey}`, '$0', 0),
        opNode(`st-taxable-diff-${stateKey}`, `${sr.state} Income − Deduction${hasExempDed ? ' − Exemptions' : ''}`, 'sub', [
            inputNode(`st-inc-${stateKey}`, `state-group-${stateKey}`, `${sr.state} Income`, sr.stateWages + (sr.statePanelOtherIncome ?? 0) - (sr.statePanelAdjustments ?? 0), { varId: 'state_wages' }),
            inputNode(`st-ded-${stateKey}`, `auto-state-${stateKey}-std-ded`, `${sr.state} Deduction`, sr.stateStandardDeduction, { varId: 'state_ded' }),
            ...(hasExempDed ? [inputNode(`st-exemp-${stateKey}`, `auto-state-${stateKey}-dep-exemption`, `${sr.state} Exemptions`, sr.stateExemptionAmount ?? 0)] : [])
        ])
    ], { value: sr.stateTaxableIncome, formLineLabel: `${sr.formName} Taxable` });
    p1Lines.push(...compileFormulaToLines(taxableNode, vars));
    const modSourceIds = (sr.modifications || []).map((mod, idx) => mod.sourceId || `auto-state-${stateKey}-mod-${idx}`);
    blocks.push({
        id: taxableId,
        stepLabel: `${sr.stateName} • Step 1: Deductions & Taxable Income`,
        title: `${sr.state} Deductions & Taxable Income`,
        hasImpact: true,
        lines: p1Lines,
        variables: vars,
        sourceIds: Array.from(new Set([
            ...(sr.baseStdDeduction ? [`auto-state-${stateKey}-std-ded`] : []),
            ...(sr.stateItemizedUsed ? [`auto-state-${stateKey}-itemized`] : []),
            ...(hasExempDed ? [`auto-state-${stateKey}-dep-exemption`] : []),
            ...modSourceIds,
            `state-group-${stateKey}`
        ]))
    });
    // PANEL 2: State Tax Brackets & Tentative Tax
    const p2Lines = [];
    const incRef = inputNode(`st-taxable-ref-${stateKey}`, taxableId, `${sr.state} Taxable Income`, sr.stateTaxableIncome);
    if (!sr.isFlat && sr.brackets && sr.brackets.length > 0 && sr.stateTaxableIncome > 0) {
        const slices = sr.brackets.map(b => ({
            index: b.bracketIndex,
            rate: b.rate,
            ratePercent: b.ratePercent,
            range: b.range,
            bracketWidth: b.bracketWidth ?? Infinity,
            taxableAmount: b.taxableAmount,
            taxAmount: b.taxAmount,
            remainingBefore: b.remainingBefore ?? 0,
            remainingAfter: b.remainingAfter ?? 0
        }));
        const bNode = bracketsNode(`line-state-${stateKey}-tentative`, `Tentative ${sr.state} Tax`, incRef, slices, Math.round((sr.stateTaxBeforeCredit - (sr.surchargeAmount ?? 0) + (sr.stateCreditAmount ?? 0)) * 100) / 100, { formLineLabel: `${sr.state} Tentative Tax` });
        p2Lines.push(...compileFormulaToLines(bNode, vars));
    }
    else {
        const flatRate = sr.flatRate ?? 0;
        const flatNode = opNode(`line-state-${stateKey}-tentative`, `Tentative ${sr.state} Tax`, 'mul', [
            incRef,
            constNode(`st-flat-${stateKey}`, `${sr.state} Flat Rate`, flatRate, 'percent')
        ], { value: sr.stateTaxBeforeCredit, formLineLabel: `${sr.state} Tentative Tax` });
        p2Lines.push(...compileFormulaToLines(flatNode, vars));
    }
    if ((sr.surchargeAmount ?? 0) > 0 && sr.surchargeLabel) {
        const surNode = opNode(`line-state-${stateKey}-surcharge`, sr.surchargeLabel, 'add', [
            inputNode(`st-sur-val-${stateKey}`, taxableId, sr.surchargeLabel, sr.surchargeAmount ?? 0)
        ], { value: sr.surchargeAmount ?? 0 });
        p2Lines.push(...compileFormulaToLines(surNode, vars));
    }
    const hasBuiltinCredit = (sr.stateCreditAmount ?? 0) > 0 && !!sr.stateCreditLabel;
    if (hasBuiltinCredit && sr.stateCreditLabel) {
        const credNode = opNode(`line-state-${stateKey}-builtin-cred`, sr.stateCreditLabel, 'sub', [
            constNode(`st-cred-zero-${stateKey}`, '$0', 0),
            inputNode(`st-cred-val-${stateKey}`, `auto-state-${stateKey}-builtin-credit`, sr.stateCreditLabel, sr.stateCreditAmount ?? 0)
        ], { value: -(sr.stateCreditAmount ?? 0) });
        p2Lines.push(...compileFormulaToLines(credNode, vars));
    }
    blocks.push({
        id: tentativeId,
        stepLabel: `${sr.stateName} • Step 2: Tax Brackets`,
        title: `${sr.state} Tax Brackets & Tentative Tax`,
        hasImpact: true,
        lines: p2Lines,
        variables: vars,
        sourceIds: [
            taxableId,
            ...(hasBuiltinCredit ? [`auto-state-${stateKey}-builtin-credit`] : [])
        ]
    });
    // PANEL 3: W-2 box 19 local tax passed through for a state with no local module (NY and MD have local returns).
    const hasLocal = sr.localTaxLiability > 0;
    if (hasLocal) {
        let p3Lines = [];
        if (sr.localBrackets && sr.localBrackets.length > 0) {
            const localSlices = sr.localBrackets.map(b => ({
                index: b.bracketIndex,
                rate: b.rate,
                ratePercent: b.ratePercent,
                range: b.range,
                bracketWidth: b.bracketWidth ?? Infinity,
                taxableAmount: b.taxableAmount,
                taxAmount: b.taxAmount,
                remainingBefore: b.remainingBefore ?? 0,
                remainingAfter: b.remainingAfter ?? 0
            }));
            const localNode = bracketsNode(`line-state-${stateKey}-local`, sr.localRuleLabel || `${sr.stateName} Local Tax`, incRef, localSlices, sr.localTaxLiability, { formLineLabel: 'Local Municipal Tax' });
            p3Lines = compileFormulaToLines(localNode, vars);
        }
        else {
            const box19Node = opNode(`line-state-${stateKey}-local`, sr.localRuleLabel || 'Local Tax', 'add', [
                inputNode(`st-local-box19-${stateKey}`, `state-group-${stateKey}`, 'W-2 Box 19 Local Tax', sr.localTaxLiability)
            ], { value: sr.localTaxLiability, formLineLabel: 'Local Tax' });
            p3Lines = compileFormulaToLines(box19Node, vars);
        }
        blocks.push({
            id: localId,
            stepLabel: `${sr.stateName} • Step 3: Local / Municipal Tax`,
            title: sr.localRuleLabel || `${sr.stateName} Local Tax`,
            hasImpact: true,
            lines: p3Lines,
            variables: vars,
            sourceIds: [taxableId]
        });
    }
    // PANEL 4: Credits (OSTC), Total State Tax & Net Outcome
    const ostcNodes = sr.creditedStates.map(c => {
        const nrWages = allStateReturns.find(r => r.state === c.fromState)?.stateWages ?? 0;
        const nrCardId = `calc-state-${c.fromState.toLowerCase()}-card`;
        const ratioNode = opNode(`line-ostc-ratio-${stateKey}-${c.fromState.toLowerCase()}`, `${c.fromState} Wage Share`, 'div', [
            inputNode(`ostc-nr-w-${c.fromState.toLowerCase()}`, nrCardId, `${c.fromState} Income`, nrWages),
            inputNode(`ostc-tot-w-${stateKey}`, taxableId, `${sr.state} Total Income`, sr.stateWages)
        ]);
        const homeAttrNode = opNode(`line-ostc-attr-${stateKey}-${c.fromState.toLowerCase()}`, `${sr.state} Attributable Tax`, 'mul', [
            inputNode(`ostc-home-tax-${stateKey}`, tentativeId, `${sr.state} Tax`, sr.stateTaxBeforeCredit),
            ratioNode
        ], { value: c.homeAttributableTax });
        return opNode(`line-state-${stateKey}-ostc-${c.fromState.toLowerCase()}`, `OSTC (${c.fromState})`, 'min', [
            inputNode(`ostc-src-tax-${c.fromState.toLowerCase()}`, nrCardId, `${c.fromState} Tax Paid`, c.sourceTaxPaid),
            homeAttrNode
        ], { value: c.creditAllowed, expandIntermediate: true });
    });
    const tentativeTaxRef = inputNode(`st-tent-ref-${stateKey}`, tentativeId, `Tentative ${sr.state} Tax`, sr.stateTaxBeforeCredit);
    const stateEitcNode = (sr.stateEitcAmount ?? 0) > 0
        ? [opNode(`line-state-${stateKey}-eitc`, `${sr.state} Earned Income Credit`, 'mul', [
                inputNode(`st-eitc-fed-${stateKey}`, 'auto-fed-eitc', 'Federal EITC', Math.round(((sr.stateEitcAmount ?? 0) / (sr.stateEitcRate || 1)) * 100) / 100),
                constNode(`st-eitc-rate-${stateKey}`, `${sr.state} EITC Rate`, sr.stateEitcRate || 0, 'percent')
            ], { value: sr.stateEitcAmount ?? 0, expandIntermediate: true })]
        : [];
    const stateExempCredNode = (sr.stateExemptionCredit ?? 0) > 0
        ? [inputNode(`line-state-${stateKey}-exemp-cred`, `auto-state-${stateKey}-exemption-credit`, `${sr.state} Exemption / Child Credit`, sr.stateExemptionCredit ?? 0)]
        : [];
    const creditsToSubtract = [
        ...ostcNodes,
        ...stateEitcNode,
        ...stateExempCredNode,
        ...((sr.statePanelCredits ?? 0) > 0 ? [inputNode(`st-sp-cred-${stateKey}`, `state-${stateKey}-credits`, `${sr.state} Credits`, sr.statePanelCredits ?? 0)] : [])
    ];
    const netStateOnlyNode = creditsToSubtract.length > 0
        ? opNode(`st-net-only-${stateKey}`, `Net ${sr.state} State Tax`, 'max', [
            constNode(`st-net-zero-${stateKey}`, '$0', 0),
            opNode(`st-net-sub-${stateKey}`, 'Tentative − Credits', 'sub', [
                tentativeTaxRef,
                creditsToSubtract.length === 1
                    ? creditsToSubtract[0]
                    : opNode(`st-cred-sum-${stateKey}`, 'Total Credits', 'add', creditsToSubtract)
            ])
        ])
        : tentativeTaxRef;
    const totalStateTaxNode = hasLocal
        ? opNode(`line-state-${stateKey}-liability`, `Total ${sr.state} Tax`, 'add', [
            netStateOnlyNode,
            inputNode(`st-local-ref-${stateKey}`, localId, 'Local Tax', sr.localTaxLiability)
        ], { value: sr.stateTaxLiability, expandIntermediate: true })
        : opNode(`line-state-${stateKey}-liability`, `Total ${sr.state} Tax`, 'add', [netStateOnlyNode], {
            value: sr.stateTaxLiability,
            expandIntermediate: true
        });
    const outcomeNode = opNode(`line-state-${stateKey}-outcome`, 'Net Outcome', 'sub', [
        inputNode(`st-wh-ref-${stateKey}`, `state-group-${stateKey}`, `${sr.state} Withholding`, sr.stateWithholding, { varId: 'state_withholding' }),
        totalStateTaxNode
    ], {
        value: sr.stateWithholding - sr.stateTaxLiability,
        formLineLabel: sr.formName
    });
    blocks.push({
        id: cardId,
        stepLabel: `${sr.stateName} • Step ${hasLocal ? '4' : '3'}: Credits, Total Tax & Net Outcome`,
        title: `${sr.formName} • Bottom Line`,
        hasImpact: true,
        isOutput: true,
        lines: compileFormulaToLines(outcomeNode, vars),
        variables: vars,
        sourceIds: Array.from(new Set([
            tentativeId,
            ...(hasLocal ? [localId] : []),
            ...sr.creditedStates.map(c => `calc-state-${c.fromState.toLowerCase()}-card`),
            ...sr.creditedStates.map(c => `auto-state-${stateKey}-ostc-${c.fromState.toLowerCase()}`),
            ...((sr.stateEitcAmount ?? 0) > 0 ? [`auto-state-${stateKey}-eitc`] : []),
            ...((sr.stateExemptionCredit ?? 0) > 0 ? [`auto-state-${stateKey}-exemption-credit`] : [])
        ]))
    });
    return blocks;
}
export function buildStateCalcBlock(sr, allStateReturns) {
    const blocks = buildStateCalcBlocks(sr, allStateReturns);
    return blocks[blocks.length - 1];
}
/**
 * Generates system-derived (read-only) panels for credits, adjustments, and deductions
 * that are automatically applied by the tax engine without requiring manual user entry.
 */
export function buildAutoPanels(state, summary) {
    const federal = [];
    const byState = {};
    const year = state.year || 2024;
    const status = normalizeFilingStatus(state.filingStatus || 'single');
    // 1. Federal Standard Deduction (always present & applied when Standard > Itemized or method === 'standard')
    const stdAmt = summary.itemizedCalc.standardDeductionAmount;
    const age65Count = summary.itemizedCalc.standardDeductionBoxes || 0;
    const stdRuleForPanel = summary.itemizedCalc.standardDeductionRule || 'regular';
    federal.push({
        id: 'auto-fed-std-deduction',
        section: 'itemized',
        title: 'Federal Standard Deduction',
        officialTitle: `Form 1040 Line 12 (${year} ${status.replace('_', ' ').toUpperCase()})`,
        amount: stdAmt,
        formulaSummary: stdRuleForPanel === 'spouse_itemizes'
            ? 'Zero: your spouse itemizes on a separate return (line 12b)'
            : stdRuleForPanel === 'dual_status_alien' ? 'Zero: you were a dual-status alien (line 12c)'
                : `${stdRuleForPanel === 'dependent' ? 'Standard Deduction Worksheet for Dependents' : 'Base Standard'}${age65Count > 0 ? ` + ${age65Count} × Age 65+/Blind Add-on` : ''}`,
        shortExplanation: 'Automatically granted based on your filing status and tax year unless your Schedule A itemized deductions exceed it.',
        sourceIds: ['select-filing-status', 'select-tax-year'],
        badgeLabel: summary.itemizedCalc.chosenMethod === 'standard' ? 'Applied (Optimal)' : 'Compared'
    });
    // 2. ½ Self-Employment Tax Deduction (Schedule 1 Line 15)
    if (summary.otherTaxesCalc.halfSelfEmploymentTaxDeduction > 0) {
        federal.push({
            id: 'auto-fed-half-se',
            section: 'adjustments',
            title: '½ Self-Employment Tax Deduction',
            officialTitle: 'Schedule 1 Line 15 • Deductible Part of SE Tax',
            amount: summary.otherTaxesCalc.halfSelfEmploymentTaxDeduction,
            formulaSummary: `50% × ${formatCurrencyExact(summary.otherTaxesCalc.selfEmploymentTax)} (Schedule SE Tax)`,
            shortExplanation: 'Automatically deducts half of your self-employment tax from Gross Income when computing AGI.',
            sourceIds: ['section-federal-other-income'],
            badgeLabel: 'Auto-Calculated'
        });
    }
    // 3. 20% Qualified Business Income (QBI) Deduction (Form 8995)
    if (summary.qbiDeduction > 0) {
        federal.push({
            id: 'auto-fed-qbi',
            section: 'itemized',
            title: '20% QBI Deduction',
            officialTitle: 'Form 8995 • Form 1040 Line 13',
            amount: summary.qbiDeduction,
            formulaSummary: 'min(20% × Qualified Business Income, 20% × Ordinary Taxable Income)',
            shortExplanation: 'Automatically deducts up to 20% of qualified Schedule C / Schedule K-1 business income.',
            sourceIds: ['section-federal-other-income', 'calc-agi'],
            badgeLabel: 'Auto-Calculated'
        });
    }
    // 4. Saver's Credit (Form 8880)
    if (summary.creditsCalc.saversCredit > 0) {
        federal.push({
            id: 'auto-fed-savers-credit',
            section: 'credits',
            title: "Saver's Credit",
            officialTitle: 'Form 8880 • Retirement Savings Contributions Credit',
            amount: summary.creditsCalc.saversCredit,
            formulaSummary: '10% / 20% / 50% × Eligible IRA Contribution (based on AGI)',
            shortExplanation: 'Automatically triggered by your Traditional IRA contribution and AGI eligibility.',
            sourceIds: ['input-adj-ira', 'calc-agi'],
            badgeLabel: 'Auto-Calculated'
        });
    }
    // 5. Additional Child Tax Credit (Schedule 8812)
    if (summary.creditsCalc.additionalChildTaxCredit > 0) {
        federal.push({
            id: 'auto-fed-actc',
            section: 'credits',
            title: 'Additional Child Tax Credit (Refundable)',
            officialTitle: 'Schedule 8812 • Form 1040 Line 28',
            amount: summary.creditsCalc.additionalChildTaxCredit,
            formulaSummary: summary.creditsCalc.schedule8812?.partIIB
                ? 'Schedule 8812 Part II-B: min(line 12 − line 14, children × $1,700, larger of 15% × (earned income − $2,500) or social security and Medicare taxes − EIC)'
                : 'Schedule 8812 Part II-A: min(line 12 − line 14, children × $1,700, 15% × (earned income − $2,500))',
            shortExplanation: 'Automatically refunds unused Child Tax Credit based on earned income above $2,500.',
            sourceIds: ['input-children-count', 'calc-total-w2-wages'],
            badgeLabel: 'Refundable • Auto'
        });
    }
    // 6. Earned Income Tax Credit (EITC)
    if (summary.creditsCalc.eitc > 0) {
        federal.push({
            id: 'auto-fed-eitc',
            section: 'credits',
            title: 'Earned Income Tax Credit (EITC)',
            officialTitle: 'Schedule EIC • Form 1040 Line 27',
            amount: summary.creditsCalc.eitc,
            formulaSummary: 'EIC Table: the credit for your earned income, or the smaller of that and the credit for your AGI once AGI reaches the phase-out',
            shortExplanation: 'Automatically calculated refundable credit for low-to-moderate earned income.',
            sourceIds: ['calc-total-w2-wages', 'calc-agi'],
            badgeLabel: 'Refundable • Auto'
        });
    }
    // 7. Excess Social Security Tax Credit (Schedule 3 Line 11)
    if (summary.ficaCalc.excessSSTaxCredit > 0) {
        federal.push({
            id: 'auto-fed-excess-ss',
            section: 'credits',
            title: 'Excess Social Security Tax Credit',
            officialTitle: 'Schedule 3 Line 11 • Multi-Employer Over-Withholding',
            amount: summary.ficaCalc.excessSSTaxCredit,
            formulaSummary: 'Total W-2 Box 4 SS Withheld − Annual SS Tax Cap',
            shortExplanation: 'Automatically credits excess Social Security tax withheld across 2+ employers.',
            sourceIds: ['calc-total-w2-wages'],
            badgeLabel: 'Refundable • Auto'
        });
    }
    // State Automatic Panels
    (summary.stateReturnsCalc || []).forEach(sr => {
        const code = sr.state.toUpperCase();
        const key = code.toLowerCase();
        const list = [];
        // State Standard Deduction
        if ((sr.baseStdDeduction ?? 0) > 0) {
            list.push({
                id: `auto-state-${key}-std-ded`,
                section: 'itemized',
                state: code,
                title: `${code} Standard Deduction`,
                officialTitle: `${sr.formName} Standard Deduction`,
                amount: sr.baseStdDeduction ?? 0,
                formulaSummary: `Statutory ${code} Standard Deduction (${status.replace('_', ' ').toUpperCase()})`,
                shortExplanation: `Automatically applied ${code} standard deduction unless ${code} itemized deductions are higher.`,
                sourceIds: ['select-filing-status'],
                badgeLabel: sr.stateItemizedUsed ? 'Compared' : 'Applied'
            });
        }
        // State Itemized Carryover
        if ((sr.stateItemizedAmount ?? 0) > 0) {
            list.push({
                id: `auto-state-${key}-itemized`,
                section: 'itemized',
                state: code,
                title: `${code} Itemized Deduction (Carryover)`,
                officialTitle: `${sr.formName} Itemized Schedule`,
                amount: sr.stateItemizedAmount ?? 0,
                formulaSummary: 'Allowable Medical + min($10k, Property Tax) + Mortgage + Charity',
                shortExplanation: `Derived automatically from your Federal Schedule A deductions for ${code}.`,
                sourceIds: ['calc-itemized-deductions'],
                badgeLabel: sr.stateItemizedUsed ? 'Applied (Optimal)' : 'Compared'
            });
        }
        // State Income Modifications
        (sr.modifications || []).forEach((mod, idx) => {
            list.push({
                id: mod.sourceId || `auto-state-${key}-mod-${idx}`,
                section: mod.amount >= 0 ? 'other-income' : 'adjustments',
                state: code,
                title: mod.label,
                officialTitle: `${code} Statutory Modification`,
                amount: Math.abs(mod.amount),
                formulaSummary: mod.amount >= 0 ? `Add-Back to ${code} Taxable Income` : `Subtraction from ${code} Taxable Income`,
                shortExplanation: `Automatically applied by ${code} tax conformity rules.`,
                sourceIds: ['calc-agi'],
                badgeLabel: 'Auto-Calculated'
            });
        });
        // Other State Tax Credit (OSTC) — one panel per credited source state
        sr.creditedStates.forEach(c => {
            list.push({
                id: `auto-state-${key}-ostc-${c.fromState.toLowerCase()}`,
                section: 'credits',
                state: code,
                title: `Other State Tax Credit (${c.fromState} → ${code})`,
                officialTitle: `${code} Resident Credit for Taxes Paid to ${c.fromState}`,
                amount: c.creditAllowed,
                formulaSummary: `min(${formatCurrencyExact(c.sourceTaxPaid)} ${c.fromState} Tax, ${formatCurrencyExact(c.homeAttributableTax)} ${code} Attributable)`,
                shortExplanation: `Automatically shields you from double state taxation on wages taxed by both ${c.fromState} and ${code}.`,
                sourceIds: [`calc-state-${c.fromState.toLowerCase()}-card`],
                badgeLabel: 'OSTC Shield • Auto'
            });
        });
        // IL 5% Property Tax Credit
        if ((sr.stateCreditAmount ?? 0) > 0 && sr.stateCreditLabel) {
            list.push({
                id: `auto-state-${key}-builtin-credit`,
                section: 'credits',
                state: code,
                title: sr.stateCreditLabel,
                officialTitle: `${code} Statutory Credit`,
                amount: sr.stateCreditAmount ?? 0,
                formulaSummary: '5% × Real Estate Property Tax Paid',
                shortExplanation: `Automatically applied ${code} property tax credit from your Schedule A property taxes.`,
                sourceIds: ['input-itemized-salt'],
                badgeLabel: 'Auto-Calculated'
            });
        }
        // State Dependent Exemption
        if ((sr.stateExemptionAmount ?? 0) > 0) {
            list.push({
                id: `auto-state-${key}-dep-exemption`,
                section: 'itemized',
                state: code,
                title: `${code} Personal & Dependent Exemptions`,
                officialTitle: `${sr.formName} Personal / Dependent Exemptions`,
                amount: sr.stateExemptionAmount ?? 0,
                formulaSummary: `Statutory ${code} Exemption × Qualifying Dependents`,
                shortExplanation: `Automatically reduces ${code} taxable income for each qualifying dependent.`,
                sourceIds: [
                    'select-filing-status',
                    ...(((Number(state.dependents?.childrenCount) || 0) > 0 || (Number(state.dependents?.otherDependentsCount) || 0) > 0) ? ['input-children-count'] : [])
                ],
                badgeLabel: 'Auto-Calculated'
            });
        }
        // State Earned Income Tax Credit (EITC)
        if ((sr.stateEitcAmount ?? 0) > 0) {
            const pct = Math.round((sr.stateEitcRate || 0) * 100);
            list.push({
                id: `auto-state-${key}-eitc`,
                section: 'credits',
                state: code,
                title: `${code} Earned Income Tax Credit (${pct}%)`,
                officialTitle: `${sr.formName} State EITC`,
                amount: sr.stateEitcAmount ?? 0,
                formulaSummary: `${pct}% × Federal EITC`,
                shortExplanation: `Automatically granted state EITC equal to ${pct}% of your Federal Earned Income Tax Credit.`,
                sourceIds: ['auto-fed-eitc'],
                badgeLabel: 'EITC • Auto'
            });
        }
        // State Exemption / Child / Poverty Credit
        if ((sr.stateExemptionCredit ?? 0) > 0) {
            list.push({
                id: `auto-state-${key}-exemption-credit`,
                section: 'credits',
                state: code,
                title: `${code} Exemption / Child Credit`,
                officialTitle: `${sr.formName} Statutory Credit`,
                amount: sr.stateExemptionCredit ?? 0,
                formulaSummary: `Statutory ${code} Personal, Dependent, or Child Tax Credit`,
                shortExplanation: `Automatically calculated ${code} tax credit based on filing status, dependents, and income.`,
                sourceIds: ['select-filing-status', 'input-children-count'],
                badgeLabel: 'Auto-Calculated'
            });
        }
        byState[code] = list;
    });
    return { federal, byState };
}
