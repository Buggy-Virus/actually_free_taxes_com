/**
 * The working of a worksheet the app fills in, line by line: the general formula and the same formula with the filer's
 * numbers. A formula names other lines in braces, "{3} − {4}", so both forms come from one text. The amounts themselves are
 * figured by the rule that owns the worksheet; nothing is figured here.
 */
import { dollarsAndCents } from './amount-text.js';

export interface WorksheetLineShown {
  /** The line's key in the figured amounts. Keys that start with a digit are the form's own line numbers. */
  keyOfLine: string;
  nameOfLine: string;
  /** Left out for a line that is entered or comes from elsewhere. Of several, the first whose lines were all figured is the
   * one the rule used. */
  formulaOfLine?: string | string[];
  /** Dollars unless given. */
  unitOfLine?: 'number' | 'percent';
}

const escapeTextForHtml = (textToEscape: string) => textToEscape.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const isFormLineNumber = (keyOfLine: string) => /^\d/.test(keyOfLine);

/** The first of a line's formulas whose lines were all figured. */
export const formulaUsedForLine = (formulaOfLine: string | string[] | undefined, figuredLineAmounts: Record<string, number>): string | undefined => ([] as string[]).concat(formulaOfLine || [])
  .find(possibleFormula => (possibleFormula.match(/\{\w+\}/g) || []).every(lineReference => figuredLineAmounts[lineReference.slice(1, -1)] !== undefined));

/** The working as a section that opens on a click. Lines the worksheet didn't reach are left out. */
export function renderFiguredWorksheet(titleOfWorksheet: string, linesOfWorksheet: WorksheetLineShown[], figuredLineAmounts: Record<string, number> | undefined): string {
  if (!figuredLineAmounts) return '';
  const lineByKey = new Map(linesOfWorksheet.map(oneWorksheetLine => [oneWorksheetLine.keyOfLine, oneWorksheetLine] as [string, WorksheetLineShown]));
  const amountAsText = (keyOfLine: string): string => {
    const figuredLineAmount = figuredLineAmounts[keyOfLine] ?? 0;
    const unitOfLine = lineByKey.get(keyOfLine)?.unitOfLine;
    return unitOfLine === 'percent' ? `${figuredLineAmount}%` : unitOfLine === 'number' ? String(figuredLineAmount) : dollarsAndCents(figuredLineAmount);
  };
  // "Column b: wages the state taxed" is referred to as "column b". "FUTA wages in CA" keeps its capitals.
  const lineReferenceText = (keyOfLine: string): string => {
    if (isFormLineNumber(keyOfLine)) return `line ${keyOfLine}`;
    const shortNameOfLine = (lineByKey.get(keyOfLine)?.nameOfLine || keyOfLine).split(':')[0];
    return /^[A-Z]{2}/.test(shortNameOfLine) ? shortNameOfLine : shortNameOfLine.charAt(0).toLowerCase() + shortNameOfLine.slice(1);
  };
  const renderedWorksheetLines = linesOfWorksheet.filter(({ keyOfLine }) => figuredLineAmounts[keyOfLine] !== undefined).map(({ keyOfLine, nameOfLine, formulaOfLine }) => {
    const formulaThatApplies = formulaUsedForLine(formulaOfLine, figuredLineAmounts);
    const generalFormulaText = formulaThatApplies ? ` = ${formulaThatApplies.replace(/\{(\w+)\}/g, (_, referencedLineKey) => lineReferenceText(referencedLineKey))}` : '';
    const formulaWithAmounts = formulaThatApplies ? `${formulaThatApplies.replace(/\{(\w+)\}/g, (_, referencedLineKey) => amountAsText(referencedLineKey))} = ` : '';
    return `<li>${escapeTextForHtml(`${isFormLineNumber(keyOfLine) ? `${keyOfLine}. ` : ''}${nameOfLine}${generalFormulaText}`)}<br>${escapeTextForHtml(formulaWithAmounts)}<strong>${escapeTextForHtml(amountAsText(keyOfLine))}</strong></li>`;
  });
  return renderedWorksheetLines.length === 0 ? '' : `<details class="sub-advanced-details figured-worksheet"><summary>${escapeTextForHtml(titleOfWorksheet)}</summary><ul class="figured-worksheet-lines">${renderedWorksheetLines.join('')}</ul></details>`;
}

