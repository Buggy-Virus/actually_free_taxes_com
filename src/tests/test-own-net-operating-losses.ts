/**
 * The states' own net operating losses by year (src/state-rules/own-net-operating-losses.ts), and the sign of a loss
 * assigned to a period or state. Amounts of a form are in coverage/cases; here is what must hold for every state that has
 * rules for its losses, so a new state is checked as soon as its module has them.
 */
import assert from 'assert';
import { calculateTaxes } from '../tax-engine.js';
import type { StateLineFormula, StatePanelItem, StateReturnCalculation } from '../types.js';
import { useLossesFromEarliestYear } from '../losses-carried-forward.js';
import { STATE_MODULES } from '../state-rules/index.js';
import { buildModuleStateCalcBlocks } from '../state-rules/engine.js';
import { ownNetOperatingLossPanel } from '../state-rules/own-net-operating-losses.js';
import { allocateIncome, assignedAmountWithSign, sourcingPlan } from '../state-rules/residency.js';
import { makeState } from './helpers.js';

type InputOfReturn = NonNullable<Parameters<typeof makeState>[0]>;
const returnOfState = (codeOfState: string, inputOfReturn: InputOfReturn): StateReturnCalculation =>
  calculateTaxes(makeState(inputOfReturn)).stateReturnsCalc.find(returnOfOneState => returnOfOneState.state === codeOfState)!;

// (a) A part of a loss lowers income however it is typed; an item that can be income in one place and a loss in another
// keeps the sign the filer chose.
{
  const moverWithLoss = (amountTypedByFiler: number, itemOfReturn = 'netOperatingLoss'): InputOfReturn => ({
    year: 2025, residentState: 'VA', w2s: [{ box1: 90000, states: [{ state: 'VA', stateWages: 90000 }] }],
    residencyPeriods: [{ id: 1, state: 'MD', from: '2025-01-01', to: '2025-06-30' }, { id: 2, state: 'VA', from: '2025-07-01', to: '2025-12-31' }],
    otherIncome: { ...makeState({}).otherIncome, otherIncomeItems: [{ id: 1, line: '8a', amount: 20000 }], sources: [{ id: 7, type: 'Schedule K-1', payer: 'LLC', amount: -3000 }] },
    incomeAssignments: [{ id: 1, item: itemOfReturn, periodId: 2, amount: amountTypedByFiler }],
  });
  const amountsAssignedByFiler = (amountTypedByFiler: number, itemOfReturn: string): number[] => {
    const inputOfMover = makeState(moverWithLoss(amountTypedByFiler, itemOfReturn));
    return allocateIncome(inputOfMover, calculateTaxes(inputOfMover), sourcingPlan(inputOfMover, 'VA')).find(itemAllocated => itemAllocated.ref === itemOfReturn)!.parts.filter(partOfItem => partOfItem.how === 'assigned').map(partOfItem => partOfItem.amount);
  };
  assert.deepStrictEqual(amountsAssignedByFiler(4000, 'netOperatingLoss'), [-4000], 'a positive amount is a part of the loss');
  assert.deepStrictEqual(amountsAssignedByFiler(-4000, 'netOperatingLoss'), [-4000], 'a negative amount means the same');
  for (const amountTypedByFiler of [4000, -4000]) assert.strictEqual(assignedAmountWithSign({ ref: 'schedule1Line:8s', line: 's1-8 other', amount: -5000 }, amountTypedByFiler, -5000), -4000, 'another line that is only subtracted');
  assert.deepStrictEqual(amountsAssignedByFiler(26000, 'netOperatingLoss'), [-20000], 'no more of the loss than there is');
  assert.deepStrictEqual(amountsAssignedByFiler(5000, 'source:7'), [5000], 'a business that earned money in one place and lost it in another');
  assert.deepStrictEqual(amountsAssignedByFiler(-5000, 'source:7'), [-5000]);
  assert.strictEqual(returnOfState('VA', moverWithLoss(8000)).stateTaxableIncome, returnOfState('VA', moverWithLoss(-8000)).stateTaxableIncome);
  assert.ok(returnOfState('VA', moverWithLoss(8000)).stateTaxableIncome < returnOfState('VA', moverWithLoss(1000)).stateTaxableIncome, 'more of the loss, less income');
  assert.strictEqual(assignedAmountWithSign({ ref: 'w2:0', line: '1z', amount: 60000 }, 25000, 60000), 25000);
  console.log('✓ An assigned part of a loss lowers income with or without a minus sign');
}

