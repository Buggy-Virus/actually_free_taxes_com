import { ageAtEndOfYear } from './household.js';
import { w2Box12Entries } from './income-docs.js';
const r2 = (n) => Math.round(n * 100) / 100;
export const IRA_LIMITS = {
    // Notice 2023-75; 2024 Pub. 590-A Worksheet 1-2 table and 2024 IRA Deduction Worksheet line 2.
    2024: { limit: 7000, catchUp: 1000, coveredSingle: [77000, 87000], coveredJoint: [123000, 143000], spouseCovered: [230000, 240000], separate: [0, 10000] },
    // Notice 2024-80; 2025 Pub. 590-A Worksheet 1-2 table and 2025 IRA Deduction Worksheet line 2.
    2025: { limit: 7000, catchUp: 1000, coveredSingle: [79000, 89000], coveredJoint: [126000, 146000], spouseCovered: [236000, 246000], separate: [0, 10000] },
    // Notice 2025-67; 2026 draft Pub. 590-A Worksheet 1-2 table and 2026 draft IRA Deduction Worksheet line 2.
    2026: { limit: 7500, catchUp: 1100, coveredSingle: [81000, 91000], coveredJoint: [129000, 149000], spouseCovered: [242000, 252000], separate: [0, 10000] },
};
/**
 * Pub. 590-A Worksheet 1-2 for each person (the Form 1040 IRA Deduction Worksheet gives the same result where it can be
 * used, and Appendix B Worksheet 2 is the same worksheet on a modified AGI that counts social security benefits as
 * Appendix B Worksheet 1 does; the engine supplies that modified AGI).
 *
 * - Line 1 is the end of the range for the person's coverage and filing status. A person who is not covered but
 *   whose spouse is uses the "spouse covered" range on a joint return and $0-$10,000 on a separate return (living
 *   with the spouse); otherwise a person who is not covered has no phase-out.
 * - Line 3 = line 1 - modified AGI. At or below zero nothing is deductible; at or above the range width ($10,000, or
 *   $20,000 for a covered person filing jointly or as a qualifying surviving spouse) the full limit applies.
 * - Line 4 = limit x line 3 / width (the printed percentages: 70% / 80% and 35% / 40% for 2024-2025; 75% / 86% and
 *   37.5% / 43% for 2026), increased to the next multiple of $10, and $200 if less than $200.
 * - Line 5 = the person's compensation; on a joint return a person whose compensation is less than the spouse's adds the
 *   spouse's compensation reduced by the spouse's traditional and Roth IRA contributions.
 * - Line 6 = contributions, not more than the limit ($7,000 / $8,000 for 2024-2025, $7,500 / $8,600 for 2026).
 * - Line 7 = the smallest of lines 4, 5 and 6.
 */