export const describeWorksheetLine = (keyOfLine: string, nameOfLine: string, formulaOfLine?: string | string[], unitOfLine?: 'number' | 'percent'): WorksheetLineShown => ({ keyOfLine, nameOfLine, formulaOfLine, unitOfLine });

/** Pub. 525 Worksheet 2, and the refigured tax of that year. */
export const RECOVERY_WORKSHEET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('refundOnForms1099G', 'State and local income tax refund on Forms 1099-G'),
  describeWorksheetLine('stateTaxPaidForThatYear', 'State income tax paid for that year'),
  describeWorksheetLine('stateTaxPaidAfterThatYear', 'Part of that tax paid this year'),
  describeWorksheetLine('refundOfTaxPaidThisYear', 'Refund of tax paid this year', 'the smaller of {refundOnForms1099G} × {stateTaxPaidAfterThatYear} ÷ {stateTaxPaidForThatYear} and {refundOnForms1099G}'),
  describeWorksheetLine('refundOfTaxPaidThatYear', 'Refund that counts for that year', '{refundOnForms1099G} − {refundOfTaxPaidThisYear}'),
  describeWorksheetLine('1a', 'State and local income tax refunds, after the limit on state and local taxes'),
  describeWorksheetLine('1b', 'Property tax refunds, after the same limit'),
  describeWorksheetLine('2', 'Other recoveries'),
  describeWorksheetLine('3', 'All recoveries', '{1a} + {1b} + {2}'),
  describeWorksheetLine('4', 'Itemized deductions of that year'),
  describeWorksheetLine('5', 'Deductions refunded before'),
  describeWorksheetLine('6', 'Deductions left', '{4} − {5}'),
  describeWorksheetLine('7', 'Standard deduction of that year'),
  describeWorksheetLine('8', 'Deductions over the standard deduction', '{6} − {7}'),
  describeWorksheetLine('9', 'Recovery that lowered income', 'the smaller of {3} and {8}'),
  describeWorksheetLine('10', 'Taxable income of that year'),
  describeWorksheetLine('taxableIncomeBelowZero', 'How far taxable income was below zero'),
  describeWorksheetLine('11', 'Recovery to include', ['{9} − {taxableIncomeBelowZero}, not below zero', '{9}']),
  describeWorksheetLine('recoveryThatCanBeTested', 'Part of line 11 whose tax can be figured again'),
  describeWorksheetLine('taxOfThatYear', 'Tax of that year: regular tax and alternative minimum tax'),
  describeWorksheetLine('taxWithRecoveryAdded', 'The same tax with that part added back to income'),
  describeWorksheetLine('creditsNotUsedThatYear', 'Credits not used that year'),
  describeWorksheetLine('taxIncreaseWithRecovery', 'Extra tax after those credits', '{taxWithRecoveryAdded} − {taxOfThatYear} − {creditsNotUsedThatYear}, not below zero'),
  describeWorksheetLine('recoveryThatSavedNoTax', 'Most that can be added back before the tax after credits rises'),
  describeWorksheetLine('includedAfterRefiguring', 'Part of line 11 that had lowered that year\'s tax', '{11} − {recoveryThatSavedNoTax}'),
];

/** Children's annuities under the same contract are added to each formula when there are any. */
const withChildrensAnnuitiesFirst = (keyOfChildrensLine: string, formulasOfContract: string[]): string[] =>
  [...formulasOfContract.map(formulaOfContract => `${formulaOfContract} + {${keyOfChildrensLine}}`), ...formulasOfContract];