// (b) The order of losses: the ones without a limit first take their full amount, the others share what the limit leaves,
// and a loss is never both deducted and carried forward.
{
  const useOfTwoLosses = useLossesFromEarliestYear({ lossesFromEarliestYear: [{ amountOfLoss: 20000, isLimitedByIncome: false }, { amountOfLoss: 100000, isLimitedByIncome: true }], incomeBeforeLosses: 70000, partOfIncomeDeductible: 0.8, incomeUsingUpLosses: 70000 });
  assert.deepStrictEqual(useOfTwoLosses, { limitOnLosses: 40000, useOfEachLoss: [{ deductedAmountOfLoss: 20000, amountUsedUp: 20000 }, { deductedAmountOfLoss: 40000, amountUsedUp: 40000 }] });
  const useWithoutIncome = useLossesFromEarliestYear({ lossesFromEarliestYear: [{ amountOfLoss: 5000, isLimitedByIncome: true }], incomeBeforeLosses: -9000, partOfIncomeDeductible: 1, incomeUsingUpLosses: -9000 });
  assert.deepStrictEqual(useWithoutIncome.useOfEachLoss, [{ deductedAmountOfLoss: 0, amountUsedUp: 0 }]);
  console.log('✓ Losses are used from the earliest year');
}

// (c) For every state with rules for its own losses, in every year and for each kind of return.
const statesWithLossRules = Object.values(STATE_MODULES).filter(moduleOfState => moduleOfState.treatmentOfFederalLossAmounts?.netOperatingLoss.ownLossOfState?.rulesOfLosses);
assert.ok(['NE', 'NM'].every(codeOfState => statesWithLossRules.some(moduleOfState => moduleOfState.code === codeOfState)));
/** The amount of a formula from its parts. A subtraction in `max(0, ...)` shows its floor in the amount alone. */
const amountFromParts = (formulaOfLine: StateLineFormula): number => {
  const amountsOfParts = formulaOfLine.partsOfFormula.map(partOfFormula => partOfFormula.amount);
  switch (formulaOfLine.operationOnParts) {
    case 'add': return amountsOfParts.reduce((x, y) => x + y, 0);
    case 'sub': return amountsOfParts.slice(1).reduce((x, y) => x - y, amountsOfParts[0]);
    case 'mul': return amountsOfParts.reduce((x, y) => x * y, 1);
    case 'min': return Math.min(...amountsOfParts);
    default: return Math.max(...amountsOfParts);
  }
};
const checkFormulaOfAmount = (labelOfAmount: string, amountOnScreen: number, formulaOfLine?: StateLineFormula): void => {
  if (!formulaOfLine) return;
  const amountWorkedOut = amountFromParts(formulaOfLine);
  assert.ok(Math.abs(amountOnScreen - amountWorkedOut) <= 0.5 || (amountOnScreen === 0 && amountWorkedOut < 0), `${labelOfAmount}: shows ${amountOnScreen}, its formula gives ${amountWorkedOut}`);
  formulaOfLine.partsOfFormula.forEach(partOfFormula => checkFormulaOfAmount(`${labelOfAmount} > ${partOfFormula.label}`, partOfFormula.amount, partOfFormula.formulaOfAmount));
};
for (const moduleOfState of statesWithLossRules) {
  const codeOfState = moduleOfState.code;
  const panelOfLosses = moduleOfState.panels.find(panelOfState => panelOfState.key === `${codeOfState.toLowerCase()}-net-operating-losses`)!;
  assert.ok(panelOfLosses && panelOfLosses.repeatable, `${codeOfState}: the panel for the losses by year is on the module`);
  const typedLinePanel = { NE: ['ne-schedule-i', 'nebraskaNol'], NM: ['nm-schedules', 'ADJ8'] }[codeOfState];
  const panelWithLosses = (...rowsOfLosses: Record<string, unknown>[]): StatePanelItem => ({ id: 1, state: codeOfState, section: 'adjustments', itemKey: panelOfLosses.key, amount: 0, rows: rowsOfLosses.map((rowOfLoss, i) => ({ id: i + 1, ...rowOfLoss })) });
  const rowWithKnownLoss = (yearOfLoss: number, amountOfLoss: number): Record<string, unknown> => ({ lossYear: yearOfLoss, sourceOfStateLoss: 'knownStateLoss', knownStateLoss: amountOfLoss, lossYearReturnFiling: 'filedOnTime' });
  for (const taxYearOfReturn of [2024, 2025, 2026] as const) {
    const inputsByResidency: Record<string, InputOfReturn> = {
      resident: { residentState: codeOfState },
      mover: { residentState: codeOfState, residencyPeriods: [{ id: 1, state: 'TX', from: `${taxYearOfReturn}-01-01`, to: `${taxYearOfReturn}-06-30` }, { id: 2, state: codeOfState, from: `${taxYearOfReturn}-07-01`, to: `${taxYearOfReturn}-12-31` }] },
      nonresident: { residentState: 'TX' },
    };
    for (const [kindOfReturn, inputOfResidency] of Object.entries(inputsByResidency)) {
      const nameOfCheck = `${codeOfState} ${taxYearOfReturn} ${kindOfReturn}`;
      const returnWithPanels = (...panelsOfState: StatePanelItem[]) => returnOfState(codeOfState, {
        year: taxYearOfReturn, ...inputOfResidency, statePanels: panelsOfState,
        w2s: [{ box1: 70000, states: [{ state: 'TX', stateWages: 70000 }] }, { box1: 50000, states: [{ state: codeOfState, stateWages: 50000 }] }],
      });
      const incomeAndTaxOf = (returnOfOneState: StateReturnCalculation) => [returnOfOneState.stateTaxableIncome, returnOfOneState.stateTaxLiability];
      const returnWithoutLoss = returnWithPanels();
      const returnWithLoss = returnWithPanels(panelWithLosses(rowWithKnownLoss(2021, 15000)));
      assert.ok(returnWithLoss.stateTaxLiability < returnWithoutLoss.stateTaxLiability, `${nameOfCheck}: the loss lowers the tax`);
      assert.strictEqual(returnWithoutLoss.stateTaxableIncome - returnWithLoss.stateTaxableIncome, 15000, `${nameOfCheck}: by the loss, once`);
      if (typedLinePanel) {
        const panelWithTypedAmount = (amountTypedByFiler: number): StatePanelItem => ({ id: 2, state: codeOfState, section: 'adjustments', itemKey: typedLinePanel[0], amount: 0, rows: [{ id: 1, line: typedLinePanel[1], amount: amountTypedByFiler }] });
        assert.deepStrictEqual(incomeAndTaxOf(returnWithPanels(panelWithTypedAmount(15000))), incomeAndTaxOf(returnWithLoss), `${nameOfCheck}: one amount typed for the line, as in older drafts, gives the same return`);
        const returnWithBoth = returnWithPanels(panelWithLosses(rowWithKnownLoss(2021, 15000)), panelWithTypedAmount(9000));
        assert.deepStrictEqual(incomeAndTaxOf(returnWithBoth), incomeAndTaxOf(returnWithLoss), `${nameOfCheck}: the typed amount never joins the losses by year`);
        assert.ok(returnWithBoth.notes!.some(noteOnReturn => /\$9,000 typed .* is not used/.test(noteOnReturn)) && returnWithBoth.steps!.some(stepOfReturn => /\$9,000 typed/.test(stepOfReturn.label)), `${nameOfCheck}: the return and the screen say so`);
        assert.deepStrictEqual(incomeAndTaxOf(returnWithPanels(panelWithLosses({ lossYear: 2021, sourceOfStateLoss: 'knownStateLoss' }), panelWithTypedAmount(15000))), incomeAndTaxOf(returnWithLoss), `${nameOfCheck}: a row without an amount doesn't replace the typed amount`);
      }
      // A loss larger than the income, with an older one: nothing is lost and nothing counts twice.
      const returnWithTwoLosses = returnWithPanels(panelWithLosses({ ...rowWithKnownLoss(2022, 300000), amountUsedBeforeThisYear: 20000 }, rowWithKnownLoss(2019, 10000)));
      for (const yearOfLoss of [2019, 2022]) {
        const amountOnLine = (nameOfLine: string) => returnWithTwoLosses.lines![`NOL-${yearOfLoss}-${nameOfLine}`];
        assert.strictEqual(amountOnLine('left'), amountOnLine('used') + amountOnLine('expired') + amountOnLine('carried'), `${nameOfCheck}: the ${yearOfLoss} loss is used, ended or carried`);
        if (kindOfReturn === 'resident') assert.ok(amountOnLine('used') >= amountOnLine('deducted'), `${nameOfCheck}: what is deducted of the ${yearOfLoss} loss isn't carried forward as well`);
      }
      assert.strictEqual(returnWithTwoLosses.lines!['NOL-2019-deducted'], 10000, `${nameOfCheck}: the earlier loss goes first`);
      assert.ok(returnWithTwoLosses.lines!['NOL-2022-carried'] > 0 && returnWithTwoLosses.notes!.some(noteOnReturn => noteOnReturn.includes(`to carry to ${taxYearOfReturn + 1}`)), `${nameOfCheck}: what is left is named`);
      // The screen shows the working, before the taxable income it leads to, and each formula gives its amount.
      for (const returnOnScreen of [returnWithLoss, returnWithTwoLosses]) {
        returnOnScreen.steps!.forEach(stepOfReturn => checkFormulaOfAmount(`${nameOfCheck}: ${stepOfReturn.label}`, stepOfReturn.amount, stepOfReturn.formulaOfAmount));
        const linesOfIncomeBlock = buildModuleStateCalcBlocks(returnOnScreen)[0].lines.map(lineOfBlock => lineOfBlock.pluggedTokens.concat(lineOfBlock.generalTokens).map(tokenOfFormula => tokenOfFormula.text || tokenOfFormula.valueFormatted || '').join(''));
        assert.ok(returnOnScreen.steps!.some(stepOfReturn => stepOfReturn.label.includes('deducted (')), `${nameOfCheck}: a step shows the loss deducted`);
        assert.ok(linesOfIncomeBlock.some(textOfLine => textOfLine.includes('Used up before this year')), `${nameOfCheck}: the working is on the screen`);
        const positionOfStep = (textInLabel: string) => returnOnScreen.steps!.findIndex(stepOfReturn => stepOfReturn.label.toLowerCase().includes(textInLabel));
        assert.ok(positionOfStep('to carry to') < positionOfStep('taxable income'), `${nameOfCheck}: no step on the loss ends the income block early`);
      }
      // Losses that can't be used are named, with what to do, and don't count.
      for (const rowNotUsable of [{ ...rowWithKnownLoss(taxYearOfReturn, 8000) }, { ...rowWithKnownLoss(0, 8000) }, { ...rowWithKnownLoss(1995, 8000) }, { ...rowWithKnownLoss(2021, 8000), lossYearReturnFiling: 'notFiled' }]) {
        const returnNotUsable = returnWithPanels(panelWithLosses(rowNotUsable));
        assert.deepStrictEqual(incomeAndTaxOf(returnNotUsable), incomeAndTaxOf(returnWithoutLoss), `${nameOfCheck}: ${JSON.stringify(rowNotUsable)} doesn't count`);
        assert.ok(returnNotUsable.notes!.some(noteOnReturn => noteOnReturn.includes('not used: ')) && returnNotUsable.steps!.some(stepOfReturn => stepOfReturn.label.includes('not used: ')), `${nameOfCheck}: and the return says why`);
      }
      // Answers to questions that are no longer shown don't count.
      const answersOfBothWays = { ...rowWithKnownLoss(2021, 15000), lossBeforeStateChanges: 90000, changesMakingLossLarger: 700, changesMakingLossSmaller: 800, residencyInLossYear: 'nonresidentOrPartYear', lossFromStateSources: 40 };
      assert.deepStrictEqual(incomeAndTaxOf(returnWithPanels(panelWithLosses(answersOfBothWays))), incomeAndTaxOf(returnWithLoss), `${nameOfCheck}: a known loss is not worked out again`);
      const workedOutAsResident = returnWithPanels(panelWithLosses({ ...answersOfBothWays, sourceOfStateLoss: 'linesOfLossYear', lossBeforeStateChanges: 15000, changesMakingLossLarger: 0, changesMakingLossSmaller: 0, residencyInLossYear: 'fullYearResident' }));
      assert.deepStrictEqual(incomeAndTaxOf(workedOutAsResident), incomeAndTaxOf(returnWithLoss), `${nameOfCheck}: a loss worked out from its year gives the same return`);
    }
  }
}
console.log('✓ The states\' own losses: once, from the earliest year, for residents, movers and nonresidents, with the working on the screen');

