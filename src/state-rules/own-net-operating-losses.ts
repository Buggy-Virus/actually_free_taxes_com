/**
 * A state's own net operating losses of earlier years: the input panel, one row for each loss year, and the calculation
 * that uses the losses in order. Any state with `ownLossOfState.rulesOfLosses` on its module gets both. The module gives
 * its rules (which years count, how much income a loss may take) and the income of this year; it never adds up losses.
 *
 * The amounts of a loss are typed as positive numbers.
 */
import type { StateLineFormula } from '../types.js';
import { sentencesOnDifferentIncomesOfOneSpouse, useLossesFromEarliestYear } from '../losses-carried-forward.js';
import { amountTypedOnFormLine, dollars, panelRows, pos } from './common.js';
import { netOperatingLossOfThisYear } from './net-operating-loss.js';
import type { RulesOfStateNetOperatingLosses, StateContext, StateLine, StatePanelDef, StatePanelField } from './types.js';

type PartOfFormula = StateLineFormula['partsOfFormula'][number];

/** One saved row of the panel: one loss year of one state. Every state's row has these members and no others. */
export interface StateNetOperatingLossRow {
  id: number;
  /** The year the loss arose. */
  lossYear?: number;
  /** Whether the filer knows the state's loss, or gives the lines of the loss year to work it out from. */
  sourceOfStateLoss?: 'knownStateLoss' | 'linesOfLossYear';
  knownStateLoss?: number;
  /**
   * The lines of the loss year count only when the loss is worked out from them. This is the amount the state's form starts
   * from: the federal loss, or the state's own negative income of that year.
   */
  lossBeforeStateChanges?: number;
  changesMakingLossLarger?: number;
  changesMakingLossSmaller?: number;
  residencyInLossYear?: 'fullYearResident' | 'nonresidentOrPartYear';
  /** The loss from sources in the state, for a year in which the filer wasn't a resident all year. */
  lossFromStateSources?: number;
  /** What earlier years used up of the loss, years it was carried back to included. */
  amountUsedBeforeThisYear?: number;
  lossYearReturnFiling?: 'filedOnTime' | 'filedLate' | 'notFiled';
  dateLateReturnWasFiled?: string;
  /** Who had the loss, only when it is from before the marriage of a couple filing together. */
  personWithLoss?: '' | 'taxpayer' | 'spouse';
  /** This year's income of that spouse: the most that all of that spouse's losses may take. */
  incomeOfSpouseWithLoss?: number;
}

const keyOfLossPanel = (codeOfState: string): string => `${codeOfState.toLowerCase()}-net-operating-losses`;

const isWorkedOutFromLossYear = (rowOfPanel: Record<string, unknown>): boolean => rowOfPanel.sourceOfStateLoss === 'linesOfLossYear';