/** Pub. 939, General Rule, and 26 CFR 1.72-5 for a payment that changes at the first death. */
export const GENERAL_RULE_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('netCostOfContract', 'Net cost'),
  describeWorksheetLine('totalGuaranteedAmount', 'Total the contract guarantees to pay back'),
  describeWorksheetLine('yearsOfGuaranteedPayments', 'Years of guaranteed payments', undefined, 'number'),
  describeWorksheetLine('refundFeaturePercentage', 'Table VII percentage', undefined, 'percent'),
  describeWorksheetLine('refundFeatureValue', 'Value of the refund feature', '{refundFeaturePercentage} × the smaller of {totalGuaranteedAmount} and {netCostOfContract}, in whole dollars'),
  describeWorksheetLine('investmentInContract', 'Investment in the contract', ['{netCostOfContract} − {refundFeatureValue}, not below zero', '{netCostOfContract}']),
  describeWorksheetLine('firstRegularPayment', 'First regular payment'),
  describeWorksheetLine('paymentAfterFirstDeath', 'Payment after the first death'),
  describeWorksheetLine('survivorPaymentShare', 'Payment after the first death as a share of the first payment', undefined, 'number'),
  describeWorksheetLine('paymentsPerYear', 'Payments a year', undefined, 'number'),
  describeWorksheetLine('yearsOfPayments', 'Years of payments', undefined, 'number'),
  describeWorksheetLine('multiple', 'Table multiple for one life: Table V, or Table VIII when the years are limited', undefined, 'number'),
  describeWorksheetLine('lastSurvivorMultiple', 'Table VI multiple', undefined, 'number'),
  describeWorksheetLine('bothAliveMultiple', 'Table VIA multiple', undefined, 'number'),
  describeWorksheetLine('otherAnnuitiesExpectedReturn', 'Expected return of the children\'s annuities'),
  describeWorksheetLine('expectedReturnOfContract', 'Expected return', withChildrensAnnuitiesFirst('otherAnnuitiesExpectedReturn', [
    '{paymentsPerYear} × ({paymentAfterFirstDeath} × {lastSurvivorMultiple} + ({firstRegularPayment} − {paymentAfterFirstDeath}) × {bothAliveMultiple})',
    '{paymentsPerYear} × ({firstRegularPayment} × {multiple} + {paymentAfterFirstDeath} × ({lastSurvivorMultiple} − {multiple}))',
    '{paymentsPerYear} × {firstRegularPayment} × {multiple}',
    '{paymentsPerYear} × {firstRegularPayment} × {yearsOfPayments}',
  ])),
  describeWorksheetLine('otherAnnuitiesExpectedPayments', 'Expected return of the children\'s annuities as a number of first payments', '{otherAnnuitiesExpectedReturn} ÷ {firstRegularPayment}', 'number'),
  describeWorksheetLine('expectedPayments', 'Expected number of payments', withChildrensAnnuitiesFirst('otherAnnuitiesExpectedPayments', [
    '{paymentsPerYear} × ({survivorPaymentShare} × {lastSurvivorMultiple} + (1 − {survivorPaymentShare}) × {bothAliveMultiple})',
    '{paymentsPerYear} × ({multiple} + {survivorPaymentShare} × ({lastSurvivorMultiple} − {multiple}))',
    '{paymentsPerYear} × {multiple}',
    '{paymentsPerYear} × {yearsOfPayments}',
  ]), 'number'),
  describeWorksheetLine('exclusionPercentage', 'Exclusion percentage', '{investmentInContract} ÷ {expectedReturnOfContract}, at most 100%', 'percent'),
  describeWorksheetLine('shareOfSurvivorPaidNow', 'Share of the payment that the survivor now receives', undefined, 'number'),
  describeWorksheetLine('paymentPercentageAppliesTo', 'Payment the percentage applies to: the first one, or the survivor\'s first one'),
  describeWorksheetLine('taxFreePerPayment', 'Tax-free part of each payment', ['{exclusionPercentage} × {paymentPercentageAppliesTo}', '{investmentInContract} ÷ {expectedPayments} × {shareOfSurvivorPaidNow}', '{investmentInContract} ÷ {expectedPayments}']),
  describeWorksheetLine('paymentsReceivedThisYear', 'Payments received this year', undefined, 'number'),
  describeWorksheetLine('amountReceivedThisYear', 'Amount received this year'),
  describeWorksheetLine('costNotYetRecovered', 'Cost not yet recovered'),
  describeWorksheetLine('taxFreeThisYear', 'Tax free this year', [
    'the smallest of {exclusionPercentage} × {paymentPercentageAppliesTo} × {paymentsReceivedThisYear}, {costNotYetRecovered} and {amountReceivedThisYear}',
    'the smallest of {taxFreePerPayment} × {paymentsReceivedThisYear}, {costNotYetRecovered} and {amountReceivedThisYear}',
    'the smaller of {exclusionPercentage} × {paymentPercentageAppliesTo} × {paymentsReceivedThisYear} and {amountReceivedThisYear}',
    'the smaller of {taxFreePerPayment} × {paymentsReceivedThisYear} and {amountReceivedThisYear}',
  ]),
  describeWorksheetLine('costLeftForNextYear', 'Cost left for next year', '{costNotYetRecovered} − {taxFreeThisYear}'),
];

