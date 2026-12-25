const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
const codesOf = (source) => String(source.distributionCode || '').toUpperCase().replace(/[^0-9A-Z]/g, '').split('');
/** Codes 8 and P from an employer plan. IRA distributions (the IRA box, or Roth IRA codes) stay on lines 4a and 4b. */
export function isCorrectiveDistribution(source) {
    if (source.type !== '1099-R' || source.iraSepSimple)
        return false;
    const codes = codesOf(source);
    return codes.some(code => code === '8' || code === 'P') && !codes.some(code => code === 'J' || code === 'Q' || code === 'T');
}
export function figureCorrectiveDistributions(input) {
    const notes = [];
    const excessLeft = { ...input.excessDeferralOnLine1h };
    const paysBackPreTaxExcess = (source) => codesOf(source).includes('8') && !codesOf(source).includes('B');
    // Nothing said about what a form contains: it is taken to pay back the whole excess when it is large enough to.
    const isUnanswered = (source) => positive(source.correctiveExcessDeferralOfThisYear) === 0 && !source.correctiveHasNoExcessDeferralOfThisYear;
    const unansweredTotal = (owner) => r2(input.sources.filter(s => s.owner === owner && paysBackPreTaxExcess(s.source) && isUnanswered(s.source))
        .reduce((t, s) => t + positive(s.source.amount) + positive(s.source.correctiveDistributionLoss), 0));
    const answered = (owner) => r2(input.sources.filter(s => s.owner === owner && paysBackPreTaxExcess(s.source))
        .reduce((t, s) => t + positive(s.source.correctiveExcessDeferralOfThisYear), 0));
    const paysWholeExcess = { taxpayer: false, spouse: false };
    ['taxpayer', 'spouse'].forEach(owner => {
        const excess = r2(excessLeft[owner] - answered(owner));
        const total = unansweredTotal(owner);
        paysWholeExcess[owner] = excess > 0 && total >= excess;
        if (excess > 0 && total > 0 && total < excess) {
            notes.push(`Form 1040 line 1h: ${owner === 'spouse' ? 'your spouse has' : 'you have'} an excess elective deferral of ${input.excessDeferralOnLine1h[owner].toFixed(2)} on line 1h and a Form 1099-R with code 8 for less. If the form pays back part of that excess, enter that part on the form, so it is not taxed twice.`);
        }
    });
    // Forms with an answer first, so that an unanswered one takes only what they leave.
    const ordered = [...input.sources].sort((a, b) => Number(isUnanswered(a.source)) - Number(isUnanswered(b.source)));
    const figured = new Map();
    ordered.forEach(({ source, owner }) => {
        const codes = codesOf(source);
        const taxableOnForm = positive(source.amount);
        const payer = source.payer || 'Payer';
        let line1h = taxableOnForm;
        let excessAlreadyOnLine1h = 0;
        if (codes.includes('P')) {
            if (!source.correctiveReceivedAfterApril15) {
                line1h = 0;
                if (taxableOnForm > 0)
                    notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}, code P: ${taxableOnForm.toFixed(2)} belongs on the return for the year of the deferral (last year's, or an earlier one), not on this one. If it was not in income there, amend that return with Form 1040-X. If you received it after April 15, check that box on the form: it is then taxed this year too.`);
            }
        }
        else if (paysBackPreTaxExcess(source)) {
            const wanted = positive(source.correctiveExcessDeferralOfThisYear) || (isUnanswered(source) && paysWholeExcess[owner] ? excessLeft[owner] : 0);
            excessAlreadyOnLine1h = r2(Math.min(wanted, taxableOnForm, excessLeft[owner]));
            excessLeft[owner] = r2(excessLeft[owner] - excessAlreadyOnLine1h);
            line1h = r2(taxableOnForm - excessAlreadyOnLine1h);
            if (excessAlreadyOnLine1h > 0)
                notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}, code 8: ${excessAlreadyOnLine1h.toFixed(2)} pays back this year's excess elective deferral, which is already on line 1h from W-2 box 12, so only the other ${line1h.toFixed(2)} is added.`);
        }
        if (positive(source.rolledOver) > 0)
            notes.push(`Form 1040 line 1h, Form 1099-R from ${payer}: a corrective distribution can't be rolled over; the rollover entered is not used.`);
        figured.set(source.id, { id: source.id, payer, owner, codes, taxableOnForm, excessAlreadyOnLine1h, line1h, loss: positive(source.correctiveDistributionLoss) });
    });
    return { distributions: input.sources.map(s => figured.get(s.source.id)), notes };
}