/** The panel for a state's own losses, from its module's rules. */
export function ownNetOperatingLossPanel(codeOfState: string, rulesOfLosses: RulesOfStateNetOperatingLosses): StatePanelDef {
  const { nameOfLoss, nameOfLossForm, questionsOnLossYear, furtherQuestionsAsked } = rulesOfLosses;
  const isQuestionAsked = (nameOfQuestion: RulesOfStateNetOperatingLosses['furtherQuestionsAsked'][number]) => furtherQuestionsAsked.includes(nameOfQuestion);
  const questionOnLossYear = (keyOfField: keyof RulesOfStateNetOperatingLosses['questionsOnLossYear'], isAskedOfRow: (rowOfPanel: Record<string, unknown>) => boolean): StatePanelField[] => {
    const textOfQuestion = questionsOnLossYear[keyOfField];
    return textOfQuestion ? [{ key: keyOfField, kind: 'money', ...textOfQuestion, isShownFor: isAskedOfRow }] : [];
  };
  const fieldsOfLoss: StatePanelField[] = [
    { key: 'lossYear', label: 'Year of the loss', kind: 'number' },
    { key: 'sourceOfStateLoss', label: 'How to enter the loss', kind: 'select', changesFieldsShown: true, options: [['knownStateLoss', `I know the ${nameOfLoss}`], ['linesOfLossYear', 'Work it out from that year\'s returns']] },
    { key: 'knownStateLoss', label: `${nameOfLoss} of that year`, kind: 'money', title: `The whole loss of that year, before any of it was used, as a positive number (${nameOfLossForm} of that year).`, isShownFor: rowOfPanel => !isWorkedOutFromLossYear(rowOfPanel) },
    ...questionOnLossYear('lossBeforeStateChanges', isWorkedOutFromLossYear),
    ...questionOnLossYear('changesMakingLossLarger', isWorkedOutFromLossYear),
    ...questionOnLossYear('changesMakingLossSmaller', isWorkedOutFromLossYear),
    ...(questionsOnLossYear.lossFromStateSources ? [{ key: 'residencyInLossYear', label: 'Where you lived that year', kind: 'select' as const, changesFieldsShown: true, isShownFor: isWorkedOutFromLossYear, options: [['fullYearResident', 'In this state all year'], ['nonresidentOrPartYear', 'Elsewhere for all or part of the year']] as [string, string][] }] : []),
    ...questionOnLossYear('lossFromStateSources', isNonresidentLossRow),
    { key: 'amountUsedBeforeThisYear', label: 'Used up before this year', kind: 'money', title: 'All that earlier years used up of this loss, including years it was carried back to. The last year\'s form shows what was left.' },
    ...(isQuestionAsked('lossYearReturnFiling') ? [
      { key: 'lossYearReturnFiling', label: 'This state\'s return for that year', kind: 'select' as const, changesFieldsShown: true, options: (rulesOfLosses.firstYearAfterLateFiling ? [['filedOnTime', 'Filed on time'], ['filedLate', 'Filed late'], ['notFiled', 'Not filed']] : [['filedOnTime', 'Filed'], ['notFiled', 'Not filed']]) as [string, string][] },
      { key: 'dateLateReturnWasFiled', label: 'Date it was filed', kind: 'date' as const, isShownFor: (rowOfPanel: Record<string, unknown>) => rowOfPanel.lossYearReturnFiling === 'filedLate' },
    ] : []),
    ...(isQuestionAsked('lossBeforeMarriage') ? [
      { key: 'personWithLoss', label: 'Loss from before you two married', kind: 'select' as const, changesFieldsShown: true, title: 'On a joint return, a loss from before the marriage lowers only the income of the spouse who had it.', options: [['', 'No'], ['taxpayer', 'Yes, mine'], ['spouse', 'Yes, my spouse\'s']] as [string, string][] },
      { key: 'incomeOfSpouseWithLoss', label: 'This year\'s income of the spouse who had the loss', kind: 'money' as const, title: 'The same amount in every row for this spouse: together those losses can take no more than it.', isShownFor: (rowOfPanel: Record<string, unknown>) => !!rowOfPanel.personWithLoss },
    ] : []),
  ];
  return {
    key: keyOfLossPanel(codeOfState), section: 'adjustments', title: `${nameOfLoss.charAt(0).toUpperCase()}${nameOfLoss.slice(1)}es of earlier years`,
    officialTitle: `${nameOfLossForm}, one for each loss year`, shortExplanation: rulesOfLosses.explanationOnPanel,
    ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add loss year', fields: fieldsOfLoss,
  };
}

function isNonresidentLossRow(rowOfPanel: Record<string, unknown>): boolean {
  return isWorkedOutFromLossYear(rowOfPanel) && rowOfPanel.residencyInLossYear === 'nonresidentOrPartYear';
}

const rulesOfOwnLosses = (stateReturnContext: StateContext): RulesOfStateNetOperatingLosses | undefined =>
  stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss.ownLossOfState?.rulesOfLosses;

/** The rows that hold a loss. An empty row, or a year without an amount, doesn't replace an amount typed for the form line. */
const rowsWithLoss = (stateReturnContext: StateContext): StateNetOperatingLossRow[] =>
  (panelRows(stateReturnContext, keyOfLossPanel(stateReturnContext.code)) as unknown as StateNetOperatingLossRow[])
    .filter(rowOfPanel => pos(isWorkedOutFromLossYear(rowOfPanel as unknown as Record<string, unknown>) ? rowOfPanel.lossBeforeStateChanges : rowOfPanel.knownStateLoss) > 0);

