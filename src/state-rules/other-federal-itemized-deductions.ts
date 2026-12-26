/**
 * The amounts on federal Schedule A line 16 other than gambling losses, for the states with their own itemized deduction
 * schedule (WP-F8). Each module reads its state's rule and takes the kinds that state allows.
 */
import type { StateContext } from './types.js';
import { addsFederalAmountBesideTyped, num, pos, r2 } from './common.js';

/**
 * Gambling losses up to the winnings, for the states whose own rule does not follow the federal limit to 90% of the
 * losses from 2026 (P.L. 119-21, section 70114). The other states read Schedule A line 16, which has that limit.
 */
export const gamblingLossesWithoutNinetyPercentLimit = (ctx: StateContext): number =>
  pos(ctx.federal.itemizedCalc.scheduleALines?.['line16_gambling_losses_without_90_percent_limit']);

export interface OtherFederalItemizedDeductions {
  /** Casualty or theft loss on property held for investment (Form 4684 lines 32 and 38b, Form 4797 line 18a). */
  incomeProducingPropertyLoss: number;
  /** Net qualified disaster loss (Form 4684 line 15), also when the federal return takes the standard deduction. */
  netQualifiedDisasterLoss: number;
  /** Impairment-related work expenses of an employee with a disability (Form 2106 line 10). */
  impairmentRelatedWorkExpenses: number;
  /** Repayment over $3,000 of social security benefits taxed in an earlier year (claim of right, IRC 1341). */
  socialSecurityRepayment: number;
}

export function otherFederalItemizedDeductions(ctx: StateContext): OtherFederalItemizedDeductions {
  const lines = ctx.federal.itemizedCalc.scheduleALines || {};
  const form4684 = ctx.federal.form4684;
  return {
    incomeProducingPropertyLoss: pos(lines['line16_income_producing_casualty']),
    netQualifiedDisasterLoss: form4684?.hasPersonalProperty ? form4684.netQualifiedDisasterLoss : pos(ctx.input.itemizedDeductions?.netQualifiedDisasterLoss),
    impairmentRelatedWorkExpenses: pos(lines['line16_impairment_related_work_expenses']),
    socialSecurityRepayment: pos(lines['line16_1341']),
  };
}

/** The amounts of `otherFederalItemizedDeductions` together. */
export const sumOfOtherFederalItemizedDeductions = (amounts: OtherFederalItemizedDeductions): number =>
  r2(amounts.incomeProducingPropertyLoss + amounts.netQualifiedDisasterLoss + amounts.impairmentRelatedWorkExpenses + amounts.socialSecurityRepayment);

/**
 * Personal casualty and theft losses by the rule of a state that did not adopt the federal limits since 2018 (California,
 * Hawaii, Minnesota): every loss counts, whatever caused it, each event less $100, less casualty gains, less 10% of the
 * state's AGI figure. The casualty rows give the events. Without rows the typed federal amounts are used: the typed
 * casualty loss is after the 10% floor, so the floor is taken from the typed disaster loss only when it stands alone.
 */
export function personalCasualtyLossWithoutFederalLimits(ctx: StateContext, stateAgi: number): number {
  const floor = Math.max(0, stateAgi) * 0.1;
  const form4684 = ctx.federal.form4684;
  if (form4684?.hasPersonalProperty) {
    const lossesOver100 = form4684.events.reduce((sum, event) => sum + Math.max(0, num(event.lines['10']) - 100), 0);
    return r2(Math.max(0, lossesOver100 - num(form4684.lines['13']) - floor));
  }
  return typedCasualtyAndDisasterLoss(ctx, floor);
}

/**
 * Personal casualty losses as the federal return limits them, disaster losses included, with the 10% floor on all of them
 * at the state's own AGI (Alabama Schedule A line 19: Form 4684 "line 15 or line 16" less 10% of Alabama AGI).
 */
export function personalCasualtyLossWithStateFloor(ctx: StateContext, stateAgi: number): number {
  const floor = Math.max(0, stateAgi) * 0.1;
  const form4684 = ctx.federal.form4684;
  if (!form4684?.hasPersonalProperty) return typedCasualtyAndDisasterLoss(ctx, floor);
  return r2(Math.max(0, form4684.netQualifiedDisasterLoss + num(form4684.lines['16']) - floor));
}

function typedCasualtyAndDisasterLoss(ctx: StateContext, floor: number): number {
  const casualtyLoss = pos(ctx.federal.itemizedCalc.scheduleALines?.['15']);
  const disasterLoss = pos(ctx.input.itemizedDeductions?.netQualifiedDisasterLoss);
  return r2(casualtyLoss > 0 ? casualtyLoss + disasterLoss : Math.max(0, disasterLoss - floor));
}

/** The panel question that says whether a typed state amount already holds these federal amounts. */
export const federalLossesInTypedAmountField = (typedAmountName: string): { key: string; label: string; kind: 'select'; options: [string, string][] } => ({
  key: 'federalLossesInTypedAmount', kind: 'select',
  label: `Are your casualty and disaster losses and impairment-related work expenses on federal Schedule A already in ${typedAmountName}?`,
  options: [['', 'Not answered'], ['no', 'No: add them from my federal return'], ['yes', 'Yes: do not add them']],
});

/** The federal amounts to add beside a typed state amount, and the note when the typed amount is used alone. */
export function federalLossesBesideTypedAmount(federalAmount: number, typedAmount: number, answer: unknown, lineName: string): { amount: number; notes: string[] } {
  if (addsFederalAmountBesideTyped(typedAmount, answer)) return { amount: federalAmount, notes: [] };
  if (!federalAmount || answer === 'yes') return { amount: 0, notes: [] };
  return {
    amount: 0,
    notes: [`${lineName}: ${federalAmount.toLocaleString('en-US')} of casualty and disaster losses, impairment-related work expenses or repayments on your federal Schedule A is not added, because you typed ${typedAmount.toLocaleString('en-US')} there, which may already include it. Answer the question beside that amount: "No" adds it.`],
  };
}
