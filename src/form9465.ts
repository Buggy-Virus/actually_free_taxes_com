/**
 * Form 9465, Payment Plan Request (installment agreement) (WP-F8): lines 5 to 12, the payment the IRS sets when none is
 * offered, and who should use the online application or no form at all.
 *
 * Sources, read 2026-12-28: Form 9465 and instructions (Rev. December 2026), a continuous-use form;
 * irs.gov/payments/online-payment-agreement-application (reviewed 14 September 2026) and irs.gov/payments/payment-plans-
 * installment-agreements (updated 3 March 2026).
 */
import type { PaymentPlanFacts } from './types.js';
import { accountNumberProblem, maskedBankNumber, routingNumberProblem } from './refund-deposit.js';
import { dollarsAndCents } from './amount-text.js';

const cents = (n: number) => Math.round(n * 100) / 100;
const isTyped = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
const positive = (v: unknown) => cents(Math.max(0, Number(v) || 0));

/** Line 10: the IRS divides line 9 by this number of months when no payment is offered. */
export const MONTHS_IN_LONGEST_SIMPLE_PLAN = 72;
const MONTHS_IN_GUARANTEED_PLAN = 36;
/** The time to collect is generally 10 years from the assessment. */
const MONTHS_THE_IRS_CAN_COLLECT = 120;
const LARGEST_BALANCE_FOR_ONLINE_LONG_TERM_PLAN = 50000;
const LARGEST_BALANCE_FOR_ONLINE_SHORT_TERM_PLAN = 100000;
const LARGEST_TAX_FOR_GUARANTEED_PLAN = 10000;
/** Setup fees in effect from July 5, 2026. */
const PAYMENT_PLAN_SETUP_FEES = { onlineDirectDebit: 29, onlineOther: 69, formDirectDebit: 107, formOther: 178, lowIncomeOther: 43 };

export type PaymentPlanWay =
  | 'nothing_owed' | 'call_the_irs' | 'pay_within_180_days' | 'apply_online' | 'file_form9465';

export interface Form9465Result {
  way: PaymentPlanWay;
  /** Lines 5 to 10. */
  lines: Record<string, number>;
  /** Line 9 divided by 72 months, rounded up to the cent. */
  paymentTheIrsWouldSet: number;
  dayOfMonth?: number;
  maskedRoutingNumber: string;
  maskedAccountNumber: string;
  /** The setup fee for the way the filer would pay: through the online application, and with this form. */
  setupFeeOnline: number;
  setupFeeWithForm: number;
  mayQualifyForGuaranteedPlan: boolean;
  problems: string[];
  notes: string[];
}

export function hasPaymentPlanFacts(facts: PaymentPlanFacts | undefined): boolean {
  return !!facts && Object.values(facts).some(v => v !== undefined && v !== null && v !== '' && v !== false);
}

const roundedUpToTheCent = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e4) / 100;

