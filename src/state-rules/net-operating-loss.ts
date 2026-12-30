/**
 * The federal net operating loss deduction (IRC 172, Form 172, Schedule 1 line 8a) on state returns: the arithmetic and
 * the notes the modules share. What a state does with the deduction is on its module
 * (`treatmentOfFederalLossAmounts.netOperatingLoss`).
 */
import { adjustedGrossIncomeWithoutFloor, computeNetOperatingLossOfYear, federalAdjustedGrossIncomeOnForm } from '../form172.js';
import type { TaxCalculationSummary } from '../types.js';
import { dollars, num, pos, r2 } from './common.js';
import { NET_OPERATING_LOSS_ITEM } from './residency.js';
import type { NetOperatingLossAddBackLine, StateContext, StateTreatmentOfNetOperatingLoss } from './types.js';

/** The federal deduction on Schedule 1 line 8a, as a positive number. */
export const federalNetOperatingLossDeduction = (federalResultOfYear: Partial<TaxCalculationSummary>): number => pos(-num(federalResultOfYear.schedule1Lines?.['8a']));

/**
 * The net operating loss of this tax year itself (Form 172 Part I), 0 for none. The federal result gets it only after the state
 * returns are figured, so a module that needs it has it figured here from the same lines.
 */
export function netOperatingLossOfThisYear(stateReturnContext: StateContext): number {
  const federalResultOfYear = stateReturnContext.federal as TaxCalculationSummary;
  return pos(computeNetOperatingLossOfYear({
    result: federalResultOfYear, facts: stateReturnContext.input.otherIncome?.form172Facts,
    filesSeparately: stateReturnContext.input.filingStatus === 'married_separate', nonbusinessK1Amounts: federalResultOfYear.nonbusinessK1Amounts || [],
  })?.netOperatingLoss);
}

/**
 * The part of the federal deduction that stays in the state's income, by its module's statement: the one place that decides
 * it. A state that adds the deduction back adds what the filer typed for it, so on a resident return a smaller typed amount
 * leaves the rest of the deduction in the income, and the credit for another state's tax counts that rest too. The state's
 * column of a part-year or nonresident return never held the deduction.
 */
export function federalNetOperatingLossAllowed(stateReturnContext: StateContext): number {
  const treatmentOfDeduction = stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss;
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (treatmentOfDeduction?.kind === 'part_allowed') return Math.min(federalLossDeduction, pos(treatmentOfDeduction.amountOfFederalDeductionAllowed(stateReturnContext)));
  if (treatmentOfDeduction?.kind !== 'left_out') return federalLossDeduction;
  const amountTypedByFiler = stateReturnContext.residency === 'resident' ? pos(treatmentOfDeduction.addBackLine?.amountTypedByFiler(stateReturnContext)) : 0;
  return amountTypedByFiler ? pos(federalLossDeduction - amountTypedByFiler) : 0;
}

/** Whether the income this return compares between states leaves the deduction out (Iowa's Form IA 126 is one that does). */
export const comparedIncomeLeavesDeductionOut = (stateReturnContext: StateContext): boolean =>
  !!stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss.comparedIncomeWithoutDeduction?.residencyOfReturns.includes(stateReturnContext.residency);

/**
 * What stays of a part of the deduction that belongs to the state or is taxed by two states (negative amounts, as on
 * Schedule 1 line 8a). Where the state refuses the part from outside it, that part is not in `partOfDeduction` to begin
 * with, so the allowed amount is only a limit; otherwise each part keeps the allowed share.
 */
export function partOfNetOperatingLossAllowed(partOfDeduction: number, stateReturnContext: StateContext): number {
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (!federalLossDeduction) return partOfDeduction;
  if (comparedIncomeLeavesDeductionOut(stateReturnContext)) return 0;
  const treatmentOfDeduction = stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss;
  const allowedPartOfDeduction = federalNetOperatingLossAllowed(stateReturnContext);
  if (treatmentOfDeduction?.kind === 'part_allowed' && treatmentOfDeduction.isPartNotAllowedFromOutsideState) return Math.max(partOfDeduction, -allowedPartOfDeduction);
  return r2(partOfDeduction * allowedPartOfDeduction / federalLossDeduction);
}

const wholeDollarsText = (amountInDollars: number): string => `$${dollars(amountInDollars).toLocaleString('en-US')}`;

/** What a return says where the state leaves the deduction out: the add-back that was used, and the state's own loss. */
function noteOfDeductionLeftOut(stateReturnContext: StateContext, addBackLine: NetOperatingLossAddBackLine | undefined, sentencesOfState: string): string {
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  const nameOfDeduction = `Your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}`;
  const amountTypedByFiler = pos(addBackLine?.amountTypedByFiler(stateReturnContext));
  const isOtherAmountTyped = !!addBackLine && amountTypedByFiler > 0 && dollars(amountTypedByFiler) !== dollars(federalLossDeduction);
  if (!isOtherAmountTyped) {
    const alreadyTypedElsewhere = addBackLine && !amountTypedByFiler && stateReturnContext.residency === 'resident' ? `It is added back on ${addBackLine.formLineName}: if you already typed it with other additions, take it out there.` : '';
    return [`${nameOfDeduction} is not part of your income on this return.`, sentencesOfState, alreadyTypedElsewhere].filter(Boolean).join(' ');
  }
  const howToAddBackAll = addBackLine!.sentenceOnOtherAmount || 'Delete the typed amount to have the federal deduction added back.';
  const amountsOnLine = `${addBackLine!.formLineName} adds back the ${wholeDollarsText(amountTypedByFiler)} you typed, not your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}`;
  if (amountTypedByFiler > federalLossDeduction) return [`${amountsOnLine}.`, howToAddBackAll, sentencesOfState].filter(Boolean).join(' ');
  const amountLeftInIncome = wholeDollarsText(federalLossDeduction - amountTypedByFiler);
  // Before federal AGI could be below zero, only the part of the loss that brought it to zero had to be added back.
  const incomeTooLow = federalAdjustedGrossIncomeOnForm(stateReturnContext.federal) < 0
    ? 'Your federal adjusted gross income is below zero on this return, so the whole loss belongs on this line: the smaller amount makes your state income too low.'
    : 'This state allows none of it, so your state income is too low unless you have a reason for the smaller amount.';
  return [`${amountsOnLine}, so the other ${amountLeftInIncome} still lowers your income on this return.`, incomeTooLow, howToAddBackAll, sentencesOfState].filter(Boolean).join(' ');
}

