/**
 * Form 1040-ES, Estimated Tax for Individuals: the worksheet for the year after the return, the required annual payment,
 * and the amount and date of each payment (WP-F8).
 *
 * Sources, read 2026-12-28: Form 1040-ES (2025) and (2026), the Estimated Tax Worksheet, the Self-Employment Tax and
 * Deduction Worksheet, the instructions for lines 7, 9, 10 and 12b and Payment Due Dates; Pub. 505 (2026) chapter 2
 * (Worksheets 2-1, 2-7 and 2-12). The 2027 Form 1040-ES is not out: 2027 uses the lines of the 2026 form with the 2027
 * amounts of Rev. Proc. 2026-35 (tax rates, capital gain rates, standard deduction), the social security wage base of
 * Pub. 15 (2027), and the due dates of IRC 6654(c)(2) moved off weekends and holidays by IRC 7503.
 *
 * Every expected amount left empty is taken from this year's return ("use your 2025 return as a guide").
 */
import { dateInWords, dollarsAndCents } from './amount-text.js';
import type { CoreFilingStatus } from './tax-engine.js';
import type { BracketDef, FilingStatus, NextYearEstimatedTaxFacts, TaxYear } from './types.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const amount = (v: unknown) => Math.max(0, Number(v) || 0);
const isTyped = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));

type AmountsByFilingStatus = Record<CoreFilingStatus, number>;
export interface EstimatedTaxYearFigures {
  brackets: Record<CoreFilingStatus, BracketDef[]>;
  capitalGainBrackets: Record<CoreFilingStatus, BracketDef[]>;
  standardDeduction: AmountsByFilingStatus;
  additionalStandardDeduction: { unmarried: number; married: number };
  dependentStandardDeduction: { minimum: number; earnedIncomeAddOn: number };
  socialSecurityWageBase: number;
}

const ORDINARY_RATES = [0.10, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];
const bracketsFromStarts = (rates: number[], starts: number[]): BracketDef[] =>
  starts.map((min, i) => ({ rate: rates[i], min, max: i + 1 < starts.length ? starts[i + 1] : Infinity }));

/** 2027: Rev. Proc. 2026-35 sections 3.01, 3.03 and 3.15; Pub. 15 (2027). */
export const ESTIMATED_TAX_FIGURES_2027: EstimatedTaxYearFigures = {
  brackets: {
    single: bracketsFromStarts(ORDINARY_RATES, [0, 12800, 52025, 109125, 208325, 264550, 661375]),
    married_joint: bracketsFromStarts(ORDINARY_RATES, [0, 25600, 104050, 218250, 416650, 529100, 793650]),
    married_separate: bracketsFromStarts(ORDINARY_RATES, [0, 12800, 52025, 109125, 208325, 264550, 396825]),
    head_of_household: bracketsFromStarts(ORDINARY_RATES, [0, 18250, 69650, 109100, 208300, 264550, 661350]),
  },
  capitalGainBrackets: {
    single: bracketsFromStarts([0, 0.15, 0.20], [0, 51050, 563200]),
    married_joint: bracketsFromStarts([0, 0.15, 0.20], [0, 102100, 633600]),
    married_separate: bracketsFromStarts([0, 0.15, 0.20], [0, 51050, 316800]),
    head_of_household: bracketsFromStarts([0, 0.15, 0.20], [0, 68350, 598400]),
  },
  standardDeduction: { single: 16600, married_joint: 33200, married_separate: 16600, head_of_household: 24925 },
  additionalStandardDeduction: { unmarried: 2100, married: 1700 },
  dependentStandardDeduction: { minimum: 1400, earnedIncomeAddOn: 500 },
  socialSecurityWageBase: 192300,
};

