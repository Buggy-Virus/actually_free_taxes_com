const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
/** Form 8839 lines 8 and 26 (the start of the phase-out); the range is $40,000 in every year. */
export const FORM_8839_PHASEOUT_START = { 2024: 252150, 2025: 259190, 2026: 265080 };
export const FORM_8839_PHASEOUT_RANGE = 40000;
/** Line 9 / line 27: rounded to three decimal places, at most 1.000. */
function phaseoutFraction(magi, start) {
    const over = r2(Math.max(0, magi - start));
    return { over, fraction: over > 0 ? Math.min(1, Math.round((over / FORM_8839_PHASEOUT_RANGE) * 1000) / 1000) : 0 };
}
const finalBy = (c, year) => (Number(c.adoptionFinalYear) || 0) > 0 && Number(c.adoptionFinalYear) <= year;
const finalThisYear = (c, year) => Number(c.adoptionFinalYear) === year;
/** Part III only (it feeds Form 1040 line 1f, before AGI). `magi` is the line 25 worksheet amount. */
export function form8839PartIII(children, year, params, magi) {
    const p = phaseoutFraction(magi, params.phaseoutStart);
    const lines = children.map(c => {
        const L = {};
        L['19'] = c.limitShare !== undefined && c.limitShare !== null && String(c.limitShare) !== '' ? Math.min(params.maxPerChild, pos(c.limitShare)) : params.maxPerChild;
        L['20'] = pos(c.priorYearBenefits);
        L['21'] = r2(Math.max(0, L['19'] - L['20']));
        L['22'] = pos(c.employerBenefits);
        if (c.foreignChild && !finalBy(c, year))
            L['24'] = 0;
        else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year) && c.employerHasQualifiedProgram)
            L['24'] = L['21'];
        else
            L['24'] = Math.min(L['21'], L['22']);
        L['28'] = r2(L['24'] * p.fraction);
        L['29'] = r2(L['24'] - L['28']);
        return L;
    });
    const line23 = r2(lines.reduce((t, L) => t + L['22'], 0));
    const line30 = r2(lines.reduce((t, L) => t + L['29'], 0));
    return { lines, partIII: { '23': line23, '25': r2(magi), '26': p.over, '27': p.fraction, '30': line30, '31': r2(line23 - line30) } };
}
export function computeForm8839(input) {
    const { year, children, params } = input;
    const notes = [];
    const p = phaseoutFraction(input.creditMagi, params.phaseoutStart);
    const refundable = year >= 2025 ? params.refundableMaxPerChild : 0;
    const partIIIResult = form8839PartIII(children, year, params, input.benefitsMagi);
    const out = children.map((c, i) => {
        const L = {};
        L['2'] = c.limitShare !== undefined && c.limitShare !== null && String(c.limitShare) !== '' ? Math.min(params.maxPerChild, pos(c.limitShare)) : params.maxPerChild;
        L['3'] = pos(c.priorYearCreditAmounts);
        L['4'] = r2(Math.max(0, L['2'] - L['3']));
        if (c.foreignChild && !finalBy(c, year)) {
            L['5'] = 0;
            if (pos(c.qualifiedExpenses) > 0)
                notes.push(`Form 8839: the adoption of ${c.name || `child ${i + 1}`} (a foreign child) is not final, so the expenses can't be used this year.`);
        }
        else if (c.specialNeeds && !c.foreignChild && finalThisYear(c, year)) {
            L['5'] = r2(Math.max(0, params.maxPerChild - L['3']));
        }
        else {
            L['5'] = pos(c.qualifiedExpenses);
        }
        L['6'] = Math.min(L['4'], L['5']);
        L['10'] = r2(L['6'] * p.fraction);
        L['11a'] = r2(L['6'] - L['10']);
        if (year >= 2025)
            L['11b'] = Math.min(L['11a'], refundable);
        return { id: c.id, name: c.name || `Child ${i + 1}`, partII: L, partIII: partIIIResult.lines[i] };
    });
    if (children.length > 3)
        notes.push('Form 8839: more than three children; attach a statement or another Form 8839 with the same lines.');
    const sum = (k) => r2(out.reduce((t, c) => t + (c.partII[k] || 0), 0));
    const II = { '7': r2(input.creditMagi), '8': p.over, '9': p.fraction };
    let refundableCredit = 0;
    let beforeLimit;
    if (year >= 2025) {
        II['11c'] = sum('11b');
        II['12'] = sum('11a');
        II['13'] = II['11c'];
        II['14'] = r2(Math.max(0, II['12'] - II['13']));
        II['15'] = pos(input.carryforward);
        II['16'] = r2(II['14'] + II['15']);
        refundableCredit = II['13'];
        beforeLimit = II['16'];
    }
    else {
        II['12'] = sum('11a');
        II['13'] = pos(input.carryforward);
        II['14'] = r2(II['12'] + II['13']);
        beforeLimit = II['14'];
    }
    if (partIIIResult.partIII['31'] < 0)
        notes.push('Form 8839 line 31 is negative (a child with special needs): the excluded benefits are more than those received, and line 1f is negative.');
    return {
        children: out, partII: II, partIII: partIIIResult.partIII, refundableCredit, nonrefundableBeforeLimit: beforeLimit,
        taxableBenefits: partIIIResult.partIII['31'], notes,
    };
}