/** Simplified Method Worksheet, Form 1040 lines 5a and 5b. */
export const SIMPLIFIED_METHOD_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Pension or annuity payments this year'),
  describeWorksheetLine('2', 'Your cost in the plan'),
  describeWorksheetLine('3', 'Number of payments from Table 1 or 2', undefined, 'number'),
  describeWorksheetLine('4', 'Tax-free part of each payment', '{2} ÷ {3}'),
  describeWorksheetLine('monthsPaidThisYear', 'Months paid this year', undefined, 'number'),
  describeWorksheetLine('5', 'Tax-free part for the months paid', '{4} × {monthsPaidThisYear}'),
  describeWorksheetLine('6', 'Recovered tax free in earlier years'),
  describeWorksheetLine('7', 'Cost not yet recovered', '{2} − {6}, not below zero'),
  describeWorksheetLine('8', 'Tax free this year', ['the smaller of {5} and {7}', '{5}']),
  describeWorksheetLine('9', 'Taxable amount', '{1} − {8}, not below zero'),
  describeWorksheetLine('10', 'Recovered so far', '{6} + {8}'),
  describeWorksheetLine('11', 'Cost left for next year', '{2} − {10}, not below zero'),
];

/** Pub. 560 Deduction Worksheet for Self-Employed (the numbered steps), and the figures of a SIMPLE IRA and a defined
 * benefit plan. */