/** What a return with a federal net operating loss deduction says about it, from the module's statement. */
export function netOperatingLossNote(stateReturnContext: StateContext, treatmentOfDeduction?: StateTreatmentOfNetOperatingLoss): string | null {
  const federalLossDeduction = federalNetOperatingLossDeduction(stateReturnContext.federal);
  if (!federalLossDeduction || !treatmentOfDeduction) return null;
  const nameOfDeduction = `Your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}`;
  const ownLossOfState = treatmentOfDeduction.ownLossOfState;
  const sentencesOfState = [treatmentOfDeduction.sentenceOnReturn?.(stateReturnContext), ownLossOfState && !ownLossOfState.isEnteredByFiler(stateReturnContext) ? ownLossOfState.sentenceAskingForLoss : ''].filter(Boolean).join(' ');
  if (treatmentOfDeduction.kind === 'left_out') return noteOfDeductionLeftOut(stateReturnContext, treatmentOfDeduction.addBackLine, sentencesOfState);
  const incomeSplitOfReturn = stateReturnContext.partYear || stateReturnContext.nonresident;
  if (incomeSplitOfReturn) {
    const notInSplit = `${nameOfDeduction} is not in this state's part of your income.`;
    if (comparedIncomeLeavesDeductionOut(stateReturnContext)) return [notInSplit, treatmentOfDeduction.comparedIncomeWithoutDeduction!.sentenceOnReturn, sentencesOfState].filter(Boolean).join(' ');
    const isAssignedToState = incomeSplitOfReturn.items.some(incomeItem => incomeItem.ref === NET_OPERATING_LOSS_ITEM && incomeItem.parts.length > 0);
    if (!isAssignedToState) return [notInSplit, 'It counts here only if the loss arose while you lived in this state or from sources in it: say so in the income list under "Moved During the Year?".', sentencesOfState].filter(Boolean).join(' ');
  }
  const allowedPartOfDeduction = federalNetOperatingLossAllowed(stateReturnContext);
  if (allowedPartOfDeduction < federalLossDeduction) return [`This state takes ${wholeDollarsText(allowedPartOfDeduction)} of your federal net operating loss deduction of ${wholeDollarsText(federalLossDeduction)}.`, sentencesOfState].filter(Boolean).join(' ');
  return sentencesOfState ? `${nameOfDeduction} lowers your income on this return too. ${sentencesOfState}` : null;
}

/**
 * The federal net operating loss deduction (Schedule 1 line 8a) that a state adds back on a line of its own. An amount
 * typed for that line wins; without one, the federal deduction is added. The return's one note on the deduction
 * (`netOperatingLossNote`) says which was used.
 */
export function federalNetOperatingLossAddBack(stateReturnContext: StateContext): number {
  const treatmentOfDeduction = stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss;
  const amountTypedByFiler = treatmentOfDeduction?.kind === 'left_out' ? pos(treatmentOfDeduction.addBackLine?.amountTypedByFiler(stateReturnContext)) : 0;
  return amountTypedByFiler || federalNetOperatingLossDeduction(stateReturnContext.federal);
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

/**
 * Federal modified taxable income (Form 172 Part II line 9, not below zero), which uses up a loss of an earlier year. With
 * federal losses entered by year it is on the return. Otherwise it is figured from the return: taxable income without the
 * loss deduction, a net capital loss, the section 1202 exclusion and the deduction for seniors, with the items that depend
 * on adjusted gross income as they are on the return.
 */
export function federalModifiedTaxableIncome(stateReturnContext: StateContext): number {
  const federalResultOfYear = stateReturnContext.federal as TaxCalculationSummary;
  const carriedToYear = federalResultOfYear.form172?.carriedToYear;
  if (carriedToYear) return carriedToYear.modifiedTaxableIncome;
  const scheduleOneADeductions = federalResultOfYear.additionalDeductionsCalc;
  return Math.max(0, r2(adjustedGrossIncomeWithoutFloor(federalResultOfYear) + federalNetOperatingLossDeduction(federalResultOfYear)
    - num(federalResultOfYear.itemizedCalc?.chosenDeduction) - num(scheduleOneADeductions?.total) + num(scheduleOneADeductions?.seniorDeduction)
    + pos(-num(federalResultOfYear.incomeLines?.['7'])) + pos(stateReturnContext.input.otherIncome?.form172Facts?.section1202Exclusion)));
}
