/**
 * What each state does with the federal excess business loss adjustment (IRC 461(l), Form 461, Schedule 1 line 8p).
 *
 * Federal AGI holds the adjustment, so a state that starts from federal AGI follows the federal limit unless its own law
 * says otherwise. This file holds the states that differ, and the net business income their limits are figured from. A
 * state that is not listed follows the federal limit; its registry entry (coverage/states/) names the statute or booklet.
 *
 * - AL and WI don't limit the loss: the adjustment comes out of income, and has no state part (residency.ts).
 * - CA (form FTB 3461) and GA figure a limit of their own, in ca.ts and ga.ts. IN (code 151) corrects its own add-backs.
 * - KY (Form 461-K), MI (Form MI-461) and SC for 2026 differ in a way this app can't figure: the return says so.
 * - AR, MS, NJ and PA start from their own income lines, which never held the adjustment.
 */
import { EXCESS_BUSINESS_LOSS_THRESHOLD } from '../form461.js';
import type { TaxYear } from '../types.js';
import { dollars, num, r2 } from './common.js';
import type { StateContext } from './types.js';

/** States that start from federal AGI and allow the whole business loss, with the sentence for the return. */
const STATES_WITHOUT_BUSINESS_LOSS_LIMIT: Record<string, string> = {
  AL: 'Alabama has not adopted the federal limit on business losses (IRC 461(l)), so the excess business loss added back on your federal return is not Alabama income.',
  WI: 'Wisconsin does not apply the excess business loss limitation (Schedule I), so the excess business loss added back on your federal return is taken out again.',
};

/** Whether the federal excess business loss adjustment is no part of this state's income. */
export const leavesOutExcessBusinessLoss = (stateCodeOfReturn: string): boolean => !!STATES_WITHOUT_BUSINESS_LOSS_LIMIT[stateCodeOfReturn];

/** States whose own rule is not figured, so that the federal amount stays on the return with a note. */
const STATES_WITH_UNFIGURED_BUSINESS_LOSS_LIMIT: Record<string, { firstYear: number; note: string }> = {
  KY: { firstYear: 2024, note: 'Kentucky figures its own limit on business losses on Form 461-K, which this app does not fill in: your federal excess business loss is kept. If Kentucky depreciation differs from yours on the federal return, figure Form 461-K and enter the difference on Schedule M.' },
  MI: { firstYear: 2024, note: 'Michigan has its own form for a limited business loss (Form MI-461), which this app does not fill in: your federal excess business loss is kept. Check Form MI-461 before you file.' },
  SC: { firstYear: 2026, note: 'South Carolina follows the federal tax law as of December 31, 2024, so its 2026 limit on business losses is not the new federal one. No official amount for it was published, so your federal excess business loss is kept, and it may be too high for South Carolina.' },
};

/** The federal adjustment on Schedule 1 line 8p, as a positive number. */
export const federalExcessBusinessLoss = (stateReturnContext: StateContext): number => num(stateReturnContext.federal.schedule1Lines?.['8p']);

/** The sentence a return with an excess business loss needs where the state differs from the federal rule. */
export function excessBusinessLossNote(stateReturnContext: StateContext): string | null {
  if (!federalExcessBusinessLoss(stateReturnContext)) return null;
  const unfiguredLimitOfState = STATES_WITH_UNFIGURED_BUSINESS_LOSS_LIMIT[stateReturnContext.code];
  return STATES_WITHOUT_BUSINESS_LOSS_LIMIT[stateReturnContext.code] || (unfiguredLimitOfState && stateReturnContext.year >= unfiguredLimitOfState.firstYear ? unfiguredLimitOfState.note : null);
}

/** Whether the federal adjustment is an amount the filer typed, so that the business income behind it is not known. */
export const federalExcessBusinessLossIsTyped = (stateReturnContext: StateContext): boolean => stateReturnContext.federal.form461?.isUsedOnReturn === false;

/** The business capital gain Form 461 counts: a Form 4797 gain, up to the capital gain net income from all sources. */
export const businessCapitalGainOnForm4797 = (stateReturnContext: StateContext): number =>
  Math.min(Math.max(0, num(stateReturnContext.federal.form4797?.longTermCapitalGain)), Math.max(0, num(stateReturnContext.federal.scheduleD?.lines?.['16'])));

/**
 * Form 461 line 14, the net income or loss from trades or businesses. The federal result holds the form only when it must
 * be filed. Without it the loss was under the federal limit, and the amount is the sum of Schedule 1 lines 3 to 6 and the
 * business capital gain; rent or K-1 amounts marked as not a trade or business can't be told apart there.
 */
export function netBusinessIncomeForLossLimit(stateReturnContext: StateContext): number {
  if (stateReturnContext.federal.form461) return num(stateReturnContext.federal.form461.lines['14']);
  const scheduleOneLines = stateReturnContext.federal.schedule1Lines || {};
  const sumOfBusinessLines = ['3', '4', '5', '6'].reduce((sumSoFar, scheduleOneLine) => sumSoFar + num(scheduleOneLines[scheduleOneLine]), 0) + businessCapitalGainOnForm4797(stateReturnContext);
  return r2(Math.max(sumOfBusinessLines, -federalBusinessLossThreshold(stateReturnContext)));
}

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
 * The limit refigured with a state's own business income: the loss over the businessLossThreshold. `wagesCountedAsBusinessIncome` is for law as it
 * stood before section 2304 of the CARES Act, which took the wages of an employee out of business income.
 */
export function stateExcessBusinessLoss(netBusinessIncome: number, wagesCountedAsBusinessIncome: number, businessLossThreshold: number): StateExcessBusinessLoss {
  return { netBusinessIncome, wagesCountedAsBusinessIncome, businessLossThreshold, excessBusinessLoss: dollars(Math.max(0, -(netBusinessIncome + wagesCountedAsBusinessIncome) - businessLossThreshold)) };
}