export const RETIREMENT_PLAN_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('netProfitOfBusiness', 'Net profit of the business'),
  describeWorksheetLine('selfEmploymentTaxDeduction', 'Deduction for half of self-employment tax'),
  describeWorksheetLine('definedBenefitTakenBefore', 'Defined benefit deduction of another plan'),
  describeWorksheetLine('compensation', 'Net earnings', '{netProfitOfBusiness} × 0.9235'),
  describeWorksheetLine('salaryReductionMade', 'Salary reduction contributions made'),
  describeWorksheetLine('salaryReductionLimit', 'Limit on them that is left'),
  describeWorksheetLine('salaryReduction', 'Salary reduction contributions allowed', 'the smallest of {salaryReductionMade}, {salaryReductionLimit} and {compensation}'),
  describeWorksheetLine('1', 'Net profit of the business'),
  describeWorksheetLine('2', 'Deduction for half of self-employment tax'),
  describeWorksheetLine('definedBenefitDeduction', 'Defined benefit deduction'),
  describeWorksheetLine('3', 'Net earnings', ['{1} − {2} − {definedBenefitDeduction}, not below zero', '{1} − {2}, not below zero']),
  describeWorksheetLine('planRatePercent', 'Plan contribution rate', undefined, 'percent'),
  describeWorksheetLine('4', 'Your rate from the Rate Table or Rate Worksheet', '{planRatePercent} ÷ (100% + {planRatePercent})', 'number'),
  describeWorksheetLine('5', 'Contribution at that rate', '{3} × {4}'),
  describeWorksheetLine('compensationLimitOfYear', 'Compensation limit of the year'),
  describeWorksheetLine('6', 'Contribution at the compensation limit', '{compensationLimitOfYear} × {planRatePercent}'),
  describeWorksheetLine('employerLimitLeft', 'Deduction limit of the business (25% of compensation), less what another plan used'),
  describeWorksheetLine('7', 'Most the employer part can be', 'the smallest of {5}, {6} and {employerLimitLeft}'),
  describeWorksheetLine('contributionLimitOfYear', 'Limit for all contributions of the year'),
  describeWorksheetLine('contributionLimitUsedBefore', 'Used by your other plans'),
  describeWorksheetLine('8', 'Limit for all contributions left', '{contributionLimitOfYear} − {contributionLimitUsedBefore}, not below zero'),
  describeWorksheetLine('electiveDeferralsMade', 'Elective deferrals made'),
  describeWorksheetLine('deferralLimitLeft', 'Limit on elective deferrals that is left'),
  describeWorksheetLine('9', 'Elective deferrals within the limit', 'the smaller of {electiveDeferralsMade} and {deferralLimitLeft}'),
  describeWorksheetLine('10', 'Limit left after them', '{8} − {9}, not below zero'),
  describeWorksheetLine('11', 'Net earnings after them', '{3} − {9}'),
  describeWorksheetLine('12', 'Half of that', '{11} ÷ 2'),
  describeWorksheetLine('employerLimitAfterDeferrals', '25% of compensation less the elective deferrals (SARSEP)'),
  describeWorksheetLine('13', 'Employer contribution allowed', ['the smallest of {7}, {10}, {12} and {employerLimitAfterDeferrals}, not below zero', 'the smallest of {7}, {10} and {12}, not below zero', 'the smaller of {7} and {8}']),
  describeWorksheetLine('14', 'Net earnings left', '{3} − {13}'),
  describeWorksheetLine('15', 'Elective deferrals allowed', 'the smallest of {9}, {14} and {8}, not below zero'),
  describeWorksheetLine('16', 'Net earnings left for catch-up', '{14} − {15}, not below zero'),
  describeWorksheetLine('catchUpMade', 'Catch-up contributions made'),
  describeWorksheetLine('catchUpLimitLeft', 'Limit on catch-up contributions that is left'),
  describeWorksheetLine('17', 'Catch-up contributions within the limit', 'the smaller of {catchUpMade} and {catchUpLimitLeft}'),
  describeWorksheetLine('18', 'Catch-up contributions allowed', 'the smaller of {16} and {17}'),
  describeWorksheetLine('19', 'All contributions allowed', '{13} + {15} + {18}'),
  describeWorksheetLine('rothContributionsMade', 'Designated Roth contributions made'),
  describeWorksheetLine('20', 'Designated Roth contributions in line 19', 'the smaller of {rothContributionsMade} and {15} + {18}'),
  describeWorksheetLine('21', 'Most you can deduct', ['{19} − {20}, not below zero', '{13}']),
  describeWorksheetLine('catchUp', 'Catch-up contributions allowed', 'the smallest of {catchUpMade}, {catchUpLimitLeft} and {compensation} − {salaryReduction}'),
  describeWorksheetLine('employerRatePercent', 'Employer rate', undefined, 'percent'),
  describeWorksheetLine('compensationCountedForPlan', 'Net earnings counted, at most the compensation limit'),
  describeWorksheetLine('employerMax', 'Most the employer can match or contribute', ['{employerRatePercent} × {compensationCountedForPlan}', 'the smaller of {salaryReduction} + {catchUp} and {employerRatePercent} × {compensation}']),
  describeWorksheetLine('additionalNonelectiveMade', 'Additional nonelective contribution made'),
  describeWorksheetLine('additionalNonelectiveLimit', 'Limit on it'),
  describeWorksheetLine('additionalNonelective', 'Additional nonelective contribution allowed', 'the smaller of {additionalNonelectiveMade} and {additionalNonelectiveLimit}'),
  describeWorksheetLine('pretaxSalaryReduction', 'Pre-tax salary reduction', ['{salaryReduction} + {catchUp} − {rothContributionsMade}, not below zero', '{salaryReduction} + {catchUp}']),
  describeWorksheetLine('maximumDeduction', 'Most you can deduct', ['{pretaxSalaryReduction} + {employerMax} + {additionalNonelective}', '{pretaxSalaryReduction} + {employerMax}']),
  describeWorksheetLine('earnedIncome', 'Net earnings it is limited to', ['{netProfitOfBusiness} − {selfEmploymentTaxDeduction} − {definedBenefitTakenBefore}, not below zero', '{netProfitOfBusiness} − {selfEmploymentTaxDeduction}, not below zero']),
  describeWorksheetLine('actuarial', 'Deduction figured by the actuary'),
  describeWorksheetLine('definedBenefitAllowed', 'Defined benefit deduction', 'the smaller of {actuarial} and {earnedIncome}'),
];