export function computeForm9465(input: { facts: PaymentPlanFacts; amountOwedOnReturn: number }): Form9465Result {
  const { facts } = input;
  const notes: string[] = [];
  const problems: string[] = [];
  const L: Record<string, number> = {};
  L['5'] = isTyped(facts.amountOwedOnReturnsAndNotices) ? positive(facts.amountOwedOnReturnsAndNotices) : positive(input.amountOwedOnReturn);
  L['6'] = positive(facts.otherBalancesDue);
  L['7'] = cents(L['5'] + L['6']);
  L['8'] = positive(facts.amountPaidWithRequest);
  L['9'] = cents(Math.max(0, L['7'] - L['8']));
  const paymentTheIrsWouldSet = roundedUpToTheCent(L['9'] / MONTHS_IN_LONGEST_SIMPLE_PLAN);
  const hasOffer = isTyped(facts.monthlyPayment) && Number(facts.monthlyPayment) > 0;
  if (hasOffer) L['10'] = positive(facts.monthlyPayment);

  const isDirectDebit = String(facts.routingNumber ?? '').trim() !== '' || String(facts.accountNumber ?? '').trim() !== '';
  const isLowIncome = facts.isLowIncomeTaxpayer === true;
  const fees = PAYMENT_PLAN_SETUP_FEES;
  const setupFeeOnline = isDirectDebit ? (isLowIncome ? 0 : fees.onlineDirectDebit) : isLowIncome ? fees.lowIncomeOther : fees.onlineOther;
  const setupFeeWithForm = isDirectDebit ? (isLowIncome ? 0 : fees.formDirectDebit) : isLowIncome ? fees.lowIncomeOther : fees.formOther;

  const taxWithoutPenaltiesAndInterest = cents(Math.max(0, L['9'] - positive(facts.penaltiesAndInterestInBalance)));
  const paysWithinThreeYears = hasOffer && L['10'] * MONTHS_IN_GUARANTEED_PLAN >= L['9'];
  const mayQualifyForGuaranteedPlan = L['9'] > 0 && taxWithoutPenaltiesAndInterest <= LARGEST_TAX_FOR_GUARANTEED_PLAN
    && facts.meetsFiveYearRuleOfGuaranteedPlan === true && paysWithinThreeYears;

  const way: PaymentPlanWay = L['9'] === 0 ? 'nothing_owed'
    : facts.isInBankruptcyOrOfferInCompromise ? 'call_the_irs'
      : facts.canPayInFullWithin180Days ? 'pay_within_180_days'
        : L['9'] <= LARGEST_BALANCE_FOR_ONLINE_LONG_TERM_PLAN ? 'apply_online' : 'file_form9465';

  if (way === 'nothing_owed') {
    notes.push('Form 9465: nothing is owed after the payment on line 8, so no payment plan is needed.');
  } else if (way === 'call_the_irs') {
    notes.push('Form 9465: do not file it while you are in bankruptcy or the IRS is reviewing or has accepted your offer in compromise. Call 800-829-1040 for the office to contact.');
  } else if (way === 'pay_within_180_days') {
    notes.push(`Form 9465: do not file it when you can pay in full within 180 days. Ask for a short-term plan, which has no setup fee, ${L['9'] <= LARGEST_BALANCE_FOR_ONLINE_SHORT_TERM_PLAN ? 'at IRS.gov/OPA or by calling 800-829-1040' : 'by calling 800-829-1040 (the online application is for $100,000 or less)'}.`);
  } else {
    if (way === 'apply_online') {
      notes.push(`Form 9465: with $50,000 or less owed in tax, penalties and interest, and all required returns filed, you can apply at IRS.gov/OPA instead. The setup fee is ${dollarsAndCents(setupFeeOnline)} there and ${dollarsAndCents(setupFeeWithForm)} with this form (fees in effect from July 5, 2026).`);
    } else {
      notes.push(`Form 9465: more than $50,000 is owed, so the online application for monthly payments is not available. The IRS may ask for a financial statement (Form 433-F). The setup fee is ${dollarsAndCents(setupFeeWithForm)}. A larger payment on line 8 that brings line 9 to $50,000 or less makes the online application possible.`);
    }
    if (!hasOffer) {
      notes.push(`Form 9465 line 10: without an amount, the IRS sets the payment at line 9 divided by 72 months, ${dollarsAndCents(paymentTheIrsWouldSet)}.`);
    } else if (cents(L['10'] * MONTHS_THE_IRS_CAN_COLLECT) < L['9']) {
      notes.push('Form 9465 line 10: this payment does not pay the balance within the 10 years the IRS generally has to collect, even without interest. The request may be considered for a partial payment plan, which needs a financial statement.');
    } else if (L['10'] < paymentTheIrsWouldSet) {
      notes.push(`Form 9465 line 10: this payment is less than line 9 divided by 72 months (${dollarsAndCents(paymentTheIrsWouldSet)}), the payment the IRS sets when none is offered. It may ask for more, or for a financial statement.`);
    }
    if (hasOffer && L['10'] > L['9']) problems.push('line 10: the monthly payment is more than the amount owed');
    if (mayQualifyForGuaranteedPlan) {
      notes.push('Form 9465: you may qualify for a guaranteed payment plan: tax of $10,000 or less without penalties and interest, paid within 3 years, with returns filed, tax paid and no payment plan in the past 5 years, and you cannot pay in full now.');
    }
    if (isLowIncome) {
      notes.push(isDirectDebit
        ? 'Form 9465: the setup fee is waived for a low-income taxpayer who pays by direct debit.'
        : 'Form 9465 line 12c: check the box only if you cannot pay by direct debit; then the $43 fee is paid back when the plan is completed. Ask for the reduced fee with Form 13844 if the IRS does not grant it.');
    }
    if (isDirectDebit) {
      const bankProblems = [['line 12a: ', routingNumberProblem(facts.routingNumber)], ['line 12b: ', accountNumberProblem(facts.accountNumber)]];
      bankProblems.forEach(([line, problem]) => { if (problem) problems.push(line + problem); });
      if (facts.cannotPayByDirectDebit) problems.push('line 12c: do not check the box together with a bank account on lines 12a and 12b');
    }
    if (facts.cannotPayByDirectDebit && !isLowIncome) problems.push('line 12c: the box is only for low-income taxpayers');
    if (isTyped(facts.dayOfMonthForPayment) && (!Number.isInteger(Number(facts.dayOfMonthForPayment)) || Number(facts.dayOfMonthForPayment) < 1 || Number(facts.dayOfMonthForPayment) > 28)) {
      problems.push('line 11: choose a day from 1 to 28');
    }
    notes.push('Form 9465: interest and the late payment penalty go on until all is paid, so pay as much as you can now and each month. File the return on time even if you cannot pay. During the plan the IRS keeps later refunds for the balance, and next year\'s tax must be paid in full. Attach the form to the front of the return. This app does not send it.');
  }
  problems.forEach(problem => notes.push(`Form 9465 ${problem}.`));
  return {
    way, lines: L, paymentTheIrsWouldSet, setupFeeOnline, setupFeeWithForm, mayQualifyForGuaranteedPlan, problems, notes,
    dayOfMonth: isTyped(facts.dayOfMonthForPayment) ? Number(facts.dayOfMonthForPayment) : undefined,
    maskedRoutingNumber: maskedBankNumber(facts.routingNumber), maskedAccountNumber: maskedBankNumber(facts.accountNumber),
  };
}
