/**
 * The federal net operating loss deduction (IRC 172, Form 172, Schedule 1 line 8a) on state returns: the arithmetic and
 * the notes the modules share. What a state does with the deduction is on its module
 * (`treatmentOfFederalLossAmounts.netOperatingLoss`).
 */
import { adjustedGrossIncomeWithoutFloor, federalAdjustedGrossIncomeOnForm } from '../form172.js';
import type { TaxCalculationSummary } from '../types.js';
import { dollars, num, pos, r2 } from './common.js';
import { NET_OPERATING_LOSS_ITEM } from './residency.js';
import type { StateContext, StateTreatmentOfNetOperatingLoss } from './types.js';

/** The federal deduction on Schedule 1 line 8a, as a positive number. */
export const federalNetOperatingLossDeduction = (federalResultOfYear: Partial<TaxCalculationSummary>): number => pos(-num(federalResultOfYear.schedule1Lines?.['8a']));

/** The share of the federal deduction a state takes, from 0 to 1, by its module's statement: the one place that decides it. */
export function shareOfFederalNetOperatingLossAllowed(stateReturnContext: StateContext): number {
  const treatmentOfDeduction = stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss;
  if (treatmentOfDeduction?.kind === 'left_out') return 0;
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (treatmentOfDeduction?.kind !== 'part_allowed' || !federalLossDeduction) return 1;
  return Math.min(1, pos(treatmentOfDeduction.amountOfFederalDeductionAllowed(stateReturnContext)) / federalLossDeduction);
}

const wholeDollarsText = (amountInDollars: number): string => `$${dollars(amountInDollars).toLocaleString('en-US')}`;

/** What a return with a federal net operating loss deduction says about it, from the module's statement. */
export function netOperatingLossNote(stateReturnContext: StateContext, treatmentOfDeduction?: StateTreatmentOfNetOperatingLoss): string | null {
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (!federalLossDeduction || !treatmentOfDeduction) return null;
  const nameOfDeduction = `Your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}`;
  const taxYearOfReturn = stateReturnContext.year;
  if (treatmentOfDeduction.kind === 'left_out') return `${nameOfDeduction} is not part of your income on this return. ${treatmentOfDeduction.sentenceOnReturn(taxYearOfReturn)}`;
  const incomeSplitOfReturn = stateReturnContext.partYear || stateReturnContext.nonresident;
  const sentenceOfState = treatmentOfDeduction.sentenceOnReturn?.(taxYearOfReturn) || '';
  if (incomeSplitOfReturn) {
    const notInSplit = `${nameOfDeduction} is not in this state's part of your income.`;
    if (treatmentOfDeduction.sentenceWhereSplitLeavesDeductionOut) return [notInSplit, treatmentOfDeduction.sentenceWhereSplitLeavesDeductionOut, sentenceOfState].filter(Boolean).join(' ');
    const isAssignedToState = incomeSplitOfReturn.items.some(incomeItem => incomeItem.ref === NET_OPERATING_LOSS_ITEM && incomeItem.parts.length > 0);
    if (!isAssignedToState) return [notInSplit, 'It counts here only if the loss arose while you lived in this state or from sources in it: say so in the income list under "Moved During the Year?".', sentenceOfState].filter(Boolean).join(' ');
  }
  if (treatmentOfDeduction.kind === 'part_allowed') {
    const allowedPartOfDeduction = r2(federalLossDeduction * shareOfFederalNetOperatingLossAllowed(stateReturnContext));
    if (allowedPartOfDeduction < federalLossDeduction) return `This state takes ${wholeDollarsText(allowedPartOfDeduction)} of your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}. ${sentenceOfState}`;
  }
  return sentenceOfState ? `${nameOfDeduction} lowers your income on this return too. ${sentenceOfState}` : null;
}

/**
 * The federal net operating loss deduction (Schedule 1 line 8a) that a state adds back on a line of its own. An amount
 * typed for that line wins; without one, the federal deduction is added. `notes` gets a line saying which was used; what the
 * state allows in its place is in the module's statement, which the engine puts on the return.
 */
export function federalNetOperatingLossAddBack(stateReturnContext: StateContext, notesOnReturn: string[], amountTypedByFiler: number, formLineName: string): number {
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (amountTypedByFiler > 0) {
    if (federalLossDeduction && dollars(amountTypedByFiler) !== dollars(federalLossDeduction)) notesOnReturn.push(`${formLineName}: the ${wholeDollarsText(amountTypedByFiler)} you typed is added back, not your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)} (Schedule 1 line 8a). Delete the typed amount to use the federal one.`);
    // The starting line is the federal AGI below zero: a typed add-back of only the part of the loss that
    // was used would leave out the rest.
    if (dollars(amountTypedByFiler) < dollars(federalLossDeduction) && federalAdjustedGrossIncomeOnForm(stateReturnContext.federal) < 0) notesOnReturn.push(`${formLineName}: your federal adjusted gross income is below zero on this return, so the whole loss of ${wholeDollarsText(federalLossDeduction)} belongs on this line. The smaller amount you typed makes your state income too low.`);
    return amountTypedByFiler;
  }
  if (federalLossDeduction && stateReturnContext.residency === 'resident') notesOnReturn.push(`${formLineName}: your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)} is added back. If you already typed it with other additions, take it out there.`);
  return federalLossDeduction;
}

/** The federal net operating loss deduction, for a state that allows only the part the federal return could use. */
export interface FederalNetOperatingLossUse {
  /** Schedule 1 line 8a, as a positive amount. */
  lossDeductionAmount: number;
  /** The part that lowered federal taxable income: the lesser of the deduction and that income figured without it. */
  partThatWasUsed: number;
  partNotUsed: number;
  /** Federal AGI as the form adds it: below zero when the deduction is larger than the other income. */
  adjustedGrossIncomeWithoutFloor: number;
}

/**
 * How much of the federal net operating loss deduction the federal return used. Losses from before 2018 have no 80%
 * limit, so they can be larger than the year's taxable income; so can a line 8a typed without the loss years. The
 * taxable income is figured without the qualified business income deduction, as Form 172 does.
 */
export function federalNetOperatingLossUse(federalResultOfYear: Partial<TaxCalculationSummary>): FederalNetOperatingLossUse {
  const lossDeductionAmount = federalNetOperatingLossDeduction(federalResultOfYear);
  const adjustedGrossIncome = adjustedGrossIncomeWithoutFloor(federalResultOfYear as TaxCalculationSummary);
  if (!lossDeductionAmount) return { lossDeductionAmount: 0, partThatWasUsed: 0, partNotUsed: 0, adjustedGrossIncomeWithoutFloor: adjustedGrossIncome };
  const taxableIncomeWithoutDeduction = federalResultOfYear.form172?.carriedToYear?.taxableIncomeBeforeDeduction
    ?? r2(adjustedGrossIncome + lossDeductionAmount - num(federalResultOfYear.itemizedCalc?.chosenDeduction) - num(federalResultOfYear.additionalDeductionsCalc?.total));
  const partThatWasUsed = r2(Math.min(lossDeductionAmount, Math.max(0, taxableIncomeWithoutDeduction)));
  return { lossDeductionAmount, partThatWasUsed, partNotUsed: r2(lossDeductionAmount - partThatWasUsed), adjustedGrossIncomeWithoutFloor: adjustedGrossIncome };
}
