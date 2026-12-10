import { SE_RETIREMENT_LIMITS } from './adjustments.js';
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
        const figuredLine1h = r2(excess - excessInBox1);
        const line1h = p.typedExcess !== null ? r2(p.typedExcess) : figuredLine1h;
        const section457Deferrals = sum(SECTION_457_DEFERRAL_CODES);
        const section457Allowed = L.electiveDeferral + (age !== null && age >= 50 ? (in60to63 && L.catchUp60to63 !== null ? L.catchUp60to63 : L.catchUp) : 0);
        const section457Over = r2(Math.max(0, section457Deferrals - section457Allowed));
        const whose = p.who === 'spouse' ? 'Spouse' : 'Taxpayer';
        if (excess > 0 && age === null) {
            notes.push(`Form 1040 line 1h: ${whose}'s elective deferrals are over the limit without catch-up contributions; enter a date of birth so catch-up contributions at 50 or older are allowed for.`);
        }
        if (excess > 0 && pretaxDeferrals > 0 && deferralsInBox1 > 0 && identified === 0) {
            notes.push(`Form 1040 line 1h: ${whose}'s excess deferral is counted as pre-tax deferrals first. If you told the plan that designated Roth contributions were the excess and they were paid back to you, enter that amount (Treas. Reg. 1.402(g)-1(a)).`);
        }
        if (p.typedExcess !== null && Math.abs(p.typedExcess - figuredLine1h) >= 1) {
            notes.push(`Form 1040 line 1h: ${whose}'s typed excess elective deferral (${p.typedExcess}) is used; from W-2 box 12 it would be ${figuredLine1h}.`);
        }
        if (section457Over > 0) {
            notes.push(`Form 1040 line 1h: ${whose}'s section 457(b) deferrals (W-2 box 12 codes G and EE) are ${section457Over} over the yearly limit. A plan may allow a higher limit in the 3 years before normal retirement age; if not, ask the plan administrator and enter any excess as a line 1h item.`);
        }
        return {
            who: p.who, pretaxDeferrals, deferralsInBox1, totalDeferrals, onlySimplePlans, limit, catchUpLimit, excess, excessInBox1,
            figuredLine1h, line1h, section457Deferrals, section457Over,
        };
    });
    return { results, notes };
}