export function computeIraDeduction(year, category, modifiedAgi, persons, spouseCoveredOnSeparateReturn = false) {
    const L = IRA_LIMITS[year];
    const results = persons.map((p, i) => {
        const other = category === 'joint' ? persons[1 - i] : undefined;
        const limit = L.limit + (p.age50 ? L.catchUp : 0);
        let range = null;
        if (p.covered) {
            range = category === 'joint' || category === 'qss' ? L.coveredJoint : category === 'separate' ? L.separate : L.coveredSingle;
        }
        else if (category === 'joint' && other?.covered) {
            range = L.spouseCovered;
        }
        else if (category === 'separate' && spouseCoveredOnSeparateReturn) {
            range = L.separate;
        }
        let reducedLimit = limit;
        let line3 = null;
        if (range) {
            const width = range[1] - range[0];
            line3 = Math.max(0, r2(range[1] - modifiedAgi));
            if (line3 <= 0)
                reducedLimit = 0;
            else if (line3 < width) {
                const x = r2(limit * line3 / width);
                reducedLimit = Math.max(200, Math.ceil(x / 10) * 10);
            }
        }
        let compensationLimit = Math.max(0, p.compensation);
        if (other && p.compensation < other.compensation) {
            compensationLimit += Math.max(0, other.compensation - other.traditional - other.roth);
        }
        const contributions = Math.min(Math.max(0, p.traditional), limit);
        const deduction = r2(Math.max(0, Math.min(reducedLimit, compensationLimit, contributions)));
        return {
            phaseoutEnd: range ? range[1] : null,
            line3,
            reducedLimit,
            compensationLimit: r2(compensationLimit),
            contributions,
            deduction,
            nondeductible: r2(Math.max(0, Math.min(compensationLimit, contributions) - deduction)),
        };
    });
    return { modifiedAgi: r2(modifiedAgi), persons: results, deduction: r2(results.reduce((s, r) => s + r.deduction, 0)) };
}
const pos = (v) => Math.max(0, Number(v) || 0);
/**
 * Each person's facts for the IRA worksheet (taxpayer, then the spouse on a joint return).
 *
 * - Contributions: the per-person rows when entered; otherwise the older single amount is the taxpayer's, and on a
 *   joint return the part above the taxpayer's limit is the spouse's.
 * - Compensation (Pub. 590-A, What Is Compensation; IRA Deduction Worksheet lines 8-9): each W-2's box 1 less box 11
 *   (nonqualified plans) and box 12 code Z, plus box 12 code Q (nontaxable combat pay), plus net self-employment
 *   profit less the deductible part of self-employment tax and the line 16 plan deduction (a loss counts as zero).
 *   `otherTaxpayerCompensation` (taxable alimony and Form 4137 tips, which have no owner) is the taxpayer's.
 * - Covered: W-2 box 13 "Retirement plan", the person's own flag, or a self-employed plan deduction on line 16.
 * - Age 50 or older at the end of the year, from the date of birth (missing: under 50).
 */
export function iraPersonFacts(state, year, joint, w2s, ownerOf, w2Summary, seProfitBy, seTaxBy, seRetirementBy, otherTaxpayerCompensation) {
    const roles = joint ? ['taxpayer', 'spouse'] : ['taxpayer'];
    const info = (who) => (who === 'spouse' ? state.spouse : state.taxpayer) || {};
    const age50 = (who) => (ageAtEndOfYear(info(who).dateOfBirth, year) ?? 0) >= 50;
    const rows = state.adjustments?.iraContributions;
    const traditional = { taxpayer: 0, spouse: 0 };
    const roth = { taxpayer: 0, spouse: 0 };
    if (rows) {
        rows.forEach(r => {
            const who = ownerOf(r);
            traditional[who] += pos(r.traditional);
            roth[who] += pos(r.roth);
        });
    }
    else {
        const legacy = pos(state.adjustments?.ira);
        const L = IRA_LIMITS[year];
        const tpLimit = L.limit + (age50('taxpayer') ? L.catchUp : 0);
        traditional.taxpayer = joint ? Math.min(legacy, tpLimit) : legacy;
        if (joint)
            traditional.spouse = Math.max(0, legacy - tpLimit);
    }
    return roles.map(who => {
        const wages = w2s.filter(w => ownerOf(w) === who).reduce((sum, w) => {
            const codeZ = w2Box12Entries(w).filter(e => e.code === 'Z').reduce((t, e) => t + e.amount, 0);
            return sum + (Number(w.box1) || 0) - pos(w.box11) - codeZ;
        }, 0);
        const se = Math.max(0, seProfitBy[who] - seTaxBy[who] / 2 - seRetirementBy[who]);
        const compensation = r2(Math.max(0, wages) + w2Summary.combatPay[who] + se + (who === 'taxpayer' ? otherTaxpayerCompensation : 0));
        return {
            age50: age50(who),
            traditional: r2(traditional[who]),
            roth: r2(roth[who]),
            compensation,
            covered: w2Summary.retirementPlan[who] || !!info(who).coveredByRetirementPlan || seRetirementBy[who] > 0,
        };
    });
}