/** The one amount typed for the form line, as in drafts from before the losses by year. */
const amountTypedForFormLine = (stateReturnContext: StateContext, { lineForTypedAmount }: RulesOfStateNetOperatingLosses): number =>
  dollars(amountTypedOnFormLine(stateReturnContext, lineForTypedAmount.keyOfPanel, lineForTypedAmount.keyOfLine));

/** Whether the filer entered the state's own losses, by year or as one amount. For `ownLossOfState.isEnteredByFiler`. */
export const areOwnLossesEntered = (stateReturnContext: StateContext, rulesOfLosses: RulesOfStateNetOperatingLosses): boolean =>
  rowsWithLoss(stateReturnContext).length > 0 || amountTypedForFormLine(stateReturnContext, rulesOfLosses) > 0;

/** The state's loss of one year with the formula that gives it, from the row's answer or the lines of the loss year. */
function stateLossOfRow(rowOfPanel: StateNetOperatingLossRow, rulesOfLosses: RulesOfStateNetOperatingLosses): PartOfFormula {
  const labelOfLoss = `${rulesOfLosses.nameOfLoss} of ${rowOfPanel.lossYear}`;
  const recordOfRow = rowOfPanel as unknown as Record<string, unknown>;
  if (!isWorkedOutFromLossYear(recordOfRow)) return { label: labelOfLoss, amount: dollars(pos(rowOfPanel.knownStateLoss)) };
  const lossPartToStartFrom: PartOfFormula = { label: `${rulesOfLosses.questionsOnLossYear.lossBeforeStateChanges.label} (${rowOfPanel.lossYear})`, amount: dollars(pos(rowOfPanel.lossBeforeStateChanges)) };
  const largerByChanges = rulesOfLosses.questionsOnLossYear.changesMakingLossLarger ? dollars(pos(rowOfPanel.changesMakingLossLarger)) : 0;
  const smallerByChanges = rulesOfLosses.questionsOnLossYear.changesMakingLossSmaller ? dollars(pos(rowOfPanel.changesMakingLossSmaller)) : 0;
  let lossSoFar = lossPartToStartFrom;
  if (largerByChanges) {
    lossSoFar = {
      label: 'Loss after the changes that make it larger', amount: lossSoFar.amount + largerByChanges,
      formulaOfAmount: { operationOnParts: 'add', partsOfFormula: [lossPartToStartFrom, { label: 'State changes that make it larger', amount: largerByChanges }] },
    };
  }
  if (smallerByChanges) {
    lossSoFar = {
      label: 'Loss after the state\'s changes', amount: Math.max(0, lossSoFar.amount - smallerByChanges),
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [lossSoFar, { label: 'State changes that make it smaller', amount: smallerByChanges }] },
    };
  }
  if (rulesOfLosses.questionsOnLossYear.lossFromStateSources && isNonresidentLossRow(recordOfRow)) {
    const lossFromStateSources = dollars(pos(rowOfPanel.lossFromStateSources));
    lossSoFar = {
      label: labelOfLoss, amount: Math.min(lossSoFar.amount, lossFromStateSources),
      formulaOfAmount: { operationOnParts: 'min', partsOfFormula: [lossSoFar, { label: `Loss from sources in the state in ${rowOfPanel.lossYear}`, amount: lossFromStateSources }] },
    };
  }
  return { ...lossSoFar, label: labelOfLoss };
}

const isBeforeMarriage = (rowOfPanel: StateNetOperatingLossRow, rulesOfLosses: RulesOfStateNetOperatingLosses): boolean =>
  rulesOfLosses.furtherQuestionsAsked.includes('lossBeforeMarriage') && !!rowOfPanel.personWithLoss;

