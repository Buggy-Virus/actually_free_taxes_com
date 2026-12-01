/**
 * Actually Free Taxes - Tax Calculation Engine (TypeScript)
 * Supports 2024, 2025 & 2026 IRS federal tax rules (2025+ per the One, Big, Beautiful Bill Act), brackets, and transparent formula builders.
 */
import { inputNode, constNode, opNode, bracketsNode, compileFormulaToLines, extractSourceIds } from './formula-graph.js';
import { determineDependents, checkFilingStatus, ageAtEndOfYear, paidOverHalfHomeCost } from './household.js';
import { getStateModule } from './state-rules/index.js';
import { runModuleReturn, legacyModuleNonresidentReturn, rulesForYear, buildModuleStateCalcBlocks } from './state-rules/engine.js';
import { collectStateDocuments, stateWithholding } from './state-rules/common.js';
import { eicParams, computeEic, computeSchedule8812, eicAgeTest } from './family-credits.js';
import { computeIraDeduction, iraPersonFacts, computeForm8889PartI, hsaMonths, computeStudentLoanInterest, computeSeRetirementPlan, computeQualifiedTips, w2QualifiedTips, tippedCodes, computeQualifiedOvertime, w2QualifiedOvertime, computeCarLoanInterest, computeSeniorDeduction } from './adjustments.js';
import { computeForm8863, computeForm8880 } from './credits.js';
import { computeQbiDeduction } from './qbi.js';
import { saltLimitWorksheet, computeHomeMortgageInterest, charityContributions, charityWorksheet2 } from './itemized.js';
import { w2Box12Entries, form1098Totals, itemizedRecoveries, computeScheduleC, socialSecurityWorksheet, summarizeW2s, computeForm2441PartIII, interestFromForm, buildScheduleB, dividendFromForm, retirementFromForm, QCD_LIMIT, computeScheduleD, salesNetByTerm, capitalLossCarryover } from './income-docs.js';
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
        itemizedLimitationEnabled: true,
        dependentCareSchedule: 'obbba',
        qbiMinimum: { minActiveQbi: 1000, minDeduction: 400 }
    }
};
export const SUPPORTED_TAX_YEARS = [2024, 2025, 2026];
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
 * LEGACY STATE TABLE (pre-WP-S0). States not yet migrated to a module in src/state-rules/ are figured from this table
 * by the legacy branches of calculateStateReturnsAndUnifiedSummary. Its values are mostly 2024 figures applied to every
 * year, and joint / head-of-household brackets made by makeBrackets multipliers: known wrong (see the registry). A state
 * listed in src/state-rules/registry.ts is figured by its module, and its entry here (if any) is never read.
 * State sessions: do not edit this table; add the state's module instead (docs/state_module_guide.md).
 */
