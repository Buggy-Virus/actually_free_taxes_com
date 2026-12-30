import { sentencesOnDifferentIncomesOfOneSpouse, useLossesFromEarliestYear } from '../losses-carried-forward.js';
import { amountTypedOnFormLine, dollars, panelRows, pos } from './common.js';
import { netOperatingLossOfThisYear } from './net-operating-loss.js';
const keyOfLossPanel = (codeOfState) => `${codeOfState.toLowerCase()}-net-operating-losses`;
const isWorkedOutFromLossYear = (rowOfPanel) => rowOfPanel.sourceOfStateLoss === 'linesOfLossYear';
/** The panel for a state's own losses, from its module's rules. */
export function ownNetOperatingLossPanel(codeOfState, rulesOfLosses) {
    const { nameOfLoss, nameOfLossForm, questionsOnLossYear, furtherQuestionsAsked } = rulesOfLosses;
    const isQuestionAsked = (nameOfQuestion) => furtherQuestionsAsked.includes(nameOfQuestion);
    const questionOnLossYear = (keyOfField, isAskedOfRow) => {
        const textOfQuestion = questionsOnLossYear[keyOfField];
        return textOfQuestion ? [{ key: keyOfField, kind: 'money', ...textOfQuestion, isShownFor: isAskedOfRow }] : [];
    };
    const fieldsOfLoss = [
        { key: 'lossYear', label: 'Year of the loss', kind: 'number' },
        { key: 'sourceOfStateLoss', label: 'How to enter the loss', kind: 'select', changesFieldsShown: true, options: [['knownStateLoss', `I know the ${nameOfLoss}`], ['linesOfLossYear', 'Work it out from that year\'s returns']] },
        { key: 'knownStateLoss', label: `${nameOfLoss} of that year`, kind: 'money', title: `The whole loss of that year, before any of it was used, as a positive number (${nameOfLossForm} of that year).`, isShownFor: rowOfPanel => !isWorkedOutFromLossYear(rowOfPanel) },
        ...questionOnLossYear('lossBeforeStateChanges', isWorkedOutFromLossYear),
        ...questionOnLossYear('changesMakingLossLarger', isWorkedOutFromLossYear),
        ...questionOnLossYear('changesMakingLossSmaller', isWorkedOutFromLossYear),
        ...(questionsOnLossYear.lossFromStateSources ? [{ key: 'residencyInLossYear', label: 'Where you lived that year', kind: 'select', changesFieldsShown: true, isShownFor: isWorkedOutFromLossYear, options: [['fullYearResident', 'In this state all year'], ['nonresidentOrPartYear', 'Elsewhere for all or part of the year']] }] : []),
        ...questionOnLossYear('lossFromStateSources', isNonresidentLossRow),
        { key: 'amountUsedBeforeThisYear', label: 'Used up before this year', kind: 'money', title: 'All that earlier years used up of this loss, including years it was carried back to. The last year\'s form shows what was left.' },
        ...(isQuestionAsked('lossYearReturnFiling') ? [
            { key: 'lossYearReturnFiling', label: 'This state\'s return for that year', kind: 'select', changesFieldsShown: true, options: (rulesOfLosses.firstYearAfterLateFiling ? [['filedOnTime', 'Filed on time'], ['filedLate', 'Filed late'], ['notFiled', 'Not filed']] : [['filedOnTime', 'Filed'], ['notFiled', 'Not filed']]) },
            { key: 'dateLateReturnWasFiled', label: 'Date it was filed', kind: 'date', isShownFor: (rowOfPanel) => rowOfPanel.lossYearReturnFiling === 'filedLate' },
        ] : []),
        ...(isQuestionAsked('lossBeforeMarriage') ? [
            { key: 'personWithLoss', label: 'Loss from before you two married', kind: 'select', changesFieldsShown: true, title: 'On a joint return, a loss from before the marriage lowers only the income of the spouse who had it.', options: [['', 'No'], ['taxpayer', 'Yes, mine'], ['spouse', 'Yes, my spouse\'s']] },
            { key: 'incomeOfSpouseWithLoss', label: 'This year\'s income of the spouse who had the loss', kind: 'money', title: 'The same amount in every row for this spouse: together those losses can take no more than it.', isShownFor: (rowOfPanel) => !!rowOfPanel.personWithLoss },
        ] : []),
    ];
    return {
        key: keyOfLossPanel(codeOfState), section: 'adjustments', title: `${nameOfLoss.charAt(0).toUpperCase()}${nameOfLoss.slice(1)}es of earlier years`,
        officialTitle: `${nameOfLossForm}, one for each loss year`, shortExplanation: rulesOfLosses.explanationOnPanel,
        ratingKey: 'adj-ira', size: 'lg', repeatable: true, addLabel: '+ Add loss year', fields: fieldsOfLoss,
    };
}
function isNonresidentLossRow(rowOfPanel) {
    return isWorkedOutFromLossYear(rowOfPanel) && rowOfPanel.residencyInLossYear === 'nonresidentOrPartYear';
}
const rulesOfOwnLosses = (stateReturnContext) => stateReturnContext.treatmentOfFederalLossAmounts?.netOperatingLoss.ownLossOfState?.rulesOfLosses;
/** The rows that hold a loss. An empty row, or a year without an amount, doesn't replace an amount typed for the form line. */
const rowsWithLoss = (stateReturnContext) => panelRows(stateReturnContext, keyOfLossPanel(stateReturnContext.code))
    .filter(rowOfPanel => pos(isWorkedOutFromLossYear(rowOfPanel) ? rowOfPanel.lossBeforeStateChanges : rowOfPanel.knownStateLoss) > 0);