const wasFiledLate = (rowOfPanel: StateNetOperatingLossRow, rulesOfLosses: RulesOfStateNetOperatingLosses): boolean =>
  rulesOfLosses.furtherQuestionsAsked.includes('lossYearReturnFiling') && !!rulesOfLosses.firstYearAfterLateFiling && rowOfPanel.lossYearReturnFiling === 'filedLate';

const yearLateReturnWasFiled = (rowOfPanel: StateNetOperatingLossRow): number => Number(String(rowOfPanel.dateLateReturnWasFiled || '').slice(0, 4)) || 0;

/** The first tax year the loss can be used in: the next one, or a later one after a late return. */
function firstYearLossCounts(rowOfPanel: StateNetOperatingLossRow, rulesOfLosses: RulesOfStateNetOperatingLosses): number {
  const yearAfterLoss = Number(rowOfPanel.lossYear) + 1;
  return wasFiledLate(rowOfPanel, rulesOfLosses) ? Math.max(yearAfterLoss, rulesOfLosses.firstYearAfterLateFiling!(yearLateReturnWasFiled(rowOfPanel))) : yearAfterLoss;
}

/** Why a loss can't be used this year, as a sentence that says what to do about it, or null when it can. */
function reasonLossIsNotUsed(rowOfPanel: StateNetOperatingLossRow, taxYearOfReturn: number, rulesOfLosses: RulesOfStateNetOperatingLosses): string | null {
  const yearOfLoss = Number(rowOfPanel.lossYear) || 0;
  if (yearOfLoss < 1900 || yearOfLoss >= taxYearOfReturn) return 'enter the earlier year it comes from';
  if (isBeforeMarriage(rowOfPanel, rulesOfLosses) && String(rowOfPanel.incomeOfSpouseWithLoss ?? '') === '') return 'enter this year\'s income of the spouse who had it';
  const isFilingAsked = rulesOfLosses.furtherQuestionsAsked.includes('lossYearReturnFiling');
  if (isFilingAsked && rowOfPanel.lossYearReturnFiling === 'notFiled') return `file the state's return for ${yearOfLoss} first; a loss counts only once it is on a return`;
  if (wasFiledLate(rowOfPanel, rulesOfLosses) && yearLateReturnWasFiled(rowOfPanel) <= yearOfLoss) return `enter the date the return for ${yearOfLoss} was filed`;
  const firstYearOfUse = firstYearLossCounts(rowOfPanel, rulesOfLosses);
  if (firstYearOfUse > taxYearOfReturn) return `the return for ${yearOfLoss} was filed late, in ${yearLateReturnWasFiled(rowOfPanel)}, so it can first be used in ${firstYearOfUse}`;
  const lastYearOfUse = rulesOfLosses.lastYearLossCounts(yearOfLoss, firstYearOfUse);
  return lastYearOfUse !== undefined && lastYearOfUse < taxYearOfReturn ? `it could be used only up to ${lastYearOfUse}` : null;
}

/** The state's own losses on this year's return. */
export interface OwnNetOperatingLossesOfReturn {
  /** The amount for the form line that takes the loss. */
  lossDeducted: number;
  /** For the return's `lines`: 'NOL-deducted', 'NOL-carried' and, by loss year, 'NOL-2022-left' and so on. */
  linesOfLosses: Record<string, number>;
  stepsOfLosses: StateLine[];
  notesOfLosses: string[];
}

const wholeDollarsText = (amountInDollars: number): string => `$${dollars(amountInDollars).toLocaleString('en-US')}`;

/**
 * Uses the state's own losses on this return, earliest first. `incomeBeforeLosses` is the income the losses are taken
 * from and `incomeUsingUpLosses` the income that decides what is left of them (the same income where a state has no rule
 * for it), each with the state's words and formula. `otherIncomeUsingUpLosses` is for a form that lets the filer choose
 * between two ways: the one that leaves more to carry forward is used. Without losses by year the amount typed for the form
 * line stands; with them it never counts.
 */