interface PaymentDates {
  dueDates: [string, string, string, string];
  /** Return filed and all tax paid by this date: the January payment is not needed. */
  fileByToSkipJanuaryPayment: string;
  /** Farmers and fishers: return filed and all tax paid by this date: no estimated payment is needed. */
  farmersFileBy: string;
}
/** By the year the estimated tax is for. 2025 and 2026 as printed. 2028: January 15 is a Saturday and January 17 a holiday. */
export const ESTIMATED_TAX_PAYMENT_DATES: Record<number, PaymentDates> = {
  2025: { dueDates: ['2025-04-15', '2025-06-16', '2025-09-15', '2026-01-15'], fileByToSkipJanuaryPayment: '2026-02-02', farmersFileBy: '2026-03-02' },
  2026: { dueDates: ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15'], fileByToSkipJanuaryPayment: '2027-02-01', farmersFileBy: '2027-03-01' },
  2027: { dueDates: ['2027-04-15', '2027-06-15', '2027-09-15', '2028-01-18'], fileByToSkipJanuaryPayment: '2028-01-31', farmersFileBy: '2028-03-01' },
};

/** What this year's return gives for the lines left empty. */
export interface AmountsOfThisYearsReturn {
  filingStatus: FilingStatus;
  adjustedGrossIncome: number;
  itemizes: boolean;
  itemizedDeductions: number;
  charitableDeductionWithoutItemizing: number;
  ageOrBlindnessBoxes: number;
  claimedAsDependent: boolean;
  earnedIncome: number;
  standardDeductionIsZero: boolean;
  qualifiedBusinessIncomeDeduction: number;
  scheduleOneADeductions: number;
  qualifiedDividends: number;
  scheduleDLine15: number;
  scheduleDLine16: number;
  scheduleDLine18: number;
  scheduleDLine19: number;
  alternativeMinimumTax: number;
  childInterestAndDividendTaxForm8814: number;
  creditsAllowedAgainNextYear: number;
  creditsThatEnded: number;
  selfEmploymentTax: number;
  householdEmploymentTax: number;
  otherTaxesWithoutHousehold: number;
  refundableCredits: number;
  incomeTaxWithheld: number;
  /** "Figuring your 2025 tax" in the line 12b instructions. */
  taxForPriorYearRule: number;
  overpaymentAppliedToNextYear: number;
  usesSpecialTaxMethod: boolean;
}

export interface ExpectedTaxableAmounts {
  taxableIncome: number;
  qualifiedDividends: number;
  scheduleDLine15: number;
  scheduleDLine16: number;
  scheduleDLine18: number;
  scheduleDLine19: number;
  brackets: BracketDef[];
  ltcgBrackets: BracketDef[];
}

export type EstimatedTaxOutcome = 'payments_required' | 'withholding_covers_required_payment' | 'expected_balance_under_1000';

export interface EstimatedTaxPaymentDue { dueDate: string; amountRequired: number; overpaymentApplied: number; amountToPay: number }

export interface Form1040EsResult {
  /** The year the estimated tax is for. */
  year: number;
  filingStatus: FilingStatus;
  outcome: EstimatedTaxOutcome;
  lines: Record<string, number>;
  selfEmploymentWorksheets: Record<string, number>[];
  /** Pub. 505 Worksheet 2-12, when the estimate changed during the year or the first payment is not due in April. */
  amendedWorksheet?: Record<string, number>;
  payments: EstimatedTaxPaymentDue[];
  notes: string[];
}

export function hasNextYearEstimatedTaxFacts(facts: NextYearEstimatedTaxFacts | undefined): boolean {
  return !!facts && Object.values(facts).some(v => v !== undefined && v !== null && v !== '' && v !== false);
}

const coreStatus = (s: FilingStatus): CoreFilingStatus => (s === 'qualifying_surviving_spouse' ? 'married_joint' : s) as CoreFilingStatus;

/** The Self-Employment Tax and Deduction Worksheet for one person. */
export function estimatedSelfEmploymentTaxWorksheet(netProfit: number, conservationReservePayments: number, wages: number, wageBase: number): Record<string, number> {
  const L: Record<string, number> = {};
  L['1a'] = cents(amount(netProfit));
  L['1b'] = cents(amount(conservationReservePayments));
  L['2'] = cents(Math.max(0, L['1a'] - L['1b']));
  L['3'] = cents(L['2'] * 0.9235);
  // Schedule SE line 4c: no tax on net earnings under $400 (IRC 1402(b)(2)).
  const taxed = L['3'] >= 400;
  L['4'] = taxed ? cents(L['3'] * 0.029) : 0;
  L['5'] = wageBase;
  L['6'] = cents(amount(wages));
  L['7'] = cents(Math.max(0, L['5'] - L['6']));
  L['8'] = Math.min(L['3'], L['7']);
  L['9'] = taxed ? cents(L['8'] * 0.124) : 0;
  L['10'] = cents(L['4'] + L['9']);
  L['11'] = cents(L['10'] * 0.5);
  return L;
}

export function computeForm1040Es(input: {
  returnYear: TaxYear;
  facts: NextYearEstimatedTaxFacts;
  figures: EstimatedTaxYearFigures;
  thisYear: AmountsOfThisYearsReturn;
  /** Form 1040 line 16 by the Tax Rate Schedules, with the worksheets for dividends and gains. */
  taxOnTaxableIncome: (t: ExpectedTaxableAmounts) => number;
}): Form1040EsResult {
  const { facts, figures, thisYear } = input;
  const year = input.returnYear + 1;
  const dates = ESTIMATED_TAX_PAYMENT_DATES[year];
  const filingStatus = facts.expectedFilingStatus || thisYear.filingStatus;
  const status = coreStatus(filingStatus);
  const joint = filingStatus === 'married_joint';
  const notes: string[] = [];
  const L: Record<string, number> = {};
  const taken: string[] = [];
  const typedOr = (typed: unknown, fromThisYear: number, name: string) => {
    if (isTyped(typed)) return cents(Number(typed));
    if (fromThisYear !== 0) taken.push(name);
    return cents(fromThisYear);
  };

  // Self-employment tax first: its deduction belongs in line 1.
  const typedProfits = [
    { profit: facts.expectedSelfEmploymentProfit, conservation: facts.expectedConservationReservePayments, wages: facts.expectedWagesOfSelfEmployedPerson },
    { profit: joint ? facts.expectedSpouseSelfEmploymentProfit : undefined, conservation: undefined, wages: facts.expectedSpouseWages },
  ];
  const selfEmploymentWorksheets = typedProfits.filter(p => isTyped(p.profit))
    .map(p => estimatedSelfEmploymentTaxWorksheet(Number(p.profit), amount(p.conservation), amount(p.wages), figures.socialSecurityWageBase));

  L['1'] = typedOr(facts.expectedAdjustedGrossIncome, thisYear.adjustedGrossIncome, 'line 1');
  if (selfEmploymentWorksheets.length && isTyped(facts.expectedAdjustedGrossIncome)) {
    notes.push(`Form 1040-ES line 1: the adjusted gross income you enter must already be less half of the expected self-employment tax, ${dollarsAndCents(selfEmploymentWorksheets.reduce((t, w) => t + w['11'], 0))}.`);
  }

  // Line 2a.
  const unmarried = filingStatus === 'single' || filingStatus === 'head_of_household';
  const boxes = isTyped(facts.expectedAgeOrBlindnessBoxes) ? Math.min(4, Math.round(amount(facts.expectedAgeOrBlindnessBoxes))) : thisYear.ageOrBlindnessBoxes;
  const basic = thisYear.claimedAsDependent
    ? Math.min(figures.standardDeduction[status], Math.max(figures.dependentStandardDeduction.minimum, thisYear.earnedIncome + figures.dependentStandardDeduction.earnedIncomeAddOn))
    : figures.standardDeduction[status];
  const standardDeduction = thisYear.standardDeductionIsZero ? 0
    : cents(basic + boxes * (unmarried ? figures.additionalStandardDeduction.unmarried : figures.additionalStandardDeduction.married));
  const charityLimit = year < 2026 ? 0 : joint ? 2000 : 1000;
  const charity = Math.min(charityLimit, isTyped(facts.expectedCharitableGiftsWithoutItemizing)
    ? amount(facts.expectedCharitableGiftsWithoutItemizing) : thisYear.charitableDeductionWithoutItemizing);
  if (isTyped(facts.expectedItemizedDeductions) && Number(facts.expectedItemizedDeductions) > 0) {
    L['2a'] = cents(amount(facts.expectedItemizedDeductions));
    if (L['2a'] < standardDeduction + charity) notes.push(`Form 1040-ES line 2a: the itemized deductions entered are less than the standard deduction of ${dollarsAndCents(standardDeduction)}. Clear the itemized amount to use the standard deduction.`);
  } else if (!isTyped(facts.expectedItemizedDeductions) && thisYear.itemizes && thisYear.itemizedDeductions > standardDeduction + charity) {
    L['2a'] = cents(thisYear.itemizedDeductions);
    taken.push('line 2a');
  } else {
    L['2a'] = cents(standardDeduction + charity);
  }
  L['2b'] = typedOr(facts.expectedQualifiedBusinessIncomeDeduction, thisYear.qualifiedBusinessIncomeDeduction, 'line 2b');
  L['2c'] = typedOr(facts.expectedScheduleOneADeductions, thisYear.scheduleOneADeductions, 'line 2c');
  L['2d'] = cents(L['2a'] + L['2b'] + L['2c']);
  L['3'] = cents(Math.max(0, L['1'] - L['2d']));

  // Line 4, by the Tax Rate Schedules; Pub. 505 Worksheet 2-7 with qualified dividends or a net capital gain.
  const gainTyped = isTyped(facts.expectedNetCapitalGain);
  const gain = amount(facts.expectedNetCapitalGain);
  L['4'] = cents(input.taxOnTaxableIncome({
    taxableIncome: L['3'],
    qualifiedDividends: typedOr(facts.expectedQualifiedDividends, thisYear.qualifiedDividends, 'qualified dividends'),
    scheduleDLine15: gainTyped ? gain : thisYear.scheduleDLine15,
    scheduleDLine16: gainTyped ? gain : thisYear.scheduleDLine16,
    scheduleDLine18: gainTyped ? 0 : thisYear.scheduleDLine18,
    scheduleDLine19: gainTyped ? 0 : thisYear.scheduleDLine19,
    brackets: figures.brackets[status], ltcgBrackets: figures.capitalGainBrackets[status],
  }));
  if (!gainTyped && thisYear.scheduleDLine15 > 0 && thisYear.scheduleDLine16 > 0) taken.push('the net capital gain');
  if (thisYear.usesSpecialTaxMethod) {
    notes.push('Form 1040-ES line 4: this year\'s tax was figured with Form 8615, Schedule J or the Foreign Earned Income Tax Worksheet. The estimate does not use them; see Pub. 505 chapter 2.');
  }
  L['5'] = typedOr(facts.expectedAlternativeMinimumTax, thisYear.alternativeMinimumTax, 'line 5');
  L['6'] = cents(L['4'] + L['5'] + typedOr(facts.expectedOtherLine16Taxes, thisYear.childInterestAndDividendTaxForm8814, 'Form 8814 tax on line 6'));
  L['7'] = typedOr(facts.expectedNonrefundableCredits, thisYear.creditsAllowedAgainNextYear, 'line 7');
  if (!isTyped(facts.expectedNonrefundableCredits) && thisYear.creditsThatEnded > 0) {
    notes.push(`Form 1040-ES line 7: ${dollarsAndCents(thisYear.creditsThatEnded)} of this year's credits is left out, because the clean vehicle and home energy credits can't be claimed for ${year}. If you carry part of one forward, enter your expected credits.`);
  }
  L['8'] = cents(Math.max(0, L['6'] - L['7']));
  L['9'] = selfEmploymentWorksheets.length ? cents(selfEmploymentWorksheets.reduce((t, w) => t + w['10'], 0))
    : typedOr(undefined, thisYear.selfEmploymentTax, 'line 9');
  L['13'] = typedOr(facts.expectedIncomeTaxWithheld, thisYear.incomeTaxWithheld, 'line 13');
  L['11b'] = typedOr(facts.expectedRefundableCredits, thisYear.refundableCredits, 'line 11b');

  // Line 12b: this year's tax, or the amount entered for a change between joint and other returns.
  const thisYearsTax = isTyped(facts.thisYearsTaxForLine12b) ? amount(facts.thisYearsTaxForLine12b) : thisYear.taxForPriorYearRule;
  const higherIncome = thisYear.adjustedGrossIncome > (filingStatus === 'married_separate' ? 75000 : 150000);
  const priorYearLimit = cents(thisYearsTax * (higherIncome && !facts.isFarmerOrFisher ? 1.1 : 1));
  const shareOfExpectedTax = facts.isFarmerOrFisher ? 2 / 3 : 0.9;
  const requiredPayment = (expectedTax: number) => {
    const share = cents(expectedTax * shareOfExpectedTax);
    return facts.thisYearHasNoFullYearReturn ? share : Math.min(share, priorYearLimit);
  };

  // Line 10, Exception 1: household employment taxes count with withholding, or when payments would be required without them.
  const otherTaxes = typedOr(facts.expectedOtherTaxes, thisYear.otherTaxesWithoutHousehold, 'line 10');
  const household = typedOr(facts.expectedHouseholdEmploymentTax, thisYear.householdEmploymentTax, 'household employment tax on line 10');
  const totalWithoutHousehold = cents(Math.max(0, L['8'] + L['9'] + otherTaxes - L['11b']));
  const householdCounts = household > 0 && (L['13'] > 0 || (totalWithoutHousehold >= 1000 && requiredPayment(totalWithoutHousehold) > 0));
  if (household > 0 && !householdCounts) notes.push('Form 1040-ES line 10: household employment taxes are left out, because no tax will be withheld and no estimated tax would be required without them.');
  L['10'] = cents(otherTaxes + (householdCounts ? household : 0));
  L['11a'] = cents(L['8'] + L['9'] + L['10']);
  L['11c'] = cents(Math.max(0, L['11a'] - L['11b']));
  L['12a'] = cents(L['11c'] * shareOfExpectedTax);
  if (!facts.thisYearHasNoFullYearReturn) L['12b'] = priorYearLimit;
  L['12c'] = requiredPayment(L['11c']);
  L['14a'] = cents(L['12c'] - L['13']);
  L['14b'] = cents(L['11c'] - L['13']);

  const jointChanges = !facts.thisYearHasNoFullYearReturn && (thisYear.filingStatus === 'married_joint') !== joint;
  if (jointChanges && !isTyped(facts.thisYearsTaxForLine12b)) {
    notes.push(joint
      ? 'Form 1040-ES line 12b: you will file jointly next year but did not this year. Add the tax of your spouse\'s return for this year and enter the total as this year\'s tax.'
      : 'Form 1040-ES line 12b: you filed jointly this year but will not next year. Only your share of the joint tax counts; figure it by the line 12b instructions and enter it as this year\'s tax.');
  }
  if (taken.length) notes.push(`Form 1040-ES: these amounts are taken from this year's return because you entered nothing: ${taken.join(', ')}. Change any that will be different in ${year}.`);
  if (year === 2025) notes.push('Form 1040-ES for 2025 was printed before the law of July 4, 2025. The standard deduction and the Schedule 1-A deductions here are those of the later law. All 2025 payment dates have passed.');
  if (year === 2027) notes.push('The IRS has not published Form 1040-ES for 2027. This uses the lines of the 2026 form with the 2027 tax rates and standard deduction the IRS has published (Rev. Proc. 2026-35).');
  notes.push('Form 1040-ES is an estimate. This app does not send payments; you pay at IRS.gov/Payments or by mail with a voucher.');

  const result: Form1040EsResult = { year, filingStatus, outcome: 'payments_required', lines: L, selfEmploymentWorksheets, payments: [], notes };
  if (L['14a'] <= 0) { result.outcome = 'withholding_covers_required_payment'; return result; }
  if (L['14b'] < 1000) { result.outcome = 'expected_balance_under_1000'; return result; }

  // Line 15 and the due dates.
  let overpaymentLeft = cents(thisYear.overpaymentAppliedToNextYear);
  const payment = (dueDate: string, amountRequired: number): EstimatedTaxPaymentDue => {
    const overpaymentApplied = Math.min(overpaymentLeft, amountRequired);
    overpaymentLeft = cents(overpaymentLeft - overpaymentApplied);
    return { dueDate, amountRequired, overpaymentApplied, amountToPay: cents(amountRequired - overpaymentApplied) };
  };
  if (facts.isFarmerOrFisher) {
    result.payments = [payment(dates.dueDates[3], cents(Math.max(0, L['14a'] - amount(facts.estimatedPaymentsAlreadyMade))))];
    L['15'] = result.payments[0].amountToPay;
    notes.push(`Form 1040-ES: farmers and fishers pay once, by ${dateInWords(dates.dueDates[3])}. No payment is needed if you file the ${year} return and pay all the tax by ${dateInWords(dates.farmersFileBy)}.`);
    return result;
  }
  if (amount(facts.estimatedPaymentsAlreadyMade) > 0 && !facts.nextPaymentDueMonth) {
    notes.push('Form 1040-ES: you entered estimated tax already paid. Choose when your next payment is due, so that it counts.');
  }
  const firstPayment = { june: 1, september: 2, january: 3 }[facts.nextPaymentDueMonth as 'june' | 'september' | 'january'] || 0;
  if (firstPayment === 0) {
    // Equal quarters, with the cents that do not divide in the last one.
    const quarter = cents(L['14a'] / 4);
    result.payments = dates.dueDates.map((d, i) => payment(d, i < 3 ? quarter : cents(L['14a'] - 3 * quarter)));
  } else {
    // Pub. 505 Worksheet 2-12. Line 3, payments for earlier periods, includes the overpayment applied to this year.
    const W: Record<string, number> = {};
    W['1'] = L['14a'];
    W['2'] = cents(W['1'] * [0, 0.5, 0.75, 1][firstPayment]);
    W['3'] = cents(amount(facts.estimatedPaymentsAlreadyMade) + overpaymentLeft);
    overpaymentLeft = 0;
    W['4'] = cents(Math.max(0, W['2'] - W['3']));
    if (firstPayment < 3) {
      W['5'] = cents(W['3'] + W['4']);
      W['6'] = cents(Math.max(0, W['1'] - W['5']));
      W['7'] = firstPayment === 1 ? cents(W['6'] / 2) : W['6'];
    }
    result.amendedWorksheet = W;
    result.payments = dates.dueDates.slice(firstPayment).map((d, i) => payment(d, i === 0 ? W['4'] : i === 1 ? W['7'] : cents(W['6'] - W['7'])));
  }
  L['15'] = result.payments[0].amountToPay;
  notes.push(`Form 1040-ES: the January payment is not needed if you file the ${year} return and pay all the tax by ${dateInWords(dates.fileByToSkipJanuaryPayment)}.`);
  return result;
}
