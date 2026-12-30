/**
 * The federal income lines as a state counts them: the split of a part-year or nonresident return, and the income two
 * states tax, each with the state's own rule on the two federal loss amounts (Schedule 1 lines 8a and 8p). Both read the
 * one statement on the module (`treatmentOfFederalLossAmounts`).
 */
import { r2 } from './common.js';
import { statePartOfExcessBusinessLoss } from './excess-business-loss.js';
import { shareOfFederalNetOperatingLossAllowed } from './net-operating-loss.js';
import type { PartYearInfo } from './residency.js';
import { ALLOCATION_LINES, incomeSourcedWhileResident, shareOfExcessBusinessLossTaxedByBoth } from './residency.js';
import type { StateContext } from './types.js';

/** Total income and adjusted gross income (lines '9' and '11') from the lines above them. */
const totalsOfIncomeLines = (amountOfLine: (incomeLineKey: string) => number): { totalIncomeOfLines: number; adjustedGrossIncomeOfLines: number } => {
  const totalIncomeOfLines = r2(ALLOCATION_LINES.reduce((sumSoFar, incomeLineOfSplit) => sumSoFar + amountOfLine(incomeLineOfSplit.key), 0));
  return { totalIncomeOfLines, adjustedGrossIncomeOfLines: r2(totalIncomeOfLines - amountOfLine('adj')) };
};

/** The income split of a part-year or nonresident return, with the state's part of the loss amounts and the totals they change. */
export function incomeSplitWithStateLossRules<T extends PartYearInfo>(incomeSplitOfState: T, stateReturnContext: StateContext): T {
  const splitOfDeduction = incomeSplitOfState.lines['s1-8a'];
  const splitOfAdjustment = incomeSplitOfState.lines['s1-8p'];
  if (!splitOfDeduction?.federal && !splitOfAdjustment?.federal) return incomeSplitOfState;
  const leavesDeductionOut = !!stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss?.sentenceWhereSplitLeavesDeductionOut;
  const shareOfDeductionAllowed = leavesDeductionOut ? 0 : shareOfFederalNetOperatingLossAllowed(stateReturnContext);
  const linesWithStateRule = { ...incomeSplitOfState.lines };
  ['s1-8a', 's1-8p', '9', '11'].forEach(incomeLineKey => { linesWithStateRule[incomeLineKey] = { ...linesWithStateRule[incomeLineKey] }; });
  (['resident', 'sourced', 'state'] as const).forEach(partOfLine => {
    linesWithStateRule['s1-8a'][partOfLine] = r2(splitOfDeduction[partOfLine] * shareOfDeductionAllowed);
    linesWithStateRule['s1-8p'][partOfLine] = statePartOfExcessBusinessLoss(splitOfAdjustment[partOfLine], stateReturnContext);
    const totalsOfPart = totalsOfIncomeLines(incomeLineKey => linesWithStateRule[incomeLineKey][partOfLine]);
    linesWithStateRule['9'][partOfLine] = totalsOfPart.totalIncomeOfLines;
    linesWithStateRule['11'][partOfLine] = totalsOfPart.adjustedGrossIncomeOfLines;
  });
  return { ...incomeSplitOfState, lines: linesWithStateRule };
}

/**
 * Income received while a resident of `stateOfResidence` and sourced to `stateOfSource`, by allocation line, as the state
 * of this return counts it: its own rule on the loss amounts, and the totals they change.
 */
export function incomeTaxedByHomeAndSourceState(stateReturnContext: StateContext, stateOfResidence: string, stateOfSource: string): Record<string, number> {
  const incomeItemsOfYear = stateReturnContext.allocation?.items || [];
  const federalAmountsByLine = incomeSourcedWhileResident(incomeItemsOfYear, stateReturnContext.federal, stateOfResidence, stateOfSource);
  const amountsOfState: Record<string, number> = {
    ...federalAmountsByLine,
    's1-8a': r2(federalAmountsByLine['s1-8a'] * shareOfFederalNetOperatingLossAllowed(stateReturnContext)),
    's1-8p': statePartOfExcessBusinessLoss(federalAmountsByLine['s1-8p'], stateReturnContext, shareOfExcessBusinessLossTaxedByBoth(incomeItemsOfYear, stateOfResidence, stateOfSource)),
  };
  const totalsOfState = totalsOfIncomeLines(incomeLineKey => amountsOfState[incomeLineKey]);
  return { ...amountsOfState, '9': totalsOfState.totalIncomeOfLines, '11': totalsOfState.adjustedGrossIncomeOfLines };
}