export function useOwnNetOperatingLosses(stateReturnContext: StateContext, factsOfReturn: {
  /** The form line that takes the loss: 'Schedule I line 27'. */
  nameOfFormLine: string;
  incomeBeforeLosses: PartOfFormula;
  incomeUsingUpLosses?: PartOfFormula;
  otherIncomeUsingUpLosses?: PartOfFormula;
}): OwnNetOperatingLossesOfReturn {
  const rulesOfLosses = rulesOfOwnLosses(stateReturnContext);
  const taxYearOfReturn = stateReturnContext.year;
  const stepsOfLosses: StateLine[] = [];
  const notesOfLosses: string[] = [];
  const linesOfLosses: Record<string, number> = {};
  const lossOfThisYear = rulesOfLosses ? netOperatingLossOfThisYear(stateReturnContext) : 0;
  if (rulesOfLosses && lossOfThisYear > 0) notesOfLosses.push(`This year has a federal net operating loss of ${wholeDollarsText(lossOfThisYear)}. Fill in ${rulesOfLosses.nameOfLossForm} for ${taxYearOfReturn} as well and keep it: next year's return starts from it.`);
  const enteredLossRows = rowsWithLoss(stateReturnContext);
  const amountTypedAsOne = rulesOfLosses ? amountTypedForFormLine(stateReturnContext, rulesOfLosses) : 0;
  if (!rulesOfLosses || !enteredLossRows.length) return { lossDeducted: amountTypedAsOne, linesOfLosses, stepsOfLosses, notesOfLosses };

  const addToLine = (keyOfLine: string, amountOfLine: number) => { linesOfLosses[keyOfLine] = (linesOfLosses[keyOfLine] || 0) + amountOfLine; };
  const usableLossRows = enteredLossRows.filter(rowOfPanel => {
    const reasonNotUsed = reasonLossIsNotUsed(rowOfPanel, taxYearOfReturn, rulesOfLosses);
    if (!reasonNotUsed) return true;
    const sentenceOnLoss = `${rulesOfLosses.nameOfLoss} ${Number(rowOfPanel.lossYear) ? `of ${rowOfPanel.lossYear}` : 'without a year'} not used: ${reasonNotUsed}`;
    stepsOfLosses.push({ line: '', label: sentenceOnLoss, amount: 0 });
    notesOfLosses.push(`${sentenceOnLoss}.`);
    return false;
  }).sort((x, y) => Number(x.lossYear) - Number(y.lossYear));

  const lossesAtStart = usableLossRows.map(rowOfPanel => {
    const yearOfLoss = Number(rowOfPanel.lossYear);
    const wholeLossOfYear = stateLossOfRow(rowOfPanel, rulesOfLosses);
    const usedBeforeThisYear = Math.min(wholeLossOfYear.amount, dollars(pos(rowOfPanel.amountUsedBeforeThisYear)));
    const leftAtStart: PartOfFormula = {
      label: `Left of the ${yearOfLoss} loss for ${taxYearOfReturn}`, amount: wholeLossOfYear.amount - usedBeforeThisYear,
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [wholeLossOfYear, { label: 'Used up before this year', amount: usedBeforeThisYear }] },
    };
    stepsOfLosses.push({ line: '', ...leftAtStart });
    if (!wholeLossOfYear.amount) notesOfLosses.push(`${rulesOfLosses.nameOfLoss} of ${yearOfLoss}: the amounts entered for that year leave no loss. Check ${isNonresidentLossRow(rowOfPanel as unknown as Record<string, unknown>) ? 'the loss from sources in the state' : 'them'}.`);
    return { yearOfLoss, leftAtStart, isLimitedByIncome: rulesOfLosses.isLossLimitedByIncome(yearOfLoss), lastYearOfUse: rulesOfLosses.lastYearLossCounts(yearOfLoss, firstYearLossCounts(rowOfPanel, rulesOfLosses)) };
  });

  const lossesFromEarliestYear = lossesAtStart.map((lossAtStart, i) => ({
    amountOfLoss: lossAtStart.leftAtStart.amount, isLimitedByIncome: lossAtStart.isLimitedByIncome,
    ...(isBeforeMarriage(usableLossRows[i], rulesOfLosses) ? { spouseWithLoss: { personWithLoss: usableLossRows[i].personWithLoss as 'taxpayer' | 'spouse', incomeOfPerson: dollars(pos(usableLossRows[i].incomeOfSpouseWithLoss)) } } : {}),
  }));
  notesOfLosses.push(...sentencesOnDifferentIncomesOfOneSpouse(lossesFromEarliestYear));
  const { incomeBeforeLosses, incomeUsingUpLosses = factsOfReturn.incomeBeforeLosses, otherIncomeUsingUpLosses } = factsOfReturn;
  const partOfIncomeDeductible = rulesOfLosses.partOfIncomeDeductible;
  const useOfLossesWith = (incomeOfForm: PartOfFormula, leavesOutIncomeKeptByLimit: boolean) => useLossesFromEarliestYear({
    lossesFromEarliestYear, incomeBeforeLosses: incomeBeforeLosses.amount, partOfIncomeDeductible, incomeUsingUpLosses: incomeOfForm.amount, leavesOutIncomeKeptByLimit,
  });
  const totalUsedUp = (useOfLosses: ReturnType<typeof useOfLossesWith>) => useOfLosses.useOfEachLoss.reduce((sumSoFar, useOfLoss) => sumSoFar + useOfLoss.amountUsedUp, 0);
  const useByFirstWay = useOfLossesWith(incomeUsingUpLosses, true);
  const useByOtherWay = otherIncomeUsingUpLosses && useOfLossesWith(otherIncomeUsingUpLosses, false);
  const isOtherWayBetter = !!useByOtherWay && totalUsedUp(useByOtherWay) < totalUsedUp(useByFirstWay);
  const useOfLosses = isOtherWayBetter ? useByOtherWay! : useByFirstWay;
  const incomeOfWayUsed = isOtherWayBetter ? otherIncomeUsingUpLosses! : incomeUsingUpLosses;

  // What may be used of each loss: all that is left, or what the income of the spouse who had it leaves.
  const partsThatMayBeUsed = lossesAtStart.map(({ yearOfLoss, leftAtStart }, i): PartOfFormula => {
    const { amountThatMayBeUsed, incomeOfSpouse, incomeTakenByEarlierLosses } = useOfLosses.useOfEachLoss[i];
    if (incomeOfSpouse === undefined) return leftAtStart;
    const incomeOfSpousePart: PartOfFormula = { label: 'Income of the spouse who had the loss', amount: incomeOfSpouse };
    const partThatMayBeUsed: PartOfFormula = {
      label: `Part of the ${yearOfLoss} loss that one spouse's income can take`, amount: amountThatMayBeUsed,
      formulaOfAmount: { operationOnParts: 'min', partsOfFormula: [leftAtStart, !incomeTakenByEarlierLosses ? incomeOfSpousePart : {
        label: 'Income of that spouse still open', amount: incomeOfSpouse - incomeTakenByEarlierLosses,
        formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [incomeOfSpousePart, { label: 'Earlier losses of that spouse', amount: incomeTakenByEarlierLosses }] },
      }] },
    };
    stepsOfLosses.push({ line: '', ...partThatMayBeUsed });
    return partThatMayBeUsed;
  });

  // The limit in the words of the form: a part of the income that the losses without a limit leave.
  const sumOfUnlimitedLosses = lossesAtStart.reduce((sumSoFar, lossAtStart, i) => sumSoFar + (lossAtStart.isLimitedByIncome ? 0 : partsThatMayBeUsed[i].amount), 0);
  const incomeForLimitedLosses: PartOfFormula = sumOfUnlimitedLosses ? {
    label: `${incomeBeforeLosses.label}, less the losses without a limit`, amount: Math.max(0, incomeBeforeLosses.amount - sumOfUnlimitedLosses),
    formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [incomeBeforeLosses, { label: 'Losses without a limit', amount: sumOfUnlimitedLosses }] },
  } : { ...incomeBeforeLosses, amount: Math.max(0, incomeBeforeLosses.amount) };
  const limitOnLosses: PartOfFormula = partOfIncomeDeductible === 1 ? incomeForLimitedLosses : {
    label: `Most that later losses may take (${partOfIncomeDeductible * 100}%)`, amount: dollars(useOfLosses.limitOnLosses),
    formulaOfAmount: { operationOnParts: 'mul', partsOfFormula: [incomeForLimitedLosses, { label: 'Part of the income', amount: partOfIncomeDeductible, isRate: true }] },
  };
  const isAnyLossLimited = lossesFromEarliestYear.some(lossOfYear => lossOfYear.isLimitedByIncome);
  if (isAnyLossLimited) stepsOfLosses.push({ line: '', ...limitOnLosses });
  linesOfLosses['NOL-income'] = incomeBeforeLosses.amount;
  if (isAnyLossLimited) linesOfLosses['NOL-limit'] = limitOnLosses.amount;

  // Each loss in turn: what is deducted from it, what this year's income uses up of it, and what is left.
  const incomeKeptByLimit = isOtherWayBetter || !isAnyLossLimited ? 0 : dollars(incomeForLimitedLosses.amount * (1 - partOfIncomeDeductible));
  let deductedSoFar = 0;
  let limitedDeductedSoFar = 0;
  let usedUpSoFar = 0;
  const outcomeOfEachLoss = lossesAtStart.map((lossAtStart, i) => {
    const deductedAmountOfLoss = lossAtStart.isLimitedByIncome ? Math.min(partsThatMayBeUsed[i].amount, limitOnLosses.amount - limitedDeductedSoFar) : partsThatMayBeUsed[i].amount;
    const limitStillOpen: PartOfFormula = limitedDeductedSoFar ? {
      label: 'Room left under the limit', amount: limitOnLosses.amount - limitedDeductedSoFar,
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [limitOnLosses, { label: 'Losses of earlier years', amount: limitedDeductedSoFar }] },
    } : limitOnLosses;
    const partOfDeduction: PartOfFormula = {
      label: `${lossAtStart.yearOfLoss} loss used`, amount: deductedAmountOfLoss,
      ...(lossAtStart.isLimitedByIncome ? { formulaOfAmount: { operationOnParts: 'min' as const, partsOfFormula: [partsThatMayBeUsed[i], limitStillOpen] } } : {}),
    };
    if (lossAtStart.isLimitedByIncome) limitedDeductedSoFar += deductedAmountOfLoss;
    deductedSoFar += deductedAmountOfLoss;

    const amountUsedUp = dollars(useOfLosses.useOfEachLoss[i].amountUsedUp);
    const incomeNotUsingUp: PartOfFormula[] = [
      ...(lossAtStart.isLimitedByIncome && incomeKeptByLimit ? [{ label: 'Part of the income the limit keeps taxed', amount: incomeKeptByLimit }] : []),
      ...(usedUpSoFar ? [{ label: 'Income that older losses met', amount: usedUpSoFar }] : []),
    ];
    const incomeStillUsingUp: PartOfFormula = !incomeNotUsingUp.length ? { ...incomeOfWayUsed, amount: Math.max(0, incomeOfWayUsed.amount) } : {
      label: 'Income left to use the loss up', amount: Math.max(0, incomeOfWayUsed.amount - incomeNotUsingUp.reduce((sumSoFar, partNotUsingUp) => sumSoFar + partNotUsingUp.amount, 0)),
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [incomeOfWayUsed, ...incomeNotUsingUp] },
    };
    const partUsedUp: PartOfFormula = {
      label: 'Used up by this year\'s income', amount: amountUsedUp,
      formulaOfAmount: { operationOnParts: 'min', partsOfFormula: [partsThatMayBeUsed[i], incomeStillUsingUp] },
    };
    usedUpSoFar += amountUsedUp;

    const { lastYearOfUse } = lossAtStart;
    const isLastYearOfUse = lastYearOfUse !== undefined && lastYearOfUse <= taxYearOfReturn;
    const amountLeftAfterwards = lossAtStart.leftAtStart.amount - amountUsedUp;
    const keyOfLossYear = `NOL-${lossAtStart.yearOfLoss}`;
    addToLine(`${keyOfLossYear}-left`, lossAtStart.leftAtStart.amount);
    addToLine(`${keyOfLossYear}-deducted`, deductedAmountOfLoss);
    addToLine(`${keyOfLossYear}-used`, amountUsedUp);
    addToLine(`${keyOfLossYear}-expired`, isLastYearOfUse ? amountLeftAfterwards : 0);
    addToLine(`${keyOfLossYear}-carried`, isLastYearOfUse ? 0 : amountLeftAfterwards);
    if (isLastYearOfUse && amountLeftAfterwards > 0) notesOfLosses.push(`${wholeDollarsText(amountLeftAfterwards)} of the ${rulesOfLosses.nameOfLoss} of ${lossAtStart.yearOfLoss} ends with this return: ${lastYearOfUse} is the last year it can be used.`);
    const stepOfLossLeft: StateLine = {
      line: '', label: isLastYearOfUse ? `Left of the ${lossAtStart.yearOfLoss} loss, which ends with this return` : `${lossAtStart.yearOfLoss} loss to carry to ${taxYearOfReturn + 1}`, amount: amountLeftAfterwards,
      formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [lossAtStart.leftAtStart, partUsedUp] },
    };
    return { partOfDeduction, stepOfLossLeft };
  });
  const partsOfDeduction = outcomeOfEachLoss.map(outcomeOfLoss => outcomeOfLoss.partOfDeduction);
  if (partsOfDeduction.length > 1) partsOfDeduction.forEach(partOfDeduction => stepsOfLosses.push({ line: '', ...partOfDeduction }));
  const formulaOfDeduction: StateLineFormula | undefined = partsOfDeduction.length > 1 ? { operationOnParts: 'add', partsOfFormula: partsOfDeduction } : partsOfDeduction[0]?.formulaOfAmount;
  stepsOfLosses.push({ line: '', label: `${rulesOfLosses.nameOfLoss} deducted (${factsOfReturn.nameOfFormLine})`, amount: deductedSoFar, ...(formulaOfDeduction ? { formulaOfAmount: formulaOfDeduction } : {}) });
  if (lossesAtStart.length && factsOfReturn.incomeUsingUpLosses) stepsOfLosses.push({ line: '', ...incomeOfWayUsed });
  stepsOfLosses.push(...outcomeOfEachLoss.map(outcomeOfLoss => outcomeOfLoss.stepOfLossLeft));
  const lossesToCarry = lossesAtStart.map(({ yearOfLoss }) => yearOfLoss).filter((yearOfLoss, i, allYearsOfLosses) => allYearsOfLosses.indexOf(yearOfLoss) === i && linesOfLosses[`NOL-${yearOfLoss}-carried`] > 0);
  if (lossesToCarry.length) notesOfLosses.push(`${rulesOfLosses.nameOfLoss} to carry to ${taxYearOfReturn + 1}: ${lossesToCarry.map(yearOfLoss => `${wholeDollarsText(linesOfLosses[`NOL-${yearOfLoss}-carried`])} of the ${yearOfLoss} loss`).join(', ')}. Keep these amounts for next year's return.`);
  if (lossesAtStart.length) notesOfLosses.push(rulesOfLosses.sentenceOnFiling);
  if (amountTypedAsOne > 0) {
    const sentenceOnTypedAmount = `The ${wholeDollarsText(amountTypedAsOne)} typed for ${factsOfReturn.nameOfFormLine} is not used, because the losses are entered by year: delete it`;
    stepsOfLosses.push({ line: '', label: sentenceOnTypedAmount, amount: 0 });
    notesOfLosses.push(`${sentenceOnTypedAmount}.`);
  }
  linesOfLosses['NOL-deducted'] = deductedSoFar;
  linesOfLosses['NOL-carried'] = lossesToCarry.reduce((sumSoFar, yearOfLoss) => sumSoFar + linesOfLosses[`NOL-${yearOfLoss}-carried`], 0);
  return { lossDeducted: deductedSoFar, linesOfLosses, stepsOfLosses, notesOfLosses };
}