/** Schedule H line 17, columns (b) and (d) to (h), for one state or rate period. */
export const SCHEDULE_H_LINE_17_COLUMNS: WorksheetLineShown[] = [
  describeWorksheetLine('b', 'Column b: wages the state taxed'),
  describeWorksheetLine('d', 'Column d: state experience rate', undefined, 'number'),
  describeWorksheetLine('e', 'Column e: credit at 5.4%', '{b} × 0.054'),
  describeWorksheetLine('f', 'Column f: credit at the state rate', '{b} × {d}'),
  describeWorksheetLine('g', 'Column g: credit for the lower rate, if the state gave a rate', ['{e} − {f}, not below zero', '{e}']),
  describeWorksheetLine('h', 'Column h: contributions paid to the state'),
];

/** Schedule H Worksheet 1, Credit for Late Contributions. */
export const LATE_CONTRIBUTION_WORKSHEET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Schedule H line 22'),
  describeWorksheetLine('2', 'Schedule H line 19'),
  describeWorksheetLine('3', 'Credit still possible', '{1} − {2}'),
  describeWorksheetLine('4', 'Contributions paid after the due date'),
  describeWorksheetLine('5', 'Late contributions that count', 'the smaller of {3} and {4}'),
  describeWorksheetLine('6', '90% of them', '{5} × 0.90'),
  describeWorksheetLine('7', 'Credit', '{2} + {6}'),
  describeWorksheetLine('8', 'Schedule H line 23', 'the smaller of {1} and {7}'),
];

/** Schedule H Worksheet 2, credit reduction states, with two lines for each state that has a reduction. */
export function creditReductionWorksheetLines(figuredLineAmounts: Record<string, number> | undefined): WorksheetLineShown[] {
  const creditReductionStates = Object.keys(figuredLineAmounts || {}).filter(keyOfLine => keyOfLine.startsWith('futaWages')).map(keyOfLine => keyOfLine.slice('futaWages'.length));
  return [
    describeWorksheetLine('1', 'Credit before the reduction'),
    describeWorksheetLine('2', 'Schedule H line 20: FUTA wages'),
    ...creditReductionStates.map(contributionStateCode => describeWorksheetLine(`futaWages${contributionStateCode}`, `FUTA wages in ${contributionStateCode}`)),
    ...creditReductionStates.map(contributionStateCode => describeWorksheetLine(`creditReductionRate${contributionStateCode}`, `Credit reduction rate of ${contributionStateCode}`, undefined, 'number')),
    describeWorksheetLine('3', 'FUTA wages of each of these states × its rate', creditReductionStates.map(contributionStateCode => `{futaWages${contributionStateCode}} × {creditReductionRate${contributionStateCode}}`).join(' + ')),
    describeWorksheetLine('4', 'Credit reduction', '{3}'),
    describeWorksheetLine('5', 'Schedule H line 23', '{1} − {4}, not below zero'),
  ];
}

/** Form 8839, Adoption Credit Carryforward Worksheet. The lines are named by the year each credit arose. */
export function adoptionCarryforwardWorksheetLines(taxReturnYear: number): WorksheetLineShown[] {
  const carryforwardLinesShown: WorksheetLineShown[] = [describeWorksheetLine('1', `${taxReturnYear} credit`)];
  for (let k = 0; k < 5; k++) carryforwardLinesShown.push(describeWorksheetLine(String(2 + k), `Carried in from ${taxReturnYear - 5 + k}`));
  carryforwardLinesShown.push(describeWorksheetLine('7', 'All credits', '{1} + {2} + {3} + {4} + {5} + {6}'), describeWorksheetLine('8', 'Credit used this year'), describeWorksheetLine('9', 'Not used', '{7} − {8}'));
  for (let k = 0; k < 5; k++) {
    carryforwardLinesShown.push(describeWorksheetLine(String(10 + 2 * k), `Left from ${taxReturnYear - 5 + k}`, `{${2 + k}} − {${k === 0 ? 8 : 9 + 2 * k}}, not below zero`));
    if (k < 4) carryforwardLinesShown.push(describeWorksheetLine(String(11 + 2 * k), 'Credit used still to place', `{${k === 0 ? 8 : 9 + 2 * k}} − {${2 + k}}, not below zero`));
  }
  carryforwardLinesShown.push(
    describeWorksheetLine('19', 'Left from earlier years', '{10} + {12} + {14} + {16} + {18}'), describeWorksheetLine('20', `Left from ${taxReturnYear}`, '{9} − {19}'),
    describeWorksheetLine('21', 'All that is left', '{19} + {20}'), describeWorksheetLine('22', `Lost: ${taxReturnYear - 5} was its last year`), describeWorksheetLine('23', `Carried to ${taxReturnYear + 1}`, '{21} − {22}'),
  );
  return carryforwardLinesShown;
}

