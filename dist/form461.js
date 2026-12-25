const r2 = (n) => Math.round(n * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
const signed = (v) => Number(v) || 0;
/** Line 15 for every status but a joint return, which has twice the amount. */
export const EXCESS_BUSINESS_LOSS_THRESHOLD = { 2024: 305000, 2025: 313000, 2026: 256000 };
export function hasForm461Facts(facts) {
    return !!facts && [facts.otherBusinessIncomeOrLoss, facts.businessCapitalGainNotOnForm4797, facts.nonbusinessIncomeOnOtherLines, facts.nonbusinessLossOnOtherLines]
        .some(v => signed(v) !== 0);
}
export function computeForm461(input) {
    const { facts } = input;
    const L = {};
    L['2'] = r2(input.scheduleOneLine3);
    L['3'] = r2(input.form1040Line7);
    L['4'] = r2(input.scheduleOneLine4);
    L['5'] = r2(input.scheduleOneLine5);
    L['6'] = r2(input.scheduleOneLine6);
    L['8'] = r2(signed(facts?.otherBusinessIncomeOrLoss));
    L['9'] = r2(L['2'] + L['3'] + L['4'] + L['5'] + L['6'] + L['8']);
    // Line 3 keeps only the business capital gain, and no loss.
    const businessCapitalGainNetIncome = Math.max(0, input.form4797CapitalGain + signed(facts?.businessCapitalGainNotOnForm4797));
    const businessCapitalGain = Math.min(businessCapitalGainNetIncome, Math.max(0, input.scheduleDLine16));
    const notBusiness = [r2(L['3'] - businessCapitalGain), ...input.scheduleENonbusinessAmounts];
    L['10'] = r2(notBusiness.reduce((t, v) => t + Math.max(0, v), 0) + positive(facts?.nonbusinessIncomeOnOtherLines));
    L['11'] = r2(notBusiness.reduce((t, v) => t + Math.max(0, -v), 0) + positive(facts?.nonbusinessLossOnOtherLines));
    L['12'] = r2(L['10'] - L['11']);
    L['13'] = r2(-L['12']) || 0;
    L['14'] = r2(L['9'] + L['13']);
    const singleThreshold = EXCESS_BUSINESS_LOSS_THRESHOLD[input.year];
    const threshold = singleThreshold * (input.filingStatus === 'married_joint' ? 2 : 1);
    L['15'] = threshold;
    L['16'] = r2(L['14'] + L['15']);
    const excessBusinessLoss = Math.max(0, -L['16']);
    const isRequired = excessBusinessLoss > 0 || ['2', '3', '4', '5', '6', '8'].some(line => L[line] < -singleThreshold / 2);
    const notes = [];
    if (excessBusinessLoss > 0) {
        notes.push(`Form 461: business losses are over the ${threshold.toLocaleString('en-US')} limit for this return, so ${excessBusinessLoss.toFixed(2)} (line 16) is added back on Schedule 1 line 8p. Keep a record of it: it is a net operating loss you can carry to next year.`);
    }
    else if (isRequired) {
        notes.push('Form 461 must be attached because one of its lines is a large loss, but nothing is added back.');
    }
    return { lines: L, threshold, excessBusinessLoss, isRequired, isUsedOnReturn: true, notes };
}
