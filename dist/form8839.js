import { amountNotBelowZero, isAmountEntered, roundToWholeCents } from './entered-amounts.js';
/** Form 8839 lines 8 and 26 (the start of the phase-out); the range is $40,000 in every year. */
export const FORM_8839_PHASEOUT_START = { 2024: 252150, 2025: 259190, 2026: 265080 };
export const FORM_8839_PHASEOUT_RANGE = 40000;
/** Line 9 / line 27: rounded to three decimal places, at most 1.000. */
function phaseoutFraction(magi, start) {
    const over = roundToWholeCents(Math.max(0, magi - start));
    return { over, fraction: over > 0 ? Math.min(1, Math.round((over / FORM_8839_PHASEOUT_RANGE) * 1000) / 1000) : 0 };
}
const finalBy = (c, year) => (Number(c.adoptionFinalYear) || 0) > 0 && Number(c.adoptionFinalYear) <= year;
const finalThisYear = (c, year) => Number(c.adoptionFinalYear) === year;
const usesPriorYearBenefitsWorksheet = (adoptedChildRow, taxReturnYear) => !!adoptedChildRow.foreignChild && finalThisYear(adoptedChildRow, taxReturnYear) && amountNotBelowZero(adoptedChildRow.employerBenefitsInEarlierYears) > 0;
const isRuledOutBySeparateReturn = (adoptedChildRow, separateReturnRule) => separateReturnRule === 'not_allowed' || (separateReturnRule === 'treated_as_unmarried' && !adoptedChildRow.livedInYourHomeOverHalfYear);
/** Line 5 from the expenses by the year they were paid, or the single amount. */
function expensesCountedOnLineFive(adoptedChildRow, taxReturnYear, childDisplayName, adoptionReturnNotes) {
    const isEnteredByYear = [adoptedChildRow.expensesPaidThisYear, adoptedChildRow.expensesPaidLastYear, adoptedChildRow.expensesPaidInEarlierYears].some(isAmountEntered);
    if (!isEnteredByYear)
        return amountNotBelowZero(adoptedChildRow.qualifiedExpenses);
    if (amountNotBelowZero(adoptedChildRow.qualifiedExpenses) > 0)
        adoptionReturnNotes.push(`Form 8839 line 5: the expenses of ${childDisplayName} by year are used, not the single amount.`);
    const paidThisYear = amountNotBelowZero(adoptedChildRow.expensesPaidThisYear);
    const paidLastYear = amountNotBelowZero(adoptedChildRow.expensesPaidLastYear);
    const paidInEarlierYears = amountNotBelowZero(adoptedChildRow.expensesPaidInEarlierYears);
    if (adoptedChildRow.foreignChild)
        return finalThisYear(adoptedChildRow, taxReturnYear) ? roundToWholeCents(paidThisYear + paidLastYear + paidInEarlierYears) : (finalBy(adoptedChildRow, taxReturnYear) ? paidThisYear : 0);
    if (paidInEarlierYears > 0)
        adoptionReturnNotes.push(`Form 8839 line 5: expenses paid for ${childDisplayName} before ${taxReturnYear - 1} belong on the return for the year after each payment, so they are not counted here.`);
    if (finalThisYear(adoptedChildRow, taxReturnYear))
        return roundToWholeCents(paidLastYear + paidThisYear);
    if (finalBy(adoptedChildRow, taxReturnYear))
        return paidThisYear;
    if (paidThisYear > 0)
        adoptionReturnNotes.push(`Form 8839 line 5: the expenses paid for ${childDisplayName} in ${taxReturnYear} count on the ${taxReturnYear + 1} return, because the adoption is not final.`);
    return paidLastYear;
}
/** The credit carried in, by the year it arose. A single amount without a year is taken as last year's. */
export function adoptionCarryforwardsByYear(taxReturnYear, enteredCarryforwardList, carryforwardWithoutYear, adoptionReturnNotes) {
    const carryforwardsIntoYear = {};
    const enteredCarryforwardRows = (enteredCarryforwardList || []).filter(carryforwardRow => amountNotBelowZero(carryforwardRow.creditAmountCarriedForward) > 0);
    if (enteredCarryforwardRows.length === 0) {
        if (carryforwardWithoutYear > 0) {
            carryforwardsIntoYear[taxReturnYear - 1] = carryforwardWithoutYear;
            adoptionReturnNotes.push(`Form 8839: the carryforward is one amount with no year, so it is taken as a ${taxReturnYear - 1} credit. Enter it by year: a credit not used within 5 years is lost, and the oldest is used first.`);
        }
        return carryforwardsIntoYear;
    }
    if (carryforwardWithoutYear > 0)
        adoptionReturnNotes.push('Form 8839: the carryforwards entered by year are used, not the single amount.');
    enteredCarryforwardRows.forEach(carryforwardRow => {
        const yearCreditArose = Number(carryforwardRow.yearCreditArose) || 0;
        if (yearCreditArose >= taxReturnYear - 5 && yearCreditArose <= taxReturnYear - 1)
            carryforwardsIntoYear[yearCreditArose] = roundToWholeCents((carryforwardsIntoYear[yearCreditArose] || 0) + amountNotBelowZero(carryforwardRow.creditAmountCarriedForward));
        else
            adoptionReturnNotes.push(`Form 8839: a carryforward ${yearCreditArose ? `from ${yearCreditArose}` : 'without a year'} is not counted; only credits from ${taxReturnYear - 5} to ${taxReturnYear - 1} can be used in ${taxReturnYear}.`);
    });
    return carryforwardsIntoYear;
}
/** The carryforward worksheet: `carryforwardsIntoYear` by year, this year's own credit (line 1) and the credit used (line 8). */
export function figureAdoptionCarryforwardWorksheet(taxReturnYear, carryforwardsIntoYear, creditOfThisYear, creditUsedThisYear) {
    const carryforwardWorksheetLines = { '1': roundToWholeCents(creditOfThisYear) };
    for (let k = 0; k < 5; k++)
        carryforwardWorksheetLines[String(2 + k)] = roundToWholeCents(carryforwardsIntoYear[taxReturnYear - 5 + k] || 0);
    carryforwardWorksheetLines['7'] = roundToWholeCents([1, 2, 3, 4, 5, 6].reduce((lineTotalSoFar, k) => lineTotalSoFar + carryforwardWorksheetLines[String(k)], 0));
    carryforwardWorksheetLines['8'] = roundToWholeCents(creditUsedThisYear);
    carryforwardWorksheetLines['9'] = roundToWholeCents(carryforwardWorksheetLines['7'] - carryforwardWorksheetLines['8']);
    // Lines 10 to 18: the credit used is taken from each year in turn, oldest first.
    let creditUsedStillToPlace = carryforwardWorksheetLines['8'];
    for (let k = 0; k < 5; k++) {
        const carriedFromThatYear = carryforwardWorksheetLines[String(2 + k)];
        carryforwardWorksheetLines[String(10 + 2 * k)] = roundToWholeCents(Math.max(0, carriedFromThatYear - creditUsedStillToPlace));
        creditUsedStillToPlace = roundToWholeCents(Math.max(0, creditUsedStillToPlace - carriedFromThatYear));
        if (k < 4)
            carryforwardWorksheetLines[String(11 + 2 * k)] = creditUsedStillToPlace;
    }
    carryforwardWorksheetLines['19'] = roundToWholeCents([10, 12, 14, 16, 18].reduce((lineTotalSoFar, k) => lineTotalSoFar + carryforwardWorksheetLines[String(k)], 0));
    carryforwardWorksheetLines['20'] = roundToWholeCents(Math.max(0, carryforwardWorksheetLines['9'] - carryforwardWorksheetLines['19']));
    carryforwardWorksheetLines['21'] = roundToWholeCents(carryforwardWorksheetLines['19'] + carryforwardWorksheetLines['20']);
    carryforwardWorksheetLines['22'] = carryforwardWorksheetLines['10'];
    carryforwardWorksheetLines['23'] = roundToWholeCents(carryforwardWorksheetLines['21'] - carryforwardWorksheetLines['22']);
    const carryforwardToNextYearByYear = {};
    for (let k = 1; k <= 5; k++) {
        const amountLeftFromYear = carryforwardWorksheetLines[String(10 + 2 * k)];
        if (amountLeftFromYear > 0)
            carryforwardToNextYearByYear[taxReturnYear - 5 + k] = amountLeftFromYear;
    }
    return { carryforwardWorksheetLines, carryforwardToNextYearByYear };
}
/** Part III only (it feeds Form 1040 line 1f, before AGI). `magi` is the line 25 worksheet amount. */
export function form8839PartIII(children, year, params, magi, separateReturnRule = 'not_separate') {
    const p = phaseoutFraction(magi, params.phaseoutStart);
    const lines = children.map(c => {
        const L = {};
        L['19'] = isAmountEntered(c.limitShare) ? Math.min(params.maxPerChild, amountNotBelowZero(c.limitShare)) : params.maxPerChild;
        L['20'] = amountNotBelowZero(c.priorYearBenefits);
        L['22'] = amountNotBelowZero(c.employerBenefits);
        if (usesPriorYearBenefitsWorksheet(c, year)) {
            // Worksheet lines 1-3: all years' benefits on line 22, line 20 is 0, line 19 the smaller of them and the maximum.
            L['22'] = roundToWholeCents(L['22'] + amountNotBelowZero(c.employerBenefitsInEarlierYears));
            L['20'] = 0;
            L['19'] = Math.min(L['19'], L['22']);
        }
        L['21'] = roundToWholeCents(Math.max(0, L['19'] - L['20']));
        if (isRuledOutBySeparateReturn(c, separateReturnRule) || (c.foreignChild && !finalBy(c, year)))
            L['24'] = 0;
        else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year) && c.employerHasQualifiedProgram)
            L['24'] = L['21'];
        else
            L['24'] = Math.min(L['21'], L['22']);
        L['28'] = roundToWholeCents(L['24'] * p.fraction);
        L['29'] = roundToWholeCents(L['24'] - L['28']);
        return L;
    });
    const line23 = roundToWholeCents(lines.reduce((t, L) => t + L['22'], 0));
    const line30 = roundToWholeCents(lines.reduce((t, L) => t + L['29'], 0));
    const partThreeLines = { '23': line23, '25': roundToWholeCents(magi), '26': p.over, '27': p.fraction, '30': line30, '31': roundToWholeCents(line23 - line30) };
    const childrenOnWorksheet = children.filter(adoptedChildRow => usesPriorYearBenefitsWorksheet(adoptedChildRow, year));
    if (childrenOnWorksheet.length === 0)
        return { lines, partIII: partThreeLines, benefitsReceivedThisYear: line23, taxableBenefitsOnLine1f: partThreeLines['31'], priorYearBenefitsWorksheet: undefined };
    // Worksheet lines 4-9. This year's benefits less line 30 is line 6 when positive and line 9 (subtracted) when negative.
    const benefitsOfEarlierYears = roundToWholeCents(childrenOnWorksheet.reduce((benefitsSoFar, adoptedChildRow) => benefitsSoFar + amountNotBelowZero(adoptedChildRow.employerBenefitsInEarlierYears), 0));
    const benefitsReceivedThisYear = roundToWholeCents(line23 - benefitsOfEarlierYears);
    const priorYearBenefitsWorksheet = {
        '1': roundToWholeCents(childrenOnWorksheet.reduce((benefitsSoFar, adoptedChildRow) => benefitsSoFar + amountNotBelowZero(adoptedChildRow.employerBenefits) + amountNotBelowZero(adoptedChildRow.employerBenefitsInEarlierYears), 0)),
        '3': roundToWholeCents(children.reduce((limitSoFar, adoptedChildRow, i) => limitSoFar + (childrenOnWorksheet.includes(adoptedChildRow) ? lines[i]['19'] : 0), 0)),
        '4': roundToWholeCents(Math.max(0, line23 - line30)),
        '5': benefitsOfEarlierYears,
        '7': line30,
        '8': benefitsReceivedThisYear,
        '9': roundToWholeCents(Math.max(0, line30 - benefitsReceivedThisYear)),
    };
    priorYearBenefitsWorksheet['6'] = roundToWholeCents(Math.max(0, priorYearBenefitsWorksheet['4'] - benefitsOfEarlierYears));
    partThreeLines['31'] = priorYearBenefitsWorksheet['6'];
    return { lines, partIII: partThreeLines, benefitsReceivedThisYear, taxableBenefitsOnLine1f: roundToWholeCents(priorYearBenefitsWorksheet['6'] - priorYearBenefitsWorksheet['9']), priorYearBenefitsWorksheet };
}
export function computeForm8839(input) {
    const { year, children, params } = input;
    const notes = [];
    const p = phaseoutFraction(input.creditMagi, params.phaseoutStart);
    const refundable = year >= 2025 ? params.refundableMaxPerChild : 0;
    const separateReturnRule = input.separateReturnRule || 'not_separate';
    const carryforwardFromEarlierYears = roundToWholeCents(Object.values(input.carryforwardsIntoYear).reduce((carryforwardSoFar, carriedCreditAmount) => carryforwardSoFar + carriedCreditAmount, 0));
    const partIIIResult = form8839PartIII(children, year, params, input.benefitsMagi, separateReturnRule);
    const out = children.map((c, i) => {
        const L = {};
        L['2'] = isAmountEntered(c.limitShare) ? Math.min(params.maxPerChild, amountNotBelowZero(c.limitShare)) : params.maxPerChild;
        L['3'] = amountNotBelowZero(c.priorYearCreditAmounts);
        L['4'] = roundToWholeCents(Math.max(0, L['2'] - L['3']));
        const childDisplayName = c.name || `child ${i + 1}`;
        if (isRuledOutBySeparateReturn(c, separateReturnRule)) {
            L['5'] = 0;
            notes.push(`Form 8839: no new credit or exclusion for ${childDisplayName} on a married separate return, unless you lived apart from your spouse for the last 6 months, paid over half the cost of your home, and the child lived there over half the year.`);
        }
        else if (c.foreignChild && !finalBy(c, year)) {
            L['5'] = 0;
            if (amountNotBelowZero(c.qualifiedExpenses) + amountNotBelowZero(c.expensesPaidThisYear) + amountNotBelowZero(c.expensesPaidLastYear) + amountNotBelowZero(c.expensesPaidInEarlierYears) > 0)
                notes.push(`Form 8839: the adoption of ${c.name || `child ${i + 1}`} (a foreign child) is not final, so the expenses can't be used this year.`);
        }
        else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year)) {
            L['5'] = roundToWholeCents(Math.max(0, params.maxPerChild - L['3']));
        }
        else {
            L['5'] = expensesCountedOnLineFive(c, year, childDisplayName, notes);
        }
        L['6'] = Math.min(L['4'], L['5']);
        L['10'] = roundToWholeCents(L['6'] * p.fraction);
        L['11a'] = roundToWholeCents(L['6'] - L['10']);
        if (year >= 2025)
            L['11b'] = Math.min(L['11a'], refundable);
        return { id: c.id, name: c.name || `Child ${i + 1}`, partII: L, partIII: partIIIResult.lines[i] };
    });
    if (children.length > 3)
        notes.push('Form 8839: more than three children; attach a statement or another Form 8839 with the same lines.');
    const sum = (k) => roundToWholeCents(out.reduce((t, c) => t + (c.partII[k] || 0), 0));
    const { wholeCreditTyped, refundableCreditTyped } = input.creditTypedAsOneAmount || { wholeCreditTyped: 0, refundableCreditTyped: 0 };
    const II = { '7': roundToWholeCents(input.creditMagi), '8': p.over, '9': p.fraction };
    let refundableCredit = 0;
    let beforeLimit;
    if (year >= 2025) {
        II['11c'] = roundToWholeCents(sum('11b') + refundableCreditTyped);
        II['12'] = roundToWholeCents(sum('11a') + wholeCreditTyped);
        II['13'] = II['11c'];
        II['14'] = roundToWholeCents(Math.max(0, II['12'] - II['13']));
        II['15'] = carryforwardFromEarlierYears;
        II['16'] = roundToWholeCents(II['14'] + II['15']);
        refundableCredit = II['13'];
        beforeLimit = II['16'];
    }
    else {
        II['12'] = roundToWholeCents(sum('11a') + wholeCreditTyped);
        II['13'] = carryforwardFromEarlierYears;
        II['14'] = roundToWholeCents(II['12'] + II['13']);
        beforeLimit = II['14'];
    }
    if ((partIIIResult.priorYearBenefitsWorksheet?.['9'] || 0) > 0)
        notes.push(`Form 8839: ${partIIIResult.priorYearBenefitsWorksheet['9'].toLocaleString('en-US', { style: 'currency', currency: 'USD' })} of the benefits taxed in earlier years is excluded now that the foreign adoption is final; it lowers Form 1040 line 1f.`);
    if (partIIIResult.partIII['31'] < 0)
        notes.push('Form 8839 line 31 is negative (a child with special needs): the excluded benefits are more than those received, and line 1f is negative.');
    return {
        children: out, partII: II, partIII: partIIIResult.partIII, refundableCredit, nonrefundableBeforeLimit: beforeLimit,
        taxableBenefits: partIIIResult.taxableBenefitsOnLine1f, priorYearBenefitsWorksheet: partIIIResult.priorYearBenefitsWorksheet, notes,
    };
}