/** Form 8839, Exclusion of Prior Year Benefits Worksheet. */
export const PRIOR_YEAR_BENEFITS_WORKSHEET_LINES: WorksheetLineShown[] = [
  describeWorksheetLine('1', 'Employer benefits of all years for children adopted this year'),
  describeWorksheetLine('3', 'Limit on them'),
  describeWorksheetLine('4', 'Benefits not excluded (Form 8839 line 23 less line 30)'),
  describeWorksheetLine('5', 'Benefits of earlier years, taxed then'),
  describeWorksheetLine('6', 'Taxable benefits this year', '{4} − {5}, not below zero'),
  describeWorksheetLine('7', 'Excluded benefits (Form 8839 line 30)'),
  describeWorksheetLine('8', 'Benefits received this year'),
  describeWorksheetLine('9', 'Benefits of earlier years excluded now', '{7} − {8}, not below zero'),
];

/** Pub. 915 Worksheet 2 (a year after 1993) or Worksheet 3 (before 1994), for one earlier year. */
export function lumpSumWorksheetLines(isYearBefore1994: boolean): WorksheetLineShown[] {
  const linesOneToEight = [
    describeWorksheetLine('1', 'Benefits of that year with the lump sum'),
    describeWorksheetLine('2', 'Half of them', '{1} ÷ 2'),
    describeWorksheetLine('3', 'Adjusted gross income of that year'),
    describeWorksheetLine('4', 'Exclusions and adjustments of that year'),
    describeWorksheetLine('5', 'Tax-exempt interest of that year'),
    describeWorksheetLine('6', 'Income with half of the benefits', '{2} + {3} + {4} + {5}'),
    describeWorksheetLine('7', 'Taxable benefits reported that year'),
    describeWorksheetLine('8', 'Income to compare', '{6} − {7}'),
  ];
  return isYearBefore1994 ? [
    ...linesOneToEight,
    describeWorksheetLine('9', 'Base amount for the filing status'),
    describeWorksheetLine('10', 'Over the base amount', '{8} − {9}'),
    describeWorksheetLine('11', 'Half of that', '{10} ÷ 2'),
    describeWorksheetLine('12', 'Taxable benefits figured again', 'the smaller of {2} and {11}'),
    describeWorksheetLine('13', 'Taxable benefits reported that year'),
    describeWorksheetLine('14', 'Additional taxable benefits', '{12} − {13}, not below zero'),
  ] : [
    ...linesOneToEight,
    describeWorksheetLine('9', 'Base amount for the filing status'),
    describeWorksheetLine('10', 'Over the base amount', '{8} − {9}'),
    describeWorksheetLine('11', 'Second amount for the filing status'),
    describeWorksheetLine('12', 'Over both amounts', '{10} − {11}, not below zero'),
    describeWorksheetLine('13', 'Between the two amounts', 'the smaller of {10} and {11}'),
    describeWorksheetLine('14', 'Half of that', '{13} ÷ 2'),
    describeWorksheetLine('15', 'Taxed at up to 50%', 'the smaller of {2} and {14}'),
    describeWorksheetLine('16', 'Taxed at 85%', '{12} × 0.85'),
    describeWorksheetLine('17', 'Taxable by income', ['{15} + {16}', '{8} × 0.85']),
    describeWorksheetLine('18', 'Most that can be taxable', '{1} × 0.85'),
    describeWorksheetLine('19', 'Taxable benefits figured again', 'the smaller of {17} and {18}'),
    describeWorksheetLine('20', 'Taxable benefits reported that year'),
    describeWorksheetLine('21', 'Additional taxable benefits', '{19} − {20}, not below zero'),
  ];
}
