import { SE_RETIREMENT_LIMITS } from './adjustments.js';
import { dollarsAndCents } from './amount-text.js';
const r2 = (x) => Math.round(x * 100) / 100;
const positive = (v) => Math.max(0, Number(v) || 0);
/** Box 12 codes for deferrals left out of box 1: 401(k), 403(b), SARSEP and SIMPLE. */
export const PRETAX_DEFERRAL_CODES = ['D', 'E', 'F', 'S'];
/** Box 12 codes for deferrals already in box 1: designated Roth 401(k) and 403(b), and 501(c)(18)(D) plans. */
export const IN_BOX_1_DEFERRAL_CODES = ['AA', 'BB', 'H'];
/** Box 12 codes for section 457(b) plans, which have their own limit. */
export const SECTION_457_DEFERRAL_CODES = ['G', 'EE'];
/** The 403(b) 15-year rule raises the limit by at most $3,000 (Pub. 525, Limit for tax-sheltered annuities). */
export const SECTION_403B_FIFTEEN_YEAR_MAXIMUM = 3000;
/** W-2 box 12 code TA: the most an employee can leave out of income in a year, by year ("up to $2,500 a year"). The code
 * is new for 2026 (null before). */
export const TRUMP_ACCOUNT_EMPLOYER_CONTRIBUTION_LIMIT = { 2024: null, 2025: null, 2026: 2500 };
export function excessElectiveDeferrals(year, people) {
    const L = SE_RETIREMENT_LIMITS[year];
    const notes = [];
    const results = people.map(p => {
        const sum = (codes) => r2(p.box12.filter(e => codes.includes(e.code)).reduce((t, e) => t + e.amount, 0));
        const pretaxDeferrals = sum(PRETAX_DEFERRAL_CODES);
        const deferralsInBox1 = sum(IN_BOX_1_DEFERRAL_CODES);
        const totalDeferrals = r2(pretaxDeferrals + deferralsInBox1);
        const simpleDeferrals = sum(['S']);
        const onlySimplePlans = totalDeferrals > 0 && simpleDeferrals === totalDeferrals;
        const higherSimple = !!p.facts?.simpleHigherLimit;
        const has403b = sum(['E', 'BB']) > 0;
        const limit = onlySimplePlans
            ? (higherSimple ? L.simpleHigher : L.simple)
            : L.electiveDeferral + (has403b ? Math.min(SECTION_403B_FIFTEEN_YEAR_MAXIMUM, positive(p.facts?.section403bFifteenYearIncrease)) : 0);
        const age = p.age;
        const in60to63 = age !== null && age >= 60 && age <= 63;
        let catchUpLimit = 0;
        if (age !== null && age >= 50) {
            catchUpLimit = onlySimplePlans
                ? (in60to63 && L.simpleCatchUp60to63 !== null ? L.simpleCatchUp60to63 : (higherSimple ? L.simpleCatchUpHigher : L.simpleCatchUp))
                : (in60to63 && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp);
        }
        const allowed = limit + catchUpLimit;
        const excess = r2(Math.max(0, totalDeferrals - allowed));
        const inBox1ByRule = Math.max(0, deferralsInBox1 - allowed);
        const identified = positive(p.facts?.rothExcessDistributed);
        const excessInBox1 = r2(Math.min(excess, deferralsInBox1, Math.max(inBox1ByRule, identified)));
        const section457Deferrals = sum(SECTION_457_DEFERRAL_CODES);
        const section457UsualLimit = L.electiveDeferral + (age !== null && age >= 50 ? (in60to63 && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp) : 0);
        const section457LimitThisYear = Math.max(section457UsualLimit, Math.min(positive(p.facts?.section457IncreasedPlanLimit), 2 * L.electiveDeferral));
        const section457Over = r2(Math.max(0, section457Deferrals - section457LimitThisYear));
        const section457OnLine1h = r2(section457Over - Math.max(0, sum(['EE']) - section457LimitThisYear));
        const trumpAccountContributions = sum(['TA']);
        const trumpAccountLimit = TRUMP_ACCOUNT_EMPLOYER_CONTRIBUTION_LIMIT[year];
        const trumpAccountExcess = trumpAccountLimit === null ? 0 : r2(Math.max(0, trumpAccountContributions - trumpAccountLimit));
        const figuredLine1h = r2(excess - excessInBox1 + section457OnLine1h + trumpAccountExcess);
        // A typed excess is one of deferrals. What employers put into Trump accounts isn't a deferral, so it is always added.
        const figuredExcessDeferral = r2(excess - excessInBox1 + section457OnLine1h);
        const excessDeferralOnLine1h = p.typedExcess !== null ? r2(p.typedExcess) : figuredExcessDeferral;
        const line1h = r2(excessDeferralOnLine1h + trumpAccountExcess);
        const whose = p.who === 'spouse' ? 'Spouse' : 'Taxpayer';
        if (excess > 0 && age === null) {
            notes.push(`Form 1040 line 1h: ${whose}'s elective deferrals are over the limit without catch-up contributions; enter a date of birth so catch-up contributions at 50 or older are allowed for.`);
        }
        if (excess > 0 && pretaxDeferrals > 0 && deferralsInBox1 > 0 && identified === 0) {
            notes.push(`Form 1040 line 1h: ${whose}'s excess deferral is counted as pre-tax deferrals first. If you told the plan that designated Roth contributions were the excess and they were paid back to you, enter that amount (Treas. Reg. 1.402(g)-1(a)).`);
        }
        if (p.typedExcess !== null && Math.abs(p.typedExcess - figuredExcessDeferral) >= 1) {
            notes.push(`Form 1040 line 1h: ${whose}'s typed excess elective deferral (${p.typedExcess}) is used; from W-2 box 12 it would be ${figuredExcessDeferral}.`);
        }
        if (section457Over > 0 && p.typedExcess === null) {
            notes.push(`Form 1040 line 1h: ${whose}'s section 457(b) deferrals (W-2 box 12 codes G and EE) are ${dollarsAndCents(section457Over)} over the limit of ${dollarsAndCents(section457LimitThisYear)}, and ${dollarsAndCents(section457OnLine1h)} of it is added here because it is not in box 1. Your plan may allow a higher limit in the 3 years before its normal retirement age: ask the plan administrator, and enter that limit under excess elective deferrals.`);
        }
        if (trumpAccountExcess > 0) {
            notes.push(`Form 1040 line 1h: ${whose}'s employers put ${dollarsAndCents(trumpAccountContributions)} into Trump accounts (W-2 box 12 code TA); the ${dollarsAndCents(trumpAccountExcess)} over ${dollarsAndCents(trumpAccountLimit ?? 0)} is income.`);
        }
        return {
            who: p.who, pretaxDeferrals, deferralsInBox1, totalDeferrals, onlySimplePlans, limit, catchUpLimit, excess, excessInBox1,
            figuredLine1h, line1h, excessDeferralOnLine1h, section457Deferrals, section457LimitThisYear, section457Over, section457OnLine1h, trumpAccountContributions, trumpAccountExcess,
        };
    });
    return { results, notes };
}