/** The one amount typed for the form line, as in drafts from before the losses by year. */
const amountTypedForFormLine = (stateReturnContext, { lineForTypedAmount }) => dollars(amountTypedOnFormLine(stateReturnContext, lineForTypedAmount.keyOfPanel, lineForTypedAmount.keyOfLine));
/** Whether the filer entered the state's own losses, by year or as one amount. For `ownLossOfState.isEnteredByFiler`. */
export const areOwnLossesEntered = (stateReturnContext, rulesOfLosses) => rowsWithLoss(stateReturnContext).length > 0 || amountTypedForFormLine(stateReturnContext, rulesOfLosses) > 0;
/** The state's loss of one year with the formula that gives it, from the row's answer or the lines of the loss year. */
function stateLossOfRow(rowOfPanel, rulesOfLosses) {
    const labelOfLoss = `${rulesOfLosses.nameOfLoss} of ${rowOfPanel.lossYear}`;
    const recordOfRow = rowOfPanel;
    if (!isWorkedOutFromLossYear(recordOfRow))
        return { label: labelOfLoss, amount: dollars(pos(rowOfPanel.knownStateLoss)) };
    const lossPartToStartFrom = { label: `${rulesOfLosses.questionsOnLossYear.lossBeforeStateChanges.label} (${rowOfPanel.lossYear})`, amount: dollars(pos(rowOfPanel.lossBeforeStateChanges)) };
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
const isBeforeMarriage = (rowOfPanel, rulesOfLosses) => rulesOfLosses.furtherQuestionsAsked.includes('lossBeforeMarriage') && !!rowOfPanel.personWithLoss;
const wasFiledLate = (rowOfPanel, rulesOfLosses) => rulesOfLosses.furtherQuestionsAsked.includes('lossYearReturnFiling') && !!rulesOfLosses.firstYearAfterLateFiling && rowOfPanel.lossYearReturnFiling === 'filedLate';
const yearLateReturnWasFiled = (rowOfPanel) => Number(String(rowOfPanel.dateLateReturnWasFiled || '').slice(0, 4)) || 0;
/** The first tax year the loss can be used in: the next one, or a later one after a late return. */
function firstYearLossCounts(rowOfPanel, rulesOfLosses) {
    const yearAfterLoss = Number(rowOfPanel.lossYear) + 1;
    return wasFiledLate(rowOfPanel, rulesOfLosses) ? Math.max(yearAfterLoss, rulesOfLosses.firstYearAfterLateFiling(yearLateReturnWasFiled(rowOfPanel))) : yearAfterLoss;
}
/** Why a loss can't be used this year, as a sentence that says what to do about it, or null when it can. */
function reasonLossIsNotUsed(rowOfPanel, taxYearOfReturn, rulesOfLosses) {
    const yearOfLoss = Number(rowOfPanel.lossYear) || 0;
    if (yearOfLoss < 1900 || yearOfLoss >= taxYearOfReturn)
        return 'enter the earlier year it comes from';
    if (isBeforeMarriage(rowOfPanel, rulesOfLosses) && String(rowOfPanel.incomeOfSpouseWithLoss ?? '') === '')
        return 'enter this year\'s income of the spouse who had it';
    const isFilingAsked = rulesOfLosses.furtherQuestionsAsked.includes('lossYearReturnFiling');
    if (isFilingAsked && rowOfPanel.lossYearReturnFiling === 'notFiled')
        return `file the state's return for ${yearOfLoss} first; a loss counts only once it is on a return`;
    if (wasFiledLate(rowOfPanel, rulesOfLosses) && yearLateReturnWasFiled(rowOfPanel) <= yearOfLoss)
        return `enter the date the return for ${yearOfLoss} was filed`;
    const firstYearOfUse = firstYearLossCounts(rowOfPanel, rulesOfLosses);
    if (firstYearOfUse > taxYearOfReturn)
        return `the return for ${yearOfLoss} was filed late, in ${yearLateReturnWasFiled(rowOfPanel)}, so it can first be used in ${firstYearOfUse}`;
    const lastYearOfUse = rulesOfLosses.lastYearLossCounts(yearOfLoss, firstYearOfUse);
    return lastYearOfUse !== undefined && lastYearOfUse < taxYearOfReturn ? `it could be used only up to ${lastYearOfUse}` : null;
}
const wholeDollarsText = (amountInDollars) => `$${dollars(amountInDollars).toLocaleString('en-US')}`;
/**
 * Uses the state's own losses on this return, earliest first. `incomeBeforeLosses` is the income the losses are taken
 * from and `incomeUsingUpLosses` the income that decides what is left of them (the same income where a state has no rule
 * for it), each with the state's words and formula. `otherIncomeUsingUpLosses` is for a form that lets the filer choose
 * between two ways: the one that leaves more to carry forward is used. Without losses by year the amount typed for the form
 * line stands; with them it never counts.
 */
export function useOwnNetOperatingLosses(stateReturnContext, factsOfReturn) {
    const rulesOfLosses = rulesOfOwnLosses(stateReturnContext);
    const taxYearOfReturn = stateReturnContext.year;
    const stepsOfLosses = [];
    const notesOfLosses = [];
    const linesOfLosses = {};
    const lossOfThisYear = rulesOfLosses ? netOperatingLossOfThisYear(stateReturnContext) : 0;
    if (rulesOfLosses && lossOfThisYear > 0)
        notesOfLosses.push(`This year has a federal net operating loss of ${wholeDollarsText(lossOfThisYear)}. Fill in ${rulesOfLosses.nameOfLossForm} for ${taxYearOfReturn} as well and keep it: next year's return starts from it.`);
    const enteredLossRows = rowsWithLoss(stateReturnContext);
    const amountTypedAsOne = rulesOfLosses ? amountTypedForFormLine(stateReturnContext, rulesOfLosses) : 0;
    if (!rulesOfLosses || !enteredLossRows.length)
        return { lossDeducted: amountTypedAsOne, linesOfLosses, stepsOfLosses, notesOfLosses };
    const addToLine = (keyOfLine, amountOfLine) => { linesOfLosses[keyOfLine] = (linesOfLosses[keyOfLine] || 0) + amountOfLine; };
    const usableLossRows = enteredLossRows.filter(rowOfPanel => {
        const reasonNotUsed = reasonLossIsNotUsed(rowOfPanel, taxYearOfReturn, rulesOfLosses);
        if (!reasonNotUsed)
            return true;
        const sentenceOnLoss = `${rulesOfLosses.nameOfLoss} ${Number(rowOfPanel.lossYear) ? `of ${rowOfPanel.lossYear}` : 'without a year'} not used: ${reasonNotUsed}`;
        stepsOfLosses.push({ line: '', label: sentenceOnLoss, amount: 0 });
        notesOfLosses.push(`${sentenceOnLoss}.`);
        return false;
    }).sort((x, y) => Number(x.lossYear) - Number(y.lossYear));
    const lossesAtStart = usableLossRows.map(rowOfPanel => {
        const yearOfLoss = Number(rowOfPanel.lossYear);
        const wholeLossOfYear = stateLossOfRow(rowOfPanel, rulesOfLosses);
        const usedBeforeThisYear = Math.min(wholeLossOfYear.amount, dollars(pos(rowOfPanel.amountUsedBeforeThisYear)));
        const leftAtStart = {
            label: `Left of the ${yearOfLoss} loss for ${taxYearOfReturn}`, amount: wholeLossOfYear.amount - usedBeforeThisYear,
            formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [wholeLossOfYear, { label: 'Used up before this year', amount: usedBeforeThisYear }] },
        };
        stepsOfLosses.push({ line: '', ...leftAtStart });
        if (!wholeLossOfYear.amount)
            notesOfLosses.push(`${rulesOfLosses.nameOfLoss} of ${yearOfLoss}: the amounts entered for that year leave no loss. Check ${isNonresidentLossRow(rowOfPanel) ? 'the loss from sources in the state' : 'them'}.`);
        return { yearOfLoss, leftAtStart, isLimitedByIncome: rulesOfLosses.isLossLimitedByIncome(yearOfLoss), lastYearOfUse: rulesOfLosses.lastYearLossCounts(yearOfLoss, firstYearLossCounts(rowOfPanel, rulesOfLosses)) };
    });
    const lossesFromEarliestYear = lossesAtStart.map((lossAtStart, i) => ({
        amountOfLoss: lossAtStart.leftAtStart.amount, isLimitedByIncome: lossAtStart.isLimitedByIncome,
        ...(isBeforeMarriage(usableLossRows[i], rulesOfLosses) ? { spouseWithLoss: { personWithLoss: usableLossRows[i].personWithLoss, incomeOfPerson: dollars(pos(usableLossRows[i].incomeOfSpouseWithLoss)) } } : {}),
    }));
    notesOfLosses.push(...sentencesOnDifferentIncomesOfOneSpouse(lossesFromEarliestYear));
    const { incomeBeforeLosses, incomeUsingUpLosses = factsOfReturn.incomeBeforeLosses, otherIncomeUsingUpLosses } = factsOfReturn;
    const partOfIncomeDeductible = rulesOfLosses.partOfIncomeDeductible;
    const useOfLossesWith = (incomeOfForm, leavesOutIncomeKeptByLimit) => useLossesFromEarliestYear({
        lossesFromEarliestYear, incomeBeforeLosses: incomeBeforeLosses.amount, partOfIncomeDeductible, incomeUsingUpLosses: incomeOfForm.amount, leavesOutIncomeKeptByLimit,
    });
    const totalUsedUp = (useOfLosses) => useOfLosses.useOfEachLoss.reduce((sumSoFar, useOfLoss) => sumSoFar + useOfLoss.amountUsedUp, 0);
    const useByFirstWay = useOfLossesWith(incomeUsingUpLosses, true);
    const useByOtherWay = otherIncomeUsingUpLosses && useOfLossesWith(otherIncomeUsingUpLosses, false);
    const isOtherWayBetter = !!useByOtherWay && totalUsedUp(useByOtherWay) < totalUsedUp(useByFirstWay);
    const useOfLosses = isOtherWayBetter ? useByOtherWay : useByFirstWay;
    const incomeOfWayUsed = isOtherWayBetter ? otherIncomeUsingUpLosses : incomeUsingUpLosses;
    // What may be used of each loss: all that is left, or what the income of the spouse who had it leaves.
    const partsThatMayBeUsed = lossesAtStart.map(({ yearOfLoss, leftAtStart }, i) => {
        const { amountThatMayBeUsed, incomeOfSpouse, incomeTakenByEarlierLosses } = useOfLosses.useOfEachLoss[i];
        if (incomeOfSpouse === undefined)
            return leftAtStart;
        const incomeOfSpousePart = { label: 'Income of the spouse who had the loss', amount: incomeOfSpouse };
        const partThatMayBeUsed = {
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
    const incomeForLimitedLosses = sumOfUnlimitedLosses ? {
        label: `${incomeBeforeLosses.label}, less the losses without a limit`, amount: Math.max(0, incomeBeforeLosses.amount - sumOfUnlimitedLosses),
        formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [incomeBeforeLosses, { label: 'Losses without a limit', amount: sumOfUnlimitedLosses }] },
    } : { ...incomeBeforeLosses, amount: Math.max(0, incomeBeforeLosses.amount) };
    const limitOnLosses = partOfIncomeDeductible === 1 ? incomeForLimitedLosses : {
        label: `Most that later losses may take (${partOfIncomeDeductible * 100}%)`, amount: dollars(useOfLosses.limitOnLosses),
        formulaOfAmount: { operationOnParts: 'mul', partsOfFormula: [incomeForLimitedLosses, { label: 'Part of the income', amount: partOfIncomeDeductible, isRate: true }] },
    };
    const isAnyLossLimited = lossesFromEarliestYear.some(lossOfYear => lossOfYear.isLimitedByIncome);
    if (isAnyLossLimited)
        stepsOfLosses.push({ line: '', ...limitOnLosses });
    linesOfLosses['NOL-income'] = incomeBeforeLosses.amount;
    if (isAnyLossLimited)
        linesOfLosses['NOL-limit'] = limitOnLosses.amount;
    // Each loss in turn: what is deducted from it, what this year's income uses up of it, and what is left.
    const incomeKeptByLimit = isOtherWayBetter || !isAnyLossLimited ? 0 : dollars(incomeForLimitedLosses.amount * (1 - partOfIncomeDeductible));
    let deductedSoFar = 0;
    let limitedDeductedSoFar = 0;
    let usedUpSoFar = 0;
    const outcomeOfEachLoss = lossesAtStart.map((lossAtStart, i) => {
        const deductedAmountOfLoss = lossAtStart.isLimitedByIncome ? Math.min(partsThatMayBeUsed[i].amount, limitOnLosses.amount - limitedDeductedSoFar) : partsThatMayBeUsed[i].amount;
        const limitStillOpen = limitedDeductedSoFar ? {
            label: 'Room left under the limit', amount: limitOnLosses.amount - limitedDeductedSoFar,
            formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [limitOnLosses, { label: 'Losses of earlier years', amount: limitedDeductedSoFar }] },
        } : limitOnLosses;
        const partOfDeduction = {
            label: `${lossAtStart.yearOfLoss} loss used`, amount: deductedAmountOfLoss,
            ...(lossAtStart.isLimitedByIncome ? { formulaOfAmount: { operationOnParts: 'min', partsOfFormula: [partsThatMayBeUsed[i], limitStillOpen] } } : {}),
        };
        if (lossAtStart.isLimitedByIncome)
            limitedDeductedSoFar += deductedAmountOfLoss;
        deductedSoFar += deductedAmountOfLoss;
        const amountUsedUp = dollars(useOfLosses.useOfEachLoss[i].amountUsedUp);
        const incomeNotUsingUp = [
            ...(lossAtStart.isLimitedByIncome && incomeKeptByLimit ? [{ label: 'Part of the income the limit keeps taxed', amount: incomeKeptByLimit }] : []),
            ...(usedUpSoFar ? [{ label: 'Income that older losses met', amount: usedUpSoFar }] : []),
        ];
        const incomeStillUsingUp = !incomeNotUsingUp.length ? { ...incomeOfWayUsed, amount: Math.max(0, incomeOfWayUsed.amount) } : {
            label: 'Income left to use the loss up', amount: Math.max(0, incomeOfWayUsed.amount - incomeNotUsingUp.reduce((sumSoFar, partNotUsingUp) => sumSoFar + partNotUsingUp.amount, 0)),
            formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [incomeOfWayUsed, ...incomeNotUsingUp] },
        };
        const partUsedUp = {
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
        if (isLastYearOfUse && amountLeftAfterwards > 0)
            notesOfLosses.push(`${wholeDollarsText(amountLeftAfterwards)} of the ${rulesOfLosses.nameOfLoss} of ${lossAtStart.yearOfLoss} ends with this return: ${lastYearOfUse} is the last year it can be used.`);
        const stepOfLossLeft = {
            line: '', label: isLastYearOfUse ? `Left of the ${lossAtStart.yearOfLoss} loss, which ends with this return` : `${lossAtStart.yearOfLoss} loss to carry to ${taxYearOfReturn + 1}`, amount: amountLeftAfterwards,
            formulaOfAmount: { operationOnParts: 'sub', partsOfFormula: [lossAtStart.leftAtStart, partUsedUp] },
        };
        return { partOfDeduction, stepOfLossLeft };
    });
    const partsOfDeduction = outcomeOfEachLoss.map(outcomeOfLoss => outcomeOfLoss.partOfDeduction);
    if (partsOfDeduction.length > 1)
        partsOfDeduction.forEach(partOfDeduction => stepsOfLosses.push({ line: '', ...partOfDeduction }));
    const formulaOfDeduction = partsOfDeduction.length > 1 ? { operationOnParts: 'add', partsOfFormula: partsOfDeduction } : partsOfDeduction[0]?.formulaOfAmount;
    stepsOfLosses.push({ line: '', label: `${rulesOfLosses.nameOfLoss} deducted (${factsOfReturn.nameOfFormLine})`, amount: deductedSoFar, ...(formulaOfDeduction ? { formulaOfAmount: formulaOfDeduction } : {}) });
    if (lossesAtStart.length && factsOfReturn.incomeUsingUpLosses)
        stepsOfLosses.push({ line: '', ...incomeOfWayUsed });
    stepsOfLosses.push(...outcomeOfEachLoss.map(outcomeOfLoss => outcomeOfLoss.stepOfLossLeft));
    const lossesToCarry = lossesAtStart.map(({ yearOfLoss }) => yearOfLoss).filter((yearOfLoss, i, allYearsOfLosses) => allYearsOfLosses.indexOf(yearOfLoss) === i && linesOfLosses[`NOL-${yearOfLoss}-carried`] > 0);
    if (lossesToCarry.length)
        notesOfLosses.push(`${rulesOfLosses.nameOfLoss} to carry to ${taxYearOfReturn + 1}: ${lossesToCarry.map(yearOfLoss => `${wholeDollarsText(linesOfLosses[`NOL-${yearOfLoss}-carried`])} of the ${yearOfLoss} loss`).join(', ')}. Keep these amounts for next year's return.`);
    if (lossesAtStart.length)
        notesOfLosses.push(rulesOfLosses.sentenceOnFiling);
    if (amountTypedAsOne > 0) {
        const sentenceOnTypedAmount = `The ${wholeDollarsText(amountTypedAsOne)} typed for ${factsOfReturn.nameOfFormLine} is not used, because the losses are entered by year: delete it`;
        stepsOfLosses.push({ line: '', label: sentenceOnTypedAmount, amount: 0 });
        notesOfLosses.push(`${sentenceOnTypedAmount}.`);
    }
    linesOfLosses['NOL-deducted'] = deductedSoFar;
    linesOfLosses['NOL-carried'] = lossesToCarry.reduce((sumSoFar, yearOfLoss) => sumSoFar + linesOfLosses[`NOL-${yearOfLoss}-carried`], 0);
    return { lossDeducted: deductedSoFar, linesOfLosses, stepsOfLosses, notesOfLosses };
}