// (d) The panel asks only what the state's rules need, and a question that depends on an answer appears with that answer.
{
  const rulesOfNebraska = STATE_MODULES.NE.treatmentOfFederalLossAmounts!.netOperatingLoss.ownLossOfState!.rulesOfLosses!;
  const keysOfFieldsShown = (rulesOfLosses: typeof rulesOfNebraska, rowOfPanel: Record<string, unknown>) => ownNetOperatingLossPanel('XX', rulesOfLosses).fields!.filter(fieldOfPanel => !fieldOfPanel.isShownFor || fieldOfPanel.isShownFor(rowOfPanel)).map(fieldOfPanel => fieldOfPanel.key);
  assert.deepStrictEqual(keysOfFieldsShown(rulesOfNebraska, {}), ['lossYear', 'sourceOfStateLoss', 'knownStateLoss', 'amountUsedBeforeThisYear', 'lossYearReturnFiling', 'incomeOfSpouseWithLoss']);
  assert.deepStrictEqual(keysOfFieldsShown(rulesOfNebraska, { sourceOfStateLoss: 'linesOfLossYear', residencyInLossYear: 'nonresidentOrPartYear' }),
    ['lossYear', 'sourceOfStateLoss', 'lossBeforeStateChanges', 'changesMakingLossLarger', 'changesMakingLossSmaller', 'residencyInLossYear', 'lossFromStateSources', 'amountUsedBeforeThisYear', 'lossYearReturnFiling', 'incomeOfSpouseWithLoss']);
  const rulesOfOtherState = { ...rulesOfNebraska, questionsOnLossYear: { lossBeforeStateChanges: rulesOfNebraska.questionsOnLossYear.lossBeforeStateChanges }, furtherQuestionsAsked: ['personWithLoss' as const] };
  assert.deepStrictEqual(keysOfFieldsShown(rulesOfOtherState, { sourceOfStateLoss: 'linesOfLossYear', residencyInLossYear: 'nonresidentOrPartYear' }), ['lossYear', 'sourceOfStateLoss', 'lossBeforeStateChanges', 'amountUsedBeforeThisYear', 'personWithLoss']);
  const rulesOfNewMexico = STATE_MODULES.NM.treatmentOfFederalLossAmounts!.netOperatingLoss.ownLossOfState!.rulesOfLosses!;
  assert.ok(keysOfFieldsShown(rulesOfNewMexico, { lossYearReturnFiling: 'filedLate' }).includes('dateLateReturnWasFiled') && !keysOfFieldsShown(rulesOfNewMexico, {}).includes('dateLateReturnWasFiled'));
  console.log('✓ The panel for a state\'s own losses asks what the state\'s rules need');
}