export const STATE_TAX_RULES = {
    AL: {
        code: 'AL', name: 'Alabama', hasIncomeTax: true,
        formResident: 'Form 40', formNonResident: 'Form 40NR',
        standardDeduction: { single: 3000, married_joint: 8500, married_separate: 4250, head_of_household: 5200 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.02, min: 0, max: 500 },
            { rate: 0.04, min: 500, max: 3000 },
            { rate: 0.05, min: 3000, max: Infinity }
        ], 2),
        notes: 'Alabama progressive rates (2%–5%). Allows a state deduction for federal income tax paid.'
    },
    AK: {
        code: 'AK', name: 'Alaska', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Alaska has no state personal income tax.'
    },
    AZ: {
        code: 'AZ', name: 'Arizona', hasIncomeTax: true,
        formResident: 'Form 140', formNonResident: 'Form 140NR',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: true, flatRate: 0.025,
        reciprocalWith: ['CA', 'IN', 'OR', 'VA'],
        notes: 'Arizona imposes a flat 2.5% individual income tax rate.'
    },
    AR: {
        code: 'AR', name: 'Arkansas', hasIncomeTax: true,
        formResident: 'Form AR1000F', formNonResident: 'Form AR1000NR',
        standardDeduction: { single: 2340, married_joint: 4680, married_separate: 2340, head_of_household: 2340 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.02, min: 0, max: 5299 },
            { rate: 0.03, min: 5299, max: 10599 },
            { rate: 0.034, min: 10599, max: 15099 },
            { rate: 0.039, min: 15099, max: Infinity }
        ], 1),
        notes: 'Arkansas top marginal rate is 3.9% for 2024.'
    },
    CA: {
        code: 'CA',
        name: 'California',
        hasIncomeTax: true,
        formResident: 'FTB Form 540',
        formNonResident: 'FTB Form 540NR',
        standardDeduction: {
            single: 5540,
            married_joint: 11080,
            married_separate: 5540,
            head_of_household: 11080
        },
        isFlat: false,
        brackets: {
            single: [
                { rate: 0.01, min: 0, max: 10412 },
                { rate: 0.02, min: 10412, max: 24684 },
                { rate: 0.04, min: 24684, max: 38959 },
                { rate: 0.06, min: 38959, max: 54081 },
                { rate: 0.08, min: 54081, max: 68350 },
                { rate: 0.093, min: 68350, max: 349137 },
                { rate: 0.103, min: 349137, max: 418961 },
                { rate: 0.113, min: 418961, max: 698271 },
                { rate: 0.123, min: 698271, max: Infinity }
            ],
            married_joint: [
                { rate: 0.01, min: 0, max: 20824 },
                { rate: 0.02, min: 20824, max: 49368 },
                { rate: 0.04, min: 49368, max: 77918 },
                { rate: 0.06, min: 77918, max: 108162 },
                { rate: 0.08, min: 108162, max: 136700 },
                { rate: 0.093, min: 136700, max: 698274 },
                { rate: 0.103, min: 698274, max: 837922 },
                { rate: 0.113, min: 837922, max: 1396542 },
                { rate: 0.123, min: 1396542, max: Infinity }
            ],
            married_separate: [
                { rate: 0.01, min: 0, max: 10412 },
                { rate: 0.02, min: 10412, max: 24684 },
                { rate: 0.04, min: 24684, max: 38959 },
                { rate: 0.06, min: 38959, max: 54081 },
                { rate: 0.08, min: 54081, max: 68350 },
                { rate: 0.093, min: 68350, max: 349137 },
                { rate: 0.103, min: 349137, max: 418961 },
                { rate: 0.113, min: 418961, max: 698271 },
                { rate: 0.123, min: 698271, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.01, min: 0, max: 20839 },
                { rate: 0.02, min: 20839, max: 49369 },
                { rate: 0.04, min: 49369, max: 63641 },
                { rate: 0.06, min: 63641, max: 78761 },
                { rate: 0.08, min: 78761, max: 93033 },
                { rate: 0.093, min: 93033, max: 474824 },
                { rate: 0.103, min: 474824, max: 569790 },
                { rate: 0.113, min: 569790, max: 949649 },
                { rate: 0.123, min: 949649, max: Infinity }
            ]
        },
        notes: 'California Schedule S provides credit for taxes paid to other states.'
    },
    CO: {
        code: 'CO', name: 'Colorado', hasIncomeTax: true,
        formResident: 'Form DR 0104', formNonResident: 'Form DR 0104PN',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: true, flatRate: 0.044,
        notes: 'Colorado imposes a flat 4.4% income tax starting from federal taxable income.'
    },
    CT: {
        code: 'CT', name: 'Connecticut', hasIncomeTax: true,
        formResident: 'Form CT-1040', formNonResident: 'Form CT-1040NR/PY',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.02, min: 0, max: 10000 },
            { rate: 0.045, min: 10000, max: 50000 },
            { rate: 0.055, min: 50000, max: 100000 },
            { rate: 0.06, min: 100000, max: 200000 },
            { rate: 0.065, min: 200000, max: 250000 },
            { rate: 0.069, min: 250000, max: 500000 },
            { rate: 0.0699, min: 500000, max: Infinity }
        ], 2),
        notes: 'Connecticut progressive brackets (2.0% to 6.99%).'
    },
    DE: {
        code: 'DE', name: 'Delaware', hasIncomeTax: true,
        formResident: 'Form PIT-RES', formNonResident: 'Form PIT-NON',
        standardDeduction: { single: 3250, married_joint: 6500, married_separate: 3250, head_of_household: 3250 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 2000 },
            { rate: 0.022, min: 2000, max: 5000 },
            { rate: 0.039, min: 5000, max: 10000 },
            { rate: 0.048, min: 10000, max: 20000 },
            { rate: 0.052, min: 20000, max: 25000 },
            { rate: 0.0555, min: 25000, max: 60000 },
            { rate: 0.066, min: 60000, max: Infinity }
        ], 1),
        notes: 'Delaware progressive rates (2.2% to 6.6% over $60,000).'
    },
    DC: {
        code: 'DC', name: 'District of Columbia', hasIncomeTax: true,
        formResident: 'Form D-40', formNonResident: 'Form D-30 (Unincorporated Business Franchise Tax)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.04, min: 0, max: 10000 },
            { rate: 0.06, min: 10000, max: 40000 },
            { rate: 0.065, min: 40000, max: 60000 },
            { rate: 0.085, min: 60000, max: 250000 },
            { rate: 0.0925, min: 250000, max: 500000 },
            { rate: 0.0975, min: 500000, max: 1000000 },
            { rate: 0.1075, min: 1000000, max: Infinity }
        ], 1),
        notes: 'D.C. taxes residents on Form D-40 (4%–10.75%). Nonresidents are exempt from D-40 wage tax, but nonresident D.C. rental properties (gross rents > $12,000) are taxed via Form D-30 Unincorporated Business Franchise Tax (8.25% after 30% salary allowance and $5,000 exemption; $250 minimum tax).'
    },
    FL: {
        code: 'FL', name: 'Florida', hasIncomeTax: false,
        formResident: 'No State Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Florida has no state personal income tax.'
    },
    GA: {
        code: 'GA', name: 'Georgia', hasIncomeTax: true,
        formResident: 'Form 500', formNonResident: 'Form 500 (Schedule 3)',
        standardDeduction: { single: 12000, married_joint: 24000, married_separate: 12000, head_of_household: 12000 },
        isFlat: true, flatRate: 0.0539,
        notes: 'Georgia transitioned to a flat 5.39% income tax rate in 2024.'
    },
    HI: {
        code: 'HI', name: 'Hawaii', hasIncomeTax: true,
        formResident: 'Form N-11', formNonResident: 'Form N-15',
        standardDeduction: { single: 4400, married_joint: 8800, married_separate: 4400, head_of_household: 6424 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.014, min: 0, max: 9600 },
            { rate: 0.032, min: 9600, max: 14400 },
            { rate: 0.055, min: 14400, max: 19200 },
            { rate: 0.064, min: 19200, max: 24000 },
            { rate: 0.068, min: 24000, max: 36000 },
            { rate: 0.072, min: 36000, max: 48000 },
            { rate: 0.076, min: 48000, max: 125000 },
            { rate: 0.079, min: 125000, max: 175000 },
            { rate: 0.0825, min: 175000, max: 225000 },
            { rate: 0.09, min: 225000, max: 275000 },
            { rate: 0.10, min: 275000, max: 325000 },
            { rate: 0.11, min: 325000, max: Infinity }
        ], 2),
        notes: 'Hawaii has 12 progressive brackets from 1.4% to 11.0%.'
    },
    ID: {
        code: 'ID', name: 'Idaho', hasIncomeTax: true,
        formResident: 'Form 40', formNonResident: 'Form 43',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: true, flatRate: 0.05695,
        notes: 'Idaho imposes a flat 5.695% income tax rate.'
    },
    IL: {
        code: 'IL',
        name: 'Illinois',
        hasIncomeTax: true,
        formResident: 'Form IL-1040',
        formNonResident: 'Form IL-1040 Schedule NR',
        standardDeduction: { single: 2775, married_joint: 5550, married_separate: 2775, head_of_household: 2775 },
        isFlat: true,
        flatRate: 0.0495,
        reciprocalWith: ['IA', 'KY', 'MI', 'WI'],
        notes: 'Flat 4.95% individual income tax rate. Reciprocal agreements with IA, KY, MI, WI.'
    },
    IN: {
        code: 'IN', name: 'Indiana', hasIncomeTax: true,
        formResident: 'Form IT-40', formNonResident: 'Form IT-40PNR',
        standardDeduction: { single: 1000, married_joint: 2000, married_separate: 1000, head_of_household: 1000 },
        isFlat: true, flatRate: 0.0305,
        reciprocalWith: ['KY', 'MI', 'OH', 'PA', 'WI'],
        notes: 'Indiana imposes a flat 3.05% state income tax rate plus county income taxes.'
    },
    IA: {
        code: 'IA', name: 'Iowa', hasIncomeTax: true,
        formResident: 'Form IA 1040', formNonResident: 'Form IA 1040 (Schedule IA 126)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.044, min: 0, max: 6210 },
            { rate: 0.0482, min: 6210, max: 31050 },
            { rate: 0.057, min: 31050, max: Infinity }
        ], 2),
        reciprocalWith: ['IL'],
        notes: 'Iowa progressive brackets (4.4% to 5.7% in 2024; 3.8% flat starting 2025). Reciprocal with IL.'
    },
    KS: {
        code: 'KS', name: 'Kansas', hasIncomeTax: true,
        formResident: 'Form K-40', formNonResident: 'Form K-40 (Schedule S)',
        standardDeduction: { single: 3605, married_joint: 8240, married_separate: 4120, head_of_household: 6180 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.052, min: 0, max: 23000 },
            { rate: 0.0558, min: 23000, max: Infinity }
        ], 2),
        notes: 'Kansas uses two brackets (5.2% and 5.58%) for 2024.'
    },
    KY: {
        code: 'KY', name: 'Kentucky', hasIncomeTax: true,
        formResident: 'Form 740', formNonResident: 'Form 740-NP',
        standardDeduction: { single: 3160, married_joint: 6320, married_separate: 3160, head_of_household: 3160 },
        isFlat: true, flatRate: 0.04,
        reciprocalWith: ['IL', 'IN', 'MI', 'OH', 'VA', 'WV', 'WI'],
        notes: 'Kentucky imposes a flat 4.0% income tax rate.'
    },
    LA: {
        code: 'LA', name: 'Louisiana', hasIncomeTax: true,
        formResident: 'Form IT-540', formNonResident: 'Form IT-540B',
        standardDeduction: { single: 4500, married_joint: 9000, married_separate: 4500, head_of_household: 9000 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0185, min: 0, max: 12500 },
            { rate: 0.035, min: 12500, max: 50000 },
            { rate: 0.0425, min: 50000, max: Infinity }
        ], 2),
        notes: 'Louisiana 2024 brackets (1.85%, 3.5%, 4.25%; transitioning to 3.0% flat in 2025).'
    },
    ME: {
        code: 'ME', name: 'Maine', hasIncomeTax: true,
        formResident: 'Form 1040ME', formNonResident: 'Form 1040ME (Schedule NR)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.058, min: 0, max: 26050 },
            { rate: 0.0675, min: 26050, max: 61600 },
            { rate: 0.0715, min: 61600, max: Infinity }
        ], 2),
        notes: 'Maine progressive rates (5.8%, 6.75%, 7.15%).'
    },
    MD: {
        code: 'MD', name: 'Maryland', hasIncomeTax: true,
        formResident: 'Form 502', formNonResident: 'Form 505',
        standardDeduction: { single: 2550, married_joint: 5150, married_separate: 2550, head_of_household: 5150 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.02, min: 0, max: 1000 },
            { rate: 0.03, min: 1000, max: 2000 },
            { rate: 0.04, min: 2000, max: 3000 },
            { rate: 0.0475, min: 3000, max: 100000 },
            { rate: 0.05, min: 100000, max: 125000 },
            { rate: 0.0525, min: 125000, max: 150000 },
            { rate: 0.055, min: 150000, max: 250000 },
            { rate: 0.0575, min: 250000, max: Infinity }
        ], 1.2),
        reciprocalWith: ['DC', 'PA', 'VA', 'WV'],
        notes: 'Maryland state brackets (2%–5.75%) plus mandatory county local income tax (2.25%–3.20%).'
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
    MI: {
        code: 'MI', name: 'Michigan', hasIncomeTax: true,
        formResident: 'Form MI-1040', formNonResident: 'Form MI-1040 (Schedule NR)',
        standardDeduction: { single: 5600, married_joint: 11200, married_separate: 5600, head_of_household: 5600 },
        isFlat: true, flatRate: 0.0425,
        reciprocalWith: ['IL', 'IN', 'KY', 'MN', 'OH', 'WI'],
        notes: 'Michigan imposes a flat 4.25% income tax rate.'
    },
    MN: {
        code: 'MN', name: 'Minnesota', hasIncomeTax: true,
        formResident: 'Form M1', formNonResident: 'Form M1 (Schedule M1NR)',
        standardDeduction: { single: 14575, married_joint: 29150, married_separate: 14575, head_of_household: 21850 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0535, min: 0, max: 31690 },
            { rate: 0.068, min: 31690, max: 104090 },
            { rate: 0.0785, min: 104090, max: 193240 },
            { rate: 0.0985, min: 193240, max: Infinity }
        ], 1.46),
        reciprocalWith: ['MI', 'ND'],
        notes: 'Minnesota progressive brackets (5.35% to 9.85%).'
    },
    MS: {
        code: 'MS', name: 'Mississippi', hasIncomeTax: true,
        formResident: 'Form 80-105', formNonResident: 'Form 80-205',
        standardDeduction: { single: 2300, married_joint: 4600, married_separate: 2300, head_of_household: 3400 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 10000 },
            { rate: 0.047, min: 10000, max: Infinity }
        ], 1),
        notes: 'Mississippi exempts the first $10,000 of taxable income and taxes excess at 4.7% in 2024.'
    },
    MO: {
        code: 'MO', name: 'Missouri', hasIncomeTax: true,
        formResident: 'Form MO-1040', formNonResident: 'Form MO-1040 (Form MO-NRI)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 1273 },
            { rate: 0.02, min: 1273, max: 2546 },
            { rate: 0.025, min: 2546, max: 3819 },
            { rate: 0.03, min: 3819, max: 5092 },
            { rate: 0.035, min: 5092, max: 6365 },
            { rate: 0.04, min: 6365, max: 7638 },
            { rate: 0.045, min: 7638, max: 8911 },
            { rate: 0.048, min: 8911, max: Infinity }
        ], 1),
        notes: 'Missouri top marginal rate is 4.8% for 2024.'
    },
    MT: {
        code: 'MT', name: 'Montana', hasIncomeTax: true,
        formResident: 'Form 2', formNonResident: 'Form 2 (Nonresident Schedule)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.047, min: 0, max: 20500 },
            { rate: 0.059, min: 20500, max: Infinity }
        ], 2),
        reciprocalWith: ['ND'],
        notes: 'Montana uses two brackets (4.7% and 5.9%) starting from federal taxable income in 2024.'
    },
    NE: {
        code: 'NE', name: 'Nebraska', hasIncomeTax: true,
        formResident: 'Form 1040N', formNonResident: 'Form 1040N (Schedule III)',
        standardDeduction: { single: 8250, married_joint: 16500, married_separate: 8250, head_of_household: 12150 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0246, min: 0, max: 3700 },
            { rate: 0.0351, min: 3700, max: 22170 },
            { rate: 0.0501, min: 22170, max: 35730 },
            { rate: 0.0584, min: 35730, max: Infinity }
        ], 2),
        notes: 'Nebraska progressive brackets (2.46% to 5.84% in 2024).'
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
    NJ: {
        code: 'NJ',
        name: 'New Jersey',
        hasIncomeTax: true,
        formResident: 'Form NJ-1040',
        formNonResident: 'Form NJ-1040NR',
        standardDeduction: {
            single: 1000,
            married_joint: 2000,
            married_separate: 1000,
            head_of_household: 1000
        },
        isFlat: false,
        brackets: {
            single: [
                { rate: 0.014, min: 0, max: 20000 },
                { rate: 0.0175, min: 20000, max: 35000 },
                { rate: 0.035, min: 35000, max: 40000 },
                { rate: 0.05525, min: 40000, max: 75000 },
                { rate: 0.0637, min: 75000, max: 500000 },
                { rate: 0.0897, min: 500000, max: 1000000 },
                { rate: 0.1075, min: 1000000, max: Infinity }
            ],
            married_joint: [
                { rate: 0.014, min: 0, max: 20000 },
                { rate: 0.0175, min: 20000, max: 50000 },
                { rate: 0.0245, min: 50000, max: 70000 },
                { rate: 0.035, min: 70000, max: 80000 },
                { rate: 0.05525, min: 80000, max: 150000 },
                { rate: 0.0637, min: 150000, max: 500000 },
                { rate: 0.0897, min: 500000, max: 1000000 },
                { rate: 0.1075, min: 1000000, max: Infinity }
            ],
            married_separate: [
                { rate: 0.014, min: 0, max: 20000 },
                { rate: 0.0175, min: 20000, max: 35000 },
                { rate: 0.035, min: 35000, max: 40000 },
                { rate: 0.05525, min: 40000, max: 75000 },
                { rate: 0.0637, min: 75000, max: 500000 },
                { rate: 0.0897, min: 500000, max: 1000000 },
                { rate: 0.1075, min: 1000000, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.014, min: 0, max: 20000 },
                { rate: 0.0175, min: 20000, max: 35000 },
                { rate: 0.035, min: 35000, max: 40000 },
                { rate: 0.05525, min: 40000, max: 75000 },
                { rate: 0.0637, min: 75000, max: 500000 },
                { rate: 0.0897, min: 500000, max: 1000000 },
                { rate: 0.1075, min: 1000000, max: Infinity }
            ]
        },
        reciprocalWith: ['PA'],
        notes: 'NJ and PA have a reciprocal agreement: W-2 wages are taxed only in your resident state. Schedule NJ-CO provides credit for other states (such as NY).'
    },
    NM: {
        code: 'NM', name: 'New Mexico', hasIncomeTax: true,
        formResident: 'Form PIT-1', formNonResident: 'Form PIT-1 (Schedule PIT-B)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.017, min: 0, max: 5500 },
            { rate: 0.032, min: 5500, max: 11000 },
            { rate: 0.047, min: 11000, max: 16000 },
            { rate: 0.049, min: 16000, max: 210000 },
            { rate: 0.059, min: 210000, max: Infinity }
        ], 1.5),
        notes: 'New Mexico progressive brackets (1.7% to 5.9%).'
    },
    NY: {
        code: 'NY',
        name: 'New York',
        hasIncomeTax: true,
        formResident: 'Form IT-201',
        formNonResident: 'Form IT-203',
        standardDeduction: {
            single: 8000,
            married_joint: 16050,
            married_separate: 8000,
            head_of_household: 11200
        },
        isFlat: false,
        brackets: {
            single: [
                { rate: 0.04, min: 0, max: 8500 },
                { rate: 0.045, min: 8500, max: 11700 },
                { rate: 0.0525, min: 11700, max: 13900 },
                { rate: 0.055, min: 13900, max: 80650 },
                { rate: 0.06, min: 80650, max: 215400 },
                { rate: 0.0685, min: 215400, max: 1077550 },
                { rate: 0.0965, min: 1077550, max: 5000000 },
                { rate: 0.103, min: 5000000, max: 25000000 },
                { rate: 0.109, min: 25000000, max: Infinity }
            ],
            married_joint: [
                { rate: 0.04, min: 0, max: 17150 },
                { rate: 0.045, min: 17150, max: 23600 },
                { rate: 0.0525, min: 23600, max: 27900 },
                { rate: 0.055, min: 27900, max: 161550 },
                { rate: 0.06, min: 161550, max: 323200 },
                { rate: 0.0685, min: 323200, max: 2155350 },
                { rate: 0.0965, min: 2155350, max: 5000000 },
                { rate: 0.103, min: 5000000, max: 25000000 },
                { rate: 0.109, min: 25000000, max: Infinity }
            ],
            married_separate: [
                { rate: 0.04, min: 0, max: 8500 },
                { rate: 0.045, min: 8500, max: 11700 },
                { rate: 0.0525, min: 11700, max: 13900 },
                { rate: 0.055, min: 13900, max: 80650 },
                { rate: 0.06, min: 80650, max: 215400 },
                { rate: 0.0685, min: 215400, max: 1077550 },
                { rate: 0.0965, min: 1077550, max: 5000000 },
                { rate: 0.103, min: 5000000, max: 25000000 },
                { rate: 0.109, min: 25000000, max: Infinity }
            ],
            head_of_household: [
                { rate: 0.04, min: 0, max: 12800 },
                { rate: 0.045, min: 12800, max: 17650 },
                { rate: 0.0525, min: 17650, max: 20900 },
                { rate: 0.055, min: 20900, max: 107650 },
                { rate: 0.06, min: 107650, max: 269300 },
                { rate: 0.0685, min: 269300, max: 1616450 },
                { rate: 0.0965, min: 1616450, max: 5000000 },
                { rate: 0.103, min: 5000000, max: 25000000 },
                { rate: 0.109, min: 25000000, max: Infinity }
            ]
        },
        notes: 'New York Form IT-201 includes NY State tax (4%–10.9%), Form IT-196 NY Itemized Deductions, NYC Municipal Resident Tax (3.078%–3.876%), and Form IT-112-R Resident Credit.'
    },
    NC: {
        code: 'NC', name: 'North Carolina', hasIncomeTax: true,
        formResident: 'Form D-400', formNonResident: 'Form D-400 (Schedule PN)',
        standardDeduction: { single: 12750, married_joint: 25500, married_separate: 12750, head_of_household: 19125 },
        isFlat: true, flatRate: 0.045,
        notes: 'North Carolina imposes a flat 4.5% personal income tax rate for 2024 (4.25% in 2025).'
    },
    ND: {
        code: 'ND', name: 'North Dakota', hasIncomeTax: true,
        formResident: 'Form ND-1', formNonResident: 'Form ND-1 (Schedule ND-1NR)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 44725 },
            { rate: 0.0195, min: 44725, max: 225975 },
            { rate: 0.025, min: 225975, max: Infinity }
        ], 1.67),
        reciprocalWith: ['MN', 'MT'],
        notes: 'North Dakota exempts the first $44,725 of single taxable income and caps rates at 2.5%.'
    },
    OH: {
        code: 'OH', name: 'Ohio', hasIncomeTax: true,
        formResident: 'Form IT 1040', formNonResident: 'Form IT 1040 (Schedule IT NRC)',
        standardDeduction: { single: 2400, married_joint: 4800, married_separate: 2400, head_of_household: 2400 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 26050 },
            { rate: 0.0275, min: 26050, max: 100000 },
            { rate: 0.035, min: 100000, max: Infinity }
        ], 1),
        reciprocalWith: ['IN', 'KY', 'MI', 'PA', 'WV'],
        notes: 'Ohio exempts the first $26,050 of income and has two brackets (2.75% and 3.5%).'
    },
    OK: {
        code: 'OK', name: 'Oklahoma', hasIncomeTax: true,
        formResident: 'Form 511', formNonResident: 'Form 511NR',
        standardDeduction: { single: 6350, married_joint: 12700, married_separate: 6350, head_of_household: 9350 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0025, min: 0, max: 1000 },
            { rate: 0.0075, min: 1000, max: 2500 },
            { rate: 0.0175, min: 2500, max: 3750 },
            { rate: 0.0275, min: 3750, max: 4900 },
            { rate: 0.0375, min: 4900, max: 7200 },
            { rate: 0.0475, min: 7200, max: Infinity }
        ], 2),
        notes: 'Oklahoma progressive brackets (0.25% to 4.75%).'
    },
    OR: {
        code: 'OR', name: 'Oregon', hasIncomeTax: true,
        formResident: 'Form OR-40', formNonResident: 'Form OR-40-N',
        standardDeduction: { single: 2745, married_joint: 5495, married_separate: 2745, head_of_household: 4420 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0475, min: 0, max: 4300 },
            { rate: 0.0675, min: 4300, max: 10750 },
            { rate: 0.0875, min: 10750, max: 125000 },
            { rate: 0.099, min: 125000, max: Infinity }
        ], 2),
        notes: 'Oregon progressive brackets (4.75% to 9.9%).'
    },
    // PA: figured by src/state-rules/pa.ts (WP-S0). Not in this legacy table.
    RI: {
        code: 'RI', name: 'Rhode Island', hasIncomeTax: true,
        formResident: 'Form RI-1040', formNonResident: 'Form RI-1040NR',
        standardDeduction: { single: 10550, married_joint: 21150, married_separate: 10575, head_of_household: 15850 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0375, min: 0, max: 77450 },
            { rate: 0.0475, min: 77450, max: 176050 },
            { rate: 0.0599, min: 176050, max: Infinity }
        ], 1),
        notes: 'Rhode Island progressive brackets (3.75%, 4.75%, 5.99%).'
    },
    SC: {
        code: 'SC', name: 'South Carolina', hasIncomeTax: true,
        formResident: 'Form SC1040', formNonResident: 'Form SC1040 (Schedule NR)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.00, min: 0, max: 3460 },
            { rate: 0.03, min: 3460, max: 17330 },
            { rate: 0.062, min: 17330, max: Infinity }
        ], 1),
        notes: 'South Carolina top marginal rate is 6.2% for 2024.'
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
    UT: {
        code: 'UT', name: 'Utah', hasIncomeTax: true,
        formResident: 'Form TC-40', formNonResident: 'Form TC-40 (TC-40B)',
        standardDeduction: { single: 14600, married_joint: 29200, married_separate: 14600, head_of_household: 21900 },
        isFlat: true, flatRate: 0.0455,
        notes: 'Utah imposes a flat 4.55% personal income tax rate.'
    },
    VT: {
        code: 'VT', name: 'Vermont', hasIncomeTax: true,
        formResident: 'Form IN-111', formNonResident: 'Form IN-111 (Schedule IN-113)',
        standardDeduction: { single: 7000, married_joint: 14050, married_separate: 7000, head_of_household: 10550 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0335, min: 0, max: 45400 },
            { rate: 0.066, min: 45400, max: 110050 },
            { rate: 0.076, min: 110050, max: 229550 },
            { rate: 0.0875, min: 229550, max: Infinity }
        ], 1.67),
        notes: 'Vermont progressive brackets (3.35% to 8.75%).'
    },
    VA: {
        code: 'VA', name: 'Virginia', hasIncomeTax: true,
        formResident: 'Form 760', formNonResident: 'Form 763',
        standardDeduction: { single: 8500, married_joint: 17000, married_separate: 8500, head_of_household: 8500 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.02, min: 0, max: 3000 },
            { rate: 0.03, min: 3000, max: 5000 },
            { rate: 0.05, min: 5000, max: 17000 },
            { rate: 0.0575, min: 17000, max: Infinity }
        ], 1),
        reciprocalWith: ['DC', 'KY', 'MD', 'PA', 'WV'],
        notes: 'Virginia progressive brackets up to 5.75% over $17,000. Reciprocal with DC, KY, MD, PA, WV.'
    },
    WA: {
        code: 'WA', name: 'Washington', hasIncomeTax: false,
        formResident: 'No State Wage Return Required', formNonResident: 'No State Return Required',
        standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 },
        isFlat: true, flatRate: 0,
        notes: 'Washington has no state wage income tax (imposes a 7% excise tax on long-term capital gains over $270,000).'
    },
    WV: {
        code: 'WV', name: 'West Virginia', hasIncomeTax: true,
        formResident: 'Form IT-140', formNonResident: 'Form IT-140 (ScheduleNR)',
        standardDeduction: { single: 2000, married_joint: 4000, married_separate: 2000, head_of_household: 2000 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.0236, min: 0, max: 10000 },
            { rate: 0.0315, min: 10000, max: 25000 },
            { rate: 0.0354, min: 25000, max: 40000 },
            { rate: 0.0472, min: 40000, max: 60000 },
            { rate: 0.0512, min: 60000, max: Infinity }
        ], 1),
        reciprocalWith: ['KY', 'MD', 'OH', 'PA', 'VA'],
        notes: 'West Virginia progressive brackets (2.36% to 5.12%). Reciprocal with KY, MD, OH, PA, VA.'
    },
    WI: {
        code: 'WI', name: 'Wisconsin', hasIncomeTax: true,
        formResident: 'Form 1', formNonResident: 'Form 1NPR',
        standardDeduction: { single: 13230, married_joint: 24490, married_separate: 11640, head_of_household: 17090 },
        isFlat: false,
        brackets: makeBrackets([
            { rate: 0.035, min: 0, max: 14320 },
            { rate: 0.044, min: 14320, max: 28640 },
            { rate: 0.053, min: 28640, max: 315310 },
            { rate: 0.0765, min: 315310, max: Infinity }
        ], 1.33),
        reciprocalWith: ['IL', 'IN', 'KY', 'MI'],
        notes: 'Wisconsin progressive brackets (3.5% to 7.65%). Reciprocal with IL, IN, KY, MI.'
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
        // from it (the module path runs first everywhere).
        return { code: mod.code, name: mod.name, hasIncomeTax: true, formResident: mod.forms.resident, formNonResident: mod.forms.nonresident,
            standardDeduction: { single: 0, married_joint: 0, married_separate: 0, head_of_household: 0 }, isFlat: true, flatRate: 0, reciprocalWith: mod.reciprocalWith };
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
export function formatCurrency(num) {
    if (num === null || num === undefined || isNaN(num))
        return "$0";
    const roundedCents = Math.round(num * 100) / 100;
    const hasCents = Math.abs(roundedCents - Math.round(roundedCents)) > 0.001;
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: hasCents ? 2 : 0,
        maximumFractionDigits: hasCents ? 2 : 0
    }).format(roundedCents);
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
    const tax = (x) => taxFromTableOrWorksheet(x, i.brackets);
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
                    L[35] = min(L[9], i.scheduleDLine19);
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
export function calculateTaxes(state) {
    let opts = {};
    let result = computeReturn(state, opts);
    if (result.dependentsCalc.usesFilerAgi) {
        opts = { filerAgi: result.agiCalc.result };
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
    const capitalGainDistributions = Math.round(divForms.reduce((t, d) => t + d.capitalGainDistributions, 0) * 100) / 100;
    // Form 8949 and Schedule D (src/income-docs.ts): each 1099-B / 1099-DA sale in its box, the carryovers on lines 6 and
    // 14, the 28% Rate Gain and Unrecaptured Section 1250 Gain Worksheets for lines 18 and 19.
    const scheduleD = computeScheduleD({
        year,
        sales: state.otherIncome?.capitalSales || [],
        legacy: state.otherIncome?.capitalGains,
        capitalGainDistributions,
        distributionUnrecaptured1250: divForms.reduce((t, d) => t + d.unrecaptured1250, 0),
        distributionCollectibles: divForms.reduce((t, d) => t + d.collectibles, 0),
    });
    const stGain = scheduleD.lines['7']; // Schedule D line 7 (carryover included)
    const ltGain = scheduleD.lines['15']; // Schedule D line 15
    const collectiblesGain = scheduleD.lines['18'];
    const unrecaptured1250Gain = scheduleD.lines['19'];
    const netGainLoss = scheduleD.lines['16'];
    const maxLoss = effectiveStatus === 'married_separate' ? -1500 : -3000;
    const allowableCapitalNet = netGainLoss < 0 ? Math.max(maxLoss, netGainLoss) : netGainLoss;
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
    const alimonyReceived = Math.max(0, Number(state.otherIncome?.alimonyReceived) || 0);
    const feieLimit = rules.foreignEarnedIncomeExclusion;
    const foreignEarnedExclusion = Math.min(feieLimit, Math.max(0, Number(state.otherIncome?.foreignEarnedIncomeExclusion) || 0));
    const unreportedTips = Math.max(0, Number(state.otherIncome?.unreportedTips) || 0);
    const extraSources = state.otherIncome?.sources || [];
    let nonSsaExtraSourcesTotal = 0;
    let qualifiedDividendsTotal = 0;
    let net1099InterestTotal = 0;
    let taxExemptInterestTotal = 0;
    let total1099Dividends = 0;
    let netScheduleCProfit = 0;
    let k1IncomeTotal = 0;
    let ssaGrossTotal = 0;
    let gamblingWinningsTotal = 0;
    let retirement1099RTotal = 0;
    let earlyDist1099RTotal = 0;
    let extra1099WithheldTotal = 0;
    // Where each source goes on the return (Schedule 1 lines 3, 6, 7 and 8z).
    let scheduleFProfit = 0;
    let unemployment1099G = 0;
    let otherSourcesIncome = 0;
    // 1099-INT box 2 (Schedule 1 line 18), box 6 / 1099-DIV box 7 (foreign tax), box 9 / 1099-DIV box 13 (Form 6251 2g).
    let form1099EarlyWithdrawalPenalty = 0;
    let form1099ForeignTax = 0;
    let privateActivityBondInterest = 0;
    let section199aDividendsTotal = 0;
    // Schedule K-1: passive income or loss (EIC investment income) and box 14 code A self-employment earnings.
    let k1PassiveNet = 0;
    let k1SeEarnings = 0;
    // Form 1099-R (src/income-docs.ts): each form's line (IRA 4a/4b or pension 5a/5b), taxable amount and 10% tax.
    const retirementDistributions = [];
    const qcdUsed = { taxpayer: 0, spouse: 0 };
    // Whose document each item is. Only a joint return has two people; on any other return everything is the taxpayer's.
    const ownerOf = (x) => (isJointReturn && x.owner === 'spouse' ? 'spouse' : 'taxpayer');
    // W-2 boxes 7, 10, 12, 13 and 14 (src/income-docs.ts). Statutory employee wages (box 13) leave line 1a for Schedule C
    // line 1; they are not self-employment income.
    const w2Summary = summarizeW2s(w2List, ownerOf);
    const statutoryWagesTotal = Math.round((w2Summary.statutoryWages.taxpayer + w2Summary.statutoryWages.spouse) * 100) / 100;
    const seProfitBy = { taxpayer: 0, spouse: 0 };
    let remainingSchedCExpenses = scheduleCExpenses;
    // Schedule C businesses (src/income-docs.ts). A 1099-NEC or 1099-K linked to one is that business's line 1 income;
    // forms not linked to a business keep the older rule: the one Business Expenses amount is taken from them in entry
    // order and no form goes below zero.
    const businesses = state.otherIncome?.scheduleCBusinesses || [];
    const businessIds = new Set(businesses.map(b => Number(b.id)));
    const linkedReceipts = new Map();
    // Net of each 1099-NEC / 1099-K not linked to a business, after the pooled expenses (Schedule 1-A tips limit).
    const unlinkedFormNet = new Map();
    // 1099-NEC box 3: excess golden parachute payments; the 20% excise tax goes on Schedule 2 (line 17k; 13k in 2026).
    let necGoldenParachute = 0;
    // Form 1099-G box 2, and recoveries of other itemized deductions (Form 1098 box 4 refunds of interest are added later).
    let stateRefundsReceived = 0;
    // Form 1098 box 4: refunds of mortgage interest deducted in an earlier year.
    const form1098 = form1098Totals(state.itemizedDeductions?.form1098s);
    const otherRecoveryAmounts = form1098.refunds;
    extraSources.forEach(s => {
        let amt = Number(s.amount) || 0;
        extra1099WithheldTotal += Math.max(0, Number(s.federalTaxWithheld) || 0);
        if (s.type === '1099-NEC')
            necGoldenParachute += Math.max(0, Number(s.goldenParachutePayments) || 0);
        const linkedTo = s.businessId === undefined || s.businessId === '' ? NaN : Number(s.businessId);
        if ((s.type === '1099-NEC' || s.type === '1099-K') && businessIds.has(linkedTo)) {
            linkedReceipts.set(linkedTo, (linkedReceipts.get(linkedTo) || 0) + amt);
        }
        else if (s.type === '1099-NEC' || s.type === '1099-K' || s.type === 'Schedule F') {
            const expUsed = Math.min(Math.max(0, amt), remainingSchedCExpenses);
            remainingSchedCExpenses -= expUsed;
            amt = Math.max(0, amt - expUsed);
            if (s.type !== 'Schedule F')
                unlinkedFormNet.set(s.id, amt);
            netScheduleCProfit += amt;
            if (s.type === 'Schedule F')
                scheduleFProfit += amt;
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
            taxExemptInterestTotal += d.exemptInterest;
            privateActivityBondInterest += d.privateActivityBond;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === 'Schedule K-1') {
            k1IncomeTotal += amt;
            if (s.k1Passive)
                k1PassiveNet += amt;
            // Form 1065 K-1 box 14 code A goes on Schedule SE line 2 (Schedule SE instructions) for the K-1's owner.
            const seEarnings = Number(s.partnershipSeEarnings) || 0;
            k1SeEarnings += seEarnings;
            seProfitBy[ownerOf(s)] += seEarnings;
            nonSsaExtraSourcesTotal += amt;
        }
        else if (s.type === '1099-R') {
            const who = ownerOf(s);
            const ownerInfo = who === 'spouse' ? state.spouse : state.taxpayer;
            const ownerAge = ownerInfo?.dateOfBirth ? ageAtEndOfYear(ownerInfo.dateOfBirth, year) : null;
            // A QCD can be made only at age 70 1/2 or older: with a birth date, no QCD before the year the person turns 70.
            const qcdRoom = ownerAge !== null && ownerAge < 70 ? 0 : QCD_LIMIT[year] - qcdUsed[who];
            const r = retirementFromForm(s, year, who, qcdRoom);
            qcdUsed[who] += r.qcd;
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
                stateRefundsReceived += Math.max(0, Number(s.stateRefund) || 0);
            }
            else
                otherSourcesIncome += amt;
            nonSsaExtraSourcesTotal += amt;
        }
    });
    // Schedule 1 line 1 and the line 8z part of other recoveries: the State and Local Income Tax Refund Worksheet and Pub.
    // 525 Worksheet 2 on last year's Schedule A figures (src/income-docs.ts).
    const recoveries = itemizedRecoveries(year, stateRefundsReceived, Math.max(0, Number(state.otherIncome?.otherItemizedRecoveries) || 0) + otherRecoveryAmounts, state.otherIncome?.priorYearDeductions);
    nonSsaExtraSourcesTotal += recoveries.scheduleLine1 + recoveries.scheduleLine8z;
    // Each Schedule C: net profit or loss to Schedule 1 line 3 and, except for a statutory employee, to the owner's
    // Schedule SE. A statutory employee business takes the owner's statutory W-2 wages as its line 1 (once per person);
    // those wages are already in the wage total, so only the difference is added.
    const statutoryInBusiness = { taxpayer: false, spouse: false };
    let statutoryScheduleCAdjustment = 0;
    const scheduleC = businesses.map(b => {
        const owner = isJointReturn && b.owner === 'spouse' ? 'spouse' : 'taxpayer';
        const wages = b.statutoryEmployee && !statutoryInBusiness[owner] ? w2Summary.statutoryWages[owner] : 0;
        if (b.statutoryEmployee)
            statutoryInBusiness[owner] = true;
        const c = computeScheduleC(b, year, owner, linkedReceipts.get(Number(b.id)) || 0, wages);
        if (c.statutoryEmployee) {
            statutoryScheduleCAdjustment += c.netProfit - wages;
            nonSsaExtraSourcesTotal += c.netProfit - wages;
        }
        else {
            netScheduleCProfit += c.netProfit;
            seProfitBy[owner] += c.netProfit;
            nonSsaExtraSourcesTotal += c.netProfit;
        }
        return c;
    });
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
    // Form 4137 (Schedule 2 line 5), lines 6-13. The one unreported-tips amount (Form 1040 line 1c, Form 4137 line 4) has no
    // owner, so it is the taxpayer's; line 5 (tips under $20 in a month) has no input, so line 6 = line 4. Line 8 is the
    // taxpayer's W-2 boxes 3 and 7; line 10 the smaller of line 6 or the wage base left (line 9).
    const form4137 = {};
    if (unreportedTips > 0) {
        form4137['6'] = unreportedTips;
        form4137['7'] = rules.ssWageLimit;
        form4137['8'] = r2(seLine8aBy.taxpayer);
        form4137['9'] = r2(Math.max(0, form4137['7'] - form4137['8']));
        form4137['10'] = Math.min(form4137['6'], form4137['9']);
        form4137['11'] = r2(form4137['10'] * 0.062);
        form4137['12'] = r2(form4137['6'] * 0.0145);
        form4137['13'] = r2(form4137['11'] + form4137['12']);
    }
    const unreportedTipsFicaTax = form4137['13'] || 0;
    // Schedule SE, one for each person with self-employment income (2024, 2025 and 2026 forms; lines 1a and 2 are Schedule
    // F, Schedule C and Schedule K-1 box 14 code A, combined on line 3 with losses). Line 4a is 92.35% of line 3 when it is
    // more than zero; line 4c below $400 means no self-employment tax. Line 8d is W-2 boxes 3 and 7 plus Form 4137 line
    // 10. Lines 1b (CRP payments), 4b (optional methods), 5a (church employee income) and 8c (Form 8919) have no inputs.
    let selfEmploymentTax = 0;
    let halfSelfEmploymentTaxDeduction = 0;
    let seTaxableEarnings = 0;
    let seSSPortion = 0;
    let seMedPortion = 0;
    const seTaxBy = { taxpayer: 0, spouse: 0 };
    const scheduleSE = {};
    ['taxpayer', 'spouse'].forEach(who => {
        const line3 = r2(seProfitBy[who]);
        if (line3 === 0)
            return;
        const L = { '3': line3 };
        L['4a'] = line3 > 0 ? r2(line3 * 0.9235) : line3;
        L['4c'] = L['4a'];
        scheduleSE[who] = L;
        if (L['4c'] < 400)
            return;
        L['6'] = L['4c'];
        L['7'] = rules.ssWageLimit;
        L['8a'] = r2(seLine8aBy[who]);
        L['8b'] = who === 'taxpayer' ? (form4137['10'] || 0) : 0;
        L['8d'] = r2(L['8a'] + L['8b']);
        L['9'] = r2(Math.max(0, L['7'] - L['8d']));
        L['10'] = Math.round(Math.min(L['6'], L['9']) * 0.124 * 100) / 100;
        L['11'] = Math.round(L['6'] * 0.029 * 100) / 100;
        L['12'] = r2(L['10'] + L['11']);
        L['13'] = r2(L['12'] * 0.5);
        seTaxableEarnings += L['6'];
        seSSPortion += L['10'];
        seMedPortion += L['11'];
        seTaxBy[who] = L['12'];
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
    const careActual = (who) => personWages(who, w => w.box1)
        + (who === 'taxpayer' ? unreportedTips - foreignEarnedExclusion : 0) + w2Summary.combatPay[who] + seProfitBy[who] - seTaxBy[who] / 2;
    const careMonthsOf = (who) => {
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        const entered = Math.max(0, Math.min(12, Math.floor(Number(info.monthsStudentOrDisabled) || 0)));
        return entered > 0 ? entered : (info.incapableOfSelfCare ? 12 : 0);
    };
    const deemedPerMonth = careQualifying >= 2 ? 500 : 250;
    const monthsYou = careMonthsOf('taxpayer');
    const monthsSpouse = isJointReturn ? careMonthsOf('spouse') : 0;
    const overlapMonths = isJointReturn ? Math.max(0, monthsYou + monthsSpouse - 12) : 0;
    const deemedPair = (mYou, mSpouse) => Math.min(Math.max(careActual('taxpayer'), deemedPerMonth * mYou), isJointReturn ? Math.max(careActual('spouse'), deemedPerMonth * mSpouse) : Infinity);
    const careMonths = deemedPair(monthsYou - overlapMonths, monthsSpouse) > deemedPair(monthsYou, monthsSpouse - overlapMonths)
        ? { taxpayer: monthsYou - overlapMonths, spouse: monthsSpouse }
        : { taxpayer: monthsYou, spouse: monthsSpouse - overlapMonths };
    const careEarned = (who, extra) => r2(Math.max(careActual(who) + extra, deemedPerMonth * careMonths[who]));
    // Married filing separately: treated as unmarried for Form 2441 if you lived apart the last 6 months, your home was the
    // qualifying person's main home for over half the year and you paid over half the cost of keeping it up. Otherwise
    // line 19 is the spouse's earned income and the line 21 exclusion is halved (IRC 129(a)(2)).
    const careTreatedUnmarried = effectiveStatus === 'married_separate' && !!state.household?.livedApartFromSpouseLast6Months
        && !!paidOverHalfHomeCost(state.household) && careQualifying > 0;
    const mfsNotUnmarried = effectiveStatus === 'married_separate' && !careTreatedUnmarried;
    const form2441PartIII = dcBenefitsTotal > 0
        ? computeForm2441PartIII({
            year,
            benefits: dcBenefitsTotal,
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
    // instead of line 1a) plus Form 1040 line 1e.
    const wageIncome = Math.round((totalW2Wages + taxableDependentCareBenefits) * 100) / 100;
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
            age55: (ageAtEndOfYear(info.dateOfBirth, year) ?? 0) >= 55,
            married: filingStatus === 'married_joint' || filingStatus === 'married_separate',
            dependent: !!info.canBeClaimedAsDependent,
            employerW2: w2Summary.employerHsa[who],
            defaultFamilyShare: bothFamilyHsa ? 0.5 : 1,
        }));
    });
    const hsaDeduction = Math.round(hsaForms.reduce((t, f) => t + f.deduction, 0) * 100) / 100;
    const maxEducator = (isJointReturn ? 2 : 1) * rules.educatorExpenseMax;
    const educatorExpenses = Math.min(maxEducator, Math.max(0, Number(state.adjustments?.educatorExpenses) || 0));
    // Schedule 1 line 16 (src/adjustments.ts): each self-employed plan with Pub. 560's limits, from the owner's net
    // profit and line 15 deduction. A return saved before the plan rows holds one typed amount, kept as the taxpayer's.
    const sePlanRows = state.adjustments?.seRetirementPlans;
    const seRetirementPlans = (sePlanRows || []).filter(p => isJointReturn || ownerOf(p) === 'taxpayer').map(p => {
        const who = ownerOf(p);
        const info = (who === 'spouse' ? state.spouse : state.taxpayer) || {};
        const w2Deferrals = w2List.filter(w => ownerOf(w) === who).reduce((t, w) => t + w2Box12Entries(w).filter(e => ['D', 'E', 'F', 'S', 'AA', 'BB'].includes(e.code)).reduce((a, e) => a + e.amount, 0), 0);
        return computeSeRetirementPlan(year, p, who, {
            netProfit: seProfitBy[who],
            halfSeTax: seTaxBy[who] / 2,
            age: ageAtEndOfYear(info.dateOfBirth, year),
            w2ElectiveDeferrals: w2Deferrals,
        });
    });
    const seRetirementBy = { taxpayer: 0, spouse: 0 };
    if (sePlanRows)
        seRetirementPlans.forEach(p => { seRetirementBy[p.owner] += p.deduction; });
    else
        seRetirementBy.taxpayer = Math.max(0, Number(state.adjustments?.seRetirement) || 0);
    const seRetirement = Math.round((seRetirementBy.taxpayer + seRetirementBy.spouse) * 100) / 100;
    const seHealthInsurance = Math.max(0, Number(state.adjustments?.seHealthInsurance) || 0);
    const alimonyPaid = Math.max(0, Number(state.adjustments?.alimonyPaid) || 0);
    const militaryMoving = Math.max(0, Number(state.adjustments?.militaryMoving) || 0);
    // Schedule 1 line 18: the typed amount plus box 2 of every Form 1099-INT.
    const earlyWithdrawalPenalty = Math.round((Math.max(0, Number(state.adjustments?.earlyWithdrawalPenalty) || 0) + form1099EarlyWithdrawalPenalty) * 100) / 100;
    const juryDutyPay = Math.max(0, Number(state.adjustments?.juryDutyPay) || 0);
    // Schedule 1 lines 11-19a, 23 and 25: every adjustment except the IRA deduction (line 20) and student loan interest
    // (line 21), whose modified AGI limits are figured from total income less these.
    const adjustmentsBeforeIra = Math.round((hsaDeduction + educatorExpenses + seRetirement + seHealthInsurance + alimonyPaid + militaryMoving + earlyWithdrawalPenalty + juryDutyPay + halfSelfEmploymentTaxDeduction) * 100) / 100;
    // Schedule E Rental Real Estate (Schedule 1, Line 5 & Form 8582 Passive Activity Loss Rules)
    const rentalGross = Math.max(0, Number(state.otherIncome?.scheduleERental?.grossRents) || 0);
    const rentalExpenses = Math.max(0, Number(state.otherIncome?.scheduleERental?.expenses) || 0);
    const rentalDepreciation = Math.max(0, Number(state.otherIncome?.scheduleERental?.depreciation) || 0);
    const rentalPropertyState = (state.otherIncome?.scheduleERental?.propertyState || '').toUpperCase().trim();
    const hasScheduleEInput = rentalGross > 0 || rentalExpenses > 0 || rentalDepreciation > 0;
    const rentalNetBeforePal = rentalGross - rentalExpenses - rentalDepreciation;
    // Form 8582 line 6 modified AGI for the $25,000 special allowance phase-out ($100k-$150k): the AGI items without the
    // passive loss, taxable social security, the IRA deduction, the deductible part of self-employment tax and the
    // student loan interest deduction (Instructions for Form 8582 (2025), line 6).
    const magiBeforeRental = Math.max(0, wageIncome + interestIncome + nonSsaExtraSourcesTotal + allowableCapitalNet - (adjustmentsBeforeIra - halfSelfEmploymentTaxDeduction));
    let allowableRentalNet = rentalNetBeforePal;
    let disallowedPassiveLoss = 0;
    if (rentalNetBeforePal < 0) {
        const maxPalAllowance = effectiveStatus === 'married_separate' ? 12500 : 25000;
        const palPhaseoutStart = effectiveStatus === 'married_separate' ? 50000 : 100000;
        const palReduction = Math.max(0, (magiBeforeRental - palPhaseoutStart) * 0.5);
        const allowedLossCap = Math.max(0, maxPalAllowance - palReduction);
        allowableRentalNet = -Math.min(Math.abs(rentalNetBeforePal), allowedLossCap);
        disallowedPassiveLoss = Math.abs(rentalNetBeforePal) - Math.abs(allowableRentalNet);
    }
    // Social Security Benefits Worksheet (Form 1040 lines 6a and 6b; Pub. 915 Worksheets 1, 2 and 4 for the exclusions and
    // the lump-sum election; src/income-docs.ts). Line 3 is every other income line; line 6 is all the Schedule 1
    // adjustments except student loan interest (line 21). The 1040 worksheet's line 8 base is $25,000 for a separate filer
    // who lived apart from the spouse all year, and 85% of line 7 for one who did not.
    const ssBase = jointOnlyStatus === 'married_joint'
        ? 'joint'
        : (effectiveStatus === 'married_separate' && !state.household?.livedApartFromSpouseAllYear ? 'mfs_lived_together' : 'other');
    const incomeBesidesBenefits = wageIncome + interestIncome + nonSsaExtraSourcesTotal + allowableCapitalNet + allowableRentalNet + alimonyReceived + unreportedTips - foreignEarnedExclusion;
    const ssInputs = { netBenefits: ssaGrossTotal, otherIncome: incomeBesidesBenefits, taxExemptInterest: taxExemptInterestTotal, exclusions: foreignEarnedExclusion, base: ssBase };
    // Schedule 1 line 20, the IRA deduction (src/adjustments.ts). Modified AGI is Pub. 590-A Worksheet 1-1: AGI without
    // the IRA and student loan interest deductions, plus the Form 2555 exclusion. With social security benefits the
    // taxable benefits in it are Appendix B Worksheet 1 line 17 (the benefits worksheet figured without the IRA
    // deduction and student loan interest); Appendix B Worksheet 3 is then the regular benefits worksheet below, with the
    // IRA deduction among the adjustments.
    const ssForIraMagi = ssaGrossTotal > 0 ? socialSecurityWorksheet({ ...ssInputs, adjustments: adjustmentsBeforeIra, lumpSums: [] }).taxable : 0;
    // Worksheet 1-1 line 6 adds back employer-provided adoption benefits excluded on Form 8839; the engine leaves every
    // W-2 box 12 code T amount out of income, so all of it is added back.
    const iraModifiedAgi = Math.round((incomeBesidesBenefits + ssForIraMagi - adjustmentsBeforeIra + foreignEarnedExclusion + w2Summary.adoptionBenefits) * 100) / 100;
    const iraFacts = iraPersonFacts(state, year, isJointReturn, w2List, ownerOf, w2Summary, seProfitBy, seTaxBy, seRetirementBy, alimonyReceived + unreportedTips);
    const iraCategory = isJointReturn ? 'joint'
        : filingStatus === 'qualifying_surviving_spouse' ? 'qss'
            : (filingStatus === 'married_separate' && !state.household?.livedApartFromSpouseAllYear ? 'separate' : 'single');
    const iraCalc = computeIraDeduction(year, iraCategory, iraModifiedAgi, iraFacts, !!state.spouse?.coveredByRetirementPlan);
    const iraDeduction = iraCalc.deduction;
    const socialSecurity = socialSecurityWorksheet({
        ...ssInputs,
        adjustments: adjustmentsBeforeIra + iraDeduction,
        lumpSums: state.otherIncome?.socialSecurityLumpSums || [],
    });
    const taxableSocialSecurity = socialSecurity.taxable;
    // Schedule 1 line 21 (src/adjustments.ts): worksheet line 4 is Form 1040 line 9 less Schedule 1 lines 11-20, 23 and
    // 25, plus the Form 2555 exclusion (Pub. 970 Worksheet 4-1 line 5).
    const studentLoanMagi = Math.round((incomeBesidesBenefits + taxableSocialSecurity - adjustmentsBeforeIra - iraDeduction + foreignEarnedExclusion) * 100) / 100;
    const studentLoanCalc = computeStudentLoanInterest(year, Number(state.adjustments?.studentLoan) || 0, studentLoanMagi, isJointReturn, filingStatus === 'married_separate', !!state.taxpayer?.canBeClaimedAsDependent || (isJointReturn && !!state.spouse?.canBeClaimedAsDependent));
    const studentLoanInterest = studentLoanCalc.deduction;
    const totalAdjustments = Math.round((adjustmentsBeforeIra + iraDeduction + studentLoanInterest) * 100) / 100;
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
        pluggedFormula: hasScheduleEInput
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
        '4': 0,
        '5': r2(allowableRentalNet + k1IncomeTotal),
        '6': r2(scheduleFProfit),
        '7': r2(unemployment1099G),
        '8b': r2(gamblingWinningsTotal),
        '8d': r2(-foreignEarnedExclusion),
        '8z': r2(otherSourcesIncome + recoveries.scheduleLine8z),
    };
    schedule1Lines['9'] = r2(schedule1Lines['8b'] + schedule1Lines['8d'] + schedule1Lines['8z']);
    schedule1Lines['10'] = r2(schedule1Lines['1'] + schedule1Lines['2a'] + schedule1Lines['3'] + schedule1Lines['4'] + schedule1Lines['5'] + schedule1Lines['6'] + schedule1Lines['7'] + schedule1Lines['9']);
    const incomeLines = {
        '1a': w2Summary.line1a,
        '1b': 0,
        '1c': unreportedTips,
        '1d': 0,
        '1e': taxableDependentCareBenefits,
        '1f': 0,
        '1g': 0,
        '1h': 0,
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
    const scheduleB = buildScheduleB(extraSources, interestIncome, dividendFromForm);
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
    extraSources.forEach(s => {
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
                amt = retirementDistributions.find(r => r.id === s.id)?.taxable ?? amt;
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
    // without one keep the typed count, capped at 2 boxes, or 4 where the spouse's boxes are allowed.
    const tpInfo = state.taxpayer || {};
    const spInfo = state.spouse || {};
    const spouseBoxesAllowed = isJointReturn
        || (effectiveStatus === 'married_separate' && !!state.household?.spouseNoIncomeNotFiling && !spInfo.canBeClaimedAsDependent);
    const boxesFor = (p) => ((ageAtEndOfYear(p.dateOfBirth, year) ?? 0) >= 65 ? 1 : 0) + (p.blind ? 1 : 0);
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
    // tips, Schedule C and F profit, less half the self-employment tax. (Lines 8r, 8t and 8u have no inputs.)
    const claimableFiler = !!tpInfo.canBeClaimedAsDependent || (isJointReturn && !!spInfo.canBeClaimedAsDependent);
    const dependentEarnedIncome = Math.round((wageIncome + unreportedTips + netScheduleCProfit - halfSelfEmploymentTaxDeduction) * 100) / 100;
    // Line 12b: married filing separately and the spouse itemizes. "Your standard deduction is zero, even if you were
    // born before January 2, 1961, or were blind" (2025 instructions, Exception 2).
    const spouseItemizesSeparately = effectiveStatus === 'married_separate' && !!state.household?.spouseItemizes;
    let standardDeductionRule = 'regular';
    let basicStandardDeduction = regularBasicStandardDeduction;
    if (spouseItemizesSeparately) {
        standardDeductionRule = 'spouse_itemizes';
        basicStandardDeduction = 0;
    }
    else if (claimableFiler) {
        standardDeductionRule = 'dependent';
        const dependentLine2 = Math.max(rules.dependentStandardDeduction.minimum, dependentEarnedIncome + rules.dependentStandardDeduction.earnedIncomeAddOn);
        basicStandardDeduction = Math.min(dependentLine2, regularBasicStandardDeduction);
    }
    const standardDeductionBase = spouseItemizesSeparately ? 0 : Math.round((basicStandardDeduction + additionalStandardDeduction) * 100) / 100;
    // Schedule A line 1: medical and dental expenses, with the Medicare premiums deducted from social security benefits
    // (Form SSA-1099; Pub. 915 "Medicare premiums deducted from your benefits").
    const itm = state.itemizedDeductions;
    const ssaMedicarePremiums = r2(extraSources.filter(s => s.type === 'SSA-1099').reduce((t, s) => t + Math.max(0, Number(s.medicarePremiums) || 0), 0));
    const medicalRaw = r2((Number(itm?.medicalExpenses) || 0) + ssaMedicarePremiums);
    const medicalThreshold = 0.075 * agi;
    const allowableMedical = Math.max(0, medicalRaw - medicalThreshold);
    // MAGI for the SALT phase-down and Schedule 1-A phaseouts = AGI + excluded foreign earned income (Form 2555)
    const obbbaMagi = Math.round((agi + foreignEarnedExclusion) * 100) / 100;
    const isMfs = effectiveStatus === 'married_separate';
    // Schedule A lines 5a-5c. Line 5a is state and local income taxes (W-2 boxes 17 and 19 plus the other income taxes
    // paid in the year) or, when the box is checked, general sales taxes instead ("You can't deduct both"). Line 5b is
    // the typed real estate tax plus real estate taxes paid from escrow (Form 1098 box 10); line 5c personal property tax.
    const salesTaxElected = !!itm?.salesTaxElection;
    const incomeTaxesForLine5a = r2(totalStateTaxWithheld + totalLocalTaxWithheld + Math.max(0, Number(itm?.stateLocalIncomeTaxPaid) || 0));
    const scheduleALine5a = salesTaxElected ? Math.max(0, Number(itm?.generalSalesTax) || 0) : incomeTaxesForLine5a;
    const realEstateTax = r2((Number(itm?.realEstateTax) || 0) + form1098.realEstateTaxes);
    const scheduleALine5c = Math.max(0, Number(itm?.personalPropertyTax) || 0);
    const totalSaltPaid = r2(scheduleALine5a + realEstateTax + scheduleALine5c);
    // Line 5e: $10,000 for 2024; for 2025 and 2026 the State and Local Tax Deduction Worksheet ($40,000 / $40,400 less 30%
    // of MAGI over $500,000 / $505,000, not below $10,000, halved for married filing separately) (src/itemized.ts).
    const saltWorksheet = saltLimitWorksheet(rules.salt, isMfs, obbbaMagi, totalSaltPaid);
    const saltCap = saltWorksheet.limit;
    const allowableSalt = saltWorksheet.deduction;
    // Schedule A lines 8a-8e (src/itemized.ts): Forms 1098 with the Pub. 936 Table 1 qualified loan limit, the typed
    // amount, and the 2026 mortgage insurance premiums.
    const homeMortgage = computeHomeMortgageInterest(year, isMfs, agi, itm?.form1098s, Number(itm?.mortgageInterest) || 0);
    const mortgageInterest = homeMortgage.line8e;
    // Schedule A lines 11-14: Pub. 526 Worksheet 2 by category, with carryovers from earlier years (src/itemized.ts).
    const charityCurrent = charityContributions(itm);
    const charityContributed = r2(charityCurrent.cash60 + charityCurrent.noncash50 + charityCurrent.capitalGain30 + charityCurrent.other30 + charityCurrent.capitalGain20);
    const charityWorksheet = charityWorksheet2(agi, charityCurrent, itm?.charityCarryover);
    const charity = charityWorksheet.deduction;
    // 2026+: itemized charitable contributions are deductible only above 0.5% of AGI (IRC §170(b)(1)(I))
    const charityAllowed = Math.round(Math.max(0, charity - rules.itemizedCharityAgiFloor * agi) * 100) / 100;
    const gamblingLossesRaw = Math.max(0, Number(state.itemizedDeductions?.gamblingLosses) || 0);
    const allowableGamblingLosses = Math.min(gamblingWinningsTotal, gamblingLossesRaw);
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
    const scheduleALine16 = r2(allowableGamblingLosses + claimOfRightDeduction);
    const investmentInterestRaw = Math.max(0, Number(state.itemizedDeductions?.investmentInterest) || 0);
    const netInvFor4952 = Math.max(0, interestIncome + net1099InterestTotal + Math.max(0, allowableCapitalNet));
    const allowableInvestmentInterest = Math.min(netInvFor4952, investmentInterestRaw);
    const casualtyLoss = Math.max(0, Number(state.itemizedDeductions?.casualtyLoss) || 0);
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
        // self-employment profit, and (taxpayer) the line 17 self-employed health insurance deduction.
        const allocable = (who, profit) => {
            const share = seProfitBy[who] > 0 ? Math.max(0, profit) / seProfitBy[who] : 0;
            return (seTaxBy[who] / 2 + seRetirementBy[who] + (who === 'taxpayer' ? seHealthInsurance : 0)) * share;
        };
        const tipForm = (src) => (src.type === '1099-NEC' || src.type === '1099-K') && tippedCodes(src.tippedOccupationCode).listed ? Math.max(0, Number(src.qualifiedTips) || 0) : 0;
        const business = [];
        scheduleC.filter(c => !c.statutoryEmployee && s1aValidSsn(c.owner)).forEach(c => {
            const tips = extraSources.filter(src => Number(src.businessId) === Number(c.id) && src.businessId !== undefined && src.businessId !== '').reduce((t, src) => t + tipForm(src), 0);
            if (tips <= 0)
                return;
            const limit = Math.round(Math.max(0, c.netProfit - allocable(c.owner, c.netProfit)) * 100) / 100;
            business.push({ name: c.name, owner: c.owner, tips, netIncomeLimit: limit, qualified: Math.min(tips, limit) });
        });
        extraSources.filter(src => unlinkedFormNet.has(src.id) && s1aValidSsn(ownerOf(src))).forEach(src => {
            const tips = tipForm(src);
            if (tips <= 0)
                return;
            const net = unlinkedFormNet.get(src.id) || 0;
            const limit = Math.round(Math.max(0, net - allocable(ownerOf(src), net)) * 100) / 100;
            business.push({ name: src.payer || src.type, owner: ownerOf(src), tips, netIncomeLimit: limit, qualified: Math.min(tips, limit) });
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
    const method = state.deductionMethod || 'auto';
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
    const qbiAllocable = (who, part) => {
        const share = seProfitBy[who] > 0 ? Math.max(0, part) / seProfitBy[who] : 0;
        return (seTaxBy[who] / 2 + seRetirementBy[who] + (who === 'taxpayer' ? seHealthInsurance : 0)) * share;
    };
    const qbiBusinesses = [];
    const pooledSe = { taxpayer: seProfitBy.taxpayer, spouse: seProfitBy.spouse };
    scheduleC.forEach(c => {
        const b = businesses.find(x => Number(x.id) === Number(c.id));
        if (!c.statutoryEmployee)
            pooledSe[c.owner] -= c.netProfit;
        qbiBusinesses.push({
            name: c.name || 'Schedule C',
            qbi: r2(c.netProfit - (c.statutoryEmployee ? 0 : qbiAllocable(c.owner, c.netProfit))),
            w2Wages: Math.max(0, Number(b?.qbiW2Wages) || 0),
            ubia: Math.max(0, Number(b?.qbiUbia) || 0),
            sstb: !!b?.sstb,
            active: !b?.notMaterialParticipation,
        });
    });
    extraSources.filter(src => src.type === 'Schedule K-1').forEach(src => {
        const who = ownerOf(src);
        const seEarnings = Number(src.partnershipSeEarnings) || 0;
        pooledSe[who] -= seEarnings;
        const qbi = src.k1Qbi !== undefined && src.k1Qbi !== null && String(src.k1Qbi) !== '' ? Number(src.k1Qbi) || 0 : Number(src.amount) || 0;
        qbiBusinesses.push({
            name: src.payer || 'Schedule K-1',
            qbi: r2(qbi - qbiAllocable(who, seEarnings)),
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
        qbiBusinesses.push({ name: 'Self-employment not linked to a business', qbi: r2(net - qbiAllocable(who, net)), w2Wages: 0, ubia: 0, sstb: false, active: true });
    });
    const qbiCalc = computeQbiDeduction({
        year,
        status: isJointReturn ? 'joint' : (effectiveStatus === 'married_separate' ? 'mfs' : 'other'),
        businesses: qbiBusinesses,
        reitPtp: section199aDividendsTotal,
        priorQbiLoss: Math.max(0, Number(state.otherIncome?.qbiLossCarryforward) || 0),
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
        scheduleALines: {
            '1': medicalRaw, '2': agi, '3': r2(medicalThreshold), '4': r2(allowableMedical),
            '5a': scheduleALine5a, '5b': realEstateTax, '5c': scheduleALine5c, '5d': totalSaltPaid, '5e': allowableSalt, '6': 0, '7': allowableSalt,
            '8a': homeMortgage.line8a, '8b': homeMortgage.line8b, '8d': homeMortgage.line8d, '8e': homeMortgage.line8e,
            '9': allowableInvestmentInterest, '10': r2(homeMortgage.line8e + allowableInvestmentInterest),
            '13': charityWorksheet.carryoverDeducted, '14': charityAllowed, '15': casualtyLoss,
            // Line 16 holds both the gambling losses and the social security repayment; '16' stays the gambling losses
            // that state modules read (NC), and 'line16_1341' is the repayment, so line 16 = '16' + 'line16_1341'.
            '16': allowableGamblingLosses, 'line16_1341': claimOfRightDeduction,
            '17': totalItemized,
        },
        saltWorksheet,
        homeMortgage,
        charityWorksheet
    };
    const deductionCalc = {
        result: chosenDeduction,
        sourceFields: chosenMethod === 'itemized'
            ? ['calc-itemized-deductions', 'select-filing-status']
            : ['select-filing-status', 'select-tax-year'],
        generalFormula: `Form 1040 Line 12 Deduction = ${method === 'auto' ? 'max(Standard Deduction, Schedule A Itemized Total)' : (chosenMethod === 'itemized' ? 'Schedule A Itemized Total' : 'Standard Deduction')}${qbiDeduction > 0 ? ' (+ Line 13 20% QBI Deduction)' : ''}`,
        pluggedFormula: `Line 12 Deduction = max(Standard: ${formatCurrency(standardDeductionBase)}, Itemized: ${formatCurrency(totalItemized)}) = ${formatCurrency(chosenDeduction)} (${chosenMethod === 'itemized' ? 'Itemized Applied' : 'Standard Applied'})${qbiDeduction > 0 ? ` + Line 13 QBI Deduction: ${formatCurrencyExact(qbiDeduction)}` : ''}`
    };
    // 6. Taxable Income - Line 15 on Form 1040 (AGI − Line 12 Deduction − Line 13a QBI Deduction − Line 13b Additional Deductions)
    const taxableIncome = Math.round(Math.max(0, agi - chosenDeduction - qbiDeduction - additionalDeductionsTotal) * 100) / 100;
    // Form 1040 lines 12e-14 as each year's form numbers them: through 2025, 12e the standard or itemized deduction, 13a QBI
    // and 13b Schedule 1-A; for 2026 (draft Form 1040), 12f the non-itemizer charitable deduction, 13a Schedule 1-A and 13b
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
    const tentativeTax = Math.round(line16.tax * 100) / 100;
    // Shown as the part of line 16 above the tax on ordinary income (also when the worksheet's last line takes the regular
    // tax on all taxable income because it is smaller).
    const preferentialTax = Math.round(Math.max(0, tentativeTax - ordinaryTax) * 100) / 100;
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
    const taxBeforeCredits = tentativeTax;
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
    // Schedule 3 line 1, the foreign tax credit, is needed here for Form 6251 lines 8 and 10. The typed amount is a credit
    // figured on Form 1116. Without one, foreign tax from 1099-INT box 6 and 1099-DIV box 7 is claimed directly when it is
    // not more than $300 ($600 married filing jointly): "Enter on line 1 the smaller of (a) your total foreign taxes, or (b)
    // the total of the amounts on Form 1040 line 16 and Schedule 2, line 1a" (Form 1040 instructions 2024, 2025, 2026
    // draft). The other conditions of that exception (all foreign income is 1099 interest and dividends, the 16-day
    // holding period, no treaty refund) are taken as met. Above the limit Form 1116 is required, which is not modeled.
    const typedForeignTaxCredit = Math.max(0, Number(state.dependents?.foreignTaxCredit) || 0);
    const foreignTaxNo1116Limit = isJointReturn ? 600 : 300;
    const foreignTaxCreditNo1116 = typedForeignTaxCredit === 0 && form1099ForeignTax > 0 && form1099ForeignTax <= foreignTaxNo1116Limit
        ? Math.round(Math.min(form1099ForeignTax, taxBeforeCredits) * 100) / 100
        : 0;
    const foreignTaxCreditRaw = typedForeignTaxCredit > 0 ? typedForeignTaxCredit : foreignTaxCreditNo1116;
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
    form6251['2a'] = chosenMethod === 'itemized' ? allowableSalt : standardDeductionBase;
    form6251['2b'] = -recoveries.scheduleLine1;
    form6251['2g'] = r2(privateActivityBondInterest);
    let amtLine4 = r2(form6251['1b'] + form6251['2a'] + form6251['2b'] + form6251['2g']);
    const amtExemptionBase = rules.amt.exemption[effectiveStatus];
    const amtPhaseoutThreshold = rules.amt.phaseoutStart[effectiveStatus];
    // Line 4, married filing separately: above the point where the exemption is gone, add 25% (50% from 2026) of the
    // excess, up to the exemption ($900,350 and $68,500 for 2025; $875,950 and $66,650 for 2024; $640,200 and $70,100 for
    // 2026).
    if (effectiveStatus === 'married_separate') {
        const zeroPoint = amtPhaseoutThreshold + amtExemptionBase / rules.amt.phaseoutRate;
        if (amtLine4 > zeroPoint)
            amtLine4 = r2(amtLine4 + Math.min(amtExemptionBase, (amtLine4 - zeroPoint) * rules.amt.phaseoutRate));
    }
    form6251['4'] = amtLine4;
    const amti = amtLine4;
    // Line 5, Exemption Worksheet: the exemption less 25% (50% from 2026) of line 4 over the phase-out start.
    const amtExemptionReduction = Math.max(0, (amti - amtPhaseoutThreshold) * rules.amt.phaseoutRate);
    const amtExemption = r2(Math.max(0, amtExemptionBase - amtExemptionReduction));
    form6251['5'] = amtExemption;
    form6251['6'] = r2(Math.max(0, amti - amtExemption));
    const amt28Breakpoint = effectiveStatus === 'married_separate' ? rules.amt.rate28BreakpointMfs : rules.amt.rate28Breakpoint;
    // Line 7: 26% up to the breakpoint, otherwise 28% less 2% of the breakpoint ($4,782 / $2,391 for 2025; $4,652 for
    // 2024; $4,890 for 2026, as printed).
    const amtRateTax = (x) => r2(x <= amt28Breakpoint ? x * 0.26 : x * 0.28 - amt28Breakpoint * 0.02);
    // Part III when the regular tax used the Qualified Dividends and Capital Gain Tax Worksheet or the Schedule D Tax
    // Worksheet (qualified dividends, capital gain distributions, or a gain on Schedule D lines 15 and 16). Lines 13-15,
    // 20 and 27 are those worksheets' lines as figured for the regular tax (no AMT basis differences are entered).
    let form6251PartIII;
    if (form6251['6'] > 0 && (line16.method === 'qdcg_worksheet' || line16.method === 'schedule_d_worksheet')) {
        const W16 = line16.lines;
        const sdtw = line16.method === 'schedule_d_worksheet';
        const P = {};
        P['12'] = form6251['6'];
        P['13'] = sdtw ? W16[13] : W16[4];
        P['14'] = sdtw ? unrecaptured1250Gain : 0;
        P['15'] = sdtw ? Math.min(r2(P['13'] + P['14']), W16[10]) : P['13'];
        P['16'] = Math.min(P['12'], P['15']);
        P['17'] = r2(P['12'] - P['16']);
        P['18'] = amtRateTax(P['17']);
        P['19'] = ltcgBrackets[0].max;
        P['20'] = sdtw ? W16[14] : W16[5];
        P['21'] = r2(Math.max(0, P['19'] - P['20']));
        P['22'] = Math.min(P['12'], P['13']);
        P['23'] = Math.min(P['21'], P['22']);
        P['24'] = r2(P['22'] - P['23']);
        P['25'] = ltcgBrackets[1].max;
        P['26'] = P['21'];
        P['27'] = sdtw ? W16[21] : W16[5];
        P['28'] = r2(P['26'] + P['27']);
        P['29'] = r2(Math.max(0, P['25'] - P['28']));
        P['30'] = Math.min(P['24'], P['29']);
        P['31'] = r2(P['30'] * 0.15);
        P['32'] = r2(P['23'] + P['30']);
        P['34'] = 0;
        P['37'] = 0;
        if (P['32'] !== P['12']) {
            P['33'] = r2(P['22'] - P['32']);
            P['34'] = r2(P['33'] * 0.20);
            if (P['14'] > 0) {
                P['35'] = r2(P['17'] + P['32'] + P['33']);
                P['36'] = r2(P['12'] - P['35']);
                P['37'] = r2(P['36'] * 0.25);
            }
        }
        P['38'] = r2(P['18'] + P['31'] + P['34'] + P['37']);
        P['39'] = amtRateTax(P['12']);
        P['40'] = Math.min(P['38'], P['39']);
        form6251PartIII = P;
    }
    form6251['7'] = form6251['6'] > 0 ? (form6251PartIII ? form6251PartIII['40'] : amtRateTax(form6251['6'])) : 0;
    // Line 10: Form 1040 line 16 less Schedule 3 line 1. Line 8: the AMT foreign tax credit, the same as Schedule 3 line 1
    // when that was claimed without Form 1116 (taken the same with a typed Form 1116 credit), used only when line 10 is
    // less than line 7.
    form6251['10'] = r2(Math.max(0, taxBeforeCredits - foreignTaxCreditRaw));
    form6251['8'] = form6251['10'] < form6251['7'] ? Math.min(foreignTaxCreditRaw, form6251['7']) : 0;
    form6251['9'] = r2(form6251['7'] - form6251['8']);
    const tentativeMinimumTax = form6251['9'];
    const amt = r2(Math.max(0, form6251['9'] - form6251['10']));
    form6251['11'] = amt;
    const amtAllowedDeductions = r2(agi - amti - qbiDeduction);
    // Form 1040 lines 17 and 18. Line 17 is Schedule 2 line 3 (line 1z additions + line 2 AMT); the line 1 additions,
    // such as excess advance premium tax credit repayment, are not modeled (FED.sch2.1z).
    const form1040Line17 = amt;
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
            byEmployer.set(key, (byEmployer.get(key) || 0) + (Number(w.box4) || 0));
        });
        if (byEmployer.size < 2)
            return sum;
        const creditable = Array.from(byEmployer.values()).reduce((t, v) => t + Math.min(v, maxAnnualSSTax), 0);
        return sum + Math.max(0, creditable - maxAnnualSSTax);
    }, 0) * 100) / 100;
    // Form 8959: 0.9% Additional Medicare Tax. Part I line 4 is W-2 box 5 plus Form 4137 line 6 (line 3, Form 8919, has no
    // input); Part II (2026: Part IV) is Schedule SE line 6 over the threshold less line 4. Added together they are 0.9% of
    // the combined amount over the threshold. For 2026 the wage and RRTA part goes on Schedule 2 line 17b and the
    // self-employment part on line 11 (2026 draft instructions, What's New); the total is unchanged.
    const addMedThreshold = rules.additionalMedicareThreshold[jointOnlyStatus] || 200000;
    const form8959Line4 = r2(totalMedWages + (form4137['6'] || 0));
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
    // Earned income. Form 1040 line 1z here is W-2 box 1 plus Form 4137 tips (line 1c). Self-employment: EIC Worksheet B
    // lines 1e and 2c and the Schedule 8812 Earned Income Worksheet lines 2b, 2e and 5 both take the net profit less the
    // deductible part of self-employment tax (Schedule 1 line 15).
    // Statutory employee wages are Schedule C line 1, which EIC Worksheet B Part 3 and the Schedule 8812 earned income
    // count as earned income; they stay in this figure.
    const line1zWages = Math.round((wageIncome + unreportedTips) * 100) / 100;
    // EIC Worksheet B line 1a/2b and the Schedule 8812 earned income include partnership SE earnings (K-1 box 14 code A).
    const netSelfEmployment = Math.round((netScheduleCProfit + k1SeEarnings - halfSelfEmploymentTaxDeduction) * 100) / 100;
    const files2555 = foreignEarnedExclusion > 0;
    const hh = state.household || {};
    // Line 27a: earned income credit (Steps 1 to 6 of the Form 1040 instructions; src/family-credits.ts).
    // Investment income (Step 2 / Pub. 596 Worksheet 1): taxable and tax-exempt interest, ordinary dividends, capital gain
    // net income, and net passive income (the rental real estate net after the passive loss limit).
    // Pub. 596 Worksheet 1 lines 11-13: net income from passive activities, the rental real estate net and K-1 amounts
    // marked passive, combined and not below zero.
    const investmentIncomeForEitc = interestIncome + net1099InterestTotal + taxExemptInterestTotal + total1099Dividends + Math.max(0, allowableCapitalNet) + Math.max(0, allowableRentalNet + k1PassiveNet);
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
        wages: line1zWages,
        selfEmployment: netSelfEmployment,
        selfEmployed: netScheduleCProfit !== 0 || statutoryWagesTotal > 0 || k1SeEarnings !== 0,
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
    });
    const eitc = eicCalc.credit;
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
    // Schedule R (Schedule 3 line 6d) is a typed amount; it comes after the foreign tax and child care credits and before
    // the education credit (Form 8863's worksheet subtracts lines 1, 2 and 6d), so it is limited to the tax left then.
    const elderlyDisabledCreditRaw = r2(Math.min(Math.max(0, Number(state.dependents?.elderlyDisabledCredit) || 0), Math.max(0, form1040Line18 - foreignTaxCreditRaw - childCareCreditRaw)));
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
    const adoptionCreditTotal = Math.min(rules.adoptionCreditMax, Math.max(0, Number(state.dependents?.adoptionCredit) || 0));
    // 2025+: up to $5,000 ($5,120 for 2026) of the adoption credit is refundable (IRC §23(a)(4))
    const adoptionCreditRefundable = Math.round(Math.min(adoptionCreditTotal, rules.adoptionCreditRefundableMax) * 100) / 100;
    const adoptionCreditRaw = Math.round((adoptionCreditTotal - adoptionCreditRefundable) * 100) / 100;
    const premiumTaxCreditRaw = Math.max(0, Number(state.dependents?.premiumTaxCredit) || 0);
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
    const takeCredit = (amount) => { const t = r2(Math.min(Math.max(0, amount), taxLeft)); taxLeft = r2(taxLeft - t); return t; };
    const schedule3 = {};
    schedule3['1'] = takeCredit(foreignTaxCreditRaw);
    schedule3['2'] = takeCredit(childCareCreditRaw);
    schedule3['6d'] = takeCredit(elderlyDisabledCreditRaw);
    schedule3['3'] = takeCredit(educationCreditNonRefundableRaw);
    schedule3['4'] = takeCredit(saversCreditRaw);
    const residentialCleanEnergyRaw = Math.max(0, Number(state.dependents?.residentialCleanEnergyCredit) || 0) + (year >= 2026 ? cleanEnergyCreditRaw : 0);
    schedule3['5b'] = takeCredit(year >= 2026 ? 0 : cleanEnergyCreditRaw);
    schedule3['5a'] = takeCredit(residentialCleanEnergyRaw);
    schedule3['6c'] = takeCredit(adoptionCreditRaw);
    const creditLimitWorksheetB = r2(schedule3['5a'] + schedule3['6c']);
    const creditsBeforeCtc = r2(schedule3['1'] + schedule3['2'] + schedule3['3'] + schedule3['4'] + schedule3['5b'] + schedule3['6d']);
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
        earnedIncome: Math.round((line1zWages + nontaxableCombatPay + netSelfEmployment) * 100) / 100,
        nontaxableCombatPay,
        // Additional Medicare Tax and RRTA Tax Worksheet: lines 1-6 (boxes 4 and 6, Form 8959 lines 7 and 22), line 7
        // (half of Form 8959 line 13) and lines 8-10 (tier 1 and Medicare RRTA tax from W-2 box 14, Form 8959 line 17).
        // Lines 12-15 (employee representatives, Form CT-2) have no inputs.
        line21: totalSSTax + totalMedTax + form8959Line7 - form8959Line22 + form8959Line13 / 2 + w2Summary.rrtaTier1Tax + w2Summary.rrtaMedicareTax + form8959Line17,
        // Schedule 1 line 15 + Schedule 2 lines 5, 6 and 13 (line 6, Form 8919, has no input).
        line22: halfSelfEmploymentTaxDeduction + unreportedTipsFicaTax + w2Summary.uncollectedTax,
        line24: eitc + excessSSTaxCredit,
        disallowance: hh.ctcDisallowance || 'none',
    });
    const childCreditAllowed = schedule8812.childTaxCredit;
    const otherDependentsCredit = schedule8812.otherDependentsCredit;
    const additionalChildTaxCredit = schedule8812.additionalChildTaxCredit;
    // Form 1040 line 19 (Schedule 8812 line 14) + line 20 (Schedule 3 line 8) = line 21. Each credit was limited in turn
    // above, so the total cannot pass line 18.
    const totalNonRefundableRaw = schedule8812.line14 + schedule3['8'];
    const totalNonRefundableCredits = Math.round(Math.min(form1040Line18, totalNonRefundableRaw) * 100) / 100;
    // Schedule 3 line 13z "I.R.C. 1341": the social security repayment credit (method 2), a refundable credit.
    const totalRefundableCredits = Math.round((additionalChildTaxCredit + eitc + educationCreditRefundable + premiumTaxCreditRaw + adoptionCreditRefundable + claimOfRightCredit) * 100) / 100;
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
        cleanEnergyCredit: r2(schedule3['5a'] + schedule3['5b']),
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
    form8960['5a'] = r2(allowableCapitalNet);
    form8960['8'] = r2(form8960['1'] + form8960['2'] + form8960['4a'] + form8960['5a']);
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
    const earlyDistributionPenaltyTax = Math.round(earlyDist1099RTotal * 0.10 * 100) / 100;
    const householdEmploymentTax = Math.max(0, Number(state.dependents?.householdEmploymentTax) || 0);
    // Schedule 2 line 13 (W-2 box 12 codes A, B, M, N), line 17h (20% of code Z; the section 409A interest is not
    // figured) and line 17k (code K, the excise tax itself).
    // The 20% of a 1099-NEC box 3 excess parachute payment joins line 17k.
    const w2ScheduleTwoTaxes = Math.round((w2Summary.uncollectedTax + w2Summary.section409ATax + w2Summary.goldenParachuteExcise + necGoldenParachute * 0.20) * 100) / 100;
    const totalOtherTaxes = Math.round((selfEmploymentTax + additionalMedicareTax + niit + amt + earlyDistributionPenaltyTax + unreportedTipsFicaTax + householdEmploymentTax + w2ScheduleTwoTaxes) * 100) / 100;
    // Form 1040 line 23: Schedule 2 line 21, the Part II taxes (the AMT is in Part I, on line 17).
    const scheduleTwoPartTwoTotal = Math.round((totalOtherTaxes - amt) * 100) / 100;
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
        form4137,
        form8959: { '1': r2(totalMedWages), '2': form4137['6'] || 0, '4': form8959Line4, '5': addMedThreshold, '7': form8959Line7, '13': form8959Line13, '17': form8959Line17, '18': additionalMedicareTax, '22': form8959Line22, '24': form8959Line24 },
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
    const estimatedTaxPayments = Math.max(0, Number(state.dependents?.estimatedTaxPayments) || 0);
    const totalWithheld = Math.round((w2Box2Total + extra1099WithheldTotal + form8959Line24 + estimatedTaxPayments + totalRefundableCredits + excessSSTaxCredit) * 100) / 100;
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
    // 11. Final Refund or Amount You Owe
    const netDifference = Math.round((totalWithheld - totalTaxLiability) * 100) / 100;
    const isRefund = netDifference >= 0;
    const finalAmount = Math.abs(netDifference);
    const finalResultCalc = {
        result: finalAmount,
        isRefund: isRefund,
        netDifference: netDifference,
        sourceFields: ['calc-total-withholding', 'calc-total-tax-liability'],
        generalFormula: isRefund
            ? 'Refund = Total Payments (Withholding) − Total Tax Liability'
            : 'Amount Owed = Total Tax Liability − Total Payments (Withholding)',
        pluggedFormula: isRefund
            ? `Refund = ${formatCurrencyExact(totalWithheld)} − ${formatCurrencyExact(totalTaxLiability)} = ${formatCurrencyExact(finalAmount)}`
            : `Amount Owed = ${formatCurrencyExact(totalTaxLiability)} − ${formatCurrencyExact(totalWithheld)} = ${formatCurrencyExact(finalAmount)}`
    };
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
        scheduleB,
        scheduleD,
        scheduleC,
        recoveries,
        socialSecurity,
        schedule1Adjustments: { beforeIraAndStudentLoan: adjustmentsBeforeIra, ira: iraCalc, studentLoanInterest, studentLoan: studentLoanCalc, seRetirement: { deduction: seRetirement, plans: seRetirementPlans }, hsa: { deduction: hsaDeduction, forms: hsaForms } },
        retirementDistributions,
        w2Summary,
        form2441PartIII
    };
    // 14. Multi-State Tax Return Engine & Unified Summary (Handles OSTC, Reciprocity, NYC Local Tax, DC Form D-30, WA 7% LTCG, NH 3% I&D, & State Itemized Deductions)
    const { stateReturnsCalc, unifiedSummaryCalc } = calculateStateReturnsAndUnifiedSummary(state, w2List, totalW2Wages, grossIncome, agi, filingStatus, totalTaxLiability, totalWithheld, netDifference, isRefund, scheduleECalc, itemizedCalc, creditsCalc.eitc, { ira: iraDeduction, hsa: hsaDeduction, studentLoan: studentLoanInterest }, federalResult);
    return { ...federalResult, stateReturnsCalc, unifiedSummaryCalc };
}
/**
 * Multi-Pass State Return & Unified Tax Ledger Engine
 * Handles order independence, reciprocity agreements (e.g. NJ & PA), Other State Tax Credits (OSTC),
 * NYC Local Municipal Income Tax (Form IT-201), NY Itemized Deductions (Form IT-196), D.C. Form D-30 UBT,
 * WA 7% Capital Gains Excise Tax, NH Form DP-10 Interest & Dividends Tax, CA Mental Health Surtax & HSA Add-Back,
 * MA 8.5% Short-Term Capital Gains Tax, NJ Property Tax Deduction & HSA Add-Back, PA 8-Class Gross Income,
 * MD/OH/IN/KY/MI/MO/PA/DE/AL Local Taxes, State LTCG Exclusions, and AL/OR/MO Federal Tax Deductions.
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
    // 2. Discover all relevant states from W-2s, 1099s, and Schedule E Rental Property:
    const stateCodesSet = new Set();
    stateCodesSet.add(residentState);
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
    if (scheduleECalc && scheduleECalc.propertyState && (scheduleECalc.grossRents > 0 || scheduleECalc.allowableNet !== 0)) {
        stateCodesSet.add(scheduleECalc.propertyState);
    }
    const stateCodes = Array.from(stateCodesSet);
    // A state with a module in src/state-rules/ is figured by it, and never by the legacy table below (WP-S0).
    const residentModule = getStateModule(residentState);
    const residentRule = getStateTaxRule(residentState);
    const moduleContext = (code, residency, others) => {
        if (!federal)
            throw new Error(`calculateStateReturnsAndUnifiedSummary: the federal result is needed for ${code}`);
        return {
            code,
            year: (state.year || year),
            residency,
            input: state,
            federal,
            documents: collectStateDocuments(state, code, residentState),
            panels: (state.statePanels || []).filter(p => (p.state || '').toUpperCase() === code),
            otherStateReturns: others,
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
            hasNycLocality: false,
            hasYonkersLocality: false,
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
                    hasNycLocality: false, hasYonkersLocality: false, other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
                });
            }
            const item = rawMap.get(code);
            item.w2Wages += Number(s.stateWages) || 0;
            item.w2Withheld += Number(s.stateTaxWithheld) || 0;
            item.localWages += Number(s.localWages) || 0;
            item.localWithheld += Number(s.localTaxWithheld) || 0;
            const loc = (s.localityName || '').toUpperCase().trim();
            if (loc.includes('YONKERS')) {
                item.hasYonkersLocality = true;
            }
            else if (loc.includes('NYC') || loc.includes('NEW YORK') || (code === 'NY' && (Number(s.localTaxWithheld) || 0) > 0)) {
                item.hasNycLocality = true;
            }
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
                hasNycLocality: false, hasYonkersLocality: false, other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
            });
        }
        const item = rawMap.get(code);
        let amt = Number(src.amount) || 0;
        if (src.type === '1099-INT' && (Number(src.accruedInterestPaid) || 0) > 0) {
            amt = Math.max(0, amt - (Number(src.accruedInterestPaid) || 0));
        }
        if (src.type === '1099-INT' || src.type === '1099-DIV') {
            totalDivAndIntForStates += amt;
        }
        item.other1099 += amt;
        item.sourceFieldIds.push(`input-source-${src.id || srcIdx}-amount`);
    });
    if (scheduleECalc && scheduleECalc.propertyState) {
        const pCode = scheduleECalc.propertyState;
        if (!rawMap.has(pCode)) {
            rawMap.set(pCode, {
                code: pCode, w2Wages: 0, w2Withheld: 0, localWages: 0, localWithheld: 0,
                hasNycLocality: false, hasYonkersLocality: false, other1099: 0, rentalNet: 0, rentalGross: 0, sourceFieldIds: []
            });
        }
        const item = rawMap.get(pCode);
        item.rentalNet += scheduleECalc.allowableNet;
        item.rentalGross += scheduleECalc.grossRents;
        item.sourceFieldIds.push('calc-schedule-e');
    }
    // PASS 1: Calculate all Non-Resident States first!
    const nonResidentReturns = [];
    const nonResidentCodes = stateCodes.filter(c => c !== residentState);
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
            if ((reciprocalListOf(code).includes(residentState) || reciprocalListOf(residentState).includes(code)) && raw.rentalNet <= 0 && rulesForYear(nrModule, ctx.year)) {
                nonResidentReturns.push({
                    result: 0, state: code, stateName: nrModule.name, residentStatus: 'non_resident', formName: nrModule.forms.nonresident,
                    hasIncomeTax: true, stateWages, stateStandardDeduction: 0, stateTaxableIncome: 0, stateTaxBeforeCredit: 0,
                    creditForOtherStates: 0, creditedStates: [], reciprocityExemption: true,
                    reciprocityNote: `Reciprocal agreement active between ${stateNameOf(residentState)} (${residentState}) and ${nrModule.name} (${code}). Your compensation is legally exempt from ${code} state tax and taxable only in your home state of ${residentState}.`,
                    stateTaxLiability: 0, localTaxLiability: 0, stateWithholding: docWithholding, localTaxWithheld: localTax,
                    netOutcome: docWithholding, isRefund: true, engine: 'module', supported: true, sourceFields: raw.sourceFieldIds,
                    generalFormula: `Tax = $0 (Reciprocal Agreement: ${residentState} & ${code})`,
                    pluggedFormula: `State Wages: ${formatCurrency(stateWages)} ➔ State Tax Liability = $0 (Exempt via ${residentState}/${code} Reciprocity)`
                });
            }
            else if (nrModule.computeNonresident) {
                nonResidentReturns.push(runModuleReturn(nrModule, ctx));
            }
            else {
                nonResidentReturns.push(legacyModuleNonresidentReturn(nrModule, ctx, filingStatus, stateWages, docWithholding, localTax, raw.sourceFieldIds));
            }
            continue;
        }
        // Special Case: Washington, D.C. Nonresident Rental Property (Form D-30 Unincorporated Business Franchise Tax)
        if (code === 'DC' && raw.w2Wages === 0 && (raw.rentalGross > 0 || raw.other1099 > 0)) {
            const dcGrossReceipts = raw.rentalGross > 0 ? raw.rentalGross : raw.other1099;
            const dcNetRental = raw.rentalGross > 0 ? Math.max(0, raw.rentalNet) : raw.other1099;
            const salaryAllowance = Math.round(dcNetRental * 0.30 * 100) / 100;
            const specificExemption = 5000;
            const dcTaxableUbt = Math.max(0, dcNetRental - salaryAllowance - specificExemption);
            const rawUbtTax = Math.round(dcTaxableUbt * 0.0825 * 100) / 100;
            const dcLiability = dcGrossReceipts > 12000 ? Math.max(250, rawUbtTax) : 0;
            const netDiff = withholding - dcLiability;
            const isRefund = netDiff >= 0;
            const netOutcome = Math.abs(netDiff);
            nonResidentReturns.push({
                result: dcLiability,
                state: 'DC',
                stateName: rule.name,
                residentStatus: 'non_resident',
                formName: 'Form D-30 (Unincorporated Business Franchise Tax)',
                hasIncomeTax: true,
                stateWages: dcNetRental,
                stateStandardDeduction: Math.round((salaryAllowance + specificExemption) * 100) / 100,
                stateTaxableIncome: dcTaxableUbt,
                stateTaxBeforeCredit: dcLiability,
                creditForOtherStates: 0,
                creditedStates: [],
                reciprocityExemption: false,
                stateTaxLiability: dcLiability,
                localTaxLiability: 0,
                stateWithholding: withholding,
                localTaxWithheld: localTax,
                netOutcome,
                isRefund,
                isFlat: true,
                flatRate: 0.0825,
                d30Details: {
                    grossReceipts: dcGrossReceipts,
                    netRental: dcNetRental,
                    salaryAllowance,
                    specificExemption,
                    rawUbtTax,
                    minTaxApplied: dcGrossReceipts > 12000 && rawUbtTax < 250
                },
                sourceFields: raw.sourceFieldIds,
                generalFormula: 'DC Form D-30 UBT = max($250 Min, (Net Rental Income − 30% Salary Allowance − $5,000 Exemption) × 8.25%)',
                pluggedFormula: `DC Taxable UBT = ${formatCurrency(dcNetRental)} − ${formatCurrency(salaryAllowance)} (30% Allowance) − $5,000 (Exemption) = ${formatCurrency(dcTaxableUbt)} × 8.25% = ${formatCurrencyExact(dcLiability)}`
            });
            continue;
        }
        // Check Reciprocity (applies to W-2 wage compensation)
        const isReciprocal = (reciprocalListOf(code).includes(residentState) || reciprocalListOf(residentState).includes(code)) &&
            raw.rentalNet <= 0;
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
    const stGain = (Number(state.otherIncome?.capitalGains?.shortTerm) || 0) + salesNet.short;
    const ltGain = (Number(state.otherIncome?.capitalGains?.longTerm) || 0) + salesNet.long;
    const netLtcg = Math.max(0, ltGain + Math.min(0, stGain));
    let residentReturn;
    // Special Case 1: Washington State (0% Wage Tax, but 7% Excise Tax on Long-Term Capital Gains exceeding $270,000 in 2024 / $278,000 in 2025)
    // WA DOR inflation-adjusted standard deduction; 2026 not yet published, so the 2025 figure is carried forward
    const waLtcgThreshold = year === 2024 ? 270000 : 278000;
    if (residentModule) {
        residentReturn = runModuleReturn(residentModule, moduleContext(residentState, 'resident', nonResidentReturns));
    }
    else if (residentState === 'WA' && netLtcg > waLtcgThreshold) {
        const waTaxableLtcg = netLtcg - waLtcgThreshold;
        const waExciseTax = Math.round(waTaxableLtcg * 0.07 * 100) / 100;
        const waNetDiff = resWithholding - waExciseTax;
        residentReturn = {
            result: waExciseTax,
            state: 'WA',
            stateName: 'Washington',
            residentStatus: 'resident',
            formName: 'WA Capital Gains Excise Tax Return (7% over $270k)',
            hasIncomeTax: true,
            stateWages: netLtcg,
            stateStandardDeduction: waLtcgThreshold,
            stateTaxableIncome: waTaxableLtcg,
            stateTaxBeforeCredit: waExciseTax,
            creditForOtherStates: 0,
            creditedStates: [],
            reciprocityExemption: false,
            stateTaxLiability: waExciseTax,
            localTaxLiability: 0,
            stateWithholding: resWithholding,
            localTaxWithheld: resLocalTax,
            netOutcome: Math.abs(waNetDiff),
            isRefund: waNetDiff >= 0,
            isFlat: true,
            flatRate: 0.07,
            baseStdDeduction: waLtcgThreshold,
            sourceFields: ['calc-capital-gains'],
            generalFormula: `WA Capital Gains Excise Tax = max(0, Net Long-Term Capital Gain − ${formatCurrency(waLtcgThreshold)}) × 7%`,
            pluggedFormula: `Taxable LTCG = ${formatCurrency(netLtcg)} − ${formatCurrency(waLtcgThreshold)} = ${formatCurrency(waTaxableLtcg)} × 7% = ${formatCurrencyExact(waExciseTax)}`
        };
    }
    else if (residentState === 'NH' && year === 2024 && totalDivAndIntForStates > (effectiveStatus === 'married_joint' ? 4800 : 2400)) {
        // Special Case 2: New Hampshire Form DP-10 (3% Interest & Dividends Tax in 2024 over $2,400 Single / $4,800 MFJ)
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
        const waWftc = (residentState === 'WA' && federalEitc > 0)
            ? Math.min(1290, 325 + (Number(state.dependents?.childrenCount) || 0) * 325)
            : 0;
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
            netOutcome: resWithholding + waWftc,
            isRefund: true,
            stateExemptionCredit: waWftc,
            sourceFields: resRaw.sourceFieldIds,
            generalFormula: `${residentRule.name} imposes 0% personal income tax on wage compensation`,
            pluggedFormula: `Tax = $0 (No ${residentRule.name} State Return Required)`
        };
    }
    else {
        // State-Specific Income Modifications:
        // 1. CA & NJ do not conform to the federal HSA deduction (add back HSA to state income):
        const fedAdj = federalAdjustments || { ira: Number(state.adjustments?.ira) || 0, hsa: Number(state.adjustments?.hsa) || 0, studentLoan: Number(state.adjustments?.studentLoan) || 0 };
        const hsaAddBack = (residentState === 'CA' || residentState === 'NJ') ? fedAdj.hsa : 0;
        // 2. (Pennsylvania's add-backs were here; PA is figured by src/state-rules/pa.ts since WP-S0.)
        // 3. State Long-Term Capital Gain Exclusions (SC 44%, NM 40%, ND 40%, WI 30%, AR 50%, VT up to $5,000):
        let stateLtcgExclusion = 0;
        if (netLtcg > 0) {
            if (residentState === 'SC')
                stateLtcgExclusion = Math.round(netLtcg * 0.44 * 100) / 100;
            else if (residentState === 'NM' || residentState === 'ND')
                stateLtcgExclusion = Math.round(netLtcg * 0.40 * 100) / 100;
            else if (residentState === 'WI')
                stateLtcgExclusion = Math.round(netLtcg * 0.30 * 100) / 100;
            else if (residentState === 'AR')
                stateLtcgExclusion = Math.round(netLtcg * 0.50 * 100) / 100;
            else if (residentState === 'AZ')
                stateLtcgExclusion = Math.round(netLtcg * 0.25 * 100) / 100;
            else if (residentState === 'VT')
                stateLtcgExclusion = Math.min(5000, Math.round(netLtcg * 0.40 * 100) / 100);
        }
        // 4. State Deduction for Federal Income Tax Paid (AL 100%, OR up to $8,250, MO up to $5,000/$10,000):
        let fedTaxSubtraction = 0;
        if (residentState === 'AL')
            fedTaxSubtraction = totalFederalLiability;
        else if (residentState === 'OR')
            fedTaxSubtraction = Math.min(8250, totalFederalLiability);
        else if (residentState === 'MO')
            fedTaxSubtraction = Math.min(effectiveStatus === 'married_joint' ? 10000 : 5000, totalFederalLiability * 0.35);
        // 5. NJ Property Tax Deduction (up to $15,000 of realEstateTax on Form NJ-1040):
        const njPropertyTaxDed = residentState === 'NJ' ? Math.min(15000, Number(state.itemizedDeductions?.realEstateTax) || 0) : 0;
        // 6. CO State Income Tax SALT Add-Back when Federal Schedule A itemized:
        const coSaltAddBack = (residentState === 'CO' && itemizedCalc?.chosenMethod === 'itemized')
            ? Math.max(0, Math.round((itemizedCalc.allowableSalt - (Number(state.itemizedDeductions?.realEstateTax) || 0)) * 100) / 100)
            : 0;
        const modifications = [];
        if (hsaAddBack > 0)
            modifications.push({ label: `${residentState} HSA Add-Back`, amount: hsaAddBack, sourceId: `auto-state-${residentState.toLowerCase()}-hsa-addback` });
        if (coSaltAddBack > 0)
            modifications.push({ label: 'CO State SALT Add-Back (Form DR 0104)', amount: coSaltAddBack, sourceId: 'auto-state-co-salt-addback' });
        if (stateLtcgExclusion > 0)
            modifications.push({ label: `${residentState} LTCG Exclusion`, amount: -stateLtcgExclusion, sourceId: `auto-state-${residentState.toLowerCase()}-ltcg-excl` });
        if (fedTaxSubtraction > 0)
            modifications.push({ label: `${residentState} Federal Tax Paid Deduction`, amount: -fedTaxSubtraction, sourceId: `auto-state-${residentState.toLowerCase()}-fed-tax-ded` });
        if (njPropertyTaxDed > 0)
            modifications.push({ label: 'NJ Property Tax Deduction (Cap $15,000)', amount: -njPropertyTaxDed, sourceId: `auto-state-${residentState.toLowerCase()}-prop-tax-ded` });
        const preModResidentWages = residentTotalWages;
        residentTotalWages = Math.max(0, residentTotalWages + hsaAddBack + coSaltAddBack - stateLtcgExclusion - fedTaxSubtraction - njPropertyTaxDed);
        let baseStdDed = residentRule.standardDeduction[effectiveStatus] || 0;
        if (residentState === 'MD') {
            const mdMin = effectiveStatus === 'married_joint' ? 3650 : 1800;
            const mdMax = effectiveStatus === 'married_joint' ? 5450 : 2700;
            baseStdDed = Math.min(mdMax, Math.max(mdMin, Math.round(residentTotalWages * 0.15)));
        }
        else if (residentState === 'LA' && year >= 2025) {
            baseStdDed = effectiveStatus === 'married_joint' ? 25000 : 12500;
        }
        else if (residentState === 'DE' && (Number(state.dependents?.age65OrBlindCount) || 0) > 0) {
            baseStdDed += Math.min(2, Number(state.dependents?.age65OrBlindCount) || 0) * 2500;
        }
        else if (residentState === 'WI') {
            const wiPhaseStart = effectiveStatus === 'married_joint' ? 26360 : 18220;
            const wiPhaseRate = effectiveStatus === 'married_joint' ? 0.19778 : 0.12;
            baseStdDed = Math.max(0, Math.round(baseStdDed - Math.max(0, residentTotalWages - wiPhaseStart) * wiPhaseRate));
        }
        // Support State Itemized Deductions (e.g., NY Form IT-196, CA Schedule CA uncapped property tax, DC, MD, VA)
        let stateItemizedDed = 0;
        if (itemizedCalc && (residentState === 'NY' || residentState === 'CA' || residentState === 'DC' || residentState === 'MD' || residentState === 'VA')) {
            const rawPropTax = Number(state.itemizedDeductions?.realEstateTax) || 0;
            const propTax = residentState === 'CA' ? rawPropTax : Math.min(10000, rawPropTax);
            stateItemizedDed = itemizedCalc.allowableMedical + propTax + itemizedCalc.mortgage + itemizedCalc.charity;
        }
        const useStateItemized = state.deductionMethod !== 'standard' && stateItemizedDed > baseStdDed;
        const resSpList = (state.statePanels || []).filter(p => p.state.toUpperCase() === residentState);
        const isMfj = effectiveStatus === 'married_joint';
        const evalStatePanelAmt = (p) => {
            const amt = Math.max(0, Number(p.amount) || 0);
            switch (p.itemKey) {
                case 'ma-rent-deduction': return Math.min(4000, Math.round(amt * 0.5 * 100) / 100);
                case 'ma-commuter-deduction': return Math.min(750, Math.max(0, amt - 150));
                case 'ny-529-deduction': return Math.min(isMfj ? 10000 : 5000, amt);
                case 'ny-tuition-credit': return Math.min(400, Math.round(amt * 0.04 * 100) / 100);
                case 'nj-property-tax-deduction': return Math.min(15000, amt);
                case 'dc-529-deduction': return Math.min(isMfj ? 8000 : 4000, amt);
                case 'oh-bid': return Math.min(250000, amt);
                case 'in-renters-deduction': return Math.min(3000, amt);
                case 'in-529-credit': return Math.min(1500, Math.round(amt * 0.20 * 100) / 100);
                case 'wi-school-prop-credit': return Math.min(300, Math.round(amt * 0.12 * 100) / 100);
                case 'ct-property-tax-credit': return Math.min(300, amt);
                case 'va-529-deduction': return Math.min(4000, amt);
                case 'ut-my529-credit': return Math.round(amt * 0.0455 * 100) / 100;
                case 'al-529-deduction':
                case 'ar-529-deduction':
                case 'ct-529-deduction':
                case 'mi-529-deduction': return Math.min(isMfj ? 10000 : 5000, amt);
                case 'az-529-deduction': return Math.min(isMfj ? 4000 : 2000, amt);
                case 'ga-529-deduction': return Math.min(isMfj ? 8000 : 4000, amt);
                case 'id-529-deduction': return Math.min(isMfj ? 12000 : 6000, amt);
                case 'il-529-deduction':
                case 'ok-529-deduction': return Math.min(isMfj ? 20000 : 10000, amt);
                case 'ks-529-deduction':
                case 'mt-529-deduction': return Math.min(isMfj ? 6000 : 3000, amt);
                case 'md-529-deduction': return Math.min(2500, amt);
                case 'mo-529-deduction': return Math.min(isMfj ? 16000 : 8000, amt);
                case 'ne-529-deduction': return Math.min(effectiveStatus === 'married_separate' ? 5000 : 10000, amt);
                case 'nj-529-deduction': return residentTotalWages <= 200000 ? Math.min(10000, amt) : 0;
                case 'nj-child-credit': return residentTotalWages <= 80000 ? Math.min(1000 * Math.max(1, Number(state.dependents?.childrenCount) || 0), amt) : 0;
                case 'nj-medical-2pct': return Math.max(0, Math.round((amt - residentTotalWages * 0.02) * 100) / 100);
                case 'ga-child-care-credit': return Math.round(amt * 0.30 * 100) / 100;
                case 'ok-child-care-credit': return Math.round(amt * 0.20 * 100) / 100;
                case 'mt-elderly-homeowner-credit': return Math.min(1150, amt);
                case 'or-529-credit': return Math.min(isMfj ? 340 : 170, amt);
                case 'ca-renters-credit': return Math.min(isMfj ? 120 : 60, amt);
                case 'sc-two-wage-earner-credit': return Math.min(350, amt);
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
        const STATE_PERSONAL_EXEMPTION = {
            AL: 1500, CT: 15000, HI: 1144, IL: 2775, IN: 1000, KS: 9160,
            MD: 3200, ME: 5000, MI: 5600, MS: 6000, NJ: 1000, OH: 2400,
            OK: 1000, RI: 4900, VA: 930, VT: 5100, WI: 700, WV: 2000
        };
        const STATE_DEPENDENT_EXEMPTION = {
            NY: 1000, NJ: 1500, IL: 2775, MA: 1000, MI: 5600, MD: 3200, GA: 4000,
            IN: 1500, MN: 5050, SC: 4610, VA: 930, WV: 2000, OH: 2400, OK: 1000,
            RI: 4900, VT: 5100, WI: 700, KS: 2320
        };
        const numChildrenDep = Number(state.dependents?.childrenCount) || 0;
        const totalDependents = numChildrenDep + (Number(state.dependents?.otherDependentsCount) || 0);
        let personalExemp = STATE_PERSONAL_EXEMPTION[residentState] ? (isMfj ? 2 : 1) * STATE_PERSONAL_EXEMPTION[residentState] : 0;
        if (residentState === 'CT') {
            const ctBase = isMfj ? 24000 : 15000;
            const ctThresh = isMfj ? 48000 : 30000;
            personalExemp = Math.max(0, ctBase - Math.max(0, residentTotalWages - ctThresh));
        }
        else if (residentState === 'IL' && residentTotalWages > (isMfj ? 500000 : 250000)) {
            personalExemp = 0;
        }
        const depExemp = totalDependents > 0 && STATE_DEPENDENT_EXEMPTION[residentState]
            ? totalDependents * STATE_DEPENDENT_EXEMPTION[residentState]
            : 0;
        let stateExemptionAmount = personalExemp + depExemp;
        if (residentState === 'NC' && numChildrenDep > 0) {
            const ncPerChild = residentTotalWages <= (isMfj ? 40000 : 20000) ? 3000 : (residentTotalWages <= (isMfj ? 100000 : 50000) ? 1500 : 500);
            stateExemptionAmount += numChildrenDep * ncPerChild;
        }
        const resStdDed = (useStateItemized ? stateItemizedDed : baseStdDed) + resSpItem;
        const resAdjustedIncome = Math.max(0, residentTotalWages + resSpOther - resSpAdj);
        const resTaxable = Math.max(0, resAdjustedIncome - resStdDed - stateExemptionAmount);
        let resTentativeTax = 0;
        let resBrackets = [];
        if (residentState === 'LA' && year >= 2025) {
            resTentativeTax = resTaxable * 0.03;
        }
        else if (residentState === 'IA' && year >= 2025) {
            resTentativeTax = resTaxable * 0.038;
        }
        else if (residentState === 'NC' && year >= 2025) {
            resTentativeTax = resTaxable * 0.0425;
        }
        else if (residentRule.isFlat) {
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
        if (residentState === 'MA' && stGain > 0 && resTaxable > 0) {
            const stcgSur = Math.round(Math.min(stGain, resTaxable) * 0.035 * 100) / 100;
            surchargeAmount += stcgSur;
            surchargeLabel = 'MA +3.5% Short-Term Capital Gains Surcharge';
            resTentativeTax += stcgSur;
        }
        if (residentState === 'MA' && resTaxable > 1053750) {
            const mhSur = Math.round((resTaxable - 1053750) * 0.04 * 100) / 100;
            surchargeAmount += mhSur;
            surchargeLabel = surchargeLabel ? `${surchargeLabel} + 4% Millionaire Surtax` : 'MA 4% Fair Share Millionaire Surtax';
            resTentativeTax += mhSur;
        }
        // California 1% Mental Health Services Tax on CA taxable income exceeding $1,000,000:
        if (residentState === 'CA' && resTaxable > 1000000) {
            surchargeAmount = Math.round((resTaxable - 1000000) * 0.01 * 100) / 100;
            surchargeLabel = 'CA 1% Mental Health Services Tax (Over $1M)';
            resTentativeTax += surchargeAmount;
        }
        let stateCreditAmount = 0;
        let stateCreditLabel = '';
        // Illinois 5% Property Tax Credit (Schedule ICR):
        if (residentState === 'IL' && (Number(state.itemizedDeductions?.realEstateTax) || 0) > 0) {
            stateCreditAmount = Math.round((Number(state.itemizedDeductions?.realEstateTax) || 0) * 0.05 * 100) / 100;
            stateCreditLabel = 'IL 5% Property Tax Credit (Schedule ICR)';
            resTentativeTax = Math.max(0, resTentativeTax - stateCreditAmount);
        }
        resTentativeTax = Math.round(resTentativeTax * 100) / 100;
        // Local / Municipal / County Piggyback Income Tax (NYC, Yonkers, MD County Tax, PA Local/Philly, OH/IN/KY/MI/MO/DE/AL Local):
        let localTaxLiability = 0;
        let localBrackets = [];
        let localRuleLabel = '';
        if (residentState === 'NY' && resRaw.hasNycLocality) {
            const nycBList = NYC_LOCAL_BRACKETS[effectiveStatus] || NYC_LOCAL_BRACKETS.single;
            localTaxLiability = Math.round(computeStateTaxFromBrackets(resTaxable, nycBList) * 100) / 100;
            localBrackets = computeStateBracketDetails(resTaxable, nycBList);
            localRuleLabel = 'NYC Municipal Resident Tax Brackets';
        }
        else if (residentState === 'NY' && resRaw.hasYonkersLocality) {
            localTaxLiability = Math.round(resTentativeTax * 0.1675 * 100) / 100; // Yonkers 16.75% resident surcharge
            localRuleLabel = 'Yonkers Resident Surcharge (16.75% of NY State Tax)';
        }
        else if (residentState === 'MD') {
            // Maryland mandatory County Piggyback Income Tax (uses Box 19 local withholding or standard 3.20% county rate when local wages/withholding present)
            if (resRaw.localWithheld > 0 || resRaw.localWages > 0) {
                localTaxLiability = Math.round(resTaxable * 0.032 * 100) / 100;
                localRuleLabel = 'MD County Piggyback Income Tax (3.20%)';
            }
        }
        else if (resRaw.localWithheld > 0 && ['PA', 'OH', 'IN', 'KY', 'MI', 'MO', 'DE', 'AL', 'OR'].includes(residentState)) {
            localTaxLiability = resRaw.localWithheld;
            localRuleLabel = `${residentState} Local / Municipal Tax (W-2 Box 19)`;
        }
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
        const STATE_EITC_MULTIPLIERS = {
            NY: 0.30, NJ: 0.40, DC: 0.70, MI: 0.30, IL: 0.20, MA: 0.40, CT: 0.40,
            MD: 0.45, VA: 0.20, ME: 0.25, NM: 0.25, RI: 0.16, IA: 0.15, KS: 0.17,
            IN: 0.10, NE: 0.10, LA: 0.05, SC: 1.25, VT: 0.38, CO: 0.38, OR: 0.09,
            CA: 0.45
        };
        const stateEitcRate = STATE_EITC_MULTIPLIERS[residentState] || 0;
        const stateEitcAmount = federalEitc > 0 && stateEitcRate > 0 && (residentState !== 'CA' || resAdjustedIncome <= 31950)
            ? Math.round(federalEitc * stateEitcRate * 100) / 100
            : 0;
        // Personal & Dependent Exemption Credits + State Child Credits + Poverty Forgiveness
        const taxPayerCount = isMfj ? 2 : 1;
        let stateExemptionCredit = 0;
        if (residentState === 'CA') {
            const caPhaseoutThresh = isMfj ? 474075 : 237035;
            const caRawExemp = taxPayerCount * 144 + totalDependents * 446;
            const caReduction = resAdjustedIncome > caPhaseoutThresh ? Math.ceil((resAdjustedIncome - caPhaseoutThresh) / 2500) * 6 * (taxPayerCount + totalDependents) : 0;
            stateExemptionCredit = Math.max(0, caRawExemp - caReduction);
        }
        else if (residentState === 'AZ' && totalDependents > 0) {
            stateExemptionCredit = numChildrenDep * 100 + (Number(state.dependents?.otherDependentsCount) || 0) * 25;
        }
        else if (residentState === 'AR') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 29;
        }
        else if (residentState === 'DE') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 110;
        }
        else if (residentState === 'ID') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 120 + numChildrenDep * 205;
        }
        else if (residentState === 'IA') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 40;
        }
        else if (residentState === 'NE') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 157;
        }
        else if (residentState === 'OR') {
            stateExemptionCredit = (taxPayerCount + totalDependents) * 249 + (numChildrenDep > 0 && resAdjustedIncome <= 30000 ? numChildrenDep * 1000 : 0);
        }
        else if (residentState === 'UT') {
            const utBase = Math.round(((itemizedCalc?.chosenDeduction || 14600) + totalDependents * 2000) * 0.06 * 100) / 100;
            const utThresh = isMfj ? 33364 : 16682;
            const utPhase = Math.max(0, (resAdjustedIncome - utThresh) * 0.013);
            stateExemptionCredit = Math.max(0, Math.round((utBase - utPhase) * 100) / 100);
        }
        else if (residentState === 'MA' && totalDependents > 0) {
            stateExemptionCredit = totalDependents * 440;
        }
        else if (residentState === 'NY' && numChildrenDep > 0 && resAdjustedIncome <= (isMfj ? 110000 : 75000)) {
            stateExemptionCredit = numChildrenDep * 330;
        }
        else if (residentState === 'MN' && numChildrenDep > 0 && resAdjustedIncome <= 35000) {
            stateExemptionCredit = numChildrenDep * 1750;
        }
        else if (residentState === 'NM' && numChildrenDep > 0 && resAdjustedIncome <= 75000) {
            stateExemptionCredit = numChildrenDep * 600;
        }
        else if (residentState === 'VT' && numChildrenDep > 0 && resAdjustedIncome <= 125000) {
            stateExemptionCredit = numChildrenDep * 1000;
        }
        else if (residentState === 'KY' && resAdjustedIncome > 0 && resAdjustedIncome <= 15060 + totalDependents * 5380) {
            stateExemptionCredit = resTentativeTax; // KY Family Size Tax Credit 100%
        }
        const netStateOnlyLiability = Math.max(0, Math.round((resTentativeTax - totalOtherStateCredit - resSpCred - stateEitcAmount - stateExemptionCredit) * 100) / 100);
        const finalResLiability = Math.round((netStateOnlyLiability + localTaxLiability) * 100) / 100;
        const totalResWithholding = localTaxLiability > 0 ? (resWithholding + resLocalTax) : resWithholding;
        const resNetDiff = Math.round((totalResWithholding - finalResLiability) * 100) / 100;
        const resIsRefund = resNetDiff >= 0;
        const resNetOutcome = Math.abs(resNetDiff);
        const isNycReturn = residentState === 'NY' && resRaw.hasNycLocality && localTaxLiability > 0;
        const formLabel = isNycReturn
            ? `${residentRule.formResident} (NY State + NYC Local Tax)`
            : residentRule.formResident;
        let pluggedStr = '';
        if (isNycReturn) {
            pluggedStr = `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)}${useStateItemized ? ' (Form IT-196 Itemized)' : ''} = ${formatCurrency(resTaxable)} ➔ NY State Tax: ${formatCurrencyExact(resTentativeTax)}${totalOtherStateCredit > 0 ? ` − ${creditedStates.map(c => c.fromState).join('/')} Credit: ${formatCurrencyExact(totalOtherStateCredit)}` : ''} + NYC Local Tax: ${formatCurrencyExact(localTaxLiability)} = ${formatCurrencyExact(finalResLiability)}`;
        }
        else if (localTaxLiability > 0) {
            pluggedStr = `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)} = ${formatCurrency(resTaxable)} ➔ State Tax: ${formatCurrencyExact(netStateOnlyLiability)} + Local Tax: ${formatCurrencyExact(localTaxLiability)} = ${formatCurrencyExact(finalResLiability)}`;
        }
        else if (creditedStates.length > 0) {
            pluggedStr = `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)} = ${formatCurrency(resTaxable)} ➔ Tentative Tax: ${formatCurrencyExact(resTentativeTax)} − ${creditedStates.map(c => c.fromState).join('/')} Credit: ${formatCurrencyExact(totalOtherStateCredit)} = ${formatCurrencyExact(finalResLiability)}`;
        }
        else {
            pluggedStr = `Taxable: ${formatCurrency(residentTotalWages)} − ${formatCurrency(resStdDed)} = ${formatCurrency(resTaxable)} ➔ State Tax Liability = ${formatCurrencyExact(finalResLiability)}`;
        }
        residentReturn = {
            result: finalResLiability,
            state: residentState,
            stateName: isNycReturn ? 'New York State & NYC' : residentRule.name,
            residentStatus: 'resident',
            formName: formLabel,
            hasIncomeTax: true,
            stateWages: residentTotalWages,
            stateStandardDeduction: resStdDed,
            stateTaxableIncome: resTaxable,
            stateTaxBeforeCredit: resTentativeTax,
            creditForOtherStates: totalOtherStateCredit,
            creditedStates,
            reciprocityExemption: false,
            stateTaxLiability: finalResLiability,
            localTaxLiability,
            stateWithholding: totalResWithholding,
            localTaxWithheld: resLocalTax,
            netOutcome: resNetOutcome,
            isRefund: resIsRefund,
            isFlat: residentRule.isFlat,
            flatRate: residentRule.flatRate,
            brackets: resBrackets,
            localBrackets,
            localRuleLabel,
            modifications,
            baseStdDeduction: baseStdDed,
            stateItemizedAmount: stateItemizedDed,
            stateItemizedUsed: useStateItemized,
            statePanelOtherIncome: resSpOther,
            statePanelAdjustments: resSpAdj,
            statePanelItemized: resSpItem,
            statePanelCredits: resSpCred,
            surchargeAmount,
            surchargeLabel,
            stateCreditAmount,
            stateCreditLabel,
            stateExemptionAmount,
            stateExemptionCredit,
            stateEitcAmount,
            stateEitcRate,
            sourceFields: [
                ...resRaw.sourceFieldIds,
                ...creditedStates.map(c => `calc-state-${c.fromState.toLowerCase()}-liability`)
            ],
            generalFormula: isNycReturn
                ? `${residentRule.formResident}: Total NY/NYC Tax = max(0, NY State Tax − OSTC Credit) + NYC Municipal Resident Tax`
                : `${residentRule.formResident}: Net State Tax = max(0, (State Wages − Standard Deduction) × Rates − Other State Tax Credit)`,
            pluggedFormula: pluggedStr
        };
    }
    // Combined list of all state returns: resident state first, then non-resident states
    const allStateReturns = [residentReturn, ...nonResidentReturns];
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
        if (sr.supported === false) {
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
        lines.push({
            jurisdiction: `${sr.stateName} (${sr.residentStatus === 'resident' ? 'Resident' : 'Nonresident'})`,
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
    const grandTotalNet = Math.round((federalNetDifference + totalStateNet) * 100) / 100;
    const isGrandTotalRefund = grandTotalNet >= 0;
    const unifiedSummaryCalc = {
        result: Math.abs(grandTotalNet),
        lines,
        federalNet: federalNetDifference,
        federalIsRefund,
        totalStateWithholding,
        totalStateLiability,
        totalStateNet,
        grandTotalNet,
        isGrandTotalRefund,
        sourceFields: [
            'calc-final-verdict',
            ...allStateReturns.map(s => `calc-state-${s.state.toLowerCase()}-outcome`)
        ],
        generalFormula: 'Grand Total Net Outcome = Federal Net (Withholding − Tax) + ∑ State Nets (Withholding − Tax)',
        pluggedFormula: `Grand Total = ${federalNetDifference >= 0 ? `+${formatCurrencyExact(federalNetDifference)}` : `-${formatCurrencyExact(Math.abs(federalNetDifference))}`} (Federal) + ${totalStateNet >= 0 ? `+${formatCurrencyExact(totalStateNet)}` : `-${formatCurrencyExact(Math.abs(totalStateNet))}`} (States) = ${grandTotalNet >= 0 ? `+${formatCurrencyExact(grandTotalNet)}` : `-${formatCurrencyExact(Math.abs(grandTotalNet))}`}`
    };
    return { stateReturnsCalc: allStateReturns, unifiedSummaryCalc };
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
    const total1099K = sources.filter(s => s.type === '1099-K').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const totalSchedF = sources.filter(s => s.type === 'Schedule F').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const totalNecGross = totalNecOnly + total1099K + totalSchedF;
    const schedCExp = Math.max(0, Number(state.otherIncome?.scheduleCExpenses) || 0);
    const netNec = Math.max(0, totalNecGross - schedCExp);
    const totalOther1099 = sources
        .filter(s => !['1099-INT', '1099-DIV', '1099-NEC', '1099-K', 'Schedule F', 'SSA-1099', 'Schedule K-1'].includes(s.type))
        .reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const k1Total = sources.filter(s => s.type === 'Schedule K-1').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const ssaGross = sources.filter(s => s.type === 'SSA-1099').reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const alimonyRec = Math.max(0, Number(state.otherIncome?.alimonyReceived) || 0);
    const unreportedTips = Math.max(0, Number(state.otherIncome?.unreportedTips) || 0);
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
    const adjSeHealth = Math.max(0, Number(state.adjustments?.seHealthInsurance) || 0);
    const adjAlimony = Math.max(0, Number(state.adjustments?.alimonyPaid) || 0);
    const adjMilitary = Math.max(0, Number(state.adjustments?.militaryMoving) || 0);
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
        (Number(state.dependents?.adoptionCredit) || 0) > 0 ||
        (Number(state.dependents?.elderlyDisabledCredit) || 0) > 0 ||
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
                isSetUp: alimonyRec !== 0,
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
            { label: 'SE Health Insurance', sign: '+', amount: adjSeHealth, amountFormatted: formatCurrency(adjSeHealth), isSetUp: adjSeHealth !== 0, targetElementId: 'input-adj-se-health', panelKey: 'adj-se-health', panelSection: 'adjustments' },
            { label: 'Alimony Paid', sign: '+', amount: adjAlimony, amountFormatted: formatCurrency(adjAlimony), isSetUp: adjAlimony !== 0, targetElementId: 'input-adj-alimony', panelKey: 'adj-alimony', panelSection: 'adjustments' },
            { label: 'Military Moving Expenses (Form 3903)', sign: '+', amount: adjMilitary, amountFormatted: formatCurrency(adjMilitary), isSetUp: adjMilitary !== 0, targetElementId: 'input-adj-military-moving', panelKey: 'adj-military-moving', panelSection: 'adjustments' },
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
        const casualtyRaw = Math.max(0, Number(state.itemizedDeductions?.casualtyLoss) || 0);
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
            ...(casualtyRaw > 0 ? [inputNode('casualty_loss', 'input-itemized-casualty', 'Casualty Loss', casualtyRaw, { exact: false, varId: 'casualty_loss' })] : [])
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
                        : (stdRule === 'spouse_itemizes' ? 'Spouse Itemizes on a Separate Return ($0)' : `Filing Status (${filingStatusLabel(state.filingStatus)})`),
                    sign: '+', amount: stdBasic, amountFormatted: formatCurrency(stdBasic), isSetUp: true,
                    targetElementId: stdRule === 'regular' ? 'select-filing-status' : (stdRule === 'dependent' ? 'check-taxpayer-claimable' : 'check-spouse-itemizes')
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
        const adoptionTotal = Math.min(rules.adoptionCreditMax, Math.max(0, Number(state.dependents?.adoptionCredit) || 0));
        const adoptionRefundable = cr.adoptionCreditRefundable || 0;
        const adoption = Math.round((adoptionTotal - adoptionRefundable) * 100) / 100;
        const elderly = Math.max(0, Number(state.dependents?.elderlyDisabledCredit) || 0);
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
        const unreportedTipsFica = ot.form4137?.['13'] ?? Math.round(unreportedTips * 0.0765 * 100) / 100;
        const householdTax = Math.max(0, Number(state.dependents?.householdEmploymentTax) || 0);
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
            otherTaxNodes.push(opNode('line-early-dist-tax', 'Form 5329 Early Distribution Penalty', 'mul', [
                inputNode('early-dist-amt', 'section-federal-other-income', 'Early 1099-R Distribution', ot.earlyDist1099RTotal ?? 0),
                constNode('early-dist-rate', '10% Penalty Rate', 0.10, 'percent')
            ], { value: ot.earlyDistributionPenaltyTax, expandIntermediate: true }));
        }
        if (unreportedTipsFica > 0) {
            otherTaxNodes.push(opNode('line-unreported-tips-tax', 'Form 4137 Unreported Tips FICA', 'mul', [
                inputNode('tips-amt', 'input-unreported-tips', 'Unreported Tips', unreportedTips, { varId: 'unreported_tips_tax' }),
                constNode('tips-fica-rate', '7.65% FICA Rate', 0.0765, 'percent')
            ], { value: unreportedTipsFica, expandIntermediate: true }));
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
                stepLabel: `${sr.stateName} • ${sr.residentStatus === 'resident' ? 'Resident Return' : 'Nonresident Return'}`,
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
    // Special Case: DC Form D-30 Unincorporated Business Franchise Tax
    if (sr.d30Details) {
        const d30 = sr.d30Details;
        const netRentalNode = inputNode('dc-d30-net-rental', 'calc-schedule-e', 'DC Net Rental Income', d30.netRental);
        const salaryAllowNode = opNode('line-dc-d30-salary', '30% Salary Allowance', 'mul', [
            netRentalNode,
            constNode('dc-d30-sal-pct', '30% Allowance', 0.30, 'percent')
        ], { value: d30.salaryAllowance, expandIntermediate: true });
        const dedTotalNode = opNode('line-dc-d30-ded', 'D-30 Total Deductions', 'add', [
            salaryAllowNode,
            constNode('dc-d30-exemp', 'Specific Exemption', d30.specificExemption)
        ], { expandIntermediate: true });
        const taxableUbtNode = opNode('line-dc-d30-taxable', 'DC Taxable UBT', 'max', [
            constNode('dc-d30-zero', '$0', 0),
            opNode('dc-d30-diff', 'Net Rental − Deductions', 'sub', [netRentalNode, dedTotalNode])
        ], { value: sr.stateTaxableIncome, formLineLabel: 'Form D-30 Line 35' });
        const panel1 = {
            id: taxableId,
            stepLabel: `${sr.stateName} • Deductions & Taxable UBT`,
            title: 'DC Form D-30 Deductions & Taxable Income',
            hasImpact: true,
            lines: compileFormulaToLines(taxableUbtNode, vars),
            variables: vars,
            sourceIds: ['calc-schedule-e']
        };
        const rawUbtTaxNode = opNode('line-dc-d30-raw-tax', 'Raw UBT Tax', 'mul', [
            inputNode('dc-d30-taxable-ref', taxableId, 'DC Taxable UBT', sr.stateTaxableIncome),
            constNode('dc-d30-rate', '8.25% UBT Rate', 0.0825, 'percent')
        ], { value: d30.rawUbtTax, expandIntermediate: true });
        const finalUbtNode = d30.grossReceipts > 12000
            ? opNode('line-dc-d30-liability', 'DC UBT Tax Liability', 'max', [
                constNode('dc-d30-min', 'Minimum Tax', 250),
                rawUbtTaxNode
            ], { value: sr.stateTaxLiability, expandIntermediate: true })
            : opNode('line-dc-d30-liability', 'DC UBT Tax Liability (Gross ≤ $12k)', 'mul', [
                rawUbtTaxNode,
                constNode('dc-d30-exempt-mult', 'Exempt Under $12k', 0, 'number')
            ], { value: 0, expandIntermediate: true });
        const dcOutcomeNode = opNode('line-dc-d30-outcome', 'Net Outcome', 'sub', [
            inputNode('dc-d30-wh', `state-group-${stateKey}`, 'DC Withholding', sr.stateWithholding, { varId: 'state_withholding' }),
            finalUbtNode
        ], { value: sr.stateWithholding - sr.stateTaxLiability, formLineLabel: sr.formName });
        const panel2 = {
            id: cardId,
            stepLabel: `${sr.stateName} • UBT Tax & Net Outcome`,
            title: sr.formName,
            hasImpact: true,
            isOutput: true,
            lines: compileFormulaToLines(dcOutcomeNode, vars),
            variables: vars,
            sourceIds: [taxableId]
        };
        return [panel1, panel2];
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
    // PANEL 3: Local / Municipal Tax (NYC, Yonkers, MD County, etc.)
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
        else if (sr.state === 'NY' && sr.localRuleLabel?.includes('Yonkers')) {
            const yonkersNode = opNode(`line-state-${stateKey}-local`, 'Yonkers Resident Surcharge', 'mul', [
                inputNode(`st-yonk-base-${stateKey}`, tentativeId, `${sr.state} Tentative Tax`, sr.stateTaxBeforeCredit),
                constNode(`st-yonk-rate-${stateKey}`, '16.75% Yonkers Rate', 0.1675, 'percent')
            ], { value: sr.localTaxLiability, formLineLabel: 'Yonkers Local Tax' });
            p3Lines = compileFormulaToLines(yonkersNode, vars);
        }
        else if (sr.state === 'MD') {
            const mdLocalNode = opNode(`line-state-${stateKey}-local`, 'MD County Piggyback Tax', 'mul', [
                incRef,
                constNode(`st-md-local-rate-${stateKey}`, '3.20% County Rate', 0.032, 'percent')
            ], { value: sr.localTaxLiability, formLineLabel: 'MD County Tax' });
            p3Lines = compileFormulaToLines(mdLocalNode, vars);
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
