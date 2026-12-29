/**
 * The federal excess business loss adjustment (IRC 461(l), Form 461, Schedule 1 line 8p) on state returns: the arithmetic
 * the modules share. What a state does with the adjustment is on its module (`treatmentOfFederalLossAmounts`); a module
 * that says nothing follows the federal limit, because federal AGI already holds the adjustment.
 */
import { EXCESS_BUSINESS_LOSS_THRESHOLD } from '../form461.js';
import type { TaxYear } from '../types.js';
import { dollars, num, r2 } from './common.js';
import type { PartYearInfo } from './residency.js';
import { ALLOCATION_LINES } from './residency.js';
import type { StateContext, StateTreatmentOfFederalLossAmount } from './types.js';

/** The federal adjustment on Schedule 1 line 8p, as a positive number. */
export const federalExcessBusinessLoss = (stateReturnContext: StateContext): number => num(stateReturnContext.federal.schedule1Lines?.['8p']);

/** The sentence a return with an excess business loss needs where the module says its state differs from the federal rule. */
export function excessBusinessLossNote(stateReturnContext: StateContext, treatmentOfAdjustment?: StateTreatmentOfFederalLossAmount): string | null {
  if (!federalExcessBusinessLoss(stateReturnContext) || !treatmentOfAdjustment) return null;
  if (treatmentOfAdjustment.kind === 'left_out') return treatmentOfAdjustment.sentenceOnReturn?.(stateReturnContext.year) || null;
  if (treatmentOfAdjustment.kind === 'own_rule_not_figured' && stateReturnContext.year >= treatmentOfAdjustment.fromTaxYear) return treatmentOfAdjustment.sentenceOnReturn;
  return null;
}

/**
 * What part of the adjustment a state counts: the one place that decides it, for a state's part of the income and for the
 * income two states tax. `shareOfStateAmount` is that part's share of the adjustment on the state's own return; without
 * it, the federal amount is where the state's form starts, and the module enters its own difference there.
 */
export function statePartOfExcessBusinessLoss(federalAmountOfPart: number, stateReturnContext: StateContext, shareOfStateAmount?: number): number {
  const treatmentOfAdjustment = stateReturnContext.treatmentOfFederalLossAmounts?.excessBusinessLoss;
  if (treatmentOfAdjustment?.kind === 'left_out') return 0;
  if (treatmentOfAdjustment?.kind === 'own_amount' && shareOfStateAmount !== undefined) return r2(treatmentOfAdjustment.amountInStateIncome(stateReturnContext) * shareOfStateAmount);
  return federalAmountOfPart;
}

/** The income split of a part-year or nonresident return, with the state's part of the adjustment and the totals it changes. */
export function incomeSplitWithStateLossRule<T extends PartYearInfo>(incomeSplitOfState: T, stateReturnContext: StateContext): T {
  const splitOfAdjustment = incomeSplitOfState.lines['s1-8p'];
  if (!splitOfAdjustment || !splitOfAdjustment.federal) return incomeSplitOfState;
  const linesWithStateRule = { ...incomeSplitOfState.lines };
  linesWithStateRule['s1-8p'] = { ...splitOfAdjustment };
  linesWithStateRule['9'] = { ...linesWithStateRule['9'] };
  linesWithStateRule['11'] = { ...linesWithStateRule['11'] };
  (['resident', 'sourced', 'state'] as const).forEach(partOfLine => {
    linesWithStateRule['s1-8p'][partOfLine] = statePartOfExcessBusinessLoss(splitOfAdjustment[partOfLine], stateReturnContext);
    linesWithStateRule['9'][partOfLine] = r2(ALLOCATION_LINES.reduce((sumSoFar, incomeLineOfSplit) => sumSoFar + linesWithStateRule[incomeLineOfSplit.key][partOfLine], 0));
    linesWithStateRule['11'][partOfLine] = r2(linesWithStateRule['9'][partOfLine] - linesWithStateRule['adj'][partOfLine]);
  });
  return { ...incomeSplitOfState, lines: linesWithStateRule };
}

/** Whether the federal adjustment is an amount the filer typed, so that the business income behind it is not known. */
export const federalExcessBusinessLossIsTyped = (stateReturnContext: StateContext): boolean => stateReturnContext.federal.form461?.isUsedOnReturn === false;

/** Form 461 line 14, the net income or loss from trades or businesses. */
export const netBusinessIncomeForLossLimit = (stateReturnContext: StateContext): number => num(stateReturnContext.federal.businessLossLimitAsFigured?.lines['14']);

/** The federal limit of the year for this return's filing status (Form 461 line 15). */
export const federalBusinessLossThreshold = (stateReturnContext: StateContext): number =>
  EXCESS_BUSINESS_LOSS_THRESHOLD[stateReturnContext.year as TaxYear] * (stateReturnContext.input.filingStatus === 'married_joint' ? 2 : 1);

export interface StateExcessBusinessLoss {
  netBusinessIncome: number;
  wagesCountedAsBusinessIncome: number;
  businessLossThreshold: number;
  excessBusinessLoss: number;
}

/**
 * The limit refigured with a state's own business income: the loss over the threshold. `wagesCountedAsBusinessIncome` is
 * for law as it stood before section 2304 of the CARES Act, which took the wages of an employee out of business income.
 */
export function stateExcessBusinessLoss(netBusinessIncome: number, wagesCountedAsBusinessIncome: number, businessLossThreshold: number): StateExcessBusinessLoss {
  return { netBusinessIncome, wagesCountedAsBusinessIncome, businessLossThreshold, excessBusinessLoss: dollars(Math.max(0, -(netBusinessIncome + wagesCountedAsBusinessIncome) - businessLossThreshold)) };
}
