const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
const isBlank = (v) => v === undefined || v === null || String(v) === '';
/** High deductible health plan annual deductible range: Form 8853 instructions (2024, 2025), Rev. Proc. 2025-32 (2026). */
export const ARCHER_MSA_DEDUCTIBLE_RANGE = {
    2024: { selfOnly: [2800, 4150], family: [5550, 8350] },
    2025: { selfOnly: [2850, 4300], family: [5700, 8550] },
    2026: { selfOnly: [2900, 4400], family: [5850, 8750] },
};
export function computeArcherMsaDeduction(input) {
    const range = ARCHER_MSA_DEDUCTIBLE_RANGE[input.year];
    const family = input.accounts.some(a => a.coverage === 'family');
    const ownerOf = (a) => (a.owner === 'spouse' ? 'spouse' : 'taxpayer');
    const line1Of = (a) => (isBlank(a.employerContributions) ? r2(input.employerContributionsBy[ownerOf(a)] || 0) : pos(a.employerContributions));
    const familyEmployerContribution = family && input.accounts.some(a => line1Of(a) > 0);
    const parts = input.accounts.map(a => {
        const who = ownerOf(a);
        const notes = [];
        const L = {};
        L['1'] = line1Of(a);
        L['2'] = pos(a.contributions);
        const [low, high] = family ? range.family : range.selfOnly;
        const deductible = pos(a.annualDeductible);
        const months = Math.min(12, Math.max(0, Math.floor(Number(a.eligibleMonths) || 0)));
        if (L['1'] > 0 || familyEmployerContribution) {
            notes.push('Form 8853: an employer contributed to an Archer MSA (W-2 box 12 code R), so your own contributions are not deductible.');
            L['5'] = 0;
        }
        else if (input.dependentBy[who]) {
            notes.push('Form 8853: someone who can be claimed as a dependent can\'t deduct Archer MSA contributions.');
            L['5'] = 0;
        }
        else {
            const inRange = deductible >= low && deductible <= high;
            if (!inRange && L['2'] > 0) {
                notes.push(`Form 8853 line 3: a ${family ? 'family' : 'self-only'} plan's annual deductible must be from $${low.toLocaleString('en-US')} to $${high.toLocaleString('en-US')}; the plan entered is not a high deductible health plan.`);
            }
            const rate = family ? (input.marriedFilingSeparately ? 0.375 : 0.75) : 0.65;
            L['3'] = inRange ? r2((deductible * rate * months) / 12) : 0;
            L['4'] = isBlank(a.compensation) ? r2(Math.max(0, input.compensationBy[who] || 0)) : pos(a.compensation);
            L['5'] = Math.min(L['2'], L['3'], L['4']);
        }
        if (L['2'] > L['5'])
            notes.push('Form 8853: contributions over the deduction may be excess contributions, taxed at 6% on Form 5329 (not figured here) unless withdrawn by the due date.');
        return { owner: who, lines: L, notes };
    });
    return { parts, deduction: r2(parts.reduce((t, p) => t + p.lines['5'], 0)) };
}
