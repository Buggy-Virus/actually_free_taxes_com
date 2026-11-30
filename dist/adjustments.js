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
/** Rev. Proc. 2023-23 (2024), 2024-25 (2025), 2025-19 (2026); the same amounts are printed on Form 8889 line 3. */
export const HSA_LIMITS = {
    2024: { selfOnly: 4150, family: 8300, catchUp: 1000 },
    2025: { selfOnly: 4300, family: 8550, catchUp: 1000 },
    2026: { selfOnly: 4400, family: 8750, catchUp: 1000 },
};
/** Each account holder's months: self-only, family, and the coverage on December 1. */
export function hsaMonths(a) {
    const cov = a.coverage || 'family';
    if (cov === 'self')
        return { self: 12, family: 0, december: 'self' };
    if (cov === 'family')
        return { self: 0, family: 12, december: 'family' };
    const clamp = (n) => Math.max(0, Math.min(12, Math.floor(Number(n) || 0)));
    const family = clamp(a.familyMonths);
    const self = Math.min(clamp(a.selfOnlyMonths), 12 - family);
    return { self, family, december: a.decemberCoverage || 'none' };
}
/**
 * Form 8889 Part I for one account holder.
 *
 * - Line 3: with the last-month rule (an eligible individual on December 1) the person is treated as eligible all year
 *   with the December coverage, and line 3 is the greater of the Line 3 worksheet and the full amount for that coverage
 *   (instructions items 2 to 4). Otherwise line 3 is the worksheet: each month's amount ($4,150 / $8,300 for 2024,
 *   $4,300 / $8,550 for 2025, $4,400 / $8,750 for 2026), totalled and divided by 12. The $1,000 age-55 amount is part
 *   of each month's amount for someone unmarried, or married with self-only coverage all year; a married person with
 *   family coverage at any time takes it on line 7 instead.
 * - Line 5 = line 3 - line 4. Line 6: spouses with separate HSAs share the family part of the limit (half each unless
 *   they agree otherwise); the part of line 5 for self-only months stays the person's own (steps 1-4).
 * - Line 7 (married, age 55, family coverage): $1,000 x months eligible / 12 (12 with the last-month rule).
 * - Line 9: code W less last year's contributions in it, plus this year's contributions made next year. Line 12 =
 *   line 8 - lines 9 and 10, not below zero. Line 13 = the smaller of lines 2 and 12. Someone who can be claimed as a
 *   dependent cannot deduct contributions.
 */
export function computeForm8889PartI(year, inp) {
    const L = HSA_LIMITS[year];
    const a = inp.account;
    const m = hsaMonths(a);
    const lastMonthRule = m.december !== 'none';
    const anyFamily = m.family > 0 || m.december === 'family';
    const catchUpOnLine3 = inp.age55 && (!inp.married || !anyFamily);
    const monthlySelf = L.selfOnly + (catchUpOnLine3 ? L.catchUp : 0);
    const monthlyFamily = L.family + (catchUpOnLine3 ? L.catchUp : 0);
    const worksheet = r2((m.self * monthlySelf + m.family * monthlyFamily) / 12);
    const fullForDecember = m.december === 'family' ? monthlyFamily : m.december === 'self' ? monthlySelf : 0;
    const line3 = lastMonthRule ? Math.max(worksheet, fullForDecember) : worksheet;
    const line4 = pos(a.archerMsaContributions);
    const line5 = r2(Math.max(0, line3 - line4));
    // The family part of line 5 (step 1): the whole line with family coverage on December 1, otherwise the family months.
    const familyLine3 = m.december === 'family' ? line3 : r2(m.family * monthlyFamily / 12);
    const familyLine5 = anyFamily ? r2(Math.max(0, Math.min(line5, familyLine3 - line4))) : 0;
    const shareGiven = a.familyLimitShare !== undefined && a.familyLimitShare !== null && String(a.familyLimitShare) !== '';
    const ownFamily = shareGiven ? Math.min(familyLine5, pos(a.familyLimitShare)) : r2(familyLine5 * inp.defaultFamilyShare);
    const line6 = r2(line5 - familyLine5 + ownFamily);
    const eligibleMonths = lastMonthRule ? 12 : m.self + m.family;
    const line7 = inp.age55 && inp.married && anyFamily ? r2(L.catchUp * eligibleMonths / 12) : 0;
    const line8 = r2(line6 + line7);
    const line9 = r2(Math.max(0, inp.employerW2 - pos(a.employerContributionsPriorYear) + pos(a.employerContributionsNextYear)));
    const line10 = pos(a.fundingDistribution);
    const line11 = r2(line9 + line10);
    const line12 = r2(Math.max(0, line8 - line11));
    const line2 = pos(a.contributions);
    const deduction = inp.dependent ? 0 : r2(Math.min(line2, line12));
    return {
        lines: { worksheet, '2': line2, '3': line3, '4': line4, '5': line5, '6': line6, '7': line7, '8': line8, '9': line9, '10': line10, '11': line11, '12': line12, '13': deduction },
        coverage: anyFamily ? 'family' : 'self',
        lastMonthRule,
        deduction,
        excessContributions: r2(Math.max(0, line2 - deduction)),
    };
}
/** Student loan interest deduction: the $2,500 cap and the modified AGI where the phase-out starts (IRC 221). */
export const STUDENT_LOAN_INTEREST = {
    // Worksheet line 5: "Single, head of household, or qualifying surviving spouse" / "Married filing jointly".
    2024: { max: 2500, startSingle: 80000, startJoint: 165000 },
    2025: { max: 2500, startSingle: 85000, startJoint: 170000 },
    2026: { max: 2500, startSingle: 85000, startJoint: 175000 },
};
/**
 * The Student Loan Interest Deduction Worksheet (Pub. 970 Worksheet 4-1 when Form 2555 is filed, which adds the
 * exclusion back to line 4). Line 1 is the interest paid, not more than $2,500; line 4 is the modified AGI; line 6 the
 * excess over $80,000 / $165,000 (2024), $85,000 / $170,000 (2025) or $85,000 / $175,000 (2026); line 7 = line 6 /
 * $15,000 ($30,000 joint) rounded to three places, at most 1.000; line 9 = line 1 - line 1 x line 7. No deduction on
 * a separate return or when you (or your spouse on a joint return) can be claimed as a dependent.
 */
export function computeStudentLoanInterest(year, interestPaid, modifiedAgi, joint, separate, claimedAsDependent) {
    const P = STUDENT_LOAN_INTEREST[year];
    const line1 = Math.min(P.max, pos(interestPaid));
    const line5 = joint ? P.startJoint : P.startSingle;
    const line6 = Math.max(0, r2(modifiedAgi - line5));
    const line7 = line6 > 0 ? Math.min(1, Math.round(line6 / (joint ? 30000 : 15000) * 1000) / 1000) : 0;
    const line8 = r2(line1 * line7);
    const barred = line1 > 0 && separate ? 'married_filing_separately' : line1 > 0 && claimedAsDependent ? 'claimed_as_dependent' : '';
    const deduction = barred ? 0 : r2(line1 - line8);
    return { lines: { '1': line1, '4': r2(modifiedAgi), '5': line5, '6': line6, '7': line7, '8': line8, '9': deduction }, barred, deduction };
}
