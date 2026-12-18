import { HSA_LIMITS } from './adjustments.js';
const r2 = (n) => Math.round(n * 100) / 100;
const pos = (v) => Math.max(0, Number(v) || 0);
/** The year before each return year, for the Part III refigured limit: 2023 from the 2023 Form 8889 instructions. */
export const HSA_PRIOR_YEAR_LIMITS = {
    2024: { selfOnly: 3850, family: 7750, catchUp: 1000 },
    2025: HSA_LIMITS[2024],
    2026: HSA_LIMITS[2025],
};
/** Form 1099-SA box 3 codes that meet an exception to the additional 20% tax: disability (3) and death (4, 6). */
const EXCEPTION_CODES = ['3', '4', '6'];
/** Part III line 18: last year's Line 3 worksheet for the months eligible (plus the line 7 amount for a married person with family coverage). */
export function lastMonthRuleRefiguredLimit(year, account, age55LastYear, married) {
    const L = HSA_PRIOR_YEAR_LIMITS[year];
    const clamp = (n) => Math.max(0, Math.min(12, Math.floor(Number(n) || 0)));
    const family = clamp(account.lastMonthRulePriorYearFamilyMonths);
    const self = Math.min(clamp(account.lastMonthRulePriorYearSelfOnlyMonths), 12 - family);
    const catchUpOnLine3 = age55LastYear && (!married || family === 0);
    const worksheet = (self * (L.selfOnly + (catchUpOnLine3 ? L.catchUp : 0)) + family * (L.family + (catchUpOnLine3 ? L.catchUp : 0))) / 12;
    const line7 = age55LastYear && married && family > 0 ? (L.catchUp * (self + family)) / 12 : 0;
    return r2(worksheet + line7);
}
export function computeForm8889PartsIIAndIII(input) {
    const { rows, account } = input;
    const failedLastMonthRule = !!account?.lastMonthRuleTestingPeriodFailed;
    const failedFunding = pos(account?.fundingDistributionTestingPeriodFailed) > 0;
    if (rows.length === 0 && !failedLastMonthRule && !failedFunding)
        return null;
    const notes = [];
    const L = {};
    // Part II.
    L['14a'] = r2(rows.reduce((t, r) => t + pos(r.distributions), 0));
    L['14b'] = r2(rows.reduce((t, r) => t + pos(r.rolledOverOrExcessWithdrawn), 0));
    L['14c'] = r2(Math.max(0, L['14a'] - L['14b']));
    L['15'] = r2(rows.reduce((t, r) => t + pos(r.qualifiedMedicalExpenses), 0));
    L['16'] = r2(Math.max(0, L['14c'] - L['15']));
    let meetsException = false;
    const subject = rows.reduce((t, r) => {
        const taxable = Math.max(0, pos(r.distributions) - pos(r.rolledOverOrExcessWithdrawn) - pos(r.qualifiedMedicalExpenses));
        if (taxable <= 0)
            return t;
        if (input.sixtyFiveBeforeYear || EXCEPTION_CODES.includes(String(r.distributionCode || ''))) {
            meetsException = true;
            return t;
        }
        const excepted = Math.min(taxable, pos(r.amountMeetingException));
        if (excepted > 0)
            meetsException = true;
        return t + taxable - excepted;
    }, 0);
    L['17a'] = meetsException && L['16'] > 0 ? 1 : 0;
    L['17b'] = r2(Math.min(L['16'], subject) * 0.20);
    if (rows.some(r => String(r.distributionCode || '') === '5')) {
        notes.push('Form 8889: a prohibited transaction (Form 1099-SA code 5) is a distribution of the whole account; it is not used for qualified medical expenses.');
    }
    // Part III.
    if (failedLastMonthRule && account) {
        const contributed = pos(account.lastMonthRulePriorYearContributions);
        const refigured = lastMonthRuleRefiguredLimit(input.year, account, input.age55LastYear, input.married);
        L['18'] = r2(Math.max(0, contributed - refigured));
    }
    else {
        L['18'] = 0;
    }
    L['19'] = r2(pos(account?.fundingDistributionTestingPeriodFailed));
    L['20'] = r2(L['18'] + L['19']);
    L['21'] = r2(L['20'] * 0.10);
    return {
        owner: input.owner,
        lines: L,
        income: r2(L['16'] + L['20']),
        distributionAdditionalTax: L['17b'],
        testingPeriodAdditionalTax: L['21'],
        notes,
    };
}
